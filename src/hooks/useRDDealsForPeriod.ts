import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { isWonRDStageName } from "@/lib/rdDealStatus";
import { isCanonicalWonDealInPeriod, saoPauloDayBounds } from "@/lib/canonicalMetrics";
import { canQueryResolvedRDAccountScope, isDealInRDAccountOrFunnelScope, isRDDealInScopePeriod } from "@/lib/rdQueryScope";
import { NO_LINKED_RD_FUNNEL_SCOPE_ID } from "@/lib/rdAccountScope";
import { withRequestTimeout } from "@/lib/resilience";
import { businessDateKey } from "@/lib/businessDate";
import { useResolvedRDAccountFunnelScope } from "@/hooks/useResolvedRDAccountFunnelScope";
import { useAuth } from "@/contexts/AuthContext";
import { readLocalCache, writeLocalCache } from "@/lib/localCache";
import { shouldRefetchSnapshotOnMount } from "@/lib/queryRefreshPolicy";

/**
 * RD period reads can legitimately span the full historical snapshot (the
 * "Máximo" dashboard range) and return a wide, attribution-rich row shape.
 * A 2.5s client cutoff turned a slow but valid PostgREST read into a false
 * provider failure. Keep the cached snapshot visible while allowing the
 * bounded paginated query enough time to complete under normal load.
 */
// A wide RD row includes attribution JSON and can take longer than a small
// PostgREST read when the database is reconciling provider writes. The query
// below is split into indexed timestamp ranges, so this budget only prevents
// a genuinely unavailable database from blocking the dashboard forever.
const RD_ANALYTICS_TIMEOUT_MS = 30_000;

export interface RDDealLite {
  id: string;
  rd_deal_id: string;
  rd_connection_id?: string | null;
  ad_account_id: string | null;
  rd_funnel_id: string | null;
  rd_stage_id: string | null;
  rd_stage_name: string | null;
  rd_stage_order: number | null;
  stage_bucket: string;
  win: boolean;
  lost_reason: string | null;
  amount_total: number | null;
  amount_total_effective?: number | null;
  amount_total_original?: number | null;
  amount_total_manual?: number | null;
  manual_override_enabled?: boolean;
  manual_override_reason?: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  utm_id?: string | null;
  meta_lead_id?: string | null;
  meta_form_id?: string | null;
  meta_campaign_id?: string | null;
  meta_adset_id?: string | null;
  meta_ad_id?: string | null;
  meta_campaign_name?: string | null;
  meta_adset_name?: string | null;
  meta_ad_name?: string | null;
  meta_form_name?: string | null;
  meta_platform?: string | null;
  meta_placement?: string | null;
  meta_is_organic?: boolean | null;
  meta_attribution_status?: string | null;
  meta_attribution_method?: string | null;
  manual_tracking?: Record<string, string | boolean | null> | null;
  manual_tracking_updated_at?: string | null;
  contact_name: string | null;
  contact_email: string | null;
  lead_state: string | null;
  lead_city: string | null;
  lead_created_at: string | null;
  stage_updated_at: string | null;
  closed_at: string | null;
  rd_product_name: string | null;
  source?: string | null;
  campaign?: string | null;
  deal_owner_name: string | null;
  first_touch_utm_campaign: string | null;
  last_touch_utm_campaign: string | null;
  rd_campaign_name: string | null;
  custom_fields?: Record<string, string> | null;
  raw?: Record<string, unknown> | null;
  updated_at?: string | null;
}

/**
 * A deal is an RD resource, not a pipeline card. If an integration was
 * relinked or a historical sync retried, a repeated copy must never double a
 * consolidated KPI. Keep the most recently updated representation of each RD
 * deal so all pages use the same set semantics.
 */
export function dedupeRDDeals<T extends RDDealLite>(rows: T[]) {
  const unique = new Map<string, T>();
  for (const row of rows) {
    // A provider identity is required for a CRM fact. Rows without
    // rd_deal_id are incomplete sync artifacts and must not inflate a lead
    // count or be treated as independent deals by their local row id.
    const providerId = String(row.rd_deal_id || "").trim();
    if (!providerId) continue;
    const key = `${row.rd_connection_id || row.ad_account_id || "legacy"}:${providerId}`;
    const current = unique.get(key);
    const rowTime = new Date(row.updated_at || row.stage_updated_at || row.closed_at || row.lead_created_at || 0).getTime();
    const currentTime = current ? new Date(current.updated_at || current.stage_updated_at || current.closed_at || current.lead_created_at || 0).getTime() : -Infinity;
    if (!current || rowTime >= currentTime) unique.set(key, row);
  }
  return Array.from(unique.values());
}

