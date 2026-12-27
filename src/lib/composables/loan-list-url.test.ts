import type { Page } from "@sveltejs/kit";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createListFilterUrlSync } from "./use-list-filter-url-sync.svelte";
import { createLoanListDateRange } from "./use-loan-list-date-range.svelte";

const ORIGIN = "http://localhost";
let addressBar = new URL(ORIGIN);

vi.mock("$lib/replace-state-when-ready", () => ({
  replaceStateWhenRouterReady: (href: string) => {
    addressBar = new URL(href, ORIGIN);
  },
}));

const DECEMBER = "from=2026-12-01&to=2026-12-31";
const NOVEMBER = "from=2026-11-01&to=2026-11-30";

/** Like SvelteKit, `page.url` stays on the navigated URL after replaceState. */
function openList(path: string) {
  addressBar = new URL(path, ORIGIN);
  const page = { url: new URL(path, ORIGIN), state: {} } as unknown as Page;
  return {
    range: createLoanListDateRange(() => page),
    filters: createListFilterUrlSync(() => page, {
      scope: "/loans",
      keys: ["q"],
    }),
  };
}

function address() {
  return `${addressBar.pathname}${addressBar.search}${addressBar.hash}`;
}

describe("loans list address bar", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 15));
    vi.stubGlobal("window", {
      location: {
        get href() {
          return addressBar.href;
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("follows the period shown when stepping back and forth", () => {
    const { range } = openList(`/loans?${DECEMBER}`);

    range.navigatePeriod("prev");
    expect(address()).toBe(`/loans?${NOVEMBER}`);

    range.navigatePeriod("next");
    expect(address()).toBe(`/loans?${DECEMBER}`);

    range.navigatePeriod("next");
    expect(address()).toBe("/loans?from=2027-01-01&to=2027-01-31");
  });

  it("filters by the month picked after opening an all-time link", () => {
    const { range } = openList("/loans?range=all");

    range.setDatePreset("month");
    expect(address()).toBe(`/loans?${DECEMBER}`);
    expect(range.filterFrom).toBe("2026-12-01");
    expect(range.filterTo).toBe("2026-12-31");

    range.setDatePreset("all-time");
    expect(address()).toBe("/loans?range=all");
    expect(range.filterFrom).toBeNull();
  });

  it("keeps a filter set after page load, and the hash, when the period changes", () => {
    const { range, filters } = openList(`/loans?${DECEMBER}#top`);

    filters.commit({ q: "ana" });
    range.navigatePeriod("prev");

    expect(address()).toBe(`/loans?${NOVEMBER}&q=ana#top`);
  });

  it("keeps the period shown when a filter is set or cleared afterwards", () => {
    const { range, filters } = openList(`/loans?${DECEMBER}`);

    range.navigatePeriod("prev");
    filters.commit({ q: "ana" });
    expect(address()).toBe(`/loans?${NOVEMBER}&q=ana`);

    filters.commit({});
    expect(address()).toBe(`/loans?${NOVEMBER}`);
  });
});
