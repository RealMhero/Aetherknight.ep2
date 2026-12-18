import type { WeaponMode } from './character/types';
import { getGuildLevelBonuses } from '../shared/guildConfig';

export type ArmorSetTier = 'lv1' | 'lv10' | 'lv20' | 'lv30' | 'lv40' | 'lv50';
export type GearSlotTier = ArmorSetTier | 'none';
export type GearPieceSlot =
  | 'helm'
  | 'armor'
  | 'arms'
  | 'boots'
  | 'ring'
  | 'neck'
  | 'sword'
  | 'bow'
  | 'orb'
  | 'dagger';
export type EquippedGearMap = Record<GearPieceSlot, GearSlotTier>;
export type GearPieceCounts = Record<ArmorSetTier, Record<GearPieceSlot, number>>;
export type GearUpgradeLevels = Record<ArmorSetTier, Record<GearPieceSlot, number>>;
export type UpgradeStoneType = 'normal' | 'high' | 'super';
export type UpgradeVisualTier = 0 | 6 | 8 | 13 | 15;

export type StatKey = 'str' | 'agi' | 'int' | 'vit';
export interface AllocatedStats {
  str: number;
  agi: number;
  int: number;
  vit: number;
}

export type SpecialOptionStatKey =
  | 'atk_flat'
  | 'atk_pct'
  | 'def_flat'
  | 'def_pct'
  | 'hp_flat'
  | 'crit_rate'
  | 'crit_dmg'
  | 'skill_dmg'
  | 'lifesteal'
  | 'str'
  | 'agi'
  | 'int'
  | 'vit';

export type SpecialOptionRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface GearSpecialOption {
  stat: SpecialOptionStatKey;
  value: number;
  rarity: SpecialOptionRarity;
}

export type GearSpecialOptionsMap = Partial<Record<string, GearSpecialOption[]>>;

export const ONE_DAY_MS = 24 * 60 * 60 * 1000;
export const STARTER_TIMED_WEAPON_REWARD_ID = 1;

export interface GearPieceInstance {
  id: string;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  specialOptions?: GearSpecialOption[];
  count: number;
  expiresAt?: number;
}

export function isGearItemExpired(
  item: Pick<GearPieceInstance, 'expiresAt'> | null | undefined,
  now = Date.now(),
): boolean {
  return (
    typeof item?.expiresAt === 'number' &&
    Number.isFinite(item.expiresAt) &&
    item.expiresAt > 0 &&
    item.expiresAt <= now
  );
}

export function formatRemainingDurationTh(expiresAt: number, now = Date.now()): string {
  const remainingMs = Math.max(0, expiresAt - now);
  if (remainingMs <= 0) return 'หมดอายุแล้ว';
  const totalMinutes = Math.floor(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return remHours > 0 ? `เหลือ ${days} วัน ${remHours} ชม.` : `เหลือ ${days} วัน`;
  }
  if (hours > 0) {
    return mins > 0 ? `เหลือ ${hours} ชม. ${mins} นาที` : `เหลือ ${hours} ชม.`;
  }
  if (mins > 0) {
    return `เหลือ ${mins} นาที`;
  }
  const secs = Math.max(1, Math.ceil(remainingMs / 1000));
  return `เหลือ ${secs} วิ`;
}

export type EquippedGearIdsMap = Partial<Record<GearPieceSlot, string>>;

export const MAX_UPGRADE_LEVEL = 15;
export const STAT_POINTS_PER_LEVEL = 5;

export const DEFAULT_ALLOCATED_STATS: AllocatedStats = {
  str: 0,
  agi: 0,
  int: 0,
  vit: 0,
};

export const GEAR_PIECE_ORDER: readonly GearPieceSlot[] = [
  'helm',
  'armor',
  'arms',
  'boots',
  'ring',
  'neck',
  'sword',
  'bow',
  'orb',
  'dagger',
];

export const ARMOR_BODY_SLOTS: readonly GearPieceSlot[] = [
  'helm',
  'armor',
  'arms',
  'boots',
];

export const ARMOR_SET_ORDER: readonly ArmorSetTier[] = [
  'lv1',
  'lv10',
  'lv20',
  'lv30',
  'lv40',
  'lv50',
];

export type StarterCharacterClass = 'knight' | 'elf' | 'mage' | 'assassin';

export function getClassPrimaryWeaponSlot(characterClass: StarterCharacterClass = 'knight'): 'sword' | 'bow' | 'orb' | 'dagger' {
  if (characterClass === 'elf') return 'bow';
  if (characterClass === 'mage') return 'orb';
  if (characterClass === 'assassin') return 'dagger';
  return 'sword';
}

/**
 * Starter characters automatically equip their full Lv.1 class armor/accessory set + class Lv.1 weapon.
 * Every slot (including weapons) can be freely unequipped or re-equipped individually in Inventory.
 */
export function createStarterEquippedGear(
  characterClass: StarterCharacterClass = 'knight',
): EquippedGearMap {
  const weaponSlot = getClassPrimaryWeaponSlot(characterClass);
  return {
    helm: 'lv1',
    armor: 'lv1',
    arms: 'lv1',
    boots: 'lv1',
    ring: 'lv1',
    neck: 'lv1',
    sword: weaponSlot === 'sword' ? 'lv1' : 'none',
    bow: weaponSlot === 'bow' ? 'lv1' : 'none',
    orb: weaponSlot === 'orb' ? 'lv1' : 'none',
    dagger: weaponSlot === 'dagger' ? 'lv1' : 'none',
  };
}

export const DEFAULT_EQUIPPED_GEAR: EquippedGearMap = createStarterEquippedGear('knight');

export function normalizeArmorSetTier(
  raw: unknown,
  fallback: ArmorSetTier = 'lv1',
): ArmorSetTier {
  if (typeof raw !== 'string') return fallback;
  if (raw === 'starter') return 'lv1';
  if (raw === 'kings1') return 'lv20';
  if (raw === 'kings2') return 'lv30';
  if (
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50'
  ) {
    return raw;
  }
  return fallback;
}

export function normalizeGearSlotTier(
  raw: unknown,
  fallback: GearSlotTier = 'none',
): GearSlotTier {
  if (raw === 'none') return 'none';
  if (typeof raw !== 'string') return fallback;
  if (
    raw === 'starter' ||
    raw === 'kings1' ||
    raw === 'kings2' ||
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50'
  ) {
    return normalizeArmorSetTier(raw);
  }
  return fallback;
}

export function isValidArmorSetTier(raw: unknown): raw is ArmorSetTier {
  return (
    raw === 'lv1' ||
    raw === 'lv10' ||
    raw === 'lv20' ||
    raw === 'lv30' ||
    raw === 'lv40' ||
    raw === 'lv50'
  );
}

export function isValidGearSlotTier(raw: unknown): raw is GearSlotTier {
  return raw === 'none' || isValidArmorSetTier(raw);
}

export interface ArmorSetDefinition {
  id: ArmorSetTier;
  nameTh: string;
  shortName: string;
  requiredLevel: number;
  minDropMonsterLevel: number;
  dropChance: number;
  hpBonus: number;
  atkMultiplier: number;
  defBonus: number;
  critChanceBonus: number;
  accentColor: string;
  description: string;
}

export const ARMOR_SET_DEFS: Record<ArmorSetTier, ArmorSetDefinition> = {
  lv1: {
    id: 'lv1',
    nameTh: 'ชุดอัศวินฝึกหัด (Lv.1)',
    shortName: 'Set Lv.1',
    requiredLevel: 1,
    minDropMonsterLevel: 2,
    dropChance: 0.035,
    hpBonus: 65,
    atkMultiplier: 1.06,
    defBonus: 7,
    critChanceBonus: 0.02,
    accentColor: '#cbd5e1',
    description: 'ชุดเกราะเริ่มต้น Lv.1 · สวมใส่อัตโนมัติตามอาชีพ ถอด/ใส่ได้ทุกชิ้น',
  },
  lv10: {
    id: 'lv10',
    nameTh: 'ชุดเหล็กกล้ารุ่งอรุณ (Lv.10)',
    shortName: 'Set Lv.10',
    requiredLevel: 10,
    minDropMonsterLevel: 11,
    dropChance: 0.035,
    hpBonus: 160,
    atkMultiplier: 1.15,
    defBonus: 16,
    critChanceBonus: 0.04,
    accentColor: '#86efac',
    description: 'เกราะอัศวินเหล็กกล้า Lv.10 · ดรอปพร้อมสุ่มออฟชั่นพิเศษจากมอนสเตอร์ Lv.11+',
  },
  lv20: {
    id: 'lv20',
    nameTh: 'ชุดองครักษ์ราชันย์ (Lv.20)',
    shortName: 'Set Lv.20',
    requiredLevel: 20,
    minDropMonsterLevel: 21,
    dropChance: 0.035,
    hpBonus: 295,
    atkMultiplier: 1.26,
    defBonus: 30,
    critChanceBonus: 0.06,
    accentColor: '#38bdf8',
    description: 'เกราะราชองครักษ์สลักทอง Lv.20 · ดรอปพร้อมสุ่มออฟชั่นพิเศษจากมอนสเตอร์ Lv.21+',
  },
  lv30: {
    id: 'lv30',
    nameTh: 'ชุดขุนพลปีกแสง (Lv.30)',
    shortName: 'Set Lv.30',
    requiredLevel: 30,
    minDropMonsterLevel: 31,
    dropChance: 0.035,
    hpBonus: 465,
    atkMultiplier: 1.38,
    defBonus: 46,
    critChanceBonus: 0.09,
    accentColor: '#c084fc',
    description: 'เกราะขุนพลเกียรติยศ Lv.30 · ดรอปพร้อมสุ่มออฟชั่นพิเศษจากมอนสเตอร์ Lv.31+',
  },
  lv40: {
    id: 'lv40',
    nameTh: 'ชุดมหาอัศวินสวรรค์ (Lv.40)',
    shortName: 'Set Lv.40',
    requiredLevel: 40,
    minDropMonsterLevel: 41,
    dropChance: 0.035,
    hpBonus: 700,
    atkMultiplier: 1.54,
    defBonus: 68,
    critChanceBonus: 0.12,
    accentColor: '#fbbf24',
    description: 'เกราะศักดิ์สิทธิ์ Lv.40 · ดรอปพร้อมสุ่มออฟชั่นพิเศษจากมอนสเตอร์ Lv.41+',
  },
  lv50: {
    id: 'lv50',
    nameTh: 'ชุดเทพเซราฟิมนิรันดร์ (Lv.50)',
    shortName: 'Set Lv.50',
    requiredLevel: 50,
    minDropMonsterLevel: 50,
    dropChance: 0.04,
    hpBonus: 1020,
    atkMultiplier: 1.74,
    defBonus: 96,
    critChanceBonus: 0.16,
    accentColor: '#fb7185',
    description: 'สุดยอดศาสตราวุธแห่งเซราฟิม Lv.50 · ดรอปพร้อมออฟชั่นพิเศษระดับสูงจากบอส Lv.50+',
  },
};

const TIER_RANK: Record<ArmorSetTier, number> = {
  lv1: 1,
  lv10: 2,
  lv20: 3,
  lv30: 4,
  lv40: 5,
  lv50: 6,
};

