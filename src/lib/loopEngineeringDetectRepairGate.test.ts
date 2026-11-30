import { readFileSync } from "node:fs";

describe("GRO-LOOP-005 — auto-repair report gate", () => {
  it("requires a validated eligible detect report before attempting repairs", () => {
    const workflow = readFileSync(".github/workflows/loop-engineering.yml", "utf8");
    const detection = workflow.match(/- name: Run loop engineering detection[\s\S]*?(?=\n {6}- name:|$)/)?.[0] ?? "";
    const validation = workflow.match(/- name: Validate detection report for automatic repair[\s\S]*?(?=\n {6}- name:|$)/)?.[0] ?? "";
    const repair = workflow.match(/- name: Attempt deterministic repairs[\s\S]*?(?=\n {6}- name:|$)/)?.[0] ?? "";

    expect(detection).toContain("id: loop");
    expect(detection).toContain("continue-on-error: true");
    expect(validation).toContain("id: detect_report");
    expect(validation).toContain("reports/loop-engineering.json");
    expect(validation).toContain("createAutomaticRemediationPlan");
    expect(validation).toContain("GITHUB_OUTPUT");
    expect(repair).toContain("steps.loop.outcome == 'failure'");
    expect(repair).toContain("steps.detect_report.outputs.eligible == 'true'");
  });
});
