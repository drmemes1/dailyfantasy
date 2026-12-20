import type {Scene} from './crossings';

// Static scenery at the wheel. Only the parked view moves.
export const windowStyle=`
#game #beat[data-view] .art{overflow:hidden;border-radius:18px;width:clamp(112px,21vw,214px);height:auto;aspect-ratio:3/2;flex:0 0 auto}
#beat[data-view] .art svg{width:100%;height:100%;display:block}
#beat[data-view] .txt{font-size:clamp(22px,2.4vw,32px)}
@media(max-width:620px),(max-height:475px){#game #beat[data-view] .art{width:74px;height:74px;aspect-ratio:1}}
@media(prefers-reduced-motion:no-preference){
  #game.parked #beat[data-view].on .drift{animation:groo-drift 4s ease-out both}
  @keyframes groo-drift{from{transform:translate(-26px,5px)}to{transform:translate(18px,0)}}
}`;

function city(){
  return Array.from({length:17},(_,i)=>{
    const x=i*23-9,y=62+(i*43)%85;
    return `<g transform="translate(${x} ${y})"><path fill="${i%2?'#475474':'#5e6486'}" d="M0 161V0h26v161"/>
      <path fill="#303e61" d="M16 0h10v161H16z"/>
      <path stroke="#ffdf9e" stroke-width="4" stroke-dasharray="5 9" d="M6 8v83m6-68v54"/></g>`;
  }).join('');
}
const boat=`<g class="drift"><path fill="#faf3df" d="M138 187h57l-9 9h-38zM152 175h25v13h-25z"/><path fill="#323855" d="M155 178h19v5h-19z"/><path stroke="#ffac55" stroke-width="4" d="M161 171h10"/></g>`;
const harbor=`<path fill="#226579" d="M0 164h360v76H0z"/><path stroke="#80c9bd" stroke-width="4" stroke-linecap="round" d="M12 191h36m62 12h46m37-27h42m-47 42h40m55-26h87M19 219h55"/>`;
const bridge=`<path fill="none" stroke="#673f4a" stroke-width="6" d="M-8 119Q52 97 88 37Q181 191 272 37Q315 107 397 129"/>
  <path stroke="#724956" stroke-width="3" d="M25 102v38m30-64v64m63-62v62m31-36v36m31-24v24m31-36v36m32-62v62m59-64v64m32-36v36"/>
  ${[78,262].map(x=>`<g transform="translate(${x} 27)"><path fill="#a7473d" d="M-6 0h32v147H-6z"/><path fill="#f28255" d="M-6 0h10v147H-6zM0 3h26v5H0z"/><path stroke="#4a3847" stroke-width="6" d="M14 18v38m0 13v35"/><path fill="#2c3c59" d="M-11 139h43v17h-43z"/></g>`).join('')}
  <path fill="#243553" d="M0 136h360v17H0z"/><path stroke="#ffda8f" stroke-width="4" d="M0 135h360"/>`;
const tunnel=`<path fill="#253053" d="M0 0h360v240H0z"/>
  ${[166,125,93,66,43].map((r,i)=>`<path fill="none" stroke="${i%2?'#556282':'#3f4b6e'}" stroke-width="${r*.16}" d="M${180-r} 213V164a${r} ${r} 0 1 1 ${2*r} 0v50"/>`).join('')}
  <path fill="#ffbc78" d="M148 167a32 32 0 0 1 64 0z"/><path fill="#475579" d="M148 165h64l155 75H-7z"/>
  <path stroke="#ffdf98" stroke-width="6" stroke-linecap="round" d="M43 90l11-17m32 39 6-9m225-13-11-17m-32 39-6-9M180 180v8m0 19v24"/>
  <g class="drift" fill="#131d39"><path d="M97 30q25 2 41 17l3-12 9 10 11-9 1 14q25-8 42-3-18 5-22 23-17-8-36 11-8-21-32-22-1-17-17-29"/>
  <path stroke="#ffe59f" stroke-width="5" d="M145 54h4m6 1h4"/>
  <path stroke="#83ddd6" fill="none" stroke-width="4" d="M178 78q6 15-7 23m22-27q10 25-11 40"/></g>`;

export function windowArt(kind:Scene){
  const night=kind==='skyline';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    ${kind==='tunnel'?tunnel:`<path fill="${night?'#424773':'#99d4d7'}" d="M0 0h360v240H0z"/>
    <circle fill="${night?'#fff3c2':'#ffe3a1'}" cx="230" cy="65" r="${night?35:52}"/>
    <path fill="${night?'#8a86a9':'#d7efdd'}" d="M0 85h360v85H0z"/>
    ${city()}${harbor}${night?'<path fill="#182d50" d="M112 169V66h10V48h8V31h5V18h4v13h6v17h7v18h10v103z"/><path stroke="#ffd887" stroke-width="7" stroke-dasharray="7 6" d="M128 72v83m14-83v83"/>':bridge}${boat}`}</svg>`;
}
