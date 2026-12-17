export function Planet({sets}:{sets:Record<string,string[]>}){
  const places=[
    {name:'Moonport',hint:'Finish an Orbit Cup',open:!!sets.orbit?.length},
    {name:'Pizza dome',hint:'Explain pizza to Groo',open:sets.earth?.includes('pizza')},
    {name:'Star garden',hint:'Help a guardian',open:!!sets.guardians?.length},
    {name:'Reef lab',hint:'Discover a dolphin',open:sets.wildlife?.includes('dolphin')},
  ];
  return <section style={{borderRadius:24,padding:18,color:'#edf9ff',background:'#182945',margin:'18px 0'}}>
    <strong style={{fontSize:22}}>Groo’s home planet · {places.filter(p=>p.open).length}/4</strong>
    <svg viewBox="0 0 520 175" width="100%" style={{display:'block',maxHeight:220}} role="img" aria-label="Your family’s colony">
      <circle fill="#f4b278" cx="411" cy="55" r="34"/><path d="M347 75q120-22 121-40t-122 39" fill="none" stroke="#ffe2ad" strokeWidth="4"/>
      {[12,55,111,210,240,286,346,480,504].map((x,i)=><circle key={x} cx={x} cy={9+i*37%68} r={i%2+1} fill="#fff"/>)}
      <path fill="#455781" d="M0 129L82 65l46 34 92-61 99 82 34-43 167 60v35H0Z"/>
      <ellipse cx="260" cy="144" rx="254" ry="29" fill="#256061"/>
      <ellipse cx="260" cy="134" rx="254" ry="29" fill="#5eb8a0"/>
      {places.map((p,i)=><g key={i} transform={'translate('+(83+i*117)+' '+(i===0||i===3?128:140)+')'}>
        <ellipse rx="49" ry="12" fill="#2d8077"/>
        <ellipse rx="43" ry="10" cy="-5" fill="#c8ede2"/>
        {p.open?<g>
          <path d="M-36-6V-28a36 36 0 0 1 72 0v22q-36 14-72 0" fill={['#86c5ed','#ffb285','#b3de86','#56d6d6'][i]}/>
          <path d="M-28-31q2-15 17-21" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round"/>
          <rect x="-35" y="-25" width="70" height="14" rx="7" fill="#203e61"/>
          {[-23,-8,8,23].map(x=><circle key={x} cx={x} cy="-18" r="4" fill="#ffe593"/>)}
          <path d="M0-63v-24l23 8-23 5" stroke="#ffdd96" fill="#ff826e" strokeWidth="3"/>
        </g>:<text textAnchor="middle" fill="#263a58" fontSize="25" fontWeight="bold" y="-7">?</text>}
      </g>)}
    </svg>
    {sets.orbit?.includes('champion')&&<b>Orbit Cup champion · Racing wrap unlocked</b>}
    {places.map(p=><div key={p.name} style={{display:'flex',justifyContent:'space-between',gap:12,marginTop:8,flexWrap:'wrap'}}><b>{p.name}</b><span>{p.open?'Built':p.hint}</span></div>)}
  </section>;
}
