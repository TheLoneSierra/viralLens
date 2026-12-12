import mammoth from 'mammoth';
import { AppError } from '../utils/errors';

export type ExtractableMimeType =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  | 'text/plain';

export interface ExtractedBlock {
  text: string;
  pageNumber: number | null;
  kind: 'paragraph' | 'table';
}

export interface ExtractedDocument {
  blocks: ExtractedBlock[];
  pageCount: number | null;
}

export interface DocumentExtractor {
  readonly mimeType: ExtractableMimeType;
  extract(bytes: Buffer): Promise<ExtractedDocument>;
}

function normalizeText(value: string): string {
  return value
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ ]{2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function nonEmptyBlocks(text: string, pageNumber: number | null): ExtractedBlock[] {
  return normalizeText(text)
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ text: line, pageNumber, kind: /\t|\s\|\s/.test(line) ? 'table' as const : 'paragraph' as const }));
}

const pdfExtractor: DocumentExtractor = {
  mimeType: 'application/pdf',
  async extract(bytes) {
    if (bytes.length < 5 || bytes.subarray(0, 5).toString('ascii') !== '%PDF-') throw new AppError(415, 'File content is not a valid PDF');
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task = getDocument({ data: new Uint8Array(bytes), useSystemFonts: true });
    try {
      const document = await task.promise;
      const blocks: ExtractedBlock[] = [];
      for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
        const page = await document.getPage(pageNumber);
        const content = await page.getTextContent();
        const lines: string[] = [];
        let line = '';
        for (const item of content.items) {
          if (!('str' in item)) continue;
          const value = item.str.trim();
          if (value) line += `${line ? ' ' : ''}${value}`;
          if (item.hasEOL && line) {
            lines.push(line);
            line = '';
          }
        }
        if (line) lines.push(line);
        blocks.push(...nonEmptyBlocks(lines.join('\n'), pageNumber));
      }
      if (!blocks.length) throw new AppError(422, 'The PDF contains no extractable text');
      return { blocks, pageCount: document.numPages };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(415, 'The PDF is malformed or could not be read');
    } finally {
      await task.destroy().catch(() => undefined);
    }
  },
};

const docxExtractor: DocumentExtractor = {
  mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  async extract(bytes) {
    try {
      const result = await mammoth.extractRawText({ buffer: bytes });
      const blocks = nonEmptyBlocks(result.value, null);
      if (!blocks.length) throw new AppError(422, 'The DOCX contains no extractable text');
      return { blocks, pageCount: null };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(415, 'The DOCX is malformed or could not be read');
    }
  },
};

const txtExtractor: DocumentExtractor = {
  mimeType: 'text/plain',
  async extract(bytes) {
    let value: string;
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      throw new AppError(415, 'TXT files must contain valid UTF-8 text');
    }
    const blocks = nonEmptyBlocks(value, null);
    if (!blocks.length) throw new AppError(422, 'The TXT file is empty');
    return { blocks, pageCount: null };
  },
};

const extractors = new Map<ExtractableMimeType, DocumentExtractor>([
  [pdfExtractor.mimeType, pdfExtractor],
  [docxExtractor.mimeType, docxExtractor],
  [txtExtractor.mimeType, txtExtractor],
]);

export async function extractDocument(bytes: Buffer, mimeType: string): Promise<ExtractedDocument> {
  const extractor = extractors.get(mimeType as ExtractableMimeType);
  if (!extractor) throw new AppError(415, 'Unsupported document format');
  return extractor.extract(bytes);
}
