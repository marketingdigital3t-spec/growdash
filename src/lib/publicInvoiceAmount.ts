import { parseLocaleAmount } from "./financialAmount.ts";

/** Parse invoice amounts without silently choosing a locale for ambiguous grouping. */
export function validatePublicInvoiceAmount(value: number | null): boolean {
  return (
    value !== null &&
    Number.isFinite(value) &&
    value > 0 &&
    value <= 999_999_999_999.99 &&
    Math.abs(value * 100 - Math.round(value * 100)) <=
      Number.EPSILON * Math.max(1, Math.abs(value * 100))
  );
}

export function parsePublicInvoiceAmount(value: string): number | null {
  const input = value.trim();
  if (!input) return null;

  const hasBrazilianCurrency = /R\$|\bBRL\b/i.test(input);
  const hasUsCurrency = /\$|\bUSD\b/i.test(input) && !hasBrazilianCurrency;
  const numeric = input.replace(/[^0-9,.-]/g, "");
  const unsigned = numeric.replace(/^[+-]/, "");
  const commaCount = (unsigned.match(/,/g) || []).length;
  const dotCount = (unsigned.match(/\./g) || []).length;

  if (!/[0-9]/.test(unsigned) || commaCount > 1 && dotCount === 0 || dotCount > 1 && commaCount === 0) {
    return null;
  }

  if (commaCount > 0 && dotCount > 0) {
    const decimalSeparator = unsigned.lastIndexOf(",") > unsigned.lastIndexOf(".") ? "," : ".";
    const groupingSeparator = decimalSeparator === "," ? "." : ",";
    const [whole, fraction = ""] = unsigned.split(decimalSeparator);
    const groupedWhole = whole.split(groupingSeparator);
    const validGrouping =
      groupedWhole.length === 1
        ? /^\d+$/.test(whole)
        : /^\d{1,3}$/.test(groupedWhole[0]) && groupedWhole.slice(1).every((part) => /^\d{3}$/.test(part));
    if (!validGrouping || !/^\d{2}$/.test(fraction)) return null;
  } else if (commaCount + dotCount === 1) {
    const separator = commaCount === 1 ? "," : ".";
    const [whole, fraction = ""] = unsigned.split(separator);
    if (!fraction || fraction.length !== 2 || !/^\d+$/.test(whole)) return null;
  } else if (commaCount === 0 && dotCount === 0 && !hasBrazilianCurrency && !hasUsCurrency) {
    // Plain integers are locale-independent.
  }

  const parsed = parseLocaleAmount(input);
  return parsed !== null && parsed >= 0 && Number.isFinite(parsed) ? parsed : null;
}
