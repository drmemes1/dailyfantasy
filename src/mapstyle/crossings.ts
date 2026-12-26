import {Mesh, type Geo, type Point} from './mesh';

// Centres of the four mapped pier footprints in the Groo atlas (OSM).
// These stylised cross sections are for the miniature world, not navigation.
export const spans: {from:Geo;to:Geo;stone:boolean}[]=[
  {from:[-73.99435335,40.70410439],to:[-73.99833453,40.70726888],stone:true},
  {from:[-73.98943433,40.70511568],to:[-73.99148794,40.70881175],stone:false}
];

function masonry(m:Mesh,x:number) {
  const stone=0xe4ac78, cream=0xffd9a0;
  for(const side of [-1,0,1]){
    const y=side*22;
    m.box(x,y,0,17,8,9,0x885c50);
    m.box(x,y,8,14,6.7,47,stone);
    for(let i=0;i<14;i++){
      m.box(x,y,9+i*3.1,14.2,6.85,2.89,[0xffc48f,0xeeb281,0xeeb789,0xe8a776][(i+side+1)%4]);
    }
    m.box(x,y,29,15,7.8,1.4,cream);
    m.box(x,y,55,16,8,6,stone);
    m.box(x,y,60,17,9,1.8,cream);
    m.box(x,y,61.8,14,7,1.6,stone);
  }
  // Two open Gothic portals, with stone voussoirs following the pointed arches.
  for(const mid of [-11,11])for(const side of [-1,1]){
    const curve=(t:number):Point=>[x,mid+side*7.7*(1-t*t),30+19*t];
    for(let i=0;i<9;i++){
      const a=curve(i/9),b=curve((i+1)/9);
      const lift=(p:Point,z:number,dx:number):Point=>[x+dx,p[1],z];
      for(const dx of [-7,7]){
        m.quad(lift(a,a[2],dx),lift(b,b[2],dx),lift(b,55,dx),lift(a,55,dx),stone,dx<0?.9:.76);
        m.beam(lift(a,a[2],dx),lift(b,b[2],dx),1.55,i%2?cream:0xf9bf85);
      }
      m.quad(lift(a,a[2],-7),lift(b,b[2],-7),lift(b,b[2],7),lift(a,a[2],7),0x79524b);
    }
  }
  m.box(x,0,51,15,51,2,0xae7358);
  m.box(x,0,53,16,52,1.8,cream);
  m.box(x,0,54.7,14.4,49,3,stone);
  m.box(x,0,57.5,16,51,1.4,cream);
  for(const y of [-11,11])m.box(x,y,58.9,10,12,1,0xac7759);
  m.beam([x,0,63],[x,0,76],.78,0x795845);
  for(let j=0;j<5;j++){
    const z=75-j*1.16;
    m.quad([x,0,z],[x+4,4,z+.4],[x+4,4,z-.76],[x,0,z-1.16],j%2?0xfff4da:0xe85e41);
    m.quad([x+4,4,z+.4],[x+6,11,z-.3],[x+6,11,z-1.46],[x+4,4,z-.76],j%2?0xfff4da:0xed6045);
  }
  m.box(x,0,71.5,3.5,3.7,3.6,0x31548d);
}
function steel(m:Mesh,x:number){
  const blue=0x709ec3, light=0xb1d5e2;
  for(const s of [-1,1]){
    m.box(x,22*s,0,14,9,6,0xab9c86);
    m.box(x,22*s,6,8,5.5,81,blue);
    for(const k of [-1,1])m.box(x+3.7*k,22*s,6,1.6,6.8,82,light);
    m.box(x,22*s,86,11,9,3,blue);
    m.box(x,22*s,89,9,7,2,light);
  }
  for(const z of [26,44,62,80]){
    m.box(x,0,z,9,46,2.8,blue);
    if(z<80)for(const s of [-1,1])m.beam([x,21*s,z],[x,-21*s,z+18],2,light);
  }
}
export function crossing({from,to,stone}:typeof spans[number]){
  const m=new Mesh(from,to),length=Math.hypot(...m.local(to)),mid=length/2;
  const high=stone?61:87, cable=stone?0x783827:0x304969,rail=stone?0xc46842:0x6f9db9;
  const start=-156,end=length+156;
  m.quad([start,-5,.13],[end,-5,.13],[end,58,.13],[start,58,.13],0x092e43,1,.23);
  m.box(mid,0,.3,end-start,44,3.1,0x405063);
  m.box(mid,0,3.4,end-start,41,.42,0x788596);
  m.box(mid,0,3.85,end-start,4,1,0xeec18b);
  for(const x of [0,length]){
    if(stone)masonry(m,x);else steel(m,x);
    for(const s of [-1,1]){
      m.box(x,22*s,high+2,1.8,2,1.8,0xffc169,true);
      m.quad([x-6,20*s,.14],[x+6,20*s,.14],[x+31,20*s+62,.14],[x+19,20*s+62,.14],0x102d48,1,.26);
    }
  }
  for(const side of [-1,1]){
    const y=side*20;
    m.box(mid,y,3.4,end-start,2.8,2,rail);
    m.box(mid,y,5.4,end-start,2.9,.48,0xffdc9f);
    m.box(mid,side*2.3,4,end-start,.46,1.3,0x825039);
    for(let x=start;x<end-6;x+=12){
      for(const l of [8,14])m.box(x,side*l,3.86,5,.46,.08,0xfff9df);
      if((x-start)%36===0){
        m.beam([x,y,5],[x,y,11],.54,0x334455);
        m.box(x,y,10.7,1.62,1.62,2.13,0xffc463,true);
      }
    }
    for(const [a,b,sag] of [[start,0,11],[0,length,high-11],[length,end,11]]){
      const n=Math.ceil((b-a)/11);
      const pt=(i:number):Point=>{
        const t=i/n;
        const z=a===start?7+(high-7)*t:b===end?high-(high-7)*t:high;
        return [a+t*(b-a),y,z-sag*4*t*(1-t)];
      };
      for(let i=0;i<n;i++){
        const p=pt(i),q=pt(i+1);
        m.beam(p,q,1.54,cable);
        m.beam([p[0],y,p[2]+.78],[q[0],y,q[2]+.78],.61,0xffbc79,true);
        if(i)m.beam([p[0],y,5],p,.52,cable);
        if(i%2===0)m.box(p[0],y,p[2]+.66,1,1,1,0xffc25a,true);
      }
    }
    if(stone)for(const x of [0,length])for(const s of [-1,1])for(let i=1;i<=7;i++){
      m.beam([x,y,57],[x+s*(24+i*13),y,5],.39,0xa34e2d);
    }
  }
  return m;
}