export const PIECE_STAT_SHARE: Record<GearPieceSlot, { hp: number; atk: number; def: number; crit: number }> = {
  helm: { hp: 0.14, atk: 0.06, def: 0.17, crit: 0.08 },
  armor: { hp: 0.30, atk: 0.08, def: 0.34, crit: 0.10 },
  arms: { hp: 0.12, atk: 0.14, def: 0.13, crit: 0.16 },
  boots: { hp: 0.14, atk: 0.05, def: 0.16, crit: 0.10 },
  ring: { hp: 0.14, atk: 0.15, def: 0.10, crit: 0.30 },
  neck: { hp: 0.16, atk: 0.12, def: 0.10, crit: 0.26 },
  sword: { hp: 0.0, atk: 0.40, def: 0.0, crit: 0.0 },
  bow: { hp: 0.0, atk: 0.40, def: 0.0, crit: 0.0 },
  orb: { hp: 0.0, atk: 0.40, def: 0.0, crit: 0.0 },
  dagger: { hp: 0.0, atk: 0.40, def: 0.0, crit: 0.0 },
};

const TIER_UPGRADE_SCALE: Record<ArmorSetTier, number> = {
  lv1: 0.72,
  lv10: 1.18,
  lv20: 1.72,
  lv30: 2.38,
  lv40: 3.15,
  lv50: 4.10,
};

export const UPGRADE_SUCCESS_RATES: readonly number[] = [
  1.0,  // 0 -> +1
  1.0,  // 1 -> +2
  1.0,  // 2 -> +3
  1.0,  // 3 -> +4
  1.0,  // 4 -> +5
  0.80, // 5 -> +6
  0.75, // 6 -> +7
  0.60, // 7 -> +8
  0.50, // 8 -> +9
  0.40, // 9 -> +10
  0.35, // 10 -> +11
  0.30, // 11 -> +12
  0.20, // 12 -> +13
  0.10, // 13 -> +14
  0.05, // 14 -> +15
];

export interface UpgradeAttemptOutcome {
  outcome: 'success' | 'no_change' | 'downgrade_1' | 'downgrade_2' | 'damaged';
  nextLevel: number;
  protectedByStone: boolean;
}

export type UpgradeOutcome = UpgradeAttemptOutcome['outcome'];

export function clampUpgradeLevel(val: unknown): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return 0;
  return Math.min(MAX_UPGRADE_LEVEL, Math.max(0, Math.round(val)));
}

export function rollUpgradeAttempt(
  currentLevel: number,
  stoneType: UpgradeStoneType,
): UpgradeAttemptOutcome {
  const lv = Math.max(0, Math.min(MAX_UPGRADE_LEVEL - 1, Math.round(currentLevel)));
  if (stoneType === 'super') {
    return { outcome: 'success', nextLevel: lv + 1, protectedByStone: false };
  }
  const rate = UPGRADE_SUCCESS_RATES[lv] ?? 0.05;
  if (Math.random() < rate) {
    return { outcome: 'success', nextLevel: lv + 1, protectedByStone: false };
  }
  if (stoneType === 'high') {
    return { outcome: 'no_change', nextLevel: lv, protectedByStone: true };
  }
  const failRoll = Math.random();
  if (failRoll < 0.80) {
    return { outcome: 'no_change', nextLevel: lv, protectedByStone: false };
  }
  if (failRoll < 0.95) {
    return { outcome: 'downgrade_1', nextLevel: Math.max(0, lv - 1), protectedByStone: false };
  }
  if (failRoll < 0.99) {
    return { outcome: 'downgrade_2', nextLevel: Math.max(0, lv - 2), protectedByStone: false };
  }
  return { outcome: 'damaged', nextLevel: 0, protectedByStone: false };
}

export function getPieceUpgradeStatBonus(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel: number,
): { atk: number; def: number; hp: number; crit: number } {
  const lv = Math.max(0, Math.min(MAX_UPGRADE_LEVEL, Math.round(upgradeLevel)));
  if (lv <= 0) return { atk: 0, def: 0, hp: 0, crit: 0 };
  const tierScale = TIER_UPGRADE_SCALE[tier];
  const milestone = lv >= 13 ? 1.42 : lv >= 8 ? 1.24 : lv >= 6 ? 1.12 : 1.0;
  const eff = (lv + Math.max(0, lv - 5) * 0.55 + Math.max(0, lv - 10) * 0.95) * tierScale * milestone;

  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') {
    return {
      atk: Math.round(eff * 2.9),
      def: 0,
      hp: 0,
      crit: Number((lv * 0.002).toFixed(4)),
    };
  }
  if (piece === 'ring') {
    return {
      atk: Math.round(eff * 1.15),
      def: Math.round(eff * 0.45),
      hp: Math.round(eff * 5.2),
      crit: Number((lv * 0.0025).toFixed(4)),
    };
  }
  if (piece === 'neck') {
    return {
      atk: Math.round(eff * 0.95),
      def: Math.round(eff * 0.55),
      hp: Math.round(eff * 6.5),
      crit: Number((lv * 0.002).toFixed(4)),
    };
  }
  const slotWeight = piece === 'armor' ? 1.42 : 0.88;
  return {
    atk: Math.round(eff * 0.35 * slotWeight),
    def: Math.round(eff * 1.15 * slotWeight),
    hp: Math.round(eff * 8.2 * slotWeight),
    crit: Number((lv * 0.001).toFixed(4)),
  };
}

export interface GearPieceStatBreakdown {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  requiredLevel: number;
  baseHp: number;
  baseDef: number;
  baseAtkPct: number;
  baseCritPct: number;
  stanceAtkPct: number;
  upgradeHp: number;
  upgradeAtk: number;
  upgradeDef: number;
  upgradeCritPct: number;
  totalHp: number;
  totalDef: number;
  totalCritPct: number;
}

export function getGearPieceStatBreakdown(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel = 0,
): GearPieceStatBreakdown {
  const def = ARMOR_SET_DEFS[tier];
  const share = PIECE_STAT_SHARE[piece];
  const lv = clampUpgradeLevel(upgradeLevel);
  const upg = getPieceUpgradeStatBonus(tier, piece, lv);
  const baseHp = Number((def.hpBonus * share.hp).toFixed(1));
  const baseDef = Number((def.defBonus * share.def).toFixed(1));
  const baseAtkPct = Number(((def.atkMultiplier - 1) * share.atk * 100).toFixed(1));
  const baseCritPct = Number((def.critChanceBonus * share.crit * 100).toFixed(1));
  const stanceAtkPct = piece === 'sword' ? 9 : piece === 'dagger' ? 10 : piece === 'orb' ? 8 : piece === 'bow' ? 5 : 0;
  const upgradeCritPct = Number((upg.crit * 100).toFixed(1));

  return {
    tier,
    piece,
    upgradeLevel: lv,
    requiredLevel: def.requiredLevel,
    baseHp,
    baseDef,
    baseAtkPct,
    baseCritPct,
    stanceAtkPct,
    upgradeHp: upg.hp,
    upgradeAtk: upg.atk,
    upgradeDef: upg.def,
    upgradeCritPct,
    totalHp: Number((baseHp + upg.hp).toFixed(1)),
    totalDef: Number((baseDef + upg.def).toFixed(1)),
    totalCritPct: Number((baseCritPct + upgradeCritPct).toFixed(1)),
  };
}

export function upgradeLevelToVisualTier(level: number): UpgradeVisualTier {
  if (level >= 15) return 15;
  if (level >= 13) return 13;
  if (level >= 8) return 8;
  if (level >= 6) return 6;
  return 0;
}

export function getEquippedGearInstance(
  piece: GearPieceSlot,
  equippedGear: EquippedGearMap,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): GearPieceInstance | null {
  const slotTier = equippedGear[piece];
  if (slotTier === 'none' || !gearItems || gearItems.length === 0) return null;
  const targetId = equippedGearIds?.[piece];
  if (targetId) {
    const byId = gearItems.find(
      (item) => item.id === targetId && item.piece === piece && item.tier === slotTier && item.count > 0,
    );
    if (byId) return byId;
  }
  return (
    gearItems.find((item) => item.piece === piece && item.tier === slotTier && item.count > 0) ?? null
  );
}

export function getActiveWeaponUpgradeTier(
  weaponMode: WeaponMode,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): UpgradeVisualTier {
  const slot: GearPieceSlot = weaponMode === 'bow' ? 'bow' : weaponMode === 'orb' ? 'orb' : weaponMode === 'dagger' ? 'dagger' : 'sword';
  const tier = equippedGear[slot];
  if (tier === 'none') return 0;
  const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
  if (eqInst) {
    return upgradeLevelToVisualTier(eqInst.upgradeLevel);
  }
  if (!upgradeLevels) return 0;
  return upgradeLevelToVisualTier(upgradeLevels[tier]?.[slot] ?? 0);
}

export function getArmorSetButterflyTier(
  armorEquipped: boolean,
  equippedGear: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
): UpgradeVisualTier {
  if (!armorEquipped) return 0;
  let minLevel = Infinity;
  for (const slot of ARMOR_BODY_SLOTS) {
    const tier = equippedGear[slot];
    if (tier === 'none') return 0;
    const eqInst = getEquippedGearInstance(slot, equippedGear, gearItems, equippedGearIds);
    const lv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[tier]?.[slot] ?? 0);
    if (lv < minLevel) minLevel = lv;
  }
  return upgradeLevelToVisualTier(Number.isFinite(minLevel) ? minLevel : 0);
}

export function createEmptyPieceRecord<T extends number>(
  fillValue: T,
): Record<ArmorSetTier, Record<GearPieceSlot, number>> {
  const makeRow = () => ({
    helm: fillValue,
    armor: fillValue,
    arms: fillValue,
    boots: fillValue,
    ring: fillValue,
    neck: fillValue,
    sword: fillValue,
    bow: fillValue,
    orb: fillValue,
    dagger: fillValue,
  });
  return {
    lv1: makeRow(),
    lv10: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv20: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv30: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv40: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
    lv50: { helm: 0, armor: 0, arms: 0, boots: 0, ring: 0, neck: 0, sword: 0, bow: 0, orb: 0, dagger: 0 },
  };
}

export function createInitialPieceCounts(
  lv1SetCount = 1,
  characterClass?: StarterCharacterClass,
): GearPieceCounts {
  const cnt = Math.max(1, Math.round(lv1SetCount));
  const counts = createEmptyPieceRecord(cnt);
  if (characterClass) {
    const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
    counts.lv1.sword = primaryWeapon === 'sword' ? cnt : 0;
    counts.lv1.bow = primaryWeapon === 'bow' ? cnt : 0;
    counts.lv1.orb = primaryWeapon === 'orb' ? cnt : 0;
    counts.lv1.dagger = primaryWeapon === 'dagger' ? cnt : 0;
  }
  return counts;
}

export function createInitialUpgradeLevels(): GearUpgradeLevels {
  const zero = () => ({
    helm: 0,
    armor: 0,
    arms: 0,
    boots: 0,
    ring: 0,
    neck: 0,
    sword: 0,
    bow: 0,
    orb: 0,
    dagger: 0,
  });
  return {
    lv1: zero(),
    lv10: zero(),
    lv20: zero(),
    lv30: zero(),
    lv40: zero(),
    lv50: zero(),
  };
}

