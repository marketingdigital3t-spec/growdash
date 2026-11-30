import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { findMetaSyncCoverage, type MetaSyncCoverageRow } from "../../../src/lib/metaSyncCoverage.ts";
import { canonicalMetaLeadValue, canonicalMetaLeads, META_LEAD_ACTION_TYPES } from "../_shared/metaLeadMetrics.ts";
import { loadSiteEligibleMetaAdScopes } from "../_shared/metaLeadScope.ts";
import { normalizeMetaAttributionWindow } from "../../../src/lib/metaInsightFacts.ts";
import { isWonRDStageName } from "../../../src/lib/rdDealStatus.ts";
import { fetchWithRetry, inCivilPeriod, sanitizeConversationHistory, sanitizeQuestion } from "../_shared/aiSafety.ts";
import { isValidCivilDate } from "../_shared/mcpContract.ts";
import { crmLeadDateBounds } from "../_shared/crmLeadPeriod.ts";
import { resolveAuthorizedAdAccounts } from "../_shared/adAccountAccess.ts";
import { fetchSupabaseWithTimeout } from "../_shared/supabaseFetch.ts";
import { resolveAuthorizedFunnelIds, resolveSalesScope } from "../../../src/lib/salesScope.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
const DIRECTOR_ROLES = new Set(["ceo", "marketing", "commercial", "finance", "legal", "growth", "designer", "strategist", "research", "social", "analytics", "inbox"]);

function dateKey(value: unknown) { return isValidCivilDate(value) ? value : null; }

function isCanonicalWonDeal(deal: { win?: boolean | null; rd_stage_name?: string | null }) {
  return String(deal.rd_stage_name || "").trim() ? isWonRDStageName(deal.rd_stage_name) : deal.win === true;
}

async function authenticate(req: Request, url: string, serviceKey: string) {
  const authorization = req.headers.get("Authorization") || "";
  if (!authorization) return null;
  const client = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") || serviceKey, { global: { fetch: fetchSupabaseWithTimeout, headers: { Authorization: authorization } } });
  const { data } = await client.auth.getUser();
  return data.user || null;
}

