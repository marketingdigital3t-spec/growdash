# Prompt master: Análises de Funis — eliminar frase de ausência, reordenar blocos e remover investimento duplicado

> **Para agentes executores:** este é um prompt master. Cada seção é uma frente
> independente com escopo, arquivos, invariantes e critério de pronto próprio.
> Um agente por frente, em paralelo, sem escrita concorrente no mesmo arquivo.
> Subordine-se a `AGENTS.md` e às invariantes do projeto.

**Objetivo:** na aba **Análises de Funis**, nenhum bloco pode exibir a frase
"Não há dados disponíveis ainda"; o último snapshot válido deve permanecer
visível até uma nova sincronização. Remover o item 5 (Origem dos leads que
mais vendem) e o Perfil do público e entrega. Repor o mapa de calor no lugar do
item 5. Colocar o item de Vendas e oportunidades por campanha em uma única
linha, da ponta esquerda à ponta direita, sem divisão lado a lado. Remover a
duplicação dos quatro totais no bloco de vendas.

**Arquitetura:** quatro frentes independentes. A frente A toca a camada de
disponibilidade (rótulos e valores). A frente B toca a composição da página
(ordem e largura). A frente C toca o cabeçalho do bloco de vendas (dedup). A
frente D audita e fecha as validações. Nenhuma frente escreve nos arquivos de
outra frente, exceto a frente A e a frente D, que se tocam em
`src/lib/metricAvailabilityLabel.ts` — A escreve, D apenas lê.

**Pilha:** React 18 + Vite 8 + Tailwind + Radix, Vitest 4, ESLint, TypeScript.

**Design de referência:**
`docs/superpowers/specs/2026-12-02-funnel-analysis-reorganization-design.md`

---

## Invariantes globais (valem para toda frente)

1. **Nunca exponha segredo real.** Nenhum valor de `.env`, token, senha ou chave
   aparece em código, teste, log ou relatório. Use `[REDACTED]`.
2. **Erro, ausência e timeout nunca viram zero, lista vazia ou sucesso
   silencioso.** Se o dado não existe, o valor é ausente — não `0`.
3. **Snapshot é display-only.** Supabase e RLS continuam sendo a autoridade dos
   dados; o cache do navegador apenas evita tremida visual.
4. **Escopo estrito.** Cada frente toca apenas os arquivos listados. Não
   corrija problemas paralelos, não refatore o que já funciona, não mexa em
   migrations já aplicadas, não crie novos componentes.
5. **Teste antes da correção.** Cada correção entra com teste de regressão que
   falha antes (RED) e passa depois (GREEN).
6. **Escrita concorrente é proibida.** Um arquivo, um agente.

---

## Frente A — Nenhuma frase de ausência: o snapshot persiste até a próxima sync

**Agente:** 1 · **Arquivos:** `src/lib/metricAvailabilityLabel.ts`,
`src/lib/metricAvailability.ts`, `src/components/funnel-analysis/FunnelKPIs.tsx`,
`src/components/funnel-analysis/FunnelGrowthBlock.tsx`,
`src/lib/funnelGrowthRatio.ts`, `src/pages/FunnelAnalysis.tsx` (apenas a
disponibilidade), e os testes correspondentes.

### Causa já diagnosticada

O rótulo nasce em três pontos, todos da mesma raiz:

- `src/lib/metricAvailabilityLabel.ts:33` e `:40` devolvem
  `"Não há dados disponíveis ainda"` quando o estado é `loading` ou
  `unavailable`.
- `src/lib/metricAvailability.ts:28-30` devolve a mesma frase para
  `loading` e para qualquer estado não-disponível.
- `src/components/funnel-analysis/FunnelKPIs.tsx:134-139` chama
  `metricAvailabilityValueLabel({ state: "unavailable" }, …)` quando o cartão
  está marcado como indisponível.
- `src/components/funnel-analysis/FunnelGrowthBlock.tsx:40` e `:49` escrevem
  a frase literalmente, e `:63` escreve "A Meta não foi confirmada para este
  recorte."

### Decisão do usuário

