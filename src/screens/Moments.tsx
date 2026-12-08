// Family moments on the start screen: the date, the question and who played. Nothing anyone said is kept.
export type Moment = { date: string; title: string; prompt: string; who: string[] };
export type MomentsProps = { list: Moment[] };

export function Moments({ list }: MomentsProps) {
  return <>{list.slice(-12).reverse().map((m, i) => (
    <div key={i} className="moment"><small>{m.date} · {m.title}</small><b>{m.prompt}</b><span>{m.who.length ? m.who.join(', ') : 'The whole car'}</span></div>
  ))}</>;
}
