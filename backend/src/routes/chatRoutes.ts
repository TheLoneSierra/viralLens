import { Router } from 'express';
import { z } from 'zod';
import { query } from '../controllers/chatController';
import { authenticate } from '../middleware/authenticate';
import { chatRateLimit } from '../middleware/requestProtection';
import { validateBody } from '../middleware/validate';

const router = Router();
const querySchema = z.object({
  question: z.string().trim().min(1).max(2_000),
  documentIds: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(50).optional(),
}).strict().refine((value) => !value.documentIds || new Set(value.documentIds).size === value.documentIds.length, 'documentIds must not contain duplicates');

router.use(authenticate);
router.post('/query', chatRateLimit, validateBody(querySchema), query);
export default router;
