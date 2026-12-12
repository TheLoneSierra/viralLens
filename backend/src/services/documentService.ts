import { createHash, randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { Chunk } from '../models/Chunk';
import { Document } from '../models/Document';
import { DocumentVersion } from '../models/DocumentVersion';
import { EmbeddingCache } from '../models/EmbeddingCache';
import { AppError } from '../utils/errors';
import type { AIProvider } from './aiProvider';
import { extractDocument, type ExtractedDocument, type ExtractableMimeType } from './documentExtractionService';
import { ingestDocumentVersion, safeStoredPath } from './documentIngestionService';
import { geminiProvider } from './geminiProvider';

const MAX_SIZE = 10 * 1024 * 1024;
const typesByExtension: Record<string, ExtractableMimeType> = {
  '.pdf': 'application/pdf',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.txt': 'text/plain',
};
const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);

function cleanOriginalName(originalName: string, extension: string): string {
  return path.basename(originalName).replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 255) || `upload${extension}`;
}

async function validateAndExtract(file: Express.Multer.File): Promise<{ extension: string; mimeType: ExtractableMimeType; originalName: string; extraction: ExtractedDocument }> {
  if (!file || file.size === 0) throw new AppError(400, 'A non-empty file is required');
  if (file.size > MAX_SIZE) throw new AppError(413, 'File exceeds the 10 MB limit');
  const extension = path.extname(file.originalname).toLowerCase();
  const mimeType = typesByExtension[extension];
  if (!mimeType) throw new AppError(415, 'Only PDF, DOCX, and TXT files are supported');
  const extraction = await extractDocument(file.buffer, mimeType);
  return { extension, mimeType, originalName: cleanOriginalName(file.originalname, extension), extraction };
}

async function storeFile(storedName: string, bytes: Buffer): Promise<void> {
  const publicRoot = path.resolve(process.cwd(), '..', 'frontend', 'public');
  const target = safeStoredPath(storedName);
  const relativeToPublic = path.relative(publicRoot, target);
  if (relativeToPublic === '' || (!path.isAbsolute(relativeToPublic) && relativeToPublic !== '..' && !relativeToPublic.startsWith(`..${path.sep}`))) {
    throw new AppError(500, 'UPLOAD_DIR must be outside the frontend public directory');
  }
  await mkdir(uploadRoot, { recursive: true });
  await writeFile(target, bytes, { flag: 'wx', mode: 0o600 });
}

async function discardFile(storedName: string): Promise<void> {
  await unlink(safeStoredPath(storedName)).catch((error: NodeJS.ErrnoException) => { if (error.code !== 'ENOENT') throw error; });
}

export async function createUpload(userId: string, file: Express.Multer.File, provider: AIProvider = geminiProvider) {
  const validated = await validateAndExtract(file);
  const storedName = `${randomUUID()}${validated.extension}`;
  const checksum = createHash('sha256').update(file.buffer).digest('hex');
  let document: InstanceType<typeof Document> | undefined;
  let versionRecord: InstanceType<typeof DocumentVersion> | undefined;
  await storeFile(storedName, file.buffer);
  try {
    document = await Document.create({
      userId,
      originalName: validated.originalName,
      storedName,
      mimeType: validated.mimeType,
      fileSize: file.size,
      checksum,
      status: 'uploading',
      version: 1,
      activeVersion: 0,
    });
    versionRecord = await DocumentVersion.create({ userId, documentId: document._id, version: 1, originalName: validated.originalName, storedName, mimeType: validated.mimeType, fileSize: file.size, checksum, status: 'processing' });
    document.status = 'processing';
    await document.save();
  } catch (error) {
    if (versionRecord) await DocumentVersion.deleteOne({ _id: versionRecord._id }).catch(() => undefined);
    if (document) await Document.deleteOne({ _id: document._id }).catch(() => undefined);
    await discardFile(storedName).catch(() => undefined);
    throw error;
  }

  return ingestDocumentVersion({ documentId: String(document._id), userId, version: 1, originalName: validated.originalName, storedName, mimeType: validated.mimeType, fileSize: file.size, checksum }, file.buffer, validated.extraction, provider);
}

