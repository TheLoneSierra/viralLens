import { Schema, model, type InferSchemaType } from 'mongoose';

const documentVersionSchema = new Schema({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  documentId: { type: Schema.Types.ObjectId, ref: 'Document', required: true, index: true },
  version: { type: Number, required: true, min: 1 },
  originalName: { type: String, required: true },
  storedName: { type: String, required: true },
  mimeType: { type: String, required: true },
  fileSize: { type: Number, required: true, min: 0 },
  checksum: { type: String, required: true },
  status: { type: String, enum: ['processing', 'ready', 'failed'], required: true, default: 'processing' },
  processingError: { type: String, select: false },
}, { timestamps: true });

documentVersionSchema.index({ documentId: 1, version: 1 }, { unique: true });

export type DocumentVersionRecord = InferSchemaType<typeof documentVersionSchema>;
export const DocumentVersion = model('DocumentVersion', documentVersionSchema);
