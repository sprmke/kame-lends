/**
 * The URL in the address bar, or `page.url` on the server.
 * `replaceState` leaves `page.url` on the last navigation, so build the next URL from this.
 */
export function addressBarUrl(pageUrl: URL): URL {
  return typeof window === "undefined"
    ? pageUrl
    : new URL(window.location.href);
}
