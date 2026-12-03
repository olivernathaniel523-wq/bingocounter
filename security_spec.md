# Grand Hall Bingo — Firestore Security Specification

## 1. Data Invariants

1. **Public vs. Privileged Boundaries**:
   - `sessions/{sessionId}` and `sessions/{sessionId}/cards/{cardId}` store non-PII Bingo hall numbers and patterns, readable by players and spectators, writable only by verified Hall Admins (`isAdmin()`), except players can toggle `pinned` on a card via a strictly scoped `affectedKeys().hasOnly(['pinned'])` update when signed in with verified email.
2. **PII Isolation**:
   - User email addresses live strictly in `users/{userId}/private/info`, readable only by `isOwner(userId)` or `isAdmin()`. Public profile documents at `users/{userId}` never store `email`.
3. **Role & Privilege Escalation Prevention**:
   - Self-created `users/{userId}` documents must have `role == 'player'` and `uid == request.auth.uid`.
   - Only `isAdmin()` (bootstrapped via `olivernathaniel523@gmail.com` with `email_verified == true` or an existing `admins/{uid}` grant) can create or delete `admins/{uid}` grants or update session/card/claim admin state.
4. **Claim Integrity & Terminal State Locking**:
   - Players create `sessions/{sessionId}/claims/{claimId}` only with `status == 'pending'`, `submittedBy == request.auth.uid`, `submittedAt == request.time`, and an existing parent `sessions/{sessionId}` verified via `exists()`.
   - Once a claim reaches `verified` or `rejected`, non-admin users cannot modify it. Only `isAdmin()` can transition claim status.
5. **Temporal & Structural Integrity**:
   - All `createdAt`, `updatedAt`, `submittedAt`, and `lastSeenAt` fields enforce `== request.time` on create/update and immutability on `createdAt`/`submittedAt`.
   - All arrays (`calledNumbers` <= 75, `customMaskFlat` == 25, `gridFlat` == 25) and strings enforce strict bounds and ID regex `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing on Claim Create**: `{ submittedBy: "other-uid", status: "pending", ... }` -> `PERMISSION_DENIED` (`submittedBy != request.auth.uid`).
2. **Self-Assigned Admin Role on Profile Create**: `users/{uid}` with `{ role: "admin", ... }` by non-admin -> `PERMISSION_DENIED`.
3. **Email Spoofing Admin Bypass**: Token with `email: "olivernathaniel523@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
4. **Ghost / Shadow Field Injection**: `sessions/main` update adding `{ isVerified: true }` -> `PERMISSION_DENIED` (`keys().hasOnly(...)` rejects shadow fields).
5. **Path Variable ID Poisoning**: Document ID `"x".repeat(200)` or `"bad/id$"` -> `PERMISSION_DENIED` (`isValidId()` rejects >128 chars or non-matching regex).
6. **Orphaned Claim Without Parent Session**: Create claim under `/sessions/nonexistent/claims/CLM-1` -> `PERMISSION_DENIED` (`exists(/databases/.../sessions/$(sessionId))` fails).
7. **Terminal Claim Status Tampering**: Non-admin attempting to update a `verified` claim or set `status: "verified"` -> `PERMISSION_DENIED`.
8. **Blanket User PII Read**: Non-owner attempting `get(/users/otherUid/private/info)` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: `createdAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
10. **Immutable Field Mutation**: Updating `createdBy` or `createdAt` on an existing card -> `PERMISSION_DENIED`.
11. **Array Exhaustion ("Denial of Wallet")**: `calledNumbers` with 76 elements or `gridFlat` with 100 elements -> `PERMISSION_DENIED`.
12. **Unfiltered Collection Scraping**: Attempting `list` on `/users` or `/users/{uid}/private` -> `PERMISSION_DENIED`.
