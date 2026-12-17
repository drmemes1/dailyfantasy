import {available,trafficRoute,delayLabel} from './live';
import { localVoice } from './cues';
import { RouteArt } from './RouteArt';
import { useEffect, useRef, useState } from 'react';
import { alternateSearch, nearbyMatches, valid, directions, distance, duration, search, type Destination, type Route } from './route';

import type { Fix } from '../engine/world';

export function Planner({ close, start, currentFix, openMap }: { openMap?:()=>boolean; currentFix?: () => Fix | null; close: () => void; start: (r: Route) => void }) {
  const [voice, setVoice] = useState(()=>!!localVoice()), [spoken, setSpoken] = useState(true);
  useEffect(()=>{
    const check = () => setVoice(!!localVoice());
    window.speechSynthesis?.addEventListener('voiceschanged',check);
    return () => window.speechSynthesis?.removeEventListener('voiceschanged',check);
  },[]);
  const [expanded,expand] = useState(!openMap);
  const [live, setLive] = useState(false);
  const [allowed, consent] = useState(false), [text, type] = useState('');
  const [choices, results] = useState<Destination[]>([]), [route, preview] = useState<Route>();
  const [fallback,offerFallback]=useState(false);
  const [busy, working] = useState(false), [message, say] = useState('');
  const active = useRef<AbortController | null>(null);
  const [cursor,highlight] = useState(-1);
  const timer=useRef<number | undefined>(undefined);
  useEffect(()=>{
    if(!allowed || text.trim().length<3)return;
    timer.current=window.setTimeout(()=>void lookup(),420);
    return ()=>clearTimeout(timer.current);
  },[text,allowed]);
  function reset() {
    clearTimeout(timer.current);highlight(-1);offerFallback(false);
    active.current?.abort(); active.current = null;
    results([]); preview(undefined); working(false); say('');
  }
  useEffect(() => {
    const leave = () => { reset(); setLive(false); consent(false); type(''); };
    window.addEventListener('pagehide', leave);
    return () => { clearTimeout(timer.current); active.current?.abort(); window.removeEventListener('pagehide', leave); };
  }, []);
  const fromCar=(window as Window & {GrooTeslaImport?:()=>null|(()=>Promise<{destination:string|null;lat:number|null;lon:number|null}|null|undefined>)}).GrooTeslaImport?.();
  async function importDestination(){
    if(!fromCar||!allowed||busy||document.hidden)return;
    reset();working(true);say('Checking Tesla destination…');
    const work=new AbortController();active.current=work;
    try{
      const car=await fromCar();
      if(work.signal.aborted||document.hidden)return;
      if(!car||car.lon==null||car.lat==null||!valid([car.lon,car.lat]))throw Error();
      const label=car.destination?.trim()||'Tesla destination';
      await lookup({label,point:[car.lon,car.lat]},'Tesla destination');
    }catch{if(!work.signal.aborted)say('No Tesla destination available. Enter a place below.');}
    finally{if(active.current===work){working(false);active.current=null;}}
  }
  async function lookup(dest?: Destination, query=text, alternate=false) {
    clearTimeout(timer.current);
    if (!dest && busy) return;
    if (!dest && !alternate && choices.length) { highlight(0); document.getElementById('destination')?.focus(); return; }
    if (!allowed || query.trim().length<3 || document.hidden || document.querySelector('#setup')?.hasAttribute('inert'))return;
    active.current?.abort();
    highlight(-1);
    offerFallback(false);if(!dest)results([]);
    const work = new AbortController(); active.current = work;
    const timeout = setTimeout(() => work.abort(), dest?24000:9000);
    working(true); say(dest ? 'Checking GPS…' : 'Looking for places…');
    let error = navigator.onLine===false?'Offline. Reconnect to search for places.':
      alternate?'Backup search unavailable. Try a street address and town.':'Search unavailable. Retry or use the backup search.';
    try {
      if (dest) {
        error = 'Allow location and wait for an accurate GPS signal while parked.';
        // Chromium can leave getCurrentPosition pending alongside the setup motion watch.
        const known = currentFix?.();
        const fix = known && Date.now()-known.at<10000 ? { timestamp: known.at, coords:{ latitude:known.lat, longitude:known.lon, accuracy:known.accuracy, speed:(known.mph ?? 0)/2.237 } } : await new Promise<GeolocationPosition>((ok, fail) => {
          const stop = () => { navigator.geolocation.clearWatch(watch); work.signal.removeEventListener('abort', cancel); };
          const cancel = () => { stop(); fail(); };
          const watch = navigator.geolocation.watchPosition(p => { stop(); ok(p); }, cancel,
            { enableHighAccuracy:true, maximumAge:0, timeout:10000 });
          work.signal.addEventListener('abort', cancel, { once:true });
        });
        if (work.signal.aborted || document.hidden || fix.coords.accuracy > (live ? 30 : 60) || Date.now()-fix.timestamp > 15000) throw Error();
        if ((fix.coords.speed ?? 0) > .54 || document.querySelector('#setup')?.hasAttribute('inert')) {
          error = 'Park before setting a destination.'; throw Error();
        }
        error = 'No driving route available. Try a nearby entrance or another place.';
        say('Finding a driving route…');
        if(live)error='Live GPS unavailable. Retry or turn off Live GPS for standard directions.';
        const r = await (live?trafficRoute:directions)([fix.coords.longitude,fix.coords.latitude], dest, work.signal);
        if (!work.signal.aborted) { preview(r); results([]); say(''); }
      } else {
        const matches=await (alternate?alternateSearch:search)(query.trim(),work.signal);
        const found=nearbyMatches(matches,currentFix?.());
        if(!work.signal.aborted)offerFallback(!alternate);
        if (!work.signal.aborted) { results(found); say(found.length ? 'Choose a place for directions.' : 'Try adding a town or ZIP code.'); }
      }
    } catch { if (active.current === work){say(error);offerFallback(!dest&&!alternate&&navigator.onLine!==false);} }
    finally { clearTimeout(timeout); if (active.current === work) {working(false);active.current=null;} }
  }
  return <div className="fr-sheet" role={openMap?"search":"dialog"} aria-modal={openMap?undefined:true} aria-label="Trip directions">
    <div className={expanded?"fr-form expanded":"fr-form"} style={{fontSize:16,lineHeight:1.35}}>
      <h2>Where are we going?</h2>
      {route ? <>
        <b>{route.label}</b>
        <RouteArt route={route}/>
        {voice ? <label className="fr-tick"><input type="checkbox" checked={spoken} onChange={e=>setSpoken(e.target.checked)}/>Speak turns with this device’s English voice</label>
          : <span>Visual directions only. No on-device English voice found.</span>}
        <h2>{distance(route.metres)} · about {duration(route.seconds)}</h2>
        {route.live ? <div style={{background:'#e7f6ef',padding:14,borderRadius:16,color:'#155448'}}>
          <b>TomTom Traffic · {delayLabel(route.live.delay)}</b>
          <div>Orange and red mark reported delays. Live GPS can change your route automatically. Follow posted signs.</div>
        </div> : <span>Estimate without traffic. Follow posted signs. If you go off route, Groo pauses directions without sending another location.</span>}
      </> : <>
        <span hidden={!!openMap && allowed} style={{fontSize:15}}>Grown-ups only, while parked. Photon receives searches as you type. Standard GPS sends your start and destination to FOSSGIS when you select a place. Providers may log requests. Groo saves no trip history.</span>
        <label className="fr-tick"><input id="gpsconsent" type="checkbox" autoComplete="off" checked={allowed} onChange={e=>{
          reset();setLive(false);consent(e.target.checked);
        }}/>{openMap && allowed?'Online directions on for this trip':'Allow online directions and suggestions for this trip'}</label>
        {available && allowed && <div style={{borderRadius:16,padding:12,background:'#edf6f6'}}>
          <label className="fr-tick"><input type="checkbox" id="livegps" autoComplete="off" checked={live}
            onChange={e=>{reset();setLive(e.target.checked);}}/>Live GPS · Traffic and automatic rerouting</label>
          <small>Use TomTom instead for this trip. It receives your position and destination at selection, on missed turns and about every five minutes for traffic. TomTom may log these requests.</small>
        </div>}
        {fromCar&&allowed&&<><button type="button" disabled={busy} onClick={importDestination}>Use Tesla destination</button>
          <small>Requests your linked car’s destination through Groo and previews a separate route with the selected provider.</small></>}
        <div className="gps-field">
          <label htmlFor="destination">Destination</label>
          <div style={{display:'flex',gap:8,marginTop:openMap?0:6}}>
            <input type="text" role="combobox" aria-autocomplete="list" aria-expanded={!!choices.length} aria-controls="gps-options"
              aria-activedescendant={cursor>=0?'place-'+cursor:undefined} id={expanded?"destination":"map-destination"} aria-label="Search destination"
              onFocus={()=>{if(!expanded && openMap?.())expand(true);}} autoComplete="off" spellCheck={false}
              style={{flex:1,minWidth:0,width:'100%',boxSizing:'border-box'}} placeholder={expanded?"Place or address, city":"GPS · Set destination"} enterKeyHint="search" maxLength={180}
              value={text} onChange={e=>{reset();type(e.target.value);}}
              onKeyDown={e=>{
                if(e.nativeEvent.isComposing)return;
                if(e.key==='Escape'){e.preventDefault();if(openMap&&!choices.length)close();else reset();return;}
                if(e.key==='Enter'){e.preventDefault();void lookup(choices[cursor]);return;}
                if(!choices.length || (e.key!=='ArrowDown' && e.key!=='ArrowUp'))return;
                e.preventDefault();
                const next=e.key==='ArrowDown'?(cursor+1)%choices.length:cursor<=0?choices.length-1:cursor-1;
                highlight(next);
                document.getElementById('place-'+next)?.scrollIntoView({block:'nearest'});
              }}/>
            <button type="button" className="go" style={{padding:'0 16px',fontSize:16,width:'auto',height:52,borderRadius:15,background:'#10685f',color:'white'}} disabled={!allowed||busy||text.trim().length<3} onClick={()=>lookup()}>Search</button>
          </div>
          <div role="listbox" id="gps-options" aria-label="Matching destinations" hidden={!choices.length}
            style={{maxHeight:'min(285px,42vh)',overflowY:'auto',border:'1px solid #cbd8de',borderRadius:16,marginTop:6,boxShadow:'0 6px 16px #173a4c12'}}>
            {choices.map((d,i)=>{
              const [title,...detail]=d.label.split(', ');
              return <button className="fr-link" id={'place-'+i} type="button" role="option" aria-selected={cursor===i} key={i} disabled={busy}
                style={{width:'100%',flexDirection:'row',alignItems:'center',gap:12,padding:'12px 14px',border:0,borderRadius:0,borderBottom:'1px solid #e6ecee',background:cursor===i?'#dff3ee':'white',color:'#192a41'}}
                onClick={()=>lookup(d)}>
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
        {allowed&&fallback&&!busy&&<div style={{fontSize:14}}>
          <button type="button" className="soft" onClick={()=>lookup(undefined,text,true)}>Search OpenStreetMap instead</button>
          <small>Only if tapped, OpenStreetMap’s Nominatim receives the search text and may log it. Add the town for a specific branch.</small>
        </div>}
        <span role="status" style={{fontSize:15}}>{message || (text.trim().length>=3 && !allowed?'Allow directions to see matching places.':allowed && text.trim().length<3?'Type at least 3 characters to see places.':'')}</span>
      </>}
      <div className="fr-btns">
        {route && <button className="go" onClick={()=>start({...route,spoken:voice && spoken})}>Start guided ride</button>}
        {route && <button onClick={reset}>Change</button>}
        <button onClick={()=>{reset();close();}}>Cancel</button>
      </div>
      <small>© OpenStreetMap contributors · {live ? '© TomTom' : 'OSRM'} · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Fix the map</a></small>
    </div>
  </div>;
}
