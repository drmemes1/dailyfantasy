// Decorative landscape and roof details, derived only from the local atlas.
// Grid coordinates are the same z14 tile pixels used by tiles.js.
import {Mesh, type Geo, type Point} from './mesh';

type Feature={type:number;props:Record<string,unknown>;geo():Geo[][]};
type Tile={x:number;y:number;layers:Record<string,{features:Feature[]}>};
declare const Tiles:{
  get(x:number,y:number):Promise<Tile>; toG(lat:number,lon:number):Geo; fromG(x:number,y:number):Geo;
  metresPerG(lat:number):number;
};
const masks=new WeakMap<Tile,Uint8ClampedArray>();
const SIDE=512;
function mask(tile:Tile){
  const cached=masks.get(tile);if(cached)return cached;
  const el=document.createElement('canvas');el.width=el.height=SIDE;
  const ctx=el.getContext('2d',{willReadFrequently:true})!;
  ctx.scale(SIDE/4096,SIDE/4096);
  ctx.fillStyle='#505050';ctx.fillRect(0,0,4096,4096);
  ctx.lineJoin='round';ctx.lineCap='round';
  // Bright pixels invite denser stands. Clear roads, shorelines and structures.
  for(const layer of ['park','landcover','landuse','water','waterway','transportation','building']){
    for(const f of tile.layers[layer]?.features??[]){
      if(f.type===1)continue;
      const k=String(f.props.class);
      let tone='#000',width=8;
      if(layer==='park'||layer==='landcover'){
        if(k==='wood'||k==='forest')tone='#fff';
        else if(k==='grass'||layer==='park')tone='#aaa';
      }else if(layer==='landuse'){
        if(!['pitch','parking','industrial','railway','playground','commercial','retail'].includes(k))continue;
      }else if(layer==='transportation'){
        width=['motorway','trunk','primary'].includes(k)?90:['secondary','tertiary','minor'].includes(k)?59:k==='service'?32:16;
      }else if(layer==='waterway')width=28;
      ctx.fillStyle=ctx.strokeStyle=tone;ctx.lineWidth=width;
      ctx.beginPath();
      for(const ring of f.geo()){
        for(let i=0;i<ring.length;i++){
          const [x,y]=ring[i];if(!i)ctx.moveTo(x,y);else ctx.lineTo(x,y);
        }
        if(f.type===3)ctx.closePath();
      }
      if(f.type===3)ctx.fill('evenodd');
      if(tone==='#000')ctx.stroke();
    }
  }
  const pixels=ctx.getImageData(0,0,SIDE,SIDE).data,mask=new Uint8ClampedArray(SIDE*SIDE);
  for(let i=0;i<mask.length;i++)mask[i]=pixels[4*i];
  masks.set(tile,mask);
  return mask;
}

const rand=(x:number,y:number)=>{
  let s=Math.imul(x,0x7b3d1595)^Math.imul(y,0x1b873593);
  s=Math.imul(s^(s>>>16),0x85ebca6b);
  return ((s^(s>>>13))>>>0)/4294967296;
};
export function tree(m:Mesh,x:number,y:number,s:number,type:number){
  const pine=type<.25;
  const green=pine?0x26795e:type<.4?0x459958:type<.62?0x7ab84a:type<.91?0x4fa36b:0xe5ad4a;
  const n=7;
  const v=(i:number,r:number,z:number,offset=0):Point=>{
    const t=type*12+2*Math.PI*i/n+offset;
    return [x+r*s*Math.cos(t),y+r*s*Math.sin(t),s*z];
  };
  const shadow=(i:number):Point=>[x+s*(Math.cos(i*2*Math.PI/n)*1.28-.36),y+s*(Math.sin(i*2*Math.PI/n)*1.35+.58),.16];
  for(let i=0;i<n;i++)m.tri([x,y,.16],shadow(i),shadow(i+1),0x133a42,1,.31);
  m.box(x,y,.18,s*.23,s*.24,s,0x704932);
  for(let i=0;i<n;i++){
    const f=.88+.25*Math.cos(type*12+(i+.5)*2*Math.PI/n+.84);
    if(pine){
      for(let j=0;j<3;j++){
        const at=j*.67+.7,r=.94-j*.17;
        m.tri(v(i,r,at),v(i+1,r,at),v(i,0,at+1.52),green,f*(.88+j*.11));
      }
    }else{
      const a=v(i,1,1.38),b=v(i+1,1,1.38),c=v(i,.71,2.03,.36),d=v(i+1,.71,2.03,.36);
      m.tri(a,b,v(i,0,.55),green,f*.59);
      m.tri(a,b,c,green,f*.97);m.tri(b,c,d,green,f*1.04);
      m.tri(c,d,v(0,.17,2.34),green,1.12+f*.16);
    }
  }
}

