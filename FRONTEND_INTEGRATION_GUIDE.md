# ViralLens Frontend Integration Guide

Base URL in development: `http://localhost:4000`. All responses are JSON except successful `204` responses. Send credentials on browser requests (`credentials: "include"` with `fetch`, or `withCredentials: true` with Axios). The API uses the HTTP-only `vl_token` cookie; frontend JavaScript must not read or store a JWT.

For cross-origin use, set `FRONTEND_ORIGIN` to the exact frontend origin. Production cookies require HTTPS. State-changing browser requests must carry that allowed `Origin`. The backend does not provide bearer-token auth.

## Common response and error formats

Successful JSON responses use the endpoint-specific shapes below. Errors generally use `{ "error": { "message": "..." } }`; validation errors may include `details: [{ "path": "...", "message": "..." }]`. Rate limit errors use the same `error.message` shape and include standard rate-limit headers. A `204` response has no body.

Common statuses: `400` invalid body/request or malformed upload; `401` missing/invalid session or invalid credentials; `403` disallowed request origin; `404` missing/unowned resource; `409` duplicate email or document operation conflict; `413` file too large; `415` unsupported or invalid document content; `422` valid request with unusable/empty document content; `429` rate limit or Gemini quota; `500` unexpected server error; `502` invalid Gemini response; `503` Gemini/Atlas unavailable or Atlas index missing/not ready. Do not display internal errors; the server does not return stack traces.

## Endpoints

| Method and URL | Auth | Request | Success |
|---|---|---|---|
| `POST /api/auth/register` | Public | JSON `{ "name": "Asha", "email": "asha@example.com", "password": "at-least-8-characters" }` | `201` `{ "user": { "id", "name", "email", "createdAt", "updatedAt" } }`; sets HTTP-only cookie |
| `POST /api/auth/login` | Public | JSON `{ "email": "asha@example.com", "password": "..." }` | `200` `{ "user": { "id", "name", "email", "createdAt", "updatedAt" } }`; sets cookie |
| `POST /api/auth/logout` | Public; clears current browser cookie | No body | `204`, no body |
| `GET /api/auth/me` | Required | No body | `200` `{ "user": { "id", "name", "email", "createdAt", "updatedAt" } }` |
| `POST /api/documents/upload` | Required | `multipart/form-data`, exactly one file field named `file`; PDF, DOCX, or UTF-8 TXT; max 10 MB | `201` `{ "document": Document }`; indexing completes synchronously before success |
| `GET /api/documents` | Required | No body | `200` `{ "documents": [Document, ...] }`, current user only |
| `GET /api/documents/:id` | Required | 24-character MongoDB document ID | `200` `{ "document": Document }`; other users' IDs return `404` |
| `DELETE /api/documents/:id` | Required | 24-character MongoDB document ID | `204`, no body; removes document, chunks, and stored files |
| `POST /api/chat/query` | Required | JSON `{ "question": "What does the handbook say?", "documentIds": ["24-character-id"] }`; `documentIds` is optional, unique, maximum 50 | `200` `{ "success": true, "answer": "...", "citations": [{ "documentId", "documentName", "pageNumber?", "chunkId", "excerpt" }] }` |

### Auth validation and errors

Registration requires a trimmed name (1–100 chars), valid email, and password of at least 8 chars and at most 72 UTF-8 bytes. Extra fields are rejected. Duplicate email returns `409`. Invalid fields return `400`. Login with invalid credentials returns `401` with a generic message. Auth attempts are limited to 10 per 15 minutes per IP (`429`). Password hashes are never in responses.

### Document response shape

`Document` currently serializes MongoDB document metadata including `_id`, `userId`, `originalName`, `storedName`, `mimeType`, `fileSize`, `status`, `version`, `activeVersion`, `checksum`, `createdAt`, and `updatedAt`. `processingError` and `__v` are omitted. The frontend should display `originalName`, `status`, `version`, and dates, and should not rely on `storedName`, `checksum`, or `userId`; no download URL or document-content API exists.

Uploads may return `413` for over 10 MB, `415` for unsupported/malformed type, `422` for no extractable text, `429` for the per-user 5/hour limit, `502` for invalid embedding output, or `503` if Gemini is unavailable/unconfigured. Replacement is available at `POST /api/documents/:id/replace` using the same multipart form and auth; it returns `{ "document": Document }` after activation, `404` for unowned documents, `409` for another document operation in progress, and keeps the current active version if indexing fails.

### Chat behavior

Question is required, trimmed, 1–2000 chars; extra fields and invalid/duplicate document IDs return `400`. Questions are limited to 10 per authenticated user per minute (`429`). A document ID not owned by the user returns `404`. If no relevant chunks exist, the endpoint returns `200` with an abstention answer and an empty citation list. Citation page numbers are included only for PDF chunks. Current chat queries are stateless; no chat history APIs exist. Until the Atlas index is created and queryable, requests return `503`.

## Frontend notes

- Keep session state by calling `/api/auth/me` on app startup; a refresh preserves the cookie session.
- Use `credentials: "include"` on every API call that needs or changes the session.
- Treat `401` as signed out, `404` as missing/unavailable (including unowned documents), and `429`/`503` as retryable with a user-facing message.
- Polling is not required for document processing because upload returns only after synchronous indexing succeeds or fails. On processing failure, upload responds with an error; the document may remain with `failed` status for retry/replacement or deletion.
- Do not show document text, embeddings, filesystem names, or Gemini credentials in client state/logs.
- The API response contract has no pagination and chat has no persistence/history. These need design before implementing document-scale lists or conversation history.
