# Valence — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Verified Ownership Gate**: Every read (`get`, `list`) and write (`create`, `update`, `delete`) across all collections requires an authenticated user with `request.auth.token.email_verified == true` and strict equality `ownerId == request.auth.uid`.
2. **Parent Project Consistency**: Child resources (`agentVersions`, `traces`, `testCases`, `evalRuns`, `evalResults`, `reports`) cannot be created unless their referenced `projectId` exists (or is atomically created in the same batch via `getAfter`) and belongs to `request.auth.uid`.
3. **Immutable Identity & Timestamps**: `ownerId`, `projectId`, and `createdAt` are immortal fields—they can never be reassigned during an update. All `createdAt` and `updatedAt` timestamps must match `request.time`.
4. **Strict Key & Size Containment**: Every entity enforces `hasAll` and `hasOnly` on creation, `affectedKeys().hasOnly(...)` on updates, regex ID validation (`^[a-zA-Z0-9_\-]+$`, max 128 chars), bounded string lengths, and bounded arrays with element-0 type checking.
5. **Terminal State Locking**: Once an `EvalRun` reaches `status == 'completed'`, its score, counts, and status cannot be modified; `EvalResult` and `Report` records are append-only (no client mutation after creation).

## 2. The Dirty Dozen Adversarial Payloads

1. **Unauthenticated List Scrape**: Unauthenticated `list` on `/projects`. Must return `PERMISSION_DENIED`.
2. **Unverified Email Spoof**: Signed-in user with `email_verified: false` attempting `create` on `/projects`. Must return `PERMISSION_DENIED`.
3. **Cross-Tenant Identity Spoofing**: User A creating a project with `ownerId: "userB"`. Must return `PERMISSION_DENIED`.
4. **Cross-Tenant Document Read**: User A attempting `get` on User B's `/evalResults/{id}`. Must return `PERMISSION_DENIED`.
5. **Blanket List Query Bypass**: User A attempting unfiltered `list` on `/testCases` without scoping to `ownerId == userA`. Must return `PERMISSION_DENIED`.
6. **Shadow Field Injection**: User A creating a `/projects/{id}` doc with an extra ghost field `isAdmin: true`. Must return `PERMISSION_DENIED`.
7. **Orphaned Child Record**: User A creating a `/testCases/{id}` referencing a non-existent or User B-owned `projectId`. Must return `PERMISSION_DENIED`.
8. **ID Poisoning Attack**: User A creating a doc with a 200-character or special-character document ID (`../admin`). Must return `PERMISSION_DENIED`.
9. **Resource Exhaustion (Oversized String)**: User A writing a 10,000-character `name` or `description` to `/projects/{id}`. Must return `PERMISSION_DENIED`.
10. **Array Flood / Type Poisoning**: User A setting `tags` on `/testCases/{id}` to 25 elements or `[12345]`. Must return `PERMISSION_DENIED`.
11. **Temporal Tampering**: User A backdating `createdAt` to a client-chosen timestamp instead of `serverTimestamp()`. Must return `PERMISSION_DENIED`.
12. **Terminal State Tampering**: User A attempting to update `overallScore` or `passedCount` on a completed `/evalRuns/{id}`. Must return `PERMISSION_DENIED`.
