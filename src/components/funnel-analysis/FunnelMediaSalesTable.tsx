import type { InsightRow } from "@/hooks/useInsights";
import type { Sale } from "@/hooks/useSales";
import type { RDDeal } from "@/hooks/useRDDeals";
import { isWonRDStageName } from "@/lib/rdDealStatus";
import {
  attributionDecisionLabel,
  resolveUtmAttribution,
  type MetaHierarchyEntry,
  type UtmAttributionResult,
} from "@/lib/utmSalesAttribution";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const empty = "Não há dados disponíveis ainda";
const rowKey = (attribution: UtmAttributionResult) => `${attribution.campaign}\u0000${attribution.adset}\u0000${attribution.creative}`;

interface LeadDetail {
  id: string;
  name: string | null | undefined;
  phone: string | null | undefined;
  email: string | null | undefined;
  amount: number | null;
  closedAt: string | null | undefined;
}

interface TableRow {
  attribution: UtmAttributionResult;
  leads: number;
  sales: number;
  revenue: number;
  trackedLeads: number;
  leadDetails: LeadDetail[];
}

function hierarchyFromInsights(insights: InsightRow[]): MetaHierarchyEntry[] {
  return insights.map((row) => ({
    campaign_id: row.campaign_id,
    adset_id: row.adset_id,
    ad_id: row.ad_id,
    campaign_name: row.campaign_name,
    adset_name: row.adset_name,
    ad_name: row.ad_name,
  }));
}

function dealInput(deal: RDDeal) {
  return {
    utm_campaign: deal.utm_campaign,
    utm_term: deal.utm_term,
    utm_medium: deal.utm_medium,
    utm_content: deal.utm_content,
    utm_source: deal.utm_source,
    meta_lead_id: deal.meta_lead_id,
    meta_ad_id: deal.meta_ad_id,
    meta_adset_id: deal.meta_adset_id,
    meta_campaign_id: deal.meta_campaign_id,
  };
}

function saleInput(sale: Sale) {
  return {
    utm_campaign: sale.utm_campaign,
    utm_term: sale.utm_term,
    utm_medium: sale.utm_medium,
    utm_content: sale.utm_content,
    utm_source: sale.utm_source,
    meta_lead_id: sale.meta_lead_id,
    meta_ad_id: sale.ad_id,
    meta_adset_id: sale.adset_id,
    meta_campaign_id: sale.matched_campaign_id,
  };
}

function metaLeadsFor(attribution: UtmAttributionResult, insights: InsightRow[]) {
  const matchingAds = insights.filter((row) => {
    const campaignMatch = attribution.campaign && row.campaign_name === attribution.campaign;
    const adsetMatch = attribution.adset && row.adset_name === attribution.adset;
    const adMatch = attribution.creative && row.ad_name === attribution.creative;
    return adMatch || (adsetMatch && campaignMatch) || campaignMatch;
  });
  return matchingAds.reduce((total, row) => total + Math.max(0, Number(row.leads) || 0), 0);
}

