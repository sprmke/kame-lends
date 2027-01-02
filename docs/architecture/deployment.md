# Deployment (CI/CD)

Production releases are automated on every push to **`main`**.

## Pipeline

```text
push / merge → main
  → quality (check, test, build)
  → migrate (pending db/migrations/*.sql against prod Neon)
  → deploy (Vercel production via the deployments API)
```

| Workflow                                                     | Trigger                                    | Role                                                    |
| ------------------------------------------------------------ | ------------------------------------------ | ------------------------------------------------------- |
| [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml) | PRs + non-`main` pushes                    | Typecheck, format, lint, tests, build, commitlint (PRs) |
| [`.github/workflows/cd.yml`](../../.github/workflows/cd.yml) | Push to `main` + manual dispatch on `main` | Same quality gate → migrate → Vercel prod               |

### Quality gate (CI and CD)

| Step             | Command                                                                                                                                                    |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Typecheck        | `bun run check` (`svelte-check` + TypeScript)                                                                                                              |
| Format           | `bun run format:check` (Prettier)                                                                                                                          |
| Lint             | `bun run lint:js` (ESLint)                                                                                                                                 |
| Unit tests       | `bun run test:unit` (Vitest)                                                                                                                               |
| AI tooling sync  | `bun run check:ai-tooling-sync`                                                                                                                            |
| AI gateway guard | `bun run check:ai-gateway`                                                                                                                                 |
| Build            | `bun run build`                                                                                                                                            |
| Precache budget  | `node scripts/pwa/check-precache-budget.mjs`                                                                                                               |
| Dependency audit | `bun audit --audit-level=high` (ignores `GHSA-vfj7-8cjw-p6xm` until braces publishes a patched release; ignores `GHSA-3r8g-jcqq-3p5j` until Kit 3 upgrade) |

Locally: `bun run ci:quality`.

Concurrency group `cd-<ref>` (`cd-refs/heads/main` for production) with `cancel-in-progress: false`: `main` runs go one at a time and a mid-migration run is never cancelled by a newer push. A manual run from another branch gets its own group, so it cannot replace a pending `main` run. GitHub ignores case in group names, so a branch that differs from `main` only in case (`Main`) would still share the queue.

### Before push

| Hook         | Command               | What it catches                                                       |
| ------------ | --------------------- | --------------------------------------------------------------------- |
| `pre-commit` | `lint-staged`         | ESLint and Prettier on the staged files, including `scripts/**/*.mjs` |
| `pre-push`   | `bun run ci:pre-push` | Same quality gate as CD, without the production build and Playwright  |

`bun install` runs `husky`, which points Git at these hooks. `bun run ci:quality` is the full local match, including build and the PWA smoke. CD still runs that build. The hooks are there so a lint or audit failure stops on your machine instead of after production has already been skipped.

### When CD fails

| Signal                            | Where                                                               |
| --------------------------------- | ------------------------------------------------------------------- |
| Red **CD** badge in README        | Links to the latest workflow run                                    |
| GitHub issue labeled `cd-failure` | Opened or commented by `notify-failure`, and assigned to the pusher |
| Workflow annotation               | `Production CD failed` on the run summary                           |

The issue mentions the person who pushed, which is the GitHub notification. Vercel stays on the previous production deployment and does not show an error for that failed run. Enable email too: GitHub → **Watch** → **Custom** → **Actions** (repo or org).

Dependabot updates are not deploys. The repo uses `bun.lock`, so Dependabot must use `package-ecosystem: bun`. The old `npm_and_yarn` setting cannot update that lockfile, and those failed Actions rows are the updater quitting. They do not ship code.

If CD is red, **do not** hand-deploy app code until quality passes and migrations apply. Schema drift (code shipped without SQL) surfaces as `Internal Error` on `/loans` and `GET /api/health` returns **503** with `pendingFiles` / `missingColumns`.

### Post-deploy smoke test

After Vercel promote, CD polls `GET /api/health` on production (default `https://kamelends.vercel.app`, override with GitHub secret `PRODUCTION_URL`; curl follows redirects). The endpoint is public on purpose (CD + ops). It returns **200** only when the DB is reachable and migrations/columns match the running build. It lists pending file names and missing columns; treat that as deploy-state metadata, not a secret. The health function reads `db/migrations` from disk, so `scripts/deploy/copy-health-migrations.mjs` copies those SQL files into the function during `bun run build`. Health also reports whether AI and the assistant are configured, as booleans only.

For an AI release, run the **Production AI probe** workflow (manual `workflow_dispatch`). It pulls production env with the Vercel token, makes one small call to `gemini-3.8-flash` and one image + JSON call to `gemini-3.5-flash-lite`, prints only model/status/finish reason, and deletes the pulled env. It never prints keys or prompts. The script is `scripts/ci/probe-ai.mjs`.

