import { Activity, Notification } from '../models.js';

let io = null;
export const setIo = (value) => (io = value);

export const toBoard = (boardId, event, data) => io?.to(`board:${boardId}`).emit(event, data);
export const toUser = (userId, event, data) => io?.to(`user:${userId}`).emit(event, data);
export const leaveBoard = (userId, boardId) => io?.in(`user:${userId}`).socketsLeave(`board:${boardId}`);

const PERSON = 'name color';

export async function logActivity(boardId, actorId, text, cardId = null) {
  const entry = await Activity.create({ board: boardId, actor: actorId, text, card: cardId });
  await entry.populate('actor', PERSON);
  toBoard(boardId, 'activity', entry);
}

export async function notify(userIds, { actor, board, card, text }) {
  const targets = [...new Set(userIds.map(String))].filter((id) => id !== String(actor));
  for (const user of targets) {
    const note = await Notification.create({ user, actor, board, card, text });
    await note.populate('actor', PERSON);
    toUser(user, 'notification', note);
  }
}
