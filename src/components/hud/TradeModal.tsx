import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  CheckCircle2,
  Coins,
  Lock,
  Minus,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  type InventoryState,
  makeGearPieceItemId,
  PIECE_SLOT_LABEL_TH,
  SET_PIECE_NAMES_TH,
} from '../../game/inventory';
import {
  ARMOR_SET_DEFS,
  formatSpecialOptionTh,
  getHighestSpecialOptionRarity,
  type GearPieceInstance,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import {
  getTradableGearQty,
  isGearInstanceTimedOrBound,
  MAX_TRADE_ITEM_LINES,
  TRADABLE_CONSUMABLES,
  TRADABLE_CONSUMABLE_MAP,
  TRADE_GOLD_CAP,
  type TradableConsumableId,
  type TradeOfferDraft,
  type TradeOfferPayload,
  type TradeSessionView,
} from '../../shared/trade';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface TradeModalProps {
  trade: TradeSessionView;
  inventory: InventoryState;
  onUpdateOffer: (offer: TradeOfferDraft) => void;
  onConfirm: (version: number, confirm: boolean) => void;
  onCancel: () => void;
}

type BagFilter = 'all' | 'consumables' | 'gear';

function toDraft(offer: TradeOfferPayload): TradeOfferDraft {
  return {
    gold: offer.gold,
    consumables: offer.consumables.map((c) => ({ key: c.key, qty: c.qty })),
    gearItems: offer.gearItems.map((g) => ({ gearUid: g.gearUid, qty: g.qty })),
  };
}

function countOfferLines(draft: TradeOfferDraft): number {
  return draft.consumables.length + draft.gearItems.length;
}

function formatExpiryShort(expiresAt?: number): string | null {
  if (!expiresAt || expiresAt <= 0) return null;
  const remMs = Math.max(0, expiresAt - Date.now());
  const hrs = Math.floor(remMs / 3_600_000);
  const mins = Math.floor((remMs % 3_600_000) / 60_000);
  return hrs > 0 ? `${hrs} ชม. ${mins} น.` : `${mins} นาที`;
}

function getRarityTextClass(rarity: 'common' | 'rare' | 'epic' | 'legendary' | null): string {
  switch (rarity) {
    case 'legendary':
      return 'text-amber-300';
    case 'epic':
      return 'text-purple-300';
    case 'rare':
      return 'text-sky-300';
    default:
      return 'text-emerald-300';
  }
}

export const TradeModal: React.FC<TradeModalProps> = React.memo(
  ({ trade, inventory, onUpdateOffer, onConfirm, onCancel }) => {
    const [bagFilter, setBagFilter] = useState<BagFilter>('all');
    const [goldText, setGoldText] = useState<string>(() =>
      trade.self.offer.gold > 0 ? String(trade.self.offer.gold) : '',
    );

    useEffect(() => {
      setGoldText(trade.self.offer.gold > 0 ? String(trade.self.offer.gold) : '');
    }, [trade.self.offer.gold]);

    useEffect(() => {
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      };
      window.addEventListener('keydown', onKey, true);
      return () => window.removeEventListener('keydown', onKey, true);
    }, [onCancel]);

    const selfDraft = useMemo(() => toDraft(trade.self.offer), [trade.self.offer]);
    const offeredLineCount = countOfferLines(selfDraft);
    const maxGoldTradable = Math.min(TRADE_GOLD_CAP, Math.max(0, Math.floor(inventory.gold)));

    const offeredConsumableQtyMap = useMemo(() => {
      const map = new Map<TradableConsumableId, number>();
      for (const c of trade.self.offer.consumables) {
        map.set(c.key, c.qty);
      }
      return map;
    }, [trade.self.offer.consumables]);

    const offeredGearQtyMap = useMemo(() => {
      const map = new Map<string, number>();
      for (const g of trade.self.offer.gearItems) {
        map.set(g.gearUid, g.qty);
      }
      return map;
    }, [trade.self.offer.gearItems]);

    const gearRows = useMemo(() => {
      const items = inventory.gearItems ?? [];
      const eqIds = inventory.equippedGearIds;
      const tradable: Array<{ item: GearPieceInstance; tradableMax: number; offered: number; equipped: boolean }> = [];
      const bound: Array<{ item: GearPieceInstance; reason: string }> = [];

      for (const item of items) {
        if (item.count <= 0) continue;
        const isTimedOrBound = isGearInstanceTimedOrBound(item);
        const equipped = Boolean(eqIds && eqIds[item.piece] === item.id);
        if (isTimedOrBound) {
          const rem = formatExpiryShort(item.expiresAt);
          bound.push({
            item,
            reason: rem ? `ผูกมัดตัวละคร · เหลือเวลา ${rem}` : 'ผูกมัดตัวละคร (ห้ามเทรด)',
          });
          continue;
        }
        const tradableMax = getTradableGearQty(item, eqIds);
        if (tradableMax <= 0) {
          bound.push({
            item,
            reason: equipped ? 'กำลังสวมใส่อยู่ (ถอดก่อนเทรด)' : 'ไม่สามารถเทรดได้',
          });
          continue;
        }
        tradable.push({
          item,
          tradableMax,
          offered: offeredGearQtyMap.get(item.id) ?? 0,
          equipped,
        });
      }
      return { tradable, bound };
    }, [inventory.gearItems, inventory.equippedGearIds, offeredGearQtyMap]);

    const consumableRows = useMemo(() => {
      return TRADABLE_CONSUMABLES.map((meta) => {
        const owned = Math.max(0, Math.floor(inventory[meta.inventoryField] ?? 0));
        const offered = offeredConsumableQtyMap.get(meta.key) ?? 0;
        return {
          meta,
          owned,
          offered,
          remaining: Math.max(0, owned - offered),
        };
      }).filter((row) => row.owned > 0);
    }, [inventory, offeredConsumableQtyMap]);

    const applyGoldValue = (nextGoldRaw: number) => {
      const clamped = Math.max(0, Math.min(maxGoldTradable, Math.floor(nextGoldRaw)));
      setGoldText(clamped > 0 ? String(clamped) : '');
      if (clamped === selfDraft.gold) return;
      onUpdateOffer({
        ...selfDraft,
        gold: clamped,
      });
    };

    const handleAddConsumable = (key: TradableConsumableId, delta: number, ownedMax: number) => {
      const existing = selfDraft.consumables.find((c) => c.key === key);
      if (!existing && offeredLineCount >= MAX_TRADE_ITEM_LINES) return;
      const curQty = existing?.qty ?? 0;
      const nextQty = Math.max(0, Math.min(ownedMax, curQty + delta));
      if (nextQty === curQty) return;
      const nextList =
        nextQty <= 0
          ? selfDraft.consumables.filter((c) => c.key !== key)
          : existing
            ? selfDraft.consumables.map((c) => (c.key === key ? { key, qty: nextQty } : c))
            : [...selfDraft.consumables, { key, qty: nextQty }];
      onUpdateOffer({
        ...selfDraft,
        consumables: nextList,
      });
    };

    const handleAddGear = (gearUid: string, delta: number, tradableMax: number) => {
      const existing = selfDraft.gearItems.find((g) => g.gearUid === gearUid);
      if (!existing && offeredLineCount >= MAX_TRADE_ITEM_LINES) return;
      const curQty = existing?.qty ?? 0;
      const nextQty = Math.max(0, Math.min(tradableMax, curQty + delta));
      if (nextQty === curQty) return;
      const nextList =
        nextQty <= 0
          ? selfDraft.gearItems.filter((g) => g.gearUid !== gearUid)
          : existing
            ? selfDraft.gearItems.map((g) => (g.gearUid === gearUid ? { gearUid, qty: nextQty } : g))
            : [...selfDraft.gearItems, { gearUid, qty: nextQty }];
      onUpdateOffer({
        ...selfDraft,
        gearItems: nextList,
      });
    };

    const renderOfferSide = (
      party: TradeSessionView['self'],
      isSelf: boolean,
    ) => {
      const isConfirmed = party.confirmed;
      const borderClass = isConfirmed
        ? 'border-emerald-400/75 bg-emerald-950/20'
        : isSelf
          ? 'border-amber-400/50 bg-stone-950/88'
          : 'border-sky-400/45 bg-stone-950/88';

      return (
        <div className={`flex flex-col gap-2 rounded-xl border p-2.5 ${borderClass}`}>
          {/* Party Header */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-amber-500/25 pb-1.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-display text-xs font-black text-amber-200">
                  {isSelf ? `ข้อเสนอของคุณ (${party.name})` : `ข้อเสนอของ ${party.name}`}
                </span>
                <span className="shrink-0 rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-200/80 tabular-nums">
                  Lv.{party.level}
                </span>
              </div>
            </div>
            <span
              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-extrabold ${
                isConfirmed
                  ? 'border-emerald-400/75 bg-emerald-900/75 text-emerald-100'
                  : 'border-stone-600/75 bg-stone-900/85 text-amber-200/75'
              }`}
            >
              {isConfirmed ? (
                <>
                  <CheckCircle2 className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                  <span>ยืนยันแล้ว</span>
                </>
              ) : (
                <span>กำลังจัดไอเทม</span>
              )}
            </span>
          </div>

          {/* Gold Box */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/35 bg-stone-900/90 px-2.5 py-1.5">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-200">
              <Coins className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
              <span>ทอง (Gold)</span>
            </span>

            {isSelf ? (
              <div className="flex flex-wrap items-center gap-1">
                <input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={maxGoldTradable}
                  value={goldText}
                  onKeyDown={(e) => e.stopPropagation()}
                  onKeyUp={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/[^0-9]/g, '');
                    setGoldText(digits);
                    const parsed = digits === '' ? 0 : Number(digits);
                    if (Number.isFinite(parsed)) {
                      const clamped = Math.max(0, Math.min(maxGoldTradable, Math.floor(parsed)));
                      onUpdateOffer({ ...selfDraft, gold: clamped });
                    }
                  }}
                  placeholder="0"
                  aria-label="จำนวนทองที่ต้องการเทรด"
                  className="w-28 rounded-md border border-amber-400/55 bg-stone-950 px-2 py-1 text-right text-xs font-extrabold text-amber-200 tabular-nums focus:border-amber-300 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => applyGoldValue(selfDraft.gold + 10000)}
                  className="rounded border border-amber-500/45 bg-amber-950/60 px-1.5 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-900/70"
                >
                  +10K
                </button>
                {selfDraft.gold > 0 && (
                  <button
                    type="button"
                    onClick={() => applyGoldValue(0)}
                    aria-label="ล้างทอง"
                    className="rounded border border-stone-600 bg-stone-800 px-1.5 py-1 text-[10px] font-bold text-stone-200 hover:bg-stone-700"
                  >
                    ล้าง
                  </button>
                )}
              </div>
            ) : (
              <span className="text-xs font-black text-amber-300 tabular-nums">
                {party.offer.gold.toLocaleString()} G
              </span>
            )}
          </div>

          {/* Offered Item List */}
          <div className="min-h-[112px] max-h-44 space-y-1 overflow-y-auto pr-0.5">
            {party.offer.consumables.length === 0 && party.offer.gearItems.length === 0 ? (
              <div className="flex h-24 items-center justify-center rounded-lg border border-dashed border-stone-700/80 bg-stone-950/50 text-[11px] text-amber-200/55">
                {isSelf ? 'เลือกไอเทมจากกระเป๋าด้านล่างเพื่อเพิ่มในช่องเทรด' : 'อีกฝ่ายยังไม่ได้วางไอเทม'}
              </div>
            ) : (
              <>
                {party.offer.consumables.map((c) => {
                  const meta = TRADABLE_CONSUMABLE_MAP.get(c.key);
                  const bagDef = BAG_ITEM_DEFS[c.key as BagItemId];
                  return (
                    <div
                      key={c.key}
                      className="flex items-center justify-between gap-2 rounded-lg border border-stone-700/80 bg-stone-900/85 px-2 py-1.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <BagItemIcon itemId={c.key as BagItemId} className="h-7 w-7 shrink-0" />
                        <div className="min-w-0">
                          <div className="truncate text-[11px] font-bold text-amber-100">
                            {meta?.nameTh ?? bagDef?.nameTh ?? c.key}
                          </div>
                          <div className="text-[10px] font-extrabold text-emerald-300 tabular-nums">
                            จำนวน ×{c.qty.toLocaleString()}
                          </div>
                        </div>
                      </div>
                      {isSelf && (
                        <div className="flex shrink-0 items-center gap-1">
                          {c.qty > 1 && (
                            <button
                              type="button"
                              onClick={() => handleAddConsumable(c.key, -1, c.qty)}
                              aria-label="ลดจำนวน"
                              className="flex h-7 w-7 items-center justify-center rounded border border-stone-600 bg-stone-800 text-amber-200 hover:bg-stone-700"
                            >
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddConsumable(c.key, -c.qty, c.qty)}
                            aria-label="นำออก"
                            className="flex h-7 w-7 items-center justify-center rounded border border-rose-400/55 bg-rose-950/75 text-rose-200 hover:bg-rose-900"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}

                {party.offer.gearItems.map((g) => {
                  const pieceItemId = makeGearPieceItemId(g.tier, g.piece);
                  const pieceTitle =
                    SET_PIECE_NAMES_TH[g.tier]?.[g.piece] ??
                    `${PIECE_SLOT_LABEL_TH[g.piece]} ${ARMOR_SET_DEFS[g.tier]?.shortName ?? g.tier}`;
                  const highestRarity = getHighestSpecialOptionRarity(g.specialOptions);
                  const rarityMeta = highestRarity ? SPECIAL_OPTION_RARITY_META[highestRarity] : null;
                  return (
                    <div
                      key={g.gearUid}
                      className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-stone-900/90 px-2 py-1.5"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <BagItemIcon itemId={pieceItemId} className="h-7 w-7 shrink-0" />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-amber-100">
                            <span className="truncate">{pieceTitle}</span>
                            {g.upgradeLevel > 0 && (
                              <span className="rounded border border-amber-300/70 bg-amber-950/85 px-1 text-[9.5px] font-black text-amber-200 tabular-nums">
                                +{g.upgradeLevel}
                              </span>
                            )}
                            <span className="text-[10px] font-extrabold text-emerald-300 tabular-nums">
                              ×{g.qty}
                            </span>
                          </div>
                          {g.specialOptions && g.specialOptions.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 text-[9.5px]">
                              {rarityMeta && (
                                <span className={`font-bold ${getRarityTextClass(highestRarity)}`}>
                                  [{rarityMeta.labelTh}]
                                </span>
                              )}
                              <span className="truncate text-sky-200/90">
                                {g.specialOptions.map((o) => formatSpecialOptionTh(o)).join(' · ')}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                      {isSelf && (
                        <div className="flex shrink-0 items-center gap-1">
                          {g.qty > 1 && (
                            <button
                              type="button"
                              onClick={() => handleAddGear(g.gearUid, -1, g.qty)}
                              aria-label="ลดจำนวน"
                              className="flex h-7 w-7 items-center justify-center rounded border border-stone-600 bg-stone-800 text-amber-200 hover:bg-stone-700"
                            >
                              <Minus className="h-3 w-3" aria-hidden="true" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleAddGear(g.gearUid, -g.qty, g.qty)}
                            aria-label="นำออก"
                            className="flex h-7 w-7 items-center justify-center rounded border border-rose-400/55 bg-rose-950/75 text-rose-200 hover:bg-rose-900"
                          >
                            <Trash2 className="h-3 w-3" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      );
    };

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-2 sm:p-3"
        onPointerDown={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="trade-modal-heading"
      >
        <div
          className="w-[min(97vw,860px)]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title="แลกเปลี่ยนไอเทมระหว่างผู้เล่น"
            headingId="trade-modal-heading"
            onClose={onCancel}
            bodyClassName="max-h-[82dvh] overflow-y-auto"
          >
            <div className="space-y-3 p-1 text-xs text-amber-100">
              {/* Two-Sided Trade Ledger */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {renderOfferSide(trade.partner, false)}
                {renderOfferSide(trade.self, true)}
              </div>

              {/* Dual-Confirm Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-stone-950/92 px-3 py-2">
                <div className="flex items-center gap-2 text-[11px] text-amber-100/85">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
                  <span>
                    ต้องกด <strong className="text-emerald-300">ยืนยันทั้งสองฝ่าย</strong> เพื่อแลกเปลี่ยนสำเร็จ ·
                    หากมีการแก้ไขข้อเสนอ การยืนยันจะถูกรีเซ็ตทันที
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onConfirm(trade.version, !trade.self.confirmed)}
                    className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-4 py-2 text-xs font-extrabold transition-all ${
                      trade.self.confirmed
                        ? 'border-amber-300/80 bg-amber-900/80 text-amber-100 hover:bg-amber-800'
                        : 'border-emerald-300/85 bg-emerald-700/90 text-emerald-50 shadow-[0_0_14px_rgba(16,185,129,0.4)] hover:bg-emerald-600'
                    }`}
                  >
                    <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {trade.self.confirmed ? 'ยกเลิกการยืนยัน (แก้ไข)' : 'ยืนยันข้อเสนอ'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={onCancel}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-rose-400/70 bg-rose-950/85 px-3.5 py-2 text-xs font-extrabold text-rose-100 hover:bg-rose-900"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>ยกเลิกเทรด</span>
                  </button>
                </div>
              </div>

              {/* Self Bag Picker */}
              <div className="space-y-2 rounded-xl border border-amber-500/35 bg-stone-950/90 p-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-display text-xs font-black text-amber-200">
                      กระเป๋าไอเทมของคุณ
                    </span>
                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 tabular-nums">
                      ทองคงเหลือ {inventory.gold.toLocaleString()} G
                    </span>
                    <span className="rounded bg-stone-800 px-1.5 py-0.5 text-[10px] font-bold text-sky-200 tabular-nums">
                      ช่องวางเทรด {offeredLineCount}/{MAX_TRADE_ITEM_LINES}
                    </span>
                  </div>

                  <div className="flex items-center gap-1">
                    {(
                      [
                        { id: 'all', label: 'ทั้งหมด' },
                        { id: 'consumables', label: 'ทั่วไป / หินบวก' },
                        { id: 'gear', label: 'อุปกรณ์' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setBagFilter(t.id)}
                        className={`rounded-md border px-2.5 py-1 text-[10.5px] font-extrabold transition-colors ${
                          bagFilter === t.id
                            ? 'border-amber-300/80 bg-amber-900/75 text-amber-100'
                            : 'border-stone-700 bg-stone-900 text-amber-200/75 hover:text-amber-100'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                {inventory.miningGloveDurability > 0 && (
                  <div className="flex items-center gap-1.5 rounded-lg border border-amber-500/30 bg-amber-950/35 px-2.5 py-1 text-[10.5px] text-amber-200/85">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                    <span>
                      ถุงมือขุดแร่ที่สวมใส่อยู่ ({inventory.miningGloveDurability}%) ไม่สามารถเทรดได้ ·
                      เทรดได้เฉพาะถุงมือสำรองในกระเป๋า
                    </span>
                  </div>
                )}

                <div className="grid max-h-56 grid-cols-1 gap-1.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
                  {/* Tradable Consumables / Materials / Stones / Spare Gloves */}
                  {(bagFilter === 'all' || bagFilter === 'consumables') &&
                    consumableRows.map(({ meta, owned, offered, remaining }) => {
                      const canAdd =
                        remaining > 0 &&
                        (offered > 0 || offeredLineCount < MAX_TRADE_ITEM_LINES);
                      return (
                        <div
                          key={meta.key}
                          className="flex items-center justify-between gap-2 rounded-lg border border-stone-700/80 bg-stone-900/85 px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <BagItemIcon itemId={meta.key as BagItemId} className="h-7 w-7 shrink-0" />
                            <div className="min-w-0">
                              <div className="truncate text-[11px] font-bold text-amber-100">
                                {meta.nameTh}
                              </div>
                              <div className="text-[10px] text-amber-200/75 tabular-nums">
                                มี {owned.toLocaleString()} · คงเหลือ {remaining.toLocaleString()}
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1">
                            <button
                              type="button"
                              disabled={!canAdd}
                              onClick={() => handleAddConsumable(meta.key, 1, owned)}
                              className={`inline-flex h-8 items-center gap-0.5 rounded border px-2 text-[10.5px] font-extrabold ${
                                canAdd
                                  ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-100 hover:bg-emerald-900'
                                  : 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-500'
                              }`}
                            >
                              <Plus className="h-3 w-3" aria-hidden="true" />
                              <span>1</span>
                            </button>
                            {remaining >= 10 && (
                              <button
                                type="button"
                                disabled={!canAdd}
                                onClick={() => handleAddConsumable(meta.key, 10, owned)}
                                className={`h-8 rounded border px-2 text-[10.5px] font-extrabold ${
                                  canAdd
                                    ? 'border-sky-400/70 bg-sky-950/80 text-sky-100 hover:bg-sky-900'
                                    : 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-500'
                                }`}
                              >
                                +10
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}

                  {/* Tradable Gear Items */}
                  {(bagFilter === 'all' || bagFilter === 'gear') &&
                    gearRows.tradable.map(({ item, tradableMax, offered, equipped }) => {
                      const remaining = Math.max(0, tradableMax - offered);
                      const canAdd =
                        remaining > 0 &&
                        (offered > 0 || offeredLineCount < MAX_TRADE_ITEM_LINES);
                      const pieceItemId = makeGearPieceItemId(item.tier, item.piece);
                      const pieceTitle =
                        SET_PIECE_NAMES_TH[item.tier]?.[item.piece] ??
                        `${PIECE_SLOT_LABEL_TH[item.piece]} ${ARMOR_SET_DEFS[item.tier]?.shortName ?? item.tier}`;
                      const highestRarity = getHighestSpecialOptionRarity(item.specialOptions);
                      const rarityMeta = highestRarity ? SPECIAL_OPTION_RARITY_META[highestRarity] : null;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-amber-500/40 bg-stone-900/90 px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <BagItemIcon itemId={pieceItemId} className="h-7 w-7 shrink-0" />
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold text-amber-100">
                                <span className="truncate">{pieceTitle}</span>
                                {item.upgradeLevel > 0 && (
                                  <span className="rounded border border-amber-300/70 bg-amber-950/85 px-1 text-[9.5px] font-black text-amber-200 tabular-nums">
                                    +{item.upgradeLevel}
                                  </span>
                                )}
                              </div>
                              <div className="text-[10px] text-amber-200/75 tabular-nums">
                                เทรดได้ {remaining}/{tradableMax}
                                {equipped ? ' (เก็บไว้สวมใส่ 1 ชิ้น)' : ''}
                              </div>
                              {item.specialOptions && item.specialOptions.length > 0 && (
                                <div className="flex items-center gap-1 truncate text-[9.5px] text-sky-200">
                                  <Sparkles className="h-2.5 w-2.5 shrink-0 text-sky-300" aria-hidden="true" />
                                  {rarityMeta && (
                                    <span className={`font-bold ${getRarityTextClass(highestRarity)}`}>
                                      {rarityMeta.labelTh}:
                                    </span>
                                  )}
                                  <span className="truncate">
                                    {item.specialOptions.map((o) => formatSpecialOptionTh(o)).join(', ')}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                          <button
                            type="button"
                            disabled={!canAdd}
                            onClick={() => handleAddGear(item.id, 1, tradableMax)}
                            className={`inline-flex h-8 shrink-0 items-center gap-0.5 rounded border px-2.5 text-[10.5px] font-extrabold ${
                              canAdd
                                ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-100 hover:bg-emerald-900'
                                : 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-500'
                            }`}
                          >
                            <Plus className="h-3 w-3" aria-hidden="true" />
                            <span>ใส่</span>
                          </button>
                        </div>
                      );
                    })}

                  {/* Bound / Timed / Equipped Non-Tradable Gear */}
                  {(bagFilter === 'all' || bagFilter === 'gear') &&
                    gearRows.bound.map(({ item, reason }) => {
                      const pieceItemId = makeGearPieceItemId(item.tier, item.piece);
                      const pieceTitle =
                        SET_PIECE_NAMES_TH[item.tier]?.[item.piece] ??
                        `${PIECE_SLOT_LABEL_TH[item.piece]} ${ARMOR_SET_DEFS[item.tier]?.shortName ?? item.tier}`;
                      return (
                        <div
                          key={item.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-stone-800 bg-stone-950/75 px-2.5 py-1.5 opacity-65"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <BagItemIcon itemId={pieceItemId} className="h-7 w-7 shrink-0 grayscale-[40%]" />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1 text-[11px] font-bold text-stone-300">
                                <span className="truncate">{pieceTitle}</span>
                                {item.upgradeLevel > 0 && (
                                  <span className="rounded border border-stone-600 bg-stone-900 px-1 text-[9.5px] font-bold text-stone-300 tabular-nums">
                                    +{item.upgradeLevel}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-1 text-[9.5px] font-bold text-rose-300/90">
                                <Lock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{reason}</span>
                              </div>
                            </div>
                          </div>
                          <span className="shrink-0 rounded border border-stone-700 bg-stone-900 px-2 py-1 text-[10px] font-bold text-stone-400">
                            ห้ามเทรด
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
