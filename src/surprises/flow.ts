import { gapsFrom, GAPS } from '../engine/beats/scheduler';

// Preserve custom Studio intervals, Calm and Cruise. Only trim idle time, never a turn.
export function familyGaps(config: unknown) {
  const gaps = gapsFrom(config);
  for (const energy of ['lively','nonstop'] as const) {
    if (gaps[energy].every((v,i)=>v===GAPS[energy][i]))
      gaps[energy]=energy==='lively'?[8,13]:[5,8];
  }
  return gaps;
}

// Short, already recorded conversations for screens with no local reader.
// Never pick a setup without its punchline. Only keep line IDs for this ride.
export function conversationDeck(rand:()=>number) {
  const used=new Set<string>();
  let last='';
  return (available:(id:string)=>boolean, enabled:(game:string)=>boolean)=>{
    const pairs: {id:string; game:string; ms:number}[]=[];
    for (const [game,count,ms] of [['rather',5,16000],['fact',9,9500],['alien',6,14000]] as const) {
      if (!enabled(game)) continue;
      for(let i=1;i<=count;i++){
        const id='mg_'+game+'_'+i;
        if(available(id+'a') && available(id+'b'))pairs.push({id,game,ms});
      }
    }
    if(!pairs.length)return;
    if(pairs.every(p=>used.has(p.id)))used.clear();
    const fresh=pairs.filter(p=>!used.has(p.id)), other=fresh.filter(p=>p.game!==last);
    const pool=other.length?other:fresh;
    const turn=pool[Math.floor(rand()*pool.length)];
    used.add(turn.id); last=turn.game;
    return turn;
  };
}

// Older published Studio bundles use the original game name and verdicts.
export function quizText(id:string, text:string){
  return id.startsWith('mg_fact_') ? text.replace(/fact or fiction/gi,'True or false')
    .replace(/^Fact!/, 'True!').replace(/^Fiction!/, 'False!') : text;
}
