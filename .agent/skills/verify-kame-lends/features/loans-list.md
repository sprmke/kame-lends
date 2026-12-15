# Loans list

`/loans` lists loans for a period (default: this month) with summary cards, party tabs, search and four views.

## Sub-features

- Period picker (`?from=&to=`), tabs (Managing, Invested, Borrowed, Witnessed, Commissioned)
- Cards: Principal, Total, Interest, Completed; search, More filters, Export PDF, New Loan
- Views: Table (desktop default), Cards, Calendar, Timeline (phone default)

## How to get to it (user POV)

Sidebar **Loans** (bottom bar on phone), or **Open loans** on the dashboard.

## Driving it with control.mjs

Preconditions: `login e2e`.

| Action      | Command                                                 | Proof                                                            |
| ----------- | ------------------------------------------------------- | ---------------------------------------------------------------- |
| Open        | `node $C open /loans`                                   | `"url"` has this month's `from=`/`to=`, `"title": "Loans"`       |
| Read        | `node $C snapshot`                                      | `₱100,000.00` (Principal), `0 / 1` (Completed), `E2E Money Loan` |
| Search      | `node $C fill "Search loans by name or notes..." "E2E"` | `"url"` has `q=E2E`                                              |
| Switch view | `node $C click button "Cards view"`                     | `"url"` has `view=cards`                                         |
| Switch tab  | `node $C click tab "Invested"`                          | `"url"` has `scope=investing`                                    |
| Capture     | `node $C screenshot`, then `--width 375`                | two PNGs under `.local/verify/evidence/`                         |

## Gotchas

- `/loans` shows one month. A reused database keeps the seed loan in the month it was first seeded (#57): `doctor`
  prints its due date; open `/loans?from=<first of that month>&to=<due date>`.
- Search and view are remembered: `fill "Search loans by name or notes..." ""` clears the search.
- At 375 the list shows the timeline, with the loan twice (Out on the sent date, In on the due date). A `--full`
  phone shot paints the fixed bottom bar mid-page.
