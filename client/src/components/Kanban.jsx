import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { closestCorners, DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, useDroppable, useSensor, useSensors } from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { CalendarClock, Ellipsis, ListChecks, MessageSquare, Plus } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { byPosition, can, dueInfo, PRIORITIES } from '../lib/util.js';
import { Avatar, Menu } from './ui.jsx';
import { Pointer } from './HeroBoard.jsx';

export const CardFace = memo(function CardFace({ card, board, viewers = [] }) {
  const due = dueInfo(card);
  const steps = card.checklist.length;
  const labels = board.labels.filter((l) => card.labels.includes(l._id));
  const people = board.members.filter((m) => card.assignees.includes(m.user._id));
  const viewer = viewers[0];
  return (
    <div className={`card${viewer ? ` is-viewed c-${viewer.color}` : ''}`}>
      {viewer && <span className="viewer-tag">{viewer.name.split(' ')[0]} is here</span>}
      {labels.length > 0 && <div className="card-labels">{labels.map((l) => <span key={l._id} className={`label c-${l.color}`}>{l.name}</span>)}</div>}
      <p className="card-title">{card.title}</p>
      {(due || steps > 0 || card.commentCount > 0 || people.length > 0 || card.priority !== 'none') && (
        <div className="card-meta">
          {['high', 'urgent'].includes(card.priority) && <span className={`priority ${card.priority}`}>{PRIORITIES[card.priority]}</span>}
          {due && <span className={`due ${due.state}`}><CalendarClock size={14} />{due.text}</span>}
          {steps > 0 && <span><ListChecks size={14} />{card.checklist.filter((s) => s.done).length}/{steps}</span>}
          {card.commentCount > 0 && <span><MessageSquare size={14} />{card.commentCount}</span>}
          {people.length > 0 && <span className="stack-avatars">{people.slice(0, 3).map((m) => <Avatar key={m.user._id} user={m.user} size={24} />)}</span>}
        </div>
      )}
    </div>
  );
});

function SortableCard({ card, board, viewers, onOpen, disabled }) {
  const { setNodeRef, listeners, attributes, transform, transition, isDragging } = useSortable({ id: card._id, disabled });
  return (
    <li
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      data-card={card._id}
      aria-disabled={undefined}
      className={isDragging ? 'is-ghost' : undefined}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      onClick={() => onOpen(card._id)}
      onKeyDown={(e) => (e.key === 'Enter' && !isDragging ? onOpen(card._id) : listeners?.onKeyDown?.(e))}
    >
      <CardFace card={card} board={board} viewers={viewers} />
    </li>
  );
}

function AddCard({ onAdd, open, setOpen }) {
  const [title, setTitle] = useState('');
  const submit = async (e) => {
    e?.preventDefault();
    const text = title.trim();
    if (!text) return;
    setTitle('');
    if (!(await onAdd(text))) setTitle(text);
  };
  if (!open) return <button className="add-card" onClick={() => setOpen(true)}><Plus size={17} /> Add a card</button>;
  return (
    <form className="add-form" onSubmit={submit}>
      <textarea
        autoFocus rows={2} value={title} maxLength={200} placeholder="What needs doing?" aria-label="Card title"
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e);
          if (e.key === 'Escape') setOpen(false);
        }}
      />
      <div className="row"><button className="btn primary small">Add card</button><button type="button" className="btn small quiet" onClick={() => setOpen(false)}>Close</button></div>
    </form>
  );
}

function ListMenu({ list, index, board, act }) {
  const path = `/boards/${board._id}/lists`;
  const shift = (by) => {
    const order = board.lists.map((l) => l._id);
    order.splice(index + by, 0, ...order.splice(index, 1));
    act(() => api.put(`${path}/order`, { order }));
  };
  const save = (e) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    act(() => api.patch(`${path}/${list._id}`, { title: form.get('title'), wipLimit: Number(form.get('wip')) || 0, isDone: form.get('done') === 'on' }), 'List saved');
  };
  return (
    <Menu label={`Options for ${list.title}`} className="icon-btn small" trigger={<Ellipsis size={18} />}>
      <form className="stack tight" onSubmit={save}>
        <label className="field">List name<input name="title" defaultValue={list.title} required maxLength={60} /></label>
        <label className="field">Card limit<input name="wip" type="number" min="0" max="99" defaultValue={list.wipLimit || ''} placeholder="No limit" /></label>
        <label className="check"><input type="checkbox" name="done" defaultChecked={list.isDone} /> Cards here are finished</label>
        <button className="btn primary small">Save list</button>
      </form>
      <hr />
      <button className="menu-item" data-close disabled={index === 0} onClick={() => shift(-1)}>Move left</button>
      <button className="menu-item" data-close disabled={index === board.lists.length - 1} onClick={() => shift(1)}>Move right</button>
      <button className="menu-item danger" data-close onClick={() => act(() => api.del(`${path}/${list._id}`), `Deleted ${list.title}`)}>Delete list</button>
    </Menu>
  );
}

