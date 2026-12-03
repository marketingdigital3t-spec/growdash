# Reorganização da análise de funis — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Simplificar a composição de `FunnelAnalysis` removendo os blocos de origem e perfil de público da aba, promovendo `FunnelSalesAttribution` para uma linha de largura total logo após a evolução do funil e mantendo dados, responsividade e contratos existentes.

**Architecture:** Fazer a alteração mínima e centralizada em `src/pages/FunnelAnalysis.tsx`, sem tocar em consultas, hooks, helpers de atribuição ou contratos de dados. A inspeção será distribuída em dez frentes independentes; somente um integrador, após consolidar os pareceres, poderá escrever no arquivo principal e nos testes necessários, evitando escrita concorrente.

**Tech Stack:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Vitest, ESLint, Wrangler/Cloudflare Pages.

**Spec:** `docs/superpowers/specs/2026-12-02-funnel-analysis-reorganization-design.md`

## Global Constraints

- Alterar somente a composição necessária; não modificar regras de negócio, consultas, contratos, migrations, integrações RD Station/Meta ou persistência.
- Remover `FunnelSourceTable` e `FunnelAudienceProfile` da composição desta página; não apagar componentes sem confirmar todos os consumidores.
- Renderizar `FunnelSalesAttribution` em `MotionItem` próprio, imediatamente após `FunnelLeadsEvolution`, com largura total (`w-full` ou equivalente estrutural) em desktop e uso adequado em telas menores.
- Preservar a responsividade, o mapa de calor, a renderização única dos blocos remanescentes e a lógica de atribuição/UTMs.
- Remover imports, textos de ajuda e referências órfãos e manter a enumeração visual contínua, sem lacunas.
- Antes de declarar sucesso, passar TypeScript, testes, lint, build e `npm run loop-engineering:detect`.
- Seguir `AGENTS.md`: código local → `git fetch`/divergência com `origin/main` → deployment e assets no Cloudflare → rota autenticada e console no navegador.
- Credenciais ou autorização para GitHub remoto, Cloudflare Pages e rota autenticada não devem ser inventadas nem contornadas; se indisponíveis, registrar a verificação como não verificada.

## Review Focus

- **Composição e ordem:** a fonte e o perfil não aparecem em `FunnelAnalysis`, e vendas vem imediatamente após evolução; testar no contrato de fonte da página.
- **Largura e isolamento:** vendas não compartilha grade horizontal e recebe largura total sem quebrar mobile; testar classes/estrutura no contrato de composição.
- **Numeração contínua:** títulos dos blocos restantes não preservam `5/6/8/9/10` obsoletos; testar os textos dos componentes que continuam numerados.
- **Consumidores compartilhados:** `FunnelAudienceProfile` continua disponível para `TrafficPage`/relatórios e não é apagado por engano; confirmar por busca e manter testes próprios.
- **Regressão de dados:** `FunnelSalesAttribution`, heatmap e contratos de atribuição continuam intactos; executar os testes canônicos de atribuição e composição.

---

### Task 1: Pré-check local, remoto e de publicação

**Files:**
- Read: `AGENTS.md`
- Read: `docs/superpowers/specs/2026-12-02-funnel-analysis-reorganization-design.md`
- Read: `src/pages/FunnelAnalysis.tsx`
- Read: `package.json`, `wrangler.toml`

**Interfaces:**
- Produces: registro de branch, status/diff, resultado de `git fetch`, divergência contra `origin/main`, URL/hash do deployment ativo e disponibilidade das credenciais necessárias.

- [ ] **Step 1: Capturar o estado local sem alterar arquivos de código**

Run: `git status --short --branch && git diff -- src/pages/FunnelAnalysis.tsx && git diff -- docs/superpowers/specs/2026-12-02-funnel-analysis-reorganization-design.md`

Expected: branch atual identificada; apenas mudanças preexistentes são reportadas; nenhum arquivo de implementação é alterado.

- [ ] **Step 2: Atualizar referências remotas e medir divergência**

Run: `git fetch origin && git rev-parse --abbrev-ref HEAD && git rev-list --left-right --count HEAD...origin/main`

Expected: fetch concluído ou bloqueio de credencial registrado; divergência explícita, sem assumir que o checkout local é produção.

- [ ] **Step 3: Conferir o deployment Cloudflare Pages e origem dos assets**