interface Params {
  startDate: Date;
  endDate: Date;
  adAccountId?: string;
  /**
   * Used by multi-account views. Unlike an omitted account filter, this keeps
   * unassigned RD deals out of an advertising-account total.
   */
  adAccountIds?: string[];
  funnelIds?: string[];
  enabled?: boolean;
}

interface WonDealsParams extends Omit<Params, "startDate" | "endDate"> {
  startDate?: Date;
  endDate?: Date;
  allHistory?: boolean;
}

export interface RDCRMQueryScope {
  adAccountId?: string;
  adAccountIds?: string[];
  funnelIds?: string[];
  startDate?: Date;
  endDate?: Date;
  dateScope?: "pipeline" | "period";
  enabled?: boolean;
}

export function rdLeadCreatedAtRange(startDate?: Date, endDate?: Date) {
  if (!startDate || !endDate) return null;
  const bounds = saoPauloDayBounds(startDate, endDate);
  return { start: bounds.start.toISOString(), end: bounds.end.toISOString() };
}

export function resolveRDServerScope(funnelIds: string[] = [], accountIds: string[] = []) {
  const usableFunnelIds = funnelIds.filter((id) => id !== NO_LINKED_RD_FUNNEL_SCOPE_ID);
  if (usableFunnelIds.length) return { kind: "funnel" as const, ids: usableFunnelIds };
  if (accountIds.length) return { kind: "account" as const, ids: accountIds };
  return { kind: "none" as const, ids: [] as string[] };
}

// Keep the normal CRM payload limited to normalized fields. `raw` contains
// the complete RD response and can be hundreds of megabytes across a
// workspace; detail screens that need it must load it explicitly.
const FIELDS =
  "id, rd_deal_id, rd_connection_id, ad_account_id, rd_funnel_id, rd_stage_id, rd_stage_name, rd_stage_order, stage_bucket, win, lost_reason, amount_total, amount_total_original, amount_total_manual, amount_total_effective, manual_override_enabled, manual_override_reason, source, campaign, utm_source, utm_medium, utm_campaign, utm_content, utm_term, utm_id, meta_lead_id, meta_form_id, meta_campaign_id, meta_adset_id, meta_ad_id, meta_campaign_name, meta_adset_name, meta_ad_name, meta_form_name, meta_platform, meta_placement, meta_is_organic, meta_attribution_status, meta_attribution_method, manual_tracking, manual_tracking_updated_at, contact_name, contact_email, contact_phone, lead_state, lead_city, lead_created_at, stage_updated_at, closed_at, rd_product_name, deal_owner_name, first_touch_utm_campaign, last_touch_utm_campaign, custom_fields, updated_at";

