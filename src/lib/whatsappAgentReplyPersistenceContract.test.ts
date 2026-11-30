import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("supabase/functions/whatsapp-agent-reply/index.ts", "utf8");

describe("GRO-WHATSAPP-003 — whatsapp-agent-reply confirma persistência", () => {
  it("reconcilia o provider_message_id e trata erro na intenção de envio", () => {
    expect(source).toMatch(/\.select\("wamid,status"\)[\s\S]*?\.eq\("conversation_id",\s*conversation\.id\)[\s\S]*?\.eq\("wamid",\s*providerMessageId\)/);
    expect(source).toMatch(/const\s+\{\s*data:\s*intent,\s*error:\s*intentError\s*\}\s*=\s*await[\s\S]*?\.from\("whatsapp_messages"\)[\s\S]*?\.insert/);
    expect(source).toMatch(/if\s*\(intentError\s*\|\|\s*!intent\)[\s\S]*?racedIntent/);
  });

  it("não confirma sent sem atualizar a conversa com sucesso", () => {
    const returnStart = source.lastIndexOf("return json({ sent: true");
    const block = source.slice(0, returnStart);

    expect(returnStart).toBeGreaterThanOrEqual(0);
    expect(block).toMatch(/const\s+\{\s*error:\s*conversationError\s*\}\s*=\s*await[\s\S]*?\.from\("whatsapp_conversations"\)[\s\S]*?\.update/);
    expect(block).toMatch(/if\s*\(conversationError\)[\s\S]*?status:\s*"uncertain"/);
  });

  it("trata falha ao cancelar follow-ups como estado recuperável", () => {
    expect(source).toMatch(/const\s+\{\s*error:\s*followupError\s*\}\s*=\s*await\s+cancelWhatsAppFollowups/);
    expect(source).toMatch(/if\s*\(followupError\)[\s\S]*?status:\s*"uncertain"/);
  });

  it("inclui a mensagem disparadora na chave das respostas fragmentadas", () => {
    expect(source).toMatch(/const\s+triggerKey\s*=\s*String\(triggerMessage\?\.id\s*\|\|\s*triggerMessageId/);
    expect(source).toMatch(/`reply:\$\{triggerKey\}:\$\{index\}:\$\{parts\.length\}`/);
  });

  it("verifica a persistência em cada caminho que envia mensagem", () => {
    const sendCount = (source.match(/await sendMessage\(/g) || []).length;
    const persistenceCount = (source.match(/deliverAndPersistMessage\(/g) || []).length;

    expect(sendCount).toBeGreaterThan(0);
    expect(persistenceCount).toBeGreaterThanOrEqual(sendCount);
  });
});
