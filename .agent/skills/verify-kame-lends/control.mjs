#!/usr/bin/env node
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { stripVTControlCharacters } from "node:util";

const SELF = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(SELF), "../../..");
const DIR = path.join(ROOT, ".local/verify");
const STATE_FILE = path.join(DIR, "state.json");
const PROFILE = path.join(DIR, "chrome-profile");
const EVIDENCE = path.join(DIR, "evidence");
const LOG = path.join(DIR, "up.log");
const PORT_FILE = path.join(ROOT, ".local/vite-port");

export const LOCAL_DATABASE_URL =
  "postgresql://kame_lends:kame_lends@127.0.0.1:5433/kame_lends";
export const TEST_USERS = {
  e2e: "e2e@example.com",
  "e2e@example.com": "e2e@example.com",
};
export const WIDTHS = { 375: 812, 768: 1024, 1280: 900 };

const HELP = `verify-kame-lends: launch, drive and inspect this worktree's Kame Lends
on local seed data. Each command prints one JSON object; "ok": false exits 1
with "error" and "hint".

Usage: node .agent/skills/verify-kame-lends/control.mjs <command> [args]

  up                   ./dev.sh with the local DATABASE_URL: shared Postgres on
                       127.0.0.1:5433, migrations, seed, Vite on this worktree's port
  doctor               read-only: our process, port answers, loopback database
  login e2e            sign in with "Use local test account" (e2e@example.com)
  open <path>          go to a path on this worktree's origin, e.g. open /loans
  snapshot             accessibility tree: roles and names for click and fill
  click <role> <name>  e.g. click button "New Loan" (exact, else unique substring)
  fill <label> <text>  e.g. fill "Search loans by name or notes..." E2E
  press <keys>         e.g. press Escape
  screenshot [file]    PNG once the layout settles (default .local/verify/evidence)
                       --width 375|768|1280 (default 1280), --full for whole page
  down                 stop what this worktree's up started (by PID) and the
                       browser; leaves the shared Postgres and the evidence

Drive output lists "errors" (console, page errors, HTTP 5xx) seen meanwhile.
`;

const ARITY = {
  up: [0, 0],
  doctor: [0, 0],
  login: [1, 1],
  open: [1, 1],
  snapshot: [0, 0],
  click: [2, 2],
  fill: [2, 2],
  press: [1, 1],
  screenshot: [0, 1],
  down: [0, 0],
};
const FLAGS = { width: "value", full: "boolean" };

class CliError extends Error {
  constructor(message, hint) {
    super(message);
    this.hint = hint;
  }
}
const fail = (message, hint = "run control.mjs --help") => {
  throw new CliError(message, hint);
};

export function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (!command || ["--help", "-h", "help"].includes(command)) {
    return { command: "help", args: [], flags: {} };
  }
  if (!ARITY[command]) fail(`unknown command "${command}"`);
  const args = [];
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith("--")) {
      args.push(rest[i]);
      continue;
    }
    const [key, inline] = rest[i].slice(2).split(/=(.*)/s);
    if (command !== "screenshot" || !FLAGS[key]) {
      fail(`${command} does not take --${key}`);
    }
    flags[key] = FLAGS[key] === "boolean" ? true : (inline ?? rest[++i]);
  }
  const [min, max] = ARITY[command];
  if (args.length < min || args.length > max) {
    const want = min === max ? min : `${min} to ${max}`;
    fail(`${command} takes ${want} argument(s), got ${args.length}`);
  }
  if (command === "open" && !args[0].startsWith("/")) {
    fail(`open takes a path that starts with "/", got "${args[0]}"`);
  }
  if (command === "login" && !TEST_USERS[args[0]]) {
    fail(`"${args[0]}" is not a local test user`, "use: login e2e");
  }
  if (command === "screenshot") {
    flags.width = Number(flags.width ?? 1280);
    if (!WIDTHS[flags.width]) fail("--width must be 375, 768 or 1280");
  }
  return { command, args, flags };
}

function sh(cmd, args, opts = {}) {
  try {
    const stdio = ["ignore", "pipe", "ignore"];
    return execFileSync(cmd, args, { cwd: ROOT, stdio, ...opts })
      .toString()
      .trim();
  } catch {
    return "";
  }
}

