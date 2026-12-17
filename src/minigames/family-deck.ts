// The deck and its paired follow-ups share the same IDs on the map and in parked practice.
export const familyCounts={rather:17,chat:24};
export function familyKeys(game:'rather'|'chat',n:number){
  return game==='chat'?['mg_chat_q'+n,'mg_chat_more'+n]:
    ['mg_rather_'+n+'a',n===5?'mg_rather_finish':'mg_rather_'+n+'b'];
}
export function sampleCards(text:(key:string)=>string|undefined,enabled:Record<string,boolean>){
  const cards=[];
  for(let n=1;n<=familyCounts.chat;n++){
    for(const game of ['chat','rather'] as const){
      if(n>(familyCounts[game])||enabled[game]===false)continue;
      const [q,a]=familyKeys(game,n).map(text);
      if(q&&a)cards.push({game,q,a});
    }
  }
  return cards;
}
