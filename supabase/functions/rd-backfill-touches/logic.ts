export interface CampaignCandidate {
  id: string;
  name: string;
}

function normalize(value: string | null | undefined) {
  return (value ?? "").toString().toLowerCase().replace(/[\s_\-.]+/g, "").trim();
}

/** Returns a campaign only when the normalized name match is unambiguous. */
export function matchCampaignId(campaigns: CampaignCandidate[], utmCampaign: string | null) {
  if (!utmCampaign) return null;
  const normalizedUtm = normalize(utmCampaign);
  if (!normalizedUtm) return null;

  const exact = campaigns.filter((campaign) => normalize(campaign.name) === normalizedUtm);
  if (exact.length === 1) return exact[0].id;
  if (exact.length > 1) return null;

  const partial = campaigns.filter((campaign) => {
    const name = normalize(campaign.name);
    return name !== "" && (name.includes(normalizedUtm) || normalizedUtm.includes(name));
  });
  return partial.length === 1 ? partial[0].id : null;
}

export interface TouchDeleteScope {
  rdDealId: string;
  adAccountId: string;
  rdConnectionId?: string | null;
}

export function buildTouchDeleteScope(scope: TouchDeleteScope) {
  return {
    rd_deal_id: scope.rdDealId,
    ad_account_id: scope.adAccountId,
    ...(scope.rdConnectionId ? { rd_connection_id: scope.rdConnectionId } : {}),
  };
}
