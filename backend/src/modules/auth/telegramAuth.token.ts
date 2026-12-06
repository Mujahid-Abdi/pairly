import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

export const TELEGRAM_TOKEN_ISSUER = 'pairly-api';
export const TELEGRAM_TOKEN_AUDIENCE = 'pairly-telegram-participant';
export const TELEGRAM_TOKEN_TYPE = 'telegram_participant';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface VerifiedTelegramParticipantClaims {
  userId: string;
  telegramId: bigint;
  iat: number;
  exp: number;
  jti: string;
}

function getSigningSecret(): string {
  const secret = env.TELEGRAM_AUTH_JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AppError(
      'Telegram participant authentication signing secret is not configured',
      503,
    );
  }

  const forbidden = [
    env.TELEGRAM_BOT_TOKEN,
    env.SUPABASE_ANON_KEY,
    env.SUPABASE_SERVICE_ROLE_KEY,
  ].filter((v): v is string => Boolean(v));

  if (forbidden.includes(secret)) {
    throw new AppError(
      'Telegram participant authentication signing secret must be distinct from bot and Supabase secrets',
      500,
    );
  }

  return secret;
}

export function hashTelegramAuthCode(rawCode: string): string {
  return createHash('sha256').update(rawCode, 'utf8').digest('hex');
}

export function generateOneTimeAuthCode(): {
  rawCode: string;
  codeHash: string;
} {
  const rawCode = `tga_${randomBytes(24).toString('base64url')}`;
  return {
    rawCode,
    codeHash: hashTelegramAuthCode(rawCode),
  };
}

function signSegment(signingInput: string, secret: string): string {
  return createHmac('sha256', secret).update(signingInput, 'utf8').digest('base64url');
}

export function signTelegramParticipantToken(
  params: { userId: string; telegramId: bigint },
  nowSec: number = Math.floor(Date.now() / 1000),
): {
  accessToken: string;
  exp: number;
  expiresInSeconds: number;
} {
  const secret = getSigningSecret();
  const expiresInSeconds = env.TELEGRAM_AUTH_TOKEN_TTL_SECONDS;
  const exp = nowSec + expiresInSeconds;

  const headerSegment = Buffer.from(
    JSON.stringify({ alg: 'HS256', typ: 'JWT' }),
    'utf8',
  ).toString('base64url');

  const payloadSegment = Buffer.from(
    JSON.stringify({
      iss: TELEGRAM_TOKEN_ISSUER,
      aud: TELEGRAM_TOKEN_AUDIENCE,
      sub: params.userId,
      telegramId: params.telegramId.toString(),
      tokenType: TELEGRAM_TOKEN_TYPE,
      iat: nowSec,
      exp,
      jti: randomUUID(),
    }),
    'utf8',
  ).toString('base64url');

  const signingInput = `${headerSegment}.${payloadSegment}`;
  const signatureSegment = signSegment(signingInput, secret);

  return {
    accessToken: `${signingInput}.${signatureSegment}`,
    exp,
    expiresInSeconds,
  };
}

export function verifyTelegramParticipantToken(
  token: string,
  nowSec: number = Math.floor(Date.now() / 1000),
): VerifiedTelegramParticipantClaims {
  const secret = getSigningSecret();
  const parts = token.split('.');
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
    throw new AppError('Invalid access token format', 401);
  }

  const [headerSegment, payloadSegment, signatureSegment] = parts;
  const expectedSig = signSegment(`${headerSegment}.${payloadSegment}`, secret);

  const actualBuf = Buffer.from(signatureSegment, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    throw new AppError('Invalid access token signature', 401);
  }

  let header: Record<string, unknown>;
  let payload: Record<string, unknown>;
  try {
    header = JSON.parse(Buffer.from(headerSegment, 'base64url').toString('utf8'));
    payload = JSON.parse(Buffer.from(payloadSegment, 'base64url').toString('utf8'));
  } catch {
    throw new AppError('Malformed access token payload', 401);
  }

  if (header.alg !== 'HS256' || header.typ !== 'JWT') {
    throw new AppError('Unsupported access token header', 401);
  }

  if (
    payload.iss !== TELEGRAM_TOKEN_ISSUER ||
    payload.aud !== TELEGRAM_TOKEN_AUDIENCE ||
    payload.tokenType !== TELEGRAM_TOKEN_TYPE
  ) {
    throw new AppError('Invalid access token claims', 401);
  }

  if (
    typeof payload.sub !== 'string' ||
    !UUID_REGEX.test(payload.sub) ||
    typeof payload.telegramId !== 'string' ||
    !/^\d+$/.test(payload.telegramId) ||
    typeof payload.jti !== 'string' ||
    typeof payload.iat !== 'number' ||
    typeof payload.exp !== 'number'
  ) {
    throw new AppError('Missing required access token claims', 401);
  }

  if (payload.exp <= nowSec) {
    throw new AppError('Access token has expired', 401);
  }

  return {
    userId: payload.sub,
    telegramId: BigInt(payload.telegramId),
    iat: payload.iat,
    exp: payload.exp,
    jti: payload.jti,
  };
}
