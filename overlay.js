// overlay.js: the owner's tester overlay. Fetched only in tester mode, when a trip starts (GrooEngine.loadOverlay).
// It shows how long Juniper has been quiet since her last beat ended, the longest gap this trip, the gap the pacing
// aims for, and what on-device listening heard for each answer. On screen only: nothing here is kept or sent, and it
// goes away with the page. It never takes taps (pointer-events: none), so it is safe while the car is moving.
(() => {
  const css = '#tov{position:absolute;left:24px;top:96px;z-index:30;pointer-events:none;max-width:min(420px,calc(100% - 48px));'
    + 'padding:10px 14px;border-radius:14px;background:rgba(20,22,40,.82);color:#fff;font:600 14px/1.45 ui-monospace,Menlo,monospace}'
    + '#tov b{font-size:18px}#tov .long{color:#ffb4a8}#tov .h{opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}'
    + '@media (max-width:760px){#tov{left:12px;top:84px;font-size:12px}}';
  let o = null, box = null, lastEnd = 0, talking = false, longest = 0, beats = 0;
  const heard = [];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const secs = ms => Math.round(ms / 1000);

  function start(opts) {
    if (o) return;
    o = opts; lastEnd = o.now();
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    box = document.createElement('div'); box.id = 'tov'; box.setAttribute('aria-hidden', 'true');
    (document.getElementById('game') || document.body).appendChild(box);
    // A beat is anything Juniper starts (an encounter); the gap runs from the end of one to the start of the next.
    o.bus.on('ENCOUNTER_STARTED', e => { if (!talking) longest = Math.max(longest, e.at - lastEnd); talking = true; beats++; });
    o.bus.on('CHALLENGE_COMPLETED', e => { talking = false; lastEnd = e.at; });
    setInterval(draw, 500); draw();
  }
  function draw() {
    if (!box) return;
    const now = o.now(), quiet = talking ? 0 : now - lastEnd, g = o.gaps(), worst = Math.max(longest, quiet);
    box.innerHTML = `<div>Since last beat: <b class="${!talking && quiet > 30000 ? 'long' : ''}">${talking ? 'talking' : secs(quiet) + ' s'}</b></div>`
      + `<div>Longest gap this trip: <span class="${worst > 30000 ? 'long' : ''}">${secs(worst)} s</span> · beats ${beats}</div>`
      + `<div>Aim: ${esc(o.energy())} ${g[0]}–${g[1]} s · ${o.moving() ? 'moving' : 'parked'}</div>`
      + heard.slice(-5).reverse().map(h => `<div class="h">Heard “${esc(h.t || '…')}” → ${esc(h.v)}${h.want ? ' (answer: ' + esc(h.want) + ')' : ''}</div>`).join('');
  }
  // What one listening window understood (index.html hear()). Words stay on this screen, never stored.
  function onHeard(r, expect) {
    if (!o || !r) return;
    const v = r.kind === 'answer' ? r.verdict : r.kind === 'command' ? 'command: ' + r.command : r.kind === 'topic' ? 'topic' : (r.spoke ? 'unclear' : 'nobody spoke');
    heard.push({ t: (r.transcript && r.transcript.text) || r.heard || '', v, want: expect && expect.answer });
    if (heard.length > 20) heard.shift();
    draw();
  }
  window.GrooOverlay = { start, heard: onHeard };
})();
