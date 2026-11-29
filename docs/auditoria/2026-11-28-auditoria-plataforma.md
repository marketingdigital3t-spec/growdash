# Auditoria Integral da Plataforma Growdash — 28/11/2026

**Branch:** `audit/full-platform-2026-11-28` (a partir de `origin/main` @ `0cb41108`)
**Método:** 8 auditorias paralelas → verificação adversarial → plano por fases
**Resultado:** 87 achados → **65 confirmados**, 5 refutados, 26 requerem evidência em runtime

---

## Dimensões auditadas

| Dimensão | Achados | Resultado |
|---|---|---|
| Atribuição RD/Meta | 21 | todos os 6 bugs (B1–B6) confirmados |
| Identidade visual por fase | 8 | B7 e B8 confirmados |
| Qualidade e defeitos funcionais | 17 | confirmados |
| Segurança e RLS | 7 | isolamento de tenant do Kanban confirmado como crítico |
| Performance e bundle | 9 | confirmados |
| Backend / edge functions | 5 | confirmados |
| Schema e migrations | 9 | confirmados |
| Cobertura de testes | 11 | confirmados |

---

## Achado crítico — isolamento multi-tenant do Kanban

`supabase/migrations/20260802135626_create_kanban_boards.sql:38-43`

```sql
CREATE POLICY "Users can manage kanban boards" ON public.kanban_boards
  FOR ALL TO authenticated USING (true);
CREATE POLICY "Users can manage kanban lists" ON public.kanban_lists
  FOR ALL TO authenticated USING (true);
CREATE POLICY "Users can manage kanban cards" ON public.kanban_cards
  FOR ALL TO authenticated USING (true);
```

Qualquer usuário autenticado lê, altera e **apaga** quadros de qualquer outro tenant.

**Schema relevante:**
- `kanban_boards.workspace_id` é **TEXT** (não UUID) — exige `NULLIF(workspace_id,'')::uuid`
- `kanban_lists` e `kanban_cards` **não têm** `workspace_id` — o filtro precisa atravessar `board_id`/`list_id` via `EXISTS`
- Helpers disponíveis: `public.is_workspace_member(uuid, uuid)`, `public.can_manage_workspace(uuid, uuid)`, `public.is_master(uuid)`

**Correção:** migration nova (não editar a aplicada) que remove as 3 policies permissivas e cria policies por tenant. **Gate L3** — não aplicada automaticamente.

---

## Bugs de atribuição RD/Meta

| ID | Arquivo:linha | Problema |
|---|---|---|
| B1 | `src/lib/opportunityAttribution.ts:43` | Filtra só `stage_bucket === "opportunity"`; vendas em `"client"`/`win:true` nunca entram na tabela de oportunidades |
| B2 | `src/lib/opportunityAttribution.ts:24` | `status = !campaignId ? "unmatched"` — atribuição resolvida **por nome** vira falso negativo |
| B3 | `src/components/funnel-analysis/FunnelSalesAttribution.tsx:106-108` | Só resolve nomes se `ad_id` bater **exatamente** no insights; `rd_deals` já tem `meta_campaign_name`/`meta_adset_name`/`meta_ad_name` |
| B4 | `src/hooks/useAttribution.ts:36,53` | Ignora o trio Meta e os nomes; usa só `matched_campaign_id` (match fraco por nome) |
| B5 | `supabase/functions/rd-sync-deals/index.ts:1373-1374` | Nunca lê `utm_medium` como fallback de `meta_ad_name`; `utm_source` nunca é lido para origem |
| B6 | `src/growdash/CrmPage.tsx:1490` | Fallback inventado que só reconhece `"AD01"` — no RD real o anúncio está em `utm_medium` (`AD08_VIDEO_SP`) e `utm_content` vem vazio |

**Outros defeitos confirmados:** vendas sem touch fora do denominador; `.limit(5000)` sem paginação; escopo de período sem timezone São Paulo explícito; match parcial por `includes` que casa com duas campanhas; dedupe sem identidade composta (`rd_connection_id`/`ad_account_id` + `rd_deal_id`).

---

## Bugs de identidade visual por fase

| ID | Arquivo:linha | Problema |
|---|---|---|
| B7 | `src/styles/premium.css:222-320` | Bloco `html.dark` define tokens de superfície com **azul fixo** e vem **depois** das paletas de fase no mesmo arquivo → vence por ordem |
| B8 | `src/index.css:14783` | `html.dark .brand-shell :is(...) :is(...)` com `!important` fixa o fundo azul-escuro em todos os cards do dashboard → borda roxa, interior cinza |

**Flash neon:** o bloco antigo `gd-neon-flash` (`premium.css:1144-1185`) anima cards, botões e a **sidebar** em todas as fases com ciano fixo. O requisito é flash só em Órbita (médio, 3.2s) e Galáxia (forte, 1.6s); Terra sem flash. Já existe o bloco correto `===== FLASH / PULSO =====` ao final do arquivo.

**Ordem real de import:** `main.tsx` → `index.css` (17) → `premium.css` (18) → `themes.css` (19). `themes.css` vem por último e ainda contradiz `premium.css`.

---

## Defeitos funcionais adicionais

- `src/growdash/CrmPage.tsx:1490` — hack `AD01` inventado (ver B6)
- `src/pages/PerformanceSummaryPage.tsx:152` — `useMemo` com dependência ausente `confirmedSales`
- `src/components/funnel-analysis/FunnelAudienceProfile.tsx:601` — erro de query engolido
- `supabase/functions/rd-backfill-touches/index.ts:202` — delete de touches sem escopo por conta
- `supabase/functions/rd-backfill-touches/index.ts:158` — sem paginação
- `supabase/functions/sales-webhook/index.ts:47` — evento com `processed_at` nulo não é reprocessável

---

## Cobertura de testes

- 246 arquivos de teste unitário, 9 visuais, 252 no total
- **43 testes leem código-fonte como texto** — frágeis: `dashboardCosmicContract.test.ts` quebrou 2 vezes durante o rebranding
- **8 arquivos de teste sem nenhum `expect`**
- **Zero testes** dentro das 83 edge functions
- Rotas grandes sem cobertura: `Campaigns.tsx` (2181), `CrmPage.tsx` (1682), `KanbanPage.tsx` (2255), `FunnelAnalysis.tsx` (1088), `ModulePage.tsx` (905), `ExpertOperationsView.tsx` (883), `InvoicePdfStudio.tsx` (1152), `CampaignDetailSheet.tsx` (837)

---

## Portões

**Seguro executar agora:** lint, typecheck, testes, build, profiling local; preparar patches e testes sem publicar.

**Requer decisão do usuário:** começar pelo bloqueio crítico de segurança RLS ou pela atribuição RD/Meta; definir janela e ambiente para migrations e E2E autenticado; aprovar consolidação ampla de tokens CSS.

**Gate L3 (irreversível):** aplicar migrations RLS no Supabase remoto; publicar funções corrigidas; alterar credenciais/secrets/retensão de PII; executar backfill ou reprocessamento em massa.

---

## Estado não verificado

Produção/Cloudflare e navegador não foram revalidados nesta etapa (auditoria estática local). Schema drift real entre `types.ts` e o banco ativo não foi provado — requer acesso autorizado ao catálogo Supabase. Impacto de renderização e índices remotos depende de profiling/EXPLAIN em produção.
