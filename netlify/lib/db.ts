import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Server-side Supabase client for Socia's own "socia" schema.
 * Uses the project's secret key, so it bypasses row-level security: only ever call this
 * from a Netlify function, never from the app. Returns null until the env vars are set.
 */
export function serverDb(): SupabaseClient<any, 'socia'> | null {
  // Accept the URL as pasted: "https://x.supabase.co", with a trailing slash, or with /rest/v1 on the end.
  const url = process.env.SUPABASE_URL?.trim()
    .replace(/\/+$/, '')
    .replace(/\/rest\/v1$/i, '');
  const key = process.env.SUPABASE_SECRET_KEY?.trim();
  if (!url || !key) return null;
  return createClient<any, 'socia'>(url, key, {
    db: { schema: 'socia' },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Turns a Supabase/PostgREST error into a short fix the owner can act on. */
export function dbHint(code: string | undefined, message: string): string {
  if (/invalid path/i.test(message)) return 'SUPABASE_URL in Netlify must be just https://<project>.supabase.co, nothing after it.';
  if (code === 'PGRST106' || /schema must be one of/i.test(message)) return 'Add "socia" to Exposed schemas (Project Settings > Data API).';
  if (code === '42P01' || code === 'PGRST205' || /does not exist|could not find the table/i.test(message)) return 'Run supabase/migrations/0001_socia.sql in the SQL Editor.';
  if (code === '42501' || /permission denied/i.test(message)) return 'Run the grant lines at the end of 0001_socia.sql.';
  if (/invalid api key|jwt|unauthorized/i.test(message)) return 'Check SUPABASE_SECRET_KEY in Netlify: it must be the secret key, not the publishable one.';
  return 'See the Supabase logs for details.';
}
