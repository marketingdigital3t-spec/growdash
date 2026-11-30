import { describe, expect, it } from "vitest";
import { resolveLeadAttribution } from "./leadAttributionResolver";

const insight = (overrides: any = {}) => ({
  ad_id: "ad-1", adset_id: "set-1", campaign_id: "camp-1", ad_name: "Criativo 1", adset_name: "Conjunto 1", campaign_name: "Campanha 1", ad_account_id: "acc-1", ...overrides,
});

describe("resolveLeadAttribution", () => {
  it("resolve somente com utm_id e respeita a conta", () => {
    const result = resolveLeadAttribution({ ad_account_id: "acc-1", utm_id: "ad-1" }, [insight() as any]);
    expect(result).toMatchObject({ source: null, platform: null, campaignName: "Campanha 1", adsetName: "Conjunto 1", adName: "Criativo 1", method: "meta_id", status: "attributed" });
  });

  it("não cruza o anúncio de outra conta", () => {
    const result = resolveLeadAttribution({ ad_account_id: "acc-2", utm_id: "ad-1" }, [insight() as any]);
    expect(result.status).toBe("partial");
    expect(result.campaignName).toBeNull();
  });

  it("identifica por nomes quando os IDs não chegaram", () => {
    const result = resolveLeadAttribution({ ad_account_id: "acc-1", utm_campaign: "Campanha 1", utm_term: "Conjunto 1", utm_content: "Criativo 1" }, [insight() as any]);
    expect(result).toMatchObject({ method: "utm", status: "attributed", adId: "ad-1" });
  });

  it("expõe vínculo por IDs mesmo quando não há insights no período", () => {
    const result = resolveLeadAttribution({
      ad_account_id: "acc-1",
      meta_campaign_id: "camp-1",
      meta_adset_id: "set-1",
      meta_ad_id: "ad-1",
      meta_campaign_name: "Campanha 1",
      meta_adset_name: "Conjunto 1",
      meta_ad_name: "Criativo 1",
    }, []);
    expect(result).toMatchObject({
      campaignId: "camp-1",
      adsetId: "set-1",
      adId: "ad-1",
      matchMethod: "id",
      granularity: "anuncio",
      coverage: "confirmada",
    });
  });

  it("preserva os detalhes capturados no lead e normaliza plataforma mesmo sem breakdown de insights", () => {
    const result = resolveLeadAttribution({
      ad_account_id: "acc-1",
      meta_campaign_id: "camp-1",
      meta_adset_id: "set-1",
      meta_ad_id: "ad-1",
      meta_campaign_name: "Campanha do lead",
      meta_adset_name: "Conjunto do lead",
      meta_ad_name: "Anúncio do lead",
      meta_form_id: "form-1",
      meta_form_name: "Formulário do lead",
      meta_platform: "ig",
      meta_placement: "instagram_stories",
      meta_is_organic: false,
    }, []);
    expect(result).toMatchObject({
      status: "attributed",
      method: "meta_id",
      campaignName: "Campanha do lead",
      adsetName: "Conjunto do lead",
      adName: "Anúncio do lead",
      formId: "form-1",
      formName: "Formulário do lead",
      platform: "Instagram",
      placement: "Stories",
      isOrganic: false,
    });
  });

  it("não cruza ID persistido com outra conta", () => {
    const result = resolveLeadAttribution({ ad_account_id: "acc-2", meta_campaign_id: "camp-1", meta_adset_id: "set-1", meta_ad_id: "ad-1" }, [insight() as any]);
    expect(result.campaignId).toBe("camp-1");
    expect(result.coverage).toBe("confirmada");
    expect(result.adName).toBeNull();
  });

  it("não exibe placeholders de macro como se fossem atribuição", () => {
    const result = resolveLeadAttribution({
      ad_account_id: "acc-1",
      utm_campaign: "Campanha 1",
      utm_term: "{{adset_name}}",
      utm_content: "{{ad_name}}",
      meta_platform: "{{site_source_name}}",
      meta_placement: "${platform_position}",
    }, []);
    expect(result).toMatchObject({
      campaignName: "Campanha 1",
      adsetName: null,
      adName: null,
      platform: null,
      placement: null,
      status: "partial",
    });
  });

  it("marca nomes ambíguos como parciais sem escolher uma campanha", () => {
    const result = resolveLeadAttribution(
      { ad_account_id: "acc-1", utm_campaign: "Campanha" },
      [insight({ campaign_id: "camp-1", campaign_name: "Campanha" }), insight({ campaign_id: "camp-2", campaign_name: "Campanha" })] as any,
    );
    expect(result.campaignId).toBeNull();
    expect(result.coverage).toBe("sem_vinculo");
    expect(result.status).toBe("partial");
  });

  it("mostra origem e campanha do RD sem inventar vínculo Meta", () => {
    const result = resolveLeadAttribution({
      source: "Busca Paga | Facebook Ads",
      campaign: "[DRA RANNIELY] [HARMONIZAÇÃO] [ALUNA] BR",
    }, []);
    expect(result).toMatchObject({
      source: "Busca Paga | Facebook Ads",
      campaignName: "[DRA RANNIELY] [HARMONIZAÇÃO] [ALUNA] BR",
      method: "unmatched",
      status: "partial",
    });
    expect(result.adId).toBeNull();
  });
});
