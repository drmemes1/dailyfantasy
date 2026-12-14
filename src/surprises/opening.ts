// Keep the road and car visible during the two-second reveal.
import { chestArt, prizeArt } from './reveal-art';
import type { Rarity } from './treasures';

export const REVEAL_MS = 2000;
const TINT: Record<Rarity, { wood: string; lid: string; band: string; glow: string; chip: string; label: string }> = {
  common: { wood: '#A0612B', lid: '#BC7A3E', band: '#5B3A1E', glow: '#FFE2A8', chip: '#7A4A00', label: 'Treasure chest' },
  rare: { wood: '#8E5B2E', lid: '#A56C38', band: '#1F5FD0', glow: '#9FD0FF', chip: '#1F5FD0', label: 'Rare chest' },
  golden: { wood: '#E7B030', lid: '#F7D15C', band: '#B07A12', glow: '#FFE680', chip: '#7A5600', label: 'Golden chest' },
};
export const CSS = `
#chestshow{position:absolute;left:clamp(10px,2vw,24px);z-index:7;pointer-events:none;box-sizing:border-box;
  border-radius:26px;border:3px solid var(--glow);box-shadow:0 6px 16px #24113825;background:#fffaf0;color:#27233f;
  display:grid;grid-template-rows:14% 58% 28%;justify-items:center;align-items:center;padding:10px;
  text-align:center;font-family:Fredoka,Figtree,system-ui,sans-serif;opacity:0;transition:opacity .35s ease}
#chestshow.on{opacity:1}
#chestshow .chip{font:800 clamp(12px,1.4vw,17px)/1.1 Figtree,system-ui,sans-serif;color:var(--chip)}
#chestshow .name{font-weight:600;font-size:clamp(18px,2.6vw,32px);line-height:1.04;text-wrap:balance;overflow-wrap:anywhere}
#chestshow .scene{position:relative;width:100%;height:100%}
#chestshow svg{position:absolute;width:100%;left:0;bottom:0;height:49%}
#chestshow .lid{transform-origin:10px 58px;transition:transform .55s ease-out .14s}
#chestshow.on .lid{transform:rotate(-21deg)}
#chestshow .item svg{height:57%;bottom:45%;transform:translateY(60%) scale(.35);opacity:0;
  transition:transform .65s cubic-bezier(.2,1.3,.4,1) .35s,opacity .4s ease .35s}
#chestshow.on .item svg{opacity:1;transform:none}
#chestshow .spark{position:absolute;top:23%;left:12%;width:10%;aspect-ratio:1;background:#ffb730;
  clip-path:polygon(50% 0,64% 36%,100% 50%,64% 64%,50% 100%,36% 64%,0 50%,36% 36%);opacity:0;transition:opacity .5s ease .55s}
#chestshow .spark:last-child{left:77%;top:9%;width:14%}
#chestshow.on .spark{opacity:1}
#chestshow.light-mode .spark{display:none}
#chestshow.light-mode .item svg{transform:none}
#chestshow.compact{grid-template-columns:38% 62%;grid-template-rows:35% 65%;border-radius:18px;padding:5px}
#chestshow.compact .scene{grid-column:1;grid-row:1/3}
#chestshow.compact .name{font-size:clamp(15px,2vw,21px)}
@media(prefers-color-scheme:dark){
  #chestshow,#chestday{background:#20253e!important;color:#fff8ed!important}
  #chestshow .chip,#chestday b{color:var(--glow,#ffe1a4)!important}
}
.cs-gem{position:absolute;z-index:8;width:22px;height:22px;pointer-events:none;
  clip-path:polygon(50% 0,65% 32%,100% 38%,75% 63%,81% 100%,50% 83%,19% 100%,25% 63%,0 38%,35% 32%);
  transition:left .75s cubic-bezier(.5,0,.75,0),top .75s cubic-bezier(.2,.6,.3,1),opacity .3s ease}
#counts.cs-tick{animation:cs-tick .45s ease-out}
@keyframes cs-tick{50%{transform:scale(1.12)}}
#chestday{position:absolute;z-index:3;right:24px;top:96px;display:flex;align-items:center;gap:10px;padding:10px 18px 10px 12px;border-radius:999px;
  background:rgba(255,255,255,.94);box-shadow:0 6px 18px rgba(20,24,50,.16);font:700 20px/1 Figtree,system-ui,sans-serif;color:#1F2440;pointer-events:none}
#chestday b{font:600 28px/1 Fredoka,Figtree,system-ui,sans-serif;color:#7A4A00}#chestday i{display:flex;width:32px;--band:#613b23;--lid:#de9245;--wood:#ad6428}
#chestday.up{animation:cs-tick .5s ease-out}
@media (max-height:539px){#chestday{font-size:14px;top:86px;right:12px;padding:6px 12px;gap:6px}#chestday b{font-size:20px}}
@media (prefers-reduced-motion:reduce){#chestshow .spark,.cs-gem{display:none}#chestshow .item svg,#chestshow .lid{transform:none!important}#counts.cs-tick,#chestday.up{animation:none}}
@media (max-width:760px) and (min-height:540px){#chestday{font-size:16px;top:80px;right:auto;left:12px;padding:8px 14px 8px 10px}#chestday b{font-size:22px}}
`;

