# Borrower detail (`/borrowers/[id]`)

**Status:** Documented  
**Updated:** 2026-09-11

## Behavior

- Shows a contact profile card (peach header with initials avatar and call/email actions, then email/phone/address rows), summary stat cards (when the borrower has loans), notes, and linked loans as tappable `list-row`s (type/status/due; no separate Open button).
- When `SHOW_GROUPS_UI` is on and the viewer can manage, **Group these loans** opens the create wizard with this borrower and loan IDs prefilled.
- Summary cards: **Active Balance** (open-loan principal), **Interest** (open-loan interest), **Total Due** (principal + interest on open loans), **Overdue** (past-due amount + count), **Completed** (closed loan count), **Total Lot** (when lot sqm exists). Each card has an **About** control (hover on a fine pointer, tap on touch).
- Edit via header or `?edit=1` (workspace admin only). Uses shared `PartyUserEditForm`: contact details, valid ID, e-signature (upload or draw), payment methods. Hover (or tap on phone) a valid ID or QR preview to Replace or Remove; on a saved signature, Replace, Draw, or Remove. With no signature yet, use Upload or Draw tabs. Saves sync across all CRM rows for the same linked party user. On phone that opens `EditFormSheet` over the detail.
- Delete requires zero linked loans.
- Desktop list quick-view uses the same content inside `BorrowerDetailModal`, including in-modal edit.

- **Loading:** `BorrowerDetailSkeleton` mirrors the page header, contact card, six summary metrics, and `list-group` loan rows. Inside `BorrowerDetailModal` the body skeleton omits the page header and sits under the dialog header. Edit mode uses `PartyProfileFormSkeleton` (header only when the form renders its own `FormHeader`).

## Permissions

Owner or linked borrower (`borrower_user_id`). Workspace owner can edit. Linked party is read-only. Others get 404.

## Load

[`src/routes/borrowers/[id]/+page.server.ts`](../../../src/routes/borrowers/[id]/+page.server.ts) loads the borrower with loans and `loanInvestors` (for stat calculations). Modal refresh uses [`src/routes/api/borrowers/[id]/+server.ts`](../../../src/routes/api/borrowers/[id]/+server.ts) with the same shape.

## Implementation map

| Concern     | Path                                                        |
| ----------- | ----------------------------------------------------------- |
| Page        | `src/routes/borrowers/[id]/+page.svelte`                    |
| Client      | `src/lib/components/borrowers/BorrowerDetailClient.svelte`  |
| Content     | `src/lib/components/borrowers/BorrowerDetailContent.svelte` |
| Stats       | `src/lib/calculations.ts` (`calculateBorrowerStats`)        |
| Form        | `src/lib/components/borrowers/BorrowerForm.svelte`          |
| Create page | `src/routes/borrowers/new/+page.svelte`                     |
| API         | `src/routes/api/borrowers/[id]/+server.ts`                  |
