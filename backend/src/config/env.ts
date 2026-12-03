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

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DATABASE_URL: optionalString,
  DIRECT_URL: optionalString,
  TELEGRAM_BOT_TOKEN: optionalString,
  SUPABASE_URL: optionalUrl,
  SUPABASE_ANON_KEY: optionalString,
  SUPABASE_SERVICE_ROLE_KEY: optionalString,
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
