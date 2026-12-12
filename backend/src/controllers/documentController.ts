import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler';
import * as documentService from '../services/documentService';

export const upload = asyncHandler(async (req: Request, res: Response) => { res.status(201).json({ document: await documentService.createUpload(req.user!.id, req.file!) }); });
export const replace = asyncHandler(async (req: Request, res: Response) => { const id = req.params.id; res.status(200).json({ document: await documentService.replaceDocument(req.user!.id, Array.isArray(id) ? id[0]! : id!, req.file!) }); });
export const list = asyncHandler(async (req: Request, res: Response) => { res.json({ documents: await documentService.listForUser(req.user!.id) }); });
export const get = asyncHandler(async (req: Request, res: Response) => { const id = req.params.id; res.json({ document: await documentService.getForUser(req.user!.id, Array.isArray(id) ? id[0]! : id!) }); });
export const remove = asyncHandler(async (req: Request, res: Response) => { const id = req.params.id; await documentService.deleteForUser(req.user!.id, Array.isArray(id) ? id[0]! : id!); res.status(204).end(); });
