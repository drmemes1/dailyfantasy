import type { GameDef, Round } from '../engine';
import {pickOne} from './common';

function scene(id:string,prompt:string,reveal:string,ms=8500):Round{
  return {mode:'family',level:'easy',together:true,listenMs:ms,hints:[],prompt:'mg_'+id+'_'+prompt,reveal:'mg_'+id+'_'+reveal};
}

const mystery:GameDef<number>={
  id:'mystery',title:'The Missing Treasure',art:'🧭',size:'quick',
  pick:ctx=>Math.min(2,ctx.saved.sets?.mystery?.length??0),
  intro:()=> 'mg_mystery_intro',
  round:(i,_,ctx)=>ctx.results.length?null:{...scene('mystery','ace'[i],'bdf'[i]),caption:'Chapter '+(i+1)+' of 3'},
  finish:()=> 'mg_mystery_finish',
  prize:i=>({kind:'piece',set:'mystery',id:['compass','fossil','crystal'][i],art:['🧭','🐚','💎'][i],name:['North compass','Spiral fossil','Hidden crystal'][i],of:3}),
};

const guardian:GameDef<number>={
  id:'guardian',title:'Moss • Forest Guardian',art:'🌲',size:'big',pick:()=>1,
  intro:()=> 'mg_guardian_intro',
  round:(_,p,ctx)=>{
    const i=ctx.results.length;
    if(i>=4)return null;
    const j=i===2&&!ctx.players?.some(x=>x.level==='hard')?3:i;
    if(i===3&&!ctx.players?.some(x=>x.level==='hard'))return null;
    return {...scene('guardian','aceg'[j],'bdfh'[j]),level:p?.level??'easy',caption:'Grove • '+(i+1)+' / '+(ctx.players?.some(x=>x.level==='hard')?4:3),
      before:j===0?()=>ctx.sound('moo'):undefined};
  },
  finish:()=> 'mg_guardian_finish',
  prize:(_,ctx)=>ctx.results.length>=3?{kind:'card',set:'guardians',id:'guardian',art:'🌳',name:'Moss'}:null,
};

const finish:GameDef<string>={
  id:'finish',title:'Finish the Story',art:'📖',size:'big',
  pick:ctx=>pickOne(ctx.rand,['roof','sea','sky']),intro:()=> 'mg_finish_intro',
  round:(opening,_,ctx)=>{
    const i=ctx.results.length;
    if(i===0)return {...scene('finish',opening,'magic',13000),react:t=>({reply:'mg_finish_'+(/cake|pizza|food|sandwich/.test(t)?'food':/friend|dog|cat|bird/.test(t)?'friend':'magic')})};
    if(i===1)return {...scene('finish','next','end',14000),react:t=>({reply:'mg_finish_'+(/laugh|joke|funny/.test(t)?'laugh':/flew|fly|plane/.test(t)?'fly':'end')})};
    return null;
  },finish:()=> 'mg_finish_finish',
};

const invent:GameDef<string>={
  id:'invent',title:'Invent Something',art:'⚙️',size:'quick',
  pick:ctx=>ctx.theme==='Space'?'ship':ctx.theme==='Oceans'?'car':pickOne(ctx.rand,['car','house','cakes','ship']),
  intro:()=> 'mg_invent_intro',
  round:(what,_,ctx)=>ctx.results.length?null:{...scene('invent',what,'test',16000),
    react:t=>({reply:'mg_invent_'+(/cake|pizza|food|sugar/.test(t)?'food':/wind|air/.test(t)?'wind':'test')})},
  finish:()=> 'mg_invent_finish',
};

// The secret and turn counter are the only context. Unknown questions never get a fabricated answer.
const traits={
  duck:['alive','animal','wings','fly','water','feathers','small','bird','swim','legs'],
  bus:['wheels','vehicle','big','road','engine','drive'],
  whale:['alive','animal','water','big','mammal','swim','ocean'],
};
type Secret=keyof typeof traits;
export function investigate(secret:Secret,text:string){
  const words=text.toLowerCase().match(/[a-z]+/g)??[];
  if(words.some(w=>w===secret||w===secret+'s'))return 'right';
  if(words.some(w=>w==='hint'||w==='clue'))return secret+'hint';
  const aliases:Record<string,string>={living:'alive',large:'big',huge:'big',tiny:'small',sea:'ocean',flying:'fly',wing:'wings',wheel:'wheels',swimming:'swim'};
  const keys=words.map(w=>aliases[w]??w).filter(w=>Object.values(traits).some(a=>a.includes(w)));
  if(keys.length!==1||words.some(w=>['not','never','without','isn','doesn'].includes(w)))return 'unknown';
  return traits[secret].includes(keys[0])?'yes':'no';
}
const twenty:GameDef<{secret:Secret;done:boolean;quiet:number}>={
  id:'twenty',title:'Twenty Questions',art:'❓',size:'big',
  pick:ctx=>({secret:pickOne(ctx.rand,['duck','bus','whale'] as const),done:false,quiet:0}),
  intro:()=> 'mg_twenty_intro',
  round:(item,p,ctx)=>{
    const i=ctx.results.length;
    if(item.done||i>=20||item.quiet>=2)return null;
    const hint=item.secret+'hint';
    return {...scene('twenty',i===0?'ask':i===(p?.level==='hard'?8:4)?hint:'more',hint,5500),caption:'Question '+(i+1)+' / 20',
      react:t=>{
        if(!t){item.quiet++;return {reply:'mg_twenty_'+hint};}
        item.quiet=0;
        const result=investigate(item.secret,t);
        item.done=result==='right';
        return {reply:'mg_twenty_'+result,done:true};
      }};
  },finish:item=>'mg_twenty_'+item.secret,
};
export const adventures=[mystery,guardian,finish,invent,twenty];
