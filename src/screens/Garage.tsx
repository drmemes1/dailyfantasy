import {CrewPatch} from './Skyline';
import {invited} from '../minigames/crew';
import {Planet} from './Planet';
import {learned,notes} from '../minigames/earth';
import { keepers } from '../minigames/games/guardians';
import { themes } from '../minigames/modes';
// "Pick your ride": shown only before the trip, while parked. Choose a shape and paint, or draw a car.
// A drawing (or a photo) is kept only after a grown-up holds the yes button for two seconds, and stays in this browser.
// What a ride costs and whether the family owns it come from garage.js (the economy engine's wallet); painting comes
// from cars.js. This screen draws the choices and hands each one back.
import { sprite } from '../minigames/field-kit';
import { objects } from '../minigames/games/passengers';
import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent, type PointerEvent } from 'react';

export type GarageShape = { id: string; name: string; kind: string; soon: boolean; price: number; img: string; locked: boolean };
export type Ride = { shape: string; paint: string; wrap?: string };
export type GarageProps = {
  mystery?:string[];
  trophies?:Record<string,string[]>;
  box?: string[];
  buddies?: ReturnType<typeof import('../surprises/buddies').buddies>;
  gear?: {id:string; name:string; price:number; owned:boolean; src:string}[];
  onGear?: (id:string)=>boolean;
  onBuddy?: (i:number)=>void;
  stamps?: {kind:string;name:string;count:number}[];
  wraps?: { id:string; name:string; price:number; swatch:string; need?:number; owned:boolean }[];
  onWrap?: (id:string)=>boolean;
  shapes: GarageShape[];
  paints: { name: string; c: string }[];
  ride: Ride;
  hasDrawing: boolean;
  /** The family's stars. */
  stars: number;
  /** False until spending stars is switched on (economy flag): then every ride is open. */
  canSpend: boolean;
  paint: (shape: string, view: 'side' | 'top', colour: string, wrap?: string) => Promise<HTMLCanvasElement>;
  onRide: (r: Ride) => void;
  /** Buys a ride. False when there are not enough stars. */
  onUnlock?:()=>void;
  onBuy: (id: string) => boolean;
  /** Keeps an approved drawing. False if it could not be kept. */
  onDrawing: (url: string) => boolean;
  onStart: () => void;
  /** "Start the trip", or "Back to the map" when opened from the map during the trip. */
  startLabel?: string;
  /** The family's places: real places whose fun fact they have heard, newest last (kept on this device). */
  places: { name: string; type: string }[];
  /** Back to Home, when the garage was opened from there. */
  onBack?: (() => void) | null;
};

const EARN = 'Right answers, cards and kindness earn stars.';
const W = 560, H = 260;

function copy(to: HTMLCanvasElement | null, from: HTMLCanvasElement) {
  if (!to) return;
  to.width = from.width; to.height = from.height; to.getContext('2d')!.drawImage(from, 0, 0);
}

/** The drawing cut to what was drawn, at most 360 pixels wide, so it is small enough to keep. */
function trimmed(c: HTMLCanvasElement) {
  const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    if (d[i] < 245 || d[i + 1] < 245 || d[i + 2] < 245) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < x0) { x0 = 0; y0 = 0; x1 = c.width - 1; y1 = c.height - 1; }
  x0 = Math.max(0, x0 - 8); y0 = Math.max(0, y0 - 8); x1 = Math.min(c.width - 1, x1 + 8); y1 = Math.min(c.height - 1, y1 + 8);
  const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min(1, 360 / w), o = document.createElement('canvas');
  o.width = Math.round(w * k); o.height = Math.round(h * k); o.getContext('2d')!.drawImage(c, x0, y0, w, h, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}

