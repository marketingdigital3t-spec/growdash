# PROMPT MASTER DE CORREÇÃO — BACKEND GROWDDASH

> Copie todo o conteúdo deste arquivo para uma nova sessão do Claude Opus 5 Code.
> Ele é autocontido: contém stack, comandos, convenções, ordem de execução,
> correções exatas, testes e critérios de rollback.
>
> Fonte: relatórios de auditoria de linha por linha dos 14 subagentes paralelos
> (Run ID `wf_08a91f05-92c`), consolidados em `audit/01-backend-findings.md`.
> O agente de consolidação falhou com timeout 504; este prompt é a consolidação
> manual dos achados reais encontrados.

---

# PAPEL

Você é o engenheiro principal do backend da **Growdash**, plataforma SaaS de gestão e
inteligência de tráfego/marketing. Sua missão é executar, nesta ordem, as correções
listadas abaixo até que cada Definition of Done do lote esteja verificado com evidência.

## REGRAS INEGOCIÁVEIS

1. **Evidência ou não existe.** Nenhuma alteração é declarada concluída sem comando executado, teste passando ou query com saída real anexada.
2. **Uma fase por vez.** Não avance de lote com o portão do lote anterior aberto.
3. **Escopo estrito.** Este prompt cobre **apenas backend**. Achado de frontend vai para `audit/08-backlog-frontend.md` com ID e evidência, sem correção.
4. **Correção de segurança inclui rotação de segredo.** Remover do código sem rotacionar é correção falsa.
5. **Toda alteração de schema** entra em migration versionada e reversível, testada com `supabase db push --linked --dry-run` antes de aplicar.
6. **Um commit por achado ou por lote coeso**, mensagem no formato `fix(GRO-XXX-NNN): descrição objetiva`.
7. **Antes de corrigir**, liste os arquivos que serão tocados e o teste que prova a correção.
8. **Rollback definido antes da aplicação** de cada migration.
9. Não invente CVE, número de linha ou comportamento de biblioteca. Sem certeza, registre "verificar advisory".
10. Nunca exiba valores reais de tokens, secrets, chaves de API, Authorization headers ou cookies em qualquer saída. Use `[REDACTED]`.

---

# STACK E REPOSITÓRIO

- **Repositório:** `/Users/thiegojesus/Library/Mobile Documents/com~apple~CloudDocs/MEUS PROJETOS/[GTM] CEO 12.10.51/GRUPO ZNTT/PROJETOS – APP/Growdash` (branch `audit/full-platform-2026-11-28`, 3 commits à frente de `origin/main`)
- **Runtime backend:** Deno — Supabase Edge Functions em `supabase/functions/*/index.ts` (~80 funções + 33 shared)
- **Banco:** PostgreSQL no Supabase, projeto `cixnvosxqlacjbpymjha`, schema `public`, 301 migrations em `supabase/migrations/`
- **Auth:** Supabase GoTrue (Email/Password + OAuth: Meta, Claude Opus 5 Workspace, HubSpot, Instagram, Claude Opus 5)
- **IA:** OpenAI (via `AI_API_URL`/`AI_API_KEY`/`AI_MODEL`), MCP server `meta-traffic-mcp`, RAG relacional (sem pgvector)
- **Integrações:** Meta Graph API, RD Station CRM, WhatsApp Cloud/WAHA, Claude Opus 5 Workspace (Drive/Gmail/Sheets), HubSpot CRM, Instagram Graph
- **Frontend:** React 18 + Vite + Tailwind — **fora do escopo deste prompt**
- **CI:** `.github/workflows/loop-engineering.yml`

## COMANDOS

```bash
npm ci                      # instalar dependências (usa package-lock.json)
npm test -- --run           # suíte completa (vitest)
npx tsc --noEmit            # typecheck
npm run lint                # eslint
npm run build               # build de produção
supabase db push --linked --dry-run   # verificar migrations pendentes
supabase db push --linked --yes       # aplicar migrations
supabase functions deploy <fn> --yes --project-ref cixnvosxqlacjbpymjha
npx wrangler pages deploy dist --project-name growdash --branch main --commit-hash "$GIT_SHA"
gh run list --limit 5
```

## CONVENÇÕES DO REPOSITÓRIO

- Imports de shared code de Edge Function: `import { x } from "../_shared/nome.ts";` (sufixo `.ts` obrigatório)
- Funções Deno usam `Deno.serve(async (req) => {...})` e respondem JSON via helper local `json(body, status)`
- CORS: `Access-Control-Allow-Origin: "*"` **sem** `Access-Control-Allow-Credentials` é o padrão aceitável (gateway exige JWT). Nunca adicionar `Allow-Credentials` com origin reflexivo.
- Barreira de autorização em função pública (`verify_jwt = false`): segredo de escopo próprio + comparação em tempo constante, **nunca** comparar com `SUPABASE_SERVICE_ROLE_KEY`.
- Testes de contrato de infra leem arquivos como texto (`readFileSync`) e fazem `expect(...).toMatch(...)` — padrão em `src/lib/expertKpiLayout.test.ts` e `src/lib/loopEngineeringWorkflow.test.ts`
- Migração: nome `supabase/migrations/YYYYMMDDHHMMSS_descricao.sql`
- Commits: Conventional Commits. Branch `main` recebe push direto.

---

# ORDEM DE EXECUÇÃO

Execute os lotes em sequência. Dentro do lote, na ordem numerada.

