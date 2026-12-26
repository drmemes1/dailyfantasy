import {Mesh, type Point} from './mesh';

// One seamless, world-anchored surface. Broad patches of turquoise over
// deeper water, with much smaller ridges catching the sun. No frame timer.
export function water(night:boolean){
  const n=512,pixels=new Uint8ClampedArray(n*n*4);
  let seed=127;
  const random=()=>((seed=(seed*16807)%2147483647)/2147483647);
  const noise=(w:number,h:number)=>{
    const grid=Float32Array.from({length:w*h},random);
    return (x:number,y:number)=>{
      const u=x*w/n+w,v=y*h/n+h,i=Math.floor(u),j=Math.floor(v);
      const t=u-i,r=v-j,a=j%h*w,b=(j+1)%h*w,c=i%w,d=(i+1)%w;
      return ((1-t)*grid[a+c]+t*grid[a+d])*(1-r)+((1-t)*grid[b+c]+t*grid[b+d])*r;
    };
  };
  const deep=noise(3,4),shoals=noise(7,10),swell=noise(15,35),wind=noise(26,139),fine=noise(75,210);
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const bend=y+swell(x,y)*5+shoals(x,y)*14;
    const wave=wind(x,bend)*.72+fine(x,bend)*.28;
    const sun=Math.max(0,wave-.75)*4;
    const t=deep(x,y)*.58+shoals(x,y)*.27+swell(x,y)*.15;
    const grain=(wave-.5)*40+random()*4;
    const i=(y*n+x)*4;
    pixels[i]=(night?10+19*t:8+t*46)+grain*.45+sun*(night?65:220);
    pixels[i+1]=(night?33+t*49:113+105*t)+grain+sun*(night?116:155);
    pixels[i+2]=(night?58+t*68:168+43*t)+grain*.74+sun*(night?145:110);
    pixels[i+3]=255;
  }
  return new ImageData(pixels,n,n);
}

// A fictional model ferry in open water. No live vessel data or game target.
export function ferry(){
  const m=new Mesh([-73.99376,40.70633],[-73.9901,40.70755]);
  const trim=0xfffcda, orange=0xfb8231, glass=0x244464;
  const hull=(z:number,w:number,x:number):Point[]=>[[-21,-w,z],[12,-w,z],[18,-w*.72,z],[x,0,z],[18,w*.72,z],[12,w,z],[-21,w,z]];
  const band=(a:Point[],b:Point[],col:number)=>{
    for(let i=0;i<a.length;i++){
      const j=(i+1)%a.length;
      m.quad(a[i],a[j],b[j],b[i],col,i<3?.73:1);
      m.tri([0,0,b[i][2]],b[i],b[j],col);
    }
  };
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const a:Point=[23,0,.18],b:Point=[6,(8+i)*side,.18],c:Point=[-60,(17+4*i)*side,.18];
      m.tri(a,b,c,0xb5fcfc,1,.32);
    }
    for(let i=0;i<9;i++){
      const x=-15-i*5,y=side*(9+i*.94);
      m.tri([x,y,.25],[x-13,y+side*4,.25],[x-3,y+side*2.6,.25],0xfaffee,1,.62-i*.05);
    }
  }
  band(hull(.3,6,21),hull(3,7,23),glass);
  band(hull(3,7,23),hull(4,7,23),trim);
  for(let j=0;j<2;j++){
    const x=-2-j,z=4+4*j,w=31-j*4;
    m.box(x,0,z,w,12,4,orange);
    m.box(x,0,z+3.76,w+1.2,13,.53,trim);
    for(let i=0;i<9-j;i++)m.box(x-w/2+1.7+3.25*i,0,z+1.3,2.38,12.15,1.9,glass,i%3!==0);
    m.box(x,0,z+1.25,w+.18,10,1.95,glass);
  }
  m.box(6,0,12.2,7,8,1.3,trim);m.box(6,0,13.5,6.9,7.9,1.5,glass,true);
  m.box(6,0,15,8,9,.7,trim);
  m.box(-5,0,12.2,4,4,4,orange);m.box(-5,0,16.2,4,4,1,glass);
  m.beam([0,0,12],[0,0,19],.54,glass);
  for(const s of [-1,1])m.box(8,s*4,15.7,.95,.95,.9,0xff9d44,true);
  return m;
}
