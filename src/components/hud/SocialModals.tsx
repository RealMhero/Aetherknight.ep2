import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowUpCircle,
  Castle,
  Crown,
  Lock,
  LogOut,
  MessageCircle,
  Minimize2,
  Send,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  GUILD_STATUS_UNLOCK_LEVEL,
  MAX_GUILD_LEVEL,
  MAX_GUILD_MEMBERS,
  clampGuildLevel,
  getGuildLevelBonuses,
  getGuildUpgradeCost,
} from '../../shared/guildConfig';
import type {
  DirectChatMessage,
  FriendEntry,
  GuildRole,
  GuildState,
  RemotePlayerSummary,
} from '../../shared/multiplayer';
import { OrnateModalFrame } from './OrnateModalFrame';

function classLabelTh(cls?: string): string {
  if (cls === 'mage') return 'Mage';
  if (cls === 'elf') return 'Elf';
  if (cls === 'assassin') return 'Assassin';
  return 'Knight';
}

function formatTimeHm(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function guildRoleLabel(role: GuildRole | undefined): string {
  if (role === 'leader') return 'หัวหน้ากิล';
  if (role === 'vice_leader') return 'รองหัวหน้ากิล';
  return 'สมาชิก';
}

export interface GuildInfoModalProps {
  guild: GuildState | null;
  selfName?: string;
  playerGold: number;
  onlinePlayers: RemotePlayerSummary[];
  onClose: () => void;
  onLeaveGuild: () => void;
  onDisbandGuild: () => void;
  onKickMember?: (targetId: string, targetName?: string) => void;
  onSetMemberRole?: (targetId: string, targetName: string | undefined, role: 'vice_leader' | 'member') => void;
  onLevelUpGuild?: () => void;
  onSelectPlayer: (playerId: string, playerName: string) => void;
}

export const GuildInfoModal: React.FC<GuildInfoModalProps> = React.memo(
  ({
    guild,
    playerGold,
    onlinePlayers,
    onClose,
    onLeaveGuild,
    onDisbandGuild,
    onKickMember,
    onSetMemberRole,
    onLevelUpGuild,
    onSelectPlayer,
  }) => {
    const [confirmKickId, setConfirmKickId] = useState<string | null>(null);
    const [confirmDisband, setConfirmDisband] = useState(false);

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

    const guildLv = guild ? clampGuildLevel(guild.level) : 1;
    const guildPoints = guild ? Math.max(0, Math.floor(guild.points ?? 0)) : 0;
    const upgradeCost = guild ? getGuildUpgradeCost(guildLv) : 0;
    const isMaxLv = guildLv >= MAX_GUILD_LEVEL;
    const canManageUpgrade = guild?.role === 'leader' || guild?.role === 'vice_leader';
    const isLeader = guild?.role === 'leader';
    const canUpgradeNow = Boolean(canManageUpgrade && !isMaxLv && guildPoints >= upgradeCost);
    const progressPct = isMaxLv
      ? 100
      : upgradeCost > 0
        ? Math.min(100, Math.round((guildPoints / upgradeCost) * 100))
        : 0;
    const bonuses = getGuildLevelBonuses(guild ? guildLv : 0);
    const nextBonuses = !isMaxLv && guild ? getGuildLevelBonuses(guildLv + 1) : null;

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guild-info-heading"
      >
        <div className="w-[min(95vw,560px)]" onPointerDown={(e) => e.stopPropagation()}>
          <OrnateModalFrame
            title={guild ? `กิลด์ · ${guild.name} (Lv.${guildLv})` : 'ข้อมูลกิลด์'}
            headingId="guild-info-heading"
            onClose={onClose}
            bodyClassName="max-h-[78dvh] overflow-y-auto"
          >
            {!guild ? (
              <div className="space-y-3 p-2 text-xs text-amber-100">
                <div className="rounded-xl border border-amber-500/35 bg-stone-950/85 p-3.5 text-center space-y-2">
                  <Castle className="mx-auto h-9 w-9 text-amber-300" aria-hidden="true" />
                  <h3 className="font-display text-sm font-black text-amber-200">
                    คุณยังไม่มีกิลด์ในขณะนี้
                  </h3>
                  <p className="text-[11.5px] leading-relaxed text-amber-100/80">
                    การสร้างกิลด์ทำได้เฉพาะที่{' '}
                    <strong className="text-amber-300">NPC หัวหน้าหมู่บ้าน</strong> ในหมู่บ้านสเตมิน่าเท่านั้น
                    (ค่าก่อตั้ง <strong className="text-amber-200">100,000 G</strong> · เงินปัจจุบัน{' '}
                    <span className="tabular-nums text-emerald-300">{playerGold.toLocaleString()} G</span>)
                  </p>
                  <p className="text-[11px] text-amber-200/70">
                    รองรับสมาชิกสูงสุด {MAX_GUILD_MEMBERS} คน ช่วยกันฆ่ามอนสเตอร์สะสมแต้มอัพเลเวลกิลด์ Lv.1–{MAX_GUILD_LEVEL}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5 p-1.5 text-xs text-amber-100">
                {/* Guild Header */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/45 bg-gradient-to-r from-stone-950 via-stone-900 to-amber-950/45 px-3.5 py-2.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-950/70">
                      <Castle className="h-5 w-5 text-amber-300" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="font-display text-sm font-black text-amber-200">
                          {guild.name}
                        </span>
                        <span className="rounded border border-amber-300/60 bg-amber-950/80 px-1.5 py-0.5 text-[10px] font-black text-amber-200 tabular-nums">
                          Lv.{guildLv}/{MAX_GUILD_LEVEL}
                        </span>
                      </div>
                      <div className="text-[11px] text-amber-100/80">
                        หัวหน้ากิล: <strong className="text-amber-300">{guild.leaderName}</strong> · สมาชิก{' '}
                        <span className="font-bold text-emerald-300 tabular-nums">
                          {guild.members.length}/{MAX_GUILD_MEMBERS}
                        </span>{' '}
                        คน
                      </div>
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold ${
                      guild.role === 'leader'
                        ? 'border-amber-300/80 bg-amber-950/80 text-amber-200'
                        : guild.role === 'vice_leader'
                          ? 'border-emerald-300/70 bg-emerald-950/80 text-emerald-200'
                          : 'border-sky-400/60 bg-sky-950/70 text-sky-200'
                    }`}
                  >
                    {guild.role === 'leader' ? (
                      <Crown className="h-3 w-3" aria-hidden="true" />
                    ) : (
                      <Shield className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{guildRoleLabel(guild.role)}</span>
                  </span>
                </div>

                {/* Guild Level 1-20 Progress & Upgrade */}
                <div className="space-y-2 rounded-xl border border-amber-500/35 bg-stone-950/90 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11.5px] font-extrabold text-amber-200">
                        แต้มอัพเกรดกิลด์ (Lv.{guildLv} → {isMaxLv ? 'MAX' : `Lv.${guildLv + 1}`})
                      </div>
                      <div className="text-[10px] text-amber-100/70">
                        ฆ่ามอนสเตอร์ 1 ตัว = +1 แต้มกิลด์ · สมาชิกทุกคนช่วยกันเก็บแต้มได้
                      </div>
                    </div>
                    <div className="text-right tabular-nums">
                      <span className="text-xs font-black text-emerald-300">
                        {guildPoints.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-amber-200/75">
                        {isMaxLv ? ' แต้ม (สูงสุดแล้ว)' : ` / ${upgradeCost.toLocaleString()} แต้ม`}
                      </span>
                    </div>
                  </div>

                  <div className="h-2.5 w-full overflow-hidden rounded-full border border-amber-500/35 bg-stone-900">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-400 to-emerald-400 transition-all duration-300"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[10px] text-amber-200/70 tabular-nums">
                      แต้มสะสมทั้งหมดในกิลด์: {(guild.totalPoints ?? guildPoints).toLocaleString()} แต้ม
                    </span>
                    {canManageUpgrade && !isMaxLv && (
                      <button
                        type="button"
                        disabled={!canUpgradeNow}
                        onClick={() => onLevelUpGuild?.()}
                        className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[11px] font-extrabold transition-all ${
                          canUpgradeNow
                            ? 'border-emerald-300/80 bg-emerald-700/85 text-emerald-50 shadow-[0_0_12px_rgba(16,185,129,0.4)] hover:bg-emerald-600'
                            : 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-400'
                        }`}
                      >
                        <ArrowUpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {canUpgradeNow
                            ? `อัพเลเวลกิล → Lv.${guildLv + 1}`
                            : `ต้องการอีก ${(upgradeCost - guildPoints).toLocaleString()} แต้ม`}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Guild Power & Lv.10+ Bonus Status */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <div className="rounded-xl border border-amber-500/30 bg-stone-950/85 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1 text-[11px] font-extrabold text-amber-200">
                      <Sparkles className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      <span>ค่าพลังเสริมกิลด์ (Lv.{guildLv})</span>
                    </div>
                    <div className="space-y-1 text-[11px] text-amber-100/90 tabular-nums">
                      <div className="flex justify-between">
                        <span>พลังโจมตี (ATK)</span>
                        <span className="font-bold text-amber-300">+{bonuses.atkFlat}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>พลังป้องกัน (DEF)</span>
                        <span className="font-bold text-sky-300">+{bonuses.defFlat}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>พลังชีวิต (Max HP)</span>
                        <span className="font-bold text-emerald-300">+{Math.round(bonuses.hpPct * 100)}%</span>
                      </div>
                      {nextBonuses && (
                        <div className="border-t border-amber-500/20 pt-1 text-[9.5px] text-amber-200/70">
                          Lv.{guildLv + 1}: ATK +{nextBonuses.atkFlat}, DEF +{nextBonuses.defFlat}, HP +{Math.round(nextBonuses.hpPct * 100)}%
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    className={`rounded-xl border p-2.5 ${
                      bonuses.statusUnlocked
                        ? 'border-emerald-400/45 bg-emerald-950/25'
                        : 'border-stone-700/70 bg-stone-950/75'
                    }`}
                  >
                    <div className="mb-1.5 flex items-center justify-between gap-1 text-[11px] font-extrabold">
                      <span
                        className={`inline-flex items-center gap-1 ${
                          bonuses.statusUnlocked ? 'text-emerald-200' : 'text-stone-400'
                        }`}
                      >
                        {bonuses.statusUnlocked ? (
                          <Sparkles className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                        ) : (
                          <Lock className="h-3.5 w-3.5 text-stone-400" aria-hidden="true" />
                        )}
                        <span>สเตตัสเสริมกิลด์ (Lv.{GUILD_STATUS_UNLOCK_LEVEL}+)</span>
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-black ${
                          bonuses.statusUnlocked
                            ? 'bg-emerald-900/80 text-emerald-200'
                            : 'bg-stone-800 text-stone-400'
                        }`}
                      >
                        {bonuses.statusUnlocked ? 'ปลดล็อคแล้ว' : `ปลดล็อค Lv.${GUILD_STATUS_UNLOCK_LEVEL}`}
                      </span>
                    </div>
                    {bonuses.statusUnlocked ? (
                      <div className="space-y-1 text-[11px] text-emerald-100/90 tabular-nums">
                        <div className="flex justify-between">
                          <span>All Stats (STR/AGI/INT/VIT)</span>
                          <span className="font-bold text-emerald-300">+{bonuses.bonusAllStats}</span>
                        </div>
                        <div className="flex justify-between">
                          <span>โบนัส ATK / DEF</span>
                          <span className="font-bold text-amber-300">
                            +{(bonuses.atkPct * 100).toFixed(1)}% / +{(bonuses.defPct * 100).toFixed(1)}%
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>อัตราคริติคอล (Crit)</span>
                          <span className="font-bold text-rose-300">
                            +{(bonuses.critRateBonus * 100).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    ) : (
                      <p className="text-[10.5px] leading-relaxed text-stone-400">
                        อัพกิลด์ถึง <strong className="text-amber-300">Lv.{GUILD_STATUS_UNLOCK_LEVEL}</strong> เพื่อปลดล็อคโบนัสสเตตัสพิเศษ (All Stats, ATK%, DEF%, Crit%) ให้สมาชิกทั้งกิลด์!
                      </p>
                    )}
                  </div>
                </div>

                {canManageUpgrade && (
                  <div className="rounded-lg border border-emerald-400/30 bg-emerald-950/20 px-3 py-1.5 text-[10.5px] text-emerald-200">
                    {isLeader
                      ? 'สิทธิ์หัวหน้ากิล: เชิญสมาชิก (สูงสุด 50 คน), แต่งตั้ง/ปลดรองกิล, เตะสมาชิก และอัพเลเวลกิลด์'
                      : 'สิทธิ์รองหัวหน้ากิล: เชิญสมาชิก (สูงสุด 50 คน) และอัพเลเวลกิลด์'}
                  </div>
                )}

                {/* Member List */}
                <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-stone-950/85 p-2.5">
                  <div className="text-[11px] font-extrabold text-amber-200">
                    รายชื่อสมาชิกกิลด์ ({guild.members.length}/{MAX_GUILD_MEMBERS})
                  </div>
                  <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
                    {guild.members.map((m) => {
                      const isOnline =
                        m.online || onlinePlayers.some((p) => p.id === m.id || p.name === m.name);
                      const isMemberLeader = m.role === 'leader';
                      const isVice = m.role === 'vice_leader';
                      const kickingThis = confirmKickId === m.id;
                      return (
                        <div
                          key={m.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-stone-700/70 bg-stone-900/85 px-2.5 py-1.5"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            <span
                              className={`h-2 w-2 shrink-0 rounded-full ${
                                isOnline ? 'bg-emerald-400' : 'bg-stone-500'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="truncate font-bold text-amber-100">{m.name}</span>
                                <span className="text-[10px] text-amber-200/75 tabular-nums">
                                  Lv.{m.level} · {classLabelTh(m.characterClass)}
                                </span>
                              </div>
                              <div className="text-[9.5px] text-emerald-300/80 tabular-nums">
                                ช่วยเก็บแต้ม: +{(m.contributedPoints ?? 0).toLocaleString()} แต้ม
                              </div>
                            </div>
                          </div>
                          <div className="flex shrink-0 flex-wrap items-center gap-1">
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9.5px] font-extrabold ${
                                isMemberLeader
                                  ? 'bg-amber-900/80 text-amber-200'
                                  : isVice
                                    ? 'bg-emerald-900/80 text-emerald-200'
                                    : 'bg-stone-800 text-stone-300'
                              }`}
                            >
                              {guildRoleLabel(m.role)}
                            </span>
                            {isOnline && (
                              <button
                                type="button"
                                onClick={() => onSelectPlayer(m.id, m.name)}
                                className="rounded border border-sky-400/45 bg-sky-950/75 px-1.5 py-0.5 text-[9.5px] font-bold text-sky-200 hover:bg-sky-900"
                              >
                                เลือก
                              </button>
                            )}
                            {isLeader && !isMemberLeader && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onSetMemberRole?.(
                                      m.id,
                                      m.name,
                                      isVice ? 'member' : 'vice_leader',
                                    )
                                  }
                                  className={`rounded border px-1.5 py-0.5 text-[9.5px] font-bold ${
                                    isVice
                                      ? 'border-amber-400/50 bg-amber-950/75 text-amber-200 hover:bg-amber-900/80'
                                      : 'border-emerald-400/50 bg-emerald-950/75 text-emerald-200 hover:bg-emerald-900/80'
                                  }`}
                                >
                                  {isVice ? 'ปลดรองกิล' : 'ตั้งรองกิล'}
                                </button>
                                {kickingThis ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setConfirmKickId(null);
                                        onKickMember?.(m.id, m.name);
                                      }}
                                      className="rounded border border-rose-400 bg-rose-700 px-1.5 py-0.5 text-[9.5px] font-extrabold text-white hover:bg-rose-600"
                                    >
                                      ยืนยันเตะ
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmKickId(null)}
                                      className="rounded border border-stone-600 bg-stone-800 px-1.5 py-0.5 text-[9.5px] font-bold text-stone-200"
                                    >
                                      ยกเลิก
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmKickId(m.id)}
                                    className="inline-flex items-center gap-0.5 rounded border border-rose-400/55 bg-rose-950/75 px-1.5 py-0.5 text-[9.5px] font-bold text-rose-200 hover:bg-rose-900"
                                  >
                                    <UserMinus className="h-2.5 w-2.5" aria-hidden="true" />
                                    <span>เตะ</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                  {guild.role === 'leader' ? (
                    confirmDisband ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDisband(false);
                            onDisbandGuild();
                            onClose();
                          }}
                          className="rounded-lg border border-rose-300 bg-rose-700 px-3 py-2 text-xs font-extrabold text-white hover:bg-rose-600"
                        >
                          ยืนยันยุบกิลด์
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisband(false)}
                          className="rounded-lg border border-stone-600 bg-stone-800 px-3 py-2 text-xs font-bold text-stone-200"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDisband(true)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/70 bg-rose-950/85 px-4 py-2 text-xs font-extrabold text-rose-100 hover:bg-rose-900"
                      >
                        <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>ยุบกิลด์</span>
                      </button>
                    )
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        onLeaveGuild();
                        onClose();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-rose-400/70 bg-rose-950/85 px-4 py-2 text-xs font-extrabold text-rose-100 hover:bg-rose-900"
                    >
                      <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>ออกจากกิลด์</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onClose}
                    className="knight-ornate-btn rounded-lg px-4 py-2 text-xs font-bold text-amber-100"
                  >
                    ปิดหน้าต่าง
                  </button>
                </div>
              </div>
            )}
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);

export interface FriendsPlayersModalProps {
  friends: FriendEntry[];
  onlinePlayers: RemotePlayerSummary[];
  guild: GuildState | null;
  pvpActive: boolean;
  onClose: () => void;
  onOpenChat: (friend: { id: string; name: string }) => void;
  onSelectPlayer: (player: RemotePlayerSummary) => void;
  onAddFriend: (player: RemotePlayerSummary) => void;
  onRemoveFriend: (friendId: string) => void;
  onInviteParty: (targetId: string, targetName: string) => void;
  onChallengePvp: (targetId: string, targetName: string) => void;
  onInviteGuild: (targetId: string, targetName: string) => void;
  onRequestTrade?: (targetId: string, targetName: string) => void;
}

export const FriendsPlayersModal: React.FC<FriendsPlayersModalProps> = React.memo(
  ({
    friends,
    onlinePlayers,
    guild,
    pvpActive,
    onClose,
    onOpenChat,
    onSelectPlayer,
    onAddFriend,
    onRemoveFriend,
    onInviteParty,
    onChallengePvp,
    onInviteGuild,
    onRequestTrade,
  }) => {
    const [tab, setTab] = useState<'friends' | 'online'>('friends');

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

    const isLeader = guild?.role === 'leader' || guild?.role === 'vice_leader';

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-3"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="friends-players-heading"
      >
        <div className="w-[min(94vw,540px)]" onPointerDown={(e) => e.stopPropagation()}>
          <OrnateModalFrame
            title="รายชื่อเพื่อน & ผู้เล่นออนไลน์"
            headingId="friends-players-heading"
            onClose={onClose}
            bodyClassName="max-h-[76dvh] overflow-y-auto"
          >
            <div className="space-y-3 p-1.5 text-xs text-amber-100">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setTab('friends')}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-extrabold transition-colors ${
                    tab === 'friends'
                      ? 'border-emerald-300/80 bg-emerald-950/80 text-emerald-100'
                      : 'border-amber-500/35 bg-stone-900/85 text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  เพื่อน ({friends.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab('online')}
                  className={`flex-1 rounded-lg border px-3 py-2 text-xs font-extrabold transition-colors ${
                    tab === 'online'
                      ? 'border-sky-300/80 bg-sky-950/80 text-sky-100'
                      : 'border-amber-500/35 bg-stone-900/85 text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  ผู้เล่นออนไลน์ ({onlinePlayers.length})
                </button>
              </div>

              {tab === 'friends' ? (
                friends.length === 0 ? (
                  <div className="rounded-xl border border-amber-500/30 bg-stone-950/85 p-5 text-center text-amber-100/75 space-y-1.5">
                    <Users className="mx-auto h-8 w-8 text-amber-300/70" aria-hidden="true" />
                    <div className="font-bold text-amber-200">ยังไม่มีรายชื่อเพื่อน</div>
                    <p className="text-[11px]">
                      คลิกตัวละครผู้เล่นในฉาก หรือเปิดแท็บ &quot;ผู้เล่นออนไลน์&quot; เพื่อกดเพิ่มเพื่อนได้เลย
                    </p>
                  </div>
                ) : (
                  <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                    {friends.map((f) => {
                      const live = onlinePlayers.find((p) => p.id === f.id || p.name === f.name);
                      const online = Boolean(live);
                      return (
                        <div
                          key={f.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-700/80 bg-stone-950/90 px-3 py-2"
                        >
                          <button
                            type="button"
                            onClick={() => onOpenChat({ id: live?.id ?? f.id, name: f.name })}
                            className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-sky-200"
                          >
                            <span
                              className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                                online
                                  ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]'
                                  : 'bg-stone-500'
                              }`}
                            />
                            <div className="min-w-0">
                              <div className="truncate font-bold text-amber-100">
                                {f.name}{' '}
                                <span className="text-[10.5px] font-normal text-amber-200/75">
                                  Lv.{live?.level ?? f.level ?? 1} · {classLabelTh(live?.characterClass ?? f.characterClass)}
                                </span>
                              </div>
                              <div
                                className={`text-[10px] font-bold ${
                                  online ? 'text-emerald-300' : 'text-stone-400'
                                }`}
                              >
                                {online ? 'ออนไลน์ · คลิกเพื่อแชทส่วนตัว' : 'ออฟไลน์ · คลิกเพื่อดูข้อความ'}
                              </div>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenChat({ id: live?.id ?? f.id, name: f.name })}
                              title="เปิดหน้าต่างแชท"
                              className="inline-flex items-center gap-1 rounded-lg border border-sky-400/60 bg-sky-950/80 px-2.5 py-1 text-[10.5px] font-bold text-sky-100 hover:bg-sky-900"
                            >
                              <MessageCircle className="h-3 w-3" aria-hidden="true" />
                              <span>แชท</span>
                            </button>
                            {live && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectPlayer(live);
                                  onClose();
                                }}
                                className="rounded-lg border border-amber-400/50 bg-amber-950/75 px-2 py-1 text-[10.5px] font-bold text-amber-100 hover:bg-amber-900"
                              >
                                เลือกเป้าหมาย
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onRemoveFriend(f.id)}
                              title="ลบเพื่อน"
                              aria-label={`ลบ ${f.name}`}
                              className="rounded-lg border border-rose-400/45 bg-rose-950/70 p-1.5 text-rose-200 hover:bg-rose-900"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )
              ) : onlinePlayers.length === 0 ? (
                <div className="rounded-xl border border-amber-500/30 bg-stone-950/85 p-5 text-center text-amber-100/75">
                  ไม่พบผู้เล่นออนไลน์คนอื่นในขณะนี้
                </div>
              ) : (
                <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                  {onlinePlayers.map((p) => {
                    const alreadyFriend = friends.some((f) => f.id === p.id);
                    return (
                      <div
                        key={p.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-700/80 bg-stone-950/90 px-3 py-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            onSelectPlayer(p);
                            onClose();
                          }}
                          className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-sky-200"
                        >
                          <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.8)]" />
                          <div className="min-w-0">
                            <div className="truncate font-bold text-amber-100">
                              {p.guildName ? `[${p.guildName}] ` : ''}
                              {p.name}{' '}
                              <span className="text-[10.5px] font-normal text-amber-200/75">
                                Lv.{p.level} · {classLabelTh(p.characterClass)}
                              </span>
                            </div>
                            <div className="text-[10px] text-amber-100/70 tabular-nums">
                              HP {Math.round(p.hp)}/{Math.round(p.maxHp)} · คลิกเพื่อเลือกเป้าหมาย
                            </div>
                          </div>
                        </button>

                        <div className="flex shrink-0 flex-wrap items-center gap-1">
                          <button
                            type="button"
                            onClick={() => onInviteParty(p.id, p.name)}
                            className="rounded border border-sky-400/55 bg-sky-950/80 px-2 py-1 text-[10px] font-bold text-sky-100 hover:bg-sky-900"
                          >
                            ปาตี้
                          </button>
                          {onRequestTrade && (
                            <button
                              type="button"
                              disabled={pvpActive}
                              onClick={() => {
                                onRequestTrade(p.id, p.name);
                                onClose();
                              }}
                              className={`inline-flex items-center gap-0.5 rounded border px-2 py-1 text-[10px] font-bold ${
                                pvpActive
                                  ? 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-500'
                                  : 'border-amber-400/65 bg-amber-950/80 text-amber-100 hover:bg-amber-900'
                              }`}
                            >
                              <ArrowLeftRight className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>เทรด</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={pvpActive}
                            onClick={() => {
                              onChallengePvp(p.id, p.name);
                              onClose();
                            }}
                            className={`inline-flex items-center gap-0.5 rounded border px-2 py-1 text-[10px] font-bold ${
                              pvpActive
                                ? 'cursor-not-allowed border-stone-700 bg-stone-900 text-stone-500'
                                : 'border-rose-400/60 bg-rose-950/80 text-rose-100 hover:bg-rose-900'
                            }`}
                          >
                            <Swords className="h-2.5 w-2.5" aria-hidden="true" />
                            <span>PVP</span>
                          </button>
                          {!alreadyFriend ? (
                            <button
                              type="button"
                              onClick={() => onAddFriend(p)}
                              className="inline-flex items-center gap-0.5 rounded border border-emerald-400/55 bg-emerald-950/80 px-2 py-1 text-[10px] font-bold text-emerald-100 hover:bg-emerald-900"
                            >
                              <UserPlus className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>เพื่อน</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenChat({ id: p.id, name: p.name })}
                              className="inline-flex items-center gap-0.5 rounded border border-emerald-400/55 bg-emerald-950/80 px-2 py-1 text-[10px] font-bold text-emerald-100 hover:bg-emerald-900"
                            >
                              <MessageCircle className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>แชท</span>
                            </button>
                          )}
                          {isLeader && (
                            <button
                              type="button"
                              onClick={() => onInviteGuild(p.id, p.name)}
                              className="inline-flex items-center gap-0.5 rounded border border-amber-400/60 bg-amber-950/80 px-2 py-1 text-[10px] font-bold text-amber-100 hover:bg-amber-900"
                            >
                              <Crown className="h-2.5 w-2.5" aria-hidden="true" />
                              <span>กิลด์</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);

export interface FloatingChatWindowState {
  friendId: string;
  friendName: string;
  x: number;
  y: number;
  minimized: boolean;
}

interface SingleFloatingChatProps {
  win: FloatingChatWindowState;
  messages: DirectChatMessage[];
  online: boolean;
  selfName: string;
  onMove: (friendId: string, x: number, y: number) => void;
  onToggleMinimize: (friendId: string) => void;
  onClose: (friendId: string) => void;
  onSend: (friendId: string, friendName: string, text: string) => void;
}

const SingleFloatingChatWindow: React.FC<SingleFloatingChatProps> = React.memo(
  ({
    win,
    messages,
    online,
    selfName,
    onMove,
    onToggleMinimize,
    onClose,
    onSend,
  }) => {
    const [draft, setDraft] = useState('');
    const listRef = useRef<HTMLDivElement | null>(null);
    const dragRef = useRef<{ offsetX: number; offsetY: number } | null>(null);

    useEffect(() => {
      if (listRef.current && !win.minimized) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }, [messages.length, win.minimized]);

    useEffect(() => {
      const onPointerMove = (e: PointerEvent) => {
        if (!dragRef.current) return;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const width = win.minimized ? 210 : 288;
        const height = win.minimized ? 40 : 290;
        const nx = Math.min(Math.max(8, e.clientX - dragRef.current.offsetX), Math.max(8, vw - width - 8));
        const ny = Math.min(Math.max(8, e.clientY - dragRef.current.offsetY), Math.max(8, vh - height - 8));
        onMove(win.friendId, nx, ny);
      };
      const onPointerUp = () => {
        dragRef.current = null;
      };
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
      return () => {
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerUp);
      };
    }, [win.friendId, win.minimized, onMove]);

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const trimmed = draft.trim();
      if (!trimmed) return;
      onSend(win.friendId, win.friendName, trimmed);
      setDraft('');
    };

    return (
      <div
        style={{ left: win.x, top: win.y }}
        onPointerDown={(e) => e.stopPropagation()}
        onKeyDown={(e) => e.stopPropagation()}
        onKeyUp={(e) => e.stopPropagation()}
        className={`pointer-events-auto fixed z-[55] flex flex-col overflow-hidden rounded-xl border-2 border-amber-400/75 bg-stone-950/96 text-xs text-amber-100 shadow-[0_16px_38px_rgba(0,0,0,0.92)] ${
          win.minimized ? 'w-52' : 'w-72 sm:w-80'
        }`}
      >
        {/* Draggable Header Bar */}
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            dragRef.current = {
              offsetX: e.clientX - win.x,
              offsetY: e.clientY - win.y,
            };
          }}
          className="flex cursor-grab items-center justify-between gap-2 border-b border-amber-500/35 bg-gradient-to-r from-[#2f2213] via-[#21170d] to-[#2f2213] px-2.5 py-1.5 select-none active:cursor-grabbing"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                online ? 'bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]' : 'bg-stone-500'
              }`}
            />
            <span className="font-display truncate text-[11px] font-black text-amber-200">
              {win.friendName}
            </span>
          </div>
          <div
            className="flex shrink-0 items-center gap-1"
            onPointerDown={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => onToggleMinimize(win.friendId)}
              aria-label={win.minimized ? 'ขยายหน้าต่างแชท' : 'ย่อหน้าต่างแชท'}
              className="rounded p-1 text-amber-200/80 hover:bg-amber-400/15 hover:text-amber-100"
            >
              <Minimize2 className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => onClose(win.friendId)}
              aria-label="ปิดหน้าต่างแชท"
              className="rounded p-1 text-rose-300/85 hover:bg-rose-500/20 hover:text-rose-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Message History & Input (hidden when minimized) */}
        {!win.minimized && (
          <>
            <div
              ref={listRef}
              className="bag-scroll h-44 space-y-1.5 overflow-y-auto bg-black/65 p-2 text-[11px]"
            >
              {messages.length === 0 ? (
                <div className="py-10 text-center text-[10.5px] text-amber-200/50">
                  เริ่มแชทส่วนตัวกับ {win.friendName} ได้เลย!
                </div>
              ) : (
                messages.map((m) => {
                  const isMine =
                    typeof m.isSelf === 'boolean'
                      ? m.isSelf
                      : m.senderName === selfName || m.senderId !== win.friendId;
                  return (
                    <div
                      key={m.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[85%] break-words rounded-xl px-2.5 py-1.5 text-[11px] leading-snug ${
                          isMine
                            ? 'bg-sky-700/85 text-sky-50'
                            : 'border border-amber-500/35 bg-stone-800/95 text-amber-100'
                        }`}
                      >
                        {m.text}
                      </div>
                      <span className="mt-0.5 px-1 text-[9px] text-stone-400 tabular-nums">
                        {formatTimeHm(m.createdAt)}
                      </span>
                    </div>
                  );
                })
              )}
            </div>

            <form
              onSubmit={handleSubmit}
              className="flex items-center gap-1.5 border-t border-amber-500/30 bg-stone-900/95 p-1.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                onKeyUp={(e) => e.stopPropagation()}
                maxLength={160}
                placeholder={`ส่งข้อความถึง ${win.friendName}...`}
                className="min-w-0 flex-1 rounded-lg border border-amber-500/35 bg-stone-950 px-2.5 py-1.5 text-[11px] text-amber-50 placeholder:text-amber-200/40 focus:border-amber-300 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!draft.trim()}
                aria-label="ส่งข้อความส่วนตัว"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/70 bg-amber-700/85 text-amber-50 hover:bg-amber-600 disabled:opacity-45"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>
          </>
        )}
      </div>
    );
  },
);

export const FloatingFriendChats: React.FC<{
  windows: FloatingChatWindowState[];
  directChats: Record<string, DirectChatMessage[]>;
  onlinePlayers: RemotePlayerSummary[];
  selfName: string;
  onMove: (friendId: string, x: number, y: number) => void;
  onToggleMinimize: (friendId: string) => void;
  onClose: (friendId: string) => void;
  onSend: (friendId: string, friendName: string, text: string) => void;
}> = React.memo(
  ({
    windows,
    directChats,
    onlinePlayers,
    selfName,
    onMove,
    onToggleMinimize,
    onClose,
    onSend,
  }) => {
    if (windows.length === 0) return null;
    return (
      <>
        {windows.map((win) => (
          <SingleFloatingChatWindow
            key={win.friendId}
            win={win}
            messages={directChats[win.friendId] ?? []}
            online={onlinePlayers.some(
              (p) => p.id === win.friendId || p.name === win.friendName,
            )}
            selfName={selfName}
            onMove={onMove}
            onToggleMinimize={onToggleMinimize}
            onClose={onClose}
            onSend={onSend}
          />
        ))}
      </>
    );
  },
);
