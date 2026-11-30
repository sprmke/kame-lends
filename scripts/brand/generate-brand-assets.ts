/** Rebuild the approved identity with `bun run brand:assets`.
 * One vector source; Chromium rasterizes without image-generation drift.
 * Dashboard screenshots are maintained separately by pwa:capture-screenshots.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium, type Page } from "@playwright/test";
import { BRAND_COLOR, BRAND_MARK_PATHS } from "../../src/lib/brand-mark";
import { APP_DESCRIPTION, APP_NAME } from "../../src/lib/brand";

const STATIC = join(import.meta.dir, "../../static");
const BRAND = join(STATIC, "brand");
const INK = "#272422";
const CREAM = "#FAF8F5";
const body = (fill: string) =>
  `<g fill="${fill}">${BRAND_MARK_PATHS.map((d) => `<path d="${d}"/>`).join("")}</g>`;
const svg = (content: string, width = 512, height = width) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${APP_NAME}">${content}</svg>\n`;

function tile(fullBleed = false, maskable = false) {
  // Maskable artwork fits within the central safe circle (radius 40% of canvas).
  const scale = maskable ? 2.8 : 3.8;
  const offset = (512 - 100 * scale) / 2;
  return svg(
    `<rect width="512" height="512" rx="${fullBleed ? 0 : 140}" fill="${BRAND_COLOR}"/><g transform="translate(${offset} ${offset}) scale(${scale})">${body("#FFFFFF")}</g>`,
  );
}
function mark(fill: string) {
  return svg(body(fill), 100);
}
function lockup(dark = false) {
  return svg(
    `${dark ? `<rect width="1000" height="220" rx="28" fill="${INK}"/>` : ""}<g transform="translate(20 20) scale(.3515625)">${tile().replace(/<\/?svg[^>]*>/g, "")}</g><text x="234" y="140" fill="${dark ? "#FFFFFF" : INK}" font-family="Arial,Helvetica,sans-serif" font-size="104" font-weight="600" letter-spacing="-4">${APP_NAME}</text>`,
    1000,
    220,
  );
}
function social(width: number, height: number, dark = false) {
  const square = width === height;
  return svg(
    `<rect width="${width}" height="${height}" fill="${dark ? INK : CREAM}"/><g transform="translate(88 ${square ? 180 : 110}) scale(.3)">${tile().replace(/<\/?svg[^>]*>/g, "")}</g><text x="88" y="${square ? 520 : 370}" fill="${dark ? "#FFFFFF" : INK}" font-family="Arial,Helvetica,sans-serif" font-size="${square ? 110 : 104}" font-weight="600" letter-spacing="-4">${APP_NAME}</text><text x="92" y="${square ? 608 : 440}" fill="${dark ? "#D4D0CB" : "#655E57"}" font-family="Arial,Helvetica,sans-serif" font-size="32">Manage loans, investors,</text><text x="92" y="${square ? 654 : 486}" fill="${dark ? "#D4D0CB" : "#655E57"}" font-family="Arial,Helvetica,sans-serif" font-size="32">and cashflow in one place.</text><rect x="88" y="${height - 60}" width="100" height="8" rx="4" fill="${BRAND_COLOR}"/>`,
    width,
    height,
  );
}
// Optional native renderer for hosts where Chromium cannot launch.
// Supply an installed Sharp entry point; default remains the project's Playwright.
const sharpModule = process.env.BRAND_SHARP_MODULE;
type SharpPipeline = {
  resize(width: number, height: number): SharpPipeline;
  png(): SharpPipeline;
  toBuffer(): Promise<Buffer>;
};
const nativeRender = sharpModule
  ? ((await import(sharpModule)).default as (input: Buffer) => SharpPipeline)
  : undefined;
async function render(
  page: Page | undefined,
  source: string,
  width: number,
  height = width,
) {
  if (nativeRender)
    return nativeRender(Buffer.from(source))
      .resize(width, height)
      .png()
      .toBuffer();
  if (!page) throw new Error("A Chromium page or native renderer is required");
  await page.setViewportSize({ width, height });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}img{display:block}</style><img src="data:image/svg+xml;utf8,${encodeURIComponent(source)}" width="${width}" height="${height}">`,
  );
  await page.locator("img").evaluate((img: HTMLImageElement) => img.decode());
  return page.screenshot({
    omitBackground: true,
    clip: { x: 0, y: 0, width, height },
  });
}
function ico(frames: { size: number; png: Buffer }[]) {
  const header = Buffer.alloc(6 + frames.length * 16);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(frames.length, 4);
  let offset = header.length;
  frames.forEach(({ size, png }, i) => {
    const entry = 6 + i * 16;
    header.writeUInt8(size === 256 ? 0 : size, entry);
    header.writeUInt8(size === 256 ? 0 : size, entry + 1);
    header.writeUInt16LE(1, entry + 4);
    header.writeUInt16LE(32, entry + 6);
    header.writeUInt32LE(png.length, entry + 8);
    header.writeUInt32LE(offset, entry + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...frames.map((frame) => frame.png)]);
}
async function main() {
  await mkdir(BRAND, { recursive: true });
  const icon = tile();
  const vectorFiles: Record<string, string> = {
    "favicon.svg": icon,
    "safari-pinned-tab.svg": mark("#000000"),
    "brand/kame-lends-icon.svg": icon,
    "brand/kame-lends-mark.svg": mark(BRAND_COLOR),
    "brand/kame-lends-mark-dark.svg": mark(INK),
    "brand/kame-lends-mark-white.svg": mark("#FFFFFF"),
    "brand/kame-lends-lockup-light.svg": lockup(),
    "brand/kame-lends-lockup-dark.svg": lockup(true),
    "brand/kame-lends-social.svg": social(1200, 630),
  };
  for (const [name, source] of Object.entries(vectorFiles)) {
    await writeFile(join(STATIC, name), source);
  }
  const browser = nativeRender ? undefined : await chromium.launch();
  try {
    const page = await browser?.newPage({ deviceScaleFactor: 1 });
    const pngs: [string, string, number, number?][] = [];
    for (const size of [16, 32, 48])
      pngs.push([`favicon-${size}x${size}.png`, icon, size]);
    for (const size of [96, 192, 512])
      pngs.push([`icon-${size}.png`, icon, size]);
    for (const size of [192, 512])
      pngs.push([`icon-maskable-${size}.png`, tile(true, true), size]);
    const round = svg(
      `<circle cx="256" cy="256" r="256" fill="${BRAND_COLOR}"/><g transform="translate(116 116) scale(2.8)">${body("#FFFFFF")}</g>`,
    );
    for (const size of [192, 512])
      pngs.push([`brand/kame-lends-round-${size}.png`, round, size]);
    pngs.push(["apple-touch-icon.png", tile(true), 180]);
    for (const size of [120, 152, 167, 180])
      pngs.push([`brand/apple-touch-icon-${size}.png`, tile(true), size]);
    for (const size of [512, 1024, 2048])
      pngs.push([`brand/kame-lends-icon-${size}.png`, icon, size]);
    pngs.push(["brand/kame-lends-app-store-1024.png", tile(true), 1024]);
    for (const [name, fill] of [
      ["orange", BRAND_COLOR],
      ["dark", INK],
      ["white", "#FFFFFF"],
    ]) {
      pngs.push([`brand/kame-lends-mark-${name}-1024.png`, mark(fill), 1024]);
    }
    pngs.push(["brand/kame-lends-lockup-light.png", lockup(), 2000, 440]);
    pngs.push(["brand/kame-lends-lockup-dark.png", lockup(true), 2000, 440]);
    pngs.push(["og-image.png", social(1200, 630), 1200, 630]);
    pngs.push(["brand/og-image-dark.png", social(1200, 630, true), 1200, 630]);
    pngs.push(["brand/social-square.png", social(1200, 1200), 1200]);
    pngs.push(["brand/twitter-card.png", social(1200, 600), 1200, 600]);
    pngs.push(
      ["mstile-144x144.png", tile(true, true), 144],
      ["mstile-150x150.png", tile(true, true), 150],
    );
    pngs.push(["mstile-310x310.png", tile(true, true), 310]);
    // Android notification badges must be a single opaque glyph on transparency.
    pngs.push(["notification-badge.png", mark("#FFFFFF"), 72]);
    for (const name of ["dashboard", "loans", "new-loan"])
      pngs.push([`shortcut-${name}.png`, icon, 96]);
    for (const [name, source, width, height] of pngs) {
      await writeFile(
        join(STATIC, name),
        await render(page, source, width, height),
      );
    }
    const frames = [];
    for (const size of [16, 32, 48, 256])
      frames.push({ size, png: await render(page, icon, size) });
    await writeFile(join(STATIC, "favicon.ico"), ico(frames));
    await writeFile(
      join(STATIC, "browserconfig.xml"),
      `<?xml version="1.0" encoding="utf-8"?><browserconfig><msapplication><tile><square150x150logo src="/mstile-150x150.png"/><square310x310logo src="/mstile-310x310.png"/><TileColor>${BRAND_COLOR}</TileColor></tile></msapplication></browserconfig>\n`,
    );
    // A deterministic review board of the actual exported vectors.
    const mini = (
      source: string,
      x: number,
      y: number,
      width: number,
      height = width,
    ) =>
      `<svg x="${x}" y="${y}" width="${width}" height="${height}" viewBox="0 0 ${
        source
          .match(/viewBox="([^"]+)"/)?.[1]
          ?.split(" ")
          .slice(2)
          .join(" ") || "512 512"
      }">${source.replace(/<\/?svg[^>]*>/g, "")}</svg>`;
    const panels = [
      ["Primary app icon", icon],
      ["Horizontal lockup", lockup()],
      ["Reversed standalone mark", mark("#FFFFFF")],
      ["Browser favicon sizes", icon],
      ["Android maskable safe area", tile(true, true)],
      ["Social sharing preview", social(1200, 630)],
    ];
    const board = svg(
      `<rect width="1440" height="1000" fill="${CREAM}"/><text x="56" y="80" font-family="Arial,sans-serif" font-size="36" fill="${INK}">Kame Lends / Final identity</text>${panels
        .map(([label, source], i) => {
          const x = 56 + (i % 3) * 448;
          const y = 130 + Math.floor(i / 3) * 400;
          const artwork =
            i === 3
              ? [16, 32, 48, 96]
                  .map((size, j) =>
                    mini(source, x + 24 + j * 82, y + 140 - size / 2, size),
                  )
                  .join("")
              : mini(
                  source,
                  x + (i === 1 || i === 5 ? 24 : 90),
                  y + 40,
                  i === 1 || i === 5 ? 360 : 228,
                  240,
                );
          return `<rect x="${x}" y="${y}" width="416" height="360" rx="24" fill="${i === 2 ? INK : "#FFFFFF"}"/>${artwork}<text x="${x + 28}" y="${y + 330}" font-family="Arial,sans-serif" font-size="18" fill="${i === 2 ? "#FFFFFF" : INK}">${label}</text>`;
        })
        .join("")}`,
      1440,
      1000,
    );
    await writeFile(join(BRAND, "brand-preview.svg"), board);
    await writeFile(
      join(BRAND, "brand-preview.png"),
      await render(page, board, 1440, 1000),
    );
    await writeFile(
      join(BRAND, "README.md"),
      `# Kame Lends identity\n\nApproved Lend mark: two complementary rounded forms with a flowing diagonal gap, referencing lending and an abstract shell. Flat brand orange ${BRAND_COLOR}; charcoal ${INK}; cream ${CREAM}.\n\nRegenerate with \`bun run brand:assets\`. On restricted hosts, set \`BRAND_SHARP_MODULE\` to an installed Sharp module entry point for native SVG rendering. Geometry: \`src/lib/brand-mark.ts\`. Never independently redraw individual icon sizes.\n\n- Primary: kame-lends-icon.svg, 512/1024/2048 PNG.\n- Transparent standalone marks: orange, charcoal, and white SVG/1024 PNG. White artwork is invisible on a white background.\n- Lockups: light and dark SVG/2000×440 PNG; SVG wordmark text is editable and uses Arial/Helvetica/system sans-serif.\n- Browser: root favicon.svg, favicon.ico (16/32/48/256 frames), PNG 16/32/48, Safari pinned-tab SVG, Windows tiles + browserconfig.xml.\n- Apple: root apple-touch-icon.png (180), additional 120/152/167/180 PNG; app-store master 1024, opaque square. Let Apple apply the corner mask. Store master is artwork only, not a store submission.\n- Android/PWA: 96/192/512 any icons; full-bleed 192/512 maskable icons keep the mark within the central safe circle. White notification glyph on transparency.\n- Social: root og-image.png (1200×630), dark OG, Twitter 1200×600, square 1200×1200. Description: ${APP_DESCRIPTION}\n- brand-preview.png shows actual exported shapes and small-size/circle crops.\n\nKeep native install icons full-bleed and monochrome marks single-color. Actual PWA screenshots are captured separately with \`bun run pwa:capture-screenshots\`; this generator does not replace them.\n`,
    );
  } finally {
    await browser?.close();
  }
  console.log("Approved Lend identity exported to static/ and static/brand/.");
}
await main();
