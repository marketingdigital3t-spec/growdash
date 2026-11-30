import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { matchingWorkflowAutomations } from "../_shared/automationTrigger.ts";
import { isWahaSelfMessage } from "../_shared/whatsappMessage.ts";
import { scheduleWhatsAppFollowups } from "../_shared/whatsappFollowups.ts";
import { fetchWithTimeout } from "../../../src/lib/syncReliabilityPolicy.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const noSnapshot = (errorCode: string) => ({ error_code: errorCode, retryable: true, snapshot: null, message: "Não há dados disponíveis ainda." });
const persistedSnapshot = (conversationId: string, errorCode: string, messageId?: string) => ({ received: true, conversation_id: conversationId, message_id: messageId, state: "pending_reconciliation", retryable: true, snapshot: { conversation_id: conversationId, message_id: messageId }, error_code: errorCode, message: "Dados recebidos e salvos; integração pendente de reconciliação." });
const sha256 = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), (byte) => byte.toString(16).padStart(2, "0")).join("");
function secretsMatch(received: string | null | undefined, expected: string | null | undefined) {
  const a = new TextEncoder().encode(String(received ?? ""));
  const b = new TextEncoder().encode(String(expected ?? ""));
  if (!a.length || a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}

function textFromMessage(message: Record<string, unknown>) {
  const body = message.body;
  if (typeof body === "string") return body;
  const nested = message._data as Record<string, unknown> | undefined;
  const nestedBody = nested?.body;
  return typeof nestedBody === "string" ? nestedBody : null;
}

Deno.serve(async (req) => {
  const expected = Deno.env.get("WAHA_WEBHOOK_SECRET") || "";
  // Falha fechada: sem segredo configurado não se aceita evento nenhum. Com o
  // guard antigo ("se houver segredo, confira"), um ambiente mal configurado
  // aceitava qualquer POST como mensagem recebida.
  if (!expected) return json({ error: "Webhook não configurado" }, 503);
  if (!secretsMatch(req.headers.get("x-growdash-waha-secret"), expected)) return json({ error: "Não autorizado" }, 401);
  if (req.method !== "POST") return json({ received: true });
  const raw = await req.text();
  let payload: any;
  try {
    payload = JSON.parse(raw || "{}");
  } catch {
    return json({ error: "Payload JSON inválido" }, 400);
  }
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  const sessionName = String(payload.session || payload.me?.id || payload.metadata?.session || "").trim();
  if (!sessionName) return json({ received: true, ignored: "session_missing" });
  const { data: number } = await admin.from("whatsapp_numbers").select("id,workspace_id,ad_account_id,provider,mode,agent_id,waha_session_name").eq("waha_session_name", sessionName).maybeSingle();
  if (!number) return json({ received: true, ignored: "session_unknown" });
  const payloadHash = await sha256(raw);
  // ID precisa ser determinístico: randomUUID() nunca colide, então cada
  // reentrega virava evento novo; usar só payload.event colide entre eventos
  // distintos e descarta mensagem válida. O hash do corpo resolve os dois casos.
  const providerEventId = String(payload.id || payload.payload?.id || payload.payload?.messageId || "").trim();
  const eventId = providerEventId ? `waha:${sessionName}:${providerEventId}` : `waha:${sessionName}:${payloadHash}`;
  const { error: eventError } = await admin.from("whatsapp_webhook_events").insert({ workspace_id: number.workspace_id, provider: "waha", external_event_id: eventId, event_type: String(payload.event || "message"), payload_sha256: payloadHash, payload, status: "received" });
  let retryingExisting = false;
  if (eventError?.code === "23505") {
    const { data: existingEvent, error: existingEventError } = await admin.from("whatsapp_webhook_events").select("status").eq("provider", "waha").eq("external_event_id", eventId).maybeSingle();
    if (existingEventError) return json(noSnapshot("WAHA_EVENT_LOOKUP_FAILED"), 503);
    if (existingEvent?.status === "processed" || existingEvent?.status === "ignored") return json({ received: true, duplicate: true });
    retryingExisting = true;
  }
  if (eventError && !retryingExisting) return json(noSnapshot("WAHA_EVENT_PERSIST_FAILED"), 503);
  if (!String(payload.event || "").includes("message") && payload.event !== "message") {
    const { error: ignoredEventError } = await admin.from("whatsapp_webhook_events").update({ status: "ignored", processed_at: new Date().toISOString() }).eq("provider", "waha").eq("external_event_id", eventId);
    const { error: numberUpdateError } = await admin.from("whatsapp_numbers").update({ status: payload.event === "session.status" && payload.payload?.status === "WORKING" ? "connected" : undefined, last_webhook_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", number.id);
    if (ignoredEventError || numberUpdateError) return json(noSnapshot("WAHA_NON_MESSAGE_UPDATE_FAILED"), 503);
    return json({ received: true, ignored: "non_message" });
  }
  const message = (payload.payload || payload) as Record<string, unknown>;
  if (isWahaSelfMessage(message, payload.me?.id)) {
    const { error: ignoredEventError } = await admin.from("whatsapp_webhook_events").update({ status: "ignored", processed_at: new Date().toISOString() }).eq("provider", "waha").eq("external_event_id", eventId);
    if (ignoredEventError) return noSnapshot("WAHA_SELF_MESSAGE_UPDATE_FAILED");
    return json({ received: true, ignored: "from_me" });
  }
  const from = String((message.from || (message._data as any)?.from || "")).replace(/@c\.us$/, "");
  const id = String(message.id || eventId);
  const body = textFromMessage(message);
  if (!from || from.includes("status@")) return json({ received: true, ignored: "sender_missing" });
  const contactName = String((message.notifyName || (message._data as any)?.notifyName || from)).trim();
  const { data: conversation, error: conversationError } = await admin.from("whatsapp_conversations").upsert({ workspace_id: number.workspace_id, whatsapp_number_id: number.id, ad_account_id: number.ad_account_id, wa_contact_id: from, contact_name: contactName, contact_phone: from, unread_count: 1, last_inbound_at: new Date().toISOString(), last_message_at: new Date().toISOString(), updated_at: new Date().toISOString(), attribution: (message.referral || message.context || {}) }, { onConflict: "whatsapp_number_id,wa_contact_id" }).select("id,assigned_to,attribution").single();
  if (conversationError || !conversation) return json(noSnapshot("WHATSAPP_CONVERSATION_PERSIST_FAILED"), 500);
  const { error: messageError } = await admin.from("whatsapp_messages").upsert({ workspace_id: number.workspace_id, conversation_id: conversation.id, wamid: id, direction: "inbound", message_type: String(message.type || "text"), body, raw: message, sent_at: new Date().toISOString() }, { onConflict: "wamid" });
  if (messageError) return json(persistedSnapshot(conversation.id, "WHATSAPP_MESSAGE_PERSIST_FAILED", id), 500);
  const { error: followupError } = await scheduleWhatsAppFollowups(admin, { workspaceId: number.workspace_id, whatsappNumberId: number.id, conversationId: conversation.id, agentId: number.agent_id, inboundAt: new Date().toISOString() });
  if (followupError) {
    await admin.from("whatsapp_webhook_events").update({ status: "failed", error_message: followupError.message }).eq("provider", "waha").eq("external_event_id", eventId);
    return json(persistedSnapshot(conversation.id, "WAHA_FOLLOWUPS_FAILED", id), 503);
  }
  const { data: automations, error: automationsError } = await admin.from("growdash_automations").select("id,status,trigger_type,trigger_config,workflow_definition").eq("workspace_id", number.workspace_id).eq("status", "active");
  if (automationsError) {
    await admin.from("whatsapp_webhook_events").update({ status: "failed", error_message: automationsError.message }).eq("provider", "waha").eq("external_event_id", eventId);
    return json(persistedSnapshot(conversation.id, "WHATSAPP_AUTOMATIONS_FAILED", id), 503);
  }
  const internalSecret = Deno.env.get("AUTOMATION_INTERNAL_SECRET") || "";
  const results: unknown[] = [];
  for (const automation of matchingWorkflowAutomations(automations || [], { type: "whatsapp_message", id, text: body || "", whatsapp_number_id: number.id, phone_number_id: number.waha_session_name, from })) {
    if (internalSecret.length < 24) continue;
    const response = await fetchWithTimeout(`${Deno.env.get("SUPABASE_URL")}/functions/v1/workflow-execute`, { method: "POST", headers: { "Content-Type": "application/json", "x-growdash-automation-secret": internalSecret }, body: JSON.stringify({ workflow_id: automation.id, mode: "webhook", input: { type: "whatsapp_message", id, text: body, whatsapp_number_id: number.id, ad_account_id: number.ad_account_id, from, raw: message }, idempotency_key: `waha:${automation.id}:${id}` }) }, 15_000);
    if (!response.ok) {
      await admin.from("whatsapp_webhook_events").update({ status: "failed", error_message: `Workflow ${response.status}` }).eq("provider", "waha").eq("external_event_id", eventId);
      return json(persistedSnapshot(conversation.id, "WHATSAPP_AUTOMATION_FAILED", id), 503);
    }
    results.push({ automation_id: automation.id, status: "processed" });
  }
  if (number.mode !== "human" && number.agent_id) {
    const response = await fetchWithTimeout(`${Deno.env.get("SUPABASE_URL")}/functions/v1/whatsapp-agent-reply`, { method: "POST", headers: { "Content-Type": "application/json", "x-growdash-internal-secret": Deno.env.get("AUTOMATION_INTERNAL_SECRET") || "" }, body: JSON.stringify({ conversation_id: conversation.id, trigger_message_id: id }) }, 15_000);
    if (!response.ok) {
      await admin.from("whatsapp_webhook_events").update({ status: "failed", error_message: `Agent ${response.status}` }).eq("provider", "waha").eq("external_event_id", eventId);
      return json(persistedSnapshot(conversation.id, "WHATSAPP_AGENT_FAILED", id), 503);
    }
    results.push({ agent: "queued" });
  }
  const { error: numberUpdateError } = await admin.from("whatsapp_numbers").update({ status: "connected", last_webhook_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("id", number.id);
  if (numberUpdateError) {
    await admin.from("whatsapp_webhook_events").update({ status: "failed", error_message: "Número não atualizado" }).eq("provider", "waha").eq("external_event_id", eventId);
    return json(persistedSnapshot(conversation.id, "WHATSAPP_NUMBER_UPDATE_FAILED", id), 503);
  }
  const { error: eventProcessedError } = await admin.from("whatsapp_webhook_events").update({ status: "processed", processed_at: new Date().toISOString() }).eq("provider", "waha").eq("external_event_id", eventId);
  if (eventProcessedError) return json(persistedSnapshot(conversation.id, "WAHA_EVENT_CONFIRMATION_FAILED", id), 503);
  return json({ received: true, conversation_id: conversation.id, results });
});
