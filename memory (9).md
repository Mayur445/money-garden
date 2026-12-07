# Money Garden (Fresh Rebuild) — Project Memory

Last updated: 4 December 2026

## Project
Personal, offline-first desktop finance tracker. Electron + React + TypeScript + Vite + local SQLite (`node:sqlite`).

**Current folder:** `C:\Users\HP\money-garden-fresh`
Ignore older projects: `C:\Users\HP\money-garden-new` and `C:\Users\HP\money-garden\money-garden`.

## Environment
- Node.js v23.11.0, npm 10.9.2
- Vite template: React + TypeScript, linter = ESLint
- `package.json`: `main` = `electron/main.cjs`, version 1.0.0
- Ignore harmless npm output: EBADENGINE warnings (ESLint wants Node 20/22/24), deprecated warnings, audit vulnerabilities. Never run `npm audit fix --force`.
- Fonts installed via npm (work offline): `@fontsource-variable/bricolage-grotesque` (headings), `@fontsource-variable/figtree` (body).
- Packager: `electron-builder` (dev dependency).

## Commands (project root)
- Build check: `npm run build`
- Dev: Terminal 1 `npm run dev`, Terminal 2 `npm run electron`
- Syntax check for .cjs files: `node --check electron/<file>.cjs`
- Build Windows installer: `npm run dist` (runs `build:app` = `tsc -b && vite build --base=./`, then `electron-builder --win`). Output in `release/` (Money Garden Setup 1.0.0.exe).
- If packaging fails with a symbolic-link privilege error: turn on Windows Developer Mode or run PowerShell as Administrator.
- Installer is unsigned, so Windows shows "Windows protected your PC" → More info → Run anyway.

## Files (all created and build-checked)
| File | Purpose |
|---|---|
| `index.html` | Title "Money Garden", leaf emoji favicon |
| `electron-builder.yml` | Packaging config (NSIS installer, desktop + Start menu shortcuts) |
| `electron/main.cjs` | Window, IPC handlers, CSV export (full category path), backup/restore dialogs, category handlers |
| `electron/preload.cjs` | Exposes `window.moneyGarden` API (incl. `categories`) |
| `electron/database.cjs` | SQLite schema, category tree + migration, transactions, month summary, backup/restore |
| `src/electron.d.ts` | Global TypeScript types for the API |
| `src/index.css` | Garden theme (see Design) |
| `src/format.ts` | Rupee, date, month helpers |
| `src/QuickAdd.tsx` | Add AND edit transaction modal; Category → Sub-category → Type pickers; loads tree itself |
| `src/Dashboard.tsx` | Month stats, editable savings goal, spending by top-level category |
| `src/Accounts.tsx` | Account cards, add, archive |
| `src/History.tsx` | Search, filters (category filter includes sub-levels), 50-per-page pagination, full category path, edit, delete, Export CSV |
| `src/Categories.tsx` | Manage categories: add, rename, hide/show, reorder, delete (unused only) |
| `src/Backup.tsx` | Backup and Restore page |
| `src/App.tsx` | Sidebar (Dashboard, History, Accounts, Categories, Backup), routing, FAB, toast |

Removed: `src/App.css`, `src/assets/` (Vite leftovers).

## Database design
- Money stored as integer paise, exposed as rupees.
- Tables: `accounts`, `categories`, `transactions`, `settings`.
- `categories`: id, name, kind (expense/income), parent_id, sort_order, archived. Max 3 levels. Unique name per kind + parent (case-insensitive).
- `transactions` has `category_id` plus the legacy `category` text (always the top-level name).
- On startup: categories are seeded if empty; older transactions get `category_id` from their saved top-level name. Restoring an older backup is upgraded the same way.
- Live file: `app.getPath('userData')/money-garden.db`. The installed app may have a different data folder from the dev app, so move data with Backup → Restore.
- Defaults: "Cash" account, savings goal ₹10,000.
- Account kinds: bank, cash, wallet, card.

## Categories (seeded)
**Money out (15 top-level, with sub-categories):** Food, Groceries, Home, Bills & Utilities, Transport, Health, Shopping, Personal, Entertainment, Travel, Education, Financial, Gifts & Giving, Pets, Miscellaneous.
Health has two groups: Medicines (Tablets & capsules, Syrups & liquids, Ointments & creams, Drops, Injections, Ayurvedic / homeopathy, Vitamins & supplements) and First aid (Bandages & dressings, Cotton / gauze / plasters, Antiseptics), plus Doctor consultation, Lab tests & scans, Hospital & procedures, Dental, Eye care & glasses, Medical devices, Gym & yoga.
**Money in:** Salary, Business, Freelance, Interest, Rent received, Refund, Gift received, Other.
Rules: any level can be used for a transaction; renaming updates old transactions; categories with transactions can be hidden but not deleted; hiding hides everything inside; hidden categories are not offered for new transactions.

## API (`window.moneyGarden`)
- `meta.getCategories()` (legacy, unused by screens)
- `categories.getAll({ kind?, includeArchived? })`, `add`, `rename`, `move`, `setArchived`, `remove`
- `accounts.getAll()`, `getAllIncludingArchived()`, `getBalances()`, `add()`, `setArchived()`
- `transactions.add()`, `update()` (both take `categoryId`), `remove()`, `query(filters)` → `{ rows, total }`, `exportCsv(filters)`
- Transaction rows include `categoryId`, `category`, `categoryPath`.
- `summary.getMonth(month)` (`YYYY-MM`)
- `settings.getSavingsGoal()`, `setSavingsGoal()`
- `data.backup()`, `data.restore()`

## Finance logic
Opening/carry-forward + income − expenses = money left.

## Backup and restore
`VACUUM INTO` backup to a user-chosen `.db`. Restore validates the file, asks for confirmation, saves a safety copy to `userData/backups/before-restore-<timestamp>.db`, replaces the database, returns to Dashboard.

## Design (user-approved: "Wow. Impressive.")
- Courtyard-arch tiles (Dashboard stats and account cards) in solid blue, leaf green, vermilion, marigold, pink, with a subtle jaali dot texture.
- Sidebar: fresh leaf green with dot pattern, marigold arch logo, colourful icon chips, a row of flowers and leaves along the bottom (inline SVG in CSS).
- Main area: light cool page (#f6f8fc) with a faint leaf and blossom pattern; page titles end with a 🌿.
- Fonts: Bricolage Grotesque (headings), Figtree (body).
- User rejected earlier versions as too minimal (cream/clay), too extravagant (thick black outlines, rainbow stripes) and too plain. Sidebar black was "too much black".
- Palette: ink #15131f, vermilion #f0392b, orange #ff7a00, marigold #ffb800, leaf #12a150, blue #1f5bff, pink #ff4f8b, sky #17b8f0.

## Development preferences
1. Complete replacement files, never snippets.
2. One file at a time.
3. Preserve working features.
4. Concise step-by-step instructions.
5. User runs `npm run build` after each file; wait for "done".
6. Use the latest file the user supplies.
7. Keep responses token-efficient.

## Progress
- Steps 1–37 complete (core app, categories, bright garden redesign).
- Steps 38–39: electron-builder installed, scripts and `electron-builder.yml` added, `npm run dist` run; user reported "done" (installer built).

## Next steps (not started)
- Confirm the installed app works, then restore data from backup if needed.
- Step 40 idea: Dashboard "growing garden" — savings goal shown as a plant that grows from seed to flowering bush (`src/Dashboard.tsx`).
- Custom Money Garden app icon (replace default Electron icon).
- Later ideas: recurring transactions, charts over several months.
