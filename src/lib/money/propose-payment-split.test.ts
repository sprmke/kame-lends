import { describe, expect, it } from "vitest";
import { buildLoanLedger } from "$lib/money/ledger";
import {
  paymentSplitSumsTo,
  proposePaymentSplit,
} from "$lib/money/propose-payment-split";
import { toCentavos } from "$lib/money/centavos";

function sampleLedger() {
  return buildLoanLedger(
    {
      id: 1,
      dueDate: "2026-12-31",
      loanInvestors: [
        {
          id: 10,
          investorId: 1,
          investor: { id: 1, name: "Ana" },
          amount: 1000,
          interestRate: 10,
          interestType: "rate",
          sentDate: "2026-01-01",
          isPaid: true,
          hasMultipleInterest: true,
          interestPeriods: [
            {
              id: 100,
              dueDate: "2026-06-01",
              interestRate: 10,
              interestType: "rate",
            },
            {
              id: 101,
              dueDate: "2026-12-01",
              interestRate: 10,
              interestType: "rate",
            },
          ],
          receivedPayments: [],
        },
        {
          id: 11,
          investorId: 2,
          investor: { id: 2, name: "Ben" },
          amount: 500,
          interestRate: 10,
          interestType: "rate",
          sentDate: "2026-01-01",
          isPaid: true,
          hasMultipleInterest: false,
          interestPeriods: [],
          receivedPayments: [],
        },
      ],
    },
    { today: "2026-05-01" },
  );
}

describe("proposePaymentSplit", () => {
  it("sums exactly to the requested amount and never exceeds balances", () => {
    const ledger = sampleLedger();
    const amountC = toCentavos(250);
    const rows = proposePaymentSplit(ledger, amountC);
    expect(paymentSplitSumsTo(rows, amountC)).toBe(true);
    for (const row of rows) {
      const investor = ledger.investors.find(
        (item) => item.investorId === row.investorId,
      );
      expect(investor).toBeTruthy();
      expect(row.amountC).toBeGreaterThan(0);
      expect(row.amountC).toBeLessThanOrEqual(investor!.balanceC);
    }
  });

  it("pays oldest interest first", () => {
    const ledger = sampleLedger();
    const amountC = toCentavos(50);
    const rows = proposePaymentSplit(ledger, amountC, { purpose: "next_due" });
    expect(rows[0]?.interestPeriodId).toBe(100);
  });

  it("never proposes more than the loan balance", () => {
    const ledger = sampleLedger();
    const huge = toCentavos(1_000_000);
    const rows = proposePaymentSplit(ledger, huge);
    const sum = rows.reduce((total, row) => total + row.amountC, 0);
    expect(sum).toBe(ledger.balanceC);
  });

  it.each([1, 37, 100, 999])(
    "split for %i centavos sums exactly and respects investor balances",
    (amountC) => {
      const ledger = sampleLedger();
      const capC = Math.min(amountC, ledger.balanceC);
      const rows = proposePaymentSplit(ledger, amountC);
      expect(paymentSplitSumsTo(rows, capC)).toBe(true);
      const takenByInvestor = new Map<number, number>();
      for (const row of rows) {
        const investor = ledger.investors.find(
          (item) => item.investorId === row.investorId,
        );
        expect(investor).toBeTruthy();
        const prev = takenByInvestor.get(row.investorId) ?? 0;
        const next = prev + row.amountC;
        takenByInvestor.set(row.investorId, next);
        expect(next).toBeLessThanOrEqual(investor!.balanceC);
      }
    },
  );
});