### Deployment source and upload quotas

CD creates the production deployment from the exact checked GitHub commit using `gitSource` in the Vercel API (`scripts/deploy/vercel-api-prod.mjs`). It does not POST each tracked file to `/v2/files`: repeated releases exhausted that endpoint’s daily upload quota and returned HTTP 429 even after quality and migrations passed.

The source `ref`, `sha`, and commit metadata all point to the immutable checked SHA. Automatic Git builds for the `main` branch still stop at `vercel-ignore-git-production-build.sh`; only the CD job issues the explicit production API request. The existing project token, latest-main guard, deployment polling, migration order, and live health check remain in use. No new credentials or environment variables are needed.

A mocked deployment regression test covers a depleted upload quota, exact commit selection, stale checkout prevention, and API errors. Vercel API reference: https://vercel.com/docs/rest-api/deployments/create-a-new-deployment.

## Migrations

Hand-maintained SQL lives in `db/migrations/`. The runner:

```bash
bun run db:migrate:pending --yes
```

1. Ensures `schema_migrations` exists.
2. **Bootstrap:** if the journal is empty but `loans.profit_type` already exists, records every on-disk migration as applied (no re-run). Fresh databases run every file in order.
3. Applies only files not yet in `schema_migrations`, then records filename + checksum.

Never edit a shipped migration file. Add a new numbered SQL file instead.

Local / QA:

| Command                                          | Target                                                     |
| ------------------------------------------------ | ---------------------------------------------------------- |
| `bun run db:migrate:pending`                     | `DATABASE_URL` (usually local Docker)                      |
| `bun run db:migrate:pending:prod`                | `DATABASE_URL_PROD` (Singapore Neon QA)                    |
| `bun run db:migrate:pending:vercel`              | `DATABASE_URL_VERCEL` (live Vercel prod, manual)           |
| `bun run db:migrate:check` / `:prod` / `:vercel` | Read-only: fail if pending SQL or required columns missing |

## GitHub secrets

Create a GitHub Environment named **`production`**, then add **Environment secrets** (not repository secrets):