Usar o mecanismo autorizado disponível (Wrangler/dashboard/API) para obter URL de produção, commit/hash de origem e HTML/chunks servidos. Não executar publicação nesta etapa.

Expected: deployment e origem confirmados, ou “não verificado” com a causa (credencial/autorização indisponível, endpoint inacessível ou domínio desconhecido).

- [ ] **Step 4: Registrar o limite de verificação autenticada**

A rota autenticada só será aberta depois do código local, remoto e Cloudflare. Separar explicitamente em evidência: verificações locais, verificações externas autorizadas e pendências de autorização.

---

### Task 2: Dez inspeções independentes, somente leitura

**Files:**
- Read: `src/pages/FunnelAnalysis.tsx`
- Read/Search: `src/components/funnel-analysis/*`
- Read/Search: `src/lib/*Funnel*`, `src/pages/*Funnel*`, testes relacionados

**Interfaces:**
- Consumes: estado capturado na Task 1.
- Produces: dez pareceres curtos, independentes e sem alterações no working tree, entregues ao integrador em uma pasta/artefato interno acordado ou no relatório da execução.

As dez frentes podem rodar em paralelo porque todas são inspeções read-only e não dependem de editar o mesmo arquivo:

1. mapear a composição JSX e a ordem dos `MotionItem`s;
2. confirmar imports, `blockHelp` e textos órfãos;
3. verificar todos os consumidores de `FunnelSourceTable`;
4. verificar todos os consumidores de `FunnelAudienceProfile`;
5. mapear títulos/numeração dos componentes remanescentes;
6. verificar classes de grid, `w-full` e comportamento responsivo;
7. revisar contratos de `FunnelSalesAttribution` e mapa de calor;
8. localizar testes existentes e asserções que precisarão mudar;
9. confirmar que hooks, consultas e dados não precisam ser tocados;
10. preparar checklist de validação local, Cloudflare e navegador.

- [ ] **Step 1: Rodar as dez inspeções em paralelo**

Cada frente deve usar apenas leitura/busca (`Read`, `rg`, `git diff` read-only ou equivalente), não editar, formatar, apagar, instalar, commitar ou publicar.

Expected: dez resultados independentes, cada um com arquivos/linhas observados, conclusão e risco; nenhuma escrita concorrente em `FunnelAnalysis.tsx`.

- [ ] **Step 2: Consolidar a decisão de arquivos**

O integrador confirma que `FunnelAudienceProfile.tsx` permanece porque possui consumidores fora de `FunnelAnalysis`; `FunnelSourceTable.tsx` só será removido se a busca completa provar zero consumidores e se os testes não o referenciam como módulo. A decisão e sua evidência entram no relatório de implementação.

Expected: lista final de arquivos a modificar, testar ou eventualmente remover, sem apagar componentes por suposição.

---

### Task 3: Fixar o contrato de composição antes do código

**Files:**
- Modify: `src/lib/funnelRemovedItem5Contract.test.ts` (ou teste de composição equivalente já existente)
- Modify/Create: teste de contrato de `FunnelAnalysis` somente se a cobertura existente não expressar a nova ordem

**Interfaces:**
- Consumes: pareceres da Task 2.
- Produces: asserções que distinguem ausência dos dois blocos, ordem evolução → vendas, linha própria de vendas, largura total e preservação do heatmap.

- [ ] **Step 1: Escrever/ajustar testes que falham contra a composição atual**

Fixar asserções para:

```ts
expect(pageSource).not.toContain('import { FunnelSourceTable }');
expect(pageSource).not.toContain('<FunnelSourceTable');
expect(pageSource).not.toContain('FunnelAudienceProfile');
expect(pageSource.indexOf('<FunnelLeadsEvolution')).toBeLessThan(pageSource.indexOf('<FunnelSalesAttribution'));
expect(pageSource).toContain('<MotionItem>');
expect(pageSource).toContain('w-full');
expect(pageSource).toContain('<FunnelConversionHeatmap');
```

Preferir asserções estruturais específicas ao layout final, evitando exigir uma classe incidental se houver equivalente estrutural já adotado no projeto.

- [ ] **Step 2: Executar somente os contratos afetados e confirmar falha relevante**

Run: `npm test -- --run src/lib/funnelRemovedItem5Contract.test.ts src/lib/funnelRemovedItem11Contract.test.ts src/lib/funnelAlignedHeightContract.test.ts`

