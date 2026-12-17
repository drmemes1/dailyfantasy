export const modes = {
  adventure:'Adventure', race:'Orbit Cup', show:'Family Game Show', mystery:'Mystery', expedition:'Expedition', story:'Story', cruise:'Cruise',
};
export const themes=['Dinosaurs','Wildlife','Space','Engineering','Oceans'];
export const library={
  box:"What’s in the Box?", sound:'Guess That Sound', fact:'True or False?', teams:'Kids vs. Grown-Ups',
  rather:'Would You Rather?', finish:'Finish the Story', bingo:'Real-World Bingo', alien:'Explain It to Groo',
  mystery:'The Missing Treasure', guardian:'Guardian Challenge', twenty:'Twenty Questions', invent:'Invent Something',
};
export type Mode=keyof typeof modes;
export type Plan={mode:Mode;theme:string;game:string};
export const initialPlan=():Plan=>({mode:'adventure',theme:themes[0],game:''});
export function modeCommand(text:string):Mode|undefined{
  return (Object.keys(modes) as Mode[]).find(m=>text.trim().toLowerCase().replace(/[.!?]$/,'')==='switch to '+modes[m].toLowerCase()+' mode');
}
const rotations:Record<Mode,string[]>={
  adventure:[],race:[], show:['teams','sound','fact','rather','twenty'],mystery:['mystery','box','mystery','guardian','mystery'],
  story:['finish','alien','invent'],cruise:[],expedition:['guardian','bingo','invent','sound'],
};
export function scheduled(plan:Plan,turn:number,on:(id:string)=>boolean){
  const games=rotations[plan.mode].filter(on);
  return games.length?games[turn%games.length]:undefined;
}
