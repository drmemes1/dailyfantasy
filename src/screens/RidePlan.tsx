import {Practice} from './Practice';
import { modes, themes, library, type Plan, type Mode } from '../minigames/modes';
import { sprite } from '../minigames/field-kit';
const select={width:'100%',font:'600 17px Figtree, sans-serif',border:'1px solid #c2cadd',color:'#262545',borderRadius:14,background:'#fff',padding:'10px',minHeight:48};
export function RidePlan({plan:p,change,enabled}:{plan:Plan;change:(p:Plan)=>void;enabled:Record<string,boolean>}){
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
    <small>{p.mode==='race'?'Check your mic in Grown-ups → Test answers.':p.mode==='cruise'?'A quieter ride with fewer games.':'Passengers can play together, even without GPS.'}</small>
  </div>;
}
