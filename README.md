# Pairly

**Pairly** is a Telegram-based Marriage Compatibility Assessment Bot platform.

This repository currently contains the initial project foundation only. Feature modules (registration, assessments, questions, scoring, payments, AI, admin dashboard UI, and database models) are intentionally deferred to upcoming development phases.

## Technology Stack

- **Backend:** Node.js, Express.js, TypeScript (strict mode)
- **Bot:** Telegraf
- **Validation & Logging:** Zod, Pino
- **Database & ORM:** Prisma ORM, Supabase PostgreSQL (with Connection Pooler)
- **Scheduling:** Node-Cron
- **API Docs:** Swagger / OpenAPI (`swagger-jsdoc`, `swagger-ui-express`)
- **Testing:** Vitest, Supertest
- **Admin Dashboard (future phase):** Next.js, Tailwind CSS, Supabase Auth

## Repository Structure

```text
pairly/
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── bot/
│   │   ├── modules/
│   │   ├── middleware/
│   │   ├── database/
│   │   ├── utils/
│   │   ├── server.ts
│   │   └── app.ts
│   ├── prisma/
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
├── admin-dashboard/
│   └── README.md
├── .gitignore
└── README.md
```

## Running the Backend Locally

1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Install dependencies:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and fill in your environment variables:
   ```bash
   cp .env.example .env
   ```
4. Generate the Prisma client:
   ```bash
   npm run prisma:generate
   ```
5. Start the development server:
   ```bash
   npm run dev
   ```
6. Verify the server and API docs:
   - Health check: `GET http://localhost:3000/api/health`
   - Swagger UI: `http://localhost:3000/api/docs`

> **Note:** Telegram bot polling will not start until `TELEGRAM_BOT_TOKEN` is configured with a real token in `.env`.

## Available Backend Scripts

- `npm run dev` — Start the development server with `tsx watch`
- `npm run build` — Compile TypeScript to `dist/`
- `npm run start` — Run the compiled server from `dist/server.js`
- `npm run typecheck` — Run TypeScript type checking (`tsc --noEmit`)
- `npm test` — Run tests once with Vitest
- `npm run test:watch` — Run tests in watch mode
- `npm run prisma:generate` — Generate Prisma Client
