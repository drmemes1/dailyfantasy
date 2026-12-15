// In script order. Store only these IDs in the existing local mini-game collection.
export const notes=[
  {id:'pizza',name:'Pizza',note:'A circle in a square box, eaten in triangles. Earth maths is delicious.'},
  {id:'teeth',name:'Teeth',note:'Humans brush their teeth twice a day. I need seven toothbrushes.'},
  {id:'shoes',name:'Shoes',note:'Tiny spaceships for feet. Still looking for size tentacle.'},
  {id:'pillows',name:'Pillows',note:'A little bed just for your head. My antennae want one too.'},
  {id:'dogs',name:'Dogs',note:'Barking can mean hello or watch out. I always say hello back.'},
  {id:'birthday',name:'Birthdays',note:'Humans light candles on a cake, sing, then blow them out. I love Earth.'},
];
export function learned(ids:unknown){
  return notes.filter(n=>Array.isArray(ids)&&ids.includes(n.id));
}
