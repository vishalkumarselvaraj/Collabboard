import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { useSession } from './session.jsx';

const newer = (a, b) => (!a || new Date(b.updatedAt) >= new Date(a.updatedAt) ? b : a);

/** Loads one board and keeps it in step with everyone else on it. */
export function useBoard(boardId, onClosed) {
  const { socket, user } = useSession();
  const [board, setBoard] = useState(null);
  const [cards, setCards] = useState({});
  const [presence, setPresence] = useState([]);
  const [online, setOnline] = useState(true);
  const [error, setError] = useState(null);

  // Replies and broadcasts can arrive in any order, so an older copy never replaces a newer one.
  const saveCard = useCallback((card) => setCards((all) => ({ ...all, [card._id]: newer(all[card._id], card) })), []);
  const removeCard = useCallback((id) => setCards(({ [id]: _gone, ...rest }) => rest), []);

  const load = useCallback(async () => {
    try {
      const data = await api.get(`/boards/${boardId}`);
      setBoard(data.board);
      setCards((all) => Object.fromEntries(data.cards.map((c) => [c._id, newer(all[c._id], c)])));
      setError(null);
    } catch (err) {
      if (err.status === 404) setError(err.message);
      else setBoard((b) => { if (!b) setError(err.message); return b; });
    }
  }, [boardId]);

  useEffect(() => {
    setBoard(null);
    setCards({});
  }, [boardId]);

  useEffect(() => {
    if (!socket) return;
    // Join first, then load. Anything that changes in between arrives as an event.
    const enter = () => {
      setOnline(true);
      socket.emit('board:join', boardId, load);
    };
    const mergeBoard = (shared) =>
      setBoard((old) => old && { ...old, ...shared, role: shared.members.find((m) => m.user._id === user._id)?.role ?? old.role });
    const handlers = {
      connect: enter,
      disconnect: () => { setOnline(false); setPresence([]); },
      'board:updated': mergeBoard,
      'board:closed': (e) => e.board === boardId && onClosed(e.reason),
      'card:saved': saveCard,
      'card:removed': (e) => removeCard(e._id),
      'cards:refresh': load,
      presence: setPresence,
    };
    for (const [name, fn] of Object.entries(handlers)) socket.on(name, fn);
    if (socket.connected) enter();
    return () => {
      for (const [name, fn] of Object.entries(handlers)) socket.off(name, fn);
      socket.emit('board:leave');
    };
  }, [socket, boardId, load, saveCard, removeCard, onClosed, user._id]);

  // An admin's invite code is not broadcast, so fetch the board again after a promotion.
  const role = board?.role;
  const missingCode = (role === 'admin' || role === 'owner') && !board.inviteCode;
  useEffect(() => { if (missingCode) load(); }, [missingCode, load]);

  return { board, setBoard, cards, saveCard, removeCard, presence, online, error, load };
}
