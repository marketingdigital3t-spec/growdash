import { consolidatedCRMStage } from "@/lib/crmPipelineStages";
import { isWonRDStageName } from "@/lib/rdDealStatus";

export type RDDealStageLike = {
  stage_bucket?: string | null;
  rd_stage_name?: string | null;
  rd_stage_id?: string | null;
  rd_stage_order?: number | null;
  win?: boolean | null;
};

export function isRDOpportunityDeal(deal: RDDealStageLike) {
  const stage = consolidatedCRMStage({
    id: deal.rd_stage_id,
    name: deal.rd_stage_name,
    order: deal.rd_stage_order,
    won: Boolean(deal.win) || isWonRDStageName(deal.rd_stage_name),
    lost: deal.stage_bucket === "lost",
  });
  return !deal.win && !isWonRDStageName(deal.rd_stage_name) && !stage.won && !stage.lost
    && (deal.stage_bucket === "opportunity" || stage.id === "opportunity");
}

export function isRDBuyerDeal(deal: RDDealStageLike) {
  const stage = consolidatedCRMStage({
    id: deal.rd_stage_id,
    name: deal.rd_stage_name,
    order: deal.rd_stage_order,
    won: Boolean(deal.win) || isWonRDStageName(deal.rd_stage_name),
    lost: deal.stage_bucket === "lost",
  });
  return deal.stage_bucket === "client" || Boolean(deal.win) || isWonRDStageName(deal.rd_stage_name) || stage.won;
}

export function isRDOpportunityProfileDeal(deal: RDDealStageLike) {
  return isRDOpportunityDeal(deal) || isRDBuyerDeal(deal);
}
