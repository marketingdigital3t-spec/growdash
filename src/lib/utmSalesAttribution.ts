/**
 * Atribuicao de venda por UTM do RD Station.
 *
 * O RD e a fonte da verdade do rastreamento: as UTMs sao preenchidas
 * manualmente no RD no momento da venda. A Meta entra apenas para
 * enriquecer a linha com os numeros reais (investimento, leads) e o nome
 * canonico da campanha, conjunto e anuncio.
 *
 * Mapeamento dos UTMs (padrao adotado na operacao):
 *   utm_campaign -> nome da campanha
 *   utm_term     -> nome do conjunto de anuncios
 *   utm_medium   -> nome do anuncio
 *
 * O nome no UTM e livre (ex: "[GTM] 25/11 | LEAD | C...") e nao casa
 * por igualdade com o nome canonico da Meta. O casamento usa
 * normalizacao: remove pontuacao, acentos e prefixos de campanha, e
 * compara por tokens significativos. Quando o casamento falha, a linha
 * mantem o UTM original do RD e o motivo fica explicito -- nunca
 * "Nao atribuida" generico.
 */

export type UtmAttributionReason =
  | "utm_da_meta"
  | "id_da_meta"
  | "utm_do_rd"
  | "sem_utm"
  | "utm_sem_correspondencia";

export type UtmAttributionLevel = "meta" | "rd" | "none";

export interface UtmAttributionInput {
  /** UTM gravado no negocio do RD. */
  utm_campaign?: string | null;
  utm_term?: string | null;
  utm_medium?: string | null;
  utm_content?: string | null;
  utm_source?: string | null;
  /** ID do lead da Meta, quando o RD tem o vinculo. */
  meta_lead_id?: string | null;
  /** ID do anuncio na Meta. */
  meta_ad_id?: string | null;
  /** ID do conjunto na Meta. */
  meta_adset_id?: string | null;
  /** ID da campanha na Meta. */
  meta_campaign_id?: string | null;
}

export interface MetaHierarchyEntry {
  campaign_id?: string | null;
  adset_id?: string | null;
  ad_id?: string | null;
  campaign_name?: string | null;
  adset_name?: string | null;
  ad_name?: string | null;
}

export interface UtmAttributionResult {
  campaign: string;
  adset: string;
  creative: string;
  /** UTM original do RD, sempre preservado para conferencia. */
  utmCampaign: string | null;
  utmTerm: string | null;
  utmMedium: string | null;
  level: UtmAttributionLevel;
  reason: UtmAttributionReason;
  /** Explicacao pronta para exibir quando a linha nao foi atribuida. */
  detail: string;
}

const EMPTY = "Não identificada";

