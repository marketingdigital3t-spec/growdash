# Backlog de Achados de Frontend (Isolados do Escopo de Backend)

Conforme o briefing mestre, a camada de frontend NÃO faz parte da auditoria de backend.
Qualquer problema visual, de componente ou CSS encontrado durante o mapeamento
é registrado aqui com ID e evidência, sem aplicação de correção.

---

| ID | Componente / Rota | Problema Observado | Evidência | Severidade UI |
|---|---|---|---|---|
| GRO-FE-001 | Cloudflare Pages Git Provider | `npm install` customizado falha por conflito de overrides do npm 10.8.2 | Build log Cloudflare `npm error edgesOut` | MÉDIO (afeta build nativo do Pages, não o CI) |
| GRO-FE-002 | `src/styles/premium.css` + `src/pages/FrontendThemeLayoutContract.test.ts` | Contrato de teste desatualizado: o teste exige `--surface-card: linear-gradient(145deg, rgba(8, 15, 30, 0.85), rgba(4, 8, 18, 0.95))`, mas o CSS define `--surface-card: linear-gradient(145deg, rgba(var(--palette-accent-rgb), 0.13), rgba(4, 8, 18, 0.95))` (premium.css:270). O design evoluiu para gradiente baseado na paleta da fase; o snapshot não acompanhou. | `src/pages/FrontendThemeLayoutContract.test.ts:158` — falha `expected "--surface-card: linear-gradient(1…" to be present`; `src/styles/premium.css:270` — definição real | MÉDIO (bloqueia o gate `npm test` e o `loop-engineering:detect` fica `blocked`; é a única falha da suíte) |

**Nota sobre GRO-FE-002:** falha **pré-existente**, reproduzida sem nenhuma das correções de backend desta rodada (`git stash` das mudanças + execução do teste). Não foi causada pelas correções GRO-SEG-001, GRO-INTEGRACOES-002 ou GRO-MIGRATIONS-001. Correção sugerida: atualizar a asserção do teste para o gradiente baseado em `--palette-accent-rgb`, ou decidir com o time de design se o gradiente fixo era a intenção. Fora do escopo do prompt de backend.
