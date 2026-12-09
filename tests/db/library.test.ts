// Studio Library (stage 1): content_items follow the same rules as questions (drafts until published, review rules,
// version history, archive instead of delete), questions carry a level instead of age bands, and the manifest carries
// the published library for the build.
import type pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { anon, connect, denied, newStaff, newUser, rows, rpc, sudo } from './helpers';

let c: pg.Client;
beforeAll(async () => { c = await connect(); });
afterAll(async () => { await c.end(); });

const gag = (id: string, card: string) => [id, 'gag', JSON.stringify({ card, say: `${card} Ha!`, sound: 'boing' })];

describe('library', () => {
  it('moved every question to a level and dropped age bands', async () => {
    const cols = await sudo(c, "select column_name from information_schema.columns where table_schema = 'public' and table_name = 'questions'");
    expect(cols.map(r => r.column_name)).toContain('level');
    expect(cols.map(r => r.column_name)).not.toContain('ages');
    const levels = await sudo(c, 'select level, count(*)::int as n from public.questions group by 1 order by 1');
    expect(levels.map(r => r.level)).toEqual(['easy', 'hard', 'medium']);
    await denied(sudo(c, "update public.questions set level = 'tricky' where id = (select min(id) from public.questions)"), '23514');
  });

  it('seeds facts, surprise beats and Juniper\'s lines', async () => {
    const types = await sudo(c, 'select type, count(*)::int as n from public.content_items group by 1 order by 1');
    expect(Object.fromEntries(types.map(r => [r.type, r.n]))).toMatchObject({ gag: 30, dare: 30, voice: 15, wyr: 25, shout: 12 });
    expect(types.find(r => r.type === 'line')!.n).toBeGreaterThan(100);
    expect(types.find(r => r.type === 'fact')!.n).toBeGreaterThan(5);
  });

  it('lets editors draft, keeps history, refuses duplicates and missing fields', async () => {
    const ed = await newStaff(c, 'game_designer');
    await rows(c, ed, 'insert into public.content_items (id, type, data) values ($1, $2, $3::jsonb)', gag('gag-test-one', 'A test gag for the library!'));
    await rows(c, ed, "update public.content_items set data = data || '{\"say\": \"Changed!\"}'::jsonb where id = 'gag-test-one'");
    const revs = await sudo(c, "select version from public.content_revisions where entity = 'content_items' and entity_id = 'gag-test-one' order by version");
    expect(revs.map(r => r.version)).toEqual([1, 2]);
    // Same words, different punctuation: refused.
    await denied(rows(c, ed, 'insert into public.content_items (id, type, data) values ($1, $2, $3::jsonb)', gag('gag-test-two', 'a TEST gag, for the library')), '23505');
    // A gag needs its card and its line.
    await denied(rows(c, ed, "insert into public.content_items (id, type, data) values ('gag-test-3', 'gag', '{\"card\": \"Only a card\"}')"), '23514');
    await denied(rows(c, ed, "insert into public.content_items (id, type, data) values ('gag-test-4', 'joke', '{\"card\": \"x\", \"say\": \"y\"}')"), '23514');
    // Editors without the publish permission can't publish or archive, and nobody deletes.
    await denied(rows(c, ed, "update public.content_items set status = 'published' where id = 'gag-test-one'"));
    await rows(c, ed, "delete from public.content_items where id = 'gag-test-one'");   // no policy allows it: nothing happens
    expect((await sudo(c, "select id from public.content_items where id = 'gag-test-one'")).length).toBe(1);
  });

  it('keeps AI drafts out of publishing until reviewed', async () => {
    const cm = await newStaff(c, 'content_manager');
    await rows(c, cm, "insert into public.content_items (id, type, data, origin) values ('dare-ai-test', 'dare', '{\"card\": \"Hum a song with your lips closed.\", \"say\": \"Hum!\", \"seconds\": 30}', 'ai')");
    await denied(rows(c, cm, "update public.content_items set status = 'published' where id = 'dare-ai-test'"), '23514');
    await rows(c, cm, "update public.content_items set status = 'published', reviewed = array['ai 2026-12-09'] where id = 'dare-ai-test'");
  });

  it('only staff see drafts; the public sees published items', async () => {
    const ed = await newStaff(c, 'game_designer');
    await rows(c, ed, 'insert into public.content_items (id, type, data) values ($1, $2, $3::jsonb)', gag('gag-hidden', 'A hidden draft gag'));
    for (const who of [anon, await newUser(c)]) {
      expect(await rows(c, who, "select id from public.content_items where id = 'gag-hidden'")).toEqual([]);
      expect((await rows(c, who, "select id from public.content_items where status = 'published' limit 1")).length).toBe(1);
      await denied(rows(c, who, "insert into public.content_items (id, type, data) values ('gag-x', 'gag', '{\"card\": \"x\", \"say\": \"y\"}')"));
    }
  });

  it('publishes the library and levels in the manifest', async () => {
    const cm = await newStaff(c, 'content_manager');
    await rows(c, cm, "update public.content_items set status = 'archived' where id = 'gag-test-one'");
    const out = await rpc(c, cm, 'publish_content_manifest', { p_note: 'library test' });
    expect(out.counts.library).toBeGreaterThan(100);
    const [m] = await sudo(c, 'select manifest from public.content_publications where version = $1', [out.version]);
    expect(m.manifest.items[0]).toHaveProperty('level');
    expect(m.manifest.items[0]).not.toHaveProperty('ages');
    const gagRow = m.manifest.catalog.library.find((i: any) => i.type === 'gag');
    expect(gagRow).toMatchObject({ type: 'gag', data: { card: expect.any(String), say: expect.any(String) } });
    expect(m.manifest.catalog.libraryArchived).toContain('gag-test-one');
    expect(m.manifest.catalog.library.find((i: any) => i.id === 'gag-hidden')).toBeUndefined();
  });
});
