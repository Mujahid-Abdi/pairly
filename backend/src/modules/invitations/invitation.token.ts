import { createHash, randomBytes } from 'crypto';

const TOKEN_PREFIX = 'inv_';

/**
 * Generates an unpredictable URL-safe invitation token (36 chars total, fits Telegram 64-byte start/callback limits)
 * and its SHA-256 hex hash for database storage.
 */
export function generateInvitationToken(): {
  rawToken: string;
  tokenHash: string;
} {
  const randomPart = randomBytes(24).toString('base64url');
  const rawToken = `${TOKEN_PREFIX}${randomPart}`;
  return {
    rawToken,
    tokenHash: hashInvitationToken(rawToken),
  };
}

/**
 * Computes the SHA-256 hex digest of an invitation token.
 */
export function hashInvitationToken(rawToken: string): string {
  return createHash('sha256').update(rawToken.trim()).digest('hex');
}

/**
 * Builds a Telegram bot deep-link when bot username is known.
 */
export function buildTelegramInvitationLink(
  botUsername: string | undefined,
  rawToken: string,
): string {
  if (botUsername && botUsername.trim().length > 0) {
    const cleanUsername = botUsername.trim().replace(/^@+/, '');
    return `https://t.me/${cleanUsername}?start=${rawToken}`;
  }
  return rawToken;
}
