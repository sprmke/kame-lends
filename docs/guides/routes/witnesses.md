# Witnesses list (`/witnesses`)

**Status:** Documented  
**Updated:** 2026-09-10

## Behavior

- Lists witness contacts the user owns or is linked to (`witness_user_id`). `PageHeader` subtitle: "Contract witnesses for your loans" (visible at all breakpoints).
- A new witness needs an email. That email is one user, also listed on the borrower and investor dropdowns. The same Google account later signs in on that user. Editing a witness that still has no email leaves them off the other lists until an email is added. Each name appears once. Saving the same name again updates that witness.
- Search by name, email, or contact number. Inline filters: loan activity (All / With loans / No loans) and signing status (All / Signed / Pending). Table or card view. Card view (`GridListCardShell`): tap the card to open; **⋯** top-right (Edit, Delete; same as table row actions). Toolbar uses shared `ListPageToolbar` (search + inline filters on phone; view toggle `lg+` only; hidden when the list is empty).
- Empty card view: shared `ListEmptyState` (message only, or **Clear filters** when filters hide all rows). **Add Witness** stays in the page header.
- **Phone (`<lg`):** row/card opens `/witnesses/[id]`. Add Witness and row edit open a bottom sheet (`WitnessCreateModal` / `WitnessDetailModal` in edit mode), not `/witnesses/new`. Detail-page edit also uses a sheet (`EditFormSheet`).
- **Desktop (`lg+`):** row click opens `WitnessDetailModal` (view + in-modal edit). Add Witness opens `WitnessCreateModal`. Edit from row actions opens the detail modal in edit mode.
- Delete blocked when the witness has signing invitations on loans.

- **Loading:** `ListPageSkeleton variant="witnesses"` mirrors the header, search + activity/signing filters, and the resolved view (table card at `lg+`, witness cards below `lg`). Cards mirror `PartyCardHeader` + contact/witnessed `StatStrip`.

## Permissions

| Role                                | Access                                                                               |
| ----------------------------------- | ------------------------------------------------------------------------------------ |
| Admin workspace owner               | Full list/create/edit/delete                                                         |
| Investor / borrower / witness party | Nav hidden. `/witnesses` redirects to `/dashboard`. Use Witnessed for loan activity. |

## Load

[`src/routes/witnesses/+page.server.ts`](../../../src/routes/witnesses/+page.server.ts) → `getCachedWitnesses(userId, 'list')` with signing invitation + loan summary columns.

## Implementation map

| Concern      | Path                                                     |
| ------------ | -------------------------------------------------------- |
| Page         | `src/routes/witnesses/+page.svelte`                      |
| Table        | `src/lib/components/witnesses/WitnessesTable.svelte`     |
| Cards        | `src/lib/components/witnesses/WitnessCard.svelte`        |
| Detail modal | `src/lib/components/witnesses/WitnessDetailModal.svelte` |
| Create modal | `src/lib/components/witnesses/WitnessCreateModal.svelte` |
| Nav          | `src/lib/nav/app-nav.ts`                                 |