export function getDominantArmorTier(gear: EquippedGearMap): ArmorSetTier {
  const slots: readonly GearPieceSlot[] = [
    'armor',
    'helm',
    'boots',
    'arms',
    'sword',
    'bow',
    'orb',
    'dagger',
    'ring',
    'neck',
  ];
  let best: ArmorSetTier = 'lv1';
  let bestRank = 0;
  for (const s of slots) {
    const t = gear[s];
    if (t !== 'none' && TIER_RANK[t] > bestRank) {
      bestRank = TIER_RANK[t];
      best = t;
    }
  }
  return best;
}

// ============================================================================
// Manual Stat Allocation System (ระบบอัพสเตตัสด้วยตัวเอง)
// ============================================================================

export function getTotalStatPointsForLevel(level: number): number {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  return (lv - 1) * STAT_POINTS_PER_LEVEL;
}

export function getSpentStatPoints(stats?: Partial<AllocatedStats> | null): number {
  if (!stats) return 0;
  return (
    Math.max(0, Math.floor(stats.str ?? 0)) +
    Math.max(0, Math.floor(stats.agi ?? 0)) +
    Math.max(0, Math.floor(stats.int ?? 0)) +
    Math.max(0, Math.floor(stats.vit ?? 0))
  );
}

export function getAvailableStatPoints(
  level: number,
  stats?: Partial<AllocatedStats> | null,
): number {
  return Math.max(0, getTotalStatPointsForLevel(level) - getSpentStatPoints(stats));
}

export function sanitizeAllocatedStats(raw: unknown, level: number): AllocatedStats {
  const maxTotal = getTotalStatPointsForLevel(level);
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const clamp = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(maxTotal, Math.floor(v))) : 0;
  let str = clamp(src.str);
  let agi = clamp(src.agi);
  let int = clamp(src.int);
  let vit = clamp(src.vit);

  // If total ever exceeds level budget (e.g. level changed), scale down proportionally
  let total = str + agi + int + vit;
  if (total > maxTotal && total > 0) {
    const ratio = maxTotal / total;
    str = Math.floor(str * ratio);
    agi = Math.floor(agi * ratio);
    int = Math.floor(int * ratio);
    vit = Math.floor(vit * ratio);
    total = str + agi + int + vit;
    while (total > maxTotal) {
      if (vit > 0) vit -= 1;
      else if (int > 0) int -= 1;
      else if (agi > 0) agi -= 1;
      else if (str > 0) str -= 1;
      total -= 1;
    }
  }

  return { str, agi, int, vit };
}

// ============================================================================
// Equipment Special Options System (ออฟชั่นพิเศษของอุปกรณ์ ดร็อปจากมอนสเตอร์)
// ============================================================================

export function makeSpecialOptionKey(tier: ArmorSetTier, piece: GearPieceSlot): string {
  return `${tier}:${piece}`;
}

export const SPECIAL_OPTION_RARITY_META: Record<
  SpecialOptionRarity,
  { labelTh: string; colorHex: string; badgeBg: string; weightScore: number }
> = {
  common: {
    labelTh: 'ทั่วไป',
    colorHex: '#e2e8f0',
    badgeBg: 'rgba(148,163,184,0.18)',
    weightScore: 1,
  },
  rare: {
    labelTh: 'หายาก',
    colorHex: '#38bdf8',
    badgeBg: 'rgba(56,189,248,0.2)',
    weightScore: 2,
  },
  epic: {
    labelTh: 'มหากาพย์',
    colorHex: '#c084fc',
    badgeBg: 'rgba(192,132,252,0.22)',
    weightScore: 3.5,
  },
  legendary: {
    labelTh: 'ตำนาน',
    colorHex: '#fbbf24',
    badgeBg: 'rgba(251,191,36,0.24)',
    weightScore: 5.5,
  },
};

export function formatSpecialOptionTh(opt: GearSpecialOption): string {
  switch (opt.stat) {
    case 'atk_flat':
      return `พลังโจมตี +${opt.value}`;
    case 'atk_pct':
      return `พลังโจมตี +${opt.value}%`;
    case 'def_flat':
      return `พลังป้องกัน +${opt.value}`;
    case 'def_pct':
      return `พลังป้องกัน +${opt.value}%`;
    case 'hp_flat':
      return `HP สูงสุด +${opt.value}`;
    case 'crit_rate':
      return `อัตราคริ +${opt.value}%`;
    case 'crit_dmg':
      return `ความแรงคริ +${opt.value}%`;
    case 'skill_dmg':
      return `ความแรงสกิล +${opt.value}%`;
    case 'lifesteal':
      return `ดูดเลือด +${opt.value}%`;
    case 'str':
      return `STR +${opt.value}`;
    case 'agi':
      return `AGI +${opt.value}`;
    case 'int':
      return `INT +${opt.value}`;
    case 'vit':
      return `VIT +${opt.value}`;
  }
}

const WEAPON_OPTION_POOL: readonly SpecialOptionStatKey[] = [
  'atk_flat',
  'atk_pct',
  'crit_rate',
  'crit_dmg',
  'skill_dmg',
  'lifesteal',
  'str',
  'agi',
  'int',
];

const ARMOR_OPTION_POOL: readonly SpecialOptionStatKey[] = [
  'hp_flat',
  'def_flat',
  'def_pct',
  'vit',
  'str',
  'agi',
  'int',
  'skill_dmg',
];

const ACCESSORY_OPTION_POOL: readonly SpecialOptionStatKey[] = [
  'atk_pct',
  'crit_rate',
  'crit_dmg',
  'skill_dmg',
  'lifesteal',
  'hp_flat',
  'def_pct',
  'str',
  'agi',
  'int',
  'vit',
];

const VALID_SPECIAL_STATS = new Set<SpecialOptionStatKey>([
  'atk_flat',
  'atk_pct',
  'def_flat',
  'def_pct',
  'hp_flat',
  'crit_rate',
  'crit_dmg',
  'skill_dmg',
  'lifesteal',
  'str',
  'agi',
  'int',
  'vit',
]);

const VALID_SPECIAL_RARITIES = new Set<SpecialOptionRarity>([
  'common',
  'rare',
  'epic',
  'legendary',
]);

export function scoreSpecialOptions(options?: readonly GearSpecialOption[] | null): number {
  if (!options || options.length === 0) return 0;
  let score = options.length * 10;
  for (const opt of options) {
    const r = SPECIAL_OPTION_RARITY_META[opt.rarity]?.weightScore ?? 1;
    score += r * 8 + opt.value * 0.15;
  }
  return score;
}

export function getHighestSpecialOptionRarity(
  options?: readonly GearSpecialOption[] | null,
): SpecialOptionRarity | null {
  if (!options || options.length === 0) return null;
  const order: Record<SpecialOptionRarity, number> = {
    common: 1,
    rare: 2,
    epic: 3,
    legendary: 4,
  };
  let best: SpecialOptionRarity = 'common';
  for (const o of options) {
    if (order[o.rarity] > order[best]) best = o.rarity;
  }
  return best;
}

function rollSingleOptionValue(
  stat: SpecialOptionStatKey,
  tierRank: number,
  rarity: SpecialOptionRarity,
): number {
  const rarityMult =
    rarity === 'legendary' ? 1.85 : rarity === 'epic' ? 1.45 : rarity === 'rare' ? 1.18 : 0.9;
  const jitter = 0.88 + Math.random() * 0.24;

  switch (stat) {
    case 'atk_flat':
      return Math.max(4, Math.round((6 + tierRank * 7.5) * rarityMult * jitter));
    case 'atk_pct':
      return Math.max(2, Math.min(18, Math.round((2 + tierRank * 1.1) * rarityMult * jitter)));
    case 'def_flat':
      return Math.max(3, Math.round((4 + tierRank * 4.2) * rarityMult * jitter));
    case 'def_pct':
      return Math.max(2, Math.min(18, Math.round((2 + tierRank * 1.15) * rarityMult * jitter)));
    case 'hp_flat':
      return Math.max(30, Math.round((36 + tierRank * 48) * rarityMult * jitter));
    case 'crit_rate':
      return Math.max(1, Math.min(12, Math.round((1.4 + tierRank * 0.7) * rarityMult * jitter)));
    case 'crit_dmg':
      return Math.max(4, Math.min(30, Math.round((4 + tierRank * 2.1) * rarityMult * jitter)));
    case 'skill_dmg':
      return Math.max(3, Math.min(24, Math.round((3 + tierRank * 1.55) * rarityMult * jitter)));
    case 'lifesteal':
      return Math.max(1, Math.min(6, Math.round((0.8 + tierRank * 0.35) * rarityMult * jitter)));
    case 'str':
    case 'agi':
    case 'int':
    case 'vit':
      return Math.max(2, Math.min(24, Math.round((2 + tierRank * 1.75) * rarityMult * jitter)));
  }
}

export function rollSpecialOptionsForGearDrop(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  monsterLevel: number,
  isBoss = false,
): GearSpecialOption[] {
  const tierRank = TIER_RANK[tier];
  const optionCount = isBoss
    ? Math.random() < 0.62
      ? 3
      : 2
    : Math.random() < 0.14 + Math.min(0.22, monsterLevel * 0.004)
      ? 2
      : 1;

  const pool =
    piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger'
      ? [...WEAPON_OPTION_POOL]
      : piece === 'ring' || piece === 'neck'
        ? [...ACCESSORY_OPTION_POOL]
        : [...ARMOR_OPTION_POOL];

  const chosen: GearSpecialOption[] = [];
  for (let i = 0; i < optionCount && pool.length > 0; i++) {
    const idx = Math.floor(Math.random() * pool.length);
    const stat = pool.splice(idx, 1)[0];

    const r = Math.random();
    let rarity: SpecialOptionRarity;
    if (isBoss) {
      if (r < 0.24) rarity = 'legendary';
      else if (r < 0.62) rarity = 'epic';
      else rarity = 'rare';
    } else {
      const highTierBoost = Math.min(0.14, tierRank * 0.02);
      if (r < 0.05 + highTierBoost * 0.5) rarity = 'legendary';
      else if (r < 0.22 + highTierBoost) rarity = 'epic';
      else if (r < 0.58 + highTierBoost) rarity = 'rare';
      else rarity = 'common';
    }

    chosen.push({
      stat,
      value: rollSingleOptionValue(stat, tierRank, rarity),
      rarity,
    });
  }

  return chosen;
}

export function sanitizeSingleSpecialOptionsList(raw: unknown): GearSpecialOption[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const cleanList: GearSpecialOption[] = [];
  for (const item of raw.slice(0, 3)) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const stat = rec.stat as SpecialOptionStatKey;
    const rarity = rec.rarity as SpecialOptionRarity;
    const value = rec.value;
    if (
      !VALID_SPECIAL_STATS.has(stat) ||
      !VALID_SPECIAL_RARITIES.has(rarity) ||
      typeof value !== 'number' ||
      !Number.isFinite(value)
    ) {
      continue;
    }
    cleanList.push({
      stat,
      rarity,
      value: Math.max(1, Math.min(1200, Math.round(value))),
    });
  }
  return cleanList.length > 0 ? cleanList : undefined;
}

export function cloneGearSpecialOptionsList(
  opts?: readonly GearSpecialOption[] | null,
): GearSpecialOption[] | undefined {
  if (!opts || opts.length === 0) return undefined;
  return opts.map((o) => ({ stat: o.stat, value: o.value, rarity: o.rarity }));
}

export function getSpecialOptionsSignature(opts?: readonly GearSpecialOption[] | null): string {
  if (!opts || opts.length === 0) return '';
  return opts
    .map((o) => `${o.stat}:${o.rarity}:${o.value}`)
    .sort()
    .join('|');
}

