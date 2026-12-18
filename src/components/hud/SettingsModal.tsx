import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Coins,
  Crown,
  Flame,
  LogOut,
  Maximize2,
  Minimize2,
  PackagePlus,
  Sparkles,
  TrendingUp,
  Users,
  Volume2,
  VolumeX,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BAG_ITEM_DEFS, type BagItemId } from '../../game/inventory';
import { MAX_PLAYER_LEVEL } from '../../game/progression';
import { type GameSettings, type QualityLevel } from '../../game/settings';
import { soundManager } from '../../game/soundManager';
import { OrnateModalFrame } from './OrnateModalFrame';

const QUALITY_OPTIONS: ReadonlyArray<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'ต่ำ' },
  { id: 'medium', label: 'กลาง' },
  { id: 'high', label: 'สูง' },
];

interface SettingsModalProps {
  zoomMultiplier: number;
  muted: boolean;
  isFullscreen: boolean;
  settings: GameSettings;
  onClose: () => void;
  onSettingsChange: (next: GameSettings) => void;
  onZoomStep: (delta: number) => void;
  onSetZoom: (mult: number) => void;
  onToggleMute: () => void;
  onToggleFullscreen: () => void;
  onSwitchCharacter?: () => void;
  onSwitchAccount?: () => void;
  isGmAccount?: boolean;
  playerLevel?: number;
  playerGold?: number;
  onGmAddLevels?: (delta: number) => void;
  onGmSetLevel?: (level: number) => void;
  onGmAddGold?: (amount: number) => void;
  onGmSpawnAllItems?: () => void;
  onGmSpawnItem?: (itemId: BagItemId, qty: number) => void;
  onGmMaxUpgrades?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = React.memo(({
  zoomMultiplier,
  muted,
  isFullscreen,
  settings,
  onClose,
  onSettingsChange,
  onZoomStep,
  onSetZoom,
  onToggleMute,
  onToggleFullscreen,
  onSwitchCharacter,
  onSwitchAccount,
  isGmAccount = false,
  playerLevel = 1,
  playerGold = 0,
  onGmAddLevels,
  onGmSetLevel,
  onGmAddGold,
  onGmSpawnAllItems,
  onGmSpawnItem,
  onGmMaxUpgrades,
}) => {
  const [gmPanelOpen, setGmPanelOpen] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState<BagItemId>('hp_potion');
  const [spawnQty, setSpawnQty] = useState<number>(10);
  const [gmNotice, setGmNotice] = useState<string | null>(null);
  const gmNoticeTimerRef = useRef<number | null>(null);

  const notifyGm = (msg: string) => {
    if (gmNoticeTimerRef.current !== null) {
      window.clearTimeout(gmNoticeTimerRef.current);
    }
    setGmNotice(msg);
    gmNoticeTimerRef.current = window.setTimeout(() => {
      setGmNotice(null);
      gmNoticeTimerRef.current = null;
    }, 2400);
  };

  useEffect(() => {
    return () => {
      if (gmNoticeTimerRef.current !== null) {
        window.clearTimeout(gmNoticeTimerRef.current);
      }
    };
  }, []);

  const allItems = useMemo(() => Object.values(BAG_ITEM_DEFS), []);
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const cycleZoomStep = () => {
    if (zoomMultiplier < 0.8) onSetZoom(1.0);
    else if (zoomMultiplier < 1.7) onSetZoom(2.0);
    else if (zoomMultiplier < 2.8) onSetZoom(3.0);
    else if (zoomMultiplier < 4.5) onSetZoom(5.0);
    else onSetZoom(0.6);
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-2 sm:p-4"
      onPointerDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      {gmNotice && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed left-1/2 top-[clamp(14px,3.5dvh,32px)] z-50 max-w-[min(92vw,520px)] -translate-x-1/2 rounded-lg border border-red-400/80 bg-red-950/95 px-4 py-2 text-center text-xs font-extrabold text-red-100 shadow-[0_12px_30px_rgba(0,0,0,0.85)]"
        >
          {gmNotice}
        </div>
      )}
      <div role="dialog" aria-modal="true" aria-labelledby="settings-heading" className="w-[min(95vw,540px)]">
        <OrnateModalFrame
          title="ตั้งค่าเกม"
          headingId="settings-heading"
          onClose={onClose}
          className="w-full"
          bodyClassName="max-h-[72dvh] overflow-y-auto"
        >
          <div className="grid grid-cols-1 gap-3 landscape:grid-cols-2 sm:grid-cols-2">
            {/* Left Column: Camera, Sound/Fullscreen, Quality & Sign Out */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-amber-200">มุมกล้อง (ซูม ×5)</span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onZoomStep(-0.5)}
                    aria-label="ซูมเข้า"
                    className="knight-btn knight-ornate-btn flex !h-9 !w-9 !min-h-0 !min-w-0 items-center justify-center rounded !p-0 text-amber-100"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleZoomStep}
                    aria-label="ระดับซูม"
                    className="knight-btn knight-ornate-btn flex !h-9 !min-h-0 min-w-[3.25rem] items-center justify-center rounded px-3 !py-0 text-[11px] font-bold text-amber-100 tabular-nums"
                  >
                    <span className="font-display">{zoomMultiplier.toFixed(1)}×</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onZoomStep(0.5)}
                    aria-label="ซูมออก"
                    className="knight-btn knight-ornate-btn flex !h-9 !w-9 !min-h-0 !min-w-0 items-center justify-center rounded !p-0 text-amber-100"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-pressed={!muted}
                  className={`knight-btn knight-ornate-btn flex w-full min-w-fit flex-row items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-semibold ${
                    !muted
                      ? 'knight-ornate-btn-active text-amber-100'
                      : 'text-stone-300 opacity-75'
                  }`}
                >
                  {muted ? <VolumeX className="h-3.5 w-3.5 shrink-0" /> : <Volume2 className="h-3.5 w-3.5 shrink-0" />}
                  <span>{muted ? 'ปิดเสียง' : 'เสียง'}</span>
                </button>

                <button
                  type="button"
                  onClick={onToggleFullscreen}
                  className={`knight-btn knight-ornate-btn flex w-full min-w-fit flex-row items-center justify-center gap-1.5 whitespace-nowrap rounded-md px-3.5 py-2 text-[11px] font-semibold ${
                    isFullscreen
                      ? 'knight-ornate-btn-active text-amber-50'
                      : 'text-amber-100'
                  }`}
                >
                  {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                  <span>เต็มจอ</span>
                </button>
              </div>

              {/* Master / BGM / SFX Volume Sliders */}
              <div
                className={`space-y-1.5 rounded-lg border border-amber-500/25 bg-black/35 px-2.5 py-2 transition-opacity ${
                  muted ? 'opacity-55' : 'opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-[10.5px]">
                  <label htmlFor="vol-master" className="font-bold text-amber-200">
                    เสียงหลัก (Master)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-master"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.masterVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setMasterVolume(v);
                    onSettingsChange({ ...settings, masterVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                  <label htmlFor="vol-bgm" className="font-bold text-amber-200">
                    เพลงฉาก (BGM)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.bgmVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-bgm"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.bgmVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setBgmVolume(v);
                    onSettingsChange({ ...settings, bgmVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />

                <div className="flex items-center justify-between gap-2 pt-0.5 text-[10.5px]">
                  <label htmlFor="vol-sfx" className="font-bold text-amber-200">
                    เสียงเอฟเฟค (SFX)
                  </label>
                  <span className="font-display font-bold tabular-nums text-amber-100">
                    {Math.round(settings.sfxVolume * 100)}%
                  </span>
                </div>
                <input
                  id="vol-sfx"
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.sfxVolume}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    soundManager.setSfxVolume(v);
                    onSettingsChange({ ...settings, sfxVolume: v });
                  }}
                  className="h-1.5 w-full cursor-pointer accent-amber-400"
                />
              </div>

              {/* Quality (Effects & Grass) */}
              <div className="border-t border-amber-500/25 pt-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold text-amber-200">คุณภาพของเกม</span>
                  <span className="text-[10px] text-amber-200/70">ต่ำปิดหญ้า · เอฟเฟค</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {QUALITY_OPTIONS.map((opt) => {
                    const active = settings.quality === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onSettingsChange({ ...settings, quality: opt.id })}
                        aria-pressed={active}
                        className={`knight-btn knight-ornate-btn w-full min-w-fit whitespace-nowrap rounded-md px-3 py-2 text-xs font-bold ${
                          active
                            ? 'knight-ornate-btn-active text-amber-50 shadow'
                            : 'text-amber-200/80'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Right Column: Performance Toggles & Switch Account */}
            <div className="flex flex-col justify-between space-y-2.5">
              <div className="space-y-1.5">
                <button
                  type="button"
                  role="switch"
                  aria-checked={!settings.hdrEnabled}
                  onClick={() => onSettingsChange({ ...settings, hdrEnabled: !settings.hdrEnabled })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิด HDR</div>
                    <div className="text-[10px] text-amber-200/70">ลดภาระแสง Bloom</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      !settings.hdrEnabled
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        !settings.hdrEnabled ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.freezeScenery}
                  onClick={() => onSettingsChange({ ...settings, freezeScenery: !settings.freezeScenery })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">ปิดการเคลื่อนไหวของฉาก</div>
                    <div className="text-[10px] text-amber-200/70">หยุดหญ้า ต้นไม้ เมฆ</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.freezeScenery
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.freezeScenery ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={settings.showProfiler}
                  onClick={() => onSettingsChange({ ...settings, showProfiler: !settings.showProfiler })}
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-black/40 px-2.5 py-1.5 text-left hover:border-amber-400/60"
                >
                  <div>
                    <div className="text-xs font-bold text-amber-100">เครื่องมือวัดสเปค 3D (Profiler)</div>
                    <div className="text-[10px] text-amber-200/70">Draw Call · Polygon · LOD หญ้า</div>
                  </div>
                  <span
                    aria-hidden="true"
                    className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                      settings.showProfiler
                        ? 'border-emerald-300 bg-emerald-500/80'
                        : 'border-amber-500/40 bg-stone-800'
                    }`}
                  >
                    <span
                      className={`inline-block h-3.5 w-3.5 rounded-full bg-white shadow transition-transform ${
                        settings.showProfiler ? 'translate-x-4' : 'translate-x-0.5'
                      }`}
                    />
                  </span>
                </button>
              </div>

              {isGmAccount && (
                <div className="border-t border-red-500/40 pt-2">
                  <button
                    type="button"
                    onClick={() => setGmPanelOpen((prev) => !prev)}
                    aria-expanded={gmPanelOpen}
                    className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-black text-red-200 shadow-[0_0_16px_rgba(239,68,68,0.35)]"
                  >
                    <Crown className="h-3.5 w-3.5 shrink-0 text-red-200" aria-hidden="true" />
                    <span>{gmPanelOpen ? 'ซ่อนคำสั่ง GM' : 'คำสั่ง GM (เสกของ/อัพเลเวล)'}</span>
                  </button>
                </div>
              )}

              {(onSwitchCharacter || onSwitchAccount) && (
                <div className="space-y-1.5 border-t border-amber-500/25 pt-2">
                  {onSwitchCharacter && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchCharacter();
                      }}
                      className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-sky-100 shadow"
                    >
                      <Users className="h-3.5 w-3.5 shrink-0 text-sky-300" aria-hidden="true" />
                      <span>เปลี่ยนตัวละคร (เลือกสล็อต)</span>
                    </button>
                  )}
                  {onSwitchAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onSwitchAccount();
                      }}
                      className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-2 rounded-lg px-4 py-2 text-xs font-extrabold text-rose-100 shadow"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0 text-rose-300" aria-hidden="true" />
                      <span>สลับบัญชี (กลับหน้าเข้าสู่ระบบ)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {isGmAccount && gmPanelOpen && (
            <div className="mt-3 space-y-2.5 rounded-xl border border-red-500/65 bg-gradient-to-b from-red-950/80 to-stone-950/95 p-3 shadow-[0_0_24px_rgba(239,68,68,0.28)]">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/35 pb-1.5">
                <span className="flex items-center gap-1.5 text-xs font-black text-red-300">
                  <Crown className="h-4 w-4 text-red-400" aria-hidden="true" />
                  <span>แผงควบคุม Super GM (sova2519@gmail.com)</span>
                </span>
                <span className="font-display text-[11px] font-bold text-red-200 tabular-nums">
                  Lv.{playerLevel}/{MAX_PLAYER_LEVEL} · {playerGold.toLocaleString()} G
                </span>
              </div>

              {/* Level Controls */}
              <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    onGmAddLevels?.(1);
                    notifyGm('เพิ่มเลเวล +1 เรียบร้อยแล้ว');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-red-100"
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+1 เลเวล</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddLevels?.(5);
                    notifyGm('เพิ่มเลเวล +5 เรียบร้อยแล้ว');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-red-100"
                >
                  <TrendingUp className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+5 เลเวล</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmSetLevel?.(MAX_PLAYER_LEVEL);
                    notifyGm(`ปรับระดับเป็น Lv.${MAX_PLAYER_LEVEL} MAX แล้ว`);
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-black text-amber-100 shadow"
                >
                  <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Lv.{MAX_PLAYER_LEVEL} MAX</span>
                </button>
              </div>

              {/* Gold Controls */}
              <div className="grid grid-cols-1 gap-1.5 min-[420px]:grid-cols-3">
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(100000);
                    notifyGm('เสกเงิน +100,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-amber-100"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+100K G</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(1000000);
                    notifyGm('เสกเงิน +1,000,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-extrabold text-amber-100"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>+1M G</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmAddGold?.(10000000);
                    notifyGm('เติมเงินสูงสุด 10,000,000 G เรียบร้อย');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full min-w-fit items-center justify-center gap-1 whitespace-nowrap rounded-md px-3 py-2 text-[11px] font-black text-amber-50"
                >
                  <Coins className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>MAX 10M G</span>
                </button>
              </div>

              {/* Bulk Item & Upgrade Spawners */}
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => {
                    onGmSpawnAllItems?.();
                    notifyGm('เสกไอเทม ยา หินตีบวก และชุดเซ็ตทั้งหมดในเกมเรียบร้อยแล้ว!');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-black text-amber-50 shadow"
                >
                  <PackagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>เสกไอเทมทั้งหมดในเกม</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onGmMaxUpgrades?.();
                    notifyGm('ตีบวกอุปกรณ์ทั้งหมด +15 MAX เรียบร้อยแล้ว!');
                  }}
                  className="knight-btn knight-ornate-btn knight-ornate-btn-active flex min-w-fit items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-4 py-2 text-[11px] font-black text-rose-100 shadow"
                >
                  <Flame className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>ตีบวกอุปกรณ์ทั้งหมด +15</span>
                </button>
              </div>

              {/* Single Item Spawner */}
              <div className="space-y-1.5 border-t border-red-500/30 pt-2">
                <label htmlFor="gm-item-select" className="block text-[10.5px] font-bold text-red-200">
                  เสกไอเทมเฉพาะชิ้น (เลือกจากไอเทมทั้งหมด {allItems.length} รายการ)
                </label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <select
                    id="gm-item-select"
                    value={selectedItemId}
                    onChange={(e) => setSelectedItemId(e.target.value as BagItemId)}
                    className="min-w-0 flex-1 rounded-md border border-red-400/55 bg-stone-950 px-2 py-1.5 text-[11px] font-semibold text-amber-100 focus:border-red-300 focus:outline-none"
                  >
                    {allItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.nameTh}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="จำนวนที่เสก"
                    value={spawnQty}
                    onChange={(e) => setSpawnQty(Number(e.target.value))}
                    className="w-16 rounded-md border border-red-400/55 bg-stone-950 px-1.5 py-1.5 text-[11px] font-bold text-amber-100 focus:border-red-300 focus:outline-none"
                  >
                    <option value={1}>×1</option>
                    <option value={10}>×10</option>
                    <option value={99}>×99</option>
                    <option value={999}>×999</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      onGmSpawnItem?.(selectedItemId, spawnQty);
                      const def = BAG_ITEM_DEFS[selectedItemId];
                      notifyGm(`เสก "${def?.nameTh ?? selectedItemId}" ×${spawnQty} แล้ว`);
                    }}
                    className="knight-btn knight-ornate-btn knight-ornate-btn-active min-w-fit shrink-0 whitespace-nowrap rounded-md px-4 py-2 text-[11px] font-black text-amber-50"
                  >
                    เสกเลย
                  </button>
                </div>
              </div>
            </div>
          )}
        </OrnateModalFrame>
      </div>
    </div>
  );
});
