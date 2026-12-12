export type PublicUser = {
  id: string;
  name: string;
  email: string;
  createdAt: string;
  updatedAt: string;
};

export type DocumentStatus = 'uploading' | 'processing' | 'ready' | 'failed' | 'deleting';

export type ViralDocument = {
  _id: string;
  originalName: string;
  mimeType: string;
  fileSize: number;
  status: DocumentStatus;
  version: number;
  activeVersion: number;
  createdAt: string;
  updatedAt: string;
};

export type Citation = {
  documentId: string;
  documentName: string;
  pageNumber?: number;
  chunkId: string;
  excerpt: string;
};

export type ChatResponse = {
  success: true;
  answer: string;
  citations: Citation[];
};

export type ApiEnvelope<T> = { [key: string]: T };
