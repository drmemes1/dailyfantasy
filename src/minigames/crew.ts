// A reusable invitation. The fragment contains no personal information and
// never becomes a destination, a location permission or a stored route.
export const invited=()=>typeof location!=='undefined'&&location.hash==='#crew';
export const crewGames=['alien','bingo','rather','box','guardian'] as const;

export function crewProgress(ids:readonly string[]=[]){
  return crewGames.filter(id=>ids.includes(id));
}
export function earnStamp(ids:readonly string[]|undefined,game:string){
  const earned=crewProgress(ids);
  if(!crewGames.some(id=>id===game)||earned.some(id=>id===game))return;
  return [...earned,game];
}
