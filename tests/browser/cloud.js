// F7: cloud sync loads only behind its flags, and without a linked car (or a configured backend) the game plays as a
// guest exactly as before, contacting nobody.
async function page(b, U, query) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 800 } });
  const p = await ctx.newPage(), errs = [], urls = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('request', r => urls.push(r.url()));
  await p.goto(U + query);
  await p.waitForFunction(() => window.GrooEngine && GrooEngine.saved, null, { timeout: 20000 });
  await p.waitForTimeout(1500);
  return { p, ctx, errs, urls };
}

module.exports = [
  ['cloud: loads only behind its flags and changes nothing for guests', async (b, U, c) => {
    let t = await page(b, U, '');
    c.ok(!t.urls.some(u => /cloud\.js/.test(u)), 'with the flags off, cloud.js is never downloaded');
    c.ok(await t.p.evaluate(() => typeof window.GrooCloud === 'undefined'), 'and nothing of it runs');
    c.ok(t.errs.length === 0, 'no script errors ' + t.errs.join(' | '));
    await t.ctx.close();

    t = await page(b, U, '?flags=cloudSync');
    await t.p.waitForFunction(() => window.GrooCloud, null, { timeout: 10000 });
    c.ok(t.urls.some(u => /cloud\.js/.test(u)), 'with cloudSync on, cloud.js loads');
    const g = await t.p.evaluate(() => ({ flags: GrooCloud.flags, link: GrooCloud.link(), status: GrooCloud.status() }));
    c.ok(g.flags.cloudSync === true && g.link === null && g.status === null, 'with no linked car it starts no sync');
    c.ok(!t.urls.some(u => /supabase/.test(u)), 'and contacts no backend');
    // The game's own saved data still works as before.
    const kept = await t.p.evaluate(() => { GrooEngine.saved.set('found', [1, 2]); return GrooEngine.saved.get('found'); });
    c.ok(JSON.stringify(kept) === '[1,2]', 'the game saves as before');
    c.ok(t.errs.length === 0, 'no script errors ' + t.errs.join(' | '));
    await t.ctx.close();

    // Car pairing: with no backend configured there is nothing to link to, so the start screen stays as it was.
    t = await page(b, U, '?flags=devicePairing');
    await t.p.waitForFunction(() => window.GrooCloud, null, { timeout: 10000 });
    await t.p.waitForTimeout(1500);
    c.ok(await t.p.evaluate(() => !document.getElementById('carlink') && !document.getElementById('pairbox')), 'with no backend, no "Link this car"');
    c.ok(!t.urls.some(u => /supabase/.test(u)), 'and nothing is contacted');
    c.ok(t.errs.length === 0, 'no script errors ' + t.errs.join(' | '));
    await t.ctx.close();
  }],
];
