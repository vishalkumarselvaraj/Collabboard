import crypto from 'node:crypto';
import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Activity, Board, Card, COLORS, Comment, COVERS, Notification, User } from '../models.js';
import { atLeast, body, checkId, HttpError, requireRole, requireUser, roleOf } from '../lib/http.js';
import { leaveBoard, logActivity, notify, toBoard, toUser } from '../lib/events.js';
import { DEFAULT_LABELS, TEMPLATES } from '../lib/templates.js';
import { insightsFor } from '../lib/insights.js';

export const boards = Router();
boards.use(requireUser);
for (const p of ['boardId', 'userId', 'listId', 'labelId']) boards.param(p, checkId);

const PERSON = 'name color email';
const newCode = () => crypto.randomBytes(12).toString('base64url');
const boardFields = {
  name: z.string().trim().min(1, 'Give the board a name.').max(80),
  description: z.string().trim().max(300),
  cover: z.enum(COVERS),
};

/** What clients see. The invite code goes only to people who may invite others. */
function view(board, userId) {
  const { starredBy, inviteCode, ...rest } = board.toObject();
  const role = roleOf(board, userId);
  return {
    ...rest,
    role,
    starred: starredBy.some((id) => String(id) === String(userId)),
    ...(atLeast(role, 'admin') && { inviteCode }),
  };
}

/** Sends shared board fields to everyone; personal fields (role, star, code) stay out. */
async function broadcast(board) {
  await board.populate('members.user', PERSON);
  const { starredBy, inviteCode, ...shared } = board.toObject();
  toBoard(board._id, 'board:updated', shared);
}

boards.get('/', async (req, res) => {
  const list = await Board.find({ 'members.user': req.userId }).sort({ updatedAt: -1 }).populate('members.user', PERSON);
  const cards = await Card.find({ board: { $in: list.map((b) => b._id) }, archived: false }).select('board completedAt');
  res.json(
    list.map((b) => {
      const own = cards.filter((c) => String(c.board) === String(b._id));
      return { ...view(b, req.userId), total: own.length, done: own.filter((c) => c.completedAt).length };
    }),
  );
});

boards.post(
  '/',
  body(
    z.object({
      name: boardFields.name,
      description: boardFields.description.default(''),
      cover: boardFields.cover.default('pine'),
      template: z.enum(Object.keys(TEMPLATES)).default('blank'),
    }),
  ),
  async (req, res) => {
    const { template, ...rest } = req.body;
    const board = await Board.create({
      ...rest,
      lists: TEMPLATES[template],
      labels: DEFAULT_LABELS,
      inviteCode: newCode(),
      members: [{ user: req.userId, role: 'owner' }],
    });
    await logActivity(board._id, req.userId, 'created this board');
    res.status(201).json({ _id: board._id });
  },
);

boards.get('/:boardId', requireRole('viewer'), async (req, res) => {
  await req.board.populate('members.user', PERSON);
  const cards = await Card.find({ board: req.board._id, archived: false }).sort({ position: 1, _id: 1 });
  res.json({ board: view(req.board, req.userId), cards });
});

boards.patch('/:boardId', requireRole('admin'), body(z.object(boardFields).partial()), async (req, res) => {
  const board = await Board.findByIdAndUpdate(req.board._id, req.body, { returnDocument: 'after' });
  await broadcast(board);
  res.json(view(board, req.userId));
});

boards.delete('/:boardId', requireRole('owner'), async (req, res) => {
  const board = req.board._id;
  await Promise.all([Card, Comment, Activity, Notification].map((m) => m.deleteMany({ board })));
  await Board.deleteOne({ _id: board });
  toBoard(board, 'board:closed', { board, reason: 'This board was deleted.' });
  res.status(204).end();
});

boards.put('/:boardId/star', requireRole('viewer'), body(z.object({ starred: z.boolean() })), async (req, res) => {
  const op = req.body.starred ? '$addToSet' : '$pull';
  await Board.updateOne({ _id: req.board._id }, { [op]: { starredBy: req.userId } }, { timestamps: false });
  res.json(req.body);
});

boards.get('/:boardId/activity', requireRole('viewer'), async (req, res) => {
  res.json(await Activity.find({ board: req.board._id }).sort({ createdAt: -1 }).limit(60).populate('actor', 'name color'));
});

