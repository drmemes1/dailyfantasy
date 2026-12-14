import type {GameDef} from '../engine';
import {pickOne} from './common';

export const keepers=[
  {id:'guardian',name:'Moss',set:'Oakheart',place:'Whispering grove',medal:'leaf',scene:'grove',sound:'moo',tune:'G4 B4 D5'},
  {id:'flint',name:'Flint',set:'Ancient footprint',place:'Hatchling valley',medal:'track',scene:'valley',sound:'roar',tune:'D3 A3 D4'},
  {id:'orbit',name:'Pip-9',set:'Orbit medal',place:'Lunar post office',medal:'planet',scene:'moon',sound:'bell',tune:'C5 G4 E5'},
];
export const guardian:GameDef<number>={
  id:'guardian',title:'Guardian Challenge',art:'🌲',size:'big',
  pick:ctx=>{
    const fresh=[0,1,2].filter(n=>!ctx.saved.sets?.guardians?.includes(keepers[n].id));
    if(!ctx.saved.sets?.guardians?.length&&!ctx.theme)return 0;
    const preferred=ctx.theme==='Space'?2:ctx.theme==='Dinosaurs'?1:ctx.theme==='Wildlife'?0:-1;
    if(preferred>=0&&(!fresh.length||fresh.includes(preferred)))return preferred;
    return pickOne(ctx.rand,fresh.length?fresh:[0,1,2]);
  },
  intro:n=>'mg_guardian_'+n+'intro',
  round:(n,_,ctx)=>{
    const i=ctx.results.length;
    if(i>=3)return null;
    const k=keepers[n],key='mg_guardian_'+n;
    const harder=i===1&&ctx.players?.some(p=>p.level==='hard'||p.level==='medium');
    return {mode:'family',together:true,level:harder?'hard':'easy',caption:k.place+' • '+(i+1)+' / 3',
      prompt:key+(harder?'hard':'abc'[i]),reveal:key+(harder?'answer':'def'[i]),hints:[],listenMs:i===2?10000:7500,
      before:i===0?()=>ctx.sound(k.sound):i===2?()=>ctx.notes(k.tune,3,166):undefined,
      react:t=>i===2&&t?{reply:key+'cheer'}:{},
    };
  },
  finish:n=>'mg_guardian_'+n+'finish',
  prize:(n,ctx)=>ctx.results.length===3?{kind:'piece',set:'guardians',id:keepers[n].id,art:['🌳','🦕','🤖'][n],name:keepers[n].set,of:3}:null,
};
