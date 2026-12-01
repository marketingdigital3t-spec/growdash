# Prompt Master — Auditoria de Linha por Linha de TODO o Back End (Growdash)

> **Objetivo:** auditar linha por linha todo o back end da Growdash (Edge Functions, migrations, RAG, MCP, integrações externas, API, loop engineering, autenticação, autorização, observabilidade), produzir achados com evidência de código, gerar um prompt de correção a partir desses achados, e depois corrigir com subagentes em paralelo, testando e verificando antes de finalizar.
> **Prazo total:** 2h (auditoria) → geração do prompt de correção (25 min) → 3h (correção + teste + verificação).
> **Idioma de execução:** português-BR.
>
> **Auditoria já executada (2026-11-29 → 2026-12-01):** os 61 achados foram corrigidos e
> publicados. A arquitetura real do back end, os achados com a correção de cada um, os riscos
> que ficaram pendentes e as lições de método estão consolidados em
> [`audit/09-inteligencia-consolidada.md`](../../../audit/09-inteligencia-consolidada.md).
> **Leia esse documento antes de reauditar** — ele evita repetir as mesmas conclusões.

---

## 1. Contexto confirmado do projeto (não inventar, não supor)

O back end da Growdash é constituído por:

- **Runtime de back end:** Supabase Edge Functions em Deno (~55 funções ativas em `supabase/functions/`).
- **Banco de dados:** PostgreSQL 15+ no Supabase (projeto `cixnvosxqlacjbpymjha`), schema `public` com 286 migrations versionadas em `supabase/migrations/`.
- **Autenticação:** Supabase GoTrue (Email/Password, Claude Opus 5 OAuth, Apple/iCloud).
- **Storage:** Supabase Storage (buckets de relatórios, mídias, criativos).
- **Camada de IA / RAG:** OpenAI API (GPT-4 / GPT-4.1-mini) via Edge Functions + Protocolo MCP (`meta-traffic-mcp`) + RAG relacional determinístico (injeção estruturada de contexto via SQL no system prompt). **Não há RAG documental vetorial / pgvector neste repositório.**
- **Integrações externas:** Meta Graph API (Marketing), RD Station CRM API, WhatsApp Cloud API / WAHA, Claude Opus 5 Workspace (Drive, Gmail, Sheets), HubSpot CRM, Instagram Graph API.
- **Observabilidade:** Sentry (Deno SDK nas Edge Functions + Browser SDK no frontend), tabelas de auditoria `sync_execution_runs` e `job_runs`.
- **Loop engineering:** scripts em `src/lib/loopEngineering*` (detect, repair, release, gates, detectors, remediation, redaction, runner, workflow) e CI em `.github/workflows/loop-engineering.yml`.
- **Frontend que consome o back end:** Next.js / Vite no `src/` (App Router), consumindo Supabase via `src/integrations/supabase/` e `src/lib/api/apiClient.ts`.
- **Ambientes:** Produção (`https://growdash.com.br`, Cloudflare Pages + Supabase produção), sem Supabase Branching (todas as Edge Functions e migrations apontam direto para produção), desenvolvimento local aponta para o Supabase de produção (risco de falta de segregação).