async function callModel(messages: Array<{ role: string; content: string }>) {
  const key = Deno.env.get("AI_API_KEY") || Deno.env.get("OPENAI_API_KEY");
  if (!key) return { content: "A IA dos agentes ainda não está configurada no backend. A conversa foi registrada e ficará disponível para processamento quando a chave for habilitada.", configured: false };
  const response = await fetchWithRetry(Deno.env.get("AI_API_URL") || "https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model: Deno.env.get("AI_MODEL") || "gpt-4.1-mini", temperature: 0.2, messages }),
  }, { timeoutMs: 20_000, maxAttempts: 3, baseDelayMs: 300 });
  if (!response.ok) throw new Error(`AI_PROVIDER_${response.status}`);
  const payload = await response.json();
  return { content: String(payload.choices?.[0]?.message?.content || "A resposta da IA não retornou conteúdo agora."), configured: true };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const user = await authenticate(req, url, serviceKey);
    if (!user) return json({ error: "Unauthorized" }, 401);
    const body = await req.json();
    const role = typeof body?.agent_role === "string" ? body.agent_role : "ceo";
    if (!DIRECTOR_ROLES.has(role)) return json({ error: "AGENT_ROLE_NOT_ALLOWED" }, 400);
    const question = sanitizeQuestion(body?.question);
    if (!question) return json({ error: "QUESTION_REQUIRED" }, 400);
    const startDate = dateKey(body?.scope?.startDate);
    const endDate = dateKey(body?.scope?.endDate);
    if (body?.scope?.startDate && !startDate || body?.scope?.endDate && !endDate || startDate && endDate && startDate > endDate) {
      return json({ error: "INVALID_CIVIL_PERIOD" }, 400);
    }
    const requestedAccountIds = Array.isArray(body?.scope?.accountIds) ? Array.from(new Set(body.scope.accountIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0))) : [];
    const funnelIds = Array.isArray(body?.scope?.funnelIds) ? body.scope.funnelIds.filter((id: unknown) => typeof id === "string") : [];
    const admin = createClient(url, serviceKey, { global: { fetch: fetchSupabaseWithTimeout } });
    // Workspace membership, not ownership, is the source of authorization for
    // SaaS members. The previous owner-only lookup made permitted analysts and
    // operators lose the agent context even though RLS granted them access.
    const { data: membership, error: membershipError } = await admin.from("workspace_members")
      .select("workspace_id,role,created_at")
      .eq("user_id", user.id).eq("status", "active").order("created_at").limit(1).maybeSingle();
    if (membershipError || !membership) return json({ error: "WORKSPACE_NOT_FOUND" }, 404);
    const { data: workspace, error: workspaceError } = await admin.from("workspaces").select("id,name,timezone").eq("id", membership.workspace_id).maybeSingle();
    if (workspaceError || !workspace) return json({ error: "WORKSPACE_NOT_FOUND" }, 404);
    // The service-role client bypasses RLS, so tenant scope must be explicit.
    // Keep legacy NULL workspace accounts available only to their owner while
    // preventing a member of one workspace from reading another workspace's
    // accounts through the agent context.
    const resolvedAccounts = await resolveAuthorizedAdAccounts(admin, user.id, {
      accountIds: requestedAccountIds,
      select: "id,name,user_id,workspace_id,attribution_window,timezone_name,metadata,created_at",
    });
    const accounts = resolvedAccounts.filter((account) => !account.workspace_id || account.workspace_id === workspace.id);
    if (requestedAccountIds.length && (accounts || []).length !== requestedAccountIds.length) return json({ error: "ACCOUNT_SCOPE_NOT_AUTHORIZED" }, 403);
    const accountIds = (accounts || []).map((account) => account.id);
    if (funnelIds.length) {
      const { data: authorizedFunnels, error: funnelScopeError } = await admin.from("rd_funnels")
        .select("id,ad_account_id,rd_connection_id").in("id", funnelIds);
      if (funnelScopeError) throw funnelScopeError;
      const [authorizedConnections, authorizedAccounts] = await Promise.all([
        admin.from("rd_account_connections").select("id").eq("workspace_id", workspace.id).eq("user_id", user.id),
        admin.from("ad_accounts").select("id").eq("workspace_id", workspace.id),
      ]);
      if (authorizedConnections.error) throw authorizedConnections.error;
      if (authorizedAccounts.error) throw authorizedAccounts.error;
      const connectionIds = new Set((authorizedConnections.data || []).map((connection) => connection.id));
      const workspaceAccountIds = new Set((authorizedAccounts.data || []).map((account) => account.id));
      const authorizedIds = resolveAuthorizedFunnelIds({
        funnels: authorizedFunnels || [],
        connectionIds,
        workspaceAccountIds,
      });
      if (funnelIds.some((id) => !authorizedIds.has(id))) return json({ error: "FUNNEL_SCOPE_NOT_AUTHORIZED" }, 403);
    }
    let coverageRows: MetaSyncCoverageRow[] = [];
    if (startDate && endDate && accountIds.length) {
      const { data, error } = await admin.from("meta_sync_scope_state")
        .select("ad_account_id,campaign_scope,start_date,end_date,covered_start_date,covered_end_date,timezone,attribution_window,status,block_status,updated_at")
        .in("ad_account_id", accountIds).lte("start_date", endDate).gte("end_date", startDate);
      if (error) throw error;
      coverageRows = (data || []) as unknown as MetaSyncCoverageRow[];
    }
    const isBlockConfirmed = (account: (typeof accounts)[number], block: string) => Boolean(startDate && endDate && findMetaSyncCoverage(
      coverageRows,
      { accountId: account.id, timezone: account.timezone_name || "America/Sao_Paulo", attributionWindow: account.attribution_window || "account_default" },
      startDate,
      endDate,
      [],
      block,
    ));
    const insightsConfirmed = accountIds.length > 0 && (accounts || []).every((account) => isBlockConfirmed(account, "insights"));
    const actionsConfirmed = accountIds.length > 0 && (accounts || []).every((account) => isBlockConfirmed(account, "actions"));
    const { data: agent, error: agentError } = await admin.from("agent_office_agents").select("id,name,role,department").eq("workspace_id", workspace.id).eq("role", role).eq("is_visible", true).maybeSingle();
    if (agentError || !agent) return json({ error: "AGENT_NOT_FOUND" }, 404);

    let conversationId = typeof body?.conversation_id === "string" ? body.conversation_id : null;
    if (conversationId) {
      const { data: existing } = await admin.from("agent_office_conversations").select("id").eq("id", conversationId).eq("workspace_id", workspace.id).eq("agent_id", agent.id).maybeSingle();
      if (!existing) conversationId = null;
    }
    if (!conversationId) {
      const { data: conversation, error } = await admin.from("agent_office_conversations").insert({ workspace_id: workspace.id, agent_id: agent.id, title: question.slice(0, 80), context: { accountIds, funnelIds, startDate, endDate } }).select("id").single();
      if (error || !conversation) throw error || new Error("CONVERSATION_CREATE_FAILED");
      conversationId = conversation.id;
    }

    const history = await admin.from("agent_office_messages").select("role,content").eq("conversation_id", conversationId).eq("workspace_id", workspace.id).eq("agent_id", agent.id).order("created_at", { ascending: false }).limit(12);
    if (history.error) throw history.error;
    const safeHistory = sanitizeConversationHistory((history.data || []).reverse(), 12, 1200);
    const insightRows: any[] = [];
    for (let offset = 0; accountIds.length; offset += 1000) {
      let query = admin.from("insights").select("ad_account_id,ad_id,adset_id,campaign_id,attribution_window,spend,impressions,clicks,date")
        .in("ad_account_id", accountIds).order("date", { ascending: true }).order("ad_id", { ascending: true }).range(offset, offset + 999);
      if (startDate) query = query.gte("date", startDate);
      if (endDate) query = query.lte("date", endDate);
      const { data, error } = await query;
      if (error) throw error;
      insightRows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const accountById = new Map((accounts || []).map((account) => [account.id, account]));
    const uniqueInsights = Array.from(new Map(insightRows
      .filter((row) => normalizeMetaAttributionWindow(row.attribution_window) === normalizeMetaAttributionWindow(accountById.get(row.ad_account_id)?.attribution_window))
      .map((row) => [`${row.ad_account_id}|${row.ad_id}|${row.date}|${row.attribution_window || "account_default"}`, row])).values());
    const { data: lpConfigs, error: lpError } = accountIds.length
      ? await admin.from("account_lp_config").select("ad_account_id,action_type").in("ad_account_id", accountIds)
      : { data: [], error: null };
    if (lpError) throw lpError;
    const siteActionByAccount = Object.fromEntries((lpConfigs || []).map((config) => [config.ad_account_id, config.action_type || undefined]));
    const actionRows: any[] = [];
    const actionTypes = Array.from(new Set([...META_LEAD_ACTION_TYPES, ...Object.values(siteActionByAccount).filter(Boolean)]));
    const actionScope = new Map<string, { adAccountId: string; window: string; adIds: string[] }>();
    for (const account of accounts || []) {
      const adIds = Array.from(new Set(uniqueInsights.filter((row) => row.ad_account_id === account.id).map((row) => row.ad_id).filter(Boolean)));
      if (!adIds.length) continue;
      const window = account.attribution_window || "account_default";
      actionScope.set(account.id, { adAccountId: account.id, window, adIds });
    }
    let actionRowCount = 0;
    for (const group of actionScope.values()) {
      for (let idsOffset = 0; idsOffset < group.adIds.length; idsOffset += 200) {
        const ids = group.adIds.slice(idsOffset, idsOffset + 200);
        for (let offset = 0; ; offset += 1000) {
          let query = admin.from("insight_actions").select("ad_account_id,ad_id,date,action_type,value,attribution_window")
            .eq("ad_account_id", group.adAccountId)
            .in("ad_id", ids).in("action_type", actionTypes).order("date", { ascending: true }).range(offset, offset + 999);
          if (startDate) query = query.gte("date", startDate);
          if (endDate) query = query.lte("date", endDate);
          query = group.window === "account_default" ? query.or("attribution_window.eq.account_default,attribution_window.is.null") : query.eq("attribution_window", group.window);
          const { data, error } = await query;
          if (error) throw error;
          actionRows.push(...(data || []));
          actionRowCount += (data || []).length;
          if (!data || data.length < 1000) break;
        }
      }
    }
    const siteScope = await loadSiteEligibleMetaAdScopes(admin, uniqueInsights);
    const leadsByScope = new Map(canonicalMetaLeads(uniqueInsights, actionRows, siteActionByAccount, siteScope.scopes, siteScope.conversationScopes)
      .map((row) => [`${row.ad_account_id}|${row.ad_id}|${row.date}`, row]));
    const facts = uniqueInsights.reduce((acc, row) => {
      const key = `${row.ad_account_id}|${row.ad_id}|${row.date}`;
      const leads = canonicalMetaLeadValue(leadsByScope.get(key));
      if (!acc.counted.has(key)) {
        acc.leads += leads;
        acc.counted.add(key);
      }
      acc.spend += Number(row.spend || 0);
      acc.impressions += Number(row.impressions || 0);
      acc.clicks += Number(row.clicks || 0);
      acc.rows += 1;
      return acc;
    }, { spend: 0, impressions: 0, clicks: 0, leads: 0, rows: 0, counted: new Set<string>() });
    const leadActionSnapshotAvailable = actionsConfirmed
      && siteScope.complete && !siteScope.error;
    // Coverage can lag or be marked partial while the canonical rows from the
    // last successful sync remain persisted. Those rows are the safe fallback:
    // they are still constrained by the authorized account and requested period
    // above, so never replace them with data from another scope or with zero.
    const insightsSnapshotAvailable = insightsConfirmed || uniqueInsights.length > 0;
    const leadsSnapshotAvailable = leadActionSnapshotAvailable || actionRows.length > 0;
    let crmLeadQuery = admin.from("crm_leads")
      .select("id,status,source_provider,first_received_at,last_received_at,utm_source,utm_campaign")
      .eq("workspace_id", workspace.id).order("first_received_at", { ascending: false }).limit(1000);
    const crmLeadBounds = crmLeadDateBounds(startDate, endDate, workspace.timezone || "America/Sao_Paulo");
    if (crmLeadBounds.start) crmLeadQuery = crmLeadQuery.gte("first_received_at", crmLeadBounds.start);
    if (crmLeadBounds.endExclusive) crmLeadQuery = crmLeadQuery.lt("first_received_at", crmLeadBounds.endExclusive);
    const { data: crmLeads, error: crmLeadError } = await crmLeadQuery;
    if (crmLeadError) throw crmLeadError;
    const crmLeadFacts = {
      source: "Growdash CRM leads",
      status: "confirmed",
      rows: crmLeads?.length || 0,
      by_status: Object.fromEntries(Array.from(new Set((crmLeads || []).map((lead) => lead.status))).map((value) => [value, (crmLeads || []).filter((lead) => lead.status === value).length])),
      by_source: Object.fromEntries(Array.from(new Set((crmLeads || []).map((lead) => lead.source_provider))).map((value) => [value, (crmLeads || []).filter((lead) => lead.source_provider === value).length])),
      tracking_rows: (crmLeads || []).filter((lead) => lead.utm_source || lead.utm_campaign).length,
      period: { start_date: startDate, end_date: endDate },
    };
    // RD and sales are loaded in the same account/funnel scope as the Meta
    // facts above. This keeps seller ranking and revenue grounded in the
    // canonical CRM materialization instead of a client-side placeholder.
    const rdDealRows: any[] = [];
    if (accountIds.length) {
      // Keep a small timezone safety margin, then apply the canonical civil
      // period filter below. This lets Postgres discard old RD rows instead of
      // transferring the entire account history into the Edge Function.
      const rdStart = startDate ? new Date(`${startDate}T00:00:00.000Z`) : null;
      const rdEnd = endDate ? new Date(`${endDate}T23:59:59.999Z`) : null;
      if (rdStart) rdStart.setUTCDate(rdStart.getUTCDate() - 2);
      if (rdEnd) rdEnd.setUTCDate(rdEnd.getUTCDate() + 2);
      for (let offset = 0; ; offset += 1000) {
        let dealQuery = admin.from("rd_deals")
          .select("rd_deal_id,rd_connection_id,ad_account_id,rd_funnel_id,rd_stage_name,win,amount_total,amount_total_effective,deal_owner_name,lead_created_at,closed_at,stage_updated_at,updated_at")
          .in("ad_account_id", accountIds);
        if (rdStart && rdEnd) {
          const from = rdStart.toISOString();
          const to = rdEnd.toISOString();
          dealQuery = dealQuery
            .or(`lead_created_at.gte.${from},closed_at.gte.${from},stage_updated_at.gte.${from}`)
            .or(`lead_created_at.lte.${to},closed_at.lte.${to},stage_updated_at.lte.${to}`);
        }
        const { data, error } = await dealQuery.range(offset, offset + 999);
        if (error) throw error;
        rdDealRows.push(...(data || []));
        if (!data || data.length < 1000) break;
      }
    }
    const scopedDeals = rdDealRows.filter((deal) => {
      const directAccountMatch = accountIds.includes(deal.ad_account_id);
      const funnelMatch = funnelIds.includes(deal.rd_funnel_id);
      const scopeMatch = funnelIds.length
        ? (deal.rd_funnel_id ? funnelMatch && directAccountMatch : directAccountMatch)
        : directAccountMatch;
      if (!scopeMatch) return false;
      const dateValue = isCanonicalWonDeal(deal) ? (deal.closed_at || deal.stage_updated_at) : deal.lead_created_at;
      const accountTimezone = (accounts || []).find((account) => account.id === deal.ad_account_id)?.timezone_name || workspace.timezone || "America/Sao_Paulo";
      return inCivilPeriod(dateValue, startDate, endDate, accountTimezone);
    });
    const uniqueDeals = Array.from(new Map(scopedDeals.filter((deal) => deal.rd_deal_id).map((deal) => [`${deal.rd_connection_id || deal.ad_account_id}:${deal.rd_deal_id}`, deal])).values());
    const saleRows: any[] = [];
    for (let offset = 0; ; offset += 1000) {
      let query = admin.from("sales").select("id,workspace_id,ad_account_id,rd_funnel_id,rd_deal_id,status,quantity,net_revenue,sale_date,source_provider,source_record_id,updated_at")
        .eq("workspace_id", workspace.id);
      if (accountIds.length && !funnelIds.length) query = query.in("ad_account_id", accountIds);
      if (startDate) query = query.gte("sale_date", startDate);
      if (endDate) query = query.lte("sale_date", endDate);
      const { data, error } = await query.range(offset, offset + 999);
      if (error) throw error;
      saleRows.push(...(data || []));
      if (!data || data.length < 1000) break;
    }
    const scopedSales = resolveSalesScope({ workspaceId: workspace.id, funnelIds, accountIds, sales: saleRows });
    const uniqueSales = Array.from(new Map(scopedSales.map((sale) => [sale.source_provider && sale.source_record_id ? `${sale.source_provider}:${sale.source_record_id}` : sale.id, sale])).values());
    const dealByProviderId = new Map(uniqueDeals.map((deal) => [deal.rd_deal_id, deal]));
    const sellerMap = new Map<string, { sales: number; revenue: number }>();
    uniqueSales.filter((sale) => String(sale.status).toLowerCase() === "confirmed").forEach((sale) => {
      const seller = dealByProviderId.get(sale.rd_deal_id)?.deal_owner_name || "Sem responsável";
      const current = sellerMap.get(seller) || { sales: 0, revenue: 0 };
      current.sales += Number(sale.quantity || 1);
      current.revenue += Number(sale.net_revenue || 0);
      sellerMap.set(seller, current);
    });
    const sellerRanking = [...sellerMap.entries()]
      .map(([seller, values]) => ({ seller, ...values }))
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 20);
    const confirmedSales = uniqueSales.filter((sale) => String(sale.status).toLowerCase() === "confirmed");
    const rdFacts = {
      source: "RD Station deals",
      status: "confirmed",
      rows: uniqueDeals.length,
      won_deals: uniqueDeals.filter(isCanonicalWonDeal).length,
      pipeline: uniqueDeals.reduce((sum, deal) => sum + Number(deal.amount_total_effective ?? deal.amount_total ?? 0), 0),
      period: { start_date: startDate, end_date: endDate },
    };
    const salesFacts = {
      source: "Growdash sales canonical",
      status: "confirmed",
      rows: confirmedSales.length,
      quantity: confirmedSales.reduce((sum, sale) => sum + Number(sale.quantity || 1), 0),
      revenue: confirmedSales.reduce((sum, sale) => sum + Number(sale.net_revenue || 0), 0),
      seller_ranking: sellerRanking,
      period: { start_date: startDate, end_date: endDate },
    };
    const factsForModel = {
      retrieved_at: new Date().toISOString(),
      retrieval: {
        mode: "structured_facts",
        source_of_truth: ["insights", "insight_actions", "crm_leads", "rd_deals", "sales"],
        history_is_non_factual: true,
      },
      spend: insightsSnapshotAvailable ? facts.spend : null,
      impressions: insightsSnapshotAvailable ? facts.impressions : null,
      clicks: insightsSnapshotAvailable ? facts.clicks : null,
      insights_status: insightsConfirmed ? "confirmed" : insightsSnapshotAvailable ? "stale" : "empty",
      leads: leadsSnapshotAvailable ? facts.leads : null,
      leads_status: leadActionSnapshotAvailable ? "confirmed" : leadsSnapshotAvailable ? "stale" : "empty",
      lead_definition: "por conta/anúncio/dia e janela de atribuição: selecionar o primeiro alias presente por prioridade canônica em cada grupo (formulário, site, conversa) e somar apenas os três grupos distintos; nunca usar insights.leads",
      rows: facts.rows,
      action_rows: actionRowCount,
      attribution_window_by_account: Object.fromEntries((accounts || []).map((account) => [account.id, account.attribution_window || "account_default"])),
      timezone_by_account: Object.fromEntries((accounts || []).map((account) => [account.id, account.timezone_name || "America/Sao_Paulo"])),
      crm_leads: crmLeadFacts,
      rd_deals: rdFacts,
      sales: salesFacts,
    };
    const sourceNote = [
      { type: "meta", reference: "insights", label: insightsConfirmed ? `${facts.rows} linhas confirmadas de entrega Meta` : insightsSnapshotAvailable ? `${facts.rows} linhas do último snapshot de entrega Meta; atualização pendente` : "Não há dados disponíveis ainda para entrega Meta neste recorte" },
      { type: "meta", reference: "insight_actions", label: leadActionSnapshotAvailable ? `${actionRowCount} linhas de ações Meta canônicas; cobertura confirmada` : leadsSnapshotAvailable ? `${actionRowCount} linhas do último snapshot de ações Meta; atualização pendente` : "Não há dados disponíveis ainda para ações de lead Meta neste recorte" },
      { type: "crm", reference: "crm_leads", label: `${crmLeadFacts.rows} leads do CRM próprio no período; rastreamento em ${crmLeadFacts.tracking_rows} registro(s)` },
      { type: "rd", reference: "rd_deals", label: `${rdFacts.rows} negócios RD no período; ${rdFacts.won_deals} ganho(s)` },
      { type: "sales", reference: "sales", label: `${salesFacts.rows} venda(s) confirmada(s); ${salesFacts.quantity} unidade(s) e R$ ${salesFacts.revenue.toFixed(2)}` },
    ];
    const scopeLabel = `${startDate || "período disponível"} a ${endDate || "hoje"}`;
    const roleFocus: Record<string, string> = { ceo: "orquestre prioridades entre áreas", marketing: "analise mídia, criativos e aquisição", commercial: "analise pipeline, follow-up e conversão", finance: "analise receita, margem e caixa", legal: "analise permissões, riscos e conformidade", growth: "conecte metas, conversão, receita e alavancas de escala", designer: "analise mensagem, criativos e consistência visual", strategist: "transforme sinais em playbooks, automações e próximos passos" };
    const system = `Você é o agente ${agent.name} da Growdash, departamento ${agent.department || role}; sua responsabilidade é ${roleFocus[role] || "analisar a operação"}. Responda em português do Brasil. Escopo: ${scopeLabel}. Conta(s) Meta: ${accountIds.join(", ") || "nenhuma conta selecionada"}. Funil(is) RD: ${funnelIds.join(", ") || "não filtrado"}. Use somente os fatos fornecidos. Quando insights_status ou leads_status for stale, use o último snapshot fornecido e avise discretamente que a atualização está pendente; quando for empty, diga exatamente "Não há dados disponíveis ainda" para esse bloco, sem inventar zero. Nunca use os termos "Indisponível" ou "Não foi possível" para descrever métricas. Nunca use leads legado. Diferencie Meta, RD e CRM próprio; não atribua dados de CRM à Meta. Para vendas e ranking, use somente sales.revenue, sales.quantity e sales.seller_ranking; para negócios e pipeline, use rd_deals. Nunca invente zero. O histórico da conversa é contexto de linguagem, nunca fonte factual. Você pode analisar e preparar recomendações, mas não promete executar alterações. Fatos recuperados: ${JSON.stringify(factsForModel)}.`;
    const model = await callModel([{ role: "system", content: system }, ...safeHistory, { role: "user", content: question }]);
    const userMessage = await admin.from("agent_office_messages").insert({ workspace_id: workspace.id, agent_id: agent.id, conversation_id: conversationId, role: "user", content: question, sources: [], scope: { accountIds, funnelIds, startDate, endDate } }).select("id").single();
    const agentMessage = await admin.from("agent_office_messages").insert({ workspace_id: workspace.id, agent_id: agent.id, conversation_id: conversationId, role: "agent", content: model.content, sources: sourceNote, scope: { accountIds, funnelIds, startDate, endDate } }).select("id,created_at").single();
    await admin.from("agent_office_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
    if (userMessage.error || agentMessage.error) throw userMessage.error || agentMessage.error;
    return json({ conversationId, agent: { id: agent.id, name: agent.name, role: agent.role }, message: { id: agentMessage.data?.id, role: "agent", content: model.content, sources: sourceNote, createdAt: agentMessage.data?.created_at }, configured: model.configured, facts: factsForModel, status: model.configured ? "answered" : "queued" });
  } catch (error) {
    console.error("agent-office-chat", error);
    return json({ error: "AGENT_CHAT_FAILED", detail: (error as Error).message.slice(0, 160) }, 500);
  }
});
