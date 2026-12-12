# Kharcha Firestore Security Specification

## 1. Data Invariants
1. **Single-Account Lock + UID Isolation**: Only the verified Google account `aatifshafi39@gmail.com` (`request.auth.token.email_verified == true`, `request.auth.token.email.lower() == 'aatifshafi39@gmail.com'`, `request.auth.token.firebase.sign_in_provider == 'google.com'`) whose `request.auth.uid == uid` can read or write `users/{uid}/expenses/{expenseId}`, `users/{uid}/pots/{potId}`, `users/{uid}/movements/{movementId}`, and `users/{uid}/settings/main`. Every other path and every other user/email is denied by default.
2. **Expense Write Validation**: Every expense must include valid `uid` matching `{uid}` and `request.auth.uid`, `date` matching `YYYY-MM-DD`, `item` string of 1–60 characters, `amountPaise` integer from `1` to `100000000`, `category` string of 1–40 characters, optional `amountNote` string up to 60 characters, optional `note` string up to 100 characters, optional `potId` matching `^[a-zA-Z0-9_\-]+$` (1–128 chars), and strict server timestamps (`createdAt == request.time` on create, immutable on update; `updatedAt == request.time` on create and update).
3. **MoneyPot Write Validation (`users/{uid}/pots/{potId}`)**: Must include valid `uid`, `name` (1–40 chars), `kind` in `['account', 'cash', 'savings', 'other']`, `anchorBalancePaise` integer `-100000000..100000000`, `anchorDate` matching `YYYY-MM-DD`, `anchorSetAt` timestamp (`== request.time` on create and on re-anchor update), `spendable` bool, `archived` bool, optional `isDefault` bool, and strict server timestamps (`createdAt`, `updatedAt`). Updates are restricted to explicit action branches (re-anchor, edit metadata, archive/unarchive). Deletes are denied (pots are archived, never deleted, to preserve historical movement references).
4. **MoneyMovement Write Validation (`users/{uid}/movements/{movementId}`)**: Must include valid `uid`, `date` matching `YYYY-MM-DD`, `type` in `['received', 'transfer']`, `toPotId` valid ID, `amountPaise` integer `1..100000000`, optional `note` up to 100 chars, and `createdAt == request.time`. If `type == 'transfer'`, `fromPotId` must be present, valid, and `fromPotId != toPotId`. If `type == 'received'`, `fromPotId` must NOT be present. Updates are denied (movements are immutable; users delete with Undo and recreate).
5. **Settings Write Validation**: Only `settingId == "main"` is permitted under `users/{uid}/settings/{settingId}` (`list` and `delete` denied). Bounded lists (`categories <= 40`, `favorites <= 30`, `categoryRules <= 100`), bounded maps (`learnedCategories <= 200`, optional `learnedPots <= 200`), `monthlyBudgetPaise` integer `0..100000000`, `cycleStartDay` integer `1..28`, optional `setupCompleted` bool, and strict server timestamps.
6. **No Shadow Fields / Action-Based Updates**: Strict `hasAll`/`hasOnly` checks on create and `affectedKeys().hasOnly(...)` action branches on update prevent undeclared field injection.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/ownerUid/pots/pot1` with `auth = null`.
2. **Different Google email**: `GET /users/otherUid/movements/mov1` signed in as `someoneelse@gmail.com`.
3. **Wrong UID path with allowed email**: `GET /users/otherUid/pots/pot1` signed in as `aatifshafi39@gmail.com` (`uid = ownerUid`).
4. **Email spoofing (`email_verified = false`)**: `CREATE /users/ownerUid/pots/pot1` with `email = aatifshafi39@gmail.com`, `email_verified = false`.
5. **Non-Google provider spoofing**: `CREATE /users/ownerUid/movements/mov1` with `sign_in_provider = 'password'`.
6. **Unauthorized path**: `GET /users/ownerUid/notes/note1` or `GET /pots/pot1`.
7. **Shadow / ghost field injection**: `CREATE /users/ownerUid/pots/pot1` including `isAdmin: true`.
8. **Self-transfer attack**: `CREATE /users/ownerUid/movements/mov1` with `type: 'transfer'`, `fromPotId: 'pot1'`, `toPotId: 'pot1'`.
9. **Invalid received movement with fromPotId or zero amount**: `CREATE /users/ownerUid/movements/mov1` with `type: 'received'`, `fromPotId: 'pot1'`, or `amountPaise: 0`.
10. **Invalid pot kind or oversized name**: `CREATE /users/ownerUid/pots/pot1` with `kind: 'crypto'` or `name` length 41+.
11. **Forged timestamps or immutable movement update**: `UPDATE /users/ownerUid/movements/mov1` or `CREATE` pot with `anchorSetAt != request.time`.
12. **Pot deletion or invalid expense potId**: `DELETE /users/ownerUid/pots/pot1`, or `CREATE /users/ownerUid/expenses/exp1` with `potId: 'bad..id'`.
