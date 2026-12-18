# Ledger Board

A small bookkeeping board that runs entirely in the browser. Record income, expenses and transfers between accounts, filter them, watch monthly budgets, and export CSV. No server, no account: data lives in this browser's local storage.

## Features

- Entries with date, amount, category, account and note; edit and delete
- Accounts with opening balance and live balance, transfers between accounts
- Monthly budgets per category with ok / warning (80 %) / over states
- Search and filters (type, account, category, month or all months), sortable columns
- Charts: spending by category, income vs expenses for the last six months
- CSV export of the current filter
- Light and dark theme, phone layout
- 22 invented example entries on first open (reset any time from the footer)

All amounts are stored as integer cents, so sums never drift.

## Run it

```
python -m http.server 8000
```

Open http://localhost:8000/. Tests need Node 18 or newer:

```
npm test
```

## Files

| File | What |
|---|---|
| `ledger.js` | Pure logic: amount parsing, balances, filters, budgets, series, CSV |
| `seed.js` | Example data, dated relative to today |
| `app.js` | Rendering, dialogs, storage (DOM built without `innerHTML`) |
| `tests/ledger.test.js` | Node test runner tests for the logic |

CSV cells that start with `=`, `+`, `-` or `@` get a leading quote so spreadsheets do not run them as formulas.

Built by Karam. MIT licensed.
