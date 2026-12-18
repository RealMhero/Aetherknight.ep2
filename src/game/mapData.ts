import { resolveAssetUrl } from '../config/assetManifest.ts';
import { getPharaohMonsterSpawnPlan, PHARAOH_BOSS_CONFIG } from './pharaohSpawnConfig.ts';
import {
  type AllocatedStats,
  type ArmorSetTier,
  type EquippedGearIdsMap,
  type EquippedGearMap,
  type GearPieceCounts,
  type GearPieceInstance,
  type GearSpecialOptionsMap,
  type GearUpgradeLevels,
  MAX_PLAYER_LEVEL,
  type MonsterKind,
} from './progression.ts';
import type { PlayerPreferences } from './settings.ts';
import { PLAYABLE_RADIUS, TERRAIN_SIZE } from './terrain.ts';

export const VILLAGE_MAP_ID = 'village_stamina_v1';
export const HEAVEN_FOREST_MAP_ID = 'heaven_forest_v1';
export const DEMON_CAVE_MAP_ID = 'demon_cave_v1';
export const GHOST_WASTELAND_MAP_ID = 'ghost_wasteland_v1';
export const PHARAOH_TEMPLE_MAP_ID = 'pharaoh_temple_v1';

// Starting map: หมู่บ้านสเตมิน่า
export const ACTIVE_MAP_ID = VILLAGE_MAP_ID;
export const ADMIN_EMAIL = 'lifeslow34@gmail.com';
export const ADMIN_EMAILS: ReadonlySet<string> = new Set([
  'lifeslow34@gmail.com',
  'aomhaha502022@gmail.com',
  'ghostm.slowlife@gmail.com',
  'ghostm.slowlife2@gmail.com',
  'ghostm.slowlife3@gmail.com',
  'ghostm.slowlife4@gmail.com',
  'ghostm.slowlife5@gmail.com',
  'sova2519@gmail.com',
  'superit.ch1998@gmail.com',
]);
export function isAdminEmail(email: string | null | undefined): boolean {
  return Boolean(email && ADMIN_EMAILS.has(email.toLowerCase()));
}
export const MAP_ID_PATTERN = /^[a-zA-Z0-9_:-]+$/;

export type MapBiome = 'village' | 'heaven_forest' | 'demon_cave' | 'ghost_wasteland' | 'pharaoh_temple';

