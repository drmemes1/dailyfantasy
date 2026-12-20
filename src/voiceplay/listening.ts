import type {Voice,Result} from '../engine/voice';

// Ride only, counting local answer windows. A transcript means the model
// returned words, not that it got them right. A retry is a separate turn.
export function listeningCounts(){
  let words=0,sounds=0,quiet=0,matches=0;
  return (r:Result)=>{
    if(!r.spoke)quiet++;
    else if(r.transcript?.text.trim()){
      words++;
      if(r.kind==='answer'&&r.verdict==='right')matches++;
    }else sounds++;
    return {words,sounds,quiet,matches};
  };
}

export function withListeningCheck(voice:Voice,active:()=>boolean):Voice{
  const count=listeningCounts();
  const menu=document.getElementById('micmenu');
  if(!menu)return voice;
  const panel=document.createElement('div');
  panel.id='ride-listening';
  panel.style.cssText='margin:2px 0 10px;padding:12px 14px;border-radius:16px;background:#eff6f4;color:#253553;font-size:15px;line-height:1.45';
  const title=document.createElement('strong'),summary=document.createElement('div'),answers=document.createElement('div');
  title.textContent='This device · Listening turns';
  panel.append(title,summary,answers);
  return {
    ...voice,
    async listen(opts){
      const listening=active();
      const result=await voice.listen(opts);
      if(!listening||!active())return result;
      const {words,sounds,quiet,matches}=count(result);
      summary.textContent=words+' with words · '+sounds+' sound only · '+quiet+' quiet';
      answers.textContent=matches?'Matched answers · '+matches:
        sounds&&!words?'Sound detected. No words recognized yet.':'';
      if(!panel.isConnected)menu.appendChild(panel);
      return result;
    }
  };
}
