import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Target, TrendingUp, TriangleAlert } from "lucide-react";
import type { Sale } from "@/hooks/useSales";
import type { InsightRow } from "@/hooks/useInsights";
import { attributeSalesToAds } from "@/lib/salesAttribution";
import { attributeRDOpportunity, attributeRDOpportunities } from "@/lib/opportunityAttribution";
import type { RDDeal } from "@/hooks/useRDDeals";
import { isWonRDStageName } from "@/lib/rdDealStatus";
import { attributionDecisionLabel, resolveUtmAttribution } from "@/lib/utmSalesAttribution";
import { FunnelMediaSalesTable } from "@/components/funnel-analysis/FunnelMediaSalesTable";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const money = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Shows the closed-loop sale attribution for exactly the account and period
 * selected in Funnel Analysis. UTMs are intentionally shown, not inferred. */
export function FunnelSalesAttribution({ sales, insights = [], deals = [] }: { sales: Sale[]; insights?: InsightRow[]; deals?: RDDeal[] }) {
  // A venda pode ter sido criada antes do último sync do RD. Nesse caso os
  // UTMs já estão no negócio relacionado, identificado pelo rd_deal_id.
  // Completar o snapshot aqui evita exibir "Não atribuída" enquanto a
  // reconciliação persistida ainda não terminou.
  const dealById = new Map(deals.map((deal) => [deal.rd_deal_id, deal]));
  const enrichedSales = sales.map((sale) => {
    const deal = sale.rd_deal_id ? dealById.get(sale.rd_deal_id) : undefined;
    if (!deal) return sale;
    return {
      ...sale,
      utm_source: sale.utm_source || deal.utm_source,
      utm_medium: sale.utm_medium || deal.utm_medium,
      utm_campaign: sale.utm_campaign || deal.utm_campaign,
      utm_term: sale.utm_term || deal.utm_term,
      utm_content: sale.utm_content || deal.utm_content,
      ad_id: sale.ad_id || deal.meta_ad_id || deal.utm_id,
    };
  });
  // RD is the source of truth for a realized sale. Older syncs can have the
  // won deal in `rd_deals` before the financial snapshot is created in
  // `sales`; create a local attribution row in that case so the campaign,
  // ad set and creative are still visible here. It is never persisted and is
  // keyed by rd_deal_id, so it cannot duplicate a financial sale.
  const saleDealIds = new Set(enrichedSales.map((sale) => sale.rd_deal_id).filter(Boolean));
  const rdWonRows = deals
    .filter((deal) => (deal.stage_bucket === "client" || deal.win || isWonRDStageName(deal.rd_stage_name)) && !saleDealIds.has(deal.rd_deal_id))
    .map((deal) => ({
      id: `rd:${deal.rd_deal_id}`,
      user_id: "",
      product_id: null,
      ad_account_id: deal.ad_account_id,
      campaign_ids: [],
      sale_date: String(deal.closed_at || deal.stage_updated_at || deal.lead_created_at || "").slice(0, 10),
      gross_revenue: Number(deal.amount_total || 0),
      net_revenue: Number(deal.amount_total || 0),
      tax_amount: 0,
      refund_amount: 0,
      chargeback_amount: 0,
      payment_method: "outros",
      status: "confirmed",
      quantity: 1,
      notes: null,
      lead_state: deal.lead_state,
      lead_formation: null,
      contact_name: deal.contact_name || null,
      contact_phone: deal.contact_phone || null,
      contact_email: deal.contact_email || null,
      lead_city: deal.lead_city || null,
      lead_entry_date: deal.lead_created_at,
      adset_id: deal.meta_adset_id || null,
      ad_id: deal.meta_ad_id || deal.utm_id || null,
      rd_deal_id: deal.rd_deal_id,
      rd_campaign_name: null,
      rd_product_name: deal.rd_product_name,
      rd_funnel_id: deal.rd_funnel_id,
      utm_source: deal.utm_source,
      utm_medium: deal.utm_medium,
      utm_campaign: deal.utm_campaign,
      utm_term: deal.utm_term,
      utm_content: deal.utm_content,
      manual_platform: null,
      matched_campaign_id: deal.meta_campaign_id || null,
      match_method: "rd_won_deal",
      manual_campaign_id: null,
      manual_adset_id: null,
      manual_ad_id: null,
      manual_override: false,
      workspace_id: null,
      business_unit_id: null,
      source_provider: "rd_station",
      source_record_id: deal.rd_deal_id,
      source_closed_at: deal.closed_at,
      attribution_confidence: null,
      attribution_reason: "RD venda ganha",
      meta_lead_id: deal.meta_lead_id || null,
      meta_form_id: deal.meta_form_id || null,
      meta_attribution_method: deal.meta_attribution_method || null,
      created_at: deal.updated_at || new Date().toISOString(),
      updated_at: deal.updated_at || new Date().toISOString(),
    } as Sale));
  const attribution = attributeSalesToAds([...enrichedSales, ...rdWonRows], insights);
  const insightByAd = new Map(insights.map((row) => [row.ad_id, row]));
  const insightByCampaign = new Map<string, InsightRow>();
  for (const row of insights) if (row.campaign_id && !insightByCampaign.has(row.campaign_id)) insightByCampaign.set(row.campaign_id, row);
  const metaHierarchy = insights.map((row) => ({ ad_id: row.ad_id, adset_id: row.adset_id, campaign_id: row.campaign_id, ad_name: row.ad_name, adset_name: row.adset_name, campaign_name: row.campaign_name }));
  const rowsMap = new Map<string, { campaign: string; adset: string; creative: string; leads: number; sales: number; revenue: number; payments: Set<string>; tracked: boolean; reason: string; decision: string; utmCampaign: string | null; utmTerm: string | null; utmMedium: string | null; rdDeals: Map<string, RDDeal> }>();
  for (const item of attribution.perSale) {
    if (item.sale.status !== "confirmed") continue;
    const resolvedUtm = resolveUtmAttribution({ ...item.sale, meta_ad_id: item.sale.ad_id, meta_adset_id: item.sale.adset_id, meta_campaign_id: item.sale.matched_campaign_id }, metaHierarchy);
    const key = `${resolvedUtm.utmCampaign ?? ""}\u0000${resolvedUtm.utmTerm ?? ""}\u0000${resolvedUtm.utmMedium ?? ""}`;
    const leadRows = insights.filter((insight) => {
      if (item.sale.ad_id && insight.ad_id === item.sale.ad_id) return true;
      return insight.campaign_id === item.sale.matched_campaign_id;
    });
    const row = rowsMap.get(key) ?? {
      campaign: resolvedUtm.campaign,
      adset: resolvedUtm.adset,
      creative: resolvedUtm.creative,
      leads: leadRows.reduce((total, insight) => total + Math.max(0, Number(insight.leads || 0)), 0),
      sales: 0,
      revenue: 0,
      payments: new Set<string>(),
      tracked: resolvedUtm.level !== "none",
      reason: resolvedUtm.detail,
      decision: attributionDecisionLabel(resolvedUtm.reason),
      utmCampaign: resolvedUtm.utmCampaign,
      utmTerm: resolvedUtm.utmTerm,
      utmMedium: resolvedUtm.utmMedium,
      rdDeals: new Map<string, RDDeal>(),
    };
    row.sales += Math.max(1, Number(item.sale.quantity ?? 1));
    row.revenue += Number(item.sale.net_revenue ?? 0);
    row.payments.add(item.sale.payment_method || "outros");
    row.tracked = row.tracked || resolvedUtm.level !== "none";
    const deal = item.sale.rd_deal_id ? dealById.get(item.sale.rd_deal_id) : undefined;
    if (deal) row.rdDeals.set(deal.rd_deal_id, deal);
    rowsMap.set(key, row);
  }
  const rows = Array.from(rowsMap.values()).map((row) => ({ ...row, payments: Array.from(row.payments) })).sort((a, b) => b.revenue - a.revenue || b.sales - a.sales);
  const attributed = rows.filter((row) => row.campaign !== "Não atribuída" && row.adset !== "Conjunto não identificado" && row.creative !== "Criativo não identificado");
  const attributedSales = attributed.reduce((total, row) => total + row.sales, 0);
  const totalSales = rows.reduce((total, row) => total + row.sales, 0);
  const trackingScore = totalSales > 0 ? (attributedSales / totalSales) * 100 : 0;
  const investment = insights.reduce((total, row) => total + Number(row.spend || 0), 0);
  const leads = insights.reduce((total, row) => total + Number(row.leads || 0), 0);
  const totalRevenue = rows.reduce((total, row) => total + row.revenue, 0);
  const opportunityRows = attributeRDOpportunities(deals, insights);
  const salesByDeal = new Map([...enrichedSales, ...rdWonRows].filter((sale) => sale.status === "confirmed" && sale.rd_deal_id).map((sale) => [sale.rd_deal_id!, sale]));
  const opportunityMap = new Map<string, { campaign: string; adset: string; creative: string; opportunities: number; leads: number; sales: number; revenue: number; pipeline: number; statuses: Set<string> }>();
  for (const item of opportunityRows) {
    const key = `${item.campaignName}\u0000${item.adsetName}\u0000${item.adName}`;
    const row = opportunityMap.get(key) ?? { campaign: item.campaignName, adset: item.adsetName, creative: item.adName, opportunities: 0, leads: 0, sales: 0, revenue: 0, pipeline: 0, statuses: new Set<string>() };
    row.opportunities += 1;
    row.pipeline += Number(item.deal.amount_total || 0);
    row.statuses.add(item.status);
    const sale = salesByDeal.get(item.deal.rd_deal_id);
    if (sale) { row.sales += Math.max(1, Number(sale.quantity || 1)); row.revenue += Number(sale.net_revenue || 0); }
    opportunityMap.set(key, row);
  }
  for (const deal of deals) {
    const attributed = attributeRDOpportunity(deal, insights);
    const key = `${attributed.campaignName}\u0000${attributed.adsetName}\u0000${attributed.adName}`;
    const row = opportunityMap.get(key);
    if (row) row.leads += 1;
  }
  const opportunityTable = Array.from(opportunityMap.values()).map((row) => ({ ...row, rate: row.leads > 0 ? row.opportunities / row.leads * 100 : 0, statuses: Array.from(row.statuses) })).sort((a, b) => b.opportunities - a.opportunities || b.rate - a.rate || b.sales - a.sales || b.revenue - a.revenue);
  const topOpportunity = opportunityTable[0];

  return (
    <Card className="gd-analysis-card min-w-0 bg-card/60 border-border/40">
      <CardHeader className="flex flex-col items-stretch gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2 text-base"><Target className="h-4 w-4 text-primary" />10. Vendas e oportunidades por campanha</CardTitle>
          <p className="mt-1 text-xs text-muted-foreground">Cruza vendas confirmadas e negócios atualmente na etapa Oportunidade do RD com a hierarquia real da Meta.</p>
        </div>
        <Badge variant="outline" className="shrink-0 tabular-nums">Rastreamento {trackingScore.toFixed(0)}% · {attributedSales.toLocaleString("pt-BR")}/{totalSales.toLocaleString("pt-BR")}</Badge>
        <div className="grid w-full grid-cols-2 gap-2 text-xs sm:grid-cols-4">
          <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Investimento</span><b>{money(investment)}</b></div>
          <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Leads</span><b>{leads.toLocaleString("pt-BR")}</b></div>
          <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Vendas</span><b>{totalSales.toLocaleString("pt-BR")}</b></div>
          <div className="rounded-lg bg-muted/40 p-2"><span className="block text-muted-foreground">Receita</span><b>{money(totalRevenue)}</b></div>
        </div>
      </CardHeader>
      <CardContent className="min-w-0">
        {topOpportunity && <div className="mb-4 rounded-xl border border-emerald-500/25 bg-emerald-500/[.06] p-3 text-xs"><b className="text-emerald-400">Maior oportunidade de venda</b><p className="mt-1 font-semibold">{topOpportunity.campaign} · {topOpportunity.adset} · {topOpportunity.creative}</p><p className="mt-1 text-muted-foreground">{topOpportunity.opportunities} oportunidade(s) · {topOpportunity.sales} venda(s) · {topOpportunity.rate.toFixed(1)}% de avanço · {money(topOpportunity.pipeline)} em negociação</p></div>}
        <Tabs defaultValue="sales">
          <TabsList><TabsTrigger value="sales">Vendas confirmadas</TabsTrigger><TabsTrigger value="opportunities">Oportunidades RD ({opportunityRows.length})</TabsTrigger></TabsList>
          <TabsContent value="sales" className="mt-4">
        {rows.length === 0 && deals.length === 0 ? (
          <div className="flex min-h-40 items-center justify-center text-center text-sm text-muted-foreground">Nenhuma venda confirmada no período selecionado.</div>
        ) : (
          <FunnelMediaSalesTable sales={enrichedSales} deals={deals} insights={insights} />
        )}
        {/* Legacy table retained in source only while the unified table is validated. */}
        {false && (
          <div className="overflow-x-auto rounded-xl border border-border/50">
            <table className="w-full min-w-[880px] text-left text-xs">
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
                  <th className="px-4 py-3 font-semibold">Pagamento</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/45">
                {rows.map((row) => {
                  const untracked = !row.tracked || row.campaign === "Não atribuída" || row.adset === "Conjunto não identificado" || row.creative === "Criativo não identificado";
                  // Sem campanha e criativo identificados não existe base
                  // confiável para realocar orçamento, mesmo com muitas vendas.
                  const decision = untracked ? row.reason : row.sales >= 2 ? "Candidato a escala" : "Validar com mais dados";
                  return <tr key={`${row.campaign}-${row.creative}`} className="transition-colors hover:bg-muted/25">
                    <td className="max-w-[250px] truncate px-4 py-3 font-medium" title={row.utmCampaign ?? "Não há dados disponíveis ainda"}>{row.campaign}</td>
                    <td className="max-w-[220px] truncate px-4 py-3 text-muted-foreground" title={row.utmTerm ?? "Não há dados disponíveis ainda"}>{row.adset}</td>
                    <td className="max-w-[250px] truncate px-4 py-3 text-muted-foreground" title={row.utmMedium ?? "Não há dados disponíveis ainda"}>{row.creative}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.leads.toLocaleString("pt-BR")}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{row.sales.toLocaleString("pt-BR")}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{money(row.revenue)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{money(row.sales > 0 ? row.revenue / row.sales : 0)}</td>
                    <td className="px-4 py-3 text-right tabular-nums">{row.leads > 0 ? `${((row.sales / row.leads) * 100).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}%` : "Não há dados disponíveis ainda"}</td>
                    <td className="px-4 py-3"><span className={untracked ? "inline-flex items-center gap-1 text-amber-500" : row.sales >= 2 ? "inline-flex items-center gap-1 text-emerald-400" : "inline-flex items-center gap-1 text-muted-foreground"}>{untracked && <TriangleAlert className="h-3.5 w-3.5" title="UTM incompleta" />}{!untracked && <TrendingUp className="h-3.5 w-3.5" />}{row.decision || decision}</span></td>
                    <td className="px-4 py-3"><div className="flex flex-wrap gap-1">{row.payments.map((method) => <span key={method} className="rounded-full bg-muted/65 px-2 py-0.5 text-[10px]">{method}</span>)}</div></td>
                    <td className="px-4 py-3">
                      <details>
                        <summary className="cursor-pointer text-primary">Dados do lead ({row.rdDeals.size})</summary>
                        <div className="mt-2 min-w-[280px] space-y-2">
                          {Array.from(row.rdDeals.values()).map((deal) => (
                            <div key={deal.rd_deal_id} className="rounded-md border border-border/50 p-2">
                              <p className="font-medium">{deal.contact_name || "Nome não informado"}</p>
                              <p className="text-muted-foreground">Telefone: {deal.contact_phone || "Não informado"}</p>
                              <p className="text-muted-foreground">E-mail: {deal.contact_email || "Não informado"}</p>
                              <p>Valor RD: {money(Number(deal.amount_total))}</p>
                              <p>Fechamento RD: {deal.closed_at ? new Date(deal.closed_at).toLocaleString("pt-BR") : "Não informado"}</p>
                            </div>
                          ))}
                          {row.rdDeals.size === 0 && <p className="text-muted-foreground">Não há dados disponíveis ainda</p>}
                        </div>
                      </details>
                    </td>
                  </tr>;
                })}
              </tbody>
            </table>
        )}
          </TabsContent>
          <TabsContent value="opportunities" className="mt-4">
            {!opportunityTable.length ? <div className="flex min-h-40 items-center justify-center text-center text-sm text-muted-foreground">Nenhuma oportunidade RD no período selecionado.</div> : <div className="overflow-x-auto rounded-xl border border-border/50"><table className="w-full min-w-[1000px] text-left text-xs"><thead className="bg-muted/35 text-[10px] uppercase tracking-wide text-muted-foreground"><tr><th className="px-4 py-3">Campanha</th><th className="px-4 py-3">Conjunto</th><th className="px-4 py-3">Anúncio</th><th className="px-4 py-3 text-right">Oportunidades</th><th className="px-4 py-3 text-right">Taxa</th><th className="px-4 py-3 text-right">Vendas</th><th className="px-4 py-3 text-right">Receita</th><th className="px-4 py-3 text-right">Em negociação</th><th className="px-4 py-3">Status</th></tr></thead><tbody className="divide-y divide-border/45">{opportunityTable.map((row) => <tr key={`${row.campaign}-${row.adset}-${row.creative}`}><td className="max-w-[220px] truncate px-4 py-3 font-medium" title={row.campaign}>{row.campaign}</td><td className="max-w-[200px] truncate px-4 py-3 text-muted-foreground" title={row.adset}>{row.adset}</td><td className="max-w-[220px] truncate px-4 py-3 text-muted-foreground" title={row.creative}>{row.creative}</td><td className="px-4 py-3 text-right font-semibold tabular-nums">{row.opportunities}</td><td className="px-4 py-3 text-right tabular-nums">{row.rate.toFixed(1)}%</td><td className="px-4 py-3 text-right tabular-nums">{row.sales}</td><td className="px-4 py-3 text-right tabular-nums">{money(row.revenue)}</td><td className="px-4 py-3 text-right tabular-nums">{money(row.pipeline)}</td><td className="px-4 py-3">{row.statuses.includes("unmatched") ? <span className="text-amber-500">Inconclusiva</span> : <span className="text-emerald-400">Atribuída</span>}</td></tr>)}</tbody></table></div>}
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
