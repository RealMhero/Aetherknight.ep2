import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Castle,
  CheckCircle2,
  Coins,
  Crown,
  Lock,
  ScrollText,
  ShieldCheck,
  Skull,
  Sparkles,
  Unlock,
  XCircle,
} from 'lucide-react';
import { makeGearPieceItemId, PIECE_SLOT_LABEL_TH } from '../../game/inventory';
import type { CharacterClass, TransformQuestStatus } from '../../game/mapData';
import { getClassPrimaryWeaponSlot, type GearPieceSlot } from '../../game/progression';
import type { GuildState } from '../../shared/multiplayer';
import {
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CLASS_LOGO_URL,
} from '../../config/assetManifest';
import { BagItemIcon } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface VillageChiefModalProps {
  characterClass: CharacterClass;
  playerLevel: number;
  playerGold: number;
  guild: GuildState | null;
  transformUnlocked: boolean;
  questStatus: TransformQuestStatus;
  questKills: number;
  onClose: () => void;
  onAcceptQuest: () => { ok: boolean; message: string };
  onCompleteQuest: () => { ok: boolean; message: string };
  onCreateGuild: (guildName: string) => Promise<{ ok: boolean; message: string }> | { ok: boolean; message: string };
  onOpenGuildModal?: () => void;
}

type ChiefView = 'menu' | 'guild_create' | 'transform_quest';

const TARGET_KILLS = 50;
const GUILD_CREATE_COST = 100000;