/** The drawing pad: draw with a finger in the chosen paint, or fit a photo from this device inside it. */
function Pad({ colour, onDone }: { colour: string; onDone: (url: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), drew = useRef(false), stroke = useRef<[number, number] | null>(null);
  const g = () => ref.current!.getContext('2d')!;
  const clear = () => { const x = g(); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); drew.current = false; };
  useLayoutEffect(() => {
    clear();
    ref.current?.parentElement?.scrollIntoView({block:'center',behavior:'instant'});
  }, []);
  const at = (e: PointerEvent): [number, number] => {
    const c = ref.current!, r = c.getBoundingClientRect();
    return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height];
  };
  const down = (e: PointerEvent) => {
    ref.current!.setPointerCapture(e.pointerId); const p = stroke.current = at(e), x = g();
    x.fillStyle = colour; x.beginPath(); x.arc(p[0], p[1], 5, 0, 7); x.fill(); drew.current = true;
  };
  const move = (e: PointerEvent) => {
    const s = stroke.current; if (!s) return;
    const p = at(e), x = g();
    x.strokeStyle = colour; x.lineWidth = 10; x.lineCap = x.lineJoin = 'round';
    x.beginPath(); x.moveTo(s[0], s[1]); x.lineTo(p[0], p[1]); x.stroke(); stroke.current = p;
  };
  const up = () => { stroke.current = null; };
  const photo = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files && e.target.files[0]; e.target.value = ''; if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => {
      clear(); const k = Math.min(W / im.width, H / im.height), w = im.width * k, h = im.height * k;
      g().drawImage(im, (W - w) / 2, (H - h) / 2, w, h); drew.current = true; URL.revokeObjectURL(url);
    };
    im.src = url;
  };
  return <div id="pad" style={{ display: 'flex' }}>
    <canvas id="padCanvas" ref={ref} width={W} height={H} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
    <div className="tools">
      <button id="padClear" onClick={clear}>Start again</button>
      <label>Use a photo<input type="file" id="padPhoto" accept="image/*" onChange={photo} /></label>
      <button className="use" id="padDone" onClick={() => { if (drew.current) onDone(trimmed(ref.current!)); }}>Use my drawing</button>
    </div>
  </div>;
}

/** The grown-up check: hold the button for two seconds to say yes. */
function Gate({ url, onYes, onNo }: { url: string; onYes: () => void; onNo: () => void }) {
  const bar = useRef<HTMLElement>(null), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stop = () => {
    if (timer.current) clearTimeout(timer.current); timer.current = null;
    if (bar.current) { bar.current.style.transition = 'none'; bar.current.style.width = '0'; }
  };
  useEffect(() => stop, []);
  const hold = (e: PointerEvent) => {
    e.preventDefault(); stop();
    requestAnimationFrame(() => { if (bar.current) { bar.current.style.transition = 'width 2s linear'; bar.current.style.width = '100%'; } });
    timer.current = setTimeout(() => { stop(); onYes(); }, 2000);
  };
  return <div id="gate" style={{ display: 'flex' }}><div className="box">
    <h2>Grown-up check</h2>
    <img id="gateImg" alt="The drawing" src={url} />
    <div className="note">Is this OK to show on the car screen? It stays on this device.</div>
    <div className="row">
      <button className="go" id="hold" onPointerDown={hold} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={e => e.preventDefault()}><i ref={bar} />Hold to say yes</button>
      <button className="quiet" id="gateNo" onClick={() => { stop(); onNo(); }}>Not now</button>
    </div>
  </div></div>;
}

function Ridge(){
  return <svg viewBox="0 0 1000 225" preserveAspectRatio="xMidYMax slice" aria-hidden="true" style={{position:'absolute',inset:'0 0 25%',width:'100%',height:'75%'}}>
    <rect width="1000" height="225" fill="#cbe6ef"/>
    <circle cx="596" cy="63" r="35" fill="#fff1ba"/>
    <path fill="#f8fcf8" d="M255 55q5-13 20-10q15-27 37-5q20-6 26 9q17-2 23 6ZM683 81q6-10 20-9q14-28 42-6q14-3 24 7q18-2 21 8Z"/>
    <path d="M0 143L130 92L203 130L383 45L489 111L525 95L610 134L723 82L920 134L1000 108V225H0Z" fill="#8fb6c7"/>
    <path d="M383 45L345 114L372 107L346 160L510 124ZM723 82L681 155L873 138Z" fill="#739fb2"/>
    <path d="M314 78L383 45L445 84L402 74L387 84L365 68L347 78L340 73Z" fill="#fff9ee"/>
    <path d="M0 115Q145 115 298 168Q468 110 638 145Q843 75 1000 149V225H0Z" fill="#71a99a"/>
    <path d="M0 156Q191 122 408 195Q816 114 1000 172V225H0Z" fill="#9ec580"/>
    <path d="M0 212Q193 168 446 204Q809 154 1000 201V225H0Z" fill="#77ac68"/>
    {[[32,208,1.25],[96,201,.78],[129,203,.48],[180,202,.84],[218,200,.55],[319,174,.28],[678,172,.42],[699,172,.32],[750,205,.83],[797,197,.56],[935,211,1.15],[979,207,.8]].map(([x,y,s])=>
      <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
        <ellipse rx="27" ry="4" fill="#497c5f"/>
        <path stroke="#6a4431" strokeWidth="7" d="M0 0V-25"/>
        <path fill="#26645c" d="M0-91L-20-48H-13L-29-16Q0-7 29-16L13-48H20Z"/>
        <path fill="#408773" d="M0-91L-20-48H-13L-29-16L2-24L-3-46L4-52Z"/>
      </g>)}
    <path d="M0 220H1000" stroke="#e6d4a9" strokeWidth="10"/>
  </svg>;
}

