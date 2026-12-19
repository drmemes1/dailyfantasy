import type {Fix} from '../engine/world';
import type {TilesApi} from './roadside';

export const scenes={
  bridge:{name:'Bridge builders',intro:'My spaceship floats. How do Earthlings hold a road up in the air?',questions:['t-cd99e53e','t-cd02b948','t-4f622041','t-51011764'],fact:'mg_extra_4f622041'},
  tunnel:{name:'Tunnel echoes',intro:'Echo! Echo! Did I just make friends with myself? Bats use echoes to hunt in the dark.',questions:['t-82c78ff8'],fact:'mg_extra_82c78ff8'},
  skyline:{name:'Skyline scouts',intro:'Your buildings are so tall. Do the clouds ever knock on the windows?',questions:['t-1ce62098'],fact:'mg_extra_1ce62098'}
};
export type Scene=keyof typeof scenes;
type Tile=Awaited<ReturnType<TilesApi['get']>>;
type Segment={ax:number;ay:number;dx:number;dy:number;length:number;kind:Scene|null};
const roads=new Set(['motorway','trunk','primary','secondary','tertiary','minor','service']);
const cache=new WeakMap<Tile,Segment[]>();
function segments(tile:Tile){
  let result=cache.get(tile);
  if(result)return result;
  result=[];
  for(const f of tile.layers.transportation?.features??[]){
    if(f.type!==2||!roads.has(String(f.props.class)))continue;
    const k=f.props.brunnel,kind=k==='bridge'||k==='tunnel'?k:null;
    for(const line of f.geo())for(let i=1;i<line.length;i++){
      const [ax,ay]=line[i-1],dx=line[i][0]-ax,dy=line[i][1]-ay,length=Math.hypot(dx,dy);
      if(length>0)result.push({ax,ay,dx,dy,length,kind});
    }
  }
  cache.set(tile,result);
  return result;
}

// Match heading as well as distance. A parallel surface road wins an
// ambiguous match. A rail tunnel or a crossing road overhead cannot qualify.
export function classify(tile:Tile,x:number,y:number,scale:number,heading:number):Scene|null{
  const a=heading*Math.PI/180,ux=Math.sin(a),uy=-Math.cos(a);
  let plain=Infinity,best=Infinity,scene:Scene|null=null;
  for(const l of segments(tile)){
    if(Math.abs(l.dx*ux+l.dy*uy)<.91*l.length)continue;
    const rx=x-l.ax,ry=y-l.ay;
    const t=Math.max(0,Math.min(1,(rx*l.dx+ry*l.dy)/(l.length*l.length)));
    const distance=Math.hypot(rx-t*l.dx,ry-t*l.dy)*scale;
    if(!l.kind)plain=Math.min(plain,distance);
    else if(distance<best){best=distance;scene=l.kind;}
  }
  if(best<=14&&best+4<plain)return scene;
  return null;
}

// A city sighting is nearby tall buildings, never an inferred city name.
const towers=new WeakMap<Tile,number[][]>();
export function skyline(tile:Tile,x:number,y:number,scale:number){
  let points=towers.get(tile);
  if(!points){
    points=[];
    for(const f of tile.layers.building?.features??[]){
      if(Number(f.props.render_height??f.props.height)>=35){
        const p=f.geo()[0]?.[0];if(p)points.push(p);
      }
    }
    towers.set(tile,points);
  }
  return points.filter(p=>Math.hypot(p[0]-x,p[1]-y)*scale<400).length>=5;
}

export function crossings(){
  const seen=new Set<Scene>(),queue:{kind:Scene;at:number}[]=[];
  let prior:{kind:Scene;at:number;x:number;y:number}|undefined,serial=0,last=-Infinity;
  return {
    async update(fix:Fix|null,tiles?:TilesApi){
      const token=++serial;
      if(!fix||!tiles?.cached||!(fix.accuracy<=22)||fix.heading==null||!Number.isFinite(fix.heading)||!((fix.mph??0)>3)){
        prior=undefined;return;
      }
      if(seen.size===3)return;
      const [x,y]=tiles.toG(fix.lat,fix.lon),tx=Math.floor(x/4096),ty=Math.floor(y/4096);
      const tile=await tiles.cached(tx,ty);
      if(token!==serial)return;
      if(!tile){prior=undefined;return;}
      const sx=x-tx*4096,sy=y-ty*4096,m=tiles.metresPerG(fix.lat);
      const kind=classify(tile,sx,sy,m,fix.heading)??(!seen.has('skyline')&&skyline(tile,sx,sy,m)?'skyline':null);
      if(!kind||seen.has(kind)){prior=undefined;return;}
      const at=fix.at;
      if(!prior||prior.kind!==kind||at<=prior.at||at-prior.at>12000){prior={kind,x,y,at};return;}
      const distance=Math.hypot(prior.x-x,prior.y-y)*m;
      // Leave short freeway overpasses for the usual scenery layer.
      if(distance<(kind==='bridge'?70:20))return;
      const radians=fix.heading*Math.PI/180;
      const along=((x-prior.x)*Math.sin(radians)-(y-prior.y)*Math.cos(radians))*m;
      if(along<distance*.8){prior=undefined;return;}
      if(distance<=Math.min(350,(at-prior.at)*.06+12)){
        queue.push({kind,at});seen.add(kind);
      }
      prior=undefined;
    },
    due(now:number){return now-last>=75000?queue.find(q=>now>=q.at&&now-q.at<120000)?.kind:undefined;},
    take(kind:Scene,now:number){
      const i=queue.findIndex(q=>q.kind===kind);
      if(i>=0){queue.splice(i,1);last=now;}
    }
  };
}
