import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// GRO-SEG-001 / GRO-EDGE-002
//
// A chave de service role é a credencial de maior privilégio da plataforma:
// ela ignora RLS por completo. Ela não pode dobrar como credencial de
// chamada, porque todo chamador interno passaria a carregar a chave mestra e
// qualquer log, proxy ou trace que capture o header entregaria acesso
// administrativo total ao banco.
//
// A barreira correta é o segredo escopado de cron, o mesmo que
// `workflow-scheduler`, `agent-office-orchestrator` e
// `whatsapp-followup-sweep` já usam.

const reconcileSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/rd-reconcile-metrics/index.ts", import.meta.url)),
  "utf8",
);
const incrementalSource = readFileSync(
  fileURLToPath(new URL("../../supabase/functions/daily-incremental-sync/index.ts", import.meta.url)),
  "utf8",
);

describe("GRO-SEG-001 — rd-reconcile-metrics não usa service role como credencial de chamada", () => {
  it("não aceita a service role key na barreira de autorização", () => {
    // A barreira anterior era `secretsMatch(bearer, serviceKey)`, o que
    // transformava a chave mestra em credencial de invocação.
    expect(reconcileSource).not.toMatch(/secretsMatch\(\s*bearer\s*,\s*serviceKey\s*\)/);
    expect(reconcileSource).not.toMatch(/secretsMatch\(\s*bearer\s*,\s*SERVICE_ROLE(?:_KEY)?\s*\)/);
  });

  it("compara o segredo do cron em tempo constante", () => {
    expect(reconcileSource).toContain("secretsMatch");
    expect(reconcileSource).not.toMatch(/x-cron-secret"\)\s*===\s*/);
  });

  it("não envia a service role key na chamada interna ao rd-sync-deals", () => {
    // A chamada interna usava `Authorization: Bearer ${serviceKey}` e
    // `apikey: serviceKey`. Agora usa apenas o header x-cron-secret.
    const internalCall = reconcileSource.slice(
      reconcileSource.indexOf("functions/v1/rd-sync-deals"),
    );
    expect(internalCall).not.toContain("serviceKey");
    expect(internalCall).toContain("x-cron-secret");
  });

  it("mantém a service role apenas para o cliente administrativo interno", () => {
    // A chave continua sendo usada para construir o client admin — é o uso
    // legítimo. O que não pode é vazar como credencial de chamada.
    expect(reconcileSource).toContain("createClient(url, serviceKey)");
  });
});

describe("GRO-SEG-001 — o chamador envia o segredo escopado, não a chave mestra", () => {
  it("daily-incremental-sync envia o x-cron-secret nas chamadas internas", () => {
    expect(incrementalSource).toContain('"x-cron-secret"');
  });

  it("resolve o segredo escopado a partir do ledger privado", () => {
    // O ledger privado é a fonte de verdade do segredo de cron.
    expect(incrementalSource).toContain("daily_incremental_sync_config");
    expect(incrementalSource).toContain("resolveInternalCronSecret");
  });
});
