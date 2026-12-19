import {crewGames,crewProgress} from '../minigames/crew';
import {library} from '../minigames/modes';

// One original illustration for the parked invitation and its embroidered badge.
export function Skyline(){
  return <svg viewBox="0 0 600 360" preserveAspectRatio="none" aria-hidden="true" width="100%" height="100%" style={{display:'block'}}>
    <defs><linearGradient id="evening" x2="0" y2="1">
      <stop stopColor="#99cbe2"/><stop offset=".52" stopColor="#ffdfb2"/><stop offset="1" stopColor="#f79879"/>
    </linearGradient></defs>
    <path fill="url(#evening)" d="M0 0h600v360H0z"/>
    <circle cx="438" cy="136" r="53" fill="#fff3c9"/>
    <path fill="#fff4db" opacity=".8" d="M15 92h164q-15-10-46-8c-4-19-32-21-46-5q-17-9-27 6zm334 29h96q-8-6-28-6-12-18-31 0z"/>
    <g stroke="#486581" fill="none" strokeWidth="2.4" strokeLinecap="round">
      {[0,1,2].map(i=><path key={i} d="M0 0q7 0 10 5 3-5 10-5" transform={'translate('+(297+i*30)+' '+[89,73,96][i]+')'}/>)}
    </g>
    <g fill="#7993ac">{Array.from({length:29},(_,i)=>{
      const y=172+i*41%52;
      return <rect key={i} x={i*21} y={y} width={20+i%4} height={267-y}/>;
    })}</g>
    <path fill="#536d90" d="M0 208h38v-48h20v-23h9v-8h14v8h10v48h24v-60h7v-13h6l4-48 4 48h6v13h7v86h21v-44h25v41h38v-30h17v32h51v-18h22v56H0z"/>
    {Array.from({length:8},(_,i)=><path key={i} stroke="#ffdaad" strokeDasharray="4 6" strokeWidth="3" d={'M58 '+(150+i*8)+'h31m29 0h29'}/>)}
    <path fill="#4589a0" d="M0 248h600v112H0z"/>
    <path stroke="#91c9ca" strokeWidth="4" strokeLinecap="round" strokeDasharray="25 10 42 19" d="M0 265h600M34 285h455M122 310h412"/>
    <g fill="none" stroke="#364b6c">
      <path strokeWidth="4" d="M-10 221Q119 212 225 127Q370 281 515 100Q550 154 620 178"/>
      {Array.from({length:19},(_,i)=>{
        const t=(i+1)/20,x=225+290*t,y=127*(1-t)**2+562*t*(1-t)+100*t*t;
        return <path key={i} d={'M'+x+' '+y+'V222'} strokeWidth="1.6"/>;
      })}
    </g>
    {[225,515].map((x,i)=><g key={x} transform={'translate('+x+' '+(i?-26:0)+')'}>
      <path fill="#735653" fillRule="evenodd" d="M-26 277l4-153h44l5 153zM-15 221v-55l6-14 6 14v55zm18 0v-55l6-14 6 14v55z"/>
      <path fill="#cb8969" d="M-25 120h50v9h-50zm2 14h45v5h-45zm-2 81 4-73h5l-2 73zm22 0v-73h5v73zm19 0v-73h5l3 73z"/>
      <path fill="#435575" d="M-30 265h60v16h-60z"/>
    </g>)}
    <path stroke="#293d60" strokeWidth="13" d="M0 231L600 215"/>
    <path stroke="#ffe0a6" strokeDasharray="6 12" strokeWidth="3" d="M0 229L600 213"/>
    <path fill="#205969" d="M0 310q71-37 142 0t152 5 184-8 122-25v78H0z"/>
  </svg>;
}
export function CrewPatch({ids}:{ids:string[]}){
  const earned=crewProgress(ids),done=earned.length===crewGames.length;
  return <section id="crew-patch" style={{display:'flex',alignItems:'center',gap:18,borderRadius:24,padding:18,background:'#153451',color:'#fff',flexWrap:'wrap'}}>
    <div style={{width:128,height:90,borderRadius:44,border:'4px solid '+(done?'#ffd481':'#7891a1'),overflow:'hidden',filter:done?'none':'saturate(.4)'}}><Skyline/></div>
    <div style={{flex:'1 1 230px'}}>
      <b style={{fontSize:22}}>{done?'Skyline patch earned!':'Family crew · '+earned.length+' / 5'}</b>
      <p style={{margin:'6px 0'}}>{done?'Five games together. One little spaceship full of Earth stories.':'Finish these games together to earn the Skyline patch.'}</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:7}}>{crewGames.map(id=><span key={id} style={{borderRadius:12,padding:'5px 9px',background:earned.includes(id)?'#b7efd8':'#294a65',color:earned.includes(id)?'#123e36':'white'}}>{earned.includes(id)?'✓ ':''}{library[id]}</span>)}</div>
    </div>
  </section>;
}
