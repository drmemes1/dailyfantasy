// One transparent atlas. Use the same framing on the map, in games and on the shelf.
const atlas = ['guardian','dinosaur','alien','box','fossil','crystal','compass','mystery','invent'];
export function sprite(id:string){
  const i=atlas.indexOf(id);
  return i<0 ? undefined : {
    backgroundImage:'url("assets/adventure/field-kit.webp")',
    backgroundPosition:(i%3*50)+'% '+(Math.floor(i/3)*50)+'%',
    backgroundSize:'300% 300%', backgroundRepeat:'no-repeat',
  };
}
