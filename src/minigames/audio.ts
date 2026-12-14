// Only static English game prompts are eligible. No browser defaults or remote voices.
// The local reader is a temporary accessibility fallback, never an imitation of Juniper.
export async function readPrompt(text:string, allowed:()=>boolean):Promise<boolean>{
  if(!allowed()||!text||typeof speechSynthesis==='undefined'||speechSynthesis.speaking)return false;
  const voice=speechSynthesis.getVoices().find(v=>v.localService&&/^en(-|$)/i.test(v.lang));
  if(!voice)return false;
  return new Promise(resolve=>{
    const line=new SpeechSynthesisUtterance(text);
    line.lang=voice.lang;line.voice=voice;line.volume=.78;line.rate=.98;
    const finish=(ok:boolean)=>{window.removeEventListener("groo-turn",stop);clearTimeout(timeout);clearInterval(check);resolve(ok);};
    const stop=()=>{finish(false);speechSynthesis.cancel();};
    window.addEventListener("groo-turn",stop);
    const timeout=setTimeout(stop,Math.min(16000,text.length*95+3000));
    const check=setInterval(()=>{if(!allowed())stop();},250);
    line.onend=()=>finish(true);line.onerror=()=>finish(false);
    try{speechSynthesis.speak(line);}catch{finish(false);}
  });
}
