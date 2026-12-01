# HydroTrace Security Specification (Phase 0)

## 1. Data Invariants
1. **Owner-Isolated Profiles (`/users/{userId}`)**: Only the authenticated user with `request.auth.uid == userId` and verified email can read, create, or update their profile; `uid` and `joinedAt` are immutable.
2. **Authentic Water Report Creation (`/waterReports/{reportId}`)**: Only authenticated, email-verified users can create reports; `authorUid` must equal `request.auth.uid`, initial `status` must be `'reported'`, initial `verificationCount` must be `0`, and `createdAt`/`updatedAt` must equal `request.time`.
3. **Terminal State Locking**: Once a water report reaches `status == 'mitigated'`, no further mutations are permitted.
4. **Atomic Verification Integrity (`/waterReports/{reportId}/verifications/{verifierUid}`)**: A user may verify a report at most once (`verifierUid == request.auth.uid`), parent report must exist, and `verificationCount` must increment atomically by `+1` in the same batch (`getAfter` / `existsAfter`).

## 2. The Dirty Dozen Adversarial Payloads
1. Unauthenticated create on `/waterReports/rep_1` -> `PERMISSION_DENIED`.
2. Spoofed `authorUid` (`authorUid: "other_user"`) on `/waterReports/rep_2` -> `PERMISSION_DENIED`.
3. Oversized 10KB `reportId` path variable -> `PERMISSION_DENIED`.
4. Shadow field (`isOfficialAdmin: true`) injected on `/waterReports/rep_3` -> `PERMISSION_DENIED`.
5. Pre-verified report creation (`status: "verified"`, `verificationCount: 99`) -> `PERMISSION_DENIED`.
6. Client-forged `createdAt` timestamp (`"2020-01-01T00:00:00Z"`) -> `PERMISSION_DENIED`.
7. Non-owner attempting to edit `title` or mark `'mitigated'` -> `PERMISSION_DENIED`.
8. Editing a report after `status == 'mitigated'` -> `PERMISSION_DENIED`.
9. Verifying a non-existent `/waterReports/missing/verifications/uid` -> `PERMISSION_DENIED`.
10. Verifying without incrementing parent `verificationCount` by `+1` -> `PERMISSION_DENIED`.
11. Reading another user's `/users/{otherUid}` profile -> `PERMISSION_DENIED`.
12. Out-of-bounds coordinates (`latitude: 999`) or oversized `description` (> 600 chars) -> `PERMISSION_DENIED`.
