import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { canonicalMetaLeads, META_LEAD_ACTION_TYPES } from "../_shared/metaLeadMetrics.ts";
import { loadSiteEligibleMetaAdScopes } from "../_shared/metaLeadScope.ts";
import { findMetaSyncCoverage, findMetaSyncIssue, type MetaSyncCoverageRow } from "../../../src/lib/metaSyncCoverage.ts";
import { normalizeMetaAttributionWindow } from "../../../src/lib/metaInsightFacts.ts";
import { civilDateRangeToUtc, CRM_LEAD_STATUSES, decodeMcpCursor, encodeMcpCursor, isValidCivilDate, isValidDateRange, isValidUuid, MCP_META_TRAFFIC_CONTRACT_VERSION, parseMcpLimit, validateMcpMetaTrafficScope } from "../_shared/mcpContract.ts";
import { resolveAuthorizedAdAccounts } from "../_shared/adAccountAccess.ts";
import { buildMetaTrafficScope } from "../_shared/metaTrafficScope.ts";
import { fetchSupabaseWithTimeout } from "../_shared/supabaseFetch.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, accept, mcp-session-id, x-workspace-id",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const protocolVersion = "2025-03-26";
const PAGE_SIZE = 1000;
const TOOL_CACHE_TTL_MS = 30_000;
const TOOL_CACHE_MAX_ENTRIES = 32;
const toolCache = new Map<string, { expiresAt: number; value: unknown }>();

function toolCacheKey(userId: string, name: string, args: Record<string, unknown>, sessionWorkspaceId?: string) {
  return `${userId}:${name}:${sessionWorkspaceId || ""}:${JSON.stringify(args, Object.keys(args).sort())}`;
}

function readToolCache(key: string) {
  const cached = toolCache.get(key);
  if (!cached) return undefined;
  if (cached.expiresAt <= Date.now()) {
    toolCache.delete(key);
    return undefined;
  }
  return cached.value;
}

function writeToolCache(key: string, value: unknown) {
  if (toolCache.size >= TOOL_CACHE_MAX_ENTRIES) {
    const oldestKey = toolCache.keys().next().value;
    if (oldestKey) toolCache.delete(oldestKey);
  }
  toolCache.set(key, { expiresAt: Date.now() + TOOL_CACHE_TTL_MS, value });
}

function rpcError(id: unknown, code: number, message: string) {
  return { jsonrpc: "2.0", id: id ?? null, error: { code, message } };
}

function actionTypes(siteActions: string[]) {
  return Array.from(new Set([...META_LEAD_ACTION_TYPES, ...siteActions]));
}

type AccountCoverage = {
  status: string;
  insight_rows: number;
  action_rows: number;
  blocks: { insights: string; actions: string };
  sync_issue?: { insights?: string; actions?: string };
  [key: string]: unknown;
};

async function readPages(query: any) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await query.range(offset, offset + PAGE_SIZE - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < PAGE_SIZE) return rows;
  }
}

