// Answers come exclusively from this file or published trivia. No transcript in the result.
type Question={id?:string;q:string;s:string;va:string};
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
export function followup(input:string,current:Question,deck:Question[],line?:(id:string)=>string|undefined):{text:string;clip?:string}|undefined{
  const words=normalize(input).replace(/^(hey )?(groo|grew|gru|grow) /,'');
  if(!words||/^(stop|skip|no|next|next question|no thanks)$/.test(words))return;
  if(/^(repeat|again|say (it|hit|that) again|one more time)$/.test(words))return {text:current.s,clip:current.va};
  const match=deck.find(q=>normalize(q.q)===words);
  if(match)return {text:match.s,clip:match.va};
  if(/^(can you |could you |please )?(why|how come|why is that|tell (me|us) more( about (it|that))?|more|how|what else|i have a question|tell us another fact)( please)?$/.test(words)){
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
