import { lazy, StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import '@fontsource-variable/gabarito';
import '@fontsource-variable/instrument-sans';
import './styles.css';
import { applyTheme } from './lib/theme.js';
import { SessionProvider, useSession } from './lib/session.jsx';
import { ToastProvider } from './lib/toast.jsx';
import Landing from './pages/Landing.jsx';
import Auth from './pages/Auth.jsx';

const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const Board = lazy(() => import('./pages/Board.jsx'));
const Join = lazy(() => import('./pages/Join.jsx'));

applyTheme();

function Private({ children }) {
  const { user } = useSession();
  const { pathname } = useLocation();
  if (user === undefined) return <div className="loading" role="status">Loading…</div>;
  return user ? children : <Navigate to={`/login?next=${encodeURIComponent(pathname)}`} replace />;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <SessionProvider>
          <Suspense fallback={<div className="loading" role="status">Loading…</div>}>
            <Routes>
              <Route path="/" element={<Landing />} />
              <Route path="/login" element={<Auth mode="login" key="login" />} />
              <Route path="/register" element={<Auth mode="register" key="register" />} />
              <Route path="/boards" element={<Private><Dashboard /></Private>} />
              <Route path="/boards/:boardId" element={<Private><Board /></Private>} />
              <Route path="/join/:code" element={<Private><Join /></Private>} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </SessionProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
