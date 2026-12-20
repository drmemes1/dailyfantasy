import {reaction, familyRequest, stopTurn} from './companion';

// Only these scripted replies can reach the reader. No spoken words are
// interpolated. Ambiguous votes and mixed explanations keep the normal line.
const theories:[number,RegExp,string][]=[
  [1,/\b(round|slice|slices|triangle|triangles)\b/,'A circle you can share in triangles. Is there a shape that means I get two?'],
  [1,/\b(pepperoni|toppings?|mushrooms?|pineapple)\b/,'Toppings! I was using the little circles as landing pads.'],
  [2,/\b(germs|bacteria|cavities)\b/,'So the tiny invaders hate toothbrushes. I’m promoting mine to security chief.'],
  [2,/\b(toothpaste|mint|minty|breath)\b/,'Minty breath! That explains why the captain keeps offering me toothpaste.'],
  [3,/\b(protect|safe|hurt|rocks?|sharp)\b/,'Foot armor! I need eight pairs. Where can I park all my feet?'],
  [3,/\b(warm|cold|snow|dry|rain)\b/,'A little house for each foot. Do socks count as blankets?'],
  [4,/\b(soft|comfy|comfortable|fluffy)\b/,'Soft is good. Last night I tried sleeping on the instruction manual.'],
  [4,/\b(dream|dreams|dreaming)\b/,'Do dreams come with the pillow, or do I bring my own?'],
  [5,/\b(guard|warning|protect|danger|stranger|alarm)\b/,'A furry alarm! Does the mail carrier know about this?'],
  [5,/\b(play|happy|excited|hello)\b/,'I barked hello at a dog once. We’re pen pals now.'],
  [6,/\b(wish|wishes|candles?)\b/,'One wish per birthday? I wish for more birthdays.'],
  [6,/\b(presents?|gifts?|party)\b/,'I wrapped a present in moon dust. Now I can’t find the tape.'],
  [7,/\b(rain|wet|dry)\b/,'A roof with a handle! Who holds it for the clouds?'],
  [8,/\b(hello|bye|goodbye|hi)\b/,'I waved with every arm. Now everyone thinks I’m directing traffic.'],
  [9,/\b(clean|dirty|wash|smell|stinky)\b/,'Clean socks go in pairs. Where does the missing one go?']
];
const questions=[
  ['Who gets to walk the dinosaur before breakfast?','What’s the first planet on your flight plan?'],
  ['Where would you sneeze to decorate the whole room?','Could you hiccup a bubble big enough to ride in?'],
  ['How do we get a sofa up that tree?','What happens when a whale rings the doorbell?'],
  ['Where would you fly on your very first morning?','Which animal would you interview first?'],
  ['Do you visit a hairdresser or a chef?','How would you high five someone before breakfast?']
];
export function banter(game:string,n:number,input:string){
  const words=input.toLowerCase().replace(/[’]/g,"'");
  if(!words||stopTurn(words)||familyRequest(words)||/\b(no|not|never|neither|don't|dont|wouldn't|can't)\b/.test(words))return;
  if(game==='rather'){
    const vote=reaction(game,n,words).reply;
    if(vote)return questions[n-1]?.[vote==='mg_rather_left'?0:1];
  }
  if(game==='alien'){
    const matches=theories.filter(([i,test])=>n===i&&test.test(words));
    if(matches.length===1)return matches[0][2];
  }
}