export async function replaceDocument(userId: string, documentId: string, file: Express.Multer.File, provider: AIProvider = geminiProvider) {
  const current = await getForUser(userId, documentId);
  if (current.status === 'deleting') throw new AppError(409, 'Document deletion is already in progress');
  if (current.status === 'processing' || current.status === 'uploading') throw new AppError(409, 'Document processing is already in progress');

  const validated = await validateAndExtract(file);
  const storedName = `${randomUUID()}${validated.extension}`;
  const checksum = createHash('sha256').update(file.buffer).digest('hex');
  await storeFile(storedName, file.buffer);

  const reserved = await Document.findOneAndUpdate(
    { _id: current._id, userId, status: { $in: ['ready', 'failed'] }, version: current.version },
    { $inc: { version: 1 }, $set: { status: 'processing' }, $unset: { processingError: 1 } },
    { returnDocument: 'after' },
  );
  if (!reserved) {
    await discardFile(storedName).catch(() => undefined);
    throw new AppError(409, 'Document changed while replacement was being prepared');
  }

  const version = reserved.version;
  try {
    await DocumentVersion.create({ userId, documentId: reserved._id, version, originalName: validated.originalName, storedName, mimeType: validated.mimeType, fileSize: file.size, checksum, status: 'processing' });
  } catch (error) {
    reserved.status = reserved.activeVersion > 0 ? 'ready' : 'failed';
    await reserved.save().catch(() => undefined);
    await discardFile(storedName).catch(() => undefined);
    throw error;
  }

  const result = await ingestDocumentVersion({ documentId: String(reserved._id), userId, version, originalName: validated.originalName, storedName, mimeType: validated.mimeType, fileSize: file.size, checksum, previousChecksum: current.checksum }, file.buffer, validated.extraction, provider);
  await cleanupLegacyActiveFile(current.storedName, storedName);
  return result;
}

async function cleanupLegacyActiveFile(previousStoredName: string, activeStoredName: string): Promise<void> {
  if (!previousStoredName || previousStoredName === activeStoredName) return;
  const stillReferenced = await DocumentVersion.exists({ storedName: previousStoredName });
  if (!stillReferenced) await discardFile(previousStoredName).catch(() => console.error('Previous document file cleanup failed; it will be retried on deletion'));
}

export async function listForUser(userId: string) {
  return Document.find({ userId }).sort({ createdAt: -1 }).select('-__v');
}

export async function getForUser(userId: string, id: string) {
  if (!/^[a-f\d]{24}$/i.test(id)) throw new AppError(404, 'Document not found');
  const document = await Document.findOne({ _id: id, userId }).select('-__v');
  if (!document) throw new AppError(404, 'Document not found');
  return document;
}

export async function deleteForUser(userId: string, id: string): Promise<void> {
  const document = await getForUser(userId, id);
  if (document.status !== 'deleting') {
    if (document.status === 'processing' || document.status === 'uploading') throw new AppError(409, 'Document processing is in progress; retry deletion after processing finishes');
    const marked = await Document.updateOne({ _id: document._id, userId, status: document.status }, { $set: { status: 'deleting' } });
    if (marked.modifiedCount !== 1) {
      const latest = await getForUser(userId, id);
      if (latest.status !== 'deleting') throw new AppError(409, 'Document changed while deletion was being prepared; retry');
    }
  }
  await Chunk.deleteMany({ userId, documentId: document._id });
  const versions = await DocumentVersion.find({ userId, documentId: document._id }).select('storedName checksum');
  const storedNames = new Set([document.storedName, ...versions.map((version) => version.storedName)].filter(Boolean));
  for (const storedName of storedNames) await discardFile(storedName);
  const checksums = new Set([document.checksum, ...versions.map((version) => version.checksum)].filter(Boolean));
  await EmbeddingCache.deleteMany({ userId, documentChecksum: { $in: [...checksums] } });
  await DocumentVersion.deleteMany({ userId, documentId: document._id });
  await Document.deleteOne({ _id: document._id, userId });
}

export async function getOwnedDocumentIds(userId: string, ids: string[]) {
  const objectIds = ids.map((id) => new mongoose.Types.ObjectId(id));
  const owned = await Document.find({ _id: { $in: objectIds }, userId }).select('_id');
  if (owned.length !== ids.length) throw new AppError(404, 'One or more documents were not found');
  return owned.map((document) => String(document._id));
}
