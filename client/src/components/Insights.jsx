import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import { dayKey } from '../lib/util.js';
import { Avatar } from './ui.jsx';

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return <ul className="bars">{rows.map((r) => (
    <li key={r.key}><span className="bar-name">{r.name}</span><span className="bar-track"><i className={r.color ? `c-${r.color}` : undefined} style={{ width: `${(r.value / max) * 100}%` }} /></span><b>{r.value}{r.note}</b></li>
  ))}</ul>;
}

export default function Insights({ board, cards }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  // Refresh shortly after cards change, once for a burst of edits.
  useEffect(() => {
    const timer = setTimeout(() => api.get(`/boards/${board._id}/insights`).then(setData, toast), data ? 600 : 0);
    return () => clearTimeout(timer);
  }, [board._id, board.lists, cards, toast]);
  if (!data) return <div className="page-view muted" role="status">Loading insights…</div>;

  const days = Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 13 + i); return d; });
  const counts = days.map((d) => data.completedAt.filter((c) => dayKey(c) === dayKey(d)).length);
  const top = Math.max(1, ...counts);
  const finished = counts.reduce((a, b) => a + b, 0);
  const people = new Map(board.members.map((m) => [m.user._id, m.user]));
  return (
    <div className="page-view insights">
      <p className="summary">
        <strong>{data.done} of {data.total}</strong> cards are finished
        {data.overdue > 0 && <>, and <strong className="late">{data.overdue}</strong> {data.overdue === 1 ? 'is' : 'are'} overdue</>}.
        {data.medianDays !== null && <> A card usually takes <strong>{data.medianDays} {data.medianDays === 1 ? 'day' : 'days'}</strong> from start to finish.</>}
      </p>
      <section>
        <h2>Finished in the last two weeks: {finished}</h2>
        <div className="columns" role="img" aria-label={`Cards finished per day: ${counts.join(', ')}`}>
          {counts.map((n, i) => (
            <div key={i} title={`${days[i].toLocaleDateString()}: ${n}`}><b>{n || ''}</b><i style={{ height: `${(n / top) * 120}px` }} /><span>{days[i].getDate()}</span></div>
          ))}
        </div>
      </section>
      <div className="two">
        <section><h2>Cards in each list</h2><Bars rows={data.perList.map((l) => ({ key: l._id, name: l.title, value: l.count, note: l.wipLimit ? ` / ${l.wipLimit}` : '' }))} /></section>
        <section><h2>Open work per person</h2><Bars rows={data.perMember.filter((m) => people.has(m.user)).map((m) => { const u = people.get(m.user); return { key: m.user, value: m.open, color: u.color, name: <><Avatar user={u} size={24} /> {u.name}</> }; })} /></section>
      </div>
    </div>
  );
}
