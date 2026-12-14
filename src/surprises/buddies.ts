// Shared passenger quest. Only totals and the selected buddy live in this tab.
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
let finds=0, selected=-1;
const unlocked=()=>Math.floor(finds/3);
export const buddies=()=>({friends:friends.slice(0,unlocked()),selected,egg,progress:finds%3,complete:unlocked()===friends.length});
export function equipBuddy(index:number){
  if(!Number.isInteger(index)||index<0||index>=unlocked()) return;
  selected=index;
  drawBuddy(document.getElementById('game'));
}
export function drawBuddy(stage:HTMLElement|null){
  const row=stage?.querySelector('#next .row');
  if(!row) return;
  const el=row.querySelector('.buddy')??document.createElement('span');
  el.className='buddy';
  const friend=friends[selected];
  const title=friend?.name??'Hatch a buddy';
  el.innerHTML='<img alt=""><b></b>';
  el.querySelector('img')!.src=friend?.src??egg;
  el.querySelector('b')!.textContent=unlocked()===friends.length?title:finds%3+'/3';
  el.setAttribute('aria-label',title+(unlocked()===friends.length?'':', '+(3-finds%3)+' more finds to hatch'));
  row.prepend(el);
}
export function advance(stage:HTMLElement){
  if(unlocked()===friends.length)return;
  finds++;
  if(finds%3===0)selected=unlocked()-1;
  drawBuddy(stage);
  if(finds%3===0)return friends[selected];
}
export function celebrate(stage:HTMLElement,friend:typeof friends[number]){
  stage.querySelector('.hatch')?.remove();
  const card=document.createElement('div');
  card.className='trip-stamp hatch';
  card.setAttribute('role','status');
  card.innerHTML='<div class="medal"><img alt=""><i>✦</i><i>✦</i><i>✦</i></div><div class="ribbon">Buddy hatched!</div><strong></strong>';
  card.querySelector('img')!.src=friend.src;
  card.querySelector('strong')!.textContent=friend.name+' joined the ride!';
  stage.append(card);
  setTimeout(()=>card.remove(),3500);
}
