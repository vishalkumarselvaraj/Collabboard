import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayKey, dueInfo } from '../lib/util.js';

export default function Calendar({ cards, visible, onOpen }) {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const shift = (by) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
  const byDay = useMemo(() => {
    const map = {};
    for (const c of Object.values(cards)) if (c.dueDate && visible.has(c._id)) (map[dayKey(c.dueDate)] ??= []).push(c);
    return map;
  }, [cards, visible]);
  const offset = (month.getDay() + 6) % 7; // weeks start on Monday
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, i) => new Date(month.getFullYear(), month.getMonth(), i - offset + 1));
  const today = dayKey(new Date());
  return (
    <div className="page-view">
      <div className="cal-head">
        <h2>{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
        <button className="icon-btn" onClick={() => shift(-1)} aria-label="Previous month"><ChevronLeft /></button>
        <button className="icon-btn" onClick={() => shift(1)} aria-label="Next month"><ChevronRight /></button>
      </div>
      <div className="cal">
        {cells.slice(0, 7).map((d) => <div className="cal-name" key={d.getDay()}>{d.toLocaleDateString(undefined, { weekday: 'short' })}</div>)}
        {cells.map((d) => {
          const key = dayKey(d);
          const items = byDay[key] ?? [];
          return (
            <div key={key} className={`cal-day${d.getMonth() === month.getMonth() ? '' : ' other'}${key === today ? ' today' : ''}${items.length ? '' : ' none'}`}>
              <time dateTime={key}><span className="cal-long">{d.toLocaleDateString(undefined, { weekday: 'long' })} </span>{d.getDate()}</time>
              {items.map((c) => <button key={c._id} className={`cal-card ${dueInfo(c).state}`} onClick={() => onOpen(c._id)}>{c.title}</button>)}
            </div>
          );
        })}
      </div>
      {Object.keys(byDay).length === 0 && <p className="muted">Cards with a due date appear here.</p>}
    </div>
  );
}
