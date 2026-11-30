import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const repositoryRoot = resolve(import.meta.dirname, "../..");

function assignmentsIn(filePath: string): string[] {
  return readFileSync(resolve(repositoryRoot, filePath), "utf8")
    .split("\n")
    .map((line) =>
      line.match(/^\s*(?:export\s+)?[A-Za-z_][A-Za-z0-9_]*\s*=\s*(.*)$/)?.[1],
    )
    .filter((value): value is string => value !== undefined)
    .map((value) => value.trim());
}

describe("environment example safety", () => {
  it("keeps assignments empty in every environment template", () => {
    for (const filePath of [".env.example", "deploy/.env.example"]) {
      const assignments = assignmentsIn(filePath);

      expect(assignments, `${filePath} should declare at least one variable`).not.toHaveLength(0);
      expect(assignments, `${filePath} must not contain example values`).toEqual(
        assignments.map(() => ""),
      );
    }
  });
});
