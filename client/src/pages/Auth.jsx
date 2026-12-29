import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { Logo } from '../components/ui.jsx';
import DemoButtons from '../components/DemoButtons.jsx';

export default function Auth({ mode }) {
  const { user, setUser } = useSession();
  const [params] = useSearchParams();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const joining = mode === 'register';
  const wanted = params.get('next') ?? '';
  const next = /^\/(boards|join)(\/|$)/.test(wanted) ? wanted : '/boards';
  if (user) return <Navigate to={next} replace />;

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      setUser(await api.post(`/auth/${mode}`, Object.fromEntries(new FormData(e.currentTarget))));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const query = params.size ? `?${params}` : '';
  return (
    <div className="auth">
      <main className="auth-main">
        <Link to="/"><Logo /></Link>
        <h1>{joining ? 'Create your account' : 'Log in'}</h1>
        <form onSubmit={submit}>
          {joining && <label className="field">Your name<input name="name" autoComplete="name" required minLength={2} maxLength={60} /></label>}
          <label className="field">Email<input name="email" type="email" autoComplete="email" required /></label>
          <label className="field">Password
            <input name="password" type="password" autoComplete={joining ? 'new-password' : 'current-password'} required minLength={joining ? 8 : 1} />
            {joining && <small>At least 8 characters</small>}
          </label>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="btn primary large" disabled={busy}>{joining ? 'Create account' : 'Log in'}</button>
        </form>
        <p>{joining ? 'Already have an account?' : 'New here?'} <Link to={(joining ? '/login' : '/register') + query}>{joining ? 'Log in' : 'Create an account'}</Link></p>
      </main>
      <aside className="auth-side">
        <h2>Just looking around?</h2>
        <p>Open the sample board as someone on the demo team. Each person has a different role.</p>
        <DemoButtons />
      </aside>
    </div>
  );
}