| Secret              | Purpose                                               |
| ------------------- | ----------------------------------------------------- |
| `DATABASE_URL`      | Same Neon URL as Vercel **Production** `DATABASE_URL` |
| `VERCEL_TOKEN`      | [Vercel token](https://vercel.com/account/tokens)     |
| `VERCEL_ORG_ID`     | From `vercel link` or project settings                |
| `VERCEL_PROJECT_ID` | From `vercel link` or project settings                |

The CD workflow’s `migrate` and `deploy` jobs use `environment: production` so these secrets resolve.

## Vercel project settings

1. Keep Production env vars (Auth, `DATABASE_URL`, calendar, Resend, etc.).
2. **Git must not deploy Production before migrations.** Repo ships `vercel.json` → `ignoreCommand`: `scripts/deploy/vercel-ignore-git-production-build.sh`. Vercel treats exit `0` as skip and exit `1` as build. The script exits `0` when `VERCEL_ENV=production` and the branch is `main`, and exits `1` for previews. Only [`.github/workflows/cd.yml`](../../.github/workflows/cd.yml) should promote Production (`migrate` → `scripts/deploy/vercel-api-prod.mjs`). A Ready row in the Vercel dashboard is not proof that CD finished: a Git build can show Ready while the CD run failed and never migrated. The deploy script also skips the promote when `origin/main` has moved past the workflow commit, so an older CD run cannot replace a newer release. `vercel pull` stops on a team lookup this token cannot make.
3. After merging CD fixes, run **Actions → CD → Run workflow** on `main` once (or push) so pending SQL (`0020`, `0021`, …) applies before the next app deploy.
4. Framework: SvelteKit. Install: `bun install`. Build: `bun run build`. CD uploads the git tree; Vercel runs that build with Production env.
5. Functions run in Singapore (`sin1`), pinned in `svelte.config.js` and `vercel.json`, next to the Singapore Neon `DATABASE_URL`. Hobby: one region. Confirm with `x-vercel-id` (`sin1::sin1::…`).

### PDF generation: pdfkit standard fonts

`@react-pdf/renderer`'s core fonts (Helvetica, Helvetica-Bold, ...) load metrics via `pdfkit`'s `#standard-fonts/*` internal import, which resolves to `js/standard-fonts/*.cjs`. `@vercel/nft` (the tracer `@sveltejs/adapter-vercel` uses to decide which `node_modules` files ship with each function) only follows static `.mjs`/`.js` requires and misses this dynamic subpath. Each font file also `require`s `./chunks/standardGlyphNames-*.cjs`. nft traces the `.mjs` copy of that chunk and drops the `.cjs` copy. Symptom in production: `POST /api/export/loans` (and the other PDF routes) returns 500 with `Cannot find module './chunks/standardGlyphNames-....cjs'`. The handler hides that behind `Failed to generate PDF`. `bun run test` and local dev never hit this, because they run against the real `node_modules` on disk, not a traced serverless bundle. Checking that `Helvetica.cjs` exists is not enough: that file is present and still crashes on the missing chunk.

Fix: `scripts/deploy/copy-pdfkit-standard-fonts.mjs` runs as part of `bun run build` (`"build": "vite build && node scripts/deploy/copy-pdfkit-standard-fonts.mjs"`), after `@sveltejs/adapter-vercel` has written `.vercel/output/functions/**/*.func`. It copies the whole `js/standard-fonts` tree (including `chunks/`) into every traced `node_modules/pdfkit` directory, then **loads** `#standard-fonts/Helvetica` and `#standard-fonts/HelveticaBold` from each bundle. If that `require` fails, the build exits non-zero instead of shipping a PDF route that 500s.

This has shipped broken more than once because the fix lived only in an **uncommitted** working tree while CD kept deploying the last-committed (broken) code. If contract/export PDF downloads 500 in production with this error:

1. Confirm `scripts/deploy/copy-pdfkit-standard-fonts.mjs` and the `"build"` script in `package.json` are committed on `main` (`git log -- scripts/deploy/copy-pdfkit-standard-fonts.mjs`).
2. Confirm CD's `deploy` job actually ran (`bash scripts/deploy/vercel-prod.sh`). Vercel runs `bun run build`, which includes this script.
3. Rebuild locally (`rm -rf .vercel/output && bun run build`). The script logs `loaded N font(s) in M pdfkit bundle(s)` on success, or exits 1 with the require error.

## Local emergency deploy

Prefer fixing via a push to `main`. If you must deploy by hand:

```bash
# 1. Migrate the same DB Vercel uses
DATABASE_URL='…prod…' bun run db:migrate:pending --yes

# 2. Deploy
export VERCEL_TOKEN=… VERCEL_ORG_ID=… VERCEL_PROJECT_ID=…
bun run deploy:prod
```

## Rollback

1. **App:** redeploy the previous Vercel production deployment from the Vercel dashboard (or `vercel rollback`).
2. **Schema:** Postgres has no automatic down migrations. Restore from the latest `bun run backup:neon` dump / Neon branch snapshot if a migration corrupted data. Prefer additive, idempotent SQL.

## Related

- Cron backup: `/api/cron/backup` weekly Sunday 06:00 UTC (`vercel.json`). Workspace owner only; receipt blobs omitted. Requires `Authorization: Bearer CRON_SECRET` (fail closed).
- Neon transfer alert: `/api/cron/neon-usage` weekly Monday 07:00 UTC. Needs Vercel env `NEON_API_KEY`, `NEON_PROJECT_ID` (optional `NEON_TRANSFER_ALERT_BYTES`).
- If sign-in shows `Configuration` / `/api/health` reports `db: unavailable` with Neon SQLSTATE `53000`, check **network transfer** (or compute) quota first. Do not chase Auth.js config until Neon accepts connections.
- Groups cron: `/api/cron/groups` at 00:00 UTC (membership, ACL, Telegram due reminders, job drain). Requires `CRON_SECRET`.
- Signing reminders: `/api/cron/signing-reminders` at 00:00 UTC (08:00 Manila). Each group sends only on its configured interval. Requires `CRON_SECRET`. Hobby cron jobs cannot run more than once a day, so this is daily.
- Decision tree: app-only bug → Vercel rollback. Bad additive SQL → fix-forward new migration. Data corruption → Neon PITR/branch or `pg_restore` onto an isolated target, never edit shipped SQL.
- Telegram webhook: after deploy, `bun run telegram:set-webhook` (needs `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `PUBLIC_APP_URL`)
- Manual Neon backup: `bun run backup:neon --confirm-prod` (uses `DATABASE_URL_PROD` when `DATABASE_URL` is local Docker; refuses without the flag because dumps burn transfer quota)
- Restore a Neon dump with `bun run db:local:sync-prod --from-dump <file>`. Neon adds a nonstandard per-column `pg_attver` option; the script strips those `ALTER` lines before `psql`, because a raw `pg_restore` into Postgres 17 rolls back the affected tables.
- Agent rule: `.cursor/rules/deployment.mdc`
