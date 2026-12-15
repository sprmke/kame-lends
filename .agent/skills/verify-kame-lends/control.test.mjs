import { execFileSync, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseArgs } from "./control.mjs";

const CONTROL = fileURLToPath(new URL("./control.mjs", import.meta.url));

describe("verify-kame-lends control parseArgs", () => {
  it("treats no command and --help as help", () => {
    expect(parseArgs([]).command).toBe("help");
    expect(parseArgs(["--help"]).command).toBe("help");
  });

  it("parses drive commands with their arguments", () => {
    expect(parseArgs(["click", "button", "New Loan"])).toEqual({
      command: "click",
      args: ["button", "New Loan"],
      flags: {},
    });
    expect(parseArgs(["fill", "Search loans", "E2E"]).args).toEqual([
      "Search loans",
      "E2E",
    ]);
  });

  it("parses screenshot widths and --full", () => {
    expect(parseArgs(["screenshot"]).flags).toEqual({ width: 1280 });
    expect(
      parseArgs(["screenshot", "out.png", "--width", "375", "--full"]),
    ).toEqual({
      command: "screenshot",
      args: ["out.png"],
      flags: { width: 375, full: true },
    });
    expect(parseArgs(["screenshot", "--width=768"]).flags.width).toBe(768);
    expect(() => parseArgs(["screenshot", "--width", "1024"])).toThrow(
      /375, 768 or 1280/,
    );
  });

  it("rejects unknown commands, flags and wrong argument counts", () => {
    expect(() => parseArgs(["deploy"])).toThrow(/unknown command/);
    expect(() => parseArgs(["open", "/loans", "--full"])).toThrow(
      /does not take --full/,
    );
    expect(() => parseArgs(["click", "button"])).toThrow(/takes 2 argument/);
    expect(() => parseArgs(["up", "extra"])).toThrow(/takes 0 argument/);
  });

  it("keeps open on paths and login on the local test user", () => {
    expect(() => parseArgs(["open", "https://example.com"])).toThrow(
      /path on this origin/,
    );
    expect(() => parseArgs(["open", "//example.com/x"])).toThrow(
      /path on this origin/,
    );
    expect(parseArgs(["open", "/loans?view=cards"]).args).toEqual([
      "/loans?view=cards",
    ]);
    expect(parseArgs(["login", "e2e"]).args).toEqual(["e2e"]);
    expect(() => parseArgs(["login", "someone@example.com"])).toThrow(
      /not a local test user/,
    );
  });
});

describe("verify-kame-lends control CLI", () => {
  it("prints help and exits 0", () => {
    const help = execFileSync(process.execPath, [CONTROL, "--help"], {
      encoding: "utf8",
    });
    expect(help).toContain(
      "Usage: node .agent/skills/verify-kame-lends/control.mjs",
    );
  });

  it("prints a JSON error and exits 1 on a bad command", () => {
    const run = spawnSync(process.execPath, [CONTROL, "deploy"], {
      encoding: "utf8",
    });
    expect(run.status).toBe(1);
    expect(JSON.parse(run.stdout)).toMatchObject({
      ok: false,
      error: 'unknown command "deploy"',
    });
  });
});
