import jwt from 'jsonwebtoken';
import * as cookie from 'cookie';
import { config } from '../config.js';

const NAME = 'cb_session';
const MAX_AGE = 7 * 24 * 60 * 60;
const options = { httpOnly: true, sameSite: 'lax', secure: config.cookieSecure, path: '/' };
const parse = cookie.parseCookie ?? cookie.parse;

export function startSession(res, userId) {
  const token = jwt.sign({}, config.jwtSecret, { subject: String(userId), expiresIn: MAX_AGE });
  res.cookie(NAME, token, { ...options, maxAge: MAX_AGE * 1000 });
}

export const endSession = (res) => res.clearCookie(NAME, options);

export function userIdFromCookies(header) {
  try {
    return jwt.verify(parse(header ?? '')[NAME], config.jwtSecret, { algorithms: ['HS256'] }).sub;
  } catch {
    return null;
  }
}
