import {
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocFromServer,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  get as rtdbGet,
  onValue as rtdbOnValue,
  ref as rtdbRef,
  remove as rtdbRemove,
  serverTimestamp as rtdbServerTimestamp,
  set as rtdbSet,
} from 'firebase/database';
import type { User } from 'firebase/auth';
import {
  ALL_PRELOAD_IMAGE_PATHS,
  preloadImageWithFallback,
} from '../config/assetManifest';
import {
  ACTIVE_MAP_ID,
  ALL_DEFAULT_MAPS,
  CHARACTER_SLOT_IDS,
  type CharacterClass,
  type CharacterSlotId,
  getFallbackWorldMap,
  isAdminEmail,
  MAP_ID_PATTERN,
  MAP_LIMITS,
  type PlayerSaveData,
  sanitizeWorldMapData,
  type WorldMapData,
} from '../game/mapData';
import { sanitizePlayerPreferences } from '../game/settings';
import { DEFAULT_INVENTORY, PIECE_SLOT_LABEL_TH } from '../game/inventory';
import { clampGuildLevel, encodeGuildNameKey, MAX_GUILD_MEMBERS, normalizeGuildName } from '../shared/guildConfig';
import type { GuildMemberInfo, GuildRole, GuildState } from '../shared/multiplayer';
import { isSuperGmEmail, sanitizeSafeCharacterName, validateCharacterName } from '../shared/moderation';
import {
  type TradeCompletePayload,
  type TradeOfferPayload,
  TRADE_GOLD_CAP,
  TRADABLE_CONSUMABLE_MAP,
} from '../shared/trade';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  clampUpgradeLevel,
  createInitialGearItems,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  createStarterEquippedGear,
  DEFAULT_ALLOCATED_STATS,
  DEFAULT_EQUIPPED_GEAR,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceCounts,
  type GearUpgradeLevels,
  getClassPrimaryWeaponSlot,
  getDominantArmorTier,
  LEVEL_MILESTONE_REWARDS,
  MAX_PLAYER_LEVEL,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  reconcileGearInventory,
  sanitizeAllocatedStats,
  sanitizeGearSpecialOptions,
  STARTER_TIMED_WEAPON_REWARD_ID,
  TRANSFORM_COOLDOWN_SECONDS,
  TRANSFORM_DURATION_SECONDS,
} from '../game/progression';
import {
  auth,
  clearPendingRegistrationName,
  db,
  formatFirestoreSaveError,
  getPendingRegistrationName,
  handleFirestoreError,
  isFirebasePermissionError,
  isTransientFirestoreError,
  OperationType,
  rtdb,
  testConnection,
  USE_REALTIME_DATABASE,
} from './client';

export type MapLoadSource = 'firebase' | 'cache' | 'local';

export interface MapPreloadResult {
  mapData: WorldMapData;
  source: MapLoadSource;
  fromServer: boolean;
}

const MAP_CACHE_PREFIX = 'aetherknight_world_map_v3_';
const memoryMapCache = new Map<string, MapPreloadResult>();

