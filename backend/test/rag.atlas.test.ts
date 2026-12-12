import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { after, before, test } from 'node:test';
import { connectDatabase } from '../src/config/db';
import { env } from '../src/config/env';
import { Chunk } from '../src/models/Chunk';
import { Document } from '../src/models/Document';
import { DocumentVersion } from '../src/models/DocumentVersion';
import { EmbeddingCache } from '../src/models/EmbeddingCache';
import { User } from '../src/models/User';
import { AppError } from '../src/utils/errors';
import type { AIProvider } from '../src/services/aiProvider';
import { createUpload, deleteForUser, replaceDocument } from '../src/services/documentService';
import { ensureVectorIndex } from '../src/services/vectorRetrievalService';

const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR);

before(async () => { await connectDatabase(); });
after(async () => { await mongoose.disconnect(); });

function uploadFile(name: string, text: string): Express.Multer.File {
  const buffer = Buffer.from(text, 'utf8');
  return { fieldname: 'file', originalname: name, encoding: '7bit', mimetype: 'text/plain', size: buffer.length, buffer, destination: '', filename: '', path: '' } as Express.Multer.File;
}

function workingProvider(): AIProvider {
  return {
    embeddingModel: env.GEMINI_EMBEDDING_MODEL,
    embeddingDimensions: env.GEMINI_EMBEDDING_DIMENSIONS,
    generateEmbedding: async () => Array(env.GEMINI_EMBEDDING_DIMENSIONS).fill(0.01),
    generateEmbeddings: async (texts) => texts.map(() => Array(env.GEMINI_EMBEDDING_DIMENSIONS).fill(0.01)),
    generateAnswer: async () => ({ answer: 'test-only answer', sourceChunkIds: [] }),
  };
}

async function withTestUser(run: (userId: string) => Promise<void>): Promise<void> {
  const user = await User.create({ name: 'RAG phase two integration', email: `rag-${randomUUID()}@example.test`, passwordHash: 'test-only-hash' });
  try { await run(String(user._id)); }
  finally {
    const documents = await Document.find({ userId: user._id }).select('_id storedName checksum');
    const documentIds = documents.map((document) => document._id);
    const versions = await DocumentVersion.find({ userId: user._id }).select('storedName checksum');
    const names = new Set([...documents.map((document) => document.storedName), ...versions.map((version) => version.storedName)].filter(Boolean));
    for (const storedName of names) await rm(path.resolve(uploadRoot, storedName), { force: true });
    await Chunk.deleteMany({ userId: user._id });
    await DocumentVersion.deleteMany({ userId: user._id });
    await EmbeddingCache.deleteMany({ userId: user._id });
    await Document.deleteMany({ _id: { $in: documentIds } });
    await User.deleteOne({ _id: user._id });
  }
}

test('Atlas ingestion activates new versions atomically, preserves old version on failure, and deletes files/chunks', { timeout: 90_000 }, async () => {
  await withTestUser(async (userId) => {
    const first = await createUpload(userId, uploadFile('policy.txt', 'First active policy says leave is 20 days.'), workingProvider());
    assert.equal(first.status, 'ready');
    assert.equal(first.version, 1);
    assert.equal(first.activeVersion, 1);
    const firstPath = path.resolve(uploadRoot, first.storedName);
    assert.ok(existsSync(firstPath));
    const firstChunks = await Chunk.find({ documentId: first._id, documentVersion: 1 }).select('+embedding');
    assert.ok(firstChunks.length > 0);
    assert.ok(firstChunks.every((chunk) => chunk.isActiveVersion));
    assert.ok(firstChunks.every((chunk) => chunk.embedding.length === env.GEMINI_EMBEDDING_DIMENSIONS));

    let signalStarted!: () => void;
    let release!: () => void;
    const started = new Promise<void>((resolve) => { signalStarted = resolve; });
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const slowProvider: AIProvider = { ...workingProvider(), generateEmbeddings: async (texts) => { signalStarted(); await gate; return texts.map(() => Array(env.GEMINI_EMBEDDING_DIMENSIONS).fill(0.02)); } };
    const replacementPromise = replaceDocument(userId, String(first._id), uploadFile('policy-v2.txt', 'Second policy version says leave is 25 days.'), slowProvider);
    await started;
    const duringProcessing = await Document.findById(first._id);
    assert.equal(duringProcessing?.status, 'processing');
    assert.equal(duringProcessing?.activeVersion, 1);
    assert.ok((await Chunk.find({ documentId: first._id, documentVersion: 1, isActiveVersion: true })).length > 0);
    release();
    const second = await replacementPromise;
    assert.equal(second.status, 'ready');
    assert.equal(second.version, 2);
    assert.equal(second.activeVersion, 2);
    assert.equal(existsSync(firstPath), false);
    assert.equal(await Chunk.countDocuments({ documentId: first._id, documentVersion: 1 }), 0);
    assert.ok((await Chunk.find({ documentId: first._id, documentVersion: 2 })).every((chunk) => chunk.isActiveVersion));

    const beforeFailedReplace = second.storedName;
    const failedProvider: AIProvider = { ...workingProvider(), generateEmbeddings: async () => { throw new Error('simulated provider outage'); } };
    await assert.rejects(replaceDocument(userId, String(first._id), uploadFile('policy-v3.txt', 'Unactivated candidate version.'), failedProvider));
    const afterFailure = await Document.findById(first._id);
    assert.equal(afterFailure?.status, 'ready');
    assert.equal(afterFailure?.activeVersion, 2);
    assert.equal(afterFailure?.storedName, beforeFailedReplace);
    assert.ok((await Chunk.find({ documentId: first._id, documentVersion: 2, isActiveVersion: true })).length > 0);
    assert.equal(await Chunk.countDocuments({ documentId: first._id, documentVersion: 3 }), 0);

    await deleteForUser(userId, String(first._id));
    assert.equal(await Document.findById(first._id), null);
    assert.equal(await Chunk.countDocuments({ documentId: first._id }), 0);
    assert.equal(await DocumentVersion.countDocuments({ documentId: first._id }), 0);
    assert.equal(existsSync(path.resolve(uploadRoot, beforeFailedReplace)), false);
  });
});

