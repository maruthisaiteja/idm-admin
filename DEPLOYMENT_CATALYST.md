# Deploying IDM Smart Tech ERP on Zoho Catalyst

This repository is configured for **Zoho Catalyst Slate** (primary serverless Next.js hosting with persistent **PostgreSQL**) and also retains compatibility with **Zoho Catalyst AppSail**.

---

## Primary: Zoho Catalyst Slate (GitHub Auto-Deploy)

> **Why Next.js is pinned to exact `16.2.4`:** Catalyst Slate's `zcatalyst-nextjs` / OpenNext `v3.9.14` bundler (`esbuild`) fails on Next.js `16.5.x`'s optional `@next/safe-image-optimization` WASM imports. Pinning `"next": "16.2.4"` keeps Slate builds green.

### 1. Create a Free PostgreSQL Database (Supabase or Neon)
Because Catalyst Slate runs serverless functions without persistent local disk, PostgreSQL is required for all data (attendance, leaves, invoices, payments, salaries, audit logs).

- **Supabase** (recommended): Create a project → **Connect** → copy:
  - `DATABASE_URL` — Transaction Pooler URI (port `6543`, `?pgbouncer=true`)
  - `DIRECT_URL` — Direct / Session URI (port `5432`) for `prisma db push`
- **Neon**: Create a project → copy the pooled connection string as `DATABASE_URL` (and unpooled as `DIRECT_URL`).

### 2. Add Environment Variables in Catalyst Slate
Open **Slate → `idm-admin` → Settings → Environment Variables** (App-Level) and add:

| Variable | Value / Description | Required |
|---|---|---|
| `DATABASE_URL` | Your PostgreSQL connection string (`postgresql://...`) | **Yes** |
| `DIRECT_URL` | Optional unpooled PostgreSQL URL (used by build-time `prisma db push`) | Recommended |
| `JWT_SECRET` | Cryptographically random 32+ char string (app fails closed without it!) | **Yes** |
| `CRON_SECRET` | Separate random 32+ char string for `/api/cron/whatsapp-reminders` | **Yes** |
| `NODE_ENV` | `production` | Yes |
| `AUTO_DB_SYNC` | `true` (build automatically runs `prisma db push --skip-generate`) | Optional |
| `AUTO_SEED_ON_EMPTY` | `true` (build seeds real IDM data **once** when `User` table has 0 rows) | Optional |
| `NEXT_PUBLIC_SHOW_DEMO_HINTS` | `false` (hides Employee IDs/default passwords in production) | Optional |
| `WHATSAPP_CLOUD_PHONE_NUMBER_ID` / `WHATSAPP_CLOUD_ACCESS_TOKEN` | Meta WhatsApp Cloud API (optional) | Optional |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_NUMBER` | Twilio WhatsApp API (optional) | Optional |

Generate strong secrets locally:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### 3. Build & Deploy Settings
- **Framework**: `Next.js`
- **Branch**: `main` (`https://github.com/maruthisaiteja/idm-admin`)
- **Build Command**: `npm run build` (runs `scripts/build-catalyst.mjs`: `prisma generate` → automatic PostgreSQL `prisma db push` + one-time seed if empty → `next build`)
- **Node Runtime**: `22` (or `20+`)
- **Memory**: `1024 MB` recommended for Deployment Configuration

Click **Re-deploy** after saving the environment variables.

### 4. Schedule Daily WhatsApp Reminders (Optional)
On Catalyst Slate (serverless), `node-cron` is disabled automatically. Use **Catalyst → Job Scheduling** to hit:
- **URL**: `https://<your-slate-domain>/api/cron/whatsapp-reminders`
- **Method**: `POST`
- **Header**: `Authorization: Bearer <your-CRON_SECRET>`
- **Schedule**: Daily at `09:30 AM IST` (`04:00 UTC`)

---

## Alternative: Zoho Catalyst AppSail
If you prefer a persistent Node.js container (**Serverless → Compute → AppSail**), `app-config.json` and `scripts/start-catalyst.mjs` are already included:
- **Stack**: `Node.js 20` | **Build**: `npm run build` | **Start**: `npm start` | **Health Check**: `/api/health` | **Memory**: `1024 MB`
- Provide the same `DATABASE_URL`, `JWT_SECRET`, and `CRON_SECRET` environment variables (and optionally `ENABLE_INTERNAL_CRON=true`).

---

## Post-Deployment Security Checklist
1. Open `https://<your-slate-domain>/api/health` → confirm `{ "status": "ok", "database": "connected" }`.
2. Open `/login` → confirm default password hints and Employee ID directory are **not** visible.
3. Log in with `IDM-000` (Admin) and `IDM-001` (Founder), then immediately change the default `Idm@2026` passwords under **Profile → Change Password**.
4. Verify `/dashboard/salaries` returns `403` for Employee/Manager accounts.
