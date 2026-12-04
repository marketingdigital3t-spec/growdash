-- Reconciliação Meta Lead Ads x negócios RD: a busca por telefone estava
-- quebrada e cara ao mesmo tempo.
--
-- 1) A função `growdash_normalize_phone` removia a regex '\\D' como texto
--    literal, em vez de remover tudo que não é dígito. Com
--    standard_conforming_strings ligado, `'\\D'` é a string de dois
--    caracteres \ e D — não a classe de não-dígitos. Resultado: 615 dos 840
--    leads da Meta (formatados com máscara) nunca casavam por telefone, e
--    os índices criados sobre essa função eram inúteis.
--
-- 2) Quando as variantes exatas de telefone falhavam, o reconciliador caía
--    num fallback que varria até 2.000 linhas de `meta_leads` (com a coluna
--    jsonb `raw`) e filtrava em memória. Em 5 horas isso foram 5.284
--    varreduras, 1.475 s de tempo de banco e 27.681 requisições a
--    /rest/v1/meta_leads. Com o pool de conexões saturado, a query
--    `ad_accounts` do navegador passou a levar até 29 s — e o app a aborta em
--    2,5 s. Aí a lista de contas vinha vazia e TODOS os KPIs de mídia
--    (investimento, leads, conversões, receita) apareciam como zero, mesmo
--    com o snapshot do dia gravado no banco.
--
-- A correção usa a mesma regra de normalização do app (só dígitos) e
-- resolve a busca por telefone com índice, sem varrer a tabela.

