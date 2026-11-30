import { parseLocaleAmount } from "./financialAmount.ts";

const MAX_AMOUNT = 10_000_000;

/** Parses a non-negative monetary amount with at most two decimal places. */
export function parseInvoiceAmount(value: unknown): number | null {
  if (value === null || value === undefined || String(value).trim() === "") return null;
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 && value <= MAX_AMOUNT && Number.isInteger(value * 100)
      ? value
      : null;
  }

  const raw = String(value).trim().replace(/[^0-9,.-]/g, "");
  if (!raw || raw.includes("-") || raw.includes("+")) return null;
  const comma = raw.lastIndexOf(",");
  const dots = (raw.match(/\./g) || []).length;
  const dot = raw.lastIndexOf(".");
  const decimalIndex = Math.max(comma, dot);
  const fractionalDigits = decimalIndex >= 0 && (comma >= 0 && dot >= 0 || comma >= 0 || dots === 1 && raw.length - dot - 1 !== 3)
    ? raw.length - decimalIndex - 1
    : dots > 1
      ? raw.length - dot - 1
      : 0;
  if (fractionalDigits > 2) return null;

  const parsed = parseLocaleAmount(raw);
  return parsed !== null && parsed >= 0 && parsed <= MAX_AMOUNT && Number.isInteger(parsed * 100)
    ? parsed
    : null;
}
