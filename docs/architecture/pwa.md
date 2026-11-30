---
title: PWA — installable app, offline read, push
status: active
tags: [architecture, pwa, service-worker, offline, notifications]
updated: 2026-10-17
---

# PWA — installable app, offline read, push

Part of [`docs/PROJECT.md`](../PROJECT.md). Rollout tracker: [`docs/workflow/done/pwa-offline-install-push.md`](../workflow/done/pwa-offline-install-push.md).

## What ships

| Capability    | Behavior                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Install       | `manifest.webmanifest`, shortcuts, screenshots. Install controls (`InstallPrompt`, sidebar/account sheet `InstallAppNavButton`, Settings `InstallAppCard`) render only when this browser can finish install: a deferred `beforeinstallprompt` on Chromium, or iOS Add to Home Screen. Hidden when already installed, and hidden in browsers that will not offer install. No Settings redirect. |
| Offline read  | Cached shell + visited pages + `__data.json` + allowlisted GET APIs                                                                                                                                                                                                                                                                                                                            |
| Offline write | Blocked with 503 JSON toast (`You are offline. Connect to save changes.`)                                                                                                                                                                                                                                                                                                                      |
| Update        | `UpdatePrompt` only in the installed app (`display-mode: standalone` or iOS `navigator.standalone`) when a SW is waiting or the SvelteKit `updated` store flips. Browser tabs do not show it. Never auto-reload. A browser tab picks up the new version the next time every tab of this origin is closed.                                                                                      |
| Push          | Web Push for due/overdue reminders, loan activity, signing requests                                                                                                                                                                                                                                                                                                                            |

Platform notes: desktop Chrome/Edge and Android are fully supported. iOS 16.4+ push requires Add to Home Screen first.

**Install taps:** Chromium runs `beforeinstallprompt` via `promptInstall`. iOS opens `InstallIosInstructionsModal` (Share → Add to Home Screen). Install entry points never navigate to Settings. Desktop Safari, Firefox, and Chromium before the prompt show no install control.

## Build wiring

- **`svelte.config.js`:** `serviceWorker.register: false`, deterministic `version.name` (`VERCEL_GIT_COMMIT_SHA` or `dev-local`; never `Date.now()` in one build), `pollInterval: 300_000`.
- **`src/service-worker.ts`:** hand-rolled fetch routing; `$service-worker` precache list (install uses per-URL `cache.add` so one 404 does not brick the worker). Non-GET: 503 JSON only when offline. Online POST/PUT/DELETE pass through to the network (needed for contract PDF download).
- **`src/lib/pwa/shared.ts`:** cache policy (worker-safe).
- **`src/hooks.client.ts` + `src/lib/pwa/offline-fetch.ts`:** patches `fetch`; dispatches `kl:offline-mutation` on blocked writes.
- **`src/lib/pwa/register.ts`:** registers SW when `import.meta.env.PROD` (preview + production; skipped in `bun dev`).
- **`PwaProvider.svelte`:** offline/online banner state, `kl:offline-mutation` → Sonner toast (same module graph as `<Toaster />`).
- **Precache budget:** `scripts/pwa/precache-budget.json` enforced after `build` in CI.
- **E2E:** `bun run test:e2e:pwa` (Playwright against `build && preview`); included in `ci:quality`.

## Cache table

| Cache              | Contents                                               |
| ------------------ | ------------------------------------------------------ |
| `kl-app-{version}` | Vite build assets, `static/`, `offline.html`           |
| `kl-pages`         | Successful navigation HTML                             |
| `kl-data`          | `__data.json` (normalized keys) + allowlisted GET APIs |
| `kl-fonts`         | Google Fonts CSS/files                                 |

**Never cached:** `/auth`, `/signin`, `/api/push`, `/api/storage`, `/api/export`, `/api/cron`, `/api/webhooks`, `/api/pwa`, `/api/e2e`, `/api/health`, `/api/ai`, `/api/backup`, `/api/loans/:id/contract`.

**Offline API allowlist (start):** `/api/loans`, `/api/party-profile/me`, `/api/payment-methods`.

**AI assistant:** `/api/ai/assistant/**` is network-only. The SSE POST passes through when online and gets the 503 offline JSON otherwise (non-GET). Conversation history is never added to `kl-pages` or `kl-data`. The launcher stays visible but sending fails with a clear message. See [`ai-assistant.md`](./ai-assistant.md).

## Push fanout

```
cron / loan mutation / signing email
  → sendPushToUser(userId, payload, { fingerprint, kind })
      → push_notification_log claim (dedupe)
      → push_subscriptions (active endpoints)
      → web-push (VAPID)
  → service worker push event → showNotification
```

**Triggers:**

- Daily: `GET /api/cron/reminders` (Vercel cron 01:00 UTC)
- Activity: `push.user.activity` job (parallel to Telegram activity)
- Signing: `sendSigningPushForEmails` from loan-created flow (runs even when Resend email is disabled)

**Env:** `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `PUBLIC_VAPID_PUBLIC_KEY`. Generate: `bun run pwa:generate-vapid-keys`.

## Kill-switch

`GET /api/pwa/version` → `{ disabled, minVersion }` (`cache-control: no-store`).

Set `PWA_DISABLED=true` or `PWA_MIN_VERSION` on Vercel to retire bad builds. SW checks on activate and throttled navigation; failed fetch does nothing.

`PWA_MIN_VERSION` is compared to the built `$service-worker` version with **string** `>` (same shape as `VERCEL_GIT_COMMIT_SHA` or `dev-local`). Use commit SHAs or monotonic build IDs; do not rely on semver ordering.

## Privacy tradeoff

Offline caches hold SSR HTML and JSON the signed-in user already fetched. Data is **not encrypted at rest**. `purgeOfflineState()` runs on sign-out and when `kl:uid` changes.

## Deploy checklist

1. Apply `db/migrations/0025_push_subscriptions.sql` (CD on `main`).
2. Set VAPID env vars on Vercel.
3. Verify install (Chrome desktop), offline revisit, update prompt, push test from Settings.
4. Optional: `bun run pwa:capture-screenshots` after preview for real install-dialog screenshots.

### Approved Lend icon exports

`bun run brand:assets` regenerates install icons from `src/lib/brand-mark.ts`: 96/192/512 standard PNGs, 192/512 maskable PNGs with the mark inside the safe circle, a full-bleed 180px Apple touch icon, shortcut icons, and a transparent white notification glyph. Apple applies its own corner mask. Additional export sizes are documented in `static/brand/README.md`.

The manifest omits the former install-preview screenshots: they were cropped promotional artwork with the retired turtle logo, rather than dashboard captures. Run the capture script against seeded data before adding real screenshots back. Standard installation remains available without the optional screenshot gallery.
