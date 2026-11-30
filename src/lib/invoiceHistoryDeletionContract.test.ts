import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("../components/finance/InvoicePdfStudio.tsx", import.meta.url), "utf8");
const individualDeletion = source.slice(
  source.indexOf("async function deleteHistoryItem"),
  source.indexOf("function toggleHistoryItem"),
);

describe("InvoicePdfStudio history deletion atomicity", () => {
  it("deletes an individual record and its attachment through the transactional RPC", () => {
    expect(individualDeletion).toMatch(/rpc\("delete_financial_document_history"/);
    expect(individualDeletion).toMatch(/p_ids:\s*\[item\.id\]/);
    expect(individualDeletion).toMatch(/p_delete_all_invoices:\s*false/);
    expect(individualDeletion).not.toMatch(/\.from\("invoice-attachments"\)[\s\S]*?\.remove\(/);
    expect(individualDeletion).not.toMatch(/\.from\("financial_document_history"\)[\s\S]*?\.delete\(\)/);
  });
});
