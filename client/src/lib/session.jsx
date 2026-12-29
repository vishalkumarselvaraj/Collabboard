import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './api.js';

const Session = createContext(null);
export const useSession = () => useContext(Session);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined while checking, null when logged out
  const [socket, setSocket] = useState(null);
  const userId = user?._id;

  useEffect(() => {
    api.get('/auth/me').then(setUser, () => setUser(null));
  }, []);

  useEffect(() => {
    if (!userId) return;
    const s = io({ autoConnect: false });
    s.connect();
    setSocket(s);
    return () => {
      s.close();
      setSocket(null);
    };
  }, [userId]);

  const logout = useCallback(async () => {
    await api.post('/auth/logout');
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, setUser, socket, logout }), [user, socket, logout]);
  return <Session.Provider value={value}>{children}</Session.Provider>;
}
