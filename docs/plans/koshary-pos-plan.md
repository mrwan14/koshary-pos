# Plan: Koshary POS

## Stack
- **Electron + electron-vite + React + TypeScript**: one codebase builds a Windows `.exe` (NSIS installer) and a macOS `.dmg`.
- **SQLite via better-sqlite3** in the main process. The renderer talks to it only through a typed IPC bridge (contextIsolation on, no Node in the renderer).
- **Printing**: the receipt is rendered as HTML in a hidden window, then `webContents.print({ silent: true, deviceName })`. This gives perfect Arabic shaping, unlike raw ESC/POS, and works with any Windows thermal printer driver.
- **UI**: Tailwind (RTL), Cairo font bundled locally (offline), Recharts for charts, ExcelJS for export.
- **Tests**: Vitest for the pricing/money/shift/report logic and the DB layer (in-memory SQLite).
- **Windows build**: electron-builder from Mac (prebuilt better-sqlite3 binaries). A GitHub Actions Windows runner is the fallback if cross-build fails.

## Structure
```
src/main/        db/ (schema, migrations, repos), ipc/, printing/, backup/
src/shared/      types, money + pricing logic (pure, tested)
src/preload/     typed API bridge
src/renderer/    screens: Login, Shift, Cashier, Orders, Reports, Menu, Users, Settings
```

## Data model (summary)
users, shifts, sizes, addons, items, orders (daily_no, date, type, totals, status, cashier, shift), order_lines (snapshot name/price), order_line_addons (snapshot), settings (key/value), audit_log. Money is stored as integer piasters.

## Tasks (in order, each verifiable)
1. Scaffold Electron/Vite/React/TS + Tailwind RTL + Vitest. Run on Mac.
2. Money + pricing logic (TDD): line totals, tax/service, change. Covers AC1, AC2.
3. DB schema + migrations + seed (sizes, sample add-ons, admin 0000) + repos (TDD).
4. Auth: PIN login, hashing, lockout (AC8). Shift open/close + Z-report data (AC7).
5. Cashier screen: size buttons, add-on toggles, other items, cart, order type, pay dialog, daily number (AC3), double-submit guard.
6. Receipt printing + printer settings + test print + reprint. Save first, then print (AC4).
7. Orders history: reprint and admin cancel (AC6).
8. Admin: menu editor (prices/add-ons/items, snapshot check AC5), users, settings (shop info, logo, tax/service, printer, paper width).
9. Reports dashboard + Excel export.
10. Backups (daily auto, manual, restore).
11. Packaging: Windows installer + Mac dmg, app icon. Review, bug-hunt and security pass.

**Milestone A (fastest usable):** tasks 1–6, which give working selling + printing.
**Milestone B:** tasks 7–11.
