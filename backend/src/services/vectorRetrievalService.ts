import { Types } from 'mongoose';
import { env } from '../config/env';
import { Chunk } from '../models/Chunk';
import { Document } from '../models/Document';
import { AppError } from '../utils/errors';

export interface RetrievedChunk {
  chunkId: string;
  documentId: string;
  documentName: string;
  content: string;
  pageNumber: number | null;
  similarity: number;
  documentVersion: number;
}

let verifiedAt = 0;

function validateIndexDefinition(index: Record<string, unknown>): boolean {
  if (index.type !== 'vectorSearch') return false;
  // Atlas listSearchIndexes returns the active schema in latestDefinition.
  // `definition` is present in statusDetail but not at the top level.
  const definition = (index.latestDefinition ?? index.definition) as { fields?: Array<Record<string, unknown>> } | undefined;
  if (!Array.isArray(definition?.fields)) return false;
  const fields = definition.fields;
  const vector = fields.find((field) => field.type === 'vector' && field.path === 'embedding');
  const expectedFilters = ['userId', 'documentId', 'documentVersion', 'isActiveVersion'];
  return Boolean(vector)
    && vector!.numDimensions === env.GEMINI_EMBEDDING_DIMENSIONS
    && vector!.similarity === 'cosine'
    && expectedFilters.every((path) => fields.some((field) => field.type === 'filter' && field.path === path));
}

export async function ensureVectorIndex(): Promise<void> {
  if (Date.now() - verifiedAt < 30_000) return;
  try {
    const indexes = await Chunk.collection.listSearchIndexes(env.VECTOR_INDEX_NAME).toArray();
    const index = indexes[0] as (Record<string, unknown> & { queryable?: boolean; status?: string }) | undefined;
    if (!index) throw new AppError(503, `Atlas Vector Search index "${env.VECTOR_INDEX_NAME}" is missing`);
    const indexStatus = String(index.status ?? '').toUpperCase();
    if (index.queryable === false || (indexStatus && !['READY', 'STEADY'].includes(indexStatus))) {
      throw new AppError(503, `Atlas Vector Search index "${env.VECTOR_INDEX_NAME}" is not ready`);
    }
    if (!validateIndexDefinition(index)) throw new AppError(503, `Atlas Vector Search index "${env.VECTOR_INDEX_NAME}" does not match the configured embedding schema`);
    verifiedAt = Date.now();
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(503, `Atlas Vector Search index "${env.VECTOR_INDEX_NAME}" could not be verified`);
  }
}

export async function retrieveChunks(params: {
  userId: string;
  queryVector: number[];
  documentIds?: string[];
  limit?: number;
}): Promise<RetrievedChunk[]> {
  const { userId, queryVector } = params;
  if (queryVector.length !== env.GEMINI_EMBEDDING_DIMENSIONS || queryVector.some((value) => !Number.isFinite(value))) {
    throw new AppError(502, 'Query embedding does not match configured vector dimensions');
  }
  const requestedIds = params.documentIds?.map((id) => new Types.ObjectId(id));
  const query: Record<string, unknown> = { userId: new Types.ObjectId(userId), status: { $in: ['ready', 'processing'] }, activeVersion: { $gt: 0 } };
  if (requestedIds) query._id = { $in: requestedIds };
  const ownedDocuments = await Document.find(query).select('_id activeVersion');
  if (requestedIds && ownedDocuments.length !== requestedIds.length) throw new AppError(404, 'One or more documents were not found');
  if (!ownedDocuments.length) return [];

  await ensureVectorIndex();
  const activeVersions = [...new Set(ownedDocuments.map((doc) => doc.activeVersion))];
  const filter: Record<string, unknown> = {
    userId: new Types.ObjectId(userId),
    isActiveVersion: true,
    documentVersion: { $in: activeVersions },
  };
  if (requestedIds) filter.documentId = { $in: requestedIds };

  const limit = params.limit ?? env.RAG_TOP_K;
  try {
    return await Chunk.aggregate<RetrievedChunk>([
      { $vectorSearch: { index: env.VECTOR_INDEX_NAME, path: 'embedding', queryVector, numCandidates: Math.max(limit * 20, 100), limit, filter } },
      { $set: { similarity: { $meta: 'vectorSearchScore' } } },
      { $match: { similarity: { $gte: env.RAG_MIN_SIMILARITY } } },
      { $project: { embedding: 0 } },
      {
        $lookup: {
          from: Document.collection.name,
          let: { docId: '$documentId', ownerId: '$userId', chunkVersion: '$documentVersion' },
          pipeline: [
            { $match: { $expr: { $and: [
              { $eq: ['$_id', '$$docId'] },
              { $eq: ['$userId', '$$ownerId'] },
              { $eq: ['$activeVersion', '$$chunkVersion'] },
              { $in: ['$status', ['ready', 'processing']] },
            ] } } },
            { $project: { originalName: 1 } },
          ],
          as: 'parentDocument',
        },
      },
      { $unwind: '$parentDocument' },
      { $project: { chunkId: { $toString: '$_id' }, documentId: { $toString: '$documentId' }, documentName: '$parentDocument.originalName', content: 1, pageNumber: 1, similarity: 1, documentVersion: 1 } },
    ]);
  } catch {
    verifiedAt = 0;
    throw new AppError(503, 'Atlas Vector Search is unavailable; verify the vector index and cluster configuration');
  }
}
