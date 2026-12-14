// The navigation voice is separate from Juniper. Never use a default or remote voice.
export function localVoice() {
  return window.speechSynthesis?.getVoices().find(v=>v.localService && /^en(-|$)/i.test(v.lang));
}
export function cue(remaining:number, mph:number) {
  const mps = Math.max(0,mph)*.44704;
  if (remaining <= Math.max(25, mps*3)) return 2;
  if (remaining <= Math.max(175, mps*14)) return 1;
  return 0;
}
export function speaker(enabled:boolean) {
  let latest = -1, active: SpeechSynthesisUtterance | undefined;
  function stop() {
    if(active) { window.speechSynthesis?.cancel(); active = undefined; }
  }
  function announce(index:number, words:string) {
    if (!enabled || index <= latest) return;
    const voice = localVoice();
    if (!voice) return;
    stop();
    window.dispatchEvent?.(new Event('groo-turn'));
    const u = new SpeechSynthesisUtterance(words);
    u.voice = voice; u.lang = voice.lang;
    u.onend = u.onerror = () => { if(active === u) active = undefined; };
    active = u; latest = index; window.speechSynthesis.speak(u);
  }
  return {stop,announce:(index:number,words:string)=>{
    try {announce(index,words);} catch {active=undefined;}
  },speaking:()=>!!active&&!!window.speechSynthesis?.speaking};
}