export function createGearInstanceId(prefix = 'g'): string {
  const rand = Math.random().toString(36).slice(2, 7);
  const ts = Date.now().toString(36).slice(-5);
  return `${prefix}_${ts}_${rand}`.replace(/[^-a-zA-Z0-9_]/g, '_').slice(0, 48);
}

export function sanitizeGearItems(raw: unknown): GearPieceInstance[] {
  if (!Array.isArray(raw)) return [];
  const out: GearPieceInstance[] = [];
  const seenIds = new Set<string>();
  const now = Date.now();
  for (const entry of raw) {
    if (out.length >= 220) break;
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    if (!isValidArmorSetTier(rec.tier)) continue;
    const piece = rec.piece as GearPieceSlot;
    if (!GEAR_PIECE_ORDER.includes(piece)) continue;
    const rawExpiresAt =
      typeof rec.expiresAt === 'number' && Number.isFinite(rec.expiresAt) && rec.expiresAt > 0
        ? Math.round(rec.expiresAt)
        : undefined;
    if (rawExpiresAt !== undefined && rawExpiresAt <= now) {
      continue;
    }
    const rawId = typeof rec.id === 'string' ? rec.id.replace(/[^-a-zA-Z0-9_]/g, '_').slice(0, 48) : '';
    let id = rawId.length >= 1 ? rawId : createGearInstanceId('g');
    while (seenIds.has(id)) {
      id = createGearInstanceId('g');
    }
    seenIds.add(id);
    const upgradeLevel = clampUpgradeLevel(rec.upgradeLevel);
    const count =
      typeof rec.count === 'number' && Number.isFinite(rec.count)
        ? Math.max(1, Math.min(999, Math.round(rec.count)))
        : 1;
    const specialOptions = sanitizeSingleSpecialOptionsList(rec.specialOptions);
    out.push({
      id,
      tier: rec.tier,
      piece,
      upgradeLevel,
      ...(specialOptions ? { specialOptions } : {}),
      count,
      ...(rawExpiresAt !== undefined ? { expiresAt: rawExpiresAt } : {}),
    });
  }
  return out;
}

export function sanitizeEquippedGearIds(
  raw: unknown,
  gearItems: readonly GearPieceInstance[],
): EquippedGearIdsMap {
  if (!raw || typeof raw !== 'object') return {};
  const src = raw as Record<string, unknown>;
  const out: EquippedGearIdsMap = {};
  for (const piece of GEAR_PIECE_ORDER) {
    const val = src[piece];
    if (typeof val !== 'string' || val.length === 0) continue;
    const match = gearItems.find((item) => item.id === val && item.piece === piece && item.count > 0);
    if (match) {
      out[piece] = match.id;
    }
  }
  return out;
}

export function createInitialGearItems(
  characterClass: StarterCharacterClass = 'knight',
): { gearItems: GearPieceInstance[]; equippedGearIds: EquippedGearIdsMap } {
  const primaryWeapon = getClassPrimaryWeaponSlot(characterClass);
  const starterSlots: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', primaryWeapon];
  const gearItems: GearPieceInstance[] = [];
  const equippedGearIds: EquippedGearIdsMap = {};
  for (const piece of starterSlots) {
    const id = `starter_lv1_${piece}`;
    gearItems.push({
      id,
      tier: 'lv1',
      piece,
      upgradeLevel: 0,
      count: 1,
    });
    equippedGearIds[piece] = id;
  }
  gearItems.push({
    id: `reward_1d_lv1_${primaryWeapon}`,
    tier: 'lv1',
    piece: primaryWeapon,
    upgradeLevel: MAX_UPGRADE_LEVEL,
    count: 1,
    expiresAt: Date.now() + ONE_DAY_MS,
  });
  return { gearItems, equippedGearIds };
}

export function reconcileGearInventory(params: {
  pieceCounts: GearPieceCounts;
  gearUpgradeLevels: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  equippedGear: EquippedGearMap;
  rawGearItems?: unknown;
  rawEquippedGearIds?: unknown;
  characterClass?: StarterCharacterClass;
}): {
  gearItems: GearPieceInstance[];
  equippedGearIds: EquippedGearIdsMap;
  pieceCounts: GearPieceCounts;
  gearUpgradeLevels: GearUpgradeLevels;
  gearSpecialOptions: GearSpecialOptionsMap;
} {
  const {
    pieceCounts,
    gearUpgradeLevels,
    gearSpecialOptions,
    equippedGear,
    rawGearItems,
    rawEquippedGearIds,
  } = params;

  const now = Date.now();
  const expiredRawIdsByPiece = new Set<GearPieceSlot>();
  if (Array.isArray(rawGearItems) && rawEquippedGearIds && typeof rawEquippedGearIds === 'object') {
    const rawEqMap = rawEquippedGearIds as Record<string, unknown>;
    for (const piece of GEAR_PIECE_ORDER) {
      const eqIdVal = rawEqMap[piece];
      if (typeof eqIdVal !== 'string' || eqIdVal.length === 0) continue;
      const foundRaw = rawGearItems.find(
        (entry) =>
          entry &&
          typeof entry === 'object' &&
          (entry as Record<string, unknown>).id === eqIdVal &&
          isGearItemExpired(entry as Pick<GearPieceInstance, 'expiresAt'>, now),
      );
      if (foundRaw) {
        expiredRawIdsByPiece.add(piece);
      }
    }
  }

  let gearItems = sanitizeGearItems(rawGearItems).filter((item) => !isGearItemExpired(item, now));
  const hasExplicitGearItems = Array.isArray(rawGearItems) && gearItems.length > 0;

  // Migrate legacy saves (pieceCounts + gearUpgradeLevels + gearSpecialOptions) when gearItems isn't stored yet
  if (!hasExplicitGearItems) {
    gearItems = [];
    for (const tier of ARMOR_SET_ORDER) {
      for (const piece of GEAR_PIECE_ORDER) {
        const cnt = Math.max(0, Math.min(999, Math.round(pieceCounts[tier]?.[piece] ?? 0)));
        if (cnt <= 0) continue;
        const legacyUpg = clampUpgradeLevel(gearUpgradeLevels[tier]?.[piece] ?? 0);
        const legacyOpts = cloneGearSpecialOptionsList(
          gearSpecialOptions?.[makeSpecialOptionKey(tier, piece)],
        );
        const isEquippedThisTier = equippedGear[piece] === tier;
        if (isEquippedThisTier) {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: 1,
          });
          if (cnt > 1) {
            gearItems.push({
              id: `mig_${tier}_${piece}_spare`,
              tier,
              piece,
              upgradeLevel: 0,
              count: cnt - 1,
            });
          }
        } else if (cnt > 1 && (legacyUpg > 0 || Boolean(legacyOpts))) {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: 1,
          });
          gearItems.push({
            id: `mig_${tier}_${piece}_spare`,
            tier,
            piece,
            upgradeLevel: 0,
            count: cnt - 1,
          });
        } else {
          gearItems.push({
            id: `mig_${tier}_${piece}`,
            tier,
            piece,
            upgradeLevel: legacyUpg,
            ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
            count: cnt,
          });
        }
      }
    }
  }

  // Ensure any pieceCounts entries missing from gearItems are accounted for (only when migrating / fallback)
  const equippedGearIds = sanitizeEquippedGearIds(rawEquippedGearIds, gearItems);
  const usedIds = new Set(gearItems.map((g) => g.id));

  for (const piece of GEAR_PIECE_ORDER) {
    const eqTier = equippedGear[piece];
    if (eqTier === 'none') {
      delete equippedGearIds[piece];
      continue;
    }

    let eqItem = equippedGearIds[piece]
      ? gearItems.find(
          (g) => g.id === equippedGearIds[piece] && g.piece === piece && g.tier === eqTier && g.count > 0,
        )
      : undefined;

    if (!eqItem) {
      const candidates = gearItems
        .filter((g) => g.piece === piece && g.tier === eqTier && g.count > 0)
        .sort((a, b) => {
          if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
          return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
        });
      eqItem = candidates[0];
    }

    if (!eqItem && expiredRawIdsByPiece.has(piece)) {
      // The equipped item expired and no non-expired item of this tier remains: unequip instead of synthesizing
      equippedGear[piece] = 'none';
      delete equippedGearIds[piece];
      continue;
    }

    if (!eqItem) {
      let newId = `sync_${eqTier}_${piece}`;
      while (usedIds.has(newId)) {
        newId = createGearInstanceId('sync');
      }
      usedIds.add(newId);
      const legacyOpts = cloneGearSpecialOptionsList(
        gearSpecialOptions?.[makeSpecialOptionKey(eqTier, piece)],
      );
      eqItem = {
        id: newId,
        tier: eqTier,
        piece,
        upgradeLevel: clampUpgradeLevel(gearUpgradeLevels[eqTier]?.[piece] ?? 0),
        ...(legacyOpts ? { specialOptions: legacyOpts } : {}),
        count: 1,
      };
      gearItems.push(eqItem);
    }

    // Keep the equipped item strictly count: 1 so equipping/upgrading/selling never touches spares
    if (eqItem.count > 1) {
      eqItem.count -= 1;
      let splitId = createGearInstanceId('eq');
      while (usedIds.has(splitId)) {
        splitId = createGearInstanceId('eq');
      }
      usedIds.add(splitId);
      const clonedOpts = cloneGearSpecialOptionsList(eqItem.specialOptions);
      const splitItem: GearPieceInstance = {
        id: splitId,
        tier: eqItem.tier,
        piece: eqItem.piece,
        upgradeLevel: eqItem.upgradeLevel,
        ...(clonedOpts ? { specialOptions: clonedOpts } : {}),
        count: 1,
        ...(typeof eqItem.expiresAt === 'number' && eqItem.expiresAt > 0
          ? { expiresAt: eqItem.expiresAt }
          : {}),
      };
      gearItems.push(splitItem);
      equippedGearIds[piece] = splitItem.id;
    } else {
      equippedGearIds[piece] = eqItem.id;
    }
  }

  // Merge identical unequipped items to keep array compact & within Firestore limits
  const equippedIdSet = new Set(Object.values(equippedGearIds).filter((v): v is string => Boolean(v)));
  const mergedItems: GearPieceInstance[] = [];
  const mergeBucket = new Map<string, GearPieceInstance>();

  for (const item of gearItems) {
    if (item.count <= 0 || isGearItemExpired(item, now)) continue;
    const cleanOpts = cloneGearSpecialOptionsList(item.specialOptions);
    const cleanExpiresAt =
      typeof item.expiresAt === 'number' && Number.isFinite(item.expiresAt) && item.expiresAt > 0
        ? Math.round(item.expiresAt)
        : undefined;
    const normalized: GearPieceInstance = {
      id: item.id,
      tier: item.tier,
      piece: item.piece,
      upgradeLevel: clampUpgradeLevel(item.upgradeLevel),
      ...(cleanOpts ? { specialOptions: cleanOpts } : {}),
      count: Math.max(1, Math.min(999, Math.round(item.count))),
      ...(cleanExpiresAt !== undefined ? { expiresAt: cleanExpiresAt } : {}),
    };

    if (equippedIdSet.has(normalized.id)) {
      normalized.count = 1;
      mergedItems.push(normalized);
      continue;
    }

    const expSig = normalized.expiresAt ? String(normalized.expiresAt) : 'perm';
    const sig = `${normalized.tier}|${normalized.piece}|${normalized.upgradeLevel}|${expSig}|${getSpecialOptionsSignature(normalized.specialOptions)}`;
    const existingBucket = mergeBucket.get(sig);
    if (existingBucket) {
      existingBucket.count = Math.min(999, existingBucket.count + normalized.count);
    } else {
      mergeBucket.set(sig, normalized);
      mergedItems.push(normalized);
    }
  }

  const finalItems = mergedItems.slice(0, 220);

  // Recompute backward-compatible summary maps from finalItems
  const nextPieceCounts: GearPieceCounts = createEmptyPieceRecord(0);
  nextPieceCounts.lv1 = {
    helm: 0,
    armor: 0,
    arms: 0,
    boots: 0,
    ring: 0,
    neck: 0,
    sword: 0,
    bow: 0,
    orb: 0,
    dagger: 0,
  };
  const nextUpgradeLevels: GearUpgradeLevels = createInitialUpgradeLevels();
  const nextSpecialOptions: GearSpecialOptionsMap = {};

  for (const item of finalItems) {
    nextPieceCounts[item.tier][item.piece] = Math.min(
      999,
      (nextPieceCounts[item.tier][item.piece] ?? 0) + item.count,
    );
    const isEq = equippedGearIds[item.piece] === item.id;
    if (isEq) {
      nextUpgradeLevels[item.tier][item.piece] = item.upgradeLevel;
      if (item.specialOptions && item.specialOptions.length > 0) {
        nextSpecialOptions[makeSpecialOptionKey(item.tier, item.piece)] = cloneGearSpecialOptionsList(
          item.specialOptions,
        );
      }
    } else {
      const hasEquippedSameTier = equippedGear[item.piece] === item.tier;
      if (!hasEquippedSameTier) {
        if (item.upgradeLevel > (nextUpgradeLevels[item.tier][item.piece] ?? 0)) {
          nextUpgradeLevels[item.tier][item.piece] = item.upgradeLevel;
        }
        if (item.specialOptions && item.specialOptions.length > 0) {
          const key = makeSpecialOptionKey(item.tier, item.piece);
          if (scoreSpecialOptions(item.specialOptions) > scoreSpecialOptions(nextSpecialOptions[key])) {
            nextSpecialOptions[key] = cloneGearSpecialOptionsList(item.specialOptions);
          }
        }
      }
    }
  }

  return {
    gearItems: finalItems,
    equippedGearIds,
    pieceCounts: nextPieceCounts,
    gearUpgradeLevels: nextUpgradeLevels,
    gearSpecialOptions: nextSpecialOptions,
  };
}

