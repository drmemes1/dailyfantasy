// The card book: owned cards in colour, the rest grey with a hint. Shown only while parked (book.js decides when).
// Which cards exist, which are owned and how many of each category: the collection engine. This only draws them.
export type BookCard = { id: string; name: string; icon: string; category: string; rarity: string; hint: string };
export type BookProps = {
  visitors?: {name:string; note:string; src:string}[];
  names: Record<string, string>;
  cards: BookCard[];
  owned: Record<string, { finds: number; first: string }>;
  progress: Record<string, { owned: number; total: number }>;
};

const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

export function CardBook({ names, cards, owned, progress, visitors }: BookProps) {
  return <>
    {!!visitors?.length && <section>
      <h3>Map friends <small>This ride · {visitors.length} of 4</small></h3>
      <div className="cards">{visitors.map(v=><div className="cardx got" key={v.name}>
        <img width="76" height="76" src={v.src} alt=""/><b>{v.name}</b><small>{v.note}</small>
      </div>)}</div>
    </section>}
    {Object.keys(names).filter(k => progress[k]).map(k => (
    <section key={k}>
      <h3>{names[k]} <small>{progress[k].owned} of {progress[k].total}</small></h3>
      <div className="cards">{cards.filter(x => x.category === k).map(x => {
        const got = owned[x.id];
        return got
          ? <div key={x.id} className="cardx got"><span className="ic">{x.icon}</span><b>{x.name}</b><small>{got.finds > 1 ? `Found ${got.finds} times` : `Found ${got.first}`}</small></div>
          : <div key={x.id} className="cardx"><span className="ic">?</span><b>{x.rarity === 'common' ? 'Not found yet' : cap(x.rarity)}</b><small>{x.hint}</small></div>;
      })}</div>
    </section>
  ))}</>;
}
