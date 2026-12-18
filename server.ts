import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import {
  ACTIVE_MAP_ID,
  type MapBiome,
  WORLD_MAPS_REGISTRY,
  type WorldMapData,
} from './src/game/mapData.ts';
import { PHARAOH_BOSS_CONFIG } from './src/game/pharaohSpawnConfig.ts';
import {
  ARMOR_SET_DEFS,
  DEFAULT_EQUIPPED_GEAR,
  MONSTER_TIER_STATS,
  normalizeArmorSetTier,
  normalizeGearSlotTier,
  rollGearPieceDropForMonsterLevel,
  rollUpgradeStoneDrops,
  type ArmorSetTier,
  type EquippedGearMap,
  type MonsterKind,
  type MonsterTierStats,
} from './src/game/progression.ts';
import { groundHeightAt } from './src/game/terrain.ts';
import {
  VALID_CHAT_CHANNELS,
  type ChatChannel,
  type ChatMessage,
  type ClientToServerMessage,
  type GuildRole,
  type GuildState,
  type NetworkMonsterAIState,
  type NetworkMonsterState,
  type NetworkPlayerState,
  type NetworkWorldDrop,
  type PartyMemberInfo,
  type PartyState,
  type PendingInvite,
  type RemotePlayerSummary,
  type ServerToClientMessage,
} from './src/shared/multiplayer.ts';
import { censorChatMessage, sanitizeSafeCharacterName } from './src/shared/moderation.ts';
import {
  MAX_GUILD_MEMBERS,
  MAX_GUILD_LEVEL,
  GUILD_STATUS_UNLOCK_LEVEL,
  clampGuildLevel,
  getGuildUpgradeCost,
  normalizeGuildName,
} from './src/shared/guildConfig.ts';
import {
  createEmptyTradeOfferPayload,
  getTradableGearQty,
  isGearInstanceTimedOrBound,
  MAX_TRADE_GEAR_ITEMS,
  MAX_TRADE_ITEM_LINES,
  sanitizeInventorySyncPayload,
  TRADABLE_CONSUMABLE_MAP,
  TRADABLE_CONSUMABLES,
  TRADE_GOLD_CAP,
  type InventorySyncPayload,
  type TradeConsumableOfferLine,
  type TradeGearOfferLine,
  type TradeOfferDraft,
  type TradeOfferPayload,
  type TradeSessionView,
} from './src/shared/trade.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const SIM_DT_MS = 50; // 20Hz authoritative simulation & world sync
const BOSS_RESPAWN_SEC = 300;
const DROP_TTL_MS = 90000;
const MAX_CHAT_HISTORY = 80;

interface ServerMonster {
  id: string;
  kind: MonsterKind;
  stats: MonsterTierStats;
  biome: MapBiome;
  playableRadius: number;
  homeX: number;
  homeY: number;
  homeZ: number;
  respawnSec: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  hp: number;
  maxHp: number;
  state: NetworkMonsterAIState;
  targetPlayerId: string | null;
  bossSlamMode: boolean;
  stateTimer: number;
  attackCooldown: number;
  attackCount: number;
  attackHitFired: boolean;
  patrolAngle: number;
  patrolTimer: number;
  patrolTargetX: number;
  patrolTargetZ: number;
  patrolPauseTimer: number;
  patrolWalkTimer: number;
  patrolBlockedTime: number;
  holdingRange: boolean;
  knockX: number;
  knockZ: number;
}

interface ServerMapInstance {
  mapData: WorldMapData;
  monsters: ServerMonster[];
  bossMonster: ServerMonster | null;
  bossRespawnTimer: number;
  drops: Map<string, NetworkWorldDrop>;
}

interface ClientConn {
  id: string;
  accountUid?: string;
  slotId?: string;
  ws: WebSocket;
  player: NetworkPlayerState | null;
  inventory?: InventorySyncPayload;
  lastChatAt: number;
  lastSeenAt: number;
  isAlive: boolean;
  partyId?: string;
  guildId?: string;
  pvpMatchId?: string;
  tradeId?: string;
}

function extractClientIdentity(raw: Partial<NetworkPlayerState>): {
  accountUid?: string;
  slotId?: string;
} {
  const accountUid =
    typeof raw.accountUid === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(raw.accountUid)
      ? raw.accountUid
      : undefined;
  const slotId =
    typeof raw.slotId === 'string' && /^slot_[1-4]$/.test(raw.slotId)
      ? raw.slotId
      : undefined;
  return { accountUid, slotId };
}

interface ServerParty {
  id: string;
  leaderId: string;
  memberIds: string[];
}

interface ServerPvpMatch {
  id: string;
  playerA: string;
  playerB: string;
  hpA: number;
  maxHpA: number;
  hpB: number;
  maxHpB: number;
  startedAt: number;
  combatStartsAt: number;
  expiresAt: number;
  lastPrepSec: number;
  lastTickSec: number;
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from + Math.PI) % (Math.PI * 2);
  if (diff < 0) diff += Math.PI * 2;
  return diff - Math.PI;
}

function clampFinite(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

function sanitizeGearMap(raw: unknown): EquippedGearMap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    helm: normalizeGearSlotTier(src.helm, DEFAULT_EQUIPPED_GEAR.helm),
    armor: normalizeGearSlotTier(src.armor, DEFAULT_EQUIPPED_GEAR.armor),
    arms: normalizeGearSlotTier(src.arms, DEFAULT_EQUIPPED_GEAR.arms),
    boots: normalizeGearSlotTier(src.boots, DEFAULT_EQUIPPED_GEAR.boots),
    ring: normalizeGearSlotTier(src.ring, DEFAULT_EQUIPPED_GEAR.ring),
    neck: normalizeGearSlotTier(src.neck, DEFAULT_EQUIPPED_GEAR.neck),
    sword: normalizeGearSlotTier(src.sword, DEFAULT_EQUIPPED_GEAR.sword),
    bow: normalizeGearSlotTier(src.bow, DEFAULT_EQUIPPED_GEAR.bow),
    orb: normalizeGearSlotTier(src.orb, DEFAULT_EQUIPPED_GEAR.orb),
    dagger: normalizeGearSlotTier(src.dagger, DEFAULT_EQUIPPED_GEAR.dagger),
  };
}

function sanitizePlayerState(id: string, raw: Partial<NetworkPlayerState>, prevMapId?: string): NetworkPlayerState {
  const mapId = typeof raw.mapId === 'string' && WORLD_MAPS_REGISTRY[raw.mapId] ? raw.mapId : prevMapId ?? ACTIVE_MAP_ID;
  const maxHp = Math.max(100, Math.min(500000, Math.round(clampFinite(raw.maxHp, 160, 100, 500000))));
  const hp = Math.max(0, Math.min(maxHp, Math.round(clampFinite(raw.hp, maxHp, 0, maxHp))));
  const equippedSet: ArmorSetTier = normalizeArmorSetTier(raw.equippedSet, 'lv1');
  const isGm = Boolean(raw.isGm);
  return {
    id,
    name: sanitizeSafeCharacterName(
      typeof raw.name === 'string' ? raw.name : undefined,
      `Knight-${id.slice(-4)}`,
      48,
      { allowGm: isGm },
    ),
    level: Math.max(1, Math.min(50, Math.round(clampFinite(raw.level, 1, 1, 50)))),
    ...(isGm ? { isGm: true } : {}),
    mapId,
    x: clampFinite(raw.x, 0, -400, 400),
    y: clampFinite(raw.y, 0, -40, 200),
    z: clampFinite(raw.z, 12, -400, 400),
    yaw: clampFinite(raw.yaw, Math.PI, -Math.PI * 4, Math.PI * 4),
    vx: clampFinite(raw.vx, 0, -40, 40),
    vy: clampFinite(raw.vy, 0, -45, 45),
    vz: clampFinite(raw.vz, 0, -40, 40),
    hp,
    maxHp,
    characterClass:
      raw.characterClass === 'elf'
        ? 'elf'
        : raw.characterClass === 'mage'
          ? 'mage'
          : raw.characterClass === 'assassin'
            ? 'assassin'
            : 'knight',
    weaponMode:
      raw.weaponMode === 'bow'
        ? 'bow'
        : raw.weaponMode === 'orb'
          ? 'orb'
          : raw.weaponMode === 'dagger'
            ? 'dagger'
            : 'sword',
    armorEquipped: typeof raw.armorEquipped === 'boolean' ? raw.armorEquipped : true,
    equippedSet,
    equippedGear: sanitizeGearMap(raw.equippedGear),
    weaponUpgradeTier:
      raw.weaponUpgradeTier === 6 ||
      raw.weaponUpgradeTier === 8 ||
      raw.weaponUpgradeTier === 13 ||
      raw.weaponUpgradeTier === 15
        ? raw.weaponUpgradeTier
        : 0,
    armorButterflyTier:
      raw.armorButterflyTier === 6 ||
      raw.armorButterflyTier === 8 ||
      raw.armorButterflyTier === 13 ||
      raw.armorButterflyTier === 15
        ? raw.armorButterflyTier
        : 0,
    isTransformed: Boolean(raw.isTransformed),
    isSliding: Boolean(raw.isSliding),
    isDead: Boolean(raw.isDead),
    actionName: typeof raw.actionName === 'string' ? raw.actionName.slice(0, 24) : undefined,
    actionSeq: typeof raw.actionSeq === 'number' && Number.isFinite(raw.actionSeq) ? raw.actionSeq : undefined,
    guildId: typeof raw.guildId === 'string' ? raw.guildId.slice(0, 48) : undefined,
    guildName: typeof raw.guildName === 'string' ? raw.guildName.slice(0, 32) : undefined,
    guildRole:
      raw.guildRole === 'leader' || raw.guildRole === 'vice_leader' || raw.guildRole === 'member'
        ? raw.guildRole
        : undefined,
    partyId: typeof raw.partyId === 'string' ? raw.partyId.slice(0, 48) : undefined,
    inPvp: Boolean(raw.inPvp),
  };
}

function getBossKindForMap(mapData: WorldMapData): MonsterKind | null {
  if (mapData.bossSpawn.level <= 0) return null;
  if (mapData.biome === 'pharaoh_temple' || mapData.bossSpawn.level === 60) return 'lv60_pharaoh_boss';
  if (mapData.biome === 'demon_cave' || mapData.bossSpawn.level === 31) return 'lv31_worm_boss';
  if (mapData.biome === 'ghost_wasteland' || mapData.bossSpawn.level === 50) return 'lv50_red_giant_boss';
  return 'lv18_panther_boss';
}

function createServerMonster(
  id: string,
  kind: MonsterKind,
  x: number,
  z: number,
  mapData: WorldMapData,
  spawnY?: number,
  respawnSec = 12.0,
): ServerMonster {
  const stats = MONSTER_TIER_STATS[kind];
  const gy = spawnY ?? groundHeightAt(x, z, mapData.biome);
  return {
    id,
    kind,
    stats,
    biome: mapData.biome,
    playableRadius: mapData.playableRadius,
    homeX: x,
    homeY: gy,
    homeZ: z,
    respawnSec,
    x,
    y: gy,
    z,
    yaw: stats.isBoss ? 0 : Math.random() * Math.PI * 2,
    hp: stats.maxHp,
    maxHp: stats.maxHp,
    state: 'patrol',
    targetPlayerId: null,
    bossSlamMode: false,
    stateTimer: 0,
    attackCooldown: 0.4,
    attackCount: 0,
    attackHitFired: false,
    patrolAngle: Math.random() * Math.PI * 2,
    patrolTimer: 2.2 + Math.random() * 2.5,
    patrolTargetX: x,
    patrolTargetZ: z,
    patrolPauseTimer: 0.8 + Math.random() * 1.6,
    patrolWalkTimer: 0,
    patrolBlockedTime: 0,
    holdingRange: false,
    knockX: 0,
    knockZ: 0,
  };
}

function toNetworkMonster(m: ServerMonster): NetworkMonsterState {
  return {
    id: m.id,
    kind: m.kind,
    name: m.stats.name,
    level: m.stats.level,
    isBoss: m.stats.isBoss,
    x: Math.round(m.x * 1000) / 1000,
    y: Math.round(m.y * 1000) / 1000,
    z: Math.round(m.z * 1000) / 1000,
    yaw: Math.round(m.yaw * 10000) / 10000,
    hp: Math.max(0, Math.round(m.hp)),
    maxHp: m.maxHp,
    state: m.state,
    targetPlayerId: m.targetPlayerId,
    bossSlamMode: m.bossSlamMode,
  };
}

const mapInstances = new Map<string, ServerMapInstance>();
const PORTAL_SAFE_ZONE_RADIUS = 11.0;
const MONSTER_PORTAL_KEEP_OUT_RADIUS = 12.0;
const CLUSTER_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [-2.6, 1.8],
  [2.6, 1.8],
  [0, -2.6],
  [2.8, -2.2],
];

function isPlayerInsidePortalZone(
  x: number,
  z: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
): boolean {
  const rSq = PORTAL_SAFE_ZONE_RADIUS * PORTAL_SAFE_ZONE_RADIUS;
  for (let i = 0; i < portals.length; i++) {
    const dx = x - portals[i].x;
    const dz = z - portals[i].z;
    if (dx * dx + dz * dz <= rSq) return true;
  }
  return false;
}

interface ServerObstacleCollider {
  x: number;
  z: number;
  radius: number;
}

const PHARAOH_SHARED_COLLIDERS: ServerObstacleCollider[] = (() => {
  const list: ServerObstacleCollider[] = [];
  for (const px of [-14.0, -7.2, 7.2, 14.0]) {
    for (const pz of [-20, -10, 0, 10, 20, 30]) {
      list.push({ x: px, z: pz, radius: 1.02 });
    }
  }
  for (const side of [-1, 1] as const) {
    for (const pz of [-30, -20, -10, 0, 10, 20, 30]) {
      list.push({ x: side * 20.8, z: pz, radius: 1.1 });
    }
    for (const bz of [-18.0, -14.2, -10.4, -6.6, 8.0, 11.8, 15.6, 19.4]) {
      list.push({ x: side * 4.55 - 0.55, z: bz, radius: 0.55 });
      list.push({ x: side * 4.55 + 0.55, z: bz, radius: 0.55 });
    }
    list.push({ x: side * 4.65, z: -21.8, radius: 0.95 });
    list.push({ x: side * 4.65, z: 4.0, radius: 0.95 });
    for (const bz of [-22, -12, -2, 8, 18, 28]) {
      list.push({ x: side * 10.6, z: bz, radius: 0.65 });
    }
    for (const bz of [-16, 4, 24]) {
      list.push({ x: side * 17.6, z: bz, radius: 0.65 });
    }
    list.push({ x: side * 5.6, z: -29.2, radius: 0.72 });
    list.push({ x: side * 5.6, z: -34.2, radius: 0.72 });
    // Dais side curbs (x = ±7.2, z = -29 .. -38.4)
    for (let z = -29.0; z >= -38.4; z -= 1.4) {
      list.push({ x: side * 7.2, z, radius: 0.7 });
    }
  }
  // Dais altar & Pharaoh statue plinth
  list.push({ x: -0.9, z: -31.5, radius: 1.0 });
  list.push({ x: 0.9, z: -31.5, radius: 1.0 });
  list.push({ x: 0, z: -36.5, radius: 2.35 });
  return list;
})();

