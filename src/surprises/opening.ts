// The chest's opening on screen (docs/SURPRISES.md): a centre-screen reveal of about 2 seconds, above the car and never
// over it. The lid flies open, light spills out, and the item rises with its name ("A Mystery Egg!"), large and
// colourful enough to read from the back seat. Then the gems fly from the car to the stars counter, which ticks up.
//
// Smooth and bright: everything eases in and out over a third of a second or more; nothing flashes or strobes. The
// lighter version (slow screens, the simple map, reduced motion) leaves out the turning light and draws fewer gems.
// Nothing here can be tapped.
import type { Rarity } from './treasures';

export const REVEAL_MS = 2000;
const TINT: Record<Rarity, { wood: string; lid: string; band: string; glow: string; chip: string; label: string }> = {
  common: { wood: '#A0612B', lid: '#BC7A3E', band: '#5B3A1E', glow: '#FFE2A8', chip: '#7A4A00', label: 'Treasure chest' },
  rare: { wood: '#8E5B2E', lid: '#A56C38', band: '#1F5FD0', glow: '#9FD0FF', chip: '#1F5FD0', label: 'Rare chest' },
  golden: { wood: '#E7B030', lid: '#F7D15C', band: '#B07A12', glow: '#FFE680', chip: '#7A5600', label: 'Golden chest' },
};
export const CSS = `
#chestshow{position:absolute;left:50%;z-index:7;pointer-events:none;transform:translateX(-50%);overflow:hidden;border-radius:36px;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;
  font-family:Fredoka,Figtree,system-ui,sans-serif;opacity:0;transition:opacity .35s ease}
#chestshow.on{opacity:1}
#chestshow .pane{position:absolute;inset:0;border-radius:36px;background:radial-gradient(ellipse at 50% 70%,var(--glow) 0%,rgba(255,255,255,.92) 55%,rgba(255,255,255,.86) 100%);box-shadow:0 18px 50px rgba(20,24,50,.25)}
#chestshow .rays{position:absolute;left:50%;bottom:22%;width:150%;aspect-ratio:1;transform:translate(-50%,50%);opacity:0;transition:opacity .6s ease .35s;
  background:repeating-conic-gradient(from 0deg,var(--glow) 0deg 9deg,transparent 9deg 24deg);-webkit-mask:radial-gradient(circle,#000 0,transparent 62%);mask:radial-gradient(circle,#000 0,transparent 62%);
  animation:cs-turn 24s linear infinite}
#chestshow.on .rays{opacity:.75}
#chestshow .chip{position:relative;font:800 15px/1 Figtree,system-ui,sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--chip);background:#fff;padding:8px 14px;border-radius:999px;margin-bottom:auto;margin-top:16px}
#chestshow .item{position:relative;font-size:clamp(64px,11vh,110px);line-height:1;transform:translateY(60%) scale(.4);opacity:0;transition:transform .7s cubic-bezier(.2,1.4,.4,1) .55s,opacity .4s ease .55s;filter:drop-shadow(0 6px 10px rgba(20,24,50,.25))}
#chestshow.on .item{transform:none;opacity:1}
#chestshow .name{position:relative;font-weight:600;font-size:clamp(30px,5.4vh,52px);line-height:1.08;color:#1F2440;text-align:center;padding:0 18px;margin:6px 0 4px;opacity:0;transition:opacity .45s ease .85s;
  text-shadow:0 2px 0 #fff,0 0 12px #fff}
#chestshow.on .name{opacity:1}
#chestshow .box{position:relative;width:150px;height:96px;margin:4px 0 18px;perspective:420px}
#chestshow .light{position:absolute;left:10%;right:10%;bottom:60%;height:220%;background:linear-gradient(to top,var(--glow),rgba(255,255,255,0));opacity:0;transition:opacity .5s ease .35s;border-radius:50% 50% 0 0;filter:blur(6px)}
#chestshow.on .light{opacity:.9}
#chestshow .body{position:absolute;left:0;right:0;bottom:0;height:62%;border-radius:10px 10px 14px 14px;background:var(--wood);box-shadow:inset 0 -10px 0 rgba(0,0,0,.12)}
#chestshow .body::before,#chestshow .body::after,#chestshow .lid::before,#chestshow .lid::after{content:'';position:absolute;top:0;bottom:0;width:13%;background:var(--band)}
#chestshow .body::before,#chestshow .lid::before{left:17%}#chestshow .body::after,#chestshow .lid::after{right:17%}
#chestshow .lock{position:absolute;left:50%;top:-14%;width:22px;height:28px;margin-left:-11px;border-radius:6px;background:#FFE08A;border:3px solid var(--band);z-index:2}
#chestshow .lid{position:absolute;left:-4%;right:-4%;bottom:58%;height:40%;border-radius:40px 40px 6px 6px;background:var(--lid);transform-origin:50% 100%;
  transition:transform .6s cubic-bezier(.3,1.4,.5,1) .2s;box-shadow:inset 0 -6px 0 rgba(0,0,0,.12)}
#chestshow.on .lid{transform:translate(-10px,-58px) rotate(-16deg)}
#chestshow .box.bounce{animation:cs-bounce .5s ease-out .1s both}
@keyframes cs-bounce{0%{transform:scale(1,1)}35%{transform:scale(1.12,.86)}65%{transform:scale(.94,1.08)}100%{transform:scale(1,1)}}
@keyframes cs-turn{to{transform:translate(-50%,50%) rotate(360deg)}}
#chestshow.light-mode .rays{display:none}#chestshow.light-mode .box{animation:none}
.cs-gem{position:absolute;z-index:8;width:22px;height:22px;border-radius:5px;transform:rotate(45deg);pointer-events:none;box-shadow:inset -4px -4px 0 rgba(0,0,0,.15),0 0 10px rgba(255,255,255,.8);
  transition:left .75s cubic-bezier(.5,0,.75,0),top .75s cubic-bezier(.2,.6,.3,1),opacity .3s ease}
#counts.cs-tick{animation:cs-tick .45s ease-out}
@keyframes cs-tick{50%{transform:scale(1.12)}}
#chestday{position:absolute;z-index:3;right:24px;top:96px;display:flex;align-items:center;gap:10px;padding:10px 18px 10px 12px;border-radius:999px;
  background:rgba(255,255,255,.94);box-shadow:0 6px 18px rgba(20,24,50,.16);font:700 20px/1 Figtree,system-ui,sans-serif;color:#1F2440;pointer-events:none}
#chestday b{font:600 28px/1 Fredoka,Figtree,system-ui,sans-serif;color:#7A4A00}#chestday i{font-style:normal;font-size:28px}
#chestday.up{animation:cs-tick .5s ease-out}
@media (prefers-reduced-motion:reduce){#chestshow .rays{display:none}#chestshow .box{animation:none!important}.cs-gem{transition-duration:.3s}}
@media (max-width:760px){#chestday{font-size:16px;top:80px;right:auto;left:12px;padding:8px 14px 8px 10px}#chestday b{font-size:22px}}
`;

