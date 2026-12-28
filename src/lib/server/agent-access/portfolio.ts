/** Totals and due dates for loans the user owns, from the one money engine. */
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "$lib/server/db";
import { loanInvestors, loans, receivedPayments } from "$lib/server/db/schema";
import {
  addDaysToKey,
  isAfterDueDate,
  todayKey,
} from "$lib/dates/business-date";
import { addC, centavosToPesos, toCentavos } from "$lib/money/centavos";
import { buildLoanLedger, sumLedgers } from "$lib/money/ledger";
import type { LoanLedger } from "$lib/money/ledger";

const SUMMARY_DAYS = 30;
const SUMMARY_ROWS = 20;

export async function loadOwnedLoans(userId: string) {
  const rows = await db.query.loans.findMany({
    where: and(eq(loans.userId, userId), isNull(loans.deletedAt)),
    orderBy: [desc(loans.createdAt)],
    columns: {
      id: true,
      loanName: true,
      type: true,
      status: true,
      dueDate: true,
      statusOverride: true,
    },
    with: {
      borrower: { columns: { id: true, name: true } },
      loanWitnesses: { columns: { witnessId: true } },
      loanInvestors: {
        where: isNull(loanInvestors.deletedAt),
        columns: {
          id: true,
          investorId: true,
          amount: true,
          interestRate: true,
          interestType: true,
          sentDate: true,
          isPaid: true,
          hasMultipleInterest: true,
        },
        with: {
          investor: { columns: { id: true, name: true } },
          interestPeriods: true,
          receivedPayments: {
            where: isNull(receivedPayments.deletedAt),
            columns: {
              id: true,
              interestPeriodId: true,
              amount: true,
              receivedDate: true,
            },
          },
        },
      },
    },
  });
  return rows.map((loan) => ({
    loan,
    ledger: buildLoanLedger(loan, {
      statusOverride: loan.statusOverride === "Completed" ? "Completed" : null,
    }),
  }));
}

export type OwnedLoan = Awaited<ReturnType<typeof loadOwnedLoans>>[number];

/** Money sent out and not yet paid back. Unsent allocations do not count. */
function principalOutC({ loan, ledger }: OwnedLoan): number {
  if (ledger.status === "Completed") return 0;
  return addC(
    ...ledger.investors.map((investor) => {
      const sentC = addC(
        ...loan.loanInvestors
          .filter((row) => row.investorId === investor.investorId && row.isPaid)
          .map((row) => toCentavos(row.amount)),
      );
      return Math.max(sentC - investor.principalPaidC, 0);
    }),
  );
}

/** What is still unpaid on each due date: open interest, then principal. */
export function openDues(ledger: LoanLedger): Map<string, number> {
  const dues = new Map<string, number>();
  if (ledger.status === "Completed") return dues;
  const add = (dateKey: string, amountC: number) => {
    if (amountC > 0) dues.set(dateKey, (dues.get(dateKey) ?? 0) + amountC);
  };
  for (const investor of ledger.investors) {
    if (investor.periods.length === 0) {
      add(ledger.dueDateKey, investor.balanceC);
      continue;
    }
    for (const period of investor.periods) {
      add(period.dueDateKey, period.remainingC);
    }
    add(ledger.dueDateKey, investor.capitalC - investor.principalPaidC);
  }
  return dues;
}

export interface DueRow {
  loan_id: number;
  label: string;
  due_date: string;
  amount: number;
  url: string;
}

function dueRow(
  { loan }: OwnedLoan,
  dueDate: string,
  amountC: number,
  origin: string,
): DueRow {
  return {
    loan_id: loan.id,
    label: loan.loanName,
    due_date: dueDate,
    amount: centavosToPesos(amountC),
    url: `${origin}/loans/${loan.id}`,
  };
}

const byDueDate = (left: DueRow, right: DueRow) =>
  left.due_date.localeCompare(right.due_date) || left.loan_id - right.loan_id;

export function upcomingDues(
  owned: OwnedLoan[],
  days: number,
  origin: string,
): DueRow[] {
  const today = todayKey();
  const last = addDaysToKey(today, days);
  return owned
    .flatMap((entry) =>
      [...openDues(entry.ledger)]
        .filter(([dateKey]) => dateKey >= today && dateKey <= last)
        .map(([dateKey, amountC]) => dueRow(entry, dateKey, amountC, origin)),
    )
    .sort(byDueDate);
}

/** One row per late loan: its oldest late date and everything late so far. */
export function overdueLoans(owned: OwnedLoan[], origin: string): DueRow[] {
  const today = todayKey();
  return owned
    .flatMap((entry) => {
      const late = [...openDues(entry.ledger)].filter(([dateKey]) =>
        isAfterDueDate(dateKey, today),
      );
      if (late.length === 0) return [];
      const oldest = late.map(([dateKey]) => dateKey).sort()[0];
      const totalC = addC(...late.map(([, amountC]) => amountC));
      return [dueRow(entry, oldest, totalC, origin)];
    })
    .sort(byDueDate);
}

export function summarize(owned: OwnedLoan[], origin: string) {
  return {
    as_of: new Date().toISOString(),
    loans_active: owned.filter(({ ledger }) => ledger.status !== "Completed")
      .length,
    principal_out: centavosToPesos(addC(...owned.map(principalOutC))),
    due_next_30_days: upcomingDues(owned, SUMMARY_DAYS, origin).slice(
      0,
      SUMMARY_ROWS,
    ),
    overdue: overdueLoans(owned, origin).slice(0, SUMMARY_ROWS),
    currency: "PHP",
  };
}

export function portfolioTotals(owned: OwnedLoan[]) {
  const all = sumLedgers(owned.map(({ ledger }) => ledger));
  const open = sumLedgers(
    owned
      .map(({ ledger }) => ledger)
      .filter((ledger) => ledger.status !== "Completed"),
  );
  const byStatus: Record<string, number> = {};
  for (const { ledger } of owned) {
    byStatus[ledger.status] = (byStatus[ledger.status] ?? 0) + 1;
  }
  return {
    as_of: new Date().toISOString(),
    currency: "PHP",
    loans: owned.length,
    by_status: byStatus,
    principal_out: centavosToPesos(addC(...owned.map(principalOutC))),
    interest_expected: centavosToPesos(all.interestExpectedC),
    received: centavosToPesos(all.receivedC),
    balance: centavosToPesos(open.balanceC),
    overdue: centavosToPesos(open.overdueC),
  };
}