function buildServerMapColliders(mapData: WorldMapData): ServerObstacleCollider[] {
  if (mapData.biome === 'pharaoh_temple') {
    return PHARAOH_SHARED_COLLIDERS;
  }
  const list: ServerObstacleCollider[] = [];
  for (const t of mapData.treeCoords) {
    list.push({ x: t.x, z: t.z, radius: 0.45 * t.scale + 0.28 });
  }
  for (const r of mapData.rockCoords) {
    list.push({ x: r.x, z: r.z, radius: Math.max(r.sx, r.sz) * 0.78 });
  }
  for (const c of mapData.crystalCoords) {
    list.push({ x: c.x, z: c.z, radius: c.isGolden ? 1.4 : 1.05 });
  }
  for (const lm of mapData.landmarks) {
    if (lm.kind === 'village_fountain') {
      list.push({ x: lm.x, z: lm.z, radius: 5.55 });
    } else if (lm.kind === 'village_house') {
      const cos = Math.cos(lm.rotY);
      const sin = Math.sin(lm.rotY);
      for (const lx of [-2.25, 0, 2.25]) {
        for (const lz of [-1.75, 0, 1.75]) {
          list.push({
            x: lm.x + lx * cos + lz * sin,
            z: lm.z - lx * sin + lz * cos,
            radius: 1.45,
          });
        }
      }
      for (const [lx, lz, radius] of [
        [0, 3.35, 1.15],
        [0, 3.95, 0.85],
      ] as const) {
        list.push({
          x: lm.x + lx * cos + lz * sin,
          z: lm.z - lx * sin + lz * cos,
          radius,
        });
      }
    } else if (lm.kind === 'cave_pillar') {
      list.push({ x: lm.x, z: lm.z, radius: 1.35 });
    } else if (lm.kind === 'ghost_crypt') {
      list.push({ x: lm.x, z: lm.z, radius: 2.35 });
    } else if (lm.kind === 'corner_cave' || lm.kind === 'corner_graveyard') {
      list.push({ x: lm.x, z: lm.z, radius: 3.1 });
    } else if (lm.kind === 'village_crystal_mine') {
      list.push({ x: lm.x, z: lm.z, radius: 3.2 });
    }
  }
  return list;
}

const serverMapColliders = new Map<string, ServerObstacleCollider[]>();

function computeServerPharaohY(m: ServerMonster): number {
  const x = m.x;
  const z = m.z;
  let y = m.homeY;
  if (Math.abs(x) <= 4.3 && z >= -27.48 && z <= -26.12) {
    y = Math.max(y, m.homeY + 0.32);
  }
  if (Math.abs(x) <= 3.9 && z >= -28.68 && z <= -27.32) {
    y = Math.max(y, m.homeY + 0.56);
  }
  if (Math.abs(x) <= 7.55 && z >= -39.0 && z <= -28.4) {
    y = Math.max(y, m.homeY + 0.68);
  }
  return y;
}

function computeServerAvoidanceYaw(
  m: ServerMonster,
  desiredYaw: number,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  lookAheadDist: number,
): number {
  const fwdX = Math.sin(desiredYaw);
  const fwdZ = Math.cos(desiredYaw);
  const mRadius = m.stats.bodyRadius;
  let steerYaw = desiredYaw;
  let closestBlock = Infinity;
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    const toColX = col.x - m.x;
    const toColZ = col.z - m.z;
    const forwardProj = toColX * fwdX + toColZ * fwdZ;
    const clearance = col.radius + mRadius + 0.6;
    if (forwardProj <= -0.25 || forwardProj > lookAheadDist + clearance) continue;
    const perpSigned = toColX * fwdZ - toColZ * fwdX;
    if (Math.abs(perpSigned) < clearance && forwardProj < closestBlock) {
      closestBlock = forwardProj;
      const dodgeSign = perpSigned >= 0 ? -1 : 1;
      const urgency = 1 - Math.max(0, Math.min(1, forwardProj / (lookAheadDist + clearance)));
      steerYaw = desiredYaw + dodgeSign * (0.62 + urgency * 0.85);
    }
  }
  return steerYaw;
}

function resolveServerColliders(
  m: ServerMonster,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  passes = 3,
): boolean {
  let hit = false;
  const mRadius = m.stats.bodyRadius;
  for (let pass = 0; pass < passes; pass++) {
    let moved = false;
    for (let i = 0; i < colliders.length; i++) {
      const col = colliders[i];
      const dx = m.x - col.x;
      const dz = m.z - col.z;
      const dSq = dx * dx + dz * dz;
      const minD = col.radius + mRadius;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq);
        if (d > 0.0005) {
          const push = minD - d;
          m.x += (dx / d) * push;
          m.z += (dz / d) * push;
        } else {
          m.x += minD * 0.5;
          m.z += minD * 0.5;
        }
        moved = true;
        hit = true;
      }
    }
    if (!moved) break;
  }
  return hit;
}

function isServerPatrolPointValid(
  m: ServerMonster,
  cx: number,
  cz: number,
  portals: ReadonlyArray<{ x: number; z: number }>,
  colliders: ReadonlyArray<ServerObstacleCollider>,
): boolean {
  if (m.biome === 'pharaoh_temple') {
    const minZ = -35.8;
    if (cx < -22.6 || cx > 22.6 || cz < minZ || cz > 37.2) return false;
    if (cz < -26.5 && Math.abs(cx) < 8.4 && Math.abs(cx) > 6.2) return false;
  } else {
    const maxR = Math.max(16, m.playableRadius - 4.2);
    if (Math.hypot(cx, cz) > maxR) return false;
  }
  const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + m.stats.bodyRadius + 0.65;
  for (let i = 0; i < portals.length; i++) {
    const pr = portals[i];
    if (Math.hypot(cx - pr.x, cz - pr.z) < minPortalDist) return false;
  }
  for (let i = 0; i < colliders.length; i++) {
    const col = colliders[i];
    if (Math.hypot(cx - col.x, cz - col.z) < col.radius + m.stats.bodyRadius + 0.65) return false;
  }
  return true;
}

function pickServerPatrolTarget(
  m: ServerMonster,
  portals: ReadonlyArray<{ x: number; z: number }>,
  colliders: ReadonlyArray<ServerObstacleCollider>,
  avoidYaw?: number,
): void {
  const minR = m.stats.isBoss ? (m.kind === 'lv60_pharaoh_boss' ? 1.5 : 2.4) : 1.7;
  const maxR = m.stats.isBoss ? (m.kind === 'lv60_pharaoh_boss' ? 4.8 : 7.4) : 4.6;
  const baseAng =
    avoidYaw !== undefined
      ? avoidYaw + Math.PI + (Math.random() - 0.5) * 1.4
      : Math.random() * Math.PI * 2;
  for (let attempt = 0; attempt < 12; attempt++) {
    const ang = baseAng + (attempt === 0 ? 0 : (attempt * 0.62 + Math.random() * 0.4) * (attempt % 2 === 0 ? 1 : -1));
    const r = minR + Math.random() * (maxR - minR);
    const cx = m.homeX + Math.sin(ang) * r;
    const cz = m.homeZ + Math.cos(ang) * r;
    if (isServerPatrolPointValid(m, cx, cz, portals, colliders)) {
      m.patrolTargetX = cx;
      m.patrolTargetZ = cz;
      m.patrolAngle = Math.atan2(cx - m.x, cz - m.z);
      m.patrolWalkTimer = 4.0 + Math.random() * 2.8;
      return;
    }
  }
  m.patrolTargetX = m.homeX;
  m.patrolTargetZ = m.homeZ;
  m.patrolAngle = Math.atan2(m.homeX - m.x, m.homeZ - m.z);
  m.patrolWalkTimer = 4.0;
}

for (const mapData of Object.values(WORLD_MAPS_REGISTRY)) {
  const monsters: ServerMonster[] = [];
  let monIdx = 0;
  for (const sp of mapData.monsterSpawns) {
    const count = Math.max(1, Math.min(4, sp.count ?? 3));
    for (let i = 0; i < count; i++) {
      const [ox, oz] = CLUSTER_OFFSETS[i % CLUSTER_OFFSETS.length];
      const mx = count === 1 ? sp.x : sp.x + ox;
      const mz = count === 1 ? sp.z : sp.z + oz;
      monsters.push(createServerMonster(`mon_${monIdx++}`, sp.kind, mx, mz, mapData, sp.y, sp.respawnSec ?? 12.0));
    }
  }

  let bossMonster: ServerMonster | null = null;
  const bossKind = getBossKindForMap(mapData);
  if (bossKind) {
    bossMonster = createServerMonster(
      'boss_main',
      bossKind,
      mapData.bossSpawn.x,
      mapData.bossSpawn.z,
      mapData,
      mapData.biome === 'pharaoh_temple' ? PHARAOH_BOSS_CONFIG.y : undefined,
      BOSS_RESPAWN_SEC,
    );
    monsters.push(bossMonster);
  }

  serverMapColliders.set(mapData.mapId, buildServerMapColliders(mapData));
  mapInstances.set(mapData.mapId, {
    mapData,
    monsters,
    bossMonster,
    bossRespawnTimer: BOSS_RESPAWN_SEC,
    drops: new Map(),
  });
}

interface ServerTradeSession {
  id: string;
  partyA: string;
  partyB: string;
  offerA: TradeOfferPayload;
  offerB: TradeOfferPayload;
  confirmedA: boolean;
  confirmedB: boolean;
  version: number;
  executing: boolean;
  createdAt: number;
}

const clients = new Map<string, ClientConn>();
const parties = new Map<string, ServerParty>();
const guilds = new Map<string, GuildState>();
const pvpMatches = new Map<string, ServerPvpMatch>();
const activeTrades = new Map<string, ServerTradeSession>();
const pendingInvites = new Map<string, PendingInvite>();
const chatHistory: ChatMessage[] = [];
let nextPlayerSeq = 1;
let nextDropSeq = 1;
let nextChatSeq = 1;
let nextSocialSeq = 1;
let nextTradeSeq = 1;

function sendToClient(ws: WebSocket, msg: ServerToClientMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastToMap(mapId: string, msg: ServerToClientMessage, exceptId?: string): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.player && c.player.mapId === mapId && c.id !== exceptId && c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastToAll(msg: ServerToClientMessage): void {
  const payload = JSON.stringify(msg);
  for (const c of clients.values()) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function buildOnlinePlayersList(): RemotePlayerSummary[] {
  const list: RemotePlayerSummary[] = [];
  for (const c of clients.values()) {
    if (!c.player) continue;
    const g = c.guildId ? guilds.get(c.guildId) : undefined;
    const memberRole: GuildRole | undefined = g
      ? g.members.find((m) => m.id === c.id)?.role ?? (g.leaderId === c.id ? 'leader' : 'member')
      : c.player.guildRole;
    list.push({
      id: c.id,
      name: c.player.name,
      level: c.player.level,
      characterClass: c.player.characterClass,
      mapId: c.player.mapId,
      hp: Math.round(c.player.hp),
      maxHp: Math.round(c.player.maxHp),
      ...(c.player.isGm ? { isGm: true } : {}),
      ...(g ? { guildId: g.id, guildName: g.name, guildRole: memberRole } : c.player.guildName ? { guildId: c.player.guildId, guildName: c.player.guildName, guildRole: memberRole } : {}),
      ...(c.partyId ? { partyId: c.partyId } : {}),
      ...(c.pvpMatchId ? { inPvp: true } : {}),
    });
  }
  return list;
}

function syncPartyToMembers(partyId: string): void {
  const party = parties.get(partyId);
  if (!party) return;
  const members: PartyMemberInfo[] = [];
  for (const mid of party.memberIds) {
    const mc = clients.get(mid);
    if (!mc || !mc.player) continue;
    members.push({
      id: mc.id,
      name: mc.player.name,
      level: mc.player.level,
      characterClass: mc.player.characterClass,
      hp: Math.round(mc.player.hp),
      maxHp: Math.round(mc.player.maxHp),
      mapId: mc.player.mapId,
      isLeader: mc.id === party.leaderId,
      online: true,
    });
  }
  const payload: PartyState = {
    id: party.id,
    leaderId: party.leaderId,
    members,
  };
  for (const mid of party.memberIds) {
    const mc = clients.get(mid);
    if (mc) {
      if (mc.player) mc.player.partyId = party.id;
      sendToClient(mc.ws, { type: 'party_sync', party: payload });
    }
  }
}

function removePlayerFromParty(conn: ClientConn, reason: 'leave' | 'kick' | 'disconnect'): void {
  const partyId = conn.partyId;
  if (!partyId) return;
  const party = parties.get(partyId);
  conn.partyId = undefined;
  if (conn.player) conn.player.partyId = undefined;
  sendToClient(conn.ws, { type: 'party_sync', party: null });
  if (!party) return;

  const leavingName = conn.player?.name ?? 'ผู้เล่น';
  party.memberIds = party.memberIds.filter((id) => id !== conn.id && clients.has(id));
  if (party.memberIds.length <= 1) {
    for (const remainId of party.memberIds) {
      const rc = clients.get(remainId);
      if (rc) {
        rc.partyId = undefined;
        if (rc.player) rc.player.partyId = undefined;
        sendToClient(rc.ws, { type: 'party_sync', party: null });
      }
    }
    parties.delete(partyId);
    emitSystemChat(
      reason === 'kick'
        ? `[ปาร์ตี้] ${leavingName} ถูกเชิญออกจากปาร์ตี้ และปาร์ตี้ถูกยุบลงแล้ว`
        : `[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้ ปาร์ตี้จึงถูกยุบลงแล้ว`,
    );
    return;
  }

  if (party.leaderId === conn.id) {
    party.leaderId = party.memberIds[0];
    const newLeader = clients.get(party.leaderId);
    emitSystemChat(
      `[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้ · ${newLeader?.player?.name ?? 'สมาชิก'} ขึ้นเป็นหัวหน้าปาร์ตี้แทน`,
    );
  } else if (reason === 'kick') {
    emitSystemChat(`[ปาร์ตี้] ${leavingName} ถูกนำออกจากปาร์ตี้แล้ว`);
  } else {
    emitSystemChat(`[ปาร์ตี้] ${leavingName} ออกจากปาร์ตี้แล้ว`);
  }
  syncPartyToMembers(partyId);
}

function findGuildByNormalizedName(name: string): GuildState | undefined {
  const norm = normalizeGuildName(name);
  if (!norm) return undefined;
  for (const g of guilds.values()) {
    if (normalizeGuildName(g.name) === norm) {
      return g;
    }
  }
  return undefined;
}

function isGuildNameInUseOnServer(name: string): boolean {
  const norm = normalizeGuildName(name);
  if (!norm) return false;
  if (findGuildByNormalizedName(norm)) return true;
  for (const c of clients.values()) {
    if (c.player?.guildName && normalizeGuildName(c.player.guildName) === norm) {
      return true;
    }
  }
  return false;
}

function syncGuildToMembers(guildId: string): void {
  const guild = guilds.get(guildId);
  if (!guild) return;
  guild.level = clampGuildLevel(guild.level);
  guild.points = Math.max(0, Math.floor(guild.points ?? 0));
  guild.totalPoints = Math.max(guild.points, Math.floor(guild.totalPoints ?? guild.points));
  if (Array.isArray(guild.pendingInviteUids)) {
    guild.pendingInviteUids = Array.from(
      new Set(guild.pendingInviteUids.filter((u) => typeof u === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(u))),
    ).slice(0, MAX_GUILD_MEMBERS);
  }
  for (const member of guild.members) {
    let mc = clients.get(member.id);
    if (!mc || !mc.player) {
      mc = undefined;
      for (const candidate of clients.values()) {
        if (!candidate.player) continue;
        const uidMatch =
          Boolean(member.uid && candidate.accountUid === member.uid) &&
          (!member.slotId || !candidate.slotId || candidate.slotId === member.slotId);
        const nameMatch = candidate.player.name === member.name;
        if (uidMatch || nameMatch) {
          mc = candidate;
          member.id = candidate.id;
          break;
        }
      }
    }
    if (mc && mc.player) {
      member.online = true;
      member.level = mc.player.level;
      member.name = mc.player.name;
      member.characterClass = mc.player.characterClass;
      if (mc.accountUid) member.uid = mc.accountUid;
      if (mc.slotId) member.slotId = mc.slotId;
      mc.guildId = guild.id;
      mc.player.guildId = guild.id;
      mc.player.guildName = guild.name;
      mc.player.guildRole = member.role;
      if (member.role === 'leader' || (guild.leaderUid && member.uid === guild.leaderUid)) {
        guild.leaderId = mc.id;
        guild.leaderName = member.name;
        if (mc.accountUid && !guild.leaderUid) guild.leaderUid = mc.accountUid;
      }
    } else {
      member.online = false;
    }
  }
  for (const member of guild.members) {
    const mc = clients.get(member.id);
    if (mc) {
      sendToClient(mc.ws, { type: 'guild_sync', guild });
    }
  }
}

function sendPvpSync(
  match: ServerPvpMatch,
  opts?: { damageTakenForId?: string; damageTaken?: number; isCrit?: boolean; attackerId?: string },
): void {
  const ca = clients.get(match.playerA);
  const cb = clients.get(match.playerB);
  const now = Date.now();
  const prepRemainingSec = Math.max(0, Math.ceil((match.combatStartsAt - now) / 1000));
  const remainingSec =
    prepRemainingSec > 0
      ? 180
      : Math.max(0, Math.ceil((match.expiresAt - now) / 1000));
  if (ca && cb?.player) {
    sendToClient(ca.ws, {
      type: 'pvp_sync',
      pvp: {
        active: true,
        matchId: match.id,
        opponentId: cb.id,
        opponentName: cb.player.name,
        opponentLevel: cb.player.level,
        opponentClass: cb.player.characterClass,
        opponentHp: Math.max(0, Math.round(match.hpB)),
        opponentMaxHp: Math.max(1, Math.round(match.maxHpB)),
        remainingSec,
        prepRemainingSec,
        startedAt: match.startedAt,
      },
      ...(opts?.damageTakenForId === ca.id
        ? { damageTaken: opts.damageTaken, isCrit: opts.isCrit, attackerId: opts.attackerId }
        : {}),
    });
  }
  if (cb && ca?.player) {
    sendToClient(cb.ws, {
      type: 'pvp_sync',
      pvp: {
        active: true,
        matchId: match.id,
        opponentId: ca.id,
        opponentName: ca.player.name,
        opponentLevel: ca.player.level,
        opponentClass: ca.player.characterClass,
        opponentHp: Math.max(0, Math.round(match.hpA)),
        opponentMaxHp: Math.max(1, Math.round(match.maxHpA)),
        remainingSec,
        prepRemainingSec,
        startedAt: match.startedAt,
      },
      ...(opts?.damageTakenForId === cb.id
        ? { damageTaken: opts.damageTaken, isCrit: opts.isCrit, attackerId: opts.attackerId }
        : {}),
    });
  }
}

function endPvpMatch(
  matchId: string,
  winnerId: string | null,
  reason: 'ko' | 'timeout' | 'forfeit' | 'disconnect',
): void {
  const match = pvpMatches.get(matchId);
  if (!match) return;
  pvpMatches.delete(matchId);
  const ca = clients.get(match.playerA);
  const cb = clients.get(match.playerB);
  if (ca) {
    ca.pvpMatchId = undefined;
    if (ca.player) ca.player.inPvp = false;
  }
  if (cb) {
    cb.pvpMatchId = undefined;
    if (cb.player) cb.player.inPvp = false;
  }
  const nameA = ca?.player?.name ?? 'ผู้ท้าชิง';
  const nameB = cb?.player?.name ?? 'คู่ต่อสู้';
  const winnerConn = winnerId ? clients.get(winnerId) : undefined;
  const winnerName = winnerConn?.player?.name ?? null;
  const summaryText = winnerName
    ? reason === 'timeout'
      ? `[PVP] หมดเวลาดวล 3 นาที! ${winnerName} ชนะ ${nameA} vs ${nameB} ด้วยสัดส่วน HP คงเหลือมากกว่า!`
      : reason === 'forfeit' || reason === 'disconnect'
        ? `[PVP] ${winnerName} ชนะการประลอง (${nameA} vs ${nameB}) เนื่องจากคู่ต่อสู้ยอมแพ้/ออกจากเกม`
        : `[PVP] ${winnerName} เอาชนะในการประลอง PVP (${nameA} vs ${nameB}) อย่างสมศักดิ์ศรี!`
    : `[PVP] การประลองระหว่าง ${nameA} และ ${nameB} จบลงด้วยผลเสมอ!`;

  if (ca) {
    sendToClient(ca.ws, { type: 'pvp_end', matchId, winnerId, winnerName, reason, summaryText });
  }
  if (cb) {
    sendToClient(cb.ws, { type: 'pvp_end', matchId, winnerId, winnerName, reason, summaryText });
  }
  emitSystemChat(summaryText, ca?.player?.mapId ?? cb?.player?.mapId);
}

function isSameAccountSlot(ca: ClientConn, cb: ClientConn): boolean {
  if (!ca.accountUid || !cb.accountUid || ca.accountUid !== cb.accountUid) {
    return false;
  }
  return !ca.slotId || !cb.slotId || ca.slotId === cb.slotId;
}

function checkTradeEligibility(
  ca: ClientConn | undefined,
  cb: ClientConn | undefined,
): { ok: true; ca: ClientConn; cb: ClientConn } | { ok: false; reason: string } {
  if (!ca || !ca.player || !cb || !cb.player) {
    return { ok: false, reason: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' };
  }
  if (ca.id === cb.id) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนกับตัวเองได้' };
  }
  if (isSameAccountSlot(ca, cb)) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนระหว่างตัวละครสล็อตเดียวกันได้' };
  }
  if (ca.player.isDead || cb.player.isDead) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนในขณะที่ผู้เล่นเสียชีวิตได้' };
  }
  if (ca.pvpMatchId || cb.pvpMatchId) {
    return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนระหว่างการประลอง PVP ได้' };
  }
  if (ca.tradeId) {
    return { ok: false, reason: 'คุณกำลังแลกเปลี่ยนกับผู้เล่นอื่นอยู่แล้ว' };
  }
  if (cb.tradeId) {
    return { ok: false, reason: `${cb.player.name} กำลังแลกเปลี่ยนกับผู้เล่นอื่นอยู่` };
  }
  if (ca.player.mapId !== cb.player.mapId) {
    return { ok: false, reason: 'ผู้เล่นทั้งสองฝ่ายต้องอยู่ในแผนที่เดียวกันเพื่อแลกเปลี่ยน' };
  }
  if (!ca.inventory || !cb.inventory) {
    return { ok: false, reason: 'ข้อมูลกระเป๋าของผู้เล่นยังไม่พร้อม กรุณารอสักครู่' };
  }
  return { ok: true, ca, cb };
}

