import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

const AES_ALGORITHM = 'aes-256-gcm';
const IV_BYTES = 12;

function resolveEncryptionKeyMaterial(): Buffer {
  const configured = env.AI_CONFIG_ENCRYPTION_KEY;
  if (configured && configured.length >= 16) {
    return createHash('sha256').update(configured, 'utf8').digest();
  }

  if (env.NODE_ENV === 'production') {
    throw new AppError(
      'AI_CONFIG_ENCRYPTION_KEY must be configured in production to store OpenRouter API keys securely',
      503,
      { code: 'AI_ENCRYPTION_KEY_MISSING' },
    );
  }

  // In development/test only, derive a local fallback key if AI_CONFIG_ENCRYPTION_KEY is unset.
  const devSeed =
    env.TELEGRAM_AUTH_JWT_SECRET ?? 'pairly-local-dev-ai-encryption-fallback';
  return createHash('sha256').update(`pairly-ai-key:${devSeed}`, 'utf8').digest();
}

export function encryptAiApiKey(plainApiKey: string): string {
  const clean = plainApiKey.trim();
  if (!clean) {
    throw new AppError('OpenRouter API key cannot be empty', 400);
  }

  const key = resolveEncryptionKeyMaterial();
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(clean, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptAiApiKey(payload: string): string {
  const parts = payload.split(':');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new AppError('Stored AI API key payload is malformed', 500);
  }

  try {
    const key = resolveEncryptionKeyMaterial();
    const iv = Buffer.from(parts[0], 'base64');
    const authTag = Buffer.from(parts[1], 'base64');
    const ciphertext = Buffer.from(parts[2], 'base64');

    const decipher = createDecipheriv(AES_ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);
    const decrypted = Buffer.concat([
      decipher.update(ciphertext),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    throw new AppError('Failed to decrypt stored OpenRouter API key', 500);
  }
}

export function maskApiKey(rawKey: string | null | undefined): string | null {
  if (!rawKey) return null;
  const clean = rawKey.trim();
  if (clean.length <= 8) {
    return '••••';
  }
  const prefix = clean.slice(0, 6);
  const suffix = clean.slice(-4);
  return `${prefix}••••${suffix}`;
}