export function useRDDealsForPeriod({ startDate, endDate, adAccountId, adAccountIds, funnelIds, enabled = true }: Params) {
  const { user } = useAuth();
  const rdScope = useResolvedRDAccountFunnelScope({ adAccountId, adAccountIds, funnelIds });
  const resolvedFunnelIds = rdScope.funnelIds;
  const selectedAccountIds = Array.from(new Set([...(adAccountIds ?? []), ...(adAccountId ? [adAccountId] : [])].filter(Boolean)));
  const cacheKey = user?.id
    ? `growdash:rd-deals-period:${user.id}:${businessDateKey(startDate)}:${businessDateKey(endDate)}:${resolvedFunnelIds?.slice().sort().join(",") || "all"}:${selectedAccountIds.slice().sort().join(",") || "all"}`
    : "";
  const cachedPeriodDeals = readLocalCache<RDDealLite[]>(cacheKey);
  const query = useQuery({
    queryKey: [
      "rd_deals_period",
      businessDateKey(startDate),
      businessDateKey(endDate),
      resolvedFunnelIds?.join(",") ?? "all",
      rdScope.accountScoped ? (adAccountIds?.slice().sort().join(",") || adAccountId || "") : "",
    ],
    enabled: enabled && canQueryResolvedRDAccountScope(rdScope.accountScoped, rdScope.loading, resolvedFunnelIds),
    queryFn: async () => {
      if (rdScope.error) throw rdScope.error;
      // Calendar selections are local-midnight dates. Expand the bounds to the
      // complete local days before comparing timestamptz columns; otherwise a
      // custom interval silently drops every deal created later on its end date.
      const bounds = saoPauloDayBounds(startDate, endDate);
      const rangeStart = bounds.start.toISOString();
      const rangeEnd = bounds.end.toISOString();
      const PAGE = 1000;
      const serverScope = resolveRDServerScope(resolvedFunnelIds ?? [], selectedAccountIds);
      const applyServerScope = (query: any) => {
        if (serverScope.kind === "funnel") return query.in("rd_funnel_id", serverScope.ids);
        if (serverScope.kind === "account") return query.in("ad_account_id", serverScope.ids);
        return query;
      };
      const fetchRange = async (buildRange: (query: any) => any) => {
        const rows: RDDealLite[] = [];
        // Each range is independently indexable. This avoids the broad OR
        // predicate that made PostgREST fall back to a slow funnel scan while
        // the database was also processing RD upserts.
        for (let p = 0; ; p++) {
          let query = supabase
            .from("rd_deals")
            .select(FIELDS)
            .order("lead_created_at", { ascending: false });
          query = applyServerScope(buildRange(query));
          const from = p * PAGE;
          const to = from + PAGE - 1;
          const { data, error } = await withRequestTimeout(query.range(from, to), RD_ANALYTICS_TIMEOUT_MS);
          if (error) throw error;
          const batch = ((data ?? []) as any[]).map((d): RDDealLite => ({
            ...d,
            rd_campaign_name: d.last_touch_utm_campaign ?? d.first_touch_utm_campaign ?? d.utm_campaign ?? d.campaign ?? null,
          }));
          rows.push(...batch);
          if (batch.length < PAGE) break;
        }
        return rows;
      };
      const all = [
        ...(await fetchRange((query) => query.eq("win", false).gte("lead_created_at", rangeStart).lte("lead_created_at", rangeEnd))),
        ...(await fetchRange((query) => query.eq("win", true).gte("closed_at", rangeStart).lte("closed_at", rangeEnd))),
        // A terceira query cobre apenas as negociações que a primeira não
        // trouxe: as criadas ANTES do período que tiveram movimentação de
        // etapa dentro dele. Sem essa exclusão, todo negócio aberto criado
        // dentro do período volta duas vezes (pelo lead_created_at e pelo
        // stage_updated_at) e o pipeline do CRM conta negociações que não
        // existem no RD Station.
        ...(await fetchRange((query) =>
          query
            .eq("win", false)
            .is("closed_at", null)
            .lt("lead_created_at", rangeStart)
            .gte("stage_updated_at", rangeStart)
            .lte("stage_updated_at", rangeEnd),
        )),
      ];
      const scoped = all.filter((deal) => isRDDealInScopePeriod(deal, {
        accountIds: [],
        funnelIds: [],
        startDate,
        endDate,
        dateRule: "created_at_for_open_closed_at_for_won",
      }) && (!selectedAccountIds.length || isDealInRDAccountOrFunnelScope(deal, selectedAccountIds, resolvedFunnelIds ?? [])));
      const result = dedupeRDDeals(scoped);
      writeLocalCache(cacheKey, result);
      return result;
    },
    initialData: cachedPeriodDeals,
    initialDataUpdatedAt: cachedPeriodDeals ? 0 : undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    refetchInterval: 15 * 60 * 1000,
    refetchOnMount: shouldRefetchSnapshotOnMount(Boolean(cachedPeriodDeals)),
    refetchOnWindowFocus: false,
    placeholderData: (previousData) => previousData,
    // A retry here would push the selected scope past the three-second budget;
    // the next scope refresh/reconnect is the recovery path.
    retry: 0,
  });
  return {
    ...query,
    resolvedFunnelIds,
    isLoading: query.isLoading || rdScope.loading,
    isFetching: query.isFetching || rdScope.loading,
    isError: query.isError || Boolean(rdScope.error),
    error: query.error ?? rdScope.error,
  };
}

