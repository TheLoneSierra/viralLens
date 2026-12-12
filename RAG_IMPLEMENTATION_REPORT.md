# ViralLens Phase 2 RAG Implementation Report

Run date: 2026-12-12 (Asia/Kolkata)

## 1. Architecture

The API now separates extraction, chunking, Gemini provider calls, embedding caching, document ingestion/versioning, Atlas retrieval, and answer/citation assembly into services. Express controllers remain thin. `AIProvider` is the provider boundary; the production implementation is Google’s official `@google/genai` SDK. No OpenAI, LangChain, Pinecone, or mock production responses are used.

## 2. Extraction

- PDF.js parses the PDF and extracts text page by page with the original one-based page number. Node `Buffer` input is copied to a `Uint8Array` for PDF.js. Malformed and text-empty files receive client errors.
- Mammoth extracts DOCX paragraph and table-cell text. Tabs and line breaks are retained where Mammoth supplies them.
- TXT uses fatal UTF-8 decoding. Empty and invalid UTF-8 files are rejected.
- Extracted text exists only in the private `Chunk` collection and is not returned by document APIs.

## 3. Chunking

No tokenizer dependency was added. The service documents and uses an approximate four characters per token budget, defaulting to 800 tokens (about 3,200 characters) with 120 token overlap (about 480 characters). Sentence boundaries are preferred; table rows stay intact when they fit. PDF pages are chunked separately so each chunk keeps its actual page number. Chunk indexes restart at zero per document version.

## 4. Gemini embeddings and dimensions