export function sanitizeGearSpecialOptions(raw: unknown): GearSpecialOptionsMap {
  if (!raw || typeof raw !== 'object') return {};
  const out: GearSpecialOptionsMap = {};
  const entries = Object.entries(raw as Record<string, unknown>);
  for (const [key, val] of entries) {
    if (Object.keys(out).length >= 54) break;
    const parts = key.split(':');
    if (parts.length !== 2) continue;
    if (!isValidArmorSetTier(parts[0]) || !GEAR_PIECE_ORDER.includes(parts[1] as GearPieceSlot)) {
      continue;
    }
    const cleanList = sanitizeSingleSpecialOptionsList(val);
    if (cleanList && cleanList.length > 0) {
      out[key] = cleanList;
    }
  }
  return out;
}

export interface RolledGearPieceDrop {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradePlus: number;
  specialOptions: GearSpecialOption[];
}

/**
 * Monster equipment drops with random enhancement (+1 to +3) AND random Special Options (ออฟชั่นพิเศษ).
 * Bosses have substantially higher drop chance and roll 2–3 high-rarity Special Options.
 */
export function rollGearPieceDropForMonsterLevel(
  monsterLevel: number,
  isBoss = false,
): RolledGearPieceDrop | null {
  const eligibleTiers = ARMOR_SET_ORDER.filter((tier) => {
    const req = ARMOR_SET_DEFS[tier].requiredLevel;
    return tier === 'lv50' ? monsterLevel >= 50 : monsterLevel > req;
  });
  if (eligibleTiers.length === 0) return null;

  const dropChance = isBoss ? 0.35 : 0.035;
  if (Math.random() >= dropChance) return null;

  const weights = eligibleTiers.map((_, idx) => Math.pow(isBoss ? 2.8 : 2.2, idx));
  const totalW = weights.reduce((a, b) => a + b, 0);
  let r = Math.random() * totalW;
  let chosenTier: ArmorSetTier = eligibleTiers[eligibleTiers.length - 1];
  for (let i = 0; i < eligibleTiers.length; i++) {
    r -= weights[i];
    if (r <= 0) {
      chosenTier = eligibleTiers[i];
      break;
    }
  }

  const piece = GEAR_PIECE_ORDER[Math.floor(Math.random() * GEAR_PIECE_ORDER.length)];
  const upgradePlus = isBoss ? Math.floor(Math.random() * 3) + 2 : Math.floor(Math.random() * 3) + 1;
  const specialOptions = rollSpecialOptionsForGearDrop(chosenTier, piece, monsterLevel, isBoss);
  return { tier: chosenTier, piece, upgradePlus, specialOptions };
}

export type RolledUpgradeStoneKind =
  | 'upgrade_stone_normal'
  | 'upgrade_stone_high'
  | 'upgrade_stone_super';

export function rollUpgradeStoneDrops(isBoss: boolean): RolledUpgradeStoneKind[] {
  const drops: RolledUpgradeStoneKind[] = [];
  if (Math.random() < (isBoss ? 0.25 : 0.012)) {
    drops.push('upgrade_stone_normal');
  }
  if (Math.random() < (isBoss ? 0.08 : 0.004)) {
    drops.push('upgrade_stone_high');
  }
  if (Math.random() < (isBoss ? 0.015 : 0.0005)) {
    drops.push('upgrade_stone_super');
  }
  return drops;
}

export interface LevelMilestoneReward {
  level: number;
  upgradeStonesNormal?: number;
  upgradeStonesHigh?: number;
  upgradeStonesSuper?: number;
  transformScrolls?: number;
  summaryTh: string;
}

export const LEVEL_MILESTONE_REWARDS: readonly LevelMilestoneReward[] = [
  {
    level: 10,
    upgradeStonesNormal: 20,
    summaryTh: 'หินตีบวกธรรมดา x20',
  },
  {
    level: 20,
    upgradeStonesNormal: 20,
    transformScrolls: 3,
    summaryTh: 'หินตีบวกธรรมดา x20, ใบคัมภีร์แปลงร่าง x3',
  },
  {
    level: 30,
    upgradeStonesNormal: 10,
    upgradeStonesHigh: 5,
    summaryTh: 'หินตีบวกธรรมดา x10, หินสกัดระดับสูง x5',
  },
  {
    level: 40,
    upgradeStonesHigh: 3,
    upgradeStonesSuper: 1,
    summaryTh: 'หินสกัดระดับสูง x3, หินซุปเปอร์ x1',
  },
  {
    level: 50,
    upgradeStonesHigh: 5,
    upgradeStonesSuper: 3,
    summaryTh: 'หินสกัดระดับสูง x5, หินซุปเปอร์ x3',
  },
];

export const TRANSFORM_DURATION_SECONDS = 600;
export const TRANSFORM_COOLDOWN_SECONDS = 45;
export const TRANSFORM_REVERT_GUARD_SECONDS = 3;

export interface PlayerCombatStats {
  level: number;
  exp: number;
  expToNext: number;
  maxHp: number;
  atk: number;
  def: number;
  critChance: number;
  critMultiplier: number;
  skillDamageBonus: number;
  lifestealPct: number;
  effectiveStr: number;
  effectiveAgi: number;
  effectiveInt: number;
  effectiveVit: number;
  availableStatPoints: number;
}

export const MAX_PLAYER_LEVEL = 50;

export function getXpRequiredForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  if (clamped <= 8) {
    return Math.round(70 + (clamped - 1) * 45 + Math.pow(clamped - 1, 1.5) * 14) * 2;
  }
  if (clamped <= 25) {
    return Math.round(520 + (clamped - 8) * 155 + Math.pow(clamped - 8, 1.85) * 24) * 2;
  }
  return Math.round(5800 + (clamped - 25) * 520 + Math.pow(clamped - 25, 2.05) * 52) * 2;
}

