import type { InsightRow } from "@/hooks/useInsights";
import { resolveLeadAttribution, type AttributionMatchMethod } from "@/lib/leadAttributionResolver";

export type RDDealAttributionLike = {
  ad_account_id?: string | null;
  meta_campaign_id?: string | null;
  meta_adset_id?: string | null;
  meta_ad_id?: string | null;
  meta_campaign_name?: string | null;
  meta_adset_name?: string | null;
  meta_ad_name?: string | null;
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_content?: string | null;
  utm_id?: string | null;
  utm_source?: string | null;
};

export function resolveRDDealAttribution(deal: RDDealAttributionLike, insights: InsightRow[]) {
  const resolved = resolveLeadAttribution(deal, insights);
  const persistedId = Boolean(deal.meta_campaign_id || deal.meta_adset_id || deal.meta_ad_id);
  const matchMethod: AttributionMatchMethod = persistedId ? "id" : resolved.matchMethod;
  return {
    ...resolved,
    matchMethod,
    campaignName: deal.meta_campaign_name || resolved.campaignName,
    adsetName: deal.meta_adset_name || resolved.adsetName,
    adName: deal.meta_ad_name || resolved.adName,
  };
}

export function findUniqueCampaignByName<T extends { campaign_id?: string | null; campaign_name?: string | null }>(name: string | null | undefined, rows: T[]) {
  const normalize = (value: string) => value.trim().toLocaleLowerCase("pt-BR");
  const needle = String(name ?? "").trim();
  if (!needle) return { row: null, ambiguous: false };
  const candidates = rows.filter((row) => {
    const candidate = String(row.campaign_name ?? "").trim();
    const id = String(row.campaign_id ?? "").trim();
    return candidate && (normalize(candidate) === normalize(needle) || normalize(candidate).includes(normalize(needle)) || normalize(needle).includes(normalize(candidate)) || id === needle);
  });
  const unique = Array.from(new Map(candidates.map((row) => [row.campaign_id || row.campaign_name, row])).values());
  return { row: unique.length === 1 ? unique[0] : null, ambiguous: unique.length > 1 };
}
