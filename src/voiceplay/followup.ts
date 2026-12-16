// Answers come exclusively from this file or published trivia. No transcript in the result.
type Question={q:string;s:string;va:string};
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
const normalize=(s:string)=>s.toLowerCase().replace(/[^a-z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
export function followup(input:string,current:Question,deck:Question[]):{text:string;clip?:string}|undefined{
  const words=normalize(input).replace(/^(hey )?(groo|grew|gru|grow) /,'');
  if(!words||/^(stop|skip|no|next|next question|no thanks)$/.test(words))return;
  const match=deck.find(q=>normalize(q.q)===words);
  if(match)return {text:match.s,clip:match.va};
  if(/^(why|how come|why is that|tell me more|more|how|tell me more about (it|that))$/.test(words)){
    const extra=extras.find(([re])=>re.test(normalize(current.q+' '+current.s)));
    if(extra)return {text:extra[1]};
    const related=deck.find(q=>q!==current&&q.s&&normalize(q.q).split(' ').some(w=>w.length>4&&!/^(which|where|would|their|these|about|called|animal|color|there|makes|sound|often)$/.test(w)&&normalize(current.s).split(' ').includes(w)));
    if(related)return {text:'Related fact · '+related.s,clip:related.va};
  }
  const facts=extras.filter(([re])=>re.test(words));
  if(facts.length===1&&/^(tell me|what about|more about)/.test(words))return {text:facts[0][1]};
  return {text:'I don’t know that one yet. What’s your theory?'};
}
