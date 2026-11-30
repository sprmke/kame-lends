---
title: "Parcelio design system redesign"
status: in-progress
tags: [ui, design-system, mobile, redesign]
updated: 2026-11-30
stage: in-progress
kind: plan
---

# Parcelio design system redesign

## Goal

Restyle every page, section, and shared component to the Parcelio mockups (light canvas, white rounded cards, saturated orange gradient, bold Roboto titles, uppercase section labels, pill tabs and chips, floating pill tab bar, tinted icon tiles, dark accent cards). Keep every feature and flow working. Tighten copy where it helps.

Spec: [`docs/architecture/design-system.md`](../../architecture/design-system.md).

## Scope

- In: tokens, fonts, all `src/lib/components/ui/*` primitives, shared composites in `common/` and `layout/`, desktop sidebar, phone top bar and tab bar, every route under `src/routes/`, landing, sign in, signing, legal, error.
- Out: data model, server logic, money math, PDF layouts (server-rendered, separate brand pass), email templates.

## Approach

Tokens first so most screens move at once, then primitives, then composites and shell, then page-specific layout passes. Verify at 375px and 1280px after each layer.

## Tasks

### Phase 1: Tokens and type

- [x] `src/routes/layout.css`: three-layer tokens (palette, semantic, component), light + dark, new radius/shadow scale, `.page-title`, `.section-label`, `.section-title`, `.icon-tile*`, `.list-group`, `.status-pill`, `.btn-gradient`, `.hero-orange`, `.hero-dark`, `.chip`, `.progress-track`.
- [x] `src/app.html`: load Roboto + DM Sans; theme-color `#F6F7F9`.
- [x] `src/lib/theme/preferences.ts`, `static/manifest.webmanifest`: theme colors.
- [x] `src/lib/styles/mobile.css`: drop orange brand bar, light top bar, new dock shadows, sheet radius.
- [x] `src/lib/styles/dashboard.css`: align dashboard classes to new tokens.
- [x] Charts palette `src/lib/components/charts/chart-theme.ts`.

### Phase 2: Primitives (`src/lib/components/ui/`)

- [x] button (gradient default, `inverse`, `soft`, round icon), card, input, textarea, select trigger/content, checkbox, badge (status pill variants), tabs (muted active pin via `--inverse`), dialog, sheet (handle, 28px radius), alert-dialog, dropdown-menu, popover, table, skeleton, avatar, alert, sonner.

### Phase 3: Shared composites (`src/lib/components/common/`)

- [x] `PageHeader` (eyebrow + 28px title, square icon actions), `PageBackHeader`, `DetailHeader`, `DetailModalHeader`, `FormHeader`, `FormActions`.
- [x] `SummaryCard`, `MetricDetail`, `CollapsibleSection`, `DataTableCard`, `GridListCardShell`.
- [x] `ListPageToolbar`, `SearchFilter`, `ViewModeToggle`, `MultiSelectFilter`, `SingleSelectFilter`, `DateRangeFilter`, `MoreFiltersSurface`, `Pagination`, `CardPagination`.
- [x] `ListEmptyState`, `TableEmptyRow`, `ResponsiveModal`, `ActionSheetList`, `ActionMenuList`, `ConfirmDeleteDialog`.
- [x] Dashboard cards: `DashboardPage`, `PastDueLoansCard`, `MaturingLoansCard`, `PendingDisbursementsCard`, `CompletedLoansCard`, `ActivityPanelCard`, `DashboardActivityCards`.

### Phase 4: Shell

- [x] `Nav.svelte` sidebar: white floating panel, orange gradient active pill, profile card.
- [x] `MobileTopBar`: light bar, brand, square icon actions.
- [x] `MobileTabBar`: floating pill, icon-only inactive, orange pill active with label.
- [x] `MobileMoreSheet`: profile card + list groups.
- [x] PWA chrome: `InstallPrompt`, `UpdatePrompt`, `OfflineBanner`.

### Phase 5: Pages

- [x] `/dashboard`: orange hero (greeting, portfolio, next due), quick actions as icon tiles, KPI cards, activity list grouped.
- [x] `/loans`: segments, search card, loan cards with progress and status pills, table restyle.
- [x] `/loans/[id]`, `/loans/new`, loan form sections as stepped cards.
- [x] `/investors`, `/investors/[id]`, `/borrowers`, `/borrowers/[id]`, `/witnesses`, `/witnesses/[id]`.
- [x] `/debts`, `/debts/[id]`, `/transactions`, `/transactions/[id]`.
- [x] `/groups`, `/groups/[id]`, `/groups/new`.
- [x] `/investments`, `/borrowed`, `/witnessed`, `/commissioned`.
- [x] `/settings`: profile hero card, stats, list groups, toggles.
- [x] `/assistant`: chat bubbles (white incoming, orange outgoing), quick reply chips, pill composer.
- [x] `/signin`, `/` landing, `/sign/[token]`, `/loans/[id]/sign`, `/privacy`, `/terms`, `+error`.

### Phase 6: Copy

- [x] Shorten headings, empty states, toasts per `human-copy.mdc`; no em dashes in UI strings touched.

### Phase 7: Verify

- [x] `bun run check`, `bun run lint`, `bun run test`, `bun run build`.
- [x] Screenshots at 375px and 1280px for every route, light and dark.

## Docs to update

- `docs/architecture/design-system.md` (new, canonical)
- `docs/guides/routes/*.md` where layout or UX changed
- `docs/PROJECT.md` (link to design system)
- `docs/workflow/in-progress/mobile-native-redesign.md` (shell changes: light top bar, new dock)

## Open questions

- White text on the orange gradient is about 3:1, below WCAG AA for 14-16px text. Kept to match the mockups; axe reports gradient backgrounds as "needs review", not a violation. Revisit if strict AA is required.
