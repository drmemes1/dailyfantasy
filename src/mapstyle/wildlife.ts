// Fictional visitors. All artwork is local. No new location requests or saved coordinates.
type Visitor = 'fox' | 'hare' | 'owl' | 'silver';
const eye = (x:number,y:number) => `<ellipse cx="${x}" cy="${y}" rx="2.5" ry="3.4" fill="#20233a"/><circle cx="${x+.8}" cy="${y-1.2}" r=".9" fill="white"/>`;
const meadow = `<ellipse cx="41" cy="68" rx="33" ry="8" fill="#163f42" opacity=".24"/>
<ellipse cx="40" cy="66" rx="29" ry="7" fill="#438458"/>
<path d="M9 66Q2 59 4 54Q11 55 14 63Q13 54 19 52L22 66M56 67Q57 55 63 55L64 62Q69 52 76 54Q74 64 68 67" fill="#276853"/>
<path d="M8 63Q18 59 25 63H60Q73 60 68 66Q41 74 8 63" fill="#88c95d"/>
<g fill="#ffda6c"><circle cx="10" cy="59" r="2.4"/><circle cx="65" cy="62" r="2"/><circle cx="70" cy="58" r="2.3"/></g>`;

export function art(kind: Visitor) {
  const fur = kind === 'silver' ? '#70bacc' : '#ee782c';
  const shade = kind === 'silver' ? '#3e749e' : '#a44228';
  const animal = kind === 'owl' ? `
    <path d="M22 65L25 52H54L60 65Z" fill="#805746"/><ellipse cx="40" cy="52" rx="16" ry="5" fill="#dcac75"/>
    <ellipse cx="40" cy="40" rx="15" ry="16" fill="#443557"/>
    <ellipse cx="40" cy="42" rx="10" ry="12" fill="#dbb792"/>
    <path d="M34 43l3 2 3-2 3 2 3-2M37 48l3 2 3-2" stroke="#a57555" fill="none" stroke-width="2"/>
    <g class="groo-head">
    <path d="M21 13L32 18Q40 15 48 18L59 13L57 27Q63 45 40 43Q17 45 23 27Z" fill="#634b7f"/>
    <g fill="#ffe6ba"><circle cx="32" cy="31" r="9"/><circle cx="48" cy="31" r="9"/></g>
    ${eye(33,31)}${eye(47,31)}<path d="M36 35L40 40L44 35Z" fill="#e59035"/></g>`
  : kind === 'hare' ? `
    <circle cx="57" cy="52" r="7" fill="#fff4dd"/><ellipse cx="41" cy="52" rx="17" ry="13" fill="#96736c"/>
    <ellipse cx="38" cy="54" rx="10" ry="11" fill="#fce9cf"/>
    <g class="groo-head">
    <path d="M25 35Q4 6 17 6Q24 5 31 30M37 30Q39 1 48 3Q57 6 43 33" fill="#be9985"/>
    <path d="M26 30Q11 9 18 10Q22 10 29 30M39 30Q43 5 48 8Q50 13 42 31" fill="#ffccc1"/>
    <ellipse cx="34" cy="37" rx="17" ry="14" fill="#d3b199"/>
    <ellipse cx="33" cy="44" rx="10" ry="6" fill="#fff3de"/>${eye(26,37)}${eye(41,37)}
    <path d="M30 41Q33 39 36 41L33 44Z" fill="#885147"/></g>`
  : `<path d="M39 60Q46 43 56 45Q69 46 72 32Q79 66 47 65" fill="${shade}"/>
    <path d="M44 58Q46 44 57 44L67 42Q69 59 44 58" fill="${fur}"/>
    <path d="M59 44Q70 42 72 31Q76 41 70 51L66 48L63 50Z" fill="#fff1d9"/>
    <ellipse cx="35" cy="51" rx="15" ry="14" fill="${shade}"/>
    <path d="M25 43H45Q43 60 35 64Q27 61 25 43" fill="#fff0d6"/>
    <g class="groo-head">
    <path d="M15 9L30 21H40L55 9L52 31L56 37Q45 48 35 49Q24 48 14 37L18 31Z" fill="${fur}"/>
    <path d="M19 16L26 22L20 27M51 16L44 22L50 27" fill="${shade}"/>
    <path d="M14 37Q25 33 35 43Q45 33 56 37L49 41L50 43L35 50L20 43L21 41Z" fill="#fff1d9"/>
    ${eye(26,33)}${eye(44,33)}<path d="M31 41Q35 39 39 41Q35 49 31 41" fill="#242136"/></g>`;
  return `<svg viewBox="0 0 80 80" width="100%" height="100%" xmlns="http://www.w3.org/2000/svg">${meadow}${animal}</svg>`;
}

// A symbol or any unrecognised overlay (including the route) reserves the space.
const ground = new Set(['meadow','flowers','wood','park','trees-park','trees-landcover','relief','district','garden','land']);
export function clearGround(ids:string[]) { return ids.every(id=>ground.has(id)); }
export function species(night:boolean, roll:number):Visitor {
  return roll < .05 ? 'silver' : roll < .55 ? (night ? 'owl' : 'fox') : 'hare';
}

