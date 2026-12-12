# RESPECT FANS — Security Specification

## 1. Data Invariants
1. User profiles (`users/{userId}`) never expose PII (`email`); PII is isolated in `users/{userId}/private/info`, accessible only to the owner or verified admin (`respect.mhnd@gmail.com`).
2. Users cannot self-assign `role: 'admin'` or clear `isBanned: true`; only verified admins can mutate `role` or `isBanned` or write to `admins/{uid}`, `site_config`, `featured_streamers`, or `broadcasts`.
3. Every subcollection document (`favorites`, `history`, `settings`, `notifications`) strictly binds `ownerId == request.auth.uid == userId` and verifies parent `users/{userId}` exists and is not banned on writes.
4. Chat messages (`channels/{channelSlug}/messages/{messageId}`) require authenticated, verified, non-banned users, enforce `authorUid == request.auth.uid`, forbid spoofing `isAdminBadge: true`, and cap `text` at 300 characters.
5. All timestamps (`createdAt`, `updatedAt`, `addedAt`, `watchedAt`) are validated against `request.time`.
6. All document IDs are checked against `^[a-zA-Z0-9_-]+$` and bounded to `<= 128` characters.
7. Compacted `daily_stats/{dayId}` documents enforce `YYYY-MM-DD` IDs, verified non-banned writers (`recordedByUid == request.auth.uid`), and strictly non-decreasing `samplesCount`, `peakViewers`, and `totalLiveMinutes` on non-admin updates.
8. User notification preferences (`notifMode`, `notifSelectedSlugs <= 200`, boolean toggles) and `daily_report` notifications keep `ownerId` immutable and restrict client updates on notifications to `isRead` only.

## 2. Dirty Dozen Attack Payloads (Must Return PERMISSION_DENIED)
1. **Unverified Admin Email Spoof**: User with `email: 'respect.mhnd@gmail.com'` and `email_verified: false` tries to write `site_config/global`.
2. **Self-Promotion on Signup**: New user creates `users/{uid}` with `role: 'admin'`.
3. **Self-Unban Attack**: Banned user updates `users/{uid}` setting `isBanned: false`.
4. **Shadow Field Injection**: User creates `users/{uid}/favorites/xqc` with extra field `isFeatured: true`.
5. **Cross-Tenant Favorite Theft**: User A lists or writes `users/userB/favorites/xqc`.
6. **PII Leak Attempt**: Signed-in User A reads `users/userB/private/info`.
7. **ID Poisoning**: User tries to create a favorite with a 500-char or `/` containing document ID.
8. **Backdated Timestamp Spoof**: User creates `stats_snapshots/snap1` with `createdAt` set to a client-chosen past date.
9. **Chat Impersonation**: Non-admin user creates chat message with `authorUid: 'otherUser'` or `isAdminBadge: true`.
10. **Banned User Chat Bypass**: User with `isBanned: true` in `users/{uid}` posts a message to `channels/kick/messages/m1`.
11. **Broadcast Injection**: Non-admin user creates a document in `broadcasts/{id}`.
12. **Chat Payload Exhaustion**: Signed-in user sends a 5,000-character message in `channels/kick/messages/m2`.
