import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const source = (relativePath: string) =>
  readFileSync(fileURLToPath(new URL(relativePath, import.meta.url)), "utf8");

const startSource = source("../../supabase/functions/meta-oauth-start/index.ts");
const callbackSource = source("../../supabase/functions/meta-oauth-callback/index.ts");

describe("Meta OAuth — isolamento por workspace", () => {
  it("persiste o workspace_id ativo no estado OAuth", () => {
    expect(startSource).toMatch(/workspace_id\s*:\s*workspaceMembership\.workspace_id/);
  });

  it("carrega workspace_id do estado sem fallback nulo no callback", () => {
    expect(callbackSource).toContain("select(\"state_hash, user_id, workspace_id, expires_at\")");
    expect(callbackSource).not.toMatch(/workspace_id\s*:\s*workspaceMembership\?\.workspace_id\s*\?\?\s*null/);
  });

  it("trata erro da consulta e rejeita membership ativa ausente", () => {
    expect(callbackSource).toMatch(/data:\s*workspaceMembership,\s*error:\s*membershipError/);
    expect(callbackSource).toMatch(/if\s*\(membershipError\)/);
    expect(callbackSource).toMatch(/if\s*\(!workspaceMembership\)/);
    expect(callbackSource).toContain("workspace ativo não está mais disponível");
  });

  it("rejeita conta Meta já vinculada a outro workspace", () => {
    expect(callbackSource).toContain("existingWorkspaceRows");
    expect(callbackSource).toMatch(/workspace_id\s*!==\s*oauthState\.workspace_id/);
  });

  it("não adota conta legada sem workspace pertencente a outro usuário", () => {
    expect(callbackSource).toContain('select("id,user_id,workspace_id,connection_status,last_sync_success_at")');
    expect(callbackSource).toMatch(/!row\.workspace_id\s*&&\s*row\.user_id\s*===\s*oauthState\.user_id/);
  });

  it("verifica erro ao consumir estado e ao gravar conta", () => {
    expect(callbackSource).toContain("stateDeleteError");
    expect(callbackSource).toContain("saveError");
    expect(callbackSource).toMatch(/if\s*\(saveError\)[\s\S]*?return resultPage\("error"/);
  });
});
