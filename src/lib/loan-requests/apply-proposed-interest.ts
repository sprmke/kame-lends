/**
 * Fill approve investor rows from the request's proposed interest when the
 * dialog only supplies funding fields (investor, amount, receipt, sent date).
 */
export type ProposedInterestPeriod = {
  dueDate: Date | string;
  interestRate: number;
  interestType: "rate" | "fixed";
};

export type ApproveInvestorRow = {
  investorId: number;
  amount: number;
  interestRate: number;
  interestType: "rate" | "fixed";
  sentDate: Date;
  isPaid?: boolean;
  hasMultipleInterest?: boolean;
  interestPeriods?: ProposedInterestPeriod[];
  notes?: string | null;
  receipts?: unknown;
  receiptImageUrl?: unknown;
  receiptExtractedData?: unknown;
};

export function applyProposedInterestToInvestors(input: {
  investorData: ApproveInvestorRow[];
  proposedInterestRate: number;
  proposedInterestType: "rate" | "fixed";
  proposedInterestPeriods: ProposedInterestPeriod[];
}): ApproveInvestorRow[] {
  const periods = input.proposedInterestPeriods ?? [];
  const rate = Number(input.proposedInterestRate);
  const type = input.proposedInterestType;

  return input.investorData.map((row) => {
    const hasPeriods = (row.interestPeriods?.length ?? 0) > 0;
    const hasExplicitRate = row.interestRate > 0 || hasPeriods;
    if (hasExplicitRate) return row;

    if (periods.length > 0) {
      return {
        ...row,
        interestRate: rate,
        interestType: type,
        hasMultipleInterest: true,
        interestPeriods: periods.map((period) => ({
          dueDate: period.dueDate,
          interestRate: Number(period.interestRate),
          interestType: period.interestType ?? type,
        })),
      };
    }

    return {
      ...row,
      interestRate: rate,
      interestType: type,
      hasMultipleInterest: false,
      interestPeriods: [],
    };
  });
}
