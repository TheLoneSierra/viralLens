# ViralLens Final Backend Audit

Audit date: 2026-12-12 (Asia/Kolkata)

## 1. Overall status

The Phase 1 authentication and document endpoints are present. The complete live RAG path was exercised against the configured Gemini API and MongoDB Atlas Vector Search using a generated three-page PDF. Ingestion, actual `$vectorSearch`, grounded Gemini answers, citations, absent-answer abstention, user isolation, and deletion all passed. Chat is stateless and there is no chat history API.

**Verdict: READY FOR FRONTEND.** The configured Atlas index passed schema/readiness checks, actual vector queries returned chunks, and the complete answer/citation workflow passed live integration. Chat history and other listed limitations are outside the current API contract.

## 2. Tests actually executed

- `npm run build` — passed.
- `npm run typecheck` — passed for application and tests.
- `npm test` — 14 total: 14 passed, 0 failed, 0 skipped. Atlas index readiness passed against the configured `vector_index`.
- Live Gemini SDK check — passed: `gemini-embedding-001` returned exactly 1536 dimensions; `gemini-3.8-flash` returned structured answer output with its supplied source ID. No credentials are recorded here.
- Live PDF ingestion check — passed against MongoDB Atlas and Gemini: upload → PDF page extraction → chunking → real embeddings → chunk/document persistence; document reached `ready`; two chunks retained page numbers 1 and 2 and 1536-dimensional embeddings. Test account, metadata, chunks, and stored file were cleaned up.
- Final live RAG run — passed through the running Express API: actual registration/cookie auth, multipart upload, `POST /api/chat/query`, and document deletion. Against the actual Atlas `vector_index` and Gemini, a three-page PDF reached `ready`, stored three 1536-dimensional embeddings, and retained pages 1–3. Actual `$vectorSearch` returned three chunks with scores 0.8579 (page 1), 0.7619 (page 3), and 0.7475 (page 2).
- Gemini answers and validated citations from that live run:
  - “How many annual leave days are provided each calendar year?” → “Annual leave entitlement is exactly 24 days per calendar year.” Citation: page 1, chunk `6b1d0eccecd97840dc59b7e2`.
  - “How long do employees have to submit an expense reimbursement?” → “Expense reimbursement requests must be submitted within 30 calendar days after purchase.” Citation: page 2, chunk `6b1d0eccecd97840dc59b7e3`.
  - “Who is the support escalation contact?” → “The support escalation contact is Maya Patel.” Citation: page 3, chunk `6b1d0eccecd97840dc59b7e4`.
  - Absent answer (“What is the employee cafeteria menu for Friday?”) → “The available documents do not contain enough information to answer this question.” No citations.
- Isolation — a second test account's real vector retrieval returned only its own document chunks; a cross-owner `POST /api/chat/query` and explicit foreign-document retrieval both returned `404`.
- Deletion — the first user's test document file, document row, chunks, and version row were absent after the `DELETE /api/documents/:id` endpoint completed. Both test users and remaining test data were cleaned up; a post-run Atlas account check found zero live-test accounts remaining.
- Initial live check encountered a false failure in the backend index validator: the MongoDB driver exposes the active definition as `latestDefinition`, not top-level `definition`. The validator now supports `latestDefinition` (and the alternate field); the subsequent live check validated the schema and passed real vector retrieval.
- Atlas-backed tests passed replacement activation/rollback, failed-ingestion cleanup, owner-scoped chunk storage, and physical deletion. These lifecycle tests use a test-only injected provider; they do not count as real Gemini calls.
- Phase 1 report records prior actual Atlas authentication and PDF/DOCX/TXT upload checks: [BACKEND_TEST_REPORT.md](BACKEND_TEST_REPORT.md). Those auth endpoint cases were inspected but not rerun in this audit.

## 3. Successful checks

