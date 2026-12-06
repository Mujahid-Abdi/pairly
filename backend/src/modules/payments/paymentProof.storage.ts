import { createClient } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

const MAX_PROOF_BYTES = 5 * 1024 * 1024; // 5 MB

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

function getStorageRoot(): string {
  if (env.PAYMENT_PROOF_STORAGE_DIR && env.PAYMENT_PROOF_STORAGE_DIR.trim()) {
    return path.resolve(env.PAYMENT_PROOF_STORAGE_DIR.trim());
  }
  return path.resolve(process.cwd(), 'storage', 'payment-proofs');
}

function getSupabasePrivateStorageClient() {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new AppError(
      'Supabase Storage is selected for payment proofs, but SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing',
      503,
    );
  }
  const bucket = env.PAYMENT_PROOF_SUPABASE_BUCKET?.trim();
  if (!bucket) {
    throw new AppError(
      'PAYMENT_PROOF_SUPABASE_BUCKET must be configured when using supabase storage driver',
      503,
    );
  }

  return {
    client: createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
      auth: { autoRefreshToken: false, persistSession: false },
    }),
    bucket,
  };
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 4) {
    return false;
  }

  switch (mimeType) {
    case 'image/jpeg':
    case 'image/jpg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    case 'image/webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    case 'application/pdf':
      return buffer.subarray(0, 4).toString('ascii') === '%PDF';
    default:
      return false;
  }
}

function resolveMimeFromFileName(fileName: string): string {
  const ext = fileName.split('.').pop()?.toLowerCase() ?? '';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'pdf') return 'application/pdf';
  return 'image/jpeg';
}

export const paymentProofStorage = {
  /**
   * Validates and stores a payment receipt privately (local disk outside public root
   * or private Supabase Storage bucket). Returns an opaque `proof://` or `supabase-proof://` reference.
   */
  async storePrivateReceipt(input: {
    base64Content: string;
    mimeType: string;
  }): Promise<string> {
    const normalizedMime = input.mimeType.trim().toLowerCase();
    const ext = MIME_TO_EXT[normalizedMime];
    if (!ext) {
      throw new AppError(
        'Unsupported receipt file type. Allowed types: PNG, JPEG, WEBP, PDF.',
        400,
      );
    }

    const cleanedBase64 = input.base64Content
      .replace(/^data:[^;]+;base64,/i, '')
      .replace(/\s+/g, '');

    let buffer: Buffer;
    try {
      buffer = Buffer.from(cleanedBase64, 'base64');
    } catch {
      throw new AppError('Invalid base64 receipt content', 400);
    }

    if (buffer.length === 0 || buffer.length > MAX_PROOF_BYTES) {
      throw new AppError(
        `Receipt file size must be between 1 byte and ${MAX_PROOF_BYTES} bytes`,
        400,
      );
    }

    if (!validateMagicBytes(buffer, normalizedMime)) {
      throw new AppError(
        'Receipt file signature does not match the declared MIME type',
        400,
      );
    }

    const safeFileName = `${crypto.randomUUID()}.${ext}`;

    if (env.PAYMENT_PROOF_STORAGE_DRIVER === 'supabase') {
      const { client, bucket } = getSupabasePrivateStorageClient();
      const { error } = await client.storage
        .from(bucket)
        .upload(safeFileName, buffer, {
          contentType: normalizedMime,
          upsert: false,
        });
      if (error) {
        throw new AppError(
          `Failed to store payment receipt in private storage: ${error.message}`,
          500,
        );
      }
      return `supabase-proof://${safeFileName}`;
    }

    const root = getStorageRoot();
    await fs.mkdir(root, { recursive: true });

    const fullPath = path.resolve(root, safeFileName);
    if (!fullPath.startsWith(root + path.sep) && fullPath !== root) {
      throw new AppError('Invalid storage path resolution', 500);
    }

    await fs.writeFile(fullPath, buffer, { mode: 0o600 });
    return `proof://${safeFileName}`;
  },

  /**
   * Reads a privately stored receipt exclusively for authorized payment reviewers.
   */
  async readPrivateReceipt(proofRef: string): Promise<{
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }> {
    if (proofRef.startsWith('supabase-proof://')) {
      const fileName = proofRef.slice('supabase-proof://'.length);
      if (!/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(fileName)) {
        throw new AppError('Invalid receipt proof reference', 400);
      }
      const { client, bucket } = getSupabasePrivateStorageClient();
      const { data, error } = await client.storage
        .from(bucket)
        .download(fileName);
      if (error || !data) {
        throw new AppError('Receipt proof file not found', 404);
      }
      const buffer = Buffer.from(await data.arrayBuffer());
      return {
        buffer,
        mimeType: resolveMimeFromFileName(fileName),
        fileName,
      };
    }

    if (!proofRef.startsWith('proof://')) {
      throw new AppError('Receipt proof is not locally or privately stored', 404);
    }

    const fileName = proofRef.slice('proof://'.length);
    if (!/^[0-9a-f-]{36}\.(jpg|png|webp|pdf)$/i.test(fileName)) {
      throw new AppError('Invalid receipt proof reference', 400);
    }

    const root = getStorageRoot();
    const fullPath = path.resolve(root, fileName);
    if (!fullPath.startsWith(root + path.sep)) {
      throw new AppError('Forbidden proof path access', 403);
    }

    let buffer: Buffer;
    try {
      buffer = await fs.readFile(fullPath);
    } catch {
      throw new AppError('Receipt proof file not found', 404);
    }

    return {
      buffer,
      mimeType: resolveMimeFromFileName(fileName),
      fileName,
    };
  },
};
