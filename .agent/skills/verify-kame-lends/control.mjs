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

const LOCAL_DATABASE_URL =
  "postgresql://kame_lends:kame_lends@127.0.0.1:5433/kame_lends";
const TEST_USERS = { e2e: "e2e@example.com" };
const WIDTHS = { 375: 812, 768: 1024, 1280: 900 };
const SEED_SQL =
  "select due_date from loans where loan_name = 'E2E Money Loan'";

const HELP = `verify-kame-lends: drive this worktree's Kame Lends on local seed data.
Each command prints one JSON object; "ok": false exits 1 with "error", "hint".

Usage: node .agent/skills/verify-kame-lends/control.mjs <command> [args]

  up                   ./dev.sh with the local DATABASE_URL: shared Postgres on
                       127.0.0.1:5433, migrations, seed, Vite on this worktree's port
  doctor               read-only: our process, port, loopback database, seed loan
  login e2e            sign in with "Use local test account" (e2e@example.com)
  open <path>          go to a path on this worktree's origin, e.g. open /loans
  snapshot             accessibility tree: roles and names for click and fill
  click <role> <name>  e.g. click button "New Loan" (exact, else unique substring)
  fill <label> <text>  e.g. fill "Search loans by name or notes..." E2E
  press <keys>         e.g. press Escape
  screenshot [file]    PNG once the layout settles (default .local/verify/evidence)
                       --width 375|768|1280 (kept for later commands), --full
  down                 stop what this worktree's up started (by PID) and the
                       browser; leaves the shared Postgres and the evidence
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
  if (!Object.hasOwn(ARITY, command)) fail(`unknown command "${command}"`);
  const args = [];
  const flags = {};
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith("--")) {
      args.push(rest[i]);
      continue;
    }
    const [key, inline] = rest[i].slice(2).split(/=(.*)/s);
    if (command !== "screenshot" || !Object.hasOwn(FLAGS, key)) {
      fail(`${command} does not take --${key}`);
    }
    flags[key] = FLAGS[key] === "boolean" ? true : (inline ?? rest[++i]);
  }
  const [min, max] = ARITY[command];
  if (args.length < min || args.length > max) {
    const want = min === max ? min : `${min} to ${max}`;
    fail(`${command} takes ${want} argument(s), got ${args.length}`);
  }
  if (command === "open" && !/^\/(?!\/)/.test(args[0])) {
    fail(`open takes a path on this origin like /loans, got "${args[0]}"`);
  }
  if (command === "login" && !Object.hasOwn(TEST_USERS, args[0])) {
    fail(`"${args[0]}" is not a local test user`, "use: login e2e");
  }
  if ("width" in flags) {
    flags.width = Number(flags.width);
    if (!Object.hasOwn(WIDTHS, flags.width))
      fail("--width must be 375, 768 or 1280");
  }
  if (args[0] && command === "screenshot" && !args[0].endsWith(".png")) {
    fail(`screenshot file must end in .png, got "${args[0]}"`);
  }
  return { command, args, flags };
}

const sh = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { cwd: ROOT, stdio: "pipe", ...opts })
    .toString()
    .trim();

function probe(cmd, args) {
  try {
    return sh(cmd, args);
  } catch {
    return "";
  }
}

export function readState(file = STATE_FILE) {
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    fail(
      `${file} is not valid JSON`,
      "stop this worktree's dev.sh and headless Chrome yourself, then delete it and run up",
    );
  }
}
const writeState = (state) =>
  fs.writeFileSync(STATE_FILE, `${JSON.stringify(state, null, 2)}\n`);
const listenerPid = (port) =>
  Number(
    probe("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-t"]).split(
      "\n",
    )[0],
  ) || null;
const cwdOf = (pid) =>
  probe("lsof", ["-a", "-p", `${pid}`, "-d", "cwd", "-Fn"]).match(
    /^n(.*)$/m,
  )?.[1];
const pgidOf = (pid) => Number(probe("ps", ["-o", "pgid=", "-p", `${pid}`]));
const inRoot = (dir) => dir === ROOT || dir?.startsWith(`${ROOT}${path.sep}`);
const head = () => sh("git", ["rev-parse", "--short=12", "HEAD"]);
const startOf = (pid) => probe("ps", ["-o", "lstart=", "-p", `${pid}`]);
const track = (pid) => ({ pid, start: startOf(pid) });
export const owned = (proc) =>
  Boolean(proc?.pid && proc.start) && startOf(proc.pid) === proc.start;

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
    const socket = net.connect(5433, "127.0.0.1").setTimeout(1000);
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

function pickPort(env) {
  const foreign = (port) => {
    const pid = listenerPid(port);
    if (pid && inRoot(cwdOf(pid))) {
      fail(
        `port ${port} is held by pid ${pid} of this worktree, not started by up`,
        "stop that UI tab or e2e server yourself: up never stops or adopts it",
      );
    }
    return pid;
  };
  foreign(4174);
  const print = ["scripts/dev/ui-worktree.sh", "--print-port"];
  let port = Number(sh("bash", print, { env }));
  for (let i = 0; i < 100 && foreign(port); i++) {
    port = port >= 3299 ? 3201 : port + 1;
  }
  return port;
}

async function up() {
  const old = readState();
  if (old && owned(old.server)) {
    if ((await probeSignin(old.origin)).localLogin) {
      return { ok: true, reused: true, ...old };
    }
    fail(
      `pid ${old.server.pid} from an earlier up is running but not answering`,
      "run down, then up",
    );
  }
  if (old) await down();
  const env = launchEnv();
  env.LOCAL_DEV_PORT = String(pickPort(env));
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
  const state = { server: track(child.pid), browser: null };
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
  if (!fs.readFileSync(LOG, "utf8").includes("E2E seed ready")) {
    fail("./dev.sh did not seed the local database", `read ${LOG}, run down`);
  }
  state.origin = `http://127.0.0.1:${state.port}`;
  writeState(state);
  const signin = await waitFor(async () => {
    running();
    const probe = await probeSignin(state.origin);
    return probe.status === 200 && probe;
  }, 120_000);
  if (!signin)
    fail(`${state.origin}/signin did not answer`, `read ${LOG}, then run down`);
  if (!signin.localLogin)
    fail("/signin lacks Use local test account", "run down");
  return { ok: true, ...state, sharedDb, log: LOG };
}

