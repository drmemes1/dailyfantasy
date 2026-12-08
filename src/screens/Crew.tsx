// Roll call on the start screen (parked by definition): who is riding, and a form to add or change a rider.
// What a rider may hold, the one-driver rule and the limit of eight live in family.js (Family.clean and Family.put).
// This draws the list and the form, and hands each change to its caller.
import { useState } from 'react';

export type Rider = { id: string; name: string; band: string; avatar: string; callsign: string | null; ride: string | null; driver: boolean; joins: boolean };
export type Draft = Omit<Rider, 'id'> & { id: string | null };
export type CrewProps = {
  riders: Rider[];
  /** A new rider's starting choices: the next free avatar and callsign. */
  fresh: Omit<Draft, 'id' | 'name'>;
  canAdd: boolean;
  avatars: { id: string; emoji: string }[];
  bands: { id: string; name: string }[];
  callsigns: { id: string; text: string }[];
  rides: { id: string; name: string }[];
  onSave: (r: Draft) => void;
  onRemove: (id: string) => void;
};

function Chips({ label, list, value, set, className }: { label: string; list: { id: string; text: string; aria?: string }[]; value: string; set: (v: string) => void; className?: string }) {
  return <div className="cf"><span>{label}</span><div className={'chips' + (className ? ' ' + className : '')}>
    {list.map(x => <button key={x.id} type="button" aria-label={x.aria} aria-pressed={x.id === value} onClick={() => set(x.id)}>{x.text}</button>)}
  </div></div>;
}

export function Crew(p: CrewProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const emoji = Object.fromEntries(p.avatars.map(a => [a.id, a.emoji]));
  const band = Object.fromEntries(p.bands.map(b => [b.id, b.name]));
  const call = Object.fromEntries(p.callsigns.map(c => [c.id, c.text]));
  const edit = (r: Rider | null) => setDraft(r ? { ...r } : { id: null, name: '', ...p.fresh });
  const put = (o: Partial<Draft>) => setDraft(d => d && { ...d, ...o });

  return <>
    <div id="crewlist">{p.riders.length ? p.riders.map(r => (
      <button key={r.id} className="rider" data-id={r.id} onClick={() => edit(r)}>
        <span className="av">{emoji[r.avatar] || ''}</span>
        <span><b>{r.name}</b><small>{r.driver ? 'Driver' + (r.joins ? ' · plays along' : '') : band[r.band]}{r.callsign && call[r.callsign] ? ' · ' + call[r.callsign] : ''}</small></span>
      </button>
    )) : <span className="empty">Nobody yet. Add each person in the car.</span>}</div>
    {p.canAdd && <button id="crewadd" className="soft" onClick={() => edit(null)}>Add a rider</button>}
    {draft && <div id="crewform" style={{ display: 'flex' }}>
      <label className="cf"><span>First name or nickname</span>
        <input id="cfname" maxLength={20} autoComplete="off" spellCheck={false} autoFocus value={draft.name} onChange={e => put({ name: e.target.value })} /></label>
      <Chips label="Age" list={p.bands.map(b => ({ id: b.id, text: b.name }))} value={draft.band} set={v => put({ band: v })} />
      <Chips label="Avatar" className="av" list={p.avatars.map(a => ({ id: a.id, text: a.emoji, aria: a.id }))} value={draft.avatar} set={v => put({ avatar: v })} />
      <label className="cf"><span>Callsign Juniper says</span>
        <select id="cfcall" value={draft.callsign || ''} onChange={e => put({ callsign: e.target.value || null })}>
          {p.callsigns.map(c => <option key={c.id} value={c.id}>{c.text}</option>)}
        </select></label>
      <label className="cf"><span>Favourite ride</span>
        <select id="cfride" value={draft.ride || ''} onChange={e => put({ ride: e.target.value || null })}>
          <option value="">No favourite</option>
          {p.rides.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select></label>
      <label className="cf tick"><input type="checkbox" id="cfdriver" checked={draft.driver} onChange={e => put({ driver: e.target.checked, joins: e.target.checked && draft.joins })} />
        <span>This is the driver. Juniper never asks the driver anything.</span></label>
      {draft.driver && <label className="cf tick" id="cfjoinsrow"><input type="checkbox" id="cfjoins" checked={draft.joins} onChange={e => put({ joins: e.target.checked })} />
        <span>The driver plays along, out loud only.</span></label>}
      <div className="cfbtns">
        <button id="cfsave" className="go" onClick={() => { p.onSave(draft); setDraft(null); }}>Save</button>
        {draft.id && <button id="cfremove" className="soft" onClick={() => { p.onRemove(draft.id!); setDraft(null); }}>Remove</button>}
        <button id="cfcancel" className="soft" onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </div>}
  </>;
}