export const MAP_SCENE_IMAGES: Record<string, string> = {
  [VILLAGE_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_village_1796758157907.jpg'),
  [HEAVEN_FOREST_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_heaven_forest_1796758157903.jpg'),
  [DEMON_CAVE_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_demon_cave_1796758158653.jpg'),
  [GHOST_WASTELAND_MAP_ID]: resolveAssetUrl('/src/assets/images/map_scene_ghost_wasteland_1796758157629.jpg'),
  [PHARAOH_TEMPLE_MAP_ID]: '/assets/aistudio/1797088654496_6bb84b96.jpg',
  village: resolveAssetUrl('/src/assets/images/map_scene_village_1796758157907.jpg'),
  heaven_forest: resolveAssetUrl('/src/assets/images/map_scene_heaven_forest_1796758157903.jpg'),
  demon_cave: resolveAssetUrl('/src/assets/images/map_scene_demon_cave_1796758158653.jpg'),
  ghost_wasteland: resolveAssetUrl('/src/assets/images/map_scene_ghost_wasteland_1796758157629.jpg'),
  pharaoh_temple: '/assets/aistudio/1797088654496_6bb84b96.jpg',
};

export const MAP_BIOME_LABELS: Record<MapBiome, string> = {
  village: 'เขตปลอดภัย · ลานน้ำพุแห่งอัศวินและปราสาทลอยฟ้า',
  heaven_forest: 'ผืนป่าศักดิ์สิทธิ์ · มอนสเตอร์ Lv.3 - Lv.18',
  demon_cave: 'ถ้ำมืดใต้พิภพ · มอนสเตอร์ Lv.20 - Lv.31',
  ghost_wasteland: 'แดนต้องคำสาป · มอนสเตอร์ Lv.33 - Lv.50',
  pharaoh_temple: 'วิหารโบราณแห่งฟาโร · มอนสเตอร์ Lv.51 - บอส Lv.60',
};

export const MAP_LIMITS = {
  maxIdLength: 64,
  maxNameLength: 100,
  minVersion: 1,
  maxVersion: 10000,
  minPlayableRadius: 20,
  maxPlayableRadius: 500,
  minTerrainSize: 60,
  maxTerrainSize: 2000,
  maxMonsterSpawns: 96,
  maxCrystals: 24,
  maxTrees: 200,
  maxRocks: 80,
  maxPortals: 8,
  maxGuards: 16,
  maxLandmarks: 24,
} as const;

export interface TreeCoord {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  isMagic: boolean;
}

export interface RockCoord {
  x: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rx: number;
  ry: number;
  rz: number;
  hue: number;
  sat: number;
  light: number;
}

export interface CrystalCoord {
  x: number;
  z: number;
  isGolden: boolean;
}

export interface MonsterSpawnCoord {
  x: number;
  z: number;
  kind: MonsterKind;
  count?: number;
  y?: number;
  floorIdx?: number;
  respawnSec?: number;
}

export interface PortalDef {
  id: string;
  label: string;
  targetMapId: string;
  x: number;
  z: number;
  rotY?: number;
  colorHex: string;
  spawnX: number;
  spawnZ: number;
  spawnYaw: number;
}

export interface GuardSpawnDef {
  x: number;
  z: number;
  patrolRadius: number;
  name: string;
}

export type LandmarkKind =
  | 'village_house'
  | 'village_fountain'
  | 'village_crystal_mine'
  | 'corner_cave'
  | 'corner_graveyard'
  | 'cave_pillar'
  | 'ghost_crypt'
  | 'pharaoh_entrance';

export interface LandmarkDef {
  kind: LandmarkKind;
  x: number;
  z: number;
  rotY: number;
  label?: string;
}

export interface WorldMapData {
  mapId: string;
  name: string;
  biome: MapBiome;
  version: number;
  playableRadius: number;
  terrainSize: number;
  playerSpawn: { x: number; z: number; yaw: number };
  bossSpawn: { x: number; z: number; name: string; level: number };
  shrineCenter: { x: number; z: number };
  castlePos: { x: number; y: number; z: number };
  portals: PortalDef[];
  guardSpawns: GuardSpawnDef[];
  landmarks: LandmarkDef[];
  monsterSpawns: MonsterSpawnCoord[];
  crystalCoords: CrystalCoord[];
  treeCoords: TreeCoord[];
  rockCoords: RockCoord[];
}

export type CharacterClass = 'knight' | 'elf' | 'mage' | 'assassin';
export type TransformQuestStatus = 'not_started' | 'active' | 'completed';
export type CharacterSlotId = 'slot_1' | 'slot_2' | 'slot_3' | 'slot_4';
export const CHARACTER_SLOT_IDS: ReadonlyArray<CharacterSlotId> = [
  'slot_1',
  'slot_2',
  'slot_3',
  'slot_4',
];

export interface PlayerSaveData {
  userId: string;
  slotId?: CharacterSlotId;
  characterClass: CharacterClass;
  displayName: string;
  level: number;
  exp: number;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  gold: number;
  hpPotions: number;
  expPotions: number;
  divineElixirs: number;
  manaShards: number;
  ancientKeys: number;
  magicScrolls: number;
  beastTrophies: number;
  bossCores: number;
  crystalSeals?: number;
  upgradeStonesNormal?: number;
  upgradeStonesHigh?: number;
  upgradeStonesSuper?: number;
  miningGloves?: number;
  miningGloveDurability?: number;
  warpScrolls?: number;
  transformScrolls?: number;
  setCounts?: Partial<Record<ArmorSetTier, number>>;
  starterSets?: number;
  kings1Sets?: number;
  kings2Sets?: number;
  pieceCounts?: GearPieceCounts;
  gearUpgradeLevels?: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  gearItems?: GearPieceInstance[];
  equippedGearIds?: EquippedGearIdsMap;
  allocatedStats?: AllocatedStats;
  equippedSet: ArmorSetTier;
  equippedGear?: EquippedGearMap;
  armorEquipped: boolean;
  weaponMode: 'sword' | 'bow' | 'orb' | 'dagger';
  isTransformed?: boolean;
  transformRemainingSec?: number;
  transformCooldownSec?: number;
  transformUnlocked?: boolean;
  transformQuestStatus?: TransformQuestStatus;
  transformQuestKills?: number;
  characterNameLocked?: boolean;
  guildId?: string;
  guildName?: string;
  guildRole?: 'none' | 'leader' | 'vice_leader' | 'member';
  claimedLevelRewards?: number[];
  learnedSkills: string[];
  preferences?: PlayerPreferences;
  lastMapId: string;
  lastPosX: number;
  lastPosY?: number;
  lastPosZ: number;
  lastYaw: number;
  playerHp: number;
  saveRevision?: number;
  lastTradeId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

const VALID_MONSTER_KINDS: ReadonlySet<MonsterKind> = new Set([
  'lv3_deer',
  'lv6_wolf',
  'lv11_bear',
  'lv18_panther_boss',
  'lv20_bat',
  'lv23_spider',
  'lv26_serpent',
  'lv31_worm_boss',
  'lv33_skeleton',
  'lv37_shaman',
  'lv44_spirit',
  'lv50_red_giant_boss',
  'lv51_pharaoh_guard',
  'lv54_pharaoh_warden',
  'lv57_pharaoh_champion',
  'lv60_pharaoh_boss',
]);

const LEGACY_MONSTER_KIND_MAP: Record<string, MonsterKind> = {
  lv3_leopard: 'lv3_deer',
  lv5_bear: 'lv6_wolf',
  lv10_stag: 'lv11_bear',
  lv15_treant: 'lv18_panther_boss',
  lv18_bat: 'lv20_bat',
  lv23_spider: 'lv23_spider',
  lv27_worm: 'lv26_serpent',
  lv31_bone: 'lv31_worm_boss',
  lv36_skeleton: 'lv33_skeleton',
  lv39_shaman: 'lv37_shaman',
  lv44_spirit: 'lv44_spirit',
  lv50_giant: 'lv50_red_giant_boss',
};

const VALID_BIOMES: ReadonlySet<MapBiome> = new Set([
  'village',
  'heaven_forest',
  'demon_cave',
  'ghost_wasteland',
  'pharaoh_temple',
]);

const VALID_LANDMARK_KINDS: ReadonlySet<LandmarkKind> = new Set([
  'village_house',
  'village_fountain',
  'village_crystal_mine',
  'corner_cave',
  'corner_graveyard',
  'cave_pillar',
  'ghost_crypt',
  'pharaoh_entrance',
]);

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// 1. Map 1: หมู่บ้านสเตมิน่า (Starter Safe Village + Patrolling Guards + Crystal Mine Yard + Warp to ป่าใต้ภูเขาสวรรค์)
export function buildVillageStaminaMapData(): WorldMapData {
  const rand = seededRand(10101);
  const treeCoords: TreeCoord[] = [];
  for (let i = 0; i < 62 && treeCoords.length < 24; i++) {
    const r = 34 + rand() * 32;
    const ang = rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (Math.abs(x) < 10 && z < 8 && z > -42) continue;
    // Keep back-of-village Crystal Mining Yard clear (center z = 48, x in [-12..12])
    if (Math.abs(x) < 13 && z > 35 && z < 61) continue;
    // Keep front of Blacksmith Cottage clear
    if (Math.hypot(x + 20, z - 31) < 5) continue;
    treeCoords.push({
      x: round2(x),
      z: round2(z),
      scale: round2(0.85 + rand() * 0.45),
      rotY: round2(rand() * Math.PI * 2),
      isMagic: rand() < 0.25,
    });
  }

  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 18; i++) {
    const r = 36 + rand() * 26;
    const ang = rand() * Math.PI * 2;
    const rx = Math.cos(ang) * r;
    const rz = Math.sin(ang) * r;
    if (Math.abs(rx) < 13 && rz > 35 && rz < 61) continue;
    const s = 0.65 + rand() * 0.9;
    rockCoords.push({
      x: round2(rx),
      z: round2(rz),
      sx: round2(s),
      sy: round2(s * 0.72),
      sz: round2(s),
      rx: 0.1,
      ry: round2(rand() * Math.PI * 2),
      rz: 0.1,
      hue: 0.28,
      sat: 0.08,
      light: 0.85,
    });
  }

  return {
    mapId: VILLAGE_MAP_ID,
    name: 'หมู่บ้านสเตมิน่า',
    biome: 'village',
    version: 7,
    playableRadius: 68,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 14, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: 0, name: 'เขตปลอดภัย', level: 0 },
    shrineCenter: { x: 0, z: 0 },
    castlePos: { x: 0, y: 48, z: -125 },
    portals: [
      {
        id: 'portal_village_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: -32,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: 0,
        spawnZ: 34,
        spawnYaw: round2(Math.PI),
      },
    ],
    guardSpawns: [
      { x: -10, z: 6, patrolRadius: 7, name: 'ทหารยาม' },
      { x: 10, z: 6, patrolRadius: 7, name: 'ทหารยาม' },
      { x: -8, z: -16, patrolRadius: 8, name: 'ทหารยาม' },
      { x: 8, z: -16, patrolRadius: 8, name: 'ทหารยาม' },
      { x: 0, z: 22, patrolRadius: 6, name: 'ทหารยาม' },
    ],
    landmarks: [
      { kind: 'village_fountain', x: 0, z: 0, rotY: 0, label: 'ลานน้ำพุหมู่บ้านสเตมิน่า' },
      { kind: 'village_house', x: -18, z: 12, rotY: 0.85, label: 'โรงเตี๊ยมสเตมิน่า' },
      { kind: 'village_house', x: 19, z: 10, rotY: -0.95, label: 'คลังอาวุธอัศวิน' },
      { kind: 'village_house', x: -20, z: -12, rotY: 1.95, label: 'หอพักทหารยาม' },
      { kind: 'village_house', x: 20, z: -12, rotY: -1.95, label: 'เรือนสมุนไพร' },
      { kind: 'village_house', x: -24, z: 26, rotY: 0.45, label: 'กระท่อมช่างตีเหล็ก' },
      { kind: 'village_house', x: 24, z: 25, rotY: -0.45, label: 'กระท่อมนักผจญภัย' },
      { kind: 'village_crystal_mine', x: 0, z: 48, rotY: 0, label: 'เหมืองแร่คริสตั้นท้ายหมู่บ้าน' },
    ],
    monsterSpawns: [],
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 2. Map 2: ป่าใต้ภูเขาสวรรค์ (Current Arena + Corner Cave Portal -> ถ้ำปีศาจ + Corner Graveyard Portal -> ป่าร้างวิญญาณ + Lv.3,5,10,15 Monsters)
export function buildHeavenForestMapData(): WorldMapData {
  const treeRand = seededRand(202607);
  const treeCoords: TreeCoord[] = [];

  for (let i = 0; i < 185 && treeCoords.length < MAP_LIMITS.maxTrees; i++) {
    const isOuter = i < 120;
    const minR = isOuter ? 44 : 16;
    const maxR = isOuter ? 105 : 44;
    const r = minR + Math.sqrt(treeRand()) * (maxR - minR);
    const angle = treeRand() * Math.PI * 2;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    const pathCurveX = Math.sin(z * 0.12) * 3.5;
    if (z < 14 && z > -55 && Math.abs(x - pathCurveX) < 7.5) continue;
    if (Math.hypot(x, z) < 11) continue;
    // Keep corner cave (-56, -56), corner graveyard (54, -54), south portal (0, 44), and both entrance roads clear
    if (Math.hypot(x + 56, z + 56) < 16) continue;
    if (Math.hypot(x - 54, z + 54) < 14) continue;
    if (Math.hypot(x, z - 44) < 10) continue;
    if (x < -4 && z < -14 && x > -58 && z > -58) {
      const t = Math.min(1, Math.max(0, (-x - 6) / 50));
      if (Math.abs(z - (-24 - t * 32)) < 5.5) continue;
    }
    if (x > 4 && z < -14 && x < 56 && z > -56) {
      const t = Math.min(1, Math.max(0, (x - 6) / 48));
      if (Math.abs(z - (-24 - t * 30)) < 5.2) continue;
    }

    let tooClose = false;
    for (const t of treeCoords) {
      if (Math.hypot(t.x - x, t.z - z) < 5.2) {
        tooClose = true;
        break;
      }
    }
    if (tooClose) continue;

    treeCoords.push({
      x: round2(x),
      z: round2(z),
      scale: round2(0.78 + treeRand() * 0.72),
      rotY: round2(treeRand() * Math.PI * 2),
      isMagic: treeRand() < 0.42,
    });
  }

  const rockRand = seededRand(202608);
  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 58 && rockCoords.length < MAP_LIMITS.maxRocks; i++) {
    const r = 13 + rockRand() * 72;
    const ang = rockRand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (Math.hypot(x + 56, z + 56) < 15 || Math.hypot(x - 54, z + 54) < 13) continue;
    if (x < -4 && z < -14 && x > -58 && z > -58) {
      const t = Math.min(1, Math.max(0, (-x - 6) / 50));
      if (Math.abs(z - (-24 - t * 32)) < 5.0) continue;
    }
    const s = 0.62 + rockRand() * 1.45;
    rockCoords.push({
      x: round2(x),
      z: round2(z),
      sx: round2(s * (0.9 + rockRand() * 0.35)),
      sy: round2(s * (0.68 + rockRand() * 0.34)),
      sz: round2(s * (0.9 + rockRand() * 0.3)),
      rx: round2(rockRand() * 0.35),
      ry: round2(rockRand() * Math.PI * 2),
      rz: round2(rockRand() * 0.35),
      hue: round2(0.32 + (rockRand() - 0.5) * 0.18),
      sat: round2(0.08 + rockRand() * 0.08),
      light: round2(0.78 + rockRand() * 0.26),
    });
  }

  return {
    mapId: HEAVEN_FOREST_MAP_ID,
    name: 'ป่าใต้ภูเขาสวรรค์',
    biome: 'heaven_forest',
    version: 8,
    playableRadius: PLAYABLE_RADIUS,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 32, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -34, name: 'เสือดำปีศาจ', level: 18 },
    shrineCenter: { x: 0, z: -34 },
    castlePos: { x: 0, y: 44, z: -108 },
    portals: [
      {
        id: 'portal_forest_to_village',
        label: 'หมู่บ้านสเตมิน่า',
        targetMapId: VILLAGE_MAP_ID,
        x: 0,
        z: 44,
        rotY: 0,
        colorHex: '#fbbf24',
        spawnX: 0,
        spawnZ: -24,
        spawnYaw: 0,
      },
      {
        id: 'portal_forest_to_cave',
        label: 'ถ้ำปีศาจ',
        targetMapId: DEMON_CAVE_MAP_ID,
        x: -56,
        z: -56,
        rotY: round2(Math.PI * 0.25),
        colorHex: '#ef4444',
        spawnX: 0,
        spawnZ: 30,
        spawnYaw: round2(Math.PI),
      },
      {
        id: 'portal_forest_to_ghost',
        label: 'ป่าร้างวิญญาณ',
        targetMapId: GHOST_WASTELAND_MAP_ID,
        x: 54,
        z: -54,
        rotY: round2(-Math.PI * 0.25),
        colorHex: '#a855f7',
        spawnX: 0,
        spawnZ: 30,
        spawnYaw: round2(Math.PI),
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'corner_cave', x: -56, z: -56, rotY: round2(Math.PI * 0.25), label: 'ปากถ้ำปีศาจ' },
      { kind: 'corner_graveyard', x: 54, z: -54, rotY: round2(-Math.PI * 0.25), label: 'สุสานป่าลึก' },
    ],
    // Evenly distributed level-grouped zones across the entire forest (clear of portals & boss arena)
    monsterSpawns: [
      { x: -20, z: 22, kind: 'lv3_deer', count: 3 },
      { x: 20, z: 22, kind: 'lv3_deer', count: 3 },
      { x: -42, z: 24, kind: 'lv3_deer', count: 3 },
      { x: 42, z: 24, kind: 'lv3_deer', count: 3 },
      { x: -62, z: 22, kind: 'lv3_deer', count: 3 },
      { x: 62, z: 22, kind: 'lv3_deer', count: 3 },
      { x: -24, z: 48, kind: 'lv3_deer', count: 3 },
      { x: 24, z: 48, kind: 'lv3_deer', count: 3 },
      { x: -46, z: 46, kind: 'lv3_deer', count: 3 },
      { x: 46, z: 46, kind: 'lv3_deer', count: 3 },
      { x: -16, z: 0, kind: 'lv6_wolf', count: 3 },
      { x: 16, z: 0, kind: 'lv6_wolf', count: 3 },
      { x: -38, z: -2, kind: 'lv6_wolf', count: 3 },
      { x: 38, z: -2, kind: 'lv6_wolf', count: 3 },
      { x: -64, z: -2, kind: 'lv6_wolf', count: 3 },
      { x: 64, z: -2, kind: 'lv6_wolf', count: 3 },
      { x: -54, z: -24, kind: 'lv6_wolf', count: 3 },
      { x: 54, z: -24, kind: 'lv6_wolf', count: 3 },
      { x: -32, z: -26, kind: 'lv11_bear', count: 3 },
      { x: 32, z: -26, kind: 'lv11_bear', count: 3 },
      { x: -66, z: -28, kind: 'lv11_bear', count: 3 },
      { x: 66, z: -28, kind: 'lv11_bear', count: 3 },
      { x: -22, z: -50, kind: 'lv11_bear', count: 3 },
      { x: 22, z: -50, kind: 'lv11_bear', count: 3 },
      { x: -34, z: -64, kind: 'lv11_bear', count: 3 },
      { x: 34, z: -64, kind: 'lv11_bear', count: 3 },
      { x: 0, z: -64, kind: 'lv11_bear', count: 3 },
    ],
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 3. Map 3: ถ้ำปีศาจ (Dark Underground Cavern + Lv.20 Bat, Lv.23 Spider, Lv.26 Serpent, Lv.31 Worm Boss)
export function buildDemonCaveMapData(): WorldMapData {
  const rand = seededRand(30303);
  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 66 && rockCoords.length < MAP_LIMITS.maxRocks; i++) {
    const isRing = i < 36;
    const r = isRing ? 52 + rand() * 18 : 12 + rand() * 38;
    const ang = isRing ? (i / 36) * Math.PI * 2 + rand() * 0.1 : rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (Math.hypot(x, z - 36) < 9 || Math.hypot(x, z + 30) < 10) continue;
    const s = isRing ? 2.2 + rand() * 1.8 : 0.8 + rand() * 1.4;
    rockCoords.push({
      x: round2(x),
      z: round2(z),
      sx: round2(s * (0.85 + rand() * 0.4)),
      sy: round2(s * (isRing ? 2.2 : 1.05)),
      sz: round2(s * (0.85 + rand() * 0.4)),
      rx: round2((rand() - 0.5) * 0.25),
      ry: round2(rand() * Math.PI * 2),
      rz: round2((rand() - 0.5) * 0.25),
      hue: 0.96,
      sat: 0.28,
      light: 0.38,
    });
  }

  return {
    mapId: DEMON_CAVE_MAP_ID,
    name: 'ถ้ำปีศาจ',
    biome: 'demon_cave',
    version: 8,
    playableRadius: 68,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 30, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -32, name: 'หนอนยักษ์ปีศาจ', level: 31 },
    shrineCenter: { x: 0, z: -32 },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_cave_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 38,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: -46,
        spawnZ: -46,
        spawnYaw: round2(Math.PI * 0.25),
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'cave_pillar', x: -16, z: 12, rotY: 0.3 },
      { kind: 'cave_pillar', x: 16, z: 12, rotY: -0.3 },
      { kind: 'cave_pillar', x: -20, z: -14, rotY: 0.7 },
      { kind: 'cave_pillar', x: 20, z: -14, rotY: -0.7 },
      { kind: 'cave_pillar', x: -14, z: -34, rotY: 1.1 },
      { kind: 'cave_pillar', x: 14, z: -34, rotY: -1.1 },
    ],
    // Evenly distributed cavern zones across the entire map (clear of south portal & boss pit)
    monsterSpawns: [
      { x: -20, z: 22, kind: 'lv20_bat', count: 3 },
      { x: 20, z: 22, kind: 'lv20_bat', count: 3 },
      { x: -38, z: 22, kind: 'lv20_bat', count: 3 },
      { x: 38, z: 22, kind: 'lv20_bat', count: 3 },
      { x: -28, z: 42, kind: 'lv20_bat', count: 3 },
      { x: 28, z: 42, kind: 'lv20_bat', count: 3 },
      { x: -50, z: 8, kind: 'lv20_bat', count: 3 },
      { x: 50, z: 8, kind: 'lv20_bat', count: 3 },
      { x: -12, z: 2, kind: 'lv23_spider', count: 3 },
      { x: 12, z: 2, kind: 'lv23_spider', count: 3 },
      { x: -32, z: 0, kind: 'lv23_spider', count: 3 },
      { x: 32, z: 0, kind: 'lv23_spider', count: 3 },
      { x: -52, z: -12, kind: 'lv23_spider', count: 3 },
      { x: 52, z: -12, kind: 'lv23_spider', count: 3 },
      { x: -26, z: -16, kind: 'lv23_spider', count: 3 },
      { x: 26, z: -16, kind: 'lv23_spider', count: 3 },
      { x: -32, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: 32, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: -50, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: 50, z: -30, kind: 'lv26_serpent', count: 3 },
      { x: -20, z: -48, kind: 'lv26_serpent', count: 3 },
      { x: 20, z: -48, kind: 'lv26_serpent', count: 3 },
      { x: -38, z: -44, kind: 'lv26_serpent', count: 3 },
      { x: 38, z: -44, kind: 'lv26_serpent', count: 3 },
      { x: 0, z: -54, kind: 'lv26_serpent', count: 3 },
    ],
    crystalCoords: [],
    treeCoords: [],
    rockCoords,
  };
}

