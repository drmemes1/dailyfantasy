import type { GameDef } from '../engine';
import { pickOne } from './common';

// Only the stable object identifiers are saved, never passenger answers or trip details.
export const objects = [
  {id:'key',name:'Key',art:'🗝️'}, {id:'book',name:'Book',art:'📖'},
  {id:'kite',name:'Kite',art:'🪁'}, {id:'clock',name:'Clock',art:'🕰️'},
  {id:'umbrella',name:'Umbrella',art:'☂️'}, {id:'shell',name:'Seashell',art:'🐚'},
];
const sounds=['dolphin','creak','moo','piano','wave','train','roar','duet'];

// Family turns retain no audio or transcript. With the mic off, prompts advance on a timer.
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
      before:id==='sound'?async()=>{
        if(n===8){await ctx.sound('moo');await ctx.sound('piano');}
        else await ctx.sound(sounds[n-1]);
      }:undefined,
      react:(text)=>{
        const words=text.split(/[^a-z]+/);
        const accepts=id==='box'?[[objects[n-1].id],['book'],['kite'],['clock','watch'],['umbrella'],['shell','seashell']][n-1]
          :id==='sound'?[['dolphin'],['door','creak','hinge'],['cow','moo'],['piano','keyboard'],['ocean','wave','sea','waves'],['train','whistle'],['dinosaur','dino'],[]][n-1]:[];
        if(id==='sound'&&n===8)return {done:words.includes('cow')&&words.includes('piano')};
        return {done:accepts.some(a=>words.includes(a))};
      },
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

const teams=activity('teams','Kids vs. Grown-Ups','🏆',3,8,2);
const teamRound=teams.round;
teams.round=(n,p,ctx)=>{
  const i=ctx.results.length;
  if(i>=3)return null;
  const score=ctx.results.filter(r=>r.point).length;
  if(i===2)return {mode:'family',together:true,level:'easy',prompt:'mg_teams_bonus',reveal:'mg_teams_cheer',hints:[],listenMs:8000,caption:'Team Comet + Team Orbit • '+score+' team turns'};
  const round=teamRound((n-1+i)%3+1,p,{...ctx,results:[]})!;
  return {...round,caption:'Round '+(i+1)+' / 2',react:t=>({point:!!t})};
};
const fact=activity('fact','Fact or Fiction?','🔎',9,9);
fact.pick=ctx=>pickOne(ctx.rand,ctx.players?.some(p=>p.level==='hard')?[3,5,6,7,8]:[1,2,3,4,6,9]);
const bingo=activity('bingo','Real-World Bingo','👀',3,32);
bingo.pick=ctx=>ctx.nearby().some(p=>p.kind==='bridge')?2:pickOne(ctx.rand,[1,2,3]);
export const passengerGames=[
  box,
  activity('sound','Guess That Sound','🎧',sounds.length,7),
  fact,teams,
  activity('rather','Would You Rather?','🪐',5,19),
  bingo,
  activity('alien','Explain It to an Alien','👽',6,19),
];
