---
title: "Borrower self-service: loan requests and payments"
status: in-progress
tags: [loans, payments, groups, borrowers, approvals, notifications]
updated: 2026-12-01
stage: in-progress
kind: plan
---

# Borrower self-service: loan requests and payments

**Status:** In progress — implementation largely complete (schemas, APIs, review inbox, payment split, notify jobs). Remaining work is QA, flags rollout, and doc polish.
**Repo:** kame-lends (SvelteKit at `src/`)

## Goal

Move the typing work to the borrower, who is the one who needs the money. The lender side only reviews and decides:
**approve or reject** a loan request, **confirm or reject** a payment. Everything the lender can do today stays
(they can still add loans and record payments by hand).

Two parts, one shared review inbox:

- **Part 1, loan requests.** The borrower prepares the loan; the lender approves (with the transfer receipt) or
  rejects.
- **Part 2, borrower payments.** The borrower records "I paid" with a receipt; the lender confirms (it then counts in
  the balance, and the loan completes on its own when fully paid) or rejects.

Each part has its own feature flag and can ship on its own. Part 2 does not need Part 1.

## Part 1 goal

A borrower can prepare a loan themselves, with or without a group. It does not become a loan right away. It becomes a
**loan request** that the lender side reviews. The lender approves it (it then becomes a normal loan with the usual
contract, signing, calendar, Telegram and email flows) or rejects it (the borrower is told, and it drops out of the
default lists). The lender stops typing loans by hand; they only check and decide.

Success looks like:

1. A borrower fills in the loan details once, picks a group (optional) and witnesses (optional), and submits.
2. The people who decide get an email, a push and a badge in the app.
3. One tap to approve (or review, adjust, approve). The loan that comes out is identical to one made with "Add loan".
4. One tap to reject with a reason. The borrower is told. Rejected requests are hidden unless you filter for them.
5. A pending or rejected request never touches money totals, the calendar, reminders, Telegram, reports, exports or the
   assistant.

## How the app works today (what this builds on)

| Fact                                                                                                                                                                                                                                                                                                                                                       | Where                                                     | Why it matters                                                                                                                                                |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Every loan belongs to a workspace: `loans.user_id` is the owner. Investors, borrowers and witnesses are contacts owned by that same workspace (`*.user_id`).                                                                                                                                                                                               | `src/lib/server/db/schema.ts`                             | A request must name **which workspace** the loan will land in, because the borrower, investor and witness contacts live there.                                |
| Party users are linked to contacts by `investors.investor_user_id`, `borrowers.borrower_user_id`, `witnesses.witness_user_id`.                                                                                                                                                                                                                             | schema, `src/lib/server/party-user.ts`                    | This is how we know which workspaces a borrower belongs to and who to notify.                                                                                 |
| Only the owner can change a loan. Party investors, borrowers and witnesses are read-only (decision D, multi-role access).                                                                                                                                                                                                                                  | `src/lib/server/access-control.ts` (`hasLoanAdminAccess`) | Today a party investor cannot create a loan in the owner's workspace. Approval rights are a real decision (see open questions).                               |
| Any signed-in user may create loans **in their own workspace** with their own contacts.                                                                                                                                                                                                                                                                    | `src/lib/server/workspace-admin.ts`, `POST /api/loans`    | A borrower clicking "Add loan" today makes a loan in a private workspace nobody else sees. That is the gap this feature closes.                               |
| `POST /api/loans` checks contacts with `validateLoanCrmOwnership`, writes loan, allocations, periods and payments in one transaction, then runs side effects: contract and signing invitations, group attach (`attachLoanToGroups` needs `hasGroupManageAccess`), smart group rules, group default witnesses, auto-sign, group outbox job, signing emails. | `src/routes/api/loans/+server.ts`                         | Approval must run the exact same path, so it has to be pulled out into a shared service first.                                                                |
| Groups: the creator manages the group. Members are derived from the parties on its loans and can see every group loan read-only.                                                                                                                                                                                                                           | `src/lib/server/group-access.ts`                          | Pending requests must **not** be group loans, or every group member (including other borrowers) would see them and calendars and Telegram would pick them up. |
| About 40 server modules read the `loans` table (lists, dashboard, calendar, reminders, Telegram, email, AI tools, money health, backups, exports, storage access). They already have to remember `deleted_at IS NULL`.                                                                                                                                     | grep `from(loans)` / `query.loans`                        | Putting requests in `loans` with a status flag means adding a second filter to all of them. One miss leaks unapproved money into totals.                      |

## Key decision: a separate `loan_requests` table

Decision: store requests in their own table, and only create a `loans` row at approval (agent default, strongly
recommended).

Why:

- Money safety by construction. Nothing that reads `loans` can see a request, so no list, total, calendar, reminder,
  Telegram digest, CSV, PDF, AI tool or health check needs to change to stay correct.
- Approval reuses the real create path, so an approved request is byte-for-byte a normal loan.
- Rejected and withdrawn requests stay out of the loans table forever. No soft-delete noise.

Rejected option: a `request_status` column on `loans`. It touches every read site, breaks the "group members see all
group loans" rule, and fires side effects (contract, invitations, calendar) too early.

## Scope

In scope:

- Borrower creates, edits, withdraws and resubmits a request, with or without a group.
- Lender side lists, reviews, edits before approving, approves, rejects with a reason.
- Witness picks on the request, applied on approval.
- Email and push notifications with preferences, a nav badge and a dashboard card.
- Requests filter with Pending, Approved, Rejected, Withdrawn; Rejected and Withdrawn hidden by default.
- Works the same with and without groups, for every persona.

Out of scope for v1 (possible next):

- File attachments on the request (collateral photos, extra IDs). v1 uses the borrower's existing party profile
  documents.
- Counter-offers that bounce back to the borrower for acceptance. v1: approver may adjust and approve, and the borrower
  is told what changed.
- Telegram messages for requests (group chats include other members; see privacy).
- Assistant tool for requests.
- Borrower-side loan templates.

## Personas and permissions

"Approver" below means the person whose workspace the loan will be created in. For a group request that is the group
manager (`loan_groups.creator_user_id`), because only the manager can attach loans to the group. For a non-group
request it is the workspace owner the borrower picked. See open question 1 about letting party investors approve.

| Persona                                          | Create request                                                                        | See request                                                            | Edit / withdraw                 | Approve / reject              | Notified on submit       | Notified on decision                                |
| ------------------------------------------------ | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- | ------------------------------- | ----------------------------- | ------------------------ | --------------------------------------------------- |
| Borrower (requester)                             | Yes, into workspaces where they are a borrower contact, or into groups they belong to | Own requests, all statuses                                             | Own, while Pending              | No                            | No (they did it)         | Yes                                                 |
| Approver (workspace owner / group manager)       | Not needed (uses normal "Add loan")                                                   | All requests to their workspace or group                               | Can adjust fields during review | Yes                           | Yes                      | No (they did it)                                    |
| Party investor in that workspace or group        | No (v1)                                                                               | Pending requests in their groups, read-only (default, open question 4) | No                              | No (default, open question 1) | FYI email/push (default) | Approved only, through the normal loan-created flow |
| Witness picked on the request                    | No                                                                                    | No until approved (default)                                            | No                              | No                            | No                       | Normal signing invite after approval                |
| Other group members (other borrowers, witnesses) | No                                                                                    | No                                                                     | No                              | No                            | No                       | See the loan after approval like any group loan     |
| Outsider                                         | No                                                                                    | No (404, never 403, so IDs do not leak)                                | No                              | No                            | No                       | No                                                  |

