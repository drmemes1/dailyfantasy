import type {Scene} from '../surprises/crossings';

const key='groo:homecoming';
export const badges:Scene[]=['bridge','tunnel','skyline'];
const labels=['Bridge builders','Tunnel echoes','Skyline scouts'];
const art=[
  '<circle cx="74" cy="29" r="15" fill="#ffdb89"/><path fill="#498894" d="M0 68h100v32H0z"/><path stroke="#efffff" stroke-width="3" d="M13 78h27m12 7h26"/><path fill="none" stroke="#753f41" stroke-width="3" d="M0 54Q12 50 26 22Q50 73 74 22Q87 50 100 54M38 40v20m12-12v12m12-20v20"/><path stroke="#b35441" stroke-width="9" d="M26 19v54m48-54v54"/><path stroke="#343b59" stroke-width="6" d="M0 60h100"/>',
  '<path fill="#495273" d="M0 90V58a50 50 0 0 1 100 0v32"/><path fill="#20273f" d="M12 91V59a38 38 0 0 1 76 0v32"/><path fill="#ffbf68" d="M34 65a16 16 0 0 1 32 0"/><path fill="#8188a0" d="M38 63h24l46 37H-8z"/><path stroke="#fff1c7" stroke-width="4" d="M50 68v6m0 6v12M24 49l4-8m48 8-4-8M44 30h12"/>',
  '<circle cx="30" cy="38" r="17" fill="#ffca7b"/><path fill="#535478" d="M0 80V51h30v15h9V29h7V17h5V7h2v10h5v12h7v29h7V42h18v23h10v35H0z"/><path stroke="#ffe7aa" stroke-width="4" stroke-dasharray="5 6" d="M47 37v42m9-42v40M15 58v22m65-30v30"/><path fill="#448790" d="M0 82h100v18H0z"/>'
];
export function emblem(k:Scene){
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100%" height="100%" style="border-radius:50%"><path fill="#a7deda" d="M0 0h100v100H0z"/>'+art[badges.indexOf(k)]+'</svg>';
}
export type Recap={stars:number;games:number;questions:number;cards:number;earned:Scene[]};
export function packRide(r:Recap){
  try{
    sessionStorage.removeItem(key);
    if(r.stars+r.games+r.questions+r.cards+r.earned.length)sessionStorage.setItem(key,JSON.stringify(r));
  }catch{/* Home still works in private browsing. */}
}
export function unpackRide():Recap|null{
  try{
    const r=JSON.parse(sessionStorage.getItem(key)||'null');
    if(!r||!Array.isArray(r.earned))return null;
    const {stars,games,questions,cards}=r;
    if(![stars,games,questions,cards].every(n=>Number.isInteger(n)&&n>=0&&n<=99999))return null;
    return {stars,games,questions,cards,earned:badges.filter(k=>r.earned.includes(k))};
  }catch{return null;}
}
export function clearRide(){try{sessionStorage.removeItem(key);}catch{}}
export function postcard(r:Recap){
  const prompt=r.earned.length===3?'Can you tell the story of our ride using all three stamps?':
    r.earned.includes('tunnel')?'If your echo could talk back, what would it say?':
    r.earned.includes('bridge')?'Where would you build a bridge for Groo?':
    r.earned.includes('skyline')?'What would you put on top of the tallest building?':
    r.cards?'Which discovery would you show Groo’s captain?':'What made us laugh the most today?';
  const values=[r.games,r.questions,r.stars,r.cards];
  const titles=['Game','Question','Star','New card'];
  const pins=r.earned.map((k,i)=>{
    const x=400+(i-(r.earned.length-1)/2)*222;
    return `<g transform="translate(${x} 364)"><circle r="44" fill="#fff9ed"/><svg x="-39" y="-39" width="78" height="78" viewBox="0 0 100 100"><g clip-path="url(#coin)"><path fill="#a7deda" d="M0 0h100v100H0z"/>${art[badges.indexOf(k)]}</g></svg><text y="72" font-size="21">${labels[badges.indexOf(k)]}</text></g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 630" width="800" height="630" text-anchor="middle" font-family="Figtree, sans-serif" font-weight="700" fill="#242e4b">
  <defs><clipPath id="coin"><circle cx="50" cy="50" r="50"/></clipPath></defs>
  <path fill="#fff8ea" d="M0 0h800v630H0z"/>
  <path fill="#bde4df" d="M16 16h768v378H16z"/>
  <circle cx="629" cy="234" r="88" fill="#ffe2a0"/>
  <text x="400" y="66" font-size="20" letter-spacing="5">GROO  /  EARTH CREW</text>
  <text x="400" y="128" font-size="49">Look what we did together.</text>
  <path fill="#769eab" d="M16 309V240h50v-43h33v58h18v-31h35v58h150v-42h71v24h46v-36h37v38h192v-73h10v-23h6v23h10v64h32v-52h45v54h33v66H16z"/>
  <path fill="#396e7a" d="M16 298h768v96H16z"/>
  <path fill="none" stroke="#93483a" stroke-width="6" d="M16 270Q134 252 204 164Q400 348 596 164Q682 258 784 270"/>
  <path stroke="#a05747" stroke-width="3" d="M270 216v60m65-27v27m65-20v20m65-27v27m65-60v60"/>
  <path stroke="#b85a42" stroke-width="22" d="M204 162v158m392-158v158"/>
  <path stroke="#242e4b" stroke-width="12" d="M16 279h768"/>
  <path fill="#242e4b" d="M16 354Q160 313 400 346T784 338V456H16z"/>
  <g fill="#fff9ed">${pins.join('')||'<text x="400" y="411" font-size="27">My favorite part of Earth? You lot. — Groo</text>'}</g>
  ${values.map((n,i)=>`<g transform="translate(${118+i*188} 526)"><text font-size="50">${n}</text><text y="34" font-size="22">${titles[i]}${n===1?'':'s'}</text></g>`).join('')}
  <text x="400" y="606" font-size="20" fill="#396e7a">${prompt}</text></svg>`;
}
