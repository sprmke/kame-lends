/**
 * Pure transition rules for loan_payment_submissions.
 */

export const PAYMENT_SUBMISSION_STATUSES = [
  "pending",
  "confirmed",
  "rejected",
  "withdrawn",
] as const;

export type PaymentSubmissionStatus =
  (typeof PAYMENT_SUBMISSION_STATUSES)[number];

export type PaymentSubmissionAction =
  "edit" | "withdraw" | "confirm" | "reject";

const ALLOWED: Record<
  PaymentSubmissionAction,
  readonly PaymentSubmissionStatus[]
> = {
  edit: ["pending"],
  withdraw: ["pending"],
  confirm: ["pending"],
  reject: ["pending"],
};

export function canTransitionPaymentSubmission(
  status: PaymentSubmissionStatus,
  action: PaymentSubmissionAction,
): boolean {
  return ALLOWED[action].includes(status);
}

export function nextPaymentSubmissionStatus(
  status: PaymentSubmissionStatus,
  action: PaymentSubmissionAction,
): PaymentSubmissionStatus | null {
  if (!canTransitionPaymentSubmission(status, action)) return null;
  switch (action) {
    case "edit":
      return "pending";
    case "withdraw":
      return "withdrawn";
    case "confirm":
      return "confirmed";
    case "reject":
      return "rejected";
    default:
      return null;
  }
}

/** Caps to stop spam to the owner. */
export const MAX_PENDING_SUBMISSIONS_PER_LOAN = 5;
export const MAX_SUBMISSIONS_PER_LOAN_PER_HOUR = 5;