CREATE OR REPLACE FUNCTION public.growdash_normalize_phone(_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $function$
  SELECT nullif(regexp_replace(coalesce(_value, ''), '[^0-9]', '', 'g'), '')
$function$;

-- Normalização nacional: só dígitos e sem o DDI 55, exatamente como a
-- regra de equivalência do app (phonesMatch) faz antes de comparar.
CREATE OR REPLACE FUNCTION public.growdash_normalize_phone_national(_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = public
AS $function$
  SELECT nullif(
    CASE
      WHEN length(digits) >= 12 AND left(digits, 2) = '55' THEN substr(digits, 3)
      ELSE digits
    END,
    ''
  )
  FROM (
    SELECT regexp_replace(coalesce(_value, ''), '[^0-9]', '', 'g') AS digits
  ) normalized
$function$;

-- Busca indexada do lead Meta por telefone. Replica a regra do app:
-- igualdade nacional e, quando ambos têm DDD, mesmo DDD + mesmos 8 últimos
-- dígitos. Substitui a varredura de 2.000 linhas por varredura em memória.
-- O escopo de conta é opcional de propósito: o fallback anterior do
-- reconciliador buscava em todas as contas quando a busca restrita falhava.
CREATE OR REPLACE FUNCTION public.match_meta_leads_by_phone(
  p_ad_account_id uuid,
  p_phone text,
  p_limit integer DEFAULT 100
)
RETURNS TABLE (
  meta_lead_id text,
  ad_account_id uuid,
  campaign_id text,
  adset_id text,
  ad_id text,
  form_id text,
  campaign_name text,
  adset_name text,
  ad_name text,
  form_name text,
  platform text,
  placement text,
  is_organic boolean,
  email text,
  phone text,
  full_name text,
  created_time timestamp with time zone
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH target AS (
    SELECT public.growdash_normalize_phone_national(p_phone) AS normalized
  )
  SELECT
    m.meta_lead_id,
    m.ad_account_id,
    m.campaign_id,
    m.adset_id,
    m.ad_id,
    m.form_id,
    m.campaign_name,
    m.adset_name,
    m.ad_name,
    m.form_name,
    m.platform,
    m.placement,
    m.is_organic,
    m.email,
    m.phone,
    m.full_name,
    m.created_time
  FROM public.meta_leads m
  CROSS JOIN target t
  WHERE m.phone IS NOT NULL
    AND btrim(m.phone) <> ''
    AND length(t.normalized) >= 8
    AND length(public.growdash_normalize_phone_national(m.phone)) >= 8
    AND (
      public.growdash_normalize_phone_national(m.phone) = t.normalized
      OR (
        length(t.normalized) >= 10
        AND length(public.growdash_normalize_phone_national(m.phone)) >= 10
        AND left(public.growdash_normalize_phone_national(m.phone), 2) = left(t.normalized, 2)
        AND right(public.growdash_normalize_phone_national(m.phone), 8) = right(t.normalized, 8)
      )
    )
    AND (p_ad_account_id IS NULL OR m.ad_account_id = p_ad_account_id)
  ORDER BY m.created_time DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 2000)
$function$;

REVOKE ALL ON FUNCTION public.match_meta_leads_by_phone(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_meta_leads_by_phone(uuid, text, integer) TO service_role;

-- Caminho inverso: o reconciliador também procura o negócio do RD a partir
-- do lead da Meta, e fazia a mesma varredura de 2.000 linhas de `rd_deals`.
CREATE OR REPLACE FUNCTION public.match_rd_deals_by_phone(
  p_ad_account_id uuid,
  p_phone text,
  p_limit integer DEFAULT 100
)
RETURNS TABLE (
  id uuid,
  user_id uuid,
  ad_account_id uuid,
  rd_deal_id text,
  lead_created_at timestamp with time zone,
  stage_updated_at timestamp with time zone,
  closed_at timestamp with time zone,
  raw jsonb,
  contact_name text,
  contact_email text,
  contact_phone text,
  meta_lead_id text,
  meta_form_id text,
  meta_campaign_id text,
  meta_adset_id text,
  meta_ad_id text,
  meta_attribution_method text,
  rd_connection_id uuid,
  meta_campaign_name text,
  meta_adset_name text,
  meta_ad_name text,
  meta_form_name text,
  meta_platform text,
  meta_placement text,
  meta_is_organic boolean,
  meta_attribution_status text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $function$
  WITH target AS (
    SELECT public.growdash_normalize_phone_national(p_phone) AS normalized
  )
  SELECT
    d.id,
    d.user_id,
    d.ad_account_id,
    d.rd_deal_id,
    d.lead_created_at,
    d.stage_updated_at,
    d.closed_at,
    d.raw,
    d.contact_name,
    d.contact_email,
    d.contact_phone,
    d.meta_lead_id,
    d.meta_form_id,
    d.meta_campaign_id,
    d.meta_adset_id,
    d.meta_ad_id,
    d.meta_attribution_method,
    d.rd_connection_id,
    d.meta_campaign_name,
    d.meta_adset_name,
    d.meta_ad_name,
    d.meta_form_name,
    d.meta_platform,
    d.meta_placement,
    d.meta_is_organic,
    d.meta_attribution_status
  FROM public.rd_deals d
  CROSS JOIN target t
  WHERE d.contact_phone IS NOT NULL
    AND btrim(d.contact_phone) <> ''
    AND length(t.normalized) >= 8
    AND length(public.growdash_normalize_phone_national(d.contact_phone)) >= 8
    AND (
      public.growdash_normalize_phone_national(d.contact_phone) = t.normalized
      OR (
        length(t.normalized) >= 10
        AND length(public.growdash_normalize_phone_national(d.contact_phone)) >= 10
        AND left(public.growdash_normalize_phone_national(d.contact_phone), 2) = left(t.normalized, 2)
        AND right(public.growdash_normalize_phone_national(d.contact_phone), 8) = right(t.normalized, 8)
      )
    )
    AND (p_ad_account_id IS NULL OR d.ad_account_id = p_ad_account_id)
  ORDER BY d.lead_created_at DESC
  LIMIT LEAST(GREATEST(COALESCE(p_limit, 100), 1), 2000)
$function$;

REVOKE ALL ON FUNCTION public.match_rd_deals_by_phone(uuid, text, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.match_rd_deals_by_phone(uuid, text, integer) TO service_role;

-- Índice que sustenta o caminho inverso: sufixo de 8 dígitos e DDD.
CREATE INDEX IF NOT EXISTS idx_rd_deals_phone_national_last8
  ON public.rd_deals (
    right(public.growdash_normalize_phone_national(contact_phone), 8),
    left(public.growdash_normalize_phone_national(contact_phone), 2),
    lead_created_at DESC
  )
  WHERE contact_phone IS NOT NULL AND btrim(contact_phone) <> ''
    AND length(public.growdash_normalize_phone_national(contact_phone)) >= 8;

-- Os índices sobre a função quebrada precisam ser reconstruídos: com a
-- função corrigida, o mesmo índice passa a servir a busca real.
DROP INDEX IF EXISTS public.idx_meta_leads_account_phone_created;
DROP INDEX IF EXISTS public.idx_meta_leads_account_phone_identity;
DROP INDEX IF EXISTS public.idx_meta_leads_account_phone_normalized_created;

CREATE INDEX IF NOT EXISTS idx_meta_leads_account_phone_created
  ON public.meta_leads (ad_account_id, public.growdash_normalize_phone(phone), created_time DESC)
  WHERE phone IS NOT NULL AND btrim(phone) <> '';

-- Índice pelo sufixo de 8 dígitos e pelo DDD: a regra de equivalência do app
-- aceita "mesmo DDD + mesmos 8 últimos dígitos" quando ambos os números têm
-- DDD. Sem este índice, essa equivalência ainda cairia na varredura.
CREATE INDEX IF NOT EXISTS idx_meta_leads_phone_national_last8
  ON public.meta_leads (
    right(public.growdash_normalize_phone_national(phone), 8),
    left(public.growdash_normalize_phone_national(phone), 2),
    created_time DESC
  )
  WHERE phone IS NOT NULL AND btrim(phone) <> ''
    AND length(public.growdash_normalize_phone_national(phone)) >= 8;

COMMENT ON FUNCTION public.growdash_normalize_phone(text) IS
  'Normaliza telefone para apenas dígitos. Antes removia a regex ''\\D'' como texto literal e nunca casava números com máscara.';
COMMENT ON FUNCTION public.growdash_normalize_phone_national(text) IS
  'Telefone normalizado em escala nacional: apenas dígitos e sem o DDI 55.';
COMMENT ON FUNCTION public.match_meta_leads_by_phone(uuid, text, integer) IS
  'Busca indexada de leads Meta por telefone. Substitui a varredura de 2.000 linhas que saturava o pool de conexões.';
COMMENT ON INDEX public.idx_meta_leads_phone_national_last8 IS
  'Busca por telefone pelo sufixo de 8 dígitos, usada pela reconciliação Meta x RD.';
