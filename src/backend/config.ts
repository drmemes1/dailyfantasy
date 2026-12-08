/// <reference types="vite/client" />
// Where the backend is, from build-time environment variables (see .env.example). Only the project URL and the
// publishable (anon) key are ever in the browser: Row Level Security protects the data. The service role key is
// never given a VITE_ name, so Vite cannot put it in a page.
//
// No configuration means no backend: the game runs exactly as before, as a guest, on this device.

export interface BackendConfig { url: string; publishableKey: string }

export function backendConfig(env: Record<string, string | undefined> = import.meta.env): BackendConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(url) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(url)) return null;
  if (publishableKey.startsWith('sb_secret_') || jwtRole(publishableKey) === 'service_role') {
    throw new Error('A secret key was given as VITE_SUPABASE_PUBLISHABLE_KEY. Use the publishable (anon) key; secret keys stay on the server.');
  }
  return { url, publishableKey };
}

// The role inside a legacy JWT-style key, or null for the new sb_publishable_/sb_secret_ keys.
function jwtRole(key: string): string | null {
  const parts = key.split('.');
  if (parts.length !== 3) return null;
  try {
    return JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))).role ?? null;
  } catch {
    return null;
  }
}
