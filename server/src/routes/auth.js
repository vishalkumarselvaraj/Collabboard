import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { User, COLORS } from '../models.js';
import { config } from '../config.js';
import { body, HttpError, requireUser } from '../lib/http.js';
import { endSession, startSession, userIdFromCookies } from '../lib/session.js';

export const auth = Router();

const limiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 40,
  skip: () => !config.rateLimit,
  message: { error: 'Too many attempts. Try again in 15 minutes.' },
});

const email = z.email('Enter a valid email address.').max(200).transform((v) => v.toLowerCase());
const name = z.string().trim().min(2, 'Name needs at least 2 characters.').max(60);
const view = (u) => ({ _id: u._id, name: u.name, email: u.email, color: u.color, isDemo: Boolean(u.demoKey) });
// Compared against when the email is unknown, so both failures take equally long.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

auth.post(
  '/register',
  limiter,
  body(
    z.object({
      name,
      email,
      password: z
        .string()
        .min(8, 'Password needs at least 8 characters.')
        .refine((p) => Buffer.byteLength(p) <= 72, 'Password is too long.'),
    }),
  ),
  async (req, res) => {
    const { password, ...rest } = req.body;
    if (await User.exists({ email: rest.email })) throw new HttpError(409, 'That email already has an account. Log in instead.');
    const color = COLORS[(await User.countDocuments()) % COLORS.length];
    const user = await User.create({ ...rest, color, passwordHash: await bcrypt.hash(password, 10) });
    startSession(res, user._id);
    res.status(201).json(view(user));
  },
);

auth.post('/login', limiter, body(z.object({ email, password: z.string().max(200) })), async (req, res) => {
  const user = await User.findOne({ email: req.body.email }).select('+passwordHash');
  const ok = await bcrypt.compare(req.body.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  startSession(res, user._id);
  res.json(view(user));
});

auth.post('/demo', limiter, body(z.object({ as: z.enum(['owner', 'admin', 'member', 'viewer']) })), async (req, res) => {
  const user = config.demo && (await User.findOne({ demoKey: req.body.as }));
  if (!user) throw new HttpError(404, 'The demo is turned off on this server.');
  startSession(res, user._id);
  res.json(view(user));
});

auth.post('/logout', (_req, res) => {
  endSession(res);
  res.status(204).end();
});

/** Answers null when nobody is logged in, because the website asks this on every first load. */
auth.get('/me', async (req, res) => {
  const userId = userIdFromCookies(req.headers.cookie);
  const user = userId && (await User.findById(userId));
  res.json(user ? view(user) : null);
});

auth.patch('/me', requireUser, body(z.object({ name: name.optional(), color: z.enum(COLORS).optional() })), async (req, res) => {
  const user = await User.findByIdAndUpdate(req.userId, req.body, { returnDocument: 'after' });
  if (!user) throw new HttpError(401, 'Log in to continue.');
  res.json(view(user));
});