function readCachedMap(mapId: string): WorldMapData | null {
  try {
    const raw = window.localStorage.getItem(`${MAP_CACHE_PREFIX}${mapId}`);
    if (!raw) return null;
    const parsed = sanitizeWorldMapData(JSON.parse(raw));
    if (!parsed || parsed.version < getFallbackWorldMap(mapId).version) return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedMap(mapData: WorldMapData): void {
  try {
    window.localStorage.setItem(`${MAP_CACHE_PREFIX}${mapData.mapId}`, JSON.stringify(mapData));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

async function fetchSingleWorldMap(
  validId: string,
  reachable: boolean,
): Promise<MapPreloadResult> {
  const cached = readCachedMap(validId);
  const fallbackMap = cached ?? getFallbackWorldMap(validId);

  if (!reachable) {
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  }

  const mapPath = `worldMaps/${validId}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, mapPath));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          const res: MapPreloadResult = { mapData: parsed, source: 'firebase', fromServer: true };
          memoryMapCache.set(validId, res);
          return res;
        }
      }
    } else {
      const snap = await getDoc(doc(db, 'worldMaps', validId));
      if (snap.exists()) {
        const parsed = sanitizeWorldMapData(snap.data());
        if (parsed && parsed.version >= fallbackMap.version) {
          writeCachedMap(parsed);
          const res: MapPreloadResult = { mapData: parsed, source: 'firebase', fromServer: true };
          memoryMapCache.set(validId, res);
          return res;
        }
      }
    }
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  } catch (error) {
    const msg = error instanceof Error ? error.message.toLowerCase() : '';
    if (
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('network') ||
      msg.includes('fetch') ||
      msg.includes('timeout') ||
      msg.includes('permission') ||
      msg.includes('not-found')
    ) {
      const res: MapPreloadResult = {
        mapData: fallbackMap,
        source: cached ? 'cache' : 'local',
        fromServer: false,
      };
      memoryMapCache.set(validId, res);
      return res;
    }
    const res: MapPreloadResult = {
      mapData: fallbackMap,
      source: cached ? 'cache' : 'local',
      fromServer: false,
    };
    memoryMapCache.set(validId, res);
    return res;
  }
}

export async function preloadWorldMap(
  mapId: string = ACTIVE_MAP_ID,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const cached = memoryMapCache.get(validId);
  if (cached) {
    onProgress?.(44, `แผนที่ "${cached.mapData.name}" พร้อมใช้งานแล้ว`);
    return cached;
  }
  const fallbackMap = readCachedMap(validId) ?? getFallbackWorldMap(validId);
  onProgress?.(18, `กำลังโหลดข้อมูลแผนที่ "${fallbackMap.name}"...`);
  const reachable = await testConnection();
  const res = await fetchSingleWorldMap(validId, reachable);
  onProgress?.(44, `เตรียมแผนที่ "${res.mapData.name}" เรียบร้อย`);
  return res;
}

export async function preloadAllWorldMaps(
  primaryMapId: string = ACTIVE_MAP_ID,
  onProgress?: (completed: number, total: number, mapName: string) => void,
): Promise<MapPreloadResult> {
  const validPrimary =
    MAP_ID_PATTERN.test(primaryMapId) && primaryMapId.length <= MAP_LIMITS.maxIdLength
      ? primaryMapId
      : ACTIVE_MAP_ID;
  const reachable = await testConnection();
  const mapList = ALL_DEFAULT_MAPS;
  let completed = 0;

  const results = await Promise.all(
    mapList.map(async (m) => {
      const res = await fetchSingleWorldMap(m.mapId, reachable);
      completed += 1;
      onProgress?.(completed, mapList.length, res.mapData.name);
      return res;
    }),
  );

  return (
    results.find((r) => r.mapData.mapId === validPrimary) ??
    memoryMapCache.get(validPrimary) ??
    fetchSingleWorldMap(validPrimary, reachable)
  );
}

export async function loadWorldMapForPortal(
  mapId: string,
  onProgress?: (pct: number, statusLabel: string) => void,
): Promise<MapPreloadResult> {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const mem = memoryMapCache.get(validId);
  if (mem) {
    onProgress?.(44, `กำลังเปิดประตูสู่ "${mem.mapData.name}"...`);
    return mem;
  }
  return preloadWorldMap(validId, onProgress);
}

export function subscribeToWorldMap(
  mapId: string,
  onMapUpdate: (mapData: WorldMapData, source: MapLoadSource) => void,
): Unsubscribe {
  const validId =
    MAP_ID_PATTERN.test(mapId) && mapId.length <= MAP_LIMITS.maxIdLength
      ? mapId
      : ACTIVE_MAP_ID;
  const mapPath = `worldMaps/${validId}`;
  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, mapPath),
      (snap) => {
        if (!snap.exists()) return;
        const parsed = sanitizeWorldMapData(snap.val());
        if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
          writeCachedMap(parsed);
          onMapUpdate(parsed, 'firebase');
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, mapPath);
      },
    );
  }
  return onSnapshot(
    doc(db, 'worldMaps', validId),
    (snap) => {
      if (!snap.exists()) return;
      const parsed = sanitizeWorldMapData(snap.data());
      if (parsed && parsed.version >= getFallbackWorldMap(validId).version) {
        writeCachedMap(parsed);
        onMapUpdate(parsed, 'firebase');
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, mapPath);
    },
  );
}

export function isVerifiedAdmin(): boolean {
  const user = auth.currentUser;
  return Boolean(user && user.emailVerified && isAdminEmail(user.email));
}

function buildStrictMapPayload(sanitized: WorldMapData, uid: string) {
  return {
    mapId: sanitized.mapId.slice(0, MAP_LIMITS.maxIdLength),
    name: sanitized.name.slice(0, MAP_LIMITS.maxNameLength),
    biome: sanitized.biome,
    version: sanitized.version,
    playableRadius: sanitized.playableRadius,
    terrainSize: sanitized.terrainSize,
    playerSpawn: {
      x: sanitized.playerSpawn.x,
      z: sanitized.playerSpawn.z,
      yaw: sanitized.playerSpawn.yaw,
    },
    bossSpawn: {
      x: sanitized.bossSpawn.x,
      z: sanitized.bossSpawn.z,
      name: sanitized.bossSpawn.name.slice(0, 64),
      level: sanitized.bossSpawn.level,
    },
    shrineCenter: {
      x: sanitized.shrineCenter.x,
      z: sanitized.shrineCenter.z,
    },
    castlePos: {
      x: sanitized.castlePos.x,
      y: sanitized.castlePos.y,
      z: sanitized.castlePos.z,
    },
    portals: JSON.parse(JSON.stringify(sanitized.portals.slice(0, MAP_LIMITS.maxPortals))),
    guardSpawns: JSON.parse(JSON.stringify(sanitized.guardSpawns.slice(0, MAP_LIMITS.maxGuards))),
    landmarks: JSON.parse(JSON.stringify(sanitized.landmarks.slice(0, MAP_LIMITS.maxLandmarks))),
    monsterSpawns: JSON.parse(JSON.stringify(sanitized.monsterSpawns.slice(0, MAP_LIMITS.maxMonsterSpawns))),
    crystalCoords: JSON.parse(JSON.stringify(sanitized.crystalCoords.slice(0, MAP_LIMITS.maxCrystals))),
    treeCoords: JSON.parse(JSON.stringify(sanitized.treeCoords.slice(0, MAP_LIMITS.maxTrees))),
    rockCoords: JSON.parse(JSON.stringify(sanitized.rockCoords.slice(0, MAP_LIMITS.maxRocks))),
    updatedBy: uid,
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };
}

export async function publishWorldMapToFirebase(mapData: WorldMapData): Promise<WorldMapData> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถอัปเดตแผนที่บน Firebase ได้');
  }

  const sanitized = sanitizeWorldMapData(mapData) ?? getFallbackWorldMap(ACTIVE_MAP_ID);
  const mapPath = `worldMaps/${sanitized.mapId}`;
  const payload = buildStrictMapPayload(sanitized, user.uid);

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, mapPath), payload);
    } else {
      await setDoc(doc(db, 'worldMaps', sanitized.mapId), payload);
    }
    writeCachedMap(sanitized);
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, mapPath);
  }
}

export async function publishAllWorldMapsToFirebase(): Promise<WorldMapData[]> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !isAdminEmail(user.email)) {
    throw new Error('เฉพาะผู้ดูแลระบบที่ยืนยันอีเมลแล้วเท่านั้นที่สามารถซิงค์แผนที่ทั้ง 5 แมพขึ้น Firebase ได้');
  }

  const results: WorldMapData[] = [];
  for (const mapDef of ALL_DEFAULT_MAPS) {
    const published = await publishWorldMapToFirebase(mapDef);
    results.push(published);
  }
  return results;
}

function sanitizeDisplayName(
  name: string | null | undefined,
  email?: string | null,
  allowGmOverride?: boolean,
): string {
  const allowGm = allowGmOverride ?? isSuperGmEmail(email ?? auth.currentUser?.email);
  const emailLocal = email?.split('@')[0];
  const safeEmailFallback = sanitizeSafeCharacterName(emailLocal, 'อัศวินแห่งเอเธอร์', 48, { allowGm });
  return sanitizeSafeCharacterName(name, safeEmailFallback, 48, { allowGm });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function normalizeYaw(yaw: number): number {
  if (!Number.isFinite(yaw)) return Math.PI;
  let wrapped = (yaw + Math.PI) % (Math.PI * 2);
  if (wrapped < 0) wrapped += Math.PI * 2;
  return round2(wrapped - Math.PI);
}

function clampCoord(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return round2(Math.min(max, Math.max(min, n)));
}

function clampInt(val: unknown, fallback: number, min: number, max: number): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

const LEGACY_TIER_ALIAS: ReadonlyArray<{ legacy: string; tier: ArmorSetTier }> = [
  { legacy: 'starter', tier: 'lv1' },
  { legacy: 'kings1', tier: 'lv20' },
  { legacy: 'kings2', tier: 'lv30' },
];

function sanitizeSetCounts(raw: Record<string, unknown>): Record<ArmorSetTier, number> {
  const out: Record<ArmorSetTier, number> = {
    lv1: Math.min(999, Math.max(1, Math.round(typeof raw.starterSets === 'number' ? raw.starterSets : DEFAULT_INVENTORY.setCounts.lv1))),
    lv10: 0,
    lv20: Math.min(999, Math.max(0, Math.round(typeof raw.kings1Sets === 'number' ? raw.kings1Sets : 0))),
    lv30: Math.min(999, Math.max(0, Math.round(typeof raw.kings2Sets === 'number' ? raw.kings2Sets : 0))),
    lv40: 0,
    lv50: 0,
  };
  const src = raw.setCounts && typeof raw.setCounts === 'object' ? (raw.setCounts as Record<string, unknown>) : null;
  if (src) {
    for (const tier of ARMOR_SET_ORDER) {
      const val = src[tier];
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[tier] = Math.min(999, Math.max(tier === 'lv1' ? 1 : 0, Math.round(val)));
      }
    }
  }
  return out;
}

function sanitizePieceCounts(
  raw: unknown,
  setCounts: Record<ArmorSetTier, number>,
  characterClass: CharacterClass = 'knight',
): GearPieceCounts {
  const out = createInitialPieceCounts(1, characterClass);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const primaryWeapon =
    characterClass === 'elf'
      ? 'bow'
      : characterClass === 'mage'
        ? 'orb'
        : characterClass === 'assassin'
          ? 'dagger'
          : 'sword';

  for (const tier of ARMOR_SET_ORDER) {
    const alias = LEGACY_TIER_ALIAS.find((a) => a.tier === tier);
    const tierRawObj =
      src[tier] && typeof src[tier] === 'object'
        ? (src[tier] as Record<string, unknown>)
        : alias && src[alias.legacy] && typeof src[alias.legacy] === 'object'
          ? (src[alias.legacy] as Record<string, unknown>)
          : null;
    for (const piece of GEAR_PIECE_ORDER) {
      const val = tierRawObj?.[piece];
      const minWeapon = tier === 'lv1' && piece === primaryWeapon ? 1 : 0;
      if (typeof val === 'number' && Number.isFinite(val)) {
        out[tier][piece] = Math.min(999, Math.max(minWeapon, Math.round(val)));
      } else {
        const isOtherWeapon =
          (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') &&
          piece !== primaryWeapon;
        out[tier][piece] = isOtherWeapon
          ? 0
          : Math.min(999, Math.max(minWeapon, setCounts[tier] ?? 0));
      }
    }
  }
  return out;
}

function sanitizeUpgradeLevels(raw: unknown): GearUpgradeLevels {
  const out = createInitialUpgradeLevels();
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  for (const tier of ARMOR_SET_ORDER) {
    const alias = LEGACY_TIER_ALIAS.find((a) => a.tier === tier);
    const tierRaw =
      src[tier] && typeof src[tier] === 'object'
        ? (src[tier] as Record<string, unknown>)
        : alias && src[alias.legacy] && typeof src[alias.legacy] === 'object'
          ? (src[alias.legacy] as Record<string, unknown>)
          : null;
    if (!tierRaw) continue;
    for (const piece of GEAR_PIECE_ORDER) {
      out[tier][piece] = clampUpgradeLevel(tierRaw[piece]);
    }
  }
  return out;
}

function sanitizeEquippedGear(
  raw: unknown,
  pieceCounts: GearPieceCounts,
  level: number,
  legacySet: ArmorSetTier,
  characterClass: CharacterClass = 'knight',
): EquippedGearMap {
  const out: EquippedGearMap = createStarterEquippedGear(characterClass);
  if (raw && typeof raw === 'object') {
    const src = raw as Record<string, unknown>;
    for (const piece of GEAR_PIECE_ORDER) {
      const candidate = normalizeGearSlotTier(src[piece], 'none');
      if (candidate === 'none') {
        // Every piece — including weapons — can be freely unequipped
        out[piece] = 'none';
      } else if (
        (pieceCounts[candidate]?.[piece] ?? 0) > 0 &&
        level >= ARMOR_SET_DEFS[candidate].requiredLevel
      ) {
        out[piece] = candidate;
      } else {
        out[piece] = 'none';
      }
    }
    return out;
  }

  if (legacySet !== 'lv1' && level >= ARMOR_SET_DEFS[legacySet].requiredLevel) {
    for (const piece of GEAR_PIECE_ORDER) {
      if ((pieceCounts[legacySet]?.[piece] ?? 0) > 0) {
        out[piece] = legacySet;
      }
    }
  }
  return out;
}

const VALID_CLAIMED_REWARD_LEVELS = new Set([
  ...LEVEL_MILESTONE_REWARDS.map((r) => r.level),
  STARTER_TIMED_WEAPON_REWARD_ID,
]);

function sanitizeClaimedLevelRewards(raw: unknown): number[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  for (const val of raw) {
    const n = Math.round(Number(val));
    if (VALID_CLAIMED_REWARD_LEVELS.has(n)) {
      seen.add(n);
    }
  }
  return Array.from(seen).sort((a, b) => a - b);
}

export function getDefaultLearnedSkillsForClass(characterClass: CharacterClass): string[] {
  if (characterClass === 'elf') return ['elf_bow_1'];
  if (characterClass === 'mage') return ['mage_orb_1'];
  if (characterClass === 'assassin') return ['assassin_dagger_1'];
  return ['knight_ds_1'];
}

export function sanitizeCharacterClass(raw: unknown): CharacterClass {
  if (raw === 'elf') return 'elf';
  if (raw === 'mage') return 'mage';
  if (raw === 'assassin') return 'assassin';
  return 'knight';
}

export function sanitizeLearnedSkills(raw: unknown, characterClass: CharacterClass): string[] {
  const starter =
    characterClass === 'elf'
      ? 'elf_bow_1'
      : characterClass === 'mage'
        ? 'mage_orb_1'
        : characterClass === 'assassin'
          ? 'assassin_dagger_1'
          : 'knight_ds_1';
  const out = new Set<string>([starter]);
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (typeof item === 'string' && item.length >= 1 && item.length <= 48 && out.size < 64) {
        out.add(item);
      }
    }
  }
  return Array.from(out);
}

function sanitizeSlotId(raw: unknown): CharacterSlotId | undefined {
  if (typeof raw !== 'string') return undefined;
  return (CHARACTER_SLOT_IDS as readonly string[]).includes(raw) ? (raw as CharacterSlotId) : undefined;
}

function sanitizeGuildIdField(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().slice(0, 128);
  return trimmed && MAP_ID_PATTERN.test(trimmed) ? trimmed : '';
}

function sanitizeGuildNameField(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 48);
}

function sanitizeGuildRoleField(raw: unknown): 'none' | GuildRole {
  if (raw === 'leader' || raw === 'vice_leader' || raw === 'member') {
    return raw;
  }
  return 'none';
}

export function parsePlayerSaveDoc(
  userId: string,
  raw: Record<string, unknown>,
  fallbackName: string,
  allowGm = false,
): PlayerSaveData {
  const rawMapId =
    typeof raw.lastMapId === 'string' && MAP_ID_PATTERN.test(raw.lastMapId)
      ? raw.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
      : ACTIVE_MAP_ID;
  const fallbackMap = getFallbackWorldMap(rawMapId);
  const maxCoord = Math.max(20, fallbackMap.playableRadius - 3);
  const rawHp = typeof raw.playerHp === 'number' ? raw.playerHp : Number(raw.playerHp);
  const parsedHp = Number.isFinite(rawHp) ? Math.min(500000, Math.max(0, Math.round(rawHp))) : 120;

  const characterClass = sanitizeCharacterClass(raw.characterClass);
  const slotId = sanitizeSlotId(raw.slotId);
  const learnedSkills = sanitizeLearnedSkills(raw.learnedSkills, characterClass);

  const level = Math.min(MAX_PLAYER_LEVEL, Math.max(1, Math.round(Number(raw.level) || 1)));
  const setCounts = sanitizeSetCounts(raw);
  const rawPieceCounts = sanitizePieceCounts(raw.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(raw.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(raw.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(raw.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(raw.equippedSet, 'lv1');
  const ownsCandidate =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel;
  const legacyEquippedSet = ownsCandidate ? candidateSet : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    raw.equippedGear,
    rawPieceCounts,
    level,
    legacyEquippedSet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: raw.gearItems,
    rawEquippedGearIds: raw.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = reconciledGear.gearSpecialOptions;
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const transformUnlocked = typeof raw.transformUnlocked === 'boolean' ? raw.transformUnlocked : false;
  const rawQuestStatus = raw.transformQuestStatus;
  const transformQuestStatus =
    transformUnlocked || rawQuestStatus === 'completed'
      ? 'completed'
      : rawQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : Math.min(50, Math.max(0, Math.round(Number(raw.transformQuestKills) || 0)));

  const isTransformed = transformUnlocked && typeof raw.isTransformed === 'boolean' ? raw.isTransformed : false;
  const rawRemainingSec =
    typeof raw.transformRemainingSec === 'number' && Number.isFinite(raw.transformRemainingSec)
      ? Math.min(TRANSFORM_DURATION_SECONDS, Math.max(0, Math.round(raw.transformRemainingSec)))
      : isTransformed
        ? TRANSFORM_DURATION_SECONDS
        : 0;
  const activeTransform = transformUnlocked && isTransformed && rawRemainingSec > 0;
  const rawCooldownSec =
    typeof raw.transformCooldownSec === 'number' && Number.isFinite(raw.transformCooldownSec)
      ? Math.min(TRANSFORM_COOLDOWN_SECONDS, Math.max(0, Math.round(raw.transformCooldownSec)))
      : 0;
  const transformCooldownSec = activeTransform ? 0 : rawCooldownSec;

  const characterNameLocked = typeof raw.characterNameLocked === 'boolean' ? raw.characterNameLocked : false;
  const rawDisplayName = typeof raw.displayName === 'string' ? raw.displayName : '';
  const resolvedDisplayName =
    characterNameLocked && rawDisplayName.length >= 1 && rawDisplayName.length <= 48
      ? rawDisplayName
      : sanitizeSafeCharacterName(
          rawDisplayName || undefined,
          fallbackName || 'อัศวินแห่งเอเธอร์',
          48,
          { allowGm },
        );

  return {
    userId,
    ...(slotId ? { slotId } : {}),
    characterClass,
    displayName: resolvedDisplayName,
    level,
    exp: Math.min(10000000, Math.max(0, Math.round(Number(raw.exp) || 0))),
    monstersSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.monstersSlain) || 0))),
    bossesSlain: Math.min(10000000, Math.max(0, Math.round(Number(raw.bossesSlain) || 0))),
    manaHits: Math.min(10000000, Math.max(0, Math.round(Number(raw.manaHits) || 0))),
    highestDamage: Math.min(10000000, Math.max(0, Math.round(Number(raw.highestDamage) || 0))),
    gold: Math.min(10000000, Math.max(0, Math.round(typeof raw.gold === 'number' ? raw.gold : DEFAULT_INVENTORY.gold))),
    hpPotions: Math.min(999, Math.max(0, Math.round(typeof raw.hpPotions === 'number' ? raw.hpPotions : DEFAULT_INVENTORY.hpPotions))),
    expPotions: Math.min(999, Math.max(0, Math.round(typeof raw.expPotions === 'number' ? raw.expPotions : 0))),
    divineElixirs: Math.min(999, Math.max(0, Math.round(typeof raw.divineElixirs === 'number' ? raw.divineElixirs : DEFAULT_INVENTORY.divineElixirs))),
    warpScrolls: Math.min(999, Math.max(0, Math.round(typeof raw.warpScrolls === 'number' ? raw.warpScrolls : DEFAULT_INVENTORY.warpScrolls))),
    transformScrolls: Math.min(
      9999,
      Math.max(0, Math.round(typeof raw.transformScrolls === 'number' ? raw.transformScrolls : DEFAULT_INVENTORY.transformScrolls)),
    ),
    manaShards: Math.min(9999, Math.max(0, Math.round(typeof raw.manaShards === 'number' ? raw.manaShards : 0))),
    ancientKeys: Math.min(9999, Math.max(0, Math.round(typeof raw.ancientKeys === 'number' ? raw.ancientKeys : 0))),
    magicScrolls: Math.min(9999, Math.max(0, Math.round(typeof raw.magicScrolls === 'number' ? raw.magicScrolls : 0))),
    beastTrophies: Math.min(9999, Math.max(0, Math.round(typeof raw.beastTrophies === 'number' ? raw.beastTrophies : 0))),
    bossCores: Math.min(999, Math.max(0, Math.round(typeof raw.bossCores === 'number' ? raw.bossCores : 0))),
    crystalSeals: Math.min(9999999, Math.max(0, Math.round(typeof raw.crystalSeals === 'number' ? raw.crystalSeals : 0))),
    upgradeStonesNormal: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesNormal === 'number' ? raw.upgradeStonesNormal : 0))),
    upgradeStonesHigh: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesHigh === 'number' ? raw.upgradeStonesHigh : 0))),
    upgradeStonesSuper: Math.min(99999, Math.max(0, Math.round(typeof raw.upgradeStonesSuper === 'number' ? raw.upgradeStonesSuper : 0))),
    miningGloves: Math.min(999, Math.max(0, Math.round(typeof raw.miningGloves === 'number' ? raw.miningGloves : 0))),
    miningGloveDurability: Math.min(100, Math.max(0, Math.round(typeof raw.miningGloveDurability === 'number' ? raw.miningGloveDurability : 0))),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec: activeTransform ? rawRemainingSec : 0,
    transformCooldownSec,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    ...(raw.guildId !== undefined ? { guildId: sanitizeGuildIdField(raw.guildId) } : {}),
    ...(raw.guildName !== undefined ? { guildName: sanitizeGuildNameField(raw.guildName) } : {}),
    ...(raw.guildRole !== undefined ? { guildRole: sanitizeGuildRoleField(raw.guildRole) } : {}),
    claimedLevelRewards: sanitizeClaimedLevelRewards(raw.claimedLevelRewards),
    learnedSkills,
    preferences: sanitizePlayerPreferences(raw.preferences, userId),
    lastMapId: fallbackMap.mapId,
    lastPosX: clampCoord(raw.lastPosX, fallbackMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(raw.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(raw.lastPosZ, fallbackMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: Number.isFinite(Number(raw.lastYaw))
      ? normalizeYaw(Number(raw.lastYaw))
      : round2(fallbackMap.playerSpawn.yaw),
    playerHp: parsedHp,
    saveRevision:
      typeof raw.saveRevision === 'number' && Number.isFinite(raw.saveRevision)
        ? Math.min(1_000_000_000, Math.max(0, Math.floor(raw.saveRevision)))
        : 0,
    ...(typeof raw.lastTradeId === 'string' && MAP_ID_PATTERN.test(raw.lastTradeId)
      ? { lastTradeId: raw.lastTradeId }
      : {}),
  };
}

export function computePlayerSaveDigest(snap: PlayerSaveData): string {
  const gearDigest = JSON.stringify(snap.equippedGear ?? {});
  const setsDigest = JSON.stringify(snap.setCounts ?? {});
  const piecesDigest = JSON.stringify(snap.pieceCounts ?? {});
  const upgradesDigest = JSON.stringify(snap.gearUpgradeLevels ?? {});
  const optionsDigest = JSON.stringify(snap.gearSpecialOptions ?? {});
  const gearItemsDigest = JSON.stringify(snap.gearItems ?? []);
  const equippedIdsDigest = JSON.stringify(snap.equippedGearIds ?? {});
  const allocDigest = JSON.stringify(snap.allocatedStats ?? DEFAULT_ALLOCATED_STATS);
  const prefsDigest = JSON.stringify(snap.preferences ?? {});
  const rewardsDigest = JSON.stringify(snap.claimedLevelRewards ?? []);
  const skillsDigest = JSON.stringify(snap.learnedSkills ?? []);
  return `${snap.slotId ?? ''}|${snap.characterClass}|${snap.displayName}|${snap.characterNameLocked ? 1 : 0}|${snap.guildId ?? ''}|${snap.guildName ?? ''}|${snap.guildRole ?? 'none'}|${snap.level}|${snap.exp}|${snap.monstersSlain}|${snap.bossesSlain}|${snap.manaHits}|${snap.highestDamage}|${snap.gold}|${snap.hpPotions}|${snap.expPotions}|${snap.divineElixirs}|${snap.warpScrolls}|${snap.transformScrolls ?? 0}|${snap.transformRemainingSec ?? 0}|${snap.transformCooldownSec ?? 0}|${snap.transformUnlocked ? 1 : 0}|${snap.transformQuestStatus ?? 'not_started'}|${snap.transformQuestKills ?? 0}|${rewardsDigest}|${skillsDigest}|${snap.manaShards}|${snap.ancientKeys}|${snap.magicScrolls}|${snap.beastTrophies}|${snap.bossCores}|${snap.crystalSeals}|${snap.upgradeStonesNormal}|${snap.upgradeStonesHigh}|${snap.upgradeStonesSuper}|${snap.miningGloves}|${snap.miningGloveDurability}|${setsDigest}|${snap.equippedSet}|${snap.armorEquipped}|${snap.weaponMode}|${snap.isTransformed ? 1 : 0}|${prefsDigest}|${gearDigest}|${piecesDigest}|${upgradesDigest}|${optionsDigest}|${gearItemsDigest}|${equippedIdsDigest}|${allocDigest}|${snap.lastMapId}|${snap.lastPosX}|${snap.lastPosY ?? 0}|${snap.lastPosZ}|${snap.lastYaw}|${snap.playerHp}`;
}

const LOCAL_SAVE_PREFIX = 'aetherknight_player_save_v1_';
const GUEST_UID_KEY = 'aetherknight_guest_uid_v1';
const GUEST_NAME_KEY = 'aetherknight_guest_name_v1';

export function getOrCreateGuestProfile(): { uid: string; displayName: string } {
  let uid = 'knight_local';
  let displayName = 'อัศวินแห่งเอเธอร์';
  try {
    const existingUid = window.localStorage.getItem(GUEST_UID_KEY);
    if (existingUid && MAP_ID_PATTERN.test(existingUid)) {
      uid = existingUid;
    } else {
      uid = `knight_${Math.random().toString(36).slice(2, 8)}`;
      window.localStorage.setItem(GUEST_UID_KEY, uid);
    }
    const existingName = window.localStorage.getItem(GUEST_NAME_KEY);
    if (existingName && existingName.trim()) {
      displayName = existingName.trim().slice(0, 48);
    } else {
      displayName = `Knight-${uid.slice(-4).toUpperCase()}`;
      window.localStorage.setItem(GUEST_NAME_KEY, displayName);
    }
  } catch {
    // Fallback for restricted storage environments
  }
  return { uid, displayName };
}

export function buildInitialGuestSave(
  uid: string,
  preferredDisplayName?: string,
  characterClass: CharacterClass = 'knight',
  slotId?: CharacterSlotId,
): PlayerSaveData {
  const fallbackName = (preferredDisplayName?.trim() || 'Knight').slice(0, 48);
  const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);
  const starterPieceCounts = createInitialPieceCounts(1, characterClass);
  const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
  starterPieceCounts.lv1[primaryWeapon] = 2;
  return {
    userId: uid,
    ...(slotId ? { slotId } : {}),
    characterClass,
    displayName: fallbackName,
    level: 1,
    exp: 0,
    monstersSlain: 0,
    bossesSlain: 0,
    manaHits: 0,
    highestDamage: 0,
    gold: DEFAULT_INVENTORY.gold,
    hpPotions: DEFAULT_INVENTORY.hpPotions,
    expPotions: 0,
    divineElixirs: DEFAULT_INVENTORY.divineElixirs,
    warpScrolls: DEFAULT_INVENTORY.warpScrolls,
    transformScrolls: DEFAULT_INVENTORY.transformScrolls,
    manaShards: 0,
    ancientKeys: 0,
    magicScrolls: 0,
    beastTrophies: 0,
    bossCores: 0,
    crystalSeals: 0,
    upgradeStonesNormal: 0,
    upgradeStonesHigh: 0,
    upgradeStonesSuper: 0,
    miningGloves: 0,
    miningGloveDurability: 0,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    starterSets: DEFAULT_INVENTORY.setCounts.lv1,
    kings1Sets: 0,
    kings2Sets: 0,
    pieceCounts: starterPieceCounts,
    gearUpgradeLevels: createInitialUpgradeLevels(),
    gearSpecialOptions: {},
    ...createInitialGearItems(characterClass),
    allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
    equippedSet: 'lv1',
    equippedGear: createStarterEquippedGear(characterClass),
    armorEquipped: true,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: false,
    transformRemainingSec: 0,
    transformCooldownSec: 0,
    transformUnlocked: false,
    transformQuestStatus: 'not_started',
    transformQuestKills: 0,
    characterNameLocked: false,
    guildId: '',
    guildName: '',
    guildRole: 'none',
    claimedLevelRewards: [STARTER_TIMED_WEAPON_REWARD_ID],
    learnedSkills: getDefaultLearnedSkillsForClass(characterClass),
    preferences: sanitizePlayerPreferences(null, uid),
    lastMapId: starterMap.mapId,
    lastPosX: starterMap.playerSpawn.x,
    lastPosY: 0,
    lastPosZ: starterMap.playerSpawn.z,
    lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
    playerHp: 120,
    saveRevision: 0,
  };
}

export function getLocalPlayerSaveById(
  uid: string,
  preferredDisplayName?: string,
  allowGm = false,
): PlayerSaveData {
  const fallbackName = (preferredDisplayName?.trim() || 'Knight').slice(0, 48);
  try {
    const raw = window.localStorage.getItem(`${LOCAL_SAVE_PREFIX}${uid}`);
    if (raw) {
      return parsePlayerSaveDoc(uid, JSON.parse(raw) as Record<string, unknown>, fallbackName, allowGm);
    }
  } catch {
    // Ignore malformed local save
  }
  return buildInitialGuestSave(uid, fallbackName);
}

export function saveLocalPlayerProgress(save: PlayerSaveData): PlayerSaveData {
  const allowGm = isSuperGmEmail(auth.currentUser?.email);
  const normalized = parsePlayerSaveDoc(
    save.userId,
    save as unknown as Record<string, unknown>,
    save.displayName || 'Knight',
    allowGm,
  );
  writeLocalPlayerSave(normalized);
  return normalized;
}

export function buildInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email, allowGm);
  return buildInitialGuestSave(uid, fallbackName);
}

export function writeLocalPlayerSave(save: PlayerSaveData): void {
  try {
    window.localStorage.setItem(`${LOCAL_SAVE_PREFIX}${save.userId}`, JSON.stringify(save));
  } catch {
    // Ignore storage quota errors
  }
}

export function getLocalOrInitialPlayerSave(user: User, preferredDisplayName?: string): PlayerSaveData {
  const uid = user.uid;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(preferredDisplayName?.trim() || user.displayName, user.email, allowGm);
  return getLocalPlayerSaveById(uid, fallbackName, allowGm);
}

const inFlightInitialSaves = new Map<string, Promise<PlayerSaveData>>();

export async function ensureInitialPlayerSave(user: User, preferredDisplayName?: string): Promise<PlayerSaveData> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const existingPromise = inFlightInitialSaves.get(uid);
  if (existingPromise && !preferredDisplayName) {
    return existingPromise;
  }

  const run = (async (): Promise<PlayerSaveData> => {
    const savePath = `playerSaves/${uid}`;
    const allowGm = isSuperGmEmail(user.email);
    const pendingName = preferredDisplayName?.trim() || getPendingRegistrationName(false, user.email);
    const fallbackName = sanitizeDisplayName(pendingName || user.displayName, user.email, allowGm);
    const starterMap = getFallbackWorldMap(ACTIVE_MAP_ID);

    const useRtdb = USE_REALTIME_DATABASE && Boolean(rtdb);
    let existingExists = false;
    let rawData: Record<string, unknown> | null = null;

    try {
      if (useRtdb) {
        const snap = await rtdbGet(rtdbRef(rtdb!, savePath));
        existingExists = snap.exists();
        rawData = existingExists ? (snap.val() as Record<string, unknown>) : null;
      } else {
        const snap = await getDocFromServer(doc(db, 'playerSaves', uid));
        existingExists = snap.exists();
        rawData = existingExists ? (snap.data() as Record<string, unknown>) : null;
      }
    } catch {
      const localFallback = getLocalPlayerSaveById(uid, fallbackName, allowGm);
      writeLocalPlayerSave(localFallback);
      clearPendingRegistrationName(user.email);
      return localFallback;
    }

    if (existingExists && rawData) {
      const parsed = parsePlayerSaveDoc(uid, rawData, fallbackName, allowGm);
      // Upgrade legacy documents missing exact position/HP/inventory/equipment fields or new registration name
      const missingFields =
        typeof rawData.lastPosX !== 'number' ||
        typeof rawData.lastPosY !== 'number' ||
        typeof rawData.lastPosZ !== 'number' ||
        typeof rawData.playerHp !== 'number' ||
        typeof rawData.gold !== 'number' ||
        typeof rawData.hpPotions !== 'number' ||
        typeof rawData.expPotions !== 'number' ||
        typeof rawData.warpScrolls !== 'number' ||
        typeof rawData.transformScrolls !== 'number' ||
        typeof rawData.ancientKeys !== 'number' ||
        typeof rawData.magicScrolls !== 'number' ||
        typeof rawData.bossCores !== 'number' ||
        typeof rawData.crystalSeals !== 'number' ||
        typeof rawData.upgradeStonesNormal !== 'number' ||
        typeof rawData.upgradeStonesHigh !== 'number' ||
        typeof rawData.upgradeStonesSuper !== 'number' ||
        typeof rawData.miningGloves !== 'number' ||
        typeof rawData.miningGloveDurability !== 'number' ||
        typeof rawData.setCounts !== 'object' ||
        rawData.setCounts === null ||
        typeof rawData.pieceCounts !== 'object' ||
        rawData.pieceCounts === null ||
        typeof rawData.gearUpgradeLevels !== 'object' ||
        rawData.gearUpgradeLevels === null ||
        typeof rawData.equippedSet !== 'string' ||
        typeof rawData.equippedGear !== 'object' ||
        rawData.equippedGear === null ||
        typeof rawData.armorEquipped !== 'boolean' ||
        typeof rawData.weaponMode !== 'string' ||
        typeof rawData.isTransformed !== 'boolean' ||
        typeof rawData.transformRemainingSec !== 'number' ||
        typeof rawData.transformUnlocked !== 'boolean' ||
        typeof rawData.transformQuestStatus !== 'string' ||
        typeof rawData.transformQuestKills !== 'number' ||
        typeof rawData.characterNameLocked !== 'boolean' ||
        !Array.isArray(rawData.claimedLevelRewards) ||
        typeof rawData.preferences !== 'object' ||
        rawData.preferences === null;
      if (missingFields || (pendingName && !parsed.characterNameLocked && parsed.displayName !== fallbackName)) {
        const upgraded: PlayerSaveData = {
          ...parsed,
          displayName: pendingName && !parsed.characterNameLocked ? fallbackName : parsed.displayName,
          isTransformed: Boolean(parsed.isTransformed),
          transformRemainingSec: parsed.transformRemainingSec ?? 0,
          transformCooldownSec: parsed.transformCooldownSec ?? 0,
          transformUnlocked: Boolean(parsed.transformUnlocked),
          transformQuestStatus: parsed.transformQuestStatus ?? 'not_started',
          transformQuestKills: parsed.transformQuestKills ?? 0,
          characterNameLocked: Boolean(parsed.characterNameLocked || pendingName),
          claimedLevelRewards: parsed.claimedLevelRewards ?? [],
          preferences: sanitizePlayerPreferences(parsed.preferences, uid),
        };
        try {
          if (useRtdb) {
            await rtdbSet(rtdbRef(rtdb!, savePath), {
              ...upgraded,
              updatedAt: rtdbServerTimestamp(),
            });
          } else {
            await setDoc(doc(db, 'playerSaves', uid), {
              ...upgraded,
              updatedAt: serverTimestamp(),
            });
          }
        } catch {
          // Ignore cloud sync failure
        }
        writeLocalPlayerSave(upgraded);
        clearPendingRegistrationName(user.email);
        return upgraded;
      }
      writeLocalPlayerSave(parsed);
      clearPendingRegistrationName(user.email);
      return parsed;
    }

    const initialPieceCounts = createInitialPieceCounts(1, 'knight');
    initialPieceCounts.lv1[getClassPrimaryWeaponSlot('knight')] = 2;
    const initial: PlayerSaveData = {
      userId: uid,
      characterClass: 'knight',
      displayName: fallbackName,
      level: 1,
      exp: 0,
      monstersSlain: 0,
      bossesSlain: 0,
      manaHits: 0,
      highestDamage: 0,
      gold: DEFAULT_INVENTORY.gold,
      hpPotions: DEFAULT_INVENTORY.hpPotions,
      expPotions: 0,
      divineElixirs: DEFAULT_INVENTORY.divineElixirs,
      warpScrolls: DEFAULT_INVENTORY.warpScrolls,
      transformScrolls: DEFAULT_INVENTORY.transformScrolls,
      manaShards: 0,
      ancientKeys: 0,
      magicScrolls: 0,
      beastTrophies: 0,
      bossCores: 0,
      crystalSeals: 0,
      upgradeStonesNormal: 0,
      upgradeStonesHigh: 0,
      upgradeStonesSuper: 0,
      miningGloves: 0,
      miningGloveDurability: 0,
      setCounts: { ...DEFAULT_INVENTORY.setCounts },
      starterSets: DEFAULT_INVENTORY.setCounts.lv1,
      kings1Sets: 0,
      kings2Sets: 0,
      pieceCounts: initialPieceCounts,
      gearUpgradeLevels: createInitialUpgradeLevels(),
      gearSpecialOptions: {},
      ...createInitialGearItems('knight'),
      allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
      equippedSet: 'lv1',
      equippedGear: createStarterEquippedGear('knight'),
      armorEquipped: true,
      weaponMode: 'sword',
      isTransformed: false,
      transformRemainingSec: 0,
      transformCooldownSec: 0,
      transformUnlocked: false,
      transformQuestStatus: 'not_started',
      transformQuestKills: 0,
      characterNameLocked: Boolean(pendingName),
      claimedLevelRewards: [STARTER_TIMED_WEAPON_REWARD_ID],
      learnedSkills: getDefaultLearnedSkillsForClass('knight'),
      preferences: sanitizePlayerPreferences(null, uid),
      lastMapId: starterMap.mapId,
      lastPosX: starterMap.playerSpawn.x,
      lastPosY: 0,
      lastPosZ: starterMap.playerSpawn.z,
      lastYaw: normalizeYaw(starterMap.playerSpawn.yaw),
      playerHp: 120,
    };
    try {
      if (useRtdb) {
        await rtdbSet(rtdbRef(rtdb!, savePath), {
          ...initial,
          updatedAt: rtdbServerTimestamp(),
        });
      } else {
        await setDoc(doc(db, 'playerSaves', uid), {
          ...initial,
          updatedAt: serverTimestamp(),
        });
      }
    } catch {
      // Ignore cloud sync failure
    }
    writeLocalPlayerSave(initial);
    clearPendingRegistrationName(user.email);
    return initial;
  })();

  inFlightInitialSaves.set(uid, run);
  try {
    return await run;
  } finally {
    if (inFlightInitialSaves.get(uid) === run) {
      inFlightInitialSaves.delete(uid);
    }
  }
}

export function subscribeToRtdbConnection(
  onStatusChange: (connected: boolean) => void,
): Unsubscribe {
  if (!USE_REALTIME_DATABASE || !rtdb) {
    onStatusChange(false);
    return () => {};
  }
  return rtdbOnValue(
    rtdbRef(rtdb, '.info/connected'),
    (snap) => {
      onStatusChange(Boolean(snap.val()));
    },
    () => {
      onStatusChange(false);
    },
  );
}

export function subscribeToPlayerSave(
  user: User,
  onSaveUpdate: (save: PlayerSaveData) => void,
): Unsubscribe {
  const uid = user.uid;
  const savePath = `playerSaves/${uid}`;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(user.displayName, user.email, allowGm);

  if (USE_REALTIME_DATABASE && rtdb) {
    return rtdbOnValue(
      rtdbRef(rtdb, savePath),
      (snap) => {
        if (snap.exists()) {
          const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email, allowGm);
          const parsed = parsePlayerSaveDoc(uid, snap.val() as Record<string, unknown>, latestName, allowGm);
          writeLocalPlayerSave(parsed);
          onSaveUpdate(parsed);
        }
      },
      (error) => {
        const msg = error instanceof Error ? error.message.toLowerCase() : '';
        if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
        handleFirestoreError(error, OperationType.GET, savePath);
      },
    );
  }

  return onSnapshot(
    doc(db, 'playerSaves', uid),
    (snap) => {
      if (snap.metadata.fromCache || snap.metadata.hasPendingWrites) {
        return;
      }
      if (snap.exists()) {
        const latestName = sanitizeDisplayName(auth.currentUser?.displayName || fallbackName, user.email, allowGm);
        const parsed = parsePlayerSaveDoc(uid, snap.data() as Record<string, unknown>, latestName, allowGm);
        onSaveUpdate(parsed);
      }
    },
    (error) => {
      const msg = error instanceof Error ? error.message.toLowerCase() : '';
      if (msg.includes('offline') || msg.includes('unavailable') || msg.includes('permission')) return;
      handleFirestoreError(error, OperationType.GET, savePath);
    },
  );
}

export async function loadPlayerSave(userId: string): Promise<PlayerSaveData | null> {
  const user = auth.currentUser;
  if (!user || user.uid !== userId || !MAP_ID_PATTERN.test(userId)) {
    return null;
  }

  const savePath = `playerSaves/${userId}`;
  const allowGm = isSuperGmEmail(user.email);
  const fallbackName = sanitizeDisplayName(user.displayName, user.email, allowGm);
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await rtdbGet(rtdbRef(rtdb, savePath));
      if (!snap.exists()) return null;
      return parsePlayerSaveDoc(userId, snap.val() as Record<string, unknown>, fallbackName, allowGm);
    }
    const snap = await getDocFromServer(doc(db, 'playerSaves', userId));
    if (!snap.exists()) return null;
    return parsePlayerSaveDoc(userId, snap.data() as Record<string, unknown>, fallbackName, allowGm);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, savePath);
  }
}

export async function savePlayerProgress(save: PlayerSaveData): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== save.userId || !MAP_ID_PATTERN.test(save.userId)) {
    return;
  }

  const savePath = `playerSaves/${save.userId}`;
  const cleanLastMapId = MAP_ID_PATTERN.test(save.lastMapId)
    ? save.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
    : ACTIVE_MAP_ID;
  const targetMap = getFallbackWorldMap(cleanLastMapId);
  const maxCoord = Math.max(20, targetMap.playableRadius - 2);
  const allowGm = isSuperGmEmail(user.email);
  const characterNameLocked = Boolean(save.characterNameLocked);
  const cleanName =
    characterNameLocked &&
    typeof save.displayName === 'string' &&
    save.displayName.length >= 1 &&
    save.displayName.length <= 48
      ? save.displayName
      : sanitizeDisplayName(save.displayName || user.displayName, user.email, allowGm);

  const characterClass = sanitizeCharacterClass(save.characterClass);
  const level = clampInt(save.level, 1, 1, MAX_PLAYER_LEVEL);
  const setCounts = sanitizeSetCounts(save as unknown as Record<string, unknown>);
  const rawPieceCounts = sanitizePieceCounts(save.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(save.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(save.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(save.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(save.equippedSet, 'lv1');
  const legacySet =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel
      ? candidateSet
      : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    save.equippedGear,
    rawPieceCounts,
    level,
    legacySet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: save.gearItems,
    rawEquippedGearIds: save.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = reconciledGear.gearSpecialOptions;
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const preferences = sanitizePlayerPreferences(save.preferences, user.uid);
  const warpScrolls = clampInt(save.warpScrolls, DEFAULT_INVENTORY.warpScrolls, 0, 999);
  const transformScrolls = clampInt(save.transformScrolls, DEFAULT_INVENTORY.transformScrolls, 0, 9999);
  const transformUnlocked = Boolean(save.transformUnlocked);
  const transformQuestStatus =
    transformUnlocked || save.transformQuestStatus === 'completed'
      ? 'completed'
      : save.transformQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : clampInt(save.transformQuestKills, 0, 0, 50);
  const transformRemainingSec =
    transformUnlocked && save.isTransformed
      ? clampInt(save.transformRemainingSec, 0, 0, TRANSFORM_DURATION_SECONDS)
      : 0;
  const activeTransform = Boolean(transformUnlocked && save.isTransformed && transformRemainingSec > 0);
  const transformCooldownSec = activeTransform
    ? 0
    : clampInt(save.transformCooldownSec, 0, 0, TRANSFORM_COOLDOWN_SECONDS);
  const claimedLevelRewards = sanitizeClaimedLevelRewards(save.claimedLevelRewards);
  const learnedSkills = sanitizeLearnedSkills(save.learnedSkills, characterClass);

  const payload = {
    userId: user.uid,
    ...(save.slotId ? { slotId: save.slotId } : {}),
    characterClass,
    displayName: cleanName,
    level,
    exp: clampInt(save.exp, 0, 0, 10000000),
    monstersSlain: clampInt(save.monstersSlain, 0, 0, 10000000),
    bossesSlain: clampInt(save.bossesSlain, 0, 0, 10000000),
    manaHits: clampInt(save.manaHits, 0, 0, 10000000),
    highestDamage: clampInt(save.highestDamage, 0, 0, 10000000),
    gold: clampInt(save.gold, 0, 0, 10000000),
    hpPotions: clampInt(save.hpPotions, 0, 0, 999),
    expPotions: clampInt(save.expPotions, 0, 0, 999),
    divineElixirs: clampInt(save.divineElixirs, 0, 0, 999),
    warpScrolls,
    transformScrolls,
    manaShards: clampInt(save.manaShards, 0, 0, 9999),
    ancientKeys: clampInt(save.ancientKeys, 0, 0, 9999),
    magicScrolls: clampInt(save.magicScrolls, 0, 0, 9999),
    beastTrophies: clampInt(save.beastTrophies, 0, 0, 9999),
    bossCores: clampInt(save.bossCores, 0, 0, 999),
    crystalSeals: clampInt(save.crystalSeals, 0, 0, 9999999),
    upgradeStonesNormal: clampInt(save.upgradeStonesNormal, 0, 0, 99999),
    upgradeStonesHigh: clampInt(save.upgradeStonesHigh, 0, 0, 99999),
    upgradeStonesSuper: clampInt(save.upgradeStonesSuper, 0, 0, 99999),
    miningGloves: clampInt(save.miningGloves, 0, 0, 999),
    miningGloveDurability: clampInt(save.miningGloveDurability, 0, 0, 100),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: Boolean(save.armorEquipped ?? true),
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec,
    transformCooldownSec,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    guildId: sanitizeGuildIdField(save.guildId),
    guildName: sanitizeGuildNameField(save.guildName),
    guildRole: sanitizeGuildIdField(save.guildId) ? sanitizeGuildRoleField(save.guildRole) : 'none',
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: clampCoord(save.lastPosX, targetMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(save.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(save.lastPosZ, targetMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: normalizeYaw(save.lastYaw),
    playerHp: clampInt(save.playerHp, 120, 0, 500000),
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };

  writeLocalPlayerSave({
    ...save,
    userId: user.uid,
    characterClass,
    displayName: cleanName,
    level,
    warpScrolls,
    transformScrolls,
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedGear,
    equippedSet,
    isTransformed: payload.isTransformed,
    transformRemainingSec,
    transformCooldownSec,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    guildId: payload.guildId,
    guildName: payload.guildName,
    guildRole: payload.guildRole,
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: payload.lastPosX,
    lastPosY: payload.lastPosY,
    lastPosZ: payload.lastPosZ,
    lastYaw: payload.lastYaw,
    playerHp: payload.playerHp,
  });

  if (save.slotId && (CHARACTER_SLOT_IDS as readonly string[]).includes(save.slotId)) {
    await saveCharacterSlot(user, save.slotId, save);
    return;
  }

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await rtdbSet(rtdbRef(rtdb, savePath), payload);
    } else {
      await setDoc(doc(db, 'playerSaves', user.uid), payload);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, savePath);
  }
}

export type CharacterSlotsMap = Partial<Record<CharacterSlotId, PlayerSaveData>>;

function getSlotLocalStorageKey(uid: string, slotId: CharacterSlotId): string {
  return `${LOCAL_SAVE_PREFIX}${uid}_slot_${slotId}`;
}

export function writeLocalCharacterSlot(uid: string, slotId: CharacterSlotId, save: PlayerSaveData): void {
  try {
    window.localStorage.setItem(
      getSlotLocalStorageKey(uid, slotId),
      JSON.stringify({ ...save, userId: uid, slotId }),
    );
  } catch {
    // Ignore quota errors
  }
}

export function readLocalCharacterSlots(uid: string, allowGm = false): CharacterSlotsMap {
  const out: CharacterSlotsMap = {};
  for (const slotId of CHARACTER_SLOT_IDS) {
    try {
      const raw = window.localStorage.getItem(getSlotLocalStorageKey(uid, slotId));
      if (!raw) continue;
      const parsed = parsePlayerSaveDoc(uid, JSON.parse(raw) as Record<string, unknown>, 'Knight', allowGm);
      out[slotId] = { ...parsed, slotId };
    } catch {
      // Ignore malformed entry
    }
  }
  return out;
}

function removeLocalCharacterSlot(uid: string, slotId: CharacterSlotId): void {
  try {
    window.localStorage.removeItem(getSlotLocalStorageKey(uid, slotId));
  } catch {
    // Ignore storage error
  }
}

function withFirestoreTimeout<T>(promise: Promise<T>, ms = 2800): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = globalThis.setTimeout(() => {
      reject(new Error('unavailable: firestore operation timed out'));
    }, ms);
    promise.then(
      (val) => {
        globalThis.clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        globalThis.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

interface UserAccountMeta {
  activeSlotId: CharacterSlotId | null;
  legacyMigrated: boolean;
}

async function ensureUserAccountDoc(
  user: User,
  activeSlotId?: CharacterSlotId,
  throwOnError = false,
  markLegacyMigrated = false,
): Promise<UserAccountMeta> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    return { activeSlotId: null, legacyMigrated: false };
  }
  const userPath = `users/${uid}`;
  const cleanName = sanitizeDisplayName(user.displayName, user.email, isSuperGmEmail(user.email));
  const email = (user.email ?? '').slice(0, 320);

  if (USE_REALTIME_DATABASE && rtdb) {
    try {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, userPath)), 6000);
      if (!snap.exists()) {
        await withFirestoreTimeout(
          rtdbSet(rtdbRef(rtdb, userPath), {
            uid,
            email,
            displayName: cleanName,
            ...(activeSlotId ? { activeSlotId } : {}),
            ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
            createdAt: rtdbServerTimestamp(),
            updatedAt: rtdbServerTimestamp(),
          }),
          6000,
        );
        return {
          activeSlotId: activeSlotId ?? null,
          legacyMigrated: Boolean(markLegacyMigrated),
        };
      }
      const cur = snap.val() as Record<string, unknown>;
      const existingActiveSlot = sanitizeSlotId(cur.activeSlotId) ?? null;
      const existingMigrated = Boolean(cur.legacyMigrated);
      if (activeSlotId || (markLegacyMigrated && !existingMigrated)) {
        await withFirestoreTimeout(
          rtdbSet(rtdbRef(rtdb, userPath), {
            ...cur,
            uid,
            email,
            displayName: cleanName,
            ...(activeSlotId ? { activeSlotId } : existingActiveSlot ? { activeSlotId: existingActiveSlot } : {}),
            ...(markLegacyMigrated || existingMigrated ? { legacyMigrated: true } : {}),
            updatedAt: rtdbServerTimestamp(),
          }),
          6000,
        );
      }
      return {
        activeSlotId: activeSlotId ?? existingActiveSlot,
        legacyMigrated: existingMigrated || Boolean(markLegacyMigrated),
      };
    } catch (err) {
      if (isFirebasePermissionError(err)) {
        handleFirestoreError(err, OperationType.WRITE, userPath);
      }
      if (throwOnError) throw err;
      return { activeSlotId: activeSlotId ?? null, legacyMigrated: Boolean(markLegacyMigrated) };
    }
  }

  try {
    const userDocRef = doc(db, 'users', uid);
    const snap = await withFirestoreTimeout(getDocFromServer(userDocRef), 6000);
    if (!snap.exists()) {
      await withFirestoreTimeout(
        setDoc(userDocRef, {
          uid,
          email,
          displayName: cleanName,
          ...(activeSlotId ? { activeSlotId } : {}),
          ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        6000,
      );
      return {
        activeSlotId: activeSlotId ?? null,
        legacyMigrated: Boolean(markLegacyMigrated),
      };
    }
    const existingData = snap.data() as Record<string, unknown>;
    const existingActiveSlot = sanitizeSlotId(existingData.activeSlotId) ?? null;
    const existingMigrated = Boolean(existingData.legacyMigrated);
    const needsUpdate =
      Boolean(activeSlotId && activeSlotId !== existingActiveSlot) ||
      Boolean(markLegacyMigrated && !existingMigrated) ||
      !existingData.uid ||
      !existingData.createdAt;
    if (needsUpdate) {
      await withFirestoreTimeout(
        updateDoc(userDocRef, {
          ...(!existingData.uid ? { uid } : {}),
          ...(!existingData.createdAt ? { createdAt: serverTimestamp() } : {}),
          email,
          displayName: cleanName,
          ...(activeSlotId ? { activeSlotId } : {}),
          ...(markLegacyMigrated ? { legacyMigrated: true } : {}),
          updatedAt: serverTimestamp(),
        }),
        6000,
      );
    }
    return {
      activeSlotId: activeSlotId ?? existingActiveSlot,
      legacyMigrated: existingMigrated || Boolean(markLegacyMigrated),
    };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, userPath);
    }
    if (throwOnError) throw err;
    return { activeSlotId: activeSlotId ?? null, legacyMigrated: Boolean(markLegacyMigrated) };
  }
}

function buildMutableCharacterFields(user: User, save: PlayerSaveData): Record<string, unknown> {
  const cleanLastMapId = MAP_ID_PATTERN.test(save.lastMapId)
    ? save.lastMapId.slice(0, MAP_LIMITS.maxIdLength)
    : ACTIVE_MAP_ID;
  const targetMap = getFallbackWorldMap(cleanLastMapId);
  const maxCoord = Math.max(20, targetMap.playableRadius - 2);
  const allowGm = isSuperGmEmail(user.email);
  const characterNameLocked = Boolean(save.characterNameLocked);
  const cleanName =
    characterNameLocked &&
    typeof save.displayName === 'string' &&
    save.displayName.length >= 1 &&
    save.displayName.length <= 48
      ? save.displayName
      : sanitizeDisplayName(save.displayName || user.displayName, user.email, allowGm);
  const characterClass = sanitizeCharacterClass(save.characterClass);
  const level = clampInt(save.level, 1, 1, MAX_PLAYER_LEVEL);
  const setCounts = sanitizeSetCounts(save as unknown as Record<string, unknown>);
  const rawPieceCounts = sanitizePieceCounts(save.pieceCounts, setCounts, characterClass);
  const rawUpgradeLevels = sanitizeUpgradeLevels(save.gearUpgradeLevels);
  const rawSpecialOptions = sanitizeGearSpecialOptions(save.gearSpecialOptions);
  const allocatedStats = sanitizeAllocatedStats(save.allocatedStats, level);
  const candidateSet = normalizeArmorSetTier(save.equippedSet, 'lv1');
  const legacySet =
    (setCounts[candidateSet] ?? 0) > 0 && level >= ARMOR_SET_DEFS[candidateSet].requiredLevel
      ? candidateSet
      : 'lv1';
  const equippedGear = sanitizeEquippedGear(
    save.equippedGear,
    rawPieceCounts,
    level,
    legacySet,
    characterClass,
  );
  const reconciledGear = reconcileGearInventory({
    pieceCounts: rawPieceCounts,
    gearUpgradeLevels: rawUpgradeLevels,
    gearSpecialOptions: rawSpecialOptions,
    equippedGear,
    rawGearItems: save.gearItems,
    rawEquippedGearIds: save.equippedGearIds,
    characterClass,
  });
  const pieceCounts = reconciledGear.pieceCounts;
  const gearUpgradeLevels = reconciledGear.gearUpgradeLevels;
  const gearSpecialOptions = reconciledGear.gearSpecialOptions;
  const gearItems = reconciledGear.gearItems;
  const equippedGearIds = reconciledGear.equippedGearIds;
  const equippedSet = getDominantArmorTier(equippedGear);
  const preferences = sanitizePlayerPreferences(save.preferences, user.uid);
  const warpScrolls = clampInt(save.warpScrolls, DEFAULT_INVENTORY.warpScrolls, 0, 999);
  const transformScrolls = clampInt(save.transformScrolls, DEFAULT_INVENTORY.transformScrolls, 0, 9999);
  const transformUnlocked = Boolean(save.transformUnlocked);
  const transformQuestStatus =
    transformUnlocked || save.transformQuestStatus === 'completed'
      ? 'completed'
      : save.transformQuestStatus === 'active'
        ? 'active'
        : 'not_started';
  const transformQuestKills =
    transformQuestStatus === 'completed'
      ? 50
      : clampInt(save.transformQuestKills, 0, 0, 50);
  const transformRemainingSec =
    transformUnlocked && save.isTransformed
      ? clampInt(save.transformRemainingSec, 0, 0, TRANSFORM_DURATION_SECONDS)
      : 0;
  const activeTransform = Boolean(transformUnlocked && save.isTransformed && transformRemainingSec > 0);
  const transformCooldownSec = activeTransform
    ? 0
    : clampInt(save.transformCooldownSec, 0, 0, TRANSFORM_COOLDOWN_SECONDS);
  const claimedLevelRewards = sanitizeClaimedLevelRewards(save.claimedLevelRewards);
  const learnedSkills = sanitizeLearnedSkills(save.learnedSkills, characterClass);

  const cleanGuildId = sanitizeGuildIdField(save.guildId);
  const cleanGuildName = cleanGuildId ? sanitizeGuildNameField(save.guildName) : '';
  const cleanGuildRole = cleanGuildId ? sanitizeGuildRoleField(save.guildRole) : 'none';

  return {
    displayName: cleanName,
    guildId: cleanGuildId,
    guildName: cleanGuildName,
    guildRole: cleanGuildRole,
    level,
    exp: clampInt(save.exp, 0, 0, 10000000),
    monstersSlain: clampInt(save.monstersSlain, 0, 0, 10000000),
    bossesSlain: clampInt(save.bossesSlain, 0, 0, 10000000),
    manaHits: clampInt(save.manaHits, 0, 0, 10000000),
    highestDamage: clampInt(save.highestDamage, 0, 0, 10000000),
    gold: clampInt(save.gold, 0, 0, 10000000),
    hpPotions: clampInt(save.hpPotions, 0, 0, 999),
    expPotions: clampInt(save.expPotions, 0, 0, 999),
    divineElixirs: clampInt(save.divineElixirs, 0, 0, 999),
    warpScrolls,
    transformScrolls,
    manaShards: clampInt(save.manaShards, 0, 0, 9999),
    ancientKeys: clampInt(save.ancientKeys, 0, 0, 9999),
    magicScrolls: clampInt(save.magicScrolls, 0, 0, 9999),
    beastTrophies: clampInt(save.beastTrophies, 0, 0, 9999),
    bossCores: clampInt(save.bossCores, 0, 0, 999),
    crystalSeals: clampInt(save.crystalSeals, 0, 0, 9999999),
    upgradeStonesNormal: clampInt(save.upgradeStonesNormal, 0, 0, 99999),
    upgradeStonesHigh: clampInt(save.upgradeStonesHigh, 0, 0, 99999),
    upgradeStonesSuper: clampInt(save.upgradeStonesSuper, 0, 0, 99999),
    miningGloves: clampInt(save.miningGloves, 0, 0, 999),
    miningGloveDurability: clampInt(save.miningGloveDurability, 0, 0, 100),
    setCounts,
    starterSets: setCounts.lv1,
    kings1Sets: setCounts.lv20,
    kings2Sets: setCounts.lv30,
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    gearItems,
    equippedGearIds,
    allocatedStats,
    equippedSet,
    equippedGear,
    armorEquipped: Boolean(save.armorEquipped ?? true),
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
    isTransformed: activeTransform,
    transformRemainingSec,
    transformCooldownSec,
    transformUnlocked,
    transformQuestStatus,
    transformQuestKills,
    characterNameLocked,
    claimedLevelRewards,
    learnedSkills,
    preferences,
    lastMapId: targetMap.mapId,
    lastPosX: clampCoord(save.lastPosX, targetMap.playerSpawn.x, -maxCoord, maxCoord),
    lastPosY: clampCoord(save.lastPosY, 0, -120, 120),
    lastPosZ: clampCoord(save.lastPosZ, targetMap.playerSpawn.z, -maxCoord, maxCoord),
    lastYaw: normalizeYaw(save.lastYaw),
    playerHp: clampInt(save.playerHp, 120, 0, 500000),
    saveRevision: clampInt(save.saveRevision, 0, 0, 1_000_000_000),
    ...(typeof save.lastTradeId === 'string' && MAP_ID_PATTERN.test(save.lastTradeId)
      ? { lastTradeId: save.lastTradeId.slice(0, 64) }
      : {}),
    updatedAt: USE_REALTIME_DATABASE ? rtdbServerTimestamp() : serverTimestamp(),
  };
}

const CHARACTER_SLOT_ALLOWED_KEYS = new Set<string>([
  'userId',
  'slotId',
  'characterClass',
  'displayName',
  'characterNameLocked',
  'level',
  'exp',
  'monstersSlain',
  'bossesSlain',
  'manaHits',
  'highestDamage',
  'gold',
  'hpPotions',
  'expPotions',
  'divineElixirs',
  'warpScrolls',
  'transformScrolls',
  'manaShards',
  'ancientKeys',
  'magicScrolls',
  'beastTrophies',
  'bossCores',
  'crystalSeals',
  'upgradeStonesNormal',
  'upgradeStonesHigh',
  'upgradeStonesSuper',
  'miningGloves',
  'miningGloveDurability',
  'setCounts',
  'starterSets',
  'kings1Sets',
  'kings2Sets',
  'pieceCounts',
  'gearUpgradeLevels',
  'gearSpecialOptions',
  'gearItems',
  'equippedGearIds',
  'allocatedStats',
  'equippedSet',
  'equippedGear',
  'armorEquipped',
  'weaponMode',
  'isTransformed',
  'transformRemainingSec',
  'transformCooldownSec',
  'transformUnlocked',
  'transformQuestStatus',
  'transformQuestKills',
  'claimedLevelRewards',
  'learnedSkills',
  'preferences',
  'guildId',
  'guildName',
  'guildRole',
  'lastMapId',
  'lastPosX',
  'lastPosY',
  'lastPosZ',
  'lastYaw',
  'playerHp',
  'saveRevision',
  'lastTradeId',
  'createdAt',
  'updatedAt',
]);

function isFirestoreTimestampLike(val: unknown): boolean {
  return (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  );
}

function buildLegacyCleanupFields(serverData: Record<string, unknown>): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  for (const key of Object.keys(serverData)) {
    if (!CHARACTER_SLOT_ALLOWED_KEYS.has(key)) {
      patch[key] = deleteField();
    }
  }
  if ('createdAt' in serverData && !isFirestoreTimestampLike(serverData.createdAt)) {
    patch.createdAt = serverTimestamp();
  }
  return patch;
}

export interface CharacterSlotsLoadResult {
  slots: CharacterSlotsMap;
  activeSlotId: CharacterSlotId | null;
  fromServer: boolean;
}

export async function loadCharacterSlotsWithMeta(user: User): Promise<CharacterSlotsLoadResult> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slots: CharacterSlotsMap = {};

  try {
    const accountMeta = await ensureUserAccountDoc(activeUser);

    if (USE_REALTIME_DATABASE && rtdb) {
      const activeRtdb = rtdb;
      const slotSnaps = await withFirestoreTimeout(
        Promise.all(
          CHARACTER_SLOT_IDS.map((slotId) => rtdbGet(rtdbRef(activeRtdb, `users/${uid}/characters/${slotId}`))),
        ),
        8000,
      );
      CHARACTER_SLOT_IDS.forEach((slotId, index) => {
        const snap = slotSnaps[index];
        if (snap && snap.exists()) {
          const parsed = parsePlayerSaveDoc(
            uid,
            { ...(snap.val() as Record<string, unknown>), userId: uid, slotId },
            fallbackName,
            allowGm,
          );
          const strictSlotSave: PlayerSaveData = { ...parsed, userId: uid, slotId };
          slots[slotId] = strictSlotSave;
          writeLocalCharacterSlot(uid, slotId, strictSlotSave);
        } else {
          removeLocalCharacterSlot(uid, slotId);
        }
      });
    } else {
      // Directly fetch each deterministic slot doc (slot_1..slot_4) from server so doc.id === slotId 100%
      const slotSnaps = await withFirestoreTimeout(
        Promise.all(
          CHARACTER_SLOT_IDS.map((slotId) =>
            getDocFromServer(doc(db, 'users', uid, 'characters', slotId)),
          ),
        ),
        8000,
      );

      CHARACTER_SLOT_IDS.forEach((slotId, index) => {
        const docSnap = slotSnaps[index];
        if (docSnap && docSnap.exists()) {
          const raw = docSnap.data() as Record<string, unknown>;
          const parsed = parsePlayerSaveDoc(
            uid,
            { ...raw, userId: uid, slotId },
            fallbackName,
            allowGm,
          );
          const strictSlotSave: PlayerSaveData = { ...parsed, userId: uid, slotId };
          slots[slotId] = strictSlotSave;
          writeLocalCharacterSlot(uid, slotId, strictSlotSave);
        } else {
          // Purge stale local cache for slots that do not exist on server
          removeLocalCharacterSlot(uid, slotId);
        }
      });

      const occupiedSlotIds = CHARACTER_SLOT_IDS.filter((id) => Boolean(slots[id]));
      if (occupiedSlotIds.length > 0 && !accountMeta.legacyMigrated) {
        void ensureUserAccountDoc(activeUser, undefined, false, true);
      } else if (occupiedSlotIds.length === 0 && !accountMeta.legacyMigrated) {
        try {
          const legacySnap = await withFirestoreTimeout(
            getDocFromServer(doc(db, 'playerSaves', uid)),
            6000,
          );
          if (legacySnap.exists()) {
            const legacyRaw = legacySnap.data() as Record<string, unknown>;
            const legacyClass = sanitizeCharacterClass(legacyRaw.characterClass);
            const parsedLegacy = parsePlayerSaveDoc(
              uid,
              { ...legacyRaw, userId: uid, slotId: 'slot_1', characterClass: legacyClass },
              fallbackName,
              allowGm,
            );
            const strictLegacy: PlayerSaveData = {
              ...parsedLegacy,
              userId: uid,
              slotId: 'slot_1',
              characterClass: legacyClass,
            };
            const mutable = buildMutableCharacterFields(activeUser, strictLegacy);
            await ensureUserAccountDoc(activeUser, 'slot_1', false, true);
            await withFirestoreTimeout(
              setDoc(doc(db, 'users', uid, 'characters', 'slot_1'), {
                userId: uid,
                slotId: 'slot_1',
                characterClass: legacyClass,
                ...mutable,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              6000,
            );
            slots.slot_1 = strictLegacy;
            writeLocalCharacterSlot(uid, 'slot_1', strictLegacy);
          } else {
            void ensureUserAccountDoc(activeUser, undefined, false, true);
          }
        } catch (legacyErr) {
          if (isFirebasePermissionError(legacyErr)) {
            console.warn('Legacy migration permission notice:', legacyErr);
          }
        }
      }
    }

    const resolvedActiveSlot =
      accountMeta.activeSlotId && slots[accountMeta.activeSlotId]
        ? accountMeta.activeSlotId
        : (CHARACTER_SLOT_IDS.find((id) => Boolean(slots[id])) ?? null);

    return {
      slots,
      activeSlotId: resolvedActiveSlot,
      fromServer: true,
    };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}/characters`);
    }
    console.warn('loadCharacterSlotsWithMeta offline/timeout fallback:', err);
    const localSlots = readLocalCharacterSlots(uid, allowGm);
    return {
      slots: localSlots,
      activeSlotId: CHARACTER_SLOT_IDS.find((id) => Boolean(localSlots[id])) ?? null,
      fromServer: false,
    };
  }
}

export async function loadCharacterSlots(user: User): Promise<CharacterSlotsMap> {
  const res = await loadCharacterSlotsWithMeta(user);
  return res.slots;
}

export async function loadSingleCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<PlayerSaveData | null> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return null;
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slotPath = `users/${uid}/characters/${slotId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, slotPath)), 6000);
      if (!snap.exists()) {
        removeLocalCharacterSlot(uid, slotId);
        return null;
      }
      const parsed = parsePlayerSaveDoc(
        uid,
        { ...(snap.val() as Record<string, unknown>), userId: uid, slotId },
        fallbackName,
        allowGm,
      );
      const strictSlotSave: PlayerSaveData = { ...parsed, userId: uid, slotId };
      writeLocalCharacterSlot(uid, slotId, strictSlotSave);
      return strictSlotSave;
    }

    const docSnap = await withFirestoreTimeout(
      getDocFromServer(doc(db, 'users', uid, 'characters', slotId)),
      8000,
    );
    if (!docSnap.exists()) {
      removeLocalCharacterSlot(uid, slotId);
      return null;
    }
    const parsed = parsePlayerSaveDoc(
      uid,
      { ...(docSnap.data() as Record<string, unknown>), userId: uid, slotId },
      fallbackName,
      allowGm,
    );
    const strictSlotSave: PlayerSaveData = { ...parsed, userId: uid, slotId };
    writeLocalCharacterSlot(uid, slotId, strictSlotSave);
    return strictSlotSave;
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, slotPath);
    }
    console.warn(`loadSingleCharacterSlot(${slotId}) offline fallback:`, err);
    const localSlots = readLocalCharacterSlots(uid, allowGm);
    return localSlots[slotId] ?? null;
  }
}

export async function setActiveCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
): Promise<void> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!MAP_ID_PATTERN.test(activeUser.uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return;
  }
  await ensureUserAccountDoc(activeUser, slotId, false, true);
}

function normalizeCharacterNameForKey(rawName: string): string {
  return rawName.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function encodeCharacterNameKey(rawName: string): string {
  const normalized = normalizeCharacterNameForKey(rawName);
  const bytes = new TextEncoder().encode(normalized);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `n_${hex}`;
}

export async function isCharacterNameAvailable(
  rawDisplayName: string,
  allowGm = false,
): Promise<{ available: boolean; reason?: string }> {
  const check = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!check.ok) {
    return { available: false, reason: check.reason };
  }
  const nameKey = encodeCharacterNameKey(check.cleanName);
  const namePath = `characterNames/${nameKey}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        return { available: false, reason: `ชื่อตัวละคร "${check.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น` };
      }
      return { available: true };
    }
    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'characterNames', nameKey)), 8000);
    if (snap.exists()) {
      return { available: false, reason: `ชื่อตัวละคร "${check.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น` };
    }
    return { available: true };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, namePath);
    }
    throw err;
  }
}