const readState = () =>
  fs.existsSync(STATE_FILE) ? JSON.parse(fs.readFileSync(STATE_FILE)) : null;
const writeState = (state) =>
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
const listenerPid = (port) =>
  Number(
    sh("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]).split("\n")[0],
  ) || null;
const cwdOf = (pid) =>
  sh("lsof", ["-a", "-p", `${pid}`, "-d", "cwd", "-Fn"]).match(/^n(.*)$/m)?.[1];
const pgidOf = (pid) => Number(sh("ps", ["-o", "pgid=", "-p", `${pid}`]));
const inRoot = (dir) => dir === ROOT || dir?.startsWith(`${ROOT}${path.sep}`);
const head = () => sh("git", ["rev-parse", "--short=12", "HEAD"]);

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

function postgresUp() {
  return new Promise((resolve) => {
    const socket = net.connect({
      host: "127.0.0.1",
      port: 5433,
      timeout: 1000,
    });
    const finish = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.once("timeout", () => finish(false));
  });
}

async function probeSignin(origin) {
  try {
    const signal = AbortSignal.timeout(15_000);
    const res = await fetch(`${origin}/signin`, { redirect: "manual", signal });
    const localLogin = (await res.text()).includes("Use local test account");
    return { status: res.status, localLogin };
  } catch {
    return { status: 0, localLogin: false };
  }
}

async function waitFor(check, ms) {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  return null;
}

function launchEnv() {
  const gitDir = path.resolve(
    ROOT,
    sh("git", ["rev-parse", "--git-common-dir"]),
  );
  const env = {
    ...process.env,
    DATABASE_URL: LOCAL_DATABASE_URL,
    E2E_USER_EMAIL: TEST_USERS.e2e,
    COMPOSE_PROJECT_NAME: "kame-lends",
    ORCA_WORKTREE_PATH: ROOT,
    ORCA_ROOT_PATH: path.dirname(gitDir),
  };
  delete env.LOCAL_DEV_PORT;
  return env;
}

async function up() {
  const old = readState();
  if (old && alive(old.server.pid)) {
    if ((await probeSignin(old.origin)).status === 200) {
      return { ok: true, reused: true, ...old };
    }
    fail(
      `pid ${old.server.pid} from an earlier up is running but not answering`,
      "run down, then up",
    );
  }
  const env = launchEnv();
  const port = sh("bash", ["scripts/dev/ui-worktree.sh", "--print-port"], {
    env,
  });
  const squatter = listenerPid(port);
  if (squatter && inRoot(cwdOf(squatter))) {
    fail(
      `port ${port} already serves this worktree (pid ${squatter}), not started by up`,
      "stop that UI tab yourself: up never adopts a server whose database it did not set",
    );
  }
  const sharedDb = (await postgresUp()) ? "reused" : "started";
  fs.mkdirSync(DIR, { recursive: true });
  fs.rmSync(PORT_FILE, { force: true });
  const out = fs.openSync(LOG, "w");
  const child = spawn("bash", ["./dev.sh"], {
    cwd: ROOT,
    env,
    detached: true,
    stdio: ["ignore", out, out],
  });
  child.unref();
  const state = { server: { pid: child.pid }, browser: null, head: head() };
  writeState(state);

  const running = () =>
    alive(child.pid) || fail("./dev.sh exited", `read ${LOG}, then run down`);
  state.port = await waitFor(
    () =>
      running() &&
      fs.existsSync(PORT_FILE) &&
      Number(fs.readFileSync(PORT_FILE, "utf8")),
    300_000,
  );
  if (!state.port)
    fail("./dev.sh picked no port in 5 minutes", `read ${LOG}, then run down`);
  state.origin = `http://127.0.0.1:${state.port}`;
  writeState(state);
  const signin = await waitFor(async () => {
    running();
    const probe = await probeSignin(state.origin);
    return probe.status === 200 && probe;
  }, 120_000);
  if (!signin)
    fail(`${state.origin}/signin did not answer`, `read ${LOG}, then run down`);
  return {
    ok: true,
    ...state,
    sharedDb,
    localLogin: signin.localLogin,
    log: LOG,
  };
}

async function doctor() {
  const state = readState();
  if (!state?.origin) fail("nothing running for this worktree", "run up");
  const { pid } = state.server;
  const listener = listenerPid(state.port);
  const signin = await probeSignin(state.origin);
  const checks = [
    ["server process", alive(pid), `pid ${pid} started by up`],
    [
      "port owner",
      Boolean(listener) && pgidOf(listener) === pid,
      `${state.port}: listener ${listener ?? "none"}, process group ${pid}`,
    ],
    ["local postgres", await postgresUp(), "127.0.0.1:5433"],
    ["app answers", signin.status === 200, `GET /signin -> ${signin.status}`],
    [
      "loopback database",
      signin.localLogin,
      signin.localLogin
        ? "/signin offers Use local test account (vite dev + loopback DATABASE_URL)"
        : "/signin lacks Use local test account: DATABASE_URL is not loopback; run down",
    ],
  ].map(([name, ok, detail]) => ({ name, ok, detail }));
  const ok = checks.every((c) => c.ok);
  return { ok, origin: state.origin, head: head(), checks };
}

async function down() {
  const state = readState();
  if (!state)
    return { ok: true, stopped: [], note: "no state: nothing recorded" };
  const owners = {
    browser: (pid) =>
      sh("ps", ["-o", "command=", "-p", `${pid}`]).includes(PROFILE),
    server: (pid) => pgidOf(pid) === pid && inRoot(cwdOf(pid)),
  };
  const stopped = [];
  for (const [name, owns] of Object.entries(owners)) {
    const pid = state[name]?.pid;
    if (!pid || !alive(pid) || !owns(pid)) continue;
    process.kill(-pid, "SIGTERM");
    if (!(await waitFor(() => !alive(pid), 10_000)))
      process.kill(-pid, "SIGKILL");
    stopped.push({ name, pid });
  }
  fs.rmSync(STATE_FILE, { force: true });
  fs.rmSync(PROFILE, { recursive: true, force: true });
  return {
    ok: true,
    stopped,
    left: ["shared Postgres on 127.0.0.1:5433", EVIDENCE],
  };
}

async function connect() {
  const state = readState();
  if (!state?.origin) fail("nothing running for this worktree", "run up");
  const { chromium } = await import("@playwright/test");
  if (!state.browser || !alive(state.browser.pid)) {
    const portFile = path.join(PROFILE, "DevToolsActivePort");
    fs.rmSync(portFile, { force: true });
    const flags = `--headless=new --remote-debugging-port=0 --no-first-run
      --no-default-browser-check --window-size=1280,900`.split(/\s+/);
    const child = spawn(
      chromium.executablePath(),
      [...flags, `--user-data-dir=${PROFILE}`],
      { detached: true, stdio: "ignore" },
    );
    child.unref();
    const cdpPort = await waitFor(
      () =>
        fs.existsSync(portFile) &&
        Number(fs.readFileSync(portFile, "utf8").split("\n")[0]),
      20_000,
    );
    if (!cdpPort)
      fail("headless Chrome did not start", "run down, then try again");
    state.browser = { pid: child.pid, cdpPort };
    writeState(state);
  }
  const browser = await chromium.connectOverCDP(
    `http://127.0.0.1:${state.browser.cdpPort}`,
  );
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.newPage());
  const errors = [];
  const inflight = new Set();
  page.on(
    "request",
    (r) => r.resourceType() !== "eventsource" && inflight.add(r),
  );
  page.on("requestfinished", (r) => inflight.delete(r));
  page.on("requestfailed", (r) => inflight.delete(r));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push({ type: "console", text: m.text() });
  });
  page.on("pageerror", (e) =>
    errors.push({ type: "pageerror", text: e.message }),
  );
  page.on("response", (r) => {
    if (r.status() >= 500)
      errors.push({ type: "http", status: r.status(), url: r.url() });
  });
  return { state, page, errors, inflight };
}

