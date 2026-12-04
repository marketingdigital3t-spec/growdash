import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const leadSyncSource = readFileSync(
  resolve(process.cwd(), "supabase/functions/_shared/metaLeadRdSync.ts"),
  "utf8",
);
const migrationSource = readFileSync(
  resolve(process.cwd(), "supabase/migrations/20261204040000_fix_meta_leads_phone_lookup.sql"),
  "utf8",
);
const adAccountsSource = readFileSync(
  resolve(process.cwd(), "src/hooks/useAdAccounts.ts"),
  "utf8",
);

describe("contrato da busca de leads Meta por telefone", () => {
  it("a função de normalização remove tudo que não é dígito", () => {
    // A função anterior usava a regex '\\D' como texto literal: com
    // standard_conforming_strings ligado isso é a string "\D", não a classe
    // de não-dígitos. Resultado: 615 dos 840 leads (com máscara) nunca
    // casavam por telefone e o índice sobre a função era inútil.
    expect(migrationSource).toContain("'[^0-9]'");
    expect(migrationSource).not.toMatch(/regexp_replace\(coalesce\(_value, ''\), '\\\\D'/);
  });

  it("a busca por telefone usa índice em vez de varrer a tabela", () => {
    // A varredura de 2.000 linhas (com o jsonb `raw`) rodou 5.284 vezes em
    // 5 horas e saturou o pool de conexões do Postgres. Com o pool cheio, a
    // query `ad_accounts` do navegador levou 29 s, o app a abortou em 2,5 s,
    // a lista de contas veio vazia e todos os KPIs de mídia viraram zero.
    expect(leadSyncSource).toContain('admin.rpc("match_meta_leads_by_phone"');
    expect(leadSyncSource).toContain('admin.rpc("match_rd_deals_by_phone"');
    expect(leadSyncSource).not.toContain(".limit(2000)");
    expect(leadSyncSource).not.toContain(".not(\"phone\", \"is\", null)");
    expect(leadSyncSource).not.toContain(".not(\"contact_phone\", \"is\", null)");
  });

  it("a migration cria os índices que sustentam os dois RPCs", () => {
    expect(migrationSource).toContain("idx_meta_leads_phone_national_last8");
    expect(migrationSource).toContain("idx_rd_deals_phone_national_last8");
    expect(migrationSource).toContain("CREATE OR REPLACE FUNCTION public.match_meta_leads_by_phone");
    expect(migrationSource).toContain("CREATE OR REPLACE FUNCTION public.match_rd_deals_by_phone");
  });

  it("a coluna jsonb do lead não é carregada na reconciliação", () => {
    // Só o `raw` do negócio entra no patch de campos; o `raw` do lead nunca
    // foi consumido e multiplicava o custo da leitura.
    const selectLine = leadSyncSource
      .split("\n")
      .find((line) => line.includes('const select = "meta_lead_id'));
    expect(selectLine).toBeDefined();
    expect(selectLine).not.toContain(",raw");
  });

  it("o RPC devolve o mesmo contrato de campos que o reconciliador consome", () => {
    for (const field of [
      "meta_lead_id",
      "ad_account_id",
      "campaign_id",
      "adset_id",
      "ad_id",
      "form_id",
      "campaign_name",
      "adset_name",
      "ad_name",
      "form_name",
      "platform",
      "placement",
      "is_organic",
      "email",
      "phone",
      "full_name",
      "created_time",
    ]) {
      expect(migrationSource).toContain(`${field} `);
    }
  });

  it("a falha da consulta de contas nunca vira escopo vazio", () => {
    // Um timeout na lista de contas desliga as consultas de Insights e zera
    // investimento, leads e conversões, mesmo com o snapshot do dia no banco.
    // O último catálogo válido precisa ser a resposta.
    expect(adAccountsSource).toContain("if (cachedAccounts?.length) return cachedAccounts;");
  });
});