// 4. Map 4: ป่าร้างวิญญาณ (Haunted Dead Forest + Lv.33 Skeleton, Lv.37 Shaman, Lv.44 Spirit, Lv.50 Giant Boss + NE Corner Entrance to วิหารแห่งฟาโร)
export function buildGhostWastelandMapData(): WorldMapData {
  const rand = seededRand(40404);
  const treeCoords: TreeCoord[] = [];
  for (let i = 0; i < 110 && treeCoords.length < 78; i++) {
    const r = 14 + Math.sqrt(rand()) * 68;
    const ang = rand() * Math.PI * 2;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (Math.hypot(x, z - 36) < 9 || Math.hypot(x, z + 34) < 12) continue;
    if (Math.abs(x) < 6 && z < 36 && z > -34) continue;
    // Keep NE corner Pharaoh Temple entrance (58, -58) and SW approach trail clear
    if (Math.hypot(x - 58, z + 58) < 17) continue;
    if (x > 22 && z < -22 && x < 62 && z > -62) {
      const diagPerp = Math.abs(x + z) * 0.7071;
      if (diagPerp < 5.5) continue;
    }
    treeCoords.push({
      x: round2(x),
      z: round2(z),
      scale: round2(0.88 + rand() * 0.65),
      rotY: round2(rand() * Math.PI * 2),
      isMagic: rand() < 0.6,
    });
  }

  const rockCoords: RockCoord[] = [];
  for (let i = 0; i < 42; i++) {
    const r = 14 + rand() * 58;
    const ang = rand() * Math.PI * 2;
    const rx = Math.cos(ang) * r;
    const rz = Math.sin(ang) * r;
    if (Math.hypot(rx - 58, rz + 58) < 16) continue;
    if (rx > 22 && rz < -22 && rx < 62 && rz > -62 && Math.abs(rx + rz) * 0.7071 < 5.0) continue;
    const s = 0.75 + rand() * 1.4;
    rockCoords.push({
      x: round2(rx),
      z: round2(rz),
      sx: round2(s),
      sy: round2(s * 0.85),
      sz: round2(s),
      rx: round2((rand() - 0.5) * 0.3),
      ry: round2(rand() * Math.PI * 2),
      rz: round2((rand() - 0.5) * 0.3),
      hue: 0.74,
      sat: 0.16,
      light: 0.42,
    });
  }

  return {
    mapId: GHOST_WASTELAND_MAP_ID,
    name: 'ป่าร้างวิญญาณ',
    biome: 'ghost_wasteland',
    version: 10,
    playableRadius: PLAYABLE_RADIUS,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 30, yaw: round2(Math.PI) },
    bossSpawn: { x: 0, z: -34, name: 'ปีศาจยักษ์แดง', level: 50 },
    shrineCenter: { x: 0, z: -34 },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_ghost_to_forest',
        label: 'ป่าใต้ภูเขาสวรรค์',
        targetMapId: HEAVEN_FOREST_MAP_ID,
        x: 0,
        z: 38,
        rotY: 0,
        colorHex: '#38bdf8',
        spawnX: 44,
        spawnZ: -44,
        spawnYaw: round2(-Math.PI * 0.25),
      },
      {
        id: 'portal_ghost_to_pharaoh',
        label: 'วิหารแห่งฟาโร',
        targetMapId: PHARAOH_TEMPLE_MAP_ID,
        x: 58,
        z: -58,
        rotY: round2(-Math.PI * 0.25),
        colorHex: '#f59e0b',
        spawnX: 0,
        spawnZ: 33,
        spawnYaw: round2(Math.PI),
      },
    ],
    guardSpawns: [],
    landmarks: [
      { kind: 'ghost_crypt', x: -15, z: 14, rotY: 0.5 },
      { kind: 'ghost_crypt', x: 15, z: 14, rotY: -0.5 },
      { kind: 'ghost_crypt', x: -22, z: -12, rotY: 0.9 },
      { kind: 'ghost_crypt', x: 22, z: -12, rotY: -0.9 },
      { kind: 'ghost_crypt', x: -16, z: -32, rotY: 1.3 },
      { kind: 'ghost_crypt', x: 16, z: -32, rotY: -1.3 },
      {
        kind: 'pharaoh_entrance',
        x: 58,
        z: -58.2,
        rotY: round2(-Math.PI * 0.25),
        label: 'ทางเข้าวิหารแห่งฟาโร',
      },
    ],
    // Evenly distributed haunted forest zones across all quadrants (clear of portals & boss arena)
    monsterSpawns: [
      { x: -22, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: 22, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: -44, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: 44, z: 22, kind: 'lv33_skeleton', count: 3 },
      { x: -62, z: 18, kind: 'lv33_skeleton', count: 3 },
      { x: 62, z: 18, kind: 'lv33_skeleton', count: 3 },
      { x: -26, z: 48, kind: 'lv33_skeleton', count: 3 },
      { x: 26, z: 48, kind: 'lv33_skeleton', count: 3 },
      { x: -46, z: 46, kind: 'lv33_skeleton', count: 3 },
      { x: 46, z: 46, kind: 'lv33_skeleton', count: 3 },
      { x: -14, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: 14, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: -40, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: 40, z: -2, kind: 'lv37_shaman', count: 3 },
      { x: -64, z: -4, kind: 'lv37_shaman', count: 3 },
      { x: 64, z: -4, kind: 'lv37_shaman', count: 3 },
      { x: -56, z: -22, kind: 'lv37_shaman', count: 3 },
      { x: 56, z: -22, kind: 'lv37_shaman', count: 3 },
      { x: -34, z: -28, kind: 'lv44_spirit', count: 3 },
      { x: 34, z: -28, kind: 'lv44_spirit', count: 3 },
      { x: -64, z: -32, kind: 'lv44_spirit', count: 3 },
      { x: 66, z: -32, kind: 'lv44_spirit', count: 3 },
      { x: -22, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: 22, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: -44, z: -52, kind: 'lv44_spirit', count: 3 },
      { x: 32, z: -64, kind: 'lv44_spirit', count: 3 },
      { x: 0, z: -62, kind: 'lv44_spirit', count: 3 },
    ],
    crystalCoords: [],
    treeCoords,
    rockCoords,
  };
}

