export type WorkspaceMembership = {
  workspace_id: string;
  status: "active" | "invited" | "disabled";
};

export type MembershipQueryResult = {
  data: WorkspaceMembership | null;
  error: { message?: string } | null;
};

export type MembershipResolution =
  | { ok: true; workspaceId: string }
  | { ok: false; reason: "query_error" | "not_active"; message: string };

export function resolveWorkspaceMembership(result: MembershipQueryResult): MembershipResolution {
  if (result.error) {
    return {
      ok: false,
      reason: "query_error",
      message: result.error.message || "Não foi possível consultar a associação ao workspace.",
    };
  }

  if (!result.data || result.data.status !== "active") {
    return {
      ok: false,
      reason: "not_active",
      message: "Usuário não pertence a nenhum workspace ativo.",
    };
  }

  return { ok: true, workspaceId: result.data.workspace_id };
}