Rules that follow:

- **Route by target, not by global role.** "Add loan" inside a workspace you own or a group you manage creates a loan
  directly, exactly as today. "Add loan" anywhere you are only a party (Borrowed page, a group you do not manage)
  opens the request form. `users.role` is only a nav hint and must not decide this.
- A person who is both an owner and a borrower elsewhere sees both: "Add loan" for their workspace, "Request a loan"
  in their borrower contexts.
- The approver can never be the requester. If someone is both (owner requesting in their own workspace), they simply
  use "Add loan".
- A pending request grants no access to anything else: no loan, no group membership, no "Borrower" role label in
  Settings (`loadPartyActivityRoles` stays loan-based).

## Data model

New migration `db/migrations/<next>_loan_requests.sql` (next free number after `0046`, taking the shared preferences migration into account; never edit shipped migrations), Drizzle schema
in `src/lib/server/db/schema.ts`.

`loan_request_status` enum: `pending`, `accepted`, `approved`, `rejected`, `withdrawn`. `accepted` means "yes, the
money is coming" with no loan yet; `approved` means the transfer is recorded and the loan exists (see "Transfer receipt
at approval").

`loan_requests`:

| Column                                                   | Type                           | Notes                                                                                                                                                     |
| -------------------------------------------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                                                     | serial pk                      |                                                                                                                                                           |
| `workspace_owner_user_id`                                | text fk users, cascade         | Future `loans.user_id`. Fixed at submit.                                                                                                                  |
| `requester_user_id`                                      | text fk users, cascade         | The borrower's account.                                                                                                                                   |
| `group_id`                                               | int fk loan_groups, set null   | Null for non-group requests. See edge cases for group deletion.                                                                                           |
| `borrower_id`                                            | int fk borrowers, set null     | Borrower contact in the target workspace when it already exists. Resolved again at approval.                                                              |
| `status`                                                 | enum, default `pending`        |                                                                                                                                                           |
| `loan_name`, `type`, `due_date`, `free_lot_sqm`, `notes` | same types as `loans`          | Columns, not JSON, so lists can sort and filter.                                                                                                          |
| `requested_amount`                                       | decimal(15,2)                  | Must be > 0.                                                                                                                                              |
| `proposed_interest_type`, `proposed_interest_rate`       | interest_type, decimal(15,2)   | Borrower's proposal.                                                                                                                                      |
| `payload`                                                | jsonb                          | Versioned draft: proposed interest periods, preferred investors (optional), witness picks, borrower message. Parsed with a zod schema, never trusted raw. |
| `payload_version`                                        | int, default 1                 | For future shape changes.                                                                                                                                 |
| `version`                                                | int, default 1                 | Bumped on every edit. Optimistic locking for edit vs approve races.                                                                                       |
| `decided_by_user_id`                                     | text fk users, set null        |                                                                                                                                                           |
| `accepted_at`                                            | timestamp                      | Set when the approver accepts before sending money.                                                                                                       |
| `decided_at`                                             | timestamp                      |                                                                                                                                                           |
| `funds_acknowledged_at`                                  | timestamp                      | Borrower tapped "I received the money" after approval (optional).                                                                                         |
| `funds_disputed_at`                                      | timestamp                      | Borrower tapped "Not received yet"; the approver is told.                                                                                                 |
| `decision_reason`                                        | text                           | Required on reject (default), optional note on approve.                                                                                                   |
| `approval_changes`                                       | jsonb                          | Field-level diff between the request and what was approved, shown to the borrower.                                                                        |
| `approved_loan_id`                                       | int fk loans, set null, unique | Link to the created loan.                                                                                                                                 |
| `submitted_at`, `created_at`, `updated_at`               | timestamps                     |                                                                                                                                                           |

Indexes: `(workspace_owner_user_id, status)`, `(requester_user_id, status)`, `(group_id, status)`, unique
`approved_loan_id`.

Check constraints: `status = 'approved'` requires `approved_loan_id` and `decided_at`; `status = 'rejected'` requires
`decided_at`.

Preference columns (shared task 1, in its own migration):

- `user_email_preferences.notify_review_items boolean not null default true`
- `user_push_preferences.notify_review_items boolean not null default true`

History: record submit, edit, withdraw, approve, reject with `recordMoneyAudit` using `entityType: "loan_request"`
(`money_audit_events.entity_type` is free text, so no enum change). The approval also writes the normal `loan` create
audit row.

## State machine

```mermaid
stateDiagram-v2
  [*] --> pending: borrower submits
  pending --> pending: borrower edits (version + 1)
  pending --> withdrawn: borrower withdraws
  pending --> approved: approver approves with transfer receipt (creates loan)
  pending --> accepted: approver accepts, money not sent yet
  accepted --> approved: approver uploads transfer receipt (creates loan)
  accepted --> rejected: approver cancels (reason)
  accepted --> withdrawn: borrower withdraws before the transfer
  pending --> rejected: approver rejects (reason)
  rejected --> [*]
  withdrawn --> [*]
  approved --> [*]
```

- Only `pending` and `accepted` can change, and the borrower can edit only while `pending`. Every transition is one
  guarded update:
  `UPDATE loan_requests SET ... WHERE id = $1 AND status = $expected AND version = $2 RETURNING *`. Zero rows means
  someone else got there first or the request changed; return 409 with a clear message.
- "Resubmit" on a rejected or withdrawn request makes a **new** request prefilled from the old one. History stays
  intact.
- Pure transition rules live in `src/lib/loan-requests/state.ts` with unit tests.

## Flows

### Borrower submits (no group)

1. Borrower opens "Request a loan" from Borrowed, the dashboard quick action or "Add loan" when they own no workspace.
2. Lender picker: workspaces where `borrowers.borrower_user_id = me`, shown by the owner's name. One option is
   preselected. Zero options: show an empty state ("Ask your lender to add you as a borrower first"), see open
   question 3.
3. Form: loan name, type, amount, due date, proposed interest (single rate or periods, reusing
   `MultipleInterestManager`), lot size for Lot Title, message, witnesses (optional, up to two).
4. Submit with an idempotency key. Server validates, stores, queues notifications.

### Borrower submits (in a group)

Same form opened from the group hub, with the group preselected and locked. Target workspace is the group manager's.
Allowed when the requester is a member of the group (`loan_group_members`). The witness picker offers the group's
default witnesses first.

### Approver reviews

1. Notification links to `/loans/requests/[id]`.
2. Page shows the request, borrower profile completeness (ID, signature), witness picks, group, age, and any earlier
   requests from the same borrower.