export function computePlayerStats(
  level: number,
  exp: number,
  armorEquipped: boolean,
  isTransformed: boolean,
  weaponMode: WeaponMode,
  equippedSet: ArmorSetTier = 'lv1',
  equippedGear?: EquippedGearMap,
  upgradeLevels?: GearUpgradeLevels,
  allocatedStats?: AllocatedStats,
  gearSpecialOptions?: GearSpecialOptionsMap,
  gearItems?: readonly GearPieceInstance[] | null,
  equippedGearIds?: EquippedGearIdsMap | null,
  guildLevel = 0,
): PlayerCombatStats {
  const lv = Math.max(1, Math.min(MAX_PLAYER_LEVEL, Math.floor(level)));
  const gearMap: EquippedGearMap = equippedGear ?? {
    helm: armorEquipped ? equippedSet : 'none',
    armor: armorEquipped ? equippedSet : 'none',
    arms: armorEquipped ? equippedSet : 'none',
    boots: armorEquipped ? equippedSet : 'none',
    ring: equippedSet,
    neck: equippedSet,
    sword: weaponMode === 'sword' ? equippedSet : 'none',
    bow: weaponMode === 'bow' ? equippedSet : 'none',
    orb: weaponMode === 'orb' ? equippedSet : 'none',
    dagger: weaponMode === 'dagger' ? equippedSet : 'none',
  };

  let setHpBonus = 0;
  let setDefBonus = 0;
  let setCritBonus = 0;
  let setAtkMultBonus = 0;

  let upgradeHpBonus = 0;
  let upgradeAtkBonus = 0;
  let upgradeDefBonus = 0;
  let upgradeCritBonus = 0;

  // Special option accumulators
  let optAtkFlat = 0;
  let optAtkPct = 0;
  let optDefFlat = 0;
  let optDefPct = 0;
  let optHpFlat = 0;
  let optCritRate = 0;
  let optCritDmg = 0;
  let optSkillDmg = 0;
  let optLifesteal = 0;
  let optStr = 0;
  let optAgi = 0;
  let optInt = 0;
  let optVit = 0;

  for (const piece of GEAR_PIECE_ORDER) {
    const slotTier = gearMap[piece];
    if (slotTier === 'none') continue;
    const isBodyArmorPiece =
      piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots';
    if (isBodyArmorPiece && !armorEquipped) continue;
    if (piece === 'sword' && weaponMode !== 'sword') continue;
    if (piece === 'bow' && weaponMode !== 'bow') continue;
    if (piece === 'orb' && weaponMode !== 'orb') continue;
    if (piece === 'dagger' && weaponMode !== 'dagger') continue;

    const eqInst = getEquippedGearInstance(piece, gearMap, gearItems, equippedGearIds);
    const def = ARMOR_SET_DEFS[slotTier];
    const share = PIECE_STAT_SHARE[piece];
    setHpBonus += def.hpBonus * share.hp;
    setDefBonus += def.defBonus * share.def;
    setCritBonus += def.critChanceBonus * share.crit;
    setAtkMultBonus += (def.atkMultiplier - 1) * share.atk;

    const upgLv = eqInst ? eqInst.upgradeLevel : (upgradeLevels?.[slotTier]?.[piece] ?? 0);
    if (upgLv > 0) {
      const bonus = getPieceUpgradeStatBonus(slotTier, piece, upgLv);
      upgradeHpBonus += bonus.hp;
      upgradeAtkBonus += bonus.atk;
      upgradeDefBonus += bonus.def;
      upgradeCritBonus += bonus.crit;
    }

    const opts = eqInst
      ? eqInst.specialOptions
      : gearSpecialOptions?.[makeSpecialOptionKey(slotTier, piece)];
    if (opts && opts.length > 0) {
      for (const opt of opts) {
        switch (opt.stat) {
          case 'atk_flat':
            optAtkFlat += opt.value;
            break;
          case 'atk_pct':
            optAtkPct += opt.value / 100;
            break;
          case 'def_flat':
            optDefFlat += opt.value;
            break;
          case 'def_pct':
            optDefPct += opt.value / 100;
            break;
          case 'hp_flat':
            optHpFlat += opt.value;
            break;
          case 'crit_rate':
            optCritRate += opt.value / 100;
            break;
          case 'crit_dmg':
            optCritDmg += opt.value / 100;
            break;
          case 'skill_dmg':
            optSkillDmg += opt.value / 100;
            break;
          case 'lifesteal':
            optLifesteal += opt.value / 100;
            break;
          case 'str':
            optStr += opt.value;
            break;
          case 'agi':
            optAgi += opt.value;
            break;
          case 'int':
            optInt += opt.value;
            break;
          case 'vit':
            optVit += opt.value;
            break;
        }
      }
    }
  }

  const guildBonus = getGuildLevelBonuses(guildLevel);
  const safeAlloc = sanitizeAllocatedStats(allocatedStats, lv);
  const effStr = safeAlloc.str + optStr + guildBonus.bonusAllStats;
  const effAgi = safeAlloc.agi + optAgi + guildBonus.bonusAllStats;
  const effInt = safeAlloc.int + optInt + guildBonus.bonusAllStats;
  const effVit = safeAlloc.vit + optVit + guildBonus.bonusAllStats;

  // Balanced class-aware stat scaling
  const statAtkBonus =
    weaponMode === 'sword'
      ? effStr * 2.75 + effAgi * 1.05 + effInt * 0.65
      : weaponMode === 'bow'
        ? effAgi * 2.6 + effStr * 1.15 + effInt * 0.85
        : weaponMode === 'dagger'
          ? effAgi * 2.45 + effStr * 1.65 + effInt * 0.55
          : effInt * 3.05 + effAgi * 0.75 + effStr * 0.65;

  const statDefBonus =
    weaponMode === 'sword'
      ? effVit * 1.65 + effStr * 0.55 + effAgi * 0.35
      : weaponMode === 'bow'
        ? effVit * 1.3 + effAgi * 0.45 + effStr * 0.35
        : weaponMode === 'dagger'
          ? effVit * 1.25 + effAgi * 0.55 + effStr * 0.38
          : effVit * 1.15 + effInt * 0.32 + effAgi * 0.25;

  const statHpBonus =
    weaponMode === 'sword'
      ? effVit * 28 + effStr * 6
      : weaponMode === 'bow'
        ? effVit * 22 + effStr * 5
        : weaponMode === 'dagger'
          ? effVit * 21 + effStr * 5 + effAgi * 2
          : effVit * 20 + effInt * 4;

  const statCritBonus =
    weaponMode === 'bow'
      ? effAgi * 0.0028 + effInt * 0.0008
      : weaponMode === 'dagger'
        ? effAgi * 0.0032 + effStr * 0.001
        : weaponMode === 'orb'
          ? effAgi * 0.0022 + effInt * 0.0014
          : effAgi * 0.0024 + effStr * 0.0007;

  const statCritDmgBonus = effAgi * 0.0028 + effStr * 0.0012;

  const statSkillDmgBonus =
    weaponMode === 'orb'
      ? effInt * 0.0038
      : weaponMode === 'dagger'
        ? effAgi * 0.0024 + effStr * 0.0018
        : weaponMode === 'bow'
          ? effInt * 0.0026 + effAgi * 0.0012
          : effInt * 0.0024 + effStr * 0.0012;

  const hpRoleMult =
    weaponMode === 'sword' ? 1.32 : weaponMode === 'bow' ? 0.98 : weaponMode === 'dagger' ? 0.94 : 0.78;
  const defRoleMult =
    weaponMode === 'sword' ? 1.4 : weaponMode === 'bow' ? 0.9 : weaponMode === 'dagger' ? 0.88 : 0.74;
  const atkRoleMult =
    weaponMode === 'sword' ? 0.98 : weaponMode === 'bow' ? 1.08 : weaponMode === 'dagger' ? 1.15 : 1.22;
  const critRoleBonus =
    weaponMode === 'bow' ? 0.05 : weaponMode === 'dagger' ? 0.08 : weaponMode === 'orb' ? 0.025 : 0;

  // Bare-hand penalty when player unequips their active weapon (still playable, clearly reflects unequipped state)
  const activeWeaponSlot: GearPieceSlot =
    weaponMode === 'bow' ? 'bow' : weaponMode === 'orb' ? 'orb' : weaponMode === 'dagger' ? 'dagger' : 'sword';
  const hasWeaponEquipped = gearMap[activeWeaponSlot] !== 'none';
  const bareHandMult = hasWeaponEquipped ? 1.0 : 0.78;

  const baseMaxHp = Math.round(
    (185 +
      (lv - 1) * 44 +
      Math.pow(Math.max(0, lv - 1), 1.38) * 14 +
      setHpBonus +
      upgradeHpBonus +
      optHpFlat +
      statHpBonus +
      (isTransformed ? 160 + lv * 12 : 0)) *
      hpRoleMult *
      (1 + guildBonus.hpPct),
  );

  const rawBaseAtk = Math.round(
    (24 +
      (lv - 1) * 7.2 +
      Math.pow(Math.max(0, lv - 1), 1.28) * 2.1 +
      upgradeAtkBonus +
      optAtkFlat +
      statAtkBonus +
      guildBonus.atkFlat) *
      bareHandMult,
  );

  const atkMult =
    (1 + setAtkMultBonus + Math.min(0.65, optAtkPct) + guildBonus.atkPct) *
    (isTransformed ? 1.52 : 1.0) *
    atkRoleMult;

  const def = Math.round(
    (9 +
      (lv - 1) * 3.15 +
      Math.pow(Math.max(0, lv - 1), 1.2) * 1.15 +
      setDefBonus +
      upgradeDefBonus +
      optDefFlat +
      statDefBonus +
      guildBonus.defFlat +
      (isTransformed ? 28 + lv * 1.0 : 0)) *
      (1 + Math.min(0.65, optDefPct) + guildBonus.defPct) *
      defRoleMult,
  );

  const critChance = Math.min(
    0.75,
    0.09 +
      (lv - 1) * 0.0065 +
      setCritBonus +
      upgradeCritBonus +
      optCritRate +
      statCritBonus +
      critRoleBonus +
      guildBonus.critRateBonus +
      (isTransformed ? 0.14 : 0),
  );

  const critMultiplier = Math.min(
    2.65,
    (isTransformed ? 1.78 : 1.54) + Math.min(0.55, optCritDmg + statCritDmgBonus),
  );

  const skillDamageBonus = Math.min(0.85, optSkillDmg + statSkillDmgBonus);
  const lifestealPct = Math.min(0.14, optLifesteal);

  return {
    level: lv,
    exp: lv >= MAX_PLAYER_LEVEL ? 0 : Math.max(0, exp),
    expToNext: lv >= MAX_PLAYER_LEVEL ? 0 : getXpRequiredForLevel(lv),
    maxHp: baseMaxHp,
    atk: Math.round(rawBaseAtk * atkMult),
    def,
    critChance,
    critMultiplier,
    skillDamageBonus,
    lifestealPct,
    effectiveStr: effStr,
    effectiveAgi: effAgi,
    effectiveInt: effInt,
    effectiveVit: effVit,
    availableStatPoints: getAvailableStatPoints(lv, safeAlloc),
  };
}

// ============================================================================
// Monster Level-Difference Color Coding (ขาว / แดง / ฟ้า)
// ============================================================================

export function getMonsterNameColorByLevelDiff(
  monsterLevel: number,
  playerLevel: number,
): '#ff5252' | '#ffffff' | '#60a5fa' {
  const diff = monsterLevel - playerLevel;
  if (diff >= 4) return '#ff5252'; // แดง: มอนสเตอร์เลเวลสูงกว่ามาก
  if (diff <= -4) return '#60a5fa'; // ฟ้า: มอนสเตอร์เลเวลต่ำกว่ามาก
  return '#ffffff'; // ขาว: เลเวลใกล้เคียงกัน
}

export type MonsterArchetype =
  | 'quadruped_agile'
  | 'quadruped_prowl'
  | 'quadruped_heavy'
  | 'quadruped_boss'
  | 'flyer'
  | 'arachnid'
  | 'serpent'
  | 'worm_boss'
  | 'flyer_spirit'
  | 'biped_warrior'
  | 'biped_shaman'
  | 'biped_colossus';

export type MonsterKind =
  | 'lv3_deer'
  | 'lv6_wolf'
  | 'lv11_bear'
  | 'lv18_panther_boss'
  | 'lv20_bat'
  | 'lv23_spider'
  | 'lv26_serpent'
  | 'lv31_worm_boss'
  | 'lv33_skeleton'
  | 'lv37_shaman'
  | 'lv44_spirit'
  | 'lv50_red_giant_boss'
  | 'lv51_pharaoh_guard'
  | 'lv54_pharaoh_warden'
  | 'lv57_pharaoh_champion'
  | 'lv60_pharaoh_boss';

export interface MonsterTierStats {
  kind: MonsterKind;
  name: string;
  level: number;
  isBoss: boolean;
  glbFile: string;
  archetype: MonsterArchetype;
  combatStyle: 'melee' | 'ranged';
  projectileSpeed?: number;
  maxHp: number;
  atk: number;
  def: number;
  xpReward: number;
  respawnSec: number;
  targetHeight: number;
  hoverHeight: number;
  hpBarHeight: number;
  bodyRadius: number;
  yawOffset: number;
  moveSpeed: number;
  leashRange: number;
  aggroRange: number;
  attackRange: number;
  hitReach: number;
  portraitUrl: string;
  accentHex: number;
  attackLightHex: number;
  vfxCoreColor: [number, number, number];
  vfxEdgeColor: [number, number, number];
}

/**
 * Rebalanced Monster & Boss Stats:
 * - Normal monsters have balanced HP/ATK/DEF tuned for manual stat allocation + special-option gear.
 * - Bosses are genuinely challenging encounters with high HP (~2.7-3.0x), fierce ATK (~1.65-1.75x), and tough DEF (~2.0-2.1x).
 */
