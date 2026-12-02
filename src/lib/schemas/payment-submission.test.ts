import { describe, expect, it } from "vitest";
import {
  paymentSubmissionConfirmSchema,
  paymentSubmissionPurposeSchema,
  paymentSubmissionRejectSchema,
  paymentSubmissionWriteSchema,
} from "./payment-submission";

function validWrite() {
  return {
    amount: 1500,
    paidDate: "2026-06-01",
    purpose: "next_due" as const,
    receipts: [{ imageUrl: "storage:uploads/borrower-1/receipt.jpg" }],
  };
}

describe("payment submission write schema", () => {
  it("requires amount greater than zero", () => {
    expect(
      paymentSubmissionWriteSchema.safeParse({
        ...validWrite(),
        amount: 0,
      }).success,
    ).toBe(false);
    const parsed = paymentSubmissionWriteSchema.safeParse(validWrite());
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.amount).toBe(1500);
  });

  it("requires at least one receipt", () => {
    expect(
      paymentSubmissionWriteSchema.safeParse({
        ...validWrite(),
        receipts: [],
      }).success,
    ).toBe(false);
    expect(
      paymentSubmissionWriteSchema.safeParse({
        ...validWrite(),
        receipts: [{ imageUrl: "" }],
      }).success,
    ).toBe(false);
  });

  it("does not define overpayment; purpose stays in the enum", () => {
    const shape = paymentSubmissionWriteSchema.shape;
    expect("overpayment" in shape).toBe(false);
    expect(paymentSubmissionPurposeSchema.options).toEqual([
      "next_due",
      "interest_period",
      "payoff",
      "other",
    ]);
    expect(
      paymentSubmissionPurposeSchema.safeParse("overpayment").success,
    ).toBe(false);
  });
});

describe("payment submission confirm and reject schemas", () => {
  it("accepts confirm with version only or with a split", () => {
    expect(
      paymentSubmissionConfirmSchema.safeParse({ version: 1 }).success,
    ).toBe(true);
    expect(
      paymentSubmissionConfirmSchema.safeParse({
        version: 1,
        split: [
          {
            loanInvestorId: 10,
            amount: 500,
            interestPeriodId: 100,
          },
        ],
      }).success,
    ).toBe(true);
  });

  it("requires a reject reason", () => {
    expect(
      paymentSubmissionRejectSchema.safeParse({ version: 1, reason: "" })
        .success,
    ).toBe(false);
    expect(
      paymentSubmissionRejectSchema.safeParse({
        version: 1,
        reason: "Receipt unclear",
      }).success,
    ).toBe(true);
  });
});
