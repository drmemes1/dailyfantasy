// One transparent atlas. Use the same framing on the map, in games and on the shelf.
const atlas = ['guardian','dinosaur','alien','box','fossil','crystal','compass','mystery','invent'];
const shelf=['key','book','kite','clock','umbrella','shell','dolphin','trophy','rocket'];
export function sprite(id:string){
  const collectible=shelf.includes(id);
  const i=(collectible?shelf:atlas).indexOf(id);
  return i<0 ? undefined : {
    backgroundImage:collectible?'url("assets/adventure/shelf.webp")':'url("assets/adventure/field-kit.webp")',
    backgroundPosition:(i%3*50)+'% '+(Math.floor(i/3)*50)+'%',
    backgroundSize:'300% 300%', backgroundRepeat:'no-repeat',
  };
}
