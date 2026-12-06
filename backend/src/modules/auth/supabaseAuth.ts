import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

export interface VerifiedSupabaseIdentity {
  supabaseAuthId: string;
  email: string | null;
}

let cachedClient: SupabaseClient | null = null;

function getSupabaseAuthClient(): SupabaseClient {
  if (!env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) {
    throw new AppError('Supabase authentication is not configured', 503);
  }

  if (!cachedClient) {
    cachedClient = createClient(env.SUPABASE_URL, env.SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }

  return cachedClient;
}

/**
 * Verifies a Supabase Auth access token using Supabase Auth and returns the trusted Auth UUID.
 */
export async function verifySupabaseAccessToken(
  accessToken: string,
): Promise<VerifiedSupabaseIdentity> {
  if (!accessToken || accessToken.trim() === '') {
    throw new AppError('Authentication token is required', 401);
  }

  const supabase = getSupabaseAuthClient();
  const { data, error } = await supabase.auth.getUser(accessToken);

  if (error || !data.user || !data.user.id) {
    throw new AppError('Invalid or expired authentication token', 401);
  }

  return {
    supabaseAuthId: data.user.id,
    email: data.user.email ?? null,
  };
}
