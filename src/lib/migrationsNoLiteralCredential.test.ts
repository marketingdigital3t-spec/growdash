import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// GRO-MIGRATIONS-001 / GRO-SEG-003
//
// A migration 20260525123917 gravava `crypt('admin', gen_salt('bf'))` — uma
// senha literal em arquivo versionado. O repositório é público, então a
// credencial ficava recuperável por qualquer leitor.
//
// Nenhuma migration pode gravar senha conhecida. Quando a conta precisa
// existir, o hash tem de ser gerado em runtime pelo próprio banco.

const migrationsDir = fileURLToPath(new URL("../../supabase/migrations/", import.meta.url));
const migrationFiles = readdirSync(migrationsDir)
  .filter((name) => name.endsWith(".sql"))
  .sort();

const readMigration = (name: string) => readFileSync(`${migrationsDir}/${name}`, "utf8");

describe("GRO-MIGRATIONS-001 — nenhuma migration versiona credencial literal", () => {
  it("o diretório de migrations contém arquivos para auditar", () => {
    expect(migrationFiles.length).toBeGreaterThan(100);
  });

  it.each(migrationFiles)("%s não grava senha em hash de auth.users", (name) => {
    const source = readMigration(name);
    // Qualquer chamada a crypt() com um literal de senha é uma credencial
    // em texto. A forma aceita é a geração aleatória em runtime:
    // extensions.crypt(encode(extensions.gen_random_bytes(32), 'hex'), ...).
    const literalHash = source.match(/crypt\(\s*'[^']*'\s*,/);
    expect(literalHash, `migration ${name} grava hash a partir de literal`).toBeNull();
  });

  it.each(migrationFiles)("%s não contém senha de conta administrativa em texto", (name) => {
    const source = readMigration(name);
    expect(source).not.toMatch(/crypt\(\s*'admin'/i);
  });

  it("a migration do bootstrap administrativo usa hash aleatório em runtime", () => {
    const source = readMigration("20260525123917_ccf84054-d8fe-4567-8b0f-3d486ad8ad2e.sql");
    expect(source).toContain("extensions.crypt");
    expect(source).toContain("encode(extensions.gen_random_bytes(32), 'hex')");
  });

  it("a rotação da conta administrativa continua no repositório", () => {
    // A rotação aplicada ao ambiente precisa continuar versionada: sem ela,
    // uma instalação nova não invalida a credencial anterior.
    const source = readMigration("20261104000001_rotate_default_admin_password.sql");
    expect(source).toContain("extensions.crypt");
    expect(source).toContain("gen_random_bytes");
  });
});
