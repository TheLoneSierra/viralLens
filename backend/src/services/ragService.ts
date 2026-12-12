import { env } from '../config/env';
import { AppError } from '../utils/errors';
import type { AIProvider } from './aiProvider';
import { geminiProvider } from './geminiProvider';
import { retrieveChunks, type RetrievedChunk } from './vectorRetrievalService';

export interface VerifiedCitation {
  documentId: string;
  documentName: string;
  pageNumber?: number;
  chunkId: string;
  excerpt: string;
}

export interface RagAnswer {
  success: true;
  answer: string;
  citations: VerifiedCitation[];
}

export function validateSourceReferences(
  generatedIds: string[],
  retrieved: Array<{ chunkId: string }>,
): string[] {
  const allowed = new Set(retrieved.map((item) => item.chunkId));
  return [...new Set(generatedIds.filter((id) => allowed.has(id)))];
}

function excerpt(text: string, maxChars = 360): string {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (normalized.length <= maxChars) return normalized;
  const boundary = normalized.lastIndexOf(' ', maxChars);
  return `${normalized.slice(0, boundary > 180 ? boundary : maxChars).trim()}…`;
}

export async function answerQuestion(
  params: { userId: string; question: string; documentIds?: string[] },
  provider: AIProvider = geminiProvider,
  retrieve: typeof retrieveChunks = retrieveChunks,
): Promise<RagAnswer> {
  const queryVector = await provider.generateEmbedding(params.question, 'query');
  const retrieved: RetrievedChunk[] = await retrieve({ userId: params.userId, queryVector, documentIds: params.documentIds });
  if (!retrieved.length) return { success: true, answer: 'The available documents do not contain enough information to answer this question.', citations: [] };

  let remaining = env.RAG_MAX_CONTEXT_CHARS;
  const context = retrieved.flatMap((chunk) => {
    if (remaining <= 0) return [];
    const content = chunk.content.slice(0, remaining);
    remaining -= content.length;
    return [{ chunkId: chunk.chunkId, content }];
  });
  if (!context.length) throw new AppError(422, 'No usable document context was retrieved');

  const generated = await provider.generateAnswer(params.question, context);
  const validIds = validateSourceReferences(generated.sourceChunkIds, context);
  if (!validIds.length) return { success: true, answer: 'The available documents do not contain enough information to answer this question.', citations: [] };

  const byId = new Map(retrieved.map((chunk) => [chunk.chunkId, chunk]));
  const citations = validIds.flatMap((id) => {
    const source = byId.get(id);
    if (!source) return [];
    return [{
      documentId: source.documentId,
      documentName: source.documentName,
      ...(source.pageNumber === null ? {} : { pageNumber: source.pageNumber }),
      chunkId: source.chunkId,
      excerpt: excerpt(source.content),
    }];
  });
  if (!citations.length) return { success: true, answer: 'The available documents do not contain enough information to answer this question.', citations: [] };
  return { success: true, answer: generated.answer, citations };
}