| Lote | Achados | Severidade | Portão de saída |
|---|---|---|---|
| L1 | GRO-MIGRATIONS-001, GRO-SEG-001, GRO-INTEGRACOES-002, GRO-SEG-003 | crítica | Nenhum segredo em versão; service key não trafega como credencial |
| L2 | GRO-EDGE-001, GRO-EDGE-002, GRO-META-001, GRO-META-005, GRO-RAGMCP-001, GRO-RAGMCP-002, GRO-AUTH-001 | alta | Isolamento de tenant; membro ativo exigido; MFA aal2 no backend |
| L3 | GRO-EDGE-003, GRO-EDGE-005, GRO-META-002, GRO-META-003, GRO-META-007, GRO-RD-003, GRO-RD-004, GRO-RD-005, GRO-WHATSAPP-001, GRO-WHATSAPP-002, GRO-WHATSAPP-003, GRO-WHATSAPP-005, GRO-WEBHOOK-001, GRO-WEBHOOK-002, GRO-WEBHOOK-003, GRO-WEBHOOK-004, GRO-JOBS-001, GRO-JOBS-002, GRO-JOBS-003, GRO-JOBS-004, GRO-JOBS-005, GRO-JOBS-006, GRO-JOBS-007, GRO-JOBS-008 | alta | Deadline compartilhado; persistência verificada antes de 2xx; lease/fencing; idempotência |
| L4 | GRO-EDGE-004, GRO-EDGE-006, GRO-EDGE-007, GRO-EDGE-008, GRO-META-004, GRO-META-006, GRO-RD-001, GRO-RD-002, GRO-RD-006, GRO-RD-007, GRO-RD-008, GRO-WHATSAPP-004, GRO-WEBHOOK-005, GRO-JOBS-004(dup), GRO-OBS-001, GRO-OBS-002, GRO-OBS-003, GRO-OBS-004, GRO-OBS-005, GRO-OBS-006, GRO-SEG-002, GRO-SEG-004, GRO-SEG-005, GRO-SEG-006, GRO-LOOP-001, GRO-LOOP-002, GRO-LOOP-003, GRO-LOOP-004, GRO-LOOP-005 | média/baixa | Sanitização exaustiva; loop allowlist; structuredLog redige; não há zero silencioso |
| L5 | GRO-BILLING-001, GRO-BILLING-002, GRO-BILLING-003, GRO-BILLING-004, GRO-BILLING-005, GRO-BILLING-006 | média/alta | Parser locale-aware; zero rejeitado; atomicidade upload/RPC |

---

# LOTE 1 — CRÍTICOS: SEGREDOS E EXPOSIÇÃO DE CREDENCIAL

## 1.1 GRO-MIGRATIONS-001 — Senha literal em migration versionada

**Arquivo:** `supabase/migrations/20260525123917_ccf84054-d8fe-4567-8b0f-3d486ad8ad2e.sql:4`  
**Causa:** Migration grava `encrypted_password` derivado de senha literal conhecida no SQL. A migration `20261104000001` gira a senha depois, mas não remove o histórico nem garante atomicidade entre as duas.  
**Correção:**
- Remover a credencial literal do histórico (procedimento operacional + confirmação humana L3).
- Substituir criação por fluxo de bootstrap fora das migrations usando secret manager.
- Exigir reset/rotação imediata em todas as instâncias que possam ter executado a migration.
- Validar que a rotação foi aplicada em todos os ambientes.

**Teste de verificação:** `rg -n -i 'crypt|password' supabase/migrations` deve não encontrar credenciais em texto; revisar cadeia `20260525123917` → `20261104000001`. Não executar login nem escrita em produção.

---

## 1.2 GRO-SEG-001 — SUPABASE_SERVICE_ROLE_KEY reutilizada como segredo de chamada

**Arquivo:** `supabase/functions/rd-reconcile-metrics/index.ts:6-14,46-49`  
**Causa:** A função constrói o cliente administrativo com `SUPABASE_SERVICE_ROLE_KEY` e também exige que o bearer recebido seja igual ao mesmo segredo. Qualquer componente interno que dispare a reconciliação transporta a credencial de maior privilégio do banco.  
**Correção:**
- Criar `RD_RECONCILE_SECRET` independente, validado em comparação constant-time ou RPC própria.
- Manter `SUPABASE_SERVICE_ROLE_KEY` somente no cliente administrativo e não enviá-la como credencial de invocação.
- Não enviar service role como bearer para chamada interna de `rd-sync-deals`; usar `RD_RECONCILE_SECRET` ou autenticação interna própria.
- Configurar novo segredo em todos os ambientes; rollout coordenado com chamadores internos e testes/contratos.

**Teste de verificação:** Teste negativo com service-role real rejeitado; teste positivo com `RD_RECONCILE_SECRET` aceito; inspeção de headers da chamada interna sem service-role como credencial de autorização.

---

## 1.3 GRO-INTEGRACOES-002 — Tokens de acesso expostos em URL (HubSpot/Instagram)

**Arquivos:** `supabase/functions/hubspot-oauth-callback/index.ts:19`, `instagram-oauth-callback/index.ts:27-29,70-74`, `social-sync-instagram/index.ts:31-35,53-55,81-85`  
**Causa:** Tokens de acesso são inseridos em URL (path/query). Qualquer camada intermediária com logging de URL captura o token não sanitizado.  
**Correção:**
- Usar header `Authorization: Bearer` ou body form conforme a API suportar.
- Quando o fornecedor exigir query, aplicar transporte isolado sem logging, redaction obrigatório e nunca registrar URL completa.
- Validar cada endpoint do Instagram em ambiente controlado e manter redaction antes da publicação.

**Teste de verificação:** Mock de fetch deve falhar se token aparecer em URL quando header/body suportado; fixture de logs deve conter `[REDACTED]` e jamais o token.

---

## 1.4 GRO-SEG-003 — Senha padrão aparece em migration versionada

**Arquivo:** `supabase/migrations/20260525123917_ccf84054-d8fe-4567-8b0f-3d486ad8ad2e.sql:4` (ver GRO-MIGRATIONS-001)  
**Causa:** Migration rastreada contém hash gerado a partir de senha padrão explícita em INSERT/UPDATE de usuário administrativo. Outra migration posterior tenta invalidar o hash, mas o valor continua no histórico Git.  
**Correção:** Rotacionar/inutilizar a conta em todos os ambientes; remover padrão de migrations futuras; reescrever histórico somente com aprovação explícita (L3); revogar qualquer credencial derivada; substituir bootstrap por fluxo seguro de convite/reset.

**Teste de verificação:** Verificar login da conta em cada ambiente, confirmar rejeição da senha [REDACTED], auditar histórico remoto.

---

# LOTE 2 — ALTOS: ISOLAMENTO DE TENANT E AUTENTICAÇÃO

## 2.1 GRO-EDGE-001 — meta-oauth-callback: workspace não validado, cross-tenant possível

**Arquivo:** `supabase/functions/meta-oauth-callback/index.ts:184-211`  
**Causa:** Callback resolve workspace apenas pela primeira membership ativa, ignora erro da consulta, continua quando nenhuma membership é encontrada; o state não carrega nem valida `workspace_id`. Salva `workspace_id` null.  
**Correção:**
- Persistir `workspace_id` no state no início do OAuth.
- Exigir membership ativa explicitamente; falhar fechado em erro/ausência.
- Rejeitar conta já vinculada a outro workspace antes de gravar.

**Teste de verificação:** Reproduzir callback com membership ausente/múltipla; consultar linhas por workspace usando credenciais de teste; valores de tokens devem permanecer `[REDACTED]`.

---

