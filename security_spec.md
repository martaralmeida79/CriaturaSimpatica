# Security Specification — A Criatura Simpática (Firestore)

## Phase 0: Data Invariants
1. **Single Registered Teacher (`isTeacher()`)**: Only an authenticated user with `request.auth.token.email_verified == true` and `request.auth.token.email == 'martaralmeida79@gmail.com'` (or an explicit document in `/admins/{uid}`) may read or write classroom, student, team, task, or report data.
2. **PII Isolation**: Student names and numbers in `/classes/{classId}/students/{studentId}` and team data in `/classes/{classId}/teams/{teamId}` are strictly inaccessible to unauthenticated users or any non-teacher account.
3. **5-Team Bound**: Every class (`SchoolClass`) enforces `teamCount == 5`, and every team document ID strictly matches `^team-[1-5]$` with `teamNumber` integer between `1` and `5`.
4. **Master Gate Relational Sync**: Every subcollection (`students`, `teams`, `tasks`, `reports`) checks `exists()`/`get()` on `/classes/{classId}` (and `/classes/{classId}/teams/{teamId}` for `tasks`) verifying `ownerUid == request.auth.uid`.
5. **Immutable Ownership & Temporal Integrity**: `ownerUid`, `classId`, `teamId`, `id`, and `createdAt` cannot be modified after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
6. **Strict Key Allowlists & Bounded Types**: Every entity helper validates `keys().hasAll(...) && keys().hasOnly(...)` on create, `affectedKeys().hasOnly(...)` on update, and `.size()` on every string and array.

## The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Student List**: Unauthenticated `list` on `/classes/c1/students` -> `PERMISSION_DENIED`.
2. **Non-Teacher Signed-In User**: User with verified email `intruder@example.com` tries `get` or `create` on `/classes/c1` -> `PERMISSION_DENIED`.
3. **Unverified Email Spoof**: User with `email: 'martaralmeida79@gmail.com'` but `email_verified: false` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection on Class Create**: Teacher sends `{ ..., isAdmin: true }` to `/classes/c1` -> `PERMISSION_DENIED` (blocked by `keys().hasOnly(...)`).
5. **Shadow Field Injection on Student Update**: Teacher updates student with `{ ..., extraField: 'hack' }` -> `PERMISSION_DENIED` (blocked by `affectedKeys().hasOnly(...)`).
6. **6th Team Creation**: Teacher tries to create `/classes/c1/teams/team-6` or `teamNumber: 6` -> `PERMISSION_DENIED` (regex `^team-[1-5]$` and range `1..5`).
7. **Orphaned Student Create**: Teacher tries to create `/classes/nonexistent/students/s1` -> `PERMISSION_DENIED` (blocked by `get(/classes/nonexistent)` Master Gate).
8. **ID Poisoning**: Teacher tries to create document with 500-char ID or invalid characters `../admin` -> `PERMISSION_DENIED` (`isValidId()`).
9. **Owner Spoofing**: Teacher sets `ownerUid: 'other-uid'` when creating a class or student -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering**: Teacher tries to update `ownerUid` or `createdAt` on an existing team -> `PERMISSION_DENIED`.
11. **Oversized Story / Unbounded Array**: Teacher sends `texto` > 6000 chars or `members` array > 12 items -> `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Payload sends `createdAt` different from `request.time` -> `PERMISSION_DENIED`.
