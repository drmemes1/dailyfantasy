// ask.js: Ask Groo, fixed answers tapped only while the car is parked. Not a start-up script (RULES.md section 2, Start-up
// code): index.html fetches it the first time the Ask Groo button is tapped. It runs beside the game page's own script and
// uses its names (D, dist, pos, clip, say, hush, S, parked), and sets window.GrooAsk.
let jokeTurn=0;
function buildAsk(){
  const g=$('#askgrid');g.innerHTML='';
  for(const a of D.ask||[]){
    const b=document.createElement('button');b.dataset.id=a.id;
    b.innerHTML='<svg class="ico"><use href="#i-'+a.icon+'"/></svg><span></span>';b.querySelector('span').textContent=a.ask;
    b.onclick=()=>answerAsk(a,b);g.appendChild(b);
  }
}
function openAsk(){if(!parked()||S.round())return;S.openPanel('ask');$('#askans').textContent='';$('#game').classList.add('askopen');say('Ask me anything')}
function closeAsk(){if(S.panel()==='ask')S.closePanel();hush();$('#game').classList.remove('askopen');document.querySelectorAll('#askgrid button').forEach(b=>b.setAttribute('aria-pressed',false));if(!S.round())say('Watching for treasure')}
async function answerAsk(a,btn){
  if(!parked()){closeAsk();return}
  hush();document.querySelectorAll('#askgrid button').forEach(b=>b.setAttribute('aria-pressed',b===btn));
  let id,text;
  if(a.icon==='road'){   // how far this trip has gone, rounded to a recorded answer
    const m=dist,far=D.far||[];
    if(m<1){id='far_0';text='We have only just started! We have gone less than one mile so far.'}
    else if(m>far[far.length-1]+2.5){id='far_more';text='We have driven more than one hundred miles! What a big adventure.'}
    else{const n=far.reduce((b,x)=>Math.abs(x-m)<Math.abs(b-m)?x:b,far[0]);id='far_'+n;text='We have driven about '+n+' mile'+(n>1?'s':'')+' so far. What great explorers!'}
  }else if(a.icon==='look'){   // what kind of place is close by, from the map already on this device
    let d=null;try{if(pos)d=await Around.here(pos.la,pos.lo)}catch(e){}
    const k=d&&d.kind,n=D.near||{};id=k&&n[k]?'near_'+k:'near_none';text=n[k||'none']||'';
    const nm=d&&(d.name||(k==='town'?null:d.town&&'Near '+d.town));
    if(nm){$('#askans').innerHTML='<b></b><span></span>';$('#askans b').textContent=nm;$('#askans span').textContent=text;say('Juniper is answering');await clip(id);if(S.panel()==='ask')say('Ask me anything');return}
  }else{const k=a.says.length>1?(jokeTurn++%a.says.length):0;id='ask_'+a.id+(k+1);text=a.says[k]}
  $('#askans').textContent=text;say('Juniper is answering');
  await clip(id);if(S.panel()==='ask')say('Ask me anything');
}
buildAsk();
$('#askclose').onclick=closeAsk;
window.GrooAsk={open:openAsk,close:closeAsk};
