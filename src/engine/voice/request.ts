export function familyRequest(input:string){
  const s=input.toLowerCase().replace(/[^a-z]+/g,' ').trim().replace(/^(.+) \1$/, '$1')
    .replace(/^(hey )?(groo|grow|grew|gru|group|guru) /,'').replace(/^(can you |could you |please )/,'').replace(/ please$/,'');
  if(/^((say|read) (it|hit|that) again|repeat( that| it| the answer)?|what did you say|again|one more time)$/.test(s))return 'repeat';
  if(/^(tell (me|us) more( about (it|that))?|why( is that| is it| not)?|how( come| does that work| do you know)?|more|explain( it| that)?|i have a question|what else( do you know)?|tell (me|us) another fact)$/.test(s))return 'more';
}