export function VehicleTile({id,paint,colour,wrap,design=false}:{design?:boolean;id:string;paint:GarageProps['paint'];colour:string;wrap:string}){
  const tile=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    let active=true;
    void paint(id,'side',colour,wrap).then(car=>{
      const ctx=tile.current?.getContext('2d');
      if(!active||!ctx)return;
      const scale=Math.min(284/car.width,122/car.height);
      const w=car.width*scale,h=car.height*scale;
      ctx.clearRect(0,0,300,140);
      ctx.imageSmoothingQuality='high';
      ctx.drawImage(car,(300-w)/2,131-h,w,h);
    });
    return ()=>{active=false;};
  },[id,paint,colour,wrap]);
  return <canvas className={design?"design-tile":"vehicle-tile"} ref={tile} width="300" height="140" aria-hidden="true"/>;
}

function TravelBuddies({p}: {p:GarageProps}){
  const b=p.buddies!;
  const [pending,setPending]=useState('');
  const active=b.friends[b.selected];
  const item=p.gear?.find(g=>g.id===pending);
  const buttons={display:'flex',alignItems:'center',gap:10,flexWrap:'wrap' as const};
  return <section id="ride-buddies" style={{background:'#edf4ec',padding:20,borderRadius:24,color:'#173f3d'}}>
    <div style={{...buttons,justifyContent:'space-between'}}>
      <b style={{fontSize:23}}>Travel buddies</b><b>{b.friends.length} of 3 hatched</b>
    </div>
    <p style={{margin:'6px 0 14px'}}>{b.complete?'All three are home. Pick a buddy to ride with you.':'Finish a game, collect a stamp or open a map chest. Three finds hatch an egg.'} Progress stays on this device.</p>
    <div style={buttons}>
      {b.friends.map((f,i)=><button key={f.name} type="button" aria-pressed={b.selected===i} onClick={()=>{setPending('');p.onBuddy?.(i);}}
        style={{display:'grid',justifyItems:'center',padding:'8px 14px',borderRadius:20,background:b.selected===i?'#fff0bd':'white',color:'#172f45',fontWeight:800,border:b.selected===i?'2px solid #bb7118':'2px solid transparent'}}>
        <img width="77" height="77" src={f.src} alt=""/>{f.name}
        <small>{b.selected===i?'Riding along':'Choose'}</small>
      </button>)}
      {!b.complete && <div style={{...buttons,background:'#fff',borderRadius:20,padding:12,flex:'1 1 240px'}}>
        <img width="78" height="78" src={b.egg} alt="Next egg"/>
        <div style={{flex:1}}>
          <b>{b.next} · {['New egg','First crack','Almost out!'][b.progress]}</b>
          <div style={{display:'flex',gap:4,margin:'8px 0'}}>{[1,2,3].map(i=><i key={i} style={{height:8,borderRadius:6,flex:1,background:i<=b.progress?'#148069':'#dce9e8'}}/>)}</div>
          <small>{b.progress} / 3 finds · +{b.gift} stars at hatch</small>
        </div>
      </div>}
    </div>
    {active && <div style={{marginTop:16}}>
      <b>{active.name} · {active.bond===3?'Best friends! '+active.wrap+' unlocked in Car wraps.':active.bond+' / 3 finds together'}</b>
      {active.bond<3 && <div>Find {3-active.bond} more with {active.name} to unlock the {active.wrap} wrap.</div>}
      {!!p.gear?.length && <div style={{marginTop:18}}>
        <b>Buddy outfits · {p.stars} stars</b>
        <div style={{...buttons,marginTop:10}}>
          {p.gear.map(g=><button key={g.id} className="soft" data-gear={g.id} aria-pressed={active.gear===g.id} type="button"
            style={{display:'grid',justifyItems:'center',padding:'8px 12px',color:'#182a42',borderColor:pending===g.id||active.gear===g.id?'#128578':'transparent'}}
            onClick={()=>{
              if(!g.owned && pending!==g.id){setPending(g.id);return;}
              if(p.onGear?.(g.id))setPending('');
            }}>
            <img width="62" height="62" alt="" src={g.src}/>{g.name}
            <small>{active.gear===g.id?'Wearing':g.owned?'Wear':pending===g.id?p.stars<g.price?'Need '+(g.price-p.stars)+' more':'Confirm · '+g.price+' stars':g.price+' stars'}</small>
          </button>)}
          {!!active.gear && <button className="soft" type="button" onClick={()=>{setPending('');p.onGear?.('');}}>Take off</button>}
          {item && <button className="soft" type="button" onClick={()=>setPending('')}>Cancel</button>}
        </div>
        <small>Buy once for all three buddies. Tap again to confirm.</small>
      </div>}
    </div>}
  </section>;
}