Quando **não houver snapshot válido algum**, o lugar da frase é um **travessão
(—)**, igual ao que CPL Meta, CAC e ROAS já exibem hoje
(`FunnelKPIs.tsx:88`, `:97`, `:104`, `:111`). Nunca a frase. E o último
snapshot válido deve continuar visível até uma nova sincronização.

### Requisitos

1. Nenhuma ocorrência da string `"Não há dados disponíveis ainda"` (nem
   variante em português) pode sobrar na saída de tela. Verificar com busca
   por `Não há dados` em `src/` e confirmar que sobraram apenas, no máximo,
   comentários explicativos ou textos de contrato de teste — e, nesses casos,
   justified pela regra do travessão.
2. Substituir a frase por travessão em: `metricAvailabilityLabel.ts`,
   `metricAvailability.ts` (`displayMetricValue`), `FunnelKPIs.tsx` e
   `FunnelGrowthBlock.tsx`.
3. **Preservar o último snapshot válido.** A regra: enquanto houver linhas
   persistidas para o escopo selecionado (`funnelMeta.data.rowCount > 0`, já
   usado em `FunnelAnalysis.tsx:513`), o valor continua sendo exibido, mesmo
   que a leitura atual falhe ou a cobertura não seja reconfirmada. Hoy
   `metaLeadsAvailable` (`FunnelAnalysis.tsx:514`) exige também
   `metricAvailability.leads.available`, e `hasMetaSnapshot` só garante as
   linhas — é esse segundo requisito que zera `mediaMetrics.metaLeads`
   (`FunnelAnalysis.tsx:537`) e faz a tela cair no rótulo.
   - A menor correção: tratar `rowCount > 0` como autoridade de snapshot
     também para a disponibilidade de leads, sem exigir a confirmação de
     cobertura, mantendo o valor persistido.
   - **Não** alterar `src/lib/metaTraffic.ts:272-279` (`available` depende de
     `scopeConfirmed`): essa é a regra do Dashboard e do Expert e já está
     correta. A correção é na camada da tela do Funil.
4. `FunnelGrowthBlock` deve mostrar travessão no valor principal e em "Leads
   Meta" quando não houver snapshot, e a linha explicativa deve dizer que não
   há snapshot — **sem** a frase proibida.
5. O badge "Meta OK" e o contador de linha de "não há snapshot" não podem
   divergir: se o badge confirma Meta, os cartões de Meta não podem exibir
   travessão. Verificar a origem do badge (`MetaHealthBadge`) e alinhar.

### Testes exigidos (RED antes, GREEN depois)

- `src/lib/metricAvailabilityLabel.test.ts`: estado `unavailable` devolve
  travessão; estado `loading` com `pending` devolve travessão; estado
  `fresh`/`stale`/`partial`/`empty_confirmed` devolve string vazia (valor
  numérico renderizado).
- `src/lib/metricAvailability.test.ts`: `displayMetricValue` com estado
  `loading` e `unavailable` devolve travessão.
- `src/pages/FunnelAnalysisSyncContract.test.ts`: ampliar para exigir que
  `rowCount > 0` basta para exibir o snapshot persistido, e que a string
  "Não há dados disponíveis ainda" não aparece em nenhum arquivo de `src/`.
- `src/lib/funnelGrowthBlockContract.test.ts`: o card não renderiza a frase
  proibida em nenhum estado.

### Pronto quando

- `grep -rn "Não há dados disponíveis" src/` não retorna nenhum arquivo de
  produção (apenas teste/comentário justificado).
- A busca por `Não ha dados`/`Não há dados` em `src/` retorna zero ocorrências
  em `.tsx` de interface.
- Testes focados passam: `npx vitest run src/lib/metricAvailabilityLabel.test.ts
  src/lib/metricAvailability.test.ts src/lib/funnelGrowthBlockContract.test.ts
  src/lib/funnelGrowthRatio.test.ts src/pages/FunnelAnalysisSyncContract.test.ts`
- `npm exec tsc -- --noEmit` sem erro.

---

## Frente B — Reordenar a aba: mapa de calor no lugar do item 5, vendas em linha inteira

