import { describe, expect, it } from "vitest";
import { parseAvailableBalance } from "./metaBalanceAmount";

describe("parseAvailableBalance", () => {
  it.each([
    ["Saldo disponível: R$ 1.234,56", "BRL", 1234.56],
    ["Available balance: $1,234.56", "USD", 1234.56],
    ["Saldo disponível: EUR 1.234,56", "EUR", 1234.56],
  ])("interpreta %s usando o rótulo de saldo disponível", (display, currency, expected) => {
    expect(parseAvailableBalance(display, currency)).toBe(expected);
  });

  it("preserva ausência, valor devido e entradas inválidas como indisponíveis", () => {
    expect(parseAvailableBalance(undefined, "BRL")).toBeNull();
    expect(parseAvailableBalance("R$ 1.234,56", "BRL")).toBeNull();
    expect(parseAvailableBalance("Amount due: R$ 1.234,56", "BRL")).toBeNull();
    expect(parseAvailableBalance("Available balance: not informed", "USD")).toBeNull();
    expect(parseAvailableBalance("Available balance: amount due 999.99", "USD")).toBeNull();
  });
});
