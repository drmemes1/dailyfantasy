// Geometry in local metres. Keep each batch close to its origin, so a phone GPU
// never subtracts two nearly equal world coordinates at street zoom.
export type Point = [number, number, number];
export type Geo = [number, number];
export const mercator = ([lng, lat]: Geo): Geo =>
  [(lng + 180) / 360, .5 - Math.asinh(Math.tan(lat * Math.PI / 180)) / (2 * Math.PI)];
export const metre = (lat: number) => 1 / (40075016.686 * Math.cos(lat * Math.PI / 180));
export const delta = (a: Point, b: Point): Point => [a[0]-b[0], a[1]-b[1], a[2]-b[2]];
export const plus = (a: Point, b: Point): Point => [a[0]+b[0], a[1]+b[1], a[2]+b[2]];
const normal = (a: Point,b: Point,k: number): Point => {
  const x=a[1]*b[2]-a[2]*b[1],y=a[2]*b[0]-a[0]*b[2],z=a[0]*b[1]-a[1]*b[0];
  const f=k/(Math.hypot(x,y,z)||1);
  return [x*f,y*f,z*f];
};

export class Mesh {
  readonly vertices: number[]=[];
  readonly origin: Geo;
  readonly k: number;
  readonly axis: Geo;
  constructor(start: Geo, end?: Geo) {
    this.origin=mercator(start);
    this.k=metre(start[1]);
    const [x,y]=end?this.local(end):[1,0];
    const r=Math.hypot(x,y);
    this.axis=[x/r,y/r];
  }
  local(p: Geo): Geo {
    const [x,y]=mercator(p);
    return [(x-this.origin[0])/this.k,(y-this.origin[1])/this.k];
  }
  // Accent lights use an extra unit of alpha as an emissive material flag.
  vertex([x,y,z]:Point,c:number,f:number,alpha:number){
    const [a,b]=this.axis;
    this.vertices.push(x*a-y*b,x*b+y*a,z,(c>>16)*f/255,((c>>8)&255)*f/255,(c&255)*f/255,alpha);
  }
  tri(a:Point,b:Point,c:Point,col:number,f=1,alpha=1){
    this.vertex(a,col,f,alpha);this.vertex(b,col,f,alpha);this.vertex(c,col,f,alpha);
  }
  quad(a:Point,b:Point,c:Point,d:Point,col:number,f=1,alpha=1){
    this.tri(a,b,c,col,f,alpha);this.tri(a,c,d,col,f,alpha);
  }
  box(x:number,y:number,z:number,w:number,d:number,h:number,col:number,light=false){
    const a:Point=[x-w/2,y-d/2,z], b:Point=[x+w/2,y-d/2,z], c:Point=[x+w/2,y+d/2,z], e:Point=[x-w/2,y+d/2,z];
    const top=(p:Point):Point=>[p[0],p[1],p[2]+h], A=top(a),B=top(b),C=top(c),D=top(e),k=light?2:1;
    this.quad(A,B,C,D,col,1.08,k);
    this.quad(a,b,B,A,col,.62,k);this.quad(b,c,C,B,col,.76,k);
    this.quad(c,e,D,C,col,.91,k);this.quad(e,a,A,D,col,.83,k);
    if(z>0)this.quad(a,b,c,e,col,.46,k);
  }
  beam(a:Point,b:Point,width:number,col:number,light=false){
    const v=delta(b,a),u=normal(v,Math.abs(v[0])+Math.abs(v[1])<.001?[1,0,0]:[0,0,1],width*.5);
    const w=normal(u,v,width*.5);
    const p=[plus(u,w),delta(u,w),delta([0,0,0],plus(u,w)),delta(w,u)];
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      this.quad(plus(a,p[i]),plus(b,p[i]),plus(b,p[j]),plus(a,p[j]),col,[.84,.62,.74,1.1][i],light?2:1);
    }
  }
}
