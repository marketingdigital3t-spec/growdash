import { readFileSync } from "node:fs";

const workflowPath = ".github/workflows/loop-engineering.yml";

describe("loop engineering schedule contract", () => {
  it("runs the scheduled loop every two hours", () => {
    const workflow = readFileSync(workflowPath, "utf8");

    expect(workflow).toContain('cron: "17 */2 * * *"');
    expect(workflow).not.toContain('cron: "17 */3 * * *"');
  });
});
