import { test, expect } from "@playwright/test";
import { e2ePaymentReceipt, gotoApp, skipIfNoDatabase } from "./helpers";
import type { Borrower, Investor, LoanWithInvestors } from "$lib/types";

test.describe.configure({ mode: "serial", timeout: 120_000, retries: 1 });

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  skipIfNoDatabase(testInfo);
});

test("settings page renders maintenance controls", async ({ page }) => {
  const response = await gotoApp(page, "/settings");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Settings", exact: true }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    page.getByRole("button", { name: "Sync Due Dates" }),
  ).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Fix Payments" })).toHaveCount(
    0,
  );
  await expect(
    page.getByRole("button", { name: /Download (my|all) data/i }).first(),
  ).toBeVisible();
});

let agentTokenId: string | undefined;

// A failed run must not leave an active token behind: ten of them block new ones.
test.afterEach(async ({ request }) => {
  const id = agentTokenId;
  agentTokenId = undefined;
  if (!id) return;
  const status = (await request.delete(`/api/agent/tokens/${id}`)).status();
  expect([200, 404], "agent token cleanup").toContain(status);
});

test("settings agent access keeps the form when the answer is cut off", async ({
  page,
}) => {
  await page.route("**/api/agent/tokens", (route) =>
    route.fulfill({
      status: 201,
      contentType: "application/json",
      body: '{"id":',
    }),
  );
  await gotoApp(page, "/settings");
  await page.waitForLoadState("networkidle");
  const card = page.locator("#settings-agents");
  await card.getByRole("button", { name: "Add agent token" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Cut off");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByText("The answer was cut off.")).toBeVisible();
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("Cut off");
});

test("settings agent access creates a token, shows it once and revokes it", async ({
  page,
  context,
  request,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const name = `Agent ${Date.now()}`;
  await gotoApp(page, "/settings");
  await page.waitForLoadState("networkidle");
  const add = page
    .locator("#settings-agents")
    .getByRole("button", { name: "Add agent token" });

  await add.click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  const card = page.locator("#settings-agents");
  await expect(card).toContainText("Can read your loans");
  await expect(card).not.toContainText("delete");
  await page.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toBeFocused();

  await add.click();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await card.locator("#agent-token-scopes").click();
  await page.getByRole("option", { name: "Read and write" }).click();
  await expect(card).toContainText("Can read, add, change and delete");
  const created = page.waitForResponse("**/api/agent/tokens");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  agentTokenId = ((await (await created).json()) as { id: string }).id;
  const panel = page.getByRole("group", { name: /Copy your token now/ });
  await expect(panel).toBeFocused();
  await expect(panel).toContainText("can read, add, change and delete");
  await expect(card.getByRole("button", { name: /^Revoke/ })).toHaveCount(0);
  await panel.getByRole("button", { name: "Copy" }).click();
  const token = await page.evaluate(() => navigator.clipboard.readText());
  expect(token).toMatch(/^kame_agt_[\w-]{43}$/);
  await expect(panel).toContainText(token);
  const manifest = () =>
    request.get("/api/agent/manifest", {
      headers: { Authorization: `Bearer ${token}` },
    });
  expect((await manifest()).status()).toBe(200);

  await panel.getByRole("button", { name: "Done" }).click();
  await expect(add).toBeFocused();
  await expect(page.locator("body")).not.toContainText(token);

  await page.reload();
  await page.waitForLoadState("networkidle");
  await expect(page.locator("body")).not.toContainText(token);
  await page.getByRole("button", { name: `Revoke ${name}` }).click();
  await page
    .getByRole("dialog", { name: "Revoke token" })
    .getByRole("button", { name: "Revoke" })
    .click();
  await expect(page.getByText(name)).toHaveCount(0);
  await expect(add).toBeFocused();
  expect((await manifest()).status()).toBe(401);
});

test("settings agent access drops a token that another tab revoked", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const name = `Agent ${Date.now()}`;
  const created = await request.post("/api/agent/tokens", {
    data: { name, scopes: "read", expiresInDays: 30 },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };
  agentTokenId = id;
  await gotoApp(page, "/settings");
  await page.waitForLoadState("networkidle");
  const revoke = page.getByRole("button", { name: `Revoke ${name}` });
  await expect(revoke).toBeVisible();
  expect((await request.delete(`/api/agent/tokens/${id}`)).ok()).toBeTruthy();

  // The request fails after the sheet closes: the error shows and the token can be revoked again.
  const sheet = page.locator('[data-slot="sheet-content"]');
  let fail = () => {};
  const closed = new Promise<void>((resolve) => (fail = resolve));
  const url = `**/api/agent/tokens/${id}`;
  await page.route(url, async (route) => {
    await closed;
    await route.fulfill({ status: 500, json: { error: "Try again" } });
  });
  await revoke.click();
  await sheet.getByRole("button", { name: "Revoke" }).click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  fail();
  await expect(page.getByText("Try again")).toBeVisible();
  await page.unroute(url);

  await revoke.click();
  await expect(sheet).toContainText(name);
  await sheet.getByRole("button", { name: "Revoke" }).click();
  await expect(sheet).toHaveCount(0);
  await expect(revoke).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add agent token" }),
  ).toBeFocused();
});

test("settings agent access removes an expired token", async ({
  page,
  request,
}) => {
  const name = `Agent ${Date.now()}`;
  const created = await request.post("/api/agent/tokens", {
    data: { name, scopes: "read write", expiresInDays: 30 },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  agentTokenId = ((await created.json()) as { id: string }).id;
  await page.clock.setFixedTime(Date.now() + 31 * 24 * 60 * 60 * 1000);
  await gotoApp(page, "/settings");
  await page.waitForLoadState("networkidle");
  const remove = page.getByRole("button", { name: `Remove ${name}` });
  await remove.click();
  const question = page.getByRole("dialog", { name: "Remove token" });
  await expect(question).toContainText("It already expired");
  await question.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Token removed")).toBeVisible();
  await expect(remove).toHaveCount(0);
});

test("settings agent access keeps the focus when the sheet closes before a revoke ends", async ({
  page,
  request,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  const name = `Agent ${Date.now()}`;
  const created = await request.post("/api/agent/tokens", {
    data: { name, scopes: "read", expiresInDays: 30 },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const { id } = (await created.json()) as { id: string };
  agentTokenId = id;
  await gotoApp(page, "/settings");
  await page.waitForLoadState("networkidle");
  let finish = () => {};
  const closed = new Promise<void>((resolve) => (finish = resolve));
  await page.route(`**/api/agent/tokens/${id}`, async (route) => {
    await closed;
    await route.continue();
  });
  const revoke = page.getByRole("button", { name: `Revoke ${name}` });
  await revoke.click();
  const sheet = page.locator('[data-slot="sheet-content"]');
  await sheet.getByRole("button", { name: "Revoke" }).click();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
  finish();
  await expect(revoke).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Add agent token" }),
  ).toBeFocused();
});

test("settings email notification preferences save", async ({
  page,
  request,
}) => {
  const before = await request.get("/api/email/preferences");
  expect(before.ok(), await before.text()).toBeTruthy();
  const original = (await before.json()) as { notifyDueToday: boolean };

  const response = await gotoApp(page, "/settings");
  expect(response?.status()).toBe(200);
  await expect(
    page.getByText("Email notifications", { exact: true }),
  ).toBeVisible({ timeout: 20_000 });
  await page.waitForLoadState("networkidle");

  const dueToday = page
    .getByRole("checkbox", { name: "Due today", exact: true })
    .last();
  await expect(dueToday).toBeVisible();
  await expect(dueToday).toBeChecked();
  await dueToday.click();
  await page.waitForTimeout(300);
  await expect(dueToday).not.toBeChecked();

  await Promise.all([
    page.waitForResponse(
      (res) =>
        res.url().endsWith("/api/email/preferences") &&
        res.request().method() === "PUT",
    ),
    page.getByRole("button", { name: "Save email preferences" }).click(),
  ]);

  const after = await request.get("/api/email/preferences");
  expect(after.ok(), await after.text()).toBeTruthy();
  const updated = (await after.json()) as { notifyDueToday: boolean };
  expect(updated.notifyDueToday).toBe(!original.notifyDueToday);

  await request.put("/api/email/preferences", {
    data: { notifyDueToday: original.notifyDueToday },
  });
});

test("loan create form opens new borrower modal", async ({ page }) => {
  const response = await gotoApp(page, "/loans/new");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Create Loan" })).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForLoadState("networkidle");

  await page.locator("#borrowerId").click();
  await page.getByRole("button", { name: "Add New Borrower" }).click();

  await expect(page.getByRole("heading", { name: "Add Borrower" })).toBeVisible(
    {
      timeout: 10_000,
    },
  );

  await page.keyboard.press("Escape");
  await expect(
    page.getByRole("heading", { name: "Create Loan" }),
  ).toBeVisible();
});

test("valid signing page renders signing controls", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  // The sign page requires the signed-in Google email to match a party.
  // Ask the E2E endpoint which user the stored session represents.
  const e2eSecret = process.env.E2E_AUTH_SECRET ?? "e2e-local-secret";
  const sessionResponse = await request.post("/api/e2e/session", {
    headers: { "x-e2e-auth-secret": e2eSecret },
  });
  const sessionBody = sessionResponse.ok()
    ? ((await sessionResponse.json()) as { email?: string | null })
    : null;
  const e2eEmail =
    process.env.E2E_USER_EMAIL?.trim() ||
    sessionBody?.email ||
    `e2e-sign-inv-${stamp}@example.com`;

  const investorRes = await request.post("/api/investors", {
    data: {
      name: `E2E Sign Investor ${stamp}`,
      email: e2eEmail,
      contactNumber: "09171234567",
      address: "123 Test St",
    },
  });
  expect(investorRes.ok(), await investorRes.text()).toBeTruthy();
  const investor = (await investorRes.json()) as Investor;

  const borrowerRes = await request.post("/api/borrowers", {
    data: {
      name: `E2E Sign Borrower ${stamp}`,
      email: `e2e-sign-bor-${stamp}@example.com`,
    },
  });
  expect(borrowerRes.ok(), await borrowerRes.text()).toBeTruthy();
  const borrower = (await borrowerRes.json()) as Borrower;

  const loanRes = await request.post("/api/loans", {
    data: {
      loanData: {
        loanName: `E2E Sign Loan ${stamp}`,
        borrowerId: borrower.id,
        type: "Lot Title",
        status: "Fully Funded",
        dueDate,
        notes: null,
      },
      investorData: [
        {
          investorId: investor.id,
          amount: 50000,
          interestRate: 10,
          sentDate: new Date().toISOString().slice(0, 10),
          receipts: [e2ePaymentReceipt],
        },
      ],
    },
  });
  expect(loanRes.ok(), await loanRes.text()).toBeTruthy();
  const loan = (await loanRes.json()) as LoanWithInvestors;

  const signingRes = await request.get(`/api/loans/${loan.id}/signing`);
  expect(signingRes.ok(), await signingRes.text()).toBeTruthy();
  const signingData = (await signingRes.json()) as {
    invitations: Array<{ token: string | null; signingUrl: string }>;
  };
  const invitation = signingData.invitations.find((item) =>
    item.signingUrl.includes(`/loans/${loan.id}/sign`),
  );
  expect(invitation?.signingUrl).toContain(`/loans/${loan.id}/sign`);
  expect(invitation?.token).toBeNull();

  const response = await gotoApp(page, `/loans/${loan.id}/sign`);
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: "Sign Loan Agreement" }),
  ).toBeVisible({
    timeout: 20_000,
  });
  // Auto-attach signature can complete the investor's slot on page load.
  const signButton = page.getByRole("button", {
    name: "I Agree and Sign Electronically",
  });
  const recorded = page.getByText("Signature Recorded");
  await expect(signButton.or(recorded).first()).toBeVisible({
    timeout: 20_000,
  });
  if (await signButton.isVisible()) {
    await expect(page.locator("#signing-consent")).toBeVisible();
  }

  await request.delete(`/api/loans/${loan.id}`);
  await request.delete(`/api/investors/${investor.id}`);
  await request.delete(`/api/borrowers/${borrower.id}`);
});

test("loan duplicate action pre-fills create form", async ({
  page,
  request,
}) => {
  const stamp = Date.now();
  const dueDate = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const investorRes = await request.post("/api/investors", {
    data: {
      name: `E2E Dup Investor ${stamp}`,
      email: `e2e-dup-inv-${stamp}@example.com`,
      contactNumber: "09171234567",
      address: "123 Test St",
    },
  });
  expect(investorRes.ok(), await investorRes.text()).toBeTruthy();
  const investor = (await investorRes.json()) as Investor;

  const borrowerRes = await request.post("/api/borrowers", {
    data: {
      name: `E2E Dup Borrower ${stamp}`,
      email: `e2e-dup-bor-${stamp}@example.com`,
    },
  });
  expect(borrowerRes.ok(), await borrowerRes.text()).toBeTruthy();
  const borrower = (await borrowerRes.json()) as Borrower;

  const loanRes = await request.post("/api/loans", {
    data: {
      loanData: {
        loanName: `E2E Dup Loan ${stamp}`,
        borrowerId: borrower.id,
        type: "Lot Title",
        status: "Fully Funded",
        dueDate,
        notes: null,
      },
      investorData: [
        {
          investorId: investor.id,
          amount: 25000,
          interestRate: 8,
          sentDate: new Date().toISOString().slice(0, 10),
          receipts: [e2ePaymentReceipt],
        },
      ],
    },
  });
  expect(loanRes.ok(), await loanRes.text()).toBeTruthy();
  const loan = (await loanRes.json()) as LoanWithInvestors;

  const response = await gotoApp(page, `/loans/${loan.id}`);
  expect(response?.status()).toBe(200);
  await expect(
    page.getByRole("heading", { name: `E2E Dup Loan ${stamp}` }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await page.waitForLoadState("networkidle");

  await page.getByRole("button", { name: "Actions" }).click();
  await page.getByRole("menuitem", { name: /duplicate/i }).click();

  await expect(page).toHaveURL(/\/loans\/new\?duplicate=/);
  await expect(
    page.getByRole("heading", { name: "Duplicate Loan" }),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.locator("#loanName")).toHaveValue(`E2E Dup Loan ${stamp}`);

  await request.delete(`/api/loans/${loan.id}`);
  await request.delete(`/api/investors/${investor.id}`);
  await request.delete(`/api/borrowers/${borrower.id}`);
});
