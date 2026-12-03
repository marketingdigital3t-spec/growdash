# Design: reorganização da aba Análises de Funis

## Intenção

Simplificar a aba **Análises de Funis** removendo duas análises que não devem mais aparecer e dar prioridade visual ao bloco de vendas atribuídas por campanha. O objetivo é melhorar a leitura operacional sem alterar a origem, o cálculo ou a interpretação dos dados existentes.

## Objetivos

- Remover o bloco **Origem dos leads que mais vendem** (`FunnelSourceTable`, atualmente identificado como item 5).
- Remover o bloco **Perfil do público e entrega** (`FunnelAudienceProfile`).
- Colocar **Vendas e oportunidades por campanha** (`FunnelSalesAttribution`) imediatamente após **Evolução do funil**.
- Fazer o bloco de vendas ocupar toda a largura disponível, da esquerda à direita.
- Reorganizar os blocos restantes em uma sequência contínua e renumerá-los sem lacunas.
- Remover imports, textos de ajuda e referências que se tornarem órfãos.
- Preservar a responsividade existente e evitar alterar a lógica de dados, atribuição RD/Meta, UTMs ou cálculos já corrigidos.

## Não objetivos

- Não modificar `FunnelSalesAttribution`, `FunnelMediaSalesTable` ou os helpers de atribuição para mudar regras de negócio.
- Não alterar consultas, contratos de dados, migrations, integrações RD Station/Meta ou persistência.
- Não criar novos componentes visuais ou dependências.
- Não refazer a aba inteira nem introduzir uma auditoria de infraestrutura.

## Critérios de sucesso

1. Nenhum texto, import ou renderização de `FunnelSourceTable` permanece em `FunnelAnalysis.tsx`.
2. Nenhum texto, import ou renderização de `FunnelAudienceProfile` permanece em `FunnelAnalysis.tsx`.
3. `FunnelSalesAttribution` aparece em um `MotionItem` próprio, depois de `FunnelLeadsEvolution`, sem compartilhar a grade horizontal com outro bloco.
4. O container de vendas usa largura total (`w-full` ou equivalente estrutural) em desktop e continua utilizável em telas menores.
5. Os blocos que permanecem seguem ordem contínua, sem rótulos numéricos 5/10 antigos ou lacunas.
6. O mapa de calor e os demais blocos continuam renderizados uma única vez, em uma composição legível.
7. TypeScript, testes, lint, build e `npm run loop-engineering:detect` passam.
8. Não há regressão de dados: a alteração é de composição/layout e os testes existentes de atribuição continuam passando.

## Abordagens consideradas

### 1. Reorganização mínima (escolhida)

Alterar somente a composição em `src/pages/FunnelAnalysis.tsx`: remover os dois `MotionItem`s, limpar referências órfãs e criar uma linha própria para `FunnelSalesAttribution`. Os blocos restantes são reordenados com o menor diff possível.

**Por que foi escolhida:** atende diretamente ao pedido, reduz risco de regressão e preserva componentes e contratos já validados.

### 2. Reorganização por prioridade gerencial

Reordenar toda a aba segundo um fluxo de decisão (KPIs, aquisição, conversão, vendas e diagnóstico), além das remoções.

**Trade-off:** poderia melhorar a narrativa, mas amplia a mudança visual sem necessidade para este pedido.

### 3. Redesign responsivo completo

Redefinir todas as grades para desktop, tablet e mobile, com larguras específicas por componente.

**Trade-off:** maior consistência potencial, porém aumenta a superfície de regressão e não é necessário para alcançar o resultado solicitado.

## Decisões de layout

A ordem da área afetada será:

1. Evolução do funil.
2. Vendas e oportunidades por campanha — largura total.
3. Blocos de diagnóstico remanescentes, em composição de duas colunas quando houver dois blocos compatíveis.
4. Mapa de calor de conversão em largura apropriada após o bloco de vendas.

A ordem exata dos blocos anteriores e posteriores não será alterada além do necessário para eliminar os blocos removidos e manter a sequência contínua. O builder deve atualizar comentários, títulos visuais e qualquer enumeração que esteja no código para refletir os novos números, sem introduzir numeração artificial onde ela não existir.

## Arquivos esperados

- `src/pages/FunnelAnalysis.tsx`: composição, ordem, imports e `blockHelp`.
- `src/components/funnel-analysis/FunnelSourceTable.tsx` e `FunnelAudienceProfile.tsx`: somente se a busca confirmar que ficaram sem consumidores; não apagar arquivos sem verificar testes/imports.
- Testes de contrato relacionados à composição, se existirem e se a alteração exigir atualização.

## Validação obrigatória

Seguir `AGENTS.md`: verificar árvore/diff e testes locais; consultar remoto e divergência com `origin/main`; confirmar deployment/commit no Cloudflare antes de declarar produção; depois validar a rota no navegador autenticado. Se alguma verificação externa estiver bloqueada, registrar como não verificada em vez de afirmar sucesso.

## O que fica para o builder

Implementar o menor diff que cumpra este design, verificar consumidores e imports antes de remover qualquer arquivo, atualizar testes somente quando o contrato de composição realmente mudar e apresentar evidência separada de ação concluída, pendências e estado não verificado.
