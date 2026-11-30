import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import DashboardSkeleton from "./DashboardSkeleton.svelte";
import ListPageSkeleton from "./ListPageSkeleton.svelte";
import DetailPageSkeleton from "./DetailPageSkeleton.svelte";
import DebtDetailSkeleton from "./page-skeletons/DebtDetailSkeleton.svelte";
import PartyProfileFormSkeleton from "./page-skeletons/PartyProfileFormSkeleton.svelte";
import SelectTriggerSkeleton from "./page-skeletons/SelectTriggerSkeleton.svelte";
import SearchableSelect from "./SearchableSelect.svelte";
import { SHOW_TRANSACTIONS_UI } from "$lib/feature-flags";

describe("DashboardSkeleton", () => {
  it("mirrors the full dashboard layout", () => {
    const { body } = render(DashboardSkeleton);
    const cards = body.match(/data-slot="card"/g) ?? [];
    const activityCount = 4;
    const analyticsCount = SHOW_TRANSACTIONS_UI ? 2 : 1;
    const portfolioCount = 2;
    // Summary uses hero + quick actions (no metric cards) + activity cards.
    expect(cards.length).toBe(activityCount + analyticsCount + portfolioCount);
    expect(body).toContain('aria-label="Loading dashboard"');
    expect(body).toContain("hero-orange");
    expect(body).toContain("hero-glass");
    expect(body).toContain("Quick add");
    expect(body).toContain("surface-control");
    expect(body).toContain("md:grid-cols-2 md:gap-5 2xl:grid-cols-4");
    expect(body).toContain("lg:grid-cols-2");
  });
});

describe("ListPageSkeleton", () => {
  it("renders loans table columns and summary cards", () => {
    const { body } = render(ListPageSkeleton, { props: { variant: "loans" } });
    expect(body).toContain("grow-[22]");
    expect(body).toContain('aria-label="Loading page"');
    expect(body).toContain("skeleton-toolbar");
    expect(body).toContain("surface-card");
    expect(body).toContain("grid-cols-2 lg:grid-cols-4");
  });

  it("renders investors table columns", () => {
    const { body } = render(ListPageSkeleton, {
      props: { variant: "investors" },
    });
    expect(body).toContain("grow-[18]");
    expect(body).toContain("skeleton-toolbar");
  });

  it("switches to card placeholders when cards view is resolved", () => {
    const { body } = render(ListPageSkeleton, {
      props: { variant: "borrowers", viewMode: "cards", ready: true },
    });
    expect(body).not.toContain("grow-[18]");
    expect(body).toContain("bg-muted/70");
    expect(body).toContain("icon-tile");
  });

  it("uses the timeline branch for the resolved loan mobile view", () => {
    const { body } = render(ListPageSkeleton, {
      props: { variant: "loans", viewMode: "timeline", ready: true },
    });
    expect(body).not.toContain("grow-[22]");
    expect(body).toContain("loan-timeline");
  });

  it("renders group sections with real headings", () => {
    const { body } = render(ListPageSkeleton, { props: { variant: "groups" } });
    expect(body).toContain("Your groups");
    expect(body).toContain("Shared with you");
  });
});

describe("DetailPageSkeleton", () => {
  it("renders debt detail placeholders", () => {
    const { body } = render(DetailPageSkeleton, { props: { variant: "debt" } });
    expect(body).toContain('aria-label="Loading bank loan details"');
  });

  it("renders investor detail placeholders", () => {
    const { body } = render(DetailPageSkeleton, {
      props: { variant: "investor" },
    });
    expect(body).toContain('aria-label="Loading investor details"');
    expect(body).toContain("md:grid-cols-3");
  });

  it("renders loan detail hero placeholders", () => {
    const { body } = render(DetailPageSkeleton, { props: { variant: "loan" } });
    expect(body).toContain('aria-label="Loading loan details"');
    expect(body).toContain("hero-orange");
  });
});

describe("DebtDetailSkeleton", () => {
  it("renders interest overview and schedule placeholders", () => {
    const { body } = render(DebtDetailSkeleton);
    expect(body).toContain('aria-label="Loading bank loan details"');
    expect(body).toContain("md:grid-cols-3");
  });
});

describe("PartyProfileFormSkeleton", () => {
  it("renders contact and payment method placeholders", () => {
    const { body } = render(PartyProfileFormSkeleton, {
      props: { showHeader: true },
    });
    expect(body).toContain('aria-label="Loading profile"');
    expect(body).toContain("rounded-2xl");
  });
});

describe("SearchableSelect loading", () => {
  it("renders a trigger skeleton while options load", () => {
    const { body } = render(SearchableSelect, {
      props: {
        options: [],
        loading: true,
      },
    });
    expect(body).toContain("rounded-2xl");
    expect(body).not.toContain("Select...");
  });
});

describe("SelectTriggerSkeleton", () => {
  it("renders a full-width combobox placeholder", () => {
    const { body } = render(SelectTriggerSkeleton);
    expect(body).toContain("h-11");
    expect(body).toContain("rounded-2xl");
  });
});
