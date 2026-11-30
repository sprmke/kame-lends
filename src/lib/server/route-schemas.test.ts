import { readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * Route inventory (T11.1).
 *
 * Every mutating **money** route must parse its body with a schema in
 * `src/lib/schemas/`, or call a shared service that does. Debt routes are
 * listed as known gaps until they are migrated; a new route cannot join the
 * gap list silently.
 */
const MONEY_ROUTES = [
  "src/routes/api/loans/+server.ts",
  "src/routes/api/loans/[id]/+server.ts",
  "src/routes/api/loans/[id]/payments/+server.ts",
  "src/routes/api/loans/[id]/pay-transaction/+server.ts",
  "src/routes/api/loans/[id]/received-payments/+server.ts",
  "src/routes/api/loans/[id]/status/+server.ts",
  "src/routes/api/received-payments/[id]/+server.ts",
  "src/routes/api/interest-periods/[id]/+server.ts",
  "src/routes/api/interest-periods/[id]/consolidate-payment/+server.ts",
  "src/routes/api/debts/+server.ts",
  "src/routes/api/debts/[id]/+server.ts",
  "src/routes/api/debt-received-payments/[id]/+server.ts",
  "src/routes/api/debt-interest-periods/[id]/+server.ts",
  "src/routes/api/debt-interest-periods/[id]/consolidate-payment/+server.ts",
];

/** Thin routes that delegate body validation to a shared service. */
const DELEGATED_VALIDATION: Record<string, string[]> = {
  "src/routes/api/loans/+server.ts": ["src/lib/server/loans/create-loan.ts"],
  "src/routes/api/loans/[id]/received-payments/+server.ts": [
    "src/lib/server/payments/record-received-payments.ts",
  ],
};

const KNOWN_GAPS: string[] = [];

const MUTATING = /export const (POST|PUT|PATCH|DELETE)/;

function importsSchema(source: string): boolean {
  return (
    source.includes('from "$lib/schemas/') ||
    source.includes("from '$lib/schemas/")
  );
}

describe("money route inventory", () => {
  for (const file of MONEY_ROUTES) {
    it(`${file} validates its body`, () => {
      const source = readFileSync(file, "utf8");
      expect(MUTATING.test(source)).toBe(true);
      if (importsSchema(source)) return;

      const delegates = DELEGATED_VALIDATION[file] ?? [];
      expect(
        delegates.length > 0,
        `${file} must import a $lib/schemas module or be listed in DELEGATED_VALIDATION`,
      ).toBe(true);
      for (const service of delegates) {
        const serviceSource = readFileSync(service, "utf8");
        expect(
          importsSchema(serviceSource),
          `${service} must import a $lib/schemas module`,
        ).toBe(true);
      }
    });
  }

  it("keeps the known-gap list honest", () => {
    for (const gap of KNOWN_GAPS) {
      expect(
        statSync(gap).isFile(),
        `${gap} no longer exists; remove it from KNOWN_GAPS`,
      ).toBe(true);
    }
  });
});
