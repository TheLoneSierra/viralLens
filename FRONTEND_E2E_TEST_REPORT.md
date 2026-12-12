# ViralLens Frontend E2E Integration Report

**Run date:** 2026-12-12  
**Environment:** local Next.js development frontend, Express backend on port 5000, MongoDB Atlas, configured Gemini API and `vector_index` Atlas Search index.  
**Verdict:** **PARTIALLY VERIFIED — critical happy paths passed; this is not a complete responsive/error-path sign-off.**

## Results

| Area | Result | Evidence / limits |
|---|---|---|
| Authentication | **Passed** | Dedicated synthetic user registered and logged in through the UI. Session survived browser refresh. A real backend login response set an HttpOnly cookie; response body did not contain a token or password hash. Direct protected navigation while logged out redirected to login. Logout returned to login and protected navigation was rejected. Incorrect-password login showed a clear error. |
| Upload and persistence | **Passed** | Uploaded a real three-page PDF through the frontend. UI showed “Uploading & indexing…” and then the indexed/ready success state. Dashboard showed 1 ready document and the library showed the PDF as ready. It remained listed after refresh. A `.bin` file and a file above 10 MB were rejected by the frontend with explanatory messages. |
| Real RAG chat | **Passed** | Three questions were sent through the UI to `/api/chat/query`; actual Gemini/Atlas-backed answers were rendered: annual leave was 24 days, reimbursement was due within 30 calendar days, and the escalation contact was Maya Patel. A question about cafeteria hours returned the backend's insufficient-information statement with no citations. |
| Citations | **Passed** | Each factual answer displayed the uploaded filename, matching page (1, 2 and 3 respectively), source excerpt and chunk reference. The source details panel opened. No private file URL was rendered. Mobile source-panel behavior was not separately verified. |
| User isolation | **Passed** | A second synthetic account was created through the UI. Its dashboard and library showed no User A document. Authenticated backend requests as User B to retrieve, delete, or query with User A's document ID returned 404. A chat query without User B sources returned no-answer and zero citations. |
| Deletion | **Passed with one UI assertion gap** | Confirmation dialog displayed before deletion. After confirmation, the document disappeared from the library. The backend cleanup verification against Atlas found zero test accounts, documents, chunks, versions and embedding-cache rows; the test upload fixture directory and stored upload were absent. The test harness's expected toast text did not match/was not observed, so only list disappearance and backend cleanup are treated as evidence of success. |
| Error handling | **Partial** | Incorrect login, unsupported file extension, oversized file and empty chat question were exercised. Empty question returned HTTP 400; unauthenticated document listing returned 401. Network interruption, expired-but-not-logged-out token, backend processing failure, malformed actual PDF, and a processing-in-progress document state were **not tested**. Upload processing is synchronous, so no persisted intermediate state was observed. |
| Responsive QA | **Partial** | Inspected the running mobile-sized view (~510 px). The document library fit without horizontal overflow in the captured viewport and the mobile navigation menu opened and navigated. The isolated Edge browser was unavailable; desktop and tablet viewport inspection, and mobile chat/citation drawer inspection, remain **unverified**. |
| Frontend build | **Passed** | `npm run build`, `npm run lint`, and `npm run typecheck` all exited 0. The build emitted a non-blocking warning that Next.js ignored a parent `pnpm-lock.yaml` outside this repository. |
| Backend checks | **Passed** | `npm run build`, `npm run typecheck`, and `npm test` all exited 0. The test run reported 14 passed, 0 failed, 0 skipped, including actual Atlas checks for index availability/retrieval and ingestion/versioning/ownership/deletion. Gemini-specific unit behavior tests use mocks; live Gemini calls were exercised by the frontend chat workflow. |
| Cleanup / secret checks | **Passed** | Exact test-user email queries against Atlas returned zero remaining accounts and zero related records. Generated PDF/invalid/oversized fixtures were removed. `git check-ignore` confirmed `backend/.env`, `frontend/.env.local`, and `backend/uploads/` are ignored. `git status --short` showed project files as untracked in this workspace and no tracked secret or upload artifact. |

## Actual chat responses and citation checks

The rendered answers matched text explicitly present in the uploaded PDF:

1. “Annual leave entitlement is exactly 24 days per calendar year.” — page 1; citation excerpt contained the entitlement sentence.
2. “Expense reimbursement requests must be submitted within 30 calendar days after purchase.” — page 2; citation excerpt contained the reimbursement deadline.
3. “The support escalation contact is Maya Patel.” — page 3; citation excerpt contained the named contact.
4. Asked about cafeteria hours — the UI displayed: “The available documents do not contain enough information to answer this question.” No citation was shown.

The frontend sent the authenticated request with cookie credentials and rendered the API's answer/citation fields; no response was fabricated in the frontend.

## Bugs discovered and fixes

- Authenticated client pages were triggering Next.js instant-navigation validation errors under the existing Cache Components/Partial Prefetching setup, contributing to the earlier protected-route timeout. Added thin server route wrappers with `export const instant = false` around the dashboard, documents, and chat client views. This kept the existing page implementations and global cache configuration intact. The three routes then loaded in the browser and direct logged-out navigation redirected correctly.
- No upload status mapping defect was observed in the successful live flow: the UI showed indexing feedback and only listed the completed document as ready after the API confirmed it.

## Files changed for this audit

- Added server wrappers: `frontend/src/app/(workspace)/dashboard/page.tsx`, `frontend/src/app/(workspace)/documents/page.tsx`, and `frontend/src/app/(workspace)/chat/page.tsx`.
- Renamed the corresponding client page implementations to `dashboard-view.tsx`, `documents-view.tsx`, and `chat-view.tsx` in those route folders.
- Added this report: `FRONTEND_E2E_TEST_REPORT.md`.

No backend API contract or frontend API response mapping was changed. No frontend redesign was made.

## Remaining limitations / manual verification

- Inspect desktop and tablet layouts plus mobile chat and citation drawer behavior in a regular browser viewport; the isolated Edge browser was not available to this run.
- Exercise network interruption, token expiry, actual malformed-PDF/backend processing failure, and the processing-state UI using controlled test conditions.
- The successful RAG run used a real PDF and live configured services. DOCX/TXT extraction is covered by the backend automated tests, but DOCX/TXT upload-to-chat was not part of this frontend run.
- There is no persistent chat-history endpoint; conversation state is session-local as documented by the API contract.
- The deletion UI toast assertion was inconclusive even though the list and Atlas/filesystem cleanup checks succeeded. Confirm its exact user-facing success notification in a follow-up UI check.

