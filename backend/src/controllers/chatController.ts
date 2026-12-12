import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import { answerQuestion } from '../services/ragService';

export const query = asyncHandler(async (req: Request, res: Response) => {
  const result = await answerQuestion({ userId: req.user!.id, question: req.body.question, documentIds: req.body.documentIds });
  res.json(result);
});
