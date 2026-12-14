import type {Saved, SavedValue} from '../engine/saved';
import type {Wallet} from '../engine/economy';
const art = (fill:string, shade:string, details:string, egg=false) =>
  'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120">
  <defs><radialGradient id="fur" cx=".34" cy=".18" r=".87"><stop stop-color="${fill}"/><stop offset=".64" stop-color="${shade}"/><stop offset="1" stop-color="#462d71"/></radialGradient></defs>
  <ellipse cx="60" cy="108" rx="39" ry="6" fill="#342457" opacity=".18"/>
  <g stroke="#31244f" stroke-linejoin="round" stroke-width="3" fill="url(#fur)">${details}
  ${egg ? '' : `<path d="M12 65Q14 24 60 24T108 65Q114 105 60 105T12 65Z"/>
  <path fill="#fff3d4" stroke="none" d="M24 68Q26 45 60 56Q94 45 96 68Q99 94 60 96T24 68"/>
  <path d="M53 74q7 9 14 0" stroke-linecap="round" fill="none"/>
  ${[39,81].map(x=>`<ellipse cx="${x}" cy="66" rx="6" ry="8" fill="#26203d"/><circle cx="${x-2}" cy="63" r="3" fill="white" stroke="none"/>
  <ellipse cx="${x<60?31:89}" cy="78" rx="6" ry="3.5" fill="#ff947a" stroke="none"/>
  <ellipse cx="${x}" cy="100" rx="11" ry="8"/>`).join('')}`}
  </g><path fill="#fffad4" d="M60 29l3 8 7 3-7 3-3 8-3-8-7-3 7-3z"/></svg>`);
const egg = art('#ccffff','#8872fa',`<path d="M18 69C18 45 40 9 60 9s42 36 42 60a42 39 0 0 1-84 0Z"/>
<path d="M20 62l20 10 20-13 20 13 20-10" fill="none" stroke="#ffdc69" stroke-width="9"/>
<path d="M35 45q4-10 10-14" stroke="#fff" stroke-width="7" stroke-linecap="round"/>
<circle cx="55" cy="90" r="7" fill="#c3acff" stroke="none"/>`,true);
const friends = [
  {name:'Sprig',src:art('#d4ff8c','#24bd94','<path d="M56 36Q13 37 26 6Q54 7 56 36ZM56 36Q63 0 93 7Q96 34 56 36Z"/>')},
  {name:'Pip',src:art('#ffe590','#ff8838','<path d="M20 56Q-2 -18 47 28L75 28Q124 -18 100 56"/><path fill="#ff9a90" d="M26 35l-3-16 15 11M94 35l3-16-15 11"/>')},
  {name:'Nimbus',src:art('#d0f7ff','#9086ff','<path d="M22 66Q-12 56 10 37Q-3 12 29 21Q51 6 45 37M98 66Q132 56 110 37Q123 12 91 21Q69 6 75 37"/><path fill="#ffcd58" d="M45 28L38 6l15 10 8-14 8 14L84 6l-8 22Z"/>')},
];
const gifts = [3, 5, 8];
const wraps = ['Fern rally','Ember dash','Midnight sky'];
const eggs = [['#ceffd2','#32ae83'],['#ffe59e','#f07b38'],['#cdeaff','#8372fa']];
const accessories:Record<string,string> = {
  scarf:'<path fill="#eb5151" d="M23 85Q50 99 94 85L89 98Q59 108 29 98L15 112L10 101Z"/><path d="M26 89Q55 102 91 89" stroke="#ffcb65" fill="none"/>',
  specs:'<g stroke="#352446" fill="#264870" fill-opacity=".8"><rect x="21" y="54" width="35" height="23" rx="10"/><rect x="64" y="54" width="35" height="23" rx="10"/><path d="M56 60H64M27 64L32 59M70 64L75 59" stroke="#ffd15f"/></g>',
  pilot:'<path fill="#763444" d="M12 62Q17 13 60 18Q104 17 107 62L92 53Q59 37 25 53Z"/><g fill="#84e3ef" stroke="#ffdb73" stroke-width="5"><circle cx="40" cy="36" r="14"/><circle cx="80" cy="36" r="14"/><path d="M54 36H66"/></g>'
};
function dressed(src:string,id:string) {
  const detail=accessories[id];
  return detail ? src.replace('%3C%2Fsvg%3E',encodeURIComponent('<g stroke="#31244f" stroke-width="3">'+detail+'</g></svg>')) : src;
}
const nextEgg=(index:number,step:number)=>{
  const [light,dark]=eggs[index]??eggs[2];
  return egg.replace(encodeURIComponent('#ccffff'),encodeURIComponent(light))
    .replace(encodeURIComponent('#8872fa'),encodeURIComponent(dark))
    .replace('%3C%2Fsvg%3E',encodeURIComponent((step?'<path d="M57 10L46 26L57 33L48 46'+(step===2?'L63 55L54 70L69 78L60 94':'')+'" fill="none" stroke="#36234e" stroke-width="5" stroke-linejoin="round"/>':'')+'</svg>'));
};
type Progress=SavedValue<'buddies'>;
const engine=()=> (globalThis as {Groo?:{engine:{saved:Saved;wallet:Wallet}}}).Groo?.engine;
const cap=(n:number,max:number)=>Number.isInteger(n)?Math.max(0,Math.min(max,n)):0;
export function normalize(p:Progress):Progress{
  const finds=cap(p.finds,9), count=Math.floor(finds/3);
  return {finds,selected:count?cap(p.selected,count-1):-1,
    bonds:friends.map((_,i)=>i<count?cap(p.bonds[i],3):0),
    gear:friends.map((_,i)=>i<count&&Object.prototype.hasOwnProperty.call(accessories,p.gear[i])?p.gear[i]:'')};
}
export function progressAfterFind(old:Progress) {
  const p=normalize(old);
  if(p.selected>=0) p.bonds[p.selected]=Math.min(3,p.bonds[p.selected]+1);
  if(p.finds<9 && ++p.finds%3===0)p.selected=p.finds/3-1;
  return p;
}
let local:Progress={finds:0,selected:-1,bonds:[],gear:[]};
const read=()=>normalize(engine()?.saved.get('buddies')??local);
function save(p:Progress){
  const e=engine();
  if(e)return e.saved.set('buddies',p);
  local=p;return true;
}
export function buddies(){
  const p=read(), count=Math.floor(p.finds/3);
  return {
    friends:friends.slice(0,count).map((f,i)=>({...f,src:dressed(f.src,p.gear[i]),bond:p.bonds[i],wrap:wraps[i],gear:p.gear[i]})),
    selected:p.selected,egg:nextEgg(count,p.finds%3),progress:p.finds%3,complete:count===3,
    next:friends[count]?.name,gift:gifts[count]??0
  };
}
export function previewGear(index:number,id:string){
  return friends[index] && Object.prototype.hasOwnProperty.call(accessories,id)?dressed(friends[index].src,id):friends[index]?.src;
}
export function equipGear(index:number,id:string){
  const p=read();
  if(!Number.isInteger(index)||index<0||index>=Math.floor(p.finds/3))return false;
  if(id&&(!Object.prototype.hasOwnProperty.call(accessories,id)||!engine()?.wallet.bought().includes('prize:'+id)))return false;
  p.gear[index]=id;
  if(!save(p))return false;
  drawBuddy(document.getElementById('game'));
  return true;
}
export function equipBuddy(index:number){
  const p=read();
  if(!Number.isInteger(index)||index<0||index>=Math.floor(p.finds/3))return;
  save({...p,selected:index});
  drawBuddy(document.getElementById('game'));
}
export function drawBuddy(stage:HTMLElement|null){
  const row=stage?.querySelector('#next .row');
  if(!row) return;
  const el=row.querySelector('.buddy')??document.createElement('span');
  el.className='buddy';
  const b=buddies(),friend=b.friends[b.selected];
  const title=friend?.name??'Hatch a buddy';
  el.innerHTML='<img alt=""><b></b>';
  el.querySelector('img')!.src=friend?.src??b.egg;
  el.querySelector('b')!.textContent=b.complete?title:b.progress+'/3';
  el.setAttribute('aria-label',title+(b.complete?'':', '+(3-b.progress)+' more finds to hatch'));
  row.prepend(el);
}
export function advance(stage:HTMLElement){
  const before=read(),p=progressAfterFind(before);
  if(p.finds===before.finds && p.bonds[p.selected]===before.bonds[p.selected])return;
  if(!save(p))return;
  drawBuddy(stage);
  if(before.finds!==p.finds && p.finds%3===0){
    const i=p.selected;
    const bonus=engine()?.wallet.apply({rewardKey:'buddy:hatch:'+i,amount:gifts[i],reason:'mission',ref:'buddy:'+i});
    return {...friends[i],gift:bonus?.ok?gifts[i]:0};
  }
}
export function celebrate(stage:HTMLElement,friend:typeof friends[number] & {gift?:number}){
  stage.querySelector('.hatch')?.remove();
  const card=document.createElement('div');
  card.className='trip-stamp hatch';
  card.setAttribute('role','status');
  card.innerHTML='<div class="medal"><img alt=""><i>✦</i><i>✦</i><i>✦</i></div><div class="ribbon">Buddy hatched!</div><strong></strong>';
  card.querySelector('img')!.src=friend.src;
  card.querySelector('strong')!.textContent=friend.name+' joined the ride!';
  if(friend.gift)card.querySelector('.ribbon')!.textContent='Hatched · +'+friend.gift+' stars';
  stage.append(card);
  setTimeout(()=>card.remove(),3500);
}