function assertOrigin(page, origin) {
  if (page.url() === "about:blank")
    fail("no page is open", "run open <path> or login e2e");
  const at = new URL(page.url()).origin;
  if (at !== origin)
    fail(`the page is on ${at}, not ${origin}`, "run open <path> to return");
}

async function layoutSignature(page) {
  try {
    return await page.evaluate(async () => {
      await document.fonts.ready;
      const moving = document
        .getAnimations()
        .some(
          (a) =>
            a.playState === "running" &&
            a.effect?.getTiming().iterations !== Infinity,
        );
      const { scrollHeight } = document.documentElement;
      return moving
        ? null
        : `${location.href}|${scrollHeight}|${document.body.innerText.length}`;
    });
  } catch {
    return null;
  }
}

async function settle(page, inflight) {
  await page.waitForLoadState("load");
  for (let i = 0, stable = 0, last = null; i < 150; i++) {
    await page.waitForTimeout(100);
    const signature = inflight.size ? null : await layoutSignature(page);
    stable = signature && signature === last ? stable + 1 : 0;
    if (stable >= 5) return true;
    last = signature;
  }
  return false;
}

async function locate(build, what) {
  for (const exact of [true, false]) {
    const count = await build(exact).count();
    if (count === 1) return build(exact);
    if (count > 1)
      fail(
        `${count} elements match ${what}`,
        "run snapshot; use a longer, unique name",
      );
  }
  fail(
    `no ${what} on this page`,
    "run snapshot to see roles and accessible names",
  );
}

