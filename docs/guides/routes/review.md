# `/review`

Shared inbox for workspace owners: loan requests and borrower payment submissions. Confirming a payment writes real `received_payments` rows (with interest-period links from the split proposal), then runs the same group activity path as a manual payment. Each row gets the same checks as a manual payment (period on that lender's schedule for this loan, lender balance, period interest); a split that fails one shows its message as an error toast and nothing is written.

## Access

- Signed-in users when `SHOW_LOAN_REQUESTS_UI` and/or `SHOW_BORROWER_PAYMENTS_UI` is on.
- Nav item **To review** with badge from `countPendingReviewItems` in root layout load.
- Borrowers use `/loans/requests/[id]` and **I paid** on loan detail, not this page, for their own submits.

## UI

- Tabs **Loan requests** and **Payments** when both flags are on.
- Status chips: Pending (requests include `accepted`), Approved, Rejected, Withdrawn, All.
- Rows link to `/loans/requests/[id]` or open `ConfirmPaymentDialog` for pending payments.

## Server

| Piece        | Path                                                                 |
| ------------ | -------------------------------------------------------------------- |
| Page load    | `src/routes/review/+page.server.ts`                                  |
| Counts (nav) | `src/lib/server/loan-requests/access.ts` (`countPendingReviewItems`) |
| Review API   | `src/routes/api/review/+server.ts`                                   |
