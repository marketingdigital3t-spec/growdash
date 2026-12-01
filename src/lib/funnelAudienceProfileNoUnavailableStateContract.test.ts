import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { rdPeriodCountLabel } from "../components/funnel-analysis/FunnelAudienceProfile";

const componentPath = resolve(
  import.meta.dirname,
  "../components/funnel-analysis/FunnelAudienceProfile.tsx",
);

describe("FunnelAudienceProfile data availability contract", () => {
  it("never uses Indisponível as visible data text", () => {
    const source = readFileSync(componentPath, "utf8");

    expect(source).not.toContain('"Indisponível"');
    expect(source).not.toContain("'Indisponível'");
    expect(rdPeriodCountLabel(333, false, true)).toBe("Não há dados disponíveis ainda");
  });
});
