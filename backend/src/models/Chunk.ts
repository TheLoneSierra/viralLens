import { Schema, model, type InferSchemaType } from 'mongoose';

const chunkSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true },
  content: { type: String, required: true },
  embedding: { type: [Number], required: true, select: false },
  embeddingModel: { type: String, required: true },
  pageNumber: { type: Number, default: null },
  chunkIndex: { type: Number, required: true, min: 0 },
  documentVersion: { type: Number, required: true, min: 1 },
  isActiveVersion: { type: Boolean, required: true, default: false },
}, { timestamps: true });

chunkSchema.index({ userId: 1, documentId: 1, documentVersion: 1, chunkIndex: 1 }, { unique: true });
chunkSchema.index({ userId: 1, documentId: 1, isActiveVersion: 1, documentVersion: 1 });

export type ChunkRecord = InferSchemaType<typeof chunkSchema>;
export const Chunk = model('Chunk', chunkSchema);