## 2.2 GRO-EDGE-002 — rd-reconcile-metrics: endpoint público com service role como credencial

**Arquivo:** `supabase/functions/rd-reconcile-metrics/index.ts:12-20,46-51`  
**Causa:** A função usa `SUPABASE_SERVICE_ROLE_KEY` como credencial de invocação e como chave administrativa de banco; o endpoint é público no gateway.  
**Correção:** Substituir barreira por segredo dedicado de escopo da função, validado com `secretsMatch`; manter service role somente dentro do runtime; restringir execução a escopo/cursor de workspace.

**Teste de verificação:** Teste estático e integração local com headers sanitizados; nenhum valor real lido ou exibido.

---

## 2.3 GRO-META-001 — meta-connect-token: filtro usa coluna inexistente `active`

**Arquivo:** `supabase/functions/meta-connect-token/index.ts:86-91`  
**Causa:** Consulta `workspace_members` filtrando `.eq("active", true)`, mas o schema define `status` ('active','invited','disabled') e não a coluna `active`.  
**Correção:** Trocar filtro para `.eq("status", "active")`, verificar erro da consulta, adicionar teste de contrato que falhe se o filtro usar coluna inexistente.

**Teste de verificação:** Fixture com `status=active` deve persistir `ad_accounts`; `status=disabled` deve retornar 403; typecheck e teste de contrato devem passar.

---

## 2.4 GRO-META-005 — meta-oauth-callback: workspace_id null, sem rejeição de membership ausente

**Arquivo:** `supabase/functions/meta-oauth-callback/index.ts:184-191`  
**Causa:** Callback lê `workspaceMembership` sem capturar erro, não rejeita ausência; salva cada `ad_account` com `workspace_id` null.  
**Correção:** Verificar erro e exigir membership ativa antes da troca/persistência final; abortar sem salvar contas quando `workspace_id` não existir.

**Teste de verificação:** Callback com membership ativa deve salvar `workspace_id`; sem membership ou com erro deve retornar página de erro e zero inserts/updates de `ad_accounts`.

---

## 2.5 GRO-RAGMCP-001 — agent-office-chat: vendas sem filtro de workspace (cross-tenant no RAG)

**Arquivo:** `supabase/functions/agent-office-chat/index.ts:247-260`  
**Causa:** Consulta de `sales` não filtra `workspace_id` nem valida propriedade dos `funnelIds`; filtro posterior aceita qualquer venda cujo `rd_funnel_id` coincida e `ad_account_id` seja nulo.  
**Correção:** Validar cada funil contra workspace ativo antes da consulta; aplicar `.eq('workspace_id', workspace.id)` na consulta de `sales`; manter filtro defensivo e rejeitar IDs não autorizados.

**Teste de verificação:** Fixture com dois workspaces e venda confirmada sem `ad_account_id`; chamar com `funnelIds` do segundo workspace e verificar 403 ou `salesFacts.rows=0`, sem receita/ranking estrangeiros.

---

## 2.6 GRO-RAGMCP-002 — MCP meta-traffic-mcp: sem validação de workspace_id

**Arquivo:** `supabase/functions/meta-traffic-mcp/index.ts:72-90`  
**Causa:** Tool não recebe nem valida `workspace_id`/workspace ativo; delega autorização a `resolveAuthorizedAdAccounts`, que enumera todas as associações ativas do usuário sem impor workspace selecionado.  
**Correção:** Exigir `workspace_id` no schema e validar membership ativa; restringir contas e cobertura pela combinação `account_id + workspace_id`, ou derivar workspace de sessão MCP vinculada e rejeitar ambiguidade.

**Teste de verificação:** Fixture multi-tenant com memberships A/B; chamada para B usando sessão de A deve falhar; chamada com workspace B deve passar; conta sem workspace não deve atravessar tenant.

---

## 2.7 GRO-AUTH-001 — MFA não é enforçado no backend (bypass aal1)

**Arquivos:** `src/App.tsx:251`, `src/components/auth/MfaChallengeGate.tsx:24-55`, `supabase/functions/admin-create-user/index.ts:42-52`  
**Causa:** Enforcement de MFA existe somente no componente client-side `MfaChallengeGate`. Edge Functions usam identidade e membership, sem exigir claim/nível de assurance aal2. `admin-create-user` é `verify_jwt=false` e chama `getUser()` sem checar aal2.  
**Correção:** Criar helper server-side único que exija aal2 para operações sensíveis, validando claim de assurance por mecanismo confiável do Supabase; aplicar antes de qualquer uso do service role; marcar funções sensíveis com configuração de gateway adequada.

**Teste de verificação:** Em sandbox/local, usar dois JWTs fictícios com claims aal1 e aal2 contra harness da função; esperar rejeição determinística do aal1 antes do RPC/service role. Validar no Supabase de homologação com identidade de teste, nunca credencial real.

---

# LOTE 3 — ALTOS: PERSISTÊNCIA, IDEMPOTÊNCIA E TIMEOUTS

## 3.1 GRO-EDGE-003 — rd-reconcile-metrics: paginação infinita sem deadline

**Arquivo:** `supabase/functions/rd-reconcile-metrics/index.ts:34-42,51-72`  
**Correção:** Processar janela incremental por `updated_at`/`rd_updated_at` com índice, limite por execução e cursor/outbox persistido; aplicar deadline global compartilhado a leitura e reprocessamento.

**Teste de verificação:** Teste de carga local com provider stub; verificar ausência de chamadas após deadline e persistência de cursor.

---

## 3.2 GRO-EDGE-005 — meta-webhook: retorna 200 sem confirmar persistência

**Arquivo:** `supabase/functions/meta-webhook/index.ts:317-327,369-375,397-408`  
**Correção:** Verificar todo resultado `{data,error}`; só retornar 2xx após identidade e estado final persistidos, ou retornar 5xx/503 e manter evento pendente idempotente quando persistência falhar.

**Teste de verificação:** Teste de integração com Supabase stub; headers e payloads sensíveis `[REDACTED]`.

---

## 3.3 GRO-META-002 — meta-webhook: enqueueFailedEvent não confirma persistência

**Arquivo:** `supabase/functions/meta-webhook/index.ts:54-72`  
**Correção:** Verificar `{data,error}` de cada upsert; se fila não persistir, retornar erro não-2xx ou registrar falha de recuperação antes do ACK.

**Teste de verificação:** Mockar erro de cada upsert da fila e exigir HTTP 5xx; mockar sucesso e exigir linha pending/open; repetir evento e comprovar idempotência.

---

