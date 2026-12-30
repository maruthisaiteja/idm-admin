# Deploying IDM Smart Tech ERP to Zoho Catalyst AppSail

This repository is pre-configured for **GitHub-connected live deployment on Zoho Catalyst AppSail** (`app-config.json`, `scripts/start-catalyst.mjs`, Linux Prisma `binaryTargets`, and `/api/health`).

## 1. Connect GitHub Repo in Zoho Catalyst

1. Open the **Zoho Catalyst Console** → select your project → **AppSail** → **Create Service**.
2. Choose **Connect from GitHub** and select:
   - **Repository**: `https://github.com/maruthisaiteja/idm-admin`
   - **Branch**: `main`
3. Configure the AppSail service:
   - **Stack**: `Node.js 20`
   - **Build Path**: `.`
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Memory**: `1024 MB` (recommended for Next.js 16 + Recharts + Prisma)
   - **Health Check Path**: `/api/health`

`scripts/start-catalyst.mjs` automatically binds Next.js to `0.0.0.0` on `X_ZOHO_CATALYST_LISTEN_PORT` (falling back to `PORT` or `9000`).

---

## 2. Required Environment Variables

Add these in **AppSail → Service → Settings → Environment Variables**:

| Variable | Value / Description | Required |
|---|---|---|
| `NODE_ENV` | `production` | Yes |
| `JWT_SECRET` | Cryptographically random string (32+ chars). App fails closed if missing in production. | **Yes** |
| `CRON_SECRET` | Separate random string (32+ chars) for `/api/cron/whatsapp-reminders` | Yes |
| `DATABASE_URL` | Defaults to `file:./dev.db` (`prisma/dev.db`) for instant SQLite boot. Recommended: PostgreSQL URL for persistent cloud storage. | Recommended |
| `ENABLE_INTERNAL_CRON` | `true` (runs daily WhatsApp reminder scheduler on persistent AppSail container) | Optional |
| `AUTO_DB_SYNC` | `true` (auto-runs `prisma db push --skip-generate` on boot) | Optional |
| `AUTO_SEED_ON_EMPTY` | `true` (auto-seeds real IDM data once when `User` table has 0 rows) | Optional |
| `NEXT_PUBLIC_SHOW_DEMO_HINTS` | `false` (never show Employee IDs/default passwords in production) | Optional |
| `WHATSAPP_CLOUD_PHONE_NUMBER_ID` | Meta WhatsApp Cloud API phone ID (optional) | Optional |
| `WHATSAPP_CLOUD_ACCESS_TOKEN` | Meta WhatsApp Cloud API token (optional) | Optional |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_WHATSAPP_NUMBER` | Twilio WhatsApp API (optional) | Optional |

Generate strong secrets with:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## 3. Data Persistence Recommendation (SQLite vs PostgreSQL)

- **Instant Launch (SQLite default):** On first boot, `scripts/start-catalyst.mjs` creates the SQLite schema and seeds all real IDM Smart Tech data automatically (12 team members, 74 clients, 109 invoices, 68 payment receipts, Nov salaries & office expenses, 5 quotation templates).
- **Important:** Zoho Catalyst AppSail container disks are **ephemeral across redeploys**. Any new attendance, payments, or invoices saved to local SQLite will reset when a new deploy replaces the container.
- **For permanent cloud persistence across redeploys:**
  1. Provision a free PostgreSQL database on **Supabase** or **Neon**.
  2. Set `provider = "postgresql"` in `prisma/schema.prisma`.
  3. Add your PostgreSQL `DATABASE_URL` (and `DIRECT_URL` if using pooler) in Catalyst Environment Variables.
  4. Redeploy — `src/lib/prisma.ts` automatically optimizes Supabase transaction pooler connections (`pgbouncer=true`, `connection_limit=10`).

---

## 4. Post-Deployment Security Checklist

1. Visit `https://<your-catalyst-domain>/api/health` and confirm `{ "status": "ok", "database": "connected" }`.
2. Confirm `/login` does **not** display any default password hints or Employee ID directory.
3. Log in with `IDM-000` (Admin) and `IDM-001` (Founder) and **immediately change default passwords** under **Profile → Change Password**.
4. Verify Salary & Office Expenses (`/dashboard/salaries`) are blocked (`403`) for Employee/Manager accounts.
