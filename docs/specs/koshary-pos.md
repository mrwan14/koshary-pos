# Spec: Koshary POS (desktop cashier)

Status: Draft, waiting for approval · Date: 2026-11-21

## Problem
A single-branch koshary shop needs a fast, offline cashier system. Cashiers need to ring up orders, take cash and print a receipt. The owner needs to see sales numbers without relying on paper or memory.

## Users
- **Cashier**: logs in with a PIN, opens a shift, sells, prints receipts, closes the shift.
- **Admin (owner)**: everything the cashier can do, plus menu/prices, users, settings, cancellations and reports.

## Goals
- An order can be rung up and printed in under 15 seconds.
- Works 100% offline on one Windows PC. Also runs on macOS for testing.
- Arabic-only UI (RTL), EGP currency.

## Non-goals (for now)
Multiple branches, cloud sync or remote reports, card/wallet payments, delivery management, kitchen printer, cash drawer, auto-updates, English UI, inventory/stock.

## Requirements

### Menu
- **R1** Koshary is sold in 4 sizes: صغير / وسط / كبير / عائلي. Admin can edit each price.
- **R2** Add-ons (for example extra sauce, daqqa, crispy onions, chickpeas, hot sauce) have a name and price. Admin can add, edit and disable them. Disabled add-ons are hidden from the cashier but kept in history.
- **R3** Admin can add other simple items (drinks, desserts), each with a name and a single price, and can disable them.
- **R4** Order lines store the name and price at the moment of sale, so later price changes don't change old orders.

### Ordering and payment
- **R5** An order has one or more lines. A line is either koshary (size + 0..n add-ons + quantity) or another item (+ quantity). Lines can be edited or removed before payment.
- **R6** Order type is صالة (dine-in) or تيك أواي (takeaway). Default is takeaway.
- **R7** Payment is cash only. The cashier enters the amount received and the system shows the change. Payment is blocked if the amount received is less than the total. There are quick-amount buttons (exact, 50, 100, 200).
- **R8** Optional tax % and service %. Both are off by default and admin turns them on in settings. Amounts are calculated in whole piasters and rounded to 2 decimals.
- **R9** Each order gets a daily number that starts at 1 every day (based on the local date of the PC).
- **R10** Confirming payment saves the order and then prints. A failed print never loses the order, and the receipt can be reprinted from the order history.
- **R11** Cancelling a paid order needs an admin PIN and a reason. It is logged and excluded from revenue.

### Users and shifts
- **R12** Users log in with a 4-digit PIN. PINs are stored hashed. On first launch the app creates an admin with PIN `0000` and asks you to change it.
- **R13** Selling requires an open shift. Opening a shift records the starting cash. Closing a shift records counted cash and prints a Z-report: orders, revenue, cancellations, expected cash vs counted, difference.

### Receipt and printing
- **R14** 80mm thermal receipt in Arabic: logo, shop name, address/phone, order #, order type, date/time, cashier, lines with add-ons, subtotal, tax/service (if on), total, paid, change, footer message.
- **R15** Prints silently to the printer chosen in settings, with a "test print" button. Receipt width can be switched to 58mm in settings.

### Admin analysis
- **R16** Reports for today / this week / this month / custom range: revenue, order count, average order value, sales by size, top add-ons, top other items, sales by hour, sales by cashier, cancellations.
- **R17** Export the report range to Excel (.xlsx).

### Data and safety
- **R18** Local SQLite database. Automatic daily backup to a folder chosen in settings, keeping the last 30 backups, plus a "backup now" button and restore.

## Acceptance criteria (examples)
- AC1 (R5,R8): Given Large = 40 and extra onions = 5, when the cashier adds 2× Large + onions, then the total = 90.00.
- AC2 (R7): Given total 90, when received = 100, then change = 10. When received = 80, the pay button is disabled.
- AC3 (R9): The first order after midnight is #1. The order just before midnight kept its number.
- AC4 (R10): Given the printer is unplugged, when paying, then the order is saved, an Arabic error toast appears and reprint works from history.
- AC5 (R4): After changing Large to 45, yesterday's orders still show 40 in reports.
- AC6 (R11): A cashier PIN can't cancel. An admin PIN cancels, and the order no longer counts in revenue.
- AC7 (R13): Shift opened with 500, cash sales 1,200, counted 1,690, so the Z-report shows expected 1,700 and difference −10.
- AC8 (R12): Logging in with a wrong PIN shows an error. After 5 wrong attempts, login is blocked for 30 seconds.

## Edge cases
Double-clicking Pay saves only one order. An empty cart can't be paid. Quantities are limited to 1–99. Received amounts are limited to 0–100,000. The app being closed with an open shift resumes that shift on relaunch. Changing the PC clock affects the daily number (accepted). There's no printer configured, so a prompt points to settings.
