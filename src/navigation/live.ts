// Direct browser calls only. The build may contain a public, Routing-only,
// origin-restricted key. No trip data is sent to Groo or written to storage.
import {parseRoute, valid, type Destination, type Point, type Route} from './route';
import type {Fix} from '../engine/world';

const key = import.meta.env.VITE_TOMTOM_ROUTING_KEY?.trim();
export const available = !!key;
export type Traffic = {start:number; end:number; color:string};
export type Live = {destination:Destination; checked:number; delay:number; sections:Traffic[]};
type Turn = {pointIndex:number; travelTimeInSeconds:number; instructionType:string; message:string};
type Section = {sectionType:string; startPointIndex:number; endPointIndex:number; magnitudeOfDelay:number; delayInSeconds:number};
type Result = {
  summary:{travelTimeInSeconds:number;trafficDelayInSeconds:number};
  legs:{points:{latitude:number;longitude:number}[]}[];
  guidance:{instructions:Turn[]}; sections?:Section[];
};

export function parseLive(destination:Destination, data:Result, now=Date.now()):Route {
  const points:Point[]=data.legs[0].points.map(p=>[p.longitude,p.latitude]);
  const {travelTimeInSeconds:total,trafficDelayInSeconds:delay}=data.summary;
  if(points.length<2 || !points.every(valid) || !Number.isFinite(total) || total<=0 ||
    !Number.isFinite(delay) || delay<0)throw Error('Invalid traffic route');
  const instructions=data.guidance.instructions;
  const last=instructions[instructions.length-1];
  if(last?.instructionType!=='LOCATION_ARRIVAL')throw Error('Missing arrival');
  // Some entrances have more than one arrival. Only the end completes the trip.
  const turns:Turn[]=[{pointIndex:0,travelTimeInSeconds:0,instructionType:'LOCATION_DEPARTURE',message:'Depart'}];
  for(const t of instructions){
    if(t.instructionType==='LOCATION_DEPARTURE'||t.instructionType==='LOCATION_ARRIVAL')continue;
    const prev=turns[turns.length-1];
    if(!Number.isInteger(t.pointIndex)||t.pointIndex<prev.pointIndex||t.pointIndex>=points.length||
      !Number.isFinite(t.travelTimeInSeconds)||t.travelTimeInSeconds<prev.travelTimeInSeconds||
      t.travelTimeInSeconds>total||!t.message?.trim())throw Error('Invalid turn');
    if(t.pointIndex>prev.pointIndex&&t.pointIndex<points.length-1)turns.push(t);
  }
  turns.push({...last,pointIndex:points.length-1,travelTimeInSeconds:total,message:'Destination ahead'});
  const route=parseRoute(destination.label,turns.map((t,i)=>{
    const next=turns[i+1];
    return {name:'',maneuver:{type:next?'depart':'arrive'},
      duration:next?next.travelTimeInSeconds-t.travelTimeInSeconds:0,
      geometry:{coordinates:points.slice(t.pointIndex,(next?.pointIndex??t.pointIndex)+1)}};
  }));
  turns.forEach((t,i)=>route.steps[i].instruction=t.message);
  const sections:Traffic[]=[];
  for(const s of data.sections??[]){
    const {startPointIndex:a,endPointIndex:b}=s;
    if(s.sectionType!=='TRAFFIC'||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>=points.length)continue;
    if(s.delayInSeconds>0||s.magnitudeOfDelay>0)sections.push({start:a,end:b,color:s.magnitudeOfDelay>=3?'#ce3546':'#ef8b17'});
  }
  // Section indices use the original polyline, including repeated points.
  route.points=points;
  route.live={destination,checked:now,delay,sections};
  return route;
}

export async function trafficRoute(start:Point,destination:Destination,signal:AbortSignal):Promise<Route>{
  if(!key||!valid(start)||!valid(destination.point)||signal.aborted)throw Error('Live GPS unavailable');
  const coords=[start,destination.point].map(([x,y])=>y.toFixed(5)+','+x.toFixed(5)).join(':');
  const url=new URL('https://api.tomtom.com/routing/1/calculateRoute/'+coords+'/json');
  url.search=new URLSearchParams({traffic:'true',routeType:'fastest',travelMode:'car',instructionsType:'text',
    language:'en-US',sectionType:'traffic',key}).toString();
  const response=await fetch(url,{signal,cache:'no-store',credentials:'omit',referrerPolicy:'origin',redirect:'error'});
  if(!response.ok)throw Error('Traffic unavailable');
  return parseLive(destination,(await response.json()).routes[0]);
}

export function delayLabel(seconds:number){
  return seconds<1?'No reported delay':seconds<60?'Under 1 min delay':Math.round(seconds/60)+' min delay';
}

// Driven by the existing GPS tick, never a second location watch. A reroute needs
// three distinct fixes across six seconds, not three ticks of the same reading.
export function liveUpdates(request=trafficRoute){
  let first=0, count=0, last=-1, next=0, refresh=0, failures=0;
  let pending:AbortController|undefined, rerouting=false, stopped=false;
  function cancel(){
    pending?.abort();pending=undefined;
    first=count=0;last=-1;
  }
  function tick(route:Route,fix:Fix|null,remaining:number|null,replace:(r:Route)=>void,now=Date.now()){
    const live=route.live;
    if(stopped||!live||!fix||fix.accuracy>30||!Number.isFinite(fix.accuracy)||!Number.isFinite(fix.at)||
      now-fix.at>10000||now<fix.at||document.hidden||navigator.onLine===false){
      cancel();return;
    }
    const off=remaining===null;
    if(!off){
      if(pending&&rerouting)cancel();
      first=count=0;
      if(remaining<350||now-live.checked<300000||now<refresh)return;
    }else{
      if(pending&&!rerouting)cancel();
      if(fix.at>last){
        if(!count||fix.at-last>12000){first=fix.at;count=0;}
        count++;last=fix.at;
      }
      if(count<3||fix.at-first<6000)return;
    }
    if(pending||now<next)return;
    const controller=new AbortController();
    pending=controller;rerouting=off;
    const timeout=setTimeout(()=>controller.abort(),15000);
    next=now+30000;
    if(!off)refresh=now+60000;
    void request([fix.lon,fix.lat],live.destination,controller.signal).then(candidate=>{
      if(stopped||controller.signal.aborted||pending!==controller||document.hidden)return;
      failures=0;
      replace(candidate);
    }).catch(()=>{
      if(controller===pending){
        failures++;
        next=Date.now()+Math.min(300000,30000*2**(failures-1));
      }
    }).finally(()=>{clearTimeout(timeout);if(controller===pending)pending=undefined;});
  }
  return {tick,cancel,stop(){stopped=true;cancel();},busy:()=>!!pending,failed:()=>failures>0};
}
