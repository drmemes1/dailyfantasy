import {distance,valid,type Destination,type Point} from './route';
import type {Fix} from '../engine/world';

type Row=[string,string,number,number];
let catalogue:Promise<Row[]>|undefined;
export function places(){
  return catalogue??=fetch('assets/atlas/places-v1.json',{credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)})
    .then(r=>{if(!r.ok)throw Error();return r.json() as Promise<Row[]>;})
    .catch(e=>{catalogue=undefined;throw e;});
}
export function separation(a:Point,b:Point){
  const rad=Math.PI/180;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(Math.sin((b[1]-a[1])*rad/2)**2+
    Math.cos(a[1]*rad)*Math.cos(b[1]*rad)*Math.sin((b[0]-a[0])*rad/2)**2)));
}
const settlements=new Set(['town','city','village','suburb','neighbourhood']);
export function findPlaces(rows:Row[],query:string,fix?:Fix|null){
  const q=query.trim().toLowerCase();
  if(q.length<3)return [];
  const matches=[];
  for(const [name,kind,x,y] of rows){
    const at=name.toLowerCase().indexOf(q);
    if(at<0||!valid([x,y]))continue;
    const metres=fix?separation([fix.lon,fix.lat],[x,y]):0;
    const rank=(name.length===q.length?0:at===0?2:4)+(settlements.has(kind)?0:1);
    const area=x<-100?'Bay Area':x< -74.26?'NJ':'NY metro';
    const label=name+', '+kind.replace(/_/g,' ')+' · '+area+(fix?' · '+distance(metres)+' direct':'');
    matches.push({label,point:[x,y] as Point,rank,metres});
  }
  const seen=new Set<string>();
  return matches.sort((a,b)=>a.rank-b.rank||a.metres-b.metres).filter(d=>{
    if(seen.has(d.label))return false;
    seen.add(d.label);return true;
  }).slice(0,8);
}

// The objective rewards playing together. Never reward driving faster or require a detour.
export function mission(){
  let rounds=0;
  return {
    complete(){if(rounds>=3)return false;return ++rounds===3;},
    count:()=>rounds
  };
}
export function guide(dest:Destination,end:()=>void,award:()=>boolean){
  const panel=document.createElement('div');
  panel.id='guidance';
  panel.innerHTML=`<svg aria-hidden="true" viewBox="0 0 64 64" width="46" height="46" style="position:absolute;top:50%;left:10px;transform:translateY(-50%)">
    <circle cx="32" cy="32" r="30" fill="#95dbcf"/><path fill="#24596a" d="M10 47Q25 33 53 47Q32 69 10 47"/>
    <path d="M21 47V13" stroke="#263758" stroke-width="4" stroke-linecap="round"/>
    <path fill="#fff7e4" d="M22 14h27v18H22z"/><path fill="#263758" d="M22 14h9v9h-9zm18 0h9v9h-9zm-9 9h9v9h-9z"/>
    </svg><strong></strong><span></span>`;
  panel.style.paddingLeft='62px';
  document.getElementById('game')!.append(panel);
  const title=panel.querySelector('strong')!, detail=panel.querySelector('span')!;
  const game=mission();
  let done=false,bonus=false,first:number|undefined,timer:number|undefined;
  function remove(){
    done=true;clearTimeout(timer);panel.remove();
    window.removeEventListener('pagehide',remove);
  }
  window.addEventListener('pagehide',remove);
  function update(fix:Fix|null){
    if(done)return;
    detail.textContent=bonus?'Crew challenge complete · +3 stars':game.count()===3?'Crew challenge complete':game.count()+' / 3 crew rounds';
    if(!fix||!(fix.accuracy<=40)||!valid([fix.lon,fix.lat])||document.hidden){
      title.textContent='Finish line · Waiting for GPS';first=undefined;return;
    }
    const metres=separation([fix.lon,fix.lat],dest.point);
    title.textContent=dest.label.split(', ')[0]+' · '+distance(metres)+' direct';
    if(metres>120){first=undefined;return;}
    first??=fix.at;
    if(fix.at-first<4000)return;
    done=true;title.textContent='Finish line reached!';
    if(!bonus)detail.textContent='Welcome to '+dest.label.split(', ')[0];
    timer=window.setTimeout(end,7500);
  }
  function round(){if(!done&&game.complete())bonus=award();}
  return {update,round,remove,speaking:()=>false};
}
