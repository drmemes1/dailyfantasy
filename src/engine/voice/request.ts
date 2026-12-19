export function familyRequest(input:string){
  const s=input.toLowerCase().replace(/[^a-z]+/g,' ').trim().replace(/^(.+) \1$/, '$1')
    .replace(/^(hey )?(groo|grow|grew|gru|group|guru) /,'').replace(/^(?:(?:can|could|would) you )?(?:please )?/,'').replace(/ please$/,'')
    .replace(/\bmore(?: more)+$/,'more');
  if(/^((say|read) (it|hit|that) again|repeat( that| it| the answer)?|what did you say|again|one more time)$/.test(s))return 'repeat';
  if(/^(tell (me|us) (a (little|bit|little bit) )?more( about (it|that|this))?|why( is that| is it| not)?|how( come| does that work| do you know)?|more|explain( it| that)?|i have a question|what else( do you know)?|tell (me|us) (another|one more) fact|can (i|we) (hear|learn) more)$/.test(s))return 'more';
}

// A topical question can open the current card's related recording. Never
// look up arbitrary speech online, and never send these words to the car.
export function asksAboutCard(input:string,question:string,answer:string){
  const words=(s:string)=>s.toLowerCase().replace(/[^a-z]+/g,' ').trim();
  const text=words(input).replace(/^(hey )?(groo|grow|grew|gru|group|guru) /,'');
  if(!/^(why|how|tell (me|us) more about|what about|what else about) /.test(text))return false;
  const subject=words(answer).replace(/^(the|an|a) /,'');
  const tokens=text.split(' ');
  if(subject.length>=4&&!/^(true|false|none|both|they|that|this)$/.test(subject)&&(' '+text+' ').includes(' '+subject+' '))return true;
  const terms=new Set(words(question).split(' ').filter(w=>w.length>=4&&!/^(what|which|when|where|does|that|with|have|from|this|they|their|some|most|many|about|your|called|would|could|there|more)$/.test(w)));
  return new Set(tokens.filter(t=>terms.has(t))).size>=2;
}
