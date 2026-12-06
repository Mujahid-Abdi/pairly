import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

const optionalString = z.preprocess(emptyToUndefined, z.string().trim().min(1).optional());

const optionalUrl = z.preprocess(
  emptyToUndefined,
  z.string().trim().url('Must be a valid URL').optional(),
);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: optionalString,
    DIRECT_URL: optionalString,
    TELEGRAM_BOT_TOKEN: optionalString,
    TELEGRAM_AUTH_JWT_SECRET: z.preprocess(
      emptyToUndefined,
      z.string().trim().min(32, 'Must be at least 32 characters').optional(),
    ),
    TELEGRAM_AUTH_CODE_TTL_SECONDS: z.coerce.number().int().min(30).max(900).default(300),
    TELEGRAM_AUTH_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    SUPABASE_URL: optionalUrl,
    SUPABASE_ANON_KEY: optionalString,
    SUPABASE_SERVICE_ROLE_KEY: optionalString,
    PAYMENT_PROOF_STORAGE_DRIVER: z
      .enum(['local', 'supabase'])
      .default('local'),
    PAYMENT_PROOF_STORAGE_DIR: optionalString,
    PAYMENT_PROOF_SUPABASE_BUCKET: optionalString,
    CORS_ALLOWED_ORIGINS: optionalString,
    OPENROUTER_API_KEY: optionalString,
    OPENROUTER_BASE_URL: optionalUrl,
    AI_CONFIG_ENCRYPTION_KEY: optionalString,
    PAIRLY_TIMEZONE: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .refine(
          (tz) => {
            try {
              Intl.DateTimeFormat(undefined, { timeZone: tz });
              return true;
            } catch {
              return false;
            }
          },
          { message: 'Must be a valid IANA timezone identifier' },
        )
        .default('Africa/Addis_Ababa'),
    ),
    QUICK_FIRE_TIMER_SECONDS: z.coerce.number().int().min(5).max(120).default(15),
    ENABLE_CRON_JOBS: z
      .preprocess(
        (v) => (v === 'false' ? false : v === 'true' ? true : v),
        z.boolean(),
      )
      .default(true),
  })
  .superRefine((data, ctx) => {
    if (data.TELEGRAM_AUTH_JWT_SECRET) {
      const forbiddenMatches = [
        data.TELEGRAM_BOT_TOKEN,
        data.SUPABASE_ANON_KEY,
        data.SUPABASE_SERVICE_ROLE_KEY,
      ].filter((v): v is string => Boolean(v));
      if (forbiddenMatches.includes(data.TELEGRAM_AUTH_JWT_SECRET)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['TELEGRAM_AUTH_JWT_SECRET'],
          message:
            'Must be separate from TELEGRAM_BOT_TOKEN and Supabase credentials',
        });
      }
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

/**
 * Validates and parses an environment object against `envSchema`.
 * Throws a descriptive error if validation fails.
 */
export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formattedErrors = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formattedErrors}`);
  }

  return result.data;
}

export const env: EnvConfig = parseEnv(process.env);