export async function createCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
  rawDisplayName: string,
  characterClass: CharacterClass,
): Promise<PlayerSaveData> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  if (!(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง (รองรับสูงสุด 4 สล็อต)');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const nameCheck = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!nameCheck.ok) {
    throw new Error(nameCheck.reason);
  }

  const normalizedName = normalizeCharacterNameForKey(nameCheck.cleanName);
  const nameKey = encodeCharacterNameKey(nameCheck.cleanName);

  const starter = buildInitialGuestSave(uid, nameCheck.cleanName, characterClass, slotId);
  starter.characterNameLocked = true;
  starter.weaponMode =
    characterClass === 'elf'
      ? 'bow'
      : characterClass === 'mage'
        ? 'orb'
        : characterClass === 'assassin'
          ? 'dagger'
          : 'sword';

  const mutable = buildMutableCharacterFields(activeUser, starter);
  const slotPath = `users/${uid}/characters/${slotId}`;

  const accountDisplayName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const accountEmail = (activeUser.email ?? '').slice(0, 320);

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await ensureUserAccountDoc(activeUser, slotId, true);
      const nameSnap = await withFirestoreTimeout(
        rtdbGet(rtdbRef(rtdb, `characterNames/${nameKey}`)),
        6000,
      );
      if (nameSnap.exists()) {
        const ownerData = nameSnap.val() as { ownerUid?: string; slotId?: string };
        if (ownerData.ownerUid !== uid || ownerData.slotId !== slotId) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, `characterNames/${nameKey}`), {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, slotPath), {
          userId: uid,
          slotId,
          characterClass,
          ...mutable,
          createdAt: rtdbServerTimestamp(),
          updatedAt: rtdbServerTimestamp(),
        }),
        6000,
      );
    } else {
      const namePath = `characterNames/${nameKey}`;
      const userRef = doc(db, 'users', uid);
      const nameRef = doc(db, 'characterNames', nameKey);
      const slotRef = doc(db, 'users', uid, 'characters', slotId);

      let lastOp: OperationType = OperationType.WRITE;
      let lastPath: string = slotPath;

      const attemptCreateTx = async (): Promise<'created' | 'orphan_cleaned'> =>
        withFirestoreTimeout(
          runTransaction(db, async (tx) => {
            lastOp = OperationType.GET;
            lastPath = `${namePath} & ${slotPath}`;
            const [userSnap, nameSnap, slotSnap] = await Promise.all([
              tx.get(userRef),
              tx.get(nameRef),
              tx.get(slotRef),
            ]);
            if (slotSnap.exists()) {
              throw new Error('สล็อตตัวละครนี้ถูกใช้งานแล้ว');
            }

            let nameHandled = false;
            if (nameSnap.exists()) {
              const ownerData = nameSnap.data() as {
                ownerUid?: string;
                slotId?: string;
                createdAt?: unknown;
              };
              if (ownerData.ownerUid !== uid) {
                throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
              }
              if (ownerData.slotId === slotId) {
                if (ownerData.createdAt !== undefined) {
                  lastOp = OperationType.UPDATE;
                  lastPath = namePath;
                  tx.update(nameRef, {
						ownerUid: uid,
						slotId,
						displayName: nameCheck.cleanName,
						normalizedName,
						updatedAt: serverTimestamp(),
					});
                  nameHandled = true;
                } else {
                  lastOp = OperationType.DELETE;
                  lastPath = namePath;
                  tx.delete(nameRef);
                  return 'orphan_cleaned';
                }
              } else {
                const ownerSlotId = sanitizeSlotId(ownerData.slotId);
                if (ownerSlotId) {
                  lastOp = OperationType.GET;
                  lastPath = `users/${uid}/characters/${ownerSlotId}`;
                  const otherSlotSnap = await tx.get(doc(db, 'users', uid, 'characters', ownerSlotId));
                  if (otherSlotSnap.exists()) {
                    throw new Error(
                      `ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
                    );
                  }
                }
                if (ownerData.createdAt !== undefined) {
                  lastOp = OperationType.UPDATE;
                  lastPath = namePath;
                  tx.update(nameRef, {
						ownerUid: uid,
						slotId,
						displayName: nameCheck.cleanName,
						normalizedName,
						updatedAt: serverTimestamp(),
					});
                  nameHandled = true;
                } else {
                  lastOp = OperationType.DELETE;
                  lastPath = namePath;
                  tx.delete(nameRef);
                  return 'orphan_cleaned';
                }
              }
            }

            if (!userSnap.exists()) {
              lastOp = OperationType.CREATE;
              lastPath = `users/${uid}`;
              tx.set(userRef, {
                uid,
                email: accountEmail,
                displayName: accountDisplayName,
                activeSlotId: slotId,
                legacyMigrated: true,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            } else {
              const existingUserData = userSnap.data() as Record<string, unknown>;
              lastOp = OperationType.UPDATE;
              lastPath = `users/${uid}`;
              tx.update(userRef, {
                ...(!existingUserData.uid ? { uid } : {}),
                ...(!existingUserData.createdAt ? { createdAt: serverTimestamp() } : {}),
                email: accountEmail,
                displayName: accountDisplayName,
                activeSlotId: slotId,
                legacyMigrated: true,
                updatedAt: serverTimestamp(),
              });
            }

            if (!nameHandled) {
              lastOp = OperationType.CREATE;
              lastPath = namePath;
              tx.set(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            lastOp = OperationType.CREATE;
            lastPath = `${slotPath} (tx:${nameHandled ? 'slot_only' : 'name_and_slot'})`;
            tx.set(slotRef, {
              userId: uid,
              slotId,
              characterClass,
              ...mutable,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
            return 'created';
          }),
          15000,
        );

      const attemptCreateSequential = async (): Promise<void> => {
        await ensureUserAccountDoc(activeUser, slotId, true, true);

        lastOp = OperationType.GET;
        lastPath = slotPath;
        let slotSnap;
        try {
          slotSnap = await withFirestoreTimeout(getDocFromServer(slotRef), 8000);
        } catch (err) {
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.GET, slotPath);
          }
          throw err;
        }
        if (slotSnap.exists()) {
          throw new Error('สล็อตตัวละครนี้ถูกใช้งานแล้ว');
        }

        lastOp = OperationType.GET;
        lastPath = namePath;
        let nameSnap;
        try {
          nameSnap = await withFirestoreTimeout(getDocFromServer(nameRef), 8000);
        } catch (err) {
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.GET, namePath);
          }
          throw err;
        }

        let createdNewNameDoc = false;
        let nameOp: OperationType = OperationType.CREATE;
        if (nameSnap.exists()) {
          const ownerData = nameSnap.data() as {
            ownerUid?: string;
            slotId?: string;
            createdAt?: unknown;
          };
          if (ownerData.ownerUid !== uid) {
            throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
          }
          if (ownerData.slotId !== slotId) {
            const ownerSlotId = sanitizeSlotId(ownerData.slotId);
            if (ownerSlotId) {
              const otherSlotPath = `users/${uid}/characters/${ownerSlotId}`;
              lastOp = OperationType.GET;
              lastPath = otherSlotPath;
              const otherSlotSnap = await withFirestoreTimeout(
                getDocFromServer(doc(db, 'users', uid, 'characters', ownerSlotId)),
                8000,
              );
              if (otherSlotSnap.exists()) {
                throw new Error(
                  `ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`,
                );
              }
            }
          }
          if (ownerData.createdAt !== undefined) {
            nameOp = OperationType.UPDATE;
            lastOp = OperationType.UPDATE;
            lastPath = namePath;
            try {
              await withFirestoreTimeout(
                updateDoc(nameRef, {
                  ownerUid: uid,
                  slotId,
                  displayName: nameCheck.cleanName,
                  normalizedName,
                  updatedAt: serverTimestamp(),
                }),
                8000,
              );
            } catch (err) {
              if (isFirebasePermissionError(err)) {
                handleFirestoreError(err, OperationType.UPDATE, namePath);
              }
              throw err;
            }
          } else {
            await withFirestoreTimeout(deleteDoc(nameRef), 8000).catch(() => undefined);
            nameOp = OperationType.CREATE;
            lastOp = OperationType.CREATE;
            lastPath = namePath;
            try {
              await withFirestoreTimeout(
                setDoc(nameRef, {
                  ownerUid: uid,
                  slotId,
                  displayName: nameCheck.cleanName,
                  normalizedName,
                  createdAt: serverTimestamp(),
                  updatedAt: serverTimestamp(),
                }),
                8000,
              );
              createdNewNameDoc = true;
            } catch (err) {
              if (isFirebasePermissionError(err)) {
                handleFirestoreError(err, OperationType.CREATE, namePath);
              }
              throw err;
            }
          }
        } else {
          nameOp = OperationType.CREATE;
          lastOp = OperationType.CREATE;
          lastPath = namePath;
          try {
            await withFirestoreTimeout(
              setDoc(nameRef, {
                ownerUid: uid,
                slotId,
                displayName: nameCheck.cleanName,
                normalizedName,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              }),
              8000,
            );
            createdNewNameDoc = true;
          } catch (err) {
            if (isFirebasePermissionError(err)) {
              handleFirestoreError(err, nameOp, namePath);
            }
            throw err;
          }
        }

        lastOp = OperationType.CREATE;
        lastPath = slotPath;
        try {
          await withFirestoreTimeout(
            setDoc(slotRef, {
              userId: uid,
              slotId,
              characterClass,
              ...mutable,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            }),
            10000,
          );
        } catch (err) {
          if (createdNewNameDoc) {
            await withFirestoreTimeout(deleteDoc(nameRef), 5000).catch(() => undefined);
          }
          if (isFirebasePermissionError(err)) {
            handleFirestoreError(err, OperationType.CREATE, slotPath);
          }
          throw err;
        }
      };

      const runCreateWithTokenRetry = async (): Promise<void> => {
        await activeUser.getIdToken().catch(() => undefined);
        try {
          const txOutcome = await attemptCreateTx();
          if (txOutcome === 'orphan_cleaned') {
            await attemptCreateTx();
          }
        } catch (firstErr) {
          if (isFirebasePermissionError(firstErr)) {
            console.warn('attemptCreateTx permission fallback:', lastOp, lastPath, firstErr);
            await activeUser.getIdToken(true).catch(() => undefined);
            await attemptCreateSequential();
            return;
          }
          throw firstErr;
        }
      };

      await runCreateWithTokenRetry();
    }
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ถูกใช้งานแล้ว') ||
        err.message.includes('ถูกใช้งานในสล็อตอื่น') ||
        err.message.includes('สล็อตตัวละครนี้'))
    ) {
      throw err;
    }
    if (isFirebasePermissionError(err)) {
      console.error('Character create permission error:', slotPath, { uid, slotId, characterClass }, err);
      throw new Error(
        formatFirestoreSaveError(
          err,
          'ไม่มีสิทธิ์สร้างตัวละครบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore Rules)',
        ),
      );
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code).toLowerCase()
        : '';
    if (code.includes('already-exists')) {
      throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
    }
    console.error('Character create failed:', err);
    throw new Error('ไม่สามารถสร้างตัวละครบนฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่อแล้วลองใหม่');
  }

  clearPendingRegistrationName(activeUser.email);
  writeLocalCharacterSlot(uid, slotId, starter);

  return starter;
}

export async function lockCharacterSlotName(
  user: User,
  slotId: CharacterSlotId,
  rawDisplayName: string,
): Promise<PlayerSaveData> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid)) {
    throw new Error('รหัสผู้ใช้ไม่ถูกต้อง');
  }
  if (!(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง');
  }
  const allowGm = isSuperGmEmail(activeUser.email);
  const nameCheck = validateCharacterName(rawDisplayName, { minLength: 2, maxLength: 24, allowGm });
  if (!nameCheck.ok) {
    throw new Error(nameCheck.reason);
  }
  const normalizedName = normalizeCharacterNameForKey(nameCheck.cleanName);
  const nameKey = encodeCharacterNameKey(nameCheck.cleanName);
  const fallbackName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
  const slotPath = `users/${uid}/characters/${slotId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const slotSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, slotPath)), 6000);
      if (!slotSnap.exists()) {
        throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
      }
      const curSave = parsePlayerSaveDoc(uid, { ...(slotSnap.val() as Record<string, unknown>), slotId }, fallbackName, allowGm);
      const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
      const nameSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, `characterNames/${nameKey}`)), 6000);
      if (nameSnap.exists()) {
        const ownerData = nameSnap.val() as { ownerUid?: string; slotId?: string };
        if (ownerData.ownerUid !== uid || ownerData.slotId !== slotId) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
      }
      if (oldNameKey && oldNameKey !== nameKey) {
        const oldNameSnap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, `characterNames/${oldNameKey}`)), 6000);
        if (oldNameSnap.exists()) {
          const oldOwner = oldNameSnap.val() as { ownerUid?: string; slotId?: string };
          if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
            await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, `characterNames/${oldNameKey}`)), 6000).catch(() => undefined);
          }
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, `characterNames/${nameKey}`), {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      const updatedSave: PlayerSaveData = { ...curSave, displayName: nameCheck.cleanName, characterNameLocked: true };
      await saveCharacterSlot(activeUser, slotId, updatedSave);
      return updatedSave;
    }

    const userRef = doc(db, 'users', uid);
    const slotRef = doc(db, 'users', uid, 'characters', slotId);
    const nameRef = doc(db, 'characterNames', nameKey);
    const accountDisplayName = sanitizeDisplayName(activeUser.displayName, activeUser.email, allowGm);
    const accountEmail = (activeUser.email ?? '').slice(0, 320);

    const resolveSlotSource = (slotSnapExists: boolean, rawSlotData?: Record<string, unknown>) => {
      if (slotSnapExists && rawSlotData) {
        return {
          existsOnServer: true,
          curSave: parsePlayerSaveDoc(uid, { ...rawSlotData, slotId }, fallbackName, allowGm),
        };
      }
      const localSlot = readLocalCharacterSlots(uid, allowGm)[slotId];
      if (localSlot) {
        return {
          existsOnServer: false,
          curSave: localSlot,
        };
      }
      throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้');
    };

    const attemptLockTx = async (): Promise<PlayerSaveData> => {
      let updatedResult: PlayerSaveData | null = null;
      await withFirestoreTimeout(
        runTransaction(db, async (tx) => {
          const [userSnap, slotSnap, nameSnap] = await Promise.all([
            tx.get(userRef),
            tx.get(slotRef),
            tx.get(nameRef),
          ]);
          const resolved = resolveSlotSource(
            slotSnap.exists(),
            slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined,
          );
          const curSave = resolved.curSave;
          const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
          const oldNameRef = oldNameKey && oldNameKey !== nameKey ? doc(db, 'characterNames', oldNameKey) : null;
          const oldNameSnap = oldNameRef ? await tx.get(oldNameRef) : null;

          let nameHandled = false;
          if (nameSnap.exists()) {
            const ownerData = nameSnap.data() as {
              ownerUid?: string;
              slotId?: string;
              createdAt?: unknown;
            };
            if (ownerData.ownerUid !== uid) {
              throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
            }
            if (ownerData.slotId !== slotId) {
              const ownerSlotId = sanitizeSlotId(ownerData.slotId);
              if (ownerSlotId) {
                const otherSlotSnap = await tx.get(doc(db, 'users', uid, 'characters', ownerSlotId));
                if (otherSlotSnap.exists()) {
                  throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`);
                }
              }
            }
            tx.update(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              ...(ownerData.createdAt === undefined ? { createdAt: serverTimestamp() } : {}),
              updatedAt: serverTimestamp(),
            });
            nameHandled = true;
          }

          if (!userSnap.exists()) {
            tx.set(userRef, {
              uid,
              email: accountEmail,
              displayName: accountDisplayName,
              activeSlotId: slotId,
              legacyMigrated: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else {
            const existingUserData = userSnap.data() as Record<string, unknown>;
            tx.update(userRef, {
              ...(!existingUserData.uid ? { uid } : {}),
              ...(!existingUserData.createdAt ? { createdAt: serverTimestamp() } : {}),
              email: accountEmail,
              displayName: accountDisplayName,
              activeSlotId: slotId,
              legacyMigrated: true,
              updatedAt: serverTimestamp(),
            });
          }

          if (oldNameRef && oldNameSnap && oldNameSnap.exists()) {
            const oldOwner = oldNameSnap.data() as { ownerUid?: string; slotId?: string };
            if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
              tx.delete(oldNameRef);
            }
          }

          if (!nameHandled) {
            tx.set(nameRef, {
              ownerUid: uid,
              slotId,
              displayName: nameCheck.cleanName,
              normalizedName,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }

          const updatedSave: PlayerSaveData = {
            ...curSave,
            userId: uid,
            slotId,
            characterClass: curSave.characterClass,
            displayName: nameCheck.cleanName,
            characterNameLocked: true,
          };
          const mutable = buildMutableCharacterFields(activeUser, updatedSave);
          const existingSlotRaw = slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined;
          const slotPayload = {
            userId: uid,
            slotId,
            characterClass: curSave.characterClass,
            ...mutable,
            ...(existingSlotRaw ? buildLegacyCleanupFields(existingSlotRaw) : {}),
            displayName: nameCheck.cleanName,
            characterNameLocked: true,
            updatedAt: serverTimestamp(),
          };
          if (resolved.existsOnServer) {
            tx.update(slotRef, slotPayload);
          } else {
            tx.set(slotRef, {
              ...slotPayload,
              createdAt: serverTimestamp(),
            });
          }

          updatedResult = updatedSave;
        }),
        12000,
      );
      if (!updatedResult) {
        throw new Error('ไม่สามารถตั้งชื่อตัวละครได้');
      }
      return updatedResult;
    };

    const attemptLockSequential = async (): Promise<PlayerSaveData> => {
      await ensureUserAccountDoc(activeUser, slotId, true, true);
      const [slotSnap, nameSnap] = await Promise.all([
        withFirestoreTimeout(getDocFromServer(slotRef), 8000),
        withFirestoreTimeout(getDocFromServer(nameRef), 8000),
      ]);
      const resolved = resolveSlotSource(
        slotSnap.exists(),
        slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined,
      );
      const curSave = resolved.curSave;
      const oldNameKey = curSave.displayName ? encodeCharacterNameKey(curSave.displayName) : '';
      const oldNameRef = oldNameKey && oldNameKey !== nameKey ? doc(db, 'characterNames', oldNameKey) : null;
      const oldNameSnap = oldNameRef ? await withFirestoreTimeout(getDocFromServer(oldNameRef), 8000) : null;

      const batch = writeBatch(db);
      if (nameSnap.exists()) {
        const ownerData = nameSnap.data() as {
          ownerUid?: string;
          slotId?: string;
          createdAt?: unknown;
        };
        if (ownerData.ownerUid !== uid) {
          throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
        if (ownerData.slotId !== slotId) {
          const ownerSlotId = sanitizeSlotId(ownerData.slotId);
          if (ownerSlotId) {
            const otherSlotSnap = await withFirestoreTimeout(
              getDocFromServer(doc(db, 'users', uid, 'characters', ownerSlotId)),
              8000,
            );
            if (otherSlotSnap.exists()) {
              throw new Error(`ชื่อตัวละคร "${nameCheck.cleanName}" ถูกใช้งานในสล็อตอื่นของคุณแล้ว กรุณาตั้งชื่ออื่น`);
            }
          }
        }
        batch.update(nameRef, {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          ...(ownerData.createdAt === undefined ? { createdAt: serverTimestamp() } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(nameRef, {
          ownerUid: uid,
          slotId,
          displayName: nameCheck.cleanName,
          normalizedName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (oldNameRef && oldNameSnap && oldNameSnap.exists()) {
        const oldOwner = oldNameSnap.data() as { ownerUid?: string; slotId?: string };
        if (oldOwner.ownerUid === uid && (!oldOwner.slotId || oldOwner.slotId === slotId)) {
          batch.delete(oldNameRef);
        }
      }

      const updatedSave: PlayerSaveData = {
        ...curSave,
        userId: uid,
        slotId,
        characterClass: curSave.characterClass,
        displayName: nameCheck.cleanName,
        characterNameLocked: true,
      };
      const mutable = buildMutableCharacterFields(activeUser, updatedSave);
      const existingSlotRaw = slotSnap.exists() ? (slotSnap.data() as Record<string, unknown>) : undefined;
      const slotPayload = {
        userId: uid,
        slotId,
        characterClass: curSave.characterClass,
        ...mutable,
        ...(existingSlotRaw ? buildLegacyCleanupFields(existingSlotRaw) : {}),
        displayName: nameCheck.cleanName,
        characterNameLocked: true,
        updatedAt: serverTimestamp(),
      };
      if (resolved.existsOnServer) {
        batch.update(slotRef, slotPayload);
      } else {
        batch.set(slotRef, {
          ...slotPayload,
          createdAt: serverTimestamp(),
        });
      }

      await withFirestoreTimeout(batch.commit(), 10000);
      return updatedSave;
    };

    await activeUser.getIdToken().catch(() => undefined);
    let finalSave: PlayerSaveData;
    try {
      finalSave = await attemptLockTx();
    } catch (firstErr) {
      if (isFirebasePermissionError(firstErr)) {
        await activeUser.getIdToken(true).catch(() => undefined);
        finalSave = await attemptLockSequential();
      } else {
        throw firstErr;
      }
    }

    writeLocalCharacterSlot(uid, slotId, finalSave);
    return finalSave;
  } catch (err) {
    if (
      err instanceof Error &&
      (err.message.includes('ถูกใช้งานแล้ว') ||
        err.message.includes('ถูกใช้งานในสล็อตอื่น') ||
        err.message.includes('ล็อกชื่อถาวรแล้ว') ||
        err.message.includes('ไม่พบข้อมูลตัวละคร'))
    ) {
      throw err;
    }
    if (isFirebasePermissionError(err)) {
      throw new Error(
        formatFirestoreSaveError(err, 'ไม่มีสิทธิ์บันทึกชื่อตัวละครบน Firebase (กรุณาตรวจสอบการเข้าสู่ระบบและกฎ Firestore Rules)'),
      );
    }
    throw new Error(formatFirestoreSaveError(err, 'ไม่สามารถบันทึกชื่อตัวละครได้ กรุณาลองใหม่อีกครั้ง'));
  }
}

const inFlightSlotSaveChain = new Map<string, Promise<unknown>>();

export async function saveCharacterSlot(
  user: User,
  slotId: CharacterSlotId,
  save: PlayerSaveData,
): Promise<number> {
  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  const uid = activeUser.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    return clampInt(save.saveRevision, 0, 0, 1_000_000_000);
  }
  // Strict cross-slot / cross-account protection: never allow saving a different slot or account into slotId
  if (save.slotId && save.slotId !== slotId) {
    console.error('[saveCharacterSlot] Blocked cross-slot save attempt:', {
      targetSlotId: slotId,
      payloadSlotId: save.slotId,
      displayName: save.displayName,
      characterClass: save.characterClass,
    });
    throw new Error('ป้องกันการบันทึกข้ามสล็อตตัวละคร กรุณารีเฟรชหน้าเลือกตัวละคร');
  }
  if (save.userId && save.userId !== uid) {
    console.error('[saveCharacterSlot] Blocked cross-account save attempt:', {
      targetUid: uid,
      payloadUid: save.userId,
      slotId,
    });
    throw new Error('ป้องกันการบันทึกข้ามบัญชีสมาชิก');
  }

  const slotKey = `${uid}:${slotId}`;
  const slotPath = `users/${uid}/characters/${slotId}`;
  const characterClass = sanitizeCharacterClass(save.characterClass);
  const normalizedSave: PlayerSaveData = {
    ...save,
    userId: uid,
    slotId,
    characterClass,
    weaponMode:
      characterClass === 'elf'
        ? 'bow'
        : characterClass === 'mage'
          ? 'orb'
          : characterClass === 'assassin'
            ? 'dagger'
            : 'sword',
  };

  // Persist local snapshot immediately so transient network stalls never lose progress
  writeLocalCharacterSlot(uid, slotId, normalizedSave);

  const runSave = async (): Promise<number> => {
    const mutable = buildMutableCharacterFields(activeUser, normalizedSave);
    let resolvedRevision = clampInt(mutable.saveRevision, 0, 0, 1_000_000_000);

    try {
      if (USE_REALTIME_DATABASE && rtdb) {
        await withFirestoreTimeout(
          rtdbSet(rtdbRef(rtdb, slotPath), {
            userId: uid,
            slotId,
            characterClass,
            ...mutable,
            createdAt: rtdbServerTimestamp(),
          }),
          14000,
        );
        return resolvedRevision;
      }

      const slotRef = doc(db, 'users', uid, 'characters', slotId);
      // Include immutable identity keys (userId, slotId, characterClass) in updateDoc so Firestore Rules
      // atomically reject any mismatched class or slot write (unchanged values are ignored by affectedKeys).
      const guardedUpdatePayload: Record<string, unknown> = {
        userId: uid,
        slotId,
        characterClass,
        ...mutable,
      };

      const writeSlot = async (payloadToWrite: Record<string, unknown>, timeoutMs = 14000): Promise<void> => {
        try {
          await withFirestoreTimeout(updateDoc(slotRef, payloadToWrite), timeoutMs);
        } catch (updateErr) {
          const code =
            typeof updateErr === 'object' && updateErr !== null && 'code' in updateErr
              ? String((updateErr as { code: unknown }).code).toLowerCase()
              : '';
          if (code.includes('not-found')) {
            // Never resurrect a deleted character slot during autosave
            removeLocalCharacterSlot(uid, slotId);
            throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้บนเซิร์ฟเวอร์ (อาจถูกลบไปแล้ว)');
          }
          throw updateErr;
        }
      };

      try {
        await writeSlot(guardedUpdatePayload, 14000);
      } catch (firstErr) {
        if (isFirebasePermissionError(firstErr)) {
          await activeUser.getIdToken(true).catch(() => undefined);
          // Inspect existing server document on permission error so legacy fields, stale revisions,
          // or locked name/class metadata can be reconciled safely without weakening security rules.
          let healedPayload: Record<string, unknown> | null = null;
          try {
            const serverSnap = await withFirestoreTimeout(getDocFromServer(slotRef), 10000);
            if (!serverSnap.exists()) {
              removeLocalCharacterSlot(uid, slotId);
              throw new Error('ไม่พบข้อมูลตัวละครในสล็อตนี้บนเซิร์ฟเวอร์ (อาจถูกลบไปแล้ว)');
            }
            const serverData = serverSnap.data() as Record<string, unknown>;
            const cleanupPatch = buildLegacyCleanupFields(serverData);
            const serverClass =
              serverData.characterClass === 'knight' ||
              serverData.characterClass === 'elf' ||
              serverData.characterClass === 'mage' ||
              serverData.characterClass === 'assassin'
                ? serverData.characterClass
                : characterClass;
            const serverLocked = serverData.characterNameLocked === true;
            const serverDisplayName =
              serverLocked &&
              typeof serverData.displayName === 'string' &&
              serverData.displayName.length >= 1 &&
              serverData.displayName.length <= 48
                ? serverData.displayName
                : guardedUpdatePayload.displayName;
            const serverRev =
              typeof serverData.saveRevision === 'number' && Number.isFinite(serverData.saveRevision)
                ? Math.min(1_000_000_000, Math.max(0, Math.floor(serverData.saveRevision)))
                : 0;
            const nextRev =
              serverRev >= resolvedRevision
                ? Math.min(1_000_000_000, serverRev + 1)
                : resolvedRevision;
            resolvedRevision = nextRev;
            healedPayload = {
              ...guardedUpdatePayload,
              ...cleanupPatch,
              characterClass: serverClass,
              displayName: serverDisplayName,
              ...(serverLocked ? { characterNameLocked: true } : {}),
              saveRevision: nextRev,
            };
          } catch (probeErr) {
            if (probeErr instanceof Error && probeErr.message.includes('ไม่พบข้อมูลตัวละครในสล็อตนี้')) {
              throw probeErr;
            }
            healedPayload = guardedUpdatePayload;
          }
          await writeSlot(healedPayload, 14000);
        } else if (isTransientFirestoreError(firstErr)) {
          // Single backoff retry for temporary WebChannel/mobile stalls
          await new Promise<void>((resolve) => {
            globalThis.setTimeout(resolve, 600);
          });
          await writeSlot(guardedUpdatePayload, 16000);
        } else {
          throw firstErr;
        }
      }

      writeLocalCharacterSlot(uid, slotId, { ...normalizedSave, saveRevision: resolvedRevision });
      return resolvedRevision;
    } catch (err) {
      if (err instanceof Error && err.message.includes('ไม่พบข้อมูลตัวละครในสล็อตนี้')) {
        throw err;
      }
      if (isTransientFirestoreError(err)) {
        // Local progress is already saved above; surface a recoverable warning without a fatal Firestore error log
        console.warn('[saveCharacterSlot] Transient timeout/network stall on', slotPath, '— keeping local backup for next sync.');
        throw new Error('unavailable: firestore operation timed out');
      }
      handleFirestoreError(err, OperationType.UPDATE, slotPath);
    }
  };

  // Serialize writes per slot so overlapping autosaves cannot pile up on the Firestore write stream
  const prev = inFlightSlotSaveChain.get(slotKey);
  const chained = (prev ? prev.catch(() => undefined) : Promise.resolve()).then(runSave);
  inFlightSlotSaveChain.set(slotKey, chained);
  try {
    return await chained;
  } finally {
    if (inFlightSlotSaveChain.get(slotKey) === chained) {
      inFlightSlotSaveChain.delete(slotKey);
    }
  }
}

export async function deleteCharacterSlot(user: User, slotId: CharacterSlotId): Promise<void> {
  const uid = user.uid;
  if (!MAP_ID_PATTERN.test(uid) || !(CHARACTER_SLOT_IDS as readonly string[]).includes(slotId)) {
    throw new Error('สล็อตตัวละครไม่ถูกต้อง');
  }
  const slotPath = `users/${uid}/characters/${slotId}`;
  const localSlots = readLocalCharacterSlots(uid, isSuperGmEmail(user.email));
  const localName = localSlots[slotId]?.displayName;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      if (localName) {
        await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, `characterNames/${encodeCharacterNameKey(localName)}`)), 6000);
      }
      await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, slotPath)), 6000);
      removeLocalCharacterSlot(uid, slotId);
      return;
    }

    const slotRef = doc(db, 'users', uid, 'characters', slotId);
    await withFirestoreTimeout(
      runTransaction(db, async (tx) => {
        const slotSnap = await tx.get(slotRef);
        const cloudName =
          slotSnap.exists() && typeof slotSnap.data()?.displayName === 'string'
            ? (slotSnap.data()?.displayName as string)
            : localName;

        let nameSnap = null;
        let nameRef = null;
        if (cloudName) {
          nameRef = doc(db, 'characterNames', encodeCharacterNameKey(cloudName));
          nameSnap = await tx.get(nameRef);
        }

        if (slotSnap.exists()) {
          tx.delete(slotRef);
        }
        if (nameRef && nameSnap && nameSnap.exists()) {
          const ownerUid = (nameSnap.data() as { ownerUid?: string }).ownerUid;
          if (ownerUid === uid) {
            tx.delete(nameRef);
          }
        }
      }),
      8000,
    );
    removeLocalCharacterSlot(uid, slotId);
    void ensureUserAccountDoc(user, undefined, false, true);
  } catch (error) {
    if (isFirebasePermissionError(error)) {
      try {
        handleFirestoreError(error, OperationType.DELETE, slotPath);
      } catch (wrapped) {
        throw new Error(formatFirestoreSaveError(wrapped, 'ไม่มีสิทธิ์ลบตัวละครบน Firebase'));
      }
    }
    throw new Error(formatFirestoreSaveError(error, 'ไม่สามารถลบตัวละครบนฐานข้อมูลได้ กรุณาลองใหม่อีกครั้ง'));
  }
}

export async function isGuildNameAvailableInFirebase(
  rawGuildName: string,
): Promise<{ available: boolean; cleanName?: string; reason?: string }> {
  const collapsed = rawGuildName.replace(/\s+/g, ' ').trim();
  if (collapsed.length < 2) {
    return { available: false, reason: 'กรุณาตั้งชื่อกิลด์อย่างน้อย 2 ตัวอักษร' };
  }
  if (collapsed.length > 24) {
    return { available: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร' };
  }
  const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
  if (!cleanName || cleanName !== collapsed) {
    return { available: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น' };
  }
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return { available: true, cleanName };
  }
  const nameKey = encodeGuildNameKey(cleanName);
  const namePath = `guildNames/${nameKey}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        return {
          available: false,
          cleanName,
          reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        };
      }
      return { available: true, cleanName };
    }
    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guildNames', nameKey)), 6000);
    if (snap.exists()) {
      return {
        available: false,
        cleanName,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      };
    }
    return { available: true, cleanName };
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, namePath);
    }
    // Allow fallback check via live WebSocket/API server when Firestore is temporarily offline
    return { available: true, cleanName };
  }
}

export async function reserveGuildNameInFirebase(
  rawGuildName: string,
  guildId: string,
): Promise<{ ok: boolean; cleanName?: string; reason?: string; reservedInFirebase: boolean }> {
  const collapsed = rawGuildName.replace(/\s+/g, ' ').trim();
  if (collapsed.length < 2) {
    return { ok: false, reason: 'กรุณาตั้งชื่อกิลด์อย่างน้อย 2 ตัวอักษร', reservedInFirebase: false };
  }
  if (collapsed.length > 24) {
    return { ok: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร', reservedInFirebase: false };
  }
  const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
  if (!cleanName || cleanName !== collapsed) {
    return { ok: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น', reservedInFirebase: false };
  }

  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) {
    return { ok: true, cleanName, reservedInFirebase: false };
  }

  const uid = activeUser.uid;
  const normalizedName = normalizeGuildName(cleanName);
  const nameKey = encodeGuildNameKey(cleanName);
  const namePath = `guildNames/${nameKey}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        const existingData = snap.val() as { ownerUid?: string; guildId?: string } | null;
        if (!existingData || existingData.ownerUid !== uid || existingData.guildId !== guildId) {
          return {
            ok: false,
            cleanName,
            reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
            reservedInFirebase: false,
          };
        }
      }
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, namePath), {
          ownerUid: uid,
          guildId,
          guildName: cleanName,
          normalizedName,
          createdAt: rtdbServerTimestamp(),
          updatedAt: rtdbServerTimestamp(),
        }),
        6000,
      );
      return { ok: true, cleanName, reservedInFirebase: true };
    }

    const nameRef = doc(db, 'guildNames', nameKey);
    await withFirestoreTimeout(
      runTransaction(db, async (tx) => {
        const snap = await tx.get(nameRef);
        if (snap.exists()) {
          const existingData = snap.data() as { ownerUid?: string; guildId?: string } | undefined;
          if (existingData?.ownerUid === uid && existingData?.guildId === guildId) {
            tx.update(nameRef, {
              guildId,
              guildName: cleanName,
              updatedAt: serverTimestamp(),
            });
            return;
          }
          throw new Error(`ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`);
        }
        tx.set(nameRef, {
          ownerUid: uid,
          guildId,
          guildName: cleanName,
          normalizedName,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }),
      8000,
    );
    return { ok: true, cleanName, reservedInFirebase: true };
  } catch (err) {
    if (err instanceof Error && err.message.includes('ถูกใช้งานแล้ว')) {
      return { ok: false, cleanName, reason: err.message, reservedInFirebase: false };
    }
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code: unknown }).code).toLowerCase()
        : '';
    if (code.includes('already-exists')) {
      return {
        ok: false,
        cleanName,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        reservedInFirebase: false,
      };
    }
    if (isFirebasePermissionError(err)) {
      // Check if another user owns the lock (concurrent race where Firestore denied update)
      try {
        const checkSnap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guildNames', nameKey)), 5000);
        if (checkSnap.exists()) {
          const data = checkSnap.data() as { ownerUid?: string; guildId?: string } | undefined;
          if (data?.ownerUid !== uid || data?.guildId !== guildId) {
            return {
              ok: false,
              cleanName,
              reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
              reservedInFirebase: false,
            };
          }
        }
      } catch {
        // Fall through to structured permission error reporting
      }
      handleFirestoreError(err, OperationType.WRITE, namePath);
    }
    // Network/timeout fallback: allow multiplayer server to arbitrate
    return { ok: true, cleanName, reservedInFirebase: false };
  }
}

export async function releaseGuildNameInFirebase(rawGuildName: string): Promise<void> {
  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) return;
  const normalized = normalizeGuildName(rawGuildName);
  if (!normalized || normalized.length < 2) return;
  const nameKey = encodeGuildNameKey(normalized);
  const namePath = `guildNames/${nameKey}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, namePath)), 6000);
      if (snap.exists()) {
        const data = snap.val() as { ownerUid?: string } | null;
        if (data?.ownerUid === activeUser.uid) {
          await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, namePath)), 6000);
        }
      }
      return;
    }

    const nameRef = doc(db, 'guildNames', nameKey);
    const snap = await withFirestoreTimeout(getDocFromServer(nameRef), 6000);
    if (snap.exists()) {
      const data = snap.data() as { ownerUid?: string } | undefined;
      if (data?.ownerUid === activeUser.uid) {
        await withFirestoreTimeout(deleteDoc(nameRef), 6000);
      }
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, namePath);
    }
    // Ignore offline/not-found errors when releasing lock
  }
}