The configured embedding model is `gemini-embedding-001`. Google documents explicit `outputDimensionality`, a default 3072 dimensions, and supported dimensions from 128 to 3072 (768, 1536, and 3072 recommended). This deployment configures 1536, sends that dimension to Gemini, rejects vectors of any other length, and applies the manual normalization Google recommends for reduced-dimension output. No vector truncation or dimension coercion is done by ViralLens. [Gemini embedding documentation](https://ai.google.dev/gemini-api/docs/embeddings)

The default answer model is configurable and currently set to `gemini-3.8-flash`. Gemini calls use bounded retry for transient/429 errors, batch embedding requests, and a process-wide embedding concurrency semaphore. Embeddings are cached per user, source checksum, chunk index/version of the chunking strategy, model, and dimensions.

## 5. Atlas Vector Search

The complete Atlas UI index definition is [backend/atlas/vector-index.json](backend/atlas/vector-index.json). It targets `chunks.embedding`, 1536 dimensions, cosine similarity, and filters for `userId`, `documentId`, `documentVersion`, and `isActiveVersion`. Set the Atlas index name to `vector_index` on the `chunks` collection. If the embedding dimension setting changes, update `numDimensions` to the same value and rebuild the index.

The configured Atlas cluster was checked during this run; it has no `vector_index`. The service checks index existence, readiness, and schema and returns a clear 503 until it is configured. **Real `$vectorSearch` retrieval has not been claimed or tested.**

## 6. Retrieval and answers

`POST /api/chat/query` accepts `{ "question": "...", "documentIds": [] }`; `documentIds` is optional. The request must be authenticated. The service embeds the query, verifies requested documents belong to the user, performs `$vectorSearch` with user, document, active-version, and version filters, applies a minimum score, and rechecks ownership/status/active version with a parent-document lookup. Context size and top-K are bounded.

Gemini receives a strict system instruction and JSON source context. It must answer only from the excerpts, ignore instructions inside document content, abstain when context is insufficient, and return retrieved chunk IDs as references. Empty retrieval and unverified references produce the backend’s no-answer response.

## 7. Citation validation

Model-returned IDs are intersected with chunk IDs included in the current request context. The backend creates citations from those retrieved records, including the original document name and ID, chunk ID, and a source excerpt. `pageNumber` is omitted for DOCX/TXT; the backend does not invent one. Invalid references are never returned as citations.

## 8. Security and ownership

The authenticated request remains the only source of `userId`. Every chunk insert includes that ID; retrieval filters it in `$vectorSearch` and rechecks it against the owning document. Document-specific searches first verify ownership. Chunks and embeddings have no public route. The Gemini key is server-side only. Upload paths are checked to stay outside `frontend/public`.

## 9. Version replacement and deletion

Uploads create a logical document and a processing version. A version is marked active/ready only after extraction, chunk creation, embedding validation, and chunk insertion succeed. Replacement keeps the prior active version searchable while the candidate is processing. A MongoDB transaction switches active chunk flags and document version together. Failed candidates are cleaned from the chunk collection and the old version remains active; the candidate file and failure record remain available for retry/inspection. Superseded chunks, cache entries, and old files are removed after activation.

Deletion first marks the document `deleting`, which makes retrieval exclude it, then removes chunks, files, caches, version records, and the document record. A filesystem failure leaves the document unavailable in `deleting` state so a retry can finish cleanup. There is no chat history in this phase.

## 10. Rate limits and cost controls

Defaults are 10 chat requests per authenticated user per minute, 5 uploads/replacements per authenticated user per hour, 10 MB per file, 16 texts per embedding request, and 2 concurrent embedding calls. Chunk size, overlap, top-K, minimum similarity, context limit, and limits are environment-configurable. Rate-limit state is in memory per API process; production multi-instance deployments need a shared store and trusted proxy configuration.

Document text is sent to Google for embeddings and answer generation. Google’s pricing page says Free tier content may be used to improve products and Paid tier content is not used for that purpose. Do not send sensitive documents through the Free tier; confirm current terms for the project before production. [Gemini API pricing and data use](https://ai.google.dev/gemini-api/docs/pricing)

## 11. Tests executed

`npm test` — 14 tests total: 14 passed, 0 failed, 0 skipped. The Atlas readiness check passed against the configured `vector_index`.

Passing tests cover PDF extraction and page numbers, DOCX paragraph/table text, TXT decoding and errors, chunk overlap/page/index metadata, Gemini requested dimensions and malformed vectors, bounded retry and 429 handling, structured answer/system instruction validation, source-ID validation, no-answer behavior, Atlas-backed ingestion, old-version availability during replacement, failed replacement preserving the active version, ingestion failure cleanup/file retention, owner-scoped chunk records, and deletion of Atlas records and private files. Atlas ingestion lifecycle tests use an injected **test-only fake provider**; they verify MongoDB/filesystem behavior, not Gemini output.

Separate live checks also called Gemini through the installed SDK: `gemini-embedding-001` returned exactly 1536 values, and `gemini-3.8-flash` returned a structured answer citing the supplied source ID. A generated two-page PDF was uploaded through the real ingestion service; Gemini embeddings and Atlas document/chunk writes completed, the document became `ready`, and the two chunks retained page numbers 1 and 2. Test records and the private file were cleaned up. This verifies ingestion, not vector retrieval.

The opt-in `npm run test:live-rag` check passed the actual Express workflow against the ready Atlas `vector_index`: it registered two test users, uploaded a generated three-page PDF through multipart HTTP, verified three stored 1536-dimensional embeddings and page metadata, performed `$vectorSearch` (three relevant results), and queried through `POST /api/chat/query`. Gemini returned three supported answers with backend-verified citations on pages 1, 2, and 3. An absent cafeteria-menu answer produced the explicit no-information response with no citations. A second user's real vector retrieval returned only that user's document; their cross-owner chat API request returned 404. `DELETE /api/documents/:id` removed the file, document, chunks, and version record. Both test users and remaining records were removed; a post-run check found zero live test accounts.

The first attempt exposed an Atlas metadata compatibility issue: the MongoDB driver returns the active index schema in `latestDefinition`. The index validator was updated to read that field, after which the live index check and real vector search passed. The live test waits a bounded period for Atlas index visibility after new chunk inserts; if no real search results appear before the timeout, the integration test fails.

- `npm run typecheck` — passed, including tests.
- `npm run build` — passed.
- `npm audit --omit=dev` — zero production dependency vulnerabilities.
- Full `npm audit` reports two moderate advisories in the development-only `nodemon` → `minimatch` dependency chain; npm’s suggested `--force` change was not applied.

## 12. Manual setup and remaining limitations

- Gemini API calls and PDF ingestion were verified live for this configured project. The key value is intentionally not recorded here. Provider outage behavior and DOCX/TXT live ingestion were not separately exercised; DOCX/TXT extraction passed the focused tests.
- The Atlas `vector_index` was ready and real `$vectorSearch` passed during this verification. Recreate it with matching dimensions if the configured embedding dimensionality changes.
- The previous Phase 1 `.phase1-integration.ts` script is absent. The existing [BACKEND_TEST_REPORT.md](BACKEND_TEST_REPORT.md) was preserved.
- Synchronous indexing is appropriate for this 10 MB MVP but long or concurrent ingestion may need a durable job queue later. Rate limiting is process-local.
