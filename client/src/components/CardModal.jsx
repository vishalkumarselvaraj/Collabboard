import { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { ago, can, dayKey, fromDateInput, PRIORITIES } from '../lib/util.js';
import { Avatar, Modal } from './ui.jsx';

/**
 * Edits one text field. The version is remembered from when editing starts, so if a
 * teammate saves first the server refuses this save and both texts are shown.
 */
function EditableText({ card, field, readOnly, save, multiline, placeholder }) {
  const [draft, setDraft] = useState(null);
  const [version, setVersion] = useState(0);
  const [theirs, setTheirs] = useState(null);
  const [busy, setBusy] = useState(false);
  const label = field === 'title' ? 'Title' : 'Description';
  const start = () => { setDraft(card[field]); setVersion(card.textVersion); setTheirs(null); };
  const stop = () => { setDraft(null); setTheirs(null); };

  const submit = async (base = version) => {
    if (draft === card[field]) return stop();
    setBusy(true);
    const conflict = await save({ [field]: draft, textVersion: base });
    setBusy(false);
    if (conflict === null) return stop();
    if (!conflict) return;
    // The other field may be the one that changed. Then there is nothing to choose between.
    if (conflict[field] === card[field] && conflict[field] === draft) return stop();
    setTheirs(conflict);
  };

  if (draft === null) {
    const text = card[field];
    if (readOnly) return <div className={`text-${field}`}>{text || <span className="muted">No description.</span>}</div>;
    return <button type="button" className={`text-${field} editable`} onClick={start} aria-label={`Edit ${label.toLowerCase()}`}>{text || <span className="muted">{placeholder}</span>}</button>;
  }
  if (theirs) {
    return (
      <div className="conflict" role="alert">
        <strong>A teammate saved this card while you were typing</strong>
        <div><h4>Their {label.toLowerCase()}</h4><p>{theirs[field] || 'Empty'}</p></div>
        <div><h4>Yours</h4><p>{draft || 'Empty'}</p></div>
        <div className="row"><button className="btn primary small" disabled={busy} onClick={() => submit(theirs.textVersion)}>Keep mine</button><button className="btn small" onClick={stop}>Use theirs</button></div>
      </div>
    );
  }
  const Tag = multiline ? 'textarea' : 'input';
  return (
    <form className="edit-text" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Tag
        autoFocus value={draft} aria-label={label} rows={multiline ? 6 : undefined} maxLength={multiline ? 10000 : 200} required={!multiline}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); stop(); }
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); submit(); }
        }}
      />
      <div className="row"><button className="btn primary small" disabled={busy}>Save</button><button type="button" className="btn small quiet" onClick={stop}>Cancel</button></div>
    </form>
  );
}

function Checklist({ card, path, act, editable }) {
  const [text, setText] = useState('');
  const done = card.checklist.filter((s) => s.done).length;
  if (!editable && !card.checklist.length) return null;
  return (
    <section>
      <h3>Checklist {card.checklist.length > 0 && <span className="muted">{done} of {card.checklist.length}</span>}</h3>
      {card.checklist.length > 0 && <div className="meter"><i style={{ width: `${(done / card.checklist.length) * 100}%` }} /></div>}
      <ul className="steps">
        {card.checklist.map((s) => (
          <li key={s._id}>
            <label className="check"><input type="checkbox" checked={s.done} disabled={!editable} onChange={(e) => act(() => api.patch(`${path}/checklist/${s._id}`, { done: e.target.checked }))} /><span>{s.text}</span></label>
            {editable && <button className="icon-btn small" aria-label={`Delete step ${s.text}`} onClick={() => act(() => api.del(`${path}/checklist/${s._id}`))}><Trash2 size={15} /></button>}
          </li>
        ))}
      </ul>
      {editable && (
        <form className="row" onSubmit={async (e) => { e.preventDefault(); if (text.trim() && (await act(() => api.post(`${path}/checklist`, { text })))) setText(''); }}>
          <input value={text} maxLength={200} onChange={(e) => setText(e.target.value)} placeholder="Add a step" aria-label="New step" /><button className="btn small">Add step</button>
        </form>
      )}
    </section>
  );
}