3. **Approve**: a short dialog asks only what the borrower cannot know: which investor contact(s) fund it and how
   much (default: the approver's own investor contact for the full amount), and **the transfer receipt for each
   funding row**. The receipt upload runs the existing AI receipt scan to fill the sent date and amount. If the
   request is complete, that is one upload and one tap.
4. **Accept, send later**: when the money has not been sent yet, the approver taps "Accept". The borrower hears
   "Approved, transfer coming". No loan exists yet. When the money goes out, the approver opens the request, uploads
   the receipt, and the loan is created. See "Transfer receipt at approval".
5. **Review and edit**: opens the normal `LoanForm` prefilled from the request (like loan templates and duplicate do)
   in "approve request" mode. Saving creates the loan and marks the request approved.
6. **Reject**: reason required (short text, presets like "Amount too high", "Missing documents").

### Transfer receipt at approval

Conflict found: "Add loan" already **requires** a receipt for every principal disbursement
(`disbursementReceiptError` in `src/lib/payment-receipts.ts`, enforced in `POST /api/loans`). Approving without a
receipt would create the only loans in the app with no proof of transfer, and it would need a special exception in the
shared create path.

Decision: keep the receipt required for the loan to exist, and make it optional **at the moment of saying yes** through
the `accepted` state (agent default, open question 5):

- Money already sent: approve with the receipt in one step. Loan created with `is_paid = true` and the sent date from
  the receipt.
- Money not sent yet: "Accept". The request stays out of `loans` (so no balances, reminders, calendar or Telegram),
  and the borrower knows it is coming. Uploading the receipt later creates the loan.
- After the loan exists, the borrower sees the transfer receipt on the loan (existing storage rules already allow
  borrowers to read receipts on loans they can view) and can tap "I received the money" or "Not received yet". The
  second one notifies the approver. This is an acknowledgement only; it changes no money.
- Several funding rows (several investors): one receipt per row, same as "Add loan".
- Receipt amount differs from the allocation amount: warning, not a block (fees, split transfers).
- A constant `REQUIRE_TRANSFER_RECEIPT_ON_APPROVAL` is not needed with this design; if you choose the "optional, no
  receipt" option instead, the shared create path gets an `allowMissingDisbursementReceipt` flag used only by approval.

### Approval on the server

One request, `POST /api/loan-requests/[id]/approve`, idempotency key required:

1. Load request and check approver rights. Check `version` matches what the approver saw.
2. Resolve contacts in the target workspace:
   - Borrower: `borrowers` row with `user_id = owner` and `borrower_user_id = requester`; else match by email; else
     create one from the requester's party profile (`src/lib/server/party-profile.ts`,
     `ensureMissingPartyRoles`). Name collision with a different person: stop and ask the approver to choose a
     contact in the review form.
   - Witnesses: same pattern (`witness_user_id`, then email, then create). Never create duplicates.
   - Investors: from the approve dialog (owned contacts only, `validateLoanCrmOwnership` still applies).
3. Build the normal loan write payload with the transfer receipts on each funding row, re-validate with
   `loanWriteSchema` and `disbursementReceiptError` (dates may have gone stale). Receipt refs must be storage refs
   uploaded by the approver (`uploads/<approverId>/...`), never another user's object.
4. In one transaction: guarded status update to `approved`, create the loan through the shared service, set
   `approved_loan_id`, write audit rows. If anything fails the request stays `pending`.
5. After commit, run the same side effects as `POST /api/loans`: contract and invitations, attach to the request's
   group (actor is the manager, so `attachLoanToGroups` passes), smart rules, group default witnesses (filling only
   empty slots so borrower picks win), auto-sign, `enqueueGroupLoanChanged` with a `loan_created` activity, signing
   emails. Then the "request approved" notification to the borrower.

## Notifications

| Event                            | Who                                        | Channel                     | Notes                                                                                      |
| -------------------------------- | ------------------------------------------ | --------------------------- | ------------------------------------------------------------------------------------------ |
| Submitted                        | Approver                                   | Email + push + nav badge    | Respect `notify_review_items` and `include_amounts`.                                       |
| Submitted                        | Party investors of that group or workspace | Email + push (FYI)          | Default on, open question 4.                                                               |
| Edited while pending             | Approver                                   | Badge only                  | No email per edit, to avoid spam.                                                          |
| Withdrawn                        | Approver                                   | Badge clears                | No email.                                                                                  |
| Approved                         | Borrower                                   | Email + push                | Includes "approved with changes" list from `approval_changes`.                             |
| Approved                         | Everyone on the new loan                   | Existing loan-created flows | Signing invitations, group activity email, Telegram `loan_created`, calendar. Nothing new. |
| Accepted (money not sent yet)    | Borrower                                   | Email + push                | "Approved, transfer coming."                                                               |
| Rejected                         | Borrower                                   | Email + push                | Includes the reason.                                                                       |
| Borrower says "Not received yet" | Approver                                   | Email + push                | Links to the loan's transfer receipt.                                                      |
| Pending for 7+ days              | Approver                                   | Daily email digest line     | Possible next; reuse the reminders cron.                                                   |

Implementation notes:

- Send through the existing job outbox (`src/lib/server/jobs/queue.ts`, new kind `loan_request.notify`) and
  `scheduleDrain`, never inside the request mutation, so a mail failure never fails a submit or approval.
- Email fingerprint `loan_request:<id>:<event>:<version>` in `email_notification_log` for dedupe.
- Never email the actor.
- No Telegram for submitted or rejected requests (group chats contain other borrowers; a rejection is private).

## UI surfaces

All behind a new flag `SHOW_LOAN_REQUESTS_UI` in `src/lib/feature-flags.ts`. Follow `mobile-responsive` (sheets on
phone) and `overlay-performance` for every dialog.

