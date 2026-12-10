// Structural checks over the whole schema: things that must hold for every table and function, so a new migration
// that forgets one fails here.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, rows, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

describe('schema', () => {
  it('has Row Level Security on every table in public', async () => {
    const open = await sudo(c, `select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
                                where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`);
    expect(open.map(r => r.relname)).toEqual([]);
  });

  it('runs every SECURITY DEFINER function with a fixed, empty search_path', async () => {
    const loose = await sudo(c, `select n.nspname || '.' || p.proname as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                 where n.nspname in ('public', 'private') and p.prosecdef
                                   and not coalesce(p.proconfig::text[] @> array['search_path=""'], false)`);
    expect(loose.map(r => r.fn)).toEqual([]);
  });

  it('lets anon call only the public read functions', async () => {
    const callable = await sudo(c, `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                                    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'execute') order by 1`);
    // The car pairs and syncs without signing in; its device secret is what these check (tests/db/accounts.test.ts).
    // A car's own Tesla link works the same way, with its own secret (tests/db/tesla.test.ts), and so does the owner's
    // tester car pass for Hey Groo (tests/db/tester-car.test.ts).
    expect(callable.map(r => r.proname)).toEqual(['current_content_manifest', 'current_landmarks', 'device_call', 'device_unlink', 'get_public_config', 'pair_start', 'pair_status',
      'tesla_car_forget', 'tesla_car_get', 'tesla_car_save', 'tesla_car_spend', 'tester_car_budget', 'tester_car_spend', 'voice_line_statuses', 'voice_month_usage', 'voice_recorded']);
  });

  it('keeps the writing helpers away from the browser roles', async () => {
    for (const fn of ['private.audit(text,text,text,jsonb)', 'private.apply_tx(uuid,integer,text,text,text,text,text)']) {
      const [r] = await sudo(c, `select has_function_privilege('authenticated', $1, 'execute') as a, has_function_privilege('anon', $1, 'execute') as b`, [fn]);
      expect(r).toEqual({ a: false, b: false });
    }
  });

  it('indexes every foreign key in public, so cascading deletes never scan a whole table', async () => {
    const bare = await sudo(c, `select c.conname from pg_constraint c join pg_namespace n on n.oid = c.connamespace
                                where c.contype = 'f' and n.nspname = 'public'
                                  and not exists (select 1 from pg_index i where i.indrelid = c.conrelid
                                    and (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] @> c.conkey
                                    and c.conkey @> (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1])
                                order by 1`);
    expect(bare.map(r => r.conname)).toEqual([]);
  });

  it('loads the reference data and the seeded questions', async () => {
    const [r] = await sudo(c, `select (select count(*) from public.vehicles where status = 'published' and legacy_sprite is not null)::int as vehicles,
                                      (select count(*) from public.questions where status = 'published' and id like 't-%')::int as questions,
                                      (select count(*) from public.admin_roles)::int as roles`);
    expect(r).toEqual({ vehicles: 8, questions: 194, roles: 6 });
  });

  it('shows anonymous visitors published content and public settings only', async () => {
    const v = await rows(c, anon, 'select id from public.vehicles where legacy_sprite is not null');
    expect(v).toHaveLength(8);
    expect(await rows(c, anon, "select id from public.vehicles where status <> 'published'")).toEqual([]);
    expect(await rows(c, anon, `select id from public.expeditions`)).toEqual([]);   // seeded as drafts
    expect(await rows(c, anon, 'select * from public.admin_role_assignments')).toEqual([]);
    expect(await rows(c, anon, 'select * from public.families')).toEqual([]);
    const [cfg] = await rows(c, anon, 'select public.get_public_config() as cfg');
    expect(cfg.cfg['economy.daily_earn_cap']).toBe(300);
    expect(cfg.cfg['privacy.child_cloud_sync']).toBe(false);
    expect(cfg.cfg).not.toHaveProperty('admin.require_mfa');
  });
});