Expected: falha por referências/ordem/classes ainda presentes, não por erro de ambiente; se um teste já passar, registrar e manter a cobertura sem duplicá-la.

---

### Task 4: Aplicar a reorganização mínima no arquivo principal

**Files:**
- Modify: `src/pages/FunnelAnalysis.tsx:1-69, 955-986`
- Modify: `src/components/funnel-analysis/FunnelSalesAttribution.tsx` somente se a numeração visual exigir atualização
- Modify: `src/components/funnel-analysis/FunnelLostReasons.tsx`, `FunnelStateMap.tsx`, `FunnelConversionHeatmap.tsx` somente para corrigir a sequência visual confirmada na Task 2
- Delete: `src/components/funnel-analysis/FunnelSourceTable.tsx` somente se a Task 2 provar ausência de consumidores

**Interfaces:**
- Consumes: contrato da Task 3 e dados/props existentes; não altera hooks, tipos de dados ou helpers.
- Produces: composição final com vendas em `MotionItem` exclusivo e `div`/wrapper `w-full`; todos os componentes existentes continuam recebendo as mesmas props.

- [ ] **Step 1: Remover apenas o import e a renderização de `FunnelSourceTable`**

Remover também `blockHelp.sources` se ficar órfão. Não remover o componente físico até concluir a verificação de consumidores.

- [ ] **Step 2: Remover apenas o import e a renderização de `FunnelAudienceProfile` desta página**

Preservar `FunnelAudienceProfile.tsx`, seus exports e seus consumidores em outras páginas/testes.

- [ ] **Step 3: Mover `FunnelSalesAttribution` para o `MotionItem` imediatamente após `FunnelLeadsEvolution`**

Usar um wrapper estrutural de largura total (`w-full` ou equivalente autoritativo), sem a grade de duas colunas que atualmente compartilha espaço com o heatmap. Manter exatamente `sales={periodFunnelSales}`, `deals={operationalPeriodFunnelDeals}` e `insights={[...scopedInsights, ...hierarchyRows]}`.

- [ ] **Step 4: Colocar o heatmap depois do bloco de vendas e preservar sua largura responsiva**

Manter `FunnelConversionHeatmap` uma única vez; a composição restante pode usar duas colunas apenas onde os blocos compatíveis continuarem lado a lado.

- [ ] **Step 5: Atualizar a numeração visual contínua**

Aplicar os números resultantes da ordem efetiva, sem criar numeração para blocos sem título numerado. Com a sequência atual e a ordem exigida pelo design, conferir especialmente `FunnelLostReasons`, `FunnelStateMap`, `FunnelConversionHeatmap` e `FunnelSalesAttribution`; não alterar copy ou regra de negócio além do número necessário.

- [ ] **Step 6: Remover somente referências órfãs e revisar o diff**

Run: `git diff --check && git diff --stat && git diff -- src/pages/FunnelAnalysis.tsx src/components/funnel-analysis src/lib`

Expected: diff pequeno, limitado à composição/numeração/testes; nenhum hook, consulta, atribuição, migration ou dependência alterado.

---

### Task 5: Verificar consumidores e contratos após a alteração

**Files:**
- Read/Search: `src/**/*.tsx`, `src/**/*.ts`
- Test: `src/lib/funnelRemovedItem5Contract.test.ts`, `src/lib/funnelRemovedItem11Contract.test.ts`, `src/lib/funnelAlignedHeightContract.test.ts`, contratos de atribuição e heatmap

**Interfaces:**
- Consumes: implementação da Task 4.
- Produces: confirmação de que remoções são locais à aba e que os contratos compartilhados permanecem válidos.

- [ ] **Step 1: Repetir a busca global por símbolos removidos e por órfãos**

Run: `rg -n "FunnelSourceTable|FunnelAudienceProfile|Origem dos leads que mais vendem|Perfil do público e entrega|FunnelSalesAttribution|FunnelConversionHeatmap" src --glob '*.{ts,tsx}'`

Expected: os dois primeiros símbolos não aparecem em `FunnelAnalysis.tsx`; `FunnelAudienceProfile` continua aparecendo somente onde ainda é consumidor legítimo; vendas e heatmap aparecem uma vez na composição da página.

- [ ] **Step 2: Executar os contratos focados**

Run: `npm test -- --run src/lib/funnelRemovedItem5Contract.test.ts src/lib/funnelRemovedItem11Contract.test.ts src/lib/funnelAlignedHeightContract.test.ts src/lib/funnelRdLeadDataContract.test.ts src/lib/funnelMediaSalesTableContract.test.ts src/lib/funnelAttributionReasonContract.test.ts`