| Surface                                                                              | Change                                                                                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/review` "To review" page (new, shared with Part 2)                                 | One inbox for the lender side with two tabs: **Loan requests** and **Payments**. Each shows a count. Status chips: Pending and Accepted (default), Approved, Rejected, Withdrawn, All. Rejected and Withdrawn hidden by default. Requests are their own table, never mixed into loan rows or `LoanListSummaryCards`. |
| `/loans` scope tabs (`src/lib/loans/loan-list-scope-nav.ts`, `LoanScopeTabs.svelte`) | No new tab. A small "N waiting for review" link to `/review` when there is something to review.                                                                                                                                                                                                                      |
| `/loans/requests/[id]` (new)                                                         | Detail, history timeline, actions by persona. Approved shows a link to the loan; if that loan was later deleted, say so.                                                                                                                                                                                             |
| `/loans/new`                                                                         | If the user owns no workspace and is a borrower somewhere, show the request form instead of the loan form. Owners see the normal form plus a link to "Request a loan" when they are also a borrower somewhere.                                                                                                       |
| `/borrowed`                                                                          | "My requests" strip with pending ones and a "Request a loan" button.                                                                                                                                                                                                                                                 |
| `/groups/[id]` hub                                                                   | "Requests" section for the manager and (default) investors, with count. Members who are borrowers see only their own requests and a "Request a loan in this group" button. Manager's "Add loan" unchanged.                                                                                                           |
| Dashboard (`src/lib/server/dashboard-data.ts`, `src/lib/dashboard-quick-actions.ts`) | "Loan requests waiting" card for approvers; "Request a loan" quick action for borrower-only users.                                                                                                                                                                                                                   |
| Nav (`src/lib/nav/app-nav.ts`)                                                       | "To review" item with one badge counting pending requests plus pending payments. New capability `hasReviewItems`.                                                                                                                                                                                                    |
| Loan detail                                                                          | Small line "Requested by X on <date>, approved by Y" when the loan came from a request.                                                                                                                                                                                                                              |
| Settings                                                                             | Email and push toggles "Loan requests".                                                                                                                                                                                                                                                                              |
| New components                                                                       | `src/lib/components/loan-requests/` : `LoanRequestForm.svelte` (reuses `LoanBasicsSection`, `MultipleInterestManager`, witness picker), `LoanRequestsTable.svelte`, `LoanRequestStatusBadge.svelte`, `ApproveLoanRequestDialog.svelte`, `RejectLoanRequestDialog.svelte`.                                            |

## Connected modules checklist

Every module that could be affected, and what to do. "No change" items still need a test that proves a pending
request does not show up.

| Module                                                                                                  | Action                                                                                                                                                                                                          |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/routes/api/loans/+server.ts`                                                                       | Extract the create body into `src/lib/server/loans/create-loan.ts` (`createLoan({ ownerUserId, actorUserId, input })` + `runLoanCreatedSideEffects`). No behavior change. Both "Add loan" and approval call it. |
| `src/lib/schemas/loan.ts`                                                                               | New `loanRequestWriteSchema` (borrower fields only) and `loanRequestPayloadSchema` (jsonb). Shared date rules (sent date and periods not after due date).                                                       |
| `src/lib/server/access-control.ts`                                                                      | New `hasLoanRequestViewAccess`, `hasLoanRequestDecideAccess`, `listRequestTargetsForUser`. `hasLoanViewAccess` unchanged.                                                                                       |
| `src/lib/server/group-access.ts`                                                                        | Group delete: decide pending requests (see edge cases). Membership recompute unaffected because requests are not loans.                                                                                         |
| `src/lib/server/loan-group-attach.ts`                                                                   | Approval calls it with the manager as actor. Add a test for a group whose manager changed or was deleted.                                                                                                       |
| `src/lib/server/groups/apply-default-witnesses.ts`                                                      | Confirm it fills empty slots only; if not, add a "keep existing witnesses" mode. Test.                                                                                                                          |
| `src/lib/server/loan-contract-persistence.ts`, `signing/auto-attach.ts`                                 | No change; run only after approval.                                                                                                                                                                             |
| `src/lib/server/cached-data.ts`, `cache-invalidation.ts`, `cache-epoch.ts`                              | New `getCachedLoanRequests(userId, filter)` and `invalidateLoanRequestData()`. Approval also calls `invalidateLoanData()`.                                                                                      |
| `src/lib/server/party-directory.ts`, `party-user.ts`, `party-profile.ts`                                | Reuse for find-or-create of borrower and witness contacts on approval.                                                                                                                                          |
| `src/lib/server/account-roles.ts`                                                                       | No change. Add a test: a pending request alone does not add "Borrower".                                                                                                                                         |
| `src/lib/server/email/*`                                                                                | New templates in `notifications.ts` (`renderEventEmail` kinds or a small new renderer), recipients helper, preferences.                                                                                         |
| `src/lib/server/push/*`                                                                                 | New `sendLoanRequestPush`, respects `notify_review_items`.                                                                                                                                                      |
| `src/lib/server/jobs/queue.ts`, `handlers.ts`                                                           | New job kind and handler.                                                                                                                                                                                       |
| `src/lib/server/telegram/*`                                                                             | No change. Test that nothing is sent for pending or rejected requests.                                                                                                                                          |
| `src/lib/server/group-calendar.ts`, calendar sync                                                       | No change. Test: request not on any calendar before approval.                                                                                                                                                   |
| `src/lib/server/email/reminders.ts`, cron `reminders`, `loan-status`, `signing-reminders`               | No change. Test: requests not included.                                                                                                                                                                         |
| `src/lib/server/dashboard-data.ts`, `loan-list-summary.ts`, `money/health-checks.ts`, `money-health.ts` | Totals unchanged. Add a health check: every approved request points to an existing loan; no pending request older than 90 days (warning).                                                                       |
| `src/lib/server/ai/tools/*`, `assistant/viewer-data.ts`                                                 | No change in v1. Test: portfolio summary ignores requests.                                                                                                                                                      |
| `src/routes/api/export/*`, `src/lib/server/pdf/*`                                                       | No change.                                                                                                                                                                                                      |
| `src/lib/server/backup-data.ts`                                                                         | Include `loan_requests` in backups.                                                                                                                                                                             |
| `src/routes/api/e2e/cleanup/+server.ts`                                                                 | Delete test requests.                                                                                                                                                                                           |
| `src/lib/server/storage/access.ts`                                                                      | No change in v1 (no attachments). Approver may view the requester's party profile ID only through existing rules; verify.                                                                                       |
| `src/lib/server/rate-limit.ts`, `idempotency.ts`, `same-origin.ts`                                      | New POST routes use all three. Limit: for example 10 submits per user per hour.                                                                                                                                 |
| `src/service-worker.ts`, `src/lib/pwa/**`                                                               | Request mutations network-only; offline shows "You are offline, try again". Requests list may be cached read-only like loans.                                                                                   |
| `src/lib/server/authorization-matrix.integration.test.ts`                                               | Add every new route for every persona.                                                                                                                                                                          |
| `src/lib/nav/app-nav.ts`, `page-descriptions.ts`                                                        | New tab, badge, descriptions.                                                                                                                                                                                   |

## API

All under `src/routes/api/loan-requests/`:

| Method and path                                 | Who                             | Purpose                                                                                    |
| ----------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------ |
| `GET /api/loan-requests?status=&groupId=&role=` | Requester, approver, (investor) | List, default `status=pending`.                                                            |
| `GET /api/loan-requests/targets`                | Borrower                        | Workspaces and groups they can request into, plus visible witness options.                 |
| `POST /api/loan-requests`                       | Borrower                        | Create. Idempotency key. Rate limited.                                                     |
| `GET /api/loan-requests/[id]`                   | Viewer                          | Detail and history. 404 for no access.                                                     |
| `PATCH /api/loan-requests/[id]`                 | Requester, pending only         | Edit. Requires `version`.                                                                  |
| `POST /api/loan-requests/[id]/withdraw`         | Requester                       | Withdraw.                                                                                  |
| `POST /api/loan-requests/[id]/approve`          | Approver                        | Approve with funding fields, optional edits, `version`, idempotency key. Returns `loanId`. |
| `POST /api/loan-requests/[id]/reject`           | Approver                        | Reject with reason and `version`.                                                          |

Page loaders: `src/routes/loans/requests/[id]/+page.server.ts`; requests tab data in `src/routes/loans/+page.server.ts`.

## Edge cases

Identity and targets

1. Borrower is a contact in two workspaces: picker shows both; the request is fixed to one.
2. Borrower is linked to no workspace and no group: no target. Empty state (open question 3).
3. Borrower contact deleted or unlinked from the requester after submit: approval re-resolves and offers to create the
   contact again.
4. Borrower contact name clash in the target workspace (unique `lower(name)` per workspace) with a different email:
   approval stops and asks the approver to pick or rename. Never silently merge two people.
5. Requester account deleted: cascade deletes their requests. Approved loans stay (the loan only links back with
   `set null`).
