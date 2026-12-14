// Only game IDs and counters live here. No player identity, location or transcript.
const decks=[
  ['sound','box','bingo'],['alien','rather','invent'],['fact','teams','twenty'],
  ['mystery'],['guardian'],['finish','invent','rather'],['bingo','box','sound'],
];
export const suggestions:Record<string,string>={
  'something funny':'alien','make me laugh':'alien','a mystery':'mystery','treasure hunt':'mystery',
  'tell a story':'finish','a story':'finish','play bingo':'bingo','an invention':'invent',
  'meet a guardian':'guardian','a challenge':'teams','play a sound':'sound','twenty questions':'twenty',
};
export function request(text:string){
  const phrase=text.toLowerCase().replace(/[^a-z ]/g,'').trim();
  return Object.entries(suggestions).find(([words])=>phrase===words||['can we ','lets ','please ','i want ','next '].some(prefix=>phrase===prefix+words))?.[1];
}
export function director(rand:()=>number){
  let index=0,wish='',lastGuardian=-Infinity;
  const recent:string[]=[];
  return {
    ask(text:string){const id=request(text);if(id)wish=id;return !!id;},
    note(id:string,now:number){recent.unshift(id);recent.length=Math.min(recent.length,4);if(id==='guardian')lastGuardian=now;},
    ready(now:number){return now-lastGuardian>=480000;},
    next(now:number,on:(id:string)=>boolean){
      const ok=(id:string)=>on(id)&&(id!=='guardian'||now-lastGuardian>=480000);
      if(wish&&ok(wish)){const id=wish;wish='';return id;}
      for(let i=0;i<decks.length;i++){
        const pool=decks[index++%decks.length].filter(id=>ok(id)&&!recent.includes(id));
        if(pool.length)return pool[Math.floor(rand()*pool.length)];
      }
      return undefined;
    },
    pause:()=> (recent[0]==='guardian'||recent[0]==='finish'?150:92+rand()*32)*1000,
  };
}
export function metrics(){
  let previous='',totalMs=0;
  const counts={started:0,finished:0,skips:0,repeats:0,attempts:0,failures:0};
  return {
    start(id:string){counts.started++;if(previous===id)counts.repeats++;previous=id;},
    end(completed:boolean){if(completed)counts.finished++;else counts.skips++;},
    listen(ms:number,success:boolean){counts.attempts++;totalMs+=ms;if(!success)counts.failures++;},
    read:()=>({...counts,completion:Math.round(100*counts.finished/Math.max(1,counts.started)),latency:Math.round(totalMs/Math.max(1,counts.attempts))}),
  };
}