function List({ list, index, board, ids, cards, total, viewersOf, onOpen, act, onAdd, adding, setAdding }) {
  const { setNodeRef } = useDroppable({ id: list._id });
  const over = list.wipLimit > 0 && total > list.wipLimit;
  const editable = can(board.role, 'member');
  return (
    <section className={`list${over ? ' is-over' : ''}`} aria-label={list.title}>
      <header className="list-head">
        <h2>{list.title}</h2>
        <span className="count" title={list.wipLimit ? `Limit of ${list.wipLimit}` : undefined}>{total}{list.wipLimit > 0 && ` / ${list.wipLimit}`}</span>
        {can(board.role, 'admin') && <ListMenu list={list} index={index} board={board} act={act} />}
      </header>
      {over && <p className="over-note">Over the limit. Finish something before starting more.</p>}
      <SortableContext items={ids} strategy={verticalListSortingStrategy}>
        <ul ref={setNodeRef} className="cards">
          {ids.map((id) => <SortableCard key={id} card={cards[id]} board={board} viewers={viewersOf(id)} onOpen={onOpen} disabled={!editable} />)}
        </ul>
      </SortableContext>
      {editable && <AddCard onAdd={(title) => onAdd(list._id, title)} open={adding} setOpen={setAdding} />}
    </section>
  );
}

function AddList({ act, boardId }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button className="add-list" onClick={() => setOpen(true)}><Plus size={18} /> Add a list</button>;
  return (
    <form className="list add-form" onSubmit={async (e) => {
      e.preventDefault();
      const title = new FormData(e.currentTarget).get('title');
      if (await act(() => api.post(`/boards/${boardId}/lists`, { title }))) setOpen(false);
    }}>
      <input name="title" autoFocus required maxLength={60} placeholder="List name" aria-label="List name" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)} />
      <div className="row"><button className="btn primary small">Add list</button><button type="button" className="btn small quiet" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

/** Other people's pointers. Kept in its own component so a moving cursor never re-renders the cards. */
function Cursors({ area }) {
  const { socket } = useSession();
  const [cursors, setCursors] = useState({});
  useEffect(() => {
    const el = area.current;
    if (!socket || !el) return;
    let last = 0;
    let inside = false;
    const hide = () => {
      if (inside) socket.emit('cursor', null);
      inside = false;
    };
    // Listens on the window because a dragged card sits between the pointer and the board.
    const move = (e) => {
      if (e.pointerType === 'touch' || Date.now() - last < 45) return;
      const box = el.getBoundingClientRect();
      if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom || e.target.closest?.('dialog')) return hide();
      last = Date.now();
      inside = true;
      socket.volatile.emit('cursor', { x: Math.round(e.clientX - box.left + el.scrollLeft), y: Math.round(e.clientY - box.top + el.scrollTop) });
    };
    const receive = ({ socketId, user, point }) =>
      setCursors(({ [socketId]: _old, ...rest }) => (point ? { ...rest, [socketId]: { user, ...point } } : rest));
    const keep = (people) => {
      const here = new Set(people.map((p) => p.socketId));
      setCursors((all) => Object.fromEntries(Object.entries(all).filter(([id]) => here.has(id))));
    };
    window.addEventListener('pointermove', move);
    document.documentElement.addEventListener('pointerleave', hide);
    socket.on('cursor', receive);
    socket.on('presence', keep);
    return () => {
      hide();
      window.removeEventListener('pointermove', move);
      document.documentElement.removeEventListener('pointerleave', hide);
      socket.off('cursor', receive);
      socket.off('presence', keep);
    };
  }, [socket, area]);
  return Object.entries(cursors).map(([id, c]) => <Pointer key={id} user={c.user} x={c.x} y={c.y} className="live" />);
}

