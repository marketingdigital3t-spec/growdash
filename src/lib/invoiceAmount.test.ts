import { describe, expect, it } from "vitest";
import { parseInvoiceAmount } from "./invoiceAmount";

describe("parseInvoiceAmount", () => {
  it("interpreta valores BR/EUA e preserva centavos", () => {
    expect(parseInvoiceAmount("R$ 1.234,56")).toBe(1234.56);
    expect(parseInvoiceAmount("1,234.56")).toBe(1234.56);
  });

  it("retorna indisponível para ausência, sinal inválido, escala inválida ou limite excedido", () => {
    expect(parseInvoiceAmount("")).toBeNull();
    expect(parseInvoiceAmount("-10,00")).toBeNull();
    expect(parseInvoiceAmount("10,001")).toBeNull();
    expect(parseInvoiceAmount("100.000.000,01")).toBeNull();
  });
});
