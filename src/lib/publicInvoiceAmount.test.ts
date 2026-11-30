import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { parsePublicInvoiceAmount } from "./publicInvoiceAmount";

const formSource = readFileSync(new URL("../pages/PublicInvoiceForm.tsx", import.meta.url), "utf8");

describe("PublicInvoiceForm amount parsing", () => {
  it("uses the locale-aware parser instead of deleting decimal points", () => {
    expect(formSource).toContain('import { parsePublicInvoiceAmount } from "@/lib/publicInvoiceAmount";');
    expect(formSource).toContain("const amount = parsePublicInvoiceAmount(form.amount);");
    expect(parsePublicInvoiceAmount("2400.00")).toBe(2400);
    expect(parsePublicInvoiceAmount("0,29")).toBe(0.29);
  });

  it.each([
    ["R$ 1.234,56", 1234.56],
    ["$1,234.56", 1234.56],
    ["2400.00", 2400],
    ["R$ 2400,00", 2400],
  ])("accepts %s as %s", (value, expected) => {
    expect(parsePublicInvoiceAmount(value)).toBe(expected);
  });

  it.each([
    "1.234",
    "1,234",
    "1.234,567",
    "1,23.456",
    "R$ 12.34,56",
    "não informado",
    "",
  ])("rejects ambiguous or unavailable value %s", (value) => {
    expect(parsePublicInvoiceAmount(value)).toBeNull();
  });
});
