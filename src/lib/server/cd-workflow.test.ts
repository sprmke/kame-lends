import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(".github/workflows/cd.yml", "utf8");

describe("CD workflow", () => {
  it("queues runs per ref without cancelling the run in progress", () => {
    expect(workflow).toContain(
      "\nconcurrency:\n  group: cd-${{ github.ref }}\n  cancel-in-progress: false\n",
    );
  });

  it.each(["migrate", "deploy"])(
    "runs %s only when the ref is exactly main",
    (job) => {
      const block = workflow.split(`\n  ${job}:\n`)[1]?.split(/\n {2}\S/)[0];
      expect(block).toMatch(/needs: \[[^\]]*\bref-gate\b/);
      expect(block).toContain("if: needs.ref-gate.outputs.exact == 'true'");
    },
  );
});
