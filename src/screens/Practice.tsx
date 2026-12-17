import {useState} from 'react';
import {advanceCup,commentary,gates,startCup,track} from '../minigames/orbit';
const cards=[
  ['Which planet has spectacular rings?','Saturn','Mars'],
  ['Which animal can taste with its feet?','Butterfly','Horse'],
  ['Which planet has a moon called Europa?','Jupiter','Mars'],
  ['Which animal has three hearts?','Octopus','Shark'],
  ['What powers a solar panel?','Light','Wind'],
  ['Which is a star?','The Sun','Venus'],
  ['Which animal makes honey?','Bee','Moth'],
  ['What makes the Moon shine?','Reflected sunlight','Fire'],
  ['Which planet is the largest?','Jupiter','Earth'],
  ['Which animal uses clicks to find food?','Dolphin','Giraffe'],
];
function shuffle<T>(pool:T[]){
  const a=[...pool];
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
const deal=()=>shuffle(cards).slice(0,gates).map(([q,a,b])=>({q,a,options:shuffle([a,b])}));
export function Practice(){
  const [cup,setCup]=useState(startCup),[deck,setDeck]=useState(deal),[last,note]=useState('');
  const [previous,remember]=useState<typeof cup>();
  const turn=deck[cup.round];
  return <div style={{display:'grid',gap:10}}>
    <div dangerouslySetInnerHTML={{__html:track(cup,previous)}}/>
    <strong aria-live="polite">Crew {cup.crew} · Pip {cup.pip} · {cup.round===gates?(cup.crew>cup.pip?'Practice win!':cup.crew===cup.pip?'You tied!':'Pip wins practice!'):commentary(cup)}</strong>
    <small>Say your answers during the ride. Beat Pip to unlock a checkered wrap. Driving speed never counts.</small>
    <details><summary>Practice while parked</summary>
      {last&&<p aria-live="polite">{last}</p>}
      {turn?<><b>{turn.q}</b><div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:10}}>
        {turn.options.map(a=><button type="button" key={a} className="soft" onClick={()=>{
          const hit=a===turn.a;
          note(hit?'Boost! +3':turn.a+(cup.shield?' · Shield saved a point! +2':' · +1 for trying'));
          remember(window.matchMedia('(prefers-reduced-motion: reduce)').matches?undefined:cup);
          setCup(advanceCup(cup,hit));
        }}>{a}</button>)}</div></>:<button type="button" className="soft" onClick={()=>{remember(undefined);setDeck(deal());note('');setCup(startCup());}}>Race again</button>}
      <small style={{display:"block",marginTop:8}}>Practice scores stay here. Earn badges on a ride.</small>
    </details>
  </div>;
}
