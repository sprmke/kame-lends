# Kame Lends identity

Approved Lend mark: two complementary rounded forms with a flowing diagonal gap, referencing lending and an abstract shell. Flat brand orange #FB9F44; charcoal #272422; cream #FAF8F5.

Regenerate with `bun run brand:assets`. On restricted hosts, set `BRAND_SHARP_MODULE` to an installed Sharp module entry point for native SVG rendering. Geometry: `src/lib/brand-mark.ts`. Never independently redraw individual icon sizes.

- Primary: kame-lends-icon.svg, 512/1024/2048 PNG.
- Transparent standalone marks: orange, charcoal, and white SVG/1024 PNG. White artwork is invisible on a white background.
- Lockups: light and dark SVG/2000×440 PNG; SVG wordmark text is editable and uses Arial/Helvetica/system sans-serif.
- Browser: root favicon.svg, favicon.ico (16/32/48/256 frames), PNG 16/32/48, Safari pinned-tab SVG, Windows tiles + browserconfig.xml.
- Apple: root apple-touch-icon.png (180), additional 120/152/167/180 PNG; app-store master 1024, opaque square. Let Apple apply the corner mask. Store master is artwork only, not a store submission.
- Android/PWA: 96/192/512 any icons; full-bleed 192/512 maskable icons keep the mark within the central safe circle. White notification glyph on transparency.
- Social: root og-image.png (1200×630), dark OG, Twitter 1200×600, square 1200×1200. Description: Manage loans, investors, and cashflow in one place.
- brand-preview.png shows actual exported shapes and small-size/circle crops.

Keep native install icons full-bleed and monochrome marks single-color. Actual PWA screenshots are captured separately with `bun run pwa:capture-screenshots`; this generator does not replace them.