async function doctor() {
  const state = readState();
  if (!state?.origin) fail("nothing running for this worktree", "run up");
  const { pid } = state.server;
  const listener = listenerPid(state.port);
  const signin = await probeSignin(state.origin);
  const psql = ["exec", "-T", "db", "psql", "-U", "kame_lends", "-Atc"];
  const due = probe("docker", [
    "compose",
    "-p",
    "kame-lends",
    ...psql,
    SEED_SQL,
  ]);
  const checks = [
    ["server process", owned(state.server), `pid ${pid} started by up`],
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
    [
      "seed loan",
      Boolean(due),
      due
        ? `E2E Money Loan due ${due}: /loans lists it in that month`
        : "no E2E Money Loan in the local database: run down, then up",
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
      probe("ps", ["-o", "command=", "-p", `${pid}`]).includes(PROFILE),
    server: (pid) => pgidOf(pid) === pid && inRoot(cwdOf(pid)),
  };
  const stopped = [];
  for (const [name, owns] of Object.entries(owners)) {
    const pid = state[name]?.pid;
    if (!owned(state[name]) || !owns(pid)) continue;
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
  if (owned(state.browser) && !state.browser.cdpPort) {
    fail(
      "headless Chrome from an earlier command never became ready",
      "run down, then try again",
    );
  }
  if (!owned(state.browser)) {
    const portFile = path.join(PROFILE, "DevToolsActivePort");
    fs.rmSync(portFile, { force: true });
    const flags = `--headless=new --remote-debugging-port=0 --no-first-run
      --no-default-browser-check --window-size=1280,900 about:blank`;
    const executable = chromium.executablePath();
    const child = spawn(
      executable,
      [...flags.split(/\s+/), `--user-data-dir=${PROFILE}`],
      { detached: true, stdio: "ignore" },
    );
    child.unref();
    if (child.pid) {
      state.browser = track(child.pid);
      writeState(state);
    }
    let spawnError;
    child.once("error", (error) => (spawnError = error));
    const cdpPort = await waitFor(() => {
      if (spawnError)
        fail(
          `headless Chrome did not start: ${spawnError.message}`,
          `no Chromium at ${executable}: run bun install so @playwright/test matches the installed browsers`,
        );
      return (
        fs.existsSync(portFile) &&
        Number(fs.readFileSync(portFile, "utf8").split("\n")[0])
      );
    }, 20_000);
    if (!cdpPort)
      fail("headless Chrome did not start", "run down, then try again");
    state.browser.cdpPort = cdpPort;
    writeState(state);
  }
  const browser = await chromium.connectOverCDP(
    `http://127.0.0.1:${state.browser.cdpPort}`,
  );
  const context = browser.contexts()[0];
  const page = context.pages()[0] ?? (await context.newPage());
  const width = state.width ?? 1280;
  await page.setViewportSize({ width, height: WIDTHS[width] });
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
  const url = new URL(page.url());
  if (!url.protocol.startsWith("http"))
    fail("no app page is open", "run open <path> or login e2e");
  const at = url.origin;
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
  if (command === "screenshot" && flags.width) {
    await page.setViewportSize({
      width: flags.width,
      height: WIDTHS[flags.width],
    });
    writeState({ ...state, width: flags.width });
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
    const width = page.viewportSize().width;
    const name = `${slug || "home"}-${width}`;
    const file = path.resolve(
      args[0] ?? unusedPath(path.join(EVIDENCE, head()), name),
    );
    if (inRoot(file) && !file.startsWith(`${DIR}${path.sep}`)) {
      fail(`${file} is in the repo`, "save under .local/verify or outside it");
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    await page.screenshot({ path: file, fullPage: Boolean(flags.full) });
    Object.assign(result, { file, width });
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

export function unusedPath(dir, name) {
  let file = path.join(dir, `${name}.png`);
  for (let n = 2; fs.existsSync(file); n++)
    file = path.join(dir, `${name}-${n}.png`);
  return file;
}

export const exitAfterFlush = (code) =>
  process.stdout.write("", () => process.exit(code));

if (process.argv[1] && fs.realpathSync(process.argv[1]) === SELF) {
  main(process.argv.slice(2)).then(exitAfterFlush);
}
