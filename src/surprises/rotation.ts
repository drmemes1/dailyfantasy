// Most recent last. Only static prompt IDs survive a ride, never family responses.
export function rotation(initial:string[], save:(ids:string[])=>void){
  let recent=initial.slice(-128);
  return {
    prefer<T>(items:T[], key:(item:T)=>string):T[]{
      const unheard=items.filter(x=>!recent.includes(key(x)));
      if(unheard.length)return unheard;
      // After exhaustion shuffle the oldest third so a new cycle feels different.
      return [...items].sort((a,b)=>recent.indexOf(key(a))-recent.indexOf(key(b)))
        .slice(0,Math.max(1,Math.floor(items.length/3)));
    },
    mark(id:string){
      if(!/^mg_[a-z]+_[a-z0-9]+$/.test(id))return;
      recent=[...recent.filter(x=>x!==id),id].slice(-128);
      save([...recent]);
    },
  };
}
export type Rotation=ReturnType<typeof rotation>;