function buildTradeViewForSide(session: ServerTradeSession, side: 'A' | 'B'): TradeSessionView | null {
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (!ca?.player || !cb?.player) return null;
  const selfConn = side === 'A' ? ca : cb;
  const partnerConn = side === 'A' ? cb : ca;
  const selfOffer = side === 'A' ? session.offerA : session.offerB;
  const partnerOffer = side === 'A' ? session.offerB : session.offerA;
  const selfConfirmed = side === 'A' ? session.confirmedA : session.confirmedB;
  const partnerConfirmed = side === 'A' ? session.confirmedB : session.confirmedA;
  return {
    tradeSessionId: session.id,
    version: session.version,
    status: 'open',
    self: {
      id: selfConn.id,
      name: selfConn.player!.name,
      level: selfConn.player!.level,
      characterClass: selfConn.player!.characterClass,
      confirmed: selfConfirmed,
      offer: selfOffer,
    },
    partner: {
      id: partnerConn.id,
      name: partnerConn.player!.name,
      level: partnerConn.player!.level,
      characterClass: partnerConn.player!.characterClass,
      confirmed: partnerConfirmed,
      offer: partnerOffer,
    },
  };
}

function syncTradeSession(session: ServerTradeSession): void {
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  const viewA = buildTradeViewForSide(session, 'A');
  const viewB = buildTradeViewForSide(session, 'B');
  if (ca && viewA) sendToClient(ca.ws, { type: 'trade_state', trade: viewA });
  if (cb && viewB) sendToClient(cb.ws, { type: 'trade_state', trade: viewB });
}

function purgePendingTradeInvitesForClient(connId: string): void {
  for (const [invId, inv] of pendingInvites.entries()) {
    if (inv.kind === 'trade' && inv.fromId === connId) {
      pendingInvites.delete(invId);
    }
  }
}

function cancelActiveTradeForClient(
  conn: ClientConn,
  reason: 'cancelled' | 'disconnected' | 'aborted' | 'pvp' | 'map_changed' | 'dead',
  message: string,
): void {
  purgePendingTradeInvitesForClient(conn.id);
  const tradeId = conn.tradeId;
  if (!tradeId) return;
  const session = activeTrades.get(tradeId);
  activeTrades.delete(tradeId);
  conn.tradeId = undefined;
  if (!session) return;
  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (ca) {
    ca.tradeId = undefined;
    sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: tradeId, reason, message });
  }
  if (cb) {
    cb.tradeId = undefined;
    sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: tradeId, reason, message });
  }
}

function validateTradeOfferAgainstInventories(
  senderInv: InventorySyncPayload,
  receiverInv: InventorySyncPayload,
  draft: TradeOfferDraft | undefined,
): { ok: true; offer: TradeOfferPayload } | { ok: false; reason: string } {
  if (!draft || typeof draft !== 'object') {
    return { ok: false, reason: 'ข้อมูลรายการแลกเปลี่ยนไม่ถูกต้อง' };
  }
  const rawGold = draft.gold;
  if (typeof rawGold !== 'number' || !Number.isFinite(rawGold) || rawGold < 0 || !Number.isInteger(rawGold)) {
    return { ok: false, reason: 'จำนวนเงินต้องเป็นจำนวนเต็มที่ไม่ติดลบ' };
  }
  if (rawGold > TRADE_GOLD_CAP || rawGold > senderInv.gold) {
    return { ok: false, reason: 'จำนวนเงินที่เสนอเกินกว่ายอดทองในกระเป๋า' };
  }
  if (receiverInv.gold + rawGold > TRADE_GOLD_CAP) {
    return { ok: false, reason: 'จำนวนทองของอีกฝ่ายจะเกินขีดจำกัดสูงสุดของระบบ' };
  }

  const rawConsumables = Array.isArray(draft.consumables) ? draft.consumables : [];
  const rawGear = Array.isArray(draft.gearItems) ? draft.gearItems : [];
  if (rawConsumables.length + rawGear.length > MAX_TRADE_ITEM_LINES) {
    return { ok: false, reason: `สามารถเสนอไอเทมได้สูงสุด ${MAX_TRADE_ITEM_LINES} รายการต่อครั้ง` };
  }

  const cleanConsumables: TradeConsumableOfferLine[] = [];
  const seenConsumableKeys = new Set<string>();
  for (const line of rawConsumables) {
    if (!line || typeof line !== 'object') {
      return { ok: false, reason: 'รายการไอเทมไม่ถูกต้อง' };
    }
    const meta = TRADABLE_CONSUMABLE_MAP.get(line.key);
    if (!meta) {
      return { ok: false, reason: 'มีไอเทมที่ไม่สามารถแลกเปลี่ยนได้' };
    }
    if (seenConsumableKeys.has(meta.key)) {
      return { ok: false, reason: 'รายการไอเทมซ้ำกัน' };
    }
    if (
      typeof line.qty !== 'number' ||
      !Number.isFinite(line.qty) ||
      !Number.isInteger(line.qty) ||
      line.qty < 1
    ) {
      return { ok: false, reason: `จำนวน ${meta.nameTh} ต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป` };
    }
    const owned = senderInv.consumables[meta.key] ?? 0;
    if (line.qty > owned) {
      return { ok: false, reason: `${meta.nameTh} ในกระเป๋าไม่เพียงพอ` };
    }
    const partnerOwned = receiverInv.consumables[meta.key] ?? 0;
    if (partnerOwned + line.qty > meta.maxStack) {
      return { ok: false, reason: `ช่องเก็บ ${meta.nameTh} ของอีกฝ่ายเต็มแล้ว` };
    }
    seenConsumableKeys.add(meta.key);
    cleanConsumables.push({ key: meta.key, qty: line.qty });
  }

  const cleanGear: TradeGearOfferLine[] = [];
  const seenGearUids = new Set<string>();
  for (const line of rawGear) {
    if (!line || typeof line !== 'object' || typeof line.gearUid !== 'string') {
      return { ok: false, reason: 'ข้อมูลอุปกรณ์ที่เสนอไม่ถูกต้อง' };
    }
    if (seenGearUids.has(line.gearUid)) {
      return { ok: false, reason: 'ไม่สามารถเลือกอุปกรณ์ซ้ำชิ้นเดียวกันได้' };
    }
    const invItem = senderInv.gearItems.find((g) => g.id === line.gearUid);
    if (!invItem) {
      return { ok: false, reason: 'ไม่พบอุปกรณ์ชิ้นนี้ในกระเป๋า' };
    }
    if (isGearInstanceTimedOrBound(invItem)) {
      return { ok: false, reason: 'ไอเทมผูกมัดตัวละครหรือมีอายุจำกัดไม่สามารถแลกเปลี่ยนได้' };
    }
    const maxTradableQty = getTradableGearQty(invItem, senderInv.equippedGearIds);
    if (maxTradableQty <= 0) {
      return { ok: false, reason: 'ไม่สามารถแลกเปลี่ยนอุปกรณ์ที่กำลังสวมใส่อยู่ได้ กรุณาถอดก่อน' };
    }
    if (
      typeof line.qty !== 'number' ||
      !Number.isFinite(line.qty) ||
      !Number.isInteger(line.qty) ||
      line.qty < 1 ||
      line.qty > maxTradableQty
    ) {
      return { ok: false, reason: 'จำนวนอุปกรณ์ที่เสนอไม่ถูกต้องหรือเกินจำนวนที่แลกเปลี่ยนได้' };
    }
    seenGearUids.add(invItem.id);
    cleanGear.push({
      gearUid: invItem.id,
      qty: line.qty,
      tier: invItem.tier,
      piece: invItem.piece,
      upgradeLevel: invItem.upgradeLevel,
      ...(invItem.specialOptions && invItem.specialOptions.length > 0
        ? { specialOptions: invItem.specialOptions }
        : {}),
    });
  }

  if (receiverInv.gearItems.length + cleanGear.length > MAX_TRADE_GEAR_ITEMS) {
    return { ok: false, reason: 'คลังอุปกรณ์ของอีกฝ่ายใกล้เต็ม ไม่สามารถรับอุปกรณ์เพิ่มได้' };
  }

  return {
    ok: true,
    offer: {
      gold: rawGold,
      consumables: cleanConsumables,
      gearItems: cleanGear,
    },
  };
}

function applyTradeTransferToInventory(
  ownerInv: InventorySyncPayload,
  outgoing: TradeOfferPayload,
  incoming: TradeOfferPayload,
  tradeId: string,
): InventorySyncPayload {
  const nextConsumables = { ...ownerInv.consumables };
  for (const outLine of outgoing.consumables) {
    const meta = TRADABLE_CONSUMABLE_MAP.get(outLine.key);
    if (!meta) continue;
    nextConsumables[outLine.key] = Math.max(0, (nextConsumables[outLine.key] ?? 0) - outLine.qty);
  }
  for (const inLine of incoming.consumables) {
    const meta = TRADABLE_CONSUMABLE_MAP.get(inLine.key);
    if (!meta) continue;
    nextConsumables[inLine.key] = Math.min(
      meta.maxStack,
      (nextConsumables[inLine.key] ?? 0) + inLine.qty,
    );
  }

  const outMap = new Map<string, number>();
  for (const line of outgoing.gearItems) {
    outMap.set(line.gearUid, line.qty);
  }

  const nextGearItems = [];
  for (const item of ownerInv.gearItems) {
    const deductQty = outMap.get(item.id) ?? 0;
    if (deductQty <= 0) {
      nextGearItems.push(item);
      continue;
    }
    const remaining = item.count - deductQty;
    if (remaining > 0) {
      nextGearItems.push({ ...item, count: remaining });
    }
  }

  const nextEquippedGearIds = { ...ownerInv.equippedGearIds };
  for (const [piece, eqId] of Object.entries(nextEquippedGearIds)) {
    if (eqId && !nextGearItems.some((g) => g.id === eqId && g.count > 0)) {
      delete nextEquippedGearIds[piece as keyof typeof nextEquippedGearIds];
    }
  }

  let recvIdx = 0;
  for (const inLine of incoming.gearItems) {
    if (nextGearItems.length >= MAX_TRADE_GEAR_ITEMS) break;
    nextGearItems.push({
      id: `tr_${tradeId}_${++recvIdx}_${Math.random().toString(36).slice(2, 6)}`,
      tier: inLine.tier,
      piece: inLine.piece,
      upgradeLevel: inLine.upgradeLevel,
      ...(inLine.specialOptions && inLine.specialOptions.length > 0
        ? { specialOptions: inLine.specialOptions.map((o) => ({ ...o })) }
        : {}),
      count: inLine.qty,
    });
  }

  const nextGold = Math.max(
    0,
    Math.min(TRADE_GOLD_CAP, ownerInv.gold - outgoing.gold + incoming.gold),
  );

  return {
    gold: nextGold,
    consumables: nextConsumables,
    gearItems: nextGearItems,
    equippedGearIds: nextEquippedGearIds,
  };
}