**Variáveis de ambiente sensíveis (NUNCA exponha valores reais no relatório; use `[REDACTED]`):** `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `AI_API_URL`, `AI_API_KEY`, `AI_MODEL`, `OPENAI_API_KEY`, `META_APP_ID`, `META_APP_SECRET`, `META_GRAPH_API_VERSION`, `META_WEBHOOK_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WAHA_BASE_URL`, `WAHA_API_KEY`, `Claude Opus 5_OAUTH_CLIENT_ID`, `Claude Opus 5_OAUTH_CLIENT_SECRET`, `HUBSPOT_CLIENT_ID`, `HUBSPOT_CLIENT_SECRET`, `CRON_SECRET`, `SENTRY_DSN`.

**Regras do projeto (AGENTS.md) que valem para esta auditoria:**
1. Verificar árvore Git, diff, arquivos relacionados e testes locais antes de editar.
2. Consultar branch atual, `git fetch` e divergência com `origin/main`; não assumir que o checkout local é a versão publicada.
3. Cloudflare Pages: conferir deployment de produção ativo, URL e hash/commit de origem; confirmar que os assets servidos pertencem à versão esperada.
4. Somente depois das três verificações anteriores, abrir a rota autenticada e testar o fluxo afetado. Ler console e interface após cada reload/navegação.
5. Escopo estrito: focar exclusivamente no ajuste solicitado. Se CI/banco/infra estiverem travados, avisar com diagnóstico e custo estimado — nunca expandir unilateralmente.
6. Migrations antes do commit: verificar schemas existentes, nomes reais de colunas, blocos condicionais defensivos `IF EXISTS`, e qualificar extensões explicitamente com schema de instalação.

---

## 2. Áreas de back end a auditar (checklist obrigatório)

Cada subagente deve varrer sua área linha por linha e não pular nenhuma. Áreas:

| Área | Onde fica | O que auditar |
|------|-----------|---------------|
| **Edge Functions / API** | `supabase/functions/*/index.ts` + `_shared/*` | Todas as ~55 funções: entrada, validação de JWT, service role, timeouts, retry, idempotência, erros, resposta, secrets expostos no código. |
| **Migrations / Banco / RLS** | `supabase/migrations/*.sql` | 286 migrations: `ENABLE ROW LEVEL SECURITY`, políticas RLS, índices, extensões qualificadas com schema, chaves expostas, DDL destrutivo sem `IF EXISTS`. |
| **RAG (recuperação de contexto)** | `supabase/functions/ask-ai/index.ts`, `supabase/functions/agent-office-chat/index.ts`, `supabase/functions/whatsapp-agent-reply/index.ts` | Fontes canônicas, `source`/`scope`/`status`/`coverage`/`retrieved_at`, ausência convertida em zero, histórico não confiável como fato, knowledge JSON. |
| **MCP (Model Context Protocol)** | `supabase/functions/meta-traffic-mcp/index.ts`, `supabase/functions/_shared/mcpContract.ts` | Tools expostas, validação de tenant/autorização (`workspace_id`), Bearer token, cursores, superfície de rede deny-by-default. |
| **Integrações externas** | `supabase/functions/sync-meta-*`, `sync-rd-crm`, `rd-sync-deals`, `whatsapp-*`, `Claude Opus 5-*`, `hubspot-*`, `instagram-*` | Timeouts, deadlines compartilhados entre retries, classificação de erro retryable, webhook idempotência, assinatura/segredo rotativo, URLs configuráveis (rejeitar IPv4/IPv6 alternativos, hosts privados, downloads sem limite), parser locale-aware de valores monetários. |
| **Loop engineering** | `src/lib/loopEngineering*` + `.github/workflows/loop-engineering.yml` | detect/repair/release, allowlist de comandos, achados não inventados, planos declarativos para RLS/permissões/secrets/webhooks/métricas financeiras, redação de tokens. |
| **Autenticação e sessão** | `supabase/functions/admin-create-user`, `meta-oauth-*`, `Claude Opus 5-workspace-oauth-*`, `hubspot-oauth-*`, `instagram-oauth-*`, `src/contexts/AuthContext.tsx`, `src/integrations/supabase/authFetch.ts`, `authPersistence.ts` | `verify_jwt = false` com validação interna, state de OAuth, troca de code por token, refresh de sessão, logout/invalidação, MFA, admin create user. |
| **Autorização / multi-tenancy** | Todas as funções que leem/escrevem banco | `workspace_id` derivado do workspace ativo, `workspace_members`/`has_role`, escritas cross-tenant, RLS habilitado em todas as tabelas, service role repetindo escopo de workspace no filtro. |
| **Segredos e chaves expostas** | Todo `supabase/functions/`, `src/lib/`, `.env.example` | Chaves/API tokens hardcoded, `SUPABASE_SERVICE_ROLE_KEY` exposto ao frontend, secrets não presentes em `.env.example`, validação de schema no boot, rotação. |
| **Webhooks e callbacks** | `meta-webhook`, `whatsapp-webhook`, `sales-webhook`, `workflow-webhook`, `crm-lead-webhook`, `rd-connection-webhook-secret` | Idempotência antes de efeitos lentos, retry de `received`/`failed`, confirmar `processed` só depois da persistência, não responder 200 após perder persistência, não reabrir mensagem já aceita. |
| **Jobs / Cron / agendamento** | `daily-incremental-sync`, `daily-reconciliation`, `sync-meta-hourly`, `monitor-oauth-health`, `rd-resync-cron`, `workflow-scheduler`, `whatsapp-followup-sweep` | Índice parcial único + tratamento de `23505`, SELECT seguido de INSERT não é lock, timeout/deadline compartilhado entre retries, recuperabilidade por cursor. |
| **Cobrança / billing** | `src/App.tsx` (mock), migrations `workspace_subscriptions`, `financial_invoices`, `src/pages/PublicInvoiceForm.tsx` | Estado não implementado/mockado, valores monetários nunca viram zero silenciosamente, parser brasileiro/americano coberto por regressão. |
| **Observabilidade e auditoria** | Sentry DSN, `sync_execution_runs`, `job_runs`, `audit_events` | Tokens/cookies/authorization headers/query parameters sensíveis substituídos por `[REDACTED]`, falha/indisponibilidade nunca convertidas em zero. |

---

## 3. Sequência explícita de etapas

### Etapa A — Preparação e isolamento (antes de qualquer leitura profunda)
1. Conferir branch atual (`audit/full-platform-2026-11-28`), `git fetch origin`, divergência com `origin/main`.
2. Listar todas as Edge Functions em `supabase/functions/` e todas as migrations em `supabase/migrations/`.
3. Listar variáveis de ambiente em `.env.example` e quais estão faltando validação no boot.
4. Criar pasta de relatórios: `reports/auditoria-backend-YYYYMMDD-HHMM/`.
5. Marcar o commit SHA inicial no relatório de execução.

### Etapa B — Auditoria de linha por linha (2h, subagentes em paralelo)
Cada subagente recebe uma área da tabela da seção 2 e retorna um relatório no formato da seção 4. Nenhuma área fica sem cobertura. O loop engineering roda `detect` para registrar achados de release/test/build.

### Etapa C — Consolidação e matriz de risco
Unir os relatórios dos subagentes, deduplicar por assinatura (como `loopEngineeringContract.dedupeFindings`), classificar por severidade (seção 5), produzir `audit/01-backend-findings.md` e `audit/03-risk-matrix.md`.

### Etapa D — Geração do prompt de correção (25 min)
A partir dos achados confirmados, gerar `audit/04-remediation-prompt.md` (ou `docs/superpowers/prompts/PROMPT_CORRECAO_BACKEND_*.md`) com:
- Lista de achados com arquivo:linha, severidade, causa reproduzida, correção proposta, teste de verificação, esforço, dependências, risco, rollback.
- Invariantes de correção (seção 8).
- Plano de remediação declarativo (causa reproduzida, assinaturas dos achados, arquivos/migrations, testes, escopo, snapshot/backup, rollback, condições de abortar).

### Etapa E — Correção com subagentes em paralelo (3h)
Cada subagente corrige um conjunto independente de arquivos (sem sobreposição), seguindo o prompt de correção. Após cada correção:
- Teste que reproduza o erro + teste do limite relevante.
- Gates locais: TypeScript, lint, build, diff check (`git diff --check`).
- Reexecutar a auditoria naquela área até não haver candidatos sem tratamento.

### Etapa F — Publicação e verificação final
- Commit, envio ao GitHub, publicação no Cloudflare Pages.
- Repetir verificações de Cloudflare (deployment ativo, hash/commit de origem, assets) e navegador (rota autenticada, console, interface).
- Relato separado por achado: confirmado localmente / publicado / verificado em produção / bloqueado por credencial ou ambiente.

---

## 4. Estrutura de entrega de cada subagente (formato obrigatório)

Cada subagente deve retornar um relatório Markdown com estas seções, na ordem:

```
## Relatório de Auditoria — <ÁREA>
**Subagente:** <nome>
**Área auditada:** <ex: Edge Functions Meta / Migrations RLS / RAG ask-ai / MCP meta-traffic-mcp>
**Arquivos varridos:** <lista de caminhos>
**Commit SHA inicial:** <sha>
**Horário de início / término:** <ISO>

### Achados (um por achado, modelo obrigatório)
- **ID:** GRO-<ÁREA>-NNN
- **Severidade:** crítica | alta | média | baixa
- **Categoria:** runtime | data_availability | performance | security | authorization | build | test | deployment | integration
- **Camada:** frontend | backend | database | integration | release
- **Arquivo:linha:** <caminho>:<linha>
- **Entrada:** <o que dispara o fluxo>
- **Causa reproduzida:** <descrição curta do erro>
- **Efeito observado:** <o que acontece na prática>
- **Recurso afetado:** <tabela, função, integração, segredo>
- **Condição de reprodução:** <passos para reproduzir>
- **Resultado observado:** <saída real, logs, resposta HTTP, banco>
- **Menor correção proposta:** <mudança coesa mínima no ponto de origem>
- **Teste de verificação:** <como provar que foi corrigido>
- **Esforço estimado:** <P = até 2h | M = 2-6h | G = >6h>
- **Dependências:** <nenhuma ou lista>
- **Risco da correção:** <o que pode quebrar e como mitigarlo>
- **Status:** confirmado_localmente | publicado | verificado_producao | bloqueado_credencial_ambiente

### Invariantes verificadas nesta área
- <lista de invariantes da seção 8 que foram checadas e passaram ou falharam>

### Evidência sanitizada
- Tokens, cookies, authorization headers, senhas e query parameters sensíveis substituídos por `[REDACTED]`.
- Nunca expor valores reais de secrets.

### Não auditado / bloqueado
- <áreas ou arquivos que não foi possível auditar e por que>
```

---

## 5. Critérios de severidade

| Severidade | Definição | Exemplos |
|------------|-----------|----------|
| **Crítica** | Vazamento de credenciais, escrita cross-tenant, execução remota de código, bypass de autenticação, exposição de service role ao frontend. | `SUPABASE_SERVICE_ROLE_KEY` hardcoded, `ad_accounts` sem `workspace_id`, webhook sem idempotência que duplica pagamento. |
| **Alta** | Perda de integridade de dados, ausência de RLS em tabela sensível, chamada externa sem timeout, webhook respondendo 200 após falha de persistência. | `sync-meta-hourly` sem timeout, `lead_report_share_rate_limits` sem RLS, `meta-connect-token` sem validação de workspace. |
| **Média** | Degradação de observabilidade, retry sem deadline compartilhado, ausência de índice parcial único, valores monetários virando zero silenciosamente. | `workflow-execute` sem timeout, `job_runs` sem índice único, `null` convertido em `0` sem evidência. |
| **Baixa** | Logs sem redação, falta de teste de regressão, inconsistência de naming, documentação desatualizada. | Sentry DSN sem redação em console, migration sem comentário. |

**Regras de classificação automática (alto risco):**
- Severidade crítica ou alta; OU
- Camada `database`, `security`, `authorization`, `integration`; OU
- Categoria `security` ou `authorization`; OU
- Título/evidência contendo `secret|token|webhook|callback|permission|metric|finance|financial|rls|migration` (regex, case-insensitive).

---

## 6. Subagentes em paralelo e suas responsabilidades

Lançar **um subagente por área** (todos em paralelo, nenhum aguarda o outro). Nenhum subagente toca arquivos de outro subagente.

| Subagente | Área | Arquivos principais |
|-----------|------|---------------------|
| `agente-edge-functions` | Edge Functions / API | `supabase/functions/*/index.ts`, `_shared/*` |
| `agente-migrations-rls` | Migrations, banco, RLS | `supabase/migrations/*.sql` |
| `agente-rag-mcp` | RAG e MCP | `supabase/functions/ask-ai/index.ts`, `agent-office-chat`, `whatsapp-agent-reply`, `meta-traffic-mcp`, `_shared/mcpContract.ts` |
| `agente-integracao-meta` | Integração Meta | `supabase/functions/sync-meta-*`, `meta-oauth-*`, `meta-webhook`, `meta-traffic-mcp` |
| `agente-integracao-crm-rd` | Integração RD Station | `supabase/functions/sync-rd-crm`, `rd-sync-deals`, `rd-reconcile-metrics`, `rd-backfill-touches`, `rd-*` |
| `agente-integracao-whatsapp` | WhatsApp / WAHA | `supabase/functions/whatsapp-*`, `waHA_*` |
| `agente-integracao-Claude Opus 5-hubspot-instagram` | Claude Opus 5 Workspace / HubSpot / Instagram | `supabase/functions/Claude Opus 5-*`, `hubspot-*`, `instagram-*` |
| `agente-auth-sessao` | Autenticação e sessão | `supabase/functions/admin-create-user`, `*oauth-*`, `src/contexts/AuthContext.tsx`, `src/integrations/supabase/auth*.ts` |
| `agente-secrets-chaves` | Segredos e chaves expostas | Todo `supabase/functions/`, `src/lib/`, `.env.example` |
| `agente-webhooks-callbacks` | Webhooks e callbacks | `meta-webhook`, `whatsapp-webhook`, `sales-webhook`, `workflow-webhook`, `crm-lead-webhook` |
| `agente-jobs-cron` | Jobs / Cron / agendamento | `daily-incremental-sync`, `daily-reconciliation`, `sync-meta-hourly`, `monitor-oauth-health`, `rd-resync-cron`, `workflow-scheduler`, `whatsapp-followup-sweep` |
| `agente-loop-engineering` | Loop engineering | `src/lib/loopEngineering*`, `.github/workflows/loop-engineering.yml` |
| `agente-observabilidade` | Observabilidade e auditoria | Sentry, `sync_execution_runs`, `job_runs`, `audit_events`, redação de sensíveis |

**Regra de não-sobreposição:** antes de começar, cada subagente declara sua área; se duas áreas compartilham um arquivo (ex: `ask-ai` toca RAG e Meta), o subagente de RAG/MCP é o dono do arquivo e os outros apenas referenciam, não editam.

---

## 7. Invariantes de correção (obrigatório em toda correção)

1. Toda chamada externa tem timeout explícito, deadline da operação e classificação de erro retryable.
2. O deadline é compartilhado entre retries; nenhum retry pode ultrapassar o orçamento da função.
3. Persistência crítica verifica `{ data, error }`; erro de gravação impede ACK de sucesso ou registra estado pendente idempotente.
4. Webhooks persistem identidade/idempotência antes de executar efeitos lentos.
5. Datas civis usam o fuso do workspace e intervalo semiaberto `[início, fim_exclusivo)`.
6. Erros de fornecedor nunca são convertidos silenciosamente em zero, lista vazia ou sucesso.
7. Controles de aprovação e de fila usam compare-and-set (`status` esperado + retorno afetado); replays e corridas são respostas idempotentes.
8. Um timeout depois de um efeito externo é tratado como resultado incerto e exige reconciliação/outbox antes de nova tentativa.
9. Consultas com service role repetem o escopo de workspace/ator no próprio filtro; RLS não é barreira suficiente quando o cliente usa service role.
10. A superfície de rede é deny-by-default para URLs informadas por usuários; limites de tamanho são verificados antes de decodificar ou armazenar conteúdo.
11. Valores financeiros preservam `null` quando não há fonte confiável; parsing brasileiro e americano é coberto por regressão.
12. Campos de atribuição Meta só são gravados quando vieram do payload, catálogo ou API autorizada; ausência permanece nula.
13. Toda mudança tem teste de regressão e passa por testes, TypeScript, lint, build, diff check, GitHub, Supabase/Edge Functions, Cloudflare e navegador autenticado.
14. Dados ausentes permanecem indisponíveis; nunca substituir erro, ausência ou timeout por zero, coleção vazia ou dado inventado.
15. Funções com `verify_jwt = false` precisam validar assinatura, segredo rotativo, service role ou segredo de cron dentro da própria função.

---

## 8. Como gerar o prompt de correção a partir dos achados

A partir do relatório consolidado da Etapa C, gerar o `audit/04-remediation-prompt.md` com:

```
# Prompt de Correção — Backend Growdash (gerado em <data>)

## Fonte
Gerado a partir da auditoria de linha por linha do back end (relatórios em reports/auditoria-backend-*/).

