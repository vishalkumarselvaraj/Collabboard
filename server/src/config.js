import 'dotenv/config';

const production = process.env.NODE_ENV === 'production';

if (production && !process.env.MONGO_URI) throw new Error('Set MONGO_URI before running in production.');
if (production && !process.env.JWT_SECRET) throw new Error('Set JWT_SECRET before running in production.');

export const config = {
  production,
  port: Number(process.env.PORT) || 4000,
  mongoUri: process.env.MONGO_URI || '',
  // Only used on your own machine. Production refuses to start without a real secret.
  jwtSecret: process.env.JWT_SECRET || 'local-development-only',
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : production,
  demo: process.env.ENABLE_DEMO !== 'false',
  rateLimit: process.env.NODE_ENV !== 'test',
};
