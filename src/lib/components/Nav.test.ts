import { createRawSnippet } from "svelte";
import { render } from "svelte/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import Nav from "./Nav.svelte";

vi.mock("$app/environment", () => ({ browser: true, dev: false }));
vi.mock("$app/state", () => ({
  navigating: { to: null, from: null },
  page: { url: new URL("http://localhost/signin"), data: {} },
}));
vi.mock("$lib/components/pwa/InstallAppNavButton.svelte", () => ({
  default: () => {},
}));

const children = createRawSnippet(() => ({ render: () => "<main></main>" }));
const renderNav = (user: { email: string } | null) =>
  render(Nav, { props: { user, children } }).body;

describe("Nav", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks for the AI status only once a user is signed in", () => {
    const fetchStatus = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", fetchStatus);

    renderNav(null);
    expect(fetchStatus).not.toHaveBeenCalled();

    renderNav({ email: "e2e@example.com" });
    expect(fetchStatus.mock.calls).toEqual([["/api/ai/status"]]);
  });
});
