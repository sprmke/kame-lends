---
name: verify-kame-lends
description: Launch this worktree's Kame Lends on local seed data, sign in with the local test account, drive it like a user and capture screenshots. Use to prove a UI or flow change works in the real app before review.
---

# verify-kame-lends

`control.mjs` is a small CLI on the repo's `@playwright/test`. Each command prints one JSON object; `"ok": false`
exits 1 with `error` and `hint`. From the worktree root: `C=.agent/skills/verify-kame-lends/control.mjs`, then
`node $C --help`. Feature map: [features/README.md](features/README.md).

## Launch

`node $C up` runs `./dev.sh` with, for that process only: `DATABASE_URL` set to the local Docker URL
(`127.0.0.1:5433`), never `.env.local` (an Orca worktree copies it from the main checkout, and it may point at
hosted Neon); `COMPOSE_PROJECT_NAME=kame-lends`, so all worktrees share one Postgres container (`kame-lends-db-1`),
reused when running and started when stopped; and `LOCAL_DEV_PORT`, this worktree's sticky port (3200 to 3299).
`./dev.sh` pushes the schema into an empty database, applies pending migrations, seeds (`scripts/db/seed-e2e.ts`)
and starts Vite. `up` fails unless the seed ran and `/signin` answers 200 with **Use local test account**. Log:
`.local/verify/up.log`; state (PIDs with start times, port, width): `.local/verify/state.json`.

`up` refuses when this worktree's port or the e2e port 4174 is held by a process of this worktree it did not start
(an Orca UI tab, a Playwright server): stop it yourself. Run `up` in one worktree at a time: each run migrates and
seeds the shared database, which then carries the newest branch's migrations.

## Doctor

`node $C doctor` is read-only. Drive only when `ok` is true. Checks: the recorded PID is alive and is the same
process (start time); the port's listener is in its process group; `127.0.0.1:5433` accepts connections;
`/signin` is 200 and offers **Use local test account** (the app only does that under `vite dev` with a loopback
`DATABASE_URL`); the seed loan exists, with its due date.

## Drive

```bash
node $C login e2e                 # the only sign-in: e2e@example.com, admin, via Use local test account
node $C open /loans               # paths only, on this worktree's origin
node $C snapshot                  # accessibility tree: roles and names for click and fill
node $C click button "New Loan"   # exact name first, then a unique substring
node $C fill "Search loans by name or notes..." "E2E"
node $C press Escape
```

- Each command checks the page is on this worktree's exact origin before and after it acts, then waits until
  requests finish and the layout stops changing (`"settled": true`; when false, `pending` lists open requests).
- `errors` lists console errors, page errors and HTTP 5xx seen during the command. Any entry is a finding.
- One headless Chrome per worktree stays open between commands, so a dialog opened by one command is still open.
- Never Google OAuth or a real account; never coordinates.

## Evidence

`node $C screenshot [file.png] [--width 375|768|1280] [--full]` writes a PNG, by default to
`.local/verify/evidence/<HEAD>/<path>-<width>.png`, numbered `-2`, `-3` when that name is taken (gitignored, kept
by `down`); a file inside the repo must be under `.local/verify`. The width stays for later commands. Attach with `st-agent evidence upload <pr url> --file <abs png>`;
never commit media.

- Drive the real user path (links, buttons, forms), not test-only endpoints.
- Capture the action and the resulting state, with `errors` empty; check what the user sees change, not a toast.
- Seed data and the test account only. When the seed lacks what a journey needs, the journey fails and the reason
  goes in that feature's Gotchas. Never weaken a journey to make it pass.

## Cleanup

`node $C down` stops the browser and the `./dev.sh` process group this worktree's `up` started, only after checking
the recorded PID, start time, process group and folder still match. It leaves the shared Postgres and the evidence. Run it after every failed attempt too.