Expected: PASS.

- [ ] **Step 3: Executar os testes específicos de `FunnelAudienceProfile`**

Run: `npm test -- --run src/components/funnel-analysis/FunnelAudienceProfile.test.ts src/lib/funnelAudienceProfileNoUnavailableStateContract.test.ts`

Expected: PASS, demonstrando que o componente compartilhado não foi removido ou quebrado.

---

### Task 6: Rodar a verificação local completa

**Files:**
- Test: suíte do repositório e artefatos de build gerados localmente, sem adicionar artefatos ao Git

**Interfaces:**
- Consumes: diff validado na Task 5.
- Produces: evidência de TypeScript/build, testes, lint e detector de loop.

- [ ] **Step 1: Rodar a suíte completa**

Run: `npm test`

Expected: PASS; falhas preexistentes devem ser separadas por teste e não mascaradas.

- [ ] **Step 2: Rodar lint e build**

Run: `npm run lint && npm run build`

Expected: ambos PASS, com `dist` tratado como artefato local e não commitado.

- [ ] **Step 3: Rodar o detector obrigatório**

Run: `npm run loop-engineering:detect`

Expected: PASS sem encontrar regressão de loop/engenharia.

- [ ] **Step 4: Confirmar o diff final e ausência de segredos**

Run: `git diff --check && git status --short`

Expected: somente arquivos intencionais; nenhum `.env`, token, senha, build ou credencial incluído.

---

### Task 7: Validar Cloudflare e navegador após a alteração

**Files:**
- Read-only verification: deployment de Cloudflare Pages, domínio principal e rota autenticada
- No source file changes

**Interfaces:**
- Consumes: resultados locais da Task 6 e commit/hash publicado pelo executor autorizado.
- Produces: evidência pós-alteração de deployment, assets e comportamento da interface, ou pendências explicitamente não verificadas.

- [ ] **Step 1: Publicar somente com autorização do executor**

Criar commit e enviar ao GitHub/publicar no Cloudflare apenas no fluxo de execução aprovado; este plano não autoriza credenciais, publicação ou ação irreversível.

Expected: se autorizado, commit remoto e deployment associados ao hash esperado; se não autorizado, marcar publicação como pendente.

- [ ] **Step 2: Repetir a conferência do deployment**

Confirmar URL de produção, hash/commit de origem e que o HTML/chunks servidos correspondem à versão publicada, não a uma versão anterior.

Expected: origem dos assets corresponde ao commit esperado; caso contrário, não declarar produção validada.

- [ ] **Step 3: Abrir a rota autenticada somente após as verificações anteriores**

Na rota da Análise de Funis, após cada reload/navegação, conferir console e interface: ausência dos dois blocos, vendas imediatamente após evolução, largura total em desktop, legibilidade em viewport menor, heatmap presente uma vez e filtros/dados visíveis.

Expected: nenhum erro novo no console e comportamento visual conforme os critérios do design; login, domínio e qualquer ação externa dependente de credencial ficam registrados como autorizados ou não verificados.

- [ ] **Step 4: Encerrar com evidência separada**

Relatar quatro seções: **evidência** (comandos, hashes e observações), **ação concluída** (arquivos e validações realizadas), **pendências** (credenciais/publicação/testes bloqueados) e **estado não verificado** (qualquer ambiente ou rota que não pôde ser confirmado).

---

## Paralelização e controle de escrita

As dez frentes da Task 2 são paralelas e read-only. Elas não recebem autorização para `Edit`, `Write`, `git commit`, `git push`, `wrangler pages deploy`, alterações de dependências ou mudanças no Cloudflare. O integrador espera os dez pareceres, escolhe um único plano de diff e executa sequencialmente as Tasks 3–6 no working tree da branch atual; qualquer teste novo ou ajuste em componente deve ser escrito pelo mesmo integrador, em commits lógicos e sem dois agentes editando o mesmo arquivo. A Task 7 só ocorre depois da validação local e requer credenciais/autorização externa separada.

## Handoff

O executor deve ler este plano e a especificação antes de iniciar. A implementação futura deve usar `superpowers:subagent-driven-development` ou `superpowers:executing-plans`; este documento não executa código, não edita a aplicação e não cria commit.