boards.get('/:boardId/insights', requireRole('viewer'), async (req, res) => {
  const cards = await Card.find({ board: req.board._id, archived: false });
  res.json(insightsFor(req.board, cards));
});

/* Members */

const assignable = z.enum(['admin', 'member', 'viewer']);

/** Admins manage members and viewers. Only the owner can touch admins. Nobody changes the owner. */
function checkCanManage(req, targetRole, newRole) {
  if (targetRole === 'owner') throw new HttpError(403, "The owner's role can't be changed.");
  if (req.role !== 'owner' && (targetRole === 'admin' || newRole === 'admin'))
    throw new HttpError(403, 'Only the owner can add or change admins.');
}

boards.post(
  '/:boardId/members',
  requireRole('admin'),
  body(z.object({ email: z.email('Enter a valid email address.').transform((v) => v.toLowerCase()), role: assignable })),
  async (req, res) => {
    checkCanManage(req, null, req.body.role);
    const user = await User.findOne({ email: req.body.email });
    if (!user) throw new HttpError(404, 'No account uses that email. Share the invite link instead.');
    const board = await Board.findOneAndUpdate(
      { _id: req.board._id, 'members.user': { $ne: user._id } },
      { $push: { members: { user: user._id, role: req.body.role } } },
      { returnDocument: 'after' },
    );
    if (!board) throw new HttpError(409, `${user.name} is already on this board.`);
    await broadcast(board);
    await logActivity(board._id, req.userId, `added ${user.name} as ${req.body.role}`);
    await notify([user._id], { actor: req.userId, board: board._id, text: `added you to ${board.name}` });
    res.status(201).json(view(board, req.userId));
  },
);

boards.patch('/:boardId/members/:userId', requireRole('admin'), body(z.object({ role: assignable })), async (req, res) => {
  const { userId } = req.params;
  const current = roleOf(req.board, userId);
  if (!current) throw new HttpError(404, 'That person is not on this board.');
  checkCanManage(req, current, req.body.role);
  // Only applies if this person still has the role that was checked above.
  const at = `members.${req.board.members.findIndex((m) => String(m.user) === String(userId))}`;
  const board = await Board.findOneAndUpdate(
    { _id: req.board._id, [`${at}.user`]: userId, [`${at}.role`]: current },
    { $set: { [`${at}.role`]: req.body.role } },
    { returnDocument: 'after' },
  );
  if (!board) throw new HttpError(409, 'That role just changed. Try again.');
  await broadcast(board);
  res.json(view(board, req.userId));
});

boards.delete('/:boardId/members/:userId', requireRole('viewer'), async (req, res) => {
  const { userId } = req.params;
  const target = roleOf(req.board, userId);
  if (!target) throw new HttpError(404, 'That person is not on this board.');
  const leaving = String(userId) === String(req.userId);
  if (leaving && target === 'owner') throw new HttpError(400, "The owner can't leave. Delete the board instead.");
  if (!leaving) {
    if (!atLeast(req.role, 'admin')) throw new HttpError(403, 'Only admins can remove people.');
    checkCanManage(req, target);
  }
  const board = await Board.findByIdAndUpdate(req.board._id, { $pull: { members: { user: userId } } }, { returnDocument: 'after' });
  await Card.updateMany({ board: board._id, assignees: userId }, { $pull: { assignees: userId } });
  toUser(userId, 'board:closed', { board: board._id, reason: leaving ? 'You left the board.' : 'You were removed from this board.' });
  leaveBoard(userId, board._id);
  await broadcast(board);
  toBoard(board._id, 'cards:refresh');
  await logActivity(board._id, req.userId, leaving ? 'left the board' : 'removed a member');
  res.status(204).end();
});

boards.post('/:boardId/invite', requireRole('admin'), async (req, res) => {
  const board = await Board.findByIdAndUpdate(req.board._id, { inviteCode: newCode() }, { returnDocument: 'after' });
  res.json({ inviteCode: board.inviteCode });
});

/* Lists */

const listFields = z.object({
  title: z.string().trim().min(1, 'Give the list a name.').max(60),
  wipLimit: z.number().int().min(0).max(99),
  isDone: z.boolean(),
});

boards.post('/:boardId/lists', requireRole('admin'), body(listFields.pick({ title: true })), async (req, res) => {
  if (req.board.lists.length >= 20) throw new HttpError(400, 'A board can have up to 20 lists.');
  const board = await Board.findByIdAndUpdate(req.board._id, { $push: { lists: { title: req.body.title } } }, { returnDocument: 'after' });
  await broadcast(board);
  await logActivity(board._id, req.userId, `added the list ${req.body.title}`);
  res.status(201).json(view(board, req.userId));
});

