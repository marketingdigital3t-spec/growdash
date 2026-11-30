import { afterEach, describe, expect, it, vi } from "vitest";
import { rm } from "node:fs/promises";
import { runLoop } from "../../scripts/loop-engineering.mjs";

const output = "/tmp/growdash-loop-engineering-allowlist.json";

afterEach(async () => {
  await rm(output, { force: true });
  await rm(`${output}.md`, { force: true });
  await rm(`${output}.lock`, { recursive: true, force: true });
  await rm(output.replace(/\.json$/i, ".loop-test.json"), { force: true });
});

describe("loop engineering command allowlist", () => {
  it("blocks an unapproved detection command before invoking the runner", async () => {
    const runCommand = vi.fn(async () => ({
      exitCode: 0,
      signal: null,
      timedOut: false,
      stdout: "",
      stderr: "",
    }));

    const report = await runLoop({
      output,
      commands: ["node -e process.exit(0)"],
      runCommand,
    });

    expect(runCommand).not.toHaveBeenCalled();
    expect(report.status).toBe("blocked");
    expect(report.findings).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          category: "authorization",
          title: "Comando de detecção não permitido: node -e process.exit(0)",
        }),
      ]),
    );
  });
});
