import { describe, expect, it } from "vitest";
import { classifyFinancialData, isFinancialIntegrityGap } from "./rdFinancialGap";

describe("GRO-RD-006 — classificação financeira da reconciliação RD", () => {
  it.each([
    [null, 100],
    [100, null],
    [undefined, 100],
    ["", 100],
    ["not-a-number", 100],
    [100, "not-a-number"],
  ])("classifica %p/%p como dado financeiro ausente", (gross, net) => {
    expect(classifyFinancialData(gross as any, net as any)).toBe("missing_financial_data");
    expect(isFinancialIntegrityGap("missing_financial_data")).toBe(true);
  });

  it("separa zero legítimo, string numérica, valor negativo e valores finitos", () => {
    expect(classifyFinancialData(0, 0)).toBe("zero_financial_data");
    expect(isFinancialIntegrityGap("zero_financial_data")).toBe(false);
    expect(classifyFinancialData("10.50", "10.50")).toBe("present");
    expect(classifyFinancialData(Infinity, 10)).toBe("missing_financial_data");
    expect(classifyFinancialData(-1, 10)).toBe("negative_financial_data");
    expect(isFinancialIntegrityGap("negative_financial_data")).toBe(true);
  });
});
