import { guardian } from './guardians';
import type { GameDef, Round } from '../engine';
import {pickOne} from './common';

function scene(id:string,prompt:string,reveal:string,ms=8500):Round{
  return {mode:'family',level:'easy',together:true,listenMs:ms,hints:[],prompt:'mg_'+id+'_'+prompt,reveal:'mg_'+id+'_'+reveal};
}

const mystery:GameDef<number>={
  id:'mystery',title:'The Missing Treasure',art:'🧭',size:'quick',
  pick:ctx=>Math.min(2,ctx.saved.sets?.mystery?.length??0),
  intro:(_,ctx)=>(ctx.saved.sets?.mystery?.length??0)>=3?'mg_mystery_again':'mg_mystery_intro',
  round:(i,_,ctx)=>ctx.results.length?null:{...scene('mystery','ace'[i],'bdf'[i]),caption:'Chapter '+(i+1)+' of 3'},
  finish:()=> 'mg_mystery_finish',
  prize:i=>({kind:'piece',set:'mystery',id:['compass','fossil','crystal'][i],art:['🧭','🐚','💎'][i],name:['North compass','Spiral fossil','Hidden crystal'][i],of:3}),
};

const twist=(t:string)=>/\b(laugh|laughed|laughing|joke|funny|giggle)\b/.test(t)?'laugh':/\b(flew|fly|flying|plane|airplane|wings)\b/.test(t)?'fly':undefined;
const finish:GameDef<{opening:string;branch?:string;twist?:string}>={
  id:'finish',title:'Finish the Story',art:'📖',size:'big',
  pick:ctx=>({opening:pickOne(ctx.rand,['roof','sea','sky'])}),intro:()=> 'mg_finish_intro',
  round:(story,_,ctx)=>{
    const i=ctx.results.length;
    if(i===0)return {...scene('finish',story.opening,'magic',13000),followUpMs:11000,onFollowUp:t=>{story.twist=twist(t);},caption:'Chapter 1 • A surprise',react:t=>{
      story.branch=/\b(cake|pizza|food|sandwich|cookies?)\b/.test(t)?'food':/\b(friend|dog|puppy|cat|kitten|bird)\b/.test(t)?'friend':'magic';
      return {reply:'mg_finish_'+story.branch};
    }};
    if(i===1)return {...scene('finish','next','end',14000),caption:'Chapter 2 • The way home',react:t=>({reply:'mg_finish_'+(twist(t)??story.twist??(story.branch?story.branch+'end':'end'))})};
    return null;
  },finish:()=> 'mg_finish_finish', closingMs:9000,
};

const invent:GameDef<string>={
  id:'invent',title:'Invent Something',art:'⚙️',size:'quick',
  pick:ctx=>ctx.theme==='Space'?'ship':ctx.theme==='Oceans'?'car':pickOne(ctx.rand,['car','house','cakes','ship']),
  intro:()=> 'mg_invent_intro',
  round:(what,_,ctx)=>ctx.results.length>1?null:ctx.results.length===1?
    {...scene('invent','testdrive','done',12500),caption:'Test bench • 2 / 2',react:t=>({reply:'mg_invent_'+(/water|leak|rain/.test(t)?'wet':/extra|spare|backup|second/.test(t)?'repair':'done')})}:{...scene('invent',what,'test',16000),followUpMs:11000,
    react:t=>({reply:'mg_invent_'+(/cake|pizza|food|sugar/.test(t)?'food':/\b(wind|air|breeze)\b/.test(t)?'wind':'test')})},
  finish:()=> 'mg_invent_finish', closingMs:9000,
};

// The secret and turn counter are the only context. Unknown questions never get a fabricated answer.
const traits={
  frog:['alive','small','animal','swim','water','legs','hop','green','amphibian'],
  car:['wheels','vehicle','road','engine','drive','four'],
  plane:['wings','fly','vehicle','engine','big','wheels'],
  duck:['alive','animal','wings','fly','water','feathers','small','bird','swim','legs'],
  bus:['wheels','vehicle','big','road','engine','drive'],
  whale:['alive','animal','water','big','mammal','swim','ocean'],
};
type Secret=keyof typeof traits;
export function investigate(secret:Secret,text:string){
  const words=text.toLowerCase().match(/[a-z]+/g)??[];
  if(words.some(w=>['not','never','without','isn','doesn','or'].includes(w)))return 'unknown';
  if(words.some(w=>w===secret||w===secret+'s'||(w==='airplane'&&secret==='plane')))return 'right';
  if(words.some(w=>Object.prototype.hasOwnProperty.call(traits,w)))return 'wrong';
  if(words.some(w=>w==='hint'||w==='clue'))return secret+'hint';
  const aliases:Record<string,string>={feather:'feathers',jump:'hop',hops:'hop',motor:'engine',swims:'swim',flies:'fly',transport:'vehicle',creature:'animal',living:'alive',large:'big',huge:'big',tiny:'small',sea:'ocean',flying:'fly',wing:'wings',wheel:'wheels',swimming:'swim'};
  const keys=words.map(w=>aliases[w]??w).filter(w=>Object.values(traits).some(a=>a.includes(w)));
  if(new Set(keys).size!==1)return 'unknown';
  return traits[secret].includes(keys[0])?'yes':'no';
}
const twenty:GameDef<{secret:Secret;done:boolean;quiet:number;last?:string}>={
  id:'twenty',title:'Twenty Questions',art:'❓',size:'big',
  pick:ctx=>({secret:pickOne(ctx.rand,['duck','bus','whale','frog','car','plane'] as const),done:false,quiet:0}),
  intro:()=> 'mg_twenty_intro',
  round:(item,p,ctx)=>{
    const i=ctx.results.length;
    if(item.done||i>=20||item.quiet>=2)return null;
    const hint=item.secret+'hint';
    return {...scene('twenty',i===0?'ask':i===(p?.level==='hard'?8:4)?hint:['more','more2','more3'][i%3],hint,5500),caption:'Question '+(i+1)+' / 20',
      react:t=>{
        if(!t){item.quiet++;return {reply:'mg_twenty_'+(item.quiet===1?hint:'more')};}
        item.quiet=0;
        const result=investigate(item.secret,t);
        // Remember a category, never the question itself.
        const label=result==='yes'||result==='no'?result:'';
        const repeat=label!=='' && label===item.last;
        item.last=label;
        item.done=result==='right';
        return {reply:'mg_twenty_'+result+(repeat?'2':''),done:true};
      }};
  },finish:item=>'mg_twenty_'+item.secret,
};
export const adventures=[mystery,guardian,finish,invent,twenty];
