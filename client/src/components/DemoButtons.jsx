import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useToast } from '../lib/toast.jsx';
import { Avatar } from './ui.jsx';

const DEMO = [
  { as: 'owner', role: 'owner', user: { name: 'Meera Iyer', color: 'marigold' } },
  { as: 'admin', role: 'admin', user: { name: 'Arjun Rao', color: 'sky' } },
  { as: 'member', role: 'member', user: { name: 'Sara Khan', color: 'rose' } },
  { as: 'viewer', role: 'viewer', user: { name: 'Dev Patel', color: 'leaf' } },
];

export default function DemoButtons() {
  const { setUser } = useSession();
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();
  const toast = useToast();
  const enter = async (as) => {
    setBusy(true);
    try {
      setUser(await api.post('/auth/demo', { as }));
      navigate('/boards');
    } catch (err) {
      toast(err);
      setBusy(false);
    }
  };
  return (
    <div className="demo-buttons">
      {DEMO.map((d) => (
        <button key={d.as} className="demo-btn" disabled={busy} onClick={() => enter(d.as)}>
          <Avatar user={d.user} size={34} />
          <span>{d.user.name}<small>{d.role}</small></span>
        </button>
      ))}
    </div>
  );
}
