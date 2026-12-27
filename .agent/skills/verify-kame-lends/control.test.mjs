import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { owned, parseArgs, readState, unusedPath } from "./control.mjs";

const CONTROL = fileURLToPath(new URL("./control.mjs", import.meta.url));
const run = (...argv) =>
  spawnSync(process.execPath, [CONTROL, ...argv], { encoding: "utf8" });

describe("verify-kame-lends control parseArgs", () => {
  it("parses commands, arguments and flags", () => {
    expect(parseArgs([]).command).toBe("help");
    expect(parseArgs(["--help"]).command).toBe("help");
    expect(parseArgs(["click", "button", "New Loan"])).toEqual({
      command: "click",
      args: ["button", "New Loan"],
      flags: {},
    });
    const shot = parseArgs(["screenshot", "a.png", "--width", "375", "--full"]);
    expect(shot.flags).toEqual({ width: 375, full: true });
    expect(parseArgs(["screenshot", "--width=768"]).flags).toEqual({
      width: 768,
    });
    expect(parseArgs(["open", "/loans?view=cards"]).args).toEqual([
      "/loans?view=cards",
    ]);
    expect(parseArgs(["login", "e2e"]).args).toEqual(["e2e"]);
  });

  it.each([
    [["deploy"], /unknown command/],
    [["open", "/loans", "--full"], /does not take --full/],
    [["click", "button"], /takes 2 argument/],
    [["up", "extra"], /takes 0 argument/],
    [["open", "https://example.com"], /path on this origin/],
    [["open", "//example.com/x"], /path on this origin/],
    [["login", "someone@example.com"], /not a local test user/],
    [["screenshot", "--width", "1024"], /375, 768 or 1280/],
    [["screenshot", "--width"], /375, 768 or 1280/],
    [["screenshot", "notes.md"], /\.png/],
    [["toString"], /unknown command/],
    [["login", "toString"], /not a local test user/],
    [["screenshot", "--toString=x"], /does not take --toString/],
  ])("rejects %j", (argv, error) => {
    expect(() => parseArgs(argv)).toThrow(error);
  });
});

describe("verify-kame-lends control CLI", () => {
  it("exits 0 on --help and 1 with a JSON error on a bad command", () => {
    const help = run("--help");
    expect(help.status).toBe(0);
    expect(help.stdout).toContain(
      "Usage: node .agent/skills/verify-kame-lends",
    );
    const bad = run("deploy");
    expect(bad.status).toBe(1);
    expect(JSON.parse(bad.stdout)).toMatchObject({ ok: false });
  });

  it("delivers a large JSON record through a pipe before exiting (async stdout pipes, as on macOS)", () => {
    const script = `import { exitAfterFlush } from ${JSON.stringify(CONTROL)};
      process.stdout.write("x".repeat(300000));
      exitAfterFlush(0);`;
    const child = spawnSync(
      process.execPath,
      ["--input-type=module", "-e", script],
      { encoding: "utf8", maxBuffer: 1e6 },
    );
    expect(child.status).toBe(0);
    expect(child.stdout.length).toBe(300000);
  });

  it("never owns a process recorded without a start time", () => {
    const pid = spawnSync(process.execPath, ["-e", "0"]).pid;
    expect(owned({ pid, start: "" })).toBe(false);
    expect(owned(undefined)).toBe(false);
  });

  it("names the state file and how to recover when it is corrupt", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-state-"));
    const file = path.join(dir, "state.json");
    fs.writeFileSync(file, "{ not json");
    let error;
    try {
      readState(file);
    } catch (e) {
      error = e;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    expect(error?.message).toContain(file);
    expect(error?.hint).toMatch(/delete it/);
  });

  it("numbers a default screenshot name instead of overwriting one", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-shot-"));
    const first = unusedPath(dir, "loans-1280");
    fs.writeFileSync(first, "");
    const second = unusedPath(dir, "loans-1280");
    fs.writeFileSync(second, "");
    const third = unusedPath(dir, "loans-1280");
    fs.rmSync(dir, { recursive: true, force: true });
    expect(path.basename(first)).toBe("loans-1280.png");
    expect(path.basename(second)).toBe("loans-1280-2.png");
    expect(path.basename(third)).toBe("loans-1280-3.png");
  });
});
