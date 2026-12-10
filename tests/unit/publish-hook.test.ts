// api/publish-hook: staff who may publish start a production rebuild; nobody else can, and the hook URL stays on the server.
import { describe, expect, test } from 'vitest';
import { handlePublishHook } from '../../src/server/publish';

const env = { SUPABASE_URL: 'https://x.supabase.co', SUPABASE_PUBLISHABLE_KEY: 'pk', GROO_DEPLOY_HOOK: 'https://api.vercel.com/v1/integrations/deploy/prj_x/abc' };
const post = (h: Record<string, string> = { authorization: 'Bearer s' }) => new Request('https://g/api/publish-hook', { method: 'POST', headers: h, body: '{}' });
const supa = (perms: string[]) => {
  const hooks: string[] = [];
  const f: typeof fetch = async u => {
    if (String(u).endsWith('/my_admin_permissions')) return new Response(JSON.stringify(perms), { status: 200 });
    hooks.push(String(u)); return new Response('{}', { status: 201 });
  };
  return { f, hooks };
};

describe('POST /api/publish-hook', () => {
  test('a publisher starts one rebuild; a second within a minute does not start another', async () => {
    const s = supa(['content.publish']);
    expect((await handlePublishHook(post(), env, { fetch: s.f, now: () => 1e12 })).status).toBe(200);
    expect((await handlePublishHook(post(), env, { fetch: s.f, now: () => 1e12 + 5000 })).status).toBe(200);
    expect(s.hooks).toEqual([env.GROO_DEPLOY_HOOK]);
  });
  test('the owner can too', async () => {
    const s = supa(['*']);
    expect((await handlePublishHook(post(), env, { fetch: s.f, now: () => 2e12 })).status).toBe(200);
  });
  test('anyone else is refused', async () => {
    const s = supa(['content.edit']);
    expect((await handlePublishHook(post(), env, { fetch: s.f, now: () => 3e12 })).status).toBe(403);
    expect((await handlePublishHook(post({}), env, { fetch: s.f, now: () => 3e12 })).status).toBe(401);
    expect(s.hooks).toEqual([]);
  });
  test('without a hook set it says so', async () => {
    const s = supa(['*']);
    expect((await handlePublishHook(post(), { ...env, GROO_DEPLOY_HOOK: undefined }, { fetch: s.f })).status).toBe(503);
    expect((await handlePublishHook(post(), { ...env, GROO_DEPLOY_HOOK: 'https://evil.example/x' }, { fetch: s.f })).status).toBe(503);
  });
});
