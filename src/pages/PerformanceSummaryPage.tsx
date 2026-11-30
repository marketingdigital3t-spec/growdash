import { useMemo } from "react";
import { MotionItem, MotionPage } from "@/components/motion/MotionContainer";
import { useGlobalFilters } from "@/contexts/GlobalFiltersContext";
import { useAdAccounts } from "@/hooks/useAdAccounts";
import { useInsights } from "@/hooks/useInsights";
import { useSales, dedupeCanonicalSales } from "@/hooks/useSales";
import { useRDDealsForPeriod, useRDWonDealsForPeriod } from "@/hooks/useRDDealsForPeriod";
import { useRDFunnels } from "@/hooks/useRDFunnels";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useFunnelStagesForIds } from "@/hooks/useRDDeals";
import { useResolvedRDAccountFunnelScope } from "@/hooks/useResolvedRDAccountFunnelScope";
import { aggregateRevenueSources } from "@/lib/revenueAggregation";
import { filterOperationalRDDeals, excludedOperationalRDDealIds } from "@/lib/crmPipelineStages";
import { NO_LINKED_RD_FUNNEL_SCOPE_ID } from "@/lib/rdAccountScope";
import { PerformanceSummaryDashboard } from "@/components/dashboard/PerformanceSummaryDashboard";
import { withRequestTimeout } from "@/lib/resilience";