/**
 * Base de faturamento do RD: negócio ganho pertence ao período em que foi
 * fechado. Para integrações antigas que ainda não preenchem `closed_at`, a
 * última alteração de etapa é o fallback para não ocultar vendas reais.
 */
export function useRDWonDealsForPeriod({ startDate, endDate, adAccountId, adAccountIds, funnelIds, allHistory = false, enabled = true }: WonDealsParams) {
  const { user } = useAuth();
  const rdScope = useResolvedRDAccountFunnelScope({ adAccountId, adAccountIds, funnelIds });
  const resolvedFunnelIds = rdScope.funnelIds;
  const selectedAccountIds = Array.from(new Set([...(adAccountIds ?? []), ...(adAccountId ? [adAccountId] : [])].filter(Boolean)));
  const cacheKey = user?.id
    ? `growdash:rd-won-deals-period:${user.id}:${allHistory ? "all-history" : `${businessDateKey(startDate!)}:${businessDateKey(endDate!)}`}:${resolvedFunnelIds?.slice().sort().join(",") || "all"}:${selectedAccountIds.slice().sort().join(",") || "all"}`
    : "";
  const cachedWonDeals = readLocalCache<RDDealLite[]>(cacheKey);
  const query = useQuery({
    queryKey: ["rd_won_deals_period", allHistory ? "all-history" : `${businessDateKey(startDate!)}:${businessDateKey(endDate!)}`, resolvedFunnelIds?.join(",") ?? "all", rdScope.accountScoped ? (adAccountIds?.slice().sort().join(",") || adAccountId || "") : ""],
    enabled: enabled && canQueryResolvedRDAccountScope(rdScope.accountScoped, rdScope.loading, resolvedFunnelIds),
    queryFn: async () => {
      if (rdScope.error) throw rdScope.error;
      if (!allHistory && (!startDate || !endDate)) throw new Error("Informe o período do RD Station.");
      const bounds = !allHistory && startDate && endDate ? saoPauloDayBounds(startDate, endDate) : null;
      const rangeStart = bounds?.start.toISOString();
      const rangeEnd = bounds?.end.toISOString();
      const PAGE = 1000;
      const fetchAll = async (fallbackToStageUpdate: boolean) => {
        let rows: RDDealLite[] = [];
        for (let page = 0; ; page += 1) {
          let query = supabase
            .from("rd_deals")
            .select(FIELDS)
            .order(fallbackToStageUpdate ? "stage_updated_at" : "closed_at", { ascending: false, nullsFirst: false });
          if (!allHistory) {
            query = fallbackToStageUpdate
              ? query.is("closed_at", null).gte("stage_updated_at", rangeStart!).lte("stage_updated_at", rangeEnd!)
              : query.gte("closed_at", rangeStart!).lte("closed_at", rangeEnd!);
          } else if (fallbackToStageUpdate) {
            query = query.is("closed_at", null);
          }
          // RD rows can be linked through a funnel/connection, or directly to
          // the advertising account. Keep both paths in the same account scope
          // so a direct CRM import is not lost when its funnel metadata is
          // missing or still being linked.
          if (resolvedFunnelIds?.length && resolvedFunnelIds[0] !== "__no_linked_rd_funnels__") {
            const funnelFilter = `rd_funnel_id.in.(${resolvedFunnelIds.join(",")})`;
            const accountFilter = selectedAccountIds.length ? `ad_account_id.in.(${selectedAccountIds.join(",")})` : "";
            query = query.or([funnelFilter, accountFilter].filter(Boolean).join(","));
          } else if (selectedAccountIds.length) {
            query = query.in("ad_account_id", selectedAccountIds);
          }
          const { data, error } = await withRequestTimeout(query.range(page * PAGE, (page + 1) * PAGE - 1), RD_ANALYTICS_TIMEOUT_MS);
          if (error) throw error;
          const batch = ((data ?? []) as any[]).map((deal): RDDealLite => ({
            ...deal,
            rd_campaign_name: deal.last_touch_utm_campaign ?? deal.first_touch_utm_campaign ?? deal.utm_campaign ?? deal.campaign ?? null,
          }));
          rows = rows.concat(batch);
          if (batch.length < PAGE) break;
        }
        return rows;
      };
      // PostgREST's nested `or(and(...),and(...))` became unreliable for
      // timestamp filters in production. Fetch the two disjoint ranges
      // explicitly: closed deals first, then the historical fallback.
      const all = (await fetchAll(false)).concat(await fetchAll(true));
      // A won deal without both a close timestamp and a real stage transition
      // has no trustworthy sales date and must remain out of period KPIs.
      const deduped = dedupeRDDeals(all);
      const scoped = deduped.filter((deal) =>
        !selectedAccountIds.length || isDealInRDAccountOrFunnelScope(deal, selectedAccountIds, resolvedFunnelIds ?? []),
      );
      const result = allHistory
        ? scoped.filter((deal) => deal.win || isWonRDStageName(deal.rd_stage_name))
        : scoped.filter((deal) => isCanonicalWonDealInPeriod(deal, startDate!, endDate!));
      writeLocalCache(cacheKey, result);
      return result;
    },
    initialData: cachedWonDeals,
    initialDataUpdatedAt: cachedWonDeals ? 0 : undefined,
    staleTime: 5 * 60 * 1000,
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnMount: shouldRefetchSnapshotOnMount(Boolean(cachedWonDeals)),
    refetchOnWindowFocus: false,
    placeholderData: (previousData) => previousData,
    retry: 0,
  });
  return {
    ...query,
    resolvedFunnelIds,
    isLoading: query.isLoading || rdScope.loading,
    isFetching: query.isFetching || rdScope.loading,
    isError: query.isError || Boolean(rdScope.error),
    error: query.error ?? rdScope.error,
  };
}

