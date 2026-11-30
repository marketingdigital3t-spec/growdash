import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { validatePublicInvoiceAmount } from "./publicInvoiceAmount";

const formSource = readFileSync(new URL("../pages/PublicInvoiceForm.tsx", import.meta.url), "utf8");
const migrationSource = readFileSync(
  new URL("../../supabase/migrations/20261130130000_harden_public_invoice_amount.sql", import.meta.url),
  "utf8",
);

describe("public invoice amount contract", () => {
  it.each([0, -0.01, -1, null, Number.NaN, 1.234, 1_000_000_000_000])(
    "rejects invalid amount %s before submission",
    (amount) => {
      expect(validatePublicInvoiceAmount(amount)).toBe(false);
    },
  );

  it.each([0.01, 1, 999_999_999_999.99])("accepts valid amount %s", (amount) => {
    expect(validatePublicInvoiceAmount(amount)).toBe(true);
  });

  it("rejects zero in the public client and RPC contract", () => {
    expect(formSource).toContain("!validatePublicInvoiceAmount(amount)");
    expect(formSource).toContain("amount <= 0");
    expect(migrationSource).toContain("p_amount = 'NaN'::numeric");
    expect(migrationSource).toContain("p_amount <= 0");
    expect(migrationSource).toContain("p_amount != round(p_amount, 2)");
    expect(migrationSource).toContain("999999999999.99");
  });
});
