import { Server } from 'socket.io';
import mongoose from 'mongoose';
import { Board, User } from './models.js';
import { setIo } from './lib/events.js';
import { userIdFromCookies } from './lib/session.js';

/**
 * Changes are made over HTTP, where roles are checked, and then broadcast from there.
 * Sockets only carry that broadcast plus short-lived presence: who is here, which card
 * they have open, where their pointer is, and whether they are typing.
 */
export function attachSockets(httpServer) {
  const io = new Server(httpServer, { maxHttpBufferSize: 10_000 });
  setIo(io);

  io.use(async (socket, next) => {
    const userId = userIdFromCookies(socket.handshake.headers.cookie);
    const user = userId && (await User.findById(userId).select('name color').lean());
    if (!user) return next(new Error('unauthorized'));
    socket.data.user = { _id: String(user._id), name: user.name, color: user.color };
    next();
  });

  async function sendPresence(boardId) {
    const sockets = await io.in(`board:${boardId}`).fetchSockets();
    io.to(`board:${boardId}`).emit(
      'presence',
      sockets.map((s) => ({ socketId: s.id, user: s.data.user, cardId: s.data.cardId ?? null })),
    );
  }

  io.on('connection', (socket) => {
    const { user } = socket.data;
    socket.join(`user:${user._id}`);
    const room = () => {
      const name = `board:${socket.data.boardId}`;
      return socket.data.boardId && socket.rooms.has(name) ? name : null;
    };

    async function leave() {
      const { boardId } = socket.data;
      if (!boardId) return;
      socket.data.boardId = socket.data.cardId = null;
      await socket.leave(`board:${boardId}`);
      await sendPresence(boardId);
    }

    socket.on('board:join', async (boardId, reply) => {
      const allowed = mongoose.isValidObjectId(boardId) && (await Board.exists({ _id: boardId, 'members.user': user._id }));
      if (typeof reply === 'function') reply({ ok: Boolean(allowed) });
      if (!allowed) return;
      if (socket.data.boardId !== String(boardId)) await leave();
      socket.data.boardId = String(boardId);
      await socket.join(`board:${boardId}`);
      await sendPresence(boardId);
    });

    socket.on('board:leave', leave);

    socket.on('card:view', async (cardId) => {
      if (!room()) return;
      socket.data.cardId = mongoose.isValidObjectId(cardId) ? String(cardId) : null;
      await sendPresence(socket.data.boardId);
    });

    socket.on('cursor', (point) => {
      const to = room();
      if (!to) return;
      const ok = point && Number.isFinite(point.x) && Number.isFinite(point.y);
      socket.to(to).volatile.emit('cursor', { socketId: socket.id, user, point: ok ? { x: point.x, y: point.y } : null });
    });

    socket.on('typing', (cardId) => {
      const to = room();
      if (to && mongoose.isValidObjectId(cardId)) socket.to(to).volatile.emit('typing', { user, cardId: String(cardId) });
    });

    socket.on('disconnect', () => {
      if (socket.data.boardId) sendPresence(socket.data.boardId).catch(() => {});
    });
  });
  return io;
}