**Agente:** 1 · **Arquivo:** `src/pages/FunnelAnalysis.tsx` (composição),
`src/components/funnel-analysis/FunnelSourceTable.tsx` (numeração),
`src/components/funnel-analysis/FunnelAudienceProfile.tsx` (numeração),
`src/components/funnel-analysis/FunnelConversionHeatmap.tsx`,
`src/components/funnel-analysis/FunnelSalesAttribution.tsx`,
`src/components/funnel-analysis/FunnelLostReasons.tsx`,
`src/components/funnel-analysis/FunnelStateMap.tsx`,
`src/components/funnel-analysis/FunnelAutoInsights.tsx`, e os contratos de
composição.

### Ordem final aprovada

```
1. Gargalos do funil
2. Taxa de avanço entre etapas
3. Distribuição por etapa do funil (RD)
4. Evolução de leads, oportunidades e vendas
5. Melhor combinação de dia e horário          ← mapa de calor (era item 9)
6. Vendas e oportunidades por campanha          ← linha inteira, largura total
7. Motivos de perda
8. Mapa por estado
9. Insights automáticos
```

Decisões do usuário: o **mapa de calor ocupa a vaga do item 5**; o bloco de
**vendas fica em uma única linha**, da ponta esquerda à ponta direita, sem
divisão lado a lado com outro bloco.

### Requisitos

1. Remover o `MotionItem` de `FunnelSourceTable` e o de `FunnelAudienceProfile`,
   junto com os imports correspondentes, a entrada `blockHelp.sources` e as
   variáveis que ficarem órfãs (`breakdownAttributionByCampaign`,
   `audienceCampaignIds` — remover ambos, junto com seus `useMemo`).
2. `FunnelConversionHeatmap` passa a ocupar a posição do item 5, imediatamente
   após `FunnelLeadsEvolution`, em largura total (`w-full min-w-0`).
3. `FunnelSalesAttribution` fica logo abaixo, em um `MotionItem` próprio, com
   `w-full min-w-0`, **sem** `gd-aligned-grid` de duas colunas. Nada divide
   linha com ele.
4. `FunnelLostReasons` e `FunnelStateMap` voltam a dividir uma grade de duas
   colunas (`items-stretch`), em um único `MotionItem`.
5. Renumerar os títulos internos para a sequência da tabela acima. Os números
   vivem nos títulos dos componentes (`CardTitle`), não na página:
   - `FunnelLostReasons.tsx:27` → `5. Motivos de perda`
   - `FunnelStateMap.tsx:17` → `7. Mapa por estado`
   - `FunnelConversionHeatmap.tsx:13` → `5. Melhor combinação de dia e horário`
   - `FunnelSalesAttribution.tsx:171` → `6. Vendas e oportunidades por campanha`
   - `FunnelAutoInsights.tsx:73` → `9. Insights automáticos` — **atenção**: este
     componente é reusado em `DecisionAlertsPanel.tsx:54` e `:56` no modo
     `compact`, que já exibe texto sem número. Manter o `compact` sem número.
6. **Não renumerar** `FunnelWeekdayChart.tsx:19` (`9. Dias que mais convertem`),
   `FunnelHourChart.tsx:34` (`10. Melhor período do dia para conversão`) nem
   `FunnelOpportunityProfile.tsx:150` (`11. Perfil de oportunidades…`): esses
   três componentes **não são renderizados em nenhuma página** (busca por
   import/uso retorna zero fora do próprio arquivo e dos testes). São
   órfãos; renumerá-los criaria números conflitantes sem consumidor.
   Registre a existência deles como pendência, sem apagá-los.
7. `FunnelSourceTable.tsx` e `FunnelAudienceProfile.tsx` **não podem ser
   apagados**: `FunnelAudienceProfile` é importado por
   `src/growdash/TrafficPage.tsx:30` e usado em `:354` e `:402`, e por
   `src/growdash/LeadReportStudio.tsx:21`; há testes próprios
   (`src/components/funnel-analysis/FunnelAudienceProfile.test.ts`,
   `src/lib/funnelAudienceProfileNoUnavailableStateContract.test.ts`,
   `src/pages/FrontendThemeLayoutContract.test.ts:51`). `FunnelSourceTable`
   pode ficar órfão no arquivo, mas apagá-lo é opcional e fora do escopo
   mínimo — apenas deixe de haver referência a ele na página.
