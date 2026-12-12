import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import { User } from '../models/User';
import { AppError } from '../utils/errors';

export type PublicUser = { id: string; name: string; email: string; createdAt: Date; updatedAt: Date };
const toPublicUser = (user: { _id: unknown; name: string; email: string; createdAt: Date; updatedAt: Date }): PublicUser => ({ id: String(user._id), name: user.name, email: user.email, createdAt: user.createdAt, updatedAt: user.updatedAt });

export async function register(name: string, email: string, password: string) {
  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const user = await User.create({ name, email: email.toLowerCase(), passwordHash });
    return { user: toPublicUser(user), token: signToken(String(user._id), user.email) };
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) throw new AppError(409, 'An account with this email already exists');
    throw error;
  }
}

export async function login(email: string, password: string) {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new AppError(401, 'Invalid email or password');
  return { user: toPublicUser(user), token: signToken(String(user._id), user.email) };
}

export async function getCurrentUser(id: string) {
  const user = await User.findById(id);
  if (!user) throw new AppError(401, 'Authentication required');
  return toPublicUser(user);
}

export function signToken(id: string, email: string): string {
  return jwt.sign({ email }, env.JWT_SECRET, { subject: id, expiresIn: env.JWT_EXPIRES_IN as jwt.SignOptions['expiresIn'] });
}
