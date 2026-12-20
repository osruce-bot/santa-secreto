# Security Specification - Santa Secreto AI

## 1. Data Invariants
1. **Authenticated Admin Access Only**: No unauthenticated user or unverified email (`email_verified != true`) may read or write any collection (`participants`, `exchanges`, `settings`, `users`).
2. **PII & Assignment Isolation**: Phone numbers (`phoneNumber`, `giverPhone`), emails, and Secret Santa assignments (`receiverId`, `receiverName`) are strictly restricted to the verified owner/root admin (`osruce@gmail.com` or verified active admin matching `ownerUid`).
3. **Subcollection Master Gate**: Every document in `/exchanges/{exchangeId}/participants/{participantId}` and `/exchanges/{exchangeId}/assignments/{assignmentId}` must verify that the parent `/exchanges/{exchangeId}` exists and belongs to the verified admin.
4. **Immutable Audit & Ownership Fields**: `ownerUid`, `createdBy`, `createdAt` (or `snapshotAt`) cannot be reassigned after creation.
5. **Temporal Integrity**: `createdAt`, `snapshotAt`, and `updatedAt` are validated against `request.time`.
6. **Privilege Escalation Prevention**: Users cannot assign themselves `role: 'admin'` on `/users/{userId}` unless they are the bootstrapped root admin (`osruce@gmail.com` with `email_verified == true`).
7. **Schema & Boundary Integrity**: All document IDs match `^[a-zA-Z0-9_-]+$` (`<= 128` chars), strings enforce strict `.size()` limits, enums enforce exact values, and arrays (`excludedPairs`) are strictly bounded (`<= 100`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated `get` on `/participants/p1`.
2. Unverified email user (`email_verified: false`) attempting `create` on `/participants/p1`.
3. Non-admin authenticated user attempting `list` on `/participants` without `ownerUid == request.auth.uid`.
4. Shadow field injection: `create` on `/participants/p1` with extra ghost field `isVerified: true`.
5. Identity spoofing: `create` on `/participants/p1` with `ownerUid: "someone-else"`.
6. Oversized document ID poisoning: `create` on `/participants/${'a'.repeat(200)}`.
7. Oversized string poisoning: `create` on `/participants/p1` with `firstName` of 5000 chars.
8. Client-forged timestamp: `create` on `/exchanges/ex1` with `createdAt: Timestamp.fromMillis(0)`.
9. Invalid status transition / enum bypass: `update` on `/exchanges/ex1` with `status: "hacked"`.
10. Self-escalation on `/users/attackerUid` setting `role: "admin"`.
11. Orphaned subcollection write: `create` on `/exchanges/nonExistent/assignments/a1`.
12. Unbounded array poisoning: `create` on `/exchanges/ex1` with `restrictions.excludedPairs` containing 200 items or non-string first element.
