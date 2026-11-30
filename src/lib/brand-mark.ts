/**
 * Kame Lends mark: top-down turtle (_kame_ 亀) with a Philippine peso cut into the shell.
 * Shared by `BrandMark.svelte` and `scripts/brand/generate-brand-assets.ts` so the
 * in-app mark and exported icons never drift apart.
 *
 * Direction: arapaima logo exploration (peso + turtle, option 01).
 */

export const BRAND_MARK_VIEWBOX = "0 0 100 100";

export const BRAND_SHELL_PATH =
  "M50 26C66 26 78 39 78 54C78 71 65.5 84 50 85.5C34.5 84 22 71 22 54C22 39 34 26 50 26Z";

export const BRAND_HEAD = { cx: 50, cy: 16.5, rx: 8.4, ry: 9.4 } as const;

/** Right-side flippers; mirror with `BRAND_MIRROR_TRANSFORM` for the left side. */
export const BRAND_FRONT_FLIPPER_PATH =
  "M64 36C73 27 87 26 94.5 33.5C97.5 36.5 96 41.2 91.5 41.7C84 42.7 76.5 45 70 50Z";
export const BRAND_REAR_FLIPPER_PATH =
  "M63 73C71 74 78 79 81 86C82.3 89.3 79.4 91.8 76.4 90.2C70.8 87.4 65.2 84 60.6 81Z";
export const BRAND_TAIL_PATH = "M45.2 83L48.7 93.2Q50 96 51.3 93.2L54.8 83Z";
export const BRAND_MIRROR_TRANSFORM = "matrix(-1 0 0 1 100 0)";

export type BrandMarkDetail = "full" | "compact";

/**
 * Shell / limb gap and peso cutout sizing. `compact` uses heavier cuts so the peso
 * stays legible at 16–32px (favicon, in-app `BrandIcon`).
 */
export function brandScutes(detail: BrandMarkDetail = "full") {
  const compact = detail === "compact";
  const limbGap = compact ? 8 : 7;
  return {
    limbGap,
    /** Kept for callers that previously used hex scutes; unused by the peso mark. */
    hexPoints: "",
    seamsPath: "",
    seam: 0,
  };
}

/**
 * Filled peso (₱) geometry centered in the shell. Drawn black inside the shell mask
 * so it reads as negative space when the mark is a solid color.
 */
export function brandPesoCutout(detail: BrandMarkDetail = "full") {
  const compact = detail === "compact";
  /** Stem thickness / bar weight. */
  const w = compact ? 7.2 : 5.6;
  const barH = compact ? 5.4 : 4.2;
  const stemX = 44.2;
  const stemTop = compact ? 37 : 38.5;
  const stemBottom = compact ? 72 : 70.5;
  const bar1Y = compact ? 46.2 : 47.5;
  const bar2Y = compact ? 55.5 : 56.2;
  const barLeft = compact ? 36.5 : 38;
  const barRight = compact ? 63.5 : 61.5;
  /** Outer P bowl (right of stem). */
  const bowl = compact
    ? "M51.4 37.2H55.2C64.8 37.2 71.2 43.6 71.2 52.2C71.2 60.8 64.8 67.2 55.2 67.2H51.4V60.2H55C60.4 60.2 64 56.8 64 52.2C64 47.6 60.4 44.2 55 44.2H51.4V37.2Z"
    : "M50.8 38.5H54.6C63.2 38.5 69 44.4 69 52.2C69 60 63.2 65.9 54.6 65.9H50.8V60.2H54.4C59.4 60.2 62.8 56.8 62.8 52.2C62.8 47.6 59.4 44.2 54.4 44.2H50.8V38.5Z";

  const stem = `M${stemX} ${stemTop}h${w}v${stemBottom - stemTop}h${-w}Z`;
  const bar1 = `M${barLeft} ${bar1Y}h${barRight - barLeft}v${barH}h${-(barRight - barLeft)}Z`;
  const bar2 = `M${barLeft} ${bar2Y}h${barRight - barLeft}v${barH}h${-(barRight - barLeft)}Z`;

  return { stem, bar1, bar2, bowl };
}
