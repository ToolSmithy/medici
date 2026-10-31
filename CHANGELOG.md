# MEDICI V8 (Tauri rebuild) — Changelog

The ground-up rebuild of Medici on web UI + Tauri 2: modern look,
small installs, built-in signed updater, mobile/web reachable later.
Fresh build — no data migration or updater bridge from V7 (only two
V7 installs exist). The V7 tkinter app stays the shipping product
until this reaches parity and ships as V8.0.

Track conventions: UI first with mock data (`src/mock/data.ts` — no
real database yet), one screen at a time. Versions are `V8.0-dev`
until the first public release. Entry style matches V7.2+: **New**
first, then **Improvements**, **Fixes** last.

## V8.0 — 2026-11-01

Medici, rebuilt from the ground up — modern, fast, and open.

**New**
- **A new engine**: the whole app is rebuilt on a modern web UI in a
  tiny native shell (~5 MB installer, instant launch), with every
  calculation ported from the battle-tested V7 and verified
  byte-for-byte against it on real campaign data.
- **Sign in with Google** — link Patreon once, and your keys and
  verifications follow you to any computer via a hidden file in your
  own Google Drive. No Tool Smithy server, ever; your patron data
  itself never leaves your machine.
- **Multiple accounts**, each a fully isolated workspace with its own
  patrons, sign-ins, history and backups — switch from the avatar
  menu.
- **Everything from V7, feature-matched or better**: patrons,
  fulfilment with honour-highest-tier, rewards, credit scrolls with
  live preview and zoom, the weighted picker, events with timezone
  sharing, landmarks, Discord cross-checking, accounting with real
  payout imports and forecasting, and live Activity & Revenue
  analytics from your full payment history.
- **Signed in-app updates** — the version chip offers new releases;
  one click updates and relaunches.
- **Free and open source.** No sign-in requirement, no follow gate,
  nothing locked. The code is public in this repository.

## V8.0-dev — 2026-11-01

**New**
- **Sign in with Google — your Patreon link follows you between
  computers** (TSMR §5c, the pattern proven in Cicero V1.0–V1.3).
  The account menu gains Sign in with Google (consent in the system
  browser, PKCE loopback); the signed-in account's CONNECTIONS —
  Patreon keys + tokens, Discord bot, YouTube link — keep a cloud
  copy in a hidden app-data file in YOUR OWN Google Drive (no Tool
  Smithy server, ever). Link Patreon once; sign in with the same
  Google account anywhere and Medici signs itself into Patreon with
  the same keys and verifications. Patron data itself stays local.
  Launch pulls fresher tokens BEFORE any sync; every new link or
  token rotation pushes after a 2.5s settle; conflicts resolve
  newest-wins, with Cicero's hard-won first-contact guardrail (an
  unlinked fresh sign-in always PULLS — it can never wipe the cloud
  copy) and a one-slot before-pull safety file. Decision logic is
  unit-tested (tests/cloudsync.test.ts).
- **Accounts route by Google identity** (Cicero model): signing in
  with an email that already has an account switches to it; a new
  email gets its own fresh repository whose first sync brings that
  account's connections down; an account without Google yet gets
  linked in place. Account rows show their email; the menu shows a
  live links-synced chip with Sync now and a local-only Sign out.
  Pending pushes are cancelled on every switch so they can never
  write into the wrong repository. Plain local accounts still work.
- The Google OAuth client loads from `medici-google-client.json` in
  the app-data root (the shared Tool Smithy desktop client, same as
  Cicero) — dormant until that file exists, and no secret ever sits
  in the open-source repo.

**Improvements**
- TSMR synced V3 → V5: no gate of any kind anywhere (following Tool
  Smithy was already not required in V8 — now it's policy family-
  wide), and no personal brand in text or code — About reads
  © Tool Smithy, comments/tests/changelog entries are scrubbed, and
  the parity CSV path moved out of source into a gitignored pointer
  (or the MEDICI_PARITY_CSV env var). A repo-ready .gitignore keeps
  machine-local build config and real-data fixtures out.

**Fixes**
- **The logo is the logo again**: the in-app mark had been redrawn as
  an SVG approximation (upward arch, three thin pillars) that drifted
  from the real MediciLogo4 — the component now renders the actual
  asset everywhere (sidebar, loading, welcome, about), the browser
  favicon was still the template's purple placeholder and now shows
  the mark too, and the unused template icon sprite is gone. The
  Tauri window/taskbar icons were already generated from the real
  logo and are untouched.
- The Google/YouTube link would have failed at runtime: the oauth
  plugin needs explicit `oauth:allow-start`/`allow-cancel`
  capabilities — its `default` set doesn't include them (found the
  hard way in Cicero).
- Launch auto-syncs now read the connections through the live ref,
  so a cloud pull that lands fresher Patreon tokens is what the
  first sync actually uses.
- **V7.3 ↔ V8 parity audit run** — every V7 feature walked against V8
  with fixes applied on the spot; the full findings + fix log live in
  `V7-V8 PARITY AUDIT.md`. Headlines: REAL multi-account (per-account
  data/sign-ins/backups, in-place relaunch — the switcher was a mock),
  daily rotating data backups (keep 14), the undo-history popup
  ("undo to here"), reward Active flags, the landmarks engine
  re-ported faithfully (join-date anniversaries, warn windows, rule
  names/tiers, ack-covers-earlier-years, self-healing baseline),
  settings that actually do things (confirm Deliver ALL, start tab,
  Patreon/Discord launch freshness), Patrons' Discord/hidden filters,
  accounting item editing + chart toggles, persisted chart notes,
  post impact, drop-off/pick-up, tier Combine/Exclude tools, and an
  About popup. All pages re-checked at the minimum window size.
- **In-app updater wired (Phase 4 complete)**: Tauri's signed updater
  checks GitHub on launch; when an update exists the version chip
  turns red ("V8.1 available") and the version popup gains "Update to
  X & restart" with a live download percentage (NSIS passive install,
  auto-relaunch). The version popup now lists the REAL GitHub release
  history with each release's notes, and older versions open their
  release page for a manual install (the V7 revert feature, kept
  honest). The whole thing is DORMANT until a V8 release carrying a
  latest.json asset is published — until then every check fails
  silently and the chip just says "latest". Signing keypair generated
  to `_KEYS\medici-v8-updater.key` (NEVER goes in the public repo;
  builds sign via the TAURI_SIGNING_PRIVATE_KEY env var).
- **Google / YouTube integration ported**: Settings grew a Socials
  tab. The free path needs no account — paste a channel URL/@handle/
  id and Fetch pulls the public uploads feed (~15 latest per fetch,
  history accumulates). The optional Google link (own OAuth client,
  view-only scopes, consent in the system browser via a Rust-side
  loopback catcher) syncs the FULL upload archive plus monthly
  estimated revenue — which flows straight into the Accounting rows.
  Uploads show as markers on the Activity & Revenue charts alongside
  Patreon posts. Google tokens persist immediately on every rotation,
  like the Patreon ones.

**Fixes**
- YouTube channel resolution no longer trusts the page's first
  `"channelId"` — YouTube now embeds OTHER channels' ids there, so V7's
  regex resolves a channel handle to the wrong channel. Definitive markers
  (canonical link, browseId) are tried first; verified live against
  the real channel. Feed-server outages (YouTube 404s/500s ALL feeds
  for hours at a time, intermittent since late 2025) now surface as a
  plain "try again later" instead of a raw HTTP error.
- **Accounting engine ported and parity-proven** (`logic/accounting.ts`
  vs V7 `ph_accounting.py` on the real history): per-month Patreon
  money (REAL net where a payout CSV was imported, gross estimate from
  the charge history elsewhere), the additive current-month estimate
  (money banked + the median rest-of-month of the last 3 full months),
  year-to-date + full-year forecast, the auto goal (prev-3-months
  average × 1.3, rounded up clean), and the damped level-plus-trend
  Patreon forecast. The Accounting tab now runs on it: real bars with
  faded estimate/forecast months, Import payout CSV… (tolerant header
  matching), goal stepper, and income/cost items — all stored in the
  data with full undo (schema 6).
- **Discord cross-check ported and parity-proven**: link a bot (token
  + server id, stored beside the Patreon tokens, never in undo), fetch
  the member list with a live counter, and the tab cross-checks it
  against the roster with V7's exact rules — green in-server, yellow
  entitled-but-missing, red shouldn't-be-in (with their patron status
  so kicking is fair), grey Allowed exemptions, bots never counted as
  intruders, unknowns left unjudged. Exact Discord-user-id matches
  (from API syncs) beat username matching; handles normalise case/@/
  legacy #1234. Access tiers and the Allowed list live in the data
  (undoable); Remove-from-server asks inline first. The parity suite
  diffs the TS rows against V7 `discord_rows` on a fixture built over
  the real roster.
- Patrons now keep the Discord **handle and user id separately**
  (CSV imports carry handles, API syncs carry ids; each refreshes only
  the one it knows) — a schema-5 migration untangles data where a sync
  had written the numeric id into the handle column.
- **Payment history + honour system ported and parity-proven**: the
  Patreon popup gains a "Download history" row (pledge events + posts,
  live progress counter, stored in its own analytics file outside
  undo, exactly like V7's analytics.json). "Honour highest tier held"
  on Fulfilment is real now — the best tier each patron EVER held
  (reconstructed from the charge history) decides WHICH rewards apply
  and the yearly accrual price, marked with a violet ✦ chip; the
  full-years-paid rule still applies, so honouring never hands out
  gifts early. The parity harness compares the TS port against V7's
  `highest_tier_groups` on the real 31,065-event history: all 1,234
  honoured patrons identical.
- **Activity & Revenue run on the real history**: daily paid-member
  and MRR series walked from the pledge events (V7 dailySeries),
  joins/cancels/net inside the selected window counted from the
  events, "at risk" = active patrons whose last charge was declined,
  the movement feed shows the real latest joins/cancels/up/downgrades,
  and post markers come from the downloaded posts. Demo series remain
  as the fallback until a history is downloaded.
- **V7 history carried over**: the existing V7 analytics.json
  (31,065 events, 239 posts) migrated into the V8 data folder — the
  formats matched one-to-one, so charts are full from first launch.

**Fixes**
- Tiers stored before the folding change (raw titles like "Gold
  (Archived)") are folded once by a schema-4 migration — patron tiers,
  reward/event tier lists, scroll groups and picker groups/weights all
  normalise on first load.
- Revenue now counts annual pledges at their monthly equivalent (an
  annual $61 patron no longer looks like $61/mo), derives the tier
  breakdown from the tiers actually present (not the demo list), and
  "Collected (30d)" sums the charges that really went through.
- Another PowerShell-round-trip mojibake ("Â·") repaired, in the
  Patrons "since" column.
- **Phase 4 begins — live Patreon sync**: the API layer is ported
  from V7 (`api/patreon.ts`): campaign discovery, paginated member
  fetch shaped exactly like CSV rows (same merge, same guardrail,
  same app-recorded-data protection), token refresh with rotation
  persisted IMMEDIATELY, 401→refresh→retry, 429 Retry-After, the
  highest-paid-tier pick, annual-cadence pledge yardstick, Discord
  ids from social connections. HTTP runs through Tauri's Rust side
  (scoped to patreon.com — no CORS); the browser preview says
  honestly that connecting needs the desktop app.
- **Link flow is real**: the Patreon popup's fields save to a
  separate connections file (never in undo), Save & connect verifies
  the campaign, links, and runs the first sync with a live member
  counter; linked state shows campaign name + last sync, with Sync
  now and Unlink. The header chip reflects linked/syncing/unlinked
  truthfully. Tokens are stored locally in plain JSON for now —
  encrypting at rest (Stronghold) is on the Phase 5 list.

## V8.0-dev — 2026-10-14

**New**
- **Everything you build now persists** (schema 3): scrolls (with
  styles, sorts and per-tier looks), the picker's config and its
  picked history, events, and landmark rules + acknowledgements all
  live in the store with full undo. Scroll management grew New /
  Delete and an empty-state; the picker's return-to-pool rule
  (days/picks) actually computes now; picked entries remember the
  patron, so renamed patrons keep their history.
- **Landmark engine ported** (`logic/landmarks.ts`): anniversaries
  recur per milestone year (acknowledging the 2-year doesn't hide the
  3-year), lifetime/months crossings are one-time, acknowledgements
  persist. Still to port: V7's advance-warning window and the
  auto-baseline for ancient anniversaries.
- **Date format setting is live everywhere** dates show — Patrons,
  Picker history, Events (list, calendar text and the share-panel
  announcement all follow D/M/Y ↔ M/D/Y).
- Tier pills on Scroll/Picker/Events follow discovered tiers now
  (not the demo list), and scrolls honour hide-from-scroll and
  custom scroll names.

**Fixes**
- Repaired mojibake ("â€¦") introduced by a PowerShell file
  round-trip — the V7 gotcha list strikes again; all source edits go
  through the proper tools now.
- **Phase 3 — the logic port, parity-proven**: V7's battle-tested
  calculation core now lives in TypeScript (`src/logic/core.ts`) —
  months-paid (annual floor + 0.05 tolerance), is-active (free
  members never count), per-PERIOD monthly rewards, yearly =
  per-full-year-paid, include-former semantics, median tier pricing.
  **The parity harness** (`tests/parity.test.ts`, `npm test`) runs
  the V7 Python as the oracle on the real 5,518-member CSV and
  asserts identical output: all six suites green on first run —
  every patron's months/active/cadence and both full ledgers (2,772
  + 7,499 rows) byte-identical.
- **Deliveries are records now** (who/reward/period/date), exactly
  the V7 model — the fulfilment ledger is DERIVED, never stored.
  Monthly rewards are due per month with the period shown in the Due
  column; undo-one removes the newest record; clean-up removes
  excess records. Stored data migrates schema 1 → 2 automatically.
- Honour-highest-tier stays a stub until the payment history arrives
  with the Patreon API (Phase 4) — its checkbox says so.
- **Phase 2 — the real data layer**: patrons, rewards and the
  fulfilment ledger now persist. Desktop: JSON files in
  %APPDATA%\com.toolsmithy.medici with atomic tmp+rename writes;
  browser preview: localStorage — one storage abstraction, which is
  also the future web target's seam. Settings (dark mode, date
  format, welcomed) persist too.
- **Undo/redo for real**: snapshot checkpoint BEFORE every mutation
  (the V7 rule), coalescing for rapid edits, Ctrl+Z / Ctrl+Y and the
  bottom-bar buttons live, LAST ACTION narrates undos/redos. 50-step
  stack.
- **CSV import**: full Patreon members-export parser (RFC-4180,
  header-tolerant), reachable from the welcome card, the Patreon-link
  popup and Settings → Data. The V7 invariants hold: imports refresh
  Patreon-sourced fields only — notes, statuses, deliveries and
  scroll settings survive; missing patrons are kept and flagged, and
  an import dropping >10% of listed patrons is held for
  confirmation. Verified against the real 5,518-row campaign export.
- **Tiers are discovered from data** (price-ranked), not hard-coded:
  filter pills and chips follow whatever tiers an import brings,
  with stable auto-assigned colours for unknown names. Header counts
  and import age are live store data; Settings → Data shows where
  data lives and offers a two-step factory reset back to demo.
- Known gaps to close next: the date-format setting isn't wired into
  the table date displays yet, and Scroll/Picker/Events/Landmarks
  definitions still live in page state (they persist when their
  entities join the store with the Phase 3 logic port).
- **Polish batch — the popup family** (all on one shared Modal shell:
  Esc and click-outside close everything, matching animations):
  welcome card on first run (link / import CSV / start), the Patreon
  link setup card with copy-chips for every portal field, delivery
  clean-up (pre-ticked excess-only rows, amber remove), version
  history from the bottom-bar chip (current version badged, notes
  viewer), and the account-switcher avatar menu with "Add another
  Patreon account…". App-wide toast system for quiet confirmations.
- **Scroll finishing touches**: per-tier styling rows ("All tiers
  styled the same" off → per-tier colour, bold/italic, size) and
  export presets (save/apply the whole look; kept in local storage
  until the real store lands).
- **First installer built**: `Medici_8.0.0_x64-setup.exe` — **1.9 MB**
  (V7's bare exe was 30.5 MB), NSIS, with Start-menu entry and
  uninstaller. Unsigned for now, so SmartScreen will warn — code
  signing stays on the launch list.
- **Tauri shell is live**: Medici runs as a real native Windows app —
  own window (1560×920, min 1100×680, centred), the Medici logo as
  the app icon (full icon set generated, Android/iOS included for
  later), identifier com.toolsmithy.medici, hot-reload intact.
  Toolchain: Rust 1.99 + VS Build Tools 2022; cargo builds land
  OUTSIDE Dropbox (src-tauri/.cargo/config.toml) — Dropbox locks
  files mid-compile. NOTE: Windows "Smart App Control" blocks local
  compilation outright (unsigned build scripts); it had to be turned
  off on the dev machine (one-way switch; Defender/SmartScreen
  unaffected).
- **Activity + Revenue screens** (Phase 1 — every page now exists):
  shared annotated SVG trend chart (`TrendChart`) with area fill,
  hover crosshair (date top-centre, value chip at the cursor), post
  markers as dots on the line, note pins, and **click-to-pin-a-note**
  with an inline popover. Activity: period selector, stat cards
  (active/joins/cancels/net/at-risk) and the recent-movement feed.
  Revenue: gross-value cards with the mixed-currency disclaimer, the
  pledge-value chart, and the tier breakdown table with inline %
  bars for member and value share.
- **Accounting screen** (Phase 1): summary cards (income/costs/net
  this month, goal progress, trailing 12-month net), the monthly
  bar chart as crisp SVG — Patreon net + other income stacked vs
  costs, dashed goal line, the current month drawn faded as an
  additive ESTIMATE, hover tooltips with the full breakdown — a
  live goal stepper, payout-CSV import stub, and editable income /
  running-cost item lists with inline add rows. This chart is the
  pilot for the Activity/Revenue chart system.
- **Landmarks screen** (Phase 1): rule list with per-rule active
  ticks and an editor (anniversary / lifetime / months-paid
  triggers), and the surfaced table sorted most-notable-first with
  Acknowledge selected.
- **Discord screen** (Phase 1): linked chip, Everything/Problems
  filter, access-tier line, hide-bots toggle, colour-coded roster
  (red shouldn't-be-in · amber entitled-but-missing · green in ✓ ·
  Allowed exemptions), live counts, and Toggle Allowed / Remove
  from server actions.
- **Picker screen** (Phase 1): pool config (tier pills, tickets per
  member 0–99,999 with live per-member odds, 0 = tier sits out, max
  active picks, return-to-pool days/picks rule), the pool with 🎟
  counts, picked history with faded returned names, the compliance
  line linking Patreon's rules — and the reveal: names flick past,
  slow, land with a green bump and a confetti burst, then Pick
  another / Done. Free members stay poolable by design.
- **Events screen** (Phase 1): event time zone with a live "time
  there now" clock (browser's own timezone database — V8 ships no
  tzdata), a calendar popover for the date (today outlined, month
  flipping), hour/quarter-hour cycle-steppers with an am/pm toggle,
  optional end time showing the duration, tier pills, the soonest-
  first events list (past events faded), and the Share with patrons
  panel: tickable zones and the ready-to-paste announcement text
  with per-zone conversions.
- **Shared component kit begins** (`components/ui.tsx`): Checkbox,
  Stepper, CycleStepper, Opt — now used across four screens.
- **Scroll screen** (Phase 1): full options panel (saved scrolls,
  tier pills, caps/trim, sort incl. "grouped to top", Text block ↔
  Columns, Wide↔Tall slider with live row count + direct row entry,
  colours, font/size, bold/italic/align toggles, spacing steppers),
  live canvas preview with wheel zoom, 🔍±/100%/Fit controls and a
  zoom % readout, Copy text, and real JPEG export via download.
- **Scroll layout engine in TypeScript** (`src/scroll/layout.ts`) —
  the first V7 logic port: text-block flow with the geometric
  wide↔tall interpolation, ratio-for-rows, columns, and the
  grouped-to-top banding, all drawing through one shared renderer so
  preview and export are pixel-identical.
- **Rewards screen** (Phase 1): editor panel (name, frequency with
  the every-year-paid explainer, tier pills) + rewards table;
  add/edit/delete work against the mock store, and Fulfilment's
  reward filter follows them live.
- **Fulfilment screen** (Phase 1, mock): reward filter, include-former
  + honour-highest checkboxes (honoured rows get a ✦ marker), the
  ledger table with click-to-copy emails, Due/Delivered counts, and
  monday-style status chips — clicking one opens the floating status
  picker (statuses, clear, Deliver one). Footer: Deliver one / Undo
  one / Deliver ALL, Show delivered, Clean up stub. Undelivered rows
  sort first; delivering re-sorts live.
- **Note editor modal** shared by Patrons and Fulfilment: 18-icon
  picker, short note (shows in the row), detailed note, Save/Clear.
- **In-memory mock store**: clicks actually do things — notes save,
  statuses set, deliveries tick, and the bottom bar's LAST ACTION
  updates live with a timestamp (the real persistent store lands in
  Phase 2).
- Project scaffold: Vite + React + TypeScript + Tailwind 4 in
  `app\` (Tauri shell to be added once the Rust toolchain is
  installed — the UI phase doesn't need it; dev-preview via
  `npm run dev`).
- Medici design tokens (red #d92d31, shell/card/line/ink palette,
  Segoe UI) with a class-based dark theme.
- **App shell**: sidebar with all 11 pages (icons, badges, active
  state), header (counts · sync age · Patreon chip · avatar),
  bottom bar (settings gear, undo/redo, centred LAST ACTION,
  version chip).
- **Patrons screen** (mock data, 64 invented patrons, generic tier
  names): search, status/pays selects, per-tier toggle pills, tier
  chips in-table, note column (+ icon/short note), row selection,
  sticky header, footer actions, live "Showing N patrons" count.
- **Settings modal**: dimmed animated card, General / Display /
  Socials categories, working toggles — including dark mode — and
  a D/M/Y · M/D/Y segmented control.
