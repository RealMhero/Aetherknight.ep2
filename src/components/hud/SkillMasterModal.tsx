import React, { useEffect, useState } from 'react';
import { CheckCircle2, Coins, GripVertical, Lock, RotateCcw, Sparkles, Swords } from 'lucide-react';
import type { CharacterClass } from '../../game/mapData';
import type { SkillHotbarsConfig } from '../../game/settings';
import { getSkillById, getSkillsForClassAndForm, type SkillMetadata } from '../../game/skillConfig';
import {
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CLASS_LOGO_URL,
} from '../../config/assetManifest';
import { SkillIconBadge } from './BagItemIcon';
import { OrnateModalFrame } from './OrnateModalFrame';

export interface SkillMasterModalProps {
  characterClass: CharacterClass;
  playerLevel: number;
  playerGold: number;
  learnedSkills: string[];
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
  onClose: () => void;
  onLearnSkill: (skillId: string) => { ok: boolean; message?: string };
}

type SkillMasterDragPayload =
  | { kind: 'skill'; skillId: string }
  | { kind: 'slot'; fromIndex: number };

export const SkillMasterModal: React.FC<SkillMasterModalProps> = React.memo(
  ({
    characterClass,
    playerLevel,
    playerGold,
    learnedSkills,
    skillHotbars,
    onAssignHotbarSlot,
    onSwapHotbarSlots,
    onResetSkillHotbars,
    onClose,
    onLearnSkill,
  }) => {
    const [formTab, setFormTab] = useState<'normal' | 'seraph'>('normal');
    const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
    const [pendingSkillId, setPendingSkillId] = useState<string | null>(null);
    const [dragPayload, setDragPayload] = useState<SkillMasterDragPayload | null>(null);

    const normalSkills: readonly SkillMetadata[] = getSkillsForClassAndForm(characterClass, 'normal');
    const seraphSkills: readonly SkillMetadata[] = getSkillsForClassAndForm(characterClass, 'seraph');
    const visibleSkills = formTab === 'normal' ? normalSkills : seraphSkills;

    const activeBarSlots: string[] = skillHotbars
      ? skillHotbars[characterClass][formTab]
      : visibleSkills.map((s) => s.id);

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

    const handleLearn = (skill: SkillMetadata) => {
      const res = onLearnSkill(skill.id);
      setFeedback({
        ok: res.ok,
        text: res.message ?? (res.ok ? `เรียนรู้สกิล ${skill.nameTh} สำเร็จ` : 'ไม่สามารถเรียนรู้สกิลนี้ได้'),
      });
    };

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

    return (
      <div
        className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-2.5 sm:p-4"
        onPointerDown={(e) => {
          e.stopPropagation();
          if (e.target === e.currentTarget) onClose();
        }}
        role="dialog"
        aria-modal="true"
        aria-labelledby="skill-master-heading"
      >
        <div
          className="w-[min(95vw,780px)] max-h-[92dvh]"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <OrnateModalFrame
            title="อาจารย์ผู้ฝึกสอนสกิล (Skill Master)"
            headingId="skill-master-heading"
            onClose={onClose}
            bodyClassName="max-h-[74dvh] overflow-y-auto"
          >
            <div className="space-y-3 px-1.5 py-1.5 text-xs text-amber-100">
              {/* Header Status Banner with Official Class Logo */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-gradient-to-r from-stone-950 via-stone-900/95 to-amber-950/55 px-3 py-2">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-amber-400/55 bg-stone-950 p-1">
                    <img
                      src={classLogoUrl}
                      alt={classLabel}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-full w-full object-contain"
                    />
                  </div>
                  <div>
                    <div className="font-display text-sm font-black text-amber-200">
                      วิถีแห่ง {classLabel}
                    </div>
                    <div className="text-[11px] text-amber-100/80">
                      ระดับตัวละคร: <strong className="text-sky-300">Lv.{playerLevel}</strong> · สกิลหลักที่เรียนแล้ว{' '}
                      <strong className="text-emerald-300">
                        {learnedSkills.filter((id) => normalSkills.some((s) => s.id === id)).length}/{normalSkills.length}
                      </strong>{' '}
                      · สกิลแปลงร่าง {seraphSkills.length} สกิล
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/45 bg-stone-950/90 px-3 py-1.5 text-xs font-extrabold text-amber-300 tabular-nums">
                  <Coins className="h-4 w-4 text-amber-400" aria-hidden="true" />
                  <span>{playerGold.toLocaleString()} G</span>
                </div>
              </div>

              {/* Main Skills vs Transformation Skills Tabs */}
              <div className="grid grid-cols-1 gap-1.5 rounded-lg border border-amber-500/25 bg-stone-950/80 p-1 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    setFormTab('normal');
                    setPendingSkillId(null);
                  }}
                  className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                    formTab === 'normal'
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-200/80 hover:text-amber-100'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
                  <span>สกิลหลัก (Main Skills · 9)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFormTab('seraph');
                    setPendingSkillId(null);
                  }}
                  className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-extrabold transition-all ${
                    formTab === 'seraph'
                      ? 'knight-ornate-btn-active text-sky-100'
                      : 'text-amber-200/80 hover:text-sky-100'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5 text-sky-300" aria-hidden="true" />
                  <span>{characterClass === 'assassin' ? 'สกิลร่างหมาป่า (Wolf · 4)' : 'สกิลแปลงร่าง (Seraph · 4)'}</span>
                </button>
              </div>

              {feedback && (
                <div
                  role="status"
                  aria-live="polite"
                  className={`rounded-lg border px-3 py-2 text-center text-xs font-extrabold ${
                    feedback.ok
                      ? 'border-emerald-400/65 bg-emerald-950/85 text-emerald-100'
                      : 'border-rose-400/65 bg-rose-950/85 text-rose-100'
                  }`}
                >
                  {feedback.text}
                </div>
              )}

              {/* Interactive Hotbar Dock (Drag-and-drop & Tap-to-assign) */}
              {onAssignHotbarSlot && (
                <div className="rounded-lg border border-amber-400/40 bg-stone-950/90 p-2.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-extrabold text-amber-200">
                      จัดแถบสกิลใช้งาน ({formTab === 'normal' ? 'สกิลหลัก 1–9' : 'สกิลแปลงร่าง 1–4'})
                      <span className="ml-1.5 text-[10px] font-medium text-amber-200/75">
                        {pendingSkillId ? 'แตะช่องที่ต้องการวางสกิล' : 'ลากวาง หรือกด "วางลงแถบ" แล้วแตะช่อง'}
                      </span>
                    </div>
                    {onResetSkillHotbars && (
                      <button
                        type="button"
                        onClick={() => {
                          onResetSkillHotbars();
                          setPendingSkillId(null);
                          setFeedback({ ok: true, text: 'รีเซ็ตแถบสกิลเป็นค่าเริ่มต้นแล้ว' });
                        }}
                        className="knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded px-3.5 py-1.5 text-[10.5px] font-extrabold text-amber-100"
                      >
                        <RotateCcw className="h-3 w-3" aria-hidden="true" />
                        <span>รีเซ็ตค่าเริ่มต้น</span>
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {activeBarSlots.map((slotSkillId, idx) => {
                      const slotSkill = getSkillById(slotSkillId);
                      const isTargetHighlight = Boolean(pendingSkillId);
                      return (
                        <button
                          key={idx}
                          type="button"
                          draggable={Boolean(slotSkill)}
                          onDragStart={(e) => {
                            if (!slotSkill) return;
                            const payload: SkillMasterDragPayload = { kind: 'slot', fromIndex: idx };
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
                                payload = JSON.parse(e.dataTransfer.getData('text/plain')) as SkillMasterDragPayload;
                              } catch {
                                payload = null;
                              }
                            }
                            setDragPayload(null);
                            if (!payload) return;
                            if (payload.kind === 'skill') {
                              onAssignHotbarSlot(characterClass, formTab, idx, payload.skillId);
                            } else if (payload.kind === 'slot' && onSwapHotbarSlots && payload.fromIndex !== idx) {
                              onSwapHotbarSlots(characterClass, formTab, payload.fromIndex, idx);
                            }
                          }}
                          onClick={() => {
                            if (pendingSkillId) {
                              onAssignHotbarSlot(characterClass, formTab, idx, pendingSkillId);
                              setPendingSkillId(null);
                            }
                          }}
                          title={slotSkill ? `[${idx + 1}] ${slotSkill.nameTh}` : `ช่องสกิลว่าง [${idx + 1}]`}
                          className={`knight-ornate-slot relative flex h-11 w-11 items-center justify-center rounded-[5px] p-[2px] ${
                            isTargetHighlight ? 'knight-ornate-slot-active ring-2 ring-amber-300' : ''
                          }`}
                        >
                          {slotSkill ? (
                            <SkillIconBadge icon={slotSkill.icon} alt={slotSkill.nameTh} className="h-full w-full" />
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
                {visibleSkills.map((sk) => {
                  const isSeraph = sk.form === 'seraph';
                  const isLearned = isSeraph || learnedSkills.includes(sk.id);
                  const levelMet = isSeraph || playerLevel >= sk.level;
                  const goldMet = isSeraph || playerGold >= sk.goldCost;
                  const canLearn = !isLearned && levelMet && goldMet;
                  const slotKey = sk.slotIndex + 1;
                  const isPendingAssign = pendingSkillId === sk.id;

                  const isCrimson = sk.vfxPreset.includes('crimson');
                  const isGold = sk.vfxPreset.includes('gold');
                  const borderAccent = isPendingAssign
                    ? 'border-amber-300 bg-amber-950/40 ring-1 ring-amber-300/70'
                    : isLearned
                      ? isSeraph
                        ? 'border-sky-400/50 bg-sky-950/20'
                        : 'border-emerald-400/50 bg-emerald-950/25'
                      : isCrimson
                        ? 'border-rose-400/45 bg-stone-950/85'
                        : isGold
                          ? 'border-amber-400/45 bg-stone-950/85'
                          : 'border-slate-400/35 bg-stone-950/85';

                  return (
                    <div
                      key={sk.id}
                      draggable={isLearned && Boolean(onAssignHotbarSlot)}
                      onDragStart={(e) => {
                        if (!isLearned) return;
                        const payload: SkillMasterDragPayload = { kind: 'skill', skillId: sk.id };
                        setDragPayload(payload);
                        e.dataTransfer.setData('text/plain', JSON.stringify(payload));
                        e.dataTransfer.effectAllowed = 'move';
                      }}
                      className={`flex flex-col justify-between gap-2 rounded-xl border p-2.5 transition-colors ${borderAccent}`}
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-amber-400/45 bg-stone-950">
                          <SkillIconBadge icon={sk.icon} alt={sk.nameTh} className="h-full w-full" />
                          <span className="font-display absolute bottom-0 right-0 rounded-tl bg-stone-950/90 px-1 text-[9px] font-black text-amber-200">
                            [{slotKey}]
                          </span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="rounded border border-sky-400/45 bg-sky-950/80 px-1.5 py-0.5 text-[9.5px] font-extrabold text-sky-200 tabular-nums">
                              {isSeraph ? 'แปลงร่าง' : `Lv.${sk.level}`}
                            </span>
                            <span className="truncate font-display text-xs font-extrabold text-amber-100">
                              {sk.nameTh}
                            </span>
                            {isLearned && onAssignHotbarSlot && (
                              <GripVertical className="ml-auto h-3.5 w-3.5 shrink-0 text-amber-300/60" aria-hidden="true" />
                            )}
                          </div>
                          <div className="mt-0.5 text-[10px] font-semibold text-amber-300/75">
                            {sk.name} · CD {sk.cooldown}s · ATK ×{sk.damageScale.toFixed(2)}
                          </div>
                          <p className="mt-1 text-[10.5px] leading-snug text-amber-100/80">
                            {sk.descTh}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
                        <div className="flex items-center gap-2 text-[10.5px] text-amber-200/80 tabular-nums">
                          <span className="inline-flex items-center gap-1">
                            <Swords className="h-3 w-3 text-amber-300" aria-hidden="true" />
                            <span>รัศมี {sk.aoeRadius}m</span>
                          </span>
                          {!isLearned && (
                            <span
                              className={`font-bold ${
                                goldMet ? 'text-amber-300' : 'text-rose-300'
                              }`}
                            >
                              {sk.goldCost === 0 ? 'ฟรี' : `${sk.goldCost.toLocaleString()} G`}
                            </span>
                          )}
                        </div>

                        {isLearned ? (
                          <div className="flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/60 bg-emerald-950/80 px-2 py-1 text-[10.5px] font-extrabold text-emerald-200">
                              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                              <span>{isSeraph ? 'พร้อมใช้ (R)' : 'เรียนแล้ว'}</span>
                            </span>
                            {onAssignHotbarSlot && (
                              <button
                                type="button"
                                onClick={() => setPendingSkillId((prev) => (prev === sk.id ? null : sk.id))}
                                className={`knight-btn knight-ornate-btn !min-h-[1.95rem] min-w-fit whitespace-nowrap rounded-lg px-3.5 py-1 text-[10.5px] font-extrabold text-amber-100 ${
                                  isPendingAssign ? 'knight-ornate-btn-active' : ''
                                }`}
                              >
                                {isPendingAssign ? 'ยกเลิก' : 'วางลงแถบ'}
                              </button>
                            )}
                          </div>
                        ) : !levelMet ? (
                          <span className="inline-flex items-center gap-1 rounded-lg border border-stone-600/70 bg-stone-900/90 px-2.5 py-1 text-[11px] font-bold text-stone-400">
                            <Lock className="h-3 w-3" aria-hidden="true" />
                            <span>ต้องการ Lv.{sk.level}</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canLearn}
                            onClick={() => handleLearn(sk)}
                            className={`knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[11px] font-extrabold ${
                              canLearn
                                ? 'knight-ornate-btn-active text-amber-50'
                                : 'cursor-not-allowed text-rose-200/70 opacity-60'
                            }`}
                          >
                            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {goldMet
                                ? `เรียนรู้ (${sk.goldCost.toLocaleString()} G)`
                                : 'ทองไม่พอ'}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </OrnateModalFrame>
        </div>
      </div>
    );
  },
);
