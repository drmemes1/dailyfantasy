import {water} from './harbor';
import {addDiorama} from "./diorama";
export { visitors } from './wildlife';
import { attachWildlife, wildlifeCSS } from './wildlife';
// The sharper map (flag map_style_v2), built into mapstyle.js and fetched by map.js only when the flag is on, so the
// first map and the start-up scripts are unchanged without it. It builds a MapLibre style from world.json (palette2 and
// bridges), draws its small pictures on the device at twice the screen's pixels, and runs the few slow touches the
// style cannot: the 3D scene, one moon reflection, the headlight beam and labels kept clear of the card.
// Nothing here talks to a server. Everything is drawn from the map tiles the game already has.

import { bridgesFrom, type Line } from './bridges';
import { attachLandmarks, loadPack } from './landmarks';
export { attachLandmarks, loadPack, tierFor, near as landmarkNear } from './landmarks';

declare const Flags: { on(k: string): boolean } | undefined;
const flag = (k: string) => typeof Flags !== 'undefined' && !!Flags?.on(k);
/** Is the sharper map on (flag map_style_v2)? map.js asks this, so the flag check lives here, not in the start-up scripts. */
export const on = () => flag('map_style_v2');

type P = Record<string, string | number>;
export interface Opts { world: any; mode: 'day' | 'night'; simple: boolean; attribution: string; glyphs?: string }
type Expr = unknown[];

const c = (p: P, k: string) => String(p[k]);
// Widths in screen pixels by zoom. At driving zoom (16 to 17) a big road is about one and a half times the car's
// width (the car is about 42 pixels across), a street a little under one car, so roads read as roads.
const W = {
  major: [10,1.2,12,4,14, 12, 15, 30, 16, 58, 17, 64, 18, 110],
  minor: [10,.3,12,1.45,14, 5, 15, 14, 16, 32, 17, 38, 18, 70],
  service: [10,.1,12,.35,14, 1.5, 15, 5, 16, 14, 17, 20, 18, 34],
};
const zoomed = (stops: number[], k = 1, add = 0): Expr => ['interpolate', ['exponential', 1.6], ['zoom'], ...stops.flatMap((v, i) => (i % 2 ? [v * k + add*Math.min(1,v/6)] : [v]))];
// One zoom curve whose value at each stop depends on the road's class (MapLibre allows only one zoom curve per value).
const byClass = (add = 0): Expr => ['interpolate', ['exponential', 1.6], ['zoom'], ...W.major.flatMap((v, i): unknown[] => (i % 2 ? [['match', ['get', 'class'], MAJOR, v + add, MINOR, W.minor[i] + add, W.service[i] + add]] : [v]))];
const MAJOR = ['motorway', 'trunk', 'primary'], MINOR = ['secondary', 'tertiary', 'minor'], SERVICE = ['service'];
const ROADS = new Set([...MAJOR, ...MINOR, ...SERVICE]);
const cls = (list: string[]): Expr => ['in', ['get', 'class'], ['literal', list]];
const bridge: Expr = ['==', ['get', 'brunnel'], 'bridge'], notBridge: Expr = ['!=', ['get', 'brunnel'], 'bridge'], notTunnel: Expr = ['!=', ['get', 'brunnel'], 'tunnel'];

