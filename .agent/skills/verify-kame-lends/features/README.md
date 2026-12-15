# Kame Lends feature map

`C=.agent/skills/verify-kame-lends/control.mjs`. Baseline: `node $C up`, `node $C doctor` ok, then
`node $C login e2e` for any page but `/signin`.

Seed (`scripts/db/seed-e2e.ts`): admin `e2e@example.com` ("E2E Owner"), "E2E Investor", "E2E Borrower", and
"E2E Money Loan": ₱100,000 principal at 6%, sent the 1st of this month, due at month end, ₱3,000 received.

Conventions: find names with `snapshot`; 1280 and 375 render different layouts, so prove a UI change at both; a
screenshot width stays set until the next `--width`.

| Feature                       | Route         | File                             |
| ----------------------------- | ------------- | -------------------------------- |
| Sign in with the test account | `/signin`     | [sign-in.md](sign-in.md)         |
| Loans list                    | `/loans`      | [loans-list.md](loans-list.md)   |
| Loan detail                   | `/loans/[id]` | [loan-detail.md](loan-detail.md) |

Not mapped yet: dashboard, create a loan, record a payment (both need a receipt upload `control.mjs` lacks).
