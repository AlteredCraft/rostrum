# Tally

Lightweight invoicing for freelancers: create invoices, send them, and see who has paid.

Tally is a small Node server with a vanilla-JS single-page app. There is no build step and no dependencies to install.

## Requirements

- Node.js 22 or newer

## Running locally

```sh
cp .env.example .env   # then set DEMO_PASSWORD
npm run dev
```

Open <http://localhost:4310> and sign in with the demo account from your `.env`:

| Variable        | Example            |
| --------------- | ------------------ |
| `DEMO_EMAIL`    | `ada@example.test` |
| `DEMO_PASSWORD` | (see `.env`)       |

Set `PORT` to run on a different port.

## Demo data

All data lives in memory and is seeded from `seed.mjs` when the server starts: 8 clients and 16 invoices (drafts, sent, overdue and paid). Dates are relative to today, so the dashboard always has payments this month and a couple of overdue invoices.

To get back to the seeded state without restarting:

```sh
npm run reset        # or: npm run seed
```

This signs in with the demo account and calls `POST /api/dev/reset`. The endpoint (and the DEV badge in the corner of the app) only exist when `NODE_ENV` is not `production`.

## Project layout

```
server.mjs          HTTP server: sessions, JSON API, static files
seed.mjs            Demo clients, invoices and activity
lib/                Shared server helpers
public/             index.html (app shell) and login.html
src/
  main.js           App entry: routes, global handlers
  router.js         History API router
  lib/              api client, formatting, ids, keyboard shortcuts
  components/       New invoice dialog, toasts, badges, icons
  views/            Dashboard, invoices, invoice detail, clients, settings
tests/e2e/          Playwright specs
```

## API

All routes require a session cookie (sign in at `/login`).

| Method | Path                        | Notes                                     |
| ------ | --------------------------- | ----------------------------------------- |
| GET    | `/api/me`                   | Signed-in user                            |
| GET    | `/api/dashboard`            | Totals, monthly payments, activity        |
| GET    | `/api/clients`              | Clients with billing totals               |
| GET    | `/api/invoices`             | `?status=`, `?client=`, `?q=` filters     |
| POST   | `/api/invoices`             | `{ clientId, dueDate, notes, items[] }`   |
| GET    | `/api/invoices/:id`         | Invoice with its history                  |
| POST   | `/api/invoices/:id/send`    | Emails the client (takes a few seconds)   |
| POST   | `/api/invoices/:id/pay`     | Marks a sent invoice as paid              |
| GET    | `/api/settings`             |                                           |
| PUT    | `/api/settings`             | Partial update                            |
| POST   | `/api/dev/reset`            | Development only                          |

Line item amounts are in cents (`unitAmount: 12500` is $125.00).

## Keyboard shortcuts

- `/` focuses invoice search
- `Esc` closes the new invoice dialog

## Checks and tests

```sh
npm run check        # syntax-check every module
npx playwright test  # end-to-end tests (Playwright is not installed by default)
```