/** Where the reveal may go: centred, from near the top of the stage down to just above the car. */
export function revealBox(stage: { width: number; height: number }, car: { top: number } | null) {
  const top = Math.round(stage.height * 0.07), bottom = car ? Math.min(stage.height * 0.62, car.top - 20) : stage.height * 0.55;
  const height = Math.max(200, Math.round(bottom - top)), width = Math.round(Math.min(560, stage.width * 0.9));
  return { top, height, width };
}

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));

/** Shows the reveal; resolves after REVEAL_MS (the game can start then) and fades itself away. */
export async function reveal(stage: HTMLElement, car: HTMLElement | null, o: { rarity: Rarity; name: string; art: string; light: boolean }): Promise<HTMLElement> {
  document.getElementById('chestshow')?.remove();
  const T = TINT[o.rarity], s = stage.getBoundingClientRect(), c = car && car.offsetWidth ? car.getBoundingClientRect() : null;
  const b = revealBox(s, c ? { top: c.top - s.top } : null);
  const el = document.createElement('div'); el.id = 'chestshow'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.className = o.light ? 'light-mode' : '';
  el.style.cssText = `top:${b.top}px;height:${b.height}px;width:${b.width}px;--glow:${T.glow};--wood:${T.wood};--lid:${T.lid};--band:${T.band};--chip:${T.chip}`;
  el.innerHTML = '<div class="pane"></div><div class="rays"></div><span class="chip"></span><div class="item"></div><div class="name"></div>'
    + '<div class="box bounce"><div class="light"></div><div class="body"><i class="lock"></i></div><div class="lid"></div></div>';
  (el.querySelector('.chip') as HTMLElement).textContent = T.label;
  (el.querySelector('.item') as HTMLElement).textContent = o.art;
  (el.querySelector('.name') as HTMLElement).textContent = o.name;
  stage.appendChild(el);
  void el.offsetWidth;   // start the transitions from their first state
  el.classList.add('on');
  await wait(REVEAL_MS);
  el.classList.remove('on');
  setTimeout(() => el.remove(), 400);
  return el;
}

