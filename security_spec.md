# Kharcha Firestore Security Specification

## 1. Data Invariants
1. **Single-Account Lock + UID Isolation**: Only the verified Google account `aatifshafi39@gmail.com` (`request.auth.token.email_verified == true`, `request.auth.token.email.lower() == 'aatifshafi39@gmail.com'`, `request.auth.token.firebase.sign_in_provider == 'google.com'`) whose `request.auth.uid == uid` can read or write `users/{uid}/expenses/{expenseId}` and `users/{uid}/settings/main`. Every other path and every other user/email is denied by default.
2. **Expense Write Validation**: Every expense must include valid `uid` matching `{uid}` and `request.auth.uid`, `date` matching `YYYY-MM-DD` (`^[0-9]{4}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$`), `item` string of 1–60 characters, `amountPaise` integer from `1` to `100000000` (₹0.01 to ₹10,00,000), `category` string of 1–40 characters, optional `amountNote` string up to 60 characters, optional `note` string up to 100 characters, and strict server timestamps (`createdAt == request.time` on create, immutable on update; `updatedAt == request.time` on create and update).
3. **Settings Write Validation**: Only `settingId == "main"` is permitted under `users/{uid}/settings/{settingId}` (`list` and `delete` denied). Bounded lists (`categories <= 40`, `favorites <= 30`, `categoryRules <= 100`), bounded map (`learnedCategories <= 200`), `monthlyBudgetPaise` integer `0..100000000`, `cycleStartDay` integer `1..28`, optional `setupCompleted` bool, and strict server timestamps.
4. **No Shadow Fields / Action-Based Updates**: Strict `hasAll`/`hasOnly` checks on create and `affectedKeys().hasOnly(...)` action branches on update prevent undeclared field injection.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read**: `GET /users/ownerUid/expenses/exp1` with `auth = null`.
2. **Different Google email**: `GET /users/otherUid/expenses/exp1` signed in as `someoneelse@gmail.com` (`uid = otherUid`, `email_verified = true`, `provider = google.com`).
3. **Wrong UID path with allowed email**: `GET /users/otherUid/expenses/exp1` signed in as `aatifshafi39@gmail.com` (`uid = ownerUid`).
4. **Email spoofing (`email_verified = false`)**: `CREATE /users/ownerUid/expenses/exp1` with `email = aatifshafi39@gmail.com` but `email_verified = false`.
5. **Non-Google provider spoofing**: `CREATE /users/ownerUid/expenses/exp1` with `email = aatifshafi39@gmail.com`, `email_verified = true`, but `sign_in_provider = 'password'`.
6. **Unauthorized path**: `GET /users/ownerUid/notes/note1` or `GET /expenses/exp1` even as the allowed owner.
7. **Shadow / ghost field injection**: `CREATE /users/ownerUid/expenses/exp1` including `isAdmin: true`.
8. **Invalid amount (`0`, negative, float, or > `100000000`)**: `CREATE /users/ownerUid/expenses/exp1` with `amountPaise: 0` or `100000001` or `10.5`.
9. **Invalid date or oversized item/category**: `CREATE /users/ownerUid/expenses/exp1` with `date: "27-11-2026"`, `item` length 61+, or `category` length 41+.
10. **Malformed ID poisoning**: `CREATE /users/ownerUid/expenses/bad..id` or 129+ char ID.
11. **Forged or mutated timestamps**: `CREATE` with `createdAt != request.time` or `UPDATE` altering `createdAt` or `uid`.
12. **Unbounded settings or invalid settingId**: `CREATE /users/ownerUid/settings/other`, `DELETE /users/ownerUid/settings/main`, or `cycleStartDay: 29`.
