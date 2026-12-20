import {familyRequest,asksAboutCard} from '../engine/voice/request';
// Answers come exclusively from this file or published trivia. No transcript in the result.
type Question={id?:string;q:string;a?:string;s:string;va:string};
const extras:[RegExp,string][]=[
  [/\bcows?\b/,'A calf can recognize its mother’s moo. It’s a little like knowing someone by their voice.'],
  [/\belephants?\b/,'Elephants can make low rumbles that other elephants feel through their feet.'],
  [/\bgiraffes?\b/,'A giraffe has seven neck bones, just like you. Each one is much longer.'],
  [/\bmoon\b/,'Moonlight is sunlight bouncing off the Moon.'],
  [/\bsun\b/,'Sunlight takes about eight minutes to reach Earth.'],
  [/\brainbows?\b/,'Raindrops bend sunlight and split it into the colors we see.'],
  [/\bdogs?\b/,'A dog’s wet nose helps it pick up tiny scent particles.'],
  [/\bbirds?\b/,'Many birds have hollow bones with little supports inside. That keeps them light and strong.'],
  [/\bsharks?\b/,'A shark’s skeleton is made of cartilage, like the flexible part of your nose.'],
  [/\boctopus\b/,'Two hearts pump blood to the gills. The third pumps it around the body.'],
];
// Link a few natural questions to the exact recording that addresses them.
// No general subject search: hearing "bridge" alone is not a request.
const details:Record<string,RegExp>={
  't-82c78ff8':/^(how (can|do) bats (see( in the dark| at night)?|(find (food|insects|bugs)|hunt)( (in|at|for) [a-z ]+)?)|what is echolocation)$/,
  't-cd99e53e':/^what are (the |those |bridge )?cables made (of|from)$/,
  't-cd02b948':/^how (do|does) (a |the )?(drawbridges?|lifting bridges?) (work|lift|go up)$/,
  't-1ce62098':/^how (can|do) (we|i|you) see (farther|further)$/,
};
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
// A child can ask this during the main answer window too. Only match
// specific questions the current card can actually answer.
export function detailRequest(id:string,input:string){
  const words=normalize(input).replace(/^(hey )?(groo|grew|gru|grow) /,'');
  return Object.prototype.hasOwnProperty.call(details,id)&&details[id].test(words);
}
export function followup(input:string,current:Question,deck:Question[],line?:(id:string)=>string|undefined):{text:string;clip?:string}|undefined{
  const words=normalize(input).replace(/^(hey )?(groo|grew|gru|grow) /,'');
  if(!words||/^(stop|skip|no|next|next question|no thanks)$/.test(words))return;
  const request=familyRequest(input);
  if(request==='repeat')return {text:current.s,clip:current.va};
  const match=deck.find(q=>normalize(q.q)===words);
  if(match)return {text:match.s,clip:match.va};
  if(request==='more'||detailRequest(current.id??'',input)||asksAboutCard(input,current.q,current.a??'')){
    const clip='mg_extra_'+current.id?.slice(2);
    const text=current.id?.startsWith('t-')&&line?.(clip);
    if(text)return {text,clip};
    const extra=extras.find(([re])=>re.test(normalize(current.q)));
    if(extra)return {text:extra[1]};
  }
  const facts=extras.filter(([re])=>re.test(words));
  if(facts.length===1&&/^(tell me|what about|more about)/.test(words))return {text:facts[0][1]};
  return {text:'I don’t know that one yet. What’s your theory?'};
}

interface Turn {
  command?:string;
  spoke?:boolean;
  transcript?:{text:string};
}

// Keep the same input for the entire turn. A disconnected passenger phone
// must never cause a follow-up to start recording on another microphone.
export async function afterAnswer(q:Question,deck:Question[],opts:{
  ready:()=>boolean;
  listen:()=>Promise<Turn|null>;
  direct:boolean;
  available:boolean;
  line:(id:string)=>string|undefined;
  play:(id:string)=>Promise<boolean>;
  read:(text:string,ready:()=>boolean)=>Promise<boolean>;
  wait:(ms:number)=>Promise<unknown>;
}){
  const {ready,direct,available}=opts;
  if(!ready())return;
  const card=document.querySelector('#card')!,status=document.querySelector('#sttext')!;
  card.classList.add('following');
  status.textContent=direct?'Groo':available?'Ask Groo · Say “tell me more” or “repeat”':'Say “repeat” to hear that again';
  try{
    const result:Turn|null=direct?{command:'more'}:await opts.listen();
    if(!ready())return;
    if(!result){
      status.textContent='Mic unavailable';
      await opts.wait(1200);
      return;
    }
    if(result.command==='skip'||result.command==='dont_know')return;
    const words=result.command==='more'||result.command==='repeat'?result.command:result.transcript?.text||'';
    const reply=followup(words,q,deck,opts.line);
    if(reply){
      status.textContent='Groo';
      document.querySelector('#fact')!.textContent=reply.text;
      if(reply.clip&&await opts.play(reply.clip))return;
      if(ready()&&!await opts.read(reply.text,ready)&&ready()){
        if(reply.clip?.startsWith('mg_extra_'))status.textContent='Saved in Earth discoveries';
        await opts.wait(4500);
      }
    }else if(result.spoke&&!words){
      status.textContent='Sound heard · Words unclear';
      await opts.wait(1200);
    }
  }finally{card.classList.remove('following')}
}