- Installed `@google/genai` is `3.9.0`; its `models.generateContent` and `models.embedContent` calls worked with the configured project. Google lists `gemini-3.8-flash` as a Gemini API model, and the installed SDK accepts Gemini model IDs. [Gemini models](https://ai.google.dev/gemini-api/docs/models), [SDK model methods](https://googleapis.github.io/js-genai/release_docs/classes/models.Models.html)
- Active local values are `GEMINI_CHAT_MODEL=gemini-3.8-flash`, `GEMINI_EMBEDDING_MODEL=gemini-embedding-001`, and `GEMINI_EMBEDDING_DIMENSIONS=1536`. The embedding request explicitly sets `outputDimensionality`; the live output length was 1536. Google documents reduced output dimensionality for this model. [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings)
- `backend/atlas/vector-index.json` is now set to 1536 dimensions and includes cosine plus user, document, document-version, and active-version filters.
- JWT cookie authentication, bcrypt hash storage, password field exclusion, authenticated document/chat routing, user-scoped document queries, database-level vector user filter, and post-search parent ownership/version verification were confirmed by source inspection. Prior Phase 1 integration tests cover session and ownership behaviors.
- Uploads use private `backend/uploads` by default, UUID names, 10 MB Multer limit, and extraction validation. `.gitignore` ignores `.env`, uploads, node_modules, build output, and runtime data. No frontend source was changed.
- Ingestion status, cleanup, replacement activation transaction, failure preservation, citation allow-list validation, no-context abstention, and bounded Gemini retry/rate-limit handling were inspected and focused tests passed.
- `npm ls --depth=0` shows only used runtime packages for the current backend (Express, Mongoose, Gemini, extraction, validation, auth, rate limiting); no OpenAI, LangChain, or Pinecone dependencies were found. The one-off check was replaced by a reusable opt-in `test/rag.live.integration.ts`; `.phase1-integration.ts` is absent.

## 4. Failed or incomplete checks

- The final live run exercised registration and the authenticated upload, chat, and delete routes. Login, logout, and `/api/auth/me` were not rerun in this phase; use the preserved Phase 1 report as prior evidence for those flows.
- Real Gemini failure and quota behavior were not provoked; retry and 429 behavior are covered by unit tests with controlled test responses.
- Live DOCX/TXT extraction-to-embedding ingestion was not separately run today. DOCX/TXT extraction passed unit tests and the Phase 1 report records previous actual uploads.
- The index validator's first live check initially failed because it read `definition` instead of the driver's `latestDefinition`; this was fixed and the subsequent real Atlas vector test passed. An early integration fixture email also failed auth validation before any account was created; the fixture was corrected. One live Gemini answer call returned a transient 503, and a concurrent Atlas DNS interruption initially delayed cleanup. The test now retries cleanup after reconnecting, and a subsequent complete API-level live run passed with zero test accounts remaining. The test also waits boundedly for Atlas index visibility and asserts actual results.

## 5. Configuration and provider data handling

The Atlas `vector_index` on `chunks` is configured and was observed `READY` and queryable during the live run. Keep its dimensions (1536) synchronized with `GEMINI_EMBEDDING_DIMENSIONS`; recreate the index if the embedding dimensionality changes.

The Gemini API key and MongoDB URI are configured locally; their values are intentionally not included in this report. The live Gemini calls succeeded. Document text is sent to Google for embedding and answer generation; it is not private from that service. Google describes Free and Paid tier data handling on its [Gemini pricing page](https://ai.google.dev/gemini-api/docs/pricing); review the current terms for the project's tier before processing sensitive data.

## 6. Security issues and limits

- No confirmed cross-user access flaw was found in inspected document or vector retrieval paths. Retrieval derives the owner from the authenticated request and checks ownership again against the parent document.
- JWT is in an HTTP-only cookie; production sets `Secure` and `SameSite=None`, development uses `SameSite=Lax`. Credentialed CORS uses one configured frontend origin, and state-changing requests with an `Origin` must match it.
- Uploads are not served through static/public routes. File paths are constrained to the storage root. Deletion marks documents unavailable before data/file cleanup.
- Rate limit state is in process memory, so multi-instance deployments require shared storage and correctly configured trusted proxies. No distributed limiter was added.
- The full dependency audit previously found two moderate advisories in the development-only `nodemon` → `minimatch` chain; production-only audit reported zero vulnerabilities. This audit did not change dependency versions.
- No chat history exists, so there is no cross-user history access path today. If history is added, conversations and messages need owner-scoped reads/writes and a deliberate deletion policy.

## 7. API endpoint documentation

Complete request/response and common error details are in [FRONTEND_INTEGRATION_GUIDE.md](FRONTEND_INTEGRATION_GUIDE.md). Current endpoints:

| Method | URL | Auth | Request / success |
|---|---|---|---|
| `GET` | `/api/health` | No | No body → `200 { "status": "ok" }` |
| `POST` | `/api/auth/register` | No | `{name,email,password}` → `201 {user}` and HTTP-only cookie; duplicate `409`, invalid `400` |
| `POST` | `/api/auth/login` | No | `{email,password}` → `200 {user}` and cookie; bad credentials `401` |
| `POST` | `/api/auth/logout` | No | No body → `204`, clears cookie |
| `GET` | `/api/auth/me` | Yes | No body → `200 {user}`; unauthenticated `401` |
| `POST` | `/api/documents/upload` | Yes | multipart `file` → `201 {document}` after sync indexing |
| `GET` | `/api/documents` | Yes | No body → `200 {documents}` for current user |
| `GET` | `/api/documents/:id` | Yes | → `200 {document}`; not found/unowned `404` |
| `DELETE` | `/api/documents/:id` | Yes | → `204`; not found/unowned `404`, processing conflict `409` |
| `POST` | `/api/chat/query` | Yes | `{question,documentIds?}` → `{success,answer,citations}`; missing Atlas index `503` |

Additional implemented endpoint: authenticated multipart `POST /api/documents/:id/replace`.

## 8. Frontend integration requirements

- Set exact `FRONTEND_ORIGIN`, use `credentials: "include"`, and serve production over HTTPS.
- Check `/api/auth/me` to restore the cookie session; never store a JWT in browser storage.
- Show upload result states from returned `Document.status`; uploads are synchronous and return only after successful indexing. Failed indexing returns an error and may leave a failed document record for retry/deletion.
- Handle `401`, `404`, `409`, `413`, `415`, `422`, `429`, and `503` using the documented `{error:{message}}` structure; validation can include `details`.
- Treat citations as backend-verified; page number is optional. Do not assume all file formats have pages.
- No file download/content endpoint, pagination, streaming, or conversation history endpoint currently exists.

## 9. Remaining limitations

Rate limits are process-local. Chat history, pagination, file download, asynchronous ingestion, and durable retry jobs are not implemented. Full authentication test cases are preserved in the earlier Phase 1 report but were not repeated for this audit. The prior full npm audit's two moderate dev-only advisories remain.
