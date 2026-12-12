import type { ChatResponse, PublicUser, ViralDocument } from './types';

// In production, use the same-origin /api rewrite so browsers don't block the
// HttpOnly session cookie as a third-party cookie. Development calls the API directly.
const API_URL = process.env.NODE_ENV === 'production'
  ? ''
  : (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly details?: unknown) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      credentials: 'include',
      headers: {
        ...(init.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...init.headers,
      },
    });
  } catch {
    throw new ApiError('Could not connect to ViralLens. Check that the API is running.', 0);
  }

  if (response.status === 204) return undefined as T;
  const payload = await response.json().catch(() => null) as { error?: { message?: string; details?: unknown } } | null;
  if (!response.ok) {
    throw new ApiError(payload?.error?.message || 'Something went wrong. Please try again.', response.status, payload?.error?.details);
  }
  return payload as T;
}

export const api = {
  register: (input: { name: string; email: string; password: string }) =>
    request<{ user: PublicUser }>('/api/auth/register', { method: 'POST', body: JSON.stringify(input) }),
  login: (input: { email: string; password: string }) =>
    request<{ user: PublicUser }>('/api/auth/login', { method: 'POST', body: JSON.stringify(input) }),
  logout: () => request<void>('/api/auth/logout', { method: 'POST' }),
  me: () => request<{ user: PublicUser }>('/api/auth/me'),
  documents: () => request<{ documents: ViralDocument[] }>('/api/documents'),
  upload: (file: File) => {
    const body = new FormData();
    body.append('file', file);
    return request<{ document: ViralDocument }>('/api/documents/upload', { method: 'POST', body });
  },
  deleteDocument: (id: string) => request<void>(`/api/documents/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  query: (input: { question: string; documentIds?: string[] }) =>
    request<ChatResponse>('/api/chat/query', { method: 'POST', body: JSON.stringify(input) }),
};

export function humanizeApiError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 413) return 'That file is larger than 10 MB. Choose a smaller document.';
    if (error.status === 415) return 'This file could not be read. Upload a valid PDF, DOCX, or TXT file.';
    if (error.status === 429) return 'You have reached the current request limit. Please try again in a little while.';
    if (error.status === 503) return 'The document intelligence service is temporarily unavailable. Please try again shortly.';
    return error.message;
  }
  return 'Something went wrong. Please try again.';
}
