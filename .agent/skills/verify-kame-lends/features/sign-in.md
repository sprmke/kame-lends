# Sign in with the local test account

`/signin` offers Google and, only under `vite dev` with a loopback database, **Use local test account**, which signs
in the seeded admin `e2e@example.com` and lands on `/dashboard`.

## Sub-features

- Local test account button; redirect to `callbackUrl` or `/dashboard`; signed-in `/signin` redirects to `/dashboard`

## How to get to it (user POV)

Open any page signed out: it sends you to `/signin`. Click **Use local test account**.

## Driving it with control.mjs

Preconditions: `doctor` ok (its "loopback database" check proves the button is offered).

| Action                  | Command                | Proof                                                  |
| ----------------------- | ---------------------- | ------------------------------------------------------ |
| Sign in                 | `node $C login e2e`    | `"url"` ends `/dashboard`, `"title": "Dashboard"`      |
| Who is signed in        | `node $C snapshot`     | `button "EO E2E Owner e2e@example.com"` in the sidebar |
| Revisit while signed in | `node $C open /signin` | `"url"` ends `/dashboard`                              |

## Gotchas

- No button means the app's `DATABASE_URL` is not loopback: run `down`. Never sign in through Google.
- `down` deletes the browser profile and its session; sign in again after `up`.