export function Garage(p: GarageProps) {
  const [padOpen, setPad] = useState(false), [asked, setAsked] = useState<string | null>(null), [note, setNote] = useState(EARN);
  const [pending, setPending] = useState<string | null>(null), [drawn, setDrawn] = useState(0), [padKey, setPadKey] = useState(0);
  const [preview, setPreview] = useState('');
  const sample = useRef<HTMLCanvasElement>(null);
  const finish = preview || p.ride.wrap || '';
  const crew=p.wraps?.filter(w=>w.need)??[];
  const trying=crew.find(w=>w.id===preview);
  const side = useRef<HTMLCanvasElement>(null), top = useRef<HTMLCanvasElement>(null);
  const { shape, paint } = p.ride, isDraw = padOpen || shape === 'draw', current = p.shapes.find(s => s.id === shape);

  useEffect(() => {   // paint the car whenever the choice changes; a newer choice wins over a slower one
    if (padOpen) return;
    let live = true;
    Promise.all([p.paint(shape, 'side', paint, finish), p.paint(shape, 'top', paint, finish)]).then(([s, t]) => { if (live) { copy(side.current, s); copy(top.current, t); if(sample.current) copy(sample.current,s); } });
    return () => { live = false; };
  }, [shape, paint, padOpen, drawn, finish, preview]);

  const choose = (s: GarageShape) => {
    setPreview('');
    if (s.locked) {
      if (asked !== s.id) { setAsked(s.id); setNote(`Tap ${s.name} again to buy it for ${s.price} stars.`); return; }
      setAsked(null);
      if (!p.onBuy(s.id)) { setNote('Not enough stars yet. ' + EARN); return; }
      setNote(s.name+' unlocked! Choose a paint to make it yours.');
      p.onUnlock?.();
    }
    setPad(false); p.onRide({ shape: s.id, paint });
  };
  const drawButton = () => {
    if (p.hasDrawing && !(shape === 'draw' && !padOpen)) { setPad(false); p.onRide({ shape: 'draw', paint }); }
    else { setPad(true); setPadKey(k => k + 1); }   // tap again to draw a new one
  };
  const hidden = { visibility: padOpen ? 'hidden' : 'visible' } as const;

  return <>
    <div className="gscreen">
      <div className="ghead">
        <div>
          <h1>Pick your ride</h1>
          <div className="sub">Match the car you are riding in, or use one you drew.</div>
          <div className="sub" id="stars"><b id="starCount">{p.stars}</b> stars · <span id="starNote">{p.canSpend ? note : 'Right answers earn stars. Prizes and upgrades are coming soon.'}</span></div>
        </div>
        <div style={{ display: 'flex', gap: 12 }}>{p.onBack && <button className="soft" id="garageBack" onClick={p.onBack}>Back</button>}
          <button className="go" id="startTrip" onClick={p.onStart}>{p.startLabel ?? 'Start the trip'}</button></div>
      </div>
      <div className="hero">
        <Ridge/><div className="road"></div><div className="lane"></div>
        <span className="chip" id="rideName">{isDraw ? 'My drawing' : current ? current.name + ' · ' + current.kind : ''}</span>
        <div className="shadow" id="shadow" style={{ ...hidden, display: shape === 'draw' ? 'none' : 'block' }}></div>
        <canvas id="sideCar" ref={side} className={shape === 'draw' ? 'drawn' : ''} style={hidden}></canvas>
        <div className="maptile" id="maptile" style={hidden}><div className="strip"></div><canvas id="topCar" ref={top} className={shape === 'draw' ? 'drawn' : ''}></canvas><span>On the map</span></div>
        {padOpen && <Pad key={padKey} colour={paint} onDone={setPending} />}
      </div>
      <div><span className="label">Shape</span><div className="shapes" id="shapes">
        {p.shapes.map(s => s.soon
          ? <button key={s.id} data-id={s.id} className="soon" disabled aria-label={s.name + ', coming soon'} aria-pressed={false}>
              <img alt="" src={s.img} onError={e => { e.currentTarget.style.display = 'none'; }} /><span>{s.name}</span><small>Coming soon</small></button>
          : <button key={s.id} data-id={s.id} className={s.locked ? 'locked' : ''} aria-pressed={!padOpen && s.id === shape} onClick={() => choose(s)}>
              <VehicleTile id={s.id} paint={p.paint} colour={paint} wrap={finish}/><span>{s.name}</span><small>{s.locked ? s.price + ' stars' : s.kind}</small></button>)}
        <button data-id="draw" aria-pressed={padOpen || shape === 'draw'} onClick={drawButton}><svg className="ico"><use href="#i-pencil" /></svg>My drawing</button>
      </div></div>
      <div className="gfoot">
        <div className="paints"><span className="label" style={{ marginRight: 8 }}>Paint</span>
          <span id="paints" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            {p.paints.map(x => <button key={x.c} data-c={x.c} aria-label={x.name} aria-pressed={x.c === paint} onClick={() => { setPreview(''); p.onRide({ shape, paint: x.c, wrap: '' }); }}><i style={{ background: x.c }}></i></button>)}
          </span>
          <b id="paintName" style={{ fontSize: 18, marginLeft: 8 }}>{(p.paints.find(x => x.c === paint) || { name: '' }).name}</b>
        </div>
        <span className="note">A grown-up says yes before a drawing goes on the big screen.</span>
      </div>
      {!isDraw && !!p.wraps?.length && <section id="wraps" style={{display:'grid',gap:12}}>
        {preview && <div style={{background:'linear-gradient(165deg,#162942,#433684)',borderRadius:24,padding:16,textAlign:'center'}}>
          <canvas ref={sample} aria-label="Wrap preview" style={{width:'min(94%,390px)',filter:'drop-shadow(0px 8px 8px #121437)'}}/>
        </div>}
        {crew.length>0&&<div id="crew-customs" style={{padding:18,borderRadius:22,background:'#163551',color:'#fff'}}>
          <b style={{fontSize:21}}>Crew designs</b>
          <div style={{margin:'4px 0 12px',fontSize:16}}>Finish different crew games to unlock these designs. Pick any paint underneath.</div>
          <div style={{display:'grid',gap:10,gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,185px),1fr))'}}>
          {crew.map(w=><button type="button" key={w.id} data-crew-wrap={w.id} aria-pressed={finish===w.id}
            style={{padding:10,borderRadius:16,background:'#f4f7f6',color:'#172d45',display:'grid',textAlign:'left',gap:5,border:finish===w.id?'3px solid #ffca74':'3px solid transparent'}}
            onClick={()=>{setAsked(null);setPreview(w.id)}}>
            <span style={{display:'grid',gridTemplateColumns:'minmax(0,1fr)',justifyItems:'center',background:'#e2eae9',borderRadius:10}}>
              <VehicleTile design id={shape} paint={p.paint} colour={paint} wrap={w.id}/>
            </span>
            <b style={{fontSize:18}}>{w.name}</b>
            <small>{p.ride.wrap===w.id?'Equipped':w.owned?'Unlocked · Preview':'Preview · '+w.need+(w.need===1?' crew game':' crew games')}</small>
          </button>)}
          </div>
          {trying&&<div style={{marginTop:12}}>{trying.owned?
            <button className="soft" id="wear-crew" style={{color:"#122843",background:"#ffdb8d",minHeight:48}} onClick={()=>{if(p.onWrap?.(trying.id)){setPreview('');setNote(trying.name+' equipped!')}}}>Equip {trying.name}</button>:
            <b>Finish {trying.need===1?"one crew game":trying.need+" different crew games"} to equip {trying.name}.</b>}</div>}
        </div>}
        <div className="label">Car wraps · {p.stars} stars</div>
        <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
          {[{id:'',name:'Original paint',price:0,swatch:paint,owned:true},...p.wraps.filter(w=>!w.need)].map(w=>{
            const confirming = !!preview && w.id===preview;
            return <button type="button" className="soft" data-wrap={w.id} key={w.id} aria-pressed={finish===w.id}
              style={{display:'flex',alignItems:'center',gap:10,border:finish===w.id?'3px solid var(--accent)':'3px solid transparent',fontSize:16}}
              onClick={()=>{
                setAsked(null);
                if (!w.owned && !confirming) {setPreview(w.id);return;}
                if (p.onWrap?.(w.id)) {setPreview('');setNote(EARN);}
              }}>
              <span style={{background:w.swatch,width:36,height:30,borderRadius:10}}/>
              {w.name} {w.owned ? (p.ride.wrap||'')===w.id?'✓':'':confirming ? p.stars<w.price ? '· Need '+(w.price-p.stars)+' more' : '· Confirm '+w.price+' stars':'· '+w.price+' stars'}
            </button>;
          })}
          {preview && <button type="button" className="soft" onClick={()=>setPreview('')}>Cancel preview</button>}
        </div>
        <span className="note">Tap a wrap to preview it on your car. Buy once and use it on any model.</span>
      </section>}
      {p.buddies && <TravelBuddies key={p.buddies.selected} p={p}/>}
      {p.trophies&&(invited()||!!p.trophies.crew?.length)&&<CrewPatch ids={p.trophies.crew??[]}/>}
      {p.trophies && <Planet sets={p.trophies}/>}
      {p.trophies && <section id="field-museum" style={{background:'#143d38',borderRadius:24,padding:20,color:'ivory'}}>
        <b style={{fontSize:22}}>Guardian hall · {keepers.filter(k=>p.trophies?.guardians?.includes(k.id)).length} / 3</b>
        <p>Help all three guardians to unlock the Guardian stripe for your car.</p>
        <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
          {keepers.map(k=>{
            const have=p.trophies?.guardians?.includes(k.id);
            return <div key={k.id} style={{textAlign:'center',width:'28%',minWidth:64,maxWidth:146}}>
              <div style={{aspectRatio:'1',...sprite(k.id==='guardian'?'moss':k.id),borderRadius:'50%',backgroundColor:'#fdf9ef',opacity:have?1:.46}}/>
              <b>{k.name}</b>
              {have&&<div><div style={{...sprite(k.medal),width:46,height:46,borderRadius:'50%',margin:'auto'}}/>{k.set}</div>}
            </div>;
          })}
        </div>
        {p.trophies.wildlife?.includes('dolphin')&&<div><div style={{...sprite('dolphin'),width:70,height:70}}/>Wildlife • Dolphin</div>}
        <h3>Family expeditions</h3>
        {themes.map(t=>{const count=p.trophies?.['field-'+t]?.length??0;return <div key={t} style={{display:'flex',justifyContent:'space-between',marginTop:6}}>{t}<b>{count>=3?'Badge earned':count+' / 3'}</b></div>})}
        <small>Finish three different games in one theme to earn its badge.</small>
      </section>}
      {!!p.mystery?.length && <section id="mystery-board" style={{background:'#faf0d8',padding:20,borderRadius:20,color:'#283755'}}>
        <b style={{fontSize:22}}>The Missing Treasure · {p.mystery?.length??0} / 3</b>
        <p>Follow the clues in Mystery mode. This treasure is imaginary.</p>
        <div style={{display:'flex',flexWrap:'wrap',gap:14}}>
          {['compass','fossil','crystal'].map((id,i)=>{
            const have=id==='guardian'||p.mystery?.includes(id);
            return <div key={id} style={{textAlign:'center',fontWeight:700}}>
              <div style={{...sprite(id),width:80,height:80,filter:have?'none':'brightness(.25)',opacity:have?1:.23}}/>
              {have?['Compass','Fossil','Crystal','Moss'][i]:'Hidden'}
            </div>;
          })}
        </div>
      </section>}
      {p.box && <section id="earth-notes" style={{borderRadius:24,padding:20,background:'#e6f4ef',color:'#192944'}}>
        <div style={{display:'flex',alignItems:'center',gap:12}}>
          <span style={{...sprite('alien'),flexShrink:0,width:74,height:74}}/>
          <div><b style={{fontSize:22}}>Groo’s Earth notebook · {learned(p.trophies?.earth).length} / {notes.length}</b>
          <p style={{margin:'6px 0'}}>{learned(p.trophies?.earth).length===notes.length?'Report ready for the captain!':'Play Explain It to Groo to fill a page.'}</p></div>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(190px,1fr))',gap:10}}>
          {learned(p.trophies?.earth).map(page=><div key={page.id} style={{background:'white',borderRadius:16,padding:14}}>
            <b>{page.name}</b><p style={{margin:'6px 0'}}>{page.note}</p>
          </div>)}
        </div>
      </section>}
      {p.box && <section id="box-shelf" style={{background:'linear-gradient(150deg,#14324d,#185a62)',borderRadius:24,padding:20,color:'white'}}>
        <b style={{fontSize:22}}>Mystery shelf · {objects.filter(o=>p.box?.includes(o.id)).length} / {objects.length}</b>
        <p style={{margin:'6px 0 15px'}}>Play What’s in the Box? to keep treasures on this device.</p>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(74px,1fr))',gap:10}}>
          {objects.map(o=>{
            const found=p.box?.includes(o.id);
            return <div key={o.id} style={{textAlign:'center',background:found?'#fff2d1':'#102941',color:found?'#462d52':'#9ac4cf',padding:'12px 2px',borderRadius:15,boxShadow:'0 4px #061f36',fontWeight:800,fontSize:14}}>
              <div aria-hidden="true" style={{fontSize:37,height:56,width:56,margin:'0 auto',...(found?sprite(o.id):{})}}>{found?'':'?'}</div>{found?o.name:'Hidden'}
            </div>;
          })}
        </div>
      </section>}
      {!!p.stamps?.length && <section id="trip-stamps" style={{background:'#fff6df',padding:20,borderRadius:24,color:'#282444'}}>
        <b style={{fontSize:22}}>Stamps from this ride</b>
        <div style={{display:'flex',gap:18,flexWrap:'wrap',marginTop:14}}>
          {p.stamps.map(s=><div key={s.kind} style={{display:'grid',justifyItems:'center',gap:8,fontWeight:800}}>
            <img width="74" height="74" src={'assets/discoveries/'+s.kind+'.svg'} alt="" style={{borderRadius:'50%',border:'5px solid #ffc650',boxShadow:'0 3px #b97425'}}/>
            {s.name} × {s.count}
          </div>)}
        </div>
      </section>}
      <div id="places"><span className="label">Places we've learned about · {p.places.length}</span>
        {p.places.length
          ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>{p.places.slice().reverse().slice(0, 24).map(x => (
            <span key={x.type + x.name} className="placechip" style={{ background: '#fff', color: '#1f2440', borderRadius: 18, padding: '10px 16px', display: 'flex', alignItems: 'center', gap: 12, fontSize: 17, maxWidth: '100%' }}>
              <img alt="" loading="lazy" width="52" height="52" style={{ flex: 'none' }}
                src={'assets/discoveries/' + encodeURIComponent(x.type) + '.svg'} onError={e => { e.currentTarget.hidden = true; }} />
              <span style={{ display: 'grid', overflowWrap: 'anywhere' }}>
                <b>{x.name}</b>
                <small style={{ opacity: .7 }}>{(x.type.charAt(0).toUpperCase() + x.type.slice(1)).replace(/_/g, ' ')}</small>
              </span>
            </span>
          ))}</div>
          : <div className="sub">When Juniper spots a real place, say yes to its fun fact and it joins your collection here.</div>}
      </div>
    </div>
    {pending && <Gate url={pending}
      onYes={() => { if (p.onDrawing(pending)) p.onRide({ shape: 'draw', paint }); setPending(null); setPad(false); setDrawn(n => n + 1); }}
      onNo={() => setPending(null)} />}
  </>;
}