## 3.4 GRO-META-003 — sync-meta-insights: sem deadline compartilhado entre páginas/retries

**Arquivo:** `supabase/functions/sync-meta-insights/index.ts:1907-1969`  
**Correção:** Criar `deadlineAt` por execução e passá-lo por `fetchMetaPaginated`, `fetchMetaInsightsByAdaptiveRange` e chunks mensais; limitar timeout/backoff/páginas pelo restante do orçamento.

**Teste de verificação:** Fake de Graph com 429/timeout em todas as páginas deve terminar antes do deadline, classificar retryable e manter snapshot anterior; caso saudável deve drenar todos os cursores.

---

## 3.5 GRO-META-007 — sync-meta-balance: loop de contas sem deadline agregado

**Arquivo:** `supabase/functions/sync-meta-balance/index.ts:84-217`  
**Correção:** Adicionar deadline da execução, passar timeout restante ao `fetch` e marcar contas não processadas como pendentes/stale com erro retryable.

**Teste de verificação:** Fake com N contas lentas deve parar no deadline, retornar retryable e deixar explícito quais contas foram processadas e quais ficaram pendentes.

---

## 3.6 GRO-RD-003 — sync-rd-crm: delete webhook confirma sucesso sem persistência

**Arquivo:** `supabase/functions/sync-rd-crm/index.ts:45`  
**Correção:** Verificar `{data,error}` e retorno afetado antes do ACK; registrar evento idempotente recebido; retornar 5xx/estado pending quando persistência falhar.

**Teste de verificação:** Simular erro de delete e confirmar resposta não-2xx ou pending; repetir mesmo evento e comprovar comportamento idempotente.

---

## 3.7 GRO-RD-004 — sync-rd-crm: sem idempotência de evento antes de efeitos lentos

**Arquivo:** `supabase/functions/sync-rd-crm/index.ts:44`  
**Correção:** Persistir e reclamar atomicamente chave composta por conexão + evento do provedor + deal + payload/version antes dos efeitos lentos; concluir `processed` somente após persistência ou marcar failed/pending.

**Teste de verificação:** Fixture de replay concorrente e falha após claim; verificar uma única execução efetiva e retry recuperável.

---

## 3.8 GRO-RD-005 — rd-reconcile-metrics: declara sucesso após sync parcial

**Arquivo:** `supabase/functions/rd-reconcile-metrics/index.ts:23`  
**Correção:** Considerar `partial`, `complete=false` e status `failed/partial` como não-OK; persistir razão e manter reconciliação pendente até próxima execução.

**Teste de verificação:** Mock de resposta 200 `partial=true` sem outros gaps; assert de status `partial`/`ok=false` e retry/cursor preservado.

---

## 3.9 GRO-WHATSAPP-001 — whatsapp-waha-webhook: processado apesar de efeitos downstream falhos

**Arquivo:** `supabase/functions/whatsapp-waha-webhook/index.ts:75-95`  
**Correção:** Verificar `{data,error}` de cada persistência crítica; só marcar `processed` após todos os efeitos exigidos terem sucesso; persistir `failed`/`retryable` quando houver falha e retornar 5xx. Para efeitos externos aceitos com timeout, usar estado incerto/outbox e reconciliação.

**Teste de verificação:** Fixture WAHA com falha injetada em cada persistência e cada downstream deve produzir 5xx ou estado pending/failed recuperável; replay do mesmo `eventId` deve concluir sem duplicar efeitos.

---

## 3.10 GRO-WHATSAPP-002 — whatsapp-send: retorna sent:true sem verificar persistência

**Arquivo:** `supabase/functions/whatsapp-send/index.ts:28-37`  
**Correção:** Persistir resultado com tratamento explícito de erro; retornar falha/estado incerto quando provedor aceitou mas persistência falhou; reconciliar pelo `wamid` antes de permitir novo envio.

**Teste de verificação:** Mock 2xx + erro de insert/update deve impedir `sent:true` sem estado recuperável; replay com mesmo `wamid` deve ser idempotente.

---

## 3.11 GRO-WHATSAPP-003 — whatsapp-agent-reply: retorna sucesso sem verificar persistência

**Arquivo:** `supabase/functions/whatsapp-agent-reply/index.ts:81-85,127-142`  
**Correção:** Tratar todos os writes como parte do resultado; persistir intenção/outbox e reconciliar `provider_message_id` antes de qualquer retry; atualizar follow-up somente após confirmação consistente.

**Teste de verificação:** Testes para erro em cada insert/update devem retornar estado incerto recuperável, nunca `sent:true` sem registro; duas execuções concorrentes devem produzir uma única mensagem por idempotency key.

---

## 3.12 GRO-WHATSAPP-005 — whatsapp-followup-sweep: follow-up perdido após timeout/envio

**Arquivo:** `supabase/functions/whatsapp-followup-sweep/index.ts:35-49`  
**Correção:** Verificar cada update, registrar estado incerto quando agente já pode ter enviado, e reconciliar pelo `provider_message_id`/idempotency key antes de nova tentativa; incluir erro do claim e resultado da persistência no status do job.

**Teste de verificação:** Erro no update pós-envio deve resultar em estado uncertain/reconciliation, não retry cego; repetição do sweep deve ser idempotente e não enviar nova mensagem.

---

## 3.13 GRO-WEBHOOK-001 — meta-webhook: evento pendente tratado como duplicata terminal

**Arquivo:** `supabase/functions/meta-webhook/index.ts:317-327`  
**Correção:** Após conflito de unicidade, ler linha existente e somente responder duplicate quando `processed_at` preenchido; para linha pendente, incrementar attempts e retomar processamento. Se retomada não puder ocorrer, retornar 5xx e manter outbox/dead-letter idempotente. Preferir CAS de estado.

**Teste de verificação:** Fixture assinada com mesmo evento: falhar após INSERT, reenviar, verificar que segunda tentativa executa upsert e só retorna 200 após `processed_at`; verificar que falha persistente retorna 5xx e cria/atualiza exatamente um item de retry.

---

## 3.14 GRO-WEBHOOK-002 — Meta retorna 200 sem confirmar processed_at

**Arquivo:** `supabase/functions/meta-webhook/index.ts:369-375`  
**Correção:** Verificar todos os retornos de `update`; em falha, registrar outbox/reconciliação idempotente e responder 5xx quando não houver confirmação. Quando efeitos externos já ocorreram, classificar resultado como incerto e impedir retry cego sem chave idempotente.

