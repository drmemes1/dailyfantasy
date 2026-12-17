// Portable drafts contain public attribution only. Never trust imported IDs,
// publication status, database fields or review claims.
export function draft(value:unknown){
  if(!value||typeof value!=='object')throw Error('Choose a Groo question file.');
  const input=value as Record<string,unknown>;
  if(input.format!=='groo-question-v1')throw Error('Choose a Groo question file.');
  function field(key:string,min:number,max:number){
    const v=input[key];
    if(typeof v!=='string'||v.trim().length<min||v.length>max||/[\u0000-\u001f<>\u202a-\u202e\u2066-\u2069]/.test(v))throw Error('Check the '+key+' field.');
    return v.trim();
  }
  const level=field('level',4,6);
  if(!['easy','medium','hard'].includes(level))throw Error('Choose a difficulty.');
  const author=field('author',2,60),source=field('source',10,250);
  let url:URL;
  try{url=new URL(source)}catch{throw Error('Use an HTTPS link for your fact source.')}
  if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash)throw Error('Use a public HTTPS source without tracking parameters.');
  const prompt=field('prompt',8,160),answer=field('answer',1,60),explanation=field('explanation',8,200);
  if(/@|https?:|www\.|\d[\d ()-]{6,}\d|\b(buy now|discount code|visit us|turn left|turn right|drive faster)\b/i.test([author,prompt,answer,explanation].join(' ')))
    throw Error('Leave out contact details, promotions and driving instructions.');
  return {format:'groo-question-v1',author,source:url.href,level,prompt,answer,explanation};
}
export function communityRow(value:unknown){
  const d=draft(value);
  return {kind:'trivia',prompt:d.prompt,answer:d.answer,explanation:d.explanation,level:d.level,
    difficulty:['easy','medium','hard'].indexOf(d.level)+1,origin:'community',sources:[d.source,d.author],
    status:'draft',reviewed:[],accepted_answers:[],place_kinds:[]};
}
