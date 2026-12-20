import crew from '../minigames/crew-voice.json';
import {reaction, familyRequest, stopTurn} from './companion';

// Only these scripted replies can reach the reader. No spoken words are
// interpolated. Ambiguous votes and mixed explanations keep the normal line.
const theories:[number,RegExp,string][]=[
  [1,/\b(round|slice|slices|triangle|triangles)\b/,crew.mg_crew_alien1],
  [1,/\b(pepperoni|toppings?|mushrooms?|pineapple)\b/,crew.mg_crew_alien2],
  [2,/\b(germs|bacteria|cavities)\b/,crew.mg_crew_alien3],
  [2,/\b(toothpaste|mint|minty|breath)\b/,crew.mg_crew_alien4],
  [3,/\b(protect|safe|hurt|rocks?|sharp)\b/,crew.mg_crew_alien5],
  [3,/\b(warm|cold|snow|dry|rain)\b/,crew.mg_crew_alien6],
  [4,/\b(soft|comfy|comfortable|fluffy)\b/,crew.mg_crew_alien7],
  [4,/\b(dream|dreams|dreaming)\b/,crew.mg_crew_alien8],
  [5,/\b(guard|warning|protect|danger|stranger|alarm)\b/,crew.mg_crew_alien9],
  [5,/\b(play|happy|excited|hello)\b/,crew.mg_crew_alien10],
  [6,/\b(wish|wishes|candles?)\b/,crew.mg_crew_alien11],
  [6,/\b(presents?|gifts?|party)\b/,crew.mg_crew_alien12],
  [7,/\b(rain|wet|dry)\b/,crew.mg_crew_alien13],
  [8,/\b(hello|bye|goodbye|hi)\b/,crew.mg_crew_alien14],
  [9,/\b(clean|dirty|wash|smell|stinky)\b/,crew.mg_crew_alien15]
];
const questions=[
  [crew.mg_crew_vote1,crew.mg_crew_vote2],
  [crew.mg_crew_vote3,crew.mg_crew_vote4],
  [crew.mg_crew_vote5,crew.mg_crew_vote6],
  [crew.mg_crew_vote7,crew.mg_crew_vote8],
  [crew.mg_crew_vote9,crew.mg_crew_vote10]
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
