// This car's link to a family (F7 device pairing). The car never signs in: it keeps a random secret that a parent's
// approval linked to their family, and the database keeps only the secret's hash. The secret stays in this browser's
// localStorage, under its own key, outside the game's saved data (it is not progress and must never sync).
import type { SupabaseClient } from '@supabase/supabase-js';
import { classify } from '../client';
import type { Call } from './provider';

export interface DeviceLink { token: string; deviceId: string; familyId: string; familyName: string; linkedAt: string }
const KEY = 'groo_link';

export function readLink(storage: Storage | null = globalThis.localStorage ?? null): DeviceLink | null {
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null');
    return v && typeof v.token === 'string' && v.token.length >= 40 && typeof v.familyId === 'string' ? v as DeviceLink : null;
  } catch { return null; }
}
export function writeLink(link: DeviceLink, storage: Storage | null = globalThis.localStorage ?? null) { storage?.setItem(KEY, JSON.stringify(link)); }
export function clearLink(storage: Storage | null = globalThis.localStorage ?? null) { storage?.removeItem(KEY); storage?.removeItem('groo_sync'); }

/** Calls the database as this linked car: every operation goes through device_call with the car's secret. */
export function deviceCaller(sb: SupabaseClient, token: string, timeoutMs = 15_000): Call {
  return async (op, args) => {
    const { data, error } = await sb.rpc('device_call', { p_token: token, p_op: op, p_args: args }).abortSignal(AbortSignal.timeout(timeoutMs));
    return classify(error as any, data);
  };
}
