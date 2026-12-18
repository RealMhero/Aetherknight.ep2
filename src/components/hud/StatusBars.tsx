import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCcw, Skull, Sparkles } from 'lucide-react';
import type { HudSnapshot, LootDropPopup } from '../../game/GameEngine';
import { makeGearPieceItemId } from '../../game/inventory';
import type { CharacterClass } from '../../game/mapData';
import { getMonsterPortraitDataUrl, onMonsterPortraitReady } from '../../game/monsterGlbModels';
import {
  ARMOR_SET_DEFS,
  formatSpecialOptionTh,
  MAX_PLAYER_LEVEL,
  MONSTER_TIER_STATS,
  type MonsterKind,
  SPECIAL_OPTION_RARITY_META,
} from '../../game/progression';
import { ASSASSIN_CLASS_LOGO_URL, ELF_CLASS_LOGO_URL, KNIGHT_CLASS_LOGO_URL, MAGE_CLASS_LOGO_URL, resolveAssetUrl } from '../../config/assetManifest';
import { BagItemIcon } from './BagItemIcon';
import { KnightCrestIcon, OrnateModalFrame } from './OrnateModalFrame';

export const DamagePopupsLayer: React.FC<{ popups: HudSnapshot['damagePopups'] }> = React.memo(
  ({ popups }) => (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {popups.map((p) => (
        <span
          key={p.id}
          className={`dmg-popup font-display absolute font-extrabold tabular-nums drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)] ${
            p.isPlayerHurt
              ? 'text-sm text-rose-400 sm:text-base'
              : p.isCrit
                ? 'text-base text-amber-300 sm:text-xl'
                : 'text-xs text-amber-50 sm:text-sm'
          }`}
          style={{ left: `${p.xPct}%`, top: `${p.yPct}%` }}
        >
          {p.isCrit && !p.isPlayerHurt ? `CRIT -${p.amount}!` : `-${p.amount}`}
        </span>
      ))}
    </div>
  ),
);

interface PlayerStatusFrameProps {
  playerName?: string;
  characterClass?: CharacterClass;
  playerLevel: number;
  playerHp: number;
  playerMaxHp: number;
  playerExp: number;
  playerExpToNext: number;
  playerAtk: number;
  playerDef: number;
  monstersSlain: number;
  bossesSlain?: number;
  manaHits?: number;
  highestDamage: number;
  isDivine: boolean;
  isGmAccount?: boolean;
}