8. Atualizar os contratos que fixam numeração ou composição:
   `src/lib/funnelRemovedItem11Contract.test.ts` (exige hoje
   `10. Vendas…` e `9. Melhor combinação…`) e
   `src/lib/funnelRemovedItem5Contract.test.ts`.

### Testes exigidos

- `src/lib/funnelRemovedItem11Contract.test.ts`: exigir
  `6. Vendas e oportunidades por campanha` e
  `5. Melhor combinação de dia e horário`; exigir ausência de
  `FunnelSourceTable` e `FunnelAudienceProfile` na página; exigir que
  `FunnelLeadsEvolution` aparece antes de `FunnelSalesAttribution`.
- `src/lib/funnelRemovedItem5Contract.test.ts`: exigir que
  `FunnelSalesAttribution` está em `MotionItem` próprio, sem
  `lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)]` ao lado do heatmap.
- Novo `src/lib/funnelCompositionContract.test.ts`: a ordem dos blocos na
  página é exatamente a da tabela acima; nenhum rótulo numerado duplicado
  entre os componentes que a página renderiza.

### Pronto quando

- `grep -rn "FunnelSourceTable\|FunnelAudienceProfile" src/pages/FunnelAnalysis.tsx`
  retorna vazio.
- `grep -n "10\.\|11\." src/components/funnel-analysis/FunnelSalesAttribution.tsx`
  retorna vazio.
- `npx vitest run src/lib/funnelRemovedItem5Contract.test.ts
  src/lib/funnelRemovedItem11Contract.test.ts src/lib/funnelCompositionContract.test.ts
  src/lib/funnelAlignedHeightContract.test.ts src/pages/FunnelAnalysisSyncContract.test.ts`
  passa.

---

## Frente C — Remover o investimento duplicado no bloco de vendas

**Agente:** 1 · **Arquivos:**
`src/components/funnel-analysis/FunnelMediaSalesTable.tsx`,
`src/components/funnel-analysis/FunnelSalesAttribution.tsx` (só o cabeçalho),
e os contratos correspondentes.

### Causa já diagnosticada

Os mesmos quatro totais são renderizados duas vezes:

- `FunnelSalesAttribution.tsx:142-144` calcula `investment`, `leads`,
  `totalSales`, `totalRevenue` e renderiza "Investimento", "Leads", "Vendas",
  "Receita" em `:175-179`, no cabeçalho do card.
- `FunnelMediaSalesTable.tsx:147-150` **recalcula** `totalSpend`, `totalLeads`,
  `totalSales`, `totalRevenue` e renderiza os mesmos quatro rótulos em
  `:153-157`, logo abaixo das abas, com `aria-label="Resumo de mídia e vendas"`.

### Decisão do usuário

**Manter só o cabeçalho.** O bloco repetido dentro da tabela sai. O card passa
a mostrar título, descrição, selo de Rastreamento e os quatro totais uma única
vez.

### Requisitos

1. Remover de `FunnelMediaSalesTable.tsx` o resumo de quatro métricas e seu
   wrapper (`:147-157` e o `aria-label` correspondente), preservando o
   cabeçalho do card como único resumo.
2. A tabela continua mostrando as colunas por campanha (Leads, Vendas,
   Receita, Ticket, % rastreada, Decisão) — os totais por linha **não** podem
   ser removidos; o que sai é apenas o bloco de resumo agregado.
3. Se a tabela perder a grade de quatro caixas e ficar visualmente Vazia no
   topo, preferencialmente reduzir o padding superior em vez de reintroduzir
   um segundo resumo.
4. **Investimento R$ 0,00 e Leads 0**: verificar por que os totais do cabeçalho
   aparecem zerados. `FunnelMediaSalesTable.tsx:148` soma `row.spend` de
   `insights`, e o pai passa `insights={[...scopedInsights, ...hierarchyRows]}`
   (`FunnelAnalysis.tsx:932`); `hierarchyRows` traz estrutura, não métricas.
   Se a soma estiver correta e o valor for legitimamente zero neste recorte,
   manter o zero **sem** frase de ausência — zero é um número, e a invariante
   proíbe convertir ausência em zero, não o contrário. Se a causa for um
   recorte errado de `insights`, corrigir a origem, não o rótulo.

