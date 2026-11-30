export type McpWorkspaceMembership = {
  user_id: string;
  workspace_id: string;
  status: string;
};

export type McpScopedAccount = {
  id: string;
  workspace_id: string | null;
};

export type McpMetaTrafficScopeInput = {
  userId: string;
  workspaceId?: string;
  accountIds: string[];
  memberships: McpWorkspaceMembership[];
  accounts: McpScopedAccount[];
  sessionWorkspaceId?: string;
};

export function validateMcpMetaTrafficScope(input: McpMetaTrafficScopeInput) {
  if (!input.workspaceId) throw new Error("workspace_id é obrigatório para esta versão do contrato MCP.");
  if (input.sessionWorkspaceId && input.sessionWorkspaceId !== input.workspaceId) {
    throw new Error("workspace_id não corresponde ao workspace ativo da sessão.");
  }
  const isActiveMember = input.memberships.some((membership) => membership.user_id === input.userId
    && membership.workspace_id === input.workspaceId
    && membership.status === "active");
  if (!isActiveMember) throw new Error("Workspace não autorizado.");
  const requestedIds = new Set(input.accountIds);
  const scopedAccounts = input.accounts.filter((account) => requestedIds.has(account.id));
  if (scopedAccounts.length !== requestedIds.size) throw new Error("Uma ou mais contas não existem.");
  if (scopedAccounts.some((account) => account.workspace_id !== input.workspaceId)) {
    throw new Error("Uma ou mais contas não pertence ao workspace solicitado.");
  }
  return scopedAccounts;
}
