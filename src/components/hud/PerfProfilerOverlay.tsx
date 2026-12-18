import React from 'react';
import { Activity, Eye, Layers, Sparkles, Sun, X } from 'lucide-react';
import type { PerfSnapshot } from '../../game/GameEngine';
import type { GameSettings, QualityLevel } from '../../game/settings';

interface PerfProfilerOverlayProps {
  perf: PerfSnapshot;
  settings: GameSettings;
  onSettingsChange: (next: GameSettings) => void;
  onSetGrassCullDistance: (meters: number) => void;
  onSetGrassLodDistance: (meters: number) => void;
  onSetGrassEnabled: (enabled: boolean) => void;
  onClose: () => void;
}

const QUALITY_LEVELS: ReadonlyArray<{ id: QualityLevel; label: string }> = [
  { id: 'low', label: 'ต่ำ' },
  { id: 'medium', label: 'กลาง' },
  { id: 'high', label: 'สูง' },
];

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

export const PerfProfilerOverlay: React.FC<PerfProfilerOverlayProps> = React.memo(({
  perf,
  settings,
  onSettingsChange,
  onSetGrassCullDistance,
  onSetGrassLodDistance,
  onSetGrassEnabled,
  onClose,
}) => {
  const fpsColor =
    perf.fps >= 55 ? 'text-emerald-300' : perf.fps >= 38 ? 'text-amber-300' : 'text-rose-400';

  const cullPct =
    perf.grass.totalTufts > 0
      ? Math.round((perf.grass.culledTufts / perf.grass.totalTufts) * 100)
      : 0;

  return (
    <aside
      aria-label="3D Frame Debugger & Performance Profiler"
      onPointerDown={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed left-2 top-[clamp(96px,18dvh,148px)] z-30 w-[min(92vw,286px)] rounded-xl border border-amber-400/55 bg-[#120e0a]/92 p-2.5 text-[10px] text-amber-50 shadow-[0_12px_32px_rgba(0,0,0,0.85)] backdrop-blur-sm select-none"
    >
      {/* Header */}
      <div className="mb-1.5 flex items-center justify-between border-b border-amber-500/25 pb-1.5">
        <div className="flex items-center gap-1.5">
          <Activity className="h-3.5 w-3.5 text-amber-300" aria-hidden="true" />
          <span className="font-display text-[11px] font-extrabold tracking-wide text-amber-200">
            3D PROFILER / FRAME DEBUGGER
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิด Profiler"
          className="flex h-5 w-5 items-center justify-center rounded border border-amber-500/35 bg-black/50 text-amber-200 hover:border-amber-300"
        >
          <X className="h-3 w-3" />
        </button>
      </div>

      {/* Primary Metrics Grid */}
      <div className="grid grid-cols-3 gap-1 rounded-lg border border-amber-500/20 bg-black/45 p-1.5">
        <div>
          <div className="text-[9px] text-amber-200/70">FPS / Frame</div>
          <div className={`font-display text-xs font-extrabold tabular-nums ${fpsColor}`}>
            {perf.fps} <span className="text-[9px] text-amber-100/75">({perf.frameMs}ms)</span>
          </div>
        </div>
        <div>
          <div className="text-[9px] text-amber-200/70">Draw Calls</div>
          <div className="font-display text-xs font-extrabold text-sky-300 tabular-nums">
            {perf.drawCalls}
          </div>
        </div>
        <div>
          <div className="text-[9px] text-amber-200/70">Polygons (Tris)</div>
          <div className="font-display text-xs font-extrabold text-amber-200 tabular-nums">
            {formatCompact(perf.triangles)}
          </div>
        </div>
      </div>

      {/* Timing & Memory Row */}
      <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-0.5 rounded-lg border border-amber-500/20 bg-black/35 px-2 py-1 tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-amber-200/70">Render CPU:</span>
          <span className="font-bold text-amber-100">{perf.renderPassMs} ms</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-amber-200/70">GPU Time:</span>
          <span className="font-bold text-cyan-200">
            {perf.gpuMs !== null ? `${perf.gpuMs} ms` : 'Driver Hidden'}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-amber-200/70">Shaders / Batches:</span>
          <span className="font-bold text-amber-100">
            {perf.programs} / {perf.drawCalls}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-amber-200/70">Geo / Tex / DPR:</span>
          <span className="font-bold text-amber-100">
            {perf.geometries}/{perf.textures}/{perf.dpr}x
          </span>
        </div>
      </div>

      {/* Grass LOD, Culling & Shading Audit */}
      <div className="mt-1.5 rounded-lg border border-emerald-500/25 bg-emerald-950/20 px-2 py-1.5">
        <div className="mb-1 flex items-center justify-between">
          <span className="flex items-center gap-1 font-bold text-emerald-300">
            <Layers className="h-3 w-3" aria-hidden="true" />
            ระบบหญ้า LOD + Frustum Cull
          </span>
          <button
            type="button"
            onClick={() => onSetGrassEnabled(!perf.grass.enabled)}
            className={`rounded border px-1.5 py-0.5 text-[9px] font-bold ${
              perf.grass.enabled
                ? 'border-emerald-300/70 bg-emerald-500/25 text-emerald-100'
                : 'border-rose-400/50 bg-rose-500/20 text-rose-200'
            }`}
          >
            {perf.grass.enabled ? 'เปิดหญ้า' : 'ปิดหญ้า'}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9.5px] tabular-nums">
          <div className="flex justify-between">
            <span className="text-emerald-100/75">Near (16 tris):</span>
            <span className="font-bold text-emerald-200">{formatCompact(perf.grass.nearTufts)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-100/75">Far LOD (4 tris):</span>
            <span className="font-bold text-sky-200">{formatCompact(perf.grass.farTufts)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-100/75">Culled ({cullPct}%):</span>
            <span className="font-bold text-amber-200">{formatCompact(perf.grass.culledTufts)}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-emerald-100/75">Chunks / Calls:</span>
            <span className="font-bold text-emerald-100">
              {perf.grass.visibleChunks}/{perf.grass.totalChunks} ({perf.grass.grassDrawCalls})
            </span>
          </div>
          <div className="col-span-2 flex justify-between border-t border-emerald-500/20 pt-0.5">
            <span className="text-emerald-100/75">Grass Polygons + Wind Shader:</span>
            <span className="font-bold text-emerald-200">
              {formatCompact(perf.grass.grassTriangles)} tris · Lambert AO
            </span>
          </div>
        </div>

        {/* Live Cull & LOD Distance Sliders */}
        <div className="mt-1.5 space-y-1 border-t border-emerald-500/20 pt-1">
          <label className="flex items-center justify-between gap-2 text-[9px]">
            <span className="flex items-center gap-1 text-emerald-100/85">
              <Eye className="h-2.5 w-2.5 text-emerald-300" aria-hidden="true" />
              ระยะมองหญ้า: <b className="text-amber-200 tabular-nums">{perf.grass.cullDistanceM}m</b>
            </span>
            <input
              type="range"
              min={18}
              max={80}
              step={2}
              value={perf.grass.cullDistanceM || 38}
              onChange={(e) => onSetGrassCullDistance(Number(e.target.value))}
              className="h-1.5 w-24 accent-emerald-400"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[9px]">
            <span className="text-emerald-100/85">
              ระยะลดโพลีกอน (LOD): <b className="text-sky-200 tabular-nums">{perf.grass.lodDistanceM}m</b>
            </span>
            <input
              type="range"
              min={8}
              max={45}
              step={1}
              value={perf.grass.lodDistanceM || 18}
              onChange={(e) => onSetGrassLodDistance(Number(e.target.value))}
              className="h-1.5 w-24 accent-sky-400"
            />
          </label>
        </div>
      </div>

      {/* Lighting, Shadows & Quick Quality Controls */}
      <div className="mt-1.5 flex items-center justify-between rounded-lg border border-amber-500/20 bg-black/35 px-2 py-1 text-[9.5px] tabular-nums">
        <span className="flex items-center gap-1 text-amber-200/80">
          <Sun className="h-3 w-3 text-amber-300" aria-hidden="true" />
          Lights {perf.lightsCount} · Shadow {perf.shadowsEnabled ? `${perf.shadowMapRes}px` : 'Off'}
        </span>
        <button
          type="button"
          onClick={() => onSettingsChange({ ...settings, hdrEnabled: !settings.hdrEnabled })}
          className={`flex items-center gap-0.5 rounded border px-1.5 py-0.5 text-[9px] font-bold ${
            settings.hdrEnabled
              ? 'border-sky-300/70 bg-sky-500/20 text-sky-200'
              : 'border-stone-500/50 bg-stone-800/70 text-stone-300'
          }`}
        >
          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
          HDR {settings.hdrEnabled ? 'ON' : 'OFF'}
        </button>
      </div>

      <div className="mt-1.5 grid grid-cols-3 gap-1">
        {QUALITY_LEVELS.map((q) => {
          const active = settings.quality === q.id;
          return (
            <button
              key={q.id}
              type="button"
              onClick={() => onSettingsChange({ ...settings, quality: q.id })}
              className={`rounded border py-0.5 text-[9.5px] font-bold ${
                active
                  ? 'border-amber-200 bg-amber-400 text-stone-950'
                  : 'border-amber-500/30 bg-black/45 text-amber-200/80 hover:border-amber-300/70'
              }`}
            >
              กราฟิก: {q.label}
            </button>
          );
        })}
      </div>
    </aside>
  );
});
