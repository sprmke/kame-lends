/**
 * Pure transition rules for loan_requests.
 * Server routes call these before the guarded UPDATE.
 */

export const LOAN_REQUEST_STATUSES = [
  "pending",
  "accepted",
  "approved",
  "rejected",
  "withdrawn",
] as const;

export type LoanRequestStatus = (typeof LOAN_REQUEST_STATUSES)[number];

export type LoanRequestAction =
  | "edit"
  | "withdraw"
  | "accept"
  | "approve"
  | "reject"
  | "acknowledge_funds"
  | "dispute_funds";

const ALLOWED: Record<LoanRequestAction, readonly LoanRequestStatus[]> = {
  edit: ["pending"],
  withdraw: ["pending", "accepted"],
  accept: ["pending"],
  approve: ["pending", "accepted"],
  reject: ["pending", "accepted"],
  acknowledge_funds: ["approved"],
  dispute_funds: ["approved"],
};

export function canTransition(
  status: LoanRequestStatus,
  action: LoanRequestAction,
): boolean {
  return ALLOWED[action].includes(status);
}

export function nextStatus(
  status: LoanRequestStatus,
  action: LoanRequestAction,
): LoanRequestStatus | null {
  if (!canTransition(status, action)) return null;
  switch (action) {
    case "edit":
      return "pending";
    case "withdraw":
      return "withdrawn";
    case "accept":
      return "accepted";
    case "approve":
      return "approved";
    case "reject":
      return "rejected";
    case "acknowledge_funds":
    case "dispute_funds":
      return "approved";
    default:
      return null;
  }
}

/** Days after which a pending/accepted request is flagged as stale in the UI. */
export const LOAN_REQUEST_STALE_DAYS = 7;

export function isStaleRequest(
  submittedAt: Date | string,
  now: Date = new Date(),
  staleDays = LOAN_REQUEST_STALE_DAYS,
): boolean {
  const submitted =
    submittedAt instanceof Date ? submittedAt : new Date(submittedAt);
  if (!Number.isFinite(submitted.getTime())) return false;
  const ageMs = now.getTime() - submitted.getTime();
  return ageMs >= staleDays * 24 * 60 * 60 * 1000;
}
