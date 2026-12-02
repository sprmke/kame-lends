# Loan requests (`/loans/requests/[id]`, APIs)

Borrower-submitted loan drafts awaiting owner or group manager approval.

## Borrower flows

- **Request a loan:** `LoanRequestForm` on `/loans/new` when the user has targets and does not own a workspace (owners can switch to **Add loan**).
- **Borrowed list strip:** pending count and **Request a loan** when `SHOW_LOAN_REQUESTS_UI` is on.
- **Detail:** `/loans/requests/[id]` edit or withdraw while `pending`; view decision when closed.

## Owner flows

- **To review:** `/review` tab **Loan requests**.
- **Detail actions:** Approve (creates loan), Accept (money not sent yet), Reject with reason.
- **Approve dialog** collects investor, amount, sent date, and optional receipt. Proposed interest (rate and periods) comes from the request; the server also fills those fields and rejects investors or witnesses outside the workspace.

## APIs

| Method    | Path                               |
| --------- | ---------------------------------- |
| GET       | `/api/loan-requests`               |
| GET       | `/api/loan-requests/targets`       |
| POST      | `/api/loan-requests`               |
| GET/PATCH | `/api/loan-requests/[id]`          |
| POST      | `/api/loan-requests/[id]/approve`  |
| POST      | `/api/loan-requests/[id]/accept`   |
| POST      | `/api/loan-requests/[id]/reject`   |
| POST      | `/api/loan-requests/[id]/withdraw` |

## Components

| Component | Path                                                               |
| --------- | ------------------------------------------------------------------ |
| Form      | `src/lib/components/loan-requests/LoanRequestForm.svelte`          |
| Status    | `src/lib/components/loan-requests/LoanRequestStatusBadge.svelte`   |
| Approve   | `src/lib/components/loan-requests/ApproveLoanRequestDialog.svelte` |
| Reject    | `src/lib/components/loan-requests/RejectLoanRequestDialog.svelte`  |

## Server

- State rules: `src/lib/loan-requests/state.ts`
- Access: `src/lib/server/loan-requests/access.ts`
- Group delete withdraws pending requests: `withdrawRequestsForDeletedGroup` in `src/routes/api/groups/[id]/+server.ts`
