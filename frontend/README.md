# ViralLens frontend

The ViralLens Next.js application is a document intelligence workspace for authenticated users. It uses the Phase 1/2 backend API and HTTP-only cookie sessions; it does not store session tokens in browser storage.

## Run locally

Requirements: Node.js compatible with the repository's Next.js 16 setup, plus the ViralLens backend running separately.

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
npm run dev
```

The frontend starts at `http://localhost:3000`. Set `NEXT_PUBLIC_API_URL` in `.env.local` to the backend origin (default `http://localhost:4000`). In development, the browser calls this origin directly. In production, browser requests use the frontend's same-origin `/api` route, and the Next.js rewrite proxies them to `NEXT_PUBLIC_API_URL`; this avoids cross-site cookie blocking when frontend and backend use different hosting domains. Keep the Vercel production value set to the backend origin, with no `/api` suffix. Configure backend `FRONTEND_ORIGIN` to exactly match the deployed frontend origin.

Available commands:

```powershell
npm run dev       # local development server
npm run build     # optimized production build
npm run start     # serve the production build
npm run lint      # ESLint
npm run typecheck # TypeScript without emitting files
```

## Product areas

- `/` — product landing page.
- `/signup` and `/login` — registration and sign-in.
- `/dashboard` — document status overview, recent files, and upload.
- `/documents` — search, filter, inspect metadata, and delete owned documents.
- `/chat` — stateless, in-session questions with source citations.

Workspace routes require a valid backend cookie session. A refresh checks `GET /api/auth/me`; browser requests include credentials. The API contract, request fields, response shapes and backend error statuses are documented in [`../FRONTEND_INTEGRATION_GUIDE.md`](../FRONTEND_INTEGRATION_GUIDE.md).

## Upload and chat

Upload one PDF, DOCX, or TXT file up to 10 MB through the backend's `file` multipart field. The API indexes synchronously and returns document metadata only after processing succeeds. The library shows the backend's returned status and metadata; the frontend never reads private filesystem paths or document contents.

Chat calls `POST /api/chat/query` with `{ question, documentIds? }`. Messages live only in client memory for the current session and disappear on refresh. Verified citations are rendered from the response; selecting one opens a details panel. The backend currently exposes no document preview/download endpoint and no persistent chat-history endpoints, so the frontend does not invent either capability.

## Privacy

Documents are associated with the signed-in user's workspace by the backend. Questions are sent to the backend, which may pass retrieved document excerpts to Google Gemini to generate an answer. Do not represent uploaded files as private from the configured external AI provider; review the applicable Google API plan, retention and data-use terms before uploading sensitive information.
