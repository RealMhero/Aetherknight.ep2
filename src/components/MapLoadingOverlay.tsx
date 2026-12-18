import React, { useState } from 'react';
import {
  getFallbackWorldMap,
  MAP_BIOME_LABELS,
  MAP_SCENE_IMAGES,
  type MapBiome,
} from '../game/mapData';

interface MapLoadingOverlayProps {
  mapId: string;
  mapName?: string;
  biome?: MapBiome;
  progressPct: number;
  statusLabel: string;
}

export const MapLoadingOverlay: React.FC<MapLoadingOverlayProps> = ({
  mapId,
  mapName,
  biome,
  progressPct,
  statusLabel,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const fallback = getFallbackWorldMap(mapId);
  const resolvedName = mapName || fallback.name;
  const resolvedBiome = biome || fallback.biome;
  const sceneUrl = MAP_SCENE_IMAGES[mapId] || MAP_SCENE_IMAGES[resolvedBiome];
  const clampedPct = Math.max(2, Math.min(100, Math.round(progressPct)));

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`กำลังโหลดแผนที่ ${resolvedName}`}
      className="pointer-events-auto fixed inset-0 z-50 flex flex-col justify-between overflow-hidden bg-[#07090e] text-amber-50"
    >
      {/* Full-bleed Map Scene Artwork */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_#1e293b_0%,_#07090e_78%)]">
        {!imgFailed && sceneUrl && (
          <img
            src={sceneUrl}
            alt={`ฉากแผนที่ ${resolvedName}`}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover object-center opacity-85"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070b] via-[#07090e]/35 to-[#05070b]/65" />
      </div>

      {/* Top Subtle Map Header */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-5 sm:px-10 sm:pt-7">
        <span className="font-display text-xs font-bold tracking-[0.28em] text-amber-200/80 uppercase">
          AETHERKNIGHT
        </span>
        <span className="text-xs font-medium text-amber-100/75">
          กำลังเดินทางเข้าสู่พื้นที่
        </span>
      </div>

      {/* Center-Lower Map Name Showcase */}
      <div className="relative z-10 mx-auto my-auto flex max-w-3xl flex-col items-center px-6 text-center">
        <p className="text-xs font-medium tracking-wider text-sky-200/90 sm:text-sm">
          {MAP_BIOME_LABELS[resolvedBiome]}
        </p>
        <h2 className="font-display mt-2 text-[clamp(28px,5vw,54px)] font-extrabold tracking-wide text-amber-100 drop-shadow-[0_6px_24px_rgba(0,0,0,0.95)]">
          {resolvedName}
        </h2>
      </div>

      {/* Steady Bottom File-Fetch Info & Linear Progress Line */}
      <div className="relative z-10 w-full bg-gradient-to-t from-[#04060a]/95 via-[#04060a]/80 to-transparent px-6 pt-8 pb-5 sm:px-10 sm:pb-7">
        <div className="mx-auto max-w-5xl">
          <div className="mb-2 flex items-center justify-between gap-4 text-xs text-amber-100/90 sm:text-sm">
            <span className="truncate font-medium">{statusLabel}</span>
            <span className="font-display shrink-0 font-bold text-amber-300 tabular-nums">
              {clampedPct}%
            </span>
          </div>
          <div
            role="progressbar"
            aria-valuenow={clampedPct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="ความคืบหน้าการดึงไฟล์แผนที่"
            className="h-1.5 w-full overflow-hidden rounded-full bg-white/15"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-sky-400 via-amber-300 to-amber-500 transition-[width] duration-300 ease-out"
              style={{ width: `${clampedPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
