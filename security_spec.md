# Aryan AI Security Specification (Phase 0)

## 1. Data Invariants
1. A conversation at `/users/{userId}/conversations/{conversationId}` can only be read, created, updated, or deleted by the verified authenticated user whose `request.auth.uid == userId` and `request.auth.token.email_verified == true`.
2. A message at `/users/{userId}/conversations/{conversationId}/messages/{messageId}` cannot exist without an existing parent conversation at `/users/{userId}/conversations/{conversationId}` owned by `request.auth.uid`, and must match `conversationId` and `userId`.
3. Every document ID (`userId`, `conversationId`, `messageId`) must match `^[a-zA-Z0-9_\-]+$` with length `1..128`.
4. All `createdAt` and `updatedAt` timestamps must match `request.time`; `createdAt`, `id`, and `userId` are immutable after creation.
5. No unvalidated shadow fields (`hasOnly(...)`) are permitted on create or update.

## 2. The "Dirty Dozen" Adversarial Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read/write**: Read `/users/u1/conversations/c1` with `auth == null`.
2. **Unverified email write**: Create conversation as `u1` with `email_verified: false`.
3. **Cross-user impersonation**: User `u2` creates `/users/u1/conversations/c1` with `userId: "u1"`.
4. **UID mismatch in payload**: User `u1` creates `/users/u1/conversations/c1` with `userId: "u2"`.
5. **Shadow field injection on create**: User `u1` creates conversation with extra field `isAdmin: true`.
6. **Shadow field injection on update**: User `u1` updates conversation with `affectedKeys` including `isPremium: true`.
7. **Immutable field mutation**: User `u1` updates conversation trying to change `createdAt` or `userId`.
8. **Client-forged timestamp**: User `u1` creates conversation with `createdAt: Timestamp(2020-01-01)` instead of `request.time`.
9. **Path ID poisoning**: User `u1` creates conversation with 1500-char `conversationId` or invalid characters `../evil`.
10. **Orphaned message write**: User `u1` creates message at `/users/u1/conversations/nonexistent/messages/m1`.
11. **Message text exhaustion**: User `u1` creates message with `text` exceeding 50,000 characters or empty string.
12. **Blanket list scraping**: User `u2` lists `/users/u1/conversations`.
