# VetCare Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Strict User Isolation (PII & Files)**: Every document under `/users/{userId}` and its subcollections (`/files/{fileId}`, `/animals/{animalId}`, `/tutors/{tutorId}`, `/stock/{stockId}`, `/appointments/{appointmentId}`, `/notifications/{notificationId}`) is readable, creatable, updatable, and deletable **only** by the verified authenticated user whose `request.auth.uid == userId`.
2. **Master Gate Sync**: Every subcollection write verifies the parent `/users/{userId}` document exists (using `exists(/databases/$(database)/documents/users/$(userId))`) and matches `ownerId == request.auth.uid`.
3. **Identity Integrity**: `uid` (on `/users/{userId}`) and `ownerId` (on subcollections) must strictly equal `request.auth.uid` on create and remain immutable on update.
4. **Temporal Integrity**: `createdAt` / `uploadedAt` must equal `request.time` on creation and remain immutable on update; `updatedAt` must equal `request.time` on creation and every update.
5. **Email Verification & Path Hardening**: All standard writes require `request.auth.token.email_verified == true` and valid document IDs matching `^[a-zA-Z0-9_\-]+$` (`size() <= 128`).
6. **No Shadow / Ghost Fields**: `data.keys().hasAll(...) && data.keys().hasOnly(...)` on create and `incoming().diff(existing()).affectedKeys().hasOnly(...)` on update block undeclared fields.

## 2. The "Dirty Dozen" Payloads (Expected: `PERMISSION_DENIED`)
1. **Cross-User Profile Read**: User B (`uid: "user-b"`) calls `getDoc(/users/user-a)`.
2. **Cross-User File List**: User B calls `getDocs(/users/user-a/files)`.
3. **Cross-User File Delete**: User B calls `deleteDoc(/users/user-a/files/file-1)`.
4. **Identity Spoofing on Create**: User B creates `/users/user-b/files/file-2` with `ownerId: "user-a"`.
5. **Role/Shadow Field Injection**: User A creates `/users/user-a` with extra field `isAdmin: true`.
6. **Shadow Update on File Metadata**: User A updates `/users/user-a/files/file-1` adding `approvedByAdmin: true`.
7. **Immutable Field Tampering**: User A updates `/users/user-a/files/file-1` changing `uploadedAt` or `ownerId`.
8. **Client Clock Forgery**: User A creates `/users/user-a/files/file-3` with a backdated `uploadedAt` != `request.time`.
9. **ID Poisoning**: User A attempts to write `/users/user-a/files/../../../evil` or a 300-character document ID.
10. **String Size Bomb**: User A writes `/users/user-a/files/file-4` with `name` exceeding 200 characters.
11. **Unverified Email Write**: Unauthenticated or unverified-email token attempts to write `/users/user-a`.
12. **Terminal State Bypass on Appointment**: User A attempts to mutate an appointment after its `status` is `'Concluída'` or `'Cancelada'`.