export default function PerformanceSummaryPage() {
  const {
    startDate,
    endDate,
    adAccountId: selectedAccount,
    adAccountIds: selectedAccountIds,
    funnelIds: selectedFunnelIds,
    businessUnitId,
    segment,
  } = useGlobalFilters();

  const { data: adAccounts = [], isLoading: loadingAccounts } = useAdAccounts();
  const visibleAccounts = useMemo(() => {
    return businessUnitId
      ? adAccounts.filter((account) =>
          selectedAccountIds.length
            ? selectedAccountIds.includes(account.id)
            : account.business_unit_id === businessUnitId || (segment === "infoproduto" && !account.business_unit_id),
        )
      : adAccounts;
  }, [adAccounts, businessUnitId, selectedAccountIds, segment]);

  const visibleAccountIds = useMemo(() => new Set(visibleAccounts.map((a) => a.id)), [visibleAccounts]);
  const scopedAccountIds = useMemo(() => {
    return selectedAccountIds.length ? selectedAccountIds : visibleAccounts.map((a) => a.id);
  }, [selectedAccountIds, visibleAccounts]);

  const { data: rdFunnels = [] } = useRDFunnels();
  const resolvedRDAccountScope = useResolvedRDAccountFunnelScope({
    adAccountId: selectedAccountIds.length === 1 ? selectedAccountIds[0] : (selectedAccount === "all" ? undefined : selectedAccount),
    adAccountIds: selectedAccountIds,
    funnelIds: selectedFunnelIds,
  });
  const scopedRDfunnelIds = useMemo(() => {
    const resolved = resolvedRDAccountScope.funnelIds;
    if (resolved && resolved.length > 0) return resolved;
    if (resolvedRDAccountScope.accountScoped) return [NO_LINKED_RD_FUNNEL_SCOPE_ID];
    const active = rdFunnels.filter((f) => f.is_active && f.rd_funnel_id);
    return active.map((f) => f.id);
  }, [rdFunnels, resolvedRDAccountScope]);

  const insightsAccountIds = selectedAccountIds.length ? selectedAccountIds : scopedAccountIds;
  const { data: insightsData, isLoading: loadingInsights } = useInsights({
    adAccountId: insightsAccountIds.length === 1 ? insightsAccountIds[0] : undefined,
    adAccountIds: insightsAccountIds.length > 1 ? insightsAccountIds : undefined,
    attributionWindowsByAccount: Object.fromEntries(
      visibleAccounts.map((account) => [account.id, account.attribution_window || "account_default"]),
    ),
    startDate,
    endDate,
    enabled: !loadingAccounts && insightsAccountIds.length > 0,
  });
  const insights = insightsData ?? [];

  const salesQuery = useSales({
    startDate,
    endDate,
    funnelIds: scopedRDfunnelIds,
    adAccountId: selectedAccountIds.length === 1 ? selectedAccountIds[0] : undefined,
    adAccountIds: selectedAccountIds.length > 1 ? selectedAccountIds : undefined,
  });

  const rdDealsQuery = useRDDealsForPeriod({
    startDate,
    endDate,
    adAccountIds: scopedAccountIds,
    funnelIds: scopedRDfunnelIds,
    enabled: true,
  });

  const rdWonDealsQuery = useRDWonDealsForPeriod({
    startDate,
    endDate,
    adAccountIds: scopedAccountIds,
    funnelIds: scopedRDfunnelIds,
    enabled: true,
  });

  // Never render a previous account/funnel/period snapshot as the new scope.
  // React Query keeps placeholder data for CRM continuity, but this executive
  // view must wait for the selected scope to be confirmed.
  //
  // IMPORTANT: when a persisted snapshot already exists for the scope, the
  // query mounts with `initialData` and `data` is non-empty while a background
  // refetch runs. We must NOT zero those out while refetching — otherwise the
  // last saved value disappears every time the scope is re-confirmed. Only
  // treat the scope as refreshing when there is genuinely no data yet (first
  // load of a new scope without any saved snapshot).
  const scopeRefreshing = Boolean(
    (!salesQuery.data && (salesQuery.isFetching || salesQuery.isPlaceholderData))
      || (!rdDealsQuery.data && (rdDealsQuery.isFetching || rdDealsQuery.isPlaceholderData))
      || (!rdWonDealsQuery.data && (rdWonDealsQuery.isFetching || rdWonDealsQuery.isPlaceholderData)),
  );
  const operationalRDDeals = useMemo(
    () => scopeRefreshing ? [] : filterOperationalRDDeals(rdDealsQuery.data || [], rdFunnels),
    [rdDealsQuery.data, rdFunnels, scopeRefreshing],
  );
  const operationalRDWonDeals = useMemo(
    () => scopeRefreshing ? [] : filterOperationalRDDeals(rdWonDealsQuery.data || [], rdFunnels),
    [rdFunnels, rdWonDealsQuery.data, scopeRefreshing],
  );

  const confirmedSales = useMemo(() => scopeRefreshing ? [] : (salesQuery.data || []), [salesQuery.data, scopeRefreshing]);

  const excludedRDDealIds = useMemo(
    () => excludedOperationalRDDealIds([...operationalRDDeals, ...operationalRDWonDeals], rdFunnels),
    [operationalRDDeals, operationalRDWonDeals, rdFunnels],
  );

  const activeScopedFunnelIds = useMemo(() => new Set(scopedRDfunnelIds), [scopedRDfunnelIds]);
  const { data: scopedFunnelStages = [] } = useFunnelStagesForIds(scopedRDfunnelIds);
  // A tabela oficial de etapas usa a chave (rd_funnel_id, rd_stage_id).
  // Indexar apenas por rd_stage_id mistura etapas homônimas de funis
  // diferentes (ex.: "Lead Novo" da Aluna vs. Paciente Modelo) e classifica
  // cada negócio pela etapa do funil errado.
  const stageNameByFunnelAndId = useMemo(
    () => new Map(scopedFunnelStages.map((stage) => [`${stage.rd_funnel_id}:${stage.rd_stage_id}`, stage.name])),
    [scopedFunnelStages],
  );
  const stageNameById = useMemo(() => {
    const fallback = new Map<string, string>();
    for (const stage of scopedFunnelStages) {
      if (!fallback.has(stage.rd_stage_id)) fallback.set(stage.rd_stage_id, stage.name);
    }
    return fallback;
  }, [scopedFunnelStages]);
  const canonicalUnitSales = useMemo(
    () =>
      dedupeCanonicalSales(
        confirmedSales.filter((sale) => {
          if (sale.rd_deal_id && excludedRDDealIds.has(sale.rd_deal_id)) return false;
          if (sale.ad_account_id)
            return visibleAccountIds.has(sale.ad_account_id) && (selectedAccountIds.length === 0 || selectedAccountIds.includes(sale.ad_account_id));
          return !!sale.rd_funnel_id && activeScopedFunnelIds.has(sale.rd_funnel_id);
        }),
      ),
    [activeScopedFunnelIds, confirmedSales, excludedRDDealIds, selectedAccountIds, visibleAccountIds],
  );

  const dashboardDeals = useMemo(
    () => operationalRDDeals
      .filter((deal) => !!deal.rd_funnel_id && activeScopedFunnelIds.has(deal.rd_funnel_id))
      .map((deal) => {
        const scopedStageName = deal.rd_stage_id && deal.rd_funnel_id
          ? stageNameByFunnelAndId.get(`${deal.rd_funnel_id}:${deal.rd_stage_id}`)
          : null;
        const canonicalName = deal.rd_stage_name
          || scopedStageName
          || (deal.rd_stage_id ? stageNameById.get(deal.rd_stage_id) : null)
          || null;
        return canonicalName && canonicalName !== deal.rd_stage_name
          ? { ...deal, rd_stage_name: canonicalName }
          : deal;
      }),
    [activeScopedFunnelIds, operationalRDDeals, stageNameByFunnelAndId, stageNameById],
  );

  const dashboardRevenueDeals = useMemo(
    () => operationalRDWonDeals.filter((deal) => !!deal.rd_funnel_id && activeScopedFunnelIds.has(deal.rd_funnel_id)),
    [activeScopedFunnelIds, operationalRDWonDeals],
  );

  const glassSales = useMemo(
    () => aggregateRevenueSources(canonicalUnitSales, dashboardRevenueDeals),
    [canonicalUnitSales, dashboardRevenueDeals],
  );

  const totalSpend = useMemo(() => insights.reduce((sum, row) => sum + Number(row.spend || 0), 0), [insights]);
  const totalLeads = useMemo(() => {
    if (dashboardDeals.length > 0) return dashboardDeals.length;
    return insights.reduce((sum, row) => sum + Math.max(0, Number(row.leads || 0)), 0);
  }, [dashboardDeals, insights]);

  const accountsSpend = useMemo(() => {
    const spendByAcc = new Map<string, number>();
    for (const row of insights) {
      if (row.ad_account_id) {
        spendByAcc.set(row.ad_account_id, (spendByAcc.get(row.ad_account_id) || 0) + Number(row.spend || 0));
      }
    }
    return visibleAccounts
      .filter((acc) => spendByAcc.has(acc.id))
      .map((acc, index) => ({
        id: acc.id,
        name: acc.name ? (acc.name.length > 20 ? `Investimento CA0${index + 1}` : acc.name) : `Investimento CA0${index + 1}`,
        spend: spendByAcc.get(acc.id) || 0,
      }));
  }, [insights, visibleAccounts]);

  const accountTitle = useMemo(() => {
    if (selectedAccount !== "all") {
      const acc = visibleAccounts.find((a) => a.id === selectedAccount);
      if (acc?.name) return acc.name.replace(/^ca\d+\s*[-–]\s*/i, "").trim() || acc.name;
    }
    return "Aluna";
  }, [selectedAccount, visibleAccounts]);

  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [syncingRD, setSyncingRD] = useState(false);
  const [rdSyncStatus, setRdSyncStatus] = useState<"idle" | "success" | "partial" | "error">("idle");
  const [rdSyncSummary, setRdSyncSummary] = useState<{ deals?: number; created?: number; updated?: number; error?: string } | null>(null);
  const hasSnapshotData = Boolean(
    insightsData?.length
      || confirmedSales.length
      || dashboardDeals.length
      || dashboardRevenueDeals.length,
  );
  const snapshotStale = Boolean(
    salesQuery.isError || rdDealsQuery.isError || rdWonDealsQuery.isError || rdSyncStatus === "error",
  );
  const snapshotUpdatedAt = [salesQuery.dataUpdatedAt, rdDealsQuery.dataUpdatedAt, rdWonDealsQuery.dataUpdatedAt]
    .filter((timestamp) => timestamp > 0)
    .sort((a, b) => b - a)[0];

  async function syncRD() {
    if (syncingRD) return;
    setSyncingRD(true);
    setRdSyncStatus("idle");
    setRdSyncSummary(null);
    try {
      await withRequestTimeout((async () => {
      const targetFunnels = rdFunnels.filter((f) => f.is_active && scopedRDfunnelIds.includes(f.id));
      let hasPartial = false;
      let hasError = false;
      let totalDeals = 0;
      let totalCreated = 0;
      let totalUpdated = 0;
      let lastError: string | null = null;
      for (const funnel of targetFunnels) {
        const response = await supabase.functions.invoke("rd-sync-deals", {
          body: {
            funnel_id: funnel.id,
            analytics_mode: true,
            full_history: true,
            trigger_source: "summary_refresh",
          },
        });
        const data = (response as any)?.data || {};
        if (data.error || response.error) {
          hasError = true;
          lastError = String(data.error || response.error || "Erro desconhecido ao sincronizar.");
        } else if (data.partial) {
          hasPartial = true;
        }
        totalDeals += Number(data.deals || 0);
        totalCreated += Number(data.created || 0);
        totalUpdated += Number(data.updated || 0);
      }
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["rd_deals_period"] }),
        queryClient.invalidateQueries({ queryKey: ["rd_deals"] }),
        queryClient.invalidateQueries({ queryKey: ["rd_funnel_stages"] }),
        queryClient.invalidateQueries({ queryKey: ["sales"] }),
      ]);
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ["rd_deals_period"] }),
        queryClient.refetchQueries({ queryKey: ["rd_deals"] }),
        queryClient.refetchQueries({ queryKey: ["rd_funnel_stages"] }),
        queryClient.refetchQueries({ queryKey: ["sales"] }),
      ]);
      setRdSyncSummary({ deals: totalDeals, created: totalCreated, updated: totalUpdated, error: lastError || undefined });
      if (hasError) {
        setRdSyncStatus("error");
        toast({ title: "Falha ao sincronizar RD", description: lastError || "Ocorreu um erro ao sincronizar o RD Station.", variant: "destructive" });
      } else if (hasPartial) {
        setRdSyncStatus("partial");
        toast({ title: "RD Station sincronizado parcialmente", description: `${totalDeals} negócios processados (${totalCreated} novos, ${totalUpdated} atualizados). Alguns dados podem ficar para a próxima execução.`, variant: "default" });
      } else {
        setRdSyncStatus("success");
        toast({ title: "RD Station atualizado", description: `${totalDeals} negócios sincronizados (${totalCreated} novos, ${totalUpdated} atualizados).` });
      }
      })(), 15_000);
    } catch (err) {
      setRdSyncStatus("error");
      setRdSyncSummary({ error: "Dados podem estar desatualizados" });
      toast({ title: "Atualização do RD não concluída", description: "Dados podem estar desatualizados", variant: "destructive" });
    } finally {
      setSyncingRD(false);
    }
  }

  const isLoading = loadingAccounts || loadingInsights;

  return (
    <MotionPage className="performance-summary-page gd-module-shell mx-auto w-full min-w-0 max-w-[1500px] space-y-5">
      <MotionItem>
        <PerformanceSummaryDashboard
          accountTitle={accountTitle}
          totalSpend={totalSpend}
          salesCount={glassSales.totalQuantity}
          totalLeads={totalLeads}
          deals={dashboardDeals}
          onSyncRD={syncRD}
          syncingRD={syncingRD}
          rdSyncStatus={rdSyncStatus}
          rdSyncSummary={rdSyncSummary}
          hasSnapshotData={hasSnapshotData}
          snapshotStale={snapshotStale}
          snapshotUpdatedAt={snapshotUpdatedAt}
        />
      </MotionItem>
    </MotionPage>
  );
}