// 5. Map 5: วิหารแห่งฟาโร (4-Floor Temple: Lv.51 -> Lv.54 -> Lv.57 -> Boss Lv.60)
export function buildPharaohTempleMapData(): WorldMapData {
  const spawnPlan = getPharaohMonsterSpawnPlan();
  return {
    mapId: PHARAOH_TEMPLE_MAP_ID,
    name: 'วิหารแห่งฟาโร',
    biome: 'pharaoh_temple',
    version: 5,
    playableRadius: 56,
    terrainSize: TERRAIN_SIZE,
    playerSpawn: { x: 0, z: 33, yaw: round2(Math.PI) },
    bossSpawn: {
      x: PHARAOH_BOSS_CONFIG.x,
      z: PHARAOH_BOSS_CONFIG.z,
      name: PHARAOH_BOSS_CONFIG.name,
      level: PHARAOH_BOSS_CONFIG.level,
    },
    shrineCenter: { x: PHARAOH_BOSS_CONFIG.x, z: PHARAOH_BOSS_CONFIG.z },
    castlePos: { x: 0, y: 65, z: -135 },
    portals: [
      {
        id: 'portal_pharaoh_to_ghost',
        label: 'ป่าร้างวิญญาณ',
        targetMapId: GHOST_WASTELAND_MAP_ID,
        x: 0,
        z: 36.8,
        rotY: 0,
        colorHex: '#c084fc',
        spawnX: 47,
        spawnZ: -47,
        spawnYaw: round2(-Math.PI * 0.25),
      },
    ],
    guardSpawns: [],
    landmarks: [],
    monsterSpawns: spawnPlan.map((sp) => ({
      x: sp.x,
      y: sp.y,
      z: sp.z,
      floorIdx: sp.floorIdx,
      kind: sp.kind,
      count: 1,
      respawnSec: sp.respawnSec,
    })),
    crystalCoords: [],
    treeCoords: [],
    rockCoords: [],
  };
}

