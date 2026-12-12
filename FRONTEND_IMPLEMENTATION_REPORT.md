# ViralLens Frontend Implementation Report

## Design system and shell

Established a shared editorial design system in `frontend/src/app/globals.css`: warm paper surfaces, deep navy workspace navigation, restrained indigo accents, muted semantic status colors, Instrument Serif display typography, DM Sans interface typography, spacing/radius/shadow tokens, responsive breakpoints, focus states and reduced-motion support. Shared UI primitives cover buttons, brand mark, file icons, status badges, page headings, empty states, toasts, upload dropzone, skeletons and confirmation dialogs. Workspace pages share the same responsive sidebar, navigation, account area and content header.

## Pages and functionality

- Landing page presents ViralLens and directs visitors to signup/login.
- Signup and login validate inputs, call the backend auth routes, and rely on HTTP-only cookies. Protected routes check `/api/auth/me`; logout calls the backend and clears app session state.
- Dashboard loads real document metadata and displays total/ready/processing/failed counts, recent items and upload.
- Document library supports search, status/type filtering, sorting, metadata details and confirmed deletion.
- Chat calls the real query endpoint, maintains messages in session memory, renders Markdown, supports keyboard send/copy, document selection, loading/error/abstention states, and validated citation detail panels.
- Upload supports PDF/DOCX/TXT, client-side type/10 MB checks, drag/drop and real backend processing responses. It does not simulate progress or mark files ready before the API responds.
- Responsive layouts adapt navigation, library rows, chat source panel and forms for smaller screens.

## API integration

Typed centralized client in `frontend/src/lib/api.ts` implements auth, document list/upload/delete and chat query requests. Every call includes credentials; JWTs are not placed in localStorage or exposed to UI code. The exact backend contract is referenced in `FRONTEND_INTEGRATION_GUIDE.md`.

## Verification performed

- `npm run build` — passed on final source (Next.js generated all routes).
- `npm run lint` — passed on final source.
- `npm run typecheck` — passed on final source.
- Local browser inspection — landing and signup pages loaded in an isolated in-app browser at a 510 px viewport. After clipping decorative artwork, the landing page measured 495 px document width; no horizontal overflow remained.
- Backend read-only check — `GET /api/health` returned `{"status":"ok"}` from the locally running API after resolving its configured port. The backend process log also confirmed MongoDB Atlas connected. The configured local port differs from the `.env.example` default; an ignored `frontend/.env.local` override was set without displaying or copying secrets.
- The protected-route browser check timed out in browser control before a redirect could be observed. Backend-backed registration, uploads, deletion, and Gemini chat were not run through this frontend session. No frontend end-to-end test framework is configured.

## Limitations and remaining work

- No persistent chat history endpoint exists; messages are only held until navigation/refresh clears the active client state.
- No secure document preview/download endpoint exists; citations open a source details panel only.
- Google Gemini receives retrieved excerpts for answer generation; uploaded content is not private from that external provider. Review provider terms and account configuration for the deployment.
- Cross-origin cookies require exact backend CORS/origin configuration and HTTPS in production.
- The local Next development server reports an ancestor `pnpm-lock.yaml` discovery warning because a lockfile exists above this repository; current build succeeds and Next config was preserved.
- Manual verification with real credentials remains necessary for full browser-to-Atlas/Gemini flow, responsive device testing, and production domain cookie behavior.