export default function Kanban({ board, cards, visible, saveCard, load, presence, onOpen, act, addingTo, setAddingTo }) {
  const { user } = useSession();
  const toast = useToast();
  const area = useRef(null);
  const [active, setActive] = useState(null);
  const [draft, setDraft] = useState(null); // the order shown while a card is being dragged

  const all = useMemo(() => {
    const cols = Object.fromEntries(board.lists.map((l) => [l._id, []]));
    for (const c of Object.values(cards).sort(byPosition)) cols[c.list]?.push(c._id);
    return cols;
  }, [board.lists, cards]);
  const shown = useMemo(() => {
    const source = draft ?? all;
    return Object.fromEntries(board.lists.map((l) => [l._id, (source[l._id] ?? []).filter((id) => cards[id] && (visible.has(id) || id === active))]));
  }, [draft, all, board.lists, cards, visible, active]);

  const viewers = useMemo(() => {
    const map = new Map();
    for (const p of presence) if (p.cardId && p.user._id !== user._id) map.set(p.cardId, [...(map.get(p.cardId) ?? []), p.user]);
    return map;
  }, [presence, user._id]);
  const viewersOf = (id) => viewers.get(id);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates, keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] } }),
  );
  const listOf = (cols, id) => (cols[id] ? id : Object.keys(cols).find((k) => cols[k].includes(id)));
  const reset = () => { setActive(null); setDraft(null); };

  const arrange = (activeId, over) => {
    const from = listOf(shown, activeId);
    const to = over && listOf(shown, over.id);
    if (!from || !to) return shown;
    const target = shown[to].filter((id) => id !== activeId);
    let at = target.length;
    if (over.id !== to) {
      at = from === to ? shown[to].indexOf(over.id) : target.indexOf(over.id);
    } else if (from === to) at = shown[to].indexOf(activeId);
    return { ...shown, [from]: shown[from].filter((id) => id !== activeId), [to]: target.toSpliced(at, 0, activeId) };
  };

  const onDragOver = ({ active: a, over }) => {
    if (!over || listOf(shown, a.id) === listOf(shown, over.id)) return;
    setDraft(arrange(a.id, over));
  };

  const onDragEnd = async ({ active: a, over }) => {
    const card = cards[a.id];
    if (!over || !card) return reset();
    const final = arrange(a.id, over);
    const list = listOf(final, a.id);
    const row = final[list].indexOf(a.id);
    // Filters can hide neighbours, so find the place in the full list, next to the visible neighbour.
    const siblings = all[list].filter((id) => id !== a.id);
    const next = final[list][row + 1];
    const previous = final[list][row - 1];
    const index = next ? siblings.indexOf(next) : previous ? siblings.indexOf(previous) + 1 : siblings.length;
    reset();
    if (card.list === list && all[list].indexOf(a.id) === index) return;

    const before = cards[siblings[index - 1]]?.position;
    const after = cards[siblings[index]]?.position;
    const position = before === undefined && after === undefined ? 1024 : before === undefined ? after - 1024 : after === undefined ? before + 1024 : (before + after) / 2;
    saveCard({ ...card, list, position }); // show it straight away, then tell the server
    try {
      saveCard(await api.post(`/boards/${board._id}/cards/${a.id}/move`, { list, index }));
    } catch (err) {
      saveCard({ ...card });
      toast(err);
      load();
    }
  };

  const onAdd = async (list, title) => {
    try { saveCard(await api.post(`/boards/${board._id}/cards`, { list, title })); return true; } catch (err) { toast(err); return false; }
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCorners} onDragStart={({ active: a }) => setActive(a.id)} onDragOver={onDragOver} onDragEnd={onDragEnd} onDragCancel={reset}>
      <div className="lanes" ref={area}>
        <div className="lanes-inner">
          {board.lists.map((list, i) => (
            <List key={list._id} list={list} index={i} board={board} ids={shown[list._id]} cards={cards} total={(draft ?? all)[list._id]?.length ?? 0}
              viewersOf={viewersOf} onOpen={onOpen} act={act} onAdd={onAdd} adding={addingTo === list._id} setAdding={(open) => setAddingTo(open ? list._id : null)} />
          ))}
          {can(board.role, 'admin') && <AddList act={act} boardId={board._id} />}
          <Cursors area={area} />
        </div>
      </div>
      <DragOverlay>{active && cards[active] ? <div className={`dragging c-${user.color}`}><CardFace card={cards[active]} board={board} /></div> : null}</DragOverlay>
    </DndContext>
  );
}