async function readMetaMetrics(admin: any, userId: string, args: Record<string, unknown>, sessionWorkspaceId?: string) {
  const workspaceId = typeof args.workspace_id === "string" ? args.workspace_id : "";
  if (!isValidUuid(workspaceId)) throw new Error("workspace_id deve ser um UUID interno válido.");
  const accountIds = Array.isArray(args.account_ids)
    ? Array.from(new Set(args.account_ids.filter((id): id is string => typeof id === "string" && id.length > 0)))
    : [];
  const campaignIds = Array.isArray(args.campaign_ids)
    ? Array.from(new Set(args.campaign_ids.filter((id): id is string => typeof id === "string" && id.length > 0)))
    : [];
  const startDate = args.start_date;
  const endDate = args.end_date;
  if (!accountIds.length) throw new Error("account_ids precisa conter pelo menos um UUID interno autorizado.");
  if (accountIds.some((id) => !isValidUuid(id))) throw new Error("account_ids precisa conter somente UUIDs internos válidos.");
  if (!isValidDateRange(startDate, endDate)) throw new Error("start_date e end_date devem ser datas civis válidas e inclusivas (YYYY-MM-DD).");

  const { data: memberships, error: membershipError } = await admin.from("workspace_members")
    .select("user_id,workspace_id,status")
    .eq("user_id", userId)
    .eq("workspace_id", workspaceId)
    .eq("status", "active");
  if (membershipError) throw membershipError;
  const authorizedAccounts = await resolveAuthorizedAdAccounts(admin, userId, {
    accountIds,
    select: "id,name,account_id,user_id,workspace_id,timezone_name,attribution_window,metadata,created_at",
  });
  const scopedAccounts = validateMcpMetaTrafficScope({
    userId,
    workspaceId,
    accountIds,
    memberships: memberships || [],
    accounts: authorizedAccounts,
    sessionWorkspaceId: sessionWorkspaceId || workspaceId,
  });
  if (scopedAccounts.length !== accountIds.length) throw new Error("Uma ou mais contas não existem ou não estão autorizadas no workspace solicitado.");

  const { data: lpConfigs, error: configError } = await admin.from("account_lp_config")
    .select("ad_account_id,action_type").in("ad_account_id", accountIds);
  if (configError) throw configError;
  const siteActionByAccount = Object.fromEntries((lpConfigs || []).map((row: any) => [row.ad_account_id, row.action_type || undefined]));
  const { data: syncCoverageRows, error: syncCoverageError } = await admin.from("meta_sync_scope_state")
    .select("ad_account_id,campaign_scope,start_date,end_date,covered_start_date,covered_end_date,timezone,attribution_window,status,block_status,last_error,error_code,last_finished_at,updated_at")
    .in("ad_account_id", accountIds)
    .lte("start_date", endDate)
    .gte("end_date", startDate);
  if (syncCoverageError) throw syncCoverageError;
  const coverageRows = (syncCoverageRows || []) as unknown as MetaSyncCoverageRow[];
  const insights: any[] = [];
  const actions: any[] = [];
  const accountCoverage: Record<string, AccountCoverage> = {};

  for (const account of authorizedAccounts) {
    const attributionWindow = account.attribution_window || "account_default";
    let insightQuery = admin.from("insights")
      .select("ad_account_id,ad_id,adset_id,campaign_id,date,attribution_window,spend,impressions,reach,clicks")
      .eq("ad_account_id", account.id).gte("date", startDate).lte("date", endDate)
      .order("date", { ascending: true }).order("ad_id", { ascending: true });
    if (campaignIds.length) insightQuery = insightQuery.in("campaign_id", campaignIds);
    const accountInsights = await readPages(insightQuery);
    const correctInsights = accountInsights.filter((row) => normalizeMetaAttributionWindow(row.attribution_window) === normalizeMetaAttributionWindow(attributionWindow));
    const uniqueInsights = Array.from(new Map(correctInsights.map((row) => [`${row.ad_account_id}|${row.ad_id}|${row.date}|${row.attribution_window || "account_default"}`, row])).values());
    insights.push(...uniqueInsights);
    const accountScope = { accountId: account.id, timezone: account.timezone_name || "America/Sao_Paulo", attributionWindow };
    const insightScopeConfirmed = Boolean(findMetaSyncCoverage(coverageRows, accountScope, startDate, endDate, campaignIds, "insights"));
    const actionScopeConfirmed = Boolean(findMetaSyncCoverage(coverageRows, accountScope, startDate, endDate, campaignIds, "actions"));
    const insightIssue = !insightScopeConfirmed ? findMetaSyncIssue(coverageRows, accountScope, startDate, endDate, campaignIds, "insights") : null;
    const actionIssue = !actionScopeConfirmed ? findMetaSyncIssue(coverageRows, accountScope, startDate, endDate, campaignIds, "actions") : null;

    const adIds = Array.from(new Set(uniqueInsights.map((row) => row.ad_id).filter(Boolean)));
    let accountActions: any[] = [];
    for (let index = 0; index < adIds.length; index += 200) {
      let query = admin.from("insight_actions").select("ad_account_id,ad_id,date,action_type,value,attribution_window")
        .eq("ad_account_id", account.id)
        .in("ad_id", adIds.slice(index, index + 200)).in("action_type", actionTypes(siteActionByAccount[account.id] ? [siteActionByAccount[account.id]] : []))
        .gte("date", startDate).lte("date", endDate).order("date", { ascending: true });
      query = attributionWindow === "account_default"
        ? query.or("attribution_window.eq.account_default,attribution_window.is.null")
        : query.eq("attribution_window", attributionWindow);
      accountActions.push(...await readPages(query));
    }
    actions.push(...accountActions);

    const siteScope = await loadSiteEligibleMetaAdScopes(admin, uniqueInsights);
    const canonical = canonicalMetaLeads(uniqueInsights, accountActions, { [account.id]: siteActionByAccount[account.id] }, siteScope.scopes, siteScope.conversationScopes);
    const spend = uniqueInsights.reduce((sum, row) => sum + Number(row.spend || 0), 0);
    const impressions = uniqueInsights.reduce((sum, row) => sum + Number(row.impressions || 0), 0);
    const reach = uniqueInsights.reduce((sum, row) => sum + Number(row.reach || 0), 0);
    const clicks = uniqueInsights.reduce((sum, row) => sum + Number(row.clicks || 0), 0);
    const forms = canonical.reduce((sum, row) => sum + row.form_leads, 0);
    const site = canonical.reduce((sum, row) => sum + row.site_leads, 0);
    const conversations = canonical.reduce((sum, row) => sum + row.conversations, 0);
    // A row may be stale, partial, or left over from another attempt. Only the
    // persisted scope watermark confirms the requested period (including a real zero).
    const siteScopeComplete = siteScope.complete && !siteScope.error;
    const hasActionSnapshot = actionScopeConfirmed && siteScopeComplete;
    const hasInsightSnapshot = insightScopeConfirmed;
    accountCoverage[account.id] = {
      account_name: account.name,
      external_account_id: account.account_id,
      timezone: account.timezone_name || "America/Sao_Paulo",
      attribution_window: attributionWindow,
      requested_period: { start_date: startDate, end_date: endDate, inclusive: true },
      insight_rows: uniqueInsights.length,
      action_rows: accountActions.length,
      status: !hasInsightSnapshot ? "unavailable" : hasActionSnapshot ? "available" : "partial",
      blocks: {
        insights: insightScopeConfirmed ? "confirmed" : uniqueInsights.length ? "rows_present_unverified" : "unavailable",
        actions: actionScopeConfirmed ? "confirmed" : accountActions.length ? "rows_present_unverified" : "unavailable",
      },
      sync_issue: insightIssue?.last_error || actionIssue?.last_error ? {
        ...(insightIssue?.last_error ? { insights: insightIssue.last_error } : {}),
        ...(actionIssue?.last_error ? { actions: actionIssue.last_error } : {}),
      } : undefined,
      metrics: {
        spend: { value: hasInsightSnapshot ? spend : null, available: hasInsightSnapshot, reason: hasInsightSnapshot ? undefined : insightIssue?.last_error || "Insights sem cobertura confirmada para este recorte." },
        impressions: { value: hasInsightSnapshot ? impressions : null, available: hasInsightSnapshot },
        reach: { value: hasInsightSnapshot ? reach : null, available: hasInsightSnapshot, note: "Soma direcional das linhas diárias." },
        clicks: { value: hasInsightSnapshot ? clicks : null, available: hasInsightSnapshot },
        ctr: { value: hasInsightSnapshot && impressions > 0 ? clicks / impressions * 100 : null, available: hasInsightSnapshot && impressions > 0 },
        cpm: { value: hasInsightSnapshot && impressions > 0 ? spend / impressions * 1000 : null, available: hasInsightSnapshot && impressions > 0 },
        cpc: { value: hasInsightSnapshot && clicks > 0 ? spend / clicks : null, available: hasInsightSnapshot && clicks > 0 },
        form_leads: { value: hasActionSnapshot ? forms : null, available: hasActionSnapshot },
        site_leads: { value: hasActionSnapshot ? site : null, available: hasActionSnapshot, reason: siteActionByAccount[account.id] && !siteScopeComplete ? siteScope.error || "Catálogo Meta sem destino confirmado para todos os anúncios do recorte." : undefined },
        conversations: { value: hasActionSnapshot ? conversations : null, available: hasActionSnapshot },
        total_leads: { value: hasActionSnapshot ? forms + site + conversations : null, available: hasActionSnapshot, reason: hasActionSnapshot ? undefined : siteScope.error || (siteActionByAccount[account.id] && !siteScope.complete ? "Catálogo Meta sem destino confirmado para todos os anúncios do recorte." : actionIssue?.last_error) || "Ações de lead ainda não confirmadas neste recorte." },
        cpl: { value: hasInsightSnapshot && hasActionSnapshot && forms + site + conversations > 0 ? spend / (forms + site + conversations) : null, available: hasInsightSnapshot && hasActionSnapshot && forms + site + conversations > 0 },
      },
    };
  }

  const siteScope = await loadSiteEligibleMetaAdScopes(admin, insights);
  const canonical = canonicalMetaLeads(insights, actions, siteActionByAccount, siteScope.scopes, siteScope.conversationScopes);
  const spend = insights.reduce((sum, row) => sum + Number(row.spend || 0), 0);
  const impressions = insights.reduce((sum, row) => sum + Number(row.impressions || 0), 0);
  const reach = insights.reduce((sum, row) => sum + Number(row.reach || 0), 0);
  const clicks = insights.reduce((sum, row) => sum + Number(row.clicks || 0), 0);
  const allInsightsConfirmed = accountIds.length > 0 && Object.values(accountCoverage).every((coverage) => coverage.blocks.insights === "confirmed");
  const allActionsConfirmed = accountIds.length > 0 && Object.values(accountCoverage).every((coverage) => coverage.blocks.actions === "confirmed")
    && siteScope.complete && !siteScope.error;
    const forms = canonical.reduce((sum, row) => sum + Number(row.form_leads || 0), 0);
    const site = canonical.reduce((sum, row) => sum + Number(row.site_leads || 0), 0);
    const conversations = canonical.reduce((sum, row) => sum + Number(row.conversations || 0), 0);
  return {
    source: "Meta Marketing API snapshots",
    retrieved_at: new Date().toISOString(),
    retrieval: { mode: "structured_facts", sync_state_table: "meta_sync_scope_state", historical_rows_are_not_fallback: true },
    scope: buildMetaTrafficScope(authorizedAccounts, accountIds, campaignIds, startDate, endDate),
    status: !allInsightsConfirmed ? "unavailable" : allActionsConfirmed ? "available" : "partial",
    coverage_by_account: accountCoverage,
    metrics: {
      spend: { value: allInsightsConfirmed ? spend : null, available: allInsightsConfirmed },
      impressions: { value: allInsightsConfirmed ? impressions : null, available: allInsightsConfirmed },
      reach: { value: allInsightsConfirmed ? reach : null, available: allInsightsConfirmed, note: "Soma direcional das linhas diárias; não equivale ao alcance deduplicado da Meta." },
      clicks: { value: allInsightsConfirmed ? clicks : null, available: allInsightsConfirmed },
      ctr: { value: allInsightsConfirmed && impressions > 0 ? clicks / impressions * 100 : null, available: allInsightsConfirmed && impressions > 0 },
      cpm: { value: allInsightsConfirmed && impressions > 0 ? spend / impressions * 1000 : null, available: allInsightsConfirmed && impressions > 0 },
      cpc: { value: allInsightsConfirmed && clicks > 0 ? spend / clicks : null, available: allInsightsConfirmed && clicks > 0 },
      form_leads: { value: allActionsConfirmed ? forms : null, available: allActionsConfirmed },
      site_leads: { value: allActionsConfirmed ? site : null, available: allActionsConfirmed },
      conversations: { value: allActionsConfirmed ? conversations : null, available: allActionsConfirmed },
      total_leads: { value: allActionsConfirmed ? forms + site + conversations : null, available: allActionsConfirmed, reason: allActionsConfirmed ? undefined : "Ações de lead ainda não confirmadas para todas as contas deste recorte." },
      cpl: { value: allInsightsConfirmed && allActionsConfirmed && forms + site + conversations > 0 ? spend / (forms + site + conversations) : null, available: allInsightsConfirmed && allActionsConfirmed && forms + site + conversations > 0 },
    },
    completeness: { insight_rows: insights.length, action_rows: actions.length, legacy_insights_leads_used: false },
    coverage: {
      complete: allInsightsConfirmed && allActionsConfirmed,
      insights: allInsightsConfirmed ? "confirmed" : "unavailable",
      actions: allActionsConfirmed ? "confirmed" : "partial_or_unavailable",
    },
  };
}