boards.put('/:boardId/lists/order', requireRole('admin'), body(z.object({ order: z.array(z.string()).max(20) })), async (req, res) => {
  const byId = new Map(req.board.lists.map((l) => [String(l._id), l]));
  const { order } = req.body;
  if (order.length !== byId.size || new Set(order).size !== order.length || order.some((id) => !byId.has(id)))
    throw new HttpError(409, 'The lists just changed. Try again.');
  req.board.lists = order.map((id) => byId.get(id));
  await req.board.save();
  await broadcast(req.board);
  res.json(view(req.board, req.userId));
});

boards.patch('/:boardId/lists/:listId', requireRole('admin'), body(listFields.partial()), async (req, res) => {
  const { listId } = req.params;
  const at = `lists.${req.board.lists.findIndex((l) => String(l._id) === listId)}`;
  const $set = Object.fromEntries(Object.entries(req.body).map(([k, v]) => [`${at}.${k}`, v]));
  // Matching the id at that place means a list that was moved or deleted meanwhile is never overwritten.
  const board = await Board.findOneAndUpdate({ _id: req.board._id, [`${at}._id`]: listId }, { $set }, { returnDocument: 'after' });
  if (!board) throw new HttpError(409, 'The lists just changed. Try again.');
  if (req.body.isDone !== undefined) {
    const scope = { board: board._id, list: listId };
    if (req.body.isDone) await Card.updateMany({ ...scope, completedAt: null }, { completedAt: new Date() });
    else await Card.updateMany(scope, { completedAt: null });
    toBoard(board._id, 'cards:refresh');
  }
  await broadcast(board);
  res.json(view(board, req.userId));
});

boards.delete('/:boardId/lists/:listId', requireRole('admin'), async (req, res) => {
  const { listId } = req.params;
  if (await Card.exists({ board: req.board._id, list: listId, archived: false }))
    throw new HttpError(409, 'Move or delete the cards in this list first.');
  const board = await Board.findByIdAndUpdate(req.board._id, { $pull: { lists: { _id: listId } } }, { returnDocument: 'after' });
  await broadcast(board);
  res.json(view(board, req.userId));
});

/* Labels */

boards.post(
  '/:boardId/labels',
  requireRole('admin'),
  body(z.object({ name: z.string().trim().min(1, 'Name the label.').max(24), color: z.enum(COLORS) })),
  async (req, res) => {
    if (req.board.labels.length >= 20) throw new HttpError(400, 'A board can have up to 20 labels.');
    const board = await Board.findByIdAndUpdate(req.board._id, { $push: { labels: req.body } }, { returnDocument: 'after' });
    await broadcast(board);
    res.status(201).json(view(board, req.userId));
  },
);

boards.delete('/:boardId/labels/:labelId', requireRole('admin'), async (req, res) => {
  const { labelId } = req.params;
  const board = await Board.findByIdAndUpdate(req.board._id, { $pull: { labels: { _id: labelId } } }, { returnDocument: 'after' });
  await Card.updateMany({ board: board._id, labels: labelId }, { $pull: { labels: new mongoose.Types.ObjectId(labelId) } });
  await broadcast(board);
  toBoard(board._id, 'cards:refresh');
  res.json(view(board, req.userId));
});

/* Invite links */

export const invites = Router();
invites.use(requireUser);

const byCode = async (code) => {
  const board = await Board.findOne({ inviteCode: String(code) });
  if (!board) throw new HttpError(404, 'This invite link is no longer valid. Ask for a new one.');
  return board;
};

invites.get('/:code', async (req, res) => {
  const board = await byCode(req.params.code);
  res.json({ _id: board._id, name: board.name, cover: board.cover, people: board.members.length, joined: Boolean(roleOf(board, req.userId)) });
});

invites.post('/:code', async (req, res) => {
  const { _id } = await byCode(req.params.code);
  const board = await Board.findOneAndUpdate(
    { _id, 'members.user': { $ne: req.userId } },
    { $push: { members: { user: req.userId, role: 'member' } } },
    { returnDocument: 'after' },
  );
  if (board) {
    await broadcast(board);
    await logActivity(_id, req.userId, 'joined with the invite link');
  }
  res.json({ _id });
});