/** The gems fly from a point (the car) to the stars counter, which ticks up from `from` to `to` as they land. */
export async function flyGems(stage: HTMLElement, at: { x: number; y: number }, counter: HTMLElement | null, from: number, to: number, light: boolean): Promise<void> {
  const target = counter?.getBoundingClientRect(), s = stage.getBoundingClientRect();
  const n = Math.max(1, Math.min(light ? 3 : 10, to - from || 3)), colours = ['#FF5C7A', '#4DA3FF', '#3DDC97', '#B07CFF', '#FFD43B'];
  const els: HTMLElement[] = [];
  for (let i = 0; i < n; i++) {
    const g = document.createElement('i'); g.className = 'cs-gem'; g.style.background = colours[i % colours.length];
    g.style.left = (at.x + (i % 3 - 1) * 26) + 'px'; g.style.top = (at.y - 20 - (i % 2) * 18) + 'px';
    stage.appendChild(g); els.push(g);
  }
  void stage.offsetWidth;
  const tx = target ? target.left - s.left + target.width / 2 - 11 : s.width - 60, ty = target ? target.top - s.top + target.height / 2 - 11 : 30;
  for (let i = 0; i < n; i++) {
    setTimeout(() => { els[i].style.left = tx + 'px'; els[i].style.top = ty + 'px'; }, i * 70);
    setTimeout(() => {
      els[i].style.opacity = '0'; setTimeout(() => els[i].remove(), 320);
      if (counter && to > from) counter.textContent = String(Math.round(from + (to - from) * (i + 1) / n));
      const pill = counter?.closest('#counts'); if (pill) { pill.classList.remove('cs-tick'); void (pill as HTMLElement).offsetWidth; pill.classList.add('cs-tick'); }
    }, i * 70 + 760);
  }
  await wait(n * 70 + 1100);
  if (counter && to > from) counter.textContent = String(to);
}

/** "Chests found today": a pill under the counters, so spotting them feels like progress. */
export function dayPill(stage: HTMLElement) {
  let el: HTMLElement | null = null;
  return {
    show(n: number, bump = false) {
      if (!el) { el = document.createElement('div'); el.id = 'chestday'; el.setAttribute('aria-live', 'polite'); el.innerHTML = '<i aria-hidden="true">🧰</i><b></b><span></span>'; stage.appendChild(el); }
      (el.querySelector('b') as HTMLElement).textContent = String(n);
      (el.querySelector('span') as HTMLElement).textContent = n === 1 ? 'chest found today' : 'chests found today';
      if (bump) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
    },
    hide() { el?.remove(); el = null; },
  };
}