export const PlayerStatusFrame: React.FC<PlayerStatusFrameProps> = React.memo(({
  playerName,
  characterClass = 'knight',
  playerLevel,
  playerHp,
  playerMaxHp,
  playerExp,
  playerExpToNext,
  playerAtk: _playerAtk,
  playerDef: _playerDef,
  monstersSlain: _monstersSlain,
  bossesSlain: _bossesSlain = 0,
  highestDamage: _highestDamage,
  isDivine,
  isGmAccount = false,
}) => {
  const hpPct = Math.max(0, Math.min(100, (playerHp / Math.max(1, playerMaxHp)) * 100));
  const isMaxLevel = playerLevel >= MAX_PLAYER_LEVEL;
  const expPct = isMaxLevel
    ? 100
    : Math.max(0, Math.min(100, (playerExp / Math.max(1, playerExpToNext)) * 100));
  const isCriticalHp = hpPct <= 28;
  const [trailHpPct, setTrailHpPct] = useState(hpPct);

  useEffect(() => {
    const t = window.setTimeout(() => setTrailHpPct(hpPct), 240);
    return () => window.clearTimeout(t);
  }, [hpPct]);

  return (
    <div
      className={`pointer-events-none relative shrink-0 select-none ${
        isGmAccount
          ? 'drop-shadow-[0_0_16px_rgba(239,68,68,0.85)]'
          : isMaxLevel
            ? 'drop-shadow-[0_0_16px_rgba(251,191,36,0.72)]'
            : isDivine
              ? characterClass === 'assassin'
                ? 'drop-shadow-[0_0_12px_rgba(244,63,94,0.55)]'
                : 'drop-shadow-[0_0_12px_rgba(56,189,248,0.45)]'
              : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.75)]'
      } portrait:w-[clamp(146px,44vw,248px)] landscape:w-[clamp(162px,22vw,348px)]`}
    >
      <div className="relative aspect-[1280/416] w-full">
        <img
          src={resolveAssetUrl('/ui/player-frame.webp')}
          alt=""
          draggable={false}
          className="pointer-events-none block h-full w-full select-none object-contain"
        />

        {/* Official Class Emblem expanded to fit circular medallion + clean Level numeral inside */}
        <div className="pointer-events-none absolute left-[20.3%] top-[49.3%] flex aspect-square h-[30.8%] -translate-x-1/2 -translate-y-1/2 items-center justify-center overflow-hidden rounded-full">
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
            className="pointer-events-none h-full w-full scale-[1.16] select-none object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-black/85 via-black/45 to-transparent"
          />
          <span
            className={`font-display pointer-events-none absolute inset-x-0 bottom-[6%] text-center text-[clamp(9.5px,1.2vw,14.5px)] font-black leading-none tracking-tight tabular-nums ${
              isGmAccount
                ? 'text-rose-100 [text-shadow:0_1.5px_1.5px_#000,0_-1px_1px_rgba(0,0,0,0.9),1px_0_1px_rgba(0,0,0,0.9),-1px_0_1px_rgba(0,0,0,0.9),0_0_8px_rgba(239,68,68,0.85)]'
                : isMaxLevel
                  ? 'text-amber-200 [text-shadow:0_1.5px_1.5px_#000,0_-1px_1px_rgba(0,0,0,0.9),1px_0_1px_rgba(0,0,0,0.9),-1px_0_1px_rgba(0,0,0,0.9),0_0_8px_rgba(251,191,36,0.9)]'
                  : isDivine
                    ? 'text-sky-100 [text-shadow:0_1.5px_1.5px_#000,0_-1px_1px_rgba(0,0,0,0.9),1px_0_1px_rgba(0,0,0,0.9),-1px_0_1px_rgba(0,0,0,0.9),0_0_7px_rgba(56,189,248,0.75)]'
                    : 'text-[#fff4cc] [text-shadow:0_1.5px_1.5px_#000,0_-1px_1px_rgba(0,0,0,0.9),1px_0_1px_rgba(0,0,0,0.9),-1px_0_1px_rgba(0,0,0,0.9),0_0_6px_rgba(245,158,11,0.65)]'
            }`}
          >
            {playerLevel}
          </span>
        </div>

        {/* Nameplate Banner (GM Crimson or Royal Lv.50 Golden Crest) */}
        <div
          className={`pointer-events-none absolute left-[35.0%] top-[29.6%] flex h-[10.8%] w-[34.5%] items-center justify-center rounded-sm px-1.5 ${
            isGmAccount
              ? 'bg-gradient-to-r from-red-950/95 via-red-700/95 to-red-950/95 ring-1 ring-red-400/95 shadow-[0_0_10px_rgba(239,68,68,0.85)]'
              : isMaxLevel
                ? 'bg-gradient-to-r from-amber-700/85 via-amber-400/90 to-amber-700/85 ring-1 ring-amber-200/90 shadow-[0_0_8px_rgba(251,191,36,0.75)]'
                : ''
          }`}
        >
          <span
            className={`font-display truncate text-[clamp(7.5px,0.92vw,12px)] font-black tracking-wide ${
              isGmAccount
                ? 'text-red-200 drop-shadow-[0_1px_4px_rgba(127,29,29,1)]'
                : isMaxLevel
                  ? 'text-amber-950 drop-shadow-[0_1px_0_rgba(255,248,200,0.85)]'
                  : isDivine
                    ? 'text-sky-900 drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]'
                    : 'text-stone-900 drop-shadow-[0_1px_0_rgba(255,255,255,0.65)]'
            }`}
          >
            {isGmAccount
              ? `[GM] ${playerName || 'GM'}`
              : isMaxLevel
                ? `👑 ${playerName || 'SOVEREIGN'}`
                : playerName || (isDivine ? (characterClass === 'assassin' ? 'SHADOW WOLF' : 'SERAPH') : characterClass === 'assassin' ? 'ASSASSIN' : 'KNIGHT')}
          </span>
        </div>

        {/* HP Bar Track (beside Ruby Heart) */}
        <div className="pointer-events-none absolute left-[41.6%] top-[50.8%] h-[8.5%] w-[41.8%] overflow-hidden rounded-full">
          <div
            className="absolute inset-y-0 left-0 w-full origin-left bg-amber-300/80 transition-transform duration-500 ease-out"
            style={{ transform: `scaleX(${trailHpPct / 100})` }}
          />
          <div
            className="relative h-full w-full origin-left transition-transform duration-150 ease-out"
            style={{
              transform: `scaleX(${hpPct / 100})`,
              background: isCriticalHp
                ? 'linear-gradient(180deg, #fb7185 0%, #dc2626 55%, #7f1d1d 100%)'
                : isDivine
                  ? characterClass === 'assassin'
                    ? 'linear-gradient(180deg, #fb7185 0%, #be123c 55%, #450a0a 100%)'
                    : 'linear-gradient(180deg, #7dd3fc 0%, #0284c7 55%, #0c4a6e 100%)'
                  : 'linear-gradient(180deg, #f87171 0%, #dc2626 52%, #7f1d1d 100%)',
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[clamp(6.5px,0.78vw,10px)] font-extrabold leading-none text-white tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
            {playerHp}/{playerMaxHp}
          </span>
        </div>

        {/* EXP Bar Track (Golden-Amber) */}
        <div className="pointer-events-none absolute left-[34.2%] top-[71.3%] h-[7.2%] w-[38.6%] overflow-hidden rounded-full">
          <div
            className="relative h-full w-full origin-left transition-transform duration-200 ease-out"
            style={{
              transform: `scaleX(${expPct / 100})`,
              background: 'linear-gradient(180deg, #fef08a 0%, #f59e0b 48%, #b45309 100%)',
              boxShadow: '0 0 6px rgba(245, 158, 11, 0.55)',
            }}
          />
          <span className="absolute inset-0 flex items-center justify-center text-[clamp(5.5px,0.68vw,8.5px)] font-extrabold leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
            {isMaxLevel ? '100%' : `${expPct.toFixed(1)}%`}
          </span>
        </div>
      </div>

    </div>
  );
});

interface BossStatusFrameProps {
  lockedTarget: HudSnapshot['lockedTarget'];
}

export const LevelUpBanner: React.FC<{
  visible: boolean;
  playerLevel: number;
  playerAtk: number;
  playerDef: number;
  playerMaxHp: number;
  availableStatPoints?: number;
  onOpenStats?: () => void;
}> = React.memo(({ visible, playerLevel, playerAtk, playerDef, playerMaxHp, availableStatPoints = 0, onOpenStats }) => {
  if (!visible) return null;
  return (
    <div className="pointer-events-none fixed left-1/2 top-[clamp(62px,11dvh,96px)] z-30 -translate-x-1/2">
      <OrnateModalFrame
        title={`LEVEL UP · Lv.${playerLevel}`}
        className="pointer-events-auto w-[min(84vw,324px)]"
        bodyClassName="py-1.5 text-center"
      >
        <div className="flex flex-col items-center gap-1">
          <span className="font-display text-[11px] font-bold tracking-wide text-amber-200 tabular-nums">
            ATK {playerAtk} · DEF {playerDef} · HP {playerMaxHp}
          </span>
          {availableStatPoints > 0 && (
            <button
              type="button"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={onOpenStats}
              className="knight-ornate-btn inline-flex items-center gap-1.5 rounded-lg border border-amber-300/80 bg-amber-950/90 px-2.5 py-1 text-[10.5px] font-extrabold text-amber-100 shadow-[0_0_12px_rgba(251,191,36,0.45)] transition-transform hover:scale-105 hover:brightness-110"
            >
              <Sparkles className="h-3 w-3 shrink-0 text-amber-300" aria-hidden="true" />
              <span>มีแต้มสเตตัส +{availableStatPoints} แต้ม · กดเพื่ออัพ</span>
            </button>
          )}
        </div>
      </OrnateModalFrame>
    </div>
  );
});

export const MonsterPortrait3DIcon: React.FC<{
  kind: MonsterKind;
  name: string;
  isBoss?: boolean;
  className?: string;
}> = React.memo(({ kind, name, isBoss = false, className = '' }) => {
  const [src, setSrc] = useState<string | null>(() => getMonsterPortraitDataUrl(kind));

  useEffect(() => {
    setSrc(getMonsterPortraitDataUrl(kind));
    return onMonsterPortraitReady(kind, (url) => {
      setSrc(url);
    });
  }, [kind]);

  const accentHex = MONSTER_TIER_STATS[kind]?.accentHex ?? 0xf59e0b;
  const accentCss = `#${accentHex.toString(16).padStart(6, '0')}`;

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-full border-2 bg-stone-950 shadow-md ${
        isBoss ? 'border-amber-300' : 'border-amber-300/80'
      } ${className}`}
      style={{
        backgroundImage: `radial-gradient(circle at 50% 42%, ${accentCss}38 0%, rgba(12,10,9,0.96) 72%)`,
      }}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          draggable={false}
          className="h-full w-full select-none object-contain p-0.5"
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-amber-200/70">
          <Skull className="h-4 w-4" aria-hidden="true" />
        </div>
      )}
    </div>
  );
});

export const BossStatusFrame: React.FC<BossStatusFrameProps> = React.memo(({
  lockedTarget,
}) => {
  const showTarget = lockedTarget.active && lockedTarget.hp > 0;
  const targetHpPct = showTarget
    ? Math.max(0, Math.min(100, (lockedTarget.hp / Math.max(1, lockedTarget.maxHp)) * 100))
    : 0;

  if (!showTarget) {
    return (
      <div className="hidden landscape:order-2 landscape:block landscape:flex-1" />
    );
  }

  const barGradient = lockedTarget.isBoss
    ? 'linear-gradient(180deg, #fbbf24 0%, #dc2626 48%, #7f1d1d 100%)'
    : lockedTarget.level >= 33
      ? 'linear-gradient(180deg, #c084fc 0%, #7e22ce 52%, #3b0764 100%)'
      : lockedTarget.level >= 20
        ? 'linear-gradient(180deg, #fb7185 0%, #be123c 52%, #4c0519 100%)'
        : 'linear-gradient(180deg, #f87171 0%, #dc2626 48%, #7f1d1d 100%)';

  const labelPrefix = lockedTarget.isBoss ? `BOSS ${lockedTarget.name}` : lockedTarget.name;

  return (
    <div className="flex min-w-0 flex-col items-center justify-center gap-1 portrait:order-3 portrait:basis-full portrait:pt-0.5 landscape:order-2 landscape:flex-1 landscape:items-center landscape:px-1">
      {showTarget && (
        <div
          className={`pointer-events-none relative flex max-w-full items-center gap-1.5 select-none ${
            lockedTarget.isBoss
              ? 'drop-shadow-[0_0_14px_rgba(245,158,11,0.5)]'
              : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.78)]'
          }`}
        >
          <MonsterPortrait3DIcon
            kind={lockedTarget.kind}
            name={lockedTarget.name}
            isBoss={lockedTarget.isBoss}
            className="h-7 w-7 min-[400px]:h-8 min-[400px]:w-8 landscape:h-[clamp(28px,5.5dvh,44px)] landscape:w-[clamp(28px,5.5dvh,44px)]"
          />

          <div className="relative portrait:w-[clamp(148px,46vw,210px)] landscape:w-[clamp(124px,17.5vw,260px)]">
            <div className="relative aspect-[670/197] w-full">
              <img
                src={resolveAssetUrl('/ui/boss-frame.webp')}
                alt=""
                draggable={false}
                className="pointer-events-none block h-full w-full select-none object-contain"
              />

              {/* Target HP Fill */}
              <div className="pointer-events-none absolute left-[25.5%] top-[24.8%] h-[35%] w-[64.5%] overflow-hidden rounded-r-md">
                <div
                  className="h-full w-full origin-left transition-transform duration-150 ease-out"
                  style={{
                    transform: `scaleX(${targetHpPct / 100})`,
                    background: barGradient,
                  }}
                />
                <span className="absolute inset-0 flex items-center justify-center text-[clamp(8px,1vw,11px)] font-extrabold leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                  {`${lockedTarget.hp}/${lockedTarget.maxHp}`}
                </span>
              </div>

              {/* Target Parchment Scroll Label */}
              <div className="pointer-events-none absolute left-[25.5%] top-[64%] flex h-[23%] w-[44.5%] items-center justify-center px-1">
                <span className="font-display truncate text-[clamp(7.5px,0.95vw,11px)] font-extrabold tracking-tight text-stone-900 tabular-nums">
                  {`${labelPrefix} Lv.${lockedTarget.level} · ${lockedTarget.distanceM.toFixed(1)}m`}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

export const LootDropBanner: React.FC<{
  popup: LootDropPopup | null;
  characterClass?: CharacterClass;
}> = React.memo(({ popup, characterClass = 'knight' }) => {
  if (!popup) return null;
  const setDef = ARMOR_SET_DEFS[popup.setTier];
  const borderClass =
    popup.setTier === 'lv50'
      ? 'border-rose-400/90 shadow-[0_10px_28px_rgba(244,63,94,0.48)]'
      : popup.setTier === 'lv40'
        ? 'border-amber-300/90 shadow-[0_10px_28px_rgba(251,191,36,0.48)]'
        : popup.setTier === 'lv30'
          ? 'border-purple-300/85 shadow-[0_10px_28px_rgba(192,132,252,0.42)]'
          : popup.setTier === 'lv20'
            ? 'border-sky-300/85 shadow-[0_10px_28px_rgba(56,189,248,0.42)]'
            : popup.setTier === 'lv10'
              ? 'border-emerald-300/80 shadow-[0_8px_24px_rgba(134,239,172,0.35)]'
              : 'border-slate-300/75 shadow-[0_8px_22px_rgba(0,0,0,0.7)]';

  const isHighTierChest =
    popup.setTier === 'lv30' || popup.setTier === 'lv40' || popup.setTier === 'lv50';

  return (
    <div className="pointer-events-none fixed left-1/2 top-[clamp(66px,12dvh,106px)] z-20 -translate-x-1/2">
      <div
        className={`flex items-center gap-2.5 rounded-xl border bg-stone-950/92 px-3 py-1.5 text-amber-50 ${borderClass}`}
      >
        <img
          src={resolveAssetUrl(
            isHighTierChest ? '/ui/drops/chest-open.webp' : '/ui/drops/chest-closed.webp',
          )}
          alt=""
          draggable={false}
          className="h-9 w-9 shrink-0 object-contain drop-shadow-[0_2px_6px_rgba(251,191,36,0.5)]"
        />
        <div className="h-9 w-9 shrink-0 rounded border border-amber-400/40 bg-stone-900 p-0.5">
          <BagItemIcon
            itemId={makeGearPieceItemId(popup.setTier, popup.pieceSlot ?? 'armor')}
            equippedSet={popup.setTier}
            characterClass={characterClass}
          />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-amber-200 sm:text-xs">
            <Sparkles className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
            <span className="whitespace-nowrap">ได้รับแรร์ไอเทม: {popup.nameTh}</span>
            {popup.upgradePlus !== undefined && popup.upgradePlus > 0 && (
              <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black leading-none text-stone-950">
                +{popup.upgradePlus}
              </span>
            )}
          </div>
          <div className="text-[10px] font-semibold text-amber-100/80">
            เลเวลกำหนด Lv.{popup.requiredLevel}+ · เปิดกระเป๋า (B) เพื่อสวมใส่ ({setDef.shortName})
          </div>
          {popup.specialOptions && popup.specialOptions.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">
              {popup.specialOptions.map((opt, idx) => {
                const meta = SPECIAL_OPTION_RARITY_META[opt.rarity];
                return (
                  <span
                    key={`${opt.stat}_${idx}`}
                    className="rounded border px-1.5 py-0.5 text-[9.5px] font-extrabold leading-none"
                    style={{
                      color: meta.colorHex,
                      borderColor: `${meta.colorHex}70`,
                      backgroundColor: 'rgba(15, 10, 24, 0.9)',
                    }}
                  >
                    ✦ {formatSpecialOptionTh(opt)}
                  </span>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
});

export const EntryFullscreenModal: React.FC<{
  isDivine: boolean;
  onEnterLandscapeFullscreen: () => void;
  onDismiss: () => void;
}> = React.memo(({ isDivine, onEnterLandscapeFullscreen, onDismiss }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="entry-heading"
    className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <OrnateModalFrame
      title="AETHERKNIGHT"
      headingId="entry-heading"
      onClose={onDismiss}
      className="w-[min(92vw,440px)]"
      bodyClassName="text-center"
    >
      <div className="mx-auto mb-1.5 flex h-10 w-10 items-center justify-center">
        <KnightCrestIcon className="h-10 w-8 drop-shadow" divine={isDivine} />
      </div>
      <p className="text-xs font-semibold text-amber-100/90 sm:text-sm">
        แตะเพื่อเข้าสู่โหมดเต็มจอแนวนอนและเริ่มการผจญภัย
      </p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={onEnterLandscapeFullscreen}
          className="knight-btn knight-ornate-btn knight-ornate-btn-active inline-flex min-h-[42px] min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 py-2 text-xs font-extrabold text-amber-100 sm:text-sm"
        >
          <Maximize2 className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>เข้าเล่นเต็มจอแนวนอน</span>
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="knight-btn knight-ornate-btn inline-flex min-h-[40px] min-w-fit items-center justify-center whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold text-amber-200"
        >
          เล่นต่อเลย
        </button>
      </div>
    </OrnateModalFrame>
  </div>
));

export const RespawnModal: React.FC<{
  canRespawn: boolean;
  isDivine: boolean;
  onRespawn: () => void;
}> = React.memo(({ canRespawn, isDivine, onRespawn }) => (
  <div
    role="dialog"
    aria-modal="true"
    aria-labelledby="respawn-heading"
    className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-black/55 p-3"
    onPointerDown={(e) => e.stopPropagation()}
  >
    <div
      className={`transition-all duration-300 ${
        canRespawn ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      <OrnateModalFrame
        title="FALLEN · สิ้นพลัง"
        headingId="respawn-heading"
        className="w-[min(92vw,420px)]"
        bodyClassName="text-center"
      >
        <div className="mx-auto mb-1.5 flex h-10 w-10 items-center justify-center">
          <KnightCrestIcon className="h-10 w-8 drop-shadow" divine={isDivine} />
        </div>
        <p className="text-xs font-semibold text-amber-100/90 sm:text-sm">
          อัศวินล้มลงในสมรภูมิ — กลับไปฟื้นคืนพลังที่หมู่บ้านสเตมิน่า
        </p>
        <button
          type="button"
          onClick={onRespawn}
          className="knight-btn knight-ornate-btn knight-ornate-btn-active mt-3 inline-flex min-h-[44px] min-w-fit items-center justify-center gap-2 whitespace-nowrap rounded-lg px-6 py-2 text-sm font-extrabold text-amber-100"
        >
          <RotateCcw className="h-4 w-4 text-amber-300" aria-hidden="true" />
          <span>กลับไปเกิดใหม่ที่หมู่บ้าน</span>
        </button>
      </OrnateModalFrame>
    </div>
  </div>
));
