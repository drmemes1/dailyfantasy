import {useEffect,useState} from 'react';
import {findPlaces,places} from './finish';
import type {Destination} from './route';
import type {Fix} from '../engine/world';

export function Planner({close,start,currentFix,openMap}:{
  openMap?:()=>boolean; currentFix?:()=>Fix|null; close:()=>void; start:(d:Destination)=>void
}){
  const [expanded,expand]=useState(!openMap);
  const [text,type]=useState(''),[cursor,highlight]=useState(-1);
  const [choices,results]=useState<Destination[]>([]),[selected,preview]=useState<Destination>();
  const [message,say]=useState('');
  function reset(){results([]);highlight(-1);preview(undefined);say('');}
  useEffect(()=>{
    if(text.trim().length<3||selected)return;
    let active=true;
    const timer=setTimeout(async()=>{
      say('Looking in the local map…');
      try{
        const rows=await places();
        if(!active)return;
        const options=findPlaces(rows,text,currentFix?.());
        results(options);say(options.length?'':'No local match. Try a nearby park or town.');
      }catch{if(active)say('Map index unavailable. Try again when connected.');}
    },160);
    return ()=>{active=false;clearTimeout(timer);};
  },[text,selected,currentFix]);
  return <div className="fr-sheet" role={openMap?"search":"dialog"} aria-label="Finish line">
    <div className={expanded?"fr-form expanded":"fr-form"} style={{fontSize:16,lineHeight:1.35}}>
      <h2>Pick your finish line</h2>
      {selected?<><b>{selected.label}</b>
        <span>Play three rounds together for three bonus stars once per ride.</span>
        <button className="go" onClick={()=>start(selected)}>Start mission</button>
        <button onClick={()=>{reset();type('');}}>Change place</button></>:<>
        <div className="gps-field">
          <label htmlFor="destination">Destination</label>
          <div style={{display:'flex',gap:8,marginTop:openMap?0:6}}>
            <input type="text" role="combobox" aria-autocomplete="list" aria-expanded={!!choices.length} aria-controls="gps-options"
              aria-activedescendant={cursor>=0?'place-'+cursor:undefined} id={expanded?"destination":"map-destination"} aria-label="Search destination"
              onFocus={()=>{if(!expanded && openMap?.())expand(true);}} autoComplete="off" spellCheck={false}
              style={{flex:1,minWidth:0,width:'100%',boxSizing:'border-box'}} placeholder={expanded?"Park, town or landmark":"Pick a finish line"} enterKeyHint="search" maxLength={180}
              value={text} onChange={e=>{reset();type(e.target.value);}}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==='Escape'){e.preventDefault();if(openMap&&!choices.length)close();else {reset();type('');}return;}
                if(e.key==='Enter'){e.preventDefault();if(choices.length)preview(choices[Math.max(0,cursor)]);return;}
                if(!choices.length || (e.key!=='ArrowDown' && e.key!=='ArrowUp'))return;
                e.preventDefault();
                const next=e.key==='ArrowDown'?(cursor+1)%choices.length:cursor<=0?choices.length-1:cursor-1;
                highlight(next);
                document.getElementById('place-'+next)?.scrollIntoView({block:'nearest'});
              }}/>
          </div>
          <div role="listbox" id="gps-options" aria-label="Matching destinations" hidden={!choices.length}
            style={{maxHeight:'min(285px,42vh)',overflowY:'auto',border:'1px solid #cbd8de',borderRadius:16,marginTop:6,boxShadow:'0 6px 16px #173a4c12'}}>
            {choices.map((d,i)=>{
              const [title,...detail]=d.label.split(', ');
              return <button className="fr-link" id={'place-'+i} type="button" role="option" aria-selected={cursor===i} key={i}
                style={{width:'100%',flexDirection:'row',alignItems:'center',gap:12,padding:'12px 14px',border:0,borderRadius:0,borderBottom:'1px solid #e6ecee',background:cursor===i?'#dff3ee':'white',color:'#192a41'}}
                onClick={()=>preview(d)}>
                <svg aria-hidden="true" width="24" height="28" viewBox="0 0 24 28" style={{flexShrink:0}}>
                  <path d="M12 26S3 17 3 11a9 9 0 1 1 18 0c0 6-9 15-9 15Z" fill="#116c63"/><circle cx="12" cy="11" r="3.5" fill="white"/>
                </svg>
                <span style={{display:'grid',gap:3,overflowWrap:'anywhere'}}><b style={{fontSize:17}}>{title}</b>
                  {detail.length>0&&<small style={{fontSize:14,color:'#50637a',fontWeight:500}}>{detail.join(', ')}</small>}
                </span>
              </button>;
            })}
          </div>
        </div>
        <span role="status">{message}</span>
      </>}
      <small>Local search · Westfield to Brooklyn and Golden Gate. Straight-line distance only. Use car navigation for turns.</small>
      <div className="fr-btns"><button onClick={close}>Cancel</button></div>
    </div>
  </div>;
}