/** A bridge's colour: its landmark record's if it lies inside one, else steel grey. */
function bridgeColour(world: any, p: P, k = 1): Expr | string {
  const tone = (hex: string) => (k === 1 ? hex : darker(hex, k));
  const list = (world.bridges || []).filter((b: any) => Array.isArray(b.area) && b.area.length > 3 && /^#[0-9a-f]{6}$/i.test(b.colour));
  if (!list.length) return tone(c(p, 'steel'));
  return ['case', ...list.flatMap((b: any) => [['within', { type: 'Polygon', coordinates: [b.area] }], tone(b.colour)]), tone(c(p, 'steel'))];
}
const darker = (hex: string, k = 0.75) => '#' + [1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

export function style(o: Opts) {
  const { world, mode, simple } = o, night = mode === 'night';
  const p:P={...world.palette2[mode]};
  const L: any[] = [];
  const src = (layer: string, filter: Expr, extra: any) => L.push({ source: 'osm', 'source-layer': layer, filter, ...extra });
  const road = (id: string, filter: Expr, width: Expr, color: string | Expr, extra: any = {}) =>
    src('transportation', filter, { id, type: 'line', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, ...extra } });
  const bc = bridgeColour(world, p);
  if(!night&&!simple)Object.assign(p,{land:'#adce8f',park:'#7dbf7e',meadow:'#99cd76',road:'#586b82',minor:'#798997',minorCasing:'#ede7d4',building:'#deccac'});

  L.push({ id: 'land', type: 'background', paint: { 'background-color': c(p, 'land') } });
  // A tile of miniature shrubs, tufts and flowers. Roads, water and buildings
  // cover this decorative texture. It never becomes an interactive point of interest.
  if (!simple) L.push({id:'garden', type:'background',minzoom:14,
    paint:{'background-pattern':'m2garden-'+mode,'background-opacity':['interpolate',['linear'],['zoom'],14,0,15.6,1]}});
  src('landuse',cls(['commercial','retail','industrial']),{id:'district',type:'fill',paint:{
    'fill-color':night?'#354455':'#E3D5BF','fill-opacity':0.74}});
  src('landcover', cls(['grass', 'farmland', 'wetland']), { id: 'meadow', type: 'fill', paint: { 'fill-color': c(p, 'meadow') } });
  if (!simple) src('landcover', cls(['grass','farmland']), {
    id:'flowers', type:'fill', minzoom:15, paint:{'fill-pattern':'m2field-'+mode}
  });
  src('landcover', cls(['sand']), { id: 'sand', type: 'fill', paint: { 'fill-color': c(p, 'sand') } });
  src('landcover', cls(['wood', 'forest']), { id: 'wood', type: 'fill', paint: { 'fill-color': c(p, 'park') } });
  src('park', ['all'], { id: 'park', type: 'fill', paint: { 'fill-color': c(p, 'park') } });
  if(!simple){
    // A single Mercator image made from USGS heights. It shades the land only:
    // water, tracks and roads above it retain their exact surveyed positions.
    L.push({id:'relief',source:'ridges',type:'raster',paint:{
      'raster-opacity':['interpolate',['linear'],['zoom'],10,night?.42:.85,14,night?.54:1,17,night?.24:.63,19,0],
      'raster-fade-duration':0}});
    src('landuse',cls(['pitch','playground','cemetery','school','hospital','university','parking']),{
      id:'grounds',type:'fill',paint:{'fill-color':['match',['get','class'],
        ['pitch','playground','cemetery'],night?'#2f6656':'#85cd98',
        'parking',night?'#48556d':'#c5c7be',night?'#544859':'#edc9ad'],'fill-opacity':.75}});
    src('landuse',cls(['pitch']),{id:'pitch-lines',type:'line',minzoom:15,
      paint:{'line-color':night?'#5b9186':'#fff9d9','line-width':1.6}});
    src('landcover',cls(['wood','forest']),{id:'grove-edge',type:'line',minzoom:12,paint:{
      'line-color':night?'#122b39':'#317954','line-width':14,'line-blur':12,'line-opacity':.34}});
  }
  // The canopy texture is transparent between groves.
  if (!simple) for (const layer of ['park', 'landcover'])
    src(layer, layer === 'park' ? ['all'] : cls(['wood', 'forest']), { id: 'trees-' + layer, type: 'fill', minzoom: 13, paint: { 'fill-pattern': 'm2trees-' + mode, 'fill-opacity':['interpolate',['linear'],['zoom'],15.5,.9,16.5,.13] } });
  if(!simple){
    src('water',['all'],{id:'bank',type:'line',minzoom:12,paint:{
      'line-color':night?'#10253c':'#478772','line-opacity':.67,'line-blur':3,
      'line-width':['interpolate',['linear'],['zoom'],12,3,15,12,17,22]}});
    src('waterway',['all'],{id:'creek-edge',type:'line',minzoom:14,paint:{
      'line-color':night?'#316583':'#599881','line-width':['interpolate',['linear'],['zoom'],14,3,17,16]}});
  }
  src('water', ['all'], { id: 'water', type: 'fill', paint: { 'fill-color': simple?c(p,'water'):night?'#193c62':'#40afc9' } });
  // Wave texture, kept below road decks and bank highlights.
  if (!simple) src('water', ['all'], { id: 'glints', type: 'fill', minzoom: 12, paint: { 'fill-pattern': 'm2glint-' + mode } });

  // Feather the shallows under a thin, bright waterline.
  if (!simple) src('water', ['all'], { id: 'shallows', type: 'line', paint: {
    'line-color': night?'#347fa2':'#76efdc', 'line-width': ['interpolate', ['linear'], ['zoom'], 13, 7, 17, 69],
    'line-blur': 48, 'line-opacity': 0.69 } });
  src('water', ['all'], { id: 'shore', type: 'line', paint: { 'line-color': c(p, 'shore'), 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 3, 15, 7, 17, 5], 'line-blur': 3 } });
  // Two strokes give shores a cut-paper edge above a softly lit bank.
  if(!simple)src('water',['all'],{id:'water-rim',type:'line',minzoom:14,paint:{
    'line-color':night?'#76b7ce':'#fff6cf','line-opacity':night?.45:.82,
    'line-width':['interpolate',['linear'],['zoom'],14,.7,17,2.4]}});
  src('waterway', ['all'], { id: 'river', type: 'line', layout: { 'line-cap': 'round' }, paint: { 'line-color': c(p, 'water'), 'line-width': ['interpolate', ['exponential', 1.6], ['zoom'], 12, 1, 17, 10] } });
  if (!simple) {
    road('pier', cls(['pier']), zoomed(W.service), c(p, 'sand'));
    road('path', ['all', cls(['path', 'track']), notTunnel], ['interpolate', ['linear'], ['zoom'], 14, 0.6, 17, 2.5], c(p, 'path'), { 'line-dasharray': [2, 1.5] });
    road('sleepers',['all',cls(['rail']),notTunnel],zoomed(W.service,.45),night?'#736375':'#917966',
      {'line-dasharray':[.25,.45],'line-opacity':.8});
    road('rail', ['all', cls(['rail', 'transit']), notTunnel], ['interpolate', ['linear'], ['zoom'], 14, 0.8, 17, 2.5], c(p, 'rail'));
    road('tunnel', ['all', cls([...MAJOR, ...MINOR]), ['==', ['get', 'brunnel'], 'tunnel']], zoomed(W.minor, 0.6), c(p, 'casing'), { 'line-opacity': 0.35 });
  }

  // Roads on land: a darker casing and a lighter centre.
  const onLand = (list: string[]): Expr => ['all', cls(list), notBridge, notTunnel];
  if (!simple) {
    road('curb-shadow', ['all',cls([...MINOR,...MAJOR]),notBridge,notTunnel],
    byClass(9),c(p,'shadow'),{'line-opacity':night?0.33:0.18,'line-translate':[-1,2],'line-translate-anchor':'viewport'});
    L[L.length-1].minzoom=14;
  }
  road('service-case', onLand(SERVICE), zoomed(W.service, 1, 2), c(p, 'minorCasing'), { 'line-opacity': simple ? 0 : 1 });
  road('minor-case', onLand(MINOR), zoomed(W.minor, 1, 6), c(p, 'minorCasing'));
  road('major-case', onLand(MAJOR), zoomed(W.major, 1, 8), c(p, 'casing'));
  road('service', onLand(SERVICE), zoomed(W.service), c(p, 'minor'), { 'line-opacity': simple ? 0 : 1 });
  road('minor', onLand(MINOR), zoomed(W.minor), c(p, 'minor'));
  road('major', onLand(MAJOR), zoomed(W.major), c(p, 'road'));
  road('street-stitches',onLand(MINOR),['interpolate',['linear'],['zoom'],15,1,17,1.65],
    night?'#C9D5E0':'#FAF8ED',{'line-opacity':['interpolate',['linear'],['zoom'],15,0,16.6,0.82],'line-dasharray':[5,7]});
  road('centre', onLand(MAJOR), ['interpolate', ['linear'], ['zoom'], 15, 1, 17, 2.5], c(p, 'centre'), { 'line-dasharray': [5, 6], 'line-opacity': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.6, 1] });

  // Bridges drawn as bridges: a shadow on the water, a deck in the bridge's colour, cables along both sides, towers
  // across it and lamps at night. The deck comes from bridges.ts (source m2bridges), which joins a bridge drawn as two
  // carriageways into one deck as wide as both; the road surfaces are the map's own lines, drawn on top of it.
  const isBridge = (list: string[]): Expr => ['all', cls(list), bridge];
  const allRoads = [...MAJOR, ...MINOR, ...SERVICE];
  // The deck's width at each zoom: the road's width, plus the gap between two carriageways, plus `add` pixels.
  const deckW = (k = 1, add = 16): Expr => ['interpolate', ['exponential', 1.6], ['zoom'], ...W.major.flatMap((v, i): unknown[] => (i % 2 ? [['*', k,
    ['+', ['match', ['get', 'class'], MAJOR, v, MINOR, W.minor[i], W.service[i]], add, ['*', ['get', 'sep17'], 2 ** (W.major[i - 1] - 17)]]]] : [v]))];
  const deckLine = (id: string, filter: Expr, width: Expr, color: unknown, paint: any = {}) =>
    L.push({ id, source: 'm2bridges', type: 'line', filter, layout: { 'line-cap': 'butt', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': width, ...paint } });
  const line: Expr = ['==', ['geometry-type'], 'LineString'], any: Expr = line, big: Expr = ['all', line, ['any', cls(MAJOR), ['get', 'merged']]];
  road('bridge-deck', isBridge(allRoads), byClass(16), bc as any, {});   // until the joined decks are ready
  deckLine('bridge-shadow', any, deckW(), c(p, 'shadow'), { 'line-opacity': Number(p.shadowOpacity) || 0.2, 'line-translate': [14, 10], 'line-translate-anchor': 'viewport', 'line-blur': 3 });
  deckLine('bridge-deck2', any, deckW(), bc);
  if (!simple) for (const side of [-1, 1])
    deckLine('bridge-cable' + (side < 0 ? 'L' : 'R'), big, ['interpolate', ['linear'], ['zoom'], 14, 0.6, 17, 2.5], bridgeColour(world, p, 0.72),
      { 'line-offset': deckW(side * 0.5, 10), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.5, 0.9] });
  road('bridge-road', isBridge(allRoads), byClass() as any, c(p, 'road'));
  road('bridge-centre', isBridge(MAJOR), ['interpolate', ['linear'], ['zoom'], 15, 1, 17, 2.5], c(p, 'centre'), { 'line-dasharray': [5, 6] });
  // One pair of towers on a long bridge (see bridges.ts), each square across the whole deck.
  if (!simple) L.push({ id: 'bridge-towers', source: 'm2bridges', type: 'symbol', filter: ['==', ['get', 'tower'], true], minzoom: 14.5, layout: {
    'icon-image': 'm2tower', 'icon-rotate': ['get', 'rot'], 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'map',
    'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-size': deckW(1 / 100, 36) }, paint: { 'icon-color': bc } });
  // Lamps along both edges of a bridge at night: round dots on a dashed line, with a soft glow.
  if (night && !simple) for (const side of [-1, 1]) {
    deckLine('bridge-glow' + side, big, ['interpolate', ['linear'], ['zoom'], 15, 8, 17, 18], c(p, 'lamp'), { 'line-offset': deckW(side * 0.5, 2), 'line-dasharray': [0, 5], 'line-opacity': 0.18 });
    L[L.length - 1].layout['line-cap'] = 'round';
    deckLine('bridge-lamps' + side, big, ['interpolate', ['linear'], ['zoom'], 15, 3, 17, 6.5], c(p, 'lamp'), { 'line-offset': deckW(side * 0.5, 2), 'line-dasharray': [0, 14] });
    L[L.length - 1].layout['line-cap'] = 'round';
  }

  // Buildings: raised to most of their real height (the map's heights where it has them, 6 m where not), with a 1 px edge
  // and a soft shadow on the ground that falls the same way as the car's. The simple map (and slow screens) keeps them flat.
  const h: Expr = ['coalesce', ['get', 'render_height'], 6];
  if (simple) src('building', ['all'], { id: 'building', type: 'fill', minzoom: 14, paint: { 'fill-color': c(p, 'building'), 'fill-outline-color': c(p, 'buildingEdge') } });
  else {
    src('building', ['all'], { id: 'building-shadow', type: 'fill', minzoom: 15, paint: { 'fill-color': c(p, 'shadow'),
      'fill-opacity': Math.min(0.4, (Number(p.shadowOpacity) || 0.2) * 1.3), 'fill-translate': [-9, 7], 'fill-translate-anchor': 'viewport', 'fill-antialias': false } });
    src('building',['all'],{id:'foundation',type:'fill',minzoom:15,paint:{
      'fill-color':c(p,'shadow'),'fill-opacity':night?.32:.22,
      'fill-translate':[-3,3],'fill-translate-anchor':'viewport'}});
    src('building', ['all'], { id: 'building-edge', type: 'line', minzoom: 15, paint: { 'line-color': c(p, 'buildingEdge'), 'line-width': 1 } });
    const house=['!', ['has','pylon']];
    src('building',house,{id:'building',type:'fill-extrusion',minzoom:15,paint:{
      'fill-extrusion-pattern':night?'m2windows-night':['case',['>=',h,25],'m2glass-day','m2windows-day'],
      'fill-extrusion-height': ['*', ['min', h, 80], 0.85], 'fill-extrusion-base': ['*', ['min', ['coalesce', ['get', 'render_min_height'], 0], 80], 0.85],
      'fill-extrusion-opacity': 1, 'fill-extrusion-vertical-gradient': true } });
    src('building',['has','pylon'],{id:'stone-pylons',type:'symbol',minzoom:14,layout:{
      'icon-image':['match',['get','pylon'],'#d8d5ca','m2arch-stone','m2arch-steel'],
      'icon-anchor':'bottom','icon-size':['interpolate',['exponential',1.55],['zoom'],14,.22,16,.74,18,1.46],
      'icon-allow-overlap':true,'icon-ignore-placement':true}});
    const roof=['*',['min',h,80],.85];
    src('building',house,{id:'roofs',type:'fill-extrusion',minzoom:15,paint:{
      'fill-extrusion-height':['+',roof,.45],'fill-extrusion-base':roof,
      'fill-extrusion-color':['case',['>=',h,30],night?'#536780':'#99c1cc',
        ['match',['%', ['round',['*',h,3]],5],1,c(p,'buildingEdge'),2,c(p,'sand'),c(p,'building')]]}});

  }

  // Lamps along motorways at night (a bridge's own lamps are drawn with its deck).
  if (night && !simple) {
    for (const [id, filter, spacing, off] of [['lamps-road', onLand(['motorway', 'trunk']), 110, 3]] as [string, Expr, number, number][])
      for (const side of [-1, 1]) src('transportation', filter, { id: id + side, type: 'symbol', minzoom: 15, layout: {
        'symbol-placement': 'line', 'symbol-spacing': spacing, 'icon-image': 'm2lamp', 'icon-rotation-alignment': 'map', 'icon-pitch-alignment': 'viewport',
        'icon-allow-overlap': true, 'icon-ignore-placement': true, 'icon-offset': ['interpolate', ['exponential', 1.6], ['zoom'], ...W.major.flatMap((v, i): unknown[] => (i % 2 ? [['literal', [0, side * (v / 2 + off)]]] : [v]))] } });
  }

  // Place names on a pill: white with dark text by day, dark with light text by night. Road and water names keep a halo.
  (world.labels || []).forEach((lab: any, n: number) => {
    if (simple && !lab.simple) return;
    const filter: Expr = ['all', ['has', 'name']];
    if (lab.classes) filter.push(cls(lab.classes));
    if (lab.layer === 'transportation_name') filter.push(notBridge, ['!', ['in', 'Bridge', ['get', 'name']]]);   // a name never lies across a bridge's deck (the map merges names across bridges)
    const pill = lab.layer === 'place';
    const layout: any = { 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name_en'], ['get', 'name']], 'text-font': ['Nunito Bold'], 'text-size': lab.size || 14,
      'text-max-width': 9, 'text-padding': 24, 'text-pitch-alignment': 'viewport', 'text-letter-spacing': 0.02 };
    if (lab.along) Object.assign(layout, { 'symbol-placement': 'line', 'symbol-spacing': 460, 'text-rotation-alignment': 'map', 'text-keep-upright': true });
    else layout['text-rotation-alignment'] = 'viewport';
    if (pill) Object.assign(layout, { 'icon-image': 'm2pill-' + mode, 'icon-text-fit': 'both', 'icon-text-fit-padding': [5, 12, 5, 12], 'icon-rotation-alignment': 'viewport', 'icon-pitch-alignment': 'viewport' });
    const street = lab.layer==='transportation_name';
    const colour = street?'#ffffff':lab.layer === 'water_name' || lab.layer === 'waterway' ? c(p, 'waterLabel') : c(p, 'label');
    L.push({ id: 'label' + n, type: 'symbol', source: 'osm', 'source-layer': lab.layer, filter, minzoom: lab.minzoom || 0, layout,
      paint: pill ? { 'text-color': colour } : { 'text-color': colour, 'text-halo-color': street?'#465B70':c(p, 'halo'), 'text-halo-width': 2, 'text-halo-blur': 0.5 } });
  });
  return {
    version: 8, glyphs: o.glyphs ?? new URL('vendor/glyphs/', location.href).href + '{fontstack}/{range}.pbf',
    sources: { ...(!simple?{ridges:{type:'image',url:'assets/atlas/ridges.webp',
      coordinates:[[-74.44,40.82],[-73.84,40.82],[-73.84,40.52],[-74.44,40.52]]}}:{}), osm: { type: 'vector', tiles: ['trt://{z}/{x}/{y}'], maxzoom: 14, attribution: o.attribution }, m2bridges: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } },
    sky: { 'sky-color': c(p, 'sky'), 'horizon-color': c(p, 'sky'), 'fog-color': c(p, 'sky'), 'sky-horizon-blend': 0.8, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.85 },
    // sunlight (moonlight at night) from the upper right of the screen: lit walls and shaded walls give buildings depth
    light: { anchor: 'viewport', color: '#ffffff', intensity: night ? 0.25 : 0.4, position: [1.5, 60, 35] },
    layers: L,
  };
}

