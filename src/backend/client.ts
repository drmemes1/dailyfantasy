// The connection to Supabase, loaded only when a parked screen needs it, so the car screen's start-up never grows.
//
// Sign-in is by a six-digit code sent to the parent's email and typed on the same screen. That works in the Tesla
// browser, where pop-ups and redirects to another site are unreliable. The same email also carries a magic link
// for phones and computers. Google and Apple are offered only when switched on (VITE_AUTH_PROVIDERS), never as the
// only way in. Accounts are for adults: children never sign in.
import type { SupabaseClient } from '@supabase/supabase-js';
import { backendConfig } from './config';
import type { CallOutcome, Transport } from './sync';
import type { OperationName } from './outbox';

let client: Promise<SupabaseClient | null> | null = null;

export function getClient(): Promise<SupabaseClient | null> {
  if (!client) {
    const cfg = backendConfig();
    client = cfg
      ? import('@supabase/supabase-js').then(({ createClient }) => createClient(cfg.url, cfg.publishableKey, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
        }))
      : Promise.resolve(null);
  }
  return client;
}

export function oauthProviders(env: Record<string, string | undefined> = import.meta.env): Array<'google' | 'apple'> {
  return (env.VITE_AUTH_PROVIDERS ?? '').split(',').map(s => s.trim()).filter((p): p is 'google' | 'apple' => p === 'google' || p === 'apple');
}

export async function sendSignInCode(email: string, returnPath = '/account'): Promise<{ ok: boolean; error?: string }> {
  const sb = await getClient();
  if (!sb) return { ok: false, error: 'not_configured' };
  const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + returnPath } });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function verifySignInCode(email: string, code: string): Promise<{ ok: boolean; error?: string }> {
  const sb = await getClient();
  if (!sb) return { ok: false, error: 'not_configured' };
  const { error } = await sb.auth.verifyOtp({ email, token: code.replace(/\s/g, ''), type: 'email' });
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Studio staff sign in with a password once they have set one. Parents use emailed codes. */
export async function signInWithPassword(email: string, password: string): Promise<{ ok: boolean; error?: string }> {
  const sb = await getClient();
  if (!sb) return { ok: false, error: 'not_configured' };
  const { error } = await sb.auth.signInWithPassword({ email, password });
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function signInWithProvider(provider: 'google' | 'apple'): Promise<void> {
  const sb = await getClient();
  await sb?.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin + '/account' } });
}

export async function signOut(): Promise<void> {
  const sb = await getClient();
  await sb?.auth.signOut();
}

// Postgres error codes that mean "you may not": stop syncing until the parent signs in again.
const AUTH_CODES = new Set(['42501', 'PGRST301', 'PGRST302', '401', '403']);

export function classify(error: { code?: string; message?: string; status?: number } | null, data: unknown): CallOutcome {
  if (!error) return { kind: 'ok', data: (data ?? {}) as Record<string, unknown> };
  const code = String(error.code ?? '');
  const msg = error.message ?? code;
  if (AUTH_CODES.has(code) || error.status === 401 || error.status === 403) return { kind: 'auth', error: msg };
  if (/^[0-9A-Z]{5}$/.test(code) && !code.startsWith('08') && !code.startsWith('57') && !code.startsWith('53')) return { kind: 'error', error: msg };
  return { kind: 'network', error: msg || 'network' };   // fetch failed, timeout, 5xx, connection or capacity problems
}

export class SupabaseTransport implements Transport {
  constructor(private sb: SupabaseClient, private timeoutMs = 15_000) {}
  async call(op: OperationName, args: Record<string, unknown>): Promise<CallOutcome> {
    const { data, error } = await this.sb.rpc(op, args).abortSignal(AbortSignal.timeout(this.timeoutMs));
    return classify(error as any, data);
  }
}