/**
 * Base operacional do CRM. Em "pipeline" preserva o histórico completo do
 * RD Station; em "period" aplica o intervalo civil escolhido no calendário.
 * O chamador precisa escolher explicitamente o modo para não misturar os dois
 * escopos na mesma tela.
 */
export function useRDCRMDeals({ adAccountId, adAccountIds, funnelIds, startDate, endDate, dateScope = "pipeline", enabled = true }: RDCRMQueryScope) {
  const { user } = useAuth();
  const rdScope = useResolvedRDAccountFunnelScope({ adAccountId, adAccountIds, funnelIds });
  const resolvedFunnelIds = rdScope.funnelIds;
  const selectedAccountIds = Array.from(new Set([...(adAccountIds ?? []), ...(adAccountId ? [adAccountId] : [])].filter(Boolean))).sort();
  const funnelScope = resolvedFunnelIds?.join(",") ?? "all";
  const dateCacheKey = dateScope === "period" && startDate && endDate
    ? `${businessDateKey(startDate)}:${businessDateKey(endDate)}`
    : "pipeline";
  const cacheKey = user?.id
    ? `growdash:rd-crm-deals:${user.id}:${dateScope}:${dateCacheKey}:${funnelScope}:${selectedAccountIds.join(",") || "all"}`
    : "";
  const cachedDeals = readLocalCache<RDDealLite[]>(cacheKey);
  const query = useQuery({
    queryKey: ["rd_crm_deals", funnelScope, selectedAccountIds.join(","), dateScope, dateScope === "period" && startDate ? businessDateKey(startDate) : null, dateScope === "period" && endDate ? businessDateKey(endDate) : null],
    enabled: enabled && canQueryResolvedRDAccountScope(rdScope.accountScoped, rdScope.loading, resolvedFunnelIds),
    queryFn: async () => {
      if (rdScope.error) throw rdScope.error;
      const periodBounds = dateScope === "period" ? rdLeadCreatedAtRange(startDate, endDate) : null;
      const pageSize = 1_000;
      const usableFunnelIds = (resolvedFunnelIds ?? []).filter((id) => id !== NO_LINKED_RD_FUNNEL_SCOPE_ID);
      const scopeFilters = [
        usableFunnelIds.length ? `rd_funnel_id.in.(${usableFunnelIds.join(",")})` : "",
        // Account-only rows are valid only when they have no funnel yet. Do
        // not reintroduce stale deals from a different local RD pipeline.
        usableFunnelIds.length && selectedAccountIds.length
          ? `and(ad_account_id.in.(${selectedAccountIds.join(",")}),rd_funnel_id.is.null)`
          : selectedAccountIds.length ? `ad_account_id.in.(${selectedAccountIds.join(",")})` : "",
      ].filter(Boolean);
      const applyScope = (query: any) => {
        if (scopeFilters.length > 1) return query.or(scopeFilters.join(","));
        if (usableFunnelIds.length) return query.in("rd_funnel_id", usableFunnelIds);
        if (selectedAccountIds.length) return query.in("ad_account_id", selectedAccountIds);
        return query;
      };
      const rangeBuilders = periodBounds
        ? [
          (query: any) => query.gte("lead_created_at", periodBounds.start).lte("lead_created_at", periodBounds.end),
          (query: any) => query.gte("closed_at", periodBounds.start).lte("closed_at", periodBounds.end),
          (query: any) => query.is("closed_at", null).gte("stage_updated_at", periodBounds.start).lte("stage_updated_at", periodBounds.end),
        ]
        : [(query: any) => query];
      const all: RDDealLite[] = [];

      // Read each indexed timestamp range separately. A single OR over
      // lead_created_at/closed_at/stage_updated_at made PostgREST fall back
      // to a broad scan while RD synchronization was writing the same table,
      // so entering CRM could time out until a manual sync warmed the cache.
      for (const buildRange of rangeBuilders) {
        for (let page = 0; ; page += 1) {
          let query = supabase
            .from("rd_deals")
            .select(FIELDS)
            .order("stage_updated_at", { ascending: false, nullsFirst: false })
            .order("lead_created_at", { ascending: false, nullsFirst: false });
          query = applyScope(buildRange(query));
          const from = page * pageSize;
          const { data, error } = await withRequestTimeout(query.range(from, from + pageSize - 1), RD_ANALYTICS_TIMEOUT_MS);
          if (error) throw error;
          const batch = ((data ?? []) as any[]).map((deal): RDDealLite => ({
            ...deal,
            rd_campaign_name: deal.last_touch_utm_campaign
              ?? deal.first_touch_utm_campaign
              ?? deal.utm_campaign
              ?? deal.campaign
              ?? null,
          }));
          all.push(...batch);
          if (batch.length < pageSize) break;
        }
      }

      const scoped = periodBounds
        ? all.filter((deal) => isRDDealInScopePeriod(deal, {
          accountIds: [],
          funnelIds: [],
          startDate: startDate!,
          endDate: endDate!,
          dateRule: "created_at_for_open_closed_at_for_won",
        }))
        : all;
      const result = dedupeRDDeals(scoped);
      writeLocalCache(cacheKey, result);
      return result;
    },
    initialData: cachedDeals,
    initialDataUpdatedAt: cachedDeals ? 0 : undefined,
    staleTime: 5 * 60 * 1_000,
    gcTime: 24 * 60 * 60 * 1_000,
    refetchOnMount: shouldRefetchSnapshotOnMount(Boolean(cachedDeals)),
    refetchOnWindowFocus: false,
    placeholderData: (previousData) => previousData,
    retry: 0,
  });
  return { ...query, isLoading: query.isLoading || rdScope.loading, isFetching: query.isFetching || rdScope.loading, isError: query.isError || Boolean(rdScope.error), error: query.error ?? rdScope.error };
}

export type LeadBucket = "won" | "lost" | "disqualified" | "qualified" | "open";

const DISQUALIFIED_KEYWORDS = ["desqualif", "não qualif", "nao qualif", "unqualified", "unqualif"];
const QUALIFIED_BUCKETS = new Set(["sql", "opportunity", "client"]);

export function classifyLead(deal: RDDealLite): LeadBucket {
  if (deal.win || isWonRDStageName(deal.rd_stage_name)) return "won";
  const stageName = (deal.rd_stage_name || "").toLowerCase();
  const reason = (deal.lost_reason || "").toLowerCase();
  const isDisqualified =
    DISQUALIFIED_KEYWORDS.some((k) => reason.includes(k)) ||
    DISQUALIFIED_KEYWORDS.some((k) => stageName.includes(k));
  if (deal.stage_bucket === "lost") {
    return isDisqualified ? "disqualified" : "lost";
  }
  if (isDisqualified) return "disqualified";
  if (QUALIFIED_BUCKETS.has(deal.stage_bucket)) return "qualified";
  return "open";
}
