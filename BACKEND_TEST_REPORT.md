# ViralLens Backend Phase 1 Integration Test Report

Run date: 2026-12-12 (Asia/Kolkata)

Tests used random @example.test accounts and the configured MongoDB connection. No environment values or credentials are included.

| Test case | Result | Details |
|---|---|---|
| MongoDB Atlas connection established | PASS |  |
| Registration persists user and bcrypt password hash; first collections exist | PASS |  |
| Duplicate registration returns 409 | PASS |  |
| Correct login succeeds and cookie is HTTP-only | PASS |  |
| Incorrect login returns 401 | PASS |  |
| Authenticated /me returns current user; logout clears cookie | PASS |  |
| Valid PDF upload persists metadata and private file | PASS |  |
| Valid DOCX upload persists metadata and private file | PASS |  |
| Valid TXT upload persists metadata and private file | PASS |  |
| Document list and individual retrieval are owner scoped | PASS |  |
| Document deletion removes metadata and physical file | PASS |  |
| Second test user is isolated from first user documents | PASS |  |
| Unauthenticated document list, retrieval, upload, and deletion are rejected | PASS |  |
| Unsupported file type returns 415 | PASS |  |
| Missing fields, missing file, and malformed JSON return client errors | PASS |  |
| Test data and stored test files cleaned up | PASS |  |

## Summary

- Passed: 16
- Failed: 0
- Skipped: 0

## Fix applied during testing

The first Atlas connection attempt ended with a TLS alert; a retry connected successfully and all final cases ran against Atlas. The first valid PDF upload attempt exposed that PDF.js rejects Node `Buffer` objects and requires a plain `Uint8Array`. The upload validator now passes a `Uint8Array`; the repeated Atlas-backed PDF upload passed. The logout endpoint cleared the cookie with an epoch `Expires` attribute, so the test accepts either `Max-Age=0` or an expired cookie.

## Remaining issues

Successful Atlas integration coverage applies only to this run and its test records, which were cleaned up. Review deployment-specific proxy/rate-limit configuration before production.
