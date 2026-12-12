# ViralLens

ViralLens is a Chat With Your Documents MVP. The backend provides MongoDB persistence, cookie based authentication, private document uploads, Gemini embeddings and answers, and MongoDB Atlas Vector Search retrieval. The existing Next.js app lives in `frontend/` and is not changed by backend setup.

## Requirements

- Node.js 22+
- MongoDB Atlas database and a connection string with network access configured

## Frontend setup

The Next.js application lives in `frontend/`. Run the backend in one terminal and the frontend in another:

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

The app opens at `http://localhost:3000`. Set `NEXT_PUBLIC_API_URL` in `frontend/.env.local` to the backend origin. Its example default is `http://localhost:4000`; if `PORT` in your local `backend/.env` differs, update the URL to match. Set backend `FRONTEND_ORIGIN=http://localhost:3000`. In production, the browser calls the frontend's same-origin `/api` route and Next.js rewrites it to the backend origin in `NEXT_PUBLIC_API_URL`, avoiding third-party cookie blocking across hosting providers. Set the backend `FRONTEND_ORIGIN` to the exact deployed frontend origin and use HTTPS.

Frontend checks and commands: `npm run build`, `npm run lint`, `npm run typecheck`, and `npm run start` (after a successful build). See [`frontend/README.md`](frontend/README.md) for page behavior, chat limitations and provider privacy notes.

## Backend setup

```powershell
cd backend
Copy-Item .env.example .env
npm install
```

Set `MONGODB_URI` and `JWT_SECRET` in `backend/.env`. Use a random JWT secret with at least 32 characters. Start in development with `npm run dev`; create a production build with `npm run build` and run it with `npm start`. The API listens on port 4000 by default. It does not listen until MongoDB is reachable.

Set `GEMINI_API_KEY` from Google AI Studio in `backend/.env` to enable extraction indexing and chat. Without it, existing non-RAG routes can start, while indexing/query requests return a configuration error. Create the Atlas Vector Search index described below before querying.

## Environment variables

| Name | Purpose | Default |
| --- | --- | --- |
| `NODE_ENV` | Runtime mode | `development` |
| `PORT` | API port | `4000` |
| `FRONTEND_ORIGIN` | Allowed credentialed browser origin | `http://localhost:3000` |
| `MONGODB_URI` | MongoDB connection string | Required |
| `JWT_SECRET` | JWT signing secret (32+ characters) | Required |
| `JWT_EXPIRES_IN` | JWT lifetime | `7d` |
| `UPLOAD_DIR` | Private file storage path, relative to backend working directory | `./uploads` |
| `GEMINI_API_KEY` | Server only Google Gemini API key | Required for indexing and chat |
| `GEMINI_CHAT_MODEL` | Gemini Flash answer model | `gemini-3.8-flash` |
| `GEMINI_EMBEDDING_MODEL` | Embedding model | `gemini-embedding-001` |
| `GEMINI_EMBEDDING_DIMENSIONS` | Explicit vector size (128–3072; recommended 768, 1536, 3072) | `1536` |
| `VECTOR_INDEX_NAME` | Atlas Vector Search index on `chunks` | `vector_index` |
| `RAG_CHAT_REQUESTS_PER_MINUTE` | Authenticated chat requests per user per minute | `10` |
| `RAG_UPLOADS_PER_HOUR` | Authenticated uploads/replacements per user per hour | `5` |
| `RAG_EMBEDDING_CONCURRENCY` | In-process concurrent embedding batches | `2` |
| `RAG_EMBEDDING_BATCH_SIZE` | Texts per Gemini embedding request (max 100) | `16` |
| `RAG_CHUNK_TARGET_TOKENS` | Approximate chunk target | `800` |
| `RAG_CHUNK_OVERLAP_TOKENS` | Approximate chunk overlap | `120` |
| `RAG_TOP_K` | Retrieved chunks per question | `8` |
| `RAG_MIN_SIMILARITY` | Minimum Atlas vector score retained | `0.45` |
| `RAG_MAX_CONTEXT_CHARS` | Maximum retrieved context sent to Gemini | `30000` |

In production, serve the frontend and API over HTTPS and configure the frontend origin exactly. Production auth cookies use `Secure` and `SameSite=None` to support a separate frontend origin; state-changing requests with an `Origin` header must match `FRONTEND_ORIGIN`. Development cookies use `SameSite=Lax`.