export const MONSTER_TIER_STATS: Record<MonsterKind, MonsterTierStats> = {
  lv3_deer: {
    kind: 'lv3_deer',
    name: 'กวางป่าเขาเหล็ก',
    level: 3,
    isBoss: false,
    glbFile: 'mon3.glb',
    archetype: 'quadruped_agile',
    combatStyle: 'melee',
    maxHp: 235,
    atk: 19,
    def: 6,
    xpReward: 26,
    respawnSec: 6.5,
    targetHeight: 1.9,
    hoverHeight: 0,
    hpBarHeight: 2.35,
    bodyRadius: 0.9,
    yawOffset: 0,
    moveSpeed: 4.1,
    leashRange: 17,
    aggroRange: 8.5,
    attackRange: 2.35,
    hitReach: 3.15,
    portraitUrl: '',
    accentHex: 0xa3e635,
    attackLightHex: 0x84cc16,
    vfxCoreColor: [0.92, 1.0, 0.72],
    vfxEdgeColor: [0.45, 0.85, 0.16],
  },
  lv6_wolf: {
    kind: 'lv6_wolf',
    name: 'หมาป่าเงาจันทร์',
    level: 6,
    isBoss: false,
    glbFile: 'mon6-v1.glb',
    archetype: 'quadruped_prowl',
    combatStyle: 'melee',
    maxHp: 475,
    atk: 30,
    def: 12,
    xpReward: 50,
    respawnSec: 7.5,
    targetHeight: 1.8,
    hoverHeight: 0,
    hpBarHeight: 2.3,
    bodyRadius: 0.96,
    yawOffset: 0,
    moveSpeed: 4.35,
    leashRange: 18,
    aggroRange: 9.2,
    attackRange: 2.45,
    hitReach: 3.3,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xf97316,
    vfxCoreColor: [1.0, 0.92, 0.65],
    vfxEdgeColor: [0.96, 0.45, 0.08],
  },
  lv11_bear: {
    kind: 'lv11_bear',
    name: 'หมีเกราะเหล็ก',
    level: 11,
    isBoss: false,
    glbFile: 'mon11-v1.glb',
    archetype: 'quadruped_heavy',
    combatStyle: 'melee',
    maxHp: 940,
    atk: 49,
    def: 21,
    xpReward: 102,
    respawnSec: 8.5,
    targetHeight: 2.05,
    hoverHeight: 0,
    hpBarHeight: 2.55,
    bodyRadius: 1.05,
    yawOffset: 0,
    moveSpeed: 4.5,
    leashRange: 20,
    aggroRange: 10.5,
    attackRange: 2.6,
    hitReach: 3.55,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x60a5fa,
    vfxCoreColor: [0.82, 0.96, 1.0],
    vfxEdgeColor: [0.22, 0.65, 0.98],
  },
  lv18_panther_boss: {
    kind: 'lv18_panther_boss',
    name: 'เสือดำปีศาจแห่งพงไพร',
    level: 18,
    isBoss: true,
    glbFile: 'boss15.glb',
    archetype: 'quadruped_boss',
    combatStyle: 'melee',
    maxHp: 11800,
    atk: 138,
    def: 66,
    xpReward: 1150,
    respawnSec: 300,
    targetHeight: 3.1,
    hoverHeight: 0,
    hpBarHeight: 3.85,
    bodyRadius: 1.45,
    yawOffset: 0,
    moveSpeed: 5.35,
    leashRange: 30,
    aggroRange: 15.0,
    attackRange: 3.55,
    hitReach: 4.65,
    portraitUrl: '',
    accentHex: 0xef4444,
    attackLightHex: 0xff5a1f,
    vfxCoreColor: [1.0, 0.85, 0.55],
    vfxEdgeColor: [0.94, 0.22, 0.14],
  },
  lv20_bat: {
    kind: 'lv20_bat',
    name: 'ค้างคาวปีศาจรัตติกาล',
    level: 20,
    isBoss: false,
    glbFile: 'mon20-v1.glb',
    archetype: 'flyer',
    combatStyle: 'melee',
    maxHp: 2450,
    atk: 94,
    def: 40,
    xpReward: 265,
    respawnSec: 9,
    targetHeight: 2.05,
    hoverHeight: 0.72,
    hpBarHeight: 3.15,
    bodyRadius: 1.0,
    yawOffset: 0,
    moveSpeed: 4.85,
    leashRange: 21,
    aggroRange: 12.5,
    attackRange: 2.75,
    hitReach: 3.65,
    portraitUrl: '',
    accentHex: 0x5eead4,
    attackLightHex: 0x2dd4bf,
    vfxCoreColor: [0.85, 1.0, 0.96],
    vfxEdgeColor: [0.18, 0.84, 0.75],
  },
  lv23_spider: {
    kind: 'lv23_spider',
    name: 'แมงมุมยักษ์ใต้พิภพ',
    level: 23,
    isBoss: false,
    glbFile: 'mon24-v1.glb',
    archetype: 'arachnid',
    combatStyle: 'melee',
    maxHp: 3650,
    atk: 118,
    def: 50,
    xpReward: 400,
    respawnSec: 9.5,
    targetHeight: 2.1,
    hoverHeight: 0,
    hpBarHeight: 2.75,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 4.95,
    leashRange: 22,
    aggroRange: 13.0,
    attackRange: 2.85,
    hitReach: 3.8,
    portraitUrl: '',
    accentHex: 0xc084fc,
    attackLightHex: 0xa855f7,
    vfxCoreColor: [0.95, 0.85, 1.0],
    vfxEdgeColor: [0.66, 0.33, 0.97],
  },
  lv26_serpent: {
    kind: 'lv26_serpent',
    name: 'อสรพิษศิลาอาถรรพ์',
    level: 26,
    isBoss: false,
    glbFile: 'mon27-v1.glb',
    archetype: 'serpent',
    combatStyle: 'melee',
    maxHp: 5350,
    atk: 144,
    def: 64,
    xpReward: 585,
    respawnSec: 10.5,
    targetHeight: 2.4,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.18,
    yawOffset: 0,
    moveSpeed: 4.5,
    leashRange: 22,
    aggroRange: 11.5,
    attackRange: 3.0,
    hitReach: 3.95,
    portraitUrl: '',
    accentHex: 0xfacc15,
    attackLightHex: 0xeab308,
    vfxCoreColor: [1.0, 0.96, 0.65],
    vfxEdgeColor: [0.85, 0.65, 0.08],
  },
  lv31_worm_boss: {
    kind: 'lv31_worm_boss',
    name: 'หนอนยักษ์ปีศาจแห่งหุบเหว',
    level: 31,
    isBoss: true,
    glbFile: 'boss31-v1.glb',
    archetype: 'worm_boss',
    combatStyle: 'ranged',
    projectileSpeed: 21.5,
    maxHp: 38500,
    atk: 305,
    def: 155,
    xpReward: 3800,
    respawnSec: 300,
    targetHeight: 3.45,
    hoverHeight: 0,
    hpBarHeight: 4.35,
    bodyRadius: 1.6,
    yawOffset: 0,
    moveSpeed: 5.05,
    leashRange: 32,
    aggroRange: 17.0,
    attackRange: 10.8,
    hitReach: 14.3,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x38bdf8,
    vfxCoreColor: [0.85, 0.98, 1.0],
    vfxEdgeColor: [0.16, 0.72, 0.98],
  },
  lv33_skeleton: {
    kind: 'lv33_skeleton',
    name: 'นักรบโครงกระดูกต้องสาป',
    level: 33,
    isBoss: false,
    glbFile: 'mon33-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 7900,
    atk: 212,
    def: 88,
    xpReward: 910,
    respawnSec: 10.5,
    targetHeight: 2.25,
    hoverHeight: 0,
    hpBarHeight: 2.9,
    bodyRadius: 1.08,
    yawOffset: 0,
    moveSpeed: 5.0,
    leashRange: 24,
    aggroRange: 13.5,
    attackRange: 2.9,
    hitReach: 3.85,
    portraitUrl: '',
    accentHex: 0xfb7185,
    attackLightHex: 0xf43f5e,
    vfxCoreColor: [1.0, 0.85, 0.88],
    vfxEdgeColor: [0.95, 0.25, 0.37],
  },
  lv37_shaman: {
    kind: 'lv37_shaman',
    name: 'หมอผีวิญญาณอเวจี',
    level: 37,
    isBoss: false,
    glbFile: 'mon37-v1.glb',
    archetype: 'biped_shaman',
    combatStyle: 'ranged',
    projectileSpeed: 19.0,
    maxHp: 10900,
    atk: 254,
    def: 104,
    xpReward: 1290,
    respawnSec: 11.5,
    targetHeight: 2.35,
    hoverHeight: 0,
    hpBarHeight: 3.05,
    bodyRadius: 1.15,
    yawOffset: 0,
    moveSpeed: 5.15,
    leashRange: 25,
    aggroRange: 14.0,
    attackRange: 9.6,
    hitReach: 13.1,
    portraitUrl: '',
    accentHex: 0xf97316,
    attackLightHex: 0xea580c,
    vfxCoreColor: [1.0, 0.88, 0.68],
    vfxEdgeColor: [0.92, 0.35, 0.05],
  },
  lv44_spirit: {
    kind: 'lv44_spirit',
    name: 'ภูตวิญญาณแค้น',
    level: 44,
    isBoss: false,
    glbFile: 'mon44-v1.glb',
    archetype: 'flyer_spirit',
    combatStyle: 'ranged',
    projectileSpeed: 21.0,
    maxHp: 16500,
    atk: 310,
    def: 128,
    xpReward: 1920,
    respawnSec: 12.5,
    targetHeight: 2.65,
    hoverHeight: 0.55,
    hpBarHeight: 3.75,
    bodyRadius: 1.28,
    yawOffset: 0,
    moveSpeed: 5.2,
    leashRange: 26,
    aggroRange: 14.5,
    attackRange: 10.2,
    hitReach: 13.7,
    portraitUrl: '',
    accentHex: 0xe11d48,
    attackLightHex: 0xdc2626,
    vfxCoreColor: [1.0, 0.78, 0.86],
    vfxEdgeColor: [0.88, 0.11, 0.28],
  },
  lv50_red_giant_boss: {
    kind: 'lv50_red_giant_boss',
    name: 'ปีศาจยักษ์แดงจ้าวอเวจี',
    level: 50,
    isBoss: true,
    glbFile: 'boss50-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 112000,
    atk: 615,
    def: 315,
    xpReward: 12000,
    respawnSec: 300,
    targetHeight: 3.85,
    hoverHeight: 0,
    hpBarHeight: 4.85,
    bodyRadius: 1.85,
    yawOffset: 0,
    moveSpeed: 5.45,
    leashRange: 34,
    aggroRange: 17.5,
    attackRange: 4.05,
    hitReach: 5.15,
    portraitUrl: '',
    accentHex: 0xdc2626,
    attackLightHex: 0xef4444,
    vfxCoreColor: [1.0, 0.82, 0.58],
    vfxEdgeColor: [0.86, 0.15, 0.15],
  },
  lv51_pharaoh_guard: {
    kind: 'lv51_pharaoh_guard',
    name: 'ผู้พิทักษ์วิหารฟาโร',
    level: 51,
    isBoss: false,
    glbFile: 'mon51-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 24200,
    atk: 360,
    def: 150,
    xpReward: 2780,
    respawnSec: 12,
    targetHeight: 2.38,
    hoverHeight: 0,
    hpBarHeight: 3.1,
    bodyRadius: 1.12,
    yawOffset: 0,
    moveSpeed: 4.9,
    leashRange: 18,
    aggroRange: 11.5,
    attackRange: 2.95,
    hitReach: 3.9,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xfbbf24,
    vfxCoreColor: [1.0, 0.94, 0.72],
    vfxEdgeColor: [0.96, 0.62, 0.08],
  },
  lv54_pharaoh_warden: {
    kind: 'lv54_pharaoh_warden',
    name: 'องครักษ์ศิลาฟาโร',
    level: 54,
    isBoss: false,
    glbFile: 'mon54-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 32800,
    atk: 415,
    def: 174,
    xpReward: 3650,
    respawnSec: 13,
    targetHeight: 2.52,
    hoverHeight: 0,
    hpBarHeight: 3.25,
    bodyRadius: 1.18,
    yawOffset: 0,
    moveSpeed: 5.05,
    leashRange: 19,
    aggroRange: 12.0,
    attackRange: 3.05,
    hitReach: 4.05,
    portraitUrl: '',
    accentHex: 0x38bdf8,
    attackLightHex: 0x0ea5e9,
    vfxCoreColor: [0.85, 0.96, 1.0],
    vfxEdgeColor: [0.14, 0.68, 0.96],
  },
  lv57_pharaoh_champion: {
    kind: 'lv57_pharaoh_champion',
    name: 'แชมเปี้ยนต้องสาปฟาโร',
    level: 57,
    isBoss: false,
    glbFile: 'mon57-v1.glb',
    archetype: 'biped_warrior',
    combatStyle: 'melee',
    maxHp: 44000,
    atk: 470,
    def: 200,
    xpReward: 4750,
    respawnSec: 14,
    targetHeight: 2.66,
    hoverHeight: 0,
    hpBarHeight: 3.45,
    bodyRadius: 1.24,
    yawOffset: 0,
    moveSpeed: 5.2,
    leashRange: 20,
    aggroRange: 12.5,
    attackRange: 3.15,
    hitReach: 4.2,
    portraitUrl: '',
    accentHex: 0xa855f7,
    attackLightHex: 0xc084fc,
    vfxCoreColor: [0.95, 0.85, 1.0],
    vfxEdgeColor: [0.66, 0.25, 0.95],
  },
  lv60_pharaoh_boss: {
    kind: 'lv60_pharaoh_boss',
    name: 'มหาเทพฟาโรผู้พิทักษ์',
    level: 60,
    isBoss: true,
    glbFile: 'boss60-v1.glb',
    archetype: 'biped_colossus',
    combatStyle: 'melee',
    maxHp: 275000,
    atk: 910,
    def: 460,
    xpReward: 28000,
    respawnSec: 300,
    targetHeight: 4.25,
    hoverHeight: 0,
    hpBarHeight: 5.35,
    bodyRadius: 1.95,
    yawOffset: 0,
    moveSpeed: 5.4,
    leashRange: 24,
    aggroRange: 15.0,
    attackRange: 4.25,
    hitReach: 5.4,
    portraitUrl: '',
    accentHex: 0xf59e0b,
    attackLightHex: 0xff6b1a,
    vfxCoreColor: [1.0, 0.9, 0.56],
    vfxEdgeColor: [0.96, 0.36, 0.08],
  },
};