test('Atlas failed initial ingestion removes partial chunks, records failure, and retains retry file', { timeout: 60_000 }, async () => {
  await withTestUser(async (userId) => {
    const failingProvider: AIProvider = { ...workingProvider(), generateEmbeddings: async () => { throw new Error('simulated provider outage'); } };
    await assert.rejects(createUpload(userId, uploadFile('retry-me.txt', 'Content for a retry after indexing failure.'), failingProvider));
    const failed = await Document.findOne({ userId, originalName: 'retry-me.txt' });
    assert.ok(failed);
    assert.equal(failed.status, 'failed');
    assert.equal(failed.activeVersion, 0);
    assert.equal(await Chunk.countDocuments({ documentId: failed._id }), 0);
    const version = await DocumentVersion.findOne({ documentId: failed._id, version: 1 });
    assert.equal(version?.status, 'failed');
    assert.ok(existsSync(path.resolve(uploadRoot, failed.storedName)));
    await deleteForUser(userId, String(failed._id));
    assert.equal(existsSync(path.resolve(uploadRoot, failed.storedName)), false);
  });
});

test('Atlas chunk records remain isolated by the authenticated owner ID', { timeout: 60_000 }, async () => {
  await withTestUser(async (userAId) => {
    const userB = await User.create({ name: 'RAG phase two integration B', email: `rag-${randomUUID()}@example.test`, passwordHash: 'test-only-hash' });
    try {
      const docA = await createUpload(userAId, uploadFile('a.txt', 'Only user A can retrieve this text.'), workingProvider());
      const docB = await createUpload(String(userB._id), uploadFile('b.txt', 'Only user B can retrieve this text.'), workingProvider());
      assert.ok(await Chunk.countDocuments({ userId: userAId, documentId: docA._id }));
      assert.ok(await Chunk.countDocuments({ userId: userB._id, documentId: docB._id }));
      assert.equal(await Chunk.countDocuments({ userId: userAId, documentId: docB._id }), 0);
      assert.equal(await Chunk.countDocuments({ userId: userB._id, documentId: docA._id }), 0);
      assert.equal(await Document.countDocuments({ userId: userAId, _id: docB._id }), 0);
      assert.equal(await Document.countDocuments({ userId: userB._id, _id: docA._id }), 0);
    } finally {
      const docs = await Document.find({ userId: userB._id }).select('_id storedName');
      const versions = await DocumentVersion.find({ userId: userB._id }).select('storedName');
      for (const name of new Set([...docs.map((doc) => doc.storedName), ...versions.map((version) => version.storedName)].filter(Boolean))) await rm(path.resolve(uploadRoot, name), { force: true });
      await Chunk.deleteMany({ userId: userB._id });
      await DocumentVersion.deleteMany({ userId: userB._id });
      await EmbeddingCache.deleteMany({ userId: userB._id });
      await Document.deleteMany({ userId: userB._id });
      await User.deleteOne({ _id: userB._id });
    }
  });
});

test('Atlas vector_index is available and ready for real retrieval', { timeout: 30_000 }, async (context) => {
  const indexes = await Chunk.collection.listSearchIndexes(env.VECTOR_INDEX_NAME).toArray();
  if (!indexes.length) {
    await assert.rejects(ensureVectorIndex(), (error) => error instanceof AppError && error.statusCode === 503 && error.message.includes('missing'));
    context.skip(`Atlas index ${env.VECTOR_INDEX_NAME} is not configured; real vector retrieval requires manual index setup`);
    return;
  }
  const index = indexes[0] as { type?: string; queryable?: boolean; status?: string };
  assert.equal(index.type, 'vectorSearch');
  assert.notEqual(index.queryable, false);
  assert.notEqual(String(index.status ?? '').toUpperCase(), 'FAILED');
  await ensureVectorIndex();
});