function sanitizeGuildMemberForDoc(raw: Partial<GuildMemberInfo>): GuildMemberInfo | null {
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 48) : '';
  if (!name) return null;
  const uid = sanitizeGuildIdField(raw.uid);
  const slotId = sanitizeSlotId(raw.slotId);
  const role: GuildRole =
    raw.role === 'leader' || raw.role === 'vice_leader' ? raw.role : 'member';
  const characterClass: CharacterClass | undefined =
    raw.characterClass === 'elf' ||
    raw.characterClass === 'mage' ||
    raw.characterClass === 'assassin' ||
    raw.characterClass === 'knight'
      ? raw.characterClass
      : undefined;
  return {
    id: typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().slice(0, 128) : 'local',
    ...(uid ? { uid } : {}),
    ...(slotId ? { slotId } : {}),
    name,
    level: clampInt(raw.level, 1, 1, MAX_PLAYER_LEVEL),
    ...(characterClass ? { characterClass } : {}),
    role,
    online: Boolean(raw.online),
    contributedPoints: clampInt(raw.contributedPoints, 0, 0, 100000000),
  };
}

function parseTimestampMillis(val: unknown, fallback = Date.now()): number {
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toMillis' in val &&
    typeof (val as { toMillis?: unknown }).toMillis === 'function'
  ) {
    const ms = (val as { toMillis: () => number }).toMillis();
    if (typeof ms === 'number' && Number.isFinite(ms)) return ms;
  }
  return fallback;
}

