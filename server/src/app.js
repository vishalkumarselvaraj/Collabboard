import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import mongoose from 'mongoose';
import { config } from './config.js';
import { auth } from './routes/auth.js';
import { boards, invites } from './routes/boards.js';
import { cards } from './routes/cards.js';
import { me } from './routes/me.js';
import { checkId } from './lib/http.js';

const clientDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'client', 'dist');

export function createApp() {
  const app = express();
  if (config.production) app.set('trust proxy', 1);
  app.use(helmet({ contentSecurityPolicy: { directives: { 'upgrade-insecure-requests': null } } }));
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    const ok = mongoose.connection.readyState === 1;
    res.status(ok ? 200 : 503).json({ ok });
  });
  app.param('boardId', checkId);
  app.use('/api/auth', auth);
  app.use('/api/boards/:boardId/cards', cards);
  app.use('/api/boards', boards);
  app.use('/api/invites', invites);
  app.use('/api/me', me);
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found.' }));

  // After `npm run build`, this one server also serves the website.
  if (fs.existsSync(clientDir)) {
    app.use(express.static(clientDir));
    app.get('/{*path}', (_req, res) => res.sendFile(path.join(clientDir, 'index.html')));
  }

  app.use((err, _req, res, _next) => {
    const status = err.status ?? (err.code === 11000 ? 409 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server. Try again.' : err.message, ...err.extra });
  });
  return app;
}
