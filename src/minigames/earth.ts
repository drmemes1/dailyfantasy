// In script order. Store only these IDs in the existing local mini-game collection.
export const notes=[
  {id:'pizza',name:'Pizza',note:'Baked dough with toppings. A circle in a square box, eaten in triangles!'},
  {id:'teeth',name:'Teeth',note:'Brushing clears away sticky germs that can cause holes in teeth. I need seven toothbrushes.'},
  {id:'shoes',name:'Shoes',note:'Shoes protect feet from sharp rocks and hot sidewalks. Still looking for size tentacle.'},
  {id:'pillows',name:'Pillows',note:'Pillows support your head and neck while you sleep. My antennae want one too.'},
  {id:'dogs',name:'Dogs',note:'Barking can mean hello or watch out. I always say hello back.'},
  {id:'birthday',name:'Birthdays',note:'Humans light candles on a cake, sing, then blow them out. I love Earth.'},
  {id:'umbrella',name:'Umbrellas',note:'An umbrella keeps you dry by sending rain off the edges. No front door required.'},
  {id:'wave',name:'Waving',note:'One gesture for hello AND goodbye. Check which way the human is going.'},
  {id:'socks',name:'Laundry',note:'The washer cleans all kinds of clothes. Socks just get lost more often.'},
];
export function learned(ids:unknown){
  return notes.filter(n=>Array.isArray(ids)&&ids.includes(n.id));
}
