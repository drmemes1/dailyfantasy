import { cue, speaker } from './cues';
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

export function guide(route: Route) {
  const panel = document.createElement('div');
  panel.id = 'guidance';
  panel.innerHTML = '<strong></strong><span></span>';
  document.getElementById('game')!.append(panel);
  const title = panel.querySelector('strong')!, details = panel.querySelector('span')!;
  const line = 'groo-route', voice = speaker(!!route.spoken);
  let along = 0, last = 0, done = false, map: MapView | null = null;
  function remove() {
    voice.stop(); panel.remove();
    try {
      if (map?.getSource(line)) {
        for (const id of [line,line+'-edge']) if (map.getLayer(id)) map.removeLayer(id);
        map.removeSource(line);
      }
    } catch { /* map was disposed */ }
    window.removeEventListener('pagehide',remove);
  }
  window.addEventListener('pagehide',remove);
  function update(fix: Fix | null, view: MapView | null) {
    map = view;
    // Directions still work if the car loses its WebGL context or the style reloads.
    try {
      if (!done && view && !view.getSource(line) && view.isStyleLoaded()) {
        const before = view.getStyle().layers.find(l=>l.type==='symbol')?.id;
        view.addSource(line,{type:'geojson', data:{type:'Feature',properties:{},geometry:{type:'LineString',coordinates:route.points}}});
        for (const [id,width,color] of [[line+'-edge',12,'#ffffff'],[line,7,'#4457ec']] as const) {
          view.addLayer({id,type:'line',source:line,layout:{'line-cap':'round','line-join':'round'},paint:{'line-width':width,'line-color':color}},before);
        }
      }
    } catch { map=null; }
    if (done) return;
    if (!fix || fix.accuracy > 40) {
      voice.stop();
      title.textContent = 'Waiting for GPS'; details.textContent = 'Game continues · Turns resume with GPS'; return;
    }
    const hit = match(route,[fix.lon,fix.lat],along,last ? Math.max(120,(fix.at-last)*.06) : Infinity);
    if (!hit) {
      voice.stop();
      title.textContent = 'Off route'; details.textContent = 'Return to route · No new location sent'; return;
    }
    along = hit.along; last = fix.at;
    if (hit.left < 30) {
      voice.announce(Infinity,'Your destination is nearby.');
      title.textContent = 'Destination nearby'; details.textContent = 'Guidance complete'; done = true;
      return;
    }
    const stage = cue(hit.remaining,fix.mph || 0);
    if (stage && !document.querySelector('#card.listening,#beat.listening')) {
      const ahead = hit.remaining < 9 ? '' : 'In ' + distance(hit.remaining).replace(' ft',' feet').replace(' mi',' miles') + ', ';
      voice.announce(hit.step*3+stage, ahead + hit.instruction);
    }
    title.textContent = (hit.remaining < 9 ? 'Now' : distance(hit.remaining)) + ' · ' + hit.instruction;
    const eta = new Date(Date.now()+hit.seconds*1000).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
    details.textContent = distance(hit.left) + ' left · ' + duration(hit.seconds) + ' · ETA ' + eta;
  }
  return { update, remove, speaking:voice.speaking };
}
