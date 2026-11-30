/** Approved “Lend” identity: two complementary forms, with a flowing diagonal gap.
 * Shared by the application and the reproducible static asset generator.
 */
export const BRAND_MARK_VIEWBOX = "0 0 100 100";
export const BRAND_COLOR = "#FB9F44";
export const BRAND_MARK_PATHS = [
  "M0 36C0 18 14 4 32 4H69Q80 4 80 15V18C80 31 70 41 57 41H48C41 41 38 44 32 50L11 65Q0 73 0 59Z",
  "M100 43V67C100 83 86 96 70 96H34Q22 96 22 84V82C22 69 33 59 46 59H56C63 59 67 57 73 52L89 37Q100 29 100 43Z",
] as const;

/** Both sizes use the same deliberately simple geometry. */
export type BrandMarkDetail = "full" | "compact";
