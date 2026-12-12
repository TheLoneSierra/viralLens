import { CHUNKER_VERSION, type ChunkDraft } from './chunkingService';
import { EmbeddingCache } from '../models/EmbeddingCache';
import type { AIProvider } from './aiProvider';
import { AppError } from '../utils/errors';

export async function embeddingsForDocumentChunks(
  userId: string,
  checksum: string,
  chunks: ChunkDraft[],
  provider: AIProvider,
): Promise<number[][]> {
  if (!chunks.length) return [];
  const cached = await EmbeddingCache.find({
    userId,
    documentChecksum: checksum,
    chunkingVersion: CHUNKER_VERSION,
    embeddingModel: provider.embeddingModel,
    dimensions: provider.embeddingDimensions,
    chunkIndex: { $in: chunks.map((chunk) => chunk.chunkIndex) },
  }).lean();
  const byIndex = new Map<number, number[]>();
  const invalidCacheIds = [] as typeof cached[number]['_id'][];
  for (const item of cached) {
    if (item.embedding.length === provider.embeddingDimensions && item.embedding.every(Number.isFinite)) byIndex.set(item.chunkIndex, item.embedding);
    else invalidCacheIds.push(item._id);
  }
  if (invalidCacheIds.length) await EmbeddingCache.deleteMany({ _id: { $in: invalidCacheIds } });

  const missing = chunks.filter((chunk) => !byIndex.has(chunk.chunkIndex));
  const generated = await provider.generateEmbeddings(missing.map((chunk) => chunk.content));
  if (generated.length !== missing.length || generated.some((vector) => vector.length !== provider.embeddingDimensions || vector.some((value) => !Number.isFinite(value)))) {
    throw new AppError(502, 'Embedding provider returned vectors with an unexpected shape');
  }
  const operations = generated.map((embedding, index) => {
    const chunk = missing[index]!;
    byIndex.set(chunk.chunkIndex, embedding);
    return {
      updateOne: {
        filter: { userId, documentChecksum: checksum, chunkIndex: chunk.chunkIndex, chunkingVersion: CHUNKER_VERSION, embeddingModel: provider.embeddingModel, dimensions: provider.embeddingDimensions },
        update: { $setOnInsert: { userId, documentChecksum: checksum, chunkIndex: chunk.chunkIndex, chunkingVersion: CHUNKER_VERSION, embeddingModel: provider.embeddingModel, dimensions: provider.embeddingDimensions, embedding } },
        upsert: true,
      },
    };
  });
  try { await EmbeddingCache.bulkWrite(operations, { ordered: false }); }
  catch (error) {
    console.warn('Embedding cache write failed; generated vectors remain available for this indexing request', error instanceof Error ? error.name : 'UnknownError');
  }

  const result = chunks.map((chunk) => byIndex.get(chunk.chunkIndex));
  if (result.some((embedding) => !embedding || embedding.length !== provider.embeddingDimensions)) throw new AppError(502, 'Cached embeddings do not match configured dimensions');
  return result as number[][];
}
