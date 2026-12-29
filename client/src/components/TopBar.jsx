import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, LogOut, Moon, Sun } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { currentTheme, toggleTheme } from '../lib/theme.js';
import { ago, COLORS } from '../lib/util.js';
import { Avatar, Logo, Menu, Swatches } from './ui.jsx';

export function ThemeButton() {
  const [theme, setTheme] = useState(currentTheme);
  const label = theme === 'dark' ? 'Use light theme' : 'Use dark theme';
  return (
    <button className="icon-btn" onClick={() => setTheme(toggleTheme())} aria-label={label} title={label}>
      {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
    </button>
  );
}

function Notifications() {
  const { socket } = useSession();
  const navigate = useNavigate();
  const [notes, setNotes] = useState([]);
  const unread = notes.filter((n) => !n.read).length;

  useEffect(() => {
    if (!socket) return;
    const load = () => api.get('/me/notifications').then(setNotes, () => {});
    const add = (n) => setNotes((all) => [n, ...all.filter((x) => x._id !== n._id)].slice(0, 30));
    load();
    socket.on('connect', load);
    socket.on('notification', add);
    return () => { socket.off('connect', load); socket.off('notification', add); };
  }, [socket]);

  const markRead = async () => {
    if (!unread) return;
    try {
      await api.post('/me/notifications/read');
      // Leave them highlighted for a moment so people can see which ones are new.
      setTimeout(() => setNotes((all) => all.map((n) => ({ ...n, read: true }))), 2500);
    } catch { /* they stay unread and can be opened again */ }
  };

  return (
    <Menu
      label={unread ? `Notifications, ${unread} new` : 'Notifications'}
      className="icon-btn"
      panelClass="notes"
      onOpen={markRead}
      trigger={<><Bell size={19} />{unread > 0 && <span className="badge">{unread}</span>}</>}
    >
      <h3>Notifications</h3>
      {notes.length === 0 && <p className="muted">You'll hear here when someone assigns or mentions you.</p>}
      {notes.map((n) => (
        <button key={n._id} data-close className={`note${n.read ? '' : ' is-new'}`} onClick={() => navigate(`/boards/${n.board}${n.card ? `?card=${n.card}` : ''}`)}>
          {n.actor && <Avatar user={n.actor} />}
          <span><strong>{n.actor?.name ?? 'Someone'}</strong> {n.text}<small>{ago(n.createdAt)}</small></span>
        </button>
      ))}
    </Menu>
  );
}

function Account() {
  const { user, setUser, logout } = useSession();
  const toast = useToast();
  const [name, setName] = useState(user.name);
  const save = async (changes) => {
    try { setUser(await api.patch('/auth/me', changes)); toast('Profile saved'); } catch (err) { toast(err); }
  };
  return (
    <Menu label="Your account" className="avatar-btn" trigger={<Avatar user={user} size={34} />} panelClass="account">
      <form onSubmit={(e) => { e.preventDefault(); save({ name }); }}>
        <label className="field">Your name
          <span className="row"><input value={name} onChange={(e) => setName(e.target.value)} minLength={2} maxLength={60} required />
            <button className="btn small" disabled={name.trim() === user.name}>Save</button></span>
        </label>
      </form>
      <p className="field-label">Your colour on every board</p>
      <Swatches name="Your colour" colors={COLORS} value={user.color} onChange={(color) => save({ color })} />
      <hr />
      <button className="menu-item" onClick={() => logout().catch(toast)}><LogOut size={16} /> Log out</button>
    </Menu>
  );
}

export default function TopBar() {
  return (
    <header className="topbar">
      <Link to="/boards" aria-label="All boards"><Logo /></Link>
      <div className="row"><ThemeButton /><Notifications /><Account /></div>
    </header>
  );
}
