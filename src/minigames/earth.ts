// In script order. Store only these IDs in the existing local mini-game collection.
export const notes=[
  {id:'pizza',name:'Pizza',note:'Pizza is baked dough with toppings. Tiny bubbles of gas make the crust puff up!'},
  {id:'teeth',name:'Teeth',note:'Brushing removes sticky plaque. Germs in it turn sugar into acid that can make holes in teeth.'},
  {id:'shoes',name:'Shoes',note:'Shoes protect feet from sharp rocks. The grooves underneath help you grip the ground.'},
  {id:'pillows',name:'Pillows',note:'Pillows support your head and neck while you sleep. My antennae want one too.'},
  {id:'dogs',name:'Dogs',note:'Barking can mean hello or watch out. I always say hello back.'},
  {id:'birthday',name:'Birthdays',note:'Birthdays celebrate another trip around the Sun. Some humans make a secret wish!'},
  {id:'umbrella',name:'Umbrellas',note:'Rain slides off the curved top of an umbrella. Best to check who’s standing at the edge!'},
  {id:'wave',name:'Waving',note:'A wave lets friends spot you even when they can’t hear you. Handy in a noisy spaceship!'},
  {id:'socks',name:'Laundry',note:'The washer cleans all kinds of clothes. Socks just get lost more often.'},
];
export function learned(ids:unknown){
  return notes.filter(n=>Array.isArray(ids)&&ids.includes(n.id));
}