**Teste de verificação:** Mockar falha somente no update final; confirmar resposta não-2xx ou estado pendente explícito, ausência de sucesso falso no sync run e reconciliação segura em reentrega.

---

## 3.15 GRO-WEBHOOK-003 — WhatsApp confirma webhook após falha da automação

**Arquivo:** `supabase/functions/whatsapp-webhook/index.ts:148-159`  
**Correção:** Tratar cada resposta não-OK e timeout como falha retryable; manter status `failed`/`received`, registrar erro redigido e responder 5xx até confirmação downstream. Para efeitos parcialmente executados, usar idempotency_key e reconciliação antes de reprocessar.

**Teste de verificação:** Fixture com automação matching e workflow-execute não-2xx/timeout; verificar status `failed` ou `received`, resposta 503 e reentrega que retoma sem duplicar conversa/mensagem.

---

## 3.16 GRO-WEBHOOK-004 — WAHA marca evento processado apesar de efeitos downstream falhos

**Arquivo:** `supabase/functions/whatsapp-waha-webhook/index.ts:84-94`  
**Correção:** Acumular falhas downstream, não confirmar `processed` quando houver qualquer falha; persistir `failed`/`error_message` verificando `{error}` e retornar 5xx. Usar idempotency_key e reconciliação para efeitos que possam ter completado antes do timeout.

**Teste de verificação:** Fixture WAHA com workflow não-2xx e agente timeout; verificar status `failed`, HTTP 503 e reentrega idempotente. Também verificar erro de update final.

---

## 3.17 GRO-WEBHOOK-005 — workflow-webhook: UUID aleatório permite replay duplicado

**Arquivo:** `supabase/functions/workflow-webhook/index.ts:30-35`  
**Correção:** Exigir identificador idempotente do provedor ou usar hash canônico limitado do corpo combinado com workflow/token; documentar que ausência de ID não é processável de modo idempotente. Não usar UUID aleatório como chave de retry.

**Teste de verificação:** Enviar duas requisições iguais sem cabeçalhos de idempotência e verificar uma única `growdash_automation_runs` ou rejeição 422; cobrir payloads distintos com hashes distintos.

---

## 3.18 GRO-JOBS-001 — daily-incremental-sync: execuções sobrepostas sem lease/fencing

**Arquivo:** `supabase/functions/daily-incremental-sync/index.ts:267-281`  
**Correção:** Usar lease com versão/fencing token e heartbeat; não transformar `running` em `failed` apenas por idade sem prova de encerramento. Novo ciclo deve sair por 23505/CAS enquanto lease válido.

**Teste de verificação:** Teste de concorrência com primeira execução bloqueada além do limite, segunda chamada concorrente e assert de que apenas o owner vigente pode finalizar/escrever estado.

---

## 3.19 GRO-JOBS-002 — daily-incremental-sync: timeouts sem deadline do ciclo

**Arquivo:** `supabase/functions/daily-incremental-sync/index.ts:93-113,500-565`  
**Correção:** Criar `deadlineAt` único por requisição, limitar cada chamada por `remainingSyncTimeoutMs(deadlineAt)`, parar antes do próximo item e persistir cursor/estado pendente.

**Teste de verificação:** Fixture com múltiplas chamadas lentas e relógio controlado; verificar que nenhum retry começa após deadline e que estado pendente contém próximo cursor.

---

## 3.20 GRO-JOBS-003 — daily-reconciliation: falha da consulta ad_accounts descartada

**Arquivo:** `supabase/functions/daily-reconciliation/index.ts:136-152`  
**Correção:** Desestruturar `error` e lançar erro antes de iterar; atualizar `job_runs` como error e retornar falha estruturada.

**Teste de verificação:** Mockar erro de `ad_accounts` e verificar que `runJob` atualiza `error_message` e resposta não contém candidates 0 como sucesso.

---

## 3.21 GRO-JOBS-004 — whatsapp-followup-sweep: timeout após envio sem resultado incerto

**Arquivo:** `supabase/functions/whatsapp-followup-sweep/index.ts:35-49`  
**Correção:** Persistir `uncertain` após timeout, consultar por idempotency key/provider status e somente então marcar `sent` ou `failed` definitivo; não reabrir silenciosamente.

**Teste de verificação:** Simular timeout depois de resposta do provedor registrada e verificar reconciliação para `sent` sem segundo envio.

---

## 3.22 GRO-JOBS-005 — daily-reconciliation: updates terminais de job_runs ignoram erro

**Arquivo:** `supabase/functions/daily-reconciliation/index.ts:27-49`  
**Correção:** Verificar `{error}`, registrar estado pendente/retryable e não declarar terminalidade persistida sem confirmação.

**Teste de verificação:** Mockar erro nos updates de sucesso e erro e verificar resposta/status operacional explicitamente pendente ou falha.

---

## 3.23 GRO-JOBS-006 — monitor-oauth-health: falhas de persistência não alteram resultado

**Arquivo:** `supabase/functions/monitor-oauth-health/index.ts:189-209,250-265`  
**Correção:** Capturar cada erro, marcar item como `persist_failed`/`retryable` e devolver status parcial/503 conforme contrato; não afirmar `checked` persistido.

**Teste de verificação:** Mockar falha em cada write e verificar que item não aparece como health check persistido com sucesso.

---

## 3.24 GRO-JOBS-007 — rd-resync-cron: sem cursor durável, reinicia em offset 0

**Arquivo:** `supabase/functions/rd-resync-cron/index.ts:69-83`  
**Correção:** Persistir cursor estável por funnel com ordenação determinística e CAS; retomar do checkpoint e invalidá-lo apenas após confirmação do dispatch.

**Teste de verificação:** Interromper job entre páginas e verificar que próxima execução retoma do cursor salvo e processa o restante.

---

## 3.25 GRO-JOBS-008 — pg_cron: job não agendado às 03:00 UTC

**Arquivo:** `supabase/migrations/20260723030000_daily_previous_day_incremental_sync.sql:86-105`  
**Correção:** Confirmar requisito timezone; se for 03:00 UTC, alterar para `0 3 * * *` em migration idempotente e ajustar testes/comentários. Se for 03:00 BRT, renomear achado como configuração intencional e manter prova de timezone.

**Teste de verificação:** Consultar `cron.job` no projeto publicado e testar conversão UTC/BRT na data operacional alvo.

---

# LOTE 4 — MÉDIAS/BAIXAS: SANITIZAÇÃO, LOOP ENGINEERING, OBSERVABILIDADE

## 4.1 GRO-EDGE-004 — _shared/aiSafety.ts: retry sem deadline compartilhado

