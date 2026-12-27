import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildLoanLedger, type LedgerLoanInput } from "$lib/money/ledger";
import { summarize, type OwnedLoan } from "./portfolio";

type Allocation = OwnedLoan["loan"]["loanInvestors"][number];

function allocation(overrides: Partial<Allocation> = {}): Allocation {
  return {
    id: 1,
    investorId: 1,
    amount: "1000",
    interestRate: "10",
    interestType: "rate",
    sentDate: new Date("2026-01-01"),
    isPaid: true,
    hasMultipleInterest: false,
    investor: { id: 1, name: "Investor" },
    interestPeriods: [],
    receivedPayments: [],
    ...overrides,
  };
}

function period(id: number, dueDate: string) {
  return {
    id,
    loanInvestorId: 1,
    dueDate: new Date(dueDate),
    interestRate: "10",
    interestType: "rate" as const,
    status: "Pending" as const,
    createdAt: new Date("2026-01-01"),
    updatedAt: new Date("2026-01-01"),
  };
}

function owned(
  id: number,
  dueDate: string,
  loanInvestors: Allocation[],
  statusOverride: string | null = null,
): OwnedLoan {
  const loan = {
    id,
    loanName: `Loan ${id}`,
    type: "Agent" as const,
    status: "Fully Funded" as const,
    dueDate: new Date(dueDate),
    statusOverride,
    borrower: null,
    loanWitnesses: [],
    loanInvestors,
  };
  const ledger = buildLoanLedger(loan satisfies LedgerLoanInput, {
    statusOverride: statusOverride === "Completed" ? "Completed" : null,
  });
  return { loan, ledger };
}

describe("agent summary", () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date("2026-06-15T04:00:00Z") });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("splits what is late from what is due, and agrees with the ledger", () => {
    const periods = [
      period(1, "2026-04-30"),
      period(2, "2026-05-31"),
      period(3, "2026-06-30"),
    ];
    const entry = owned(7, "2026-06-30", [
      allocation({
        hasMultipleInterest: true,
        interestPeriods: periods,
        receivedPayments: [
          {
            id: 1,
            interestPeriodId: 1,
            amount: "40",
            receivedDate: new Date("2026-05-01"),
          },
        ],
      }),
    ]);
    const summary = summarize([entry], "https://app.test");
    const row = {
      loan_id: 7,
      label: "Loan 7",
      url: "https://app.test/loans/7",
    };
    expect(summary.overdue).toEqual([
      { ...row, due_date: "2026-04-30", amount: 160 },
    ]);
    expect(entry.ledger.overdueC).toBe(16_000);
    expect(summary.due_next_30_days).toEqual([
      { ...row, due_date: "2026-06-30", amount: 1100 },
    ]);
    expect(summary).toMatchObject({
      loans_active: 1,
      principal_out: 1000,
      currency: "PHP",
    });
  });

  it("takes repaid principal off, and skips finished loans", () => {
    const paid = (amount: string) => [
      {
        id: 1,
        interestPeriodId: null,
        amount,
        receivedDate: new Date("2026-05-01"),
      },
    ];
    const summary = summarize(
      [
        owned(1, "2026-07-01", [allocation({ receivedPayments: paid("500") })]),
        owned(2, "2026-07-01", [
          allocation({ receivedPayments: paid("1100") }),
        ]),
        owned(3, "2026-05-01", [allocation()], "Completed"),
      ],
      "https://app.test",
    );
    expect(summary.loans_active).toBe(1);
    expect(summary.principal_out).toBe(600);
    expect(summary.due_next_30_days.map((row) => row.amount)).toEqual([600]);
    expect(summary.overdue).toEqual([]);
  });

  it("treats the due date itself as due, not late, and stops at 20 rows", () => {
    const today = owned(1, "2026-06-15", [allocation()]);
    const summary = summarize(
      Array.from({ length: 25 }, () => today),
      "https://app.test",
    );
    expect(summary.overdue).toEqual([]);
    expect(summary.due_next_30_days).toHaveLength(20);
  });
});
