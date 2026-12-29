import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useToast } from '../lib/toast.jsx';
import TopBar from '../components/TopBar.jsx';

export default function Join() {
  const { code } = useParams();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState('');
  const navigate = useNavigate();
  const toast = useToast();
  useEffect(() => { api.get(`/invites/${encodeURIComponent(code)}`).then(setInvite, (e) => setError(e.message)); }, [code]);
  if (invite?.joined) return <Navigate to={`/boards/${invite._id}`} replace />;
  const join = () => api.post(`/invites/${encodeURIComponent(code)}`).then((b) => navigate(`/boards/${b._id}`), toast);
  return (
    <>
      <TopBar />
      <main className="center-page">
        {error && <><h1>This link doesn't work</h1><p>{error}</p><Link className="btn primary" to="/boards">Go to your boards</Link></>}
        {invite && <><h1>Join {invite.name}</h1><p>{invite.people === 1 ? 'One person is' : `${invite.people} people are`} on this board. You'll join as a member.</p><button className="btn primary large" onClick={join}>Join board</button></>}
      </main>
    </>
  );
}
