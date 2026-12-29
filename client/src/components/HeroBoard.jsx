import { useEffect, useState } from 'react';
import { Avatar } from './ui.jsx';

const W = 282, GAP = 18, TOP = 58, ROW = 92;
const PEOPLE = {
  meera: { name: 'Meera Iyer', color: 'marigold' },
  arjun: { name: 'Arjun Rao', color: 'sky' },
  sara: { name: 'Sara Khan', color: 'rose' },
};
const CARDS = {
  a: ['Let customers pause deliveries', 'sky', 'arjun'],
  b: ['Map pin drops in the wrong building', 'coral', 'sara'],
  c: ['UPI payment retry', 'marigold', 'arjun'],
  d: ['Delivery tracking screen', 'lilac', 'sara'],
  e: ['Smaller menu photos', 'sky', 'arjun'],
  f: ['Menu page layout', 'lilac', 'meera'],
  g: ['Log in with a phone number', 'sky', 'arjun'],
};
const LISTS = ['This sprint', 'In progress', 'In review', 'Done'];
const START = [['a', 'b'], ['c', 'd'], ['e'], ['f', 'g']];
// who moves which card to which list and row
const MOVES = [
  ['meera', 'e', 3, 0], ['arjun', 'c', 2, 0], ['sara', 'b', 1, 0],
  ['meera', 'c', 3, 0], ['arjun', 'a', 1, 1], ['sara', 'd', 2, 0],
];

const place = (lists, id) => {
  const col = lists.findIndex((l) => l.includes(id));
  return { x: col * (W + GAP) + 12, y: TOP + lists[col].indexOf(id) * ROW };
};
const REST = { meera: { x: 1010, y: 300 }, arjun: { x: 480, y: 330 }, sara: { x: 200, y: 290 } };

/** The product, playing itself: three teammates take turns moving cards. */
export default function HeroBoard() {
  const [state, setState] = useState({ lists: START, cursors: REST, held: null });

  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    let timer, step = 0;
    const tick = () => {
      const turn = Math.floor(step / 3);
      const phase = step % 3;
      step++;
      if (turn >= MOVES.length) {
        step = 0;
        setState({ lists: START, cursors: REST, held: null });
      } else {
        const [who, card, to, row] = MOVES[turn];
        setState((s) => {
          if (phase === 0) {
            const p = place(s.lists, card);
            return { ...s, cursors: { ...s.cursors, [who]: { x: p.x + 170, y: p.y + 48 } } };
          }
          if (phase === 1) return { ...s, held: { card, who } };
          const lists = s.lists.map((l) => l.filter((c) => c !== card));
          lists[to] = lists[to].toSpliced(row, 0, card);
          const p = place(lists, card);
          return { lists, held: { card, who, drop: true }, cursors: { ...s.cursors, [who]: { x: p.x + 170, y: p.y + 48 } } };
        });
      }
      timer = setTimeout(tick, turn >= MOVES.length ? 2200 : [900, 350, 1300][phase]);
    };
    timer = setTimeout(tick, 900);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div className="hero-board" role="img" aria-label="A sample board where three teammates move cards at the same time">
      {LISTS.map((title, i) => (
        <div className="hero-list" key={title} style={{ left: i * (W + GAP), width: W }}>
          {title}<span>{state.lists[i].length}</span>
        </div>
      ))}
      {Object.entries(CARDS).map(([id, [title, color, who]]) => {
        const p = place(state.lists, id);
        const held = state.held?.card === id;
        return (
          <div key={id} className={`hero-card${held ? ` is-held c-${PEOPLE[state.held.who].color}` : ''}`} style={{ width: W - 24, transform: `translate(${p.x}px, ${p.y}px)${held && !state.held.drop ? ' rotate(-2deg)' : ''}` }}>
            <i className={`c-${color}`} />
            <p>{title}</p>
            <Avatar user={PEOPLE[who]} size={24} />
          </div>
        );
      })}
      {Object.entries(state.cursors).map(([who, p]) => (
        <Pointer key={who} user={PEOPLE[who]} x={p.x} y={p.y} className="glide" />
      ))}
    </div>
  );
}

export function Pointer({ user, x, y, className = '' }) {
  return (
    <div className={`cursor ${className}`} style={{ transform: `translate(${x}px, ${y}px)` }} aria-hidden="true">
      <svg width="20" height="22" viewBox="0 0 20 22"><path d="M2 2l15 8-7 2-3 7z" fill={`var(--${user.color})`} stroke="#10261e" strokeWidth="1.6" strokeLinejoin="round" /></svg>
      <span className={`c-${user.color}`}>{user.name.split(' ')[0]}</span>
    </div>
  );
}
