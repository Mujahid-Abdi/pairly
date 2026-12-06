# Pairly V1 — Deployment & Operations Guide

## 1. Recommended Production Topology

Pairly V1 consists of three coordinated runtime layers:

1. **Supabase (PostgreSQL + Supabase Auth + Private Object Storage)**
   - Managed PostgreSQL database (pooled port `6543` for runtime, direct port `5432` for Prisma migrations).
   - Supabase Auth for Email/Password administrator sign-in.
   - Private Storage bucket (`pairly-payment-proofs`, **Public = OFF**) for storing manual ETB payment screenshots/PDF receipts on ephemeral hosts.
2. **Always-On Backend Container / VM Host (Railway, Render Always-On, Fly.io, DigitalOcean, or EC2)**
   - **CRITICAL:** Do **NOT** host the Pairly backend on a free sleeping web tier or serverless-only functions. Telegram long polling (`Telegraf`) and `node-cron` background jobs (`monthly-allowances-and-packages`, `invitations-expiry-and-reminders`, `assessments-timeout-and-reminders`, `notification-delivery-retries`) require a continuously running single-instance worker process.
3. **Admin Dashboard Hosting (Vercel, Netlify, or Next.js Node host)**
   - Serves `admin-dashboard/` over HTTPS.
   - Communicates exclusively with the backend REST API (`/api/v1/...`) using the signed-in admin's Supabase JWT access token; RBAC is enforced server-side on every backend route.

---

## 2. Database Setup & Migrations (`0001`–`0015`)

1. Create a new Supabase project and obtain:
   - Pooled `DATABASE_URL` (`?pgbouncer=true` on port `6543`)
   - Direct `DIRECT_URL` (port `5432`)
   - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.
2. From `backend/`:
   ```bash
   npm ci
   npx prisma migrate deploy
   npm run prisma:generate
   npm run prisma:seed
   ```
   Verify all 15 migrations are recorded:
   - `0001_init`
   - `0002_integrity_constraints`
   - `0003_registration_progress`
   - `0004_custom_question_translations`
   - `0005_invitation_personal_message`
   - `0006_participant_assessment_deletion`
   - `0007_telegram_auth_and_custom_scoring`
   - `0008_allowances_packages_payments_notifications`
   - `0009_moderation_automation_finalization`
   - `0010_audit_remediation_constraints`
   - `0011_bot_session_state`
   - `0012_ai_generation_and_assessment_types`
   - `0013_question_categories_and_personalized_ai`
   - `0014_personalized_ai_constraints`
   - `0015_translation_activation_and_answer_types`

---

## 3. Provisioning the Initial `SUPER_ADMIN`

The seed script never auto-creates admin users. To bootstrap your first `SUPER_ADMIN`:

1. Create an Email/Password user inside **Supabase Dashboard -> Authentication -> Users** and copy the User UID (`uuid`).
2. Run this SQL once in a privileged PostgreSQL session (Supabase SQL Editor):
   ```sql
   INSERT INTO "AdminUser" ("id", "supabaseAuthId", "email", "displayName", "roleId", "isActive", "updatedAt")
   VALUES (
     gen_random_uuid(),
     '<VERIFIED_SUPABASE_AUTH_UUID>',
     'founder@pairly.app',
     'Initial Super Admin',
     (SELECT "id" FROM "AdminRole" WHERE "code" = 'SUPER_ADMIN'),
     true,
     NOW()
   );
   ```
3. Sign in at the Admin Dashboard `/login` page to manage additional administrators (`MODERATOR`, `PAYMENT_ADMIN`, `QUESTION_ADMIN`, `SCORING_ADMIN`), packages, payment methods, questions, scoring rules, channels, and reminder schedules.

---

