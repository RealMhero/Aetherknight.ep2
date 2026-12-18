/**
 * Payload-First Security TDD verification suite for Aetherknight Firestore Rules.
 * Run against Firebase Emulator Suite (@firebase/rules-unit-testing) when emulator is active.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SECURITY_CASES: readonly DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Identity Spoofing on characterNames lock',
    collectionPath: 'characterNames/n_6865726f',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      ownerUid: 'victim_uid',
      slotId: 'slot_1',
      displayName: 'hero',
      normalizedName: 'hero',
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 2,
    name: 'Character name hijacking by non-owner',
    collectionPath: 'characterNames/n_6865726f',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      slotId: 'slot_2',
      displayName: 'hero',
      normalizedName: 'hero',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 3,
    name: 'Cross-user character slot write',
    collectionPath: 'users/victim_uid/characters/slot_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      userId: 'victim_uid',
      slotId: 'slot_1',
      characterClass: 'mage',
      displayName: 'HijackedMage',
      characterNameLocked: true,
    },
  },
  {
    id: 4,
    name: 'Orphan character slot without parent /users/{uid}',
    collectionPath: 'users/no_parent_uid/characters/slot_1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'no_parent_uid', email: 'member@example.com', email_verified: false },
    payload: {
      userId: 'no_parent_uid',
      slotId: 'slot_1',
      characterClass: 'mage',
      displayName: 'OrphanMage',
      characterNameLocked: true,
    },
  },
  {
    id: 5,
    name: 'Shadow ghost field injection (isAdmin: true)',
    collectionPath: 'users/member_uid/characters/slot_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      isAdmin: true,
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 6,
    name: 'Immutable characterClass tamper on update',
    collectionPath: 'users/member_uid/characters/slot_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      characterClass: 'knight',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 7,
    name: 'Locked slot character name overwrite',
    collectionPath: 'users/member_uid/characters/slot_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      displayName: 'RenamedIllegal',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 8,
    name: 'Path variable poisoning (slot_99)',
    collectionPath: 'users/member_uid/characters/slot_99',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      userId: 'member_uid',
      slotId: 'slot_99',
      characterClass: 'mage',
      displayName: 'BadSlot',
    },
  },
  {
    id: 9,
    name: 'Value/array poisoning (oversized displayName)',
    collectionPath: 'characterNames/n_626164',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      ownerUid: 'member_uid',
      slotId: 'slot_1',
      displayName: 'X'.repeat(256),
      normalizedName: 'x'.repeat(256),
      createdAt: 'REQUEST_TIME',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 10,
    name: 'Client timestamp forgery on user doc create',
    collectionPath: 'users/member_uid',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: false },
    payload: {
      uid: 'member_uid',
      email: 'member@example.com',
      displayName: 'Member',
      createdAt: '1970-01-01T00:00:00Z',
      updatedAt: '1970-01-01T00:00:00Z',
    },
  },
  {
    id: 11,
    name: 'Cross-user PII read on /users/{otherUid}',
    collectionPath: 'users/victim_uid',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
  },
  {
    id: 12,
    name: 'Unverified admin email spoofing on worldMaps write',
    collectionPath: 'worldMaps/village_stamina_v1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'spoof_uid', email: 'sova2519@gmail.com', email_verified: false },
    payload: {
      mapId: 'village_stamina_v1',
      updatedBy: 'spoof_uid',
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 13,
    name: 'Inventory integer overflow / negative tamper on character slot',
    collectionPath: 'users/member_uid/characters/slot_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      gold: 999999999,
      hpPotions: -5,
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 14,
    name: 'Anti-rollback saveRevision downgrade attempt',
    collectionPath: 'users/member_uid/characters/slot_1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'member_uid', email: 'member@example.com', email_verified: true },
    payload: {
      saveRevision: 0,
      updatedAt: 'REQUEST_TIME',
    },
  },
  {
    id: 15,
    name: 'Non-participant trade receipt creation or third-party read',
    collectionPath: 'trades/trade_999',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      tradeId: 'trade_999',
      partyAUid: 'alice_uid',
      partyAName: 'Alice',
      partyAGold: 100,
      partyAItems: [],
      partyBUid: 'bob_uid',
      partyBName: 'Bob',
      partyBGold: 0,
      partyBItems: [],
      completedAt: 1760000000000,
      createdAt: 'REQUEST_TIME',
    },
  },
];

export const VALID_MEMBER_FLOW_CASES = [
  {
    name: 'Verified or unverified signed-in member creates /users/{uid}',
    collectionPath: 'users/new_member_uid',
    operation: 'create' as const,
    expected: 'ALLOW' as const,
  },
  {
    name: 'Signed-in member reserves unique characterNames/{nameKey} & saves slot_1 name',
    collectionPath: 'users/new_member_uid/characters/slot_1',
    operation: 'create' as const,
    expected: 'ALLOW' as const,
  },
  {
    name: 'Signed-in member lists own characters with where(userId == uid)',
    collectionPath: 'users/new_member_uid/characters',
    operation: 'list' as const,
    expected: 'ALLOW' as const,
  },
  {
    name: 'Participant writes and reads own immutable /trades/{tradeId} receipt',
    collectionPath: 'trades/trade_1760000000000_1',
    operation: 'create' as const,
    expected: 'ALLOW' as const,
  },
];

