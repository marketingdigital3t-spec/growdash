# Prompt master: corrigir pendências da aba Análises de Funis (Growdash)

> **Leia tudo antes de executar.** Este prompt master divide o trabalho em **5 agentes independentes**: 4 operadores (A, B, C, D) e **1 agente crítico/revisor (E)** que acompanha os outros, revisa diffs, detecta quebras de código e comunica problemas antes que cheguem à integração. Nenhum operador escreve no mesmo arquivo de outro sem passar pelo agente E.

---

## Objetivo

Fechar o que ficou pendente na aba **Análises de Funis** da Growdash:

1. **Nunca aparecer a frase "Não há dados disponíveis ainda"**: substituir por travessão (—), como CPL Meta, CAC e ROAS já fazem hoje; o último snapshot válido permanece visível até uma nova sincronização.
2. **Reordenar a aba**: mapa de calor ocupa a vaga do item 5; vendas por campanha fica em uma única linha da ponta esquerda à ponta direita (largura total); renumeração contínua 1–9 sem lacunas.
3. **Remover investimento duplicado**: os quatro totais (Investimento, Leads, Vendas, Receita) aparecem duas vezes no bloco de vendas; manter apenas o cabeçalho do card.
4. **Auditoria final e gates**: TypeScript, lint, testes, build e loop-engineering:detect verdes; nenhuma frase proibida, nenhum import órfão, nenhum rótulo numerado duplicado.

**Regras obrigatórias (AGENTS.md + CLAUDE.md):**
- Escopo estrito: cada agente toca apenas os arquivos listados na sua tarefa. Não corrija problemas paralelos, não refatore o que já funciona.
- Nenhum segredo real em saída: use `[REDACTED]` para tokens, senhas, chaves, `.env`.
- Erro, ausência e timeout nunca viram zero, lista vazia ou sucesso silencioso.
- Snapshot é display-only: Supabase e RLS continuam sendo a autoridade dos dados.
- Nunca edite migration já aplicada (crie uma nova se precisar).
- Antes de declarar produção validada: verificar árvore Git, fetch remoto, Cloudflare e navegador autenticado (se houver credencial). Se não for possível autenticar, registre como **não verificado**, nunca como aprovado.

---

## Agentes e tarefas

### Agente A — Snapshot e disponibilidade (sem frase de ausência)

**Arquivos permitidos (somente estes):**
- `src/lib/metricAvailabilityLabel.ts`
- `src/lib/metricAvailability.ts`
- `src/components/funnel-analysis/FunnelKPIs.tsx`
- `src/components/funnel-analysis/FunnelGrowthBlock.tsx`
- `src/lib/funnelGrowthRatio.ts`
- `src/pages/FunnelAnalysisSyncContract.test.ts`
- `src/lib/funnelGrowthBlockContract.test.ts`
- `src/lib/funnelGrowthRatio.test.ts`

**O que fazer:**

1. **Eliminar a frase "Não há dados disponíveis ainda"** de toda a interface:
   - `metricAvailabilityLabel.ts`: estados `loading` e `unavailable` devolvem travessão `—`.
   - `metricAvailability.ts` (`displayMetricValue`): estados `loading` e não-disponível devolvem travessão.
   - `FunnelKPIs.tsx`: quando o cartão estiver indisponível, renderize travessão em vez de chamar o rótulo proibido.
   - `FunnelGrowthBlock.tsx`: valor principal e "Leads Meta" mostram travessão quando não há snapshot; linha explicativa não usa a frase proibida.
   - `funnelGrowthRatio.ts`: razões sem snapshot devolvem travessão.

2. **Preservar o último snapshot válido**: quando `funnelMeta.data.rowCount > 0` (linhas persistidas para o escopo), o valor continua sendo exibido mesmo que a cobertura de leads não seja reconfirmada. Hoje `metaLeadsAvailable` exige também `metricAvailability.leads.available`, o que zera `mediaMetrics.metaLeads` e faz a tela cair no rótulo. Trate `rowCount > 0` como autoridade de snapshot também para disponibilidade de leads. **Não altere** `src/lib/metaTraffic.ts` (regra do Dashboard/Expert, já correta).

