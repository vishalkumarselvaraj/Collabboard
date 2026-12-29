import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Card, Comment, PRIORITIES, User } from '../models.js';
import { atLeast, body, checkId, HttpError, requireRole, requireUser, roleOf } from '../lib/http.js';
import { logActivity, notify, toBoard } from '../lib/events.js';

export const cards = Router({ mergeParams: true });
cards.use(requireUser);
for (const p of ['cardId', 'itemId', 'commentId']) cards.param(p, checkId);

const STEP = 1024;
const MIN_GAP = 1e-4;
const id = z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid id.');
const title = z.string().trim().min(1, 'Give the card a title.').max(200);
const findList = (board, listId) => {
  const list = board.lists.id(listId);
  if (!list) throw new HttpError(404, 'That list no longer exists.');
  return list;
};
const send = (card) => toBoard(card.board, 'card:saved', card);
const scope = (req) => ({ _id: req.params.cardId, board: req.board._id, archived: false });
const gone = () => new HttpError(404, 'That card no longer exists.');

/** Position between two neighbours. Lists are renumbered when a gap gets too small to split. */
async function positionAt(boardId, listId, index, movingId = null) {
  const siblings = await Card.find({ board: boardId, list: listId, archived: false, _id: { $ne: movingId } })
    .sort({ position: 1, _id: 1 })
    .select('position');
  const at = Math.min(Math.max(index, 0), siblings.length);
  const before = siblings[at - 1]?.position;
  const after = siblings[at]?.position;
  if (before === undefined && after === undefined) return { position: STEP };
  if (before === undefined) return { position: after - STEP };
  if (after === undefined) return { position: before + STEP };
  if (after - before > MIN_GAP) return { position: (before + after) / 2 };
  await Promise.all(siblings.map((c, i) => Card.updateOne({ _id: c._id }, { position: (i + (i >= at ? 2 : 1)) * STEP })));
  return { position: (at + 1) * STEP, renumbered: true };
}

cards.post('/', requireRole('member'), body(z.object({ list: id, title })), async (req, res) => {
  const list = findList(req.board, req.body.list);
  const { position } = await positionAt(req.board._id, list._id, Infinity);
  const card = await Card.create({
    board: req.board._id,
    list: list._id,
    title: req.body.title,
    position,
    createdBy: req.userId,
    completedAt: list.isDone ? new Date() : null,
  });
  send(card);
  await logActivity(req.board._id, req.userId, `added ${card.title} to ${list.title}`, card._id);
  res.status(201).json(card);
});

cards.patch(
  '/:cardId',
  requireRole('member'),
  body(
    z
      .object({
        title,
        description: z.string().max(10000),
        textVersion: z.number().int(),
        priority: z.enum(PRIORITIES),
        dueDate: z.iso.datetime().nullable(),
        labels: z.array(id).max(20),
        assignees: z.array(id).max(50),
      })
      .partial(),
  ),
  async (req, res) => {
    const { textVersion, ...changes } = req.body;
    const editsText = changes.title !== undefined || changes.description !== undefined;
    if (editsText && textVersion === undefined) throw new HttpError(400, 'textVersion is required when changing text.');
    if (changes.assignees?.some((a) => !roleOf(req.board, a))) throw new HttpError(400, 'Only board members can be assigned.');
    if (changes.labels?.some((l) => !req.board.labels.id(l))) throw new HttpError(400, 'That label no longer exists.');

    // Atomic check: the write only happens if nobody changed the text since this person loaded it.
    const before = await Card.findOneAndUpdate(
      { ...scope(req), ...(editsText && { textVersion }) },
      { $set: changes, ...(editsText && { $inc: { textVersion: 1 } }) },
    );
    const card = await Card.findOne(scope(req));
    if (!card) throw gone();
    if (!before) throw new HttpError(409, 'Someone else changed this card while you were editing.', { card });

    send(card);
    if (changes.assignees) {
      const added = changes.assignees.filter((a) => !before.assignees.some((b) => String(b) === a));
      await notify(added, { actor: req.userId, board: req.board._id, card: card._id, text: `assigned you to ${card.title}` });
    }
    if (editsText) await logActivity(req.board._id, req.userId, `edited ${card.title}`, card._id);
    res.json(card);
  },
);

cards.post(
  '/:cardId/move',
  requireRole('member'),
  body(z.object({ list: id, index: z.number().int().min(0) })),
  async (req, res) => {
    const list = findList(req.board, req.body.list);
    const current = await Card.findOne(scope(req));
    if (!current) throw gone();
    const { position, renumbered } = await positionAt(req.board._id, list._id, req.body.index, current._id);
    const completedAt = list.isDone ? (current.completedAt ?? new Date()) : null;
    const card = await Card.findOneAndUpdate(scope(req), { list: list._id, position, completedAt }, { returnDocument: 'after' });
    if (!card) throw gone();
    send(card);
    if (renumbered) toBoard(req.board._id, 'cards:refresh');
    if (String(current.list) !== String(list._id))
      await logActivity(req.board._id, req.userId, `moved ${card.title} to ${list.title}`, card._id);
    res.json(card);
  },
);