export function FunnelMediaSalesTable({ sales, deals, insights }: { sales: Sale[]; deals: RDDeal[]; insights: InsightRow[] }) {
  const hierarchy = hierarchyFromInsights(insights);
  const salesByDeal = new Map(sales.filter((sale) => sale.rd_deal_id).map((sale) => [sale.rd_deal_id!, sale]));
  const dealIds = new Set(deals.map((deal) => deal.rd_deal_id));
  const rows = new Map<string, TableRow>();

  for (const deal of deals) {
    const attribution = resolveUtmAttribution(dealInput(deal), hierarchy);
    const key = rowKey(attribution);
    const row = rows.get(key) ?? {
      attribution,
      leads: metaLeadsFor(attribution, insights),
      sales: 0,
      revenue: 0,
      trackedLeads: attribution.level === "meta" ? metaLeadsFor(attribution, insights) : 0,
      leadDetails: [],
    };
    const sale = salesByDeal.get(deal.rd_deal_id);
    const isWon = deal.stage_bucket === "client" || deal.win || isWonRDStageName(deal.rd_stage_name);
    if (sale?.status === "confirmed") {
      row.sales += Math.max(1, Number(sale.quantity) || 1);
      row.revenue += Number(sale.net_revenue) || 0;
    } else if (isWon && !sale) {
      row.sales += 1;
      row.revenue += Number(deal.amount_total) || 0;
    }
    if (isWon || sale?.status === "confirmed") {
      row.leadDetails.push({
        id: deal.rd_deal_id,
        name: deal.contact_name,
        phone: deal.contact_phone,
        email: deal.contact_email,
        amount: Number.isFinite(Number(deal.amount_total)) ? Number(deal.amount_total) : null,
        closedAt: deal.closed_at,
      });
    }
    rows.set(key, row);
  }

  for (const sale of sales.filter((item) => item.status === "confirmed" && (!item.rd_deal_id || !dealIds.has(item.rd_deal_id)))) {
    const attribution = resolveUtmAttribution(saleInput(sale), hierarchy);
    const key = rowKey(attribution);
    const row = rows.get(key) ?? {
      attribution,
      leads: metaLeadsFor(attribution, insights),
      sales: 0,
      revenue: 0,
      trackedLeads: attribution.level === "meta" ? metaLeadsFor(attribution, insights) : 0,
      leadDetails: [],
    };
    row.sales += Math.max(1, Number(sale.quantity) || 1);
    row.revenue += Number(sale.net_revenue) || 0;
    row.leadDetails.push({
      id: sale.id,
      name: sale.contact_name,
      phone: sale.contact_phone,
      email: sale.contact_email,
      amount: Number.isFinite(Number(sale.net_revenue)) ? Number(sale.net_revenue) : null,
      closedAt: sale.source_closed_at || sale.sale_date,
    });
    rows.set(key, row);
  }

  const tableRows = Array.from(rows.values()).sort((a, b) => b.revenue - a.revenue || b.leads - a.leads);
  const totalSpend = insights.reduce((total, row) => total + (Number(row.spend) || 0), 0);
  const totalLeads = insights.reduce((total, row) => total + Math.max(0, Number(row.leads) || 0), 0);
  const totalSales = tableRows.reduce((total, row) => total + row.sales, 0);
  const totalRevenue = tableRows.reduce((total, row) => total + row.revenue, 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4" aria-label="Resumo de mídia e vendas">
        <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Investimento</span><b>{money(totalSpend)}</b></div>
        <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Leads</span><b>{totalLeads.toLocaleString("pt-BR")}</b></div>
        <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Vendas</span><b>{totalSales.toLocaleString("pt-BR")}</b></div>
        <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Receita</span><b>{money(totalRevenue)}</b></div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border/50">
      <table className="w-full min-w-[1050px] text-left text-xs">
        <thead className="bg-muted/35 text-[10px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-4 py-3 font-semibold">Campanha</th>
            <th className="px-4 py-3 font-semibold">Conjunto</th>
            <th className="px-4 py-3 font-semibold">Anúncio</th>
            <th className="px-4 py-3 text-right font-semibold">Leads</th>
            <th className="px-4 py-3 text-right font-semibold">Vendas</th>
            <th className="px-4 py-3 text-right font-semibold">Receita</th>
            <th className="px-4 py-3 text-right font-semibold">Ticket</th>
            <th className="px-4 py-3 text-right font-semibold">% rastreada</th>
            <th className="px-4 py-3 font-semibold">Decisão</th>
            <th className="px-4 py-3 font-semibold">Dados do lead</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border/45">
          {tableRows.length === 0 ? (
            <tr><td colSpan={10} className="px-4 py-10 text-center text-muted-foreground">{empty}</td></tr>
          ) : tableRows.map((row) => {
            const { attribution } = row;
            const trackedRate = row.leads > 0 ? (row.trackedLeads / row.leads) * 100 : null;
            const utmTitle = `UTM original do RD — campanha: ${attribution.utmCampaign ?? "—"}; conjunto: ${attribution.utmTerm ?? "—"}; anúncio: ${attribution.utmMedium ?? "—"}`;
            return (
              <tr key={rowKey(attribution)} className="transition-colors hover:bg-muted/25">
                <td className="max-w-[220px] truncate px-4 py-3 font-medium" title={`${utmTitle}\n${attribution.detail}`}>{attribution.campaign}</td>
                <td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground" title={utmTitle}>{attribution.adset}</td>
                <td className="max-w-[220px] truncate px-4 py-3 text-muted-foreground" title={utmTitle}>{attribution.creative}</td>
                <td className="px-4 py-3 text-right tabular-nums">{row.leads || empty}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.sales || empty}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.revenue ? money(row.revenue) : empty}</td>
                <td className="px-4 py-3 text-right tabular-nums">{row.sales ? money(row.revenue / row.sales) : empty}</td>
                <td className="px-4 py-3 text-right tabular-nums">{trackedRate == null ? empty : `${trackedRate.toFixed(1)}%`}</td>
                <td className="px-4 py-3" title={attribution.detail}>{attribution.level === "meta" ? attributionDecisionLabel(attribution.reason) : attribution.detail}</td>
                <td className="px-4 py-3">
                  <details>
                    <summary className="cursor-pointer text-primary">Dados do lead ({row.leadDetails.length})</summary>
                    <div className="mt-2 min-w-[280px] space-y-2">
                      {row.leadDetails.map((lead) => (
                        <div key={lead.id} className="rounded-md border border-border/50 p-2">
                          <p className="font-medium">{lead.name || "Nome não informado"}</p>
                          <p className="text-muted-foreground">Telefone: {lead.phone || "Não informado"}</p>
                          <p className="text-muted-foreground">E-mail: {lead.email || "Não informado"}</p>
                          <p>Valor RD: {lead.amount == null ? "Não informado" : money(lead.amount)}</p>
                          <p>Fechamento RD: {lead.closedAt ? new Date(lead.closedAt).toLocaleString("pt-BR") : "Não informado"}</p>
                        </div>
                      ))}
                      {!row.leadDetails.length && <p className="text-muted-foreground">Não há dados disponíveis ainda</p>}
                    </div>
                  </details>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
    </div>
  );
}
