import { Schema, model, Types } from 'mongoose';

interface IDocument {
  userId: Types.ObjectId;
  originalName: string;
  storedName: string;
  mimeType: string;
  fileSize: number;
  status: 'uploading' | 'processing' | 'ready' | 'failed' | 'deleting';
  version: number;
  activeVersion: number;
  checksum: string;
  processingError?: string;
}

const documentSchema = new Schema<IDocument>({
  userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  originalName: { type: String, required: true },
  storedName: { type: String, required: true, unique: true },
  mimeType: { type: String, required: true },
  fileSize: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ['uploading', 'processing', 'ready', 'failed', 'deleting'], required: true, default: 'uploading' },
  version: { type: Number, required: true, default: 1 },
  activeVersion: { type: Number, required: true, default: 0 },
  checksum: { type: String, required: true },
  processingError: { type: String, select: false },
}, { timestamps: true, toJSON: { transform: (_doc, ret) => { const result = ret as unknown as Record<string, unknown>; delete result.processingError; delete result.__v; return result; } } });

export const Document = model('Document', documentSchema);