export function calculatePlayerDamage(
  stats: PlayerCombatStats,
  skillRatio: number,
  targetLevel: number,
  targetDef: number,
  isSkill = false,
): { damage: number; isCrit: boolean } {
  const isCrit = Math.random() < stats.critChance;
  const variance = 0.93 + Math.random() * 0.14;
  const levelDiff = Math.max(-10, Math.min(8, stats.level - targetLevel));
  const levelFactor = 1 + levelDiff * 0.034;
  const defMitigation = 112 / (112 + targetDef * 1.48);
  const effectiveSkillMult =
    isSkill || skillRatio > 1.08 ? 1 + (stats.skillDamageBonus ?? 0) : 1;
  const raw =
    stats.atk *
    skillRatio *
    effectiveSkillMult *
    levelFactor *
    defMitigation *
    variance *
    (isCrit ? stats.critMultiplier : 1);
  return {
    damage: Math.max(4, Math.round(raw)),
    isCrit,
  };
}

export function calculateMonsterDamage(
  monsterAtk: number,
  monsterLevel: number,
  attackMult: number,
  playerStats: PlayerCombatStats,
  isBoss = false,
): number {
  const levelDiff = Math.max(-6, Math.min(12, monsterLevel - playerStats.level));
  const levelFactor = 1 + levelDiff * 0.042;
  // Boss attacks penetrate slightly more armor to remain threatening even against heavily geared heroes
  const defFactor = isBoss ? 1.52 : 1.78;
  const defMitigation = 100 / (100 + playerStats.def * defFactor);
  const variance = 0.91 + Math.random() * 0.18;
  const raw =
    monsterAtk *
    attackMult *
    (isBoss ? 1.08 : 1.0) *
    levelFactor *
    defMitigation *
    variance;
  return Math.max(isBoss ? 8 : 2, Math.round(raw));
}

export interface GearPieceComparisonResult {
  status: 'better' | 'equal' | 'worse' | 'empty_slot' | 'wrong_class';
  powerScoreDiff: number;
  hpDiff: number;
  defDiff: number;
  atkPctDiff: number;
  upgradeAtkDiff: number;
  critPctDiff: number;
  upgradeLevelDiff: number;
  equippedSummary: {
    tier: ArmorSetTier;
    upgradeLevel: number;
    specialOptions?: GearSpecialOption[];
  } | null;
}

function summarizePiecePowerMetrics(
  tier: ArmorSetTier,
  piece: GearPieceSlot,
  upgradeLevel: number,
  specialOptions?: readonly GearSpecialOption[] | null,
): {
  score: number;
  hp: number;
  def: number;
  atkPct: number;
  upgradeAtk: number;
  critPct: number;
} {
  const bd = getGearPieceStatBreakdown(tier, piece, upgradeLevel);
  let hp = bd.totalHp;
  let def = bd.totalDef;
  let atkPct = bd.baseAtkPct;
  let upgradeAtk = bd.upgradeAtk;
  let critPct = bd.totalCritPct;
  let extraScore = 0;

  if (specialOptions && specialOptions.length > 0) {
    for (const opt of specialOptions) {
      switch (opt.stat) {
        case 'hp_flat':
          hp += opt.value;
          break;
        case 'def_flat':
          def += opt.value;
          break;
        case 'def_pct':
          def += opt.value * 1.6;
          extraScore += opt.value * 3.2;
          break;
        case 'atk_flat':
          upgradeAtk += opt.value;
          break;
        case 'atk_pct':
          atkPct += opt.value;
          break;
        case 'crit_rate':
          critPct += opt.value;
          break;
        case 'crit_dmg':
          extraScore += opt.value * 2.2;
          break;
        case 'skill_dmg':
          extraScore += opt.value * 2.6;
          break;
        case 'lifesteal':
          extraScore += opt.value * 6.5;
          break;
        case 'str':
        case 'agi':
        case 'int':
          upgradeAtk += opt.value * 2.4;
          extraScore += opt.value * 1.4;
          break;
        case 'vit':
          hp += opt.value * 22;
          def += opt.value * 1.3;
          break;
      }
    }
  }

  const score =
    atkPct * 14 +
    upgradeAtk * 2.6 +
    hp * 0.28 +
    def * 2.4 +
    critPct * 9 +
    extraScore;

  return {
    score,
    hp: Number(hp.toFixed(1)),
    def: Number(def.toFixed(1)),
    atkPct: Number(atkPct.toFixed(1)),
    upgradeAtk: Math.round(upgradeAtk),
    critPct: Number(critPct.toFixed(1)),
  };
}

export function compareGearPieceToEquipped(params: {
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  upgradeLevel: number;
  specialOptions?: readonly GearSpecialOption[] | null;
  equippedGear: EquippedGearMap;
  gearItems?: readonly GearPieceInstance[] | null;
  equippedGearIds?: EquippedGearIdsMap | null;
  gearUpgradeLevels?: GearUpgradeLevels;
  gearSpecialOptions?: GearSpecialOptionsMap;
  characterClass?: StarterCharacterClass;
}): GearPieceComparisonResult {
  const {
    tier,
    piece,
    upgradeLevel,
    specialOptions,
    equippedGear,
    gearItems,
    equippedGearIds,
    gearUpgradeLevels,
    gearSpecialOptions,
    characterClass,
  } = params;

  if (characterClass) {
    if (
      (characterClass === 'knight' && (piece === 'bow' || piece === 'orb' || piece === 'dagger')) ||
      (characterClass === 'elf' && (piece === 'sword' || piece === 'orb' || piece === 'dagger')) ||
      (characterClass === 'mage' && (piece === 'sword' || piece === 'bow' || piece === 'dagger')) ||
      (characterClass === 'assassin' && (piece === 'sword' || piece === 'bow' || piece === 'orb'))
    ) {
      return {
        status: 'wrong_class',
        powerScoreDiff: 0,
        hpDiff: 0,
        defDiff: 0,
        atkPctDiff: 0,
        upgradeAtkDiff: 0,
        critPctDiff: 0,
        upgradeLevelDiff: 0,
        equippedSummary: null,
      };
    }
  }

  const candMetrics = summarizePiecePowerMetrics(tier, piece, upgradeLevel, specialOptions);
  const eqTier = equippedGear[piece];
  if (eqTier === 'none') {
    return {
      status: 'empty_slot',
      powerScoreDiff: candMetrics.score,
      hpDiff: candMetrics.hp,
      defDiff: candMetrics.def,
      atkPctDiff: candMetrics.atkPct,
      upgradeAtkDiff: candMetrics.upgradeAtk,
      critPctDiff: candMetrics.critPct,
      upgradeLevelDiff: upgradeLevel,
      equippedSummary: null,
    };
  }

  const eqInst = getEquippedGearInstance(piece, equippedGear, gearItems, equippedGearIds);
  const eqUpgrade = eqInst ? eqInst.upgradeLevel : (gearUpgradeLevels?.[eqTier]?.[piece] ?? 0);
  const eqOpts = eqInst
    ? eqInst.specialOptions
    : gearSpecialOptions?.[makeSpecialOptionKey(eqTier, piece)];
  const eqMetrics = summarizePiecePowerMetrics(eqTier, piece, eqUpgrade, eqOpts);

  const powerScoreDiff = Number((candMetrics.score - eqMetrics.score).toFixed(2));
  const status: GearPieceComparisonResult['status'] =
    powerScoreDiff > 0.05 ? 'better' : powerScoreDiff < -0.05 ? 'worse' : 'equal';

  return {
    status,
    powerScoreDiff,
    hpDiff: Number((candMetrics.hp - eqMetrics.hp).toFixed(1)),
    defDiff: Number((candMetrics.def - eqMetrics.def).toFixed(1)),
    atkPctDiff: Number((candMetrics.atkPct - eqMetrics.atkPct).toFixed(1)),
    upgradeAtkDiff: Math.round(candMetrics.upgradeAtk - eqMetrics.upgradeAtk),
    critPctDiff: Number((candMetrics.critPct - eqMetrics.critPct).toFixed(1)),
    upgradeLevelDiff: upgradeLevel - eqUpgrade,
    equippedSummary: {
      tier: eqTier,
      upgradeLevel: eqUpgrade,
      ...(eqOpts && eqOpts.length > 0 ? { specialOptions: cloneGearSpecialOptionsList(eqOpts) } : {}),
    },
  };
}