async function signIn(page) {
  if (new URL(page.url()).pathname !== "/signin") return;
  const button = page.getByRole("button", { name: "Use local test account" });
  if (!(await button.count()))
    fail("/signin has no Use local test account", "run doctor");
  const left = page.waitForURL((u) => u.pathname !== "/signin", {
    timeout: 30_000,
  });
  await Promise.all([left, button.click()]);
}

async function drive(command, args, flags) {
  const { state, page, errors, inflight } = await connect();
  const result = { ok: true };
  if (command === "open" || command === "login") {
    const target = new URL(
      command === "open" ? args[0] : "/signin",
      state.origin,
    );
    if (target.origin !== state.origin)
      fail(`${args[0]} leaves ${state.origin}`);
    const response = await page.goto(target.href, { waitUntil: "load" });
    result.status = response?.status();
    if (command === "login") {
      await signIn(page);
      result.user = TEST_USERS[args[0]];
    }
  }
  assertOrigin(page, state.origin);
  if (command === "click") {
    const by = (exact) => page.getByRole(args[0], { name: args[1], exact });
    const target = await locate(by, `${args[0]} "${args[1]}"`);
    await target.click({ timeout: 10_000 });
  }
  if (command === "fill") {
    const by = (exact) =>
      page
        .getByLabel(args[0], { exact })
        .or(page.getByPlaceholder(args[0], { exact }));
    const target = await locate(by, `field "${args[0]}"`);
    await target.fill(args[1], { timeout: 10_000 });
  }
  if (command === "press") await page.keyboard.press(args[0]);
  if (command === "screenshot") {
    await page.setViewportSize({
      width: flags.width,
      height: WIDTHS[flags.width],
    });
  }
  result.settled = await settle(page, inflight);
  if (!result.settled)
    result.pending = [...inflight].slice(0, 5).map((r) => r.url());
  assertOrigin(page, state.origin);
  if (command === "snapshot")
    result.snapshot = await page.locator("body").ariaSnapshot();
  if (command === "screenshot") {
    const slug = new URL(page.url()).pathname
      .replace(/\W+/g, "-")
      .replace(/^-|-$/g, "");
    const name = `${slug || "home"}-${flags.width}.png`;
    const file = path.resolve(args[0] ?? path.join(EVIDENCE, state.head, name));
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: Boolean(flags.full) });
    Object.assign(result, { file, width: flags.width });
  }
  return { ...result, url: page.url(), title: await page.title(), errors };
}

async function main(argv) {
  let result;
  let command;
  try {
    const parsed = parseArgs(argv);
    command = parsed.command;
    if (command === "help") {
      process.stdout.write(HELP);
      return 0;
    }
    const handler = { up, doctor, down }[command] ?? drive;
    result = await handler(command, parsed.args, parsed.flags);
  } catch (error) {
    const message = stripVTControlCharacters(error.message).slice(0, 1500);
    result = {
      ok: false,
      error: message,
      hint: error.hint ?? "run control.mjs doctor",
    };
  }
  process.stdout.write(`${JSON.stringify({ command, ...result }, null, 2)}\n`);
  return result.ok ? 0 : 1;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).then((code) => process.exit(code));
}
