import manifest from './road-scripts.json';
import {sha256,type VoiceLine,type Todo,type Rates,type Models} from '../voice/plan';

// Freeze both the identity and the spoken words of the reviewed set. A content
// edit, voice change or price change requires a fresh review, never a substitution.
export async function rideBatch(lines:VoiceLine[],todo:Todo[],m:Rates & Models){
  const {keys,digest}=manifest;
  if(m.voice!=='2OEeJcYw2f3bWMzzjVMU'||m.fast!=='eleven_v4_turbo'||m.best!==m.fast||
     m.fastCredits!==0.5||m.bestCredits!==0.5)return null;
  const script=new Map(lines.filter(l=>l.kind==='line').map(l=>[l.key,l.text]));
  if(await sha256(JSON.stringify(keys.map(k=>[k,script.get(k)])))!==digest)return null;
  const queue=new Map(todo.filter(t=>t.kind==='line').map(t=>[t.key,t]));
  const remaining=keys.flatMap(k=>queue.get(k)??[]);
  if(remaining.some(t=>t.reason!=='new'||script.get(t.key)!==t.text)||
    keys.reduce((n,k)=>n+Math.ceil(script.get(k)!.length/2),0)>4700)return null;
  const first=remaining.filter(t=>keys.slice(0,3).includes(t.key));
  return {remaining,selection:first.length?first:remaining};
}
