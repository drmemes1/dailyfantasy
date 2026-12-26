import {notes} from '../earth';
import {choiceFollowUp,reaction} from '../companion';
import { matchAnswer } from '../../engine/voice/understand';
import type { GameDef } from '../engine';
import { pickOne } from './common';

// Only the stable object identifiers are saved, never passenger answers or trip details.
export const objects = [
  {id:'key',name:'Key',art:'🗝️'}, {id:'book',name:'Book',art:'📖'},
  {id:'kite',name:'Kite',art:'🪁'}, {id:'clock',name:'Clock',art:'🕰️'},
  {id:'umbrella',name:'Umbrella',art:'☂️'}, {id:'shell',name:'Seashell',art:'🐚'},
];
const soundAnswers=[['dolphin'],['door','creak','hinge'],['cow','moo'],['piano','keyboard'],['ocean','wave','sea','waves'],['train','whistle'],['dinosaur','dino'],[]];
const answers=(id:string,n:number)=>id==='box'?[objects[n-1].id,...(n===4?['watch']:n===6?['seashell']:[])]:id==='sound'?soundAnswers[n-1]:[];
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
      followUpMs:id==='rather'?10000:undefined, prompt:line+n+'a',hints:['b','c'].slice(0,steps-1).map(s=>line+n+s),
      reveal:id==='rather'?choiceFollowUp(n):line+n+'abcd'[steps],
      before:id==='sound'?async()=>{
        if(n===8){await ctx.sound('moo');await ctx.sound('piano');}
        else await ctx.sound(sounds[n-1]);
      }:undefined,
      react:(text)=>{
        const words=text.split(/[^a-z]+/);
        if(id==='rather'||id==='fact')return reaction(id,n,text);
        const accepts=answers(id,n);
        if(id==='sound'&&n===8)return {done:words.includes('cow')&&words.includes('piano')};
        if(!accepts.length||/\b(hint|clue|not|or)\b/.test(text))return {};
        const found=matchAnswer(text,{answer:accepts[0],accept:accepts.slice(1),age:'7-10'}).verdict==='right';
        return {done:found,caption:found?'You got it!':undefined};
      },
    },
    finish:n=>id==='rather'&&n===5?[]:line+'finish',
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
const teamAnswers=[
  [/triceratops|three horned dinosaur/,/three horned face|three horns/],
  [/elephant/,/nose.*lip|lip.*nose/],
  [/cartoon|animation/,/frame/],
];
teams.round=(n,p,ctx)=>{
  const i=ctx.results.length;
  if(i>=3)return null;
  const earned=ctx.results.flatMap(r=>r.points??[]);
  const score=[0,1].map(side=>earned.filter(x=>x===side).length);
  const board=()=>'Comet '+score[0]+'   •   Orbit '+score[1];
  if(i===2)return {mode:'family',together:true,level:'easy',prompt:'mg_teams_bonus',reveal:'mg_teams_cheer',hints:[],listenMs:8000,
    caption:board()+' • Together!',react:()=>({caption:'Team bonus! Comet '+(score[0]+1)+' • Orbit '+(score[1]+1)})};
  const topic=(n-1+i)%3;
  const round=teamRound(topic+1,p,{...ctx,results:[]})!;
  return {...round,caption:'Round '+(i+1)+' / 2',react:(t,step)=>{
    const hit=teamAnswers[topic][step].test(t.replace(/-/g,' '));
    if(hit)score[step]++;
    return {team:hit?step:undefined,caption:board()};
  }};
};
const fact=activity('fact','True or False?','🔎',9,9);
fact.pick=ctx=>pickOne(ctx.rand,ctx.players?.some(p=>p.level==='hard')?[3,5,6,7,8]:[1,2,3,4,6,9]);
const bingo=activity('bingo','Real-World Bingo','👀',7,10);
const boardRows=[
  [['yellow car','yellow vehicle'],['bird','birds','pigeon','crow','robin','hawk','goose','geese'],['triangle','triangular']],
  [['bridge'],['tree'],['blue sign']],
  [['circle','round','circular','wheel','tire'],['red'],['tall','taller','building','tower']],
  [['yellow'],['circle','round','circular','wheel','tire'],['truck','bus','lorry','semi','tractor trailer','eighteen wheeler','six wheels','more than four wheels']],
  [['window','windows'],['wheel','wheels','tire'],['green']],
  [['shadow','shadows'],['roof','rooftop'],['white']],
  [['number','numbers'],['letter','letters'],['arrow','arrows']],
];
const boardRound=bingo.round;
bingo.round=(n,p,ctx)=>{
  const r=boardRound(n,p,ctx);
  if(!r)return null;
  const found=new Set<number>();
  return {...r,windows:3,react:t=>{
    boardRows[n-1].forEach((names,i)=>{if(names.some(name=>(' '+t.toLowerCase().replace(/\b18\b/g,'eighteen').replace(/\b6\b/g,'six').replace(/[^a-z ]+/g,' ')+' ').includes(' '+name+' ')))found.add(i);});
    const done=found.size===3||/\bbingo\b/.test(t);
    return {done,caption:done?'Bingo! All three!':found.size?found.size+' of 3 spotted • Keep looking!':undefined};
  }};
};
bingo.pick=ctx=>ctx.nearby().some(p=>p.kind==='bridge')?2:pickOne(ctx.rand,boardRows.map((_,i)=>i+1));
const alien=activity('alien','Explain It to Groo','👽',notes.length,15);
alien.pick=ctx=>{
  const rounds=notes.map((_,i)=>i+1);
  const fresh=rounds.filter(i=>!ctx.saved.sets?.earth?.includes(notes[i-1].id));
  return pickOne(ctx.rand,fresh.length?fresh:rounds);
};
alien.prize=n=>({kind:'card',set:'earth',id:notes[n-1].id,name:notes[n-1].name+' page',art:'👽',of:notes.length});
const alienRound=alien.round;
alien.round=(n,p,ctx)=>{
  const explanation={clip:'mg_alien_note'+n,text:notes[n-1].note};
  if(ctx.results.length===1&&ctx.results[0].answeredInWords&&!ctx.saved.sets?.earth?.length)return {mode:'family',together:true,level:'easy',hints:[],listenMs:9000,react:text=>{
    const count=text.match(/[a-z]+(?:['’][a-z]+)*/gi)?.length??0;
    return count===3?{caption:'Three words! Ready for the captain.'}:{};
  },explanation,caption:'A message for the captain',prompt:'mg_alien_reply',reveal:'mg_alien_captain'};
  const r=alienRound(n,p,ctx);
  return r?{...r,explanation,caption:'Teach Groo about '+notes[n-1].name.toLowerCase(),react:t=>reaction('alien',n,t)}:null;
};
export const passengerGames=[
  box,
  activity('sound','Guess That Sound','🎧',sounds.length,7),
  fact,teams,
  activity('rather','Would You Rather?','🪐',5,19),
  bingo,
  alien,
];
