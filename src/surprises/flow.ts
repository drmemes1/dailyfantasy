import {familyCounts} from '../minigames/family-deck';
import type {Rotation} from './rotation';
import {choiceFollowUp} from '../minigames/companion';
import { gapsFrom, GAPS } from '../engine/beats/scheduler';

// Preserve custom Studio intervals, Calm and Cruise. Only trim idle time, never a turn.
export function familyGaps(config: unknown) {
  const gaps = gapsFrom(config);
  for (const energy of ['lively','nonstop'] as const) {
    if (gaps[energy].every((v,i)=>v===GAPS[energy][i]))
      gaps[energy]=energy==='lively'?[5,8]:[3,5];
  }
  return gaps;
}

// Short, already recorded conversations for screens with no local reader.
// Never pick a setup without its punchline. Only prompt IDs persist across rides.
export function numberedRounds(id:string,hard:boolean){
  if(id==='fact')return hard?[3,5,6,7,8]:[1,2,3,4,6,9];
  const count:Record<string,number>={...familyCounts,sound:8,teams:3,box:6,bingo:7,alien:9};
  return Array.from({length:count[id]??0},(_,i)=>i+1);
}

export function conversationDeck(rand:()=>number,used=new Set<string>(),history?:Rotation) {
  let last='';
  const freshPairs=(available:(id:string)=>boolean, enabled:(game:string)=>boolean)=>{
    const pairs: {id:string; game:string; ms:number}[]=[];
    for (const [game,count,ms] of [['rather',familyCounts.rather,16000],['fact',9,9500],['alien',9,14000]] as const) {
      if (!enabled(game)) continue;
      for(let i=1;i<=count;i++){
        const id='mg_'+game+'_'+i;
        if(!used.has(id)&&available(id+'a') && available(game==='rather'?choiceFollowUp(i):id+'b'))pairs.push({id,game,ms});
      }
    }
    if(enabled('chat'))for(let i=1;i<=familyCounts.chat;i++){
      const id='mg_chat_'+i;
      if(!used.has(id)&&available('mg_chat_q'+i)&&available('mg_chat_more'+i))
        pairs.push({id,game:'chat',ms:17000});
    }
    return pairs;
  };
  const draw=(...args:Parameters<typeof freshPairs>)=>{
    const fresh=freshPairs(...args);
    if(!fresh.length)return;
    const preferred=history?.prefer(fresh,p=>p.id)??fresh;
    const other=preferred.filter(p=>p.game!==last);
    const pool=other.length?other:preferred;
    const turn=pool[Math.floor(rand()*pool.length)];
    history?.mark(turn.id);used.add(turn.id); last=turn.game;
    return turn;
  };
  draw.hasNext=(...args:Parameters<typeof freshPairs>)=>freshPairs(...args).length>0;
  return draw;
}

// Older published Studio bundles use the original game name and verdicts.
export function quizText(id:string, text:string){
  return id.startsWith('mg_fact_') ? text.replace(/fact or fiction/gi,'True or false')
    .replace(/^Fact!/, 'True!').replace(/^Fiction!/, 'False!') : text;
}