function Comments({ card, board, path }) {
  const { socket, user } = useSession();
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState({});
  const box = useRef(null);
  const lastTyping = useRef(0);

  useEffect(() => {
    if (!socket) return;
    let live = true;
    const load = () => api.get(`${path}/comments`).then((all) => live && setItems(all), (e) => live && toast(e));
    const add = (c) => c.card === card._id && setItems((all) => all && [...all.filter((x) => x._id !== c._id), c]);
    const remove = (c) => setItems((all) => all?.filter((x) => x._id !== c._id));
    const type = (e) => e.cardId === card._id && setTyping((all) => ({ ...all, [e.user._id]: { ...e.user, until: Date.now() + 2500 } }));
    const timer = setInterval(() => setTyping((all) => {
      const keep = Object.entries(all).filter(([, u]) => u.until > Date.now());
      return keep.length === Object.keys(all).length ? all : Object.fromEntries(keep);
    }), 800);
    const events = { connect: load, 'comment:added': add, 'comment:removed': remove, typing: type };
    for (const [n, f] of Object.entries(events)) socket.on(n, f);
    load();
    return () => { live = false; clearInterval(timer); for (const [n, f] of Object.entries(events)) socket.off(n, f); };
  }, [socket, path, card._id, toast]);

  const query = text.match(/@([\p{L} ]{0,30})$/u)?.[1].toLowerCase();
  const suggestions = query === undefined ? [] : board.members.filter((m) => m.user._id !== user._id && m.user.name.toLowerCase().startsWith(query)).slice(0, 5);
  const names = useMemo(() => board.members.map((m) => m.user.name).sort((a, b) => b.length - a.length), [board.members]);
  const withMentions = (value) => {
    const pattern = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    return value.split(new RegExp(`(@(?:${pattern}))`, 'gi')).map((part, i) => (i % 2 ? <b className="mention" key={i}>{part}</b> : part));
  };
  const send = async (e) => {
    e?.preventDefault();
    if (!text.trim()) return;
    try { await api.post(`${path}/comments`, { text }); setText(''); } catch (err) { toast(err); }
  };
  const others = Object.values(typing).filter((u) => u._id !== user._id);

  return (
    <section className="comments">
      <h3>Comments</h3>
      {items?.length === 0 && <p className="muted">No comments yet.</p>}
      <ul>
        {items?.map((c) => (
          <li key={c._id}>
            {c.author && <Avatar user={c.author} size={32} />}
            <div>
              <p className="comment-by"><strong>{c.author?.name ?? 'Former member'}</strong> <small>{ago(c.createdAt)}</small>
                {(c.author?._id === user._id || can(board.role, 'admin')) && can(board.role, 'member') && <button className="link-btn" onClick={() => api.del(`${path}/comments/${c._id}`).catch(toast)}>Delete</button>}
              </p>
              <p className="comment-text">{withMentions(c.text)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="typing" aria-live="polite">{others.length > 0 && `${others.map((u) => u.name.split(' ')[0]).join(' and ')} ${others.length > 1 ? 'are' : 'is'} typing…`}</p>
      {can(board.role, 'member') && (
        <form onSubmit={send}>
          {suggestions.length > 0 && (
            <div className="suggest">{suggestions.map((m) => (
              <button type="button" key={m.user._id} onClick={() => { setText(text.replace(/@[\p{L} ]{0,30}$/u, `@${m.user.name} `)); box.current.focus(); }}><Avatar user={m.user} size={24} />{m.user.name}</button>
            ))}</div>
          )}
          <textarea ref={box} rows={2} value={text} maxLength={3000} aria-label="Write a comment" placeholder="Write a comment. Type @ to mention someone."
            onChange={(e) => {
              setText(e.target.value);
              if (Date.now() - lastTyping.current > 1200) { lastTyping.current = Date.now(); socket?.emit('typing', card._id); }
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.ctrlKey || e.metaKey) && send(e)}
          />
          <button className="btn small primary" disabled={!text.trim()}>Comment</button>
        </form>
      )}
    </section>
  );
}

export default function CardModal({ card, board, presence, saveCard, removeCard, onClose }) {
  const { socket, user } = useSession();
  const toast = useToast();
  const path = `/boards/${board._id}/cards/${card._id}`;
  const editable = can(board.role, 'member');

  useEffect(() => {
    if (!socket) return;
    const say = () => socket.emit('card:view', card._id);
    say();
    // After a reconnect the board is joined again first, so announce this card a moment later.
    const again = () => setTimeout(say, 500);
    socket.on('connect', again);
    return () => { socket.off('connect', again); socket.emit('card:view', null); };
  }, [socket, card._id]);

  const act = async (run) => {
    try { saveCard(await run()); return true; } catch (err) { toast(err); return false; }
  };
  /** Returns null when saved, the other person's card on a conflict, and false for any other failure. */
  const saveText = async (changes) => {
    try { saveCard(await api.patch(path, changes)); return null; } catch (err) {
      if (err.status === 409 && err.data?.card) { saveCard(err.data.card); return err.data.card; }
      toast(err);
      return false;
    }
  };
  const patch = (changes) => act(() => api.patch(path, changes));
  const toggle = (key, id) => patch({ [key]: card[key].includes(id) ? card[key].filter((x) => x !== id) : [...card[key], id] });
  const remove = async () => {
    try {
      await api.del(path);
      removeCard(card._id);
      onClose();
      toast('Card deleted', { label: 'Undo', run: () => api.post(`${path}/restore`).then(saveCard, toast) });
    } catch (err) { toast(err); }
  };
  const here = [...new Map(presence.filter((p) => p.cardId === card._id && p.user._id !== user._id).map((p) => [p.user._id, p.user])).values()];

  return (
    <Modal className="card-modal" onClose={onClose} title={board.lists.find((l) => l._id === card.list)?.title ?? 'Card'}>
      {here.length > 0 && <p className="here">{here.map((u) => <Avatar key={u._id} user={u} size={26} />)} {here.map((u) => u.name.split(' ')[0]).join(', ')} {here.length > 1 ? 'have' : 'has'} this card open</p>}
      <div className="card-cols">
        <div className="card-main">
          <EditableText card={card} field="title" readOnly={!editable} save={saveText} />
          <EditableText card={card} field="description" readOnly={!editable} save={saveText} multiline placeholder="Add a description" />
          <Checklist card={card} path={path} act={act} editable={editable} />
          <Comments card={card} board={board} path={path} />
        </div>
        <aside className="card-side">
          <div className="field">List
            <select aria-label="List" value={card.list} disabled={!editable} onChange={(e) => act(() => api.post(`${path}/move`, { list: e.target.value, index: 9999 }))}>
              {board.lists.map((l) => <option key={l._id} value={l._id}>{l.title}</option>)}
            </select>
          </div>
          <label className="field">Priority
            <select value={card.priority} disabled={!editable} onChange={(e) => patch({ priority: e.target.value })}>
              {Object.entries(PRIORITIES).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
            </select>
          </label>
          <label className="field">Due date
            <input type="date" disabled={!editable} value={card.dueDate ? dayKey(card.dueDate) : ''} onChange={(e) => patch({ dueDate: fromDateInput(e.target.value) })} />
          </label>
          <div>
            <p className="field-label">Assigned to</p>
            <div className="pick-list">{board.members.map((m) => (
              <button key={m.user._id} aria-pressed={card.assignees.includes(m.user._id)} disabled={!editable} onClick={() => toggle('assignees', m.user._id)}><Avatar user={m.user} size={24} />{m.user.name}</button>
            ))}</div>
          </div>
          {board.labels.length > 0 && <div>
            <p className="field-label">Labels</p>
            <div className="pick-labels">{board.labels.map((l) => (
              <button key={l._id} className={`label c-${l.color}`} aria-pressed={card.labels.includes(l._id)} disabled={!editable} onClick={() => toggle('labels', l._id)}>{l.name}</button>
            ))}</div>
          </div>}
          {editable && <button className="btn small danger" onClick={remove}><Trash2 size={15} /> Delete card</button>}
        </aside>
      </div>
    </Modal>
  );
}
