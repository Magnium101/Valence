# Valence Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **PII Isolation (`users/{userId}`)**: A user profile document containing `email` and `authProvider` can ONLY be read (`get`), created, or updated by the exact authenticated owner (`request.auth.uid == userId`). `allow list` and `allow delete` are strictly forbidden on `/users`.
2. **Account Verification Gate**: Workspace collections (`projects`, `agentVersions`, `traces`, `testCases`, `evalRuns`, `evalResults`, `reports`) require an authenticated account that is either verified by Firebase Auth (`request.auth.token.email_verified == true`, e.g. Google Sign-In) or verified during registration via one-time email OTP (`users/{uid}.otpVerified == true`).
3. **Strict Owner Isolation**: Every workspace document must store `ownerId == request.auth.uid`. Cross-tenant `get`, `list`, `create`, `update`, and `delete` operations are rejected.
4. **Parent Project Consistency (`existsAfter` / `getAfter`)**: Every `agentVersion`, `trace`, `testCase`, `evalRun`, `evalResult`, and `report` must reference an existing parent `projects/{projectId}` owned by `request.auth.uid`.
5. **Immutable Audit & Identity Fields**: `uid`, `email`, `authProvider`, `otpVerified`, and `createdAt` on `/users/{userId}`, as well as `id`, `ownerId`, `projectId`, and `createdAt` on workspace records, cannot be mutated after creation.
6. **Terminal State Locking**: Once an `evalRun` reaches `completed` or `partial_error`, further updates are rejected.
7. **Strict Schema & Bounds**: Every document enforces `hasAll` + `hasOnly` keys, `isValidId()` regex `^[a-zA-Z0-9_\-]+$`, bounded string/array lengths, and server-verified timestamps (`request.time`).

## 2. The "Dirty Dozen" Adversarial Payloads

1. **PII Blanket List (`users`)**: Authenticated user attempts `list` on `/users` to harvest other users' emails → **DENIED**.
2. **Cross-Tenant Profile Read (`users/{otherUid}`)**: User A attempts `get` on User B's `/users/{uid}` → **DENIED**.
3. **Profile Shadow Field / Privilege Escalation**: User updates `/users/{uid}` adding `{ isAdmin: true }` or mutating `authProvider` → **DENIED**.
4. **Unverified Raw Account Write**: Raw email/password user without `email_verified` or `users/{uid}.otpVerified == true` attempts to create a project → **DENIED**.
5. **Identity Spoofing on Project Create**: User A submits `ownerId: "user_B"` when creating `/projects/p1` → **DENIED**.
6. **Orphaned AgentVersion Write**: User creates `/agentVersions/v1` referencing a non-existent or foreign `projectId` → **DENIED**.
7. **Shadow Field Injection on TestCase**: User adds ghost key `{ autoPass: true }` on `/testCases/tc1` create/update → **DENIED**.
8. **ID Poisoning Attack**: User creates `/projects/<2000-char-invalid-id>` with slashes or oversize length → **DENIED**.
9. **Client Timestamp Forgery**: User submits a backdated `createdAt` timestamp instead of `serverTimestamp()` (`request.time`) → **DENIED**.
10. **Terminal EvalRun Tampering**: User attempts to overwrite `overallScore` on an already `completed` `evalRun` → **DENIED**.
11. **Value Poisoning on TestCase Update**: User sends `{ status: 999999 }` or oversize `name` (`>160` chars) during update → **DENIED**.
12. **Unscoped Collection Query**: User attempts `list` on `/evalResults` without filtering `where('ownerId', '==', uid)` → **DENIED**.
