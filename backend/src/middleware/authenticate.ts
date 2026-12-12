import jwt from 'jsonwebtoken';
import type { RequestHandler } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

export const authenticate: RequestHandler = (req, _res, next) => {
  const token = req.cookies?.vl_token as string | undefined;
  if (!token) return next(new AppError(401, 'Authentication required'));
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload === 'string' || !payload.sub || typeof payload.email !== 'string') throw new Error('Invalid token payload');
    req.user = { id: payload.sub, email: payload.email };
    next();
  } catch {
    next(new AppError(401, 'Invalid or expired authentication token'));
  }
};