### Testes exigidos

- `src/lib/funnelMediaSalesTableContract.test.ts`: exigir que
  `FunnelMediaSalesTable.tsx` **não** contém mais o resumo de quatro
  indicadores, e que `FunnelSalesAttribution.tsx` contém os quatro rótulos
  **uma única vez** (contagem exata, não apenas presença).
- `src/lib/funnelAttributionReasonContract.test.ts`: os quatro rótulos
  permanecem no cabeçalho do pai.
- `src/lib/funnelRdLeadDataContract.test.ts`: segue válido (não mexer).

### Pronto quando

- `grep -c 'Investimento' src/components/funnel-analysis/FunnelMediaSalesTable.tsx`
  retorna 0.
- `grep -c 'Investimento' src/components/funnel-analysis/FunnelSalesAttribution.tsx`
  retorna 1.
- Testes focados passam.

---

## Frente D — Auditoria final, gates e validação

**Agente:** 1 · **Escopo:** leitura e execução de comandos; **sem escrita em
`src/`**. Só pode escrever em `reports/` ou em um documento de evidências.

### Requisitos

1. Conferir que nenhuma das três frentes deixou:
   - string "Não há dados disponíveis ainda" em arquivo de produção;
   - import ou renderização de `FunnelSourceTable`/`FunnelAudienceProfile`
     em `FunnelAnalysis.tsx`;
   - variável órfã (`breakdownAttributionByCampaign`, `audienceCampaignIds`) ou
     chave `blockHelp.sources`;
   - rótulo numerado duplicado ou fora da sequência 1–9 nos componentes
     renderizados pela página.
2. `npm exec tsc -- --noEmit` — sem erro.
3. `npm run lint` — sem erro novo (warnings pré-existentes são aceitáveis).
4. `npx vitest run` na suíte completa. **Atenção:** a execução anterior
   registrou `src/lib/releasePlaceholderGuard.test.ts` falhando por
   *timeout* de 60 s ao varrer `dist/` (o build cresce e a varredura ficou
   lenta). Não é regressão desta mudança; registrar como pendência
   pré-existente e não "corrigir" alterando o guarda.
5. `npm run build` — sucesso.
6. `npm run loop-engineering:detect` — registrar o resultado. Se voltar
   `blocked` por causa do `releasePlaceholderGuard` acima, reportar como
   pendência pré-existente, com o achado reproduzido.
7. Conforme `AGENTS.md`: registrar branch, `git fetch`, divergência com
   `origin/main`, e estado do deployment no Cloudflare. **Não** afirmar
   produção validada sem confirmar o hash servido.
8. Se houver navegador disponível e credencial de sessão existente, validar a
   rota autenticada `/analise-de-funis`: nenhum bloco exibe a frase proibida;
   o item de vendas ocupa a linha inteira; o mapa de calor ocupa a vaga do
   item 5; o investimento aparece uma vez. Se não for possível autenticar,
   registrar como **não verificado** — nunca como aprovado.

### Pronto quando

Entregar um relatório com quatro seções: **evidência**, **ação concluída**,
**pendências**, **estado não verificado**.

---

## Orquestração

1. Lançar A, B e C em paralelo — arquivos disjuntos, exceto
   `src/pages/FunnelAnalysis.tsx`, que A (disponibilidade) e B (composição)
   tocam. **Regra:** B é o único autorizado a editar a composição da página;
   A edita apenas a camada de disponibilidade e entrega a mudança de forma
   compatível com o `rowCount > 0` já presente, sem reordenar blocos. Se
   houver sobreposição de linhas, B espera A terminar.
2. D roda por último, sobre o resultado integrado.
3. Um commit por frente, com mensagem no padrão do repositório e
   `Co-Authored-By: Claude Opus 5 <noreply@anthropic.com>`.
4. Push e publicação conforme `AGENTS.md`. A permissão externa pode bloquear
   `git push` nesta sessão; nesse caso, prepare o commit e entregue o comando
   exato para o usuário executar, sem afirmar que o push foi feito.