/** Deleting hides the card, and restoring brings it back, which is what the Undo button uses. */
cards.delete('/:cardId', requireRole('member'), async (req, res) => {
  const card = await Card.findOneAndUpdate(scope(req), { archived: true }, { returnDocument: 'after' });
  if (!card) throw gone();
  toBoard(req.board._id, 'card:removed', { _id: card._id });
  await logActivity(req.board._id, req.userId, `deleted ${card.title}`);
  res.status(204).end();
});

cards.post('/:cardId/restore', requireRole('member'), async (req, res) => {
  const found = await Card.findOne({ ...scope(req), archived: true });
  if (!found) throw gone();
  findList(req.board, found.list);
  found.archived = false;
  await found.save();
  send(found);
  await logActivity(req.board._id, req.userId, `restored ${found.title}`, found._id);
  res.json(found);
});

/* Checklist: each action is atomic, so people can tick different items at the same moment. */

const updateChecklist = async (req, res, filter, update) => {
  const card = await Card.findOneAndUpdate({ ...scope(req), ...filter }, update, { returnDocument: 'after' });
  if (!card) throw gone();
  send(card);
  res.json(card);
};

cards.post('/:cardId/checklist', requireRole('member'), body(z.object({ text: z.string().trim().min(1, 'Write the step first.').max(200) })), (req, res) =>
  updateChecklist(req, res, {}, { $push: { checklist: { text: req.body.text } } }),
);
cards.patch('/:cardId/checklist/:itemId', requireRole('member'), body(z.object({ done: z.boolean() })), async (req, res) => {
  const { itemId } = req.params;
  const card = await Card.findOne(scope(req)).select('checklist');
  const index = card?.checklist.findIndex((s) => String(s._id) === itemId) ?? -1;
  if (index < 0) throw new HttpError(404, 'That step no longer exists.');
  const at = `checklist.${index}`;
  await updateChecklist(req, res, { [`${at}._id`]: itemId }, { $set: { [`${at}.done`]: req.body.done } });
});
cards.delete('/:cardId/checklist/:itemId', requireRole('member'), (req, res) =>
  updateChecklist(req, res, {}, { $pull: { checklist: { _id: req.params.itemId } } }),
);

/* Comments */

cards.get('/:cardId/comments', requireRole('viewer'), async (req, res) => {
  res.json(await Comment.find({ board: req.board._id, card: req.params.cardId }).sort({ createdAt: 1 }).populate('author', 'name color'));
});

cards.post('/:cardId/comments', requireRole('member'), body(z.object({ text: z.string().trim().min(1, 'Write a comment first.').max(3000) })), async (req, res) => {
  const card = await Card.findOneAndUpdate(scope(req), { $inc: { commentCount: 1 } }, { returnDocument: 'after' });
  if (!card) throw gone();
  const comment = await Comment.create({ board: req.board._id, card: card._id, author: req.userId, text: req.body.text });
  await comment.populate('author', 'name color');
  toBoard(req.board._id, 'comment:added', comment);
  send(card);

  const people = await User.find({ _id: { $in: req.board.members.map((m) => m.user) } }).select('name');
  const mentioned = people.filter((p) => req.body.text.toLowerCase().includes(`@${p.name.toLowerCase()}`)).map((p) => String(p._id));
  const target = { actor: req.userId, board: req.board._id, card: card._id };
  await notify(mentioned, { ...target, text: `mentioned you on ${card.title}` });
  await notify(card.assignees.filter((a) => !mentioned.includes(String(a))), { ...target, text: `commented on ${card.title}` });
  res.status(201).json(comment);
});

cards.delete('/:cardId/comments/:commentId', requireRole('member'), async (req, res) => {
  const filter = { _id: req.params.commentId, card: req.params.cardId, board: req.board._id };
  if (!atLeast(req.role, 'admin')) filter.author = req.userId;
  const comment = await Comment.findOneAndDelete(filter);
  if (!comment) throw new HttpError(404, 'You can only delete your own comments.');
  const card = await Card.findByIdAndUpdate(comment.card, { $inc: { commentCount: -1 } }, { returnDocument: 'after' });
  toBoard(req.board._id, 'comment:removed', { _id: comment._id, card: comment.card });
  if (card && !card.archived) send(card);
  res.status(204).end();
});