3. **Badge "Meta OK" alinhado**: se o badge confirma Meta, os cartões de Meta não podem exibir travessão. Verificar `MetaHealthBadge` e alinhar.

4. **Testes (RED antes, GREEN depois):**
   - `metricAvailabilityLabel.test.ts`: `unavailable` → travessão; `loading` + `pending` → travessão; `fresh`/`stale`/`partial`/`empty_confirmed` → string vazia.
   - `metricAvailability.test.ts`: `displayMetricValue` com `loading` e `unavailable` → travessão.
   - `funnelAnalysisSyncContract.test.ts`: `rowCount > 0` basta para exibir o snapshot; a string proibida não aparece em produção.
   - `funnelGrowthBlockContract.test.ts`: o card não renderiza a frase proibida em nenhum estado.

**Critério de pronto:** `grep -rn "Não há dados disponíveis" src/` retorna vazio em arquivos de interface `.tsx`; testes focados verdes; `tsc --noEmit` sem erro.

---

### Agente B — Layout e ordem dos blocos (reordenação final)

**Arquivos permitidos (somente estes):**
- `src/pages/FunnelAnalysis.tsx` (composição e ordem — este é o único arquivo que o Agente B reordena)
- `src/components/funnel-analysis/FunnelSourceTable.tsx` (numeração interna, se houver)
- `src/components/funnel-analysis/FunnelAudienceProfile.tsx` (numeração interna, se houver)
- `src/components/funnel-analysis/FunnelConversionHeatmap.tsx`
- `src/components/funnel-analysis/FunnelSalesAttribution.tsx`
- `src/components/funnel-analysis/FunnelLostReasons.tsx`
- `src/components/funnel-analysis/FunnelStateMap.tsx`
- `src/components/funnel-analysis/FunnelAutoInsights.tsx`
- `src/lib/funnelRemovedItem5Contract.test.ts`
- `src/lib/funnelRemovedItem11Contract.test.ts`
- `src/lib/funnelCompositionContract.test.ts` (criar se não existir)

**Ordem final aprovada:**
```
1. Gargalos do funil
2. Taxa de avanço entre etapas
3. Distribuição por etapa do funil (RD)
4. Evolução de leads, oportunidades e vendas
5. Melhor combinação de dia e horário   (mapa de calor — largura total)
6. Vendas e oportunidades por campanha   (linha inteira, largura total, sem divisão lado a lado)
7. Motivos de perda
8. Mapa por estado
9. Insights automáticos
```

**O que fazer:**

1. Remover do `FunnelAnalysis.tsx`: import de `FunnelSourceTable`, import de `FunnelAudienceProfile`, entrada `blockHelp.sources`, os dois `MotionItem`s de source e audience, variáveis órfãs `breakdownAttributionByCampaign` e `audienceCampaignIds` (e seus `useMemo`).
2. `FunnelConversionHeatmap` passa para a posição do item 5, imediatamente após `FunnelLeadsEvolution`, em largura total (`w-full min-w-0`).
3. `FunnelSalesAttribution` fica logo abaixo, em `MotionItem` próprio, `w-full min-w-0`, **sem** `gd-aligned-grid` de duas colunas. Nada divide linha com ele.
4. `FunnelLostReasons` + `FunnelStateMap` dividem uma grade de duas colunas (`items-stretch`) em um único `MotionItem` (itens 7 e 8).
5. Renumeração dos títulos internos (`CardTitle`):
   - `FunnelLostReasons.tsx` → `5. Motivos de perda` → passa a `7.` (nova ordem). Decida o número correto conforme a tabela acima.
   - `FunnelStateMap.tsx` → passa a `8.`.
   - `FunnelConversionHeatmap.tsx` → `5. Melhor combinação de dia e horário`.
   - `FunnelSalesAttribution.tsx` → `6. Vendas e oportunidades por campanha`.
   - `FunnelAutoInsights.tsx` → `9. Insights automáticos` (apenas no modo não-compact; `DecisionAlertsPanel.tsx` usa `compact` sem número — não toque aí).
