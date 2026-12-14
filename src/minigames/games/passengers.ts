import type { GameDef } from '../engine';
import { pickOne } from './common';

// Only the stable object identifiers are saved, never passenger answers or trip details.
export const objects = [
  {id:'key',name:'Key',art:'🗝️'}, {id:'book',name:'Book',art:'📖'},
  {id:'kite',name:'Kite',art:'🪁'}, {id:'clock',name:'Clock',art:'🕰️'},
  {id:'umbrella',name:'Umbrella',art:'☂️'}, {id:'shell',name:'Seashell',art:'🐚'},
];
const sounds=['dolphin','creak','moo','piano','wave','train'];

// Each prompt stays on screen while the passengers talk. Nobody is recorded or scored.
function activity(id:string,title:string,art:string,count:number,seconds:number,steps=1):GameDef<number>{
  const line='mg_'+id+'_';
  return {
    id,title,art,size:'quick',
    pick:ctx=>pickOne(ctx.rand,Array.from({length:count},(_,i)=>i+1)),
    intro:()=>line+'intro',
    round:(n,_,ctx)=>ctx.results.length?null:{
      together:true,level:'easy',mode:'family',listenMs:seconds*1000,
      prompt:line+n+'a',hints:['b','c'].slice(0,steps-1).map(s=>line+n+s),
      reveal:line+n+'abcd'[steps],
      before:id==='sound'?()=>ctx.sound(sounds[n-1]):undefined,
    },
    finish:()=>line+'finish',
  };
}

const box=activity('box',"What's in the Box?",'📦',objects.length,6,3);
box.pick=ctx=>{
  const all=objects.map((_,i)=>i+1);
  const fresh=all.filter(n=>!ctx.saved.sets?.box?.includes(objects[n-1].id));
  return pickOne(ctx.rand,fresh.length?fresh:all);
};
box.prize=n=>({kind:'piece',set:'box',of:objects.length,...objects[n-1]});

export const passengerGames=[
  box,
  activity('sound','Guess That Sound','🎧',sounds.length,7),
  activity('fact','Fact or Fiction?','🔎',6,9),
  activity('teams','Kids vs. Grown-Ups','🏆',3,9,2),
  activity('rather','Would You Rather?','🪐',4,19),
  activity('bingo','Real-World Bingo','👀',3,32),
  activity('alien','Explain It to an Alien','👽',4,19),
];
