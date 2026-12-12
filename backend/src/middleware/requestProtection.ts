import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env';

export const enforceBrowserOrigin: RequestHandler = (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && origin !== env.FRONTEND_ORIGIN) {
    res.status(403).json({ error: { message: 'Request origin is not allowed' } });
    return;
  }
  next();
};

export const authRateLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Too many authentication attempts; try again later' } },
});

export const uploadRateLimit = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: env.RAG_UPLOADS_PER_HOUR,
  keyGenerator: (req) => req.user?.id ?? 'unauthenticated',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Upload limit reached; try again later' } },
});

export const chatRateLimit = rateLimit({
  windowMs: 60 * 1000,
  limit: env.RAG_CHAT_REQUESTS_PER_MINUTE,
  keyGenerator: (req) => req.user?.id ?? 'unauthenticated',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: { message: 'Chat request limit reached; try again later' } },
});
