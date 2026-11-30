<p align="center">
  <img src="./static/brand/kame-lends-icon-1024.png" alt="Kame Lends logo" width="96" />
</p>

# Kame Lends

**A web app for lending teams to manage loans, investors, and cashflow in one place.**

Day-to-day operations for Lot Title / OR/CR / Agent loans: investor participation, interest periods, collections, contracts, and Ask Kame. Hosted on Vercel with Neon Postgres and Google sign-in. Optional Google Calendar sync for disbursements, due dates, and daily summaries.

<p align="center">
  <img src="./docs/screenshots/landing-hero.png" alt="Kame Lends marketing landing page" width="900" />
</p>

<p align="center">
  <a href="#features">Features</a> ·
  <a href="#screenshots">Screenshots</a>
</p>

<p align="center">
  <a href="https://github.com/sprmke/kame-lends/actions/workflows/cd.yml">
    <img src="https://github.com/sprmke/kame-lends/actions/workflows/cd.yml/badge.svg" alt="CD status" />
  </a>
  <img src="https://img.shields.io/badge/SvelteKit-2-ff3e00?style=flat-square&logo=svelte" alt="SvelteKit" />
  <img src="https://img.shields.io/badge/Svelte-5-ff3e00?style=flat-square&logo=svelte" alt="Svelte" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178c6?style=flat-square&logo=typescript" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Neon-Postgres-00e599?style=flat-square&logo=neon" alt="Neon" />
  <img src="https://img.shields.io/badge/Vercel-000?style=flat-square&logo=vercel" alt="Vercel" />
</p>

---

## Features

### Loans

- Create and manage **Lot Title**, **OR/CR**, and **Agent** loans
- Multi-investor allocation with per-investor principal, rates, and schedules
- **Multiple interest periods**, received payments, and overdue handling
- In-app calendar, table, and card views with filters and sorting
- Duplicate loans, PDF/CSV export, contract signing, and Google Calendar sync

### Investors

- Investor directory with capital, returns, and active loan counts
- **Investor portal**: share loans via investor email (Google sign-in)
- Role-based access (`admin` vs `investor`)

### Dashboard & cashflow

- Portfolio hero, quick actions, activity panels, and charts
- Past due, maturing, pending disbursement, and completed loan panels
- **Privacy toggle** to hide amounts and interest rates across the app

### Ask Kame (AI assistant)

- Plain-language questions about balances, dues, interest, payments, and parties
- **Read-only**: tools never create, edit, or delete
- Numbers come from the money engine, not the model. Every money answer can expand into formula, inputs, sources, and rounding
- Live working steps, tables, source links, `@` pins, receipt images, and voice input

### Google sign-in & Calendar

- **Sign in with Google** via Auth.js. No passwords stored in the app
- Optional **per-group** Google Calendar sync for disbursement, due date, and daily summary events

---

## Screenshots

|                       Landing                        |                  Sign in                   |
| :--------------------------------------------------: | :----------------------------------------: |
| ![Landing page](./docs/screenshots/landing-hero.png) | ![Sign in](./docs/screenshots/sign-in.png) |

### App

|                   Dashboard                    |                 Loans                  |
| :--------------------------------------------: | :------------------------------------: |
| ![Dashboard](./docs/screenshots/dashboard.png) | ![Loans](./docs/screenshots/loans.png) |

|                     Loans (calendar)                     |                    Loan detail                     |
| :------------------------------------------------------: | :------------------------------------------------: |
| ![Loans calendar](./docs/screenshots/loans-calendar.png) | ![Loan detail](./docs/screenshots/loan-detail.png) |

|                    Create loan                     |                   Investors                    |
| :------------------------------------------------: | :--------------------------------------------: |
| ![Create loan](./docs/screenshots/loan-create.png) | ![Investors](./docs/screenshots/investors.png) |

|                     Bank loans                     |                   Ask Kame                    |
| :------------------------------------------------: | :-------------------------------------------: |
| ![Bank loans](./docs/screenshots/transactions.png) | ![Ask Kame](./docs/screenshots/assistant.png) |
