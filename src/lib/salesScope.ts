export type SalesScopeRow = {
  workspace_id?: string | null;
  rd_funnel_id?: string | null;
  ad_account_id?: string | null;
};

export type FunnelScopeRow = {
  id: string;
  ad_account_id?: string | null;
  rd_connection_id?: string | null;
};

export function resolveAuthorizedFunnelIds({
  funnels,
  connectionIds,
  workspaceAccountIds,
}: {
  funnels: FunnelScopeRow[];
  connectionIds: ReadonlySet<string>;
  workspaceAccountIds: ReadonlySet<string>;
}) {
  return new Set(funnels.filter((funnel) => {
    const hasAuthorizedConnection = Boolean(funnel.rd_connection_id && connectionIds.has(funnel.rd_connection_id));
    const hasAuthorizedAccount = Boolean(funnel.ad_account_id && workspaceAccountIds.has(funnel.ad_account_id));
    return hasAuthorizedConnection || hasAuthorizedAccount;
  }).map((funnel) => funnel.id));
}

export type SalesScopeOptions<T extends SalesScopeRow> = {
  workspaceId: string;
  funnelIds: string[];
  accountIds?: string[];
  sales: T[];
};

/** Apply tenant isolation before the legacy account/funnel compatibility rule. */
export function resolveSalesScope<T extends SalesScopeRow>({ workspaceId, funnelIds, accountIds = [], sales }: SalesScopeOptions<T>) {
  return sales.filter((sale) => {
    if (sale.workspace_id !== workspaceId) return false;
    const directAccountMatch = Boolean(sale.ad_account_id && accountIds.includes(sale.ad_account_id));
    const funnelMatch = Boolean(sale.rd_funnel_id && funnelIds.includes(sale.rd_funnel_id));
    return funnelIds.length
      ? (sale.rd_funnel_id ? funnelMatch && (!sale.ad_account_id || directAccountMatch) : directAccountMatch)
      : directAccountMatch;
  });
}
