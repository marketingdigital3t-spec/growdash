// Cron orchestrator: re-syncs recent/open RD deals across all funnels.
// Runs every 30 min via pg_cron. For each active rd_station_crm integration + funnel,
// it picks RD deals updated/created in the last N days OR still in open stages,
// and POSTs them back to rd-sync-deals (in service-role mode) for refresh.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { listAuthorizedRDConnections } from "../_shared/rdConnection.ts";
import { secretsMatch } from "../_shared/secretsMatch.ts";
import { fetchWithTimeout } from "../../../src/lib/syncReliabilityPolicy.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

const RECENT_DAYS = 7;
const PAGE_SIZE = 1000;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  const authHeader = req.headers.get("Authorization") || "";
  const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
  const cronSecret = Deno.env.get("RD_RESYNC_CRON_SECRET") || Deno.env.get("CRON_SECRET");
  // Comparação constant-time: `===` em segredo vaza informação pelo tempo de
  // resposta. O padrão do repositório é `secretsMatch` (usado por mais sete
  // Edge Functions).
  const isService = secretsMatch(bearer, SERVICE_ROLE_KEY);
  const isCron = secretsMatch(req.headers.get("x-cron-secret"), cronSecret);
  if (!isService && !isCron) {
    console.warn("rd-resync-cron: unauthorized caller", {
      hasBearer: Boolean(bearer),
      hasCronSecret: Boolean(req.headers.get("x-cron-secret")),
    });
    return new Response(JSON.stringify({ error: "Unauthorized cron request" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const summary: Array<Record<string, unknown>> = [];
  try {
    const connections = await listAuthorizedRDConnections(admin);
    const { data: blockedConnections } = await admin
      .from("rd_account_connections")
      .select("id,user_id,account_name,status,last_error")
      .neq("status", "connected");
    for (const connection of blockedConnections || []) {
      summary.push({ connection_id: connection.id, user_id: connection.user_id, account_name: connection.account_name, status: connection.status, blocked: true, error: connection.last_error || "Conexão não autorizada" });
    }
    if (connections.length === 0) {
      const blocked = summary.filter((entry) => entry.blocked).length;
      return new Response(JSON.stringify({ ok: blocked === 0, status: blocked === 0 ? "success" : "partial", message: blocked === 0 ? "no RD connections" : "RD connections blocked", blocked, summary }), {
        status: blocked === 0 ? 200 : 207,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: funnels, error: funnelsError } = await admin
      .from("rd_funnels")
      .select("id, user_id, rd_connection_id, rd_funnel_id, name")
      .in("rd_connection_id", connections.map((connection) => connection.id))
      .eq("is_active", true)
      .not("rd_funnel_id", "is", null);
    if (funnelsError) throw funnelsError;

    const cutoff = new Date(Date.now() - RECENT_DAYS * 86400000).toISOString();

    for (const f of funnels || []) {
      try {
        const cursorKey = `rd-resync-cron|${f.id}`;
        const { data: storedCursor, error: cursorError } = await admin
          .from("rd_sync_cursors")
          .select("next_page")
          .eq("scope_key", cursorKey)
          .maybeSingle();
        if (cursorError) throw cursorError;
        const page = Math.max(1, Number(storedCursor?.next_page) || 1);

        // Pull one deterministically ordered page; the durable cursor resumes the next run.
        const { data: rows, error: rowsError } = await admin
          .from("rd_deals")
          .select("rd_deal_id, stage_updated_at, lead_created_at, stage_bucket")
          .eq("rd_funnel_id", f.id)
          .or(`stage_updated_at.gte.${cutoff},lead_created_at.gte.${cutoff},stage_bucket.in.(open,won)`)
          .order("rd_deal_id", { ascending: true })
          .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
        if (rowsError) throw rowsError;
        const ids = (rows || []).map((r: any) => r.rd_deal_id).filter(Boolean);
        if (ids.length === 0) {
          const { error: clearError } = await admin.from("rd_sync_cursors").delete().eq("scope_key", cursorKey);
          if (clearError) throw clearError;
          summary.push({ funnel_id: f.id, name: f.name, dispatched: 0 });
          continue;
        }

        // Materialize the checkpoint before dispatch so the post-dispatch CAS is durable.
        if (!storedCursor) {
          const { error: seedError } = await admin.from("rd_sync_cursors").insert({
            scope_key: cursorKey,
            funnel_id: f.id,
            rd_connection_id: f.rd_connection_id,
            segment: "recent-or-open",
            next_page: page,
            status: "partial",
          });
          if (seedError) throw seedError;
        }

        const resp = await fetchWithTimeout(`${SUPABASE_URL}/functions/v1/rd-sync-deals`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          },
          body: JSON.stringify({
            funnel_id: f.id,
            deal_ids: ids,
            service_user_id: f.user_id,
            rd_connection_id: f.rd_connection_id,
            cron_trigger: true,
          }),
        }, 15_000);
        if (!resp.ok) throw new Error(`rd-sync-deals returned ${resp.status}`);
        const json = await resp.json().catch(() => ({}));
        if (rows.length < PAGE_SIZE) {
          const { error: deleteError } = await admin.from("rd_sync_cursors").delete().eq("scope_key", cursorKey).eq("next_page", page);
          if (deleteError) throw deleteError;
        } else {
          const { data: advancedCursor, error: advanceError } = await admin.from("rd_sync_cursors").update({
            next_page: page + 1,
            status: "partial",
            last_error: null,
          }).eq("scope_key", cursorKey).eq("next_page", page).select("scope_key").maybeSingle();
          if (advanceError) throw advanceError;
          if (!advancedCursor) throw new Error("rd-resync-cron cursor changed before checkpoint");
        }
        summary.push({
          funnel_id: f.id,
          name: f.name,
          dispatched: ids.length,
          ok: resp.ok,
          status: resp.status,
          result: json,
        });
      } catch (e) {
        summary.push({ funnel_id: f.id, name: f.name, error: (e as Error).message });
      }
    }

    const failed = summary.filter((entry) => entry.ok === false || entry.error).length;
    return new Response(JSON.stringify({
      ok: failed === 0,
      status: failed === 0 ? "success" : "partial",
      requested: summary.length,
      failed,
      summary,
    }), {
      status: failed === 0 ? 200 : 207,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message, summary }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