// ------------------------------------------------------------------ the small pictures, drawn at twice the pixels
const PR = 2;
function canvas(w: number, h: number) { const el = document.createElement('canvas'); el.width = w * PR; el.height = h * PR; const g = el.getContext('2d')!; g.scale(PR, PR); return { el, g }; }
const data = (k: { el: HTMLCanvasElement; g: CanvasRenderingContext2D }) => k.g.getImageData(0, 0, k.el.width, k.el.height);
// A tiny seeded generator so the pictures look the same every time (the game's own seeded randomness is for play).
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

/** One small picture for the style, by its id, or null if the id is not one of ours. */
export function image(id: string, world: any, shift = 0): { data: ImageData; pixelRatio: number; sdf?: boolean; stretchX?: any; stretchY?: any; content?: any } | null {
  const [kind, mode] = id.split('-'), p: P = world.palette2[mode === 'night' ? 'night' : 'day'];
  if(kind==='m2field'){
    const k=canvas(192,192), g=k.g, random=seeded(915);
    for(let i=0;i<42;i++){
      const x=5+random()*182,y=6+random()*180;
      g.strokeStyle=mode==='day'?'#73ac5990':'#47978680';
      g.lineWidth=1.4;
      g.beginPath();g.moveTo(x-3,y-2);g.lineTo(x,y+2);g.lineTo(x+2,y-3);g.stroke();
      if(i%3===0){
        g.fillStyle=mode==='night'?'#bbdbba80':i%2?'#fffce7':'#f8c34d';
        for(const dx of [-3,1,4]){
          g.beginPath();g.arc(x+dx,y-4*random(),1.65,0,Math.PI*2);g.fill();
        }
      }
    }
    return {data:data(k),pixelRatio:PR};
  }
  if(kind==='m2garden'){
    const k=canvas(384,384),g=k.g,r=seeded(78),dark=mode==='night';
    const oval=(x:number,y:number,w:number,h:number,fill:string)=>{
      g.fillStyle=fill;g.beginPath();g.ellipse(x,y,w,h,0,0,2*Math.PI);g.fill();
    };
    for(let i=0;i<92;i++){
      const x=8+r()*368,y=8+r()*368;
      g.globalAlpha=.29;
      g.strokeStyle=dark?'#689084':'#77AB64';g.lineWidth=1.6;g.lineCap='round';
      g.beginPath();g.moveTo(x-3,y-2);g.lineTo(x,y+2);g.lineTo(x+2,y-3);g.stroke();
      if(i%4===0){
        g.globalAlpha=dark ? .3 : .86;
        for(const dx of [-4,0,4])oval(x+dx,y-r()*5,1.65,2,i%3?'#fffbe5':'#ecad46');
      }
    }
    // Clustered crowns with a sunlit shoulder, a grounded shadow and a few fruit trees.
    const groves=[[54,69],[335,125],[55,292],[190,344]];
    for(const [i,[x,y]] of groves.entries()){
      for(const [dx,dy,size] of [[0,0,13],[16,10,8],[-9,16,6]].slice(0,1+i%3)){
        const a=x+dx,b=y+dy,t=size*(.36+r()*.35);
        g.globalAlpha=.19;oval(a-3,b+t*.54,t*1.28,t*.82,c(p,'shadow'));
        g.globalAlpha=1;
        // Branching crowns with a cool lower canopy and a sunlit rim.
        oval(a-2,b+2,t*1.08,t*1.12,c(p,'treeDark'));
        for(let j=0;j<6;j++){
          const angle=j*1.047;
          oval(a+t*.64*Math.cos(angle),b+t*.67*Math.sin(angle),t*.52,t*.54,j<3?c(p,'treeDark'):c(p,'tree'));
        }
        oval(a+1,b-2,t*.96,t*.97,i%3===1?(dark?'#477864':'#7CB661'):c(p,'tree'));
        oval(a+t*.28,b-t*.47,t*.59,t*.48,dark?'#58947C':i%3===1?'#ADD65E':'#95D685');
        if(i===4||i===2)for(const u of [-.54,.26,.68])oval(a+u*t,b+r()*4-2,1.8,2,dark?'#d09c74':'#fdb065');
      }
    }
    return {data:data(k),pixelRatio:PR};
  }
  if (kind === 'm2trees') {
    // Draw a tile once. Keep each crown and its shadow inside the tile so edges never clip.
    const S = 264, k = canvas(S, S), g = k.g, r = seeded(7);
    const oval = (x: number, y: number, a: number, b: number, colour: string) => {
      g.beginPath(); g.ellipse(x, y, a, b, 0, 0, Math.PI * 2); g.fillStyle = colour; g.fill();
    };
    const trees = [[46, 54], [170, 32], [109, 143], [217, 190], [40, 220]].flatMap(([x, y]) =>
      [[0, 0], [22, 10], [-14, 18]].map(([dx, dy]) => ({ x: x + dx, y: y + dy, size: 9 + r() * 7, pine: r() > 0.5 })));
    for (const { x, y, size, pine } of trees.sort((a, b) => a.y - b.y)) {
      g.save(); g.translate(x, y); g.scale(size, size);
      g.globalAlpha = 0.22; oval(-0.4, 0.75, 1.32, 0.67, c(p, 'shadow')); g.globalAlpha = 1;
      g.fillStyle=mode==='night'?'#27334d':'#8d6249';g.fillRect(-.15,.4,.3,.82);
      if (pine) {
        for (let i = 0; i < 3; i++) {
          const w = 1 - i * 0.18, y = 0.8 - i * 0.5;
          for (const side of [-1, 1]) {
            g.fillStyle = c(p, side < 0 ? 'treeDark' : 'tree');
            g.beginPath(); g.moveTo(0, y - 1.25); g.lineTo(w * side, y); g.lineTo(0, y + 0.16); g.fill();
          }
        }
      } else {
        oval(0, 0, 1, 1.12, c(p, 'treeDark'));
        oval(0.13, -0.22, 0.89, 0.9, c(p, 'tree'));
        oval(-.42,-.18,.54,.57,c(p,'tree'));
        g.globalAlpha=.34;
        oval(.4,-.5,.51,.42,c(p,'meadow'));
        oval(-.23,-.71,.37,.32,c(p,'meadow'));
        g.globalAlpha=.6;
        oval(.47,-.68,.16,.09,mode==='night'?'#80c2ab':'#ecf6ad');
      }
      g.restore();
    }
    return { data: data(k), pixelRatio: PR };
  }
  if(kind==='m2glint')return {data:water(mode==='night'),pixelRatio:1};
  if (kind === 'm2tower') {   // a tower across the deck: two posts and a beam (coloured by the style, so drawn as a mask)
    const w = 40, h = 100, k = canvas(w, h); k.g.fillStyle = '#000';
    const rr = (x: number, y: number, ww: number, hh: number, r: number) => { k.g.beginPath(); k.g.roundRect(x, y, ww, hh, r); k.g.fill(); };
    rr(8, 8, 22, 84, 5); rr(2, 0, 34, 24, 7); rr(2, 76, 34, 24, 7);
    return { data: data(k), pixelRatio: PR, sdf: true };
  }
  if (kind === 'm2lamp') {
    const S = 20, k = canvas(S, S), g = k.g.createRadialGradient(10, 10, 0, 10, 10, 10);
    g.addColorStop(0, 'rgba(255,217,138,1)'); g.addColorStop(0.32, 'rgba(255,217,138,1)'); g.addColorStop(0.36, 'rgba(255,217,138,.22)'); g.addColorStop(1, 'rgba(255,217,138,0)');
    k.g.fillStyle = g; k.g.fillRect(0, 0, S, S);
    return { data: data(k), pixelRatio: PR };
  }
  if(kind==='m2arch'){
    const k=canvas(88,112),g=k.g,stone=mode==='stone';
    const face=stone?'#c79f77':'#80abc1',shade=stone?'#855c47':'#324f69';
    // Twin pointed arches or steel cross braces. The gap under the deck stays open.
    for(const dx of [-4,0]){
      g.save();g.translate(dx+4,dx?-1:-4);
      g.fillStyle=dx?shade:face;
      for(const x of [4,34,64]){
        if(!stone&&x===34)continue;
        g.fillRect(x,13,12,100);g.fillRect(x-2,8,16,9);
      }
      g.fillRect(4,14,72,12);
      g.fillRect(1,93,78,9);
      g.strokeStyle=dx?shade:face;g.lineWidth=5;
      for(const x of [14,44]){
        g.beginPath();g.moveTo(x,50);g.quadraticCurveTo(x,34,x+11,25);g.quadraticCurveTo(x+22,34,x+22,50);
        if(stone)g.stroke();
      }
      if(!stone)for(const y of [27,59]){
        g.beginPath();g.moveTo(14,y);g.lineTo(66,y+32);g.moveTo(66,y);g.lineTo(14,y+32);g.stroke();
      }
      g.restore();
    }
    g.fillStyle=stone?'#fbe1ad':'#ccf0ff';
    for(const x of [8,38,68])if(stone||x!==38)g.fillRect(x,5,12,3);
    return {data:data(k),pixelRatio:PR};
  }
  if(kind==='m2glass'){
    const k=canvas(48,48),g=k.g;
    g.fillStyle='#7497ad';g.fillRect(0,0,48,48);
    for(let y=0;y<48;y+=12)for(let x=0;x<48;x+=12){
      g.fillStyle=x===12?'#bfdbdc':'#a0c4cd';g.fillRect(x,y,10,9);
      g.fillStyle='#cde2e5';g.fillRect(x,y,2,9);
    }
    return {data:data(k),pixelRatio:PR};
  }
  if(kind==='m2windows'&&mode==='day'){
    const k=canvas(64,64),g=k.g;
    g.fillStyle='#e5bd95';g.fillRect(0,0,64,64);
    for(let y=0;y<64;y+=16){
      g.fillStyle='#fbdbb5';g.fillRect(0,y,64,2);
      for(let x=4;x<64;x+=16){
        g.fillStyle='#ffe6be';g.fillRect(x-1,y+5,10,9);
        g.fillStyle='#648793';g.fillRect(x,y+4,8,8);
        g.fillStyle='#97b4b5';g.fillRect(x+1,y+6,6,5);
      }
    }
    return {data:data(k),pixelRatio:PR};
  }
  if (kind === 'm2windows') {   // the night buildings: the building colour with a few warm lit windows
    const S = 64, k = canvas(S, S), r = seeded(11); k.g.fillStyle = c(p, 'building'); k.g.fillRect(0, 0, S, S);
    for (let y = 6; y < S; y += 16) for (let x = 6; x < S; x += 14) { const lit = r() < 0.15; k.g.fillStyle = c(p, 'window'); k.g.globalAlpha = lit ? 0.9 : 0.07; k.g.fillRect(x, y, 5, 5); }
    return { data: data(k), pixelRatio: PR };
  }
  if (kind === 'm2pill') {   // a rounded label background that stretches around the text
    const w = 40, h = 28, k = canvas(w, h); k.g.fillStyle = c(p, 'pill'); k.g.strokeStyle = c(p, 'pillEdge'); k.g.lineWidth = 1;
    k.g.beginPath(); k.g.roundRect(0.5, 0.5, w - 1, h - 1, 13.5); k.g.fill(); k.g.stroke();
    return { data: data(k), pixelRatio: PR, stretchX: [[14 * PR, 26 * PR]], stretchY: [[13 * PR, 15 * PR]], content: [8 * PR, 4 * PR, 32 * PR, 24 * PR] };
  }
  return null;
}

