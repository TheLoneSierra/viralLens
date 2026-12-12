import { unlink } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { env } from '../config/env';
import { Chunk } from '../models/Chunk';
import { Document } from '../models/Document';
import { DocumentVersion } from '../models/DocumentVersion';
import { EmbeddingCache } from '../models/EmbeddingCache';
import { AppError } from '../utils/errors';
import type { AIProvider } from './aiProvider';
import { createChunks } from './chunkingService';
import type { ExtractedDocument } from './documentExtractionService';
import { extractDocument } from './documentExtractionService';
import { embeddingsForDocumentChunks } from './embeddingCacheService';
import { geminiProvider } from './geminiProvider';

const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);

export interface VersionInput {
  documentId: string;
  userId: string;
  version: number;
  originalName: string;
  storedName: string;
  mimeType: string;
  fileSize: number;
  checksum: string;
  previousChecksum?: string;
}

export async function ingestDocumentVersion(
  input: VersionInput,
  bytes: Buffer,
  extracted?: ExtractedDocument,
  provider: AIProvider = geminiProvider,
) {
  const documentObjectId = new mongoose.Types.ObjectId(input.documentId);
  const userObjectId = new mongoose.Types.ObjectId(input.userId);
  let activated = false;
  try {
    const extraction = extracted ?? await extractDocument(bytes, input.mimeType);
    const chunks = createChunks(extraction.blocks, { userId: input.userId, documentId: input.documentId, documentVersion: input.version });
    if (!chunks.length) throw new AppError(422, 'The document contains no text that can be indexed');
    const embeddings = await embeddingsForDocumentChunks(input.userId, input.checksum, chunks, provider);
    if (embeddings.length !== chunks.length || embeddings.some((vector) => vector.length !== provider.embeddingDimensions)) {
      throw new AppError(502, 'Embedding dimensions do not match the configured vector index');
    }

    await Chunk.insertMany(chunks.map((chunk, index) => ({
      userId: userObjectId,
      documentId: documentObjectId,
      content: chunk.content,
      embedding: embeddings[index],
      embeddingModel: provider.embeddingModel,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      documentVersion: input.version,
      isActiveVersion: false,
    })), { ordered: true });

    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        const parent = await Document.findOne({ _id: documentObjectId, userId: userObjectId, version: input.version, status: 'processing' }).session(session);
        const versionRecord = await DocumentVersion.findOne({ documentId: documentObjectId, userId: userObjectId, version: input.version, status: 'processing' }).session(session);
        if (!parent || !versionRecord) throw new AppError(409, 'Document version changed during indexing');

        await Chunk.updateMany({ documentId: documentObjectId, isActiveVersion: true }, { $set: { isActiveVersion: false } }, { session });
        await Chunk.updateMany({ documentId: documentObjectId, documentVersion: input.version }, { $set: { isActiveVersion: true } }, { session });
        versionRecord.status = 'ready';
        versionRecord.processingError = undefined;
        await versionRecord.save({ session });

        parent.originalName = input.originalName;
        parent.storedName = input.storedName;
        parent.mimeType = input.mimeType;
        parent.fileSize = input.fileSize;
        parent.checksum = input.checksum;
        parent.version = input.version;
        parent.activeVersion = input.version;
        parent.status = 'ready';
        parent.processingError = undefined;
        await parent.save({ session });
      });
      activated = true;
    } finally {
      await session.endSession();
    }
  } catch (error) {
    if (!activated) {
      activated = Boolean(await Document.exists({ _id: documentObjectId, userId: userObjectId, activeVersion: input.version, status: 'ready' }).catch(() => null));
    }
    if (!activated) {
      await Chunk.deleteMany({ documentId: documentObjectId, documentVersion: input.version }).catch(() => undefined);
      const errorDetail = error instanceof AppError ? error.message : error instanceof Error ? error.name : 'Indexing failed';
      await DocumentVersion.updateOne({ documentId: documentObjectId, userId: userObjectId, version: input.version }, { $set: { status: 'failed', processingError: errorDetail } }).catch(() => undefined);
      const parent = await Document.findOne({ _id: documentObjectId, userId: userObjectId, version: input.version, status: 'processing' }).catch(() => null);
      if (parent) {
        parent.status = parent.activeVersion > 0 ? 'ready' : 'failed';
        parent.processingError = errorDetail;
        await parent.save().catch(() => undefined);
      }
    }
    throw error;
  }

  await cleanupSupersededVersions(input.documentId, input.version, input.storedName, undefined, input.checksum, input.previousChecksum).catch(() => {
    console.error('Obsolete document version cleanup failed; it will be retried on deletion');
  });
  const document = await Document.findOne({ _id: documentObjectId, userId: userObjectId });
  if (!document) throw new AppError(404, 'Document not found');
  return document;
}

export async function cleanupSupersededVersions(documentId: string, activeVersion: number, activeStoredName: string, previousStoredName?: string, activeChecksum?: string, previousChecksum?: string): Promise<void> {
  const documentObjectId = new mongoose.Types.ObjectId(documentId);
  const obsolete = await DocumentVersion.find({ documentId: documentObjectId, version: { $ne: activeVersion } });
  await Chunk.deleteMany({ documentId: documentObjectId, documentVersion: { $ne: activeVersion } });
  const removableVersionIds: mongoose.Types.ObjectId[] = [];
  for (const oldVersion of obsolete) {
    if (oldVersion.storedName !== activeStoredName) {
      try { await unlink(safeStoredPath(oldVersion.storedName)); }
      catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
          console.error('Obsolete document file cleanup failed; it will be retried on deletion');
          continue;
        }
      }
    }
    removableVersionIds.push(oldVersion._id);
  }
  if (previousStoredName && previousStoredName !== activeStoredName && !obsolete.some((item) => item.storedName === previousStoredName)) {
    try { await unlink(safeStoredPath(previousStoredName)); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') console.error('Legacy document file cleanup failed; it will be retried on deletion');
    }
  }
  if (removableVersionIds.length) await DocumentVersion.deleteMany({ _id: { $in: removableVersionIds } });
  const obsoleteChecksums = new Set(obsolete.map((item) => item.checksum));
  if (previousChecksum) obsoleteChecksums.add(previousChecksum);
  if (activeChecksum) obsoleteChecksums.delete(activeChecksum);
  if (obsoleteChecksums.size) {
    const parent = await Document.findById(documentObjectId).select('userId');
    if (parent) await EmbeddingCache.deleteMany({ userId: parent.userId, documentChecksum: { $in: [...obsoleteChecksums] } });
  }
}

export function safeStoredPath(storedName: string): string {
  const destination = path.resolve(uploadRoot, storedName);
  if (!destination.startsWith(`${uploadRoot}${path.sep}`)) throw new AppError(500, 'Stored file path is invalid');
  return destination;
}
