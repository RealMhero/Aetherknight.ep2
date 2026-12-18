import React, { useEffect, useState } from 'react';
import { ArrowLeftRight, Ban, Crown, Flag, ShieldAlert, Swords, Timer, UserPlus, Users, X } from 'lucide-react';
import {
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CLASS_LOGO_URL,
  resolveAssetUrl,
} from '../../config/assetManifest';
import type { GuildState, PvpState, RemotePlayerSummary } from '../../shared/multiplayer';
import { formatCountdown } from './OrnateModalFrame';

export interface TargetPlayerStatusProps {
  target: RemotePlayerSummary | null;
  guild: GuildState | null;
  pvp: PvpState;
  onClearTarget: () => void;
  onInviteParty: (targetId: string, targetName: string) => void;
  onChallengePvp: (targetId: string, targetName: string) => void;
  onAddFriend: (player: RemotePlayerSummary) => void;
  onInviteGuild: (targetId: string, targetName: string) => void;
  onRequestTrade?: (targetId: string, targetName: string) => void;
  onForfeitPvp: () => void;
}

export const TargetPlayerStatus: React.FC<TargetPlayerStatusProps> = React.memo(
  ({
    target,
    guild,
    pvp,
    onClearTarget,
    onInviteParty,
    onChallengePvp,
    onAddFriend,
    onInviteGuild,
    onRequestTrade,
    onForfeitPvp,
  }) => {
    const [menuPos, setMenuPos] = useState<{ x: number; y: number } | null>(null);

    useEffect(() => {
      if (!target) {
        setMenuPos(null);
      }
    }, [target]);

    useEffect(() => {
      if (!menuPos) return;
      const closeMenu = () => setMenuPos(null);
      const onKey = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          setMenuPos(null);
        }
      };
      window.addEventListener('pointerdown', closeMenu);
      window.addEventListener('keydown', onKey);
      return () => {
        window.removeEventListener('pointerdown', closeMenu);
        window.removeEventListener('keydown', onKey);
      };
    }, [menuPos]);

    if (!target) {
      return null;
    }

    const isPvpOpponent = pvp.active && pvp.opponentId === target.id;
    const hpPct = Math.max(0, Math.min(100, (target.hp / Math.max(1, target.maxHp)) * 100));
    const classLogoUrl =
      target.characterClass === 'assassin'
        ? ASSASSIN_CLASS_LOGO_URL
        : target.characterClass === 'mage'
          ? MAGE_CLASS_LOGO_URL
          : target.characterClass === 'elf'
            ? ELF_CLASS_LOGO_URL
            : KNIGHT_CLASS_LOGO_URL;

    const isGuildLeader = guild?.role === 'leader' || guild?.role === 'vice_leader';

    const handleBarClick = (e: React.MouseEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.stopPropagation();
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1024;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 768;
      const menuW = 196;
      const menuH = isGuildLeader ? 190 : 150;
      const x = Math.min(Math.max(12, e.clientX - 40), Math.max(12, vw - menuW - 12));
      const y = Math.min(Math.max(12, e.clientY + 12), Math.max(12, vh - menuH - 12));
      setMenuPos((prev) => (prev ? null : { x, y }));
    };

    const barGradient = isPvpOpponent
      ? 'linear-gradient(180deg, #fb7185 0%, #dc2626 52%, #7f1d1d 100%)'
      : 'linear-gradient(180deg, #38bdf8 0%, #0284c7 52%, #0c4a6e 100%)';

    return (
      <>
        <div
          className="pointer-events-auto flex min-w-0 flex-col items-center justify-center gap-1 portrait:order-3 portrait:basis-full portrait:pt-0.5 landscape:order-2 landscape:flex-1 landscape:items-center landscape:px-1"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="relative flex max-w-full items-center gap-1.5 select-none">
            {/* Clickable Target Player Frame matching BossStatusFrame */}
            <button
              type="button"
              onClick={handleBarClick}
              onPointerDown={(e) => e.stopPropagation()}
              title="คลิกที่แถบเลือดเพื่อเปิดเมนูคำสั่ง (ปาร์ตี้ / PVP / เพื่อน / กิลด์)"
              aria-label={`เป้าหมายผู้เล่น ${target.name} เลเวล ${target.level}`}
              className={`group relative flex max-w-full items-center gap-1.5 text-left transition-transform hover:brightness-110 active:scale-[0.98] ${
                isPvpOpponent
                  ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.68)]'
                  : 'drop-shadow-[0_6px_14px_rgba(0,0,0,0.8)]'
              }`}
            >
              {/* Class Emblem Portrait matching MonsterPortrait3DIcon slot */}
              <div
                className={`relative flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-stone-950 p-1 shadow-md min-[400px]:h-8 min-[400px]:w-8 landscape:h-[clamp(28px,5.5dvh,44px)] landscape:w-[clamp(28px,5.5dvh,44px)] ${
                  isPvpOpponent ? 'border-rose-400' : 'border-sky-300/90'
                }`}
              >
                <img
                  src={classLogoUrl}
                  alt={target.characterClass}
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full select-none object-contain"
                />
              </div>

              {/* Boss-style Ornate HP Frame */}
              <div className="relative portrait:w-[clamp(158px,48vw,226px)] landscape:w-[clamp(142px,19.5vw,278px)]">
                <div className="relative aspect-[670/197] w-full">
                  <img
                    src={resolveAssetUrl('/ui/boss-frame.webp')}
                    alt=""
                    draggable={false}
                    className="pointer-events-none block h-full w-full select-none object-contain"
                  />

                  {/* HP Fill */}
                  <div className="pointer-events-none absolute left-[25.5%] top-[24.8%] h-[35%] w-[64.5%] overflow-hidden rounded-r-md">
                    <div
                      className="h-full w-full origin-left transition-transform duration-150 ease-out"
                      style={{
                        transform: `scaleX(${hpPct / 100})`,
                        background: barGradient,
                      }}
                    />
                    <span className="absolute inset-0 flex items-center justify-center text-[clamp(8px,1vw,11px)] font-extrabold leading-none text-amber-50 tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,1)]">
                      {`${Math.round(target.hp)}/${Math.round(target.maxHp)}`}
                    </span>
                  </div>

                  {/* Parchment Name & Level Label */}
                  <div className="pointer-events-none absolute left-[25.5%] top-[64%] flex h-[23%] w-[48%] items-center justify-center px-1">
                    <span className="font-display truncate text-[clamp(7.5px,0.95vw,11px)] font-extrabold tracking-tight text-stone-900 tabular-nums">
                      {`${target.guildName ? `[${target.guildName}] ` : ''}${target.name} Lv.${target.level}`}
                    </span>
                  </div>
                </div>
              </div>
            </button>

            {/* Cancel Target Button (Hidden/Disabled during active PVP) */}
            {!isPvpOpponent && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onClearTarget();
                }}
                onPointerDown={(e) => e.stopPropagation()}
                title="ยกเลิกเป้าหมาย"
                aria-label="ยกเลิกเป้าหมาย"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-amber-400/55 bg-stone-950/90 text-amber-200/85 shadow hover:bg-stone-900 hover:text-amber-100"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* 3-Second Prep Countdown OR 3-Minute PVP Countdown + Strict Heal-Lock Status */}
          {isPvpOpponent ? (
            <div className="flex flex-wrap items-center justify-center gap-1.5 rounded-full border border-rose-400/75 bg-stone-950/92 px-3 py-0.5 text-[10px] font-extrabold text-rose-100 shadow-[0_6px_18px_rgba(225,29,72,0.45)] sm:text-[11px]">
              {(pvp.prepRemainingSec ?? 0) > 0 ? (
                <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums animate-pulse">
                  <Timer className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>เตรียมตัวประลองใน {pvp.prepRemainingSec} วิ</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-amber-300 tabular-nums">
                  <Timer className="h-3.5 w-3.5 text-rose-400 animate-pulse" aria-hidden="true" />
                  <span>PVP {formatCountdown(pvp.remainingSec)}</span>
                </span>
              )}
              <span className="text-rose-400/70">·</span>
              <span className="inline-flex items-center gap-1 text-rose-200">
                <Ban className="h-3 w-3 text-rose-400" aria-hidden="true" />
                <span>ห้ามฟื้นฟูเลือด</span>
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onForfeitPvp();
                }}
                className="ml-1 inline-flex items-center gap-1 rounded-full border border-rose-400/60 bg-rose-950/85 px-2 py-[1px] text-[9.5px] font-bold text-rose-100 hover:bg-rose-800/80"
              >
                <Flag className="h-2.5 w-2.5" aria-hidden="true" />
                <span>ยอมแพ้</span>
              </button>
            </div>
          ) : (
            <div className="pointer-events-none rounded-full border border-sky-400/35 bg-stone-950/80 px-2.5 py-[1px] text-[9px] font-bold text-sky-200/90 shadow">
              คลิกแถบเลือดเพื่อเปิดเมนูคำสั่ง (ปาตี้ / PVP / เพื่อน)
            </div>
          )}
        </div>

        {/* Context Menu near clicked HP bar position */}
        {menuPos && (
          <div
            role="menu"
            aria-label={`คำสั่งสำหรับ ${target.name}`}
            onPointerDown={(e) => e.stopPropagation()}
            style={{ left: menuPos.x, top: menuPos.y }}
            className="pointer-events-auto fixed z-[75] w-48 overflow-hidden rounded-xl border-2 border-amber-400/75 bg-stone-950/97 p-1.5 text-xs text-amber-100 shadow-[0_14px_34px_rgba(0,0,0,0.92)] backdrop-blur-md"
          >
            <div className="mb-1 flex items-center justify-between gap-1 border-b border-amber-500/30 px-2 py-1">
              <span className="font-display truncate text-[11px] font-black text-amber-300">
                {target.name} (Lv.{target.level})
              </span>
              <button
                type="button"
                onClick={() => setMenuPos(null)}
                aria-label="ปิดเมนู"
                className="rounded p-0.5 text-amber-200/70 hover:bg-amber-400/15 hover:text-amber-100"
              >
                <X className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-col gap-1">
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuPos(null);
                  onInviteParty(target.id, target.name);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-bold text-sky-200 transition-colors hover:bg-sky-500/20"
              >
                <Users className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                <span>ปาตี้ (เชิญเข้าปาร์ตี้)</span>
              </button>

              <button
                type="button"
                role="menuitem"
                disabled={pvp.active}
                onClick={() => {
                  setMenuPos(null);
                  onChallengePvp(target.id, target.name);
                }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-bold transition-colors ${
                  pvp.active
                    ? 'cursor-not-allowed text-stone-500'
                    : 'text-rose-200 hover:bg-rose-500/25'
                }`}
              >
                <Swords className="h-3.5 w-3.5 shrink-0 text-rose-400" aria-hidden="true" />
                <span>ท้าสู้ PVP</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuPos(null);
                  onAddFriend(target);
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-bold text-emerald-200 transition-colors hover:bg-emerald-500/20"
              >
                <UserPlus className="h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />
                <span>เพิ่มเพื่อน</span>
              </button>

              {onRequestTrade && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={pvp.active}
                  onClick={() => {
                    setMenuPos(null);
                    onRequestTrade(target.id, target.name);
                  }}
                  className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-bold transition-colors ${
                    pvp.active
                      ? 'cursor-not-allowed text-stone-500'
                      : 'text-amber-200 hover:bg-amber-500/20'
                  }`}
                >
                  <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>เทรดไอเทม (แลกเปลี่ยน)</span>
                </button>
              )}

              {isGuildLeader && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuPos(null);
                    onInviteGuild(target.id, target.name);
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[11.5px] font-bold text-amber-200 transition-colors hover:bg-amber-500/20"
                >
                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-300" aria-hidden="true" />
                  <span>เชิญเข้ากิล</span>
                </button>
              )}
            </div>

            {pvp.active && (
              <div className="mt-1 flex items-center gap-1 rounded bg-rose-950/75 px-2 py-1 text-[9.5px] font-bold text-rose-200">
                <ShieldAlert className="h-3 w-3 shrink-0 text-rose-300" aria-hidden="true" />
                <span>กำลังอยู่ในสถานะ PVP</span>
              </div>
            )}
          </div>
        )}
      </>
    );
  },
);
