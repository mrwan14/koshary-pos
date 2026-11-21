# كاشير الكشري — Koshary POS

Offline desktop cashier for koshary shops (Windows, with a macOS build for testing): sizes + add-ons, Arabic thermal receipts, shifts with Z-report, sales reports with Excel export, and daily backups.

- **Download / install guide (Arabic):** https://mrwan14.github.io/koshary-pos/
- **Latest installers:** [Releases](https://github.com/mrwan14/koshary-pos/releases/latest)

## Development

```bash
npm install
npm run dev        # run the app
npm test           # unit tests
npm run dist:win   # Windows installer -> dist/KosharyPOS-Setup.exe
npm run dist:mac   # macOS dmg -> dist/KosharyPOS-mac-arm64.dmg
```

First login PIN is `0000` (you are asked to change it). Specs and plan live in `docs/`.
