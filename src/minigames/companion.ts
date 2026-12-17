// All outputs are fixed script or game IDs. Never echo, log or save passenger words.
// Never pair the breakfast choices with the retired syrup/hairbrush line.
export function choiceFollowUp(n:number){
  return n===5?'mg_rather_finish':'mg_rather_'+n+'b';
}
export function familyRequest(input:string){
  const s=input.toLowerCase().replace(/[^a-z]+/g,' ').trim()
    .replace(/^(hey )?(groo|grow|grew|gru) /,'').replace(/^(can you |could you |please )/,'').replace(/ please$/,'');
  if(/^(say (it|hit|that) again|repeat|again|one more time)$/.test(s))return 'repeat';
  if(/^(tell (me|us) more( about (it|that))?|why|how come|more|i have a question|what else)$/.test(s))return 'more';
}
const choices = [
  [/\b(dino|dinosaur|t rex|trex)\b/, /\b(space ?ship|rocket|space)\b/],
  [/\b(glitter|sneeze)\b/, /\b(bubbles?|hiccups?)\b/],
  [/\btree ?house\b/, /\b(sea|ocean|under ?water)\b/],
  [/\b(fly|flying|wings)\b/, /\b(animals?|talking|talk)\b/],
  [/\b(spaghetti|hair)\b/, /\b(pancakes?|hands)\b/],
];
export function reaction(game:string,n:number,text:string):{reply?:string;caption?:string}{
  const t=text.toLowerCase().replace(/[-]/g,' ');
  if(!t || /\b(no|not|never|neither|both|or|don't|dont|wouldn't|can't)\b/.test(t))return {};
  if(game==='rather' && choices[n-1]){
    const [a,b]=choices[n-1];
    const left=a.test(t)||/\b(first|left)\b/.test(t);
    const right=b.test(t)||/\b(second|right)\b/.test(t);
    if(left!==right)return {reply:left?'mg_rather_left':'mg_rather_right',caption:left?'First choice':'Second choice'};
  }
  if(game==='fact'){
    const yes=/\b(true|fact)\b/.test(t), no=/\b(false|fiction)\b/.test(t);
    if(yes!==no)return {caption:yes?'Vote • True':'Vote • False'};
  }
  if(game==='alien'){
    if(n===1&&/\b(cheese|eat|food|pizza|cake|pepperoni)\b/.test(t))return {reply:'mg_alien_food'};
    if(n===2&&/\b(wash|clean|brush|germs|cavities)\b/.test(t))return {reply:'mg_alien_clean'};
    if(n===5&&/\b(bark|dogs?|pets?|puppy|guard|alarm)\b/.test(t))return {reply:'mg_alien_pet'};
  }
  return {};
}

export const stopTurn=(text:string)=>/^(please )?(skip|skip it|stop game|stop the game)[.!?]?$/i.test(text.trim());

// A single connection to the next activity, with a normal draw for ambiguous answers.
export function connection(text:string):[string,number]|undefined {
  const topics:[RegExp,string,number][]=[
    [/\b(pizza|pepperoni|cheese)\b/,'alien',1],
    [/\b(dogs?|puppy|puppies|bark)\b/,'alien',5],
    [/\b(birthday|party|cake)\b/,'alien',6],
    [/\b(rocket|space ?ship|dinosaur|dino|moon)\b/,'rather',1],
    [/\b(ocean|sea|submarine|underwater|tree ?house)\b/,'rather',3],
    [/\b(bird|fly|animals?|wings)\b/,'rather',4],
    [/\b(pancakes?|spaghetti|syrup)\b/,'rather',5],
    [/\b(beach|seashell|shells)\b/,'box',6],
    [/\b(book|library|reading)\b/,'box',2],
  ];
  const hits=topics.filter(([pattern])=>pattern.test(text.toLowerCase()));
  if(hits.length===1)return [hits[0][1],hits[0][2]];
}

// Keep the entire window without recognized words. After speech ends, leave room
// for a sibling to chime in without forcing a long silent wait.
export function remaining(ms:number,elapsed:number,words:string,group=true){
  return Math.max(0,Math.min(ms-elapsed,words.trim()?(group?4200:1900):ms));
}
