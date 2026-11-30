/**
 * Capture README showcase screenshots (Parcelio redesign).
 *
 * Public pages can use production:
 *   PUBLIC_BASE_URL=https://kamelends.vercel.app
 *
 * App pages need a local server with E2E auth:
 *   bun run dev
 *   BASE_URL=http://localhost:3200 bun scripts/dev/capture-readme-screenshots.mjs
 */
import { chromium } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const PUBLIC_BASE =
  process.env.PUBLIC_BASE_URL ?? "https://kamelends.vercel.app";
const APP_BASE = process.env.BASE_URL ?? "http://localhost:3200";
const SECRET = process.env.E2E_AUTH_SECRET ?? "e2e-local-secret";
const EMAIL = process.env.E2E_USER_EMAIL;
const OUT_DIR = process.env.OUT_DIR ?? "docs/screenshots";

const VIEWPORT = { width: 1440, height: 900 };

mkdirSync(OUT_DIR, { recursive: true });

/** @param {import('@playwright/test').Page} page */
async function settle(page, ms = 800) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(ms);
}

/** @param {import('@playwright/test').Page} page @param {string} name */
async function shot(page, name) {
  const path = join(OUT_DIR, name);
  await page.screenshot({ path, fullPage: false });
  console.log(`wrote ${path}`);
}

async function capturePublic() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  const page = await context.newPage();

  await page.goto(`${PUBLIC_BASE}/`, { waitUntil: "networkidle" });
  await settle(page, 1200);
  await shot(page, "landing-hero.png");

  await page.goto(`${PUBLIC_BASE}/signin`, { waitUntil: "networkidle" });
  await settle(page, 900);
  await shot(page, "sign-in.png");

  await browser.close();
}

async function captureApp() {
  if (!EMAIL) {
    throw new Error("Set E2E_USER_EMAIL for authenticated README screenshots");
  }

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: 2,
    colorScheme: "light",
  });
  const page = await context.newPage();

  await page.goto(`${APP_BASE}/`, { waitUntil: "domcontentloaded" });
  await page.evaluate(
    async ({ email, secret }) => {
      const response = await fetch("/api/e2e/session", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-e2e-auth-secret": secret,
        },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) throw new Error(await response.text());
    },
    { email: EMAIL, secret: SECRET },
  );

  await page.goto(`${APP_BASE}/dashboard`, { waitUntil: "networkidle" });
  await settle(page, 1200);
  await shot(page, "dashboard.png");

  await page.goto(`${APP_BASE}/loans`, { waitUntil: "networkidle" });
  await settle(page, 1200);
  // Prefer table on desktop when the toggle exists
  const tableToggle = page.getByRole("button", { name: /table/i }).first();
  if (await tableToggle.isVisible().catch(() => false)) {
    await tableToggle.click();
    await settle(page, 600);
  }
  await shot(page, "loans.png");

  const calendarToggle = page
    .getByRole("button", { name: /calendar/i })
    .first();
  if (await calendarToggle.isVisible().catch(() => false)) {
    await calendarToggle.click();
    await settle(page, 900);
    await shot(page, "loans-calendar.png");
  }

  const loanId = await page.evaluate(async () => {
    const res = await fetch("/api/loans?limit=1");
    if (!res.ok) return null;
    const rows = await res.json();
    return Array.isArray(rows) ? (rows[0]?.id ?? null) : null;
  });
  if (loanId) {
    await page.goto(`${APP_BASE}/loans/${loanId}`, {
      waitUntil: "networkidle",
    });
    await settle(page, 1400);
    await shot(page, "loan-detail.png");
  } else {
    console.warn("skip loan-detail.png — no loans returned from API");
  }

  await page.goto(`${APP_BASE}/loans`, { waitUntil: "networkidle" });
  await settle(page, 800);
  const newLoan = page
    .getByRole("button", { name: /new loan|add loan/i })
    .first();
  if (await newLoan.isVisible().catch(() => false)) {
    await newLoan.click();
    await settle(page, 1600);
    await shot(page, "loan-create.png");
    await page.keyboard.press("Escape");
    await settle(page, 400);
  } else {
    console.warn("skip loan-create.png — New loan control not found");
  }

  await page.goto(`${APP_BASE}/investors`, { waitUntil: "networkidle" });
  await settle(page, 1000);
  await shot(page, "investors.png");

  // Debts stands in for the old transactions shot when that UI is flagged off
  await page.goto(`${APP_BASE}/debts`, { waitUntil: "networkidle" });
  await settle(page, 1000);
  await shot(page, "transactions.png");

  await page.goto(`${APP_BASE}/assistant`, { waitUntil: "networkidle" });
  await settle(page, 1200);
  await shot(page, "assistant.png");

  await browser.close();
}

const only = process.argv[2];
if (!only || only === "public") await capturePublic();
if (!only || only === "app") await captureApp();
console.log("done");
