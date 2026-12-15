---
name: verify-kame-lends
description: Launch this worktree's Kame Lends on local seed data, sign in with the local test account, drive it like a user and capture screenshots. Use to prove a UI or flow change works in the real app before review.
---

# verify-kame-lends

`control.mjs` is a small CLI on the repo's `@playwright/test`. Each command prints one JSON object; `"ok": false`
exits 1 with `error` and `hint`. From the worktree root: `C=.agent/skills/verify-kame-lends/control.mjs`, then
`node $C --help`. Feature map: [features/README.md](features/README.md).

## Launch

`node $C up` runs `./dev.sh` with, for that process only:

- `DATABASE_URL` = the local Docker URL (`127.0.0.1:5433`), never `.env.local` (an Orca worktree copies it from
  the main checkout, and it may point at hosted Neon);
- `COMPOSE_PROJECT_NAME=kame-lends`, so every worktree shares one Postgres container (`kame-lends-db-1`): reused
  when running, started when stopped;
- `ORCA_WORKTREE_PATH` = this worktree, so `scripts/dev/ui-worktree.sh` picks its sticky port (3201 to 3299) and
  writes `.local/vite-port`.

`./dev.sh` pushes the schema into an empty database, applies pending migrations, runs `scripts/db/seed-e2e.ts`, then
starts Vite. Ready when `GET /signin` answers 200; `up` prints `origin` and `localLogin: true`. Log:
`.local/verify/up.log`; state (PIDs, port): `.local/verify/state.json`. `up` refuses when a process it did not start
(an Orca UI tab) already serves this worktree's port: its database is unknown. Stop it, then run `up` again.

## Doctor

`node $C doctor` is read-only. Drive only when `ok` is true. Checks: the recorded PID is alive; the port's listener
is in that PID's process group; `127.0.0.1:5433` accepts connections; `GET /signin` is 200; `/signin` offers **Use
local test account**, which the app only does under `vite dev` with a `127.0.0.1`/`localhost` `DATABASE_URL`.

## Drive

```bash
node $C login e2e                 # the only sign-in: e2e@example.com, admin, via Use local test account
node $C open /loans               # paths only, on this worktree's origin
node $C snapshot                  # accessibility tree: roles and names for click and fill
node $C click button "New Loan"   # exact name first, then a unique substring
node $C fill "Search loans by name or notes..." "E2E"
node $C press Escape
```

- Every drive command checks the page is on this worktree's exact origin before and after it acts, then waits until
  requests finish and the layout stops changing (`"settled": true`; when false, `pending` lists the open requests).
- `errors` lists console errors, page errors and HTTP 5xx seen during the command. Any entry is a finding.
- One headless Chrome per worktree stays open between commands, so an open dialog is still open next command.
- Never Google OAuth or a real account; never coordinates.

## Evidence

`node $C screenshot [file] [--width 375|768|1280] [--full]` writes a PNG (default
`.local/verify/evidence/<head>/<path>-<width>.png`, gitignored, kept by `down`). Attach it with
`st-agent evidence upload <pr url> --file <png>`; never commit media.

- Drive the real user path (links, buttons, forms), not test-only endpoints.
- Capture the action and the resulting state, with `errors` empty.
- Check what the user sees change (the list row, the totals), not only a toast.
- Seed data and the test account only. When the seed lacks what a journey needs, the journey fails and the reason
  goes in that feature's Gotchas. Never weaken a journey to make it pass.

## Cleanup

`node $C down` stops the browser and the `./dev.sh` process group this worktree's `up` started, by recorded PID and
only after checking the PID still belongs to this worktree. It leaves the shared Postgres running and the evidence
in place. Run it after every failed attempt too.
