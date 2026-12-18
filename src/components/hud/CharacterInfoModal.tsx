import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  Compass,
  Flame,
  MapPin,
  Shield,
  Sparkles,
  Swords,
  TrendingUp,
} from 'lucide-react';
import type { WeaponMode } from '../../game/character';
import {
  computeKnightRank,
  type InventoryState,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import {
  type AllocatedStats,
  ARMOR_SET_DEFS,
  type ArmorSetTier,
  computePlayerStats,
  DEFAULT_ALLOCATED_STATS,
  type EquippedGearMap,
  formatSpecialOptionTh,
  GEAR_PIECE_ORDER,
  getActiveWeaponUpgradeTier,
  getArmorSetButterflyTier,
  getEquippedGearInstance,
  getXpRequiredForLevel,
  makeSpecialOptionKey,
  MAX_PLAYER_LEVEL,
  MONSTER_TIER_STATS,
  SPECIAL_OPTION_RARITY_META,
  type StatKey,
} from '../../game/progression';
import type { SkillKitId, SkillSlot } from '../../game/skills';
import type { CharacterClass } from '../../game/mapData';
import { getSkillsForClassAndForm } from '../../game/skillConfig';
import { ASSASSIN_CLASS_LOGO_URL, ELF_CLASS_LOGO_URL, KNIGHT_CLASS_LOGO_URL, MAGE_CLASS_LOGO_URL, resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon, SkillIconBadge } from './BagItemIcon';
import { BowIcon, KnightCrestIcon, OrnateModalFrame } from './OrnateModalFrame';
import { MonsterPortrait3DIcon } from './StatusBars';

export type CharacterInfoTab = 'overview' | 'stats' | 'exp';

const SKILL_KIT_DETAILS: Record<
  SkillKitId,
  {
    label: string;
    skills: ReadonlyArray<{ slot: SkillSlot; name: string; desc: string }>;
  }
> = {
  normal_sword: {
    label: 'วิถีดาบคู่ (Dual Swords)',
    skills: [
      { slot: 1, name: 'ฟันสายฟ้าทลายฟ้า', desc: 'ฟาดฟันดาบคู่ 2 จังหวะต่อเนื่องปิดด้วยคลื่นเสยสายฟ้า' },
      { slot: 2, name: 'ดาบคู่วนสายฟ้า', desc: 'ขว้างดาบคู่วงจรสายฟ้าวนกวาดศัตรูรอบเป้าหมายแล้วรับกลับ' },
      { slot: 3, name: 'อัสนีบาตฟาดพิภพ', desc: 'ชูดาบคู่เรียกสายฟ้าจากท้องฟ้าฟาดลงสู่เป้าหมายรอบตัว' },
      { slot: 4, name: 'คอมโบคลื่นดาบแสง', desc: 'กระหน่ำฟัน 2 ครั้งแล้วแทงปล่อยคลื่นดาบสายฟ้าระยะไกล' },
    ],
  },
  normal_bow: {
    label: 'วิถีธนู (Normal Bow)',
    skills: [
      { slot: 1, name: 'ศรสายฟ้า 3 ทิศทาง', desc: 'ยิงลูกศรสายฟ้า 3 ดอกพร้อมกันทะลุแนวศัตรู' },
      { slot: 2, name: 'ฝนธนูรูนสวรรค์', desc: 'ยิงขึ้นฟ้าเปิดวงเวทโปรยศรสายฟ้าลงมา 3 ระลอก' },
      { slot: 3, name: 'ตีลังกาศรปฐพี', desc: 'กระโดดตีลังกายิงลงพื้นปลดปล่อยสายฟ้าปะทุรอบทิศ' },
      { slot: 4, name: 'พายุศร 360 องศา', desc: 'หมุนตัวยิงศรสายฟ้ารอบตัว 3 รอบอย่างต่อเนื่อง' },
    ],
  },
  seraph_sword: {
    label: 'ดาบคู่เซราฟิม (Divine Sword)',
    skills: [
      { slot: 1, name: 'ระเบิดรัศมีปีกสวรรค์', desc: 'ชาร์จพลังในมือแล้วปลดปล่อยคลื่นแสงรอบตัว 360°' },
      { slot: 2, name: 'ดาบคู่ตัดอากาศ', desc: 'ฟันไขว้ซ้าย-ขวาพลังสายฟ้าศักดิ์สิทธิ์ระยะกว้าง' },
      { slot: 3, name: 'ทะยานฟันทิ่มพิภพ', desc: 'ฟันกวาดซ้าย กระโดดสูง แล้วปักดาบคู่ลงพื้นระเบิดสายฟ้า' },
      { slot: 4, name: 'มหาดาบเทพประทาน', desc: 'ฟันเร็วเหนือแสง 4 ครั้ง ปิดฉากด้วยดาบยักษ์จากฟากฟ้า' },
    ],
  },
  seraph_bow: {
    label: 'ธนูเทพเซราฟิม (Divine Bow)',
    skills: [
      { slot: 1, name: 'มหาศรปีกเซราฟิม', desc: 'ง้างศรขนาดยักษ์พร้อมปีกเทพทะลวงเป้าหมาย' },
      { slot: 2, name: 'ศรยักษ์ลงทัณฑ์จากสวรรค์', desc: 'ยิงเบิกฟ้าเรียกศรเทพขนาดมหึมาปักกลางวงศัตรู' },
      { slot: 3, name: 'ทริปเปิลศรหมุน 360°', desc: 'ยิงนำ 1 ดอก หมุนตัว 360° และกระโดดถอยยิงปิดฉาก' },
      { slot: 4, name: 'กรงสายฟ้าลงทัณฑ์', desc: 'กางวงเวทบนฟ้าและพื้นดินกักขังศัตรูในกรงสายฟ้าแล้วบีบอัด' },
    ],
  },
  normal_orb: {
    label: 'วิถีคฑาเวทอสุนีบาต (Mystic Staff)',
    skills: [
      { slot: 1, name: 'ศรเวทมนตร์ (Arcane Bolt)', desc: 'ตวัดมือขวาปล่อยลำแสงเวทเกลียวพลังงานสีฟ้า-ม่วงพุ่งตรงระยะไกล' },
      { slot: 2, name: 'ประกายสายฟ้าลูกโซ่ (Chain Spark)', desc: 'ยิงลูกบอลสายฟ้าแตกประกายกระแทกเป้าหมายและศัตรูใกล้เคียง' },
      { slot: 3, name: 'มหาพิบัติสายฟ้า (Thunder Cataclysm)', desc: 'เรียกสายฟ้าหลายเส้นผ่าลงมารอบตัวพร้อมแรงสั่นสะเทือน' },
      { slot: 4, name: 'วันสิ้นโลกแห่งดาราจักรสายฟ้า', desc: 'ลอยตัวรวมสายฟ้าสีม่วงเข้มฟาดลงปล่อยพายุระเบิดรอบตัว' },
    ],
  },
  seraph_orb: {
    label: 'ลูกแก้วเทพเซราฟิม (Divine Orb)',
    skills: [
      { slot: 1, name: 'อสุนีบาตสุญญากาศเซราฟิม', desc: 'ปล่อยพายุลูกแก้วสายฟ้าคู่พุ่งทะลวงเป้าหมายอย่างรวดเร็ว' },
      { slot: 2, name: 'วังวนอเวจีคู่ขนาน', desc: 'เปิดวังวนพายุสายฟ้าสีม่วงเข้มดูดและฟาดศัตรูรอบตัว' },
      { slot: 3, name: 'อัสนีสวรรค์พิพากษา', desc: 'เรียกเสาอสุนีบาตจากสรวงสวรรค์ผ่าลงกลางสมรภูมิ' },
      { slot: 4, name: 'มหาพิบัติแห่งดาราจักรนิรันดร์', desc: 'ปลดปล่อยมหาพายุโนวาดาราจักรทำลายล้างรอบทิศ 360°' },
    ],
  },
  normal_dagger: {
    label: 'วิถีสังหารกริชคู่ (Dual Daggers)',
    skills: [
      { slot: 1, name: 'เงาแทงสังหาร', desc: 'พุ่งระยะสั้น 0.18 วิ แทงกริชสลับซ้าย-ขวา 2 จังหวะ พร้อมควันเงาเทาและประกายแดง' },
      { slot: 2, name: 'ก้าวพริบตาโลหิต', desc: 'พุ่งตัวเร็วทะลุร่างศัตรู ทิ้งร่างเงาหลัง 2 ร่าง พร้อมเสียงคมลมตัดผ่าน' },
      { slot: 3, name: 'เขี้ยวเงาไขว้สังหาร', desc: 'หมุนตัวกลางอากาศฟันไขว้รูปตัว X เกิดเสี้ยวแสงเงาดำขอบแดง ทำให้ศัตรูชะงัก' },
      { slot: 4, name: 'มายาพรางสังหาร', desc: 'ถอยหลบฉากทิ้งร่างเงาหลอก 1 ร่าง แล้วพุ่งสวนแทงด้านหลังพร้อมควันดำ' },
    ],
  },
  seraph_dagger: {
    label: 'ร่างเงาหมาป่าทมิฬ (Wolf Shadow Form)',
    skills: [
      { slot: 1, name: 'ฉีกกระชากเงานรก', desc: 'พุ่งตะปบระยะประชิด ทิ้งรอยกรงเล็บซ้อน 3 เส้น พร้อมทำให้ศัตรูชะงักชั่วครู่' },
      { slot: 2, name: 'ขย้ำเงาหมาป่า', desc: 'กระโจนระยะกลางทิ้งร่างเงาหมาป่า 2–3 ร่าง แล้วฟาดกรงเล็บคู่ล็อคเป้ากระแทกพื้น' },
      { slot: 3, name: 'วังวนกรงเล็บโลหิต', desc: 'หมุนตัวฟาดกรงเล็บเกิดพายุเกลียวเลือด-เงามืด ดึงดูดศัตรูรอบข้างเข้าสู่ศูนย์กลาง' },
      { slot: 4, name: 'เสียงคำรามเฟนเรียร์', desc: 'ปลดปล่อยคลื่นคำรามหมาป่าทมิฬพร้อมสายฟ้าแดง เพิ่มพลังโจมตีและความเร็วชั่วคราว' },
    ],
  },
};

const TIER_BADGE_TEXT: Record<ArmorSetTier, string> = {
  lv1: 'Lv.1+',
  lv10: 'Lv.10+',
  lv20: 'Lv.20+',
  lv30: 'Lv.30+',
  lv40: 'Lv.40+',
  lv50: 'Lv.50+',
};

const LEVEL_MILESTONES: ReadonlyArray<{
  level: number;
  title: string;
  detail: string;
}> = [
  { level: 1, title: 'เริ่มต้นเส้นทางอัศวิน', detail: 'ได้รับชุด Set Lv.1 ในกระเป๋า พร้อมดาบคู่และคันธนูเริ่มต้น' },
  { level: 10, title: 'ปลดล็อกชุด Set Lv.10', detail: 'ชุดเหล็กกล้ารุ่งอรุณ +150 HP · ATK x1.15 · +15 DEF' },
  { level: 20, title: 'ปลดล็อกชุด Set Lv.20', detail: 'ชุดองครักษ์ราชันย์ +280 HP · ATK x1.26 · +28 DEF' },
  { level: 30, title: 'ปลดล็อกชุด Set Lv.30', detail: 'ชุดขุนพลปีกแสง +440 HP · ATK x1.38 · +42 DEF' },
  { level: 40, title: 'ปลดล็อกชุด Set Lv.40', detail: 'ชุดมหาอัศวินสวรรค์ +660 HP · ATK x1.54 · +62 DEF' },
  { level: 50, title: 'ปลดล็อกชุด Set Lv.50 (MAX)', detail: 'ชุดเทพเซราฟิมนิรันดร์ +950 HP · ATK x1.74 · +88 DEF' },
];

export interface CharacterInfoModalProps {
  playerName?: string;
  characterClass?: CharacterClass;
  learnedSkills?: string[];
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerExp: number;
  playerExpToNext: number;
  playerAtk: number;
  playerDef: number;
  allocatedStats?: AllocatedStats;
  availableStatPoints?: number;
  onAllocateStat?: (stat: StatKey, amount?: number) => void;
  onResetStats?: () => void;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  isDivine: boolean;
  skillKit: SkillKitId;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  currentMapName: string;
  coords: { x: number; z: number };
  inventory: InventoryState;
  isGmAccount?: boolean;
  initialTab?: CharacterInfoTab;
  onClose: () => void;
  onOpenBag: () => void;
}

export const CharacterInfoModal: React.FC<CharacterInfoModalProps> = React.memo(
  ({
    playerName,
    characterClass = 'knight',
    learnedSkills = ['knight_ds_1'],
    playerLevel,
    playerHp,
    playerMaxHp,
    playerExp,
    playerExpToNext,
    playerAtk,
    playerDef,
    allocatedStats = DEFAULT_ALLOCATED_STATS,
    availableStatPoints = 0,
    onAllocateStat,
    onResetStats,
    weaponMode,
    armorEquipped,
    equippedSet,
    equippedGear,
    isDivine,
    skillKit,
    monstersSlain,
    bossesSlain,
    manaHits: _manaHits,
    highestDamage,
    currentMapName,
    coords,
    inventory,
    isGmAccount = false,
    initialTab,
    onClose,
    onOpenBag,
  }) => {
    const [tab, setTab] = useState<CharacterInfoTab>(initialTab ?? 'overview');

    useEffect(() => {
      if (initialTab) {
        setTab(initialTab);
      }
    }, [initialTab]);

    useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', handleKey, true);
      return () => window.removeEventListener('keydown', handleKey, true);
    }, [onClose]);

    const displayName = (playerName ?? '').trim() || 'อัศวินแห่งเอเธอร์';
    const rank = computeKnightRank(playerLevel, bossesSlain, monstersSlain);
    const activeSetDef = ARMOR_SET_DEFS[equippedSet];
    const kitDetails = SKILL_KIT_DETAILS[skillKit];
    const isMaxLevel = playerLevel >= MAX_PLAYER_LEVEL;

    const statBreakdown = useMemo(() => {
      const bareGear: EquippedGearMap = {
        helm: 'none',
        armor: 'none',
        arms: 'none',
        boots: 'none',
        ring: 'none',
        neck: 'none',
        sword: 'lv1',
        bow: 'lv1',
        orb: 'lv1',
        dagger: 'lv1',
      };
      const baseNormal = computePlayerStats(playerLevel, playerExp, false, false, weaponMode, 'lv1', bareGear);
      const current = computePlayerStats(
        playerLevel,
        playerExp,
        armorEquipped,
        isDivine,
        weaponMode,
        equippedSet,
        equippedGear,
        inventory.gearUpgradeLevels,
        allocatedStats,
        inventory.gearSpecialOptions,
      );
      const divinePreview = computePlayerStats(
        playerLevel,
        playerExp,
        armorEquipped,
        true,
        weaponMode,
        equippedSet,
        equippedGear,
        inventory.gearUpgradeLevels,
        allocatedStats,
        inventory.gearSpecialOptions,
      );
      const nextLv = isMaxLevel
        ? current
        : computePlayerStats(
            playerLevel + 1,
            0,
            armorEquipped,
            isDivine,
            weaponMode,
            equippedSet,
            equippedGear,
            inventory.gearUpgradeLevels,
            allocatedStats,
            inventory.gearSpecialOptions,
          );

      return {
        baseNormal,
        current,
        divinePreview,
        nextLv,
        bonusHp: Math.max(0, current.maxHp - baseNormal.maxHp),
        bonusAtk: Math.max(0, current.atk - baseNormal.atk),
        bonusDef: Math.max(0, current.def - baseNormal.def),
        bonusCritPct: Math.max(0, (current.critChance - baseNormal.critChance) * 100),
      };
    }, [
      playerLevel,
      playerExp,
      armorEquipped,
      isDivine,
      weaponMode,
      equippedSet,
      equippedGear,
      inventory.gearUpgradeLevels,
      inventory.gearSpecialOptions,
      allocatedStats,
      isMaxLevel,
    ]);

    const expBreakdown = useMemo(() => {
      const safeToNext = Math.max(1, playerExpToNext);
      const pct = isMaxLevel ? 100 : Math.min(100, Math.max(0, (playerExp / safeToNext) * 100));
      const remaining = isMaxLevel ? 0 : Math.max(0, safeToNext - playerExp);

      let earnedPriorLevels = 0;
      for (let lv = 1; lv < Math.min(playerLevel, MAX_PLAYER_LEVEL); lv++) {
        earnedPriorLevels += getXpRequiredForLevel(lv);
      }
      const cumulativeEarned = earnedPriorLevels + (isMaxLevel ? 0 : playerExp);

      let totalToMax = 0;
      for (let lv = 1; lv < MAX_PLAYER_LEVEL; lv++) {
        totalToMax += getXpRequiredForLevel(lv);
      }
      const maxProgressPct = totalToMax > 0 ? Math.min(100, (cumulativeEarned / totalToMax) * 100) : 100;
      const nextLevelReq = isMaxLevel ? 0 : getXpRequiredForLevel(playerLevel + 1);

      return {
        pct,
        remaining,
        cumulativeEarned,
        totalToMax,
        maxProgressPct,
        nextLevelReq,
      };
    }, [playerLevel, playerExp, playerExpToNext, isMaxLevel]);

    const sortedMonsters = useMemo(
      () => Object.values(MONSTER_TIER_STATS).sort((a, b) => a.level - b.level),
      [],
    );

    const classGearOrder = useMemo(
      () =>
        GEAR_PIECE_ORDER.filter((slot) =>
          slot === 'sword'
            ? characterClass === 'knight'
            : slot === 'bow'
              ? characterClass === 'elf'
              : slot === 'orb'
                ? characterClass === 'mage'
                : slot === 'dagger'
                  ? characterClass === 'assassin'
                  : true,
        ),
      [characterClass],
    );

    const equippedPieceCount = useMemo(
      () => classGearOrder.filter((slot) => equippedGear[slot] !== 'none').length,
      [classGearOrder, equippedGear],
    );
    const weaponAuraTier = getActiveWeaponUpgradeTier(weaponMode, equippedGear, inventory.gearUpgradeLevels);
    const butterflyTier = getArmorSetButterflyTier(armorEquipped, equippedGear, inventory.gearUpgradeLevels);

    const hpPct = playerMaxHp > 0 ? Math.min(100, Math.max(0, (playerHp / playerMaxHp) * 100)) : 0;

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="character-info-heading"
      >
        <div className="w-[min(95vw,700px)] max-h-[92dvh]" onPointerDown={(e) => e.stopPropagation()}>
          <OrnateModalFrame
            title="ข้อมูลตัวละคร"
            headingId="character-info-heading"
            onClose={onClose}
            bodyClassName="max-h-[70dvh] overflow-y-auto"
          >
            <div className="space-y-3 px-1.5 py-1.5 text-xs text-amber-100">
              {/* Top Character Identity Summary */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-stone-950/85 px-3 py-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <img
                    src={
                      characterClass === 'mage'
                        ? MAGE_CLASS_LOGO_URL
                        : characterClass === 'elf'
                          ? ELF_CLASS_LOGO_URL
                          : characterClass === 'assassin'
                            ? ASSASSIN_CLASS_LOGO_URL
                            : KNIGHT_CLASS_LOGO_URL
                    }
                    alt={
                      characterClass === 'mage'
                        ? 'Mage'
                        : characterClass === 'elf'
                          ? 'Elf'
                          : characterClass === 'assassin'
                            ? 'Assassin'
                            : 'Knight'
                    }
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="h-10 w-10 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
                  />
                  <KnightCrestIcon className="h-8 w-7 shrink-0 hidden sm:block" divine={isDivine} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-baseline gap-2">
                      {isGmAccount && (
                        <span className="rounded border border-red-400/80 bg-red-950/90 px-1.5 py-0.5 text-[10px] font-black text-red-300 shadow-[0_0_8px_rgba(239,68,68,0.5)]">
                          GM
                        </span>
                      )}
                      <span
                        className={`font-display truncate text-sm font-extrabold ${
                          isGmAccount
                            ? 'text-red-400 drop-shadow-[0_0_8px_rgba(239,68,68,0.75)]'
                            : 'text-amber-200'
                        }`}
                      >
                        {displayName}
                      </span>
                      <span className="text-[11px] font-bold text-sky-300 tabular-nums">
                        Lv.{playerLevel}/{MAX_PLAYER_LEVEL}
                      </span>
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-amber-100/80">
                      <span className="font-bold" style={{ color: rank.badgeColor }}>
                        {rank.title}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {characterClass === 'mage'
                          ? 'Arcane Mage'
                          : characterClass === 'elf'
                            ? 'Elf Archer'
                            : characterClass === 'assassin'
                              ? 'Shadow Assassin'
                              : 'Royal Knight'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {isDivine
                          ? characterClass === 'assassin'
                            ? 'ร่างเงาหมาป่าทมิฬ (Wolf Shadow)'
                            : 'ร่างเซราฟิม (Divine)'
                          : 'ร่างปกติ'}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {characterClass === 'mage'
                          ? 'คฑาเวท'
                          : characterClass === 'elf'
                            ? 'ธนู'
                            : characterClass === 'assassin'
                              ? 'กริชคู่'
                              : 'ดาบคู่'}
                      </span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenBag();
                  }}
                  className="knight-btn knight-ornate-btn inline-flex min-w-fit shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold text-amber-100"
                >
                  <img
                    src={resolveAssetUrl('/ui/menu-bag.webp')}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="h-4 w-4 object-contain"
                    draggable={false}
                  />
                  <span>จัดอุปกรณ์ / กระเป๋า</span>
                </button>
              </div>

              {/* Section Navigation Tabs */}
              <div className="flex flex-wrap gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => setTab('overview')}
                  className={`knight-btn knight-ornate-btn inline-flex min-w-fit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-extrabold transition-all ${
                    tab === 'overview'
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  <Award className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ข้อมูลตัวละคร</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('stats')}
                  className={`knight-btn knight-ornate-btn inline-flex min-w-fit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-extrabold transition-all ${
                    tab === 'stats'
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ความสามารถ</span>
                  {availableStatPoints > 0 && (
                    <span className="rounded bg-amber-400 px-1 py-0.5 text-[9px] font-black leading-none text-stone-950 tabular-nums">
                      +{availableStatPoints}
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTab('exp')}
                  className={`knight-btn knight-ornate-btn inline-flex min-w-fit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-extrabold transition-all ${
                    tab === 'exp'
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>ค่าประสบการณ์</span>
                </button>
              </div>

              {/* TAB 1: ข้อมูลตัวละคร (General Character Info, Gear & Records) */}
              {tab === 'overview' && (
                <div className="space-y-3">
                  {/* Location, Stance & Honor */}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="space-y-1.5 rounded-lg border border-amber-500/25 bg-stone-950/75 p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <MapPin className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>ตำแหน่งและสถานะปัจจุบัน</span>
                      </div>
                      <div className="space-y-1 text-[11px] tabular-nums">
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">แผนที่ปัจจุบัน</span>
                          <span className="font-bold text-amber-100">{currentMapName}</span>
                        </div>
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">พิกัดในโลก (X, Z)</span>
                          <span className="font-mono font-bold text-sky-200">
                            {coords.x.toFixed(1)}, {coords.z.toFixed(1)}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">อาวุธหลัก</span>
                          <span className="inline-flex items-center gap-1 font-bold text-amber-100">
                            {weaponMode === 'orb' ? (
                              <Sparkles className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
                            ) : weaponMode === 'bow' ? (
                              <BowIcon className="h-3.5 w-3.5 text-sky-300" />
                            ) : weaponMode === 'dagger' ? (
                              <Swords className="h-3.5 w-3.5 text-rose-400" aria-hidden="true" />
                            ) : (
                              <Swords className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                            )}
                            <span>
                              {weaponMode === 'orb'
                                ? 'คฑาเวท'
                                : weaponMode === 'bow'
                                  ? 'ธนู'
                                  : weaponMode === 'dagger'
                                    ? 'กริชคู่'
                                    : 'ดาบคู่'}
                            </span>
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-amber-200/70">โหมดเกราะ</span>
                          <span className="font-bold text-amber-100">
                            {armorEquipped ? `สวมใส่ (${activeSetDef.shortName})` : 'ไม่แสดงเกราะ 3D'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1.5 rounded-lg border border-amber-500/25 bg-stone-950/75 p-2.5">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <Compass className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>เกียรติประวัติและทรัพยากร</span>
                      </div>
                      <div className="space-y-1 text-[11px] tabular-nums">
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">ยศขั้นปัจจุบัน</span>
                          <span className="font-extrabold" style={{ color: rank.badgeColor }}>
                            ขั้น {rank.tier}/5 · {rank.title}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">เป้าหมายเลื่อนยศ</span>
                          <span className="max-w-[60%] text-right font-semibold text-amber-100/90">
                            {rank.nextGoal}
                          </span>
                        </div>
                        <div className="flex justify-between gap-2 border-b border-amber-500/10 pb-1">
                          <span className="text-amber-200/70">ทองคำในกระเป๋า</span>
                          <span className="font-extrabold text-amber-300">
                            {inventory.gold.toLocaleString()} Gold
                          </span>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-amber-200/70">ยาฟื้นฟู / ยาเซราฟิม</span>
                          <span className="font-bold text-emerald-200">
                            {inventory.hpPotions} ขวด / {inventory.divineElixirs} ขวด
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Equipped 7 Class Gear Pieces */}
                  <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 p-2.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <Shield className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>อุปกรณ์สวมใส่ 7 ช่อง</span>
                      </span>
                      <span className="text-[11px] font-bold text-amber-200/75 tabular-nums">
                        สวมใส่แล้ว {equippedPieceCount}/7 ช่อง
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {classGearOrder.map((slot) => {
                        const tier = equippedGear[slot];
                        const isEquipped = tier !== 'none';
                        const eqInst = isEquipped
                          ? getEquippedGearInstance(
                              slot,
                              equippedGear,
                              inventory.gearItems,
                              inventory.equippedGearIds,
                            )
                          : undefined;
                        const upgLv = isEquipped
                          ? (eqInst?.upgradeLevel ?? inventory.gearUpgradeLevels?.[tier]?.[slot] ?? 0)
                          : 0;
                        return (
                          <div
                            key={slot}
                            className={`flex items-center gap-2 rounded-md border px-2 py-1.5 ${
                              isEquipped
                                ? 'border-amber-400/35 bg-stone-900/85'
                                : 'border-stone-700/60 bg-stone-950/60 opacity-75'
                            }`}
                          >
                            <div className="relative flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded border border-amber-500/30 bg-stone-950 p-0.5">
                              {isEquipped ? (
                                <BagItemIcon
                                  itemId={makeGearPieceItemId(tier, slot)}
                                  equippedSet={tier}
                                  characterClass={characterClass}
                                  className="h-full w-full"
                                />
                              ) : (
                                <span className="text-[9px] font-bold text-stone-500">ว่าง</span>
                              )}
                              {upgLv > 0 && (
                                <span className="absolute right-0 top-0 rounded-bl bg-amber-400 px-0.5 text-[8px] font-black text-stone-950">
                                  +{upgLv}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate text-[10px] font-extrabold text-amber-200">
                                {PIECE_SLOT_LABEL_TH[slot]} {upgLv > 0 ? `+${upgLv}` : ''}
                              </div>
                              <div className="truncate text-[10px] text-amber-100/80">
                                {isEquipped ? SET_PIECE_NAMES_TH[tier][slot] : 'ไม่ได้สวมใส่'}
                              </div>
                              {isEquipped && (
                                <div className="text-[9px] font-bold text-sky-300">
                                  {ARMOR_SET_DEFS[tier].shortName} · {TIER_BADGE_TEXT[tier]}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded border border-sky-400/20 bg-stone-900/60 px-2.5 py-1.5 text-[10.5px]">
                      <span className="text-sky-200">
                        ออร่าอาวุธ:{' '}
                        <strong>
                          {weaponAuraTier >= 15
                            ? '+15 สายฟ้าเทพไหลเวียน'
                            : weaponAuraTier >= 13
                              ? '+13 สายฟ้าธรรมชาติหมุนรอบมือ'
                              : weaponAuraTier >= 8
                                ? '+8 แสงสีขาวเข้มข้น'
                                : weaponAuraTier >= 6
                                  ? '+6 แสงสีขาววูบวาบ'
                                  : 'ยังไม่มีออร่า (ตีบวก +6 ขึ้นไป)'}
                        </strong>
                      </span>
                      <span className="text-amber-200">
                        ผีเสื้อชุดเกราะ:{' '}
                        <strong>
                          {butterflyTier >= 15
                            ? '+15 ผีเสื้อใหญ่ ออร่าขาวผสมส้ม'
                            : butterflyTier >= 13
                              ? '+13 ผีเสื้อแสงสีส้ม'
                              : butterflyTier >= 8
                                ? '+8 ผีเสื้อกลาง แสงกระพริบขาว'
                                : butterflyTier >= 6
                                  ? '+6 ผีเสื้อเล็กบนไหล่'
                                  : 'ใส่เกราะครบ 4 ชิ้น +6 ขึ้นไป'}
                        </strong>
                      </span>
                    </div>
                  </div>

                  {/* Lifetime Combat Records */}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 px-2.5 py-2 text-center">
                      <div className="text-[10px] font-bold text-amber-200/75">มอนสเตอร์ที่กำจัด</div>
                      <div className="font-display mt-0.5 text-base font-extrabold text-amber-200 tabular-nums">
                        {monstersSlain.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 px-2.5 py-2 text-center">
                      <div className="text-[10px] font-bold text-amber-200/75">บอสที่พิชิต</div>
                      <div className="font-display mt-0.5 text-base font-extrabold text-rose-300 tabular-nums">
                        {bossesSlain.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 px-2.5 py-2 text-center">
                      <div className="text-[10px] font-bold text-amber-200/75">เหรียญทองในกระเป๋า</div>
                      <div className="font-display mt-0.5 text-base font-extrabold text-sky-300 tabular-nums">
                        {inventory.gold.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 px-2.5 py-2 text-center">
                      <div className="text-[10px] font-bold text-amber-200/75">ดาเมจสูงสุดที่ทำได้</div>
                      <div className="font-display mt-0.5 text-base font-extrabold text-orange-300 tabular-nums">
                        {highestDamage.toLocaleString()}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 2: ความสามารถ (Detailed Capabilities & Stat Breakdown) */}
              {tab === 'stats' && (
                <div className="space-y-3">
                  {/* Manual Stat Allocation Panel (อัพสเตตัสด้วยตัวเอง +5 แต้ม/เลเวล) */}
                  <div className="rounded-lg border border-amber-400/40 bg-stone-950/90 p-2.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>อัพสเตตัสด้วยตัวเอง (+5 แต้ม/เลเวล)</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded border px-2 py-0.5 text-[10.5px] font-extrabold tabular-nums ${
                            availableStatPoints > 0
                              ? 'border-amber-300/80 bg-amber-950/80 text-amber-200'
                              : 'border-stone-700 bg-stone-900 text-stone-400'
                          }`}
                        >
                          แต้มคงเหลือ: {availableStatPoints}
                        </span>
                        {onResetStats &&
                          allocatedStats.str + allocatedStats.agi + allocatedStats.int + allocatedStats.vit > 0 && (
                            <button
                              type="button"
                              onClick={onResetStats}
                              className="knight-btn rounded border border-rose-400/50 bg-rose-950/75 px-2 py-0.5 text-[10px] font-bold text-rose-200 hover:border-rose-300"
                            >
                              รีเซ็ต
                            </button>
                          )}
                      </div>
                    </div>

                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {(
                        [
                          {
                            key: 'str' as StatKey,
                            label: 'STR (พละกำลัง)',
                            effect: 'เพิ่ม ATK กายภาพ & พลังทำลาย',
                            color: 'text-rose-300',
                            effTotal: statBreakdown.current.effectiveStr,
                          },
                          {
                            key: 'agi' as StatKey,
                            label: 'AGI (ความคล่องตัว)',
                            effect: 'เพิ่ม CRIT, ATK & DEF สมดุล',
                            color: 'text-emerald-300',
                            effTotal: statBreakdown.current.effectiveAgi,
                          },
                          {
                            key: 'int' as StatKey,
                            label: 'INT (สติปัญญา)',
                            effect: 'เพิ่มพลังเวท, แรงสกิล & ความแรงคริ',
                            color: 'text-purple-300',
                            effTotal: statBreakdown.current.effectiveInt,
                          },
                          {
                            key: 'vit' as StatKey,
                            label: 'VIT (ความอึด)',
                            effect: 'เพิ่ม Max HP & พลังป้องกัน (DEF)',
                            color: 'text-sky-300',
                            effTotal: statBreakdown.current.effectiveVit,
                          },
                        ] as const
                      ).map((row) => {
                        const baseAlloc = allocatedStats[row.key] ?? 0;
                        const optBonus = Math.max(0, row.effTotal - baseAlloc);
                        return (
                          <div
                            key={row.key}
                            className="flex items-center justify-between gap-2 rounded-md border border-amber-500/20 bg-stone-900/85 px-2.5 py-1.5"
                          >
                            <div className="min-w-0">
                              <div className="flex items-baseline gap-1.5">
                                <span className={`text-[11px] font-extrabold ${row.color}`}>{row.label}</span>
                                <span className="font-mono text-xs font-black text-amber-100 tabular-nums">
                                  {baseAlloc}
                                  {optBonus > 0 && (
                                    <span className="ml-0.5 text-[10px] font-bold text-emerald-300">
                                      (+{optBonus})
                                    </span>
                                  )}
                                </span>
                              </div>
                              <div className="truncate text-[9.5px] text-amber-100/70">{row.effect}</div>
                            </div>
                            <div className="flex shrink-0 items-center gap-1">
                              <button
                                type="button"
                                disabled={!onAllocateStat || availableStatPoints < 1}
                                onClick={() => onAllocateStat?.(row.key, 1)}
                                className="knight-btn rounded border border-amber-400/65 bg-amber-950/80 px-2 py-1 text-[10px] font-extrabold text-amber-100 hover:bg-amber-800/80 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                +1
                              </button>
                              <button
                                type="button"
                                disabled={!onAllocateStat || availableStatPoints < 5}
                                onClick={() => onAllocateStat?.(row.key, 5)}
                                className="knight-btn rounded border border-sky-400/60 bg-sky-950/80 px-2 py-1 text-[10px] font-extrabold text-sky-100 hover:bg-sky-800/80 disabled:cursor-not-allowed disabled:opacity-40"
                              >
                                +5
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Live HP Gauge */}
                  <div className="rounded-lg border border-amber-500/25 bg-stone-950/80 p-2.5">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-extrabold tabular-nums">
                      <span className="text-emerald-200">พลังชีวิตปัจจุบัน (HP)</span>
                      <span className="text-amber-100">
                        {Math.round(playerHp).toLocaleString()} / {Math.round(playerMaxHp).toLocaleString()} (
                        {hpPct.toFixed(0)}%)
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full border border-emerald-400/35 bg-stone-900">
                      <div
                        className="h-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-200"
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>

                  {/* Detailed Combat Stat Table */}
                  <div className="rounded-lg border border-amber-500/25 bg-stone-950/80 p-2.5">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <Flame className="h-3.5 w-3.5 text-orange-300" aria-hidden="true" />
                        <span>รายละเอียดค่าสถานะรบ</span>
                      </span>
                      <span className="text-[10px] font-bold text-amber-200/75">
                        {isMaxLevel ? 'ระดับสูงสุดแล้ว' : `เทียบ Lv.${playerLevel + 1}`}
                      </span>
                    </div>

                    <div className="space-y-1.5 text-[11px] tabular-nums">
                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/20 pb-1 text-[10px] font-bold text-amber-200/75">
                        <span className="col-span-4">ค่าความสามารถ</span>
                        <span className="col-span-3 text-right">รวมปัจจุบัน</span>
                        <span className="col-span-3 text-right">พื้นฐาน + โบนัส</span>
                        <span className="col-span-2 text-right">Lv ถัดไป</span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-emerald-200">HP สูงสุด</span>
                        <span className="col-span-3 text-right font-extrabold text-amber-100">
                          {statBreakdown.current.maxHp.toLocaleString()}
                        </span>
                        <span className="col-span-3 text-right text-[10px] text-emerald-300/90">
                          {statBreakdown.baseNormal.maxHp.toLocaleString()} + {statBreakdown.bonusHp.toLocaleString()}
                        </span>
                        <span className="col-span-2 text-right text-[10px] font-bold text-sky-300">
                          {isMaxLevel
                            ? 'MAX'
                            : `+${Math.max(0, statBreakdown.nextLv.maxHp - statBreakdown.current.maxHp)}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-rose-200">พลังโจมตี (ATK)</span>
                        <span className="col-span-3 text-right font-extrabold text-amber-100">
                          {playerAtk.toLocaleString()}
                        </span>
                        <span className="col-span-3 text-right text-[10px] text-rose-300/90">
                          {statBreakdown.baseNormal.atk.toLocaleString()} + {statBreakdown.bonusAtk.toLocaleString()}
                        </span>
                        <span className="col-span-2 text-right text-[10px] font-bold text-sky-300">
                          {isMaxLevel
                            ? 'MAX'
                            : `+${Math.max(0, statBreakdown.nextLv.atk - statBreakdown.current.atk)}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-sky-200">พลังป้องกัน (DEF)</span>
                        <span className="col-span-3 text-right font-extrabold text-amber-100">
                          {playerDef.toLocaleString()}
                        </span>
                        <span className="col-span-3 text-right text-[10px] text-sky-300/90">
                          {statBreakdown.baseNormal.def.toLocaleString()} + {statBreakdown.bonusDef.toLocaleString()}
                        </span>
                        <span className="col-span-2 text-right text-[10px] font-bold text-sky-300">
                          {isMaxLevel
                            ? 'MAX'
                            : `+${Math.max(0, statBreakdown.nextLv.def - statBreakdown.current.def)}`}
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-amber-200">อัตราคริติคอล</span>
                        <span className="col-span-3 text-right font-extrabold text-amber-200">
                          {(statBreakdown.current.critChance * 100).toFixed(1)}%
                        </span>
                        <span className="col-span-3 text-right text-[10px] text-amber-200/85">
                          {(statBreakdown.baseNormal.critChance * 100).toFixed(1)}% +{' '}
                          {statBreakdown.bonusCritPct.toFixed(1)}%
                        </span>
                        <span className="col-span-2 text-right text-[10px] font-bold text-sky-300">
                          {isMaxLevel ? 'MAX' : '+0.7%'}
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-orange-200">ความแรงคริติคอล</span>
                        <span className="col-span-3 text-right font-extrabold text-orange-200">
                          {Math.round(statBreakdown.current.critMultiplier * 100)}% (x
                          {statBreakdown.current.critMultiplier.toFixed(2)})
                        </span>
                        <span className="col-span-5 text-right text-[10px] text-amber-100/75">
                          {isDivine
                            ? characterClass === 'assassin'
                              ? 'โบนัสเงาหมาป่าทมิฬทำงานอยู่'
                              : 'โบนัสเซราฟิมทำงานอยู่'
                            : `กด R แปลงร่างเป็น x1.78 (${statBreakdown.divinePreview.atk} ATK)`}
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 border-b border-amber-500/10 py-1">
                        <span className="col-span-4 font-bold text-purple-200">โบนัสแรงสกิล</span>
                        <span className="col-span-3 text-right font-extrabold text-purple-200">
                          +{(statBreakdown.current.skillDamageBonus * 100).toFixed(1)}%
                        </span>
                        <span className="col-span-5 text-right text-[10px] text-amber-100/75">
                          จากค่า INT และออฟชั่นพิเศษของอุปกรณ์
                        </span>
                      </div>

                      <div className="grid grid-cols-12 items-center gap-1 pt-1">
                        <span className="col-span-4 font-bold text-rose-300">ดูดเลือด (Lifesteal)</span>
                        <span className="col-span-3 text-right font-extrabold text-rose-300">
                          {(statBreakdown.current.lifestealPct * 100).toFixed(1)}%
                        </span>
                        <span className="col-span-5 text-right text-[10px] text-amber-100/75">
                          ฟื้น HP อัตโนมัติตามดาเมจที่ทำได้
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Active Special Options from Equipped Gear */}
                  {(() => {
                    const activeOpts: Array<{
                      piece: string;
                      opt: NonNullable<NonNullable<InventoryState['gearSpecialOptions']>[string]>[number];
                    }> = [];
                    for (const slot of classGearOrder) {
                      const t = equippedGear[slot];
                      if (t === 'none') continue;
                      const eqInst = getEquippedGearInstance(
                        slot,
                        equippedGear,
                        inventory.gearItems,
                        inventory.equippedGearIds,
                      );
                      const list = eqInst
                        ? eqInst.specialOptions
                        : inventory.gearSpecialOptions?.[makeSpecialOptionKey(t, slot)];
                      if (!list) continue;
                      for (const opt of list) {
                        activeOpts.push({ piece: PIECE_SLOT_LABEL_TH[slot], opt });
                      }
                    }
                    if (activeOpts.length === 0) return null;
                    return (
                      <div className="rounded-lg border border-purple-400/35 bg-stone-950/85 p-2.5">
                        <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-purple-200">
                          <Sparkles className="h-3.5 w-3.5 text-purple-300" aria-hidden="true" />
                          <span>ออฟชั่นพิเศษจากอุปกรณ์ที่สวมใส่อยู่ ({activeOpts.length})</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {activeOpts.map((item, idx) => {
                            const meta = SPECIAL_OPTION_RARITY_META[item.opt.rarity];
                            return (
                              <span
                                key={`${item.piece}_${item.opt.stat}_${idx}`}
                                className="rounded border px-2 py-0.5 text-[10px] font-bold"
                                style={{
                                  color: meta.colorHex,
                                  borderColor: `${meta.colorHex}66`,
                                  backgroundColor: 'rgba(12, 10, 18, 0.9)',
                                }}
                              >
                                {item.piece}: {formatSpecialOptionTh(item.opt)}
                              </span>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Class Skill Details: Separated into Main Skills & Transformation Skills */}
                  <div className="space-y-3 rounded-lg border border-sky-400/25 bg-stone-950/80 p-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                      <span className="flex items-center gap-2 text-[11px] font-extrabold text-sky-200">
                        <img
                          src={
                            characterClass === 'mage'
                              ? MAGE_CLASS_LOGO_URL
                              : characterClass === 'elf'
                                ? ELF_CLASS_LOGO_URL
                                : characterClass === 'assassin'
                                  ? ASSASSIN_CLASS_LOGO_URL
                                  : KNIGHT_CLASS_LOGO_URL
                          }
                          alt=""
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สกิลประจำอาชีพ ({kitDetails.label})</span>
                      </span>
                      <span className="text-[10px] font-bold text-amber-200/80">
                        จุดเด่นอาชีพ:{' '}
                        {characterClass === 'mage'
                          ? 'คฑาเวท (+32% ATK / ตัวบางเลือดน้อย)'
                          : characterClass === 'elf'
                            ? 'ธนู (+5% ATK / +5% CRIT / สมดุล)'
                            : characterClass === 'assassin'
                              ? 'กริชคู่ (+ATK / +CRIT / คอมโบว่องไว)'
                              : 'ดาบคู่ (+32% HP / +40% DEF / ถึกทนทาน)'}
                      </span>
                    </div>

                    {/* Main Skills (Normal Form — 9 skills) */}
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                        <Swords className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                        <span>สกิลหลัก (Main Skills — 9 สกิล)</span>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {getSkillsForClassAndForm(characterClass, 'normal').map((sk) => {
                          const learned = learnedSkills.includes(sk.id);
                          return (
                            <div
                              key={sk.id}
                              className={`flex items-start gap-2 rounded-md border p-1.5 ${
                                learned
                                  ? 'border-amber-500/25 bg-stone-900/80'
                                  : 'border-stone-700/60 bg-stone-950/60 opacity-65'
                              }`}
                            >
                              <div className="h-10 w-10 shrink-0 overflow-hidden rounded border border-amber-400/45 bg-stone-950">
                                <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <span className="truncate text-[11px] font-extrabold text-amber-200">
                                    [{sk.slotIndex + 1}] {sk.nameTh}
                                  </span>
                                  <span className="shrink-0 text-[9px] font-bold text-sky-300">
                                    {learned ? 'พร้อมใช้' : `Lv.${sk.level}`}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[10px] leading-snug text-amber-100/75">{sk.descTh}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Transformation Skills (Seraph Form — 4 skills) */}
                    <div>
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                        <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                        <span>
                          {characterClass === 'assassin'
                            ? 'สกิลร่างเงาหมาป่าทมิฬ (Wolf Shadow — 4 สกิล)'
                            : 'สกิลแปลงร่าง (Transformation Skills — 4 สกิล)'}
                        </span>
                      </div>
                      <div className="grid gap-1.5 sm:grid-cols-2">
                        {getSkillsForClassAndForm(characterClass, 'seraph').map((sk) => (
                          <div
                            key={sk.id}
                            className="flex items-start gap-2 rounded-md border border-sky-400/25 bg-stone-900/75 p-1.5"
                          >
                            <div className="h-10 w-10 shrink-0 overflow-hidden rounded border border-sky-400/45 bg-stone-950">
                              <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-[11px] font-extrabold text-sky-200">
                                  [{sk.slotIndex + 1}] {sk.nameTh}
                                </span>
                                <span className="shrink-0 text-[9px] font-bold text-sky-300">
                                  {isDivine ? 'กำลังใช้ร่างนี้' : 'กด R แปลงร่าง'}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[10px] leading-snug text-amber-100/75">{sk.descTh}</div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 3: ค่าประสบการณ์ (Detailed EXP Progress, Milestones & Monster EXP Yield) */}
              {tab === 'exp' && (
                <div className="space-y-3">
                  {/* Detailed EXP Progress */}
                  <div className="rounded-lg border border-sky-400/35 bg-stone-950/85 p-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <div>
                        <span className="font-display text-sm font-extrabold text-sky-200 tabular-nums">
                          ระดับปัจจุบัน Lv.{playerLevel}
                        </span>
                        <span className="ml-2 text-[11px] text-amber-200/80">
                          {isMaxLevel ? 'ระดับสูงสุดแล้ว' : `เป้าหมายถัดไป Lv.${playerLevel + 1}`}
                        </span>
                      </div>
                      <span className="font-display text-sm font-extrabold text-amber-200 tabular-nums">
                        {expBreakdown.pct.toFixed(1)}%
                      </span>
                    </div>

                    <div className="mt-2 h-3 w-full overflow-hidden rounded-full border border-sky-400/45 bg-stone-900">
                      <div
                        className="h-full bg-gradient-to-r from-sky-500 via-cyan-400 to-amber-300 transition-all duration-300"
                        style={{ width: `${expBreakdown.pct}%` }}
                      />
                    </div>

                    <div className="mt-2.5 grid grid-cols-2 gap-2 text-[11px] tabular-nums sm:grid-cols-4">
                      <div className="rounded border border-amber-500/20 bg-stone-900/70 px-2 py-1.5">
                        <div className="text-[10px] text-amber-200/70">EXP ในระดับนี้</div>
                        <div className="font-extrabold text-sky-200">
                          {isMaxLevel ? 'MAX' : `${playerExp.toLocaleString()} / ${playerExpToNext.toLocaleString()}`}
                        </div>
                      </div>
                      <div className="rounded border border-amber-500/20 bg-stone-900/70 px-2 py-1.5">
                        <div className="text-[10px] text-amber-200/70">ขาดอีกเพื่ออัปเลเวล</div>
                        <div className="font-extrabold text-amber-200">
                          {isMaxLevel ? '0 EXP' : `${expBreakdown.remaining.toLocaleString()} EXP`}
                        </div>
                      </div>
                      <div className="rounded border border-amber-500/20 bg-stone-900/70 px-2 py-1.5">
                        <div className="text-[10px] text-amber-200/70">EXP สะสมทั้งหมด</div>
                        <div className="font-extrabold text-emerald-200">
                          {expBreakdown.cumulativeEarned.toLocaleString()}
                        </div>
                      </div>
                      <div className="rounded border border-amber-500/20 bg-stone-900/70 px-2 py-1.5">
                        <div className="text-[10px] text-amber-200/70">ความคืบหน้าสู่ Lv.50</div>
                        <div className="font-extrabold text-amber-100">
                          {expBreakdown.maxProgressPct.toFixed(1)}%
                        </div>
                      </div>
                    </div>

                    {!isMaxLevel && (
                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/15 pt-2 text-[10px] text-amber-100/80 tabular-nums">
                        <span>
                          EXP ที่ต้องใช้ใน Lv.{playerLevel + 1}:{' '}
                          <strong className="text-sky-200">{expBreakdown.nextLevelReq.toLocaleString()} EXP</strong>
                        </span>
                        <span>
                          รวม EXP ทั้งหมดสู่ Lv.50:{' '}
                          <strong className="text-amber-200">{expBreakdown.totalToMax.toLocaleString()} EXP</strong>
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Level Milestones */}
                  <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 p-2.5">
                    <div className="mb-2 text-[11px] font-extrabold text-amber-200">
                      เส้นทางระดับและรางวัลปลดล็อก (Lv.1 – Lv.{MAX_PLAYER_LEVEL})
                    </div>
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {LEVEL_MILESTONES.map((ms) => {
                        const reached = playerLevel >= ms.level;
                        return (
                          <div
                            key={ms.level}
                            className={`flex items-start justify-between gap-2 rounded border px-2 py-1.5 text-[10px] ${
                              reached
                                ? 'border-emerald-400/40 bg-emerald-950/30 text-emerald-100'
                                : 'border-amber-500/20 bg-stone-900/60 text-amber-100/75'
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-extrabold">
                                Lv.{ms.level} · {ms.title}
                              </div>
                              <div className="mt-0.5 text-[10px] opacity-85">{ms.detail}</div>
                            </div>
                            <span
                              className={`shrink-0 font-bold tabular-nums ${
                                reached ? 'text-emerald-300' : 'text-amber-300/70'
                              }`}
                            >
                              {reached ? 'ปลดล็อกแล้ว' : `อีก ${ms.level - playerLevel} Lv`}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Monster EXP Reference */}
                  <div className="rounded-lg border border-amber-500/25 bg-stone-950/75 p-2.5">
                    <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-extrabold text-amber-200">
                        ตาราง EXP จากมอนสเตอร์และบอส
                        <span className="ml-1.5 text-[10px] font-medium text-amber-300/75">
                          (เลเวลสูงกว่ามอนสเตอร์เกิน 10 ได้ 1 EXP)
                        </span>
                      </span>
                      <span className="text-[10px] text-amber-200/75">
                        ขวด EXP: {inventory.expPotions} ขวด (+180) · ผลึกเวท: {inventory.manaShards} ชิ้น (+60)
                      </span>
                    </div>
                    <div className="grid gap-1 sm:grid-cols-2">
                      {sortedMonsters.map((m) => {
                        const isLevelGapPenalty = playerLevel - m.level > 10;
                        const actualXp = isLevelGapPenalty ? 1 : m.xpReward;
                        const killsNeeded = isMaxLevel
                          ? 0
                          : Math.max(1, Math.ceil(expBreakdown.remaining / Math.max(1, actualXp)));
                        return (
                          <div
                            key={m.kind}
                            className="flex items-center justify-between gap-2 rounded border border-amber-500/15 bg-stone-900/65 px-2 py-1 text-[10px] tabular-nums"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              <div className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded border border-amber-400/35 bg-stone-950/90">
                                <MonsterPortrait3DIcon
                                  kind={m.kind}
                                  name={m.name}
                                  isBoss={m.isBoss}
                                  className="h-full w-full"
                                />
                              </div>
                              <span className="truncate font-bold text-amber-100">
                                Lv.{m.level} {m.name}
                                {m.isBoss ? ' (บอส)' : ''}
                              </span>
                            </div>
                            <span
                              className={`shrink-0 font-extrabold ${
                                isLevelGapPenalty ? 'text-amber-300/80' : 'text-sky-300'
                              }`}
                            >
                              +{actualXp.toLocaleString()} EXP
                              {!isMaxLevel && (
                                <span className="ml-1 font-normal text-amber-200/70">
                                  ({killsNeeded} ตัว)
                                </span>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