async function readCRMLeads(admin: any, userId: string, args: Record<string, unknown>) {
  const workspaceId = typeof args.workspace_id === "string" ? args.workspace_id : "";
  if (!isValidUuid(workspaceId)) throw new Error("workspace_id deve ser um UUID interno válido.");
  const { data: membership, error: membershipError } = await admin.from("workspace_members")
    .select("workspace_id").eq("workspace_id", workspaceId).eq("user_id", userId).eq("status", "active").maybeSingle();
  if (membershipError) throw membershipError;
  if (!membership) throw new Error("Workspace não autorizado.");
  const status = typeof args.status === "string" ? args.status : "";
  if (status && !CRM_LEAD_STATUSES.includes(status as typeof CRM_LEAD_STATUSES[number])) throw new Error("status de lead inválido.");
  const sourceProvider = typeof args.source_provider === "string" ? args.source_provider : "";
  const startDate = isValidCivilDate(args.start_date) ? args.start_date as string : null;
  const endDate = isValidCivilDate(args.end_date) ? args.end_date as string : null;
  if (args.start_date && !startDate || args.end_date && !endDate) throw new Error("start_date/end_date devem ser datas civis válidas (YYYY-MM-DD).");
  if (startDate && endDate && !isValidDateRange(startDate, endDate)) throw new Error("start_date não pode ser posterior a end_date.");
  const { data: workspace, error: workspaceError } = await admin.from("workspaces").select("id,timezone").eq("id", workspaceId).maybeSingle();
  if (workspaceError) throw workspaceError;
  const timezone = String(workspace?.timezone || "America/Sao_Paulo");
  const startBound = startDate ? civilDateRangeToUtc(startDate, startDate, timezone).start : null;
  const endBound = endDate ? civilDateRangeToUtc(endDate, endDate, timezone).endExclusive : null;
  const cursor = decodeMcpCursor(args.cursor);
  if (args.cursor && !cursor) throw new Error("cursor inválido ou expirado.");
  let query = admin.from("crm_leads")
    .select("id,workspace_id,source_provider,external_id,full_name,email,phone,lead_city,lead_state,status,utm_source,utm_medium,utm_campaign,utm_content,utm_term,fbclid,gclid,ttclid,landing_page,referrer,ad_account_id,campaign_id,adset_id,ad_id,first_received_at,last_received_at,created_at,updated_at")
    .eq("workspace_id", workspaceId).order("first_received_at", { ascending: false }).order("id", { ascending: false });
  if (status) query = query.eq("status", status);
  if (sourceProvider) query = query.eq("source_provider", sourceProvider);
  if (startBound) query = query.gte("first_received_at", startBound);
  if (endBound) query = query.lt("first_received_at", endBound);
  if (cursor) query = query.or(`first_received_at.lt.${cursor.firstReceivedAt},and(first_received_at.eq.${cursor.firstReceivedAt},id.lt.${cursor.id})`);
  const limit = parseMcpLimit(args.limit);
  if (limit === null) throw new Error("limit deve ser um inteiro entre 1 e 500.");
  const { data, error } = await query.limit(limit + 1);
  if (error) throw error;
  const rows = data || [];
  const hasMore = rows.length > limit;
  const leads = rows.slice(0, limit);
  const nextCursor = hasMore && leads.length
    ? encodeMcpCursor({ firstReceivedAt: String(leads[leads.length - 1].first_received_at), id: String(leads[leads.length - 1].id) })
    : null;
  return {
    source: "Growdash CRM leads",
    retrieved_at: new Date().toISOString(),
    retrieval: { mode: "structured_facts", historical_rows_are_not_fallback: true },
    scope: { workspace_id: workspaceId, source_provider: sourceProvider || "all", status: status || "all", start_date: startDate, end_date: endDate, timezone },
    status: "available",
    count: leads.length,
    truncated: hasMore,
    next_cursor: nextCursor,
    has_more: hasMore,
    coverage: { requested_limit: limit, returned_rows: leads.length, complete: !hasMore },
    leads,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "METHOD_NOT_ALLOWED" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "UNAUTHORIZED" }, 401);
    const userClient = createClient(url, anonKey, { global: { fetch: fetchSupabaseWithTimeout, headers: { Authorization: authHeader } } });
    const { data: userData, error: authError } = await userClient.auth.getUser();
    if (authError || !userData.user) return json({ error: "UNAUTHORIZED" }, 401);
    const rpc = await req.json();
    const id = rpc?.id ?? null;
    if (rpc?.jsonrpc !== "2.0" || typeof rpc?.method !== "string") return json(rpcError(id, -32600, "Invalid JSON-RPC request"), 400);
    if (rpc.method === "notifications/initialized") return new Response(null, { status: 202, headers: corsHeaders });
    if (rpc.method === "initialize") return json({ jsonrpc: "2.0", id, result: { protocolVersion, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "growdash-meta-traffic", version: `2.${MCP_META_TRAFFIC_CONTRACT_VERSION}` } } });
    if (rpc.method === "ping") return json({ jsonrpc: "2.0", id, result: {} });
    if (rpc.method === "tools/list") return json({ jsonrpc: "2.0", id, result: { tools: [
      {
        name: "get_meta_traffic_metrics",
        description: "Contrato v2: consulta fatos estruturados dos snapshots Meta dentro de um workspace declarado. Clientes v1 devem migrar enviando workspace_id; chamadas sem tenant são rejeitadas. O resultado informa fonte, escopo, cobertura e retrieved_at. Leads = formulários + site + conversas iniciadas, com aliases equivalentes deduplicados. Nunca usa insights.leads.",
        inputSchema: { type: "object", additionalProperties: false, required: ["workspace_id", "account_ids", "start_date", "end_date"], properties: {
          workspace_id: { type: "string", format: "uuid", description: "Workspace ativo e declarado pelo cliente MCP; o usuário autenticado precisa ter membership ativa." },
          account_ids: { type: "array", minItems: 1, items: { type: "string", format: "uuid" }, description: "UUIDs internos de ad_accounts pertencentes ao workspace declarado." },
          campaign_ids: { type: "array", items: { type: "string" }, description: "IDs de campanha Meta internos/externos conforme persistidos em insights.campaign_id." },
          start_date: { type: "string", format: "date" },
          end_date: { type: "string", format: "date" },
        } },
      },
      {
        name: "get_crm_leads",
        description: "Consulta leads normalizados do CRM próprio por workspace, origem, status e período civil no fuso do workspace. A paginação usa cursor opaco e has_more só é verdadeiro quando existe uma linha adicional; falha não vira zero.",
        inputSchema: { type: "object", additionalProperties: false, required: ["workspace_id"], properties: {
          workspace_id: { type: "string", format: "uuid" },
          source_provider: { type: "string" },
          status: { type: "string", enum: ["new", "contacted", "qualified", "opportunity", "won", "lost", "archived"] },
          start_date: { type: "string", format: "date" },
          end_date: { type: "string", format: "date" },
          limit: { type: "integer", minimum: 1, maximum: 500 },
          cursor: { type: "string", description: "Cursor opaco retornado em next_cursor." },
        } },
      },
    ] } });
    if (rpc.method === "tools/call") {
      const params = rpc.params || {};
      if (!["get_meta_traffic_metrics", "get_crm_leads"].includes(params.name)) return json(rpcError(id, -32602, "Unknown tool"), 400);
      if (params.arguments !== undefined && params.arguments !== null && (typeof params.arguments !== "object" || Array.isArray(params.arguments))) {
        return json(rpcError(id, -32602, "Tool arguments must be a JSON object"), 400);
      }
      try {
        const args = (params.arguments || {}) as Record<string, unknown>;
        const sessionWorkspaceId = req.headers.get("x-workspace-id") || undefined;
        const cacheKey = toolCacheKey(userData.user.id, params.name, args, sessionWorkspaceId);
        const cached = readToolCache(cacheKey);
        const result = cached ?? await (async () => {
          const admin = createClient(url, serviceKey, { global: { fetch: fetchSupabaseWithTimeout } });
          const fresh = params.name === "get_crm_leads"
            ? await readCRMLeads(admin, userData.user.id, args)
            : await readMetaMetrics(admin, userData.user.id, args, req.headers.get("x-workspace-id") || undefined);
          writeToolCache(cacheKey, fresh);
          return fresh;
        })();
        return json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result) }], structuredContent: result, isError: false } });
      } catch (error) {
        const message = error instanceof Error ? error.message : "META_METRICS_QUERY_FAILED";
        return json({ jsonrpc: "2.0", id, result: { content: [{ type: "text", text: message }], isError: true } });
      }
    }
    return json(rpcError(id, -32601, "Method not found"), 404);
  } catch (error) {
    console.error("meta-traffic-mcp", error);
    return json(rpcError(null, -32603, "Internal error"), 500);
  }
});
