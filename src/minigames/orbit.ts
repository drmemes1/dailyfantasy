// No GPS, elapsed time or vehicle telemetry enters the race.
export const gates=5;
export const startCup=()=>({round:0,crew:0,pip:0,shield:false});
export type Cup=ReturnType<typeof startCup>;
export function advanceCup(c:Cup,hit:boolean):Cup{
  if(c.round>=gates)return c;
  return {round:c.round+1,crew:c.crew+(hit?3:c.shield?2:1),
    pip:c.pip+[2,1,3,2,2][c.round],shield:hit&&c.round===1};
}
export function commentary(c:Cup){
  if(!c.round)return 'You’re in teal. Answer five questions to race Pip!';
  if(c.round===gates)return c.crew>c.pip?'Orbit Cup champions! Racing wrap unlocked.':c.crew===c.pip?'A photo finish! You tied Pip.':'Pip wins this time. You earned a flight badge!';
  if(c.shield)return 'Shield ready for the asteroid belt!';
  return c.crew===c.pip?'Side by side!':c.crew>c.pip?'Your crew leads!':'Pip’s ahead. The next gate is yours!';
}

// Only numerical race state and static artwork enter the SVG.
export function track(c:Cup,previous?:Cup){
  const racer=(score:number,y:number,paint:string,from=score)=>`<g transform="translate(${35+score*24} ${y})">
    ${from===score?'':'<animateTransform attributeName="transform" type="translate" from="'+(35+from*24)+' '+y+'" to="'+(35+score*24)+' '+y+'" dur=".65s" calcMode="spline" keySplines=".25 .7 .25 1" keyTimes="0;1" />'}
    <path fill="#0c1736"  d="M-24 5l6-13 19-4 18 7 9 10-14 9h-35z"/>
    <path fill="${paint}" d="M-19-4l-6-10 18 4 18 1 14 9-14 9-18 1-18 4 6-10z"/>
    <path fill="#faf3ce" d="M-18-3l-11 3 11 3zM19-3l4 3-4 3z"/>
    <ellipse rx="10" ry="7" fill="#132646"/><path d="M-6-2Q1-9 7-2" stroke="#a6eff1" fill="none" stroke-width="2"/>
    <path d="M-18-6h9M-18 6h9" stroke="#fff" stroke-width="2"/></g>`;
  return `<svg viewBox="0 0 436 145" width="100%" style="display:block;border-radius:18px" role="img" aria-label="Your crew ${c.crew}, Pip ${c.pip}. Gate ${c.round} of five">
    <rect width="436" height="145" fill="#192847"/>
    <circle cx="360" cy="52" r="47" fill="#ce8068"/><path d="M318 31q43-28 83 1l4 10h-89z" fill="#efae7a"/>
    <path d="M0 48L35 25l27 12L94 8l51 33 25-9 30 14 53-19 65 20 76-22 42 17v94H0" fill="#46547c"/>
    <path d="M0 52l50-14 53 9 20-17 37 14 103-9 27 12 50-11 48 13 48-9v90H0" fill="#283d5e"/>
    <path d="M0 50h436v76H0z" fill="#34486a"/>
    <path d="M0 49h436M0 127h436" stroke="#9bb1c4" stroke-width="3"/>
    <path d="M0 88h436" stroke="#aec2d4" stroke-dasharray="10 7"/>
    ${[0,1,2,3].map(i=>`<path d="M${405+i*6} ${50+i%2*6}v76" stroke="#fff" stroke-width="6" stroke-dasharray="6 6"/>`).join('')}
    <g font-family="sans-serif" font-weight="700" font-size="14" fill="white">
    <text x="14" y="22">ORBIT CUP</text><text x="195" y="22">GATE ${c.round} / 5</text></g>
    ${racer(c.crew,69,'#39dbbb',previous?.crew)}${racer(c.pip,107,'#ff966b',previous?.pip)}</svg>`;
}
