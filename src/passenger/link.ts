// The QR fragment stays in the browsers. The broadcast topic and AES key are
// independent random values. Only public quiz IDs and bounded verdicts cross.
import { RealtimeClient } from '@supabase/realtime-js';
import { backendConfig } from '../backend/config';

export type Verdict='right'|'close'|'wrong'|'quiet'|'missed'|'skip'|'repeat'|'hint'|'more'|'unavailable';
export type Message={kind:'ready'|'paired'|'bye'}|{kind:'ask';turn:string;id:string;ms:number}|{kind:'result';turn:string;value:Verdict};
const hex=(n:number)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,'0')).join('');
export const ticket=()=>hex(16)+hex(32);
export const turnId=()=>hex(12);
export function valid(m:any):m is Message{
  if(!m||typeof m!=='object')return false;
  if(['ready','paired','bye'].includes(m.kind))return Object.keys(m).length===1;
  if(!/^[a-f0-9]{24}$/.test(m.turn))return false;
  if(m.kind==='ask')return Object.keys(m).length===4&&/^t-[a-z0-9-]{1,64}$/.test(m.id)&&[6500,7000,11000].includes(m.ms);
  return m.kind==='result'&&Object.keys(m).length===3&&['right','close','wrong','quiet','missed','skip','repeat','hint','more','unavailable'].includes(m.value);
}
export async function codec(code:string){
  if(!/^[a-f0-9]{96}$/.test(code))throw Error('Bad ticket');
  const bytes=new Uint8Array(code.slice(32).match(/../g)!.map(x=>parseInt(x,16)));
  const key=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['encrypt','decrypt']);
  const seen=new Set<string>();
  return {
    async seal(m:Message){
      if(!valid(m))throw Error('Bad message');
      const iv=crypto.getRandomValues(new Uint8Array(12));
      const data=new TextEncoder().encode(JSON.stringify(m).padEnd(160));
      const body=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,data);
      return btoa(String.fromCharCode(...iv,...new Uint8Array(body)));
    },
    async read(data:string){
      if(typeof data!=='string'||data.length!==252)return;
      const raw=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
      const iv=raw.slice(0,12);
      const body=await crypto.subtle.decrypt({name:'AES-GCM',iv},key,raw.slice(12));
      const nonce=iv.join('.');
      if(seen.has(nonce))return;
      seen.add(nonce);
      const m=JSON.parse(new TextDecoder().decode(body));
      if(valid(m))return m;
    }
  };
}
export async function connect(code:string,receive:(m:Message)=>void,drop:()=>void){
  const config=backendConfig();
  if(!config)throw Error('No relay');
  const box=await codec(code);
  const client=new RealtimeClient(config.url.replace(/^http/,'ws')+'/realtime/v1',{params:{apikey:config.publishableKey}});
  const ch=client.channel('quiz-'+code.slice(0,32),{config:{broadcast:{ack:true}}});
  let closed=false;
  function close(){if(!closed){closed=true;void client.disconnect();}}
  ch.on('broadcast',{event:'quiz'},({payload})=>{
    void box.read(payload?.data).then(m=>{if(m&&!closed)receive(m)}).catch(()=>{});
  });
  await new Promise<void>((resolve,reject)=>{
    let joined=false;
    ch.subscribe(state=>{
      if(closed)return;
      if(state==='SUBSCRIBED'){joined=true;resolve();}
      else if(['CLOSED','CHANNEL_ERROR','TIMED_OUT'].includes(state)){
        close();if(joined)drop();else reject(Error('Relay unavailable'));
      }
    },8000);
  });
  return {close, async send(m:Message){
    const data=await box.seal(m);
    if(closed||ch.state!=='joined'||await ch.send({type:'broadcast',event:'quiz',payload:{data}})!=='ok')throw Error('Disconnected');
  }};
}