6. Owner requests in their own workspace: not offered; they use "Add loan".
7. Requester is also an investor in the same group: still a request (they are the borrower on it).

Groups

8. Group deleted while a request is pending: default, mark the request `withdrawn` with reason "Group was deleted"
   and tell the borrower (the target manager may no longer want it). Alternative: keep it as a non-group request.
9. Requester stops being a group member while pending (their only loan left the group): request stays visible to the
   approver; approval still allowed.
10. Group manager changes (if that ever becomes possible): the request follows the group's current manager at decision
    time, but the target workspace is fixed at submit. If they differ, block approval with a clear message.
11. Smart group rules on approval may add the new loan to more groups than the borrower picked. Same as today for
    "Add loan"; mention it on the approve dialog when a rule matches.
12. Group default witnesses plus borrower picks exceed two slots: borrower picks first, defaults fill the rest, the
    approver can change them.
13. Other borrowers in the group never see someone else's request, also not in group counts, chips or the group
    calendar.

Money and dates

14. Due date passes while pending: approval fails validation and opens "Review and edit" with the date highlighted.
15. Sent date after due date, interest periods after due date: same validation as `loanWriteSchema`.
16. Approver changes the amount, rate or due date: allowed; the change list is stored and sent to the borrower.
17. Amount zero, negative, non-numeric, more than 2 decimals: rejected at submit.
18. Fixed versus rate interest: proposed type carried through unchanged unless edited.
19. Pending requests are excluded from every total by design; add tests for dashboard, lists, investor detail,
    borrower detail, assistant portfolio, CSV and reminders.
20. Interest periods proposed by the borrower but approver funds with several investors: periods copied per investor,
    same as the loan form does.

Concurrency and repeats

21. Double submit (double click, retry): idempotency key returns the first result.
22. Two approvers, or approve and reject at the same time: guarded update, one wins, the other gets 409 and a
    refreshed view.
23. Borrower edits while the approver is reviewing: `version` mismatch on approve gives 409 "This request changed,
    please review again".
24. Borrower withdraws while the approver is approving: same guard, one wins.
25. Approval transaction succeeds but a side effect fails (email, calendar, contract invite): request is still
    approved; the side effect is retried by the job outbox or logged, exactly like "Add loan" today.
26. Approval transaction fails: request stays pending, no half-made loan.
27. Approved loan later deleted or restored: request stays `approved`; detail shows "Loan deleted" or links again.
28. Spam: rate limit per requester and a cap on pending requests per requester per workspace (for example 5).

Privacy and security

29. Outsiders get 404 on every request route and never learn whether an ID exists.
30. No amounts in email when `include_amounts` is off.
31. Rejection reason shown only to requester and approver.
32. Payload jsonb is parsed with zod on read and write; unknown keys dropped; no raw HTML rendered from it.
33. Seed data only in e2e and screenshots; no real borrower data in issues or PRs.

Offline and devices

34. Offline submit: blocked with a clear message (PWA offline mode is read-only).
35. Push permission off: email still sent; badge still shows.

Transfer receipt (Part 1)

36. Approver uploads a receipt that is already used on another loan or payment: warn using
    `findRecordedReferences` (`src/lib/server/receipt-references.ts`), same as "Add loan".
37. AI scan is off (kill switch, cap reached) or fails: manual sent date and amount, never a block.
38. Request sits in `accepted` for a long time: shows age on the review page; the borrower can withdraw; no loan, so no
    reminders fire.
39. Borrower taps "Not received yet" after the approver already uploaded a receipt: approver is told; nothing in the
    money changes. Repeated taps do not repeat the email (dedupe by request id).
40. R2 storage not configured (local without keys): receipt upload is unavailable, so approval shows "Accept" only and
    explains why.

---

## Part 2: borrower payments

### Goal

Today the owner records every repayment by hand (amount, date, receipt) and the loan turns Completed when the money
engine sees the full balance received. Part 2 lets the borrower record "I paid" with the receipt. The owner then only
**confirms** or **rejects**. A confirmed payment becomes a normal received payment, so balances, period status, loan
status, calendar, reminders, Telegram, reports and the assistant all keep working unchanged.

### How payments work today

| Fact                                                                                                                                                                   | Where                                                                                   | Why it matters                                                                                          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| A received payment belongs to one funding row (`received_payments.loan_investor_id`), optionally linked to an interest period.                                         | schema                                                                                  | A borrower's single transfer may need splitting across several investors.                               |
| Unlinked money pays the oldest open interest first, then principal (D-13/D-14). Status is always derived from payments by the money engine.                            | `src/lib/money/ledger.ts`, `src/lib/server/loan-interest-period-sync.ts`                | Completion is automatic once the money is recorded. No separate "mark complete" step is needed.         |
| Only the owner can write payments (`assertLoanAdmin`). Every new payment needs a receipt; over-balance and over-period amounts are blocked.                            | `src/routes/api/loans/[id]/received-payments/+server.ts`, `src/lib/payment-receipts.ts` | Confirmation must reuse these exact checks.                                                             |
| Borrowers already see the owner's payment methods on the loan page.                                                                                                    | `src/lib/server/loan-detail.ts` (`listPaymentMethodsForBorrowerLoanView`)               | The borrower pays to the **owner's** accounts, so the owner is the one who can check the money arrived. |
| Storage refs are readable by the uploader, by owners of the CRM entity, and by anyone who can view the loan the ref is attached to. Objects are never deleted from R2. | `src/lib/server/storage/access.ts`                                                      | Pending submissions need one new read rule; "delete receipt" only removes the reference.                |

### Important points about what you asked (and where I pushed back)

1. **Partial payment "acknowledge only" would make balances wrong.** If a partial payment is only acknowledged and not
   recorded, the outstanding balance, period status and reminders would ignore money that was really paid. Decision:
   every borrower payment, partial or full, gets the same **Confirm** or **Reject**. Confirming records it. The
   difference is the message: partial says "₱X received, ₱Y still due" and the loan stays open; full says "This
   payment completes the loan" and the engine marks it Completed. (agent default, open question 11)
2. **Borrowers should not delete confirmed payments.** A confirmed payment is the lender's record of money received.
   If the borrower could delete it, they could reopen a balance or erase proof. Decision: the borrower can add, edit
   and delete receipts and details **only while the payment is waiting for review**, and can withdraw it. After that it
   is locked for them; the owner can still edit it as today. A "Request a correction" button is a possible next.
3. **Who confirms.** The borrower pays into the owner's accounts, so the owner confirms. Investors on the loan are told
   (FYI when submitted, and again when the loan is fully paid). Letting a party investor confirm would mean letting
   them write money on the owner's loan. (open question 10)
4. **Overpayment.** The borrower cannot submit more than what is still due (minus other payments waiting for review).
   (open question 12)
5. **Duplicates with manual entry.** If the owner records a payment by hand while a borrower payment is waiting, the
   same money could count twice. The owner's manual payment form warns and offers "Confirm the borrower's payment
   instead".

### Data model

New migration `db/migrations/<next>_loan_payment_submissions.sql` (next free number).

`payment_submission_status` enum: `pending`, `confirmed`, `rejected`, `withdrawn`.