function hydrateGuildDoc(
  guildId: string,
  raw: Record<string, unknown>,
  activeUid?: string,
): GuildState | null {
  const name = sanitizeGuildNameField(raw.name).slice(0, 48);
  if (name.length < 2) return null;
  const leaderUid = sanitizeGuildIdField(raw.leaderUid);
  const leaderName =
    typeof raw.leaderName === 'string' && raw.leaderName.trim()
      ? raw.leaderName.trim().slice(0, 48)
      : 'Leader';
  const members = (Array.isArray(raw.members) ? raw.members : [])
    .slice(0, MAX_GUILD_MEMBERS)
    .map((m) => sanitizeGuildMemberForDoc(m as Partial<GuildMemberInfo>))
    .filter((m): m is GuildMemberInfo => Boolean(m));
  if (members.length === 0) return null;
  const leaderMember =
    members.find((m) => m.role === 'leader') ??
    members.find((m) => leaderUid && m.uid === leaderUid) ??
    members[0];
  const points = clampInt(raw.points, 0, 0, 10000000);
  const totalPoints = Math.max(points, clampInt(raw.totalPoints, points, 0, 100000000));
  const pendingInviteUids = Array.isArray(raw.pendingInviteUids)
    ? Array.from(
        new Set(
          raw.pendingInviteUids
            .map((u) => sanitizeGuildIdField(u))
            .filter((u) => u.length > 0),
        ),
      ).slice(0, MAX_GUILD_MEMBERS)
    : [];
  const selfMember = activeUid ? members.find((m) => m.uid === activeUid) : undefined;
  const resolvedRole: GuildRole =
    leaderUid && activeUid && leaderUid === activeUid
      ? 'leader'
      : selfMember?.role ?? 'member';

  return {
    id: guildId,
    name,
    leaderId: leaderMember?.id || 'local',
    ...(leaderUid ? { leaderUid } : {}),
    leaderName,
    createdAt: parseTimestampMillis(raw.createdAt, Date.now()),
    level: clampGuildLevel(typeof raw.level === 'number' ? raw.level : 1),
    points,
    totalPoints,
    members,
    pendingInviteUids,
    role: resolvedRole,
  };
}

