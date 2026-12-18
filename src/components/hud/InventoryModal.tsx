import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Clock, Sparkles, Shield, Swords } from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagGridEntry,
  type BagItemId,
  buildBagGridEntries,
  type InventoryState,
  makeGearPieceItemId,
  MAX_BAG_SLOTS,
  parseGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  type ArmorSetTier,
  compareGearPieceToEquipped,
  type EquippedGearMap,
  formatRemainingDurationTh,
  formatSpecialOptionTh,
  type GearPieceSlot,
  type GearSlotTier,
  type GearSpecialOption,
  getEquippedGearInstance,
  getGearPieceStatBreakdown,
  getHighestSpecialOptionRarity,
  makeSpecialOptionKey,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import type { WeaponMode } from '../../game/character';
import type { CharacterClass } from '../../game/mapData';
import { resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

interface EquipSlotLayout {
  slotId: GearPieceSlot;
  leftPct: string;
  topPct: string;
  widthPct: string;
  heightPct: string;
  shortTag?: string;
}

// 6 shared equipment slots + 1 class-specific main weapon slot (7 total)
const BASE_EQUIP_SLOTS: readonly EquipSlotLayout[] = [
  { slotId: 'helm', leftPct: '25.99%', topPct: '26.30%', widthPct: '5.47%', heightPct: '9.44%', shortTag: 'หัว' },
  { slotId: 'arms', leftPct: '14.95%', topPct: '31.30%', widthPct: '4.95%', heightPct: '8.70%', shortTag: 'แขน' },
  { slotId: 'neck', leftPct: '37.40%', topPct: '31.30%', widthPct: '4.90%', heightPct: '8.70%', shortTag: 'สร้อย' },
  { slotId: 'armor', leftPct: '26.04%', topPct: '46.67%', widthPct: '5.36%', heightPct: '9.54%', shortTag: 'เกราะ' },
  { slotId: 'boots', leftPct: '26.04%', topPct: '67.87%', widthPct: '5.42%', heightPct: '9.72%', shortTag: 'ขา' },
  { slotId: 'ring', leftPct: '37.34%', topPct: '64.17%', widthPct: '4.95%', heightPct: '8.80%', shortTag: 'แหวน' },
];

function getEquipSlotsForClass(characterClass: CharacterClass): readonly EquipSlotLayout[] {
  const weaponSlot: EquipSlotLayout =
    characterClass === 'mage'
      ? { slotId: 'orb', leftPct: '14.55%', topPct: '47.69%', widthPct: '5.35%', heightPct: '9.35%', shortTag: 'คฑา' }
      : characterClass === 'elf'
        ? { slotId: 'bow', leftPct: '14.55%', topPct: '47.69%', widthPct: '5.35%', heightPct: '9.35%', shortTag: 'ธนู' }
        : characterClass === 'assassin'
          ? { slotId: 'dagger', leftPct: '14.55%', topPct: '47.69%', widthPct: '5.35%', heightPct: '9.35%', shortTag: 'กริชคู่' }
          : { slotId: 'sword', leftPct: '14.55%', topPct: '47.69%', widthPct: '5.35%', heightPct: '9.35%', shortTag: 'ดาบคู่' };
  return [...BASE_EQUIP_SLOTS, weaponSlot];
}

const LEGACY_EQUIP_SLOT_MAP: Partial<Record<BagItemId, GearPieceSlot>> = {
  knight_helm: 'helm',
  silver_plate_armor: 'armor',
  knight_gauntlets: 'arms',
  knight_greaves: 'boots',
  lion_ring: 'ring',
  aether_pendant: 'neck',
  knight_sword_set: 'sword',
  celestial_bow: 'bow',
  mystic_orb: 'orb',
};

function formatStatNum(val: number): string {
  const rounded = Number(val.toFixed(1));
  return Number.isInteger(rounded) ? rounded.toLocaleString() : rounded.toFixed(1);
}

export interface InventoryModalProps {
  inventory: InventoryState;
  characterClass?: CharacterClass;
  weaponMode: WeaponMode;
  armorEquipped: boolean;
  equippedSet: ArmorSetTier;
  equippedGear: EquippedGearMap;
  isDivine: boolean;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerAtk: number;
  playerDef: number;
  pvpActive?: boolean;
  onClose: () => void;
  onUseItem: (itemId: BagItemId) => boolean;
  onEquipArmorSet: (tier: ArmorSetTier) => { ok: boolean; message: string };
  onEquipGearPiece: (piece: GearPieceSlot, tier: GearSlotTier, gearUid?: string) => { ok: boolean; message: string };
  onToggleArmor: () => void;
  onOpenShop: () => void;
}

interface DetailModalTarget {
  itemId: BagItemId;
  gearUid?: string;
  upgradeLevel?: number;
  specialOptions?: GearSpecialOption[];
  isEquippedSlot?: boolean;
  expiresAt?: number;
}

export const InventoryModal: React.FC<InventoryModalProps> = React.memo(
  ({
    inventory,
    characterClass = 'knight',
    weaponMode,
    armorEquipped,
    equippedSet,
    equippedGear,
    isDivine,
    playerLevel,
    playerHp,
    playerMaxHp,
    playerAtk,
    playerDef,
    pvpActive = false,
    onClose,
    onUseItem,
    onEquipArmorSet,
    onEquipGearPiece,
    onToggleArmor,
    onOpenShop,
  }) => {
    const [detailTarget, setDetailTarget] = useState<DetailModalTarget | null>(null);
    const [actionHint, setActionHint] = useState<string | null>(null);
    const actionHintTimerRef = useRef<number | null>(null);
    const scrollRef = useRef<HTMLDivElement | null>(null);
    const touchStartYRef = useRef(0);
    const scrollTopStartRef = useRef(0);

    useEffect(() => {
      return () => {
        if (actionHintTimerRef.current !== null) {
          window.clearTimeout(actionHintTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      const handleKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape' && detailTarget) {
          e.preventDefault();
          e.stopPropagation();
          setDetailTarget(null);
          return;
        }
        if (e.code === 'Escape' || e.code === 'KeyB' || e.code === 'KeyI') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', handleKey, true);
      return () => window.removeEventListener('keydown', handleKey, true);
    }, [onClose, detailTarget]);

    const bagEntries = useMemo(
      () => buildBagGridEntries(inventory, weaponMode, armorEquipped, equippedSet, equippedGear),
      [inventory, weaponMode, armorEquipped, equippedSet, equippedGear],
    );

    const entryBySlot = useMemo(() => {
      const map = new Map<number, BagGridEntry>();
      for (const entry of bagEntries) {
        map.set(entry.slotIndex, entry);
      }
      return map;
    }, [bagEntries]);

    const activeSetDef = ARMOR_SET_DEFS[equippedSet];

    const triggerActionFeedback = (msg: string) => {
      if (actionHintTimerRef.current !== null) {
        window.clearTimeout(actionHintTimerRef.current);
      }
      setActionHint(msg);
      actionHintTimerRef.current = window.setTimeout(() => {
        setActionHint(null);
        actionHintTimerRef.current = null;
      }, 2400);
    };

    const getOwnedCount = (id: BagItemId): number => {
      const parsed = parseGearPieceItemId(id);
      if (parsed) {
        return inventory.pieceCounts?.[parsed.tier]?.[parsed.piece] ?? 0;
      }
      const setTier = id.startsWith('set_') ? BAG_ITEM_DEFS[id]?.setTier : undefined;
      if (setTier) {
        return inventory.setCounts?.[setTier] ?? 0;
      }
      switch (id) {
        case 'hp_potion':
          return inventory.hpPotions;
        case 'exp_potion':
          return inventory.expPotions;
        case 'divine_elixir':
          return inventory.divineElixirs;
        case 'warp_scroll':
          return inventory.warpScrolls;
        case 'transform_scroll':
          return inventory.transformScrolls;
        case 'ancient_key':
          return inventory.ancientKeys;
        case 'mana_shard':
          return inventory.manaShards;
        case 'magic_scroll':
          return inventory.magicScrolls;
        case 'beast_trophy':
          return inventory.beastTrophies;
        case 'boss_core':
          return inventory.bossCores;
        case 'crystal_seal':
          return inventory.crystalSeals;
        case 'upgrade_stone_normal':
          return inventory.upgradeStonesNormal;
        case 'upgrade_stone_high':
          return inventory.upgradeStonesHigh;
        case 'upgrade_stone_super':
          return inventory.upgradeStonesSuper;
        case 'mining_gloves':
          return inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0);
        default:
          return 1;
      }
    };

    const handleEquipPieceTier = (piece: GearPieceSlot, tier: GearSlotTier, gearUid?: string) => {
      const res = onEquipGearPiece(piece, tier, gearUid);
      triggerActionFeedback(res.message);
    };

    const handlePrimaryAction = (
      itemId: BagItemId,
      target?: DetailModalTarget | null,
      isPieceEquippedOverride?: boolean,
    ) => {
      const def = BAG_ITEM_DEFS[itemId];
      const parsedPiece = parseGearPieceItemId(itemId);
      if (parsedPiece) {
        if (parsedPiece.piece === 'sword' && characterClass !== 'knight') {
          triggerActionFeedback('ดาบคู่สำหรับอาชีพ Royal Knight เท่านั้น');
          return;
        }
        if (parsedPiece.piece === 'bow' && characterClass !== 'elf') {
          triggerActionFeedback('ธนูสำหรับอาชีพ Elf Archer เท่านั้น');
          return;
        }
        if (parsedPiece.piece === 'orb' && characterClass !== 'mage') {
          triggerActionFeedback('คฑาเวทสำหรับอาชีพ Arcane Mage เท่านั้น');
          return;
        }
        if (parsedPiece.piece === 'dagger' && characterClass !== 'assassin') {
          triggerActionFeedback('กริชคู่สำหรับอาชีพ Shadow Assassin เท่านั้น');
          return;
        }
        const isCurrentlyEquipped =
          typeof isPieceEquippedOverride === 'boolean'
            ? isPieceEquippedOverride
            : equippedGear[parsedPiece.piece] === parsedPiece.tier;
        if (isCurrentlyEquipped) {
          handleEquipPieceTier(parsedPiece.piece, 'none');
        } else {
          handleEquipPieceTier(parsedPiece.piece, parsedPiece.tier, target?.gearUid);
        }
        return;
      }

      const fullSetTier = itemId.startsWith('set_') ? def?.setTier : undefined;
      if (fullSetTier) {
        const res = onEquipArmorSet(fullSetTier);
        triggerActionFeedback(res.message);
        return;
      }
      if (itemId === 'knight_sword_set') {
        if (characterClass !== 'knight') {
          triggerActionFeedback('ดาบคู่สำหรับอาชีพ Royal Knight เท่านั้น');
          return;
        }
        const swTier = equippedGear.sword === 'none' ? 'lv1' : equippedGear.sword;
        triggerActionFeedback(`กำลังถือ ${SET_PIECE_NAMES_TH[swTier].sword} ประจำอาชีพ Royal Knight`);
        return;
      }
      if (itemId === 'celestial_bow') {
        if (characterClass !== 'elf') {
          triggerActionFeedback('ธนูสำหรับอาชีพ Elf Archer เท่านั้น');
          return;
        }
        const bwTier = equippedGear.bow === 'none' ? 'lv1' : equippedGear.bow;
        triggerActionFeedback(`กำลังถือ ${SET_PIECE_NAMES_TH[bwTier].bow} ประจำอาชีพ Elf Archer`);
        return;
      }
      if (itemId === 'mystic_orb') {
        if (characterClass !== 'mage') {
          triggerActionFeedback('คฑาเวทสำหรับอาชีพ Arcane Mage เท่านั้น');
          return;
        }
        const orbTier = equippedGear.orb === 'none' ? 'lv1' : equippedGear.orb;
        triggerActionFeedback(`กำลังถือ ${SET_PIECE_NAMES_TH[orbTier].orb} ประจำอาชีพ Arcane Mage`);
        return;
      }
      if (
        itemId === 'silver_plate_armor' ||
        itemId === 'knight_helm' ||
        itemId === 'knight_gauntlets' ||
        itemId === 'knight_greaves'
      ) {
        onToggleArmor();
        triggerActionFeedback(
          armorEquipped ? `ถอดชุดเกราะแสดงร่างปกติ` : `สวมใส่เกราะจากอุปกรณ์ที่เลือกแล้ว`,
        );
        return;
      }
      if (itemId === 'hp_potion' || itemId === 'divine_elixir') {
        if (pvpActive) {
          triggerActionFeedback('สถานะ PVP: ห้ามใช้ยาฟื้นฟูพลังชีวิตทุกชนิด!');
          return;
        }
        if (playerHp >= playerMaxHp) {
          triggerActionFeedback('พลังชีวิตเต็ม 100% อยู่แล้ว');
          return;
        }
        const ok = onUseItem(itemId);
        triggerActionFeedback(
          ok ? `เริ่มใช้ ${def.nameTh} ค่อยๆ ฟื้นฟูพลังชีวิตแล้ว!` : 'ไม่สามารถใช้ได้ (ไอเทมหมดหรือกำลังติดคูลดาวน์)',
        );
        return;
      }
      if (itemId === 'exp_potion' || itemId === 'mana_shard' || itemId === 'magic_scroll' || itemId === 'boss_core') {
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ใช้ ${def.nameTh} รับ +${def.expValue ?? 0} EXP!` : 'ไม่สามารถใช้ได้ในขณะนี้');
        return;
      }
      if (itemId === 'ancient_key') {
        const ok = onUseItem(itemId);
        triggerActionFeedback(ok ? `ไขขุมทรัพย์รับ +120 ทอง และ +${def.expValue ?? 80} EXP!` : 'ไม่สามารถใช้ได้ในขณะนี้');
        return;
      }
      if (itemId === 'warp_scroll') {
        const ok = onUseItem('warp_scroll');
        triggerActionFeedback(
          ok ? 'กำลังวาร์ปกลับหมู่บ้านสเตมิน่า!' : 'ไม่สามารถใช้ใบวาร์ปได้ในขณะนี้',
        );
        if (ok) onClose();
        return;
      }
      if (itemId === 'transform_scroll') {
        const ok = onUseItem('transform_scroll');
        triggerActionFeedback(
          ok
            ? characterClass === 'assassin'
              ? 'ใช้ใบคัมภีร์แปลงร่างเงาหมาป่าทมิฬ (10 นาที)!'
              : 'ใช้ใบคัมภีร์แปลงร่างเทพเซราฟิม (10 นาที)!'
            : 'ไม่สามารถแปลงร่างได้ (ใบคัมภีร์หมดหรือกำลังแปลงร่าง)',
        );
        if (ok) onClose();
        return;
      }
      if (itemId === 'beast_trophy') {
        onOpenShop();
      }
    };


    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-2 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-label="หน้าต่างกระเป๋าและอุปกรณ์อัศวิน 7 ชิ้น"
      >
        {actionHint && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-[60] max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-emerald-300/80 bg-emerald-950/95 px-4 py-2 text-center text-xs font-extrabold text-emerald-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)]"
          >
            {actionHint}
          </div>
        )}
        <div
          className="relative aspect-video w-[min(94vw,152dvh)] max-w-[1000px] select-none drop-shadow-[0_22px_48px_rgba(0,0,0,0.95)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <img
            src={resolveAssetUrl('/ui/bag-window.webp')}
            alt=""
            referrerPolicy="no-referrer"
            draggable={false}
            className="pointer-events-none block h-full w-full select-none object-contain"
          />

          {/* Top-Right Ornate Bronze Close Rosette (X) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิดหน้าต่างกระเป๋า"
            className="tactile-hud-btn absolute left-[89.5%] top-[11.2%] h-[10.8%] w-[6.2%] rounded-full transition-colors hover:bg-amber-300/20 hover:ring-2 hover:ring-amber-300/65 focus-visible:outline-2 focus-visible:outline-amber-300"
          />

          {/* Left Panel Top: Knight Combat Stats + Visual Armor Toggle (clear of Helm slot) */}
          <div className="absolute left-[7.8%] top-[15.9%] flex w-[39.4%] flex-wrap items-center justify-between gap-x-1.5 gap-y-1 rounded border border-amber-500/30 bg-stone-950/90 px-2 py-[2px] text-[clamp(6.5px,0.84vw,9.8px)] font-bold text-amber-100 shadow-[0_3px_10px_rgba(0,0,0,0.75)]">
            <span className="flex min-w-0 items-center gap-1 whitespace-nowrap text-amber-300">
              <Shield className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              <span>Lv.{playerLevel}</span>
              <span
                className="hidden truncate min-[640px]:inline text-[clamp(6px,0.78vw,9px)]"
                style={{ color: activeSetDef.accentColor }}
              >
                · {activeSetDef.shortName}
              </span>
              {isDivine && <Sparkles className="h-2.5 w-2.5 shrink-0 text-sky-300" aria-hidden="true" />}
            </span>
            <span className="whitespace-nowrap tabular-nums text-emerald-200">
              HP {playerHp}/{playerMaxHp}
            </span>
            <span className="whitespace-nowrap tabular-nums text-amber-200">
              ATK {playerAtk} · DEF {playerDef}
            </span>
            <button
              type="button"
              onClick={() => {
                onToggleArmor();
                triggerActionFeedback(
                  armorEquipped ? 'แสดงร่างปกติ (ไม่สวมเกราะ)' : 'เปิดแสดงผลชิ้นเกราะ 3D',
                );
              }}
              className="knight-btn knight-ornate-btn pointer-events-auto !min-h-0 shrink-0 whitespace-nowrap rounded px-2.5 py-1 text-[clamp(6.5px,0.78vw,9px)] font-extrabold leading-tight text-amber-100"
            >
              {armorEquipped ? 'แสดงเกราะ' : 'ร่างปกติ'}
            </button>
          </div>

          {/* Mask baked dual-weapon artwork on bag-window.webp and present one centered class weapon frame */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-[9.2%] top-[45.2%] flex h-[17.6%] w-[16.0%] flex-col items-center justify-end rounded-md border border-amber-700/20 bg-[radial-gradient(circle_at_50%_42%,rgba(34,24,18,0.98)_0%,rgba(22,15,11,0.99)_70%,rgba(17,11,8,1)_100%)] pb-[3%] shadow-[inset_0_0_14px_rgba(0,0,0,0.65)]"
          >
            <div className="mb-[5%] h-[63%] w-[41%] rounded-[3px] border border-amber-500/45 bg-stone-950/75 shadow-[inset_0_1px_5px_rgba(0,0,0,0.9),0_2px_6px_rgba(0,0,0,0.75)]" />
            <span className="rounded bg-stone-950/85 px-1.5 py-[1px] text-[clamp(6px,0.76vw,9px)] font-extrabold tracking-wide text-amber-200/95">
              {characterClass === 'assassin' ? 'กริชคู่' : characterClass === 'mage' ? 'คฑาเวท' : characterClass === 'elf' ? 'อาวุธธนู' : 'ดาบคู่'}
            </span>
          </div>

          {/* Left Panel: 7 Class-Specific Equipment Slots (1 single main weapon) */}
          {getEquipSlotsForClass(characterClass).map((slot) => {
            const slotTier = equippedGear[slot.slotId];
            const isNone = slotTier === 'none';
            const displayTier: ArmorSetTier = isNone ? 'lv1' : slotTier;
            const pieceItemId = makeGearPieceItemId(displayTier, slot.slotId);
            const isWeaponSlot =
              slot.slotId === 'sword' ||
              slot.slotId === 'bow' ||
              slot.slotId === 'orb' ||
              slot.slotId === 'dagger';
            const lockedByOtherClass =
              (slot.slotId === 'sword' && characterClass !== 'knight') ||
              (slot.slotId === 'bow' && characterClass !== 'elf') ||
              (slot.slotId === 'orb' && characterClass !== 'mage') ||
              (slot.slotId === 'dagger' && characterClass !== 'assassin');
            const isActiveWeapon =
              (slot.slotId === 'sword' && characterClass === 'knight') ||
              (slot.slotId === 'bow' && characterClass === 'elf') ||
              (slot.slotId === 'orb' && characterClass === 'mage') ||
              (slot.slotId === 'dagger' && characterClass === 'assassin');
            const eqInst = !isNone
              ? getEquippedGearInstance(
                  slot.slotId,
                  equippedGear,
                  inventory.gearItems,
                  inventory.equippedGearIds,
                )
              : undefined;
            const selected = Boolean(
              detailTarget &&
                detailTarget.isEquippedSlot &&
                detailTarget.itemId === pieceItemId &&
                (!detailTarget.gearUid || !eqInst || detailTarget.gearUid === eqInst.id),
            );
            const pieceName = lockedByOtherClass
              ? `${PIECE_SLOT_LABEL_TH[slot.slotId]} (อาชีพอื่น)`
              : isNone
                ? `${PIECE_SLOT_LABEL_TH[slot.slotId]} (ยังไม่ได้ใส่)`
                : SET_PIECE_NAMES_TH[displayTier][slot.slotId];
            const slotUpgLv = isNone
              ? 0
              : (eqInst?.upgradeLevel ?? inventory.gearUpgradeLevels?.[displayTier]?.[slot.slotId] ?? 0);
            const slotOpts = isNone
              ? undefined
              : eqInst
                ? eqInst.specialOptions
                : inventory.gearSpecialOptions?.[makeSpecialOptionKey(displayTier, slot.slotId)];

            const tierRingClass =
              slotTier === 'lv50'
                ? 'bg-rose-950/65 ring-1 ring-rose-400/80 hover:brightness-115'
                : slotTier === 'lv40'
                  ? 'bg-amber-950/65 ring-1 ring-amber-300/80 hover:brightness-115'
                  : slotTier === 'lv30'
                    ? 'bg-purple-950/60 ring-1 ring-purple-300/75 hover:brightness-115'
                    : slotTier === 'lv20'
                      ? 'bg-sky-950/60 ring-1 ring-sky-300/75 hover:brightness-115'
                      : slotTier === 'lv10'
                        ? 'bg-emerald-950/55 ring-1 ring-emerald-300/65 hover:brightness-115'
                        : 'bg-amber-950/55 hover:bg-amber-400/15';

            const tierTagTextClass =
              slotTier === 'lv50'
                ? 'text-rose-300'
                : slotTier === 'lv40'
                  ? 'text-amber-300'
                  : slotTier === 'lv30'
                    ? 'text-purple-300'
                    : slotTier === 'lv20'
                      ? 'text-sky-300'
                      : slotTier === 'lv10'
                        ? 'text-emerald-300'
                        : isNone
                          ? 'text-stone-400'
                          : 'text-slate-200';

            return (
              <button
                key={slot.slotId}
                type="button"
                onClick={() => {
                  if (lockedByOtherClass) {
                    triggerActionFeedback(
                      slot.slotId === 'sword'
                        ? 'ช่องดาบคู่สำหรับอาชีพ Royal Knight เท่านั้น'
                        : slot.slotId === 'orb'
                          ? 'ช่องคฑาเวทสำหรับอาชีพ Arcane Mage เท่านั้น'
                          : slot.slotId === 'dagger'
                            ? 'ช่องกริชคู่สำหรับอาชีพ Shadow Assassin เท่านั้น'
                            : 'ช่องธนูสำหรับอาชีพ Elf Archer เท่านั้น',
                    );
                    return;
                  }
                  if (!isNone) {
                    setDetailTarget({
                      itemId: pieceItemId,
                      gearUid: eqInst?.id,
                      upgradeLevel: slotUpgLv,
                      specialOptions: slotOpts,
                      isEquippedSlot: true,
                      expiresAt: eqInst?.expiresAt,
                    });
                  }
                }}
                aria-label={`${pieceName}`}
                className={`tactile-hud-btn absolute flex items-center justify-center rounded-[2px] p-[0.35%] transition-all ${
                  lockedByOtherClass
                    ? 'bg-stone-950/75 opacity-35 grayscale'
                    : selected
                      ? 'bg-amber-400/20 ring-2 ring-amber-300'
                      : isWeaponSlot && isActiveWeapon
                        ? 'bg-sky-950/55 ring-1 ring-sky-300/80'
                        : isNone
                          ? 'bg-transparent hover:bg-amber-300/12'
                          : !armorEquipped && !isWeaponSlot && slot.slotId !== 'ring' && slot.slotId !== 'neck'
                            ? 'bg-stone-950/65 opacity-60 grayscale hover:opacity-90'
                            : tierRingClass
                }`}
                style={{
                  left: slot.leftPct,
                  top: slot.topPct,
                  width: slot.widthPct,
                  height: slot.heightPct,
                }}
              >
                {!isNone && (
                  <BagItemIcon
                    itemId={pieceItemId}
                    equippedSet={displayTier}
                    characterClass={characterClass}
                    className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]"
                  />
                )}
                {slotUpgLv > 0 && (
                  <span
                    className={`pointer-events-none absolute right-0 top-0 rounded-bl px-0.5 text-[clamp(5.5px,0.68vw,8px)] font-black leading-tight ${
                      slotUpgLv >= 15
                        ? 'bg-amber-400 text-stone-950'
                        : slotUpgLv >= 13
                          ? 'bg-orange-600 text-white'
                          : slotUpgLv >= 8
                            ? 'bg-sky-500 text-stone-950'
                            : 'bg-stone-900/95 text-amber-200'
                    }`}
                  >
                    +{slotUpgLv}
                  </span>
                )}
                {!isNone && (
                  <span
                    className={`pointer-events-none absolute bottom-0 right-0 rounded-tl bg-stone-950/92 px-1 text-[clamp(5.5px,0.66vw,8px)] font-extrabold leading-tight ${tierTagTextClass}`}
                  >
                    {isWeaponSlot && isActiveWeapon
                      ? 'ใช้'
                      : slotTier.replace('lv', '')}
                  </span>
                )}
                {!isNone &&
                  (() => {
                    const hiRarity = getHighestSpecialOptionRarity(slotOpts);
                    if (!hiRarity) return null;
                    return (
                      <span
                        className="pointer-events-none absolute left-0.5 top-0.5 h-1.5 w-1.5 rounded-full shadow-[0_0_6px_currentColor]"
                        style={{ backgroundColor: SPECIAL_OPTION_RARITY_META[hiRarity].colorHex }}
                        title="มีออฟชั่นพิเศษ"
                      />
                    );
                  })()}
              </button>
            );
          })}


          {/* Right Panel Header: 200-Slot Capacity Indicator */}
          <div className="pointer-events-none absolute left-[53.45%] top-[30.6%] flex w-[36.3%] items-center justify-between rounded border border-amber-500/35 bg-stone-950/88 px-2 py-0.5 text-[clamp(6.5px,0.78vw,9.5px)] font-extrabold text-amber-200">
            <span className="tabular-nums">
              ช่องเก็บของ {bagEntries.length}/{MAX_BAG_SLOTS}
            </span>
            <span className="text-amber-200/70">เลื่อนขึ้น-ลงได้</span>
          </div>

          {/* Right Panel: 200-Slot Scrollable (7 columns) Inventory Viewport */}
          <div
            ref={scrollRef}
            className="bag-scroll pointer-events-auto absolute left-[53.45%] top-[35.5%] h-[45.6%] w-[36.3%] overflow-y-scroll overscroll-contain rounded border border-amber-500/40 bg-[#100d0b]/86 p-[0.65%] shadow-[inset_0_2px_10px_rgba(0,0,0,0.88)]"
            style={{ touchAction: 'pan-y', WebkitOverflowScrolling: 'touch' }}
            onWheel={(e) => e.stopPropagation()}
            onTouchStart={(e) => {
              e.stopPropagation();
              if (scrollRef.current) {
                touchStartYRef.current = e.touches[0].clientY;
                scrollTopStartRef.current = scrollRef.current.scrollTop;
              }
            }}
            onTouchMove={(e) => {
              e.stopPropagation();
              if (scrollRef.current) {
                const dy = touchStartYRef.current - e.touches[0].clientY;
                scrollRef.current.scrollTop = scrollTopStartRef.current + dy;
              }
            }}
            onTouchEnd={(e) => {
              e.stopPropagation();
            }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={`ตารางช่องเก็บของ ${MAX_BAG_SLOTS} ช่อง แบบเลื่อนได้`}
          >
            <div className="grid grid-cols-7 gap-[clamp(3px,0.42vw,5px)] pb-10">
              {Array.from({ length: MAX_BAG_SLOTS }, (_, idx) => {
                const entry = entryBySlot.get(idx);
                const isSelected = entry
                  ? detailTarget?.itemId === entry.itemId &&
                    (entry.gearUid
                      ? detailTarget.gearUid === entry.gearUid &&
                        Boolean(detailTarget.isEquippedSlot) === entry.equipped
                      : true)
                  : false;
                const entryDef = entry ? BAG_ITEM_DEFS[entry.itemId] : null;
                const entrySetReq = entryDef?.setTier ? ARMOR_SET_DEFS[entryDef.setTier].requiredLevel : 0;
                const entryLocked = entrySetReq > 0 && playerLevel < entrySetReq;
                const entryParsed = entry ? parseGearPieceItemId(entry.itemId) : null;
                const entryUpgLv =
                  entry?.upgradeLevel ??
                  (entryParsed ? (inventory.gearUpgradeLevels?.[entryParsed.tier]?.[entryParsed.piece] ?? 0) : 0);
                const entryOpts =
                  entry?.specialOptions ??
                  (entryParsed && !inventory.gearItems
                    ? inventory.gearSpecialOptions?.[makeSpecialOptionKey(entryParsed.tier, entryParsed.piece)]
                    : undefined);

                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!entry}
                    onClick={() => {
                      if (!entry) return;
                      const parsed = parseGearPieceItemId(entry.itemId);
                      setDetailTarget({
                        itemId: entry.itemId,
                        gearUid: entry.gearUid,
                        upgradeLevel: entry.upgradeLevel,
                        specialOptions: entry.specialOptions,
                        isEquippedSlot: entry.equipped,
                        expiresAt: entry.expiresAt,
                      });
                      if (parsed && entryLocked) {
                        triggerActionFeedback(
                          `${PIECE_SLOT_LABEL_TH[parsed.piece]} กำหนด Lv.${entrySetReq}+ (ปัจจุบัน Lv.${playerLevel})`,
                        );
                      } else if (entryLocked) {
                        triggerActionFeedback(`ชุดนี้กำหนดเลเวล ${entrySetReq}+ (ปัจจุบัน Lv.${playerLevel})`);
                      }
                    }}
                    aria-label={
                      entry
                        ? `${BAG_ITEM_DEFS[entry.itemId]?.nameTh ?? entry.itemId} จำนวน ${entry.count}`
                        : `ช่องเก็บของว่าง ${idx + 1}`
                    }
                    className={`tactile-hud-btn relative flex aspect-square w-full items-center justify-center rounded-[3px] border p-[6%] transition-all ${
                      entry
                        ? isSelected
                          ? 'border-amber-300 bg-amber-300/20 ring-1 ring-amber-300'
                          : entryLocked
                            ? 'border-rose-500/40 bg-stone-900/80 opacity-70 hover:bg-rose-400/15'
                            : 'border-amber-500/35 bg-stone-900/80 hover:border-amber-300/70 hover:bg-amber-300/12'
                        : 'cursor-default border-amber-700/20 bg-stone-950/55'
                    }`}
                  >
                    {entry && (
                      <>
                        <BagItemIcon
                          itemId={entry.itemId}
                          equippedSet={equippedSet}
                          characterClass={characterClass}
                          className="h-full w-full drop-shadow-[0_2px_4px_rgba(0,0,0,0.85)]"
                        />
                        {entry.count > 1 && (
                          <span className="font-display pointer-events-none absolute -bottom-0.5 right-0 rounded bg-stone-950/92 px-0.5 text-[clamp(6px,0.75vw,9px)] font-extrabold leading-tight tabular-nums text-amber-100">
                            {entry.count}
                          </span>
                        )}
                        {entryUpgLv > 0 && (
                          <span className="pointer-events-none absolute right-0 top-0 rounded-bl bg-amber-500/95 px-0.5 text-[clamp(5px,0.62vw,7.5px)] font-black text-stone-950">
                            +{entryUpgLv}
                          </span>
                        )}
                        {entry.equipped && (
                          <span className="pointer-events-none absolute left-0 top-0 rounded-br bg-emerald-950/95 px-1 text-[clamp(5px,0.64vw,8px)] font-extrabold text-emerald-300">
                            ใช้
                          </span>
                        )}
                        {entryParsed &&
                          (() => {
                            const hiRarity = getHighestSpecialOptionRarity(entryOpts);
                            if (!hiRarity) return null;
                            return (
                              <span
                                className="pointer-events-none absolute bottom-0.5 left-0.5 h-1.5 w-1.5 rounded-full"
                                style={{
                                  backgroundColor: SPECIAL_OPTION_RARITY_META[hiRarity].colorHex,
                                  boxShadow: `0 0 6px ${SPECIAL_OPTION_RARITY_META[hiRarity].colorHex}`,
                                }}
                              />
                            );
                          })()}
                        {typeof entry.expiresAt === 'number' && entry.expiresAt > 0 && (
                          <span
                            title={`ไอเทมจำกัดเวลา · ${formatRemainingDurationTh(entry.expiresAt)}`}
                            className="pointer-events-none absolute bottom-0 right-0 flex items-center gap-0.5 rounded-tl bg-amber-950/95 px-0.5 text-[clamp(4.8px,0.6vw,7px)] font-extrabold text-amber-300"
                          >
                            <Clock className="h-2 w-2 shrink-0" aria-hidden="true" />
                            <span>1ว</span>
                          </span>
                        )}
                        {entryLocked && (
                          <span className="pointer-events-none absolute bottom-0 left-0 rounded-tr bg-rose-950/95 px-0.5 text-[clamp(5px,0.62vw,7.5px)] font-extrabold text-rose-200">
                            Lv.{entrySetReq}
                          </span>
                        )}
                      </>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom-Right Gold Coin Bar Display (aligned inside Gold trough 60.5%..71.5%) */}
          <div className="pointer-events-none absolute left-[60.5%] top-[88.7%] flex h-[3.7%] w-[11.0%] items-center justify-end px-1.5">
            <span className="font-display truncate text-[clamp(8.5px,1.08vw,13px)] font-extrabold tabular-nums text-amber-200 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              {inventory.gold.toLocaleString()}
            </span>
          </div>

          {/* Bottom-Right Cash Currency Bar Display (aligned inside Cash trough 75.8%..83.7%) */}
          <div className="pointer-events-none absolute left-[75.8%] top-[88.7%] flex h-[3.7%] w-[7.9%] items-center justify-end px-1.5">
            <span className="font-display truncate text-[clamp(8.5px,1.08vw,13px)] font-extrabold tabular-nums text-emerald-300 drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
              0
            </span>
          </div>
        </div>

        {/* Ornate Item Detail Modal on Bag Slot Click */}
        {detailTarget && (() => {
          const detailModalItemId = detailTarget.itemId;
          const modalDef = BAG_ITEM_DEFS[detailModalItemId] ?? BAG_ITEM_DEFS.hp_potion;
          const modalParsed = parseGearPieceItemId(detailModalItemId);
          const resolvedInst = detailTarget.gearUid
            ? inventory.gearItems?.find((g) => g.id === detailTarget.gearUid)
            : undefined;
          const modalCount = resolvedInst ? resolvedInst.count : getOwnedCount(detailModalItemId);
          const modalUpgLv = modalParsed
            ? (resolvedInst?.upgradeLevel ??
              detailTarget.upgradeLevel ??
              inventory.gearUpgradeLevels?.[modalParsed.tier]?.[modalParsed.piece] ??
              0)
            : 0;
          const modalSpecialOptions = modalParsed
            ? (resolvedInst?.specialOptions ??
              detailTarget.specialOptions ??
              (!inventory.gearItems
                ? inventory.gearSpecialOptions?.[makeSpecialOptionKey(modalParsed.tier, modalParsed.piece)]
                : undefined))
            : undefined;
          const modalSetDef = modalDef.setTier ? ARMOR_SET_DEFS[modalDef.setTier] : null;
          const modalReqLv = modalSetDef?.requiredLevel ?? 1;
          const modalLocked = Boolean(modalSetDef && playerLevel < modalReqLv);
          const modalPieceEquipped = Boolean(
            modalParsed &&
              (detailTarget.gearUid
                ? inventory.equippedGearIds?.[modalParsed.piece] === detailTarget.gearUid &&
                  Boolean(detailTarget.isEquippedSlot)
                : Boolean(detailTarget.isEquippedSlot) ||
                  (!inventory.gearItems && equippedGear[modalParsed.piece] === modalParsed.tier)),
          );
          const modalComparison =
            modalParsed && !modalPieceEquipped
              ? compareGearPieceToEquipped({
                  tier: modalParsed.tier,
                  piece: modalParsed.piece,
                  upgradeLevel: modalUpgLv,
                  specialOptions: modalSpecialOptions,
                  equippedGear,
                  gearItems: inventory.gearItems,
                  equippedGearIds: inventory.equippedGearIds,
                  gearUpgradeLevels: inventory.gearUpgradeLevels,
                  gearSpecialOptions: inventory.gearSpecialOptions,
                  characterClass,
                })
              : null;
          const modalFullSetEquipped = Boolean(
            detailModalItemId.startsWith('set_') &&
              modalDef.setTier &&
              armorEquipped &&
              equippedSet === modalDef.setTier,
          );
          const modalCanAct = modalParsed
            ? modalPieceEquipped
              ? true
              : modalCount > 0 && !modalLocked
            : modalDef.setTier !== undefined
              ? modalCount > 0 && !modalLocked && !modalFullSetEquipped
              : modalDef.category === 'equipment' ||
                ((detailModalItemId === 'hp_potion' ||
                  detailModalItemId === 'exp_potion' ||
                  detailModalItemId === 'divine_elixir' ||
                  detailModalItemId === 'warp_scroll' ||
                  detailModalItemId === 'transform_scroll' ||
                  detailModalItemId === 'ancient_key' ||
                  detailModalItemId === 'mana_shard' ||
                  detailModalItemId === 'magic_scroll' ||
                  detailModalItemId === 'boss_core') &&
                  modalCount > 0) ||
                (detailModalItemId === 'beast_trophy' && modalCount > 0);
          const modalBtnLabel = modalParsed
            ? modalPieceEquipped
              ? 'ถอดออก'
              : modalLocked
                ? `ต้องการ Lv.${modalReqLv}`
                : `สวมใส่${PIECE_SLOT_LABEL_TH[modalParsed.piece]}`
            : modalDef.setTier
              ? modalFullSetEquipped
                ? 'กำลังสวมใส่'
                : modalLocked
                  ? `ต้องการ Lv.${modalReqLv}`
                  : 'สวมใส่ทั้งชุด'
              : pvpActive && (detailModalItemId === 'hp_potion' || detailModalItemId === 'divine_elixir')
                ? 'ห้ามใช้ระหว่าง PVP'
                : detailModalItemId === 'transform_scroll'
                  ? 'ใช้แปลงร่าง (10 นาที)'
                  : detailModalItemId === 'warp_scroll'
                    ? 'วาร์ปกลับหมู่บ้าน'
                    : detailModalItemId === 'beast_trophy'
                      ? 'ไปร้านค้าเพื่อขาย'
                      : detailModalItemId === 'ancient_key'
                        ? 'ใช้เปิดขุมทรัพย์'
                        : detailModalItemId === 'exp_potion' ||
                            detailModalItemId === 'mana_shard' ||
                            detailModalItemId === 'magic_scroll' ||
                            detailModalItemId === 'boss_core'
                          ? 'กดใช้รับ EXP'
                          : 'ใช้งานไอเทม';
          const modalRarityText =
            modalDef.rarity === 'legendary'
              ? 'ตำนาน (Legendary)'
              : modalDef.rarity === 'epic'
                ? 'มหากาพย์ (Epic)'
                : modalDef.rarity === 'rare'
                  ? 'หายาก (Rare)'
                  : 'ทั่วไป (Common)';
          const modalExpiresAt = resolvedInst?.expiresAt ?? detailTarget.expiresAt;
          const modalRarityBadge =
            modalDef.rarity === 'legendary'
              ? 'border-sky-400/60 bg-sky-950/75 text-sky-200'
              : modalDef.rarity === 'epic'
                ? 'border-amber-400/60 bg-amber-950/75 text-amber-200'
                : modalDef.rarity === 'rare'
                  ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-200'
                  : 'border-stone-500/50 bg-stone-900/80 text-stone-200';

          return (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-3"
              onPointerDown={(e) => {
                e.stopPropagation();
                if (e.target === e.currentTarget) setDetailTarget(null);
              }}
            >
              <div
                className="w-[min(92vw,420px)]"
                onPointerDown={(e) => e.stopPropagation()}
              >
                <OrnateModalFrame
                  title="รายละเอียดไอเทม"
                  onClose={() => setDetailTarget(null)}
                  bodyClassName="px-4 py-3 max-h-[82dvh] overflow-y-auto"
                >
                  <div className="space-y-3 text-xs text-amber-100">
                    <div className="flex items-start gap-3 rounded-lg border border-amber-500/35 bg-stone-950/85 p-3">
                      <div className="relative h-16 w-16 shrink-0 rounded-lg border border-amber-400/60 bg-stone-900 p-1.5 shadow-inner">
                        <BagItemIcon itemId={detailModalItemId} equippedSet={equippedSet} characterClass={characterClass} />
                        {modalUpgLv > 0 && (
                          <span className="absolute right-0.5 top-0.5 rounded bg-amber-400 px-1 text-[10px] font-black text-stone-950">
                            +{modalUpgLv}
                          </span>
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="font-display text-sm font-black leading-snug text-amber-200">
                          {modalParsed
                            ? `${SET_PIECE_NAMES_TH[modalParsed.tier][modalParsed.piece]}${modalUpgLv > 0 ? ` +${modalUpgLv}` : ''}`
                            : modalDef.nameTh}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`rounded border px-1.5 py-0.5 text-[10px] font-bold ${modalRarityBadge}`}>
                            {modalRarityText}
                          </span>
                          <span className="rounded border border-amber-500/35 bg-stone-900 px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-amber-200">
                            คงเหลือ x{modalCount.toLocaleString()}
                          </span>
                        </div>
                        {typeof modalExpiresAt === 'number' && modalExpiresAt > 0 && (
                          <div className="inline-flex items-center gap-1 rounded border border-amber-400/55 bg-amber-950/70 px-2 py-0.5 text-[10px] font-extrabold text-amber-200">
                            <Clock className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
                            <span>
                              ไอเทมจำกัดเวลา (1 วัน) · {formatRemainingDurationTh(modalExpiresAt)} (หายไปอัตโนมัติเมื่อครบกำหนด)
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {(() => {
                      const legacySlot = LEGACY_EQUIP_SLOT_MAP[detailModalItemId];
                      const legacyTier: ArmorSetTier | null = legacySlot
                        ? equippedGear[legacySlot] === 'none'
                          ? equippedSet
                          : equippedGear[legacySlot]
                        : null;
                      const legacyEqInst =
                        legacySlot && legacyTier
                          ? getEquippedGearInstance(
                              legacySlot,
                              equippedGear,
                              inventory.gearItems,
                              inventory.equippedGearIds,
                            )
                          : undefined;
                      const pieceBreakdown = modalParsed
                        ? getGearPieceStatBreakdown(modalParsed.tier, modalParsed.piece, modalUpgLv)
                        : legacySlot && legacyTier
                          ? getGearPieceStatBreakdown(
                              legacyTier,
                              legacySlot,
                              legacyEqInst?.upgradeLevel ??
                                inventory.gearUpgradeLevels?.[legacyTier]?.[legacySlot] ??
                                0,
                            )
                          : null;

                      return (
                        <div className="space-y-2 rounded-lg border border-amber-500/25 bg-stone-950/80 p-3 text-[11px] leading-relaxed text-amber-100/90">
                          <p>{modalDef.shortEffect}</p>

                          {pieceBreakdown && (
                            <div className="space-y-1.5 rounded-md border border-emerald-400/30 bg-stone-900/90 p-2.5">
                              <div className="flex items-center justify-between gap-2 text-[10.5px] font-extrabold text-emerald-300">
                                <span>
                                  ค่าสเตตัสที่เพิ่ม ({PIECE_SLOT_LABEL_TH[pieceBreakdown.piece]})
                                  {pieceBreakdown.upgradeLevel > 0 ? ` · ตีบวก +${pieceBreakdown.upgradeLevel}` : ''}
                                </span>
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9.5px] ${
                                    modalLocked
                                      ? 'bg-rose-950/90 text-rose-300'
                                      : modalPieceEquipped
                                        ? 'bg-emerald-950/90 text-emerald-200'
                                        : 'bg-stone-800 text-amber-200'
                                  }`}
                                >
                                  {modalLocked
                                    ? `ต้องการ Lv.${pieceBreakdown.requiredLevel}+`
                                    : modalPieceEquipped
                                      ? 'กำลังสวมใส่'
                                      : `ใช้ได้ Lv.${pieceBreakdown.requiredLevel}+`}
                                </span>
                              </div>

                              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] tabular-nums">
                                {(pieceBreakdown.baseAtkPct > 0 || pieceBreakdown.upgradeAtk > 0) && (
                                  <div className="rounded border border-amber-500/20 bg-stone-950/80 px-2 py-1">
                                    <div className="text-[9.5px] text-amber-200/75">พลังโจมตี (ATK)</div>
                                    <div className="font-extrabold text-amber-300">
                                      {pieceBreakdown.baseAtkPct > 0 && `+${formatStatNum(pieceBreakdown.baseAtkPct)}%`}
                                      {pieceBreakdown.upgradeAtk > 0 && (
                                        <span className="ml-1 text-emerald-300">+{pieceBreakdown.upgradeAtk}</span>
                                      )}
                                    </div>
                                    {pieceBreakdown.upgradeAtk > 0 && (
                                      <div className="text-[9px] text-emerald-300/80">
                                        ตีบวก +{pieceBreakdown.upgradeLevel}: +{pieceBreakdown.upgradeAtk} ATK
                                      </div>
                                    )}
                                  </div>
                                )}

                                {pieceBreakdown.stanceAtkPct > 0 && (
                                  <div className="rounded border border-sky-400/25 bg-stone-950/80 px-2 py-1">
                                    <div className="text-[9.5px] text-sky-200/80">
                                      โบนัสถือ
                                      {pieceBreakdown.piece === 'sword'
                                        ? 'ดาบคู่'
                                        : pieceBreakdown.piece === 'orb'
                                          ? 'คฑาเวท'
                                          : pieceBreakdown.piece === 'dagger'
                                            ? 'กริชคู่'
                                            : 'ธนู'}
                                    </div>
                                    <div className="font-extrabold text-sky-300">
                                      +{pieceBreakdown.stanceAtkPct}% ATK
                                    </div>
                                  </div>
                                )}

                                {pieceBreakdown.totalHp > 0 && (
                                  <div className="rounded border border-emerald-500/20 bg-stone-950/80 px-2 py-1">
                                    <div className="text-[9.5px] text-emerald-200/75">พลังชีวิต (Max HP)</div>
                                    <div className="font-extrabold text-emerald-300">
                                      +{formatStatNum(pieceBreakdown.totalHp)}
                                    </div>
                                    {pieceBreakdown.upgradeHp > 0 && (
                                      <div className="text-[9px] text-emerald-300/80">
                                        พื้นฐาน +{formatStatNum(pieceBreakdown.baseHp)} · ตีบวก +{pieceBreakdown.upgradeHp}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {pieceBreakdown.totalDef > 0 && (
                                  <div className="rounded border border-sky-500/20 bg-stone-950/80 px-2 py-1">
                                    <div className="text-[9.5px] text-sky-200/75">พลังป้องกัน (DEF)</div>
                                    <div className="font-extrabold text-sky-300">
                                      +{formatStatNum(pieceBreakdown.totalDef)}
                                    </div>
                                    {pieceBreakdown.upgradeDef > 0 && (
                                      <div className="text-[9px] text-emerald-300/80">
                                        พื้นฐาน +{formatStatNum(pieceBreakdown.baseDef)} · ตีบวก +{pieceBreakdown.upgradeDef}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {pieceBreakdown.totalCritPct > 0 && (
                                  <div className="rounded border border-rose-400/20 bg-stone-950/80 px-2 py-1">
                                    <div className="text-[9.5px] text-rose-200/75">คริติคอล (CRIT)</div>
                                    <div className="font-extrabold text-rose-300">
                                      +{formatStatNum(pieceBreakdown.totalCritPct)}%
                                    </div>
                                    {pieceBreakdown.upgradeCritPct > 0 && (
                                      <div className="text-[9px] text-emerald-300/80">
                                        {pieceBreakdown.baseCritPct > 0
                                          ? `พื้นฐาน +${formatStatNum(pieceBreakdown.baseCritPct)}% · ตีบวก +${formatStatNum(pieceBreakdown.upgradeCritPct)}%`
                                          : `ตีบวก +${pieceBreakdown.upgradeLevel}: +${formatStatNum(pieceBreakdown.upgradeCritPct)}%`}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                              {modalSpecialOptions && modalSpecialOptions.length > 0 && (
                                <div className="mt-2 space-y-1 rounded border border-purple-400/40 bg-purple-950/35 p-2">
                                  <div className="flex items-center gap-1 text-[10px] font-extrabold text-purple-200">
                                    <Sparkles className="h-3 w-3 text-purple-300" aria-hidden="true" />
                                    <span>ออฟชั่นพิเศษ (Special Options)</span>
                                  </div>
                                  <div className="space-y-0.5">
                                    {modalSpecialOptions.map((opt, oi) => {
                                      const meta = SPECIAL_OPTION_RARITY_META[opt.rarity];
                                      return (
                                        <div
                                          key={`${opt.stat}_${oi}`}
                                          className="flex items-center justify-between gap-2 text-[10.5px] font-bold"
                                          style={{ color: meta.colorHex }}
                                        >
                                          <span>✦ {formatSpecialOptionTh(opt)}</span>
                                          <span className="text-[9px] opacity-85">{meta.labelTh}</span>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {modalComparison && modalParsed && (
                                <div
                                  className={`mt-2 space-y-1 rounded border p-2 ${
                                    modalComparison.status === 'better' || modalComparison.status === 'empty_slot'
                                      ? 'border-emerald-400/60 bg-emerald-950/45'
                                      : modalComparison.status === 'equal'
                                        ? 'border-stone-500/45 bg-stone-900/75'
                                        : 'border-rose-400/45 bg-rose-950/35'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                                    <span
                                      className={`text-[10.5px] font-black ${
                                        modalComparison.status === 'better' || modalComparison.status === 'empty_slot'
                                          ? 'text-emerald-300'
                                          : modalComparison.status === 'equal'
                                            ? 'text-stone-200'
                                            : modalComparison.status === 'wrong_class'
                                              ? 'text-rose-300'
                                              : 'text-amber-200'
                                      }`}
                                    >
                                      {modalComparison.status === 'better'
                                        ? '▲ ไอเทมนี้ดีกว่าที่สวมใส่อยู่'
                                        : modalComparison.status === 'empty_slot'
                                          ? '▲ ไอเทมนี้ดีกว่า (ช่องสวมใส่ยังว่าง)'
                                          : modalComparison.status === 'equal'
                                            ? '＝ พลังเทียบเท่าที่สวมใส่อยู่'
                                            : modalComparison.status === 'wrong_class'
                                              ? '✕ อาวุธของอาชีพอื่น (สวมใส่ไม่ได้)'
                                              : '▼ พลังต่ำกว่าที่สวมใส่อยู่'}
                                    </span>
                                    {modalComparison.equippedSummary && (
                                      <span className="text-[9.5px] font-semibold text-amber-100/75">
                                        เทียบกับ:{' '}
                                        {SET_PIECE_NAMES_TH[modalComparison.equippedSummary.tier][modalParsed.piece]}
                                        {modalComparison.equippedSummary.upgradeLevel > 0
                                          ? ` +${modalComparison.equippedSummary.upgradeLevel}`
                                          : ''}
                                      </span>
                                    )}
                                  </div>

                                  {modalComparison.status !== 'wrong_class' && (
                                    <div className="flex flex-wrap gap-1 text-[9.5px] font-bold tabular-nums">
                                      {modalComparison.upgradeLevelDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.upgradeLevelDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          ตีบวก {modalComparison.upgradeLevelDiff > 0 ? `+${modalComparison.upgradeLevelDiff}` : modalComparison.upgradeLevelDiff} ระดับ
                                        </span>
                                      )}
                                      {modalComparison.atkPctDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.atkPctDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          ATK {modalComparison.atkPctDiff > 0 ? `+${formatStatNum(modalComparison.atkPctDiff)}%` : `${formatStatNum(modalComparison.atkPctDiff)}%`}
                                        </span>
                                      )}
                                      {modalComparison.upgradeAtkDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.upgradeAtkDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          พลังโจมตี {modalComparison.upgradeAtkDiff > 0 ? `+${modalComparison.upgradeAtkDiff}` : modalComparison.upgradeAtkDiff}
                                        </span>
                                      )}
                                      {modalComparison.hpDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.hpDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          HP {modalComparison.hpDiff > 0 ? `+${formatStatNum(modalComparison.hpDiff)}` : formatStatNum(modalComparison.hpDiff)}
                                        </span>
                                      )}
                                      {modalComparison.defDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.defDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          DEF {modalComparison.defDiff > 0 ? `+${formatStatNum(modalComparison.defDiff)}` : formatStatNum(modalComparison.defDiff)}
                                        </span>
                                      )}
                                      {modalComparison.critPctDiff !== 0 && (
                                        <span
                                          className={`rounded px-1.5 py-0.5 ${
                                            modalComparison.critPctDiff > 0
                                              ? 'bg-emerald-900/80 text-emerald-200'
                                              : 'bg-rose-900/70 text-rose-200'
                                          }`}
                                        >
                                          CRIT {modalComparison.critPctDiff > 0 ? `+${formatStatNum(modalComparison.critPctDiff)}%` : `${formatStatNum(modalComparison.critPctDiff)}%`}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          )}

                          {!pieceBreakdown && modalSetDef && (
                            <div className="space-y-1.5 rounded-md border border-sky-400/30 bg-stone-900/90 p-2.5">
                              <div className="flex items-center justify-between text-[10.5px] font-extrabold text-sky-200">
                                <span>ค่าสเตตัสรวมทั้งเซ็ต ({modalSetDef.shortName})</span>
                                <span className={modalLocked ? 'text-rose-300' : 'text-emerald-300'}>
                                  Lv.{modalSetDef.requiredLevel}+
                                </span>
                              </div>
                              <div className="grid grid-cols-2 gap-1.5 text-[10.5px] tabular-nums">
                                <div className="rounded border border-emerald-500/20 bg-stone-950/80 px-2 py-1">
                                  <div className="text-[9.5px] text-emerald-200/75">พลังชีวิต (Max HP)</div>
                                  <div className="font-extrabold text-emerald-300">+{modalSetDef.hpBonus}</div>
                                </div>
                                <div className="rounded border border-amber-500/20 bg-stone-950/80 px-2 py-1">
                                  <div className="text-[9.5px] text-amber-200/75">พลังโจมตี (ATK)</div>
                                  <div className="font-extrabold text-amber-300">
                                    +{Math.round((modalSetDef.atkMultiplier - 1) * 100)}% (×{modalSetDef.atkMultiplier.toFixed(2)})
                                  </div>
                                </div>
                                <div className="rounded border border-sky-500/20 bg-stone-950/80 px-2 py-1">
                                  <div className="text-[9.5px] text-sky-200/75">พลังป้องกัน (DEF)</div>
                                  <div className="font-extrabold text-sky-300">+{modalSetDef.defBonus}</div>
                                </div>
                                <div className="rounded border border-rose-400/20 bg-stone-950/80 px-2 py-1">
                                  <div className="text-[9.5px] text-rose-200/75">คริติคอล (CRIT)</div>
                                  <div className="font-extrabold text-rose-300">
                                    +{formatStatNum(modalSetDef.critChanceBonus * 100)}%
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}

                          {detailModalItemId === 'mining_gloves' && inventory.miningGloveDurability > 0 && (
                            <div className="text-[10.5px] font-bold text-emerald-300">
                              ความทนทานถุงมือที่สวมอยู่: {inventory.miningGloveDurability}/100
                            </div>
                          )}
                          {typeof modalDef.sellGold === 'number' && (
                            <div className="text-[10.5px] text-amber-300/85">
                              ราคาขายร้านค้าจิปาถะ: {modalDef.sellGold.toLocaleString()} ทอง
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    <div className="flex items-center gap-2">
                      {modalCanAct && (
                        <button
                          type="button"
                          onClick={() => {
                            handlePrimaryAction(detailModalItemId, detailTarget, modalPieceEquipped);
                            setDetailTarget(null);
                          }}
                          className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2.5 text-xs font-extrabold text-amber-50"
                        >
                          <Swords className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{modalBtnLabel}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setDetailTarget(null)}
                        className="knight-btn knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-lg px-4 py-2.5 text-xs font-bold text-amber-100"
                      >
                        ปิดหน้าต่าง
                      </button>
                    </div>
                  </div>
                </OrnateModalFrame>
              </div>
            </div>
          );
        })()}
      </div>
    );
  },
);