## 4. Environment Variables

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `NODE_ENV` | Yes | `production` (disables dev logging / enables strict runtime behavior) |
| `PORT` | Yes | HTTP port (default `3000`) |
| `DATABASE_URL` | Yes | Supabase PostgreSQL pooled URL (`?pgbouncer=true`) |
| `DIRECT_URL` | Yes | Supabase PostgreSQL direct URL for Prisma migrations |
| `SUPABASE_URL` | Yes | Supabase project URL |
| `SUPABASE_ANON_KEY` | Yes | Supabase anonymous key (JWT verification) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Server-side only key (private receipt storage + token verification). Never expose to frontend. |
| `TELEGRAM_BOT_TOKEN` | Yes (for bot) | BotFather token; polling remains inactive if omitted |
| `TELEGRAM_AUTH_JWT_SECRET` | Yes | Dedicated `>= 32` char HMAC secret, strictly distinct from `TELEGRAM_BOT_TOKEN` and Supabase keys |
| `TELEGRAM_AUTH_CODE_TTL_SECONDS` | No | Default `300` (valid `30`–`900`) |
| `TELEGRAM_AUTH_TOKEN_TTL_SECONDS` | No | Default `900` (valid `60`–`3600`) |
| `PAYMENT_PROOF_STORAGE_DRIVER` | Yes | Use `"supabase"` in cloud/ephemeral deployments or `"local"` for persistent private disk |
| `PAYMENT_PROOF_SUPABASE_BUCKET` | If `supabase` | Private Supabase Storage bucket name (e.g., `pairly-payment-proofs`) |
| `PAYMENT_PROOF_STORAGE_DIR` | If `local` | Absolute path outside public web roots (`storage/payment-proofs` default) |
| `CORS_ALLOWED_ORIGINS` | Yes | Exact comma-separated origin(s) of the deployed Admin Dashboard (e.g., `https://admin.pairly.app`) |
| `AI_CONFIG_ENCRYPTION_KEY` | If storing OpenRouter keys in DB | Server-side secret (`>= 16` chars) used with AES-256-GCM to encrypt saved OpenRouter API keys |
| `OPENROUTER_API_KEY` | No | Optional environment fallback API key for OpenRouter AI question generation |
| `OPENROUTER_BASE_URL` | No | Optional override for OpenRouter base URL (default `https://openrouter.ai/api/v1`) |
| `ENABLE_CRON_JOBS` | No | Default `true` (always `false` in `NODE_ENV=test`) |

### Admin Dashboard (`admin-dashboard/.env.production`)

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Yes | HTTPS origin of deployed Pairly backend (no trailing slash) |
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | Public Supabase anon key (never place `SERVICE_ROLE_KEY` here) |

---

## 5. Private Payment Proof Storage Setup (Production)

1. In Supabase Dashboard -> **Storage**, create a bucket named `pairly-payment-proofs` with **Public bucket OFF**.
2. Set `PAYMENT_PROOF_STORAGE_DRIVER="supabase"` and `PAYMENT_PROOF_SUPABASE_BUCKET="pairly-payment-proofs"` on the backend.
3. Receipt uploads are validated for MIME type (`image/png`, `image/jpeg`, `image/webp`, `application/pdf`), binary magic-byte header, and 5 MB max size, stored with UUID filenames, and served exclusively through `GET /api/v1/payments/admin/submissions/:submissionId/proof` behind `authenticateAdmin` + `PAYMENTS_VERIFY` (`SUPER_ADMIN` / `PAYMENT_ADMIN`).

---

## 6. Scheduled Jobs & Operations

When `ENABLE_CRON_JOBS=true` and `NODE_ENV !== 'test'`, `backend/src/jobs/cron.ts` runs:
- `invitations-expiry-and-reminders` (`*/15 * * * *`): Expires overdue invitations with idempotent pre-acceptance creator refunds and dispatches upcoming expiry reminders.
- `assessments-timeout-and-reminders` (`*/30 * * * *`): Expires overdue `ACTIVE` assessments past configured timeout and reminds incomplete participants.
- `monthly-allowances-and-packages` (`5 * * * *`): Processes registration anniversary monthly renewals (no rollover) + paid package expirations + package expiry warnings.
- `notification-delivery-retries` (`*/5 * * * *`): Retries failed Telegram deliveries up to 5 attempts with cooldown backoff while skipping already-`SENT` items.

Super Admins can inspect job health and trigger manual sweeps via `/dashboard/admin` (`GET /api/v1/admins/jobs/status`, `POST /api/v1/admins/jobs/:jobName/run`). Note: run only **one** cron+polling instance unless running the bot/scheduler in a dedicated single replica.

---

## 7. Security, Backup & Recovery Checklist

- Keep `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `TELEGRAM_BOT_TOKEN`, and `TELEGRAM_AUTH_JWT_SECRET` exclusively in backend secret management.
- Pino logger automatically redacts authorization headers, auth codes, bot tokens, `internalVerificationNote`, and receipt fields.
- Enable daily automated Supabase PostgreSQL backups and Point-in-Time Recovery (PITR) for financial `Purchase` / `PaymentSubmission` / `AllowanceTransaction` tables, plus private object bucket replication/backups for payment receipts.
- Enforce HTTPS/TLS at the reverse proxy/CDN in front of both backend and Admin Dashboard.
