import { Router } from 'express';
import { z } from 'zod';
import * as controller from '../controllers/authController';
import { authenticate } from '../middleware/authenticate';
import { validateBody } from '../middleware/validate';
import { authRateLimit } from '../middleware/requestProtection';

const router = Router();
const passwordSchema = z.string().min(8).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be no more than 72 bytes');
const registerSchema = z.object({ name: z.string().trim().min(1).max(100), email: z.email().trim().max(254), password: passwordSchema }).strict();
const loginSchema = z.object({ email: z.email().trim().max(254), password: z.string().min(1).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be no more than 72 bytes') }).strict();
router.post('/register', authRateLimit, validateBody(registerSchema), controller.register);
router.post('/login', authRateLimit, validateBody(loginSchema), controller.login);
router.post('/logout', controller.logout);
router.get('/me', authenticate, controller.me);
export default router;