export async function saveGuildToFirebase(guild: GuildState): Promise<void> {
  const activeUser = auth.currentUser;
  if (!activeUser || !MAP_ID_PATTERN.test(activeUser.uid)) return;
  const guildId = sanitizeGuildIdField(guild?.id);
  if (!guildId) return;

  const cleanName = sanitizeGuildNameField(guild.name);
  const normalizedName = normalizeGuildName(cleanName);
  if (cleanName.length < 2 || normalizedName.length < 2) return;

  const uid = activeUser.uid;
  const cleanMembers = (Array.isArray(guild.members) ? guild.members : [])
    .slice(0, MAX_GUILD_MEMBERS)
    .map((m) => sanitizeGuildMemberForDoc(m))
    .filter((m): m is GuildMemberInfo => Boolean(m));
  if (cleanMembers.length === 0) return;

  const leaderMember = cleanMembers.find((m) => m.role === 'leader');
  const resolvedLeaderUid =
    sanitizeGuildIdField(guild.leaderUid) ||
    sanitizeGuildIdField(leaderMember?.uid) ||
    (guild.role === 'leader' ? uid : '');
  if (!resolvedLeaderUid) return;

  if (leaderMember && !leaderMember.uid) {
    leaderMember.uid = resolvedLeaderUid;
  }

  const leaderName =
    (typeof guild.leaderName === 'string' && guild.leaderName.trim()) ||
    leaderMember?.name ||
    'Leader';
  const cleanLeaderName = leaderName.trim().slice(0, 48);

  const memberUidSet = new Set<string>([resolvedLeaderUid]);
  for (const m of cleanMembers) {
    if (m.uid && MAP_ID_PATTERN.test(m.uid)) {
      memberUidSet.add(m.uid);
    }
  }
  const memberUids = Array.from(memberUidSet).slice(0, MAX_GUILD_MEMBERS);

  const pendingInviteUids = Array.isArray(guild.pendingInviteUids)
    ? Array.from(
        new Set(
          guild.pendingInviteUids
            .map((u) => sanitizeGuildIdField(u))
            .filter((u) => u.length > 0),
        ),
      ).slice(0, MAX_GUILD_MEMBERS)
    : [];

  const level = clampGuildLevel(guild.level);
  const points = clampInt(guild.points, 0, 0, 10000000);
  const totalPoints = Math.max(points, clampInt(guild.totalPoints, points, 0, 100000000));
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      const prevCreatedAt = snap.exists()
        ? ((snap.val() as { createdAt?: unknown })?.createdAt ?? rtdbServerTimestamp())
        : rtdbServerTimestamp();
      await withFirestoreTimeout(
        rtdbSet(rtdbRef(rtdb, guildPath), {
          id: guildId,
          name: cleanName,
          normalizedName,
          leaderUid: resolvedLeaderUid,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          createdAt: prevCreatedAt,
          updatedAt: rtdbServerTimestamp(),
        }),
        8000,
      );
      return;
    }

    const guildRef = doc(db, 'guilds', guildId);
    const snap = await withFirestoreTimeout(getDocFromServer(guildRef), 6000);
    if (!snap.exists()) {
      if (resolvedLeaderUid !== uid) {
        return;
      }
      await withFirestoreTimeout(
        setDoc(guildRef, {
          id: guildId,
          name: cleanName,
          normalizedName,
          leaderUid: resolvedLeaderUid,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
      return;
    }

    const existingData = snap.data() as Record<string, unknown>;
    const existingLeaderUid = sanitizeGuildIdField(existingData.leaderUid);
    const existingMemberUids = Array.isArray(existingData.memberUids)
      ? existingData.memberUids.map((u) => sanitizeGuildIdField(u)).filter((u) => u.length > 0)
      : [];
    const existingPendingUids = Array.isArray(existingData.pendingInviteUids)
      ? existingData.pendingInviteUids.map((u) => sanitizeGuildIdField(u)).filter((u) => u.length > 0)
      : [];

    const isLeader = existingLeaderUid === uid;
    const isExistingMember = existingMemberUids.includes(uid);
    const isInvitedJoiner = existingPendingUids.includes(uid);
    if (!isLeader && !isExistingMember && !isInvitedJoiner) {
      return;
    }

    if (isLeader) {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          name: cleanName,
          normalizedName,
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    } else if (isExistingMember) {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          leaderName: cleanLeaderName,
          level,
          points,
          totalPoints,
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    } else {
      await withFirestoreTimeout(
        updateDoc(guildRef, {
          memberUids,
          pendingInviteUids,
          members: cleanMembers,
          updatedAt: serverTimestamp(),
        }),
        8000,
      );
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, guildPath);
    }
    console.warn('saveGuildToFirebase warning:', err);
  }
}

