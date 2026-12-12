import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000').refine((value) => {
    const url = new URL(value);
    return url.origin === value;
  }, 'FRONTEND_ORIGIN must contain only an origin'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required').refine((value) => {
    try { return ['mongodb:', 'mongodb+srv:'].includes(new URL(value).protocol); } catch { return false; }
  }, 'MONGODB_URI must be a valid MongoDB connection URI'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must contain at least 32 characters'),
  JWT_EXPIRES_IN: z.string().regex(/^\d+[smhd]$/, 'Use a duration such as 30m, 12h, or 7d').default('7d'),
  UPLOAD_DIR: z.string().trim().min(1).default('./uploads'),
  GEMINI_API_KEY: z.preprocess((value) => typeof value === 'string' && !value.trim() ? undefined : value, z.string().trim().min(1).optional()),
  GEMINI_CHAT_MODEL: z.string().trim().min(1).default('gemini-3.8-flash'),
  GEMINI_EMBEDDING_MODEL: z.string().trim().min(1).default('gemini-embedding-001'),
  GEMINI_EMBEDDING_DIMENSIONS: z.coerce.number().int().min(128).max(3072).default(3072),
  VECTOR_INDEX_NAME: z.string().trim().min(1).default('vector_index'),
  RAG_CHAT_REQUESTS_PER_MINUTE: z.coerce.number().int().positive().default(10),
  RAG_UPLOADS_PER_HOUR: z.coerce.number().int().positive().default(5),
  RAG_EMBEDDING_CONCURRENCY: z.coerce.number().int().positive().max(8).default(2),
  RAG_EMBEDDING_BATCH_SIZE: z.coerce.number().int().positive().max(100).default(16),
  RAG_CHUNK_TARGET_TOKENS: z.coerce.number().int().positive().default(800),
  RAG_CHUNK_OVERLAP_TOKENS: z.coerce.number().int().nonnegative().default(120),
  RAG_TOP_K: z.coerce.number().int().positive().max(20).default(8),
  RAG_MIN_SIMILARITY: z.coerce.number().min(0).max(1).default(0.45),
  RAG_MAX_CONTEXT_CHARS: z.coerce.number().int().positive().default(30_000),
});

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
