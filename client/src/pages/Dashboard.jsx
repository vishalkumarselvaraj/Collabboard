import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Star } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { COVERS, dueInfo } from '../lib/util.js';
import { Avatar, Modal, Swatches } from '../components/ui.jsx';
import TopBar from '../components/TopBar.jsx';

const TEMPLATES = [
  ['blank', 'Simple', 'To do, In progress, Done'],
  ['sprint', 'Software sprint', 'Backlog to Done, with limits'],
  ['content', 'Content plan', 'Ideas to Published'],
  ['study', 'Study plan', 'To learn, Revising, Finished'],
];

function NewBoard({ onClose }) {
  const [cover, setCover] = useState('pine');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const submit = async (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    try {
      const board = await api.post('/boards', { ...form, cover });
      navigate(`/boards/${board._id}`);
    } catch (err) {
      toast(err);
      setBusy(false);
    }
  };
  return (
    <Modal title="Create a board" onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <label className="field">Board name<input name="name" required maxLength={80} autoFocus placeholder="Website redesign" /></label>
        <label className="field">What is it for? (optional)<input name="description" maxLength={300} /></label>
        <fieldset className="choices">
          <legend>Start with</legend>
          {TEMPLATES.map(([value, name, text], i) => (
            <label key={value}><input type="radio" name="template" value={value} defaultChecked={i === 0} /><span>{name}<small>{text}</small></span></label>
          ))}
        </fieldset>
        <div><p className="field-label">Colour</p><Swatches name="Board colour" colors={COVERS} value={cover} onChange={setCover} /></div>
        <button className="btn primary" disabled={busy}>Create board</button>
      </form>
    </Modal>
  );
}

function BoardTile({ board, onStar }) {
  return (
    <li className={`tile c-${board.cover}`}>
      <Link to={`/boards/${board._id}`}>
        <h3>{board.name}</h3>
        <p>{board.description}</p>
        <div className="tile-foot">
          <span className="stack-avatars">{board.members.slice(0, 4).map((m) => <Avatar key={m.user._id} user={m.user} size={28} />)}</span>
          <span>{board.total ? `${board.done} of ${board.total} done` : 'No cards yet'}</span>
        </div>
        <span className="tile-bar"><i style={{ width: `${board.total ? (board.done / board.total) * 100 : 0}%` }} /></span>
      </Link>
      <button className={`star${board.starred ? ' on' : ''}`} aria-pressed={board.starred} aria-label={`Star ${board.name}`} onClick={() => onStar(board)}><Star size={18} /></button>
    </li>
  );
}

export default function Dashboard() {
  const { user, socket } = useSession();
  const toast = useToast();
  const [boards, setBoards] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [creating, setCreating] = useState(false);

  const load = useCallback(() => {
    Promise.all([api.get('/boards'), api.get('/me/tasks')]).then(([b, t]) => { setBoards(b); setTasks(t); }, toast);
  }, [toast]);
  useEffect(load, [load]);
  useEffect(() => {
    socket?.on('notification', load);
    return () => socket?.off('notification', load);
  }, [socket, load]);

  const star = async (board) => {
    const starred = !board.starred;
    setBoards((all) => all.map((b) => (b._id === board._id ? { ...b, starred } : b)));
    try { await api.put(`/boards/${board._id}/star`, { starred }); } catch (err) { toast(err); load(); }
  };
  const sorted = boards && [...boards].sort((a, b) => b.starred - a.starred);

  return (
    <>
      <TopBar />
      <main className="dash">
        <div className="dash-head">
          <h1>Hello, {user.name.split(' ')[0]}</h1>
          <button className="btn primary" onClick={() => setCreating(true)}><Plus size={18} /> Create board</button>
        </div>
        <div className="dash-grid">
          <section aria-label="Boards">
            <h2>Your boards</h2>
            {boards === null && <p className="muted" role="status">Loading your boards…</p>}
            {boards?.length === 0 && (
              <div className="empty"><h3>Create your first board</h3><p>Pick a template, add a few cards, then invite your team with a link.</p><button className="btn primary" onClick={() => setCreating(true)}>Create board</button></div>
            )}
            <ul className="tiles">{sorted?.map((b) => <BoardTile key={b._id} board={b} onStar={star} />)}</ul>
          </section>
          <section className="tasks" aria-label="Your tasks">
            <h2>Assigned to you</h2>
            {boards && tasks.length === 0 && <p className="muted">Nothing is waiting on you.</p>}
            <ul>
              {tasks.map((t) => {
                const due = dueInfo(t);
                return (
                  <li key={t._id}><Link to={`/boards/${t.board._id}?card=${t._id}`}>
                    <i className={`dot c-${t.board.cover}`} />
                    <span>{t.title}<small>{t.board.name}</small></span>
                    {due && <span className={`due ${due.state}`}>{due.text}</span>}
                  </Link></li>
                );
              })}
            </ul>
          </section>
        </div>
      </main>
      {creating && <NewBoard onClose={() => setCreating(false)} />}
    </>
  );
}
