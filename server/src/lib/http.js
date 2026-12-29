import mongoose from 'mongoose';
import { Board, ROLES } from '../models.js';
import { userIdFromCookies } from './session.js';

export class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

/** Validates the body with zod. Unknown keys are dropped, so clients can't set hidden fields. */
export const body = (schema) => (req, _res, next) => {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) throw new HttpError(400, result.error.issues[0].message);
  req.body = result.data;
  next();
};

export function requireUser(req, _res, next) {
  req.userId = userIdFromCookies(req.headers.cookie);
  if (!req.userId) throw new HttpError(401, 'Log in to continue.');
  next();
}

/** Router.param handler: rejects malformed ids before they reach the database. */
export function checkId(_req, _res, next, value) {
  if (!mongoose.isValidObjectId(value)) throw new HttpError(404, 'Not found.');
  next();
}

export const roleOf = (board, userId) =>
  board.members.find((m) => String(m.user._id ?? m.user) === String(userId))?.role;

export const atLeast = (role, needed) => ROLES.indexOf(role) >= ROLES.indexOf(needed);

/** Loads req.board and checks the caller's role on it. Non-members get a 404, not a 403. */
export const requireRole = (needed) => async (req, _res, next) => {
  const board = await Board.findOne({ _id: req.params.boardId, 'members.user': req.userId });
  if (!board) throw new HttpError(404, 'This board does not exist, or you are not a member.');
  req.board = board;
  req.role = roleOf(board, req.userId);
  if (!atLeast(req.role, needed)) throw new HttpError(403, `Only ${needed}s and above can do this.`);
  next();
};