6. **Não renumerar** `FunnelWeekdayChart.tsx`, `FunnelHourChart.tsx`, `FunnelOpportunityProfile.tsx`: são órfãos (não renderizados em nenhuma página). Registre como pendência, não apague.
7. `FunnelSourceTable.tsx` e `FunnelAudienceProfile.tsx` **não apagam** (têm consumidores/testes em outras páginas). Saiam apenas da página de Análises de Funis.
8. Atualizar contratos: `funnelRemovedItem5Contract.test.ts`, `funnelRemovedItem11Contract.test.ts`, criar `funnelCompositionContract.test.ts` exigindo a ordem exata acima.

**Critério de pronto:** nenhum import/render de `FunnelSourceTable` ou `FunnelAudienceProfile` na página; nenhum rótulo "10." ou "11." nos componentes renderizados; ordem dos blocos na página exatamente como a tabela acima; testes de composição verdes.

---

### Agente C — Remover investimento duplicado na tabela de vendas

**Arquivos permitidos (somente estes):**
- `src/components/funnel-analysis/FunnelMediaSalesTable.tsx` (somente remoção do resumo duplicado)
- `src/components/funnel-analysis/FunnelSalesAttribution.tsx` (leitura apenas para confirmar cabeçalho — não editar)
- `src/lib/funnelMediaSalesTableContract.test.ts`
- `src/lib/funnelAttributionReasonContract.test.ts`
- `src/lib/funnelRdLeadDataContract.test.ts`

**O que fazer:**

1. Remover de `FunnelMediaSalesTable.tsx` o resumo de quatro métricas (Investimento, Leads, Vendas, Receita) e seu wrapper (`aria-label="Resumo de mídia e vendas"`), que fica logo abaixo das abas. O cabeçalho do card em `FunnelSalesAttribution` permanece como **único** resumo.
2. A tabela continua mostrando colunas por campanha e totais por linha — **não** remover dados de linha.
3. Investimento R$ 0,00 e Leads 0: se for zero legítimo do recorte, mantenha como número. Se a causa for recorte errado de `insights`, **reporte** sem corrigir silenciosamente.

**Critério de pronto:** `grep -c 'Investimento' FunnelMediaSalesTable.tsx` = 0; `grep -c 'Investimento' FunnelSalesAttribution.tsx` = 1; contratos verdes.

---

### Agente D — Auditoria final e gates de validação

**Arquivos permitidos:** leitura de `src/` e escrita apenas em `reports/` ou documento de evidências. **Sem escrita em `src/`.**

**O que fazer:**

1. Conferir que nenhuma frente deixou:
   - string "Não há dados disponíveis ainda" em arquivo de produção;
   - import ou renderização de `FunnelSourceTable`/`FunnelAudienceProfile` em `FunnelAnalysis.tsx`;
   - variável órfã (`breakdownAttributionByCampaign`, `audienceCampaignIds`) ou chave `blockHelp.sources`;
   - rótulo numerado duplicado ou fora da sequência 1–9 nos componentes renderizados pela página.
2. `npm exec tsc -- --noEmit` — sem erro.
3. `npm run lint` — sem erro novo (warnings pré-existentes aceitáveis).
4. `npx vitest run` suíte completa. Atenção: `releasePlaceholderGuard.test.ts` falha por timeout ao varrer `dist/` — é regressão pré-existente, não desta mudança; registre como pendência.
5. `npm run build` — sucesso.
6. `npm run loop-engineering:detect` — registrar resultado. Se `blocked` pelo `releasePlaceholderGuard`, reportar como pendência pré-existente.
7. `AGENTS.md`: registrar branch, `git fetch`, divergência com `origin/main`, estado Cloudflare. Não afirmar produção validada sem confirmar hash servido.
8. Se houver navegador e sessão autenticada, validar rota `/analise-de-funis`. Se não, registrar **não verificado**.

