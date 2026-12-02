import { defineConfig, devices } from "@playwright/test";
import { loadEnv } from "vite";
import { E2E_DEV_PORT } from "./scripts/dev/local-dev-port.mjs";

const previewPort = E2E_DEV_PORT;
const localEnv = loadEnv("development", process.cwd(), "");
for (const [key, value] of Object.entries(localEnv)) {
  if (process.env[key] === undefined) process.env[key] = value;
}

const e2eAuthSecret = process.env.E2E_AUTH_SECRET ?? "e2e-local-secret";

export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  use: {
    baseURL: `http://localhost:${previewPort}`,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "smoke",
      testMatch: "smoke.spec.ts",
    },
    {
      name: "setup",
      testMatch: /auth\.setup\.ts/,
    },
    {
      name: "authenticated",
      testMatch: /authenticated-routes\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "modals",
      testMatch: /modal-interactions\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "visual-parity",
      testMatch: /visual-parity\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
        colorScheme: "light",
      },
    },
    {
      name: "multi-role",
      testMatch: /multi-role-access\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "loan-groups-v2",
      testMatch: /loan-groups-v2\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "crud-flows",
      testMatch: /crud-flows\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "receipt-scan",
      testMatch: /receipt-scan\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "money-flows",
      testMatch: /money-flows\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "borrower-self-service",
      testMatch: /borrower-self-service\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "webkit-smoke",
      testMatch: /webkit-smoke\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Safari"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "assistant",
      testMatch: /assistant\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "a11y-mobile",
      testMatch: /a11y-mobile\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "a11y",
      testMatch: /a11y\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "qa-groups",
      testMatch: /qa-groups\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
    {
      name: "qa-loan-form",
      testMatch: /qa-loan-form\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "money-integrity",
      testMatch: /qa-money-integrity\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: "advanced-controls",
      testMatch: /advanced-controls\.spec\.ts/,
      dependencies: ["setup"],
      use: {
        ...devices["Desktop Chrome"],
        storageState: "e2e/.auth/admin.json",
      },
    },
  ],
  webServer: {
    command: `bun run dev --port ${previewPort}`,
    port: previewPort,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: {
      ...process.env,
      E2E_AUTH_SECRET: e2eAuthSecret,
      AUTH_SECRET:
        process.env.AUTH_SECRET ?? "e2e-playwright-auth-secret-min-32-chars",
    },
  },
});
