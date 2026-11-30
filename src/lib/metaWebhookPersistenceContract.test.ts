import { readFileSync } from "node:fs";

describe("meta webhook persistence errors", () => {
  const source = readFileSync("supabase/functions/meta-webhook/index.ts", "utf8");

  function assertErrorIsCheckedAfter(call: string, errorName: string, fromIndex = 0) {
    const callStart = source.indexOf(call, fromIndex);
    const errorCheck = source.indexOf(`if (${errorName})`, callStart);
    expect(callStart).toBeGreaterThanOrEqual(0);
    expect(errorCheck).toBeGreaterThan(callStart);
    return callStart;
  }

  it("throws when failed-event outbox or dead-letter persistence fails", () => {
    for (const [table, errorName] of [
      ["sync_event_outbox", "outboxError"],
      ["sync_event_dead_letters", "deadLetterError"],
    ]) {
      const call = `const { error: ${errorName} } = await admin.from("${table}").upsert`;
      const callStart = source.indexOf(call);
      expect(callStart).toBeGreaterThanOrEqual(0);
      const errorThrow = source.indexOf(`if (${errorName}) throw ${errorName};`, callStart);
      expect(errorThrow).toBeGreaterThan(callStart);
    }
  });

  it("checks every terminal event-state update before returning success", () => {
    const processedLeadCall = ".update({ processed_at: new Date().toISOString(), error_message: null }).eq(\"id\", data.id);";
    expect(source).toContain('const terminalPersistenceError = new Error');
    expect(source).toContain('terminalPersistenceError.name = "MetaWebhookPersistenceError"');
    expect(source).toMatch(/const retryable = error instanceof Error && error\.name === "MetaWebhookPersistenceError"/);
    const processedLeadAt = assertErrorIsCheckedAfter(processedLeadCall, "processedUpdateError");
    const failedAt = assertErrorIsCheckedAfter(".update({ error_message: message }).eq(\"id\", data.id);", "failedUpdateError", processedLeadAt + processedLeadCall.length);
    assertErrorIsCheckedAfter(processedLeadCall, "processedMessagingUpdateError", failedAt + 1);
  });
});
