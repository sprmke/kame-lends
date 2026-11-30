/**
 * Propose how a borrower payment should be recorded across funding rows.
 * Oldest open interest first, then principal (D-13/D-14). Centavo remainder
 * lands on the largest remaining row so the split always sums exactly.
 */
import { addC, minC, subC } from "$lib/money/centavos";
import type { LoanLedger } from "$lib/money/ledger";

export type PaymentSplitPurpose =
  "next_due" | "interest_period" | "payoff" | "other";

export type ProposedPaymentSplitRow = {
  loanInvestorId: number;
  investorId: number;
  investorName: string;
  interestPeriodId: number | null;
  amountC: number;
};

export type ProposePaymentSplitOptions = {
  /** Target a specific interest period when purpose is interest_period. */
  interestPeriodId?: number | null;
  purpose?: PaymentSplitPurpose;
};

function activeInvestors(ledger: LoanLedger) {
  return ledger.investors.filter((investor) => investor.balanceC > 0);
}

/**
 * Build a split that sums exactly to `amountC` and never exceeds any
 * investor's remaining balance.
 */
export function proposePaymentSplit(
  ledger: LoanLedger,
  amountC: number,
  options: ProposePaymentSplitOptions = {},
): ProposedPaymentSplitRow[] {
  if (!Number.isFinite(amountC) || amountC <= 0) return [];

  const investors = activeInvestors(ledger);
  if (investors.length === 0) return [];

  const totalBalanceC = addC(...investors.map((row) => row.balanceC));
  let remainingC = minC(amountC, totalBalanceC);
  if (remainingC <= 0) return [];

  const rows: ProposedPaymentSplitRow[] = [];
  const purpose = options.purpose ?? "next_due";
  const targetPeriodId = options.interestPeriodId ?? null;

  // 1) Linked period first when requested.
  if (purpose === "interest_period" && targetPeriodId != null) {
    for (const investor of investors) {
      if (remainingC <= 0) break;
      const period = investor.periods.find(
        (item) => item.id === targetPeriodId,
      );
      if (!period || period.remainingC <= 0) continue;
      const takeC = minC(
        remainingC,
        minC(period.remainingC, investor.balanceC),
      );
      if (takeC <= 0) continue;
      const allocationId = investor.allocationIds[0];
      if (!allocationId) continue;
      rows.push({
        loanInvestorId: allocationId,
        investorId: investor.investorId,
        investorName: investor.name,
        interestPeriodId: targetPeriodId,
        amountC: takeC,
      });
      remainingC = subC(remainingC, takeC);
    }
  }

  // 2) Oldest open interest across investors (by due date, then investor id).
  if (remainingC > 0 && purpose !== "interest_period") {
    const openPeriods = investors
      .flatMap((investor) =>
        investor.periods
          .filter((period) => period.remainingC > 0)
          .map((period) => ({
            investor,
            period,
            allocationId: investor.allocationIds[0] ?? null,
          })),
      )
      .filter((row) => row.allocationId != null)
      .sort((a, b) => {
        const byDate = a.period.dueDateKey.localeCompare(b.period.dueDateKey);
        if (byDate !== 0) return byDate;
        return a.investor.investorId - b.investor.investorId;
      });

    for (const { investor, period, allocationId } of openPeriods) {
      if (remainingC <= 0) break;
      if (!allocationId) continue;
      const already = rows
        .filter(
          (row) =>
            row.loanInvestorId === allocationId &&
            row.interestPeriodId === period.id,
        )
        .reduce((sum, row) => addC(sum, row.amountC), 0);
      const investorTaken = rows
        .filter((row) => row.investorId === investor.investorId)
        .reduce((sum, row) => addC(sum, row.amountC), 0);
      const investorLeftC = subC(investor.balanceC, investorTaken);
      const periodLeftC = subC(period.remainingC, already);
      const takeC = minC(remainingC, minC(periodLeftC, investorLeftC));
      if (takeC <= 0) continue;
      rows.push({
        loanInvestorId: allocationId,
        investorId: investor.investorId,
        investorName: investor.name,
        interestPeriodId: period.id,
        amountC: takeC,
      });
      remainingC = subC(remainingC, takeC);
    }
  }

  // 3) Remaining amount goes to principal (unlinked) on largest balances.
  if (remainingC > 0) {
    const byBalance = [...investors].sort((a, b) => {
      const aTaken = rows
        .filter((row) => row.investorId === a.investorId)
        .reduce((sum, row) => addC(sum, row.amountC), 0);
      const bTaken = rows
        .filter((row) => row.investorId === b.investorId)
        .reduce((sum, row) => addC(sum, row.amountC), 0);
      const aLeft = subC(a.balanceC, aTaken);
      const bLeft = subC(b.balanceC, bTaken);
      if (bLeft !== aLeft) return bLeft - aLeft;
      return a.investorId - b.investorId;
    });

    for (const investor of byBalance) {
      if (remainingC <= 0) break;
      const allocationId = investor.allocationIds[0];
      if (!allocationId) continue;
      const taken = rows
        .filter((row) => row.investorId === investor.investorId)
        .reduce((sum, row) => addC(sum, row.amountC), 0);
      const leftC = subC(investor.balanceC, taken);
      const takeC = minC(remainingC, leftC);
      if (takeC <= 0) continue;
      rows.push({
        loanInvestorId: allocationId,
        investorId: investor.investorId,
        investorName: investor.name,
        interestPeriodId: null,
        amountC: takeC,
      });
      remainingC = subC(remainingC, takeC);
    }
  }

  // Merge identical keys and ensure exact sum via largest-row remainder fix.
  const merged = new Map<string, ProposedPaymentSplitRow>();
  for (const row of rows) {
    const key = `${row.loanInvestorId}:${row.interestPeriodId ?? "null"}`;
    const existing = merged.get(key);
    if (existing) {
      existing.amountC = addC(existing.amountC, row.amountC);
    } else {
      merged.set(key, { ...row });
    }
  }
  const result = [...merged.values()].filter((row) => row.amountC > 0);
  const sumC = addC(...result.map((row) => row.amountC));
  const targetC = minC(amountC, totalBalanceC);
  const driftC = subC(targetC, sumC);
  if (driftC !== 0 && result.length > 0) {
    result.sort((a, b) => b.amountC - a.amountC);
    result[0] = {
      ...result[0],
      amountC: addC(result[0].amountC, driftC),
    };
  }
  return result.filter((row) => row.amountC > 0);
}

export function paymentSplitSumsTo(
  rows: ProposedPaymentSplitRow[],
  amountC: number,
): boolean {
  return addC(...rows.map((row) => row.amountC)) === amountC;
}
