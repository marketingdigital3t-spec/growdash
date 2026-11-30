import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { cancelWhatsAppFollowups } from "../_shared/whatsappFollowups.ts";
import { secretsMatch } from "../_shared/secretsMatch.ts";
import { fetchWithTimeout } from "../../../src/lib/syncReliabilityPolicy.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const expected = Deno.env.get("AUTOMATION_INTERNAL_SECRET") || "";
  const provided = req.headers.get("x-growdash-automation-secret") || "";
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
  let cronAuthorized = false;
  const cronHeader = req.headers.get("x-cron-secret") || "";
  if (cronHeader) {
    const { data: config } = await admin.schema("private").from("daily_incremental_sync_config").select("cron_secret").eq("singleton", true).maybeSingle();
    cronAuthorized = !!config?.cron_secret && secretsMatch(cronHeader, config.cron_secret);
  }
  if (!(expected.length >= 24 && secretsMatch(provided, expected)) && !cronAuthorized) return json({ error: "Não autorizado" }, 401);
  const now = new Date().toISOString();
  // Processing is a lease only after provider idempotency exists. Reopening a
  // timed-out claim can duplicate a message that the provider already accepted,
  // so uncertain claims remain visible for reconciliation instead of retrying
  // silently.
  const { data: due, error: dueError } = await admin.from("whatsapp_followups").select("id,workspace_id,conversation_id,whatsapp_number_id,agent_id,sequence_no").eq("status", "pending").lte("scheduled_at", now).order("scheduled_at").limit(100);
  if (dueError) return json({ error: "Fila de follow-ups indisponível", error_code: "WHATSAPP_FOLLOWUP_QUEUE_UNAVAILABLE" }, 503);
  const results: unknown[] = [];
  for (const followup of due || []) {
    const claimed = await admin.from("whatsapp_followups").update({ status: "processing", updated_at: now }).eq("id", followup.id).eq("status", "pending").select("id").maybeSingle();
    if (claimed.error) {
      results.push({ id: followup.id, status: "uncertain", error: "Não foi possível confirmar o claim do follow-up." });
      continue;
    }
    if (!claimed.data?.id) continue;
    const { data: conversation } = await admin.from("whatsapp_conversations").select("id,workspace_id,wa_contact_id,last_inbound_at,last_outbound_at,whatsapp_number_id").eq("id", followup.conversation_id).maybeSingle();
    const { data: number } = await admin.from("whatsapp_numbers").select("id,provider,phone_number_id,access_token,waha_session_name,mode,agent_id").eq("id", followup.whatsapp_number_id).maybeSingle();
    if (!conversation || !number || number.mode === "human") { await admin.from("whatsapp_followups").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing"); await cancelWhatsAppFollowups(admin, followup.conversation_id); continue; }
    if (conversation.last_outbound_at && conversation.last_inbound_at && new Date(conversation.last_outbound_at) > new Date(conversation.last_inbound_at)) { await admin.from("whatsapp_followups").update({ status: "cancelled", updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing"); await cancelWhatsAppFollowups(admin, followup.conversation_id); continue; }
    try {
      const response = await fetchWithTimeout(`${Deno.env.get("SUPABASE_URL")}/functions/v1/whatsapp-agent-reply`, { method: "POST", headers: { "Content-Type": "application/json", "x-growdash-internal-secret": expected }, body: JSON.stringify({ conversation_id: conversation.id, followup_id: followup.id }) }, 15_000);
      const payload = await response.json().catch(() => ({}));
      if (response.ok && (payload?.sent || payload?.handoff || payload?.skipped)) {
        const status = payload?.skipped ? "cancelled" : "sent";
        const providerMessageId = Array.isArray(payload?.provider_message_ids) ? String(payload.provider_message_ids[0] || "") || null : String(payload?.provider_message_id || "") || null;
        const { data: persisted, error: persistError } = await admin.from("whatsapp_followups").update({ status, provider_message_id: providerMessageId, updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing").select("id").maybeSingle();
        if (persistError || !persisted) {
          const { data: reconciled, error: reconciliationError } = providerMessageId
            ? await admin.from("whatsapp_messages").select("wamid").eq("conversation_id", conversation.id).eq("wamid", providerMessageId).maybeSingle()
            : { data: null, error: null };
          if (reconciliationError || !reconciled) {
            results.push({ id: followup.id, status: "uncertain", error: "O envio foi aceito, mas a persistência do follow-up exige reconciliação." });
            continue;
          }
          const { data: retryPersisted, error: retryPersistError } = await admin.from("whatsapp_followups").update({ status, provider_message_id: providerMessageId, updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing").select("id").maybeSingle();
          if (retryPersistError || !retryPersisted) {
            results.push({ id: followup.id, status: "uncertain", error: "A persistência do follow-up continua incerta." });
            continue;
          }
        }
        results.push({ id: followup.id, status });
      } else if (payload?.status === "uncertain") {
        const errorText = typeof payload?.error === "string" ? payload.error : `HTTP ${response.status}`;
        await admin.from("whatsapp_followups").update({ error_message: `[UNCERTAIN] ${errorText}`.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing");
        results.push({ id: followup.id, status: "uncertain", error: errorText });
      } else {
        const errorText = typeof payload?.error === "string" ? payload.error : `HTTP ${response.status}`;
        await admin.from("whatsapp_followups").update({ status: "failed", error_message: errorText.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing");
        results.push({ id: followup.id, status: "failed" });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha ao executar o follow-up.";
      await admin.from("whatsapp_followups").update({ error_message: `[UNCERTAIN] ${message}`.slice(0, 500), updated_at: new Date().toISOString() }).eq("id", followup.id).eq("status", "processing");
      results.push({ id: followup.id, status: "uncertain", error: message });
    }
  }
  return json({ processed: results.length, results });
});
