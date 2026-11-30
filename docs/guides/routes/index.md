---
title: Landing (`/`)
status: active
updated: 2026-11-30
---

# Landing (`/`)

Public marketing page for signed-out visitors. Signed-in users are redirected to `/dashboard` by the root layout.

## Behavior

- Brand mark is the approved abstract Lend icon: two complementary rounded forms in `BrandMark` / `BrandIcon`, on a flat orange tile. Favicons, PWA icons, and social images regenerate from the same geometry via `bun run brand:assets`. Nav, footer, and other `Logo` marks link to `/` (home).
- Hero with product pitch and CTAs to sign in / scroll to product showcase.
- Capability marquee (`LogoMarquee`): seamless infinite horizontal loop of product capabilities. Edge fades; respects `prefers-reduced-motion`.
- App showcase with tabbed product mockups, including `DashboardPreview` (SVG weekly cashflow bars + loan-type donut).
- Features grid (`FeaturesSection`): six cards in a 3×2 layout. When `SHOW_TRANSACTIONS_UI` is off, the third card is Bank Loans instead of Transaction Ledger.
- Dark features, philosophy, testimonials, CTA, footer.
- No karaoke / phrase ticker above the footer.

## Permissions

Anonymous. Auth session redirects away.

## Implementation map

| Piece          | Path                                                         |
| -------------- | ------------------------------------------------------------ |
| Page           | `src/routes/+page.svelte`                                    |
| Shell          | `src/lib/components/landing/LandingPage.svelte`              |
| Marquee        | `src/lib/components/landing/LogoMarquee.svelte`              |
| Features       | `src/lib/components/landing/FeaturesSection.svelte`          |
| Dashboard mock | `src/lib/components/landing/mockups/DashboardPreview.svelte` |
