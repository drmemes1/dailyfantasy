import {afterEach,expect,it,vi} from 'vitest';
import {liveUpdates,parseLive,trafficRoute} from '../../src/navigation/live';
import {match} from '../../src/navigation/route';

const result={
  summary:{travelTimeInSeconds:200,trafficDelayInSeconds:80},
  legs:[{points:[0,.01,.02,.03].map(latitude=>({latitude,longitude:0}))}],
  sections:[{sectionType:'TRAFFIC',startPointIndex:0,endPointIndex:1,magnitudeOfDelay:3,delayInSeconds:80}],
  guidance:{instructions:[
    {instructionType:'LOCATION_DEPARTURE',pointIndex:0,travelTimeInSeconds:0,message:'Depart'},
    {instructionType:'TURN',pointIndex:1,travelTimeInSeconds:110,message:'Turn left'},
    {instructionType:'LOCATION_ARRIVAL',pointIndex:2,travelTimeInSeconds:160,message:'Arrive'},
    {instructionType:'LOCATION_ARRIVAL',pointIndex:3,travelTimeInSeconds:200,message:'Arrive'}
  ]}
};
const now=1000000;
const route=parseLive({point:[0,.03],label:'Park'},result,now);
const fix=(at:number)=>({at,lat:0,lon:0,accuracy:6,heading:null,mph:25});
function setup(){
  vi.stubGlobal('document',{hidden:false});
  vi.stubGlobal('navigator',{onLine:true});
  const done=vi.fn();
  const ask=vi.fn<typeof trafficRoute>().mockResolvedValue(route);
  const u=liveUpdates(ask);
  const step=(t:number,r:number|null=null)=>u.tick(route,fix(now+t),r,done,now+t);
  return {u,step,ask,done};
}
afterEach(()=>vi.unstubAllGlobals());
it('uses traffic times, section severity and the last arrival',()=>{
  expect(route.live?.sections).toEqual([{start:0,end:1,color:'#ce3546'}]);
  expect(route.steps).toHaveLength(3);
  expect(match(route,[0,.005])).toMatchObject({instruction:'Turn left',seconds:145});
  expect(match(route,[0,.02])?.left).toBeGreaterThan(1000);
  expect(()=>parseLive(route.live!.destination,{...result,guidance:{instructions:[]}})).toThrow();
});
it('standard guidance, stale, imprecise, hidden and offline fixes never send coordinates',()=>{
  const {u,step,ask,done}=setup();
  for(const t of [0,3000,6000]){
    u.tick({...route,live:undefined},fix(now+t),null,done,now+t);
    u.tick(route,fix(now+t),null,done,now+t+15000);
    u.tick(route,{...fix(now+t),accuracy:45},null,done,now+t);
  }
  vi.stubGlobal('navigator',{onLine:false});step(300000,900);
  vi.stubGlobal('navigator',{onLine:true});vi.stubGlobal('document',{hidden:true});step(400000,900);
  expect(ask).not.toHaveBeenCalled();
});
it('ignores repeated readings and brief excursions, then reroutes once',async()=>{
  const {u,step,ask,done}=setup();
  step(0);step(0);step(6000);step(7000,200);step(8000);step(11000);
  expect(ask).not.toHaveBeenCalled();
  step(14000);step(15000);
  await Promise.resolve();
  expect(done).toHaveBeenCalledOnce();expect(ask).toHaveBeenCalledOnce();
  u.stop();
});
it('waits until away from a turn to refresh, and aborts when guidance ends',async()=>{
  const {u,step,ask,done}=setup();
  step(299999,800);step(300000,90);
  expect(ask).not.toHaveBeenCalled();
  step(310000,900);u.stop();
  expect(ask.mock.calls[0][2].aborted).toBe(true);
  await Promise.resolve();step(710000,900);expect(done).not.toHaveBeenCalled();
  expect(ask).toHaveBeenCalledOnce();
});
it('discards a reroute if the car rejoins before the request finishes',async()=>{
  const {step,ask,done}=setup();
  step(0);step(3000);step(6000);step(7000,200);
  await Promise.resolve();
  expect(ask.mock.calls[0][2].aborted).toBe(true);expect(done).not.toHaveBeenCalled();
});
it('retains the last route on network failure and throttles retries',async()=>{
  const {u,step,ask,done}=setup();
  vi.spyOn(Date,'now').mockReturnValue(now+6000);
  try {
    ask.mockRejectedValueOnce(Error('Offline'));
    step(0);step(3000);step(6000);
    await vi.waitFor(()=>expect(u.failed()).toBe(true));
    expect(done).not.toHaveBeenCalled();
    step(9000);step(18000);step(27000);
    expect(ask).toHaveBeenCalledOnce();
    step(37000);
    await Promise.resolve();
    expect(done).toHaveBeenCalledOnce();
    expect(u.failed()).toBe(false);
  } finally {u.stop();vi.restoreAllMocks();}
});
