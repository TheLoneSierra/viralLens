import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import mongoose from 'mongoose';
import { app } from '../src/app';
import { connectDatabase } from '../src/config/db';
import { env } from '../src/config/env';
import { Chunk } from '../src/models/Chunk';
import { Document } from '../src/models/Document';
import { DocumentVersion } from '../src/models/DocumentVersion';
import { EmbeddingCache } from '../src/models/EmbeddingCache';
import { User } from '../src/models/User';
import { geminiProvider } from '../src/services/geminiProvider';
import { retrieveChunks, ensureVectorIndex } from '../src/services/vectorRetrievalService';
import { AppError } from '../src/utils/errors';

const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);
const answers: Array<{ question: string; answer: string; citations: Array<{ documentName: string; pageNumber?: number; chunkId: string; excerpt: string }> }> = [];

function escapePdfText(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('(', '\\(').replaceAll(')', '\\)');
}

function makePdf(pages: string[]): Buffer {
  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ];
  const fontObject = 3 + pages.length * 2;
  for (let i = 0; i < pages.length; i++) {
    const pageObject = 3 + i * 2;
    const stream = `BT /F1 12 Tf 35 95 Td (${escapePdfText(pages[i]!)}) Tj ET`;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 140] /Resources << /Font << /F1 ${fontObject} 0 R >> >> /Contents ${pageObject + 1} 0 R >>`);
    objects.push(`<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`);
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf);
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf);
}

function uploadFile(name: string, buffer: Buffer): Express.Multer.File {
  return { fieldname: 'file', originalname: name, encoding: '7bit', mimetype: 'application/pdf', size: buffer.length, buffer, destination: '', filename: '', path: '' } as Express.Multer.File;
}

async function cleanUser(userId: mongoose.Types.ObjectId | string): Promise<void> {
  const docs = await Document.find({ userId }).select('_id storedName');
  const versions = await DocumentVersion.find({ userId }).select('storedName');
  for (const storedName of new Set([...docs.map((doc) => doc.storedName), ...versions.map((version) => version.storedName)].filter(Boolean))) {
    await rm(path.resolve(uploadRoot, storedName), { force: true });
  }
  await Chunk.deleteMany({ userId });
  await DocumentVersion.deleteMany({ userId });
  await EmbeddingCache.deleteMany({ userId });
  await Document.deleteMany({ userId });
  await User.deleteOne({ _id: userId });
}

async function cleanUserWithRetry(userId: mongoose.Types.ObjectId | string): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await cleanUser(userId);
      if (await User.exists({ _id: userId })) throw new Error('test user still exists after cleanup');
      return;
    } catch (error) {
      lastError = error;
      await mongoose.disconnect().catch(() => undefined);
      if (attempt < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1_500));
        await connectDatabase();
      }
    }
  }
  throw lastError;
}

async function retrieveAfterIndexing(params: Parameters<typeof retrieveChunks>[0]) {
  const deadline = Date.now() + 60_000;
  let results = await retrieveChunks(params);
  while (!results.length && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 2_000));
    results = await retrieveChunks(params);
  }
  return results;
}

async function main(): Promise<void> {
  assert.ok(env.GEMINI_API_KEY, 'GEMINI_API_KEY must be configured for live integration tests');
  assert.equal(env.GEMINI_CHAT_MODEL, 'gemini-3.8-flash');
  assert.equal(env.GEMINI_EMBEDDING_MODEL, 'gemini-embedding-001');
  assert.equal(env.GEMINI_EMBEDDING_DIMENSIONS, 1536);

  let userAId: string | undefined;
  let userBId: string | undefined;
  const createdUserIds: string[] = [];
  let cookieA: string | undefined;
  let cookieB: string | undefined;
  let documentAId: string | undefined;
  let documentBId: string | undefined;
  let documentAName = 'live-rag-handbook.pdf';
  let documentAStatus = 'unknown';
  let fileA: string | undefined;
  let server: Server | undefined;
  let deletedAndVerified = false;
  let cleanupFailed = false;
  try {
    await connectDatabase();
    await ensureVectorIndex();
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve, reject) => { server!.once('listening', resolve); server!.once('error', reject); });
    const baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const origin = env.FRONTEND_ORIGIN;

    async function registerLiveUser(label: string): Promise<{ id: string; cookie: string }> {
      const response = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Origin: origin },
        body: JSON.stringify({ name: `Live RAG ${label}`, email: `rag-live-${label.toLowerCase().replace(/[^a-z0-9]/g, '')}-${randomUUID()}@example.com`, password: `Live-RAG-${randomUUID()}-safe` }),
      });
      const body = await response.json() as { user?: { id?: string }; error?: { message?: string; details?: unknown } };
      if (body.user?.id) createdUserIds.push(body.user.id);
      const cookieHeader = response.headers.get('set-cookie') ?? '';
      const token = /(?:^|,\s*)vl_token=([^;,]+)/.exec(cookieHeader)?.[1];
      assert.equal(response.status, 201, `test account registration returned ${response.status}: ${JSON.stringify(body.error ?? {})}`);
      assert.ok(body.user?.id);
      assert.ok(token, 'registration must set the HTTP-only session cookie');
      return { id: body.user.id, cookie: `vl_token=${token}` };
    }

    async function uploadThroughApi(cookie: string, name: string, buffer: Buffer): Promise<{ id: string; status: string; storedName: string }> {
      const form = new FormData();
      form.set('file', new Blob([new Uint8Array(buffer)], { type: 'application/pdf' }), name);
      const response = await fetch(`${baseUrl}/api/documents/upload`, { method: 'POST', headers: { Cookie: cookie, Origin: origin }, body: form });
      const body = await response.json() as { document?: { _id?: string; status?: string; storedName?: string }; error?: { message?: string } };
      assert.equal(response.status, 201, `PDF upload returned ${response.status}: ${body.error?.message ?? 'unknown error'}`);
      assert.ok(body.document?._id);
      assert.equal(body.document.status, 'ready');
      return { id: body.document._id, status: body.document.status!, storedName: body.document.storedName! };
    }

    async function queryThroughApi(cookie: string, question: string, documentId: string): Promise<{ success: boolean; answer: string; citations: Array<{ documentId: string; documentName: string; pageNumber?: number; chunkId: string; excerpt: string }> }> {
      const response = await fetch(`${baseUrl}/api/chat/query`, {
        method: 'POST',
        headers: { Cookie: cookie, Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ question, documentIds: [documentId] }),
      });
      const body = await response.json() as { success?: boolean; answer?: string; citations?: Array<{ documentId: string; documentName: string; pageNumber?: number; chunkId: string; excerpt: string }>; error?: { message?: string } };
      assert.equal(response.status, 200, `chat endpoint returned ${response.status}: ${body.error?.message ?? 'unknown error'}`);
      assert.equal(body.success, true);
      assert.ok(body.answer);
      assert.ok(Array.isArray(body.citations));
      return body as { success: boolean; answer: string; citations: Array<{ documentId: string; documentName: string; pageNumber?: number; chunkId: string; excerpt: string }> };
    }

    const accountA = await registerLiveUser('User A');
    userAId = accountA.id;
    cookieA = accountA.cookie;
    const accountB = await registerLiveUser('User B');
    userBId = accountB.id;
    cookieB = accountB.cookie;

    const pdfA = makePdf([
      'ViralLens test handbook. Annual leave entitlement is exactly 24 days per calendar year.',
      'Expense reimbursement requests must be submitted within 30 calendar days after purchase.',
      'The support escalation contact is Maya Patel. The office maintenance closure is on 14 August.',
    ]);
    const uploadedA = await uploadThroughApi(cookieA, documentAName, pdfA);
    documentAId = uploadedA.id;
    documentAStatus = uploadedA.status;
    fileA = path.resolve(uploadRoot, uploadedA.storedName);
    const documentA = await Document.findById(documentAId);
    assert.equal(documentA?.activeVersion, 1);
    assert.ok(existsSync(fileA));

    const persistedChunks = await Chunk.find({ userId: userAId, documentId: documentAId }).select('+embedding');
    assert.ok(persistedChunks.length >= 3);
    assert.ok(persistedChunks.every((chunk) => chunk.embedding.length === 1536 && chunk.isActiveVersion && chunk.documentVersion === 1));
    assert.deepEqual([...new Set(persistedChunks.map((chunk) => chunk.pageNumber))].sort(), [1, 2, 3]);

    const vector = await geminiProvider.generateEmbedding('What is the annual leave entitlement?', 'query');
    assert.equal(vector.length, 1536);
    const retrieved = await retrieveAfterIndexing({ userId: userAId, queryVector: vector, documentIds: [documentAId] });
    assert.ok(retrieved.length > 0, 'actual Atlas $vectorSearch returned relevant chunks');
    assert.ok(retrieved.every((chunk) => chunk.documentId === documentAId && chunk.documentVersion === 1));
    assert.ok(retrieved.some((chunk) => /24 days/.test(chunk.content)));

    const questions = [
      { question: 'How many annual leave days are provided each calendar year?', expected: /24/, page: 1 },
      { question: 'How long do employees have to submit an expense reimbursement?', expected: /30/, page: 2 },
      { question: 'Who is the support escalation contact?', expected: /Maya Patel/i, page: 3 },
    ];
    for (const item of questions) {
      const result = await queryThroughApi(cookieA, item.question, documentAId);
      assert.match(result.answer, item.expected, `Gemini answer should be grounded for: ${item.question}`);
      assert.ok(result.citations.length > 0, `answer must cite retrieved chunks for: ${item.question}`);
      for (const citation of result.citations) {
        assert.equal(citation.documentId, documentAId);
        assert.equal(citation.documentName, documentAName);
        assert.equal(citation.pageNumber, item.page);
        assert.ok(persistedChunks.some((chunk) => String(chunk._id) === citation.chunkId));
      }
      answers.push({ question: item.question, answer: result.answer, citations: result.citations });
    }

    const absent = await queryThroughApi(cookieA, 'What is the employee cafeteria menu for Friday?', documentAId);
    assert.match(absent.answer, /not contain enough information/i);
    assert.equal(absent.citations.length, 0);
    answers.push({ question: 'What is the employee cafeteria menu for Friday?', answer: absent.answer, citations: absent.citations });

    const pdfB = makePdf(['User B document. Their unique project name is Blue Heron.']);
    const uploadedB = await uploadThroughApi(cookieB, 'user-b-private.pdf', pdfB);
    documentBId = uploadedB.id;
    const userBVector = await geminiProvider.generateEmbedding('What is the annual leave entitlement?', 'query');
    const userBRetrieved = await retrieveAfterIndexing({ userId: userBId, queryVector: userBVector });
    assert.ok(userBRetrieved.length > 0);
    assert.ok(userBRetrieved.every((chunk) => chunk.documentId === documentBId));
    assert.ok(userBRetrieved.every((chunk) => !chunk.content.includes('24 days')));
    const foreignChatResponse = await fetch(`${baseUrl}/api/chat/query`, {
      method: 'POST',
      headers: { Cookie: cookieB, Origin: origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'How many annual leave days?', documentIds: [documentAId] }),
    });
    assert.equal(foreignChatResponse.status, 404, 'chat API must not allow user B to query user A document IDs');
    await assert.rejects(
      retrieveChunks({ userId: userBId, queryVector: userBVector, documentIds: [documentAId] }),
      (error) => error instanceof AppError && error.statusCode === 404,
    );

    const docAId = new mongoose.Types.ObjectId(documentAId);
    const fileAPath = fileA;
    const deleteResponse = await fetch(`${baseUrl}/api/documents/${documentAId}`, { method: 'DELETE', headers: { Cookie: cookieA, Origin: origin } });
    assert.equal(deleteResponse.status, 204);
    assert.equal(existsSync(fileAPath), false);
    assert.equal(await Document.exists({ _id: docAId }), null);
    assert.equal(await Chunk.countDocuments({ documentId: docAId }), 0);
    assert.equal(await DocumentVersion.countDocuments({ documentId: docAId }), 0);
    deletedAndVerified = true;

    process.stdout.write(`${JSON.stringify({
      result: 'PASS',
      configuration: { chatModel: env.GEMINI_CHAT_MODEL, embeddingModel: env.GEMINI_EMBEDDING_MODEL, dimensions: env.GEMINI_EMBEDDING_DIMENSIONS, vectorIndex: env.VECTOR_INDEX_NAME },
      upload: { status: documentAStatus, pages: [...new Set(persistedChunks.map((chunk) => chunk.pageNumber))].sort(), chunks: persistedChunks.length, storedVectors: persistedChunks.every((chunk) => chunk.embedding.length === 1536) },
      vectorSearch: { actualAtlasSearch: true, results: retrieved.length, topSources: retrieved.map((chunk) => ({ page: chunk.pageNumber, score: Number(chunk.similarity.toFixed(4)) })) },
      answers,
      isolation: { userBDocumentsOnly: userBRetrieved.every((chunk) => chunk.documentId === documentBId), foreignChatRequest: foreignChatResponse.status, foreignRetrievalRequest: '404' },
      deletion: { fileRemoved: !existsSync(fileAPath), documentRemoved: (await Document.exists({ _id: docAId })) === null, chunksRemoved: (await Chunk.countDocuments({ documentId: docAId })) === 0 },
    })}\n`);
  } finally {
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
    for (const userId of new Set(createdUserIds)) {
      await cleanUserWithRetry(userId).catch((error) => {
        cleanupFailed = true;
        process.stderr.write(`Test account cleanup incomplete: ${error instanceof Error ? error.message : 'unknown error'}\n`);
      });
    }
    await mongoose.disconnect().catch(() => undefined);
  }
  assert.ok(deletedAndVerified, 'document deletion was verified before cleanup');
  assert.equal(cleanupFailed, false, 'all test accounts and their data must be removed');
}

main().catch((error: unknown) => {
  process.stderr.write(`Live RAG integration failed: ${error instanceof Error ? error.message : 'unknown error'}\n`);
  process.exitCode = 1;
});
