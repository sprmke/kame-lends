# Sign in

**Route:** `/signin`  
**Status:** Documented

## Behavior

**Shared branding:** the approved abstract Lend mark (two complementary rounded forms) appears in the shared logo, with a flat orange tile or the mobile header’s glass treatment. Browser/install icons and social metadata use the same vector source; see `docs/PROJECT.md` → Brand / logo.

Google OAuth sign-in for workspace users. Signed-in visitors redirect to `callbackUrl` (default `/dashboard`).

Layout: peach/orange marketing band (logo links home, theme toggle, headline **Every loan. Every payment. On time.**, sample tiles) above a white sheet with **Welcome back**, gradient **Continue with Google**, optional local test account, and Terms / Privacy links. Both legal pages use the shared `LegalPage` shell.
Auth.js owns `/auth/*` (callback, session, csrf). This page is only the custom button.

Any normalized Google email may sign in. Auth.js creates a `users` row on first login. Invited party contacts with a pre-created row link on first Google login (`allowDangerousEmailAccountLinking`).

## Load / actions

[`src/routes/signin/+page.server.ts`](../../../src/routes/signin/+page.server.ts)

- Redirects if `locals.session.user` is set.
- Reads `callbackUrl` and Auth.js `error` (`AccessDenied`, `Configuration`, …).
- Named action `signIn` (not `default`).

## Validation

None on this page. Auth.js validates the Google callback.

## Permissions

Public. After sign-in, route protection in `src/hooks.server.ts` applies.

## Edge cases

- `AccessDenied`: sign-in blocked (invalid or disallowed email).
- `Configuration` / adapter failures: short "Sign-in failed" line. The common local cause is an unusable `DATABASE_URL` (a placeholder exported in the shell, or a stale Neon socket), which makes every `account` / `session` query throw. Check the dev server log for `[auth] session lookup failed:` and `[db] Ignoring placeholder DATABASE_URL`.
- `redirect_uri_mismatch` is Google Cloud Console, not this page. Register the exact callback (`{origin}/auth/callback/google`) on the OAuth client. Local dev uses `http://localhost:3200` (see `scripts/dev/local-dev-port.mjs`).

## Implementation map

- UI: `src/routes/signin/+page.svelte`
- Auth config: `src/lib/server/auth.ts`
- Allow / deny: `src/lib/server/auth-sign-in.ts`
- Session hook: `src/hooks.server.ts`

## Host-facing knowledge

Sign in with the Google account whose email is already on the loan (admin, investor, borrower, or witness). A personal Gmail that was never added to a contact will not get in.
