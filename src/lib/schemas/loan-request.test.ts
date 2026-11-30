import { describe, expect, it } from "vitest";
import {
  loanRequestRejectSchema,
  loanRequestWriteSchema,
} from "./loan-request";

function validWrite() {
  return {
    workspaceOwnerUserId: "owner-user-1",
    loanName: "Borrower request",
    type: "Lot Title" as const,
    dueDate: "2026-12-31",
    requestedAmount: 50000,
    proposedInterestRate: 3,
    proposedInterestType: "rate" as const,
    payload: {
      proposedInterestPeriods: [
        {
          dueDate: "2026-06-30",
          interestRate: 3,
          interestType: "rate" as const,
        },
      ],
    },
  };
}

describe("loan request write schema", () => {
  it("accepts a valid write body", () => {
    const parsed = loanRequestWriteSchema.safeParse(validWrite());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.requestedAmount).toBe(50000);
    expect(parsed.data.dueDate.toISOString()).toBe("2026-12-31T00:00:00.000Z");
  });

  it("rejects requested amount zero or negative", () => {
    expect(
      loanRequestWriteSchema.safeParse({
        ...validWrite(),
        requestedAmount: 0,
      }).success,
    ).toBe(false);
    expect(
      loanRequestWriteSchema.safeParse({
        ...validWrite(),
        requestedAmount: -1,
      }).success,
    ).toBe(false);
  });

  it("rejects an interest period due date after the loan due date", () => {
    const parsed = loanRequestWriteSchema.safeParse({
      ...validWrite(),
      payload: {
        proposedInterestPeriods: [
          {
            dueDate: "2027-01-15",
            interestRate: 3,
            interestType: "rate",
          },
        ],
      },
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(
      parsed.error.issues.some((issue) =>
        issue.path.join(".").includes("dueDate"),
      ),
    ).toBe(true);
  });
});

describe("loan request reject schema", () => {
  it("requires a non-empty reason", () => {
    expect(
      loanRequestRejectSchema.safeParse({ reason: "", version: 1 }).success,
    ).toBe(false);
    expect(
      loanRequestRejectSchema.safeParse({ reason: "   ", version: 1 }).success,
    ).toBe(false);
    expect(
      loanRequestRejectSchema.safeParse({ reason: "Not eligible", version: 2 })
        .success,
    ).toBe(true);
  });
});