export async function loadGuildFromFirebase(guildIdRaw: string): Promise<GuildState | null> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  if (!activeUser || !guildId) return null;
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      if (!snap.exists()) return null;
      return hydrateGuildDoc(guildId, snap.val() as Record<string, unknown>, activeUser.uid);
    }

    const snap = await withFirestoreTimeout(getDocFromServer(doc(db, 'guilds', guildId)), 6000);
    if (!snap.exists()) return null;
    return hydrateGuildDoc(guildId, snap.data() as Record<string, unknown>, activeUser.uid);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.GET, guildPath);
    }
    console.warn('loadGuildFromFirebase warning:', err);
    return null;
  }
}

export async function deleteGuildInFirebase(guildIdRaw: string, rawGuildName?: string): Promise<void> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  if (rawGuildName) {
    await releaseGuildNameInFirebase(rawGuildName);
  }
  if (!activeUser || !guildId) return;
  const guildPath = `guilds/${guildId}`;

  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      const snap = await withFirestoreTimeout(rtdbGet(rtdbRef(rtdb, guildPath)), 6000);
      if (snap.exists()) {
        const data = snap.val() as { leaderUid?: string } | null;
        if (data?.leaderUid === activeUser.uid) {
          await withFirestoreTimeout(rtdbRemove(rtdbRef(rtdb, guildPath)), 6000);
        }
      }
      return;
    }

    const guildRef = doc(db, 'guilds', guildId);
    const snap = await withFirestoreTimeout(getDocFromServer(guildRef), 6000);
    if (snap.exists()) {
      const data = snap.data() as { leaderUid?: string } | undefined;
      if (data?.leaderUid === activeUser.uid) {
        await withFirestoreTimeout(deleteDoc(guildRef), 6000);
      }
    }
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.DELETE, guildPath);
    }
    console.warn('deleteGuildInFirebase warning:', err);
  }
}

