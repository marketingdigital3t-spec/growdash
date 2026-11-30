import { parseLocaleAmount } from "./financialAmount.ts";

/** Parse only provider labels that explicitly identify an available balance. */
export function parseAvailableBalance(display: unknown, currency: unknown): number | null {
  if (typeof display !== "string") return null;
  const label = display.match(/saldo\s+dispon[ií]vel|available\s+balance/i);
  if (!label || label.index === undefined) return null;

  // Only parse the value immediately following the available-balance label;
  // never borrow a number from a later field such as amount due.
  const labeledValue = display.slice(label.index + label[0].length);
  const currencyCode = typeof currency === "string" ? currency.trim().toUpperCase() : "";
  const symbol = currencyCode === "BRL" ? "R\\$" : currencyCode === "USD" ? "\\$" : currencyCode === "EUR" ? "€" : "";
  const valuePattern = symbol
    ? new RegExp(`^\\s*:?\\s*(?:${symbol}\\s*|${currencyCode}\\s*)([0-9][0-9.,]*)`, "i")
    : new RegExp(`^\\s*:?\\s*(?:${currencyCode ? `${currencyCode}\\s*` : ""})([0-9][0-9.,]*)`, "i");
  const match = labeledValue.match(valuePattern);
  if (match) return parseLocaleAmount(match[1]);

  // Some provider locales omit both the ISO code and symbol. Permit only
  // punctuation/whitespace before the number, not words such as "amount due".
  const unlabeledCurrencyValue = labeledValue.match(/^\s*:?\s*[^\p{L}\p{N}-]*([0-9][0-9.,]*)/iu);
  return unlabeledCurrencyValue ? parseLocaleAmount(unlabeledCurrencyValue[1]) : null;
}
