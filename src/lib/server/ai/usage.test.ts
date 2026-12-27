import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import type { SQL } from "drizzle-orm";

const where = vi.hoisted(() => vi.fn());
const rows = vi.hoisted(() => ({ value: [{ value: "0.5" }] as unknown[] }));

vi.mock("$lib/server/db", () => ({
  db: {
    select: () => ({
      from: () => ({
        where: (condition: unknown) => {
          where(condition);
          return Promise.resolve(rows.value);
        },
      }),
    }),
  },
}));

import { getDailyCostUsd } from "./usage";

describe("getDailyCostUsd", () => {
  beforeEach(() => {
    where.mockClear();
    rows.value = [{ value: "0.5" }];
  });

  it("sums only assistant_chat rows, so receipt scans do not use up the assistant limit", async () => {
    const cost = await getDailyCostUsd("user-1");

    expect(cost).toBe(0.5);
    const { sql, params } = new PgDialect().sqlToQuery(
      where.mock.calls[0][0] as SQL,
    );
    expect(sql).toContain('"ai_usage_events"."feature" = $');
    expect(params).toContain("assistant_chat");
    expect(params).not.toContain("receipt_extraction");
    expect(params).toContain("user-1");
  });

  it("sums another feature's rows when asked, so a receipt budget has its own total", async () => {
    await getDailyCostUsd("user-1", "receipt_extraction");

    const { params } = new PgDialect().sqlToQuery(
      where.mock.calls[0][0] as SQL,
    );
    expect(params).toContain("receipt_extraction");
    expect(params).not.toContain("assistant_chat");
  });

  it("returns 0 when the sum is empty", async () => {
    rows.value = [];
    expect(await getDailyCostUsd("user-1")).toBe(0);
  });
});