function clean(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

/** Remove acentos, pontuacao e espacos colapsados, mantendo letras e digitos. */
export function normalizeTrackingLabel(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * Tokens significativos de um rotulo: descarta ruido de campanha
 * ("[GTM]", datas, "LEAD", "C") que aparece tanto no UTM quanto no nome
 * canonico da Meta e nao carrega informacao de identificacao.
 */
export function significantTokens(value: string | null | undefined): string[] {
  const NOISE = new Set([
    "gtm", "meta", "ads", "ad", "lead", "leads", "c", "cc", "criativo", "video", "imagem",
    "static", "reels", "stories", "feed", "search", "shs", "prospecting", "retargeting",
    "venda", "vendas", "conversao",
    "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez",
  ]);
  return normalizeTrackingLabel(value)
    .split(" ")
    .filter((token) => token.length > 1 && !NOISE.has(token) && !/^\d{1,2}$/.test(token));
}

/**
 * Casa um rotulo livre do UTM com um rotulo canonico da Meta por tokens
 * significativos compartilhados. Exige pelo menos um token coincidente de
 * identificacao (nao apenas ruido comum).
 */
export function labelsMatch(utmLabel: string | null | undefined, metaLabel: string | null | undefined): boolean {
  const utmTokens = significantTokens(utmLabel);
  const metaTokens = significantTokens(metaLabel);
  if (!utmTokens.length || !metaTokens.length) return false;
  const shared = utmTokens.filter((token) => metaTokens.includes(token));
  return shared.length > 0;
}

/** Localiza o registro da hierarquia Meta que corresponde aos UTMs do RD. */
export function matchMetaHierarchy(
  input: UtmAttributionInput,
  hierarchy: MetaHierarchyEntry[],
): MetaHierarchyEntry | null {
  // 1. ID do anuncio e o match mais forte: nao depende de nome.
  if (input.meta_ad_id) {
    const byAd = hierarchy.find((row) => row.ad_id && row.ad_id === input.meta_ad_id);
    if (byAd) return byAd;
  }
  if (input.meta_campaign_id) {
    const campaignRows = hierarchy.filter((row) => row.campaign_id && row.campaign_id === input.meta_campaign_id);
    if (campaignRows.length) {
      const byCampaignLabels = campaignRows.find((row) =>
        (!input.utm_term || labelsMatch(input.utm_term, row.adset_name))
        && (!input.utm_medium || labelsMatch(input.utm_medium, row.ad_name)),
      );
      return byCampaignLabels ?? {
        campaign_id: input.meta_campaign_id,
        campaign_name: campaignRows[0].campaign_name,
      };
    }
  }
  if (input.meta_adset_id) {
    const byAdset = hierarchy.find((row) => row.adset_id && row.adset_id === input.meta_adset_id);
    if (byAdset) return byAdset;
  }
  // 2. Nome: a campanha pelo UTM e a chave do agrupamento.
  if (input.utm_campaign) {
    const byName = hierarchy.find((row) => labelsMatch(input.utm_campaign, row.campaign_name));
    if (byName) return byName;
  }
  if (input.utm_term) {
    const byTerm = hierarchy.find((row) => labelsMatch(input.utm_term, row.adset_name));
    if (byTerm) return byTerm;
  }
  if (input.utm_medium) {
    const byMedium = hierarchy.find((row) => labelsMatch(input.utm_medium, row.ad_name));
    if (byMedium) return byMedium;
  }
  return null;
}

/**
 * Resolve a atribuicao de uma venda.
 *
 * Precedencia:
 * 1. ID do Meta presente -> usa a hierarquia canonica da Meta.
 * 2. Sem ID, mas com UTM preenchido no RD -> usa o UTM do RD como
 *    rotulo e tenta enriquecer com a hierarquia da Meta.
 * 3. Sem UTM algum -> linha sem rastreamento, com motivo explicito.
 */
export function resolveUtmAttribution(
  input: UtmAttributionInput,
  hierarchy: MetaHierarchyEntry[] = [],
): UtmAttributionResult {
  const utmCampaign = clean(input.utm_campaign);
  const utmTerm = clean(input.utm_term);
  const utmMedium = clean(input.utm_medium);
  const utmContent = clean(input.utm_content);
  const hasAnyUtm = Boolean(utmCampaign || utmTerm || utmMedium);

  const hasMetaId = Boolean(input.meta_ad_id || input.meta_campaign_id || input.meta_adset_id || input.meta_lead_id);
  const match = matchMetaHierarchy(input, hierarchy);

  if (hasMetaId && match) {
    return {
      campaign: clean(match.campaign_name) ?? utmCampaign ?? EMPTY,
      adset: clean(match.adset_name) ?? utmTerm ?? EMPTY,
      creative: clean(match.ad_name) ?? utmMedium ?? utmContent ?? EMPTY,
      utmCampaign,
      utmTerm,
      utmMedium,
      level: "meta",
      reason: "utm_da_meta",
      detail: "Atribuída pelo vínculo com a Meta.",
    };
  }

  if (hasAnyUtm) {
    return {
      campaign: utmCampaign ?? EMPTY,
      adset: utmTerm ?? EMPTY,
      creative: utmMedium ?? utmContent ?? EMPTY,
      utmCampaign,
      utmTerm,
      utmMedium,
      level: "rd",
      reason: match ? "utm_da_meta" : "utm_sem_correspondencia",
      detail: match
        ? "Atribuída pelo UTM do RD, enriquecida com o nome da Meta."
        : "UTM preenchido no RD, mas sem correspondência na Meta.",
    };
  }

  return {
    campaign: EMPTY,
    adset: EMPTY,
    creative: EMPTY,
    utmCampaign: null,
    utmTerm: null,
    utmMedium: null,
    level: "none",
    reason: "sem_utm",
    detail: "Sem UTM preenchido no RD para esta venda.",
  };
}

/** Texto curto para a coluna de decisao. */
export function attributionDecisionLabel(reason: UtmAttributionReason): string {
  switch (reason) {
    case "utm_da_meta":
      return "Rastreada";
    case "id_da_meta":
      return "Rastreada";
    case "utm_do_rd":
      return "Rastreada pelo RD";
    case "utm_sem_correspondencia":
      return "UTM sem correspondência";
    default:
      return "Sem UTM";
  }
}
