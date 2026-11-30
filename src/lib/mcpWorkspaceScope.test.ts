import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validateMcpMetaTrafficScope } from "./mcpWorkspaceScope";

const metaTrafficSource = readFileSync(new URL("../../supabase/functions/meta-traffic-mcp/index.ts", import.meta.url), "utf8");

const userA = "00000000-0000-4000-8000-000000000001";
const workspaceA = "00000000-0000-4000-8000-000000000011";
const workspaceB = "00000000-0000-4000-8000-000000000012";
const accountA = "00000000-0000-4000-8000-000000000021";
const accountB = "00000000-0000-4000-8000-000000000022";

const memberships = [
  { user_id: userA, workspace_id: workspaceA, status: "active" },
  { user_id: userA, workspace_id: workspaceB, status: "active" },
];

const accounts = [
  { id: accountA, workspace_id: workspaceA },
  { id: accountB, workspace_id: workspaceB },
];

describe("MCP Meta traffic workspace scope", () => {
  it("keeps the cache key bound to the session workspace", () => {
    expect(metaTrafficSource).toContain("function toolCacheKey(userId: string, name: string, args: Record<string, unknown>, sessionWorkspaceId?: string)");
    expect(metaTrafficSource).toContain("${sessionWorkspaceId || \"\"}");
  });

  it("rejects a request for workspace B when the session scope is workspace A", () => {
    expect(() => validateMcpMetaTrafficScope({
      userId: userA,
      workspaceId: workspaceB,
      accountIds: [accountB],
      memberships,
      accounts,
      sessionWorkspaceId: workspaceA,
    })).toThrow("workspace_id não corresponde ao workspace ativo");
  });

  it("allows an active member to request accounts from the declared workspace", () => {
    expect(validateMcpMetaTrafficScope({
      userId: userA,
      workspaceId: workspaceB,
      accountIds: [accountB],
      memberships,
      accounts,
      sessionWorkspaceId: workspaceB,
    })).toEqual([accounts[1]]);
  });

  it("does not let an account without the requested workspace cross the tenant", () => {
    expect(() => validateMcpMetaTrafficScope({
      userId: userA,
      workspaceId: workspaceA,
      accountIds: [accountB],
      memberships,
      accounts,
      sessionWorkspaceId: workspaceA,
    })).toThrow("não pertence ao workspace solicitado");
  });

  it("rejects an inactive or missing workspace membership", () => {
    expect(() => validateMcpMetaTrafficScope({
      userId: userA,
      workspaceId: workspaceB,
      accountIds: [accountB],
      memberships: [{ user_id: userA, workspace_id: workspaceB, status: "disabled" }],
      accounts,
      sessionWorkspaceId: workspaceB,
    })).toThrow("Workspace não autorizado");
  });
});
