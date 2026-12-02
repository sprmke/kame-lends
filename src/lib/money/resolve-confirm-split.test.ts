import { describe, expect, it } from "vitest";
import { resolveConfirmSplit } from "./resolve-confirm-split";
import type { ProposedPaymentSplitRow } from "./propose-payment-split";

function row(
  partial: Partial<ProposedPaymentSplitRow> & {
    loanInvestorId: number;
    amountC: number;
  },
): ProposedPaymentSplitRow {
  return {
    investorId: partial.investorId ?? 1,
    investorName: partial.investorName ?? "Ana",
    interestPeriodId: partial.interestPeriodId ?? null,
    loanInvestorId: partial.loanInvestorId,
    amountC: partial.amountC,
  };
}

describe("resolveConfirmSplit", () => {
  const proposed = [
    row({ loanInvestorId: 10, amountC: 10000, interestPeriodId: 100 }),
  ];

  it("uses the proposal when the client sends no split", () => {
    expect(
      resolveConfirmSplit({
        clientSplit: null,
        proposed,
        confirmedC: 10000,
      }),
    ).toEqual(proposed);
  });

  it("replaces a period-less client split with the proposal", () => {
    const client = [row({ loanInvestorId: 10, amountC: 10000 })];
    expect(
      resolveConfirmSplit({
        clientSplit: client,
        proposed,
        confirmedC: 10000,
      }),
    ).toEqual(proposed);
  });

  it("keeps a client split that already has period links", () => {
    const client = [
      row({ loanInvestorId: 10, amountC: 10000, interestPeriodId: 99 }),
    ];
    expect(
      resolveConfirmSplit({
        clientSplit: client,
        proposed,
        confirmedC: 10000,
      }),
    ).toEqual(client);
  });
});
