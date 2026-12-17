import '@fontsource/fredoka/latin-600.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-700.css';
import {draft} from './draft';
const form=document.querySelector('form')!,status=document.getElementById('status')!;
const fields=()=>Object.fromEntries(new FormData(form));
form.oninput=()=>{
  const data=fields();
  for(const [id,key] of [['question','prompt'],['reply','answer'],['fact','explanation']])
    document.getElementById(id)!.textContent=String(data[key]||'');
  status.textContent='';
};
form.onsubmit=e=>{
  e.preventDefault();
  try{
    const d=draft({...fields(),format:'groo-question-v1'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([JSON.stringify(d,null,2)],{type:'application/json'}));
    a.download='groo-question.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    status.textContent='File prepared. Send it to your organizer to start review.';
  }catch(error){status.textContent=(error as Error).message;}
};