## Invariantes aplicáveis
<Todas as invariantes da seção 7>

## Achados a corrigir (lista)
Para cada achado confirmado:
- ID, severidade, arquivo:linha, causa reproduzida, correção proposta, teste de verificação, esforço, dependências, risco, rollback.

## Plano de remediação declarativo
Cada item que altere RLS, permissões, autenticação, webhooks, callbacks, secrets ou métricas financeiras deve declarar:
1. Causa reproduzida
2. Assinaturas dos achados (exatamente as reproduzidas na mesma execução; curingas `*` rejeitados)
3. Arquivos/migrations afetados
4. Testes declarados (antes e depois)
5. Escopo
6. Snapshot/backup
7. Rollback
8. Condições de abortar

Sem esses campos não há alteração parcial.

## Gates de validação (por achado)
- Teste que reproduza o erro passa depois da correção.
- Teste do limite relevante passa.
- TypeScript, lint, build, `git diff --check` verdes.
- Teste autenticado ou de webhook com fixture controlada; conferir banco, resposta, logs e Sentry.
- Publicação somente a revisão testada; confirmar origem do deployment, assets e catálogo completo de funções publicado.
```

---

## 9. Regras de validação e teste antes de finalizar (não pular)

Para cada correção:
1. **Localmente:** rodar testes da área (`npx vitest run src/lib/<area>.test.ts`), TypeScript (`tsc --noEmit`), lint, build (`npm run build`), `git diff --check`.
2. **Loop engineering:** rodar `npm run loop-engineering:detect` e verificar que não há regressão.
3. **Publicação:** commit, `git push origin <branch>`, publicar no Cloudflare Pages.
4. **Produção:** confirmar deployment ativo (URL e hash/commit de origem), conferir que assets servidos pertencem à versão esperada.
5. **Navegador autenticado:** abrir a rota afetada, ler console e interface após cada reload/navegação.
6. **Webhook (se aplicável):** teste com fixture controlada; conferir banco, resposta, logs e Sentry.

**Critério de encerramento:** a tarefa só pode ser encerrada quando:
- Testes e gates passarem.
- Achados confirmados tiverem regressão (teste que reproduz o erro).
- Publicação tiver hash verificável.
- Cada fluxo crítico tenha prova de runtime.
- Se o fornecedor não enviar um campo ou a credencial/produção não puder ser observada, registrar o bloqueio com o próximo teste exato — **não afirmar que está corrigido**.

---

## 10. Não faça (anti-goals)

- Não invente número, prazo, preço, resultado ou claim.
- Não afirme que algo aconteceu sem evidência verificável.
- Não converta erro/ausência/timeout em zero, lista vazia ou sucesso.
- Não exiba valores reais de secrets, tokens, chaves de API no relatório (use `[REDACTED]`).
- Não expanda o escopo sem autorização explícita do usuário.
- Não use o runner do GitHub Actions como interpretador de erros SQL.
- Não declare produção validada enquanto o domínio principal estiver servindo HTML ou chunks de versão anterior.

---

## 11. Modelo de execução (para você, IA)

Você é o orquestrador. Sua tarefa é:

1. Apresentar este prompt ao usuário para aprovação (ou ajustar se ele pedir).
2. Uma vez aprovado, lançar os subagentes da seção 6 em paralelo, um por área da seção 2.
3. Coletar os relatórios no formato da seção 4.
4. Consolidar, deduplicar, classificar por severidade (seção 5).
5. Gerar o prompt de correção (seção 8).
6. Lançar subagentes de correção em paralelo (seção 6), cada um com seu conjunto independente de arquivos.
7. Após cada correção, exigir testes + gates locais + reauditoria da área.
8. Publicar e verificar na produção (seção 9).
9. Entregar ao usuário: relatório consolidado, prompt de correção, lista de achados corrigidos, prova de runtime de cada fluxo crítico, e o que ficou bloqueado (se houver).

---

**Aguardando sua aprovação deste prompt antes de executar.** Se quiser ajustar escopo, áreas, prazo ou adicionar/remover subagentes, diga agora.