# DukaanOS

Mobile-first PWA for local shops: 3-tap counter checkout, digital khata with bank-transfer reminders, light stock, supplier bill vault and a 60-second day close. Built to PRD v5.

```
client/   React 19 + TS + Vite 8 + Tailwind 4 + vite-plugin-pwa (custom SW) + idb + TanStack Query
server/   Node 20.19+ + Express 5 + zod + pg + jose + web-push (TypeScript)
stitch_dukaanos_retail_pos_ui_system/   design reference (tokens, spacing, typography); not imported
```

## Setup

1. **Supabase project:** enable Email OTP (and optionally Phone OTP with an SMS provider).
2. **Server env:** `cp server/.env.example server/.env` and fill in:
   - `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` (server only)
   - `DATABASE_URL`: the Supavisor pooled URL, port 6543
   - `DATABASE_URL_DIRECT`: used for migrations
   - `ELEVATION_SECRET`: 48+ random bytes
   - `VAPID_*`: from `npm run vapid --workspace server`
   - Leave `SUPABASE_JWT_SECRET` empty unless the project still uses the legacy HS256 secret. Otherwise tokens are verified against the project JWKS.
3. **Client env:** `cp client/.env.example client/.env` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Only public values go here.
4. **Install, migrate and run:**
   ```sh
   npm install
   npm run migrate                 # applies server/src/db/migrations/001..005
   npm run dev:server              # terminal 1 → http://localhost:8787
   npm run dev:client              # terminal 2 → http://localhost:5173 (proxies /api)
   ```
5. **Production:** run `npm run build`. Serve `client/dist` over HTTPS and run `node server/dist/index.js`. Set `VITE_API_URL`, `CORS_ORIGINS` and `PUBLIC_APP_URL` to the real origins.

`npm run assets --workspace client` regenerates the PWA icons and the alert chime (`public/sounds/dukaanos-alert.wav`).

## Deploying to Vercel (two projects)

Each folder is its own repo and its own Vercel project. In each project's settings, set **Root Directory** to the repo root. The `vercel.json` in each folder handles the rest.

**Server project** (`server/`): Express runs as one function (`api/index.js` loads the compiled `dist/app.js`). Every path is rewritten to it.

| Variable | Value |
|---|---|
| `SUPABASE_URL` | `https://<ref>.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | service role key (server only) |
| `SUPABASE_JWT_SECRET` | only if your project still uses the legacy JWT secret |
| `DATABASE_URL` | **Transaction pooler** string (port 6543) |
| `ELEVATION_SECRET` | 48+ random characters |
| `CORS_ORIGINS` | client URL, e.g. `https://dukaanos.vercel.app` (comma-separate several) |
| `PUBLIC_APP_URL` | client URL (used in `/r/…` customer links) |
| `VAPID_PUBLIC_KEY` / `VAPID_PRIVATE_KEY` / `VAPID_SUBJECT` | optional, for push alerts |
| `STAFF_EMAIL_DOMAIN` | optional (default `staff.dukaanos.app`): domain for the hidden addresses behind username-only cashier logins |

**Client project** (`client/`): Vite static build. All routes fall back to `index.html`, so refreshing any page works. The service worker and HTML are never cached stale, and hashed assets are cached for a year.

| Variable | Value |
|---|---|
| `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | publishable (anon) key |
| `VITE_API_URL` | server URL, e.g. `https://dukaanos-api.vercel.app` (no trailing slash, no `/api`) |

**Deploys only after tests pass:** both `vercel.json` files turn off Vercel's automatic deploys for `main`. Each repo's GitHub Action (`.github/workflows/ci.yml`) runs the tests and build, then calls a **Vercel Deploy Hook**. One-time setup per project:
1. In Vercel → project → **Settings → Git → Deploy Hooks**, create a hook named `ci` for branch `main`, and copy the URL.
2. In GitHub → that repo → **Settings → Secrets and variables → Actions**, add secret `VERCEL_DEPLOY_HOOK` with that URL.

If a test fails you get an email from GitHub, and production keeps the last good version.

**Backups:** see `docs/BACKUPS.md` in the server repo (nightly encrypted database backup and monthly photo backup, kept 30 days).

**Privacy and terms:** set `VITE_LEGAL_NAME`, `VITE_LEGAL_EMAIL` and `VITE_LEGAL_ADDRESS` in the client project to fill in `/privacy` and `/terms`.

**After the first deploy:**
- **Supabase:** go to Authentication → URL Configuration. Set Site URL to the client URL, and add `<client URL>/auth/callback` and `<client URL>/auth/reset` to Redirect URLs.
- **Region:** pick the Vercel function region closest to your Supabase region (Project → Settings → Functions).
- **Rate limits** are kept in memory per function instance, so they're best-effort on serverless.

## Security model