`loan_payment_submissions`:

| Column                                                | Type                              | Notes                                                                                    |
| ----------------------------------------------------- | --------------------------------- | ---------------------------------------------------------------------------------------- |
| `id`                                                  | serial pk                         |                                                                                          |
| `loan_id`                                             | int fk loans, cascade             |                                                                                          |
| `submitted_by_user_id`                                | text fk users, cascade            | Must be the loan's linked borrower user at submit time.                                  |
| `borrower_id`                                         | int fk borrowers, set null        | Snapshot of the borrower contact.                                                        |
| `status`                                              | enum, default `pending`           |                                                                                          |
| `amount`                                              | decimal(15,2)                     | > 0, at most what is still due.                                                          |
| `paid_date`                                           | timestamp                         | Manila date key; not in the future; not before the loan's first sent date.               |
| `paid_to_payment_method_id`                           | int fk payment_methods, set null  | Which account they paid into.                                                            |
| `paid_to_label`                                       | text                              | Snapshot of bank and masked account, kept if the method is deleted.                      |
| `reference_number`                                    | text                              | From the receipt (AI scan or typed). Used for duplicate checks.                          |
| `purpose`                                             | text                              | `next_due`, `interest_period`, `payoff`, `other`.                                        |
| `interest_period_id`                                  | int fk interest_periods, set null | When the borrower picked a period.                                                       |
| `notes`                                               | text                              |                                                                                          |
| `receipts`                                            | jsonb `PaymentReceipt[]`          | At least 1, at most `MAX_PAYMENT_RECEIPTS` (10). Storage refs only, no new `data:` URLs. |
| `receipt_extracted_data`                              | jsonb                             | AI snapshot for audit.                                                                   |
| `outstanding_at_submit`                               | decimal(15,2)                     | Balance the borrower saw, for the message and for audit.                                 |
| `version`                                             | int                               | Optimistic locking.                                                                      |
| `decided_by_user_id`, `decided_at`, `decision_reason` |                                   | Reason required on reject.                                                               |
| `confirmed_amount`                                    | decimal(15,2)                     | When the owner confirms a different amount than submitted.                               |
| `created_at`, `updated_at`                            |                                   |                                                                                          |

Indexes: `(loan_id, status)`, `(submitted_by_user_id, status)`.

New column `received_payments.source_submission_id int fk loan_payment_submissions set null`, so a confirmed payment
shows "Paid by borrower, confirmed by <owner>" and can be traced.

