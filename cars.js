// cars.js: the family's ride. The rides listed in rides.json, any paint, or a drawing a grown-up has approved.
// A painted car is the neutral grey base picture with the paint laid over the painted panels only (the mask), blended with multiply.
// Everything is painted on a canvas, so it works the same in every browser and on the map. Nothing leaves the device.
const Cars = (() => {
  const DIR = 'assets/cars/';
  // Filled from rides.json by load(); this short list is only used if that file cannot be read.
  const SHAPES = [['sedan', 'Swift', 'Sedan'], ['hatch', 'Pebble', 'Hatchback'], ['suv', 'Roamer', 'SUV'], ['pickup', 'Timber', 'Pickup'], ['van', 'Wander', 'Van']].map(([id, name, kind]) => ({ id, name, kind, status: 'ready' }));
  let loaded = null;
  function load() {
    return loaded || (loaded = fetch('rides.json', { signal: globalThis.AbortSignal?.timeout?.(4000) }).then(r => r.json()).then(d => {
      const list = (d.rides || []).filter(r => /^[a-z0-9]+$/.test(r.id || '') && r.name);
      if (list.length) SHAPES.splice(0, SHAPES.length, ...list.map(r => ({ id: r.id, name: r.name, kind: r.kind || '', status: r.status === 'soon' ? 'soon' : 'ready', mapWidth: +r.mapWidth || 84, price: Math.max(0, parseInt(r.price, 10) || 0) })));
    }).catch(() => {}));
  }
  const ready = id => SHAPES.some(s => s.id === id && s.status === 'ready');
  const PAINTS = [['Red', '#C8273B'], ['Blue', '#1F5FD0'], ['White', '#F4F5F7'], ['Silver', '#AEB4C0'], ['Black', '#2A2D36'], ['Green', '#2F6B4A'], ['Sunshine', '#F2B544'], ['Grape', '#7A5CE0']].map(([name, c]) => ({ name, c }));
  const imgs = {};
  const img = src => imgs[src] || (imgs[src] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; }));

  // The choice is kept in this browser only. The drawing is stored only after a grown-up approves it.
  function ride() {
    let r = {};
    r = GrooEngine.saved.get('ride');
    if (r.shape !== 'draw' && !ready(r.shape)) r.shape = 'sedan';
    if (!/^#[0-9a-f]{6}$/i.test(r.paint || '')) r.paint = PAINTS[0].c;
    if (r.shape === 'draw' && !drawing()) r.shape = 'sedan';
    return r;
  }
  function save(r) {
    const wrap = r.wrap ?? ride().wrap;
    return GrooEngine.saved.set('ride', { shape: r.shape, paint: r.paint, ...(wrap ? { wrap } : {}) });
  }
  // Earned through games, never miles or a particular route. Each design
  // keeps the family's paint as its base. Both views use the same body mask.
  const crewFinishes=[
    {id:'jetstream',need:1,name:'Jetstream',swatch:'linear-gradient(125deg,#18304b 33%,#7aead9 33% 49%,#18304b 49% 57%,#fff1c2 57% 68%,#18304b 68%)'},
    {id:'harbor',need:3,name:'Harbor wave',swatch:'linear-gradient(165deg,#117989 45%,#ffefd2 45% 53%,#194361 53%)'},
    {id:'skyline',need:5,name:'Skyline gold',swatch:'linear-gradient(155deg,#e48e58 40%,#ffdd8d 40% 57%,#132943 57%)'}
  ];
  function crewWraps(){
    const stamps=E.saved.get('minigames').sets?.crew||[];
    const count=['alien','bingo','rather','box','guardian'].filter(id=>stamps.includes(id)).length;
    return crewFinishes.filter(w=>w.need<=count);
  }
  function crewPaint(g,w,h,id,top){
    g.save();g.scale(w,h);
    const ink='#122740',cream='#fff2ce',gold='#ffd272';
    if(id==='jetstream'){
      g.transform(1,0,-.36,1,.18,0);
      for(const [x,width,c] of [[.35,.30,ink],[.39,.095,'#73efd7'],[.53,.075,cream]]){
        g.fillStyle=c;g.fillRect(x,0,width,1);
      }
    }else if(id==='harbor'){
      for(const [y,c] of [[.49,cream],[.52,'#45d7cc'],[.60,'#137687'],[.68,ink]]){
        g.fillStyle=c;g.beginPath();g.moveTo(0,y);
        for(let i=0;i<3;i++){
          const x=i/3;
          g.bezierCurveTo(x+.14,y+.24,x+.2,y-.24,x+1/3,y);
        }
        g.lineTo(1,1);g.lineTo(0,1);g.fill();
      }
      if(top){g.fillStyle=cream;g.fillRect(0,.21,1,.04)}
    }else{
      g.fillStyle=gold;g.beginPath();g.ellipse(.58,.53,.085,.085*w/h,0,0,Math.PI*2);g.fill();
      for(let i=0;i<22;i++){
        const x=i/22,y=.42+((i*17)%11)*.023;
        g.fillStyle=ink;g.fillRect(x,y,.047,1-y);
        if(i%5===0)g.fillRect(x+.018,y-.09,.006,.1);
        g.fillStyle=gold;
        for(let j=0;j<3;j++)g.fillRect(x+.011,y+.025+j*.05,.012,.019);
      }
      g.fillStyle=gold;g.fillRect(0,.76,1,.026);
    }
    g.restore();
  }
  // Livery uses the existing body mask, preserving windows, tyres and highlights.
  function livery(g, w, h, id,view) {
    if(crewFinishes.some(f=>f.id===id))return crewPaint(g,w,h,id,view==='top');
    const duo = {fern:['#126758','#a6f068'],ember:['#932542','#ffb433'],midnight:['#22285d','#87dcff']}[id];
    if(Array.isArray(duo)){
      g.fillStyle=duo[0];g.fillRect(0,0,w,h);
      g.fillStyle=duo[1];g.save();g.scale(w,h);
      if(id==='midnight'){
        for(let i=0;i<34;i++){
          const x=i*.619%1,y=i*.391%1,r=i%4?.013:.032;
          g.beginPath();g.moveTo(x,y-r*2);g.lineTo(x+r*.3,y-r*.4);g.lineTo(x+r,y);g.lineTo(x+r*.3,y+r*.4);g.lineTo(x,y+r*2);g.lineTo(x-r*.3,y+r*.4);g.lineTo(x-r,y);g.lineTo(x-r*.3,y-r*.4);g.fill();
        }
      }else if(id==='fern'){
        for(let i=0;i<8;i++){
          const x=i*.14;
          g.beginPath();g.moveTo(x-.09,.85);g.quadraticCurveTo(x-.09,.42,x+.11,.31);g.quadraticCurveTo(x+.08,.7,x-.09,.85);g.fill();
        }
      }else{
        for(const y of [.22,.58,.78]){
          g.beginPath();g.moveTo(0,y);g.lineTo(.73,y+.1);g.lineTo(.29,y+.15);g.lineTo(0,y+.22);g.fill();
        }
      }
      g.restore();
    }else if(id==='podium'){
      g.fillStyle='#16435b';g.fillRect(0,0,w,h);
      g.fillStyle='#20dbc0';g.fillRect(0,h*.28,w,h*.46);
      g.fillStyle='#ffe07a';g.fillRect(0,h*.23,w,h*.028);
      for(let i=0;i<18;i++)for(let j=0;j<2;j++){
        g.fillStyle=(i+j)%2?'#122843':'#fffce5';
        g.fillRect(w*i/18,h*(.55+j*.09),w/18+1,h*.09+1);
      }
    }else if(id==='grove'){
      g.fillStyle='#135547';g.fillRect(0,0,w,h);
      g.fillStyle='#f5c24d';g.fillRect(0,h*.42,w,h*.12);g.fillRect(0,h*.58,w,h*.025);
    } else if (id === 'comet') {
      g.fillStyle = '#fff7d1';
      for (const x of [.35,.47]) {
        g.beginPath(); g.moveTo(x*w,0); g.lineTo((x+.075)*w,0);
        g.lineTo((x-.105)*w,h); g.lineTo((x-.18)*w,h); g.fill();
      }
    } else if (id === 'aurora' || id === 'sunburst') {
      const gradient = g.createLinearGradient(0,0,w,h*.3);
      const colors = id === 'aurora' ? ['#33fbd0','#349afa','#834beb','#fe8af6'] : ['#ff3872','#ff7622','#ffdc45','#fff5aa'];
      colors.forEach((c,i)=>gradient.addColorStop(i/3,c));
      g.fillStyle=gradient; g.fillRect(0,0,w,h);
    }
  }
  const drawing = () => GrooEngine.saved.get('drawing');
  function saveDrawing(url) { if (url) return GrooEngine.saved.set('drawing', url); GrooEngine.saved.remove('drawing'); return true; }

  // A plain painted car for when the pictures are missing.
  function simple(view, paint) {
    const c = document.createElement('canvas'), g = c.getContext('2d');
    if (view === 'top') {
      c.width = 360; c.height = 180;
      g.fillStyle = paint; g.strokeStyle = 'rgba(31,36,64,.35)'; g.lineWidth = 6;
      g.beginPath(); g.roundRect(20, 25, 320, 130, 60); g.fill(); g.stroke();
      g.fillStyle = '#3a4156'; g.beginPath(); g.roundRect(210, 45, 70, 90, 22); g.fill(); g.beginPath(); g.roundRect(70, 50, 50, 80, 18); g.fill();
    } else {
      c.width = 560; c.height = 210;
      g.fillStyle = paint; g.beginPath(); g.roundRect(30, 80, 500, 80, 36); g.fill(); g.beginPath(); g.roundRect(140, 30, 260, 90, 50); g.fill();
      g.fillStyle = '#9fb6d6'; g.beginPath(); g.roundRect(170, 48, 90, 50, 14); g.fill(); g.beginPath(); g.roundRect(275, 48, 95, 50, 14); g.fill();
      g.fillStyle = '#2a2d36'; for (const x of [140, 420]) { g.beginPath(); g.arc(x, 162, 40, 0, 7); g.fill(); }
      g.fillStyle = '#c9ccd6'; for (const x of [140, 420]) { g.beginPath(); g.arc(x, 162, 18, 0, 7); g.fill(); }
    }
    return c;
  }

  // Paint one view ('side' or 'top') of a shape. Resolves to a canvas.
  // Convert the high-contrast studio set to the same midtone range as the
  // softer road cars. Cache once per view, keeping chrome and glass separate.
  const lit = new WeakMap();
  function daylight(base, mask, shape, view) {
    if(!['storm','blaze','rumble','riptide','falcon'].includes(shape) || (shape==='falcon' && view==='top'))return base;
    if(lit.has(base))return lit.get(base);
    const w=base.naturalWidth,h=base.naturalHeight;
    const c=document.createElement('canvas'); c.width=w;c.height=h;
    const g=c.getContext('2d',{willReadFrequently:true});
    g.drawImage(mask,0,0);
    const areas=g.getImageData(0,0,w,h).data;
    g.clearRect(0,0,w,h);g.drawImage(base,0,0);
    const pixels=g.getImageData(0,0,w,h),d=pixels.data;
    for(let i=0;i<d.length;i+=4){
      if(!d[i+3])continue;
      const l=(d[i]+d[i+1]*2+d[i+2])/4,amt=areas[i+3]/255;
      const body=105+144*Math.sqrt(l/255);
      for(let j=0;j<3;j++){
        const trim=18+0.89*d[i+j]+j*4;
        d[i+j]=body*amt+trim*(1-amt);
      }
    }
    g.putImageData(pixels,0,0);
    lit.set(base,c);
    return c;
  }
  async function paint(shape, view, colour, wrap) {
    if (wrap == null && window.GrooEngine && typeof E !== 'undefined' && E.wallet) {
      const selected = ride().wrap;
      const buddy=['fern','ember','midnight'].indexOf(selected);
      if (selected && (crewWraps().some(w=>w.id===selected) || (selected==='podium'&&E.saved.get('minigames').sets?.orbit?.includes('champion')) || (buddy>=0 && E.saved.get('buddies').bonds[buddy]===3) || E.wallet.bought().includes('upgrade:' + selected) || (selected==='grove' && ['guardian','flint','orbit'].every(id=>E.saved.get('minigames').sets?.guardians?.includes(id))))) wrap = selected;
    }
    if (shape === 'draw') {
      const url = drawing(); if (!url) return simple(view, colour);
      const i = await img(url), c = document.createElement('canvas');
      c.width = i.naturalWidth; c.height = i.naturalHeight; c.getContext('2d').drawImage(i, 0, 0); return c;
    }
    try {
      const [base, mask] = await Promise.all([img(DIR + shape + '-' + view + '.png'), img(DIR + shape + '-' + view + '-mask.png')]);
      const w = base.naturalWidth, h = base.naturalHeight;
      const tint = document.createElement('canvas'); tint.width = w; tint.height = h;
      const t = tint.getContext('2d'); t.fillStyle = colour; t.fillRect(0, 0, w, h); livery(t,w,h,wrap,view); t.globalCompositeOperation = 'destination-in'; t.drawImage(mask, 0, 0, w, h);
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const g = c.getContext('2d'); g.drawImage(daylight(base,mask,shape,view), 0, 0); g.globalCompositeOperation = 'multiply'; g.drawImage(tint, 0, 0);
      return c;
    } catch (e) { return simple(view, colour); }
  }
  return { SHAPES, PAINTS, DIR, load, ride, save, drawing, saveDrawing, paint, crewWraps, crewFinishes };
})();
