import { getSupabaseBrowserClient } from './supabase';

export class ApiError extends Error {
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(message: string, statusCode: number, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function getApiBaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, '') ||
    'http://localhost:3000'
  );
}

export async function getAccessToken(): Promise<string> {
  const supabase = getSupabaseBrowserClient();
  const {
    data: { session },
  } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new ApiError('Not authenticated', 401);
  }

  return session.access_token;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
  } = {},
): Promise<T> {
  const token = await getAccessToken();
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method: options.method ?? 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const message =
      (payload && typeof payload.message === 'string' && payload.message) ||
      `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, payload?.details);
  }

  return (payload?.data ?? payload) as T;
}

export async function fetchProtectedBlob(path: string): Promise<{
  kind: 'blob';
  blobUrl: string;
  mimeType: string;
} | {
  kind: 'telegram_file_id';
  telegramFileId: string;
}> {
  const token = await getAccessToken();
  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });

  if (!response.ok) {
    const errPayload = await response.json().catch(() => null);
    throw new ApiError(
      errPayload?.message || 'Unable to load payment proof',
      response.status,
    );
  }

  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const json = await response.json();
    const data = json?.data ?? json;
    return {
      kind: 'telegram_file_id',
      telegramFileId: String(data?.telegramFileId ?? ''),
    };
  }

  const blob = await response.blob();
  return {
    kind: 'blob',
    blobUrl: URL.createObjectURL(blob),
    mimeType: contentType || blob.type || 'application/octet-stream',
  };
}
