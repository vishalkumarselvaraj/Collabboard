import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, RefreshCw, Trash2 } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { ago, can, COLORS, COVERS, ROLES } from '../lib/util.js';
import { Avatar, Modal, Swatches } from './ui.jsx';

export function PeopleModal({ board, act, setBoard, onClose }) {
  const { user } = useSession();
  const toast = useToast();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const manage = can(board.role, 'admin');
  const isOwner = board.role === 'owner';
  const link = `${location.origin}/join/${board.inviteCode}`;
  const path = `/boards/${board._id}`;
  const copy = () => navigator.clipboard.writeText(link).then(() => toast('Invite link copied'), () => toast('Copying is blocked here. Select the link and copy it.'));
  const renew = () => api.post(`${path}/invite`).then((r) => { setBoard((b) => ({ ...b, ...r })); toast('New link ready. The old one no longer works.'); }, toast);
  return (
    <Modal title="People on this board" onClose={onClose}>
      {manage && (
        <>
          <form className="invite" onSubmit={async (e) => { e.preventDefault(); if (await act(() => api.post(`${path}/members`, { email, role }), 'Added to the board')) setEmail(''); }}>
            <label className="field">Add someone by email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
            <label className="field">Role<select value={role} onChange={(e) => setRole(e.target.value)}>{isOwner && <option value="admin">Admin</option>}<option value="member">Member</option><option value="viewer">Viewer</option></select></label>
            <button className="btn primary">Add</button>
          </form>
          <div className="field">Or share this link. Anyone with it can join as a member.
            <span className="row"><input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
              <button className="btn small" onClick={copy}><Copy size={15} /> Copy</button>
              <button className="icon-btn" onClick={renew} aria-label="Make a new link" title="Make a new link"><RefreshCw size={17} /></button></span>
          </div>
        </>
      )}
      <ul className="people">
        {board.members.map((m) => {
          const self = m.user._id === user._id;
          const editable = !self && m.role !== 'owner' && (isOwner || (manage && m.role !== 'admin'));
          return (
            <li key={m.user._id}>
              <Avatar user={m.user} size={36} />
              <span>{m.user.name}{self && ' (you)'}<small>{m.user.email}</small></span>
              {editable ? (
                <select value={m.role} aria-label={`Role for ${m.user.name}`} onChange={(e) => act(() => api.patch(`${path}/members/${m.user._id}`, { role: e.target.value }))}>
                  {isOwner && <option value="admin">Admin</option>}<option value="member">Member</option><option value="viewer">Viewer</option>
                </select>
              ) : <span className="muted">{ROLES[m.role]}</span>}
              {(editable || (self && m.role !== 'owner')) && <button className="btn small danger" onClick={() => api.del(`${path}/members/${m.user._id}`).catch(toast)}>{self ? 'Leave' : 'Remove'}</button>}
            </li>
          );
        })}
      </ul>
    </Modal>
  );
}

export function SettingsModal({ board, act, onClose }) {
  const [cover, setCover] = useState(board.cover);
  const [color, setColor] = useState('sky');
  const [confirm, setConfirm] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  const path = `/boards/${board._id}`;
  return (
    <Modal title="Board settings" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.currentTarget)); if (await act(() => api.patch(path, { ...f, cover }), 'Settings saved')) onClose(); }}>
        <label className="field">Board name<input name="name" defaultValue={board.name} required maxLength={80} /></label>
        <label className="field">What is it for?<input name="description" defaultValue={board.description} maxLength={300} /></label>
        <div><p className="field-label">Colour</p><Swatches name="Board colour" colors={COVERS} value={cover} onChange={setCover} /></div>
        <button className="btn primary">Save settings</button>
      </form>
      <hr />
      <h3>Labels</h3>
      <ul className="label-list">{board.labels.map((l) => (
        <li key={l._id}><span className={`label c-${l.color}`}>{l.name}</span><button className="icon-btn small" aria-label={`Delete label ${l.name}`} onClick={() => act(() => api.del(`${path}/labels/${l._id}`))}><Trash2 size={15} /></button></li>
      ))}</ul>
      <form className="stack tight" onSubmit={async (e) => { e.preventDefault(); const form = e.currentTarget; if (await act(() => api.post(`${path}/labels`, { name: new FormData(form).get('name'), color }))) form.reset(); }}>
        <span className="row"><input name="name" required maxLength={24} placeholder="New label" aria-label="New label" /><button className="btn small">Add label</button></span>
        <Swatches name="Label colour" colors={COLORS} value={color} onChange={setColor} />
      </form>
      {board.role === 'owner' && (
        <>
          <hr />
          <h3>Delete this board</h3>
          <form className="stack tight" onSubmit={(e) => { e.preventDefault(); api.del(path).then(() => navigate('/boards'), toast); }}>
            <label className="field">This removes every card and comment for everyone and can't be undone. Type the board name to confirm.<input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></label>
            <button className="btn danger" disabled={confirm !== board.name}>Delete board</button>
          </form>
        </>
      )}
    </Modal>
  );
}

export function ActivityModal({ board, onClose }) {
  const { socket } = useSession();
  const toast = useToast();
  const [items, setItems] = useState(null);
  useEffect(() => {
    api.get(`/boards/${board._id}/activity`).then(setItems, toast);
    const add = (a) => setItems((all) => all && [a, ...all.filter((x) => x._id !== a._id)]);
    socket?.on('activity', add);
    return () => socket?.off('activity', add);
  }, [board._id, socket, toast]);
  return (
    <Modal title="Activity" onClose={onClose}>
      <ul className="activity">{items?.map((a) => (
        <li key={a._id}>{a.actor && <Avatar user={a.actor} size={30} />}<span><strong>{a.actor?.name ?? 'Former member'}</strong> {a.text}<small>{ago(a.createdAt)}</small></span></li>
      ))}</ul>
    </Modal>
  );
}