// ------------------------------------------------------------------ what moves: highlights, the moon, the beam, labels
const CSS = `
#game.mapv2 #sidequest{
  width:min(264px,32vw);max-width:none;right:24px;bottom:32px;
  color:#fffcf7;background:#14273bf5;border-radius:21px;padding:14px;
  border:1px solid #f2fbff44;box-shadow:0 3px 0 #0d253ec2,0 7px 16px #0a334538}
#game.mapv2 #sidequest small{display:block;text-transform:uppercase;letter-spacing:1.3px;color:#ffcd74;font-size:11px;font-weight:800}
#game.mapv2 #sidequest strong{font-size:17px;line-height:1.5}
#game.mapv2 #sidequest span{font-size:13px;color:#c5d8e0}
#game.mapv2 #sidequest button{border:0;border-radius:12px;font:800 15px Figtree,sans-serif;background:#324b60;color:white;padding:0 12px;height:44px;margin:12px 5px 0 0;min-width:60px;cursor:pointer}
#game.mapv2 #sidequest button:first-of-type{background:#91e4cf;color:#153752}
#game.mapv2 #sidequest button:last-of-type{margin-right:0}
#game.mapv2 #sidequest button:active{transform:translateY(1px)}
#game.mapv2 #sidequest button:focus-visible{outline:3px solid #ffd57a}
@media(max-width:1030px){
 #game.mapv2 #sidequest{width:230px;right:14px;bottom:149px}
 #game.mapv2 #sidequest button{padding:0 9px}
}
@media(max-width:690px){
 #game.mapv2 #sidequest{bottom:auto;top:150px;left:12px;right:auto;max-width:calc(100% - 24px)}
 #game.mapv2:not(.parked) #sidequest{top:85px}
}
@media(max-height:540px){
 #game.mapv2 #sidequest{bottom:auto;top:99px;left:auto;right:12px}
 #game.mapv2 #sidequest button{min-width:48px;padding:0 8px}
}
@media(max-height:540px) and (max-width:690px){
 #game.mapv2 #sidequest{display:none!important}
}
/* Draw atmospheric perspective only across the canvas, never over labels in the HUD. */
#game.mapv2 #map .maplibregl-canvas-container::after{
  content:'';position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(180deg,#f7f1dbad,rgba(238,244,226,.20) 15%,transparent 31%,transparent 80%,#14374a23);
}
#game.mapv2.night #map .maplibregl-canvas-container::after{
  background:linear-gradient(180deg,#415a83b3,transparent 32%,transparent 76%,#08112742)}
#game.mapv2.explore #map .maplibregl-canvas-container::after{display:none}
#game.mapv2 :is(#status,#counts,#menubtn,#next){
  background:rgba(20,39,59,.96);color:#fffaf0;border:1px solid #f2fbff44;
  box-shadow:0 3px 0 #0d253ec2,0 7px 16px #0a334538,inset 0 1px #ffffff15}
#game.mapv2 #status{border-radius:20px;gap:10px;padding:0 18px 0 8px}
#game.mapv2 #status .av{background:#dff2ed;border:2px solid #fff7cd;box-shadow:0 2px 0 #0003}
#game.mapv2 #status .av svg{width:40px;height:40px}
#game.mapv2 #status small,#game.mapv2 #next small{color:#8de0d2;font-weight:800;font-size:11px;text-transform:uppercase;letter-spacing:1.3px}
#game.mapv2 #status .dot{background:#8de0d2}
#game.mapv2 #counts{border-radius:20px;gap:14px;padding:0 18px;font-variant-numeric:tabular-nums}
#game.mapv2 #counts>span+span{padding-left:14px;border-left:1px solid #ffffff33}
#game.mapv2 #counts .ico{fill:#ffca52;color:#ffe398!important;filter:drop-shadow(0 2px 0 #ba640b)}
#game.mapv2 #menubtn{border-radius:20px}
#game.mapv2 #ridegps:not(:has(.expanded)){width:min(260px,calc(100% - 96px))}
#game.mapv2 #ridegps .fr-form:not(.expanded) input[type=text]{height:48px;border:1px solid #29516128;box-shadow:0 3px 0 #16334b38,0 5px 14px #173a4c24}
#game.mapv2 #next{border-radius:22px;gap:10px;padding:15px 20px 13px;width:min(414px,calc(100% - 32px))}
#game.mapv2 #next .row{align-items:center;gap:12px}
#game.mapv2 #next .row:not(:has(.buddy))::before{
  content:'';height:51px;width:51px;flex:none;background:url(assets/adventure/field-kit.webp) 0 50% /300% 300% no-repeat;}
#game.mapv2 #next .t{flex:1;gap:2px}
#game.mapv2 #next #left{font-size:19px;color:#ffcf66;font-variant-numeric:tabular-nums}
#game.mapv2 #bar{background:#354e62;box-shadow:inset 0 2px 3px #07192c67;height:6px}
#game.mapv2 #fill{background:#ffcc58}
#game.mapv2 #next .buddy{background:#33516b;border:1px solid #7194a4}
#game.mapv2 #next .buddy b{background:#247572;color:white}
@media(max-width:760px){
 #game.mapv2 #counts{gap:8px;padding:0 11px}
 #game.mapv2 #counts>span+span{padding-left:8px}
 #game.mapv2 #next{padding:10px 15px;bottom:25px}
 #game.mapv2 #nextname{font-size:18px}
 #game.mapv2 #status{padding:0 10px 0 6px;gap:7px}
}

#game.mapv2 #lines{padding:8px 12px;border-radius:16px;background:var(--surface);text-shadow:none;max-width:calc(100% - 32px)}
#game.mapv2 .maplibregl-ctrl-attrib{background:var(--surface)!important;padding:1px 5px!important;border-radius:6px 0 0 0}
@media(min-width:1001px){
 #game.mapv2 #next{width:min(520px,42vw)}
 #game.mapv2 #lines{max-width:calc(29vw - 36px)}
}
@media(max-width:640px){
 #game.mapv2.parked #lines{max-width:calc(100% - 24px);font-size:12px;gap:2px;padding:6px 8px}
}
@media(max-height:540px){
 #game.mapv2 #next{bottom:22px;width:min(380px,58vw);padding:6px 16px;gap:4px}
 #game.mapv2 #nextname,#game.mapv2 #left{font-size:17px}
 #game.mapv2 #lines{bottom:98px;left:10px;max-width:40vw;font-size:12px}
}
#game.mapv2 #car{top:68%;filter:drop-shadow(0 0 2px #fff) drop-shadow(-4px 5px 4px rgba(11,18,38,.5))}
.m2beam{position:absolute;left:50%;top:68%;width:110px;height:170px;transform-origin:50% 100%;pointer-events:none;opacity:0;transition:opacity 1s,transform 1s linear;
 background:linear-gradient(to top,rgba(255,233,168,.30),rgba(255,233,168,0));clip-path:polygon(38% 100%,62% 100%,100% 0,0 0);z-index:0}
#game.mapv2.night .m2beam{opacity:1}
.m2moon{position:absolute;left:24%;top:46%;width:340px;height:120px;transform:translate(-50%,-50%);pointer-events:none;opacity:0;transition:opacity 2s;
 background:radial-gradient(closest-side,#afceff35,transparent)}
#game.mapv2.night .m2moon.on{opacity:1}
.poi.m2up .pn{order:-1}
@media (min-width:900px){
 #game.mapv2 #card.answered{max-width:40%;padding:18px 24px;gap:16px;bottom:36px;border-radius:26px}
 #game.mapv2 #card.answered .av{width:64px;height:64px;border-width:3px}#game.mapv2 #card.answered .av svg{width:48px;height:48px}
 #game.mapv2 #card.answered .txt{gap:4px}#game.mapv2 #card.answered #q{font-size:15px}
 #game.mapv2 #card.answered #anstext{font-size:28px}#game.mapv2 #card.answered #ansrow svg{width:28px;height:28px}
 #game.mapv2 #card.answered #fact{font-size:17px}
 #game.mapv2 #card.answered #reward{width:130px;padding:12px;gap:4px}#game.mapv2 #card.answered #reward b{font-size:16px}#game.mapv2 #card.answered #reward .r{width:40px;height:40px}
}
@media (prefers-reduced-motion:reduce){.m2beam,.m2moon{transition:none}}`;

