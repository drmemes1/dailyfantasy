import {openChest,sound,notes,type Host,type MiniSaved} from './minigames';
import {director,metrics} from './minigames/director';
import {keepers} from './minigames/games/guardians';
import {artFor,flourish,rewardCard,rewards,rewardStyle,type Reward} from './minigames/presentation';
import {sprite} from './minigames/field-kit';
import {library} from './minigames/modes';
import {readPrompt} from './minigames/audio';
import {prizeArt} from './surprises/reveal-art';
import {onDeviceSpeech} from './engine/voice/ondevice';
import content from '../content/minigames.json';

const el=(id:string)=>document.getElementById(id)!;
const select=(id:string)=>el(id) as HTMLSelectElement;
const button=(id:string)=>el(id) as HTMLButtonElement;
const lines:Record<string,{card:string;say:string}>=content.lines;
const input=el('answer') as HTMLInputElement;
const stage=document.querySelector('article')!;
const style=document.createElement('style');style.textContent=rewardStyle;document.head.append(style);
for(const [id,name] of Object.entries(library))if(id!=='guardian')select('game').add(new Option(name,id));
keepers.forEach((k,i)=>select('game').add(new Option('Guardian • '+k.name,'guardian'+i)));
for(const [id,[name]] of Object.entries(rewards))select('reward').add(new Option(name,id));
function art(id:string){
  const node=el('art');
  node.replaceChildren();node.removeAttribute('style');
  const image=sprite(id);
  if(image)Object.assign(node.style,image);else node.innerHTML=prizeArt(id);
}
art('moss');
let running=false,skip=false,stop=false,speed=1,deadline=Infinity,started=0;
let audio:AudioContext|null=null, stats=metrics(),save:MiniSaved={},stars=0;
let speech=onDeviceSpeech();
const sleep=(ms:number)=>new Promise<void>(done=>setTimeout(done,ms));
const over=()=>skip||stop||performance.now()>=deadline;
async function wait(ms:number){
  const end=performance.now()+ms/speed;
  while(!over()&&performance.now()<end)await sleep(Math.min(80,end-performance.now()));
}
function report(){
  const s=stats.read();
  const area=el('stats');area.replaceChildren();
  for(const [name,value] of Object.entries({Games:s.started,Completed:s.finished,Completion:s.completion+'%',Skipped:s.skips,Repeats:s.repeats,Misses:s.failures,'Mean response':s.latency+' ms',Stars:stars})){
    const cell=document.createElement('span'),amount=document.createElement('b');amount.textContent=String(value);cell.append(amount,name);area.append(cell);
  }
}
report();
function controls(active:boolean){
  running=active;
  for(const id of ['start','single','preview','game','input','speed','length','level'])select(id).disabled=active;
  for(const id of ['skip','stop'])button(id).disabled=!active;
}
function unlock(){audio??=new AudioContext();void audio.resume();}
button('preview').onclick=()=>{unlock();rewardCard(stage,select('reward').value as Reward,audio);};
button('stop').onclick=()=>{stop=true;};
button('skip').onclick=()=>{skip=true;};
select('length').onchange=()=>{el('elapsed').textContent=select('length').value+'-minute adventure';};
let game='',windowNo=0,scriptIndex=0;
const samples:Record<string,string[]>={
  box:['another clue','key'],sound:['dolphin'],fact:['true'],rather:['spaceship'],guardian:['a bell','a rocket','beep'],
  teams:['triceratops','three horned face','elephant','nose and lip'],finish:['a new friend','we flew home'],
  twenty:['is it alive','can it swim','a hint','is it a duck','is it a bus','a whale'],invent:['wind power','backup motor'],
  bingo:['bird and tree','yellow car','bingo'],alien:['a pizza with cheese','captain loves pizza'],
};
// Keep download and model compilation outside the ride and its reply metrics.
async function bounded<T>(task:Promise<T>,limit:number){
  let value:T|undefined,done=false;
  void task.then(v=>{value=v;done=true;},()=>{done=true;});
  const until=performance.now()+limit;
  while(!done&&!over()&&performance.now()<until)await sleep(75);
  return value;
}
function useTyping(){
  speech.unload();select('input').value='type';
  el('voice-status').textContent='Local mic off. Type replies and press Enter.';
}
// Request the mic only on explicit adult selection. A track is stopped before decoding.
async function microphone(ms:number){
  if(speech.state()!=='ready'||over())return '';
  el('live').textContent='Waiting for microphone permission…';
  let abandoned=false;
  const permission=navigator.mediaDevices.getUserMedia({audio:true});
  void permission.then(stream=>{if(abandoned)stream.getTracks().forEach(t=>t.stop());},()=>{});
  const stream=await bounded(permission,15000);
  if(!stream){abandoned=true;throw new Error('Mic unavailable');}
  try{
    if(over())return '';
    const rec=new MediaRecorder(stream),chunks:Blob[]=[];
    rec.ondataavailable=e=>chunks.push(e.data);
    const ended=new Promise<void>(resolve=>rec.onstop=()=>resolve());
    el('live').textContent='Listening on this device';
    rec.start();await wait(ms);rec.stop();stream.getTracks().forEach(t=>t.stop());await ended;
    if(over())return '';
    el('live').textContent='Checking on this device…';
    const audio=new Blob(chunks,{type:rec.mimeType});
    const result=await bounded(speech.transcribe({audio,mime:rec.mimeType,ms},{lang:'en'}),14000);
    if(!result)throw new Error('Local recognition timeout');
    return result.text;
  }finally{stream.getTracks().forEach(t=>t.stop());}
}
async function reply(ms:number){
  const kind=select('input').value,start=performance.now();
  if(kind==='silent'||over())return '';
  let answer='';
  try{
    if(kind==='mic')answer=await microphone(ms);
    if(kind==='script'){
      const list=samples[game]??['try the compass'];answer=list[scriptIndex++%list.length];await wait(700);
    }
    if(kind==='type'){
      input.disabled=false;input.value='';input.focus({preventScroll:true});
      let submitted=false;
      input.onkeydown=e=>{if(e.key==='Enter'){answer=input.value;submitted=true;}};
      while(!submitted&&!over()&&performance.now()-start<ms/speed)await sleep(65);
    }
  }catch{if(kind==='mic'&&!stop)useTyping();}
  finally{input.value='';input.onkeydown=null;input.disabled=true;el('live').textContent='';}
  if(kind==='mic'&&!over())stats.listen(performance.now()-start,!!answer);
  if(kind==='type'&&answer)stats.listen(performance.now()-start,true);
  if(pacing.ask(answer))el('hint').textContent='Your suggestion is queued.';
  report();return answer;
}
let pacing=director(Math.random);
const host:Host={
  now:()=>performance.now(),rand:Math.random,players:()=>[{id:'tester',level:select('level').value as 'easy'|'medium'|'hard',name:'Family'}],
  saved:{get:()=>save,set:v=>{save=v;}},over,wait,hold:()=>0,localWords:reply,
  listen:null,loud:async()=>null,sayName:async()=>{},sound:n=>sound(audio,n),notes:(seq,n,bpm)=>notes(audio,seq,n,bpm),
  gems:(_,n)=>{stars+=n;return true;},
  card:c=>{if(c.text)el('line').textContent=c.text;el('hint').textContent=c.sub??'';},
  caption:t=>{el('hint').textContent=t;},
  async say(id){
    if(over()||!id.startsWith('mg_'+game+'_'))return;
    const step=id.slice(game.length+4),line=lines[id];
    if(!line)return;
    el('line').textContent=line.card;
    art(artFor(game,step));
    if(speed===1){
      try{
        const file=await fetch('/audio/'+id+'.mp3',{signal:AbortSignal.timeout(2700)});
        if(file.ok&&audio&&!over()){
          const src=audio.createBufferSource(),gain=audio.createGain();gain.gain.value=.7;
          src.buffer=await audio.decodeAudioData(await file.arrayBuffer());src.connect(gain).connect(audio.destination);
          src.start();await wait(src.buffer.duration*1000);src.stop();return;
        }
      }catch{ /* unavailable clip */ }
      if(!over()&&await readPrompt(line.card,()=>!over()))return;
    }
    await wait(Math.min(5000,1200+line.card.length*32));
  },
};
async function run(single:boolean){
  if(running)return;
  unlock();stop=skip=false;controls(true);stage.querySelector('.field-reward')?.remove();
  if(!single){stats=metrics();save={};stars=0;pacing=director(Math.random);}
  speed=select('input').value==='mic'?1:Number(select('speed').value);
  el('voice-status').textContent='';
  if(select('input').value==='mic'){
    deadline=Infinity;
    el('state').textContent='Voice setup';
    el('line').textContent='Preparing on-device recognition';
    el('hint').textContent='The first download can take two minutes. Skip to use typed replies.';
    el('live').textContent='Microphone off';
    speech=onDeviceSpeech();
    const ready=typeof MediaRecorder!=='undefined'&&typeof navigator.mediaDevices?.getUserMedia==='function'&&await bounded(speech.load(),120000);
    el('live').textContent='';
    if(stop){speech.unload();controls(false);el('state').textContent='Stopped';el('line').textContent='Ride cancelled';el('hint').textContent='';return;}
    if(!ready||skip)useTyping();
    skip=false;
  }
  started=performance.now();const ms=Number(select('length').value)*60000;
  deadline=single?Infinity:started+ms/speed;
  const timer=setInterval(()=>{
    const seconds=Math.floor((performance.now()-started)*speed/1000);
    document.querySelector('progress')!.value=single?0:seconds*1000/ms;
    el('elapsed').textContent=Math.floor(seconds/60)+'m '+seconds%60+'s · '+speed+'× · '+(single?'Single encounter':'Simulated ride');
  },180);
  try{
    do{
      skip=false;
      if(!single&&(deadline-performance.now())*speed<90000){
        el('state').textContent='Home stretch';el('line').textContent='Which discovery would you bring on our next ride?';
        el('hint').textContent='Family recap • '+stars+' stars';art('trophy');await wait(90000);break;
      }
      const pick=single?select('game').value:pacing.next((performance.now()-started)*speed,()=>true)??'box';
      game=pick.replace(/\d+$/,'');scriptIndex=0;
      const item=pick!==game?Number(pick.slice(-1)):undefined;
      pacing.note(game,(performance.now()-started)*speed);
      stats.start(game);report();flourish(audio,game);
      el('state').textContent=library[game as keyof typeof library];
      const result=await openChest(host,{game,item,key:'practice'+(++windowNo),rarity:'common'});
      stats.end(!over()&&result?.ended==='finished');report();
      if(!over())await wait(3000);
      if(single||stop)break;
      if(!skip){
        el('state').textContent='Explore';el('line').textContent='A quiet stretch of road';el('hint').textContent='Imagine what might be around the bend.';
        art('grove');await wait(pacing.pause());
      }
    }while(!stop&&performance.now()<deadline);
  }finally{
    clearInterval(timer);speech.unload();controls(false);el('live').textContent='';
    el('state').textContent='Session report below';if(!single&&!stop)el('line').textContent='Ride complete!';
  }
}
button('single').onclick=()=>void run(true);
button('start').onclick=()=>void run(false);