| Layer | What it does |
| --- | --- |
| **Private schema** | All tables live in `app`, which Supabase's Data API does not expose. The publishable key can only do Auth, so tenant tables can't be read directly with a user token. |
| **RLS as a second wall** | Every request runs inside `BEGIN … COMMIT` as `authenticated`, with the verified JWT claims (`set_config('request.jwt.claims')` + `set local role`). Every policy uses `(select auth.uid())`. Membership comes from `app.shop_members`, never from `user_metadata`. |
| **IDOR** | The server resolves the active shop. IDs are UUIDs. A foreign ID returns the same `404` as a missing one. |
| **Ledger integrity** | Totals and balances are recomputed server-side in integer minor units, and catalogue prices come from the DB. Ops are idempotent on `client_tx_id`. Invoices, khata entries, closings, refunds and audit logs are immutable (triggers), so corrections are credit notes. |
| **PIN** | scrypt hash per member, with lockout after 5 wrong attempts (persisted). Cost view, refunds, bank edits, CSV export and day-close lock need a 5-minute HMAC elevation token, which is cleared on idle or background. Credit-limit overrides check the owner's PIN and are audited. |
| **Uploads** | 300 KB cap, enforced during streaming. Checked by magic bytes, JPEG/WEBP only. Stored in private buckets under `<shop_id>/…`. Viewing uses 2-minute signed URLs. Client-side canvas re-encoding also strips EXIF. |
| **`/r/:token`** | 256-bit token, stored only as SHA-256. Expiry is checked against the DB clock and a CHECK constraint caps links at 1 hour. Responses are rate-limited, `no-store`, and never include phone, CNIC or cost data. Max 5 uploads per link. |
| **Transport** | helmet (API CSP `default-src 'none'`), CORS allow-list, global and per-route rate limits. CSV export is guarded against formula injection. Signing out wipes IndexedDB and runtime caches. |

## Tests (PRD verification gate)

```sh
npm test                                   # unit: money math + FIFO aging
TEST_DATABASE_ADMIN_URL=postgresql://postgres@localhost:5432/postgres npm run test:integration
```

The integration suite runs against a **throwaway local PostgreSQL**. It creates and drops `dukaanos_test` and `dukaanos_api_test`, and loads `server/test/supabase-shim.sql`. Never point it at Supabase. Its tests cover:

- **Cross-shop isolation:** 0 rows, denied writes, and `404` on every foreign URL.
- **JWT handling:** forged, expired and anon tokens are rejected.
- **Credit limit:** soft block plus owner override, including tokens that are too small or from another shop.
- **Duplicates and replays:** duplicate warnings and idempotent replays.
- **Refunds:** partial refunds restore stock and balance atomically; over-refunds are rejected.
- **Immutability:** invoices can't be deleted.
- **Share links:** strictly 1 hour.
- **Payment proofs:** Approve credits exactly once, Reject leaves the balance unchanged.
- **PIN gates:** cost, refund, bank edit and export.
- **Day close:** variance note required, locks once, refuses stale expected cash.
- **Uploads:** wrong type gets `415`, over 300 KB gets `413`.

## Design and product decisions

- **Currency:** PKR (`Rs`), because the PRD's CNIC format and bank-transfer flow point to Pakistan. The Stitch mocks show ₹. `shops.currency_code` drives the symbol.
- **Offline first:** sales, khata entries, expenses and new customers queue in IndexedDB and sync through `POST /api/sync`. Conflicts (over the credit limit, suspected duplicate) are parked for a human decision in **Needs your review**. Nothing is silently dropped or forced through. Bill photos taken offline upload after their expense syncs.
- **Overdue:** the oldest unpaid credit is 7 or more days old, using FIFO settlement. Chips show `7d`, `15d` and `30d+`.
- **Refund split:** the khata portion is credited first, up to the invoice's unrefunded credit. The remainder is cash out of the drawer and counts in day close.
- **Push sound:** custom `sound` in notifications is non-standard. With the app open, the SW posts to the page, which plays the bundled chime and shows the notification silently. In the background, the OS default sound is the fallback. A 30-second poll also chimes for new proofs without push permission.
- **Counter lock offline:** unlocking a locked counter can use a local PBKDF2 verifier when there's no signal. Elevation for sensitive actions always goes to the server.
- **Share Target:** works on Android and desktop installs. iOS uses the in-app Take a Photo and Media Picker flows on `/r/:token` and the ledger instead.

## Team, roles and shifts

- **Roles:** Owner and Cashier. One permission list (`server/src/middleware/permissions.ts`) drives the server checks. The client mirror (`client/src/lib/permissions.ts`) only hides screens.
- **Cashiers can:** sell, add khata entries and customers, send reminders and statements, add cash expenses (and see only their own), and refund with their own PIN plus a required reason. The owner sees who refunded and why in Activity.
- **Cashiers can't:** change prices or stock, see cost prices, approve payments, do the day close, change settings or manage the team.
- **Cashier accounts:** Team → Add cashier sets a name, optional title, a **username** and a **password**. There's no email and no verification: the server creates the login with a hidden, pre-confirmed address on `STAFF_EMAIL_DOMAIN` that is never shown or emailed. "Set their own password on first sign-in" is on by default. Owners can reset a cashier's password from Team.
- **Send login (WhatsApp):** the send icon on a cashier (Team) creates a **one-time link** (`/join/:token`, valid 1–7 days) that lets the cashier choose their own password and signs them in. No password is ever sent. A new link cancels older ones, and links die when access is turned off or the cashier is removed. An optional cashier WhatsApp number opens their chat directly.
- **Sign-in:** one field accepts an **email or username**. Username sign-in goes through `POST /api/auth/username-login` (rate-limited per IP and username). Usernames are globally unique and case-insensitive, 3–24 characters (`a-z 0-9 . _`). Owners can add an optional username in Settings; their email stays their main, verified login.
- **Disable / remove:** turning a member off blocks them on their next request (API check plus RLS helpers).
- **Shifts:** labels only (no sign-in blocking). Start and End shift snapshot the expected drawer cash and the cashier's own cash movements, so the next cashier sees the handover.
- **Migrations 006–009** are safe to run more than once, whether through the Supabase SQL editor or `npm run migrate`. Migration 008 removes the old invite-link tables.

## Not in MVP

- Safepay and other payment gateways.
- Multi-shop switching per user.
- Barcode camera scanning: USB and Bluetooth scanners work through the POS search box.
