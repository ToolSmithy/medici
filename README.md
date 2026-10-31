# Medici — Patron Master

A free, open-source desktop app for Patreon creators: see every
patron, track exactly what each one is owed and what you've
delivered, build credit scrolls for your videos, pick weighted
winners, plan events across timezones, cross-check your Discord
server, and get real analytics and accounting from your own payment
history.

**Everything lives on your computer.** Your data and API keys never
touch a server of ours — there isn't one. The optional Google
sign-in keeps a copy of your service connections in a hidden file in
*your own* Google Drive so they follow you between machines; patron
data itself never leaves your machine.

Medici is part of [Tool Smithy](https://www.patreon.com/c/ToolSmithy),
which exists to share free, useful tools.

## Install

Download the latest `Medici_x64-setup.exe` from
[Releases](https://github.com/ToolSmithy/medici/releases) and run it.
Updates arrive in-app (signed, one click).

The `V7.x` releases are the previous generation (a Python/tkinter
app, closed source); V8 onward is this codebase.

## Highlights

- **Patrons** — search, filters, tiers (auto-folded groups), notes,
  months-paid with manual adjustments that survive every sync.
- **Fulfilment** — a derived ledger of who is owed what (monthly /
  per-year-paid / one-time rewards), work statuses, honour-highest-
  tier from the real pledge history, over-delivery cleanup.
- **Scrolls** — credit scrolls with live layout, per-tier styling,
  zoom, presets and image export.
- **Picker** — weighted random picks with win limits and
  return-to-pool rules.
- **Events, Landmarks, Discord** — timezone-shareable events,
  milestone reminders, and a server cross-check (who should be in,
  who shouldn't).
- **Activity, Revenue, Accounting** — real charts from your payment
  history, payout-CSV imports, goals and forecasting.
- **Multi-account** — each account is a fully isolated workspace.

## Development

Vite + React + TypeScript + Tailwind in a Tauri 2 shell.

```
cd app-directory
npm install
npm run dev          # browser preview (API calls need the desktop shell)
npx tauri dev        # the real desktop app
npx tauri build      # NSIS installer
```

Tests (`npx vitest run`) include a parity harness that verifies the
ported calculation core against the previous generation's engine on
a real campaign export — point `MEDICI_PARITY_CSV` at a members CSV
to enable it. The Google sign-in loads its OAuth client from
`medici-google-client.json` in the app-data folder and stays dormant
without it.

## License

[MIT](LICENSE) · © 2026 Tool Smithy
