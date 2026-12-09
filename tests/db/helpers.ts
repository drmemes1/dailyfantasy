// Helpers for the database tests. Each call to as() is one transaction, as one API request is on Supabase:
// it sets the caller's token claims, switches to the anon or authenticated role, runs, and commits (or rolls back
// on error), so later steps see the result.
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { inject } from 'vitest';

export type Caller = { id: string | null; aal?: 'aal1' | 'aal2'; server?: true };
export const anon: Caller = { id: null };
/** Our server, calling with the secret key (service_role). */
export const server: Caller = { id: null, server: true };

export async function connect(): Promise<pg.Client> {
  const c = new pg.Client(inject('db'));
  await c.connect();
  return c;
}

export async function as<T>(c: pg.Client, who: Caller, fn: () => Promise<T>): Promise<T> {
  await c.query('begin');
  try {
    const role = who.server ? 'service_role' : who.id ? 'authenticated' : 'anon';
    const claims = who.id ? { sub: who.id, role, aal: who.aal ?? 'aal1' } : { role };
    await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await c.query('set local role ' + role);
    const r = await fn();
    await c.query('commit');
    return r;
  } catch (e) {
    await c.query('rollback');
    throw e;
  }
}

// Calls public.<fn>(name => value, ...) as the caller and returns the single value.
export async function rpc(c: pg.Client, who: Caller, fn: string, args: Record<string, unknown> = {}): Promise<any> {
  const names = Object.keys(args);
  const sql = `select public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(', ')}) as r`;
  return as(c, who, async () => (await c.query(sql, names.map(n => args[n]))).rows[0]?.r);
}

export async function rows(c: pg.Client, who: Caller, sql: string, params: unknown[] = []): Promise<any[]> {
  return as(c, who, async () => (await c.query(sql, params)).rows);
}

// Runs as the database owner, for setting up a scenario.
export async function sudo(c: pg.Client, sql: string, params: unknown[] = []): Promise<any[]> {
  return (await c.query(sql, params)).rows;
}

export async function newUser(c: pg.Client, label = 'user'): Promise<Caller> {
  const id = randomUUID();
  await sudo(c, 'insert into auth.users (id, email) values ($1, $2)', [id, `${label}-${id.slice(0, 8)}@example.test`]);
  return { id };
}

/** Puts an account's email on the admin allow-list (private.admin_allowed_emails), as the owner would. */
export async function allowAdmin(c: pg.Client, who: Caller): Promise<void> {
  await sudo(c, 'insert into private.admin_allowed_emails (email) select lower(email) from auth.users where id = $1 on conflict do nothing', [who.id]);
}

export async function newStaff(c: pg.Client, role: string): Promise<Caller> {
  const u = await newUser(c, role);
  await allowAdmin(c, u);
  await sudo(c, 'insert into public.admin_role_assignments (user_id, role_id) values ($1, $2)', [u.id, role]);
  return { id: u.id, aal: 'aal2' };
}

// A parent with a family and one adult player profile (the family's shared profile is made with it).
export async function newFamily(c: pg.Client, label = 'parent') {
  const parent = await newUser(c, label);
  const familyId: string = await rpc(c, parent, 'create_family', { p_name: `${label} family` });
  const [profile] = await rows(c, parent,
    "insert into public.player_profiles (family_id, kind, avatar_id) values ($1, 'adult', 'fox') returning id", [familyId]);
  return { parent, familyId, profileId: profile.id as string };
}

export const key = (label = 'op') => `${label}:${randomUUID()}`;

// Expects a promise to fail with a Postgres error code (42501 = insufficient privilege).
export async function denied(p: Promise<unknown>, code = '42501'): Promise<string> {
  try {
    await p;
  } catch (e: any) {
    if (e.code !== code) throw new Error(`expected error ${code}, got ${e.code}: ${e.message}`);
    return e.message;
  }
  throw new Error(`expected error ${code}, but it succeeded`);
}
