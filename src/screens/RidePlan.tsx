import {useState} from 'react';
import {sampleCards} from '../minigames/family-deck';
import {Practice} from './Practice';
import { modes, themes, library, type Plan, type Mode } from '../minigames/modes';
import { sprite } from '../minigames/field-kit';
const select={width:'100%',font:'600 17px Figtree, sans-serif',border:'1px solid #c2cadd',color:'#262545',borderRadius:14,background:'#fff',padding:'10px',minHeight:48};
function FamilyCards({text,enabled}:{text:(id:string)=>string|undefined;enabled:Record<string,boolean>}){
  const [deck]=useState(()=>{
    const a=sampleCards(text,enabled);
    for(let i=a.length-1;i>0;i--){
      const j=Math.floor(Math.random()*(i+1));
      [a[i],a[j]]=[a[j],a[i]];
    }
    return a;
  });
  const [index,next]=useState(0),[reveal,flip]=useState(false);
  const card=deck[index];
  if(!card)return null;
  return <details id="family-cards"><summary>Try family questions while parked</summary>
    <div style={{background:'#e6f3ed',padding:18,borderRadius:20,display:'grid',gap:12}}>
      <small>{card.game==='chat'?'Family stories':'Would you rather?'} · {index+1} / {deck.length}</small>
      <strong style={{fontSize:22}}>{card.q}</strong>
      {reveal?<span>{card.a}</span>:<button type="button" className="soft" onClick={()=>flip(true)}>Follow-up</button>}
      <button type="button" className="go" onClick={()=>{next((index+1)%deck.length);flip(false)}}>
        {index+1===deck.length?'Start over':'Next question'}</button>
    </div></details>;
}
export function RidePlan({plan:p,change,enabled,text}:{text?:(id:string)=>string|undefined;plan:Plan;change:(p:Plan)=>void;enabled:Record<string,boolean>}){
  const art={race:'alien',adventure:'compass',mystery:'mystery',show:'crystal',expedition:'dinosaur',story:'alien',cruise:'fossil'}[p.mode];
  return <div className="fr-card">
    <div style={{display:'flex',gap:14,alignItems:'center'}}>
      <span aria-hidden="true" style={{...sprite(art),width:64,height:64,flexShrink:0}}/>
      <label style={{flex:1,minWidth:0}}>Ride mode
        <select id="ride-mode" style={select} value={p.mode} onChange={e=>change({...p,mode:e.target.value as Mode,game:''})}>
          {Object.entries(modes).map(([id,title])=><option key={id} value={id}>{title}</option>)}
        </select>
      </label>
    </div>
    {p.mode==='expedition' && <select style={select} aria-label="Expedition theme" value={p.theme} onChange={e=>change({...p,theme:e.target.value})}>
      {themes.map(t=><option key={t}>{t}</option>)}</select>}
    {p.mode==='race' && <Practice/>}
    {p.mode!=='race' && p.mode!=='cruise' && <select style={select} id="first-game" aria-label="First game" value={p.game} onChange={e=>change({...p,game:e.target.value})}>
      <option value="">Surprise us</option>
      {Object.entries(library).filter(([id])=>enabled[id]!==false).map(([id,title])=><option key={id} value={id}>{title}</option>)}
    </select>}
    {text&&p.mode==='adventure'&&<FamilyCards text={text} enabled={enabled}/>}
    <small>{p.mode==='race'?'Check your mic in Grown-ups → Test answers.':p.mode==='cruise'?'A quieter ride with fewer games.':'Passengers can play together, even without GPS.'}</small>
  </div>;
}
