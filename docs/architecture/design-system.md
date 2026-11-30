---
title: "Design system"
status: active
tags: [ui, design-system, tokens]
updated: 2026-12-01
stage: reference
kind: reference
---

# Design system

Kame Lends follows the Parcelio reference mockups (13 screens: splash, sign in, home, tracking, send flow, orders, wallet, account, chat, notifications). This page is the canonical spec. Tokens live in `src/routes/layout.css`; component classes in the same file and `src/lib/styles/*.css`.

## Principles

1. **Light canvas, white cards.** Pages sit on a cool off-white canvas. Content lives in white cards with large radii and soft shadows, not borders.
2. **One loud color.** Orange marks primary actions, the phone dock active pill, and live status. Selected tabs, segments, chips, and pagination use a muted elevated pin (`--inverse`), not brand orange.
3. **Bold titles, quiet labels.** Page titles are large and heavy. Section labels are small uppercase gray. Body copy is short.
4. **Thumb first.** Floating pill tab bar, bottom sheets, full-width sticky CTAs on phone.
5. **Icon tiles.** Rows and list items lead with a rounded square tile in a tinted background.

## Tokens

Three layers: raw palette (`--kl-*`), semantic (`--primary`, `--card`, …, consumed by Tailwind), component (`--btn-*`, `--dock-*`).

### Color (light)

| Token                                | Value               | Use                                     |
| ------------------------------------ | ------------------- | --------------------------------------- |
| `--kl-canvas` / `--background`       | `#F6F7F9`           | Page canvas                             |
| `--kl-surface` / `--card`            | `#FFFFFF`           | Cards, sheets, inputs on canvas         |
| `--kl-ink` / `--foreground`          | `#1E1F23`           | Titles, body                            |
| `--muted-foreground`                 | `#676C75`           | Secondary text (AA on canvas/surface-2) |
| `--kl-orange-500` / `--primary`      | `#FF7A1B`           | Brand CTAs, focus, dock active pill     |
| `--kl-orange-gradient`               | `#FF9F55 → #F4640E` | Primary CTAs, hero cards, dock active   |
| `--primary-foreground`               | `#FFFFFF`           | Text/icons on solid primary chrome      |
| `--primary-strong`                   | `#AD4907`           | Orange text on tinted tiles (AA)        |
| `--kl-orange-50` / `--primary-soft`  | `#FFF4EB`           | Selected card fill, icon tiles          |
| `--kl-orange-100` / `--primary-tint` | `#FDE8D5`           | Icon tile fill, contact hero band       |
| `--kl-orange-200`                    | `#FFD9B8`           | Selected border                         |
| `--kl-night`                         | `#17181C`           | Dark hero cards (`hero-dark`)           |
| `--inverse` (light)                  | `#E2E5EB`           | Active segments, tabs, pagination pin   |
| `--inverse-foreground` (light)       | `#1E1F23`           | Ink on light active pin                 |
| `--inverse` (dark)                   | `#3A3D46`           | Elevated active pin on dark surfaces    |
| `--inverse-foreground` (dark)        | `#E6E8EC`           | Soft ink on dark active pin             |
| `--success`                          | `#107C45`           | Paid, confirmed, on time (AA on soft)   |
| `--info`                             | `#2B67C7`           | Informational badges (AA on soft)       |
| `--warning`                          | `#9A5E06`           | Due soon, pending (AA on soft)          |
| `--destructive`                      | `#C33539`           | Overdue, delete (AA on soft)            |

Dark mode keeps the same orange and swaps canvas `#0F1012`, card `#1A1B1F`, soft ink `#C9CCD3` (not pure white). Active segments, tabs, chips, and pagination pins use muted elevated fills in both themes (`#E2E5EB` light / `#3A3D46` dark), not brand orange. Signature pads keep a light paper surface (`#D4D6DB` in dark) so black ink stays readable.

### Typography

- Family: **Roboto** (UI), **DM Sans** (`font-display`, marketing headlines). Mono: IBM Plex Mono.
- Page title: 28px / 800 / -0.02em (`.page-title`; 24px on desktop sidebar layout is not used, title stays 28px).
- Page eyebrow above title: 13px / 500 / muted (`.page-eyebrow`).
- Section title: 18-20px / 700 (`.section-title`).
- Section label: 12px / 600 / uppercase / 0.08em / muted (`.section-label`, e.g. TODAY, SHIPPING).
- Card title: 15-16px / 700. Body: 14px / 400. Caption: 12-13px muted.
- Money and big numbers: 700-800, `tabular-nums`.

### Radius