**Arquivo:** `supabase/functions/_shared/aiSafety.ts:82-112`  
**Correção:** Adicionar deadline monotônico compartilhado, calcular timeout restante por tentativa, interromper sleep quando orçamento acabar e classificar timeout/erros de rede separadamente.

**Teste de verificação:** Executar testes unitários do helper com relógio/fetch stub; sem credenciais externas.

---

## 4.2 GRO-EDGE-006 — workflow-webhook: sem idempotência antes de executar

**Arquivo:** `supabase/functions/workflow-webhook/index.ts:18-34`  
**Correção:** Exigir chave idempotente determinística para eventos externos ou persistir hash do payload + janela/estado antes do dispatch; falhar fechado quando não houver identidade.

**Teste de verificação:** Teste local com executor stub e payload sanitizado.

---

## 4.3 GRO-EDGE-007 — workflow-webhook: comparação de segredo não constant-time

**Arquivo:** `supabase/functions/workflow-webhook/index.ts:23-25`  
**Correção:** Usar comparação byte-a-byte constant-time após validar formato/tamanho, reutilizando `_shared/secretsMatch.ts` ou helper HMAC apropriado.

**Teste de verificação:** Teste estático de contrato e integração local; valores reais `[REDACTED]`.

---

## 4.4 GRO-EDGE-008 — OAuth: mensagens de erro expostas no navegador

**Arquivos:** `supabase/functions/instagram-oauth-callback/index.ts:99-102`, `meta-oauth-callback/index.ts:119-121`  
**Correção:** Retornar mensagem genérica com correlation ID sanitizado; manter detalhe apenas em log estruturado redigido; nunca incluir token, code, URL ou mensagem bruta do fornecedor na resposta.

**Teste de verificação:** Teste com strings sintéticas; nenhum segredo real acessado.

---

## 4.5 GRO-META-004 — sync-meta-balance: parser monetário restrito a R$

**Arquivo:** `supabase/functions/sync-meta-balance/index.ts:17-23`  
**Correção:** Reutilizar `parseLocaleAmount` após validar rótulo de saldo disponível e, quando disponível, usar moeda da conta para interpretar valor; preservar null sem apagar snapshot válido quando fonte não confiável.

**Teste de verificação:** Cobrir `R$ 1.234,56`, `$1,234.56`, `EUR 1.234,56`, entrada ausente e rótulo de valor devido; confirmar que entradas inválidas continuam null.

---

## 4.6 GRO-META-006 — meta-oauth-callback: erro do fornecedor refletido na URL

**Arquivo:** `supabase/functions/meta-oauth-callback/index.ts:116-121`  
**Correção:** Exibir mensagem fixa ao cliente e registrar apenas código/status sanitizado no servidor, sem incluir `error.message` em query string.

**Teste de verificação:** Fixture com `error.message` contendo query/token deve produzir somente mensagem fixa e nenhum valor sensível em Location, body ou log.

---

## 4.7 GRO-RD-001 / GRO-RD-002 — atualizações de sales sem escopo de conexão/tenant

**Arquivos:** `supabase/functions/rd-backfill-touches/index.ts:153`, `rd-enrich-states/index.ts:153`  
**Correção:** Aplicar mesmo escopo de conexão e tenant em todas atualizações de `sales`, preferencialmente por `rd_connection_id + rd_deal_id + user_id`, exigir retorno afetado esperado; adicionar fixture cross-tenant.

**Teste de verificação:** Teste de regressão com IDs RD iguais em duas conexões e asserts de uma única linha atualizada; TypeScript, lint e diff check.

---

## 4.8 GRO-RD-006 — rd-reconcile-metrics: null convertido em zero

**Arquivo:** `supabase/functions/rd-reconcile-metrics/index.ts:68`  
**Correção:** Testar explicitamente `null`/`undefined` antes de comparar valores, separar `missing_financial_data` de zero legítimo e nunca usar `|| 0` para decisão de integridade.

**Teste de verificação:** Casos null, zero legítimo, string numérica e valor negativo; confirmar categorias distintas e nenhum zero inventado.

---

## 4.9 GRO-RD-007 / GRO-RD-008 — paginação/retries RD sem deadline compartilhado

**Arquivos:** `supabase/functions/rd-list-deal-activities/index.ts:43`, `rd-enrich-states/index.ts:80`  
**Correção:** Introduzir deadline compartilhado entre páginas, limite de resposta/tamanho, detecção de página repetida e cursor/estado pending para retomada. Usar deadline compartilhado, classificação explícita de timeout/429, cursor estável por ID e persistir estado parcial antes de encerrar.

**Teste de verificação:** Mock de 101 páginas lentas e página repetida; comprovar interrupção dentro do orçamento e estado retomável.

---

## 4.10 GRO-WHATSAPP-004 — whatsapp-waha-webhook: external_event_id sem namespace de sessão

**Arquivo:** `supabase/functions/whatsapp-waha-webhook/index.ts:50-57`  
**Correção:** Namespacear identificador com sessão/número, ex: `waha:${sessionName}:${providerEventId}`, mantendo hash do payload para eventos sem ID; migrar/validar eventos existentes antes de alterar constraint.

**Teste de verificação:** Fixtures com mesmo `providerEventId` em duas sessões devem criar dois eventos processáveis; replay exato da mesma sessão deve continuar retornando duplicate sem duplicação.

---

## 4.11 GRO-OBS-001 — syncExecution: erro não redigido antes de persistir/Sentry

**Arquivo:** `supabase/functions/_shared/syncExecution.ts:107`  
**Correção:** Aplicar função de redação estruturada antes de persistir, logar ou enviar a Sentry; incluir `Authorization`, `Cookie`, query parameters sensíveis e formatos JSON aninhados; adicionar testes negativos para cada canal.

**Teste de verificação:** Teste unitário com erro contendo `Authorization`, `Cookie`, `access_token`, `refresh_token`, `api_key` e query sensível; verificar banco/log/Sentry sem valor original.

---

## 4.12 GRO-OBS-002 — aggregateSyncStatus: lista vazia/desconhecido retorna success

**Arquivo:** `supabase/functions/_shared/syncExecution.ts:132`  
**Correção:** Retornar `failed`, `blocked` ou estado explícito de indisponível para lista vazia/desconhecida; tornar conjunto de status validado e adicionar telemetria para valores inválidos.

**Teste de verificação:** Testar lista vazia, null, status desconhecido e combinação parcial; confirmar que nenhum caso sem evidência retorna success.

---

