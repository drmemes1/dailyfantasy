import {asksAboutCard} from '../engine/voice/request';
import qr from 'qrcode-generator';
import {connect,ticket,turnId,type Verdict,type Message} from './link';
import {openMicrophone,type BrowserMic} from '../engine/voice/browser';
import {onDeviceSpeech} from '../engine/voice/ondevice-lazy';
import {understand} from '../engine/voice/understand';

type Link=Awaited<ReturnType<typeof connect>>;
let link:Link|undefined, generation=0, paired=false, status='Pair a passenger phone';
let pending:{turn:string;end:(v?:Verdict)=>void}|undefined;
let expiry:number|undefined, beat:number|undefined, last=0, mic:BrowserMic|undefined,ctx:AudioContext|undefined;
const model=onDeviceSpeech();
const update=(text:string)=>{
  status=text;window.dispatchEvent(new Event('groo-phone'));
  const el=document.querySelector('#phone-status');if(el)el.textContent=text;
};
export const ready=()=>paired&&Date.now()-last<16000;
export const state=()=>({active:!!link,paired,status});
export function stop(reason='Phone disconnected'){
  generation++;paired=false;
  clearTimeout(expiry);clearInterval(beat);
  pending?.end();mic?.close();mic=undefined;void ctx?.close();ctx=undefined;model.unload();
  const old=link;link=undefined;
  if(old)void old.send({kind:'bye'}).catch(()=>{}).finally(old.close);
  update(reason);
}
window.addEventListener('pagehide',()=>stop());
document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
function send(l:Link,m:Message){void l.send(m).catch(()=>{if(l===link)stop('Connection lost. Pair again while parked.')})}
async function join(code:string,phone:boolean,handle:(m:Message)=>void){
  const g=generation;
  const l=await connect(code,m=>{
    if(g!==generation)return;
    if(m.kind==='bye'){stop();return;}
    if(m.kind===(phone?'paired':'ready')){
      last=Date.now();
      if(!paired){paired=true;update(phone?'Paired. Keep this page open for trivia.':'Phone paired for trivia');}
      if(!phone)send(l,{kind:'paired'});
    }else if(paired)handle(m);
  },()=>{if(g===generation)stop('Connection lost. Pair again while parked.')});
  if(g!==generation){l.close();return false}
  link=l;last=Date.now();
  expiry=window.setTimeout(()=>stop('Session expired'),4*3600000);
  const created=Date.now();
  beat=window.setInterval(()=>{
    if((paired&&Date.now()-last>16000)||(!paired&&Date.now()-created>120000)){stop('Pairing expired. Try again.');return}
    if(phone)send(l,{kind:'ready'});
  },5000);
  if(phone)send(l,{kind:'ready'});
  return true;
}
export async function pair(){
  stop('Preparing a private code…');
  const g=generation;
  try{
    const code=ticket();
    const joined=await join(code,false,m=>{if(m.kind==='result'&&m.turn===pending?.turn)pending?.end(m.value)});
    if(!joined)return;
    const q=qr(0,'M');q.addData(location.origin+'/passenger.html#'+code);q.make();
    update('Scan with the passenger phone within two minutes.');
    return q.createDataURL(5,20);
  }catch{if(g===generation)stop('Pairing unavailable. Use this device instead.')}
}
export function ask(id:string,ms:number){
  const l=link;
  if(!l||!ready()||pending)return null;
  const turn=turnId();
  return new Promise(resolve=>{
    const timer=setTimeout(()=>pending?.end('quiet'),ms+9000);
    pending={turn,end(value){
      clearTimeout(timer);pending=undefined;
      if(!value||value==='unavailable'){resolve(null);return;}
      if(['hint','repeat','skip','more'].includes(value))resolve({kind:'command',command:value,spoke:true});
      else if(value==='quiet'||value==='missed')resolve({kind:'unclear',spoke:value==='missed',why:value==='missed'?'no words recognized':'nobody spoke'});
      else resolve({kind:'answer',verdict:value,spoke:true});
    }};
    send(l,{kind:'ask',turn,id,ms});
  });
}

export function phone(){
  const code=location.hash.slice(1);
  history.replaceState(null,'',location.pathname);
  const button=document.querySelector('button')!;
  if(!/^[a-f0-9]{96}$/.test(code)){button.hidden=true;update('Scan a new code from Groo’s Grown-ups menu.');return}
  window.addEventListener('groo-phone',()=>{button.textContent=ctx?'Disconnect':'Connect microphone';});
  button.onclick=async()=>{
    if(ctx){stop();return}
    const g=generation;
    try{
      ctx=new AudioContext();void ctx.resume();
      update('Allow microphone access on this phone.');
      const input=await openMicrophone(ctx);
      if(g!==generation){input?.close();return}
      mic=input??undefined;
      if(!input?.canRecord()){stop('Microphone unavailable. Check permissions.');return}
      update('Preparing offline speech. The first download may take a minute.');
      const [loaded,bundle]=await Promise.all([model.load(),fetch('/content/bundle.json').then(r=>r.json())]);
      if(g!==generation)return;
      if(!loaded){stop('Speech recognition unavailable.');return}
      let busy=false;
      async function answer(m:Extract<Message,{kind:'ask'}>):Promise<Verdict>{
        const q=bundle.items.find((i:any)=>i.type==='trivia'&&i.id===m.id&&i.status==='published');
        if(!q||!mic?.active())return 'unavailable';
        const follow=m.ms===6500;
        update(follow?'Listening · Say “tell me more” or “repeat”':'Listening now · '+q.text);
        const heard=await mic.window({waitMs:m.ms,maxSpeechMs:5000,age:'4-6',record:true});
        if(g!==generation||heard.silentMic)return 'unavailable';
        if(!heard.spoke||!heard.clip)return 'quiet';
        update('Checking on this phone…');
        const t=await model.transcribe(heard.clip,{lang:'en'});
        if(![t.text,...t.alternatives].some(w=>w.trim()))return 'missed';
        const r=understand([t.text,...t.alternatives],follow?undefined:{answer:q.answer,accept:q.accept});
        if(r.kind==='command'&&(r.command==='more'||(!follow&&r.command==='hint')||r.command==='skip'||r.command==='repeat'))return r.command;
        if(follow&&asksAboutCard(t.text,q.text,q.answer))return 'more';
        return !follow&&r.kind==='answer'?r.verdict:'missed';
      }
      update('Connecting to the car…');
      await join(code,true,m=>{
        if(m.kind!=='ask'||!link)return;
        const l=link;
        if(busy){send(l,{kind:'result',turn:m.turn,value:'unavailable'});return}
        busy=true;
        void answer(m).catch(()=>'unavailable' as const).then(value=>{
          busy=false;if(l!==link)return;
          send(l,{kind:'result',turn:m.turn,value});
          update(value==='unavailable'?'No microphone signal. Try reconnecting.':'Ready for the next question.');
        });
      });
    }catch{if(g===generation)stop('Could not pair. Check the connection and try again.')}
  };
}