export const VillageChiefModal: React.FC<VillageChiefModalProps> = React.memo(
  ({
    characterClass,
    playerLevel,
    playerGold,
    guild,
    transformUnlocked,
    questStatus,
    questKills,
    onClose,
    onAcceptQuest,
    onCompleteQuest,
    onCreateGuild,
    onOpenGuildModal,
  }) => {
    const [view, setView] = useState<ChiefView>('menu');
    const [guildNameDraft, setGuildNameDraft] = useState('');
    const [isCreatingGuild, setIsCreatingGuild] = useState(false);
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.code === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      };
      window.addEventListener('keydown', onKeyDown, true);
      return () => window.removeEventListener('keydown', onKeyDown, true);
    }, [onClose]);

    const classLabel =
      characterClass === 'assassin'
        ? 'แอสซาซินกริชคู่ (Shadow Assassin)'
        : characterClass === 'mage'
          ? 'จอมเวทอสุนีบาต (Arcane Mage)'
          : characterClass === 'elf'
            ? 'เอลฟ์นักธนู (Elf Archer)'
            : 'อัศวินหลวงดาบคู่ (Royal Knight)';
    const classLogoUrl =
      characterClass === 'assassin'
        ? ASSASSIN_CLASS_LOGO_URL
        : characterClass === 'mage'
          ? MAGE_CLASS_LOGO_URL
          : characterClass === 'elf'
            ? ELF_CLASS_LOGO_URL
            : KNIGHT_CLASS_LOGO_URL;

    const weaponSlot = getClassPrimaryWeaponSlot(characterClass);
    const rewardPieces: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', weaponSlot];
    const progressPct = Math.min(100, Math.round((Math.min(TARGET_KILLS, questKills) / TARGET_KILLS) * 100));
    const canAccept = !transformUnlocked && questStatus === 'not_started' && playerLevel >= 30;
    const canComplete = !transformUnlocked && questStatus === 'active' && questKills >= TARGET_KILLS;
    const hasEnoughGoldForGuild = playerGold >= GUILD_CREATE_COST;

    const handleAccept = () => {
      const res = onAcceptQuest();
      setFeedback({ ok: res.ok, text: res.message });
    };

    const handleComplete = () => {
      const res = onCompleteQuest();
      setFeedback({ ok: res.ok, text: res.message });
    };

    const handleCreateGuildSubmit = async (e: React.FormEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (isCreatingGuild) return;
      setIsCreatingGuild(true);
      setFeedback(null);
      try {
        const res = await onCreateGuild(guildNameDraft);
        setFeedback({ ok: res.ok, text: res.message });
        if (res.ok) {
          setGuildNameDraft('');
        }
      } catch {
        setFeedback({ ok: false, text: 'เกิดข้อผิดพลาดในการตรวจสอบชื่อกิลด์ กรุณาลองใหม่อีกครั้ง' });
      } finally {
        setIsCreatingGuild(false);
      }
    };

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="village-chief-heading"
      >
        <div
          className="w-[min(95vw,640px)] max-h-[92dvh]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title={
              view === 'guild_create'
                ? 'หัวหน้าหมู่บ้าน · ก่อตั้งกิลด์'
                : view === 'transform_quest'
                  ? 'หัวหน้าหมู่บ้าน · ภารกิจปลดล็อคแปลงร่าง'
                  : 'หัวหน้าหมู่บ้านแห่งสเตมิน่า'
            }
            headingId="village-chief-heading"
            onClose={onClose}
            bodyClassName="max-h-[76dvh] overflow-y-auto"
          >
            <div className="space-y-3 px-1.5 py-1.5 text-xs text-amber-100">
              {/* Compact NPC Header Banner (always neat & minimized on main menu) */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-gradient-to-r from-stone-950 via-stone-900/95 to-amber-950/55 px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-amber-400/60 bg-amber-950/60 p-1">
                    <img src={classLogoUrl} alt={classLabel} className="h-full w-full object-contain" />
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <Crown className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                      <span className="font-display text-sm font-black text-amber-200">
                        หัวหน้าหมู่บ้านสเตมิน่า
                      </span>
                    </div>
                    <p className="text-[11px] text-amber-100/75">
                      {classLabel} · Lv.{playerLevel} · เงินคงเหลือ{' '}
                      <strong className="text-amber-300 tabular-nums">{playerGold.toLocaleString()} G</strong>
                    </p>
                  </div>
                </div>

                {/* Compact Lv.30 Quest Mini Status Chip (minimized at top) */}
                <button
                  type="button"
                  onClick={() => {
                    setFeedback(null);
                    setView('transform_quest');
                  }}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-extrabold transition-colors hover:brightness-110 ${
                    transformUnlocked || questStatus === 'completed'
                      ? 'border-emerald-400/70 bg-emerald-950/80 text-emerald-200'
                      : questStatus === 'active'
                        ? 'border-sky-400/70 bg-sky-950/80 text-sky-200'
                        : 'border-amber-400/50 bg-stone-900/90 text-amber-200'
                  }`}
                >
                  {transformUnlocked || questStatus === 'completed' ? (
                    <>
                      <Unlock className="h-3 w-3 text-emerald-300" aria-hidden="true" />
                      <span>แปลงร่าง: ปลดล็อคแล้ว</span>
                    </>
                  ) : questStatus === 'active' ? (
                    <>
                      <ScrollText className="h-3 w-3 text-sky-300" aria-hidden="true" />
                      <span>เควส Lv.30 ({Math.min(TARGET_KILLS, questKills)}/{TARGET_KILLS})</span>
                    </>
                  ) : (
                    <>
                      <Lock className="h-3 w-3 text-amber-300" aria-hidden="true" />
                      <span>เควสร่างแปลง (ต้อง Lv.30)</span>
                    </>
                  )}
                </button>
              </div>

              {/* MAIN MENU VIEW: 3 Main Choices */}
              {view === 'menu' && (
                <div className="space-y-3 rounded-xl border border-amber-500/35 bg-stone-950/85 p-3">
                  <p className="text-[12px] leading-relaxed text-amber-100/90">
                    {characterClass === 'assassin'
                      ? '“ยินดีต้อนรับนักรบผู้กล้า! หากเจ้าต้องการก่อตั้งกิลด์เพื่อรวบรวมสหาย หรือทำภารกิจปลดล็อคพลังร่างแปลงเงาหมาป่าทมิฬ สามารถเลือกหัวข้อด้านล่างได้เลย”'
                      : '“ยินดีต้อนรับนักรบผู้กล้า! หากเจ้าต้องการก่อตั้งกิลด์เพื่อรวบรวมสหาย หรือทำภารกิจปลดล็อคพลังร่างแปลงเทพเซราฟิม สามารถเลือกหัวข้อด้านล่างได้เลย”'}
                  </p>

                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                    {/* 1. สร้างกิลดิ์ */}
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setView('guild_create');
                      }}
                      className="knight-ornate-btn knight-ornate-btn-active flex flex-col items-center justify-center gap-1.5 rounded-xl border border-amber-400/75 px-4 py-3.5 text-center transition-transform hover:scale-[1.02] hover:brightness-110"
                    >
                      <Castle className="h-6 w-6 text-amber-300" aria-hidden="true" />
                      <span className="font-display text-sm font-black text-amber-100">
                        1. สร้างกิลดิ์
                      </span>
                      <span className="text-[10.5px] font-bold text-amber-200/85 tabular-nums">
                        {guild ? `สังกัด: ${guild.name}` : `ใช้ ${GUILD_CREATE_COST.toLocaleString()} G`}
                      </span>
                    </button>

                    {/* 2. ทำภารกิจร่างแปลง */}
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setView('transform_quest');
                      }}
                      className="knight-ornate-btn flex flex-col items-center justify-center gap-1.5 rounded-xl border border-sky-400/60 bg-sky-950/40 px-4 py-3.5 text-center transition-transform hover:scale-[1.02] hover:brightness-110"
                    >
                      <Sparkles className="h-6 w-6 text-sky-300" aria-hidden="true" />
                      <span className="font-display text-sm font-black text-sky-100">
                        2. ทำภารกิจร่างแปลง
                      </span>
                      <span className="text-[10.5px] font-bold text-sky-200/85">
                        {transformUnlocked
                          ? 'ปลดล็อคสมบูรณ์แล้ว'
                          : questStatus === 'active'
                            ? `คืบหน้า ${Math.min(TARGET_KILLS, questKills)}/${TARGET_KILLS}`
                            : playerLevel >= 30
                              ? 'พร้อมรับภารกิจ Lv.30!'
                              : `ปลดล็อคที่ Lv.30 (${playerLevel}/30)`}
                      </span>
                    </button>

                    {/* 3. ยกเลิก */}
                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-ornate-btn flex flex-col items-center justify-center gap-1.5 rounded-xl border border-stone-500/60 bg-stone-900/80 px-4 py-3.5 text-center transition-transform hover:scale-[1.02] hover:brightness-110"
                    >
                      <XCircle className="h-6 w-6 text-stone-300" aria-hidden="true" />
                      <span className="font-display text-sm font-black text-stone-200">
                        3. ยกเลิก
                      </span>
                      <span className="text-[10.5px] font-semibold text-stone-300/75">
                        ปิดหน้าต่างหัวหน้าหมู่บ้าน
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {/* VIEW 1: GUILD CREATION AT VILLAGE CHIEF (100,000 G) */}
              {view === 'guild_create' && (
                <div className="space-y-3 rounded-xl border border-amber-400/40 bg-stone-950/90 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-display text-sm font-black text-amber-200">
                      <Castle className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>ก่อตั้งกิลด์ใหม่กับหัวหน้าหมู่บ้าน</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setView('menu');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-stone-900 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-stone-800"
                    >
                      <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      <span>กลับเมนูหลัก</span>
                    </button>
                  </div>

                  {guild ? (
                    <div className="space-y-2.5 rounded-lg border border-emerald-400/50 bg-emerald-950/35 p-3">
                      <div className="flex items-center gap-2 text-xs font-extrabold text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                        <span>คุณสังกัดกิลด์ "{guild.name}" อยู่แล้ว</span>
                      </div>
                      <p className="text-[11px] text-amber-100/85">
                        ตำแหน่งปัจจุบันของคุณ:{' '}
                        <strong className="text-amber-300">
                          {guild.role === 'leader' ? 'หัวหน้ากิล' : 'สมาชิก'}
                        </strong>{' '}
                        · สมาชิก {guild.members.length} คน
                      </p>
                      {onOpenGuildModal && (
                        <button
                          type="button"
                          onClick={() => {
                            onClose();
                            onOpenGuildModal();
                          }}
                          className="knight-ornate-btn knight-ornate-btn-active inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-extrabold text-amber-100"
                        >
                          <Castle className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                          <span>เปิดหน้าต่างข้อมูลกิลด์</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <form onSubmit={handleCreateGuildSubmit} className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 rounded-lg border border-amber-500/30 bg-stone-900/80 p-2.5 sm:grid-cols-2">
                        <div className="flex items-center gap-2">
                          <Coins className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                          <div>
                            <div className="text-[10px] text-amber-100/70">ค่าธรรมเนียมสร้างกิลด์</div>
                            <div className="font-display text-xs font-black text-amber-200 tabular-nums">
                              {GUILD_CREATE_COST.toLocaleString()} G
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Crown className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
                          <div>
                            <div className="text-[10px] text-amber-100/70">ยศที่จะได้รับทันที</div>
                            <div className="font-display text-xs font-black text-emerald-300">
                              หัวหน้ากิล (เชิญสมาชิกได้)
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <label
                          htmlFor="village-chief-guild-name"
                          className="block text-[11px] font-bold text-amber-200"
                        >
                          ตั้งชื่อกิลด์ (2–24 ตัวอักษร)
                        </label>
                        <input
                          id="village-chief-guild-name"
                          type="text"
                          value={guildNameDraft}
                          disabled={isCreatingGuild}
                          onChange={(e) => setGuildNameDraft(e.target.value)}
                          onKeyDown={(e) => e.stopPropagation()}
                          onKeyUp={(e) => e.stopPropagation()}
                          maxLength={24}
                          placeholder="เช่น ภาคีอัศวินแสง..."
                          className="w-full rounded-lg border border-amber-500/45 bg-stone-900 px-3 py-2 text-xs font-semibold text-amber-50 placeholder:text-amber-200/40 focus:border-amber-300 focus:outline-none disabled:opacity-60"
                        />
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className={hasEnoughGoldForGuild ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                          {hasEnoughGoldForGuild
                            ? `เงินของคุณเพียงพอ (${playerGold.toLocaleString()} G)`
                            : `เงินไม่พอ ขาดอีก ${(GUILD_CREATE_COST - playerGold).toLocaleString()} G`}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="submit"
                            disabled={isCreatingGuild || !hasEnoughGoldForGuild || guildNameDraft.trim().length < 2}
                            className={`knight-ornate-btn inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-extrabold ${
                              !isCreatingGuild && hasEnoughGoldForGuild && guildNameDraft.trim().length >= 2
                                ? 'knight-ornate-btn-active text-amber-100 hover:brightness-110'
                                : 'cursor-not-allowed opacity-55 text-stone-300'
                            }`}
                          >
                            <Castle className="h-4 w-4 text-amber-300" aria-hidden="true" />
                            <span>{isCreatingGuild ? 'กำลังตรวจสอบชื่อกิลด์...' : 'ยืนยันสร้างกิลด์ (100,000 G)'}</span>
                          </button>
                        </div>
                      </div>
                    </form>
                  )}

                  {feedback && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11.5px] font-bold ${
                        feedback.ok
                          ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-100'
                          : 'border-rose-400/60 bg-rose-950/75 text-rose-100'
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}
                </div>
              )}

              {/* VIEW 2: FULL LV.30 TRANSFORMATION QUEST FLOW */}
              {view === 'transform_quest' && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 font-display text-xs font-black text-sky-200">
                      <Sparkles className="h-4 w-4 text-sky-300" aria-hidden="true" />
                      <span>
                        {characterClass === 'assassin'
                          ? 'ภารกิจปลดล็อคพลังเงาหมาป่าทมิฬ (Lv.30)'
                          : 'ภารกิจปลดล็อคพลังเทพเซราฟิม (Lv.30)'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFeedback(null);
                        setView('menu');
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-stone-900 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-stone-800"
                    >
                      <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                      <span>กลับเมนูหลัก</span>
                    </button>
                  </div>

                  {/* Dialogue & Quest Objective */}
                  <div className="space-y-2.5 rounded-xl border border-amber-500/35 bg-stone-950/85 p-3">
                    <p className="text-[12px] leading-relaxed text-amber-100/90">
                      {transformUnlocked || questStatus === 'completed'
                        ? characterClass === 'assassin'
                          ? '“เจ้าผ่านบททดสอบแห่งป่าร้างวิญญาณได้อย่างสง่างาม พลังแห่งเงาหมาป่าทมิฬในกายเจ้าได้ตื่นขึ้นอย่างสมบูรณ์แล้ว!”'
                          : '“เจ้าผ่านบททดสอบแห่งป่าร้างวิญญาณได้อย่างสง่างาม พลังแห่งเทพเซราฟิมในกายเจ้าได้ตื่นขึ้นอย่างสมบูรณ์แล้ว!”'
                        : questStatus === 'active'
                          ? canComplete
                            ? '“ยอดเยี่ยมมาก! เจ้ากำจัดมอนสเตอร์ Lv.33 ครบ 50 ตัวแล้ว รีบรับรางวัลและปลดล็อคโหมดแปลงร่างของเจ้าได้เลย!”'
                            : '“จงมุ่งหน้าไปยัง ป่าร้างวิญญาณ แล้วกำจัดมอนสเตอร์ Lv.33 ให้ครบ 50 ตัว จากนั้นกลับมาพบข้าที่นี่”'
                          : playerLevel < 30
                            ? characterClass === 'assassin'
                              ? `“พลังแปลงร่างเงาหมาป่าทมิฬยังถูกผนึกอยู่ เจ้าต้องฝึกฝนให้ถึง Lv.30 เสียก่อน (ปัจจุบัน Lv.${playerLevel}/30) แล้วค่อยกลับมาคุยรับภารกิจกับข้า”`
                              : `“พลังแปลงร่างเซราฟิมยังถูกผนึกอยู่ เจ้าต้องฝึกฝนให้ถึง Lv.30 เสียก่อน (ปัจจุบัน Lv.${playerLevel}/30) แล้วค่อยกลับมาคุยรับภารกิจกับข้า”`
                            : '“ในที่สุดเจ้าก็ก้าวมาถึง Lv.30 แล้ว! ข้ามีภารกิจทดสอบสุดท้าย: จงไปกำจัดมอนสเตอร์ Lv.33 จำนวน 50 ตัว แล้วกลับมาส่งเควสเพื่อปลดล็อคโหมดแปลงร่าง”'}
                    </p>

                    {/* Objective Box */}
                    <div className="space-y-2 rounded-lg border border-stone-700/80 bg-stone-900/90 p-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold text-amber-200">
                          <Skull className="h-4 w-4 text-rose-400" aria-hidden="true" />
                          <span>เป้าหมาย: กำจัดมอนสเตอร์ Lv.33 (ป่าร้างวิญญาณ)</span>
                        </div>
                        <span className="font-display text-xs font-extrabold tabular-nums text-amber-300">
                          {questStatus === 'completed' || transformUnlocked
                            ? `${TARGET_KILLS} / ${TARGET_KILLS}`
                            : `${Math.min(TARGET_KILLS, questKills)} / ${TARGET_KILLS}`}{' '}
                          ตัว
                        </span>
                      </div>

                      <div className="h-2.5 w-full overflow-hidden rounded-full border border-stone-700 bg-black/80">
                        <div
                          className={`h-full transition-all duration-300 ${
                            transformUnlocked || questStatus === 'completed' || canComplete
                              ? 'bg-gradient-to-r from-emerald-500 to-amber-300'
                              : 'bg-gradient-to-r from-amber-600 to-amber-300'
                          }`}
                          style={{
                            width: `${transformUnlocked || questStatus === 'completed' ? 100 : progressPct}%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Rewards Preview */}
                  <div className="space-y-2.5 rounded-xl border border-amber-400/35 bg-stone-950/80 p-3">
                    <div className="flex items-center gap-1.5 font-display text-xs font-extrabold text-amber-200">
                      <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                      <span>รางวัลเมื่อสำเร็จภารกิจ</span>
                    </div>

                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div className="flex items-center gap-2.5 rounded-lg border border-sky-400/40 bg-sky-950/35 px-2.5 py-2">
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-sky-300/60 bg-sky-900/50">
                          <ShieldCheck className="h-5 w-5 text-sky-300" aria-hidden="true" />
                        </div>
                        <div>
                          <div className="text-[11.5px] font-extrabold text-sky-200">ปลดล็อคโหมดแปลงร่าง</div>
                          <div className="text-[10px] text-sky-100/75">เปิดใช้งานปุ่มแปลงร่าง (R) ถาวร</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 rounded-lg border border-amber-400/40 bg-amber-950/35 px-2.5 py-2">
                        <div className="h-9 w-9 shrink-0 rounded-lg border border-amber-300/60 bg-stone-900/90 p-1">
                          <BagItemIcon
                            itemId="transform_scroll"
                            characterClass={characterClass}
                            className="h-full w-full"
                          />
                        </div>
                        <div>
                          <div className="text-[11.5px] font-extrabold text-amber-200">ใบคัมภีร์แปลงร่าง ×30</div>
                          <div className="text-[10px] text-amber-100/75">
                            {characterClass === 'assassin'
                              ? 'ใช้สำหรับแปลงร่างเงาหมาป่าทมิฬ'
                              : 'ใช้สำหรับแปลงร่างเทพเซราฟิม'}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Full Lv.30 +8 Gear Set */}
                    <div className="rounded-lg border border-purple-400/35 bg-purple-950/20 p-2.5">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-extrabold text-purple-200">
                          อุปกรณ์ Lv.30 ประจำอาชีพ ({classLabel}) ครบทุกส่วน +8
                        </span>
                        <span className="rounded border border-amber-300/60 bg-amber-950/80 px-1.5 py-0.5 text-[10px] font-black text-amber-200">
                          ทุกชิ้น +8
                        </span>
                      </div>
                      <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
                        {rewardPieces.map((piece) => (
                          <div
                            key={piece}
                            className="relative flex flex-col items-center gap-1 rounded-lg border border-purple-400/35 bg-stone-900/90 p-1.5"
                          >
                            <span className="absolute right-1 top-0.5 text-[9px] font-black text-amber-300">
                              +8
                            </span>
                            <div className="h-8 w-8">
                              <BagItemIcon
                                itemId={makeGearPieceItemId('lv30', piece)}
                                equippedSet="lv30"
                                characterClass={characterClass}
                                className="h-full w-full"
                              />
                            </div>
                            <span className="text-center text-[9.5px] font-bold leading-tight text-amber-100/90">
                              {PIECE_SLOT_LABEL_TH[piece]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Feedback Banner */}
                  {feedback && (
                    <div
                      className={`rounded-lg border px-3 py-2 text-[11.5px] font-bold ${
                        feedback.ok
                          ? 'border-emerald-400/60 bg-emerald-950/75 text-emerald-100'
                          : 'border-rose-400/60 bg-rose-950/75 text-rose-100'
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}

                  {/* Action Footer */}
                  <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                    {transformUnlocked || questStatus === 'completed' ? (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-950/60 px-4 py-2 text-xs font-extrabold text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                        <span>สำเร็จภารกิจแล้ว · พร้อมแปลงร่าง!</span>
                      </div>
                    ) : questStatus === 'not_started' ? (
                      <button
                        type="button"
                        disabled={!canAccept}
                        onClick={handleAccept}
                        className={`knight-ornate-btn inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-extrabold ${
                          canAccept
                            ? 'knight-ornate-btn-active text-amber-100 hover:brightness-110'
                            : 'cursor-not-allowed opacity-55 text-stone-300'
                        }`}
                      >
                        <ScrollText className="h-4 w-4 text-amber-300" aria-hidden="true" />
                        <span>{playerLevel >= 30 ? 'รับภารกิจ' : `ต้องเลเวลครบ 30 (Lv.${playerLevel}/30)`}</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={!canComplete}
                        onClick={handleComplete}
                        className={`knight-ornate-btn inline-flex items-center gap-1.5 rounded-lg px-5 py-2 text-xs font-extrabold ${
                          canComplete
                            ? 'knight-ornate-btn-active text-amber-100 shadow-[0_0_20px_rgba(245,158,11,0.45)] hover:brightness-110'
                            : 'cursor-not-allowed opacity-60 text-stone-300'
                        }`}
                      >
                        <Sparkles className="h-4 w-4 text-amber-300" aria-hidden="true" />
                        <span>
                          {canComplete
                            ? 'ส่งเควส · ปลดล็อคแปลงร่าง & รับรางวัล'
                            : `กำลังล่า Lv.33 (${Math.min(TARGET_KILLS, questKills)}/${TARGET_KILLS})`}
                        </span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={onClose}
                      className="knight-ornate-btn rounded-lg px-4 py-2 text-xs font-bold text-amber-100/90 hover:brightness-110"
                    >
                      ปิดหน้าต่าง
                    </button>
                  </div>
                </>
              )}
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);

export default VillageChiefModal;
