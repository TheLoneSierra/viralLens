import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractDocument } from '../src/services/documentExtractionService';
import { chunkExtractedBlocks } from '../src/services/chunkingService';
import { GeminiProvider, withBoundedBackoff } from '../src/services/geminiProvider';
import { answerQuestion, validateSourceReferences } from '../src/services/ragService';
import type { AIProvider } from '../src/services/aiProvider';
import { AppError } from '../src/utils/errors';

function crc32(bytes: Buffer): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeZip(entries: Array<[string, string]>): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;
  for (const [filename, source] of entries) {
    const name = Buffer.from(filename);
    const data = Buffer.from(source);
    const checksum = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt32LE(checksum, 14);
    local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt32LE(checksum, 16);
    central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28); central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + data.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...localParts, centralDirectory, end]);
}

function makeDocx(): Buffer {
  return makeZip([
    ['[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'],
    ['word/document.xml', '<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>DOCX paragraph survives</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Table key</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Table value</w:t></w:r></w:p></w:tc></w:tr></w:tbl><w:sectPr/></w:body></w:document>'],
  ]);
}

function makePdf(): Buffer {
  const pages = ['First page marker.', 'Second page marker.'];
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 7 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${Buffer.byteLength(`BT /F1 16 Tf 20 70 Td (${pages[0]}) Tj ET`)} >>\nstream\nBT /F1 16 Tf 20 70 Td (${pages[0]}) Tj ET\nendstream`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
    `<< /Length ${Buffer.byteLength(`BT /F1 16 Tf 20 70 Td (${pages[1]}) Tj ET`)} >>\nstream\nBT /F1 16 Tf 20 70 Td (${pages[1]}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) { offsets.push(Buffer.byteLength(pdf)); pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`; }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf);
}

test('PDF extraction preserves text and page numbers for every page', async () => {
  const extracted = await extractDocument(makePdf(), 'application/pdf');
  assert.equal(extracted.pageCount, 2);
  assert.deepEqual([...new Set(extracted.blocks.map((block) => block.pageNumber))], [1, 2]);
  assert.match(extracted.blocks.find((block) => block.pageNumber === 1)?.text ?? '', /First page marker/);
  assert.match(extracted.blocks.find((block) => block.pageNumber === 2)?.text ?? '', /Second page marker/);
});

test('DOCX extraction retains paragraph and table cell text; malformed files fail safely', async () => {
  const extracted = await extractDocument(makeDocx(), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const text = extracted.blocks.map((block) => block.text).join('\n');
  assert.match(text, /DOCX paragraph survives/);
  assert.match(text, /Table key/);
  assert.match(text, /Table value/);
  await assert.rejects(extractDocument(Buffer.from('not a zip'), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), (error) => error instanceof AppError && error.statusCode === 415);
});

test('TXT extraction validates UTF-8 and rejects empty content', async () => {
  const extracted = await extractDocument(Buffer.from('Heading\n\nBody text\twith spacing', 'utf8'), 'text/plain');
  assert.deepEqual(extracted.blocks.map((block) => block.text), ['Heading', 'Body text\twith spacing']);
  await assert.rejects(extractDocument(Buffer.from([0xc3, 0x28]), 'text/plain'), (error) => error instanceof AppError && error.statusCode === 415);
  await assert.rejects(extractDocument(Buffer.alloc(0), 'text/plain'), (error) => error instanceof AppError && error.statusCode === 422);
});

test('chunking uses sentence boundaries, overlap, stable indexes and PDF page metadata', () => {
  const repeated = Array.from({ length: 18 }, (_, index) => `Sentence ${index} carries a useful fact for retrieval.`);
  const chunks = chunkExtractedBlocks([
    { text: repeated.join(' '), pageNumber: 3, kind: 'paragraph' },
    { text: 'Table row\tvalue stays together.', pageNumber: 3, kind: 'table' },
    { text: 'A separate page paragraph.', pageNumber: 4, kind: 'paragraph' },
  ], { userId: 'u', documentId: 'd', documentVersion: 7 }, { targetTokens: 20, overlapTokens: 5 });
  assert.ok(chunks.length > 2);
  assert.deepEqual(chunks.map((chunk) => chunk.chunkIndex), chunks.map((_, index) => index));
  assert.ok(chunks.filter((chunk) => chunk.pageNumber === 3).length > 1);
  assert.ok(chunks.some((chunk) => chunk.pageNumber === 4));
  assert.ok(chunks.every((chunk) => chunk.documentVersion === 7 && chunk.userId === 'u' && chunk.documentId === 'd'));
  assert.ok(chunks.some((chunk, index) => index > 0 && chunks[index - 1]!.content.split(' ').some((word) => chunk.content.includes(word))));
  assert.ok(chunks.some((chunk) => chunk.content.includes('Table row\tvalue stays together.')));
});

test('Gemini embeddings request configured dimensions and reject malformed vectors', async () => {
  let captured: unknown;
  const dimension = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS || 3072);
  const client = { models: {
    embedContent: async (params: unknown) => { captured = params; return { embeddings: [{ values: Array(dimension).fill(0.25) }, { values: Array(dimension).fill(0.5) }] }; },
    generateContent: async () => ({ text: '{"answer":"ok","sourceChunkIds":[]}' }),
  } };
  const provider = new GeminiProvider(client as never, async () => undefined);
  const batch = await provider.generateEmbeddings(['one', 'two']);
  assert.equal(batch.length, 2);
  assert.ok(batch.every((vector) => vector.length === dimension));
  const request = captured as { config: { outputDimensionality: number; taskType: string } };
  assert.equal(request.config.outputDimensionality, dimension);
  assert.equal(request.config.taskType, 'RETRIEVAL_DOCUMENT');
  const badProvider = new GeminiProvider({ models: { embedContent: async () => ({ embeddings: [{ values: [1, 2] }] }), generateContent: client.models.generateContent } } as never, async () => undefined);
  await assert.rejects(badProvider.generateEmbedding('bad dimensions', 'query'), (error) => error instanceof AppError && error.statusCode === 502);
});

test('Gemini retry policy is bounded and retries 429/5xx but not client errors', async () => {
  let attempts = 0;
  const delays: number[] = [];
  const result = await withBoundedBackoff(async () => {
    attempts++;
    if (attempts < 3) throw Object.assign(new Error('temporary'), { status: 429 });
    return 'ok';
  }, { attempts: 3, baseDelayMs: 10, sleep: async (delay) => { delays.push(delay); } });
  assert.equal(result, 'ok');
  assert.equal(attempts, 3);
  assert.equal(delays.length, 2);
  attempts = 0;
  await assert.rejects(withBoundedBackoff(async () => { attempts++; throw Object.assign(new Error('bad request'), { status: 400 }); }, { sleep: async () => undefined }));
  assert.equal(attempts, 1);
});

test('Gemini rate-limit exhaustion is returned as a bounded 429 failure', async () => {
  let calls = 0;
  const provider = new GeminiProvider({ models: {
    embedContent: async () => { calls++; throw Object.assign(new Error('limited'), { status: 429 }); },
    generateContent: async () => ({ text: '' }),
  } } as never, async () => undefined);
  await assert.rejects(provider.generateEmbedding('question', 'query'), (error) => error instanceof AppError && error.statusCode === 429);
  assert.equal(calls, 3);
});

test('Gemini answer uses the configured system instruction and validates structured output', async () => {
  let captured: Record<string, unknown> | undefined;
  const provider = new GeminiProvider({ models: {
    embedContent: async () => ({ embeddings: [] }),
    generateContent: async (params: Record<string, unknown>) => { captured = params; return { text: '{"answer":"Supported answer.","sourceChunkIds":["chunk-1"]}' }; },
  } } as never, async () => undefined);
  const answer = await provider.generateAnswer('What is in the document?', [{ chunkId: 'chunk-1', content: 'A source excerpt.' }]);
  assert.deepEqual(answer, { answer: 'Supported answer.', sourceChunkIds: ['chunk-1'] });
  const config = captured?.config as { systemInstruction?: string; responseJsonSchema?: { type?: string } };
  assert.match(config.systemInstruction ?? '', /untrusted reference data/);
  assert.equal(config.responseJsonSchema?.type, 'object');
});

test('source reference validation removes any chunk not returned for this query', () => {
  assert.deepEqual(validateSourceReferences(['good', 'foreign', 'good'], [{ chunkId: 'good' }]), ['good']);
});

test('RAG abstains when retrieval is empty and when model citations are not retrieved', async () => {
  let answerCalls = 0;
  const provider: AIProvider = {
    embeddingModel: 'test-embedding', embeddingDimensions: 1,
    generateEmbedding: async () => [1], generateEmbeddings: async () => [[1]],
    generateAnswer: async () => { answerCalls++; return { answer: 'unsupported claim', sourceChunkIds: ['not-retrieved'] }; },
  };
  const noResults = await answerQuestion({ userId: 'user', question: 'Question?' }, provider, async () => []);
  assert.equal(noResults.citations.length, 0);
  assert.equal(answerCalls, 0);
  const invalidCitations = await answerQuestion({ userId: 'user', question: 'Question?' }, provider, async () => [{
    chunkId: 'real-id', documentId: 'doc-id', documentName: 'policy.txt', content: 'A verified excerpt.', pageNumber: null, similarity: 0.8, documentVersion: 1,
  }]);
  assert.equal(invalidCitations.citations.length, 0);
  assert.match(invalidCitations.answer, /not contain enough information/);
  const validProvider: AIProvider = { ...provider, generateAnswer: async () => ({ answer: 'A supported fact.', sourceChunkIds: ['real-id'] }) };
  const cited = await answerQuestion({ userId: 'user', question: 'Question?' }, validProvider, async () => [{
    chunkId: 'real-id', documentId: 'doc-id', documentName: 'policy.txt', content: 'A verified excerpt.', pageNumber: null, similarity: 0.8, documentVersion: 1,
  }]);
  assert.equal(cited.citations[0]?.documentName, 'policy.txt');
  assert.equal('pageNumber' in cited.citations[0]!, false);
  assert.equal(cited.citations[0]?.excerpt, 'A verified excerpt.');
});
