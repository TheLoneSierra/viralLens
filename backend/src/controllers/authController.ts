import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as authService from '../services/authService';
import { env } from '../config/env';

const durationMs = (value: string) => {
  const match = /^(\d+)([smhd])$/.exec(value)!;
  const unitMs = { s: 1000, m: 60_000, h: 3_600_000, d: 86_400_000 }[match[2] as 's' | 'm' | 'h' | 'd'];
  return Number(match[1]) * unitMs;
};
const sameSite = env.NODE_ENV === 'production' ? 'none' : 'lax';
const cookieOptions = () => ({ httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: sameSite as 'none' | 'lax', maxAge: durationMs(env.JWT_EXPIRES_IN), path: '/' });
const respondWithSession = (res: Response, result: Awaited<ReturnType<typeof authService.login>>, status = 200) => {
  res.cookie('vl_token', result.token, cookieOptions()).status(status).json({ user: result.user });
};

export const register = asyncHandler(async (req: Request, res: Response) => respondWithSession(res, await authService.register(req.body.name, req.body.email, req.body.password), 201));
export const login = asyncHandler(async (req: Request, res: Response) => respondWithSession(res, await authService.login(req.body.email, req.body.password)));
export const logout = (_req: Request, res: Response) => { res.clearCookie('vl_token', { httpOnly: true, secure: env.NODE_ENV === 'production', sameSite: sameSite as 'none' | 'lax', path: '/' }).status(204).end(); };
export const me = asyncHandler(async (req: Request, res: Response) => { res.json({ user: await authService.getCurrentUser(req.user!.id) }); });
