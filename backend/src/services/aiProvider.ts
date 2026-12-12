export interface RetrievedContext {
  chunkId: string;
  content: string;
}

export interface GeneratedAnswer {
  answer: string;
  sourceChunkIds: string[];
}

export interface AIProvider {
  readonly embeddingModel: string;
  readonly embeddingDimensions: number;
  generateEmbedding(text: string, task: 'query' | 'document'): Promise<number[]>;
  generateEmbeddings(texts: string[]): Promise<number[][]>;
  generateAnswer(question: string, context: RetrievedContext[]): Promise<GeneratedAnswer>;
}