function executeAtomicTrade(session: ServerTradeSession): void {
  if (session.executing) return;
  session.executing = true;
  activeTrades.delete(session.id);

  const ca = clients.get(session.partyA);
  const cb = clients.get(session.partyB);
  if (ca) ca.tradeId = undefined;
  if (cb) cb.tradeId = undefined;

  if (
    !ca?.player ||
    !cb?.player ||
    !ca.inventory ||
    !cb.inventory ||
    ca.player.isDead ||
    cb.player.isDead ||
    ca.pvpMatchId ||
    cb.pvpMatchId ||
    ca.player.mapId !== cb.player.mapId ||
    isSameAccountSlot(ca, cb)
  ) {
    const abortMsg = 'สถานะผู้เล่นเปลี่ยนไประหว่างยืนยัน ระบบยกเลิกการเทรดเพื่อความปลอดภัยแล้ว';
    if (ca) sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    if (cb) sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    return;
  }

  const checkA = validateTradeOfferAgainstInventories(ca.inventory, cb.inventory, session.offerA);
  const checkB = validateTradeOfferAgainstInventories(cb.inventory, ca.inventory, session.offerB);
  if (!checkA.ok || !checkB.ok) {
    const reason = !checkA.ok ? checkA.reason : !checkB.ok ? checkB.reason : 'ไม่สามารถตรวจสอบไอเทมได้';
    const abortMsg = `ยกเลิกการเทรด: ${reason}`;
    sendToClient(ca.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    sendToClient(cb.ws, { type: 'trade_closed', tradeSessionId: session.id, reason: 'aborted', message: abortMsg });
    return;
  }

  const now = Date.now();
  const tradeId = `trade_${now}_${nextTradeSeq++}`;
  const finalOfferA = checkA.offer;
  const finalOfferB = checkB.offer;

  const nextInvA = applyTradeTransferToInventory(ca.inventory, finalOfferA, finalOfferB, `${tradeId}A`);
  const nextInvB = applyTradeTransferToInventory(cb.inventory, finalOfferB, finalOfferA, `${tradeId}B`);
  ca.inventory = nextInvA;
  cb.inventory = nextInvB;

  sendToClient(ca.ws, {
    type: 'trade_complete',
    result: {
      tradeId,
      isInitiator: true,
      partnerId: cb.id,
      partnerName: cb.player.name,
      partnerUid: cb.accountUid || cb.id,
      removed: finalOfferA,
      received: finalOfferB,
      inventorySnapshot: nextInvA,
      completedAt: now,
    },
  });
  sendToClient(cb.ws, {
    type: 'trade_complete',
    result: {
      tradeId,
      isInitiator: false,
      partnerId: ca.id,
      partnerName: ca.player.name,
      partnerUid: ca.accountUid || ca.id,
      removed: finalOfferB,
      received: finalOfferA,
      inventorySnapshot: nextInvB,
      completedAt: now,
    },
  });
}

function pushChatMessage(msg: ChatMessage, _scopedMapId?: string): void {
  chatHistory.push(msg);
  if (chatHistory.length > MAX_CHAT_HISTORY) {
    chatHistory.shift();
  }
  if (msg.channel === 'party') {
    const sender = clients.get(msg.senderId);
    const party = sender?.partyId ? parties.get(sender.partyId) : undefined;
    if (party) {
      for (const mid of party.memberIds) {
        const mc = clients.get(mid);
        if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
      }
      return;
    }
  }
  if (msg.channel === 'guild') {
    const sender = clients.get(msg.senderId);
    const guild = sender?.guildId ? guilds.get(sender.guildId) : undefined;
    if (guild) {
      for (const m of guild.members) {
        const mc = clients.get(m.id);
        if (mc) sendToClient(mc.ws, { type: 'chat_message', message: msg });
      }
      return;
    }
  }
  broadcastToAll({ type: 'chat_message', message: msg });
}

function emitSystemChat(text: string, mapId?: string): void {
  pushChatMessage({
    id: `chat_${Date.now()}_${nextChatSeq++}`,
    channel: 'system',
    senderId: 'system',
    senderName: 'ระบบ',
    senderLevel: 0,
    mapId,
    text,
    createdAt: Date.now(),
  });
}

function spawnDropOnMap(
  inst: ServerMapInstance,
  kind: NetworkWorldDrop['kind'],
  amount: number,
  x: number,
  z: number,
  opts?: {
    gearTier?: ArmorSetTier;
    gearPiece?: NetworkWorldDrop['gearPiece'];
    upgradePlus?: number;
    ownerHintId?: string;
  },
): void {
  const angle = Math.random() * Math.PI * 2;
  const jitter = kind === 'gold' ? 0.55 : 0.95;
  const dx = x + Math.cos(angle) * jitter;
  const dz = z + Math.sin(angle) * jitter;
  const drop: NetworkWorldDrop = {
    id: `drop_${Date.now()}_${nextDropSeq++}`,
    mapId: inst.mapData.mapId,
    kind,
    amount,
    gearTier: opts?.gearTier,
    gearPiece: opts?.gearPiece,
    upgradePlus: opts?.upgradePlus,
    x: Math.round(dx * 100) / 100,
    y: Math.round((groundHeightAt(dx, dz, inst.mapData.biome) + 0.15) * 100) / 100,
    z: Math.round(dz * 100) / 100,
    createdAt: Date.now(),
    ownerHintId: opts?.ownerHintId,
  };
  inst.drops.set(drop.id, drop);
  broadcastToMap(inst.mapData.mapId, {
    type: 'drop_spawn',
    mapId: inst.mapData.mapId,
    drop,
  });
}

function sendWorldInit(conn: ClientConn, mapId: string): void {
  const inst = mapInstances.get(mapId) ?? mapInstances.get(ACTIVE_MAP_ID)!;
  const playersInMap: NetworkPlayerState[] = [];
  let onlineTotal = 0;
  for (const c of clients.values()) {
    if (!c.player) continue;
    onlineTotal++;
    if (c.player.mapId === inst.mapData.mapId && c.id !== conn.id) {
      playersInMap.push(c.player);
    }
  }
  const onlinePlayers = buildOnlinePlayersList();
  sendToClient(conn.ws, {
    type: 'world_init',
    selfId: conn.id,
    mapId: inst.mapData.mapId,
    serverTime: Date.now(),
    onlineTotal: Math.max(1, onlineTotal),
    players: playersInMap,
    onlinePlayers,
    monsters: inst.monsters.map(toNetworkMonster),
    drops: Array.from(inst.drops.values()),
    bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
    chatHistory: chatHistory.slice(-40),
  });
}

function stepServerWorld(): void {
  const dt = SIM_DT_MS / 1000;
  const now = Date.now();
  const onlineTotal = Array.from(clients.values()).filter((c) => Boolean(c.player)).length;
  const onlinePlayers = buildOnlinePlayersList();

  // Step active PVP duels (3-minute countdown + timeout resolution)
  for (const match of Array.from(pvpMatches.values())) {
    const ca = clients.get(match.playerA);
    const cb = clients.get(match.playerB);
    if (!ca?.player || !cb?.player) {
      const survivorId = ca?.player ? ca.id : cb?.player ? cb.id : null;
      endPvpMatch(match.id, survivorId, 'disconnect');
      continue;
    }
    const prepRemSec = Math.max(0, Math.ceil((match.combatStartsAt - now) / 1000));
    if (prepRemSec > 0) {
      if (prepRemSec !== match.lastPrepSec) {
        match.lastPrepSec = prepRemSec;
        sendPvpSync(match);
      }
      continue;
    }
    if (match.lastPrepSec > 0) {
      match.lastPrepSec = 0;
      sendPvpSync(match);
      emitSystemChat(
        `⚔️ [PVP] เริ่มการประลองระหว่าง ${ca.player.name} และ ${cb.player.name} ได้! (เวลา 3:00 · ห้ามใช้ยาฟื้นพลัง)`,
        ca.player.mapId,
      );
    }
    const remSec = Math.max(0, Math.ceil((match.expiresAt - now) / 1000));
    if (now >= match.expiresAt || remSec <= 0) {
      const pctA = match.hpA / Math.max(1, match.maxHpA);
      const pctB = match.hpB / Math.max(1, match.maxHpB);
      const winnerId = Math.abs(pctA - pctB) < 0.0001 ? null : pctA > pctB ? match.playerA : match.playerB;
      endPvpMatch(match.id, winnerId, 'timeout');
      continue;
    }
    if (remSec !== match.lastTickSec) {
      match.lastTickSec = remSec;
      sendPvpSync(match);
    }
  }

  for (const inst of mapInstances.values()) {
    const mapColliders = serverMapColliders.get(inst.mapData.mapId) ?? [];
    const playersInMap: NetworkPlayerState[] = [];
    for (const c of clients.values()) {
      if (c.player && c.player.mapId === inst.mapData.mapId) {
        playersInMap.push(c.player);
      }
    }

    // Expire old world drops
    for (const [dropId, drop] of inst.drops.entries()) {
      if (now - drop.createdAt > DROP_TTL_MS) {
        inst.drops.delete(dropId);
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'drop_removed',
            mapId: inst.mapData.mapId,
            dropId,
          });
        }
      }
    }

    // Boss respawn timer
    if (inst.bossMonster && inst.bossMonster.state === 'dead') {
      inst.bossRespawnTimer -= dt;
      if (inst.bossRespawnTimer <= 0) {
        inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
        const b = inst.bossMonster;
        b.x = b.homeX;
        b.z = b.homeZ;
        b.y = b.biome === 'pharaoh_temple' ? b.homeY : groundHeightAt(b.x, b.z, b.biome);
        b.hp = b.maxHp;
        b.state = 'patrol';
        b.stateTimer = 0;
        b.targetPlayerId = null;
        b.attackCooldown = 0.6;
        b.knockX = 0;
        b.knockZ = 0;
        b.patrolTargetX = b.homeX;
        b.patrolTargetZ = b.homeZ;
        b.patrolPauseTimer = 0.9 + Math.random() * 1.2;
        b.patrolWalkTimer = 0;
        b.patrolBlockedTime = 0;
        if (playersInMap.length > 0) {
          broadcastToMap(inst.mapData.mapId, {
            type: 'monster_respawn',
            mapId: inst.mapData.mapId,
            monster: toNetworkMonster(b),
          });
        }
        emitSystemChat(`บอส ${b.stats.name} (Lv.${b.stats.level}) ปรากฏตัวใน "${inst.mapData.name}" แล้ว!`, inst.mapData.mapId);
      }
    } else if (inst.bossMonster) {
      inst.bossRespawnTimer = BOSS_RESPAWN_SEC;
    }

    // Only run active monster AI if at least one player is in this map (still track dead respawn timers)
    for (const m of inst.monsters) {
      if (m.attackCooldown > 0) {
        m.attackCooldown = Math.max(0, m.attackCooldown - dt);
      }

      if (Math.abs(m.knockX) > 0.05 || Math.abs(m.knockZ) > 0.05) {
        m.x += m.knockX * dt;
        m.z += m.knockZ * dt;
        const damp = Math.max(0, 1 - dt * 9);
        m.knockX *= damp;
        m.knockZ *= damp;
      }

      if (m.state === 'dead') {
        m.stateTimer += dt;
        if (!m.stats.isBoss && m.stateTimer >= m.respawnSec) {
          m.x = m.homeX;
          m.z = m.homeZ;
          m.y = m.biome === 'pharaoh_temple' ? m.homeY : groundHeightAt(m.x, m.z, m.biome);
          m.hp = m.maxHp;
          m.state = 'patrol';
          m.stateTimer = 0;
          m.targetPlayerId = null;
          m.attackCooldown = 0.5;
          m.knockX = 0;
          m.knockZ = 0;
          m.patrolTargetX = m.homeX;
          m.patrolTargetZ = m.homeZ;
          m.patrolPauseTimer = 0.8 + Math.random() * 1.3;
          m.patrolWalkTimer = 0;
          m.patrolBlockedTime = 0;
          if (playersInMap.length > 0) {
            broadcastToMap(inst.mapData.mapId, {
              type: 'monster_respawn',
              mapId: inst.mapData.mapId,
              monster: toNetworkMonster(m),
            });
          }
        }
        continue;
      }

      if (playersInMap.length === 0) continue;

      // Locate nearest living player in map outside warp portal safe zones (and on same floor for Pharaoh Temple)
      let nearestPlayer: NetworkPlayerState | null = null;
      let nearestDist = Infinity;
      for (const p of playersInMap) {
        if (p.isDead) continue;
        if (m.biome === 'pharaoh_temple' && Math.abs(p.y - m.y) > 5.8) continue;
        if (
          !(m.biome === 'pharaoh_temple' && p.y < -4.5) &&
          isPlayerInsidePortalZone(p.x, p.z, inst.mapData.portals)
        ) {
          continue;
        }
        const d = Math.hypot(p.x - m.x, p.z - m.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearestPlayer = p;
        }
      }

      const distFromHome = Math.hypot(m.x - m.homeX, m.z - m.homeZ);
      const windupDur = m.stats.isBoss ? (m.bossSlamMode ? 0.72 : 0.55) : 0.45;
      const attackDur = m.stats.isBoss ? 0.62 : 0.5;

      if (!nearestPlayer && (m.state === 'chase' || m.state === 'windup' || m.state === 'attack')) {
        m.state = 'patrol';
        m.stateTimer = 0;
        m.targetPlayerId = null;
        m.attackHitFired = true;
      }

      let moveSpeed = 0;
      let desiredYaw = m.yaw;

      if (m.state === 'hitstun') {
        m.stateTimer -= dt;
        if (m.stateTimer <= 0) {
          m.state =
            nearestPlayer && nearestDist < m.stats.aggroRange + 2 && distFromHome < m.stats.leashRange
              ? 'chase'
              : 'patrol';
        }
      } else if (m.state === 'windup') {
        m.stateTimer += dt;
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
        }
        if (m.stateTimer >= windupDur) {
          m.state = 'attack';
          m.stateTimer = 0;
          m.attackHitFired = false;
          m.attackCount++;
        }
      } else if (m.state === 'attack') {
        m.stateTimer += dt;
        const isRanged = m.stats.combatStyle === 'ranged';
        if (nearestPlayer) {
          desiredYaw = Math.atan2(nearestPlayer.x - m.x, nearestPlayer.z - m.z);
          m.targetPlayerId = nearestPlayer.id;
          if (!isRanged && m.stateTimer < 0.24 && nearestDist > m.stats.bodyRadius + 0.85) {
            moveSpeed = m.stats.isBoss ? 4.4 : 3.0;
          }
          if (m.stateTimer >= 0.2 && !m.attackHitFired) {
            m.attackHitFired = true;
            const reach = m.bossSlamMode ? m.stats.hitReach + 1.3 : m.stats.hitReach;
            if (nearestDist <= reach) {
              broadcastToMap(inst.mapData.mapId, {
                type: 'monster_attack',
                mapId: inst.mapData.mapId,
                monsterId: m.id,
                targetPlayerId: nearestPlayer.id,
                x: m.x,
                y: m.y,
                z: m.z,
                atk: m.stats.atk,
                level: m.stats.level,
                attackMult: m.bossSlamMode ? 1.45 : 1.0,
                isBossSlam: m.bossSlamMode,
                isRanged,
                vfxColorHex: m.stats.attackLightHex,
              });
            }
          }
        }
        if (m.stateTimer >= attackDur) {
          m.state = nearestPlayer && distFromHome < m.stats.leashRange ? 'chase' : 'patrol';
          m.stateTimer = 0;
          m.attackCooldown = m.stats.isBoss ? 1.25 : 1.05;
        }
      } else if (nearestPlayer && nearestDist < m.stats.aggroRange && distFromHome < m.stats.leashRange) {
        m.state = 'chase';
        m.targetPlayerId = nearestPlayer.id;
        let chaseDx = nearestPlayer.x - m.x;
        let chaseDz = nearestPlayer.z - m.z;
        if (m.biome === 'pharaoh_temple') {
          const playerOnDais = nearestPlayer.z < -28.0 && Math.abs(nearestPlayer.x) < 7.6;
          const monsterOnDais = m.z < -28.0 && Math.abs(m.x) < 7.6;
          const monsterAtDaisStairsX = Math.abs(m.x) <= 3.55;
          if (playerOnDais && !monsterOnDais && !monsterAtDaisStairsX) {
            const stairEntryX = Math.max(-2.7, Math.min(2.7, nearestPlayer.x));
            chaseDx = stairEntryX - m.x;
            chaseDz = -26.8 - m.z;
          } else if (!playerOnDais && monsterOnDais && !monsterAtDaisStairsX && nearestPlayer.z > -26.8) {
            const stairExitX = Math.max(-2.7, Math.min(2.7, nearestPlayer.x));
            chaseDx = stairExitX - m.x;
            chaseDz = -27.2 - m.z;
          }
        }
        desiredYaw = computeServerAvoidanceYaw(
          m,
          Math.atan2(chaseDx, chaseDz),
          mapColliders,
          m.stats.bodyRadius + 1.65,
        );
        const isRanged = m.stats.combatStyle === 'ranged';
        const stopChaseDist = isRanged
          ? m.stats.attackRange * 0.85
          : m.stats.isBoss
            ? 3.1
            : 1.75;
        if (m.holdingRange && nearestDist > stopChaseDist + 0.45) {
          m.holdingRange = false;
        } else if (!m.holdingRange && nearestDist <= stopChaseDist) {
          m.holdingRange = true;
        }
        if (nearestDist <= m.stats.attackRange && m.attackCooldown <= 0) {
          m.state = 'windup';
          m.stateTimer = 0;
          m.holdingRange = true;
          m.bossSlamMode = m.stats.isBoss && m.attackCount % 3 === 2;
        } else if (!m.holdingRange) {
          moveSpeed = m.stats.moveSpeed;
        }
      } else {
        m.state = 'patrol';
        m.holdingRange = false;
        m.targetPlayerId = null;
        if (m.patrolPauseTimer > 0) {
          m.patrolPauseTimer = Math.max(0, m.patrolPauseTimer - dt);
          desiredYaw = m.patrolAngle;
          moveSpeed = 0;
        } else {
          if (m.patrolWalkTimer <= 0) {
            pickServerPatrolTarget(m, inst.mapData.portals, mapColliders);
          }
          m.patrolWalkTimer -= dt;
          const wx = m.patrolTargetX - m.x;
          const wz = m.patrolTargetZ - m.z;
          const wpDist = Math.hypot(wx, wz);
          if (wpDist < 0.58 || m.patrolWalkTimer <= 0) {
            m.patrolPauseTimer = 1.6 + Math.random() * 2.2;
            m.patrolWalkTimer = 0;
            m.patrolAngle = m.yaw + (Math.random() - 0.5) * 0.55;
            desiredYaw = m.patrolAngle;
            moveSpeed = 0;
          } else {
            desiredYaw = computeServerAvoidanceYaw(
              m,
              Math.atan2(wx, wz),
              mapColliders,
              m.stats.bodyRadius + 1.45,
            );
            const yawErr = Math.abs(shortestAngleDiff(m.yaw, desiredYaw));
            const alignScale = Math.min(1, Math.max(0.18, Math.cos(yawErr * 0.85)));
            moveSpeed = (m.stats.isBoss ? 1.55 : 1.32) * alignScale;
          }
        }
      }

      const prevX = m.x;
      const prevZ = m.z;
      const yawRate = m.state === 'patrol' ? 4.2 : 8.5;
      m.yaw += shortestAngleDiff(m.yaw, desiredYaw) * Math.min(1, dt * yawRate);
      if (moveSpeed > 0.05) {
        m.x += Math.sin(m.yaw) * moveSpeed * dt;
        m.z += Math.cos(m.yaw) * moveSpeed * dt;
      }

      let patrolDeflected = resolveServerColliders(m, mapColliders, 3);

      // Soft separation with living players (kept inside stopChaseDist to prevent back-and-forth bouncing)
      for (const p of playersInMap) {
        if (p.isDead) continue;
        if (m.biome === 'pharaoh_temple' && Math.abs(p.y - m.y) > 4.5) continue;
        const pdx = m.x - p.x;
        const pdz = m.z - p.z;
        const pDist = Math.hypot(pdx, pdz);
        const minDist = m.stats.bodyRadius + 0.52;
        if (pDist < minDist && pDist > 0.001) {
          const push = minDist - pDist;
          m.x += (pdx / pDist) * push * 0.3;
          m.z += (pdz / pDist) * push * 0.3;
        }
      }

      // Gentle separation between patrolling monsters on the same floor so they don't overlap
      if (m.state === 'patrol') {
        for (const other of inst.monsters) {
          if (other === m || other.state === 'dead') continue;
          if (m.biome === 'pharaoh_temple' && Math.abs(other.y - m.y) > 4.5) continue;
          const odx = m.x - other.x;
          const odz = m.z - other.z;
          const oDist = Math.hypot(odx, odz);
          const minSep = (m.stats.bodyRadius + other.stats.bodyRadius) * 1.1;
          if (oDist < minSep && oDist > 0.001) {
            const push = (minSep - oDist) * 0.35;
            m.x += (odx / oDist) * push;
            m.z += (odz / oDist) * push;
          }
        }
      }

      // Keep monsters safely outside every warp portal perimeter
      for (const portal of inst.mapData.portals) {
        const kx = m.x - portal.x;
        const kz = m.z - portal.z;
        const kDist = Math.hypot(kx, kz);
        const minPortalDist = MONSTER_PORTAL_KEEP_OUT_RADIUS + m.stats.bodyRadius;
        if (kDist < minPortalDist) {
          if (kDist > 0.001) {
            m.x = portal.x + (kx / kDist) * minPortalDist;
            m.z = portal.z + (kz / kDist) * minPortalDist;
          } else {
            m.x = m.homeX;
            m.z = m.homeZ;
          }
          patrolDeflected = true;
        }
      }

      if (m.biome === 'pharaoh_temple') {
        if (m.x < -23.8) {
          m.x = -23.8;
          patrolDeflected = true;
        } else if (m.x > 23.8) {
          m.x = 23.8;
          patrolDeflected = true;
        }
        const minZ = -37.2;
        if (m.z < minZ) {
          m.z = minZ;
          patrolDeflected = true;
        } else if (m.z > 38.4) {
          m.z = 38.4;
          patrolDeflected = true;
        }
        if (m.y < m.homeY + 0.24 && m.z <= -28.05 && m.z >= -29.8 && Math.abs(m.x) > 3.75 && Math.abs(m.x) < 7.75) {
          m.z = -28.0;
          patrolDeflected = true;
        }
        if (resolveServerColliders(m, mapColliders, 2)) {
          patrolDeflected = true;
        }
        m.y = computeServerPharaohY(m);
      } else {
        const rDist = Math.hypot(m.x, m.z);
        const maxR = Math.max(18, m.playableRadius - 3.5);
        if (rDist > maxR) {
          const s = maxR / rDist;
          m.x *= s;
          m.z *= s;
          patrolDeflected = true;
        }
        if (resolveServerColliders(m, mapColliders, 2)) {
          patrolDeflected = true;
        }
        m.y = groundHeightAt(m.x, m.z, m.biome);
      }

      if (m.state === 'patrol') {
        const moved = Math.hypot(m.x - prevX, m.z - prevZ);
        if (moveSpeed > 0.35 && moved < moveSpeed * dt * 0.25) {
          m.patrolBlockedTime += dt;
        } else {
          m.patrolBlockedTime = Math.max(0, m.patrolBlockedTime - dt * 2.5);
        }
        if (patrolDeflected || m.patrolBlockedTime > 0.4) {
          m.patrolBlockedTime = 0;
          m.patrolPauseTimer = 0.75 + Math.random() * 0.65;
          pickServerPatrolTarget(m, inst.mapData.portals, mapColliders, m.yaw);
        }
      } else {
        m.patrolBlockedTime = 0;
      }
    }

    if (playersInMap.length > 0) {
      broadcastToMap(inst.mapData.mapId, {
        type: 'world_tick',
        mapId: inst.mapData.mapId,
        serverTime: now,
        onlineTotal,
        players: playersInMap,
        onlinePlayers,
        monsters: inst.monsters.map(toNetworkMonster),
        bossNextSpawnSec: Math.max(0, Math.ceil(inst.bossRespawnTimer)),
      });
    }
  }
}

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    const onlinePlayers = Array.from(clients.values()).filter((c) => Boolean(c.player)).length;
    res.json({ ok: true, onlinePlayers, maps: mapInstances.size });
  });

  app.get('/api/guilds/check', (req, res) => {
    const rawName = typeof req.query.name === 'string' ? req.query.name : '';
    const collapsed = rawName.replace(/\s+/g, ' ').trim();
    if (collapsed.length < 2) {
      res.json({ available: false, reason: 'ชื่อกิลด์ต้องมีอย่างน้อย 2 ตัวอักษร' });
      return;
    }
    if (collapsed.length > 24) {
      res.json({ available: false, reason: 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร' });
      return;
    }
    const cleanName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
    if (!cleanName || cleanName !== collapsed) {
      res.json({ available: false, reason: 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น' });
      return;
    }
    if (isGuildNameInUseOnServer(cleanName)) {
      res.json({
        available: false,
        reason: `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
      });
      return;
    }
    res.json({ available: true, cleanName });
  });

  app.use('/models', (req, res, next) => {
    if (req.path.endsWith('.glb')) {
      res.setHeader('Content-Type', 'model/gltf-binary');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    }
    next();
  });

  const publicDir = path.resolve(__dirname, 'public');
  const distDir = path.resolve(__dirname, 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distDir);

  if (isProd) {
    app.use(
      express.static(distDir, {
        maxAge: '7d',
        setHeaders(res, filePath) {
          if (filePath.endsWith('.glb') || filePath.endsWith('.webp') || filePath.endsWith('.jpg')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    if (fs.existsSync(publicDir)) {
      app.use(
        express.static(publicDir, {
          maxAge: '7d',
          fallthrough: true,
          setHeaders(res, filePath) {
            if (filePath.endsWith('.glb')) {
              res.setHeader('Content-Type', 'model/gltf-binary');
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            } else if (filePath.endsWith('.webp') || filePath.endsWith('.jpg')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        }),
      );
    }
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const server = http.createServer(app);
  // Keep HTTP sockets open past upstream Cloud Run/GCP LB idle timeouts to avoid mid-stream resets
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
  server.requestTimeout = 300_000;
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    const connId = `p_${Date.now().toString(36)}_${nextPlayerSeq++}`;
    const conn: ClientConn = {
      id: connId,
      ws,
      player: null,
      lastChatAt: 0,
      lastSeenAt: Date.now(),
      isAlive: true,
    };
    clients.set(connId, conn);

    ws.on('pong', () => {
      conn.isAlive = true;
      conn.lastSeenAt = Date.now();
    });

    ws.on('message', (rawBuf) => {
      conn.isAlive = true;
      conn.lastSeenAt = Date.now();
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(rawBuf.toString()) as ClientToServerMessage;
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'ping') {
        sendToClient(ws, { type: 'pong', t: msg.t, serverTime: Date.now() });
        return;
      }

      if (msg.type === 'join_world') {
        const identity = extractClientIdentity(msg.player ?? {});
        if (identity.accountUid) conn.accountUid = identity.accountUid;
        if (identity.slotId) conn.slotId = identity.slotId;

        // Clean up any stale lingering socket for the same account+slot so it cannot remain stuck in a party
        if (conn.accountUid) {
          for (const [otherId, other] of clients.entries()) {
            if (otherId === conn.id) continue;
            if (
              other.accountUid === conn.accountUid &&
              (!conn.slotId || !other.slotId || other.slotId === conn.slotId)
            ) {
              const otherPrevPlayer = other.player;
              if (other.tradeId) {
                cancelActiveTradeForClient(
                  other,
                  'disconnected',
                  'คู่ค้าเข้าสู่ระบบซ้อน ระบบยกเลิกการเทรดอัตโนมัติแล้ว',
                );
              }
              if (other.pvpMatchId) {
                const match = pvpMatches.get(other.pvpMatchId);
                if (match) {
                  const winnerId = match.playerA === other.id ? match.playerB : match.playerA;
                  endPvpMatch(match.id, winnerId, 'disconnect');
                }
              }
              if (other.partyId) {
                removePlayerFromParty(other, 'disconnect');
              }
              if (other.guildId) {
                const gId = other.guildId;
                other.guildId = undefined;
                clients.delete(otherId);
                syncGuildToMembers(gId);
              } else {
                clients.delete(otherId);
              }
              if (otherPrevPlayer) {
                broadcastToMap(otherPrevPlayer.mapId, { type: 'player_left', playerId: otherId });
              }
              try {
                other.ws.terminate();
              } catch {
                // ignore socket teardown error
              }
            }
          }
        }

        const cleanPlayer = sanitizePlayerState(connId, msg.player ?? {});
        const firstJoin = !conn.player;
        conn.player = cleanPlayer;
        if (cleanPlayer.guildId && guilds.has(cleanPlayer.guildId)) {
          const existingGuild = guilds.get(cleanPlayer.guildId)!;
          const matchedMember = existingGuild.members.find(
            (m) =>
              (conn.accountUid &&
                m.uid === conn.accountUid &&
                (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
              m.name === cleanPlayer.name,
          );
          if (matchedMember) {
            matchedMember.id = conn.id;
            if (conn.accountUid) matchedMember.uid = conn.accountUid;
            if (conn.slotId) matchedMember.slotId = conn.slotId;
            conn.guildId = existingGuild.id;
            conn.player.guildId = existingGuild.id;
            conn.player.guildName = existingGuild.name;
            conn.player.guildRole = matchedMember.role;
          }
        }
        sendWorldInit(conn, cleanPlayer.mapId);
        if (conn.guildId) {
          syncGuildToMembers(conn.guildId);
        }
        if (firstJoin) {
          emitSystemChat(
            `อัศวิน ${cleanPlayer.name} (Lv.${cleanPlayer.level}) เข้าสู่โลกแห่งเอเธอร์แล้ว`,
            cleanPlayer.mapId,
          );
        }
        return;
      }

      if (!conn.player) return;

      if (msg.type === 'switch_map') {
        if (conn.tradeId) {
          cancelActiveTradeForClient(conn, 'map_changed', 'มีการเปลี่ยนแผนที่ ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        const prevMapId = conn.player.mapId;
        const nextMapId = WORLD_MAPS_REGISTRY[msg.mapId] ? msg.mapId : ACTIVE_MAP_ID;
        if (prevMapId !== nextMapId) {
          broadcastToMap(prevMapId, { type: 'player_left', playerId: conn.id }, conn.id);
        }
        conn.player.mapId = nextMapId;
        conn.player.x = clampFinite(msg.x, 0, -400, 400);
        conn.player.y = clampFinite(msg.y, 0, -40, 200);
        conn.player.z = clampFinite(msg.z, 12, -400, 400);
        conn.player.yaw = clampFinite(msg.yaw, Math.PI, -Math.PI * 4, Math.PI * 4);
        sendWorldInit(conn, nextMapId);
        if (conn.partyId && parties.has(conn.partyId)) {
          syncPartyToMembers(conn.partyId);
        }
        return;
      }

      if (msg.type === 'player_state') {
        const identity = extractClientIdentity(msg.player ?? {});
        if (identity.accountUid) conn.accountUid = identity.accountUid;
        if (identity.slotId) conn.slotId = identity.slotId;
        const nextPlayer = sanitizePlayerState(conn.id, msg.player ?? {}, conn.player.mapId);
        nextPlayer.partyId = conn.partyId;
        if (conn.guildId && guilds.has(conn.guildId)) {
          const g = guilds.get(conn.guildId)!;
          nextPlayer.guildId = g.id;
          nextPlayer.guildName = g.name;
          nextPlayer.guildRole =
            g.members.find((m) => m.id === conn.id)?.role ??
            (g.leaderId === conn.id ? 'leader' : 'member');
        }
        nextPlayer.inPvp = Boolean(conn.pvpMatchId);
        conn.player = nextPlayer;
        if (nextPlayer.isDead && conn.tradeId) {
          cancelActiveTradeForClient(conn, 'dead', 'ตัวละครเสียชีวิต ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        if (conn.partyId && parties.has(conn.partyId)) {
          syncPartyToMembers(conn.partyId);
        }
        return;
      }

      if (msg.type === 'trade_sync_inventory') {
        // Freeze server-held inventory snapshot while an active trade escrow is open
        if (conn.tradeId) return;
        conn.inventory = sanitizeInventorySyncPayload(msg.inventory);
        return;
      }

      if (msg.type === 'trade_request') {
        const target = clients.get(msg.targetId);
        const eligible = checkTradeEligibility(conn, target);
        if (!eligible.ok) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: eligible.reason });
          return;
        }
        for (const existingInv of pendingInvites.values()) {
          if (existingInv.kind === 'trade' && existingInv.fromId === conn.id) {
            if (Date.now() - existingInv.createdAt < 30_000) {
              sendToClient(conn.ws, {
                type: 'social_notice',
                ok: false,
                text: 'คุณได้ส่งคำขอแลกเปลี่ยนไปแล้ว กรุณารอการตอบรับ',
              });
              return;
            }
            pendingInvites.delete(existingInv.id);
          }
        }
        const invite: PendingInvite = {
          id: `tinv_${Date.now()}_${nextSocialSeq++}`,
          kind: 'trade',
          fromId: conn.id,
          fromName: conn.player.name,
          fromLevel: conn.player.level,
          createdAt: Date.now(),
        };
        pendingInvites.set(invite.id, invite);
        sendToClient(eligible.cb.ws, { type: 'trade_request_received', invite });
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: true,
          text: `ส่งคำขอแลกเปลี่ยนไอเทมไปยัง ${eligible.cb.player!.name} แล้ว`,
        });
        return;
      }

      if (msg.type === 'trade_request_response') {
        const inv = pendingInvites.get(msg.inviteId);
        if (!inv || inv.kind !== 'trade' || inv.fromId !== msg.fromId) return;
        pendingInvites.delete(msg.inviteId);
        const requester = clients.get(msg.fromId);
        if (!msg.accept) {
          if (requester) {
            sendToClient(requester.ws, {
              type: 'social_notice',
              ok: false,
              text: `${conn.player.name} ปฏิเสธคำขอแลกเปลี่ยน`,
            });
          }
          return;
        }
        const eligible = checkTradeEligibility(requester, conn);
        if (!eligible.ok) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: eligible.reason });
          if (requester) {
            sendToClient(requester.ws, { type: 'social_notice', ok: false, text: eligible.reason });
          }
          return;
        }
        const sessionId = `tsess_${Date.now()}_${nextTradeSeq++}`;
        const session: ServerTradeSession = {
          id: sessionId,
          partyA: eligible.ca.id,
          partyB: eligible.cb.id,
          offerA: createEmptyTradeOfferPayload(),
          offerB: createEmptyTradeOfferPayload(),
          confirmedA: false,
          confirmedB: false,
          version: 1,
          executing: false,
          createdAt: Date.now(),
        };
        activeTrades.set(sessionId, session);
        eligible.ca.tradeId = sessionId;
        eligible.cb.tradeId = sessionId;
        syncTradeSession(session);
        return;
      }

      if (msg.type === 'trade_update_offer') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        const session = activeTrades.get(msg.tradeSessionId);
        if (!session || session.executing) return;
        const isA = session.partyA === conn.id;
        const isB = session.partyB === conn.id;
        if (!isA && !isB) return;
        const partner = clients.get(isA ? session.partyB : session.partyA);
        if (!conn.inventory || !partner?.inventory || !partner.player) {
          cancelActiveTradeForClient(conn, 'disconnected', 'คู่ค้าขาดการเชื่อมต่อ ระบบยกเลิกการเทรดแล้ว');
          return;
        }
        const check = validateTradeOfferAgainstInventories(conn.inventory, partner.inventory, msg.offer);
        if (!check.ok) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: check.reason });
          syncTradeSession(session);
          return;
        }
        if (isA) {
          session.offerA = check.offer;
        } else {
          session.offerB = check.offer;
        }
        // Anti-scam: any offer modification resets BOTH confirmations & bumps version
        session.confirmedA = false;
        session.confirmedB = false;
        session.version += 1;
        syncTradeSession(session);
        return;
      }

      if (msg.type === 'trade_confirm') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        const session = activeTrades.get(msg.tradeSessionId);
        if (!session || session.executing) return;
        const isA = session.partyA === conn.id;
        const isB = session.partyB === conn.id;
        if (!isA && !isB) return;
        if (msg.version !== session.version) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'รายการแลกเปลี่ยนมีการเปลี่ยนแปลง กรุณาตรวจสอบและกดยืนยันใหม่อีกครั้ง',
          });
          syncTradeSession(session);
          return;
        }
        if (isA) {
          session.confirmedA = Boolean(msg.confirm);
        } else {
          session.confirmedB = Boolean(msg.confirm);
        }
        syncTradeSession(session);
        if (session.confirmedA && session.confirmedB) {
          executeAtomicTrade(session);
        }
        return;
      }

      if (msg.type === 'trade_cancel') {
        if (!conn.tradeId || conn.tradeId !== msg.tradeSessionId) return;
        cancelActiveTradeForClient(
          conn,
          'cancelled',
          `${conn.player.name} ยกเลิกการแลกเปลี่ยนแล้ว`,
        );
        return;
      }

      if (msg.type === 'party_invite') {
        const target = clients.get(msg.targetId);
        if (!target || !target.player || target.id === conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' });
          return;
        }
        if (target.partyId) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} อยู่ในปาร์ตี้อื่นแล้ว` });
          return;
        }
        const invite: PendingInvite = {
          id: `pinv_${Date.now()}_${nextSocialSeq++}`,
          kind: 'party',
          fromId: conn.id,
          fromName: conn.player.name,
          fromLevel: conn.player.level,
          createdAt: Date.now(),
        };
        pendingInvites.set(invite.id, invite);
        sendToClient(target.ws, { type: 'party_invite_received', invite });
        sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำเชิญปาร์ตี้ไปยัง ${target.player.name} แล้ว` });
        return;
      }

      if (msg.type === 'party_invite_response') {
        const inv = pendingInvites.get(msg.inviteId);
        if (!inv || inv.kind !== 'party') return;
        pendingInvites.delete(msg.inviteId);
        const inviter = clients.get(msg.fromId);
        if (!msg.accept) {
          if (inviter) {
            sendToClient(inviter.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำเชิญเข้าปาร์ตี้` });
          }
          return;
        }
        if (!inviter || !inviter.player) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'หัวหน้าปาร์ตี้ออฟไลน์แล้ว' });
          return;
        }
        if (conn.partyId) removePlayerFromParty(conn, 'leave');
        let party = inviter.partyId ? parties.get(inviter.partyId) : undefined;
        if (!party) {
          const partyId = `party_${Date.now()}_${nextSocialSeq++}`;
          party = { id: partyId, leaderId: inviter.id, memberIds: [inviter.id] };
          parties.set(partyId, party);
          inviter.partyId = partyId;
          if (inviter.player) inviter.player.partyId = partyId;
        }
        if (!party.memberIds.includes(conn.id)) {
          party.memberIds.push(conn.id);
        }
        conn.partyId = party.id;
        conn.player.partyId = party.id;
        syncPartyToMembers(party.id);
        emitSystemChat(`[ปาร์ตี้] ${conn.player.name} เข้าร่วมปาร์ตี้กับ ${inviter.player.name} แล้ว!`);
        return;
      }

      if (msg.type === 'party_leave') {
        removePlayerFromParty(conn, 'leave');
        return;
      }

      if (msg.type === 'party_kick') {
        const party = conn.partyId ? parties.get(conn.partyId) : undefined;
        if (!party || party.leaderId !== conn.id) return;
        const target = clients.get(msg.targetId);
        if (target && target.partyId === party.id && target.id !== conn.id) {
          removePlayerFromParty(target, 'kick');
        }
        return;
      }

      if (msg.type === 'party_disband') {
        const party = conn.partyId ? parties.get(conn.partyId) : undefined;
        if (!party || party.leaderId !== conn.id) return;
        for (const mid of [...party.memberIds]) {
          const mc = clients.get(mid);
          if (mc) {
            mc.partyId = undefined;
            if (mc.player) mc.player.partyId = undefined;
            sendToClient(mc.ws, { type: 'party_sync', party: null });
          }
        }
        parties.delete(party.id);
        emitSystemChat(`[ปาร์ตี้] หัวหน้าปาร์ตี้ ${conn.player.name} ยุบปาร์ตี้แล้ว`);
        return;
      }

      if (msg.type === 'guild_create') {
        const collapsed = (typeof msg.guildName === 'string' ? msg.guildName : '').replace(/\s+/g, ' ').trim();
        const cleanGuildName = sanitizeSafeCharacterName(collapsed, '', 24, { allowGm: false });
        if (!collapsed || collapsed.length < 2) {
          const reason = 'ชื่อกิลด์ต้องมีอย่างน้อย 2 ตัวอักษร';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed, message: reason });
          return;
        }
        if (collapsed.length > 24) {
          const reason = 'ชื่อกิลด์ต้องไม่เกิน 24 ตัวอักษร';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed.slice(0, 24), message: reason });
          return;
        }
        if (!cleanGuildName || cleanGuildName !== collapsed) {
          const reason = 'ชื่อกิลด์มีคำต้องห้ามหรือคำไม่เหมาะสม กรุณาตั้งชื่ออื่น';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: collapsed, message: reason });
          return;
        }
        if (conn.guildId && guilds.has(conn.guildId)) {
          const reason = 'คุณสังกัดกิลด์อยู่แล้ว';
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: cleanGuildName, message: reason });
          return;
        }
        if (isGuildNameInUseOnServer(cleanGuildName)) {
          const reason = `ชื่อกิลด์ "${cleanGuildName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`;
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: reason });
          sendToClient(conn.ws, { type: 'guild_create_result', ok: false, guildName: cleanGuildName, message: reason });
          return;
        }
        const requestedId =
          typeof msg.guildId === 'string' && /^[-a-zA-Z0-9_]{4,128}$/.test(msg.guildId) && !guilds.has(msg.guildId)
            ? msg.guildId
            : '';
        const guildId = requestedId || `guild_${Date.now()}_${nextSocialSeq++}`;
        const guild: GuildState = {
          id: guildId,
          name: cleanGuildName,
          leaderId: conn.id,
          ...(conn.accountUid ? { leaderUid: conn.accountUid } : {}),
          leaderName: conn.player.name,
          createdAt: Date.now(),
          level: 1,
          points: 0,
          totalPoints: 0,
          pendingInviteUids: [],
          members: [
            {
              id: conn.id,
              ...(conn.accountUid ? { uid: conn.accountUid } : {}),
              ...(conn.slotId ? { slotId: conn.slotId } : {}),
              name: conn.player.name,
              level: conn.player.level,
              characterClass: conn.player.characterClass,
              role: 'leader',
              online: true,
              contributedPoints: 0,
            },
          ],
        };
        guilds.set(guildId, guild);
        conn.guildId = guildId;
        conn.player.guildId = guildId;
        conn.player.guildName = guild.name;
        conn.player.guildRole = 'leader';
        syncGuildToMembers(guildId);
        sendToClient(conn.ws, {
          type: 'guild_create_result',
          ok: true,
          guildName: guild.name,
          guild,
          message: `ก่อตั้งกิลด์ "${guild.name}" สำเร็จ!`,
        });
        emitSystemChat(`[กิลด์] อัศวิน ${conn.player.name} ก่อตั้งกิลด์ "${guild.name}" สำเร็จ! (หัวหน้ากิล)`);
        return;
      }

      if (msg.type === 'guild_sync_self') {
        if (!msg.guild) return;
        const cleanGuildName = sanitizeSafeCharacterName(msg.guild.name, '', 24, { allowGm: false });
        if (!cleanGuildName) return;
        let existing = guilds.get(msg.guild.id) || findGuildByNormalizedName(cleanGuildName);
        if (!existing) {
          const isSelfLeader =
            (Boolean(conn.accountUid) && msg.guild.leaderUid === conn.accountUid) ||
            msg.guild.leaderId === 'local' ||
            msg.guild.leaderId === conn.id ||
            msg.guild.leaderName === conn.player.name;
          const sanitizedMembers = (Array.isArray(msg.guild.members) ? msg.guild.members : [])
            .slice(0, MAX_GUILD_MEMBERS)
            .map((m) => {
              const isSelf =
                (Boolean(conn.accountUid) &&
                  m.uid === conn.accountUid &&
                  (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
                m.id === 'local' ||
                m.id === conn.id ||
                m.name === conn.player!.name;
              const safeRole: GuildRole =
                m.role === 'leader' || m.role === 'vice_leader' ? m.role : 'member';
              return {
                ...m,
                id: isSelf ? conn.id : m.id,
                ...(isSelf && conn.accountUid ? { uid: conn.accountUid } : m.uid ? { uid: m.uid } : {}),
                ...(isSelf && conn.slotId ? { slotId: conn.slotId } : m.slotId ? { slotId: m.slotId } : {}),
                role: isSelf && isSelfLeader ? ('leader' as GuildRole) : safeRole,
                contributedPoints: Math.max(0, Math.floor(m.contributedPoints ?? 0)),
              };
            });
          const initPts = Math.max(0, Math.floor(msg.guild.points ?? 0));
          const resolvedLeaderUid =
            (typeof msg.guild.leaderUid === 'string' && msg.guild.leaderUid) ||
            sanitizedMembers.find((m) => m.role === 'leader')?.uid ||
            (isSelfLeader ? conn.accountUid : undefined);
          const pendingInviteUids = Array.isArray(msg.guild.pendingInviteUids)
            ? Array.from(
                new Set(
                  msg.guild.pendingInviteUids.filter(
                    (u) => typeof u === 'string' && /^[-a-zA-Z0-9_]{1,128}$/.test(u),
                  ),
                ),
              ).slice(0, MAX_GUILD_MEMBERS)
            : [];
          existing = {
            id: msg.guild.id || `guild_${Date.now()}_${nextSocialSeq++}`,
            name: cleanGuildName,
            leaderId: isSelfLeader ? conn.id : msg.guild.leaderId,
            ...(resolvedLeaderUid ? { leaderUid: resolvedLeaderUid } : {}),
            leaderName: msg.guild.leaderName || conn.player.name,
            createdAt: msg.guild.createdAt || Date.now(),
            level: clampGuildLevel(msg.guild.level),
            points: initPts,
            totalPoints: Math.max(initPts, Math.floor(msg.guild.totalPoints ?? initPts)),
            pendingInviteUids,
            members: sanitizedMembers,
          };
          if (
            !existing.members.some(
              (m) =>
                m.id === conn.id ||
                (conn.accountUid && m.uid === conn.accountUid && (!conn.slotId || !m.slotId || m.slotId === conn.slotId)),
            ) &&
            existing.members.length < MAX_GUILD_MEMBERS
          ) {
            existing.members.push({
              id: conn.id,
              ...(conn.accountUid ? { uid: conn.accountUid } : {}),
              ...(conn.slotId ? { slotId: conn.slotId } : {}),
              name: conn.player.name,
              level: conn.player.level,
              characterClass: conn.player.characterClass,
              role: existing.leaderId === conn.id ? 'leader' : 'member',
              online: true,
              contributedPoints: 0,
            });
          }
          guilds.set(existing.id, existing);
          conn.guildId = existing.id;
          syncGuildToMembers(existing.id);
          return;
        }

        const matched = existing.members.find(
          (m) =>
            (conn.accountUid &&
              m.uid === conn.accountUid &&
              (!conn.slotId || !m.slotId || m.slotId === conn.slotId)) ||
            m.id === conn.id ||
            m.name === conn.player!.name,
        );
        if (!matched) {
          conn.guildId = undefined;
          conn.player.guildId = undefined;
          conn.player.guildName = undefined;
          conn.player.guildRole = undefined;
          sendToClient(conn.ws, { type: 'guild_sync', guild: null });
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `คุณไม่ได้เป็นสมาชิกของกิลด์ "${existing.name}" แล้ว`,
          });
          return;
        }
        matched.id = conn.id;
        if (conn.accountUid) matched.uid = conn.accountUid;
        if (conn.slotId) matched.slotId = conn.slotId;
        if (
          matched.role === 'leader' ||
          (conn.accountUid && existing.leaderUid === conn.accountUid) ||
          existing.leaderName === conn.player.name
        ) {
          existing.leaderId = conn.id;
          if (conn.accountUid) existing.leaderUid = conn.accountUid;
          matched.role = 'leader';
        }
        if (
          existing.members.length <= 1 &&
          (existing.level ?? 1) <= 1 &&
          (existing.points ?? 0) === 0
        ) {
          existing.level = clampGuildLevel(msg.guild.level);
          existing.points = Math.max(0, Math.floor(msg.guild.points ?? 0));
          existing.totalPoints = Math.max(
            existing.points,
            Math.floor(msg.guild.totalPoints ?? existing.points),
          );
        }
        conn.guildId = existing.id;
        syncGuildToMembers(existing.id);
        return;
      }

      if (msg.type === 'guild_invite') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        const actor = guild?.members.find((m) => m.id === conn.id);
        const canInvite = Boolean(
          guild &&
            (guild.leaderId === conn.id || actor?.role === 'leader' || actor?.role === 'vice_leader'),
        );
        if (!guild || !canInvite) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'เฉพาะหัวหน้ากิลหรือรองหัวหน้ากิลเท่านั้นที่เชิญสมาชิกเข้ากิลได้',
          });
          return;
        }
        if (guild.members.length >= MAX_GUILD_MEMBERS) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `กิลด์มีสมาชิกครบ ${MAX_GUILD_MEMBERS} คนแล้ว ไม่สามารถรับสมาชิกเพิ่มได้`,
          });
          return;
        }
        const target = clients.get(msg.targetId);
        if (!target || !target.player || target.id === conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบผู้เล่นเป้าหมายออนไลน์' });
          return;
        }
        if ((target.guildId && guilds.has(target.guildId)) || Boolean(target.player.guildName)) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} มีกิลด์สังกัดอยู่แล้ว` });
          return;
        }
        if (target.accountUid) {
          const prevPending = guild.pendingInviteUids ?? [];
          if (!prevPending.includes(target.accountUid)) {
            guild.pendingInviteUids = [...prevPending, target.accountUid].slice(-MAX_GUILD_MEMBERS);
            syncGuildToMembers(guild.id);
          }
        }
        const invite: PendingInvite = {
          id: `ginv_${Date.now()}_${nextSocialSeq++}`,
          kind: 'guild',
          fromId: conn.id,
          fromName: conn.player.name,
          fromLevel: conn.player.level,
          guildId: guild.id,
          guildName: guild.name,
          createdAt: Date.now(),
        };
        pendingInvites.set(invite.id, invite);
        sendToClient(target.ws, { type: 'guild_invite_received', invite });
        sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำเชิญเข้ากิล "${guild.name}" ไปยัง ${target.player.name} แล้ว` });
        return;
      }

      if (msg.type === 'guild_invite_response') {
        const inv = pendingInvites.get(msg.inviteId);
        if (!inv || inv.kind !== 'guild') return;
        pendingInvites.delete(msg.inviteId);
        const inviter = clients.get(msg.fromId);
        const guild = guilds.get(msg.guildId);
        if (!msg.accept) {
          if (guild && conn.accountUid && guild.pendingInviteUids?.includes(conn.accountUid)) {
            guild.pendingInviteUids = guild.pendingInviteUids.filter((u) => u !== conn.accountUid);
            syncGuildToMembers(guild.id);
          }
          if (inviter) {
            sendToClient(inviter.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำเชิญเข้ากิล` });
          }
          return;
        }
        if (!guild) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'กิลด์นี้ถูกยุบไปแล้ว' });
          return;
        }
        if (
          !guild.members.some(
            (m) =>
              m.id === conn.id ||
              (conn.accountUid && m.uid === conn.accountUid && (!conn.slotId || !m.slotId || m.slotId === conn.slotId)),
          )
        ) {
          if (guild.members.length >= MAX_GUILD_MEMBERS) {
            sendToClient(conn.ws, {
              type: 'social_notice',
              ok: false,
              text: `กิลด์ "${guild.name}" มีสมาชิกเต็ม ${MAX_GUILD_MEMBERS} คนแล้ว`,
            });
            if (inviter) {
              sendToClient(inviter.ws, {
                type: 'social_notice',
                ok: false,
                text: `กิลด์ "${guild.name}" เต็ม ${MAX_GUILD_MEMBERS} คนแล้ว`,
              });
            }
            return;
          }
          guild.members.push({
            id: conn.id,
            ...(conn.accountUid ? { uid: conn.accountUid } : {}),
            ...(conn.slotId ? { slotId: conn.slotId } : {}),
            name: conn.player.name,
            level: conn.player.level,
            characterClass: conn.player.characterClass,
            role: 'member',
            online: true,
            contributedPoints: 0,
          });
        }
        if (conn.accountUid && guild.pendingInviteUids?.includes(conn.accountUid)) {
          guild.pendingInviteUids = guild.pendingInviteUids.filter((u) => u !== conn.accountUid);
        }
        conn.guildId = guild.id;
        conn.player.guildId = guild.id;
        conn.player.guildName = guild.name;
        conn.player.guildRole = 'member';
        syncGuildToMembers(guild.id);
        emitSystemChat(`[กิลด์] ${conn.player.name} เข้าร่วมกิลด์ "${guild.name}" แล้ว!`);
        return;
      }

      if (msg.type === 'guild_kick') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'เฉพาะหัวหน้ากิลเท่านั้นที่เตะสมาชิกได้' });
          return;
        }
        const targetMember = guild.members.find(
          (m) =>
            m.id !== conn.id &&
            m.role !== 'leader' &&
            (m.id === msg.targetId || (msg.targetName && m.name === msg.targetName)),
        );
        if (!targetMember) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบสมาชิกที่ต้องการเตะออกจากกิลด์' });
          return;
        }
        guild.members = guild.members.filter((m) => m.id !== targetMember.id);
        const tc = clients.get(targetMember.id);
        if (tc) {
          tc.guildId = undefined;
          if (tc.player) {
            tc.player.guildId = undefined;
            tc.player.guildName = undefined;
            tc.player.guildRole = undefined;
          }
          sendToClient(tc.ws, { type: 'guild_sync', guild: null });
          sendToClient(tc.ws, {
            type: 'social_notice',
            ok: false,
            text: `คุณถูกเตะออกจากกิลด์ "${guild.name}" โดยหัวหน้ากิล`,
          });
        }
        syncGuildToMembers(guild.id);
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: true,
          text: `เตะ ${targetMember.name} ออกจากกิลด์แล้ว`,
        });
        emitSystemChat(`[กิลด์] ${targetMember.name} ถูกเชิญออกจากกิลด์ "${guild.name}"`);
        return;
      }

      if (msg.type === 'guild_set_role') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'เฉพาะหัวหน้ากิลเท่านั้นที่แต่งตั้งตำแหน่งได้' });
          return;
        }
        if (msg.role !== 'vice_leader' && msg.role !== 'member') return;
        const targetMember = guild.members.find(
          (m) =>
            m.id !== conn.id &&
            m.role !== 'leader' &&
            (m.id === msg.targetId || (msg.targetName && m.name === msg.targetName)),
        );
        if (!targetMember) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบสมาชิกในกิลด์' });
          return;
        }
        targetMember.role = msg.role;
        const roleLabel = msg.role === 'vice_leader' ? 'รองหัวหน้ากิล' : 'สมาชิก';
        syncGuildToMembers(guild.id);
        sendToClient(conn.ws, {
          type: 'social_notice',
          ok: true,
          text: `ปรับตำแหน่ง ${targetMember.name} เป็น "${roleLabel}" แล้ว`,
        });
        emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} แต่งตั้ง ${targetMember.name} เป็น "${roleLabel}" แห่งกิลด์ "${guild.name}"`);
        return;
      }

      if (msg.type === 'guild_level_up') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        const actor = guild?.members.find((m) => m.id === conn.id);
        const canLevelUp = Boolean(
          guild &&
            (guild.leaderId === conn.id || actor?.role === 'leader' || actor?.role === 'vice_leader'),
        );
        if (!guild || !canLevelUp) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: 'เฉพาะหัวหน้ากิลหรือรองหัวหน้ากิลเท่านั้นที่อัพเลเวลกิลได้',
          });
          return;
        }
        const curLevel = clampGuildLevel(guild.level);
        if (curLevel >= MAX_GUILD_LEVEL) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `กิลด์ "${guild.name}" อยู่ที่เลเวลสูงสุด Lv.${MAX_GUILD_LEVEL} แล้ว`,
          });
          return;
        }
        const cost = getGuildUpgradeCost(curLevel);
        const pts = Math.max(0, Math.floor(guild.points ?? 0));
        if (pts < cost) {
          sendToClient(conn.ws, {
            type: 'social_notice',
            ok: false,
            text: `แต้มกิลด์ไม่เพียงพอ (มี ${pts.toLocaleString()} / ต้องการ ${cost.toLocaleString()} แต้ม)`,
          });
          return;
        }
        guild.points = pts - cost;
        guild.level = curLevel + 1;
        syncGuildToMembers(guild.id);
        const unlockNote =
          guild.level === GUILD_STATUS_UNLOCK_LEVEL
            ? ' ปลดล็อคค่าสเตตัสเสริมกิลด์ (Lv.10+) แล้ว!'
            : guild.level > GUILD_STATUS_UNLOCK_LEVEL
              ? ' อัพเกรดค่าสเตตัสเสริมกิลด์เพิ่มขึ้นแล้ว!'
              : '';
        emitSystemChat(`[กิลด์] กิลด์ "${guild.name}" อัพเลเวลเป็น Lv.${guild.level} สำเร็จ!${unlockNote}`);
        return;
      }

      if (msg.type === 'guild_leave') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        conn.guildId = undefined;
        conn.player.guildId = undefined;
        conn.player.guildName = undefined;
        conn.player.guildRole = undefined;
        sendToClient(conn.ws, { type: 'guild_sync', guild: null });
        if (!guild) return;
        if (guild.leaderId === conn.id) {
          for (const m of guild.members) {
            const mc = clients.get(m.id);
            if (mc) {
              mc.guildId = undefined;
              if (mc.player) {
                mc.player.guildId = undefined;
                mc.player.guildName = undefined;
                mc.player.guildRole = undefined;
              }
              sendToClient(mc.ws, { type: 'guild_sync', guild: null });
            }
          }
          guilds.delete(guild.id);
          emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} ยุบกิลด์ "${guild.name}" แล้ว`);
        } else {
          guild.members = guild.members.filter((m) => m.id !== conn.id);
          syncGuildToMembers(guild.id);
          emitSystemChat(`[กิลด์] ${conn.player.name} ออกจากกิลด์ "${guild.name}" แล้ว`);
        }
        return;
      }

      if (msg.type === 'guild_disband') {
        const guild = conn.guildId ? guilds.get(conn.guildId) : undefined;
        if (!guild || guild.leaderId !== conn.id) return;
        for (const m of guild.members) {
          const mc = clients.get(m.id);
          if (mc) {
            mc.guildId = undefined;
            if (mc.player) {
              mc.player.guildId = undefined;
              mc.player.guildName = undefined;
              mc.player.guildRole = undefined;
            }
            sendToClient(mc.ws, { type: 'guild_sync', guild: null });
          }
        }
        guilds.delete(guild.id);
        emitSystemChat(`[กิลด์] หัวหน้ากิล ${conn.player.name} ยุบกิลด์ "${guild.name}" แล้ว`);
        return;
      }

      if (msg.type === 'friend_chat_send') {
        const target = clients.get(msg.targetId);
        const text = censorChatMessage(typeof msg.text === 'string' ? msg.text.trim().slice(0, 200) : '');
        if (!text) return;
        if (!target || !target.player) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ผู้เล่นไม่ได้ออนไลน์อยู่ในขณะนี้' });
          return;
        }
        const now = Date.now();
        sendToClient(target.ws, {
          type: 'friend_chat_receive',
          message: {
            id: `dm_${now}_${nextChatSeq++}`,
            friendId: conn.id,
            senderId: conn.id,
            senderName: conn.player.name,
            text,
            createdAt: now,
            isSelf: false,
          },
        });
        return;
      }

      if (msg.type === 'pvp_challenge') {
        if (conn.pvpMatchId) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'คุณกำลังอยู่ในการประลอง PVP อยู่แล้ว' });
          return;
        }
        const target = clients.get(msg.targetId);
        if (!target || !target.player || target.id === conn.id) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่พบคู่ต่อสู้เป้าหมายออนไลน์' });
          return;
        }
        if (target.pvpMatchId) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: `${target.player.name} กำลังอยู่ในการต่อสู้ PVP อื่น` });
          return;
        }
        if (target.player.mapId !== conn.player.mapId) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ผู้เล่นเป้าหมายต้องอยู่ในแผนที่เดียวกันเพื่อท้า PVP' });
          return;
        }
        const invite: PendingInvite = {
          id: `pvp_${Date.now()}_${nextSocialSeq++}`,
          kind: 'pvp',
          fromId: conn.id,
          fromName: conn.player.name,
          fromLevel: conn.player.level,
          createdAt: Date.now(),
        };
        pendingInvites.set(invite.id, invite);
        sendToClient(target.ws, { type: 'pvp_challenge_received', invite });
        sendToClient(conn.ws, { type: 'social_notice', ok: true, text: `ส่งคำท้าประลอง PVP ไปยัง ${target.player.name} แล้ว!` });
        return;
      }

      if (msg.type === 'pvp_challenge_response') {
        const inv = pendingInvites.get(msg.inviteId);
        if (!inv || inv.kind !== 'pvp') return;
        pendingInvites.delete(msg.inviteId);
        const challenger = clients.get(msg.fromId);
        if (!msg.accept) {
          if (challenger) {
            sendToClient(challenger.ws, { type: 'social_notice', ok: false, text: `${conn.player.name} ปฏิเสธคำท้า PVP` });
          }
          return;
        }
        if (!challenger || !challenger.player || challenger.pvpMatchId || conn.pvpMatchId) {
          sendToClient(conn.ws, { type: 'social_notice', ok: false, text: 'ไม่สามารถเริ่ม PVP ได้ในขณะนี้' });
          return;
        }
        if (challenger.tradeId) {
          cancelActiveTradeForClient(challenger, 'pvp', 'มีการเริ่มประลอง PVP ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        if (conn.tradeId) {
          cancelActiveTradeForClient(conn, 'pvp', 'มีการเริ่มประลอง PVP ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        }
        const now = Date.now();
        const matchId = `pvpm_${now}_${nextSocialSeq++}`;
        const match: ServerPvpMatch = {
          id: matchId,
          playerA: challenger.id,
          playerB: conn.id,
          hpA: Math.max(1, challenger.player.maxHp),
          maxHpA: Math.max(1, challenger.player.maxHp),
          hpB: Math.max(1, conn.player.maxHp),
          maxHpB: Math.max(1, conn.player.maxHp),
          startedAt: now,
          combatStartsAt: now + 3_000,
          expiresAt: now + 183_000,
          lastPrepSec: 3,
          lastTickSec: 180,
        };
        pvpMatches.set(matchId, match);
        challenger.pvpMatchId = matchId;
        conn.pvpMatchId = matchId;
        challenger.player.inPvp = true;
        conn.player.inPvp = true;
        sendPvpSync(match);
        emitSystemChat(
          `⚔️ [PVP] ${conn.player.name} (Lv.${conn.player.level}) ตอบรับคำท้าจาก ${challenger.player.name} (Lv.${challenger.player.level}) แล้ว! นับถอยหลังเตรียมตัว 3 วินาที...`,
          conn.player.mapId,
        );
        return;
      }

      if (msg.type === 'pvp_hit') {
        const match = pvpMatches.get(msg.matchId);
        if (!match || conn.pvpMatchId !== match.id) return;
        if (Date.now() < match.combatStartsAt) return;
        const dmg = Math.max(1, Math.min(250000, Math.round(clampFinite(msg.damage, 1, 1, 250000))));
        const isCrit = Boolean(msg.isCrit);
        if (conn.id === match.playerA && msg.targetId === match.playerB) {
          match.hpB = Math.max(0, match.hpB - dmg);
          sendPvpSync(match, { damageTakenForId: match.playerB, damageTaken: dmg, isCrit, attackerId: conn.id });
          if (match.hpB <= 0) {
            endPvpMatch(match.id, match.playerA, 'ko');
          }
        } else if (conn.id === match.playerB && msg.targetId === match.playerA) {
          match.hpA = Math.max(0, match.hpA - dmg);
          sendPvpSync(match, { damageTakenForId: match.playerA, damageTaken: dmg, isCrit, attackerId: conn.id });
          if (match.hpA <= 0) {
            endPvpMatch(match.id, match.playerB, 'ko');
          }
        }
        return;
      }

      if (msg.type === 'pvp_forfeit') {
        const match = pvpMatches.get(msg.matchId);
        if (!match || conn.pvpMatchId !== match.id) return;
        const winnerId = match.playerA === conn.id ? match.playerB : match.playerA;
        endPvpMatch(match.id, winnerId, 'forfeit');
        return;
      }

      if (msg.type === 'player_action') {
        const action = typeof msg.action === 'string' ? msg.action.slice(0, 24) : '';
        if (!action) return;
        broadcastToMap(
          conn.player.mapId,
          {
            type: 'player_event',
            playerId: conn.id,
            action,
            comboStep: typeof msg.comboStep === 'number' && Number.isFinite(msg.comboStep) ? msg.comboStep : undefined,
            skillSlot: typeof msg.skillSlot === 'number' && Number.isFinite(msg.skillSlot) ? msg.skillSlot : undefined,
            skillId: typeof msg.skillId === 'string' ? msg.skillId.slice(0, 32) : undefined,
            aimYaw:
              typeof msg.aimYaw === 'number' && Number.isFinite(msg.aimYaw)
                ? clampFinite(msg.aimYaw, conn.player.yaw, -Math.PI * 4, Math.PI * 4)
                : undefined,
            targetX:
              typeof msg.targetX === 'number' && Number.isFinite(msg.targetX)
                ? clampFinite(msg.targetX, conn.player.x, -400, 400)
                : undefined,
            targetY:
              typeof msg.targetY === 'number' && Number.isFinite(msg.targetY)
                ? clampFinite(msg.targetY, conn.player.y, -40, 200)
                : undefined,
            targetZ:
              typeof msg.targetZ === 'number' && Number.isFinite(msg.targetZ)
                ? clampFinite(msg.targetZ, conn.player.z, -400, 400)
                : undefined,
            isSlideCombo: typeof msg.isSlideCombo === 'boolean' ? msg.isSlideCombo : undefined,
            toSeraphic: typeof msg.toSeraphic === 'boolean' ? msg.toSeraphic : undefined,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'crystal_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const idx = typeof msg.crystalIdx === 'number' ? Math.floor(msg.crystalIdx) : -1;
        if (idx < 0 || idx >= Math.max(24, inst.mapData.crystalCoords.length)) return;
        const dirX = clampFinite(msg.dirX, 0, -1, 1);
        const dirZ = clampFinite(msg.dirZ, 1, -1, 1);
        const tintHex =
          typeof msg.tintHex === 'number' && Number.isFinite(msg.tintHex)
            ? Math.max(0, Math.min(0xffffff, Math.floor(msg.tintHex)))
            : 0x7ef9ff;
        broadcastToMap(
          inst.mapData.mapId,
          {
            type: 'crystal_hit',
            mapId: inst.mapData.mapId,
            playerId: conn.id,
            crystalIdx: idx,
            dirX,
            dirZ,
            tintHex,
          },
          conn.id,
        );
        return;
      }

      if (msg.type === 'monster_hit') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const m = inst.monsters.find((mob) => mob.id === msg.monsterId);
        if (!m || m.state === 'dead') return;

        const dmg = Math.max(1, Math.min(250000, Math.round(clampFinite(msg.damage, 1, 1, 250000))));
        m.hp = Math.max(0, m.hp - dmg);
        m.knockX = 0;
        m.knockZ = 0;
        m.targetPlayerId = conn.id;

        const killed = m.hp <= 0;
        if (killed) {
          m.state = 'dead';
          m.stateTimer = 0;
          m.targetPlayerId = null;

          // Spawn authoritative shared world drops on kill!
          const goldAmount = m.stats.isBoss ? 110 + m.stats.level * 5 : 14 + m.stats.level * 2;
          spawnDropOnMap(inst, 'gold', goldAmount, m.x, m.z, { ownerHintId: conn.id });

          if (m.stats.isBoss) {
            spawnDropOnMap(inst, 'boss_core', 1, m.x, m.z, { ownerHintId: conn.id });
            spawnDropOnMap(inst, 'exp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            const bossQuestRoll = Math.random();
            const questKind =
              bossQuestRoll < 0.38 ? 'ancient_key' : bossQuestRoll < 0.72 ? 'magic_scroll' : 'mana_shard';
            spawnDropOnMap(inst, questKind, 1, m.x, m.z, { ownerHintId: conn.id });
          } else {
            spawnDropOnMap(inst, 'beast_trophy', 1, m.x, m.z, { ownerHintId: conn.id });
            if (Math.random() < 0.36) {
              spawnDropOnMap(inst, 'hp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            }
            if (Math.random() < 0.24) {
              spawnDropOnMap(inst, 'exp_potion', 1, m.x, m.z, { ownerHintId: conn.id });
            }
            const questRoll = Math.random();
            if (questRoll < 0.36) {
              const questKind =
                questRoll < 0.12 ? 'ancient_key' : questRoll < 0.24 ? 'magic_scroll' : 'mana_shard';
              spawnDropOnMap(inst, questKind, 1, m.x, m.z, { ownerHintId: conn.id });
            }
          }

          const stoneDrops = rollUpgradeStoneDrops(m.stats.isBoss);
          for (const stoneKind of stoneDrops) {
            spawnDropOnMap(inst, stoneKind, 1, m.x, m.z, { ownerHintId: conn.id });
            if (stoneKind === 'upgrade_stone_super') {
              emitSystemChat(
                `[ดรอปตำนาน!] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอป หินซุปเปอร์!`,
                inst.mapData.mapId,
              );
            } else if (stoneKind === 'upgrade_stone_high') {
              emitSystemChat(
                `[แรร์ดรอป] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอป หินสกัดระดับสูง!`,
                inst.mapData.mapId,
              );
            }
          }

          const pieceDrop = rollGearPieceDropForMonsterLevel(m.stats.level, m.stats.isBoss);
          if (pieceDrop) {
            spawnDropOnMap(inst, 'gear_piece', 1, m.x, m.z, {
              gearTier: pieceDrop.tier,
              gearPiece: pieceDrop.piece,
              upgradePlus: pieceDrop.upgradePlus,
              ownerHintId: conn.id,
            });
            const def = ARMOR_SET_DEFS[pieceDrop.tier];
            emitSystemChat(
              `[แรร์ดรอป] ${conn.player.name} พิชิต ${m.stats.name} Lv.${m.stats.level} ดรอปชิ้นส่วน ${def.shortName} +${pieceDrop.upgradePlus} (Lv.${def.requiredLevel}+) ลงบนพื้น!`,
              inst.mapData.mapId,
            );
          } else if (m.stats.isBoss) {
            emitSystemChat(
              `[ปราบบอส] ${conn.player.name} และสหายพิชิตบอส ${m.stats.name} Lv.${m.stats.level} สำเร็จ!`,
              inst.mapData.mapId,
            );
          }

          if (conn.guildId) {
            const killerGuild = guilds.get(conn.guildId);
            if (killerGuild) {
              killerGuild.level = clampGuildLevel(killerGuild.level);
              killerGuild.points = (killerGuild.points ?? 0) + 1;
              killerGuild.totalPoints = (killerGuild.totalPoints ?? 0) + 1;
              const killerMember = killerGuild.members.find(
                (gm) => gm.id === conn.id || gm.name === conn.player?.name,
              );
              if (killerMember) {
                killerMember.contributedPoints = (killerMember.contributedPoints ?? 0) + 1;
              }
              syncGuildToMembers(killerGuild.id);
            }
          }
        } else if (m.state !== 'attack' && (!m.stats.isBoss || Math.random() < 0.32)) {
          m.state = 'hitstun';
          m.stateTimer = m.stats.isBoss ? 0.14 : 0.24;
        }

        let partyShared = false;
        if (killed && conn.partyId) {
          const party = parties.get(conn.partyId);
          if (party) {
            const sameMapMembers = party.memberIds
              .map((mid) => clients.get(mid))
              .filter(
                (mc): mc is ClientConn =>
                  Boolean(mc && mc.player && mc.player.mapId === inst.mapData.mapId),
              );
            if (sameMapMembers.length > 0) {
              partyShared = true;
              const baseXp = Math.max(1, m.stats.xpReward);
              const totalPartyXp = Math.round(baseXp * 1.2);
              const sharedXp = Math.max(1, Math.round(totalPartyXp / sameMapMembers.length));
              for (const memberConn of sameMapMembers) {
                sendToClient(memberConn.ws, {
                  type: 'party_exp_gain',
                  mapId: inst.mapData.mapId,
                  monsterId: m.id,
                  monsterName: m.stats.name,
                  monsterLevel: m.stats.level,
                  isBoss: Boolean(m.stats.isBoss),
                  killerId: conn.id,
                  killerName: conn.player.name,
                  baseXp,
                  bonusPct: 20,
                  sharedXp,
                  partySize: sameMapMembers.length,
                });
              }
            }
          }
        }

        broadcastToMap(inst.mapData.mapId, {
          type: 'monster_hit_ack',
          mapId: inst.mapData.mapId,
          monsterId: m.id,
          attackerId: conn.id,
          damage: dmg,
          isCrit: Boolean(msg.isCrit),
          hp: m.hp,
          maxHp: m.maxHp,
          killed,
          xpReward: killed ? m.stats.xpReward : undefined,
          ...(partyShared ? { partyShared: true } : {}),
        });
        return;
      }

      if (msg.type === 'pickup_drop') {
        const inst = mapInstances.get(msg.mapId || conn.player.mapId);
        if (!inst) return;
        const drop = inst.drops.get(msg.dropId);
        if (!drop) return;
        const dist = Math.hypot(drop.x - conn.player.x, drop.z - conn.player.z);
        if (dist > 6.5) return;
        inst.drops.delete(msg.dropId);
        broadcastToMap(inst.mapData.mapId, {
          type: 'drop_removed',
          mapId: inst.mapData.mapId,
          dropId: drop.id,
          claimedById: conn.id,
        });
        return;
      }

      if (msg.type === 'chat_send') {
        const now = Date.now();
        if (now - conn.lastChatAt < 350) return;
        const rawText = typeof msg.text === 'string' ? msg.text.trim().slice(0, 160) : '';
        const text = censorChatMessage(rawText);
        if (!text) return;
        const channel: ChatChannel =
          VALID_CHAT_CHANNELS.has(msg.channel) && msg.channel !== 'system'
            ? msg.channel
            : 'world';
        const isGm = Boolean(conn.player.isGm || msg.isGm);
        conn.lastChatAt = now;
        pushChatMessage(
          {
            id: `chat_${now}_${nextChatSeq++}`,
            channel,
            senderId: conn.id,
            senderName: conn.player.name,
            senderLevel: conn.player.level,
            ...(isGm ? { isGm: true } : {}),
            mapId: conn.player.mapId,
            text,
            createdAt: now,
          },
          conn.player.mapId,
        );
      }
    });

    const cleanupConnection = () => {
      if (!clients.has(connId)) return;
      const prevPlayer = conn.player;
      if (conn.tradeId) {
        cancelActiveTradeForClient(conn, 'disconnected', 'คู่ค้าออกจากเกม ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
      } else {
        purgePendingTradeInvitesForClient(conn.id);
      }
      if (conn.pvpMatchId) {
        const match = pvpMatches.get(conn.pvpMatchId);
        if (match) {
          const winnerId = match.playerA === conn.id ? match.playerB : match.playerA;
          endPvpMatch(match.id, winnerId, 'disconnect');
        }
      }
      if (conn.partyId) {
        removePlayerFromParty(conn, 'disconnect');
      }
      if (conn.guildId) {
        const gId = conn.guildId;
        conn.guildId = undefined;
        clients.delete(connId);
        syncGuildToMembers(gId);
      } else {
        clients.delete(connId);
      }
      if (prevPlayer) {
        broadcastToMap(prevPlayer.mapId, { type: 'player_left', playerId: connId });
      }
    };

    ws.on('close', cleanupConnection);
    ws.on('error', cleanupConnection);
  });

  // Heartbeat sweep: terminate dead/abruptly closed sockets so party members auto-leave promptly
  const heartbeatInterval = setInterval(() => {
    const now = Date.now();
    for (const c of Array.from(clients.values())) {
      if (!c.isAlive || now - c.lastSeenAt > 20_000 || c.ws.readyState >= WebSocket.CLOSING) {
        const prevPlayer = c.player;
        if (c.tradeId) {
          cancelActiveTradeForClient(c, 'disconnected', 'คู่ค้าขาดการเชื่อมต่อ ระบบยกเลิกการเทรดอัตโนมัติแล้ว');
        } else {
          purgePendingTradeInvitesForClient(c.id);
        }
        if (c.pvpMatchId) {
          const match = pvpMatches.get(c.pvpMatchId);
          if (match) {
            const winnerId = match.playerA === c.id ? match.playerB : match.playerA;
            endPvpMatch(match.id, winnerId, 'disconnect');
          }
        }
        if (c.partyId) {
          removePlayerFromParty(c, 'disconnect');
        }
        if (c.guildId) {
          const gId = c.guildId;
          c.guildId = undefined;
          clients.delete(c.id);
          syncGuildToMembers(gId);
        } else {
          clients.delete(c.id);
        }
        if (prevPlayer) {
          broadcastToMap(prevPlayer.mapId, { type: 'player_left', playerId: c.id });
        }
        try {
          c.ws.terminate();
        } catch {
          // ignore termination error
        }
        continue;
      }
      c.isAlive = false;
      try {
        c.ws.ping();
      } catch {
        // will be swept on next tick
      }
    }
  }, 8_000);
  server.on('close', () => {
    clearInterval(heartbeatInterval);
  });

  setInterval(stepServerWorld, SIM_DT_MS);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[Aetherknight Server] Running on http://0.0.0.0:${PORT} (ws path /ws)`);
  });
}

startServer().catch((err) => {
  console.error('[Aetherknight Server] Fatal startup error:', err);
  process.exit(1);
});
