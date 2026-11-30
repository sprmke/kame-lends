# Borrowers list (`/borrowers`)

**Status:** Documented  
**Updated:** 2026-09-16

## Behavior

- Lists borrower contacts the user owns or is linked to (`borrower_user_id`). `PageHeader` subtitle: "Borrowers linked to your loans" (visible at all breakpoints).
- A new borrower needs an email. That email is one user, also listed on the investor and witness dropdowns. The same Google account later signs in on that user. Editing a borrower that still has no email leaves them off the other lists until an email is added.
- Each name appears once in this list and in every borrower picker. Saving the same name again updates that borrower. Migration `0035_unique_party_names.sql` folds older duplicates into the oldest row and keeps that row's loans.
- Search by name, email, or contact number. Inline filter: loan exposure (**All** / **Active** open loans / **Overdue**). Table or card view. Card view (`GridListCardShell`): tap the card to open; **⋯** top-right (Edit, Delete; same as table row actions). Toolbar uses shared `ListPageToolbar` (search + exposure filter on phone; view toggle `lg+` only; hidden when the list is empty).
- Empty card view: shared `ListEmptyState` (message only, or **Clear filters** when filters hide all rows). **Add Borrower** stays in the page header.
- **Phone (`<lg`):** row/card opens `/borrowers/[id]`. Add Borrower and row edit open a bottom sheet (`BorrowerCreateModal` / `BorrowerDetailModal` in edit mode), not `/borrowers/new`. Detail-page edit also uses a sheet (`EditFormSheet`).
- **Desktop (`lg+`):** row click opens `BorrowerDetailModal` (view + in-modal edit). Add Borrower opens `BorrowerCreateModal`. Edit from row actions opens the detail modal in edit mode.
- Delete blocked when the borrower still has loans.

- **Loading:** `ListPageSkeleton variant="borrowers"` mirrors the header, search + exposure filter toolbar, and the resolved view (table card at `lg+`, grid of `ListCardSkeleton` cards below `lg`). Table rows have name/email/contact/loan count and row actions; cards mirror `PartyCardHeader` + `StatStrip`. The skeleton uses the same 9-card / 10-row page sizes as the list.

## Permissions

| Role                                | Access                                                                              |
| ----------------------------------- | ----------------------------------------------------------------------------------- |
| Admin workspace owner               | Full list/create/edit/delete                                                        |
| Investor / borrower / witness party | Nav hidden. `/borrowers` redirects to `/dashboard`. Use Borrowed for loan activity. |

## Load

[`src/routes/borrowers/+page.server.ts`](../../../src/routes/borrowers/+page.server.ts) → `getCachedBorrowers(userId, 'list')` with loan summary columns.

## Implementation map

| Concern      | Path                                                      |
| ------------ | --------------------------------------------------------- |
| Page         | `src/routes/borrowers/+page.svelte`                       |
| Table        | `src/lib/components/borrowers/BorrowersTable.svelte`      |
| Cards        | `src/lib/components/borrowers/BorrowerCard.svelte`        |
| Detail modal | `src/lib/components/borrowers/BorrowerDetailModal.svelte` |
| Create modal | `src/lib/components/borrowers/BorrowerCreateModal.svelte` |
| Nav          | `src/lib/nav/app-nav.ts`                                  |

## Ask Kame (2026-11)

On a borrower detail page the launcher offers borrower-specific starters (balance, overdue, payment history, next due). The assistant uses `get_borrower_position`, which totals the same ledgers the detail page shows. See [assistant.md](./assistant.md).
