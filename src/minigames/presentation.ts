import { notes } from './sfx';
import { sprite } from './field-kit';
import {keepers} from './games/guardians';
import {objects} from './games/passengers';

export const rewards={
  crystal:['Crystal found','crystal','C5 G5','The last piece of the mystery board.'],
  animal:['Wildlife friend','dolphin','G4 B4 E5','Visit the wildlife shelf in the Garage.'],
  fossil:['Spiral fossil','fossil','C4 G4 C5','A spiral points to the final clue.'],
  rare:['Guardian medal','leaf','D4 A4 B4 D5','Collect three for the Guardian stripe.'],
  mystery:['Map clue','compass','E4 B4','Keep the compass for the next chapter.'],
  buddy:['New companion','dinosaur','A4 C5 E5','Choose a travel buddy in the Garage.'],
  vehicle:['Vehicle unlocked','invent','G3 D4 G4','Take it for a spin from the Garage.'],
  expedition:['Expedition complete','trophy','C4 E4 G4 C5','Your family earned a field badge.'],
} as const;
export type Reward=keyof typeof rewards;
const motifs:Record<string,string>={box:'D4 A4',sound:'C5 E5',fact:'E4 B4',teams:'G4 C5 E5',rather:'D5 A4',finish:'F4 A4 C5',bingo:'B4 D5',alien:'E5 D5 G4',mystery:'G3 B3 F4',guardian:'C4 G4 C5',twenty:'C5 G4 D5',invent:'D4 E4 A4'};
export function flourish(ctx:AudioContext|null,key:string){
  const tune=motifs[key]??rewards[key as Reward]?.[2];
  if(ctx&&tune)void notes(ctx,tune,4,176);
}
export function artFor(game:string,step:string){
  if(game==='guardian'){
    const k=keepers[Number(step[0])];
    return k ? step.endsWith('finish')?k.medal:step.endsWith('intro')?k.scene:k.id==='guardian'?'moss':k.id : 'guardian';
  }
  if(game==='box'&&step.endsWith('d'))return objects[Number(step[0])-1]?.id??game;
  if(game==='mystery')return ({a:'mystery',b:'compass',c:'mystery',d:'fossil',e:'mystery',f:'crystal'} as Record<string,string>)[step]??game;
  if(game==='sound')return step==='1b'?'dolphin':step==='7b'?'dinosaur':game;
  if(game==='rather'&&step.startsWith('1'))return step==='1a'?'rocket':'dinosaur';
  if(game==='finish')return step==='roof'?'dinosaur':'book';
  if(game==='teams')return 'trophy';
  if(game==='twenty'&&step==='bus')return 'invent';
  return game;
}
export function rewardCard(parent:HTMLElement,key:Reward,audio:AudioContext|null,override?:string){
  parent.querySelector('.field-reward')?.remove();
  const [title,icon,,reason]=rewards[key];
  const el=document.createElement('div');
  el.className='field-reward';el.dataset.kind=key;el.setAttribute('role','status');
  const badge=document.createElement('span'),label=document.createElement('strong'),info=document.createElement('small');
  Object.assign(badge.style,sprite(override??icon));
  label.textContent=title;info.textContent=reason;
  el.append(badge,label,info);parent.append(el);
  flourish(audio,key);setTimeout(()=>el.remove(),4100);
}
export const rewardStyle=`
.field-reward{position:absolute;z-index:8;pointer-events:none;top:29%;left:50%;transform:translate(-50%,-50%);width:min(280px,76vw);background:#fffcf2;color:#233751;border-radius:24px;box-shadow:0 6px 24px #17315129;display:grid;text-align:center;padding:14px;gap:4px;font:600 22px Fredoka,sans-serif}
.field-reward span{width:88px;height:88px;justify-self:center}
.field-reward small{font:600 15px/1.3 Figtree,sans-serif}
.field-reward[data-kind=animal]{background:#e3f4f8}.field-reward[data-kind=rare]{background:#fcf1cd}.field-reward[data-kind=expedition]{background:#e0eee2}
#game:not(.parked) .field-reward{font-size:17px;top:26%;width:auto;padding:9px 16px}
#game:not(.parked) .field-reward :is(span,small),#game:has(#guidance) .field-reward,#game:has(#beat.on) .field-reward{display:none}
@media(prefers-reduced-motion:no-preference){
#game.parked .field-reward span,.lab-stage .field-reward span{animation:field-award .65s ease-out}
@keyframes field-award{from{opacity:0;transform:translateY(10px) scale(.85) rotate(-8deg)}to{transform:none;opacity:1}}}
#beat[data-passenger=guardian]{background:#173f39;color:#fff8de;border:0}
#beat[data-passenger=guardian] .sub{color:#daecbd}
#game.parked #beat[data-passenger=guardian] .art{height:clamp(74px,13vw,146px);width:clamp(74px,13vw,146px);background:#fff9ea!important;border-radius:20px}
#beat[data-passenger=teams]{border-top:6px solid #b87d30}
#beat[data-passenger=finish]{background:#fff5df}
#beat[data-passenger=invent]{background:#e4eff6}
#beat[data-passenger=alien]{background:#eaf4e8}
#beat[data-passenger=fact] .sub,#beat[data-passenger=bingo] .sub{letter-spacing:.06em;font-weight:800}
`;