## API

All API responses use JSON unless noted. Authenticated endpoints use the `vl_token` HTTP-only cookie; clients making cross origin requests must send credentials.

| Method | Path | Access | Result |
| --- | --- | --- | --- |
| GET | `/api/health` | Public | API health |
| POST | `/api/auth/register` | Public | Creates account and session (`201`) |
| POST | `/api/auth/login` | Public | Creates session |
| POST | `/api/auth/logout` | Public | Clears session (`204`) |
| GET | `/api/auth/me` | Authenticated | Current public user |
| POST | `/api/documents/upload` | Authenticated | Multipart form field `file`; PDF, DOCX, or UTF-8 TXT up to 10 MB |
| POST | `/api/documents/:id/replace` | Authenticated | Multipart form field `file`; indexes a new version before activation |
| GET | `/api/documents` | Authenticated | Current user's documents |
| GET | `/api/documents/:id` | Authenticated | One owned document (`404` if absent or not owned) |
| DELETE | `/api/documents/:id` | Authenticated | Deletes record and stored file (`204`) |
| POST | `/api/chat/query` | Authenticated | JSON `{ "question": "...", "documentIds": [] }`; `documentIds` is optional |

Registration and login bodies use `name`, `email`, and `password` as applicable. Passwords must be at least 8 and at most 72 UTF-8 bytes. Authentication endpoints are rate limited to 10 requests per 15 minutes per IP; uploads and replacements are limited to 5 per hour per authenticated user, and chat to 10 per minute per authenticated user. Uploads are saved outside the public frontend directory under `backend/uploads` by default and named with random UUIDs. PDF.js extracts each PDF page separately, Mammoth extracts DOCX text, and TXT uploads must be valid UTF-8. SHA-256 checksums are stored with document metadata. MongoDB stores only a password hash; API responses omit extracted text and embeddings.

### Atlas Vector Search index

Create a MongoDB Vector Search index on the configured database's `chunks` collection. In Atlas, open **Search & Vector Search → Create Search Index → JSON Editor**, choose the `vectorSearch` index type, enter the name `vector_index`, then paste [backend/atlas/vector-index.json](backend/atlas/vector-index.json) as the definition. The provided index uses 1536 dimensions. If `GEMINI_EMBEDDING_DIMENSIONS` changes, update `numDimensions` in the index to the same value and rebuild the index. Wait until Atlas reports the index is queryable before using `/api/chat/query`.

The index prefilters by authenticated `userId`, `documentId`, active version, and `documentVersion`; application queries also recheck the owning document and active version after vector search. Do not add extracted content to the index definition's stored source. Google documents explicit `outputDimensionality` for `gemini-embedding-001` (128–3072, with 768, 1536, and 3072 recommended); this project configures 1536 and normalizes reduced-dimension vectors as required by that model's guidance. See [Gemini embedding dimensions](https://ai.google.dev/gemini-api/docs/embeddings).

### Gemini data privacy

Document text is sent to Google Gemini for embedding and to generate answers. It is not private from that external provider. Google's [Gemini API pricing page](https://ai.google.dev/gemini-api/docs/pricing) currently states that Free tier content may be used to improve Google products, while Paid tier content is not used for that purpose. Do not use Free tier with sensitive or confidential documents; review Google's current terms and data handling for your project before production.

## Architecture notes

`src/app.ts` configures Express middleware and routes. `src/server.ts` connects to MongoDB before listening. Controllers handle HTTP details; services own extraction, chunking, embeddings, indexing, retrieval, and answers. New versions remain inactive until all their chunks and embeddings have been stored. A MongoDB transaction activates the new version; retrieval filters and verifies that version and its owner. Deletion marks the document unavailable before removing chunks and private files. Rate limits use the in-memory default store, so deployments behind proxies or with multiple API instances should configure trusted proxy handling and a shared limiter store.

## Checks

From `backend/`, run `npm test`, `npm run typecheck`, and `npm run build`. With a dedicated test database, Gemini API key, and ready Atlas vector index configured, run `npm run test:live-rag` for the opt-in real upload, vector retrieval, chat, isolation, and deletion check. It creates random test accounts and cleans up their records and files.
