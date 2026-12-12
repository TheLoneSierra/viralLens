import { Schema, model } from 'mongoose';

const embeddingCacheSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  documentChecksum: { type: String, required: true },
  chunkIndex: { type: Number, required: true },
  chunkingVersion: { type: String, required: true },
  embeddingModel: { type: String, required: true },
  dimensions: { type: Number, required: true },
  embedding: { type: [Number], required: true },
}, { timestamps: true });

embeddingCacheSchema.index({ userId: 1, documentChecksum: 1, chunkIndex: 1, chunkingVersion: 1, embeddingModel: 1, dimensions: 1 }, { unique: true });

export const EmbeddingCache = model('EmbeddingCache', embeddingCacheSchema);
