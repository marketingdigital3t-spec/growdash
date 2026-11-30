import { createClient } from "https://esm.sh/@supabase/supabase-js@2.97.0";
import { secretsMatch } from "../_shared/secretsMatch.ts";
import { buildTouchDeleteScope, matchCampaignId } from "./logic.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface Touch {
  touch_at: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
  source: string;
}

function normalize(s: string) {
  return (s ?? "").toString().toLowerCase().replace(/[\s_\-.]+/g, "").trim();
}

function extractTouchesFromRaw(raw: any, fallbackAt: string | null): Touch[] {
  const out: Touch[] = [];
  if (!raw || typeof raw !== "object") return out;

  const pushFromConv = (conv: any, label: string) => {
    if (!conv || typeof conv !== "object") return;
    const at = conv.created_at || conv.conversion_date || conv.date || fallbackAt;
    if (!at) return;
    const c = conv.content || conv.custom_fields || conv;
    const utm_source = c.utm_source ?? c.cf_utm_source ?? c.source ?? null;
    const utm_medium = c.utm_medium ?? c.cf_utm_medium ?? null;
    const utm_campaign = c.utm_campaign ?? c.cf_utm_campaign ?? null;
    const utm_content = c.utm_content ?? c.cf_utm_content ?? null;
    const utm_term = c.utm_term ?? c.cf_utm_term ?? null;
    if (!utm_source && !utm_campaign && !utm_medium) return;
    out.push({
      touch_at: new Date(at).toISOString(),
      utm_source, utm_medium, utm_campaign, utm_content, utm_term,
      source: label,
    });
  };

  const lead = raw.deal_lead || raw.contact || {};
  pushFromConv(lead.first_conversion, "first_conversion");
  pushFromConv(lead.last_conversion, "last_conversion");
  if (Array.isArray(lead.conversions)) {
    lead.conversions.forEach((c: any, i: number) => pushFromConv(c, `conversion_${i}`));
  }

  if (Array.isArray(raw.utms)) {
    raw.utms.forEach((u: any) => {
      const at = u.created_at || u.date || fallbackAt;
      if (!at) return;
      out.push({
        touch_at: new Date(at).toISOString(),
        utm_source: u.utm_source ?? u.source ?? null,
        utm_medium: u.utm_medium ?? null,
        utm_campaign: u.utm_campaign ?? null,
        utm_content: u.utm_content ?? null,
        utm_term: u.utm_term ?? null,
        source: "utms_array",
      });
    });
  }

  const seen = new Set<string>();
  return out
    .filter((t) => {
      const k = `${t.touch_at}|${normalize(t.utm_campaign ?? "")}|${normalize(t.utm_source ?? "")}|${normalize(t.utm_medium ?? "")}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => a.touch_at.localeCompare(b.touch_at));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, serviceKey);

    const authHeader = req.headers.get("Authorization") || "";
    const bearer = authHeader.replace(/^Bearer\s+/i, "").trim();
    // Comparação constant-time: `===` em segredo vaza informação pelo tempo de
    // resposta. O padrão do repositório é `secretsMatch`.
    const isService = secretsMatch(bearer, serviceKey);
    let userId: string | null = null;
    let allowedAccountIds: string[] | null = null;
    if (!isService) {
      if (!authHeader) {
        return new Response(JSON.stringify({ error: "Não autenticado" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user }, error: authError } = await userClient.auth.getUser();
      if (authError || !user) {
        return new Response(JSON.stringify({ error: "Sessão inválida" }), {
          status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      userId = user.id;
      const { data: memberships } = await supabase
        .from("workspace_members")
        .select("workspace_id")
        .eq("user_id", userId)
        .eq("status", "active");
      const activeWorkspaces = new Set((memberships ?? []).map((m: any) => String(m.workspace_id)));
      const { data: delegated } = await supabase
        .from("user_ad_account_access")
        .select("ad_account_id")
        .eq("user_id", userId);
      const delegatedIds = new Set((delegated ?? []).map((a: any) => String(a.ad_account_id)));
      const { data: isMaster } = await supabase.rpc("is_master", { _user_id: userId });
      let accountQuery = supabase.from("ad_accounts").select("id, user_id, workspace_id");
      if (isMaster !== true) {
        const safeDelegatedIds = Array.from(delegatedIds).filter((id) => /^[0-9a-f-]{36}$/i.test(id));
        accountQuery = safeDelegatedIds.length
          ? accountQuery.or(`user_id.eq.${userId},id.in.(${safeDelegatedIds.join(",")})`)
          : accountQuery.eq("user_id", userId);
      }
      const { data: ownedAccounts } = await accountQuery;
      allowedAccountIds = (ownedAccounts ?? [])
        .filter((account: any) => {
          const workspaceAllowed = !account.workspace_id || activeWorkspaces.has(String(account.workspace_id));
          return isMaster === true || (workspaceAllowed && (account.user_id === userId || delegatedIds.has(String(account.id))));
        })
        .map((account: any) => String(account.id));
    }

    const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const adAccountId: string | undefined = body.ad_account_id;

    let query = supabase.from("rd_deals").select("id, rd_deal_id, ad_account_id, user_id, raw, lead_created_at, closed_at");
    if (adAccountId) {
      if (!isService && !(allowedAccountIds ?? []).includes(adAccountId)) {
        return new Response(JSON.stringify({ error: "Conta não autorizada" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      query = query.eq("ad_account_id", adAccountId);
    } else if (!isService) {
      if (!allowedAccountIds?.length) {
        return new Response(JSON.stringify({ ok: true, deals_processed: 0, touches_inserted: 0 }), {
          status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      query = query.in("ad_account_id", allowedAccountIds);
    }

    const pageSize = 1000;
    const deals: any[] = [];
    for (let from = 0; ; from += pageSize) {
      const { data: page, error } = await query.range(from, from + pageSize - 1);
      if (error) throw error;
      deals.push(...(page ?? []));
      if (!page || page.length < pageSize) break;
    }

    let totalTouches = 0;
    let dealsProcessed = 0;

    const accountIds = Array.from(new Set(deals.map((d) => d.ad_account_id)));
    const campaignsByAccount = new Map<string, { id: string; name: string }[]>();
    for (const acc of accountIds) {
      const { data: cs } = await supabase.from("campaigns").select("id, name").eq("ad_account_id", acc);
      campaignsByAccount.set(acc, cs ?? []);
    }

    for (const deal of deals ?? []) {
      const touches = extractTouchesFromRaw(deal.raw, deal.lead_created_at || deal.closed_at || null);
      if (touches.length === 0) continue;

      const camps = campaignsByAccount.get(deal.ad_account_id) ?? [];

      const rows = touches.map((t, idx) => ({
        rd_deal_id: deal.rd_deal_id,
        ad_account_id: deal.ad_account_id,
        user_id: deal.user_id,
        touch_at: t.touch_at,
        utm_source: t.utm_source,
        utm_medium: t.utm_medium,
        utm_campaign: t.utm_campaign,
        utm_content: t.utm_content,
        utm_term: t.utm_term,
        matched_campaign_id: matchCampaignId(camps, t.utm_campaign),
        touch_order: idx + 1,
        is_first: idx === 0,
        is_last: idx === touches.length - 1,
        source: t.source,
      }));

      const deleteScope = buildTouchDeleteScope({
        rdDealId: deal.rd_deal_id,
        adAccountId: deal.ad_account_id,
      });
      // Read the existing identities first. This lets a failed insert leave the
      // last snapshot intact, while a successful retry can remove only stale rows.
      const { data: existingTouches, error: existingErr } = await supabase
        .from("rd_deal_touches")
        .select("id, touch_at, utm_campaign, utm_source, utm_medium")
        .eq("rd_deal_id", deleteScope.rd_deal_id)
        .eq("ad_account_id", deleteScope.ad_account_id);
      if (existingErr) {
        console.error("Read error for deal", deal.rd_deal_id, existingErr.message);
        continue;
      }

      const touchIdentity = (touch: Pick<Touch, "touch_at" | "utm_campaign" | "utm_source" | "utm_medium">) =>
        `${touch.touch_at}|${touch.utm_campaign ?? ""}|${touch.utm_source ?? ""}|${touch.utm_medium ?? ""}`;
      const replacementIdentities = new Set(rows.map(touchIdentity));

      // `ignoreDuplicates` keeps already persisted rows from turning a retry into
      // a failure. Never delete the previous rows until this insert succeeds.
      const { error: insErr } = await supabase
        .from("rd_deal_touches")
        .insert(rows, { ignoreDuplicates: true });
      if (insErr) {
        console.error("Insert error for deal", deal.rd_deal_id, insErr.message);
        continue;
      }

      const staleIds = (existingTouches ?? [])
        .filter((touch: any) => !replacementIdentities.has(touchIdentity(touch)))
        .map((touch: any) => touch.id);
      if (staleIds.length > 0) {
        const { error: deleteErr } = await supabase.from("rd_deal_touches").delete()
          .in("id", staleIds);
        if (deleteErr) {
          console.error("Delete error for deal", deal.rd_deal_id, deleteErr.message);
          continue;
        }
      }

      await supabase.from("rd_deals").update({
        first_touch_utm_campaign: touches[0].utm_campaign,
        last_touch_utm_campaign: touches[touches.length - 1].utm_campaign,
        touch_count: touches.length,
      }).eq("id", deal.id);

      totalTouches += touches.length;
      dealsProcessed += 1;
    }

    return new Response(
      JSON.stringify({ ok: true, deals_processed: dealsProcessed, touches_inserted: totalTouches }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (e: any) {
    console.error("Backfill error:", e?.message);
    return new Response(JSON.stringify({ error: e?.message ?? String(e) }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
