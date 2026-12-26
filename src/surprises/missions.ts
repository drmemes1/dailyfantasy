import type {Route} from '../navigation/route';
import {miles,type Treasure} from './treasures';

// A stable kilometre grid along the route, independent of GPS sample frequency.
export function routeChests(route:Route,along:number,revision:number):Treasure[]{
  const out:Treasure[]=[];
  for(let at=550+1000*Math.max(0,Math.ceil((along-650)/1000));at<=Math.min(route.metres-60,along+1100);at+=1000){
    const s=route.segments.find(s=>s.length>0&&s.at+s.length>=at);
    if(!s)continue;
    const f=(at-s.at)/s.length;
    out.push({id:'route:'+revision+':'+at,type:'route',name:'On route',rarity:'common',
      lon:s.a[0]+f*(s.b[0]-s.a[0]),lat:s.a[1]+f*(s.b[1]-s.a[1]),found:false,told:false});
  }
  return out;
}

export function missionPicker(stage:HTMLElement){
  const panel=document.createElement('div');
  panel.id='sidequest';
  panel.innerHTML='<small></small><strong></strong><span></span><button>Pick</button><button>Skip</button><button>Next</button>';
  stage.append(panel);
  const [pick,skip,next]=panel.querySelectorAll('button');
  const skipped=new Set<string>();
  let current:Treasure|undefined, chosen='', browse='', options:Treasure[]=[];
  next.onclick=()=>{
    if(!editable()||!current||chosen||options.length<2)return;
    browse=options[(options.indexOf(current)+1)%options.length].id;
    panel.hidden=true;
  };
  function editable(){return stage.classList.contains('parked')&&!!panel.offsetWidth;}
  pick.onclick=()=>{if(current&&editable())chosen=chosen?'':current.id;};
  skip.onclick=()=>{if(current&&editable()){skipped.add(current.id);chosen='';browse='';panel.hidden=true;}};
  panel.hidden=true;
  return {
    allowed:(t:Treasure)=>!skipped.has(t.id),
    collect:(t:Treasure)=>!skipped.has(t.id)&&(!chosen||t.id===chosen||t.id.startsWith('drive:')),
    update(at:{lat:number;lon:number}|null,list:Treasure[],guided:boolean){
      if(!at||!list.length){panel.hidden=true;current=undefined;chosen='';return;}
      const sorted=list.filter(t=>!t.id.startsWith('drive:')).sort((a,b)=>miles(at,a)-miles(at,b));
      options=sorted;
      current=sorted.find(t=>t.id===(chosen||browse))??sorted[0];
      if(!current){panel.hidden=true;return;}
      if(current.id!==chosen)chosen='';
      panel.hidden=false;
      next.hidden=!!chosen||sorted.length<2;
      panel.querySelector('small')!.textContent=chosen?'Quiz selected':'Bonus quiz';
      panel.querySelector('strong')!.textContent=current.type==='route'?'On route':current.name||'Nearby '+current.type;
      panel.querySelector('span')!.textContent=miles(at,current).toFixed(1)+' mi away · '+(guided?'Route unchanged':'Optional');
      pick.textContent=chosen?'Unpick':'Pick';
    }
  };
}