| Token          | Value          | Use                                                              |
| -------------- | -------------- | ---------------------------------------------------------------- |
| `--radius`     | 1.25rem (20px) | Cards, list groups                                               |
| `rounded-2xl`  | 1rem (16px)    | Inputs, buttons, icon tiles (lg)                                 |
| `rounded-xl`   | 0.75rem        | Small icon tiles, chips in dense lists                           |
| `rounded-full` | pill           | Status pills, chips, tab bar active pill, FAB-like round buttons |
| Sheet top      | 1.75rem        | Bottom sheets                                                    |

### Shadow

- `--shadow-card`: barely-there lift for white cards on canvas.
- `--shadow-elevated-lg`: hover, floating dock.
- `--shadow-primary`: orange glow under orange CTAs and the phone dock active pill.
- `--shadow-pin`: soft neutral lift under selected segments, tabs, chips, and pagination.

### Spacing

4px grid. Page gutter 16px phone, 24-32px desktop. Card padding 16px phone, 20-24px desktop. Gap between cards 12px phone, 16px desktop. Section gap 24px.

## Components

| Component                   | Spec                                                                                  |
| --------------------------- | ------------------------------------------------------------------------------------- |
| Primary button              | Orange gradient, white 600 text, `rounded-2xl`, h-12 (h-11 desktop), orange glow      |
| Selection pin               | `bg-inverse` muted gray + ink (`--inverse-foreground`); soft `--shadow-pin`           |
| Outline / secondary         | White fill, hairline border, ink text                                                 |
| Icon button (header)        | 44px white square `rounded-2xl` with card shadow                                      |
| Card                        | White, `rounded-[var(--radius)]`, `--shadow-card`, no visible border in light mode    |
| List group                  | One card with rows divided by hairlines; each row: icon tile, label, value, chevron   |
| Icon tile                   | 40-44px `rounded-xl`/`rounded-2xl`, `bg-primary-soft`, orange icon                    |
| Segmented tabs              | White track `rounded-2xl`, active segment muted pin (`bg-inverse`) ink text           |
| Chips                       | Pill, white with border; selected = muted pin (`bg-inverse`) ink text                 |
| Pagination current page     | Same muted pin (`button` `inverse`), not primary orange                               |
| Status pill                 | `rounded-full`, soft tint bg + strong text in the status color                        |
| Input                       | `bg-muted` fill (`#F1F2F5`), no border until focus, `rounded-2xl`, h-12, leading icon |
| Search                      | White card input with leading search icon and trailing filter icon                    |
| Selected option card        | `bg-primary-soft`, `border-primary/40`, orange check                                  |
| Progress bar                | 6px pill track `bg-muted`, fill in status color                                       |
| Hero card (orange)          | Orange gradient, white text, glass inner panels                                       |
| Hero card (dark)            | `.hero-dark` (`--kl-night`) with orange radial glow                                   |
| Tab bar (phone)             | Floating white pill bar, icons only; active = orange gradient pill with icon + label  |
| Sidebar (desktop)           | White floating panel; active item = orange gradient pill                              |
| Bottom sheet                | White, 28px top radius, grab handle, sticky footer CTA                                |
| Notification/activity row   | Card with icon tile, bold title, muted body, time top-right, orange unread dot        |
| Empty state                 | Icon tile + one line                                                                  |
| Contact profile card        | Peach tint header (avatar + call/email), then stacked detail rows                     |
| Phone select / multi-select | Bottom sheet under `lg`; anchored popover/dropdown at `lg+`                           |
| Grid / loan cards           | Sibling open control under content (not wrapping `role=button`) so ⋯ menus stay valid |

Custom utility classes live in `@layer components` in `layout.css` so Tailwind utilities on the same element win. Shared names: `.hero-orange`, `.hero-glass`, `.hero-dark`, `.surface-card`, `.surface-control`, `.icon-tile*`, `.list-group`, `.list-row`, `.section-label`, `.chip`, `.segment` / `.segment-item`, `.btn-gradient`, `.detail-grid` / `.detail-item`.

## Mapping to Kame Lends

| Parcelio                               | Kame Lends                                     |
| -------------------------------------- | ---------------------------------------------- |
| Home hero “Current delivery”           | Dashboard hero: portfolio total, next due loan |
| Services row                           | Dashboard quick actions (icon tiles)           |
| My Orders cards with progress          | Loan cards with term progress + status pill    |
| Active / Delivered / Cancelled segment | Loan scope / status segments                   |
| Wallet dark balance card               | Investor / investments summary card            |
| Account profile card + list groups     | Settings                                       |
| Notifications grouped by day           | Dashboard activity, timeline                   |
| Send flow steps                        | New loan form sections                         |
