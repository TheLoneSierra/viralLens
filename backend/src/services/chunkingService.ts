import { env } from '../config/env';
import type { ExtractedBlock } from './documentExtractionService';

export const CHUNKER_VERSION = 'approx-four-chars-per-token-v1';
const CHARACTERS_PER_TOKEN = 4;

export interface ChunkDraft {
  userId: string;
  documentId: string;
  documentVersion: number;
  chunkIndex: number;
  content: string;
  pageNumber: number | null;
}

function splitLongText(text: string, maxChars: number, preserveUnit: boolean): string[] {
  const sentences = preserveUnit ? [text] : text.match(/[^.!?]+(?:[.!?]+|$)/g)?.map((part) => part.trim()).filter(Boolean) ?? [text];
  const parts: string[] = [];
  for (const sentence of sentences) {
    if (sentence.length <= maxChars) {
      parts.push(sentence);
      continue;
    }
    const words = sentence.split(/\s+/);
    let fragment = '';
    for (const word of words) {
      if (word.length > maxChars) {
        if (fragment) parts.push(fragment);
        for (let i = 0; i < word.length; i += maxChars) parts.push(word.slice(i, i + maxChars));
        fragment = '';
      } else if (fragment && fragment.length + word.length + 1 > maxChars) {
        parts.push(fragment);
        fragment = word;
      } else {
        fragment += `${fragment ? ' ' : ''}${word}`;
      }
    }
    if (fragment) parts.push(fragment);
  }
  return parts;
}

function overlapTail(units: string[], overlapChars: number): string[] {
  const tail: string[] = [];
  let length = 0;
  for (let i = units.length - 1; i >= 0; i--) {
    const next = units[i]!;
    if (length + next.length > overlapChars) {
      if (!tail.length) {
        const start = Math.max(0, next.length - overlapChars);
        const boundary = next.indexOf(' ', start);
        tail.unshift(next.slice(boundary >= 0 ? boundary + 1 : start));
      }
      break;
    }
    tail.unshift(next);
    length += next.length + 1;
  }
  return tail.filter(Boolean);
}

export function chunkExtractedBlocks(
  blocks: ExtractedBlock[],
  identity: { userId: string; documentId: string; documentVersion: number },
  options = { targetTokens: 800, overlapTokens: 120 },
): ChunkDraft[] {
  const maxChars = options.targetTokens * CHARACTERS_PER_TOKEN;
  const overlapChars = options.overlapTokens * CHARACTERS_PER_TOKEN;
  const chunks: ChunkDraft[] = [];
  let pageUnits: Array<{ text: string; pageNumber: number | null; kind: ExtractedBlock['kind'] }> = [];
  let currentPage: number | null | undefined;

  const flushPage = () => {
    if (!pageUnits.length) return;
    const expanded = pageUnits.flatMap(({ text, pageNumber, kind }) => splitLongText(text, maxChars, kind === 'table').map((part) => ({ text: part, pageNumber })));
    let current: string[] = [];
    let currentLength = 0;
    const emit = (pageNumber: number | null) => {
      const content = current.join('\n').trim();
      if (content) chunks.push({ ...identity, chunkIndex: chunks.length, content, pageNumber });
    };
    for (const unit of expanded) {
      const separator = current.length ? 1 : 0;
      if (current.length && currentLength + separator + unit.text.length > maxChars) {
        emit(unit.pageNumber);
        current = overlapTail(current, Math.min(overlapChars, Math.max(0, maxChars - unit.text.length - 1)));
        currentLength = current.reduce((sum, part) => sum + part.length, Math.max(0, current.length - 1));
      }
      current.push(unit.text);
      currentLength += (current.length > 1 ? 1 : 0) + unit.text.length;
    }
    emit(pageUnits[0]!.pageNumber);
    pageUnits = [];
  };

  for (const block of blocks) {
    if (currentPage !== undefined && block.pageNumber !== currentPage) flushPage();
    currentPage = block.pageNumber;
    const normalized = block.text.trim();
    if (normalized) pageUnits.push({ text: normalized, pageNumber: block.pageNumber, kind: block.kind });
  }
  flushPage();
  return chunks;
}

export function createChunks(blocks: ExtractedBlock[], identity: { userId: string; documentId: string; documentVersion: number }): ChunkDraft[] {
  return chunkExtractedBlocks(blocks, identity, { targetTokens: env.RAG_CHUNK_TARGET_TOKENS ?? 800, overlapTokens: env.RAG_CHUNK_OVERLAP_TOKENS ?? 120 });
}
