# Security Specification & Payload-First TDD (`Aetherknight`)

## 1. Core Data Invariants
1. **Master Account Ownership (`/users/{userId}`)**:
   - Every user account document stores PII (`email`, `uid`, `displayName`) and can ONLY be read (`get`) or written by `request.auth.uid == userId`. Broad `list` queries on `/users` are strictly forbidden.
2. **Master Gate & Slot Integrity (`/users/{userId}/characters/{slotId}`)**:
   - A character slot document can ONLY exist under an existing parent `/users/{userId}` document (`exists(/databases/$(database)/documents/users/$(userId))`), and `slotId` MUST be one of `['slot_1', 'slot_2', 'slot_3', 'slot_4']`.
   - `userId`, `slotId`, `characterClass`, and `createdAt` are immutable after creation.
   - Once `characterNameLocked == true`, `displayName` inside the slot is locked and cannot be silently mutated in updates.
   - `list` queries on `/users/{userId}/characters` MUST match `request.auth.uid == userId` and `resource.data.userId == request.auth.uid`.
3. **Unique Character Name Reservation (`/characterNames/{nameKey}`)**:
   - `nameKey` MUST match `^n_[0-9a-f]{4,192}$` (UTF-8 hex of normalized 2–24 char name).
   - `ownerUid` MUST equal `request.auth.uid` on create and remain immutable on update.
   - Only the owning account (`existing().ownerUid == request.auth.uid`) may update (reclaim for a new slot after deleting old slot) or delete its name reservation.
   - Broad `list` queries on `/characterNames` are strictly forbidden to prevent scraping all player names.
4. **Verified Admin Maps (`/worldMaps/{mapId}`)**:
   - Public `get` is permitted for valid map IDs (`^[a-zA-Z0-9_:\\-]+$`), while `list` is disabled.
   - Writes to `worldMaps` MUST verify `request.auth.token.email_verified == true`, a whitelisted admin email, `updatedBy == request.auth.uid`, and `updatedAt == request.time`.
5. **Temporal Integrity**:
   - All `createdAt` and `updatedAt` timestamps on Firestore writes MUST equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (Expected: `PERMISSION_DENIED`)

1. **Identity Spoofing on Character Name Lock (`characterNames/{nameKey}` create)**:
   - Payload: `{ ownerUid: "victim_uid", slotId: "slot_1", displayName: "Hero", normalizedName: "hero", createdAt: serverTimestamp, updatedAt: serverTimestamp }` sent by `"attacker_uid"`.
2. **Name Hijacking (`characterNames/{nameKey}` update/delete by non-owner)**:
   - Payload: Update `slotId: "slot_2"` on an existing name lock whose `ownerUid` is `"victim_uid"`.
3. **Unauthenticated / Cross-User Slot Creation (`users/victim_uid/characters/slot_1` create)**:
   - Payload: Valid character document sent by `"attacker_uid"` targeting `"victim_uid"`.
4. **Orphan Character Slot Without Parent User Doc (`users/{uid}/characters/slot_1` create)**:
   - Payload: Valid slot document when `/users/{uid}` does not exist.
5. **Shadow / Ghost Field Injection (`users/{uid}/characters/slot_1` create/update)**:
   - Payload: Valid slot payload plus `{ isAdmin: true }` or `{ role: "gm" }`.
6. **Immutable Class / Slot Mutation (`users/{uid}/characters/slot_1` update)**:
   - Payload: Update changing `characterClass` from `"mage"` to `"knight"` or mutating `createdAt` / `userId`.
7. **Locked Character Name Tampering (`users/{uid}/characters/slot_1` update)**:
   - Payload: Update changing `displayName` when `existing().characterNameLocked == true`.
8. **ID / Path Poisoning (`characterNames/../../../users/victim` or 500-char `nameKey` or `slot_99`)**:
   - Payload: Target invalid `slotId: "slot_99"` or non-hex `nameKey: "bad_key!"`.
9. **Resource / Array Poisoning (`users/{uid}/characters/slot_1` update)**:
   - Payload: `learnedSkills` array with 100 items or `displayName` string of 2,000 characters.
10. **Client Timestamp Forgery (`users/{uid}` or `characterNames/{nameKey}` create)**:
    - Payload: `createdAt: Timestamp.fromMillis(0)` instead of `request.time`.
11. **PII Leak / Unscoped List (`users` collection list or `users/victim_uid` get)**:
    - Operation: `getDocs(collection(db, "users"))` or `getDoc(doc(db, "users", "victim_uid"))` as `"attacker_uid"`.
12. **Admin Email Spoofing Without Verification (`worldMaps/village_stamina_v1` set)**:
    - Auth: `email: "sova2519@gmail.com"`, `email_verified: false` attempting to overwrite a world map.
13. **Inventory Overflow / Negative Gold Tampering (`users/{uid}/characters/slot_1` update)**:
    - Payload: `{ gold: 999999999 }` or `{ hpPotions: -50 }` attempting to bypass integer bounds.
14. **Save Rollback Attack (`users/{uid}/characters/slot_1` update)**:
    - Payload: Decrementing `saveRevision` below `existing().saveRevision` to restore pre-trade items.
15. **Trade Audit Receipt Tampering / Cross-User Read (`/trades/{tradeId}`)**:
    - Payload: Third-party `get`/`list`/`create` where `request.auth.uid` is neither `partyAUid` nor `partyBUid`, or any `update`/`delete` on an existing receipt.

## 3. Trade & Anti-Rollback Invariants
- **Numeric Inventory Caps**: All currency, consumable, stone, and material integers on `/users/{userId}/characters/{slotId}` are strictly bounded (`gold <= 10,000,000`, `crystalSeals <= 9,999,999`, stones `<= 99,999`, materials/scrolls `<= 9,999`, potions/cores/gloves `<= 999`, glove durability `<= 100`).
- **Monotonic Anti-Rollback Revision**: Once `saveRevision` exists on a character slot, updates cannot decrease `saveRevision`.
- **Immutable Trade Audit Log (`/trades/{tradeId}`)**: Trade receipts require two distinct participant UIDs (`partyAUid != partyBUid`), authenticated caller participation, server timestamp (`createdAt == request.time`), bounded gold/item lists (`<= 12`), and forbid all updates and deletes.

