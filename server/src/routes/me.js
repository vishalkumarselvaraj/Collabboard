import { Router } from 'express';
import { Board, Card, Notification } from '../models.js';
import { requireUser } from '../lib/http.js';

export const me = Router();
me.use(requireUser);

me.get('/tasks', async (req, res) => {
  const mine = await Board.find({ 'members.user': req.userId }).select('name cover');
  const cards = await Card.find({ board: { $in: mine.map((b) => b._id) }, assignees: req.userId, archived: false, completedAt: null }).limit(100);
  const byId = new Map(mine.map((b) => [String(b._id), b]));
  const due = (c) => (c.dueDate ? c.dueDate.getTime() : Infinity);
  cards.sort((a, b) => (due(a) === due(b) ? 0 : due(a) - due(b)));
  res.json(cards.map((c) => ({ ...c.toObject(), board: byId.get(String(c.board)) })));
});

me.get('/notifications', async (req, res) => {
  res.json(await Notification.find({ user: req.userId }).sort({ createdAt: -1 }).limit(30).populate('actor', 'name color'));
});

me.post('/notifications/read', async (req, res) => {
  await Notification.updateMany({ user: req.userId, read: false }, { read: true });
  res.status(204).end();
});
