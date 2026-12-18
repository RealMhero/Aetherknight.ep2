import React, { useEffect, useRef, useState } from 'react';
import {
  Award,
  CheckCircle2,
  GripVertical,
  RotateCcw,
  ScrollText,
  Shield,
  ShoppingBag,
  Sparkles,
  Swords,
} from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  computeKnightRank,
  type InventoryState,
  makeFullSetBagItemId,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SHOP_EQUIPMENT_TIERS,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  ARMOR_SET_ORDER,
  type ArmorSetTier,
  GEAR_PIECE_ORDER,
  type GearPieceSlot,
  getHighestSpecialOptionRarity,
  scoreSpecialOptions,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import type { WeaponMode } from '../../game/character';
import type { CharacterClass } from '../../game/mapData';
import type { SkillHotbarsConfig } from '../../game/settings';
import { getSkillById, getSkillsForClassAndForm } from '../../game/skillConfig';
import type { SkillKitId } from '../../game/skills';
import { ASSASSIN_CLASS_LOGO_URL, ELF_CLASS_LOGO_URL, KNIGHT_CLASS_LOGO_URL, MAGE_CLASS_LOGO_URL, resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon, SkillIconBadge } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export type KnightMenuTab = 'skills' | 'quests' | 'shop' | 'npc_shop' | 'rank';

const KNIGHT_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'sword'];
const ELF_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'bow'];
const MAGE_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'orb'];
const ASSASSIN_SHOP_PIECES: readonly GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'dagger'];

type HotbarDragPayload =
  | { kind: 'skill'; skillId: string }
  | { kind: 'slot'; fromIndex: number };