// Fit an oriented rectangle to compact buildings. Keep irregular footprints
// and courtyards as modelled by the base map.
export function roof(m:Mesh,ring:Geo[],z:number,seed:number){
  let len=0,ux=0,uy=0,area=0;
  for(let i=1;i<ring.length;i++){
    const [x,y]=ring[i-1],[a,b]=ring[i],d=(x-a)**2+(y-b)**2;
    if(d>len){len=d;ux=a-x;uy=b-y;}
    area+=x*b-y*a;
  }
  if(len<15||Math.abs(area)<65)return;
  ux/=Math.sqrt(len);uy/=Math.sqrt(len);
  let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity;
  for(const [x,y] of ring){
    const u=x*ux+y*uy,v=y*ux-x*uy;
    l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v);
  }
  const w=r-l,d=b-t;
  if(d<3||Math.abs(area)<1.64*w*d)return;
  const pt=(u:number,v:number,h:number):Point=>[u*ux-v*uy,u*uy+v*ux,z+h];
  const mid=(t+b)/2;
  if(z<13&&d<22&&w<38){
    const height=Math.min(d*.35,5), ridge=Math.min(w*.26,d*.32);
    const a=pt(l-.5,t-.5,0),c=pt(r+.5,t-.5,0),e=pt(r+.5,b+.5,0),f=pt(l-.5,b+.5,0);
    const p=pt(l+ridge,mid,height),q=pt(r-ridge,mid,height);
    const col=[0xce7655,0x537994,0x70848a,0xb35d49,0x728695,0xa57558][Math.floor(seed*6)];
    m.quad(a,c,q,p,col,.92);m.quad(e,f,p,q,col,.72);
    m.tri(a,p,f,col,1.17);m.tri(c,e,q,col,.65);
    m.beam(p,q,.43,col);
    if(seed>.36){
      const [x,y]=pt(l+w*.29,mid,0);
      m.box(x,y,z,1.5,1.5,height+1.4,0xb4775b);
      m.box(x,y,z+height+1.4,1.8,1.8,.4,0xffdfb1);
    }
  }else if(w>12&&d>10){
    const [x,y]=pt(l+w*.44,mid,0);
    m.box(x,y,z,6,5,2.4,0x95a7aa);
    m.box(x,y,z+2.4,6.5,5.6,.32,0xbac9c7);
    m.box(x,y,z+2.76,3,3,.16,0x536979);
    for(let i=1;i<ring.length;i++)m.beam([...ring[i-1],z+.2],[...ring[i],z+.2],.65,0xb6bbad);
  }
}

export async function neighborhood(lng:number,lat:number){
  const m=new Mesh([lng,lat]);
  const [cx,cy]=Tiles.toG(lat,lng),k=Tiles.metresPerG(lat),radius=420/k;
  const jobs:Promise<Tile>[]=[];
  for(let i=Math.floor((cx-radius)/4096);i<=Math.floor((cx+radius)/4096);i++)
    for(let j=Math.floor((cy-radius)/4096);j<=Math.floor((cy+radius)/4096);j++)jobs.push(Tiles.get(i,j));
  const trees:number[][]=[],houses:{ring:Geo[],z:number,seed:number,dist:number}[]=[];
  for(const tile of await Promise.all(jobs)){
    const dx=tile.x*4096-cx,dy=tile.y*4096-cy;
    const img=mask(tile);
    for(let i=0;i<128;i++)for(let j=0;j<128;j++){
      const a=tile.x*128+i,b=tile.y*128+j;
      const x=i*32+5+22*rand(a,b),y=j*32+5+22*rand(b,a);
      const X=(dx+x)*k,Y=(dy+y)*k,dist=X*X+Y*Y;
      if(dist>420**2)continue;
      const tone=img[(Math.floor(y*SIDE/4096)*SIDE+Math.floor(x*SIDE/4096))];
      const threshold=tone>210?.91:tone>135?.45:tone>70?.18:0;
      if(rand(a+31,b)>threshold||!threshold)continue;
      trees.push([X,Y,3.1+rand(a+21,b)*4.5,rand(a,b-7),dist]);
    }
    for(const f of tile.layers.building?.features??[]){
      if(f.props.pylon||f.type!==3)continue;
      const h=Math.min(Number(f.props.render_height??6),80)*.85+.5;
      for(const ring of f.geo()){
        if(ring.length<4||ring.length>38)continue;
        const [x,y]=ring[0];
        const dist=((x+dx)**2+(y+dy)**2)*k*k;
        if(x<0||y<0||x>=4096||y>=4096||dist>420**2)continue;
        houses.push({ring:ring.map(([a,b])=>[(a+dx)*k,(b+dy)*k]),z:h,seed:rand(x,y),dist});
      }
    }
  }
  for(const [x,y,s,t] of trees.sort((a,b)=>a[4]-b[4]).slice(0,510))tree(m,x,y,s,t);
  for(const house of houses.sort((a,b)=>a.dist-b.dist).slice(0,440))roof(m,house.ring,house.z,house.seed);
  return m;
}
