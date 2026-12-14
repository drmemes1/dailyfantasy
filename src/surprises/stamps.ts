import { advance, buddies, celebrate } from './buddies';
// Category counts last for this page only. No name, coordinates, time or visit order in the album.
const labels: Record<string,string> = {
  airport:'Airport', bridge:'Bridge', farm:'Farm', ferry:'Ferry', fire_station:'Fire station',
  forest:'Forest', ice_cream:'Ice cream', lake:'Lake', landmark:'Landmark', library:'Library',
  lighthouse:'Lighthouse', museum:'Museum', park:'Park', playground:'Playground', river:'River',
  school:'School', town:'Town', toy_store:'Toy store',
};
const counts = new Map<string,number>();
export const album = () => Object.entries(labels).flatMap(([kind,name]) => counts.has(kind)
  ? [{kind,name,count:counts.get(kind)!}] : []);

export function stamp(stage: HTMLElement, type: string, title: string) {
  const kind = Object.prototype.hasOwnProperty.call(labels,type) ? type : 'landmark';
  const count = (counts.get(kind) ?? 0) + 1;
  counts.set(kind,count);
  stage.querySelector('.trip-stamp')?.remove();
  const friend=advance(stage);
  if(friend) return celebrate(stage,friend);
  const el = document.createElement('div');
  el.className = 'trip-stamp';
  el.setAttribute('role','status');
  el.innerHTML = '<div class="medal"><img alt=""><i>✦</i><i>✦</i><i>✦</i></div><div class="ribbon"></div><strong></strong>';
  const image = el.querySelector('img')!;
  image.onerror = () => { image.remove(); el.querySelector('.medal')!.prepend('★'); };
  image.src = 'assets/discoveries/' + kind + '.svg';
  el.querySelector('.ribbon')!.textContent = count === 1 ? 'New trip stamp' : labels[kind] + ' × ' + count;
  el.querySelector('strong')!.textContent = title || labels[kind];
  if(!buddies().complete){
    const hint=document.createElement('span');
    hint.className='buddy-hint';
    hint.textContent=buddies().progress+' of 3 finds · Hatch a buddy';
    el.append(hint);
  }
  stage.append(el);
  setTimeout(()=>el.remove(),3500);
}

export const STAMP_STYLE = `
#next .row:has(.buddy){align-items:center;gap:10px}
#next .buddy{position:relative;flex:none;width:46px;height:46px;background:linear-gradient(150deg,#cefff5,#b4a0ff);border-radius:50%;box-shadow:0 2px 0 #8069c5}
.buddy img{width:100%;height:100%}
#next .buddy b{position:absolute;bottom:-4px;left:50%;transform:translateX(-50%);background:#422b87;color:white;font:700 12px/16px Nunito,sans-serif;padding:0 6px;border-radius:10px}
#next .buddy + .t{flex:1}
.trip-stamp .buddy-hint{background:#342469;color:white;padding:6px 14px;border-radius:16px;font:700 14px/1.2 Nunito,sans-serif;margin-top:5px;white-space:nowrap}
.trip-stamp.hatch .medal{background:linear-gradient(135deg,#80fbff,#835dff);box-shadow:inset 0 0 0 4px white,0 4px #523499}
.trip-stamp.hatch img{background:radial-gradient(#fff,#ddfbff);animation:buddy-rise 1s ease-out}
@keyframes buddy-rise{from{transform:scale(.55) rotate(-10deg)}to{transform:scale(1)}}
#game:has(#guidance) .trip-stamp{display:none}
@media(prefers-reduced-motion:reduce){.trip-stamp.hatch img{animation:none}}
.trip-stamp{position:absolute;left:50%;top:38%;transform:translate(-50%,-50%);display:grid;justify-items:center;text-align:center;
  pointer-events:none;z-index:3;filter:drop-shadow(0 6px 7px #1c284735);animation:stamp-in 3.45s ease both}
.trip-stamp .medal{display:grid;place-items:center;position:relative;width:clamp(80px,14vh,132px);aspect-ratio:1;border-radius:50%;padding:7%;
  background:linear-gradient(140deg,#fff1a1,#ffbd3c 55%,#ee8522);box-shadow:inset 0 0 0 4px #fff7df,0 4px #ab6224;color:white;font-size:36px}
.trip-stamp img{display:block;width:100%;height:100%;object-fit:contain;border-radius:50%;background:#fff1bf}
.trip-stamp i{position:absolute;color:#ffcf42;-webkit-text-stroke:1px #fff8ce;font:normal 34px/1 sans-serif;top:19%;left:-28%;animation:stamp-star 1.1s ease both}
.trip-stamp i:nth-of-type(2){left:109%;top:0;animation-delay:.16s}.trip-stamp i:nth-of-type(3){left:118%;top:50%;font-size:23px;animation-delay:.32s}
.trip-stamp .ribbon{position:relative;margin-top:-13px;padding:7px 22px 8px;background:#5437a8;color:white;clip-path:polygon(0 0,100% 0,94% 50%,100% 100%,0 100%,6% 50%);
  text-transform:uppercase;letter-spacing:1px;font-size:12px;font-weight:800;white-space:nowrap}
.trip-stamp strong{max-width:min(80vw,410px);font:600 clamp(18px,2.4vw,25px)/1.15 Fredoka,sans-serif;color:#242744;background:#fffdf5;
  padding:9px 18px;border-radius:21px;white-space:nowrap;text-overflow:ellipsis;overflow:hidden}
#game:is(.asking,.explore,.menuopen,.poiopen,.bookopen) .trip-stamp,#game:has(#beat.on) .trip-stamp{display:none}
@keyframes stamp-in{0%,100%{opacity:0;transform:translate(-50%,-38%) scale(.8)}14%,85%{opacity:1;transform:translate(-50%,-50%) scale(1)}}
@keyframes stamp-star{0%{opacity:0;transform:scale(.25) rotate(-30deg)}100%{opacity:1;transform:scale(1)}}
@media(max-height:590px){.trip-stamp{left:18%;top:48%}.trip-stamp strong{max-width:30vw}.trip-stamp .medal{width:74px}#game:has(#guidance) .trip-stamp{display:none}}
@media(prefers-reduced-motion:reduce){.trip-stamp,.trip-stamp i{animation:none}}
`;
