import type { Plan } from './modes';
import type { MiniSaved } from './engine';

const themes:Record<string,string[]>={
  Dinosaurs:['finish','sound','teams','guardian'],Wildlife:['guardian','sound','fact'],Space:['alien','rather','invent','guardian'],
  Engineering:['invent','box','twenty'],Oceans:['twenty','sound','bingo'],
};
export const emblem:Record<string,string>={finish:'dinosaur',guardian:'guardian',alien:'alien',box:'box',teams:'fossil',mystery:'mystery',invent:'invent',sound:'crystal',twenty:'compass',fact:'fossil',rather:'alien',bingo:'compass'};

// The caller passes a place category, never a route, destination or device identifier.
export function encounter(plan:Plan,place:string,saved:MiniSaved,now:Date,rand:()=>number,allowed:(id:string)=>boolean){
  const night=now.getHours()<6||now.getHours()>=19;
  const seasonal=['crystal','guardian','dinosaur','fossil'][Math.floor(now.getMonth()/3)];
  const pool=plan.mode==='expedition' ? themes[plan.theme]??[] :
    plan.mode==='mystery'?['mystery','box']:plan.mode==='story'?['finish','invent','alien']:
    plan.mode==='show'?['teams','fact','rather','sound']:plan.mode==='cruise'?[]:[
      ...(/park|forest|farm/.test(place)?['guardian','sound']: /river|lake|bridge|ferry/.test(place)?['bingo','twenty']:['invent','finish']),
      ...(night?['alien','rather']:['teams','fact']),
      ...((saved.sets?.box?.length??0)<6?['box']:[]),
      ...((saved.sets?.mystery?.length??0)<3?['mystery']:[]),
    ];
  const candidates=pool.filter(g=>g!==saved.last&&allowed(g));
  if(!candidates.length)return;
  const game=candidates[(Math.floor(rand()*candidates.length)+now.getDate())%candidates.length];
  return {game,art:plan.mode==='expedition'&&plan.theme==='Dinosaurs'?'dinosaur':emblem[game],night,seasonal};
}
