export type FinancialDataCategory =
  | "missing_financial_data"
  | "zero_financial_data"
  | "negative_financial_data"
  | "present";

type FinancialAmount = number | string | null | undefined;

function parseFinancialAmount(value: FinancialAmount): number | null {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) return null;
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function classifyFinancialData(grossRevenue: FinancialAmount, netRevenue: FinancialAmount): FinancialDataCategory {
  const gross = parseFinancialAmount(grossRevenue);
  const net = parseFinancialAmount(netRevenue);
  if (gross === null || net === null) return "missing_financial_data";
  if (gross < 0 || net < 0) return "negative_financial_data";
  if (gross === 0 && net === 0) return "zero_financial_data";
  return "present";
}

export function isFinancialIntegrityGap(category: FinancialDataCategory): boolean {
  return category === "missing_financial_data" || category === "negative_financial_data";
}