export const WORLD_MAPS_REGISTRY: Record<string, WorldMapData> = {
  [VILLAGE_MAP_ID]: buildVillageStaminaMapData(),
  [HEAVEN_FOREST_MAP_ID]: buildHeavenForestMapData(),
  [DEMON_CAVE_MAP_ID]: buildDemonCaveMapData(),
  [GHOST_WASTELAND_MAP_ID]: buildGhostWastelandMapData(),
  [PHARAOH_TEMPLE_MAP_ID]: buildPharaohTempleMapData(),
};

export const ALL_DEFAULT_MAPS: WorldMapData[] = [
  WORLD_MAPS_REGISTRY[VILLAGE_MAP_ID],
  WORLD_MAPS_REGISTRY[HEAVEN_FOREST_MAP_ID],
  WORLD_MAPS_REGISTRY[DEMON_CAVE_MAP_ID],
  WORLD_MAPS_REGISTRY[GHOST_WASTELAND_MAP_ID],
  WORLD_MAPS_REGISTRY[PHARAOH_TEMPLE_MAP_ID],
];

export const DEFAULT_WORLD_MAP: WorldMapData = WORLD_MAPS_REGISTRY[ACTIVE_MAP_ID];

export function getFallbackWorldMap(mapId: string): WorldMapData {
  return WORLD_MAPS_REGISTRY[mapId] ?? DEFAULT_WORLD_MAP;
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

export function sanitizeWorldMapData(raw: unknown): WorldMapData | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;

  const rawMapId = typeof obj.mapId === 'string' ? obj.mapId.trim() : '';
  if (
    !rawMapId ||
    rawMapId.length > MAP_LIMITS.maxIdLength ||
    !MAP_ID_PATTERN.test(rawMapId)
  ) {
    return null;
  }

  const fallback = getFallbackWorldMap(rawMapId);
  const rawName = typeof obj.name === 'string' ? obj.name.trim() : '';
  const name = rawName ? rawName.slice(0, MAP_LIMITS.maxNameLength) : fallback.name;

  const rawBiome = typeof obj.biome === 'string' ? obj.biome.trim() : '';
  const biome: MapBiome = VALID_BIOMES.has(rawBiome as MapBiome)
    ? (rawBiome as MapBiome)
    : fallback.biome;

  const pSpawn = (obj.playerSpawn ?? {}) as Record<string, unknown>;
  const bSpawn = (obj.bossSpawn ?? {}) as Record<string, unknown>;
  const shrine = (obj.shrineCenter ?? {}) as Record<string, unknown>;
  const castle = (obj.castlePos ?? {}) as Record<string, unknown>;

  const rawTrees = Array.isArray(obj.treeCoords) ? obj.treeCoords.slice(0, MAP_LIMITS.maxTrees) : fallback.treeCoords;
  const treeCoords: TreeCoord[] = rawTrees
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      x: round2(clampNum(t.x, 0, -400, 400)),
      z: round2(clampNum(t.z, 0, -400, 400)),
      scale: round2(clampNum(t.scale, 1, 0.3, 3.5)),
      rotY: round2(clampNum(t.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      isMagic: Boolean(t.isMagic),
    }));

  const rawRocks = Array.isArray(obj.rockCoords) ? obj.rockCoords.slice(0, MAP_LIMITS.maxRocks) : fallback.rockCoords;
  const rockCoords: RockCoord[] = rawRocks
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r) => ({
      x: round2(clampNum(r.x, 0, -400, 400)),
      z: round2(clampNum(r.z, 0, -400, 400)),
      sx: round2(clampNum(r.sx, 1, 0.2, 6)),
      sy: round2(clampNum(r.sy, 1, 0.2, 6)),
      sz: round2(clampNum(r.sz, 1, 0.2, 6)),
      rx: round2(clampNum(r.rx, 0, -Math.PI * 2, Math.PI * 2)),
      ry: round2(clampNum(r.ry, 0, -Math.PI * 4, Math.PI * 4)),
      rz: round2(clampNum(r.rz, 0, -Math.PI * 2, Math.PI * 2)),
      hue: round2(clampNum(r.hue, 0.32, 0, 1)),
      sat: round2(clampNum(r.sat, 0.1, 0, 1)),
      light: round2(clampNum(r.light, 0.85, 0.1, 1.5)),
    }));

  const crystalCoords: CrystalCoord[] = [];

  const rawSpawns = Array.isArray(obj.monsterSpawns)
    ? obj.monsterSpawns.slice(0, MAP_LIMITS.maxMonsterSpawns)
    : fallback.monsterSpawns;
  const monsterSpawns: MonsterSpawnCoord[] = rawSpawns
    .filter((m): m is Record<string, unknown> => Boolean(m && typeof m === 'object'))
    .map((m) => {
      const rawKind = typeof m.kind === 'string' ? m.kind.trim() : '';
      const resolvedKind = VALID_MONSTER_KINDS.has(rawKind as MonsterKind)
        ? (rawKind as MonsterKind)
        : LEGACY_MONSTER_KIND_MAP[rawKind] ?? fallback.monsterSpawns[0]?.kind ?? 'lv3_deer';
      const coord: MonsterSpawnCoord = {
        x: round2(clampNum(m.x, 15, -400, 400)),
        z: round2(clampNum(m.z, 0, -400, 400)),
        kind: resolvedKind,
        count: typeof m.count === 'number' ? Math.max(1, Math.min(4, Math.round(m.count))) : 3,
      };
      if (typeof m.y === 'number' && Number.isFinite(m.y)) {
        coord.y = round2(clampNum(m.y, 0, -120, 120));
      }
      if (typeof m.floorIdx === 'number' && Number.isFinite(m.floorIdx)) {
        coord.floorIdx = Math.max(0, Math.min(8, Math.round(m.floorIdx)));
      }
      if (typeof m.respawnSec === 'number' && Number.isFinite(m.respawnSec)) {
        coord.respawnSec = round2(clampNum(m.respawnSec, 12, 3, 600));
      }
      return coord;
    });

  const rawPortals = Array.isArray(obj.portals) ? obj.portals.slice(0, MAP_LIMITS.maxPortals) : fallback.portals;
  const portals: PortalDef[] = rawPortals
    .filter((p): p is Record<string, unknown> => Boolean(p && typeof p === 'object'))
    .map((p, idx) => ({
      id: typeof p.id === 'string' && p.id.trim() ? p.id.trim().slice(0, 64) : `portal_${idx}`,
      label: typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 80) : 'ประตูวาร์ป',
      targetMapId:
        typeof p.targetMapId === 'string' && MAP_ID_PATTERN.test(p.targetMapId)
          ? p.targetMapId.slice(0, MAP_LIMITS.maxIdLength)
          : HEAVEN_FOREST_MAP_ID,
      x: round2(clampNum(p.x, 0, -400, 400)),
      z: round2(clampNum(p.z, 0, -400, 400)),
      rotY: round2(clampNum(p.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      colorHex: typeof p.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(p.colorHex) ? p.colorHex : '#38bdf8',
      spawnX: round2(clampNum(p.spawnX, 0, -400, 400)),
      spawnZ: round2(clampNum(p.spawnZ, 12, -400, 400)),
      spawnYaw: round2(clampNum(p.spawnYaw, Math.PI, -Math.PI * 4, Math.PI * 4)),
    }));

  const rawGuards = Array.isArray(obj.guardSpawns)
    ? obj.guardSpawns.slice(0, MAP_LIMITS.maxGuards)
    : fallback.guardSpawns;
  const guardSpawns: GuardSpawnDef[] = rawGuards
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object'))
    .map((g) => ({
      x: round2(clampNum(g.x, 0, -400, 400)),
      z: round2(clampNum(g.z, 0, -400, 400)),
      patrolRadius: round2(clampNum(g.patrolRadius, 6, 2, 24)),
      name: typeof g.name === 'string' && g.name.trim() ? g.name.trim().slice(0, 48) : 'ทหารยาม',
    }));

  const rawLandmarks = Array.isArray(obj.landmarks)
    ? obj.landmarks.slice(0, MAP_LIMITS.maxLandmarks)
    : fallback.landmarks;
  const landmarks: LandmarkDef[] = rawLandmarks
    .filter((l): l is Record<string, unknown> => Boolean(l && typeof l === 'object'))
    .map((l) => ({
      kind: VALID_LANDMARK_KINDS.has(l.kind as LandmarkKind)
        ? (l.kind as LandmarkKind)
        : 'village_house',
      x: round2(clampNum(l.x, 0, -400, 400)),
      z: round2(clampNum(l.z, 0, -400, 400)),
      rotY: round2(clampNum(l.rotY, 0, -Math.PI * 4, Math.PI * 4)),
      label: typeof l.label === 'string' ? l.label.trim().slice(0, 64) : undefined,
    }));

  return {
    mapId: rawMapId,
    name,
    biome,
    version: Math.round(clampNum(obj.version, fallback.version, MAP_LIMITS.minVersion, MAP_LIMITS.maxVersion)),
    playableRadius: round2(
      clampNum(
        obj.playableRadius,
        fallback.playableRadius,
        MAP_LIMITS.minPlayableRadius,
        MAP_LIMITS.maxPlayableRadius,
      ),
    ),
    terrainSize: round2(
      clampNum(
        obj.terrainSize,
        fallback.terrainSize,
        MAP_LIMITS.minTerrainSize,
        MAP_LIMITS.maxTerrainSize,
      ),
    ),
    playerSpawn: {
      x: round2(clampNum(pSpawn.x, fallback.playerSpawn.x, -400, 400)),
      z: round2(clampNum(pSpawn.z, fallback.playerSpawn.z, -400, 400)),
      yaw: round2(clampNum(pSpawn.yaw, fallback.playerSpawn.yaw, -Math.PI * 4, Math.PI * 4)),
    },
    bossSpawn: {
      x: round2(clampNum(bSpawn.x, fallback.bossSpawn.x, -400, 400)),
      z: round2(clampNum(bSpawn.z, fallback.bossSpawn.z, -400, 400)),
      name:
        typeof bSpawn.name === 'string' && bSpawn.name.trim()
          ? bSpawn.name.trim().slice(0, 64)
          : fallback.bossSpawn.name,
      level: Math.round(clampNum(bSpawn.level, fallback.bossSpawn.level, 0, Math.max(120, MAX_PLAYER_LEVEL))),
    },
    shrineCenter: {
      x: round2(clampNum(shrine.x, fallback.shrineCenter.x, -400, 400)),
      z: round2(clampNum(shrine.z, fallback.shrineCenter.z, -400, 400)),
    },
    castlePos: {
      x: round2(clampNum(castle.x, fallback.castlePos.x, -400, 400)),
      y: round2(clampNum(castle.y, fallback.castlePos.y, 10, 200)),
      z: round2(clampNum(castle.z, fallback.castlePos.z, -400, 400)),
    },
    portals,
    guardSpawns,
    landmarks,
    monsterSpawns,
    crystalCoords,
    treeCoords,
    rockCoords,
  };
}