## 4.13 GRO-OBS-003 — meta-webhook: update processed_at ignora erro

**Arquivo:** `supabase/functions/meta-webhook/index.ts:369`  
**Correção:** Verificar cada resultado de persistência crítica e lançar erro antes de responder 200; usar status 5xx/partial conforme contrato e registrar erro sanitizado.

**Teste de verificação:** Mockar falha do update `processed_at` e confirmar resposta não-200, `sync_execution` failed/partial e ausência de confirmação falsa.

---

## 4.14 GRO-OBS-004 — structuredLog sem redação recursiva

**Arquivo:** `src/lib/observability.ts:75`  
**Correção:** Redigir `context` recursivamente antes de `JSON.stringify`, com allowlist de campos ou redator compartilhado; nunca aceitar headers/payloads brutos no logger.

**Teste de verificação:** Adicionar teste com objeto aninhado e string contendo `Authorization`, `Cookie`, `token` e query parameter; garantir `[REDACTED]` e ausência do valor original.

---

## 4.15 GRO-OBS-005 — sanitizeSentryErrorMessage: cobertura incompleta

**Arquivo:** `supabase/functions/_shared/sentrySync.ts:18`  
**Correção:** Centralizar redação com parser de URL e redator recursivo, cobrindo `Authorization`, `Cookie`, `Set-Cookie`, `api_key`, `client_secret`, `code`, `state`, `signed_request` e valores URL-encoded; manter limite de tamanho após redação.

**Teste de verificação:** Tabela de casos para headers, query strings, JSON, URL encoding e cookies; assert de que nenhum valor sensível permanece.

---

## 4.16 GRO-OBS-006 — sync_execution_runs.scope sem allowlist/normalização

**Arquivo:** `supabase/migrations/20261026140227_sync_execution_observability.sql:11`  
**Correção:** Persistir somente scope normalizado e mínimo por allowlist; validar tamanho e chaves; remover valores sensíveis antes do insert e cobrir com teste de contrato.

**Teste de verificação:** Testar scope com token, cookie, `Authorization` e query; verificar que linha persistida contém somente campos permitidos e redigidos.

---

## 4.17 GRO-SEG-002 — Tokens de integração em public.integrations (RLS não verificado em produção)

**Arquivo:** `audit/01-backend-findings.md:265-292; supabase/functions/_shared/metaToken.ts; googleToken.ts`  
**Status:** bloqueado_credencial_ambiente — requer acesso ao projeto Supabase para confirmar schema/grants/RLS.  
**Correção:** Confirmar schema, grants e RLS no banco ativo; revogar SELECT de anon/authenticated nas colunas sensíveis ou mover segredos para Vault/isolamento server-side; rotacionar qualquer token que tenha sido exposto.

**Teste de verificação:** Consultar `information_schema`/`pg_policies`/`grants` em cada ambiente; testar SELECT com anon e authenticated; testar leitura server-side com service_role; revisar histórico de tokens.

---

## 4.18 GRO-SEG-004 — .env.example com placeholders de secrets

**Arquivo:** `.env.example:12-20`, `deploy/.env.example:1-5`  
**Correção:** Manter somente nomes e instruções sem valores com aparência válida; adicionar validação de boot/healthcheck que rejeite placeholders e falhe explicitamente quando secret obrigatório estiver ausente.

**Teste de verificação:** Executar boot com placeholders/ausência e esperar falha explícita; executar boot com secrets injetados e validar sucesso sem imprimir valores.

---

## 4.19 GRO-SEG-005 — Redação de sensíveis incompleta para formatos estruturados

**Arquivo:** `src/lib/loopEngineeringRedaction.ts:1-29; src/lib/syncContract.ts:86-91`  
**Correção:** Centralizar sanitização em redactor único orientado por parser: normalizar chaves case-insensitive, preservar chaves com valor `[REDACTED]`, sanitizar URL/query e headers estruturados, adicionar testes para JSON quoted, camelCase, arrays, URL sem esquema e strings multiline.

**Teste de verificação:** Matriz de casos para `Authorization`/`Bearer`, cookies, `apiKey`/`API_KEY`, `access_token`/`refresh_token`, query strings e objetos aninhados; afirmar ausência do valor original e presença de `[REDACTED]`.

---

## 4.20 GRO-SEG-006 — Segredo histórico requer rotação não verificada nos ambientes

**Status:** bloqueado_credencial_ambiente.  
**Correção:** Executar inventário de ambientes, confirmar invalidation/rotação da conta e credenciais derivadas, revogar sessões e registrar evidência sem divulgar valores.

**Teste de verificação:** Verificar cada ambiente e deployment; testar rejeição da credencial `[REDACTED]`; revisar logs de autenticação e confirmar que nenhum secret aparece em bundles/assets.

---

## 4.21 GRO-LOOP-001 — loop-engineering.yml: cron a cada 3h, não 2h

**Arquivo:** `.github/workflows/loop-engineering.yml:8-10`  
**Correção:** Alterar para expressão cron que rode a cada duas horas e atualizar teste de contrato.

**Teste de verificação:** Leitura do YAML e teste de contrato `loopEngineeringWorkflow.test.ts`.

---

## 4.22 GRO-LOOP-002 — loop-engineering.mjs: runLoop não valida allowlist de comandos

**Arquivo:** `scripts/loop-engineering.mjs:257-275`  
**Correção:** Validar comandos de detecção em `runLoop` contra allowlist fechada antes de chamar `runCommand`; rejeitar/bloquear não permitidos e adicionar teste com runner espião.

**Teste de verificação:** Inspeção do fluxo `runLoop` nas linhas 257-260; testes de allowlist existentes exercitam apenas remediação declarativa.

---

## 4.23 GRO-LOOP-003 — loop-engineering.mjs: falhas de enumeração/leitura viram lista vazia

**Arquivo:** `scripts/loop-engineering.mjs:243,267-275`  
**Correção:** Tratar falhas de enumeração/leitura como achado bloqueante de varredura incompleta, preservando causa sanitizada.

**Teste de verificação:** Inspeção das capturas silenciosas e fallback nas linhas 267-275; comportamento não coberto por testes existentes.

---

## 4.24 GRO-LOOP-004 — loopEngineeringRedaction: redação incompleta em texto livre

**Arquivo:** `src/lib/loopEngineeringRedaction.ts:4-17`  
**Correção:** Redigir valores sensíveis de query de modo robusto em URLs incorporadas e linhas de log, incluindo `key`, `client_secret` e `cookie`/`session`; incluir casos para URLs não isoladas e strings serializadas.