export interface KnightMenuModalProps {
  initialTab: KnightMenuTab;
  characterClass?: CharacterClass;
  learnedSkills?: string[];
  skillHotbars?: SkillHotbarsConfig;
  onAssignHotbarSlot?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    slotIndex: number,
    skillId: string,
  ) => void;
  onSwapHotbarSlots?: (
    characterClass: CharacterClass,
    form: 'normal' | 'seraph',
    fromIndex: number,
    toIndex: number,
  ) => void;
  onResetSkillHotbars?: () => void;
  inventory: InventoryState;
  equippedSet: ArmorSetTier;
  playerLevel: number;
  playerAtk: number;
  playerDef: number;
  playerMaxHp: number;
  monstersSlain: number;
  bossesSlain: number;
  manaHits: number;
  highestDamage: number;
  skillKit: SkillKitId;
  weaponMode: WeaponMode;
  isDivine: boolean;
  onClose: () => void;
  onOpenBag: () => void;
  onBuyItem: (itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves' | 'transform_scroll') => boolean;
  onBuyGear: (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => { ok: boolean; message: string };
  onSellItem: (itemId: BagItemId, sellAll?: boolean, gearUid?: string) => boolean;
}

export const KnightMenuModal: React.FC<KnightMenuModalProps> = React.memo(({
  initialTab,
  characterClass = 'knight',
  learnedSkills = ['knight_ds_1'],
  skillHotbars,
  onAssignHotbarSlot,
  onSwapHotbarSlots,
  onResetSkillHotbars,
  inventory,
  equippedSet,
  playerLevel,
  playerAtk,
  playerDef,
  playerMaxHp,
  monstersSlain,
  bossesSlain,
  manaHits: _manaHits,
  highestDamage,
  isDivine,
  onClose,
  onOpenBag,
  onBuyItem,
  onBuyGear,
  onSellItem,
}) => {
  const [tab, setTab] = useState<KnightMenuTab>(initialTab);
  const [skillFormTab, setSkillFormTab] = useState<'normal' | 'seraph'>(isDivine ? 'seraph' : 'normal');
  const [pendingAssignSkillId, setPendingAssignSkillId] = useState<string | null>(null);
  const [dragPayload, setDragPayload] = useState<HotbarDragPayload | null>(null);
  const [shopCategory, setShopCategory] = useState<'items' | 'equipment'>('items');
  const [shopClassTab, setShopClassTab] = useState<CharacterClass>(characterClass);
  const [shopMsg, setShopMsg] = useState<string | null>(null);
  const shopMsgTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shopMsgTimerRef.current !== null) {
        window.clearTimeout(shopMsgTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const rank = computeKnightRank(playerLevel, bossesSlain, monstersSlain);
  const classLogoUrl =
    characterClass === 'mage'
      ? MAGE_CLASS_LOGO_URL
      : characterClass === 'elf'
        ? ELF_CLASS_LOGO_URL
        : characterClass === 'assassin'
          ? ASSASSIN_CLASS_LOGO_URL
          : KNIGHT_CLASS_LOGO_URL;
  const classLabel =
    characterClass === 'mage'
      ? 'Arcane Mage (จอมเวทอสุนีบาต)'
      : characterClass === 'elf'
        ? 'Elf Archer (เอลฟ์นักธนู)'
        : characterClass === 'assassin'
          ? 'Shadow Assassin (แอสซาซินกริชคู่)'
          : 'Royal Knight (อัศวินดาบคู่)';

  const formSkills = getSkillsForClassAndForm(characterClass, skillFormTab);
  const hotbarSlots = skillHotbars
    ? skillHotbars[characterClass][skillFormTab]
    : formSkills.map((s) => s.id);

  const notifyShop = (msg: string) => {
    if (shopMsgTimerRef.current !== null) {
      window.clearTimeout(shopMsgTimerRef.current);
    }
    setShopMsg(msg);
    shopMsgTimerRef.current = window.setTimeout(() => {
      setShopMsg(null);
      shopMsgTimerRef.current = null;
    }, 2000);
  };

  const tabMeta: Array<{ id: KnightMenuTab; label: string; iconSrc: string }> = [
    { id: 'skills', label: 'คัมภีร์สกิล', iconSrc: '/ui/menu-skills.webp' },
    { id: 'quests', label: 'ภารกิจ', iconSrc: '/ui/menu-quests.webp' },
    { id: 'shop', label: 'ร้านค้า Cash', iconSrc: '/ui/menu-shop.webp' },
    { id: 'rank', label: 'เกียรติยศ', iconSrc: '/ui/menu-rank.webp' },
  ];

  const activeTitle =
    tab === 'npc_shop'
      ? 'ร้านขายของจิปาถะ'
      : (tabMeta.find((t) => t.id === tab)?.label ?? 'เมนูอัศวิน');

  const quests = [
    { title: 'นักล่าอสูรฝึกหัด', current: monstersSlain, target: 15, reward: 'โบนัสทองคำ + ความชำนาญ' },
    {
      title: 'นักรบผู้พิชิตดินแดน',
      current: bossesSlain * 5 + Math.floor(monstersSlain / 5),
      target: 25,
      reward: 'ผลึกอัญมณีเวทมนตร์ & ยาเสริมพลัง',
    },
    { title: 'ผู้ปราบบอสแห่งแดนปีศาจ', current: bossesSlain, target: 3, reward: 'แก่นวิญญาณบอส & ยาเซราฟิม' },
    { title: 'เส้นทางสู่ยอดอัศวิน', current: playerLevel, target: 20, reward: 'ปลดล็อกสมรภูมิระดับสูง' },
  ];

  const shopPieces =
    shopClassTab === 'mage'
      ? MAGE_SHOP_PIECES
      : shopClassTab === 'elf'
        ? ELF_SHOP_PIECES
        : shopClassTab === 'assassin'
          ? ASSASSIN_SHOP_PIECES
          : KNIGHT_SHOP_PIECES;

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/68 p-3"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="knight-menu-heading"
    >
      {shopMsg && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-emerald-400/75 bg-emerald-950/95 px-4 py-2 text-center text-xs font-extrabold text-emerald-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)]"
        >
          {shopMsg}
        </div>
      )}
      <div className="w-[min(95vw,700px)] max-h-[90dvh]" onPointerDown={(e) => e.stopPropagation()}>
        <OrnateModalFrame
          title={activeTitle}
          headingId="knight-menu-heading"
          onClose={onClose}
          bodyClassName="max-h-[82dvh] overflow-y-auto pb-16"
        >
          <div className="space-y-4 px-3 py-3 pb-16 text-xs text-amber-100">
            {/* Top Medallion Navigation + Direct Bag Switch */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-amber-500/30 bg-stone-950/80 p-1.5">
              <div className="flex flex-wrap items-center gap-1">
                {tabMeta.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-[11px] font-bold transition-all ${
                      tab === item.id
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <img
                      src={resolveAssetUrl(item.iconSrc)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-5 w-5 object-contain"
                      draggable={false}
                    />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenBag();
                }}
                className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-1.5 text-[11px] font-extrabold text-amber-100"
              >
                <img
                  src={resolveAssetUrl('/ui/menu-bag.webp')}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="h-5 w-5 object-contain"
                  draggable={false}
                />
                <span>เปิดกระเป๋า</span>
              </button>
            </div>

            {/* Tab 1: Skills Codex (Separated Main Skills & Transformation Skills + Drag-and-Drop Hotbar Dock) */}
            {tab === 'skills' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/35 bg-stone-950/80 px-3 py-2">
                  <span className="flex items-center gap-2 font-extrabold text-amber-200">
                    <img
                      src={classLogoUrl}
                      alt={classLabel}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-7 w-7 shrink-0 object-contain"
                    />
                    <span>{classLabel}</span>
                  </span>
                  <span className="text-[11px] font-bold text-sky-200">
                    {isDivine
                      ? characterClass === 'assassin'
                        ? 'สถานะเงาหมาป่าทมิฬ (ร่างแปลง)'
                        : 'สถานะเซราฟิม (ร่างแปลง)'
                      : 'สถานะปกติ (กด R แปลงร่าง)'}
                  </span>
                </div>

                {/* Separated Sub-Tabs: Main Skills vs Transformation Skills */}
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSkillFormTab('normal');
                      setPendingAssignSkillId(null);
                    }}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      skillFormTab === 'normal'
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Swords className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>สกิลหลัก (9 สกิล)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSkillFormTab('seraph');
                      setPendingAssignSkillId(null);
                    }}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      skillFormTab === 'seraph'
                        ? 'knight-ornate-btn-active text-sky-100'
                        : 'text-amber-200/80 hover:text-sky-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>{characterClass === 'assassin' ? 'สกิลร่างหมาป่า (4 สกิล)' : 'สกิลแปลงร่าง (4 สกิล)'}</span>
                  </button>
                </div>

                {/* Interactive Hotbar Dock (Drag & Drop or Tap-to-assign) */}
                {onAssignHotbarSlot && (
                  <div className="rounded-lg border border-amber-400/40 bg-stone-950/90 p-2.5">
                    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                      <div className="text-[11px] font-extrabold text-amber-200">
                        แถบสกิลใช้งาน ({skillFormTab === 'normal' ? 'สกิลหลัก 1–9' : 'สกิลแปลงร่าง 1–4'})
                        <span className="ml-1.5 text-[10px] font-medium text-amber-200/75">
                          {pendingAssignSkillId
                            ? 'แตะช่องเป้าหมายเพื่อวางสกิล'
                            : 'ลากสกิลด้านล่างมาวาง หรือสลับช่อง'}
                        </span>
                      </div>
                      {onResetSkillHotbars && (
                        <button
                          type="button"
                          onClick={() => {
                            onResetSkillHotbars();
                            setPendingAssignSkillId(null);
                            notifyShop('รีเซ็ตแถบสกิลเป็นค่าเริ่มต้นแล้ว');
                          }}
                          className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded px-3.5 py-1.5 text-[10.5px] font-extrabold text-amber-100"
                        >
                          <RotateCcw className="h-3 w-3" aria-hidden="true" />
                          <span>รีเซ็ตค่าเริ่มต้น</span>
                        </button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      {hotbarSlots.map((slotSkillId, idx) => {
                        const slotSkill = getSkillById(slotSkillId);
                        return (
                          <button
                            key={idx}
                            type="button"
                            draggable={Boolean(slotSkill)}
                            onDragStart={(e) => {
                              if (!slotSkill) return;
                              const payload: HotbarDragPayload = { kind: 'slot', fromIndex: idx };
                              setDragPayload(payload);
                              e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                              e.dataTransfer.effectAllowed = 'move';
                            }}
                            onDragOver={(e) => {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'move';
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              let payload = dragPayload;
                              if (!payload) {
                                try {
                                  payload = JSON.parse(
                                    e.dataTransfer.getData('text/plain'),
                                  ) as HotbarDragPayload;
                                } catch {
                                  payload = null;
                                }
                              }
                              setDragPayload(null);
                              if (!payload) return;
                              if (payload.kind === 'skill') {
                                onAssignHotbarSlot(characterClass, skillFormTab, idx, payload.skillId);
                              } else if (
                                payload.kind === 'slot' &&
                                onSwapHotbarSlots &&
                                payload.fromIndex !== idx
                              ) {
                                onSwapHotbarSlots(characterClass, skillFormTab, payload.fromIndex, idx);
                              }
                            }}
                            onClick={() => {
                              if (pendingAssignSkillId) {
                                onAssignHotbarSlot(characterClass, skillFormTab, idx, pendingAssignSkillId);
                                setPendingAssignSkillId(null);
                              }
                            }}
                            title={slotSkill ? `[${idx + 1}] ${slotSkill.nameTh}` : `ช่องสกิลว่าง [${idx + 1}]`}
                            className={`knight-ornate-slot relative flex h-11 w-11 items-center justify-center rounded-[5px] p-[2px] ${
                              pendingAssignSkillId ? 'knight-ornate-slot-active ring-2 ring-amber-300' : ''
                            }`}
                          >
                            {slotSkill ? (
                              <SkillIconBadge
                                icon={slotSkill.icon}
                                alt={slotSkill.nameTh}
                                className="h-full w-full"
                              />
                            ) : (
                              <span className="text-[10px] font-bold text-amber-200/50">ว่าง</span>
                            )}
                            <span className="knight-slot-diamond pointer-events-none absolute -bottom-[7px] left-1/2 z-20 flex h-[14px] w-[14px] -translate-x-1/2 rotate-45 items-center justify-center rounded-[2px]">
                              <span className="font-display -rotate-45 text-[8px] font-black leading-none text-amber-200">
                                {idx + 1}
                              </span>
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Skill Cards Grid */}
                <div className="grid gap-2 sm:grid-cols-2">
                  {formSkills.map((sk) => {
                    const isSeraph = sk.form === 'seraph';
                    const learned = isSeraph || learnedSkills.includes(sk.id);
                    const isPending = pendingAssignSkillId === sk.id;
                    return (
                      <div
                        key={sk.id}
                        draggable={learned && Boolean(onAssignHotbarSlot)}
                        onDragStart={(e) => {
                          if (!learned) return;
                          const payload: HotbarDragPayload = { kind: 'skill', skillId: sk.id };
                          setDragPayload(payload);
                          e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                          e.dataTransfer.effectAllowed = 'move';
                        }}
                        className={`flex items-start gap-2.5 rounded-md border p-2 transition-colors ${
                          isPending
                            ? 'border-amber-300 bg-amber-950/45 ring-1 ring-amber-300'
                            : learned
                              ? 'border-amber-500/30 bg-stone-950/75'
                              : 'border-stone-700/60 bg-stone-950/55 opacity-65'
                        }`}
                      >
                        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded border border-amber-400/50 bg-stone-900">
                          <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                          <span className="font-display absolute bottom-0 right-0 bg-stone-950/90 px-1 text-[9px] font-bold text-amber-200">
                            {sk.slotIndex + 1}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate font-extrabold text-amber-200">{sk.nameTh}</span>
                            <div className="flex shrink-0 items-center gap-1">
                              <span className="text-[9.5px] font-bold text-sky-300">
                                {isSeraph ? 'แปลงร่าง' : learned ? 'เรียนแล้ว' : `Lv.${sk.level}`}
                              </span>
                              {learned && onAssignHotbarSlot && (
                                <GripVertical className="h-3.5 w-3.5 text-amber-300/65" aria-hidden="true" />
                              )}
                            </div>
                          </div>
                          <div className="mt-0.5 text-[11px] leading-snug text-amber-100/75">{sk.descTh}</div>
                          {learned && onAssignHotbarSlot && (
                            <div className="mt-1.5 flex justify-end">
                              <button
                                type="button"
                                onClick={() => setPendingAssignSkillId((prev) => (prev === sk.id ? null : sk.id))}
                                className={`knight-btn knight-ornate-btn !min-h-[1.85rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-extrabold text-amber-100 ${
                                  isPending ? 'knight-ornate-btn-active' : ''
                                }`}
                              >
                                {isPending ? 'ยกเลิก' : 'วางลงแถบ'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="rounded-md border border-amber-500/20 bg-stone-950/70 px-3 py-2 text-[11px] text-amber-100/80">
                  ปุ่มลัดคีย์บอร์ด: <strong className="text-amber-200">WASD</strong> เคลื่อนที่ ·{' '}
                  <strong className="text-amber-200">Shift</strong> วิ่ง ·{' '}
                  <strong className="text-amber-200">J / F</strong> โจมตี ·{' '}
                  <strong className="text-amber-200">C + J</strong> สไลด์หมุนฟัน / หันหลังยิง ·{' '}
                  <strong className="text-amber-200">1–9</strong> สกิลหลัก /{' '}
                  <strong className="text-amber-200">1–4</strong> สกิลแปลงร่าง ·{' '}
                  <strong className="text-amber-200">R</strong> แปลงร่าง ·{' '}
                  <strong className="text-amber-200">B / I</strong> กระเป๋า
                </div>
              </div>
            )}

            {/* Tab 2: Quests & Armor Set Drop Codex */}
            {tab === 'quests' && (
              <div className="space-y-2.5">
                {quests.map((q) => {
                  const pct = Math.min(100, Math.round((q.current / q.target) * 100));
                  const done = q.current >= q.target;
                  return (
                    <div
                      key={q.title}
                      className="rounded-md border border-amber-500/30 bg-stone-950/78 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                          {done ? (
                            <CheckCircle2 className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                          ) : (
                            <ScrollText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                          )}
                          <span>{q.title}</span>
                        </span>
                        <span className="font-display text-[11px] font-bold tabular-nums text-amber-100">
                          {Math.min(q.current, q.target)} / {q.target}
                        </span>
                      </div>
                      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-stone-900">
                        <div
                          className={`h-full transition-all duration-300 ${
                            done ? 'bg-emerald-400' : 'bg-amber-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="mt-1 text-[10.5px] text-amber-200/75">รางวัล: {q.reward}</div>
                    </div>
                  );
                })}

                {/* Misc & Quest Items Codex */}
                <div className="rounded-md border border-amber-400/35 bg-stone-950/82 p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200">
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>ขวดยาดร็อป &amp; ไอเทมจิปาถะเควสในกระเป๋า</span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    {([
                      { id: 'hp_potion', count: inventory.hpPotions },
                      { id: 'warp_scroll', count: inventory.warpScrolls },
                      { id: 'transform_scroll', count: inventory.transformScrolls },
                      { id: 'exp_potion', count: inventory.expPotions },
                      { id: 'ancient_key', count: inventory.ancientKeys },
                      { id: 'mana_shard', count: inventory.manaShards },
                      { id: 'magic_scroll', count: inventory.magicScrolls },
                      { id: 'crystal_seal', count: inventory.crystalSeals },
                      { id: 'upgrade_stone_normal', count: inventory.upgradeStonesNormal },
                      { id: 'upgrade_stone_high', count: inventory.upgradeStonesHigh },
                      { id: 'upgrade_stone_super', count: inventory.upgradeStonesSuper },
                      {
                        id: 'mining_gloves',
                        count: inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0),
                      },
                    ] as const).map(({ id, count }) => {
                      const def = BAG_ITEM_DEFS[id];
                      return (
                        <div
                          key={id}
                          className="flex items-center gap-2 rounded border border-amber-500/25 bg-stone-900/75 p-1.5"
                        >
                          <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                            <BagItemIcon itemId={id} characterClass={characterClass} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-1">
                              <span className="truncate text-[10.5px] font-extrabold text-amber-200">
                                {def.nameTh}
                              </span>
                              <span className="shrink-0 text-[10px] font-bold tabular-nums text-emerald-300">
                                x{count}
                              </span>
                            </div>
                            <div className="truncate text-[9.5px] text-amber-100/75">
                              {def.shortEffect}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-md border border-sky-400/30 bg-stone-950/82 p-2.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-extrabold text-sky-200">
                    <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>ทำเนียบชุดเกราะอัศวิน Lv.1 – Lv.50 (ดรอป 1% +1 ถึง +3)</span>
                  </div>
                  <div className="grid gap-1.5 sm:grid-cols-3">
                    {ARMOR_SET_ORDER.map((tier) => {
                      const def = ARMOR_SET_DEFS[tier];
                      const itemId = makeFullSetBagItemId(tier);
                      const active = equippedSet === tier;
                      return (
                        <div
                          key={tier}
                          className={`flex items-center gap-2 rounded border p-1.5 ${
                            active
                              ? 'border-amber-300/75 bg-amber-950/45'
                              : 'border-amber-500/20 bg-stone-900/75'
                          }`}
                        >
                          <div className="h-9 w-9 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                            <BagItemIcon itemId={itemId} characterClass={characterClass} />
                          </div>
                          <div className="min-w-0">
                            <div className="truncate text-[10.5px] font-extrabold" style={{ color: def.accentColor }}>
                              {def.nameTh}
                            </div>
                            <div className="text-[9.5px] text-amber-100/80">
                              ใช้ได้ Lv.{def.requiredLevel}+ · มอน Lv.{def.minDropMonsterLevel}+
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Tab 3: Cash Shop (Empty Window for Now) */}
            {tab === 'shop' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-400/40 bg-stone-950/85 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-emerald-200">
                    <ShoppingBag className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                    <span>ร้านค้า Cash</span>
                  </span>
                  <span className="font-display text-sm font-extrabold tabular-nums text-emerald-300">
                    0 Cash
                  </span>
                </div>

                <div className="flex min-h-[220px] flex-col items-center justify-center rounded-lg border border-dashed border-amber-500/35 bg-stone-950/75 px-6 py-10 text-center">
                  <ShoppingBag className="mb-3 h-10 w-10 text-emerald-300/60" aria-hidden="true" />
                  <div className="font-display text-sm font-extrabold text-amber-100">
                    ร้านค้า Cash · ยังไม่มีสินค้าวางจำหน่ายในขณะนี้
                  </div>
                  <p className="mt-1.5 max-w-sm text-[11px] leading-relaxed text-amber-100/70">
                    หน้าต่างร้านค้า Cash เปิดรอการอัปเดตสินค้าพิเศษในอนาคต (สำหรับยาฟื้นพลัง ใบวาร์ป และชุดเกราะ Lv.1–30 สามารถซื้อขายได้ที่ NPC ร้านขายของจิปาถะภายในหมู่บ้าน)
                  </p>
                </div>
              </div>
            )}

            {/* Tab 3B: Village General Store NPC (2 Categories: Items & Class-Separated Equipment Lv.1-30) */}
            {tab === 'npc_shop' && (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-amber-400/40 bg-stone-950/85 px-3 py-2">
                  <span className="flex items-center gap-1.5 font-extrabold text-amber-200">
                    <ShoppingBag className="h-4 w-4 text-amber-300" aria-hidden="true" />
                    <span>ร้านขายของจิปาถะ &amp; ยุทโธปกรณ์</span>
                  </span>
                  <span className="flex items-center gap-1.5 font-display text-sm font-extrabold tabular-nums text-amber-300">
                    <img
                      src={resolveAssetUrl('/ui/drops/gold-coin.webp')}
                      alt=""
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-4 w-4 shrink-0 object-contain"
                    />
                    <span>{inventory.gold.toLocaleString()} ทอง</span>
                  </span>
                </div>

                {/* Shop Category Sub-Tabs */}
                <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setShopCategory('items')}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'items'
                        ? 'knight-ornate-btn-active text-amber-50'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                    <span>หมวดไอเทม (ยา · ใบวาร์ป · ขุดแร่)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setShopCategory('equipment')}
                    className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                      shopCategory === 'equipment'
                        ? 'knight-ornate-btn-active text-sky-100'
                        : 'text-amber-200/80 hover:text-amber-100'
                    }`}
                  >
                    <Shield className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                    <span>หมวดอุปกรณ์ (แยกสายอาชีพ Lv.1–30)</span>
                  </button>
                </div>

                {shopCategory === 'items' && (
                  <>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(['hp_potion', 'divine_elixir', 'warp_scroll', 'transform_scroll', 'mining_gloves'] as const).map((id) => {
                        const def = BAG_ITEM_DEFS[id];
                        const price = def.buyGold ?? 99;
                        const count =
                          id === 'hp_potion'
                            ? inventory.hpPotions
                            : id === 'divine_elixir'
                              ? inventory.divineElixirs
                              : id === 'warp_scroll'
                                ? inventory.warpScrolls
                                : id === 'transform_scroll'
                                  ? inventory.transformScrolls
                                  : inventory.miningGloves + (inventory.miningGloveDurability > 0 ? 1 : 0);
                        const canBuy = inventory.gold >= price;
                        return (
                          <div
                            key={id}
                            className={`flex items-center justify-between gap-2 rounded-md border bg-stone-950/80 p-2.5 ${
                              id === 'mining_gloves' || id === 'warp_scroll' || id === 'transform_scroll'
                                ? 'border-sky-400/45'
                                : 'border-amber-500/35'
                            }`}
                          >
                            <div className="flex min-w-0 items-center gap-2">
                              <div className="h-10 w-10 shrink-0 rounded border border-amber-400/40 bg-stone-900 p-1">
                                <BagItemIcon itemId={id} />
                              </div>
                              <div className="min-w-0">
                                <div className="truncate font-extrabold text-amber-200">{def.nameTh}</div>
                                <div className="text-[10.5px] text-amber-100/75">
                                  {def.shortEffect} · มีอยู่ x{count}
                                  {id === 'mining_gloves' && inventory.miningGloveDurability > 0 && (
                                    <span className="ml-1.5 font-bold text-sky-300">
                                      (กำลังสวม {inventory.miningGloveDurability}/100)
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuy}
                              onClick={() => {
                                const ok = onBuyItem(id);
                                notifyShop(ok ? `ซื้อ ${def.nameTh} สำเร็จ (-${price} ทอง)` : 'เหรียญทองไม่เพียงพอ');
                              }}
                              className="knight-btn knight-ornate-btn min-w-fit shrink-0 whitespace-nowrap rounded px-3.5 py-1.5 text-[11px] font-extrabold text-amber-100 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อ {price.toLocaleString()}
                            </button>
                          </div>
                        );
                      })}
                    </div>

                    {/* Sell Loot Trophies for Gold */}
                    <div className="rounded-md border border-amber-500/25 bg-stone-950/75 p-2.5">
                      <div className="mb-2 text-[11px] font-extrabold text-amber-200/90">รับซื้อของดรอปและอุปกรณ์ซ้ำจากสนามรบ</div>
                      <div className="grid gap-1.5">
                        {(['exp_potion', 'ancient_key', 'mana_shard', 'magic_scroll', 'beast_trophy', 'boss_core'] as const).map((id) => {
                          const def = BAG_ITEM_DEFS[id];
                          const count =
                            id === 'exp_potion'
                              ? inventory.expPotions
                              : id === 'ancient_key'
                                ? inventory.ancientKeys
                                : id === 'mana_shard'
                                  ? inventory.manaShards
                                  : id === 'magic_scroll'
                                    ? inventory.magicScrolls
                                    : id === 'beast_trophy'
                                      ? inventory.beastTrophies
                                      : inventory.bossCores;
                          const sellPrice = def.sellGold ?? 10;
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-7 w-7 shrink-0">
                                  <BagItemIcon itemId={id} />
                                </div>
                                <div className="min-w-0 truncate font-bold text-amber-100">
                                  {def.nameTh}{' '}
                                  <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                    (x{count})
                                  </span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={count <= 0}
                                  onClick={() => {
                                    if (onSellItem(id, false)) {
                                      notifyShop(`ขาย ${def.nameTh} 1 ชิ้น (+${sellPrice} ทอง)`);
                                    }
                                  }}
                                  className="knight-btn knight-ornate-btn !min-h-[1.95rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-bold text-emerald-200 disabled:opacity-35"
                                >
                                  ขาย 1 (+{sellPrice})
                                </button>
                                {count > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const total = count * sellPrice;
                                      if (onSellItem(id, true)) {
                                        notifyShop(`ขาย ${count} ชิ้น (+${total} ทอง)`);
                                      }
                                    }}
                                    className="knight-btn knight-ornate-btn !min-h-[1.95rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-bold text-amber-100"
                                  >
                                    ทั้งหมด
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                        {[...ARMOR_SET_ORDER].reverse().map((tier) => {
                          const id = makeFullSetBagItemId(tier);
                          const def = BAG_ITEM_DEFS[id];
                          const count = inventory.setCounts?.[tier] ?? 0;
                          const minKeep = tier === 'lv1' ? 1 : 0;
                          if (count <= minKeep) return null;
                          const sellableCount = count - minKeep;
                          const sellPrice = def.sellGold ?? 100;
                          return (
                            <div
                              key={id}
                              className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                            >
                              <div className="flex min-w-0 items-center gap-2">
                                <div className="h-7 w-7 shrink-0">
                                  <BagItemIcon itemId={id} characterClass={characterClass} />
                                </div>
                                <div className="min-w-0 truncate font-bold text-amber-100">
                                  {def.nameTh}{' '}
                                  <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                    (ขายได้ {sellableCount})
                                  </span>
                                </div>
                              </div>
                              <div className="flex shrink-0 items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (onSellItem(id, false)) {
                                      notifyShop(`ขาย ${def.nameTh} 1 ชุด (+${sellPrice} ทอง)`);
                                    }
                                  }}
                                  className="knight-btn knight-ornate-btn whitespace-nowrap rounded px-2 py-1 text-[10.5px] font-bold text-emerald-200"
                                >
                                  ขาย 1 (+{sellPrice})
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {inventory.gearItems && inventory.gearItems.length > 0
                          ? [...inventory.gearItems]
                              .filter((item) => {
                                if (item.count <= 0) return false;
                                return inventory.equippedGearIds?.[item.piece] !== item.id;
                              })
                              .sort((a, b) => {
                                const tierDiff =
                                  ARMOR_SET_ORDER.indexOf(b.tier) - ARMOR_SET_ORDER.indexOf(a.tier);
                                if (tierDiff !== 0) return tierDiff;
                                const pieceDiff =
                                  GEAR_PIECE_ORDER.indexOf(a.piece) - GEAR_PIECE_ORDER.indexOf(b.piece);
                                if (pieceDiff !== 0) return pieceDiff;
                                if (a.upgradeLevel !== b.upgradeLevel) return a.upgradeLevel - b.upgradeLevel;
                                return (
                                  scoreSpecialOptions(a.specialOptions) -
                                  scoreSpecialOptions(b.specialOptions)
                                );
                              })
                              .map((item) => {
                                const pieceItemId = makeGearPieceItemId(item.tier, item.piece);
                                const def = BAG_ITEM_DEFS[pieceItemId];
                                const sellPrice = def.sellGold ?? 25;
                                const hiRarity = getHighestSpecialOptionRarity(item.specialOptions);
                                return (
                                  <div
                                    key={item.id}
                                    className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <div className="relative h-7 w-7 shrink-0">
                                        <BagItemIcon
                                          itemId={pieceItemId}
                                          equippedSet={item.tier}
                                          characterClass={characterClass}
                                        />
                                        {item.upgradeLevel > 0 && (
                                          <span className="absolute -right-0.5 -top-0.5 rounded bg-amber-400 px-0.5 text-[8px] font-black text-stone-950">
                                            +{item.upgradeLevel}
                                          </span>
                                        )}
                                      </div>
                                      <div className="min-w-0 truncate font-bold text-amber-100">
                                        {def.nameTh}
                                        {item.upgradeLevel > 0 ? ` +${item.upgradeLevel}` : ''}{' '}
                                        {hiRarity && (
                                          <span
                                            className="mr-1 rounded px-1 py-0.5 text-[9px] font-extrabold"
                                            style={{
                                              color: SPECIAL_OPTION_RARITY_META[hiRarity].colorHex,
                                              backgroundColor: SPECIAL_OPTION_RARITY_META[hiRarity].badgeBg,
                                            }}
                                          >
                                            ออฟ {item.specialOptions?.length ?? 1}
                                          </span>
                                        )}
                                        <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                          (x{item.count})
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onSellItem(pieceItemId, false, item.id)) {
                                            notifyShop(
                                              `ขาย ${def.nameTh}${item.upgradeLevel > 0 ? ` +${item.upgradeLevel}` : ''} 1 ชิ้น (+${sellPrice} ทอง)`,
                                            );
                                          }
                                        }}
                                        className="knight-btn knight-ornate-btn !min-h-[1.95rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-bold text-emerald-200"
                                      >
                                        ขาย 1 (+{sellPrice})
                                      </button>
                                    </div>
                                  </div>
                                );
                              })
                          : [...ARMOR_SET_ORDER].reverse().flatMap((tier) =>
                              GEAR_PIECE_ORDER.map((piece) => {
                                const cnt = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                                if (cnt <= 1) return null;
                                const pieceItemId = makeGearPieceItemId(tier, piece);
                                const def = BAG_ITEM_DEFS[pieceItemId];
                                const sellable = cnt - 1;
                                const sellPrice = def.sellGold ?? 25;
                                return (
                                  <div
                                    key={pieceItemId}
                                    className="flex items-center justify-between gap-2 rounded border border-amber-500/20 bg-stone-900/75 px-2.5 py-1.5"
                                  >
                                    <div className="flex min-w-0 items-center gap-2">
                                      <div className="h-7 w-7 shrink-0">
                                        <BagItemIcon itemId={pieceItemId} characterClass={characterClass} />
                                      </div>
                                      <div className="min-w-0 truncate font-bold text-amber-100">
                                        {def.nameTh}{' '}
                                        <span className="text-[10.5px] tabular-nums text-amber-300/85">
                                          (ซ้ำ {sellable})
                                        </span>
                                      </div>
                                    </div>
                                    <div className="flex shrink-0 items-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onSellItem(pieceItemId, false)) {
                                            notifyShop(`ขาย ${def.nameTh} 1 ชิ้น (+${sellPrice} ทอง)`);
                                          }
                                        }}
                                        className="knight-btn knight-ornate-btn !min-h-[1.95rem] min-w-fit whitespace-nowrap rounded px-3 py-1 text-[10.5px] font-bold text-emerald-200"
                                      >
                                        ขาย 1 (+{sellPrice})
                                      </button>
                                    </div>
                                  </div>
                                );
                              }),
                            )}
                      </div>
                    </div>
                  </>
                )}

                {shopCategory === 'equipment' && (
                  <div className="space-y-2.5">
                    {/* Class Separation Sub-Tabs: Royal Knight vs Elf Archer vs Arcane Mage vs Shadow Assassin */}
                    <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/30 bg-stone-950/90 p-1 sm:grid-cols-2 lg:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setShopClassTab('knight')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'knight'
                            ? 'knight-ornate-btn-active text-amber-50'
                            : 'text-amber-200/75 hover:text-amber-100'
                        }`}
                      >
                        <img
                          src={KNIGHT_CLASS_LOGO_URL}
                          alt="Royal Knight"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายอัศวิน (Knight)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('elf')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'elf'
                            ? 'knight-ornate-btn-active text-emerald-100'
                            : 'text-amber-200/75 hover:text-emerald-100'
                        }`}
                      >
                        <img
                          src={ELF_CLASS_LOGO_URL}
                          alt="Elf Archer"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายเอลฟ์ (Elf)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('mage')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'mage'
                            ? 'knight-ornate-btn-active text-purple-100'
                            : 'text-amber-200/75 hover:text-purple-100'
                        }`}
                      >
                        <img
                          src={MAGE_CLASS_LOGO_URL}
                          alt="Arcane Mage"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายจอมเวท (Mage)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setShopClassTab('assassin')}
                        className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold transition-all ${
                          shopClassTab === 'assassin'
                            ? 'knight-ornate-btn-active text-rose-100'
                            : 'text-amber-200/75 hover:text-rose-100'
                        }`}
                      >
                        <img
                          src={ASSASSIN_CLASS_LOGO_URL}
                          alt="Shadow Assassin"
                          referrerPolicy="no-referrer"
                          draggable={false}
                          className="h-5 w-5 object-contain"
                        />
                        <span>สายแอสซาซิน (Assassin)</span>
                      </button>
                    </div>

                    {SHOP_EQUIPMENT_TIERS.map((tier) => {
                      const setDef = ARMOR_SET_DEFS[tier];
                      const fullSetId = makeFullSetBagItemId(tier);
                      const fullSetDef = BAG_ITEM_DEFS[fullSetId];
                      const fullPrice = fullSetDef.buyGold ?? 9999;
                      const fullOwned = inventory.setCounts?.[tier] ?? 0;
                      const canBuyFull = inventory.gold >= fullPrice;

                      return (
                        <div
                          key={`${shopClassTab}_${tier}`}
                          className="rounded-md border border-amber-500/30 bg-stone-950/85 p-2.5"
                        >
                          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-amber-500/20 pb-2">
                            <div className="flex items-center gap-2">
                              <div className="h-9 w-9 shrink-0 rounded border border-amber-400/45 bg-stone-900 p-0.5">
                                <BagItemIcon itemId={fullSetId} characterClass={shopClassTab} />
                              </div>
                              <div>
                                <div
                                  className="font-display text-xs font-black"
                                  style={{ color: setDef.accentColor }}
                                >
                                  {setDef.nameTh} (
                                  {shopClassTab === 'mage'
                                    ? 'สายจอมเวท'
                                    : shopClassTab === 'elf'
                                      ? 'สายเอลฟ์'
                                      : shopClassTab === 'assassin'
                                        ? 'สายแอสซาซิน'
                                        : 'สายอัศวิน'}
                                  )
                                </div>
                                <div className="text-[10px] text-amber-100/75">
                                  {fullSetDef.shortEffect} · มีแพ็คชุด x{fullOwned}
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={!canBuyFull}
                              onClick={() => {
                                const res = onBuyGear(tier, 'full_set');
                                notifyShop(res.message);
                              }}
                              className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit shrink-0 whitespace-nowrap rounded px-4 py-2 text-[10.5px] font-extrabold text-amber-50 disabled:cursor-not-allowed disabled:opacity-45"
                            >
                              ซื้อทั้งชุด ({fullPrice.toLocaleString()} G)
                            </button>
                          </div>

                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                            {shopPieces.map((piece) => {
                              const pieceId = makeGearPieceItemId(tier, piece);
                              const pieceDef = BAG_ITEM_DEFS[pieceId];
                              const price = pieceDef.buyGold ?? 9999;
                              const owned = inventory.pieceCounts?.[tier]?.[piece] ?? 0;
                              const canBuyPiece = inventory.gold >= price;
                              return (
                                <div
                                  key={pieceId}
                                  className="flex flex-col justify-between gap-1 rounded border border-amber-500/25 bg-stone-900/75 p-1.5"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <div className="h-7 w-7 shrink-0 rounded border border-amber-500/30 bg-stone-950 p-0.5">
                                      <BagItemIcon itemId={pieceId} characterClass={shopClassTab} />
                                    </div>
                                    <div className="min-w-0">
                                      <div className="truncate text-[10px] font-extrabold text-amber-100">
                                        {PIECE_SLOT_LABEL_TH[piece]}
                                      </div>
                                      <div className="text-[9px] text-amber-200/75">
                                        มี x{owned}
                                      </div>
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={!canBuyPiece}
                                    onClick={() => {
                                      const res = onBuyGear(tier, piece);
                                      notifyShop(res.message);
                                    }}
                                    className="knight-btn knight-ornate-btn !min-h-[1.95rem] w-full min-w-fit whitespace-nowrap rounded px-2.5 py-1 text-[10px] font-bold text-amber-100 disabled:cursor-not-allowed disabled:opacity-40"
                                  >
                                    ซื้อ {price.toLocaleString()} G
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Honor Rank */}
            {tab === 'rank' && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-400/45 bg-stone-950/85 p-3">
                  <div className="flex items-center gap-3">
                    <img
                      src={resolveAssetUrl('/ui/menu-rank.webp')}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 shrink-0 object-contain"
                      draggable={false}
                    />
                    <div>
                      <div className="text-[10.5px] font-bold text-amber-200/75">สมญานามอัศวินปัจจุบัน</div>
                      <div
                        className="font-display text-base font-black tracking-wide"
                        style={{ color: rank.badgeColor }}
                      >
                        {rank.title}
                      </div>
                      <div className="mt-0.5 text-[11px] text-amber-100/80">{rank.nextGoal}</div>
                    </div>
                  </div>
                  <div className="shrink-0 rounded-md border border-amber-400/40 bg-stone-900 px-3 py-1.5 text-center">
                    <div className="text-[10px] text-amber-200/75">ระดับขั้น</div>
                    <div className="font-display text-base font-black text-amber-300">
                      <Award className="mr-1 inline h-4 w-4" aria-hidden="true" />
                      Tier {rank.tier}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {[
                    { label: 'เลเวลอัศวิน', val: `Lv.${playerLevel}` },
                    { label: 'พลังชีวิตสูงสุด', val: playerMaxHp.toLocaleString() },
                    { label: 'พลังโจมตี / ป้องกัน', val: `${playerAtk} / ${playerDef}` },
                    { label: 'มอนสเตอร์ที่กำจัด', val: monstersSlain.toLocaleString() },
                    { label: 'บอสที่โค่นสำเร็จ', val: bossesSlain.toLocaleString() },
                    { label: 'ดาเมจสูงสุดที่ทำได้', val: highestDamage.toLocaleString() },
                  ].map((row) => (
                    <div
                      key={row.label}
                      className="rounded-md border border-amber-500/25 bg-stone-950/75 px-3 py-2"
                    >
                      <div className="text-[10px] text-amber-200/70">{row.label}</div>
                      <div className="font-display mt-0.5 text-sm font-extrabold tabular-nums text-amber-100">
                        {row.val}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center gap-2 rounded border border-sky-400/30 bg-stone-950/75 px-3 py-2 text-[11px] text-sky-200">
                  <Sparkles className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span>ข้อมูลเลเวล ตำแหน่ง เหรียญทอง และสถิติทั้งหมดถูกบันทึกแบบเรียลไทม์บน Firebase</span>
                </div>
              </div>
            )}
          </div>
        </OrnateModalFrame>
      </div>
    </div>
  );
});
