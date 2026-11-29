import { useEffect, useState } from 'react';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

/** Set at build time from SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (see vite.config.ts). */
declare const __SUPABASE_URL__: string;
declare const __SUPABASE_PUBLISHABLE_KEY__: string;

/** The browser's Supabase client, or null when login isn't set up yet (the app then works alone). */
export const supabase: SupabaseClient<any, 'socia'> | null =
  __SUPABASE_URL__ && __SUPABASE_PUBLISHABLE_KEY__
    ? createClient<any, 'socia'>(__SUPABASE_URL__, __SUPABASE_PUBLISHABLE_KEY__, {
        db: { schema: 'socia' },
        auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
      })
    : null;

let current: Session | null = null;
/** False until the saved session (if any) has been read, so a signed-in app doesn't flash the sign-in screen. */
let ready = !supabase;
const listeners = new Set<(s: Session | null) => void>();
if (supabase) {
  supabase.auth.getSession().then(({ data }) => {
    current = data.session;
    ready = true;
    listeners.forEach((l) => l(current));
  });
  supabase.auth.onAuthStateChange((_event, session) => {
    current = session;
    ready = true;
    listeners.forEach((l) => l(current));
  });
}

export function currentSession(): Session | null {
  return current;
}

export function onSession(fn: (s: Session | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useSession(): Session | null {
  const [s, setS] = useState<Session | null>(current);
  useEffect(() => onSession(setS), []);
  return s;
}

/** Whether the saved session has been read yet, and the session itself. */
export function useAuth(): { ready: boolean; session: Session | null } {
  const [state, setState] = useState({ ready, session: current });
  useEffect(() => {
    setState({ ready, session: current });
    return onSession((s) => setState({ ready, session: s }));
  }, []);
  return state;
}

/* ---------- sign-in ---------- */

/**
 * Emails a sign-in link (Supabase's default email), or a 6-digit code if the email template has
 * been changed to show {{ .Token }} (that needs custom SMTP). On Android and Chrome desktop the
 * installed app shares sign-in with the browser, so tapping the link signs the app in too.
 * New accounts can't be created: only the owner's existing account works.
 */
export async function sendCode(email: string): Promise<void> {
  if (!supabase) throw new Error('Login is not set up yet.');
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: false, emailRedirectTo: window.location.origin },
  });
  if (error) throw new Error(/signups? not allowed|not found/i.test(error.message) ? 'That email has no account here.' : error.message);
}

export async function verifyCode(email: string, code: string): Promise<void> {
  if (!supabase) throw new Error('Login is not set up yet.');
  const { error } = await supabase.auth.verifyOtp({ email: email.trim(), token: code.replace(/\s/g, ''), type: 'email' });
  if (error) throw new Error(/expired|invalid/i.test(error.message) ? 'That code is wrong or has expired. Send a new one.' : error.message);
}

export async function signInWithGoogle(): Promise<void> {
  if (!supabase) throw new Error('Login is not set up yet.');
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
  if (error) throw new Error(error.message);
}

export async function signOut(): Promise<void> {
  await supabase?.auth.signOut();
}
