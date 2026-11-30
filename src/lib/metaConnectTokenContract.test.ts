import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveWorkspaceMembership } from "./resolveWorkspaceMembership";

const source = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/meta-connect-token/index.ts", import.meta.url)),
  "utf8",
);

describe("meta-connect-token — contrato de membership", () => {
  it("consulta membership pela coluna status e não pela coluna active", () => {
    expect(source).toMatch(/\.eq\("status",\s*"active"\)/);
    expect(source).not.toMatch(/\.eq\("active",\s*true\)/);
  });

  it("resolve membership antes da chamada externa e trata falhas antes de persistir", () => {
    expect(source).toMatch(/membershipError/);
    expect(source).toMatch(/resolveWorkspaceMembership/);
    expect(source).toMatch(/membershipResolution\.reason\s*===\s*"query_error"/);
    expect(source).toMatch(/conflictError/);
    expect(source).toMatch(/já está vinculada a outro workspace/);
    expect(source).toMatch(/saveError/);
    expect(source).toMatch(/workspace_id:\s*workspaceId/);

    const membershipIndex = source.indexOf('from("workspace_members")');
    const metaCallIndex = source.indexOf("https://graph.facebook.com/");
    expect(membershipIndex).toBeGreaterThan(-1);
    expect(metaCallIndex).toBeGreaterThan(-1);
    expect(membershipIndex).toBeLessThan(metaCallIndex);
  });

  it.each([
    { data: { workspace_id: "workspace-1", status: "active" as const }, error: null, expected: { ok: true, workspaceId: "workspace-1" } },
    { data: { workspace_id: "workspace-1", status: "invited" as const }, error: null, expected: { ok: false, reason: "not_active" } },
    { data: { workspace_id: "workspace-1", status: "disabled" as const }, error: null, expected: { ok: false, reason: "not_active" } },
    { data: null, error: null, expected: { ok: false, reason: "not_active" } },
    { data: null, error: { message: "membership query failed" }, expected: { ok: false, reason: "query_error" } },
  ])("resolve status/resulto: $expected", ({ data, error, expected }) => {
    expect(resolveWorkspaceMembership({ data, error })).toMatchObject(expected);
  });
});
