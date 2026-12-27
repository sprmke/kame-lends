# Loan detail

One loan's balance, figures, parties, disbursements, interest periods and payments. On desktop it opens as a dialog
over `/loans`; on phone and by URL it is the page `/loans/[id]`.

## Sub-features

- Summary: Total Balance, status, collected progress, Total Amount, Total Received; Figures; Loan Details; principal disbursements, Interest periods, Received payments; Actions menu; Close

## How to get to it (user POV)

On `/loans`, click a loan name (table on desktop, timeline entry on phone).

## Driving it with control.mjs

Preconditions: `login e2e`, `open /loans` at 1280, then `click button "Table view"` (the list remembers the last view).

| Action  | Command                               | Proof                                                               |
| ------- | ------------------------------------- | ------------------------------------------------------------------- |
| Open    | `node $C click cell "E2E Money Loan"` | snapshot has `dialog` with heading "E2E Money Loan"                 |
| Read    | `node $C snapshot`                    | `₱103,000.00` balance, `₱3,000.00` received, "Status: Fully Funded" |
| Capture | `node $C screenshot`                  | PNG of the dialog over the list                                     |
| Close   | `node $C press Escape`                | snapshot has no `dialog`                                            |

## Gotchas

- At 375, open it from the timeline: `node $C click button "In, Due, E2E Money Loan"`.
- Click the name cell, not the row: the row's center is the Signing cell, which opens `/loans/[id]/sign`.
- Record payment, Fund Transfer and Mark paid need a receipt image; `control.mjs` cannot upload yet.
