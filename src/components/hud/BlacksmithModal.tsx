import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flame,
  Hammer,
  ShieldCheck,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import type { ExtractStonesResult, UpgradeGearResult } from '../../game/GameEngine';
import {
  type InventoryState,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  type EquippedGearMap,
  GEAR_PIECE_ORDER,
  type GearPieceSlot,
  type GearSpecialOption,
  getHighestSpecialOptionRarity,
  getPieceUpgradeStatBonus,
  MAX_UPGRADE_LEVEL,
  scoreSpecialOptions,
  SPECIAL_OPTION_RARITY_META,
  UPGRADE_SUCCESS_RATES,
  type UpgradeStoneType,
} from '../../game/progression';
import { resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface BlacksmithModalProps {
  characterClass?: CharacterClass;
  inventory: InventoryState;
  equippedGear: EquippedGearMap;
  onClose: () => void;
  onExtractStones: (kind: UpgradeStoneType, batchCount?: number) => ExtractStonesResult;
  onUpgradeGear: (
    tier: ArmorSetTier,
    piece: GearPieceSlot,
    stoneType: UpgradeStoneType,
    gearUid?: string,
  ) => UpgradeGearResult;
}

type BlacksmithView = 'menu' | 'extract' | 'upgrade';

interface BagEquipCandidate {
  id: string;
  tier: ArmorSetTier;
  piece: GearPieceSlot;
  name: string;
  count: number;
  upgradeLevel: number;
  specialOptions?: GearSpecialOption[];
  equipped: boolean;
}

const STONE_META: ReadonlyArray<{
  type: UpgradeStoneType;
  bagId: 'upgrade_stone_normal' | 'upgrade_stone_high' | 'upgrade_stone_super';
  title: string;
  badge: string;
  accentClass: string;
}> = [
  {
    type: 'normal',
    bagId: 'upgrade_stone_normal',
    title: 'หินตีบวกธรรมดา',
    badge: 'โอกาสดั้งเดิม',
    accentClass: 'border-slate-400/50 text-slate-100',
  },
  {
    type: 'high',
    bagId: 'upgrade_stone_high',
    title: 'หินสกัดระดับสูง',
    badge: 'กันลด/พัง 100%',
    accentClass: 'border-purple-400/60 text-purple-200',
  },
  {
    type: 'super',
    bagId: 'upgrade_stone_super',
    title: 'หินซุปเปอร์',
    badge: 'ตีติด 100%',
    accentClass: 'border-amber-300/75 text-amber-200',
  },
];

function getVisualMilestoneHint(piece: GearPieceSlot, nextLevel: number): string | null {
  if (piece === 'sword' || piece === 'bow' || piece === 'orb' || piece === 'dagger') {
    if (nextLevel >= 15) return '+15 เอฟเฟคสายฟ้าไหลเวียนรอบอาวุธระดับสูงสุด';
    if (nextLevel >= 13) return '+13 เอฟเฟคสายฟ้าธรรมชาติหมุนรอบมือ';
    if (nextLevel >= 8) return '+8 เอฟเฟคแสงสีขาวเข้มข้นรอบอาวุธ';
    if (nextLevel >= 6) return '+6 เอฟเฟคแสงสีขาววูบวาบบนอาวุธ';
    return null;
  }
  if (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots') {
    if (nextLevel >= 15) return 'ครบเซ็ตเกราะ +15 ผีเสื้อใหญ่บนไหล่ + ออร่าขาวผสมส้ม';
    if (nextLevel >= 13) return 'ครบเซ็ตเกราะ +13 ผีเสื้อแสงสีส้มบนไหล่';
    if (nextLevel >= 8) return 'ครบเซ็ตเกราะ +8 ผีเสื้อกลาง + แสงกระพริบสีขาว';
    if (nextLevel >= 6) return 'ครบเซ็ตเกราะ +6 ผีเสื้อขนาดเล็กลอยบนไหล่';
    return null;
  }
  return null;
}

export const BlacksmithModal: React.FC<BlacksmithModalProps> = React.memo(
  ({ characterClass = 'knight', inventory, equippedGear, onClose, onExtractStones, onUpgradeGear }) => {
    const [view, setView] = useState<BlacksmithView>('menu');
    const [extractFeedback, setExtractFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [insertedSlot, setInsertedSlot] = useState<{
      id: string;
      tier: ArmorSetTier;
      piece: GearPieceSlot;
    } | null>(null);
    const [selectedStone, setSelectedStone] = useState<UpgradeStoneType>('normal');
    const [upgradeFeedback, setUpgradeFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    const feedbackTimerRef = useRef<number | null>(null);

    useEffect(() => {
      return () => {
        if (feedbackTimerRef.current !== null) {
          window.clearTimeout(feedbackTimerRef.current);
        }
      };
    }, []);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [onClose]);

    const equipCandidates = useMemo<BagEquipCandidate[]>(() => {
      if (inventory.gearItems && inventory.gearItems.length > 0) {
        return [...inventory.gearItems]
          .filter((item) => item.count > 0)
          .sort((a, b) => {
            const tierDiff =
              ARMOR_SET_ORDER.indexOf(b.tier) - ARMOR_SET_ORDER.indexOf(a.tier);
            if (tierDiff !== 0) return tierDiff;
            const pieceDiff =
              GEAR_PIECE_ORDER.indexOf(a.piece) - GEAR_PIECE_ORDER.indexOf(b.piece);
            if (pieceDiff !== 0) return pieceDiff;
            const aEq = inventory.equippedGearIds?.[a.piece] === a.id ? 1 : 0;
            const bEq = inventory.equippedGearIds?.[b.piece] === b.id ? 1 : 0;
            if (bEq !== aEq) return bEq - aEq;
            if (b.upgradeLevel !== a.upgradeLevel) return b.upgradeLevel - a.upgradeLevel;
            return scoreSpecialOptions(b.specialOptions) - scoreSpecialOptions(a.specialOptions);
          })
          .map((item) => ({
            id: item.id,
            tier: item.tier,
            piece: item.piece,
            name: SET_PIECE_NAMES_TH[item.tier][item.piece],
            count: item.count,
            upgradeLevel: item.upgradeLevel,
            specialOptions: item.specialOptions,
            equipped: inventory.equippedGearIds?.[item.piece] === item.id,
          }));
      }

      const list: BagEquipCandidate[] = [];
      const tiers: ArmorSetTier[] = [...ARMOR_SET_ORDER].reverse();
      for (const tier of tiers) {
        const counts = inventory.pieceCounts?.[tier];
        if (!counts) continue;
        for (const piece of GEAR_PIECE_ORDER) {
          const cnt = counts[piece] ?? 0;
          if (cnt <= 0) continue;
          list.push({
            id: `${tier}:${piece}`,
            tier,
            piece,
            name: SET_PIECE_NAMES_TH[tier][piece],
            count: cnt,
            upgradeLevel: inventory.gearUpgradeLevels?.[tier]?.[piece] ?? 0,
            equipped: equippedGear[piece] === tier,
          });
        }
      }
      return list;
    }, [
      inventory.gearItems,
      inventory.equippedGearIds,
      inventory.pieceCounts,
      inventory.gearUpgradeLevels,
      equippedGear,
    ]);

    const insertedItem = useMemo(() => {
      if (!insertedSlot) return null;
      return (
        equipCandidates.find((c) => c.id === insertedSlot.id) ??
        equipCandidates.find(
          (c) => c.tier === insertedSlot.tier && c.piece === insertedSlot.piece,
        ) ??
        null
      );
    }, [insertedSlot, equipCandidates]);

    const selectedStoneCount =
      selectedStone === 'normal'
        ? inventory.upgradeStonesNormal
        : selectedStone === 'high'
          ? inventory.upgradeStonesHigh
          : inventory.upgradeStonesSuper;

    const currentUpgLv = insertedItem?.upgradeLevel ?? 0;
    const isMaxUpgrade = currentUpgLv >= MAX_UPGRADE_LEVEL;
    const nextUpgLv = Math.min(MAX_UPGRADE_LEVEL, currentUpgLv + 1);
    const successRatePct = insertedItem && !isMaxUpgrade
      ? selectedStone === 'super'
        ? 100
        : Math.round((UPGRADE_SUCCESS_RATES[currentUpgLv] ?? 0.05) * 100)
      : 0;

    const currentStatBonus = insertedItem
      ? getPieceUpgradeStatBonus(insertedItem.tier, insertedItem.piece, currentUpgLv)
      : null;
    const nextStatBonus = insertedItem && !isMaxUpgrade
      ? getPieceUpgradeStatBonus(insertedItem.tier, insertedItem.piece, nextUpgLv)
      : null;

    const milestoneHint = insertedItem && !isMaxUpgrade
      ? getVisualMilestoneHint(insertedItem.piece, nextUpgLv)
      : null;

    const scheduleFeedbackClear = () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
      feedbackTimerRef.current = window.setTimeout(() => {
        setExtractFeedback(null);
        setUpgradeFeedback(null);
        feedbackTimerRef.current = null;
      }, 2600);
    };

    const handleExtract = (kind: UpgradeStoneType, qty = 1) => {
      const res = onExtractStones(kind, qty);
      setUpgradeFeedback(null);
      setExtractFeedback({ ok: res.ok && res.succeeded > 0, text: res.message });
      scheduleFeedbackClear();
    };

    const handleUpgrade = () => {
      if (!insertedItem || isMaxUpgrade) return;
      const res = onUpgradeGear(
        insertedItem.tier,
        insertedItem.piece,
        selectedStone,
        inventory.gearItems ? insertedItem.id : undefined,
      );
      setExtractFeedback(null);
      setUpgradeFeedback({
        ok: res.ok && res.outcome === 'success',
        text: res.message,
      });
      scheduleFeedbackClear();
      if (res.destroyed) {
        if (!res.gearUid) {
          setInsertedSlot(null);
        }
      } else if (res.gearUid && res.gearUid !== insertedItem.id) {
        setInsertedSlot({
          id: res.gearUid,
          tier: insertedItem.tier,
          piece: insertedItem.piece,
        });
      }
    };

    const activeFeedback = view === 'extract' ? extractFeedback : view === 'upgrade' ? upgradeFeedback : null;

    const modalTitle =
      view === 'menu'
        ? 'ช่างตีเหล็กแห่งหมู่บ้าน'
        : view === 'extract'
          ? 'สกัดหินตีบวกคริสตั้น'
          : 'อัพเกรดอุปกรณ์ & กระเป๋า';

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="blacksmith-heading"
      >
        {activeFeedback && (
          <div
            role="status"
            aria-live="polite"
            className={`pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border px-4 py-2 text-center text-xs font-extrabold shadow-[0_12px_30px_rgba(0,0,0,0.85)] ${
              activeFeedback.ok
                ? 'border-emerald-300/80 bg-emerald-950/95 text-emerald-100'
                : 'border-rose-400/80 bg-rose-950/95 text-rose-100'
            }`}
          >
            {activeFeedback.text}
          </div>
        )}
        <div
          className={view === 'upgrade' ? 'w-[min(96vw,880px)] max-h-[94dvh]' : 'w-[min(94vw,560px)] max-h-[92dvh]'}
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title={modalTitle}
            headingId="blacksmith-heading"
            onClose={onClose}
            bodyClassName="max-h-[76dvh] overflow-y-auto"
          >
            <div className="space-y-3 px-2 py-2 text-xs text-amber-100">
              {/* Shared Resource Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-stone-950/88 px-3 py-2">
                <div className="flex items-center gap-2">
                  <div className="h-7 w-7 shrink-0">
                    <BagItemIcon itemId="crystal_seal" />
                  </div>
                  <div>
                    <div className="text-[10px] text-sky-200/80">ผนึกคริสตั้นที่มี</div>
                    <div className="font-display text-sm font-black tabular-nums text-sky-300">
                      {inventory.crystalSeals.toLocaleString()} ชิ้น
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 text-[11px] font-bold tabular-nums">
                  <span className="inline-flex items-center gap-1 rounded border border-slate-400/35 bg-stone-900/90 px-2 py-1 text-slate-200">
                    <span className="h-4 w-4 shrink-0">
                      <BagItemIcon itemId="upgrade_stone_normal" />
                    </span>
                    ธรรมดา: {inventory.upgradeStonesNormal}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-purple-400/40 bg-stone-900/90 px-2 py-1 text-purple-200">
                    <span className="h-4 w-4 shrink-0">
                      <BagItemIcon itemId="upgrade_stone_high" />
                    </span>
                    ระดับสูง: {inventory.upgradeStonesHigh}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded border border-amber-300/50 bg-stone-900/90 px-2 py-1 text-amber-200">
                    <span className="h-4 w-4 shrink-0">
                      <BagItemIcon itemId="upgrade_stone_super" />
                    </span>
                    ซุปเปอร์: {inventory.upgradeStonesSuper}
                  </span>
                </div>
              </div>

              {/* MAIN MENU (2 Menus + Close stacked below) */}
              {view === 'menu' && (
                <div className="space-y-3">
                  <div className="rounded-lg border border-amber-500/30 bg-stone-950/80 p-3 text-center">
                    <Hammer className="mx-auto mb-1.5 h-8 w-8 text-amber-300" aria-hidden="true" />
                    <div className="font-display text-sm font-black text-amber-200">
                      ยินดีต้อนรับสู่โรงตีเหล็กอัศวิน
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-amber-100/80">
                      นำแร่ <strong className="text-sky-300">ผนึกคริสตั้น</strong> มาสกัดเป็นหินตีบวก หรือหลอมเสริมพลังอาวุธและชุดเกราะสูงสุดถึง{' '}
                      <strong className="text-amber-300">+15</strong>
                    </p>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExtractFeedback(null);
                        setView('extract');
                      }}
                      className="knight-btn knight-ornate-btn flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-amber-100"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 shrink-0 rounded-md border border-sky-300/50 bg-stone-950 p-1">
                          <BagItemIcon itemId="crystal_seal" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-sky-200">
                            1. สกัดหินตีบวก
                          </div>
                          <div className="mt-0.5 text-[11px] text-amber-100/80">
                            ใช้ผนึกคริสตั้นสกัดหินธรรมดา (100 · 95%) · ระดับสูง (5,000) · ซุปเปอร์ (10,000)
                          </div>
                        </div>
                      </div>
                      <Sparkles className="h-5 w-5 shrink-0 text-sky-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setUpgradeFeedback(null);
                        setView('upgrade');
                      }}
                      className="knight-btn knight-ornate-btn knight-ornate-btn-active flex items-center justify-between gap-3 rounded-lg px-4 py-3 text-left text-amber-100"
                    >
                      <div className="flex items-center gap-3">
                        <div className="h-10 w-10 shrink-0 rounded-md border border-amber-300/60 bg-stone-950 p-1">
                          <BagItemIcon itemId="upgrade_stone_super" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-amber-200">
                            2. อัพเกรดไอเทม (+1 ถึง +15)
                          </div>
                          <div className="mt-0.5 text-[11px] text-amber-100/80">
                            เปิดกระเป๋าคู่แท่นตีบวก เลือกใส่อุปกรณ์เพื่อเสริมพลังและปลดล็อกออร่า +6/+8/+13/+15
                          </div>
                        </div>
                      </div>
                      <Flame className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-btn knight-ornate-btn mt-1 flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-extrabold text-amber-100/90 hover:text-amber-50"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                      <span>ปิดหน้าต่าง</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MENU 1: EXTRACT STONES */}
              {view === 'extract' && (
                <div className="space-y-2.5">

                  {/* Normal Stone: 100 Crystal Seals -> 95% */}
                  <div className="rounded-lg border border-slate-400/45 bg-stone-950/85 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-11 w-11 shrink-0 rounded border border-slate-400/45 bg-stone-900 p-1">
                          <BagItemIcon itemId="upgrade_stone_normal" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-slate-100">
                            สกัดหินตีบวกธรรมดา
                          </div>
                          <div className="text-[11px] text-amber-100/80">
                            ใช้ <strong className="text-sky-300">100 ผนึกคริสตั้น / 1 เม็ด</strong> · โอกาสสกัดติด{' '}
                            <strong className="text-emerald-300">95%</strong> ต่อ 1 ชิ้น
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={inventory.crystalSeals < 100}
                          onClick={() => handleExtract('normal', 1)}
                          className="knight-btn knight-ornate-btn min-w-fit whitespace-nowrap rounded px-3.5 py-2 text-[11px] font-extrabold text-sky-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          สกัด 1 เม็ด
                        </button>
                        <button
                          type="button"
                          disabled={inventory.crystalSeals < 1000}
                          onClick={() => handleExtract('normal', 10)}
                          className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit whitespace-nowrap rounded px-3.5 py-2 text-[11px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          สกัด 10 เม็ด (1,000)
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* High Stone: 5,000 Crystal Seals -> 100% no downgrade */}
                  <div className="rounded-lg border border-purple-400/50 bg-stone-950/85 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-11 w-11 shrink-0 rounded border border-purple-400/55 bg-stone-900 p-1">
                          <BagItemIcon itemId="upgrade_stone_high" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-purple-200">
                            แลกหินสกัดระดับสูง
                          </div>
                          <div className="text-[11px] text-amber-100/80">
                            ใช้ <strong className="text-sky-300">5,000 ผนึกคริสตั้น</strong> ·{' '}
                            <strong className="text-purple-200">ป้องกันการลดระดับและเสียหาย 100%</strong>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={inventory.crystalSeals < 5000}
                        onClick={() => handleExtract('high', 1)}
                        className="knight-btn knight-ornate-btn min-w-fit shrink-0 whitespace-nowrap rounded px-4 py-2 text-[11px] font-extrabold text-purple-100 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        แลก 1 เม็ด (5,000)
                      </button>
                    </div>
                  </div>

                  {/* Super Stone: 10,000 Crystal Seals -> 100% upgrade success */}
                  <div className="rounded-lg border border-amber-300/60 bg-stone-950/88 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className="h-11 w-11 shrink-0 rounded border border-amber-300/65 bg-stone-900 p-1">
                          <BagItemIcon itemId="upgrade_stone_super" />
                        </div>
                        <div>
                          <div className="font-display text-sm font-extrabold text-amber-300">
                            แลกหินซุปเปอร์
                          </div>
                          <div className="text-[11px] text-amber-100/80">
                            ใช้ <strong className="text-sky-300">10,000 ผนึกคริสตั้น</strong> ·{' '}
                            <strong className="text-amber-300">การันตีตีบวกติด 100% ทุกระดับ</strong>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={inventory.crystalSeals < 10000}
                        onClick={() => handleExtract('super', 1)}
                        className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit shrink-0 whitespace-nowrap rounded px-4 py-2 text-[11px] font-extrabold text-amber-50 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        แลก 1 เม็ด (10,000)
                      </button>
                    </div>
                  </div>

                  {/* Bottom stacked navigation */}
                  <div className="flex flex-col gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={() => setView('menu')}
                      className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>กลับเมนูช่างตีเหล็ก</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100/85"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ปิด</span>
                    </button>
                  </div>
                </div>
              )}

              {/* MENU 2: SIDE-BY-SIDE BAG + UPGRADE UI */}
              {view === 'upgrade' && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                    {/* LEFT PANEL: BAG EQUIPMENT LIST */}
                    <div className="rounded-lg border border-amber-500/35 bg-stone-950/88 p-2.5 md:col-span-6">
                      <div className="mb-2 flex items-center justify-between border-b border-amber-500/20 pb-1.5">
                        <span className="flex items-center gap-1.5 font-display text-xs font-extrabold text-amber-200">
                          <img
                            src={resolveAssetUrl('/ui/menu-bag.webp')}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="h-4 w-4 object-contain"
                            draggable={false}
                          />
                          <span>กระเป๋าอุปกรณ์ ({equipCandidates.length} ชิ้น)</span>
                        </span>
                        <span className="text-[10px] text-amber-200/75">คลิกเพื่อใส่แท่นตีบวก</span>
                      </div>

                      <div className="grid max-h-[330px] grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-3">
                        {equipCandidates.map((item) => {
                          const isInserted = insertedItem?.id === item.id;
                          const setDef = ARMOR_SET_DEFS[item.tier];
                          const hiRarity = getHighestSpecialOptionRarity(item.specialOptions);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => {
                                setInsertedSlot({
                                  id: item.id,
                                  tier: item.tier,
                                  piece: item.piece,
                                });
                                setUpgradeFeedback(null);
                              }}
                              className={`relative flex flex-col items-center rounded-md border p-1.5 text-center transition-all ${
                                isInserted
                                  ? 'border-amber-300 bg-amber-900/55 ring-2 ring-amber-300/70'
                                  : 'border-amber-500/25 bg-stone-900/80 hover:border-amber-300/60 hover:bg-stone-800/85'
                              }`}
                            >
                              {item.equipped && (
                                <span className="absolute left-1 top-1 rounded bg-emerald-950/95 px-1 text-[8.5px] font-extrabold text-emerald-300">
                                  สวมใส่
                                </span>
                              )}
                              {item.upgradeLevel > 0 && (
                                <span className="absolute right-1 top-1 rounded bg-amber-400 px-1 text-[9px] font-black text-stone-950">
                                  +{item.upgradeLevel}
                                </span>
                              )}
                              {hiRarity && (
                                <span
                                  className="pointer-events-none absolute bottom-1 left-1 h-1.5 w-1.5 rounded-full"
                                  style={{
                                    backgroundColor: SPECIAL_OPTION_RARITY_META[hiRarity].colorHex,
                                    boxShadow: `0 0 6px ${SPECIAL_OPTION_RARITY_META[hiRarity].colorHex}`,
                                  }}
                                  title="มีออฟชั่นพิเศษ"
                                />
                              )}
                              <div className="mt-2 h-10 w-10">
                                <BagItemIcon
                                  itemId={makeGearPieceItemId(item.tier, item.piece)}
                                  equippedSet={item.tier}
                                  characterClass={characterClass}
                                  className="h-full w-full"
                                />
                              </div>
                              <div className="mt-1 w-full truncate text-[10px] font-extrabold text-amber-100">
                                {PIECE_SLOT_LABEL_TH[item.piece]}
                              </div>
                              <div
                                className="w-full truncate text-[9px] font-bold"
                                style={{ color: setDef.accentColor }}
                              >
                                {setDef.shortName} (x{item.count})
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* RIGHT PANEL: UPGRADE ANVIL + STACKED ACTION & CLOSE BUTTONS */}
                    <div className="flex flex-col justify-between gap-2.5 rounded-lg border border-amber-400/45 bg-stone-950/90 p-3 md:col-span-6">
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between border-b border-amber-500/20 pb-1.5">
                          <span className="flex items-center gap-1.5 font-display text-xs font-extrabold text-amber-200">
                            <Hammer className="h-4 w-4 text-amber-300" aria-hidden="true" />
                            <span>แท่นอัพเกรดไอเทม</span>
                          </span>
                          {insertedItem && (
                            <button
                              type="button"
                              onClick={() => setInsertedSlot(null)}
                              className="rounded border border-stone-600 bg-stone-900 px-2 py-0.5 text-[10px] font-bold text-amber-200/80 hover:border-amber-400/60 hover:text-amber-100"
                            >
                              นำไอเทมออก
                            </button>
                          )}
                        </div>

                        {/* Forge Slot (fixed height prevents stone selector & buttons shifting) */}
                        {!insertedItem ? (
                          <div className="flex h-[124px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-amber-500/35 bg-stone-900/55 px-3 text-center">
                            <Swords className="mb-1.5 h-7 w-7 text-amber-400/55" aria-hidden="true" />
                            <div className="text-xs font-extrabold text-amber-200">
                              ยังไม่ได้ใส่อุปกรณ์ในช่องอัพเกรด
                            </div>
                            <div className="mt-1 text-[10.5px] text-amber-100/70">
                              กรุณาเลือกอุปกรณ์จากหน้าต่างกระเป๋าด้านซ้ายมาใส่ก่อนจึงจะกดอัพเกรดได้
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-[124px] flex-col justify-between rounded-lg border border-amber-400/40 bg-stone-900/80 p-2.5">
                            <div className="flex items-center gap-2.5">
                              <div className="relative h-14 w-14 shrink-0 rounded-md border border-amber-300/60 bg-stone-950 p-1">
                                <BagItemIcon
                                  itemId={makeGearPieceItemId(insertedItem.tier, insertedItem.piece)}
                                  equippedSet={insertedItem.tier}
                                  characterClass={characterClass}
                                  className="h-full w-full"
                                />
                                <span className="absolute -right-1 -top-1 rounded bg-amber-400 px-1 text-[10px] font-black text-stone-950">
                                  +{currentUpgLv}
                                </span>
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate font-display text-sm font-black text-amber-200">
                                  {insertedItem.name}
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] font-bold">
                                  <span style={{ color: ARMOR_SET_DEFS[insertedItem.tier].accentColor }}>
                                    {ARMOR_SET_DEFS[insertedItem.tier].nameTh}
                                  </span>
                                  <span className="text-sky-300">
                                    {isMaxUpgrade
                                      ? `ระดับสูงสุด +${MAX_UPGRADE_LEVEL}`
                                      : `+${currentUpgLv} → +${nextUpgLv}`}
                                  </span>
                                </div>
                                {currentStatBonus && (
                                  <div className="mt-1 flex flex-wrap gap-2 text-[10px] tabular-nums text-emerald-300">
                                    {nextStatBonus ? (
                                      <>
                                        {nextStatBonus.atk > 0 && (
                                          <span>
                                            ATK +{currentStatBonus.atk} → +{nextStatBonus.atk}
                                          </span>
                                        )}
                                        {nextStatBonus.def > 0 && (
                                          <span>
                                            DEF +{currentStatBonus.def} → +{nextStatBonus.def}
                                          </span>
                                        )}
                                        {nextStatBonus.hp > 0 && (
                                          <span>
                                            HP +{currentStatBonus.hp} → +{nextStatBonus.hp}
                                          </span>
                                        )}
                                      </>
                                    ) : (
                                      <span>
                                        โบนัสปัจจุบัน: ATK +{currentStatBonus.atk} · DEF +{currentStatBonus.def} · HP +{currentStatBonus.hp}
                                      </span>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex h-[26px] items-center">
                              {milestoneHint ? (
                                <div className="flex w-full items-center gap-1.5 truncate rounded border border-sky-400/35 bg-sky-950/55 px-2 py-0.5 text-[10px] font-bold text-sky-200">
                                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                                  <span className="truncate">{milestoneHint}</span>
                                </div>
                              ) : (
                                <div className="flex w-full items-center gap-1.5 truncate rounded border border-stone-700/40 bg-stone-950/45 px-2 py-0.5 text-[10px] font-semibold text-amber-200/55">
                                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300/40" aria-hidden="true" />
                                  <span className="truncate">อัพเกรดถึง +6 / +8 / +13 / +15 เพื่อปลดล็อกเอฟเฟคออร่าพิเศษ</span>
                                </div>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Stone Selector */}
                        <div className="space-y-1">
                          <div className="text-[10.5px] font-extrabold text-amber-200/85">เลือกหินสำหรับตีบวก</div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {STONE_META.map((stone) => {
                              const count =
                                stone.type === 'normal'
                                  ? inventory.upgradeStonesNormal
                                  : stone.type === 'high'
                                    ? inventory.upgradeStonesHigh
                                    : inventory.upgradeStonesSuper;
                              const active = selectedStone === stone.type;
                              return (
                                <button
                                  key={stone.type}
                                  type="button"
                                  onClick={() => setSelectedStone(stone.type)}
                                  className={`flex flex-col items-center rounded-md border px-1.5 py-1.5 text-center transition-all ${
                                    active
                                      ? 'border-amber-300 bg-amber-900/50 ring-1 ring-amber-300'
                                      : 'border-stone-700 bg-stone-900/75 hover:border-amber-500/45'
                                  }`}
                                >
                                  <div className="h-6 w-6">
                                    <BagItemIcon itemId={stone.bagId} />
                                  </div>
                                  <div className="mt-0.5 text-[9.5px] font-extrabold leading-tight text-amber-100">
                                    {stone.title}
                                  </div>
                                  <div className="text-[9px] text-amber-200/75">มี {count} เม็ด</div>
                                  <div className="text-[8.5px] font-bold text-sky-300">{stone.badge}</div>
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        {/* Success & Failure Rates Summary */}
                        <div className="rounded-md border border-amber-500/25 bg-stone-900/75 px-2.5 py-2 text-[10.5px]">
                          <div className="flex items-center justify-between font-extrabold">
                            <span className="text-amber-200">โอกาสอัพเกรดสำเร็จ:</span>
                            <span
                              className={`font-display text-sm tabular-nums ${
                                successRatePct >= 80
                                  ? 'text-emerald-300'
                                  : successRatePct >= 40
                                    ? 'text-amber-300'
                                    : 'text-rose-300'
                              }`}
                            >
                              {!insertedItem ? '--%' : isMaxUpgrade ? 'MAX +15' : `${successRatePct}%`}
                            </span>
                          </div>
                          <div className="mt-1 flex items-start gap-1.5 text-[10px] text-amber-100/75">
                            <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                            <span>
                              {selectedStone === 'super'
                                ? 'หินซุปเปอร์: สำเร็จ 100% ไม่มีความเสี่ยง'
                                : selectedStone === 'high'
                                  ? 'หินสกัดระดับสูง: หากพลาดจะไม่ลดระดับและไม่เสียหาย 100%'
                                  : 'หินธรรมดาหากพลาด: ไม่ลด 80% · ลด 1 ระดับ 15% · ลด 2 ระดับ 4% · เสียหาย 1%'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Stacked Vertical Action Buttons (Upgrade -> Back -> Close stacked downward) */}
                      <div className="flex flex-col gap-1.5 pt-1">
                        <button
                          type="button"
                          disabled={!insertedItem || isMaxUpgrade || selectedStoneCount <= 0}
                          onClick={handleUpgrade}
                          className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-black text-amber-50 shadow-md disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Hammer className="h-4 w-4" aria-hidden="true" />
                          <span>
                            {!insertedItem
                              ? 'กรุณาใส่ไอเทมเพื่ออัพเกรด'
                              : isMaxUpgrade
                                ? `อัพเกรดถึงระดับสูงสุด +${MAX_UPGRADE_LEVEL} แล้ว`
                                : selectedStoneCount <= 0
                                  ? 'หินตีบวกไม่เพียงพอ'
                                  : `อัพเกรด (+${currentUpgLv} → +${nextUpgLv})`}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setView('menu')}
                          className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[11px] font-extrabold text-amber-100"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>กลับเมนูหลัก</span>
                        </button>
                        <button
                          type="button"
                          onClick={onClose}
                          className="knight-btn knight-ornate-btn flex min-w-fit w-full items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100/90"
                        >
                          <X className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>ปิด</span>
                        </button>
                      </div>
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
