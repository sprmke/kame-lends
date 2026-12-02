import {
  paymentSplitSumsTo,
  type ProposedPaymentSplitRow,
} from "$lib/money/propose-payment-split";

/**
 * Prefer the server proposal when the client omits period links (the confirm
 * dialog shows a read-only preview and historically sent null period ids).
 */
export function resolveConfirmSplit(input: {
  clientSplit: ProposedPaymentSplitRow[] | null | undefined;
  proposed: ProposedPaymentSplitRow[];
  confirmedC: number;
}): ProposedPaymentSplitRow[] {
  if (!input.clientSplit?.length) {
    return input.proposed;
  }
  if (!paymentSplitSumsTo(input.clientSplit, input.confirmedC)) {
    return input.clientSplit;
  }
  const missingPeriods = input.clientSplit.every(
    (row) => row.interestPeriodId == null,
  );
  if (missingPeriods && input.proposed.length > 0) {
    return input.proposed;
  }
  return input.clientSplit;
}