Preference columns: the shared `notify_review_items` columns from Part 1 (one toggle "Requests and payments to
review") plus the existing activity toggle for FYI messages.

### State machine

```mermaid
stateDiagram-v2
  [*] --> pending: borrower submits with receipt
  pending --> pending: borrower edits or changes receipts (version + 1)
  pending --> withdrawn: borrower withdraws
  pending --> confirmed: owner confirms (creates received payments)
  pending --> rejected: owner rejects (reason)
  confirmed --> [*]
  rejected --> [*]
  withdrawn --> [*]
```

Guarded updates exactly like Part 1. Pure rules in `src/lib/loan-payment-submissions/state.ts`.

### Flows

**Borrower records a payment**

1. On the loan page (borrower view) and on `/borrowed`, a "I paid" button opens a sheet.
2. The sheet shows what is due now (next interest, overdue, full payoff) from the money engine, and the owner's
   payment methods.
3. Borrower uploads the receipt first; the AI scan fills amount, date and reference. They pick what it is for (next
   due by default, a specific period, or full payoff) and which account they paid to.
4. Live preview: "After this, ₱Y will still be due" or "This pays off the loan".
5. Submit with an idempotency key. The loan page shows it as "Waiting for confirmation". The balance shown does not
   change yet; a line under it says "₱X waiting for confirmation".

**Owner confirms or rejects**

1. Email and push: "Borrower paid ₱X on <loan>" or, for payoff, "Borrower says <loan> is fully paid".
2. `/review` Payments tab shows the receipt, amount, date, account, what it is for, and a **split preview**: how the
   money will be recorded per funding row and per period, computed by the money engine (oldest interest first, then
   principal, centavo rounding with the remainder on the largest row). The owner can adjust the split.
3. **Confirm**: one transaction writes the received payment rows (with the borrower's receipts and
   `source_submission_id`) using the same validation as the manual payment route, marks the submission confirmed, then
   runs `syncLoanStatusFromInterestPeriods`. If this completes the loan, the engine sets Completed and `completed_at`.
4. **Confirm a different amount**: when the bank shows a different amount, the owner enters the real amount; the
   borrower is told.
5. **Reject**: reason required, with presets ("Not received", "Wrong amount", "Receipt unreadable", "Duplicate").

**Messages after a decision**

| Event                     | Who                        | Channel                                                                     |
| ------------------------- | -------------------------- | --------------------------------------------------------------------------- |
| Submitted, partial        | Owner                      | Email + push + badge                                                        |
| Submitted, partial        | Investors on the loan      | FYI push (default), no email                                                |
| Submitted, payoff         | Owner                      | Email + push + badge                                                        |
| Submitted, payoff         | Investors on the loan      | Email + push FYI "Borrower says it is fully paid, waiting for confirmation" |
| Confirmed, still due      | Borrower                   | Email + push "Confirmed, ₱Y still due"                                      |
| Confirmed, still due      | Investors                  | Existing payment activity flow (email, push, group Telegram)                |
| Confirmed, loan completed | Borrower and all investors | Email + push "Loan fully paid"; existing Telegram and calendar updates      |
| Rejected                  | Borrower                   | Email + push with reason                                                    |
| Edited or withdrawn       | Owner                      | Badge only                                                                  |

All sent through the job outbox, never inside the mutation; fingerprint `payment_submission:<id>:<event>:<version>`;
the actor never gets their own message; `include_amounts` respected.

### Who can do what (Part 2)

| Persona                         | Submit                         | See                                        | Edit / withdraw / delete receipts           | Confirm / reject      |
| ------------------------------- | ------------------------------ | ------------------------------------------ | ------------------------------------------- | --------------------- |
| Borrower on the loan            | Yes                            | Own submissions on that loan, all statuses | Own, while pending                          | No                    |
| Owner of the loan               | No (records manually as today) | All on their loans                         | Can adjust split and amount when confirming | Yes                   |
| Investor on the loan            | No                             | Pending and decided, read-only (default)   | No                                          | No (open question 10) |
| Witness, group viewer, outsider | No                             | No (404)                                   | No                                          | No                    |

### API

Under `src/routes/api/loans/[id]/payment-submissions/` and `src/routes/api/payment-submissions/[id]/`:

| Method and path                                                          | Who                       | Purpose                                                                               |
| ------------------------------------------------------------------------ | ------------------------- | ------------------------------------------------------------------------------------- |
| `GET /api/loans/[id]/payment-submissions`                                | Borrower, owner, investor | List for a loan.                                                                      |
| `GET /api/loans/[id]/payment-submissions/preview?amount=&date=&purpose=` | Borrower                  | What is due and what remains, from the engine.                                        |
| `POST /api/loans/[id]/payment-submissions`                               | Borrower                  | Submit. Idempotency key, rate limit, same-origin.                                     |
| `PATCH /api/payment-submissions/[id]`                                    | Borrower, pending only    | Edit amount, date, receipts, purpose. Requires `version`.                             |
| `POST /api/payment-submissions/[id]/withdraw`                            | Borrower                  | Withdraw.                                                                             |
| `GET /api/payment-submissions/[id]/split`                                | Owner                     | Proposed split.                                                                       |
| `POST /api/payment-submissions/[id]/confirm`                             | Owner                     | Confirm with optional split and amount override. Requires `version`, idempotency key. |
| `POST /api/payment-submissions/[id]/reject`                              | Owner                     | Reject with reason and `version`.                                                     |
| `GET /api/review`                                                        | Owner, approver           | Counts and lists for the `/review` inbox (requests and payments).                     |

### Connected modules (Part 2)

| Module                                                                    | Action                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/routes/api/loans/[id]/received-payments/+server.ts`                  | Extract the write and its checks (receipt required, over-balance, over-period, idempotency, audit, status sync, activity jobs) into `src/lib/server/payments/record-received-payments.ts`. Route calls it; confirm calls it. No behavior change. Add the "borrower payment waiting" warning. |
| `src/lib/money/ledger.ts`, `centavos.ts`                                  | New pure `proposePaymentSplit(ledger, amountC, { date, periodId })`. Property tests: split sums exactly to the amount, never exceeds any row's due, matches D-13/D-14.                                                                                                                       |
| `src/lib/server/loan-interest-period-sync.ts`                             | Called after confirm. No change.                                                                                                                                                                                                                                                             |
| `src/lib/server/loan-detail.ts`                                           | Borrower view: add pending submissions and the "I paid" data. Owner view: pending count on the loan. Investor view: read-only list.                                                                                                                                                          |
| `src/lib/server/storage/access.ts`                                        | New `refOnPaymentSubmission`: the submitter, the loan owner and (default) the loan's investors can read receipts on a submission. Upload refs on a submission must start with `uploads/<submitterId>/`.                                                                                      |
| `src/lib/server/receipt-references.ts`                                    | Duplicate reference number and duplicate receipt checks across received payments and pending submissions.                                                                                                                                                                                    |
| `src/routes/api/ai/receipt-extraction/+server.ts`, `src/lib/server/ai/**` | Borrowers can use the scan for their own uploads; per-user caps and kill switch apply; never blocks submit.                                                                                                                                                                                  |
| `src/lib/server/email/**`, `push/**`, `jobs/**`                           | New templates, recipients and job kind.                                                                                                                                                                                                                                                      |
| `src/lib/server/telegram/**`                                              | No new message for pending or rejected. Confirmed payments use the existing payment activity path.                                                                                                                                                                                           |
| Cron `reminders`, `loan-status`                                           | No change; a pending submission does not stop a due or overdue reminder. Reminder email text adds "You have a payment waiting for confirmation" for the borrower when one exists (small change, test it).                                                                                    |
| `src/lib/server/dashboard-data.ts`, `money/health-checks.ts`              | Totals unchanged. Health check: confirmed submissions must have matching received payments with the same total.                                                                                                                                                                              |
| `src/lib/server/backup-data.ts`, `api/e2e/cleanup`                        | Include the new table.                                                                                                                                                                                                                                                                       |
| `src/service-worker.ts`                                                   | Submissions network-only; offline shows a clear message.                                                                                                                                                                                                                                     |
| `src/lib/server/authorization-matrix.integration.test.ts`                 | Every new route for every persona.                                                                                                                                                                                                                                                           |

### Edge cases (Part 2)

Amounts and balance

41. Amount above what is still due (minus other pending submissions): blocked with the exact remaining amount.
42. Several pending submissions at once: each counts against the balance; at confirm, re-check against the current
    ledger, because the owner may have recorded money in between.
43. Interest grows with time: the preview and checks use the paid date, not the submit or confirm date.
44. Paid date in the future, or before the loan's first sent date: blocked.
45. Payoff submitted but interest accrued since: the preview says the exact payoff for that date; if it is short at
    confirm, the loan stays open and the borrower is told what is left.
46. Payment for a period that is already completed: blocked; offer "next due" instead.
47. Split across several investors with centavo rounding: the split always sums exactly; tested by property tests.
48. Zero-capital (Agent) funding rows: the engine already uses the loan principal; test the split there.
49. Owner confirms a smaller amount than submitted: allowed with a reason; borrower is told.

Loan state changes while pending

50. Loan becomes Completed (other payments, or a manual Completed override): confirm is blocked if it would overpay;
    the owner rejects with "Already paid".
51. Loan deleted: submissions hidden; loan restore shows them again.
52. Owner edits or removes funding rows or periods while pending: the split is recomputed at confirm; a linked period
    that no longer exists falls back to unlinked.
53. Borrower contact relinked to another user: the old user can no longer edit; the submission stays for the owner.
54. Owner records the same money by hand: warning and "confirm instead" link (see point 5 above); duplicate reference
    and receipt checks.
55. New borrower payments on a loan with `statusOverride = Completed` or status Completed: blocked.

Concurrency and repeats

56. Double submit: idempotency key.
57. Confirm and withdraw, or two confirms, at the same time: guarded update, one wins, 409 for the other.
58. Borrower edits while the owner is reviewing: `version` mismatch, 409, refreshed view.
59. Confirm transaction fails: submission stays pending, no partial ledger rows.
60. Notification failures never undo a confirm; the outbox retries.

Receipts, privacy and security

61. Receipt refs must be the submitter's own uploads; another user's object key is rejected.
62. Content type and size limits from the existing upload-url route; at most 10 receipts.
63. "Delete receipt" removes the reference only (objects are never deleted from R2, which also keeps evidence for
    rejected items).
64. A pending submission needs at least one receipt; deleting the last one is blocked (withdraw instead).
65. Group viewers and witnesses never see submissions or their receipts.
66. Rate limit submissions per borrower per loan (for example 5 per hour) and cap pending submissions per loan (for
    example 5) to stop spam to the owner.
67. AI scan runs on borrower uploads: cost caps per user; the scan result is advisory, the owner always sees the image.
68. Fake or edited receipt: the owner must check their bank before confirming; the confirm dialog says so. Nothing is
    recorded until they confirm.
69. Bank loans (`debts`) are out of scope; this is only for loans where the user is the borrower.

---

## Tasks (one issue and one PR each, in order)

Each PR stays under about 800 changed lines and 25 files. Flags: `SHOW_LOAN_REQUESTS_UI` (Part 1) and
`SHOW_BORROWER_PAYMENTS_UI` (Part 2), both false until their last task. Part 2 tasks can start before Part 1 is done;
task 1 and the shared `/review` page are the only overlap.

### Shared

1. **Shared groundwork.** Preference column for "Requests and payments to review" (email and push), Settings toggles,
   `/review` page shell and `GET /api/review` counts, nav item and badge, dashboard card. Behind both flags.

### Part 1, loan requests

2. **Schema and state rules.** `db/migrations/<next>_loan_requests.sql`, `src/lib/server/db/schema.ts`,
   `src/lib/loan-requests/state.ts` (+ tests), `src/lib/schemas/loan-request.ts` (+ tests). Apply locally with
   `bun run db:migrate:pending`.
3. **Extract the loan create service (no behavior change).** `src/lib/server/loans/create-loan.ts`; slim
   `src/routes/api/loans/+server.ts`. Integration test: same input, same rows and side effects.
4. **Request access helpers and read/write API.** `access-control.ts` helpers, `src/routes/api/loan-requests/` (list,
   targets, create, get, patch, withdraw), `cached-data.ts`, `cache-invalidation.ts`, rate limit, idempotency.
   Authorization matrix tests.
5. **Approve, accept, reject, record transfer.** `src/lib/server/loan-requests/approve.ts` (contact resolution,
   transfer receipts, guarded transaction, side effects), `accept.ts`, `reject.ts`, routes. Integration tests:
   approved loan equals a directly created one; accept then record transfer; concurrent approve; approve vs edit;
   reject; totals unchanged while pending or accepted; group attach and default witnesses.
6. **Request notifications.** Job kind and handler, email and push templates, recipients per persona, dedupe, no
   Telegram.
7. **Borrower request UI.** `LoanRequestForm.svelte`, `/loans/new` routing, `/borrowed` strip, group hub button,
   dashboard quick action, "I received the money / Not received yet" on the loan.
8. **Approver request UI.** `/review` Loan requests tab, `/loans/requests/[id]`, approve dialog with transfer receipt
   upload and AI scan, accept, reject, "Review and edit" mode in `LoanForm`, loan detail "requested by" line.
9. **Group specifics and cleanup paths.** Group hub requests section, group delete handling, `backup-data.ts`, e2e
   cleanup route, money health check.
10. **Part 1 end to end, docs, flag on.** `e2e/loan-requests.spec.ts` (no group approve with receipt; group accept then
    record transfer; group reject; edit vs approve 409; rejected hidden by default), QA checklist, docs, flip the flag
    after QA.

### Part 2, borrower payments

11. **Schema, state rules and split.** `<next>_loan_payment_submissions.sql`, `received_payments.source_submission_id`,
    `src/lib/loan-payment-submissions/state.ts`, `proposePaymentSplit` in the money engine with unit and property
    tests.
12. **Extract the received payment service (no behavior change).**
    `src/lib/server/payments/record-received-payments.ts`; slim the received-payments route. Integration test: same
    input, same rows, same status changes.
13. **Submission API.** Submit, preview, list, edit, withdraw; storage read rule; own-upload check; duplicate
    reference checks; rate limit and caps. Authorization matrix tests.
14. **Confirm and reject.** Confirm with split and amount override in one transaction, status sync, manual-entry
    duplicate warning. Integration tests: partial keeps loan open; payoff completes it; amounts re-checked at confirm;
    races; failure leaves nothing behind; money golden case.
15. **Payment notifications.** Templates and recipients for every row of the messages table; FYI to investors; loan
    fully paid message to everyone; reminder email note for pending.
16. **Borrower payment UI.** "I paid" sheet with receipt-first AI scan, preview, pending list on the loan and on
    `/borrowed`, edit, delete receipt, withdraw.
17. **Owner payment UI.** `/review` Payments tab, confirm dialog with split editor and bank-check reminder, reject
    presets, "Paid by borrower, confirmed by" line on payments, investor read-only view.
18. **Part 2 end to end, docs, flag on.** `e2e/borrower-payments.spec.ts` (partial then confirm, loan stays open;
    payoff then confirm, loan Completed and everyone told; reject with reason; edit vs confirm 409; owner manual
    entry warning), QA checklist, docs, flip the flag after QA.

Every UI task: before and after screenshots at 375 and 1280, slow-mo video for the multi-step journeys (request then
approve; pay then confirm).

## Tests summary

| Layer                                        | What                                                                                                                                                                                                                                          |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit (Vitest)                                | Both state machines, zod schemas, approval change diff, target resolution, witness slot merge, payment split.                                                                                                                                 |
| Property                                     | Split sums exactly, never exceeds a row's due, never negative; balance after confirm equals balance before minus confirmed amount.                                                                                                            |
| Integration (`vitest.integration.config.ts`) | Approve and record-transfer transactions, confirm transaction, concurrency guards, contact find-or-create, side effects, notification recipients, pending items excluded from totals and reminders, storage read rules, authorization matrix. |
| Component                                    | Request form, approve dialog with receipt, "I paid" sheet preview, confirm dialog split editor, status badges.                                                                                                                                |
| E2E (Playwright)                             | Journeys in tasks 10 and 18, phone and desktop.                                                                                                                                                                                               |
| Money golden cases                           | Approved request with two investors and periods equals the same loan created directly; borrower payoff confirmed equals the same payment recorded by hand (`docs/workflow/qa/money-golden-cases.md`).                                         |

## Docs to update

| Doc                                                                                        | Change                                                                                                                                                      |
| ------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/PROJECT.md`                                                                          | New tables, columns, API, job kinds, flags, preference column, approval and confirmation flows.                                                             |
| `docs/guides/routes/loans.md`, `loans-detail.md`                                           | "Requested by" line, "I paid" button, pending payments, "Paid by borrower" line.                                                                            |
| `docs/guides/routes/review.md` and `loan-requests.md` (new), `docs/guides/routes/index.md` | To review inbox and request detail.                                                                                                                         |
| `docs/guides/routes/borrowed.md`, `groups-detail.md`, `dashboard.md`, `settings.md`        | New buttons, sections, toggles.                                                                                                                             |
| `.agent/skills/loan-domain/SKILL.md`, `money-correctness` skill                            | Requests are not loans; submissions are not payments until confirmed; both go through the shared services.                                                  |
| `docs/workflow/qa/loan-requests.md`, `docs/workflow/qa/borrower-payments.md` (new)         | Manual QA per persona.                                                                                                                                      |
| Private vault                                                                              | Decision notes: separate tables, approver and confirmer rules, why partial payments are confirmed not just acknowledged, why no Telegram for pending items. |

## Decisions (locked 2026-12-01)

All former open questions are locked to the plan defaults:

Part 1, loan requests

1. **Who can approve?** Workspace owner (non-group) or group manager (group). Party investors stay read-only.
2. **Approver may change details before approving?** Yes; borrower is told what changed via `approval_changes`.
3. **Brand-new borrower targets?** Only workspaces where they are already a borrower contact, or groups they belong to.
4. **Party investors see / notified about pending requests?** Yes, read-only FYI for their groups.
5. **Transfer receipt at approval?** Required before the loan exists; "Accept, send later" when money has not gone out.
6. **Group deleted while pending?** Auto-withdraw and notify the borrower.
7. **Stale requests?** Never auto-expire; show age; flag after 7 days.
8. **Witness visibility before approval?** No; witnesses hear only after approval (signing invite).
9. **Borrower "I received the money"?** On; acknowledgement only; no money change.

Part 2, borrower payments

10. **Who confirms?** Loan owner only; investors get FYI.
11. **Partial payments?** Confirm or reject like full payments; confirming records the money.
12. **Overpayment?** Blocked above what is still due (minus other pending submissions).
13. **Borrower delete rights?** Only while waiting for review; confirmed payments locked for borrower.
14. **Investor visibility of pending payments?** Read-only FYI; full payoff claims also emailed.