**Critério de pronto:** relatório com quatro seções: evidência, ação concluída, pendências, estado não verificado.

---

### Agente E — Crítico/revisor (acompanha A, B, C, D)

**Arquivos permitidos:** leitura de tudo em `src/` e `reports/`; **sem escrita em `src/`** (só escreve relatórios de revisão em `reports/` ou mensagens para os agentes operadores).

**Missão:** ser crítico, cético e rigoroso com o agente operador. Não aceite "parece que funcionou" como prova.

**O que fazer, em tempo real:**

1. **Acompanhar todos os planos:** antes de qualquer edição, cada operador (A, B, C, D) envia ao Agente E um plano curto (arquivo, linhas, o que muda, por que não quebra nada). O Agente E aprova, pede ajustes ou barra.
2. **Revisar diffs:** após cada edição, o operador envia o diff resumido ao Agente E. O Agente E verifica:
   - Não há escrita concorrente no mesmo arquivo por dois operadores.
   - Não há quebra de sintaxe JSX/TS (parênteses órfãos, tags não fechadas, imports removidos que ainda são usados).
   - Não há variável órfã deixada para trás.
   - A numeração não ficou com lacunas ou duplicatas.
3. **Comunicar problemas:** se encontrar qualquer quebra, o Agente E avisa **imediatamente** o operador responsável e exige correção antes de aquele operador prosseguir para a próxima tarefa.
4. **Veto:** o Agente E pode vetar a integração de uma frente se encontrar inconsistência que afete outra frente.
5. **Ao final:** emitir um relatório de revisão consolidado com o que foi aprovado, o que foi corrigido após crítica, o que foi vetado e o que ainda está pendente.

**Comunicação entre agentes:** todos os agentes leem os planos e diffs uns dos outros. O Agente E é o ponto de sincronização: nenhum operador começa a próxima etapa sem o "OK" do Agente E sobre a etapa anterior.

---

## Protocolo de execução (ordem)

1. Agente E começa: lê este prompt, confere o estado do working tree (`git status`, `git diff`) e comunica aos operadores o ponto de partida.
2. Agentes A, C e D podem iniciar em paralelo (arquivos disjuntos, exceto A e D que não escrevem nos mesmos arquivos de `src` — D só lê).
3. Agente B só inicia **depois** que o Agente A termina e o Agente E aprova as mudanças de disponibilidade em `FunnelAnalysis.tsx` (porque B reordena o mesmo arquivo).
4. Após cada frente terminar, o Agente E revisa o diff e dá o OK para a próxima.
5. Quando todas terminarem, o Agente D executa os gates finais e o Agente E emite o relatório de revisão final.

---

## Como cada agente deve reportar

Ao terminar, cada operador entrega:
- **Evidência:** arquivo:linha de cada mudança, trecho antes/depois.
- **Ação concluída:** o que foi feito e qual teste comprova.
- **Pendências:** o que ficou para depois e por que.
- **Estado não verificado:** o que não pôde ser confirmado (ex.: navegador autenticado, Cloudflare).

O Agente E entrega:
- **Relatório de revisão:** aprovado / corrigido após crítica / vetado / pendente, por agente.

---

## Não faça

- Não exiba segredos reais.
- Não edite migration já aplicada.
- Não afirme que produção está validada sem conferir Cloudflare e navegador.
- Não comece a frente B antes da aprovação do Agente E sobre a frente A.
- Não deixe dois agentes editando o mesmo arquivo ao mesmo tempo.
