import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("supabase/functions/whatsapp-send/index.ts", "utf8");

describe("GRO-WHATSAPP-002 — whatsapp-send confirma persistência", () => {
  it("verifica o insert da mensagem antes de responder sucesso", () => {
    const insertStart = source.indexOf('admin.from("whatsapp_messages").insert');
    const declarationStart = source.lastIndexOf("const { error: messageError }", insertStart);
    const insertEnd = source.indexOf("await cancelWhatsAppFollowups", insertStart);
    const block = source.slice(declarationStart, insertEnd);

    expect(insertStart).toBeGreaterThanOrEqual(0);
    expect(declarationStart).toBeGreaterThanOrEqual(0);
    expect(block).toMatch(/const\s+\{\s*error:\s*messageError\s*\}\s*=\s*await/);
    expect(block).toMatch(/if\s*\(messageError\)/);
    expect(block).toMatch(/sent:\s*false/);
    expect(block).toMatch(/uncertain/);
  });

  it("verifica a atualização da conversa antes de confirmar sent", () => {
    const updateStart = source.indexOf('admin.from("whatsapp_conversations").update');
    const declarationStart = source.lastIndexOf("const { data: updatedConversation, error: conversationError }", updateStart);
    const returnStart = source.indexOf("return json({ sent: true", updateStart);
    const block = source.slice(declarationStart, returnStart);

    expect(updateStart).toBeGreaterThanOrEqual(0);
    expect(declarationStart).toBeGreaterThanOrEqual(0);
    expect(block).toMatch(/const\s+\{\s*data:\s*updatedConversation,\s*error:\s*conversationError\s*\}\s*=\s*await/);
    expect(block).toMatch(/\.select\("id"\)\.maybeSingle\(\)/);
    expect(block).toMatch(/if\s*\(conversationError\s*\|\|\s*!updatedConversation\)/);
    expect(block).toMatch(/sent:\s*false/);
    expect(block).toMatch(/uncertain/);
  });

  it("reconcilia wamid existente antes de permitir novo envio", () => {
    expect(source).toMatch(/from\("whatsapp_messages"\)[\s\S]*?select\("wamid,conversation_id,workspace_id"\)[\s\S]*?\.eq\("wamid",\s*wamid\)/);
  });

  it("não aceita wamid já persistido em outra conversa ou workspace", () => {
    expect(source).toMatch(/existingMessage\.conversation_id\s*!==\s*conversation\.id/);
    expect(source).toMatch(/existingMessage\.workspace_id\s*!==\s*conversation\.workspace_id/);
    expect(source).toMatch(/O identificador retornado pelo provedor já está associado a outra conversa/);
  });

  it("não fabrica wamid quando o provedor não o retorna", () => {
    expect(source).toMatch(/const\s+wamid\s*=\s*result\.messages\?\.\[0\]\?\.id\s*\|\|\s*result\.id\s*\|\|\s*result\.messageId;/);
    expect(source).toMatch(/if\s*\(!wamid\)[\s\S]*?status:\s*"uncertain"/);
    expect(source).not.toContain("crypto.randomUUID()");
  });
});
