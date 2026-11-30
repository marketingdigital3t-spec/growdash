import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const premiumCss = readFileSync(new URL("../styles/premium.css", import.meta.url), "utf8");
const indexCss = readFileSync(new URL("../index.css", import.meta.url), "utf8");

describe("contrato visual das fases", () => {
  it("deriva superficies oscuras de la paleta activa", () => {
    const darkSurfaces = premiumCss.match(/html\.dark\s*\{[^}]*\}/)?.[0] ?? "";
    expect(darkSurfaces).toContain("rgba(var(--palette-accent-rgb), 0.13)");
    expect(darkSurfaces).toContain("--accent-primary: var(--palette-accent-bright)");
    expect(darkSurfaces).toContain("--border-subtle: rgba(var(--palette-accent-rgb), 0.28)");
  });

  it("cards escuros usam o acento ativo em vez do azul fixo", () => {
    expect(indexCss).toContain("rgba(var(--palette-accent-rgb), 0.12)");
    expect(indexCss).not.toContain("inset 0 1px rgba(56,189,248,0.12)");
  });

  it("usa flash apenas nos blocos de Orbita e Galaxia", () => {
    const legacyFlash = premiumCss.match(/\/\* 14\. Neon Flash[\s\S]*?(?=\/\*[-]{10,})/)?.[0] ?? "";
    expect(legacyFlash).not.toContain("gd-neon-flash 7s");
    expect(legacyFlash).not.toContain("gd-highlight-action");
    expect(legacyFlash).not.toContain("brand-sidebar");
    expect(premiumCss).toContain("animation: phase-flash-orbita 3.2s");
    expect(premiumCss).toContain("animation: phase-flash-galaxia 1.6s");
  });

  it("reduced motion desliga pulso e flash de borda", () => {
    expect(premiumCss).toMatch(/prefers-reduced-motion:\s*reduce[\s\S]*?::after\s*\{[^}]*animation:\s*none\s*!important/);
  });
});