// A family field guide lasts for this page only. Never keep a route or timestamps.
const seen = new Set<Visitor>();
const names = {fox:'Red fox', hare:'Meadow hare', owl:'Moon owl', silver:'Silver fox'};
export function visitors(){
  return [...seen].map(kind=>({
    name:names[kind],
    note:kind==='silver' ? 'Rare visitor' : kind==='owl' ? 'Night visitor' : 'Trail friend',
    src:'data:image/svg+xml;charset=utf-8,'+encodeURIComponent(art(kind))
  }));
}

export const wildlifeCSS = `
.groo-visitor{position:absolute;top:0;left:0;pointer-events:none;filter:drop-shadow(0 1px 1px #17254266)}
#game.night .groo-visitor{filter:brightness(.92) drop-shadow(0 2px 2px #081522)}
@media(prefers-reduced-motion:no-preference){
 #game.parked .groo-visitor .groo-head{transform-origin:36px 45px;animation:grooLook 6s ease-in-out infinite}
 @keyframes grooLook{0%,55%,85%,100%{transform:rotate(0)}68%{transform:rotate(-9deg)}}
}`;

// One quiet scene at a time. Only inspect tiles after a meaningful move.
// Keep its feet at a fixed point on the map even through heading changes.
export function attachWildlife(map:any, style:{simple:()=>boolean; mode:()=>string}) {
  const container:HTMLElement = map.getContainer();
  let point:any = null, last:any = null, phase = '', cursor = 0;
  const sprite = document.createElement('div');
  sprite.className='groo-visitor';
  sprite.setAttribute('aria-hidden','true');
  sprite.hidden=true;
  container.appendChild(sprite);
  const clear = () => { point=null; sprite.hidden=true; };
  const enabled = () => !style.simple() && !document.hidden && map.getZoom() >= 15 && container.clientWidth > 0;
  const position = () => {
    if (!point) return;
    if (!enabled()) { clear(); return; }
    const {x,y}=map.project(point), w=container.clientWidth,h=container.clientHeight;
    if (x<28 || x>w-28 || y<75 || y>h-24) { clear(); return; }
    sprite.hidden = Math.abs(x-w/2)<75 && Math.abs(y-h*.68)<95;
    sprite.style.transform = `translate(${x}px,${y}px) translate(-50%,-82%)`;
  };
  function vacant(x:number,y:number,r:number) {
    const layers = (box:number[][]) => map.queryRenderedFeatures(box).map((f:any)=>f.layer.id);
    const area:string[] = layers([[x-r,y-r*1.4],[x+r,y+r*.33]]);
    // A path can run behind the ears. Keep the ground at the visitor's feet clear.
    if (!clearGround(area.filter(id=>id!=='path'))) return false;
    return !area.includes('path') || clearGround(layers([[x-r*.45,y-5],[x+r*.45,y+4]]));
  }
  const scan = () => {
    if (!enabled()) { clear(); last=null; return; }
    if (!map.getLayer('minor') || !map.isSourceLoaded('osm')) return;
    const w=container.clientWidth, h=container.clientHeight;
    if (phase && phase.split('/')[0]!==style.mode()) clear();
    const sig = [style.mode(),Math.round(map.getZoom()*2),Math.round(map.getBearing()/30),w,h].join('/');
    if (last && sig===phase) {
      const p=map.project(last);
      if (Math.hypot(p.x-w/2,p.y-h/2)<55) return;
    }
    phase=sig;
    last=map.unproject([w/2,h/2]);
    const radius = w<620 ? 19 : 27;
    if(point){
      const {x,y}=map.project(point);
      if (!sprite.hidden && vacant(x,y,radius)) return;
      clear();
    }
    // Try both verges. Limit feature picking even in dense cities.
    for(let i=0;i<12;i++){
      const k=(cursor+i)%12;
      const x=w*([.30,.70,.16,.84][k%4]), y=h*(.53+.12*((Math.floor(k/4)+1)%3-1));
      if(y<90 || Math.abs(x-w/2)<70 || !vacant(x,y,radius)) continue;
      point=map.unproject([x,y]);
      cursor=(k+5)%12;
      sprite.style.width=sprite.style.height=radius*2+'px';
      const roll = Math.abs(Math.sin(point.lng*8703 + point.lat*5921)*515.71)%1;
      const kind=species(style.mode()==='night',roll);
      sprite.innerHTML=art(kind);
      seen.add(kind);
      position();
      return;
    }
  };
  const refresh=()=>{last=null;clear();};
  const timer=window.setInterval(scan,2400);
  map.on('move',position);
  map.on('style.load',refresh);
  function remove(){
    clearInterval(timer);
    map.off('move',position);
    map.off('style.load',refresh);
    sprite.remove();
  }
  map.once('remove',remove);
  return remove;
}
