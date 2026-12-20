import {scenes} from '../surprises/crossings';

// Same public files for every crew ride, regardless of location, answers or
// route. Store compressed bytes only until the page unloads. Web Audio may
// detach its input buffer, so each playback gets a fresh copy.
const questions=[
  ...Object.values(scenes).flatMap(s=>s.questions),
  't-27ed58af','t-920ed95e','t-83220f22','t-d871dcdc','t-44614346','t-ed5d8c85',
];
const pack=[
  'time1','time2','heard1','heard2','v_right1','v_right2','v_again','v_close','star_won',
  ...Object.keys(scenes).map(kind=>'mg_crew_'+kind),
  ...questions.flatMap(id=>[id+'_q',id+'_a','mg_extra_'+id.slice(2)])
];
export function rideAudio(recordings:Set<string>,ext:string,request=fetch){
  const saved=new Map<string,ArrayBuffer>();
  const pending=new Map<string,Promise<ArrayBuffer|null>>();
  const limit=3*1024*1024;
  let total=0;
  const ids=pack.filter(id=>recordings.has(id));
  async function load(id:string){
    if(saved.has(id))return saved.get(id)!;
    const active=pending.get(id);
    if(active)return active;
    const job=(async()=>{
      try{
        const result=await request('audio/'+id+'.'+ext,{signal:AbortSignal.timeout(4000),referrerPolicy:'no-referrer'});
        if(!result.ok||result.headers.get('content-type')?.includes('text/'))return null;
        const bytes=await result.arrayBuffer();
        if(!bytes.byteLength)return null;
        if(total+bytes.byteLength<=limit){saved.set(id,bytes);total+=bytes.byteLength;}
        return bytes;
      }catch{return null;}
    })();
    pending.set(id,job);
    try{return await job;}finally{pending.delete(id);}
  }
  return {
    async prepare(){
      const queue=ids.slice();
      const worker=async()=>{
        while(queue.length&&total<limit)await load(queue.shift()!);
      };
      await Promise.all([worker(),worker()]);
    },
    ready:(q:{vq:string;va:string})=>saved.has(q.vq)&&saved.has(q.va),
    async read(id:string){
      if(!ids.includes(id))return;
      return (await load(id))?.slice(0)??null;
    },
    forget:(id:string)=>{
      total-=saved.get(id)?.byteLength??0;
      saved.delete(id);
    }
  };
}
