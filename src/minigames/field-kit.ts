// One transparent atlas. Use the same framing on the map, in games and on the shelf.
const atlas = ['guardian','dinosaur','alien','box','fossil','crystal','compass','mystery','invent'];
const shelf=['key','book','kite','clock','umbrella','shell','dolphin','trophy','rocket'];
export function sprite(id:string){
  const k=['moss','flint','orbit','leaf','track','planet','grove','valley','moon'].indexOf(id);
  const collectible=shelf.includes(id);
  const i=k>=0?k:(collectible?shelf:atlas).indexOf(id);
  return i<0 ? undefined : {
    backgroundImage:k>=0?'url("assets/adventure/guardians.webp")':collectible?'url("assets/adventure/shelf.webp")':'url("assets/adventure/field-kit.webp")',
    backgroundPosition:(i%3*50)+'% '+(Math.floor(i/3)*50)+'%',
    backgroundSize:'300% 300%', backgroundRepeat:'no-repeat',
  };
}
