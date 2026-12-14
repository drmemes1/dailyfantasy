import { localVoice } from './cues';
import { RouteArt } from './RouteArt';
import { useEffect, useRef, useState } from 'react';
import { directions, distance, duration, search, type Destination, type Route } from './route';

import type { Fix } from '../engine/world';

export function Planner({ close, start, currentFix }: { currentFix?: () => Fix | null; close: () => void; start: (r: Route) => void }) {
  const [voice, setVoice] = useState(()=>!!localVoice()), [spoken, setSpoken] = useState(true);
  useEffect(()=>{
    const check = () => setVoice(!!localVoice());
    window.speechSynthesis?.addEventListener('voiceschanged',check);
    return () => window.speechSynthesis?.removeEventListener('voiceschanged',check);
  },[]);
  const [allowed, consent] = useState(false), [text, type] = useState('');
  const [choices, results] = useState<Destination[]>([]), [route, preview] = useState<Route>();
  const [busy, working] = useState(false), [message, say] = useState('');
  const active = useRef<AbortController | null>(null);
  function reset() {
    active.current?.abort(); active.current = null;
    results([]); preview(undefined); working(false); say('');
  }
  useEffect(() => {
    const leave = () => { reset(); consent(false); type(''); };
    window.addEventListener('pagehide', leave);
    return () => { active.current?.abort(); window.removeEventListener('pagehide', leave); };
  }, []);
  async function lookup(dest?: Destination) {
    if (!allowed || busy || text.trim().length < 3) return;
    const work = new AbortController(); active.current = work;
    const timeout = setTimeout(() => work.abort(), 24000);
    working(true); say(dest ? 'Checking GPS…' : 'Looking for places…');
    let error = 'Search unavailable. Try again in a moment.';
    try {
      if (dest) {
        error = 'Allow location and wait for an accurate GPS signal while parked.';
        // Chromium can leave getCurrentPosition pending alongside the setup motion watch.
        const known = currentFix?.();
        const fix = known ? { timestamp: Date.now(), coords:{ latitude:known.lat, longitude:known.lon, accuracy:known.accuracy, speed:(known.mph ?? 0)/2.237 } } : await new Promise<GeolocationPosition>((ok, fail) => {
          const stop = () => { navigator.geolocation.clearWatch(watch); work.signal.removeEventListener('abort', cancel); };
          const cancel = () => { stop(); fail(); };
          const watch = navigator.geolocation.watchPosition(p => { stop(); ok(p); }, cancel,
            { enableHighAccuracy:true, maximumAge:0, timeout:10000 });
          work.signal.addEventListener('abort', cancel, { once:true });
        });
        if (work.signal.aborted || fix.coords.accuracy > 60 || Date.now()-fix.timestamp > 15000) throw Error();
        if ((fix.coords.speed ?? 0) > .54 || document.querySelector('#setup')?.hasAttribute('inert')) {
          error = 'Park before setting a destination.'; throw Error();
        }
        error = 'No driving route available. Try a nearby entrance or another place.';
        say('Finding a driving route…');
        const r = await directions([fix.coords.longitude,fix.coords.latitude], dest, work.signal);
        if (!work.signal.aborted) { preview(r); results([]); say(''); }
      } else {
        const found = await search(text.trim(), work.signal);
        if (!work.signal.aborted) { results(found); say(found.length ? 'Choose a destination to calculate the route.' : 'Try adding a town or ZIP code.'); }
      }
    } catch { if (active.current === work) say(error); }
    finally { clearTimeout(timeout); if (active.current === work) working(false); }
  }
  return <div className="fr-sheet" role="dialog" aria-modal="true" aria-label="Trip directions">
    <div className="fr-form" style={{fontSize:16,lineHeight:1.35}}>
      <h2>Where are we going?</h2>
      {route ? <>
        <b>{route.label}</b>
        <RouteArt route={route}/>
        {voice ? <label className="fr-tick"><input type="checkbox" checked={spoken} onChange={e=>setSpoken(e.target.checked)}/>Speak turns with this device’s English voice</label>
          : <span>Visual directions only. No on-device English voice found.</span>}
        <h2>{distance(route.metres)} · about {duration(route.seconds)}</h2>
        <span>Estimate without traffic. Follow posted signs. If you go off route, Groo pauses directions without sending another location.</span>
      </> : <>
        <span>For grown-ups while parked. Photon (Komoot) receives your search. Selecting a result sends your GPS start and destination to FOSSGIS for directions. Providers may log requests. Groo saves no route history.</span>
        <label className="fr-tick"><input id="gpsconsent" type="checkbox" autoComplete="off" checked={allowed} onChange={e=>{reset();consent(e.target.checked);}}/>Allow online directions for this trip</label>
        <label>Destination<input type="text" id="destination" autoComplete="off" spellCheck={false} placeholder="Place or address, city" maxLength={180} value={text} onChange={e=>{reset();type(e.target.value);}}
          onKeyDown={e=>{if(e.key==='Enter') void lookup();}}/></label>
        <div className="fr-btns"><button className="go" disabled={!allowed || busy || text.trim().length < 3} onClick={()=>lookup()}>Search</button></div>
        <span role="status">{message}</span>
        {choices.map((d,i)=><button type="button" className="fr-link" key={i} disabled={busy} onClick={()=>lookup(d)}>{d.label}</button>)}
      </>}
      <div className="fr-btns">
        {route && <button className="go" onClick={()=>start({...route,spoken:voice && spoken})}>Start guided ride</button>}
        {route && <button onClick={reset}>Change</button>}
        <button onClick={()=>{reset();close();}}>Cancel</button>
      </div>
      <small>© OpenStreetMap contributors · OSRM · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">Fix the map</a></small>
    </div>
  </div>;
}
