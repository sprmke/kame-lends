import { describe, expect, it } from "vitest";
import { applyProposedInterestToInvestors } from "./apply-proposed-interest";

describe("applyProposedInterestToInvestors", () => {
  const baseInvestor = {
    investorId: 1,
    amount: 50000,
    interestRate: 0,
    interestType: "rate" as const,
    sentDate: new Date("2026-01-15"),
  };

  it("copies a single proposed rate onto funding rows", () => {
    const rows = applyProposedInterestToInvestors({
      investorData: [baseInvestor],
      proposedInterestRate: 3,
      proposedInterestType: "rate",
      proposedInterestPeriods: [],
    });
    expect(rows[0]?.interestRate).toBe(3);
    expect(rows[0]?.hasMultipleInterest).toBe(false);
    expect(rows[0]?.interestPeriods).toEqual([]);
  });

  it("copies proposed periods when present", () => {
    const rows = applyProposedInterestToInvestors({
      investorData: [baseInvestor],
      proposedInterestRate: 3,
      proposedInterestType: "rate",
      proposedInterestPeriods: [
        {
          dueDate: "2026-06-30",
          interestRate: 3,
          interestType: "rate",
        },
      ],
    });
    expect(rows[0]?.hasMultipleInterest).toBe(true);
    expect(rows[0]?.interestPeriods).toHaveLength(1);
    expect(rows[0]?.interestPeriods?.[0]?.interestRate).toBe(3);
  });

  it("leaves explicit investor rates alone", () => {
    const rows = applyProposedInterestToInvestors({
      investorData: [{ ...baseInvestor, interestRate: 5 }],
      proposedInterestRate: 3,
      proposedInterestType: "rate",
      proposedInterestPeriods: [],
    });
    expect(rows[0]?.interestRate).toBe(5);
  });
});