export async function leaveGuildInFirebase(
  guildIdRaw: string,
  uidRaw: string,
  slotId?: CharacterSlotId,
  characterName?: string,
): Promise<void> {
  const activeUser = auth.currentUser;
  const guildId = sanitizeGuildIdField(guildIdRaw);
  const uid = sanitizeGuildIdField(uidRaw);
  if (!activeUser || !guildId || !uid || activeUser.uid !== uid) return;

  const loaded = await loadGuildFromFirebase(guildId);
  if (!loaded) return;

  const matchesLeavingMember = (m: GuildMemberInfo): boolean => {
    if (m.uid && m.uid === uid) {
      if (slotId && m.slotId) return m.slotId === slotId;
      if (characterName && m.name) return m.name === characterName;
      return true;
    }
    return Boolean(characterName && m.name === characterName);
  };

  const leavingMember = loaded.members.find((m) => matchesLeavingMember(m));
  if (loaded.leaderUid === uid && (!leavingMember || leavingMember.role === 'leader')) {
    await deleteGuildInFirebase(guildId, loaded.name);
    return;
  }

  const remainingMembers = loaded.members.filter((m) => !matchesLeavingMember(m));
  if (remainingMembers.length === 0) {
    await deleteGuildInFirebase(guildId, loaded.name);
    return;
  }

  const leaderUid = loaded.leaderUid || '';
  const memberUidSet = new Set<string>(leaderUid ? [leaderUid] : []);
  for (const m of remainingMembers) {
    if (m.uid && MAP_ID_PATTERN.test(m.uid)) {
      memberUidSet.add(m.uid);
    }
  }
  const guildPath = `guilds/${guildId}`;
  try {
    if (USE_REALTIME_DATABASE && rtdb) {
      await saveGuildToFirebase({ ...loaded, members: remainingMembers });
      return;
    }
    await withFirestoreTimeout(
      updateDoc(doc(db, 'guilds', guildId), {
        members: remainingMembers,
        memberUids: Array.from(memberUidSet).slice(0, MAX_GUILD_MEMBERS),
        updatedAt: serverTimestamp(),
      }),
      8000,
    );
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.WRITE, guildPath);
    }
    console.warn('leaveGuildInFirebase warning:', err);
  }
}

export async function preloadUiAndMediaAssets(
  onProgress?: (pct: number, label: string, done?: number, total?: number) => void,
  forceReload = false,
): Promise<void> {
  let done = 0;
  let cursor = 0;
  const total = ALL_PRELOAD_IMAGE_PATHS.length;
  const concurrency = 6;
  onProgress?.(46, `กำลังโหลดกราฟิก UI และไอคอนจาก GitHub (${done}/${total})...`, done, total);

  const worker = async () => {
    while (cursor < total) {
      const path = ALL_PRELOAD_IMAGE_PATHS[cursor++];
      await preloadImageWithFallback(path, {
        forceReload,
        crossOrigin: path.startsWith('http://') || path.startsWith('https://'),
      });
      done++;
      const pct = 46 + Math.round((done / total) * 26);
      onProgress?.(pct, `กำลังโหลดกราฟิก UI และไอคอนจาก GitHub (${done}/${total})...`, done, total);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, total) }, () => worker()));
}

function summarizeTradeOfferItems(offer: TradeOfferPayload): string[] {
  const out: string[] = [];
  for (const c of offer.consumables) {
    if (out.length >= 12) break;
    const meta = TRADABLE_CONSUMABLE_MAP.get(c.key);
    const label = meta ? meta.nameTh : c.key;
    out.push(`${label} x${Math.max(1, Math.floor(c.qty))}`.slice(0, 96));
  }
  for (const g of offer.gearItems) {
    if (out.length >= 12) break;
    const setName = ARMOR_SET_DEFS[g.tier]?.shortName ?? g.tier;
    const pieceName = PIECE_SLOT_LABEL_TH[g.piece] ?? g.piece;
    const plusStr = g.upgradeLevel > 0 ? ` +${g.upgradeLevel}` : '';
    const optStr = g.specialOptions && g.specialOptions.length > 0 ? ` [${g.specialOptions.length}opt]` : '';
    out.push(`${pieceName}${plusStr} (${setName})${optStr} x${Math.max(1, Math.floor(g.qty))}`.slice(0, 96));
  }
  return out;
}

export async function saveTradeReceipt(
  user: User,
  selfCharName: string,
  receipt: TradeCompletePayload,
): Promise<void> {
  if (!receipt.isInitiator) return;
  if (USE_REALTIME_DATABASE && rtdb) return;

  const activeUser = auth.currentUser && auth.currentUser.uid === user.uid ? auth.currentUser : user;
  if (!activeUser) return;
  if (
    !MAP_ID_PATTERN.test(receipt.tradeId) ||
    !MAP_ID_PATTERN.test(activeUser.uid) ||
    !MAP_ID_PATTERN.test(receipt.partnerUid)
  ) {
    return;
  }

  const partyAName = sanitizeSafeCharacterName(selfCharName, 'Knight', 48, {
    allowGm: isSuperGmEmail(activeUser.email),
  });
  const partyBName = sanitizeSafeCharacterName(receipt.partnerName, 'Knight', 48, { allowGm: true });
  const tradePath = `trades/${receipt.tradeId}`;

  const payload = {
    tradeId: receipt.tradeId,
    partyAUid: activeUser.uid,
    partyAName,
    partyAGold: clampInt(receipt.removed.gold, 0, 0, TRADE_GOLD_CAP),
    partyAItems: summarizeTradeOfferItems(receipt.removed),
    partyBUid: receipt.partnerUid,
    partyBName,
    partyBGold: clampInt(receipt.received.gold, 0, 0, TRADE_GOLD_CAP),
    partyBItems: summarizeTradeOfferItems(receipt.received),
    completedAt: Math.max(1, Math.floor(receipt.completedAt)),
    createdAt: serverTimestamp(),
  };

  try {
    await withFirestoreTimeout(setDoc(doc(db, 'trades', receipt.tradeId), payload), 8000);
  } catch (err) {
    if (isFirebasePermissionError(err)) {
      handleFirestoreError(err, OperationType.CREATE, tradePath);
    }
    console.warn('saveTradeReceipt warning:', err);
  }
}