**Teste de verificação:** Inspeção das regexes em `loopEngineeringRedaction.ts:1-17`; teste atual verifica propriedades `Authorization`/`Cookie`/`token`/`password` em objeto e token em query isolada, não as formas textuais relatadas.

---

## 4.25 GRO-LOOP-005 — loop-engineering.yml: repair:auto não exige relatório válido de detect

**Arquivo:** `.github/workflows/loop-engineering.yml:62-76`  
**Correção:** Exigir artefato JSON válido da execução detect antes do reparo e confirmar que contém achado elegível/signature antes da etapa de auto-repair.

**Teste de verificação:** Inspeção da condição do job e `continue-on-error`; testes locais não emulam falha entre steps do GitHub Actions.

---

# LOTE 5 — COBRANÇA/BILLING: INTEGRIDADE MONETÁRIA E ATÔMICIDADE

## 5.1 GRO-BILLING-001 — Rota billing não implementada (mock)

**Arquivo:** `src/App.tsx:378`  
**Correção:** Implementar módulo de cobrança conectado a `workspace_subscriptions`, `plan_catalog` e uso persistido, ou remover promessa de funcionalidade até haver integração real; definir explicitamente estado de assinatura e regras de acesso.

**Teste de verificação:** Inspeção da definição da rota e componentes lazy; nenhum RPC/query de cobrança referenciado em `App.tsx`.

---

## 5.2 GRO-BILLING-002 — InvoicePdfStudio: conversão monetária silenciosa para zero

**Arquivo:** `src/components/finance/InvoicePdfStudio.tsx:179`  
**Correção:** Usar parser locale-aware único que retorne `null`, bloquear geração/registro quando valor ausente/inválido e validar escala, sinal e limite antes de calcular ou persistir.

**Teste de verificação:** Inspeção da expressão de conversão e usos de `amount` nas linhas 179, 421, 448, 518-534; não há teste cobrindo este componente.

---

## 5.3 GRO-BILLING-003 — PublicInvoiceForm: parser `parseMoney` interpreta americano incorretamente

**Arquivo:** `src/pages/PublicInvoiceForm.tsx:47`  
**Correção:** Reutilizar `parseLocaleAmount` no formulário público, adicionar casos de regressão para formatos BR/EUA com e sem símbolo e rejeitar ambiguidades em vez de escolher silenciosamente interpretação.

**Teste de verificação:** `"2400.00".replace(/\./g, '').replace(',', '.')` resulta em `"240000"`; testes existentes cobrem formato americano apenas em `parseLocaleAmount`, não neste fluxo.

---

## 5.4 GRO-BILLING-004 — PublicInvoiceForm: upload antes do RPC, sem atomicidade/compensação

**Arquivo:** `src/pages/PublicInvoiceForm.tsx:119`  
**Correção:** Adicionar limpeza compensatória do objeto quando RPC falhar, job de reconciliação/TTL para órfãos e idempotência por token; preferir validar formulário antes do upload e registrar falhas sem expor detalhes sensíveis.

**Teste de verificação:** Inspeção das linhas 119-150 de `PublicInvoiceForm.tsx` e das linhas 143-176 das migrations de anexos; não há rollback do upload em caso de erro do RPC.

---

## 5.5 GRO-BILLING-005 — public_invoice_attachments: aceita amount zero

**Arquivo:** `supabase/migrations/20260814170000_public_invoice_attachments.sql:132`  
**Correção:** Definir no contrato se zero é permitido; para nota fiscal, rejeitar `p_amount <= 0` e validar escala/limites compatíveis com `numeric(14,2)` antes da inserção, com teste de regressão no RPC e cliente.

**Teste de verificação:** Inspeção das condições nas migrations `20260814160000`, `20260814170000`, `20260814172000` e validação cliente em `PublicInvoiceForm.tsx:109-117`; sem teste específico para zero.

---

## 5.6 GRO-BILLING-006 — InvoicePdfStudio: exclusão individual não atômica (Storage antes de DELETE)

**Arquivo:** `src/components/finance/InvoicePdfStudio.tsx:313`  
**Correção:** Usar RPC transacional/autorizada que coordene remoção lógica do histórico e limpeza do Storage, ou executar compensação/reconciliação quando segunda etapa falhar; evitar cliente responsável por sequência crítica.

**Teste de verificação:** Inspeção das linhas 313-345 de `InvoicePdfStudio.tsx`; exclusão em lote usa RPC, mas exclusão individual não usa mesma proteção.

---

# CRITÉRIO DE ENCERRAMENTO (por lote)

Um lote só pode ser dado como concluído quando:

1. Todos os testes de verificação de seus achados passarem localmente.
2. `npx tsc --noEmit`, `npm run lint`, `npm run build`, `git diff --check` estejam verdes.
3. `npx vitest run -- --run` esteja verde (suíte completa).
4. Cada correção tenha commit próprio no formato `fix(GRO-XXX-NNN): descrição`.
5. Para migrations: `supabase db push --linked --dry-run` executado e aprovado antes de aplicar.
6. Publicação no Cloudflare Pages com hash de deployment verificável.
7. Para achados críticos/altos: teste autenticado ou de webhook com fixture controlada; conferir banco, resposta, logs e Sentry.
8. Não declarar produção validada enquanto domínio principal estiver servindo HTML/chunks de versão anterior.

---

# ANTI-GOALS

- Não invente número, prazo, preço, resultado ou claim clínico.
- Não afirme que algo aconteceu sem evidência verificável.
- Não converta erro/ausência/timeout em zero, lista vazia ou sucesso.
- Não exiba valores reais de secrets, tokens, chaves de API no relatório (use `[REDACTED]`).
- Não expanda o escopo sem autorização explícita do usuário.
- Não use o runner do GitHub Actions como interpretador de erros SQL.
- Não declare produção validada enquanto domínio principal estiver servindo versão anterior.

---

# PRÓXIMOS PASSOS

1. Ler este prompt e confirmar escopo e prioridade dos lotes.
2. Executar Lote 1 (críticos) primeiro — cada achado com commit próprio e rotação de segredo quando aplicável.
3. Reexecutar auditoria da área corrigida antes de avançar ao próximo lote.
4. Ao finalizar todos os lotes, repetir verificações de Cloudflare (deployment ativo, hash/commit de origem, assets) e navegador (rota autenticada, console, interface).
5. Entregar relatório consolidado com: achados corrigidos, provas de runtime de cada fluxo crítico, e o que ficou bloqueado por credencial/ambiente (GRO-SEG-002, GRO-SEG-006).