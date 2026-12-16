import { cue, speaker } from './cues';
import { delayLabel, liveUpdates } from './live';
import {routeChests} from '../surprises/missions';
import { distance, duration, match, type Route } from './route';
import type { Fix } from '../engine/world';
type MapView = {
  getSource(id:string): unknown;
  isStyleLoaded():boolean;
  addSource(id:string, source:object):void;
  addLayer(layer:object,before?:string):void;
  getStyle():{layers:{id:string; type:string}[]};
  removeLayer(id:string):void; removeSource(id:string):void; getLayer(id:string):unknown;
};

let revision=0;
export function guide(route: Route, end?:()=>void) {
  const panel = document.createElement('div');
  panel.id = 'guidance';
  panel.innerHTML = '<strong></strong><span></span>';
  document.getElementById('game')!.append(panel);
  const title = panel.querySelector('strong')!, details = panel.querySelector('span')!;
  const line = 'groo-route', updates = liveUpdates();
  let voice = speaker(!!route.spoken), candidate:Route|undefined, removed=false;
  let version=++revision,matched=false;
  let along = 0, last = 0, done = false, map: MapView | null = null;
  let finish:ReturnType<typeof setTimeout>|undefined;
  function erase() {
    try {
      if (map?.getSource(line)) {
        for (const id of [line+'-traffic',line,line+'-edge']) if (map.getLayer(id)) map.removeLayer(id);
        map.removeSource(line);
      }
    } catch { /* map was disposed */ }
  }
  function pause(){if(document.hidden){updates.cancel();candidate=undefined;voice.stop();}}
  function remove() {
    removed=true;clearTimeout(finish);updates.stop();candidate=undefined;
    voice.stop();panel.remove();erase();map=null;
    window.removeEventListener('pagehide',remove);
    document.removeEventListener('visibilitychange',pause);
  }
  document.addEventListener('visibilitychange',pause);
  window.addEventListener('pagehide',remove);
  function draw(view:MapView|null) {
    try {
      if (!view || view.getSource(line) || !view.isStyleLoaded()) return;
      const before = view.getStyle().layers.find(l=>l.type==='symbol')?.id;
      const feature=(coordinates:Route['points'],color:string)=>({type:'Feature',properties:{color},geometry:{type:'LineString',coordinates}});
      const features=[feature(route.points,'')];
      for(const s of route.live?.sections??[])features.push(feature(route.points.slice(s.start,s.end+1),s.color));
      view.addSource(line,{type:'geojson',data:{type:'FeatureCollection',features}});
      const layout={'line-cap':'round','line-join':'round'};
      for (const [id,width,color] of [[line+'-edge',12,'#ffffff'],[line,7,route.live?'#087658':'#4457ec']] as const) {
        view.addLayer({id,type:'line',source:line,layout,paint:{'line-width':width,'line-color':color}},before);
      }
      if(route.live)view.addLayer({id:line+'-traffic',type:'line',source:line,layout,
        filter:['!=',['get','color'],''],paint:{'line-width':7,'line-color':['get','color']}},before);
    } catch { erase(); }
  }
  function update(fix: Fix | null, view: MapView | null) {
    if (done||removed) return;
    map=view;
    draw(view);
    if (!fix || fix.accuracy > 40 || document.hidden) {
      voice.stop();updates.cancel();candidate=undefined;
      matched=false;title.textContent = 'Waiting for GPS'; details.textContent = 'Game continues · Turns resume with GPS'; return;
    }
    const point:[number,number]=[fix.lon,fix.lat];
    let hit = match(route,point,along,last ? Math.max(120,(fix.at-last)*.06) : Infinity);
    if(candidate){
      // Never switch to a stale result or a road the car has already passed.
      const fresh=match(candidate,point,0,1000);
      if(fresh && candidate.live && Date.now()-candidate.live.checked<10000 && fix.accuracy<=30){
        erase();voice.stop();
        version=++revision;route={...candidate,spoken:route.spoken};voice=speaker(!!route.spoken);hit=fresh;draw(view);
      }
      candidate=undefined;
    }
    if (hit && hit.left < 30) {
      updates.stop();erase();done=true;
      voice.announce(Infinity,'Your destination is nearby.');
      title.textContent = 'Destination nearby'; details.textContent = 'Guidance complete';
      finish=setTimeout(end??remove,6500);return;
    }
    if(route.live)updates.tick(route,fix,hit?.remaining??null,r=>{candidate=r;});
    if (!hit) {
      voice.stop();
      matched=false;title.textContent = updates.busy()?'Finding a new route…':'Off route';
      details.textContent = !route.live?'Return to route · No new location sent':
        updates.failed()||navigator.onLine===false?'Rerouting unavailable · Follow signs':'Checking GPS · Follow signs';
      return;
    }
    matched=true;along = hit.along; last = fix.at;
    const stage = cue(hit.remaining,fix.mph || 0);
    if (stage && !document.querySelector('#card.listening,#beat.listening')) {
      const ahead = hit.remaining < 9 ? '' : 'In ' + distance(hit.remaining).replace(' ft',' feet').replace(' mi',' miles') + ', ';
      voice.announce(hit.step*3+stage, ahead + hit.instruction);
    }
    title.textContent = (hit.remaining < 9 ? 'Now' : distance(hit.remaining)) + ' · ' + hit.instruction;
    const eta = new Date(Date.now()+hit.seconds*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
    const stale=route.live && (updates.failed()||Date.now()-route.live.checked>360000||navigator.onLine===false);
    const traffic=route.live?' · TomTom · '+(stale?'Last estimate':delayLabel(route.live.delay)):'';
    details.textContent = distance(hit.left) + ' left · ' + duration(hit.seconds) + ' · ETA ' + eta + traffic;
  }
  return { update, remove, chests:()=>matched&&!removed&&!done?routeChests(route,along,version):[], speaking:()=>voice.speaking() };
}
