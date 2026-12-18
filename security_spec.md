# StartupMatch Firestore Security Specification

## 1. Data Model & Relationship Mapping (Master Source of Truth)
- **Root safety net**: `match /{document=**} { allow read, write: if false; }`
- **`/users/{userId}` (`UserAccount`)**: Private account root for each verified Google-authenticated user. Stores strictly `uid`, `email`, `createdAt`, `updatedAt`. No resumes, GitHub data, LinkedIn links, profile summaries, display names, or photos are stored. `list` is permanently denied (`allow list: if false`).
- **`/users/{userId}/trackedJobs/{jobId}` (`TrackedJob`)**: Subcollection owned exclusively by `/users/{userId}`. Master Gate requires the parent `/users/{userId}` document to exist (verified via `existsAfter` on create and `exists` on get/update/delete) and `userId == request.auth.uid == resource/request.resource.data.userId`.
- **No admin role**: Every user is strictly isolated to their own subtree; no cross-user sharing or admin access exists.
- **Status transitions**: Personal job tracker entries intentionally allow the owner to move freely between `Saved`, `Applied`, `Interview`, `Offer`, `Rejected`, and `Not interested` (e.g., to fix an accidental click or record a reopened interview) and edit `notes` / `date`, while keeping `userId`, `jobKey`, and `createdAt` permanently immutable.

## 2. Data Invariants
1. Unauthenticated requests are denied for every read and write.
2. Users with `request.auth.token.email_verified != true` are denied on all reads and writes.
3. No user can `get`, `list`, `create`, `update`, or `delete` any document under another user's `{userId}`.
4. Listing `/users` is denied for everyone.
5. `UserAccount` accepts only `['uid', 'email', 'createdAt', 'updatedAt']`, and `email` must match `request.auth.token.email`.
6. `TrackedJob` accepts only the 13 exact schema keys — shadow/ghost fields (such as `resumeText`, `githubUrl`, `profileSummary`, `isAdmin`, `role`) are rejected on both create and update.
7. `userId`, `jobKey`, and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create and update.
8. Document IDs `{userId}` and `{jobId}` must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` chars on all single-document operations (`get`, `create`, `update`, `delete`). `jobId` further matches `^job_[0-9a-f]{48}$` on create.
9. `status` must be one of `['Saved', 'Applied', 'Interview', 'Offer', 'Rejected', 'Not interested']`.
10. `date` must match `^(|\d{4}-\d{2}-\d{2})$` and must be non-empty when `status == 'Applied'`.
11. `applyLink` and `sourceUrl` must be empty string or start with `http://` or `https://` (`<= 2048` chars) — blocking `javascript:` and `data:` URIs.
12. Every string field has an explicit `.size()` ceiling matching `firebase-blueprint.json` verbatim.

## 3. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Read (`GET /users/alice/trackedJobs/job_...`)**: `auth: null` -> `PERMISSION_DENIED`.
2. **Cross-User PII Read (`GET /users/alice`)**: `auth.uid: "bob"` -> `PERMISSION_DENIED`.
3. **Cross-User Tracker List (`LIST /users/alice/trackedJobs`)**: `auth.uid: "bob"` -> `PERMISSION_DENIED`.
4. **Root Users Enumeration (`LIST /users`)**: `auth.uid: "alice"` -> `PERMISSION_DENIED`.
5. **Unverified Email Write (`CREATE /users/alice`)**: `email_verified: false` -> `PERMISSION_DENIED`.
6. **Email Spoofing (`CREATE /users/alice`)**: `email: "victim@example.com"` when `auth.token.email: "alice@example.com"` -> `PERMISSION_DENIED`.
7. **Shadow / Ghost Privacy Field (`CREATE /users/alice`)**: includes `resumeText: "..."` or `isAdmin: true` -> `PERMISSION_DENIED`.
8. **Shadow / Ghost Tracker Field (`CREATE /users/alice/trackedJobs/job_...`)**: includes `githubUrl: "https://github.com/alice"` -> `PERMISSION_DENIED`.
9. **Identity Spoofing on Subcollection (`CREATE /users/alice/trackedJobs/job_...`)**: `userId: "bob"` while `auth.uid: "alice"` -> `PERMISSION_DENIED`.
10. **Immutable Field Tampering (`UPDATE /users/alice/trackedJobs/job_...`)**: modifies `jobKey`, `userId`, or `createdAt` -> `PERMISSION_DENIED`.
11. **Backdated / Forged Timestamp (`CREATE /users/alice/trackedJobs/job_...`)**: `createdAt != request.time` -> `PERMISSION_DENIED`.
12. **Invalid Status / XSS URL / Oversized Notes / Bad ID**: `status: "Hired"`, `applyLink: "javascript:alert(1)"`, `notes` of 2,001 chars, `status: "Applied"` with `date: ""`, or `jobId` with 200 chars -> `PERMISSION_DENIED`.
