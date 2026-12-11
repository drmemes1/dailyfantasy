// Hey Groo (owner's decision, December 2026): a player says "Hey Groo" or "Juniper", then a question, and Juniper
// answers in two short sentences with her cloud voice. Only on the owner's tester car for now (tester.html issues the
// car's pass), never for anyone else. Loaded by the game page only when that pass is on this device.
//
// - Listening stays in short windows with the indicator showing: a few seconds after each beat, and inside any answer
//   window. Recognition is on the device; only the question's text is sent, with riders' names taken out.
// - A thinking clip plays at once while the answer is fetched. At most 30 questions a trip; the server also stops at
//   the monthly cap. Nothing asked or answered is kept, on the device or on the server.
// - "Tell me more": after each answer a short window opens for a grown-up to ask for more (or ask "why", "how"...).
//   Juniper explains one new thing in two more sentences, still pitched at the youngest rider. One per answer; it
//   counts toward the 30. The last answer is kept in memory only until that window closes.
(() => {
  const LIMIT = 30;
  const MORE = /\b(more|why|how|what|explain|tell (?:me|us))\b/i;
  // How "Hey Groo" tends to come out of the recognizer, then the question after it.
  const WAKE = /^\s*(?:(?:hey|hi|okay|ok|a|hay)[\s,]+(?:groo|grew|grow|group|gru|groot|crew|drew|true)|juniper)\b[\s,.!?]*/i;

  // It uses the game page's own names (E, voice, onDev, lastBeat, beatGap, clip, say, juniper, audience, youngest, Family),
  // as together.js does, so the page itself carries only the loader and the wake check in hear().
  function create(pass) {
    const o = {
      pass, clip, juniper, say, encounters: E.encounters, now: () => E.clock.now(),
      ready: () => !!onDev && onDev.state() === 'ready', pace: () => [lastBeat, beatGap],
      age: () => youngest(audience()), names: () => Family.riders().map(x => x.name || ''),
      listen: async ms => { const r = await voice.listen({ maxMs: ms, audience: audience(), encounterId: 'hey' }); return r && r.transcript ? r.transcript.text : ''; },
    };
    let asked = 0;
    const auth = () => ({ 'content-type': 'application/json', authorization: 'Tester ' + o.pass });
    const cloud = {   // the cloud voice behind api/tts (one interface, CloudVoice, on the server)
      async speak(text) {
        const r = await fetch('/api/tts', { method: 'POST', headers: auth(), body: JSON.stringify({ text }) });
        // No ElevenLabs credits left: the server names a recorded line to play instead, never another voice.
        if (r.status === 402) { const j = await r.json().catch(() => ({})); throw Object.assign(new Error('no credits'), { fallback: j.fallback || 'hey_sorry' }); }
        return r.ok ? r.blob() : null;
      },
    };
    /** The question part when the text starts with the wake phrase: '' for the phrase alone, null when it isn't there. */
    function wake(text) {
      const t = String(text || ''); const m = t.match(WAKE);
      return m ? t.slice(m[0].length).trim() : null;
    }
    function noNames(q) {
      let names = []; try { names = o.names(); } catch (e) { /* no riders set up */ }
      return names.reduce((t, n) => n && n.length > 1 ? t.replace(new RegExp('\\b' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'gi'), 'friend') : t, q);
    }
    /** One paid turn: the thinking clip at once, then Juniper's two sentences in the cloud voice. The reply, or null. */
    async function turn(body) {
      const reply = fetch('/api/ai', { method: 'POST', headers: auth(), body: JSON.stringify({ ...body, age: o.age() }) })
        .then(r => r.ok ? r.json() : null).catch(() => null);
      await o.clip('hey_think');   // at once, while the answer is on its way
      const r = await reply;
      if (!r || typeof r.say !== 'string') { await o.clip('hey_sorry'); return null; }
      let b = null;
      try { b = await cloud.speak(r.say); } catch (e) { if (e && e.fallback) { await o.clip(e.fallback); return null; } }
      await o.juniper(r.say, { speak: async () => b });
      return r;
    }
    async function answer(q) {
      if (!q) { await o.clip('hey_yes'); q = (await o.listen(7000)) || ''; const w = wake(q); if (w != null) q = w; }
      if (!q.trim()) return false;
      if (asked >= LIMIT) { await o.clip('hey_limit'); return true; }
      // "Where's the golden one?" / "Where's the nearest chest?": answered here on the device from the map treasures
      // (the place and a rough side, never turn-by-turn), with no AI. Only Juniper's answer goes to the voice.
      const where = window.GrooSurprises && GrooSurprises.chestWhere ? GrooSurprises.chestWhere(q) : null;
      if (where) {
        o.say(where.text);
        if (where.clip) await o.clip(where.clip);
        else {
          asked++;
          let b = null;
          try { b = await cloud.speak(where.text); } catch (e) { if (e && e.fallback) { await o.clip(e.fallback); return true; } }
          await o.juniper(where.text, { speak: async () => b });
        }
        o.say('Watching for treasure');
        return true;
      }
      asked++;
      const heard = noNames(q);
      const r = await turn({ ask: 'question', heard, encounter: { kind: 'heygroo' } });
      if (r) await offerMore({ q: heard, say: r.say });
      return true;
    }
    /** The grown-up's window after an answer: "tell me more", "why?", "how does that work?". */
    async function offerMore(last) {
      if (asked >= LIMIT) return false;
      o.say('Grown-ups: say "tell me more"');
      const t = (await o.listen(5000)) || ''; const w = wake(t), f = (w != null ? w : t).trim();
      o.say('Watching for treasure');
      if (!f || !MORE.test(f)) return false;
      return more(f, last);
    }
    async function more(f, last) {
      if (asked >= LIMIT) { await o.clip('hey_limit'); return true; }
      asked++;
      await turn({ ask: 'followup', heard: noNames(f), encounter: { kind: 'heygroo', question: last.q.slice(0, 300), fact: last.say.slice(0, 400) } });
      return true;
    }
    // The wake window: a few seconds after a beat, once per gap, with the listening indicator on. A window where nobody
    // says "Hey Groo" ends 'quiet', and the game page leaves the pace as it was, so it never adds to a quiet gap.
    let win = 0;
    o.encounters.register({ kind: 'question', priority: 5,
      check: now => { const [last, gap] = o.pace(); return o.ready() && win < last && now - last >= 3000 && gap - (now - last) > 6000 && 'window'; },
      run: async () => {
        win = o.now(); o.say('Say "Hey Groo" to ask me anything');
        const w = wake(await o.listen(4000)); o.say('Watching for treasure');
        if (w == null) return 'quiet';
        await answer(w); return 'done';
      } });
    return {
      wake, answer, more, cloud, listen: o.listen,
      asked: () => asked,
    };
  }
  window.GrooHeyGroo = { create, WAKE };
})();
