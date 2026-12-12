import type { ErrorRequestHandler, RequestHandler } from 'express';
import multer from 'multer';
import { ZodError } from 'zod';
import { AppError } from '../utils/errors';

export const notFoundHandler: RequestHandler = (req, res) => {
  res.status(404).json({ error: { message: `Route ${req.method} ${req.path} not found` } });
};

export const errorHandler: ErrorRequestHandler = (error: unknown, _req, res, _next) => {
  if (res.headersSent) return;
  if (error instanceof ZodError) {
    res.status(400).json({ error: { message: 'Validation failed', details: error.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })) } });
    return;
  }
  if (error instanceof multer.MulterError) {
    res.status(error.code === 'LIMIT_FILE_SIZE' ? 413 : 400).json({ error: { message: error.code === 'LIMIT_FILE_SIZE' ? 'File exceeds the 10 MB limit' : 'Invalid upload' } });
    return;
  }
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: { message: error.message } });
    return;
  }
  const status = typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number' ? error.status : 500;
  if (status >= 400 && status < 500) {
    res.status(status).json({ error: { message: 'Invalid request' } });
    return;
  }
  console.error('Unhandled request error:', error);
  res.status(500).json({ error: { message: 'Internal server error' } });
};
