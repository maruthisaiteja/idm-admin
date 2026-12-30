# IDM Smart Tech — Enterprise ERP

Full-stack company operations and accounts ERP built for **IDM Smart Tech** (Shamshabad, Hyderabad).

## Tech Stack
- **Framework**: Next.js 16 (App Router, `src/proxy.ts` Edge JWT middleware) + React 19 + TypeScript 5
- **Styling**: Tailwind CSS v4 (IDM Deep Navy `#041E42`, Solar Gold `#FFD100`, Warm Alabaster `#F7F6F2`)
- **Database**: Prisma 6 ORM + PostgreSQL (Supabase / Neon ready for persistent serverless hosting on Zoho Catalyst Slate)
- **Charts & Validation**: Recharts 3, Zod 4, Lucide React
- **Security**: Employee ID + bcrypt (cost 12) auth, HttpOnly SameSite=Lax HS256 JWTs with DB `tokenVersion` revocation, fail-closed production secret enforcement, dynamic RBAC permissions, rate limiting, ACID transactions, CSV formula-injection neutralization, CSP & HSTS headers, and full audit logging.

## Key Modules
- **Executive Dashboard** (`/dashboard`): Live team pulse, upcoming holidays, overdue follow-up queue, and active-month revenue vs. collections trend.
- **Attendance & Holidays** (`/dashboard/attendance`): Same-day IST check-in/out for staff, Sundays & official/founder-declared custom holidays, and regularization requests.
- **Leaves & Approvals** (`/dashboard/leaves`): Staff-only leave applications with net working-day calculation (excluding Sundays/holidays) and Founder/Manager approval workflow.
- **Employees** (`/dashboard/employees`): Real IDM Smart Tech team directory and profile management.
- **Salaries & Office Expenses** (`/dashboard/salaries`): Strictly **Founders & Admin only** — real payroll records and office rent/utility expenses.
- **Clients** (`/dashboard/clients`): 74 deduplicated real client accounts with service tags and WhatsApp links.
- **Quotations** (`/dashboard/quotations`): Ready-made agency templates, print-ready PDF proposals, and 1-click convert to invoice.
- **Invoices** (`/dashboard/invoices`) & **Payments** (`/dashboard/payments`): Separated billing and auto-synced payment receipts with ACID balance recalculations.
- **WhatsApp Center** (`/dashboard/whatsapp`): Templates, before/on/after-due automation rules, delivery logs, and click-to-chat / Meta Cloud / Twilio support.
- **Reports & Analytics** (`/dashboard/reports`): Multi-filter reports across Accounts, Payment Channels, Attendance, Leaves, Quotations, and Overhead P&L with safe CSV export and print-ready executive header.
- **Admin Console** (`/dashboard/admin`): Company settings, role permission matrix, and immutable audit trail.

## Local Development

```bash
cp .env.example .env
npm install
npx prisma db push
npx prisma db seed
npm run dev
```

## Live Deployment (Zoho Catalyst Slate / AppSail)
See [DEPLOYMENT_CATALYST.md](./DEPLOYMENT_CATALYST.md) for Zoho Catalyst Slate GitHub auto-deploy setup, required PostgreSQL & security environment variables, health checks (`/api/health`), and Catalyst Job Scheduling.
