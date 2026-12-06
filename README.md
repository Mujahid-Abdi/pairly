# Pairly

**Pairly** is a multilingual (English, Afan Oromo, Amharic) Telegram-based Marriage Compatibility Assessment Platform with Supabase PostgreSQL & Auth, manual ETB package billing, moderation & safety controls, automated cron lifecycle jobs, and a Next.js Administrator Dashboard.

## Architecture & Repository Structure

```text
pairly/
├── backend/                  # Express + TypeScript API, Telegraf bot, Prisma 6 ORM & node-cron jobs
│   ├── prisma/
│   │   ├── migrations/       # Additive SQL migrations 0001 through 0015
│   │   ├── schema.prisma
│   │   └── seed.ts           # Seeds canonical admin roles, permissions, religion combinations & question categories
│   ├── src/
│   │   ├── bot/              # Telegram commands (/start, /profile, /language, /new_assessment, /invitations, /assessments, /myplan, /plans, /buy, /payment, /history, /report, /contactadmin, /block, /unblock, /blocked, /auth)
│   │   ├── config/           # Env validation (Zod), Pino logger with redaction, Swagger OpenAPI
│   │   ├── jobs/             # node-cron scheduler for renewals, expirations, reminders & notification retries
│   │   └── modules/          # admins, ai, allowances, analytics, anonymousReports, assessments, auth, invitations, moderation, notifications, packages, payments, questions, scoring, users
│   ├── tests/                # Vitest + Supertest automated test suites
│   └── .env.example
├── admin-dashboard/          # Next.js 15 + TypeScript + Tailwind CSS + Supabase Auth admin web app
│   ├── src/
│   │   ├── app/              # Login + Dashboard sections A–J
│   │   ├── components/       # Responsive role-based navigation shell
│   │   └── lib/              # Supabase browser client, API wrapper, auth context
│   └── .env.example
├── DEPLOYMENT.md             # Production deployment & operations runbook
└── README.md
```

## Quick Local Setup

### 1. Backend & Telegram Bot (`backend/`)

1. Navigate to `backend/` and install dependencies:
   ```bash
   cd backend
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in your credentials (`DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_AUTH_JWT_SECRET`, and optionally `AI_CONFIG_ENCRYPTION_KEY` / `OPENROUTER_API_KEY`).
3. Apply database migrations `0001`–`0015` and seed roles, religion combinations & question categories:
   ```bash
   npx prisma migrate deploy
   npm run prisma:generate
   npm run prisma:seed
   ```
4. Provision your first `SUPER_ADMIN` (see `DEPLOYMENT.md` for exact Supabase SQL linking).
5. Start the backend + bot polling + cron scheduler:
   ```bash
   npm run dev
   ```
   - Health check: `GET http://localhost:3000/api/health`
   - Swagger API docs: `http://localhost:3000/api/docs`

### 2. Admin Dashboard (`admin-dashboard/`)

1. Navigate to `admin-dashboard/` and install dependencies:
   ```bash
   cd admin-dashboard
   npm install
   ```
2. Copy `.env.example` to `.env.local` and configure:
   ```env
   NEXT_PUBLIC_API_BASE_URL="http://localhost:3000"
   NEXT_PUBLIC_SUPABASE_URL="https://your-project-ref.supabase.co"
   NEXT_PUBLIC_SUPABASE_ANON_KEY="your-supabase-anon-key"
   ```
3. Ensure backend `.env` allows the dashboard origin:
   ```env
   CORS_ALLOWED_ORIGINS="http://localhost:3001"
   ```
4. Start the dashboard dev server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3001`.

## Verification Commands

In `backend/`:
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npx prisma validate`

In `admin-dashboard/`:
- `npm run typecheck`
- `npm run build`

See [DEPLOYMENT.md](./DEPLOYMENT.md) for production hosting, always-on cron/bot worker requirements, private proof object storage, security controls, and backup/recovery guidance.