/** Starts the moving touches on a map. Returns a stop function. */
export function attach(map: any, h: { world: any; mode: () => 'day' | 'night'; simple: () => boolean; game: HTMLElement | null; car: HTMLElement | null }) {
  const timers: number[] = [];
  if (!document.getElementById('m2css')) { const s = document.createElement('style'); s.id = 'm2css'; s.textContent = CSS + wildlifeCSS; document.head.appendChild(s); }
  const game = h.game, mapEl = map.getContainer() as HTMLElement;
  const removeDiorama=addDiorama(map,h);
  const removeWildlife = attachWildlife(map, h);
  game?.classList.add('mapv2');
  const night = () => { game?.classList.toggle('night', h.mode() === 'night'); };
  night();
  // The headlight beam follows the car's own turn.
  let beam: HTMLElement | null = null;
  if (h.car && h.car.parentNode) {
    beam = document.createElement('div'); beam.className = 'm2beam'; h.car.parentNode.insertBefore(beam, h.car);
    const sync = () => {
      const m = /rotate\((-?[\d.]+)deg\)/.exec(h.car!.style.transform || ''), base = h.car!.classList.contains('drawn') ? 0 : -90;
      const turn = m ? Number(m[1]) - base : 0;
      beam!.style.transform = `translate(-50%,-100%) rotate(${turn}deg)`;
      beam!.style.display = getComputedStyle(h.car!).display === 'none' ? 'none' : '';
    };
    new MutationObserver(sync).observe(h.car, { attributes: true, attributeFilter: ['style', 'class'] }); sync();
  }
  // One soft moon reflection, shown only while there is water under it.
  const moon = document.createElement('div'); moon.className = 'm2moon'; mapEl.appendChild(moon);
  const look = () => {
    night();
    if (h.mode() !== 'night' || h.simple()) { moon.classList.remove('on'); return; }
    const r = mapEl.getBoundingClientRect(), x = r.width * 0.24, y = r.height * 0.46;
    let wet = false; try { wet = map.getLayer('water') && map.queryRenderedFeatures([[x - 30, y - 10], [x + 30, y + 10]], { layers: ['water'] }).length > 0; } catch (e) {}
    moon.classList.toggle('on', !!wet);
  };
  timers.push(window.setInterval(look, 3000));
  // Bridges: join each bridge's lines from the tiles loaded now (a bridge drawn as two carriageways becomes one deck).
  let lastSig = '';
  const joinBridges = () => {
    const src = map.getSource && map.getSource('m2bridges'); if (!src) return;
    let feats: any[] = [];
    try { feats = map.querySourceFeatures('osm', { sourceLayer: 'transportation', filter: ['==', ['get', 'brunnel'], 'bridge'] }); } catch (e) { return; }
    const lines: Line[] = [];
    for (const f of feats) {
      const g = f.geometry, cl = String(f.properties && f.properties.class || '');
      if (!ROADS.has(cl)) continue;
      if (g.type === 'LineString') lines.push({ coords: g.coordinates, cls: cl });
      else if (g.type === 'MultiLineString') for (const c of g.coordinates) lines.push({ coords: c, cls: cl });
    }
    const sig = lines.length + ':' + lines.reduce((n, l) => n + l.coords.length, 0) + ':' + (lines[0] ? lines[0].coords[0].join() : '');
    if (sig === lastSig && src._m2) return;
    lastSig = sig; src._m2 = true;
    src.setData({ type: 'FeatureCollection', features: bridgesFrom(lines, map.getCenter().lat) });
  };
  map.on('styledata', () => { lastSig = ''; });
  map.on('idle', joinBridges);
  timers.push(window.setInterval(joinBridges, 2000));
  // A place label is never under the card: a marker label the card would cover moves above its dot.
  timers.push(window.setInterval(() => {
    const card = document.getElementById('card');
    const on = card && card.classList.contains('on'), cr = on ? card!.getBoundingClientRect() : null;
    for (const m of mapEl.querySelectorAll<HTMLElement>('.poi, .pin')) {
      const r = m.getBoundingClientRect(), hit = !!cr && r.right > cr.left && r.left < cr.right && r.bottom + 24 > cr.top && r.top < cr.bottom;
      m.classList.toggle('m2up', hit);
    }
  }, 500));
  return () => { removeDiorama();removeWildlife(); timers.forEach(t => clearInterval(t)); beam?.remove(); moon.remove(); game?.classList.remove('mapv2', 'night'); };
}

/**
 * Everything map.js needs from this file, in one call (kept out of the start-up scripts): the sharper map's images
 * and moving touches when map_style_v2 is on, and the landmark art when landmark_art is on.
 */
export function hook(map: any, h: { world: any; mode: () => 'day' | 'night'; simple: () => boolean }) {
  function register(id: string) {
    if (!on() || !id.startsWith('m2') || map.hasImage(id)) return;
    const im = image(id, h.world);
    if (im) { const { data, ...o } = im; map.addImage(id, data, o); }
  }
  map.on('styleimagemissing', (e: { id: string }) => register(e.id));
  // Background patterns have no source tiles to request their missing sprites.
  map.on('styledata', () => {
    if (!h.simple() && map.getLayer('garden')) register('m2garden-' + h.mode());
  });
  if (on()) attach(map, { ...h, game: document.getElementById('game'), car: document.getElementById('car') });
  if (flag('landmark_art')) void loadPack().then(pack => pack && attachLandmarks(map, { pack, mode: h.mode }));
}
