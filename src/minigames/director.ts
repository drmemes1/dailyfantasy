// Only game IDs and counters live here. No player identity, location or transcript.
import {connection} from './companion';
const decks=[
  ['box','bingo'],['alien','rather','invent'],['fact','teams','twenty'],
  ['mystery'],['guardian'],['finish','invent','rather'],['bingo','box','rather'],
];
export const suggestions:Record<string,string>={
  'teach groo':'alien','explain it to groo':'alien','something funny':'alien','make me laugh':'alien','a mystery':'mystery','treasure hunt':'mystery',
  'tell a story':'finish','a story':'finish','play bingo':'bingo','an invention':'invent',
  'meet a guardian':'guardian','a challenge':'teams','play a sound':'sound','twenty questions':'twenty',
};
export function request(text:string){
  const phrase=text.toLowerCase().replace(/[^a-z ]/g,'').trim();
  return Object.entries(suggestions).find(([words])=>phrase===words||['can we ','lets ','please ','i want ','next '].some(prefix=>phrase===prefix+words))?.[1];
}
// A sighting can shape one upcoming turn. Store a round ID, never a place.
const scenes:Record<string,[string,number][]>={
  forest:[['rather',3],['bingo',2],['rather',4]],
  park:[['box',3],['bingo',1],['rather',4]],
  river:[['rather',3],['box',6]],lake:[['box',6],['rather',3]],
  bridge:[['bingo',2],['box',1]],farm:[['alien',5],['rather',4]],
  library:[['box',2]],town:[['bingo',3],['alien',1]],
};
export function director(rand:()=>number,opening:readonly string[]=[]){
  const queue=[...opening];
  let index=0,wish='',lastGuardian=-Infinity;
  const recent:string[]=[];
  let thread:{until:number;options:[string,number][]}|undefined;
  let scene:{until:number;options:[string,number][]}|undefined,round:number|undefined;
  return {
    connect(text:string,now:number,source:string){
      const option=connection(text);
      if(option&&option[0]!==source)thread={until:now+240000,options:[option]};
    },
    inspire(kind:string,now:number){
      if(Object.hasOwnProperty.call(scenes,kind))scene={until:now+75000,options:scenes[kind]};
    },
    // Short conversations share several games with the full encounters.
    // Reserve the opening games and give the last full game a break.
    canChat(id:string){return recent[0]!==id&&!queue.includes(id);},
    takeRound(){const n=round;round=undefined;return n;},
    ask(text:string){const id=request(text);if(id)wish=id;return !!id;},
    note(id:string,now:number){
      const slot=queue.indexOf(id);
      if(slot>=0)queue.splice(slot,1);
      recent.unshift(id);recent.length=Math.min(recent.length,4);if(id==='guardian')lastGuardian=now;},
    ready(now:number){return now-lastGuardian>=480000;},
    next(now:number,on:(id:string)=>boolean,heard:ReadonlySet<string>=new Set()){
      round=undefined;
      const ok=(id:string)=>on(id)&&(id!=='guardian'||now-lastGuardian>=480000);
      if(wish&&ok(wish)){const id=wish;wish='';return id;}
      // A spoken choice takes precedence. Disabled or unvoiced games
      // never stall the invitation, and chests can fill a slot early.
      while(queue.length){
        const id=queue.shift()!;
        if(ok(id)&&!recent.includes(id))return id;
      }
      const cues=[thread,scene];thread=scene=undefined;
      for(const cue of cues)if(cue&&now<=cue.until){
        const pool=cue.options.filter(([id,n])=>ok(id)&&!recent.includes(id)&&!heard.has('mg_'+id+'_'+n));
        if(pool.length){
          const [id,n]=pool[Math.floor(rand()*pool.length)];
          round=n;return id;
        }
      }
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