/** Where the reveal may go: below the left HUD down to just above the car. */
export function revealBox(stage: { width: number; height: number }, car: { top: number } | null) {
  const top = stage.height < 540 ? 96 : stage.width <= 760 ? 136 : 120;
  const width = Math.min(288, Math.round(stage.width * 0.42));
  const height = Math.max(0, Math.floor(Math.min(width * 1.28, (car?.top ?? stage.height * 0.66) - 20 - top)));
  return { top, height, width };
}

const wait = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));

/** Shows the reveal; resolves after REVEAL_MS (the game can start then) and fades itself away. */
export async function reveal(stage: HTMLElement, car: HTMLElement | null, o: { rarity: Rarity; name: string; game?: string; light: boolean }): Promise<HTMLElement> {
  document.getElementById('chestshow')?.remove();
  const T = TINT[o.rarity], s = stage.getBoundingClientRect(), c = car && car.offsetWidth ? car.getBoundingClientRect() : null;
  const b = revealBox(s, c ? { top: c.top - s.top } : null);
  const el = document.createElement('div'); el.id = 'chestshow'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
  el.className = o.light ? 'light-mode' : '';
  el.style.cssText = `top:${b.top}px;height:${b.height}px;width:${b.width}px;--glow:${T.glow};--wood:${T.wood};--lid:${T.lid};--band:${T.band};--chip:${T.chip}`;
  if (b.height < 70) el.style.visibility = 'hidden';
  if (b.height < 180) el.classList.add('compact');
  el.innerHTML = '<span class="chip"></span><div class="scene">' + chestArt +
    '<div class="item">' + prizeArt(o.game) + '</div><i class="spark"></i><i class="spark"></i></div><div class="name"></div>';
  (el.querySelector('.chip') as HTMLElement).textContent = T.label;
  (el.querySelector('.name') as HTMLElement).textContent = o.name;
  stage.appendChild(el);
  void el.offsetWidth;   // start the transitions from their first state
  el.classList.add('on');
  await wait(REVEAL_MS);
  el.classList.remove('on');
  setTimeout(() => el.remove(), 400);
  return el;
}

/** Stars fly from the reveal to the stars counter, which ticks up from `from` to `to` as they land. */
export async function flyGems(stage: HTMLElement, at: { x: number; y: number }, counter: HTMLElement | null, from: number, to: number, light: boolean): Promise<void> {
  const target = counter?.getBoundingClientRect(), s = stage.getBoundingClientRect();
  const n = Math.max(1, Math.min(light ? 3 : 10, to - from || 3)), colours = ['#ffac18', '#ffd43b', '#ffbc40'];
  const card = stage.querySelector('#chestshow')?.getBoundingClientRect();
  if (card) at = { x: card.right - s.left - 32, y: card.top - s.top + card.height / 2 };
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
      if (!el) { el = document.createElement('div'); el.id = 'chestday'; el.setAttribute('aria-live', 'polite'); el.innerHTML = '<i aria-hidden="true">' + chestArt + '</i><b></b><span></span>'; stage.appendChild(el); }
      (el.querySelector('b') as HTMLElement).textContent = String(n);
      (el.querySelector('span') as HTMLElement).textContent = n === 1 ? 'chest found today' : 'chests found today';
      if (bump) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
    },
    hide() { el?.remove(); el = null; },
  };
}
