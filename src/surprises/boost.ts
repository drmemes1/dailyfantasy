// A ride-local power-up. An activity, including a chest with a nested game,
// charges one facet. Nothing depends on distance, speed or a microphone.
export const BONUS=3;
export function boostMeter(pay:(key:string)=>boolean){
  const seen=new Set<string>();
  let charge=0;
  return (id:string)=>{
    if(!id||seen.has(id))return;
    seen.add(id);
    if(++charge<3)return {charge,won:false};
    charge=0;
    return {charge,won:pay('boost:'+id)};
  };
}

export const BOOST_STYLE=`
#game #counts.pill:has(.star-boost){padding:4px 14px 23px;min-width:176px;justify-content:center}
#counts .star-boost{position:absolute;left:0;right:0;bottom:5px;display:flex;gap:4px;align-items:center;justify-content:center;
  font:800 13px/16px Figtree,system-ui,sans-serif;color:#296564;white-space:nowrap;letter-spacing:.15px}
#game.mapv2 .star-boost{color:#a2eedc}
#counts .star-boost b{margin-right:3px}
#counts .star-boost svg{width:16px;height:16px;color:#7895a2;flex:none}
#counts .star-boost svg .cut{opacity:0}
#counts .star-boost svg.charged{color:#117368}
#counts .star-boost svg.charged .cut{opacity:1}
#counts .star-boost.won{color:#916000}
#game.mapv2 .star-boost.won{color:#ffdc80}
@media(prefers-color-scheme:dark){
  #game .star-boost{color:#a2eedc}
  #game .star-boost.won{color:#ffdc80}
}
#counts .star-boost.won svg{color:#c57e24}
#counts .star-boost.won .cut{fill:#ffca55}
#game.parked .star-boost.won svg{animation:facet-in .42s ease-out}
@keyframes facet-in{50%{transform:translateY(-2px) scale(1.18)}}
@media(prefers-reduced-motion:reduce){#game.parked .star-boost.won svg{animation:none}}
@media(max-width:760px){#game #counts.pill:has(.star-boost){padding:3px 9px 22px;min-width:146px}}
`;

export function boostDisplay(stage:HTMLElement,car:HTMLElement|null|undefined,pay:(key:string)=>boolean,parked:()=>boolean){
  const fill=boostMeter(pay);
  const bar=document.createElement('div');
  bar.className='star-boost';
  bar.setAttribute('role','status');
  bar.title='Answer a question, finish a game or open a chest. Three charges earn 3 extra stars.';
  bar.innerHTML='<b></b>'+(`<svg viewBox="0 0 20 20" aria-hidden="true">
    <path fill="currentColor" d="M5 2h10l5 6-10 11L0 8Z"/>
    <path class="cut" fill="#65edca" d="M5.6 3h8.8l4.2 5L10 17.5 1.4 8Z"/>
    <path fill="#fff" opacity=".55" d="M5.6 3H10L6 8H1.4Z M10 3l4 5H6Z"/>
    <path fill="#152b49" opacity=".3" d="M14 8h4.6L10 17.5Z M6 8h8l-4 9.5Z"/>
    </svg>`).repeat(3);
  stage.querySelector('#counts')?.append(bar);
  const label=bar.querySelector('b')!,facets=bar.querySelectorAll('svg');
  let charge=0,award='',won=false,timer:ReturnType<typeof setTimeout>|undefined;
  function draw(){
    bar.classList.toggle('won',won);
    label.textContent=award||'Star boost';
    bar.setAttribute('aria-label',award||('Star boost, '+charge+' of 3. '+bar.title));
    facets.forEach((f,i)=>f.classList.toggle('charged',won||charge>i));
  }
  draw();
  function flash(text:string){
    clearTimeout(timer);award=text;draw();
    timer=setTimeout(()=>{award='';won=false;car?.classList.remove('sx-glow');draw();},3600);
  }
  return {
    finish(id:string){
      const progress=fill(id);
      if(!progress)return;
      charge=progress.charge;
      if(progress.won){
        won=true;
        if(parked()&&!matchMedia('(prefers-reduced-motion: reduce)').matches)car?.classList.add('sx-glow');
        flash('Bonus +3★');
      }else draw();
    },
    receipt(key:string,amount:number,balance:number){
      const counter=stage.querySelector('#nstars');
      if(counter)counter.textContent=String(balance);
      if(amount<=0||key.startsWith('boost:')||won)return;
      const reason=key.startsWith('map:')?'Chest':key.startsWith('chest:')?'Game':key.startsWith('buddy:')?'Buddy':
        key.startsWith('star:answer:')?'Answer':key.startsWith('star:calm:')?'Calm':key.startsWith('gems:kind:')?'Kindness':'Earned';
      flash(reason+' +'+amount+'★');
    }
  };
}
