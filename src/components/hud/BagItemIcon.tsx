import React, { useState } from 'react';
import {
  BAG_ITEM_DEFS,
  type BagItemId,
  getSetPieceIconPath,
  parseGearPieceItemId,
  type SetPieceKey,
} from '../../game/inventory';
import type { ArmorSetTier } from '../../game/progression';
import type { CharacterClass } from '../../game/mapData';
import {
  getAssassinPieceIconSpec,
  getBowIconSpec,
  getElfArmorIconSpec,
  getElfPieceIconSpec,
  getMagePieceIconSpec,
  getOrbIconSpec,
  ProcessedIcon,
  type SpriteIconSpec,
} from '../../utils/iconProcessor';
import {
  DIVINE_ELIXIR_ICON_URL,
  getAssetFileName,
  reportAssetFailure,
  resolveAssetUrl,
  TRANSFORM_SCROLL_ICON_URL,
} from '../../config/assetManifest';

interface BagItemIconProps {
  itemId: BagItemId;
  equippedSet?: ArmorSetTier;
  characterClass?: CharacterClass;
  className?: string;
}

const EQUIP_ICON_PIECE: Partial<Record<BagItemId, SetPieceKey>> = {
  knight_helm: 'helm',
  silver_plate_armor: 'armor',
  knight_gauntlets: 'arms',
  knight_greaves: 'boots',
  lion_ring: 'ring',
  aether_pendant: 'neck',
  knight_sword_set: 'sword',
  celestial_bow: 'bow',
  mystic_orb: 'orb',
};

const MAGE_TIER_PALETTE: Record<
  ArmorSetTier,
  {
    core: string;
    mid: string;
    outer: string;
    rune: string;
    cloth: string;
    clothDark: string;
    trim: string;
    shaft: string;
  }
> = {
  lv1: {
    core: '#f3e8ff',
    mid: '#a855f7',
    outer: '#3b0764',
    rune: '#e9d5ff',
    cloth: '#581c87',
    clothDark: '#2e1065',
    trim: '#cbd5e1',
    shaft: '#5c4033',
  },
  lv10: {
    core: '#e0f2fe',
    mid: '#8b5cf6',
    outer: '#1e1b4b',
    rune: '#a5b4fc',
    cloth: '#4338ca',
    clothDark: '#1e1b4b',
    trim: '#93c5fd',
    shaft: '#4c3266',
  },
  lv20: {
    core: '#fae8ff',
    mid: '#c026d3',
    outer: '#4a044e',
    rune: '#f0abfc',
    cloth: '#86198f',
    clothDark: '#4a044e',
    trim: '#f5d0fe',
    shaft: '#581c87',
  },
  lv30: {
    core: '#ede9fe',
    mid: '#9333ea',
    outer: '#2e1065',
    rune: '#fde047',
    cloth: '#6d28d9',
    clothDark: '#2e1065',
    trim: '#fbbf24',
    shaft: '#4c1d95',
  },
  lv40: {
    core: '#fef3c7',
    mid: '#a855f7',
    outer: '#1e1b4b',
    rune: '#fbbf24',
    cloth: '#5b21b6',
    clothDark: '#17153b',
    trim: '#fcd34d',
    shaft: '#312e81',
  },
  lv50: {
    core: '#fffbeb',
    mid: '#e879f9',
    outer: '#2a0845',
    rune: '#fde047',
    cloth: '#7e22ce',
    clothDark: '#1a0533',
    trim: '#fef08a',
    shaft: '#4a154b',
  },
};

const MysticStaffSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = MAGE_TIER_PALETTE[tier] ?? MAGE_TIER_PALETTE.lv1;
  const gemGradId = `staffGemGrad_${tier}`;
  const auraGradId = `staffAuraGrad_${tier}`;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <defs>
        <radialGradient id={gemGradId} cx="40%" cy="35%" r="58%">
          <stop offset="0%" stopColor={palette.core} />
          <stop offset="55%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.outer} />
        </radialGradient>
        <radialGradient id={auraGradId} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={palette.rune} stopOpacity="0.6" />
          <stop offset="100%" stopColor={palette.mid} stopOpacity="0" />
        </radialGradient>
      </defs>
      {/* Arcane halo behind staff crown */}
      <circle cx="33.5" cy="14.5" r="11.5" fill={`url(#${auraGradId})`} />
      {/* Staff wooden/runed shaft */}
      <path d="M8.5 39.5L28.5 19.5" stroke={palette.outer} strokeWidth="5.2" strokeLinecap="round" />
      <path d="M8.5 39.5L28.5 19.5" stroke={palette.shaft} strokeWidth="3.2" strokeLinecap="round" />
      <path d="M13 35L18 30M21 27L25 23" stroke={palette.trim} strokeWidth="1.2" strokeLinecap="round" opacity="0.85" />
      {/* Butt cap */}
      <circle cx="8" cy="40" r="2.2" fill={palette.trim} stroke={palette.outer} strokeWidth="1" />
      {/* Ornate crescent cradle */}
      <path
        d="M24.5 15.5C25.5 21.5 29.5 24 35 23.5C29.8 22.3 27.6 19.2 27.8 14.5L29.5 17.5"
        stroke={palette.trim}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M26.5 18.5C25.2 12.2 28.8 7.5 35.5 6.8C30.8 9.2 29.4 12.6 31.2 16.5"
        stroke={palette.trim}
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <path d="M27.2 20.8L30.2 17.8" stroke={palette.rune} strokeWidth="2.4" strokeLinecap="round" />
      {/* Crystal orb mounted in staff head */}
      <circle cx="34" cy="14" r="6.2" fill={`url(#${gemGradId})`} stroke={palette.rune} strokeWidth="1.4" />
      <path d="M34 8.2L35.4 12.6L39.8 14L35.4 15.4L34 19.8L32.6 15.4L28.2 14L32.6 12.6L34 8.2Z" fill="#ffffff" opacity="0.88" />
      {/* Floating sparks */}
      <circle cx="24" cy="9.5" r="1.1" fill={palette.rune} opacity="0.85" />
      <circle cx="41.5" cy="19.5" r="1" fill={palette.core} opacity="0.85" />
    </svg>
  );
};

const MageHelmSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = MAGE_TIER_PALETTE[tier] ?? MAGE_TIER_PALETTE.lv1;
  const gradId = `mageHelmGrad_${tier}`;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="24" y1="6" x2="24" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.mid} />
          <stop offset="55%" stopColor={palette.cloth} />
          <stop offset="100%" stopColor={palette.clothDark} />
        </linearGradient>
      </defs>
      {/* Arcane pointed hat / diadem */}
      <path
        d="M24 6L31 19L35 28L13 28L17 19L24 6Z"
        fill={`url(#${gradId})`}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Brim / arcane crest */}
      <path
        d="M7 31.5C13 26.5 35 26.5 41 31.5C35 35.5 13 35.5 7 31.5Z"
        fill={palette.clothDark}
        stroke={palette.trim}
        strokeWidth="1.7"
      />
      {/* Rune band + glowing brow gem */}
      <path d="M15 26.5H33" stroke={palette.rune} strokeWidth="1.5" />
      <polygon points="24,18.5 27.2,23.5 24,28.5 20.8,23.5" fill={palette.core} stroke={palette.trim} strokeWidth="1.2" />
      <circle cx="13.5" cy="15" r="1.1" fill={palette.rune} opacity="0.8" />
      <circle cx="35" cy="14" r="1.2" fill={palette.core} opacity="0.8" />
    </svg>
  );
};

const MageArmorSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = MAGE_TIER_PALETTE[tier] ?? MAGE_TIER_PALETTE.lv1;
  const gradId = `mageRobeGrad_${tier}`;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="24" y1="8" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.cloth} />
          <stop offset="100%" stopColor={palette.clothDark} />
        </linearGradient>
      </defs>
      {/* High arcane collar & shoulder mantle */}
      <path
        d="M15 9L24 14L33 9L40 16L36 23L33 21L35 41H13L15 21L12 23L8 16L15 9Z"
        fill={`url(#${gradId})`}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Gold/rune trim lapel */}
      <path d="M18 11L24 23L30 11" stroke={palette.rune} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      {/* Belt & hanging mystic stole */}
      <path d="M15 27H33" stroke={palette.trim} strokeWidth="2" />
      <path d="M21 27L20 40M27 27L28 40" stroke={palette.rune} strokeWidth="1.3" opacity="0.85" />
      {/* Chest arcane core */}
      <polygon points="24,16.5 27,20.5 24,24.5 21,20.5" fill={palette.core} stroke={palette.trim} strokeWidth="1.1" />
    </svg>
  );
};

const MageArmsSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = MAGE_TIER_PALETTE[tier] ?? MAGE_TIER_PALETTE.lv1;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      {/* Left cuff */}
      <path
        d="M9 21L17 13L22 20L15 35L8 31L9 21Z"
        fill={palette.cloth}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Right cuff */}
      <path
        d="M39 21L31 13L26 20L33 35L40 31L39 21Z"
        fill={palette.clothDark}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M10.5 25.5L18.5 18.5" stroke={palette.rune} strokeWidth="1.4" strokeLinecap="round" />
      <path d="M37.5 25.5L29.5 18.5" stroke={palette.rune} strokeWidth="1.4" strokeLinecap="round" />
      <circle cx="13.5" cy="28" r="2.2" fill={palette.core} stroke={palette.trim} strokeWidth="1" />
      <circle cx="34.5" cy="28" r="2.2" fill={palette.core} stroke={palette.trim} strokeWidth="1" />
    </svg>
  );
};

const MageBootsSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = MAGE_TIER_PALETTE[tier] ?? MAGE_TIER_PALETTE.lv1;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      {/* Left boot */}
      <path
        d="M11 12H20V31L23 36H10V28L11 12Z"
        fill={palette.cloth}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Right boot */}
      <path
        d="M28 12H37L38 28V36H25L28 31V12Z"
        fill={palette.clothDark}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Arcane cuffs & toe runes */}
      <path d="M11 17H20M28 17H37" stroke={palette.rune} strokeWidth="1.5" />
      <circle cx="15.5" cy="24" r="1.8" fill={palette.core} />
      <circle cx="32.5" cy="24" r="1.8" fill={palette.core} />
    </svg>
  );
};

function renderMageGearSvg(piece: SetPieceKey, tier: ArmorSetTier, className: string): React.ReactNode | null {
  switch (piece) {
    case 'orb':
      return (
        <ProcessedIcon
          spec={getOrbIconSpec(tier)}
          alt="คฑาเวทย์เมจ"
          className={className}
          fallback={<MysticStaffSvg tier={tier} className={className} />}
        />
      );
    case 'helm':
      return <MageHelmSvg tier={tier} className={className} />;
    case 'armor':
      return <MageArmorSvg tier={tier} className={className} />;
    case 'arms':
      return <MageArmsSvg tier={tier} className={className} />;
    case 'boots':
      return <MageBootsSvg tier={tier} className={className} />;
    default:
      return null;
  }
}

const ASSASSIN_TIER_PALETTE: Record<
  ArmorSetTier,
  {
    core: string;
    edge: string;
    crimson: string;
    dark: string;
    trim: string;
    shadow: string;
  }
> = {
  lv1: {
    core: '#fecdd3',
    edge: '#cbd5e1',
    crimson: '#dc2626',
    dark: '#09090b',
    trim: '#94a3b8',
    shadow: '#27272a',
  },
  lv10: {
    core: '#fda4af',
    edge: '#e2e8f0',
    crimson: '#e11d48',
    dark: '#09090b',
    trim: '#cbd5e1',
    shadow: '#3f1522',
  },
  lv20: {
    core: '#fb7185',
    edge: '#f1f5f9',
    crimson: '#dc2626',
    dark: '#09090b',
    trim: '#fda4af',
    shadow: '#4c0519',
  },
  lv30: {
    core: '#fef08a',
    edge: '#f8fafc',
    crimson: '#dc2626',
    dark: '#09090b',
    trim: '#fb7185',
    shadow: '#450a0a',
  },
  lv40: {
    core: '#fef3c7',
    edge: '#f8fafc',
    crimson: '#ef4444',
    dark: '#050507',
    trim: '#f43f5e',
    shadow: '#7f1d1d',
  },
  lv50: {
    core: '#fffbeb',
    edge: '#ffffff',
    crimson: '#f43f5e',
    dark: '#050507',
    trim: '#fbbf24',
    shadow: '#991b1b',
  },
};

const AssassinDaggerSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = ASSASSIN_TIER_PALETTE[tier] ?? ASSASSIN_TIER_PALETTE.lv1;
  const gradA = `assDaggerBladeA_${tier}`;
  const gradB = `assDaggerBladeB_${tier}`;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradA} x1="10" y1="38" x2="39" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.dark} />
          <stop offset="55%" stopColor={palette.crimson} />
          <stop offset="100%" stopColor={palette.edge} />
        </linearGradient>
        <linearGradient id={gradB} x1="38" y1="38" x2="9" y2="9" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.dark} />
          <stop offset="55%" stopColor={palette.shadow} />
          <stop offset="100%" stopColor={palette.edge} />
        </linearGradient>
      </defs>
      {/* Crimson shadow aura */}
      <circle cx="24" cy="24" r="16" fill={palette.crimson} opacity="0.14" />
      {/* Back left-pointing curved dagger */}
      <path
        d="M33 32L14 14L9 8L17 11L35 29L33 32Z"
        fill={`url(#${gradB})`}
        stroke={palette.trim}
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
      <path d="M31 33L37 39" stroke={palette.crimson} strokeWidth="2.8" strokeLinecap="round" />
      <path d="M29 34L35 28" stroke={palette.trim} strokeWidth="2.2" strokeLinecap="round" />
      {/* Front right-pointing crimson twin dagger */}
      <path
        d="M15 32L34 14L40 8L31 11L13 29L15 32Z"
        fill={`url(#${gradA})`}
        stroke={palette.core}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M18 28L36 11" stroke={palette.core} strokeWidth="1.1" opacity="0.85" />
      <path d="M17 33L11 39" stroke={palette.crimson} strokeWidth="3" strokeLinecap="round" />
      <path d="M19 34L13 28" stroke={palette.trim} strokeWidth="2.3" strokeLinecap="round" />
      <circle cx="24" cy="22.5" r="2.1" fill={palette.core} stroke={palette.crimson} strokeWidth="1.1" />
    </svg>
  );
};

const AssassinHelmSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = ASSASSIN_TIER_PALETTE[tier] ?? ASSASSIN_TIER_PALETTE.lv1;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      {/* Shadow hood & wolf-ear crest */}
      <path
        d="M12 20L15 8L21 15H27L33 8L36 20L38 35L24 41L10 35L12 20Z"
        fill={palette.dark}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Crimson face mask */}
      <path
        d="M14 27L24 31L34 27L31 37L24 40L17 37L14 27Z"
        fill={palette.shadow}
        stroke={palette.crimson}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {/* Glowing crimson eyes */}
      <path d="M16.5 22L21.5 24L17 25.5L16.5 22Z" fill={palette.core} />
      <path d="M31.5 22L26.5 24L31 25.5L31.5 22Z" fill={palette.core} />
      <path d="M24 14L26.5 19H21.5L24 14Z" fill={palette.crimson} />
    </svg>
  );
};

const AssassinArmorSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = ASSASSIN_TIER_PALETTE[tier] ?? ASSASSIN_TIER_PALETTE.lv1;
  const gradId = `assArmorGrad_${tier}`;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={gradId} x1="24" y1="8" x2="24" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor={palette.shadow} />
          <stop offset="100%" stopColor={palette.dark} />
        </linearGradient>
      </defs>
      {/* Bladed shoulder mantle + dark shadow coat */}
      <path
        d="M14 9L24 13L34 9L41 16L36 23L33 21L36 41L24 37L12 41L15 21L12 23L7 16L14 9Z"
        fill={`url(#${gradId})`}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Crimson cross harness */}
      <path d="M16 14L32 30M32 14L16 30" stroke={palette.crimson} strokeWidth="2" strokeLinecap="round" />
      <path d="M15 29H33" stroke={palette.trim} strokeWidth="1.8" />
      <polygon points="24,18 27,22 24,26 21,22" fill={palette.core} stroke={palette.crimson} strokeWidth="1.1" />
    </svg>
  );
};

const AssassinArmsSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = ASSASSIN_TIER_PALETTE[tier] ?? ASSASSIN_TIER_PALETTE.lv1;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M9 22L17 12L22 19L16 36L8 31L9 22Z"
        fill={palette.dark}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M39 22L31 12L26 19L32 36L40 31L39 22Z"
        fill={palette.shadow}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Wrist claw blades */}
      <path d="M9 24L5 18M12 21L8 15" stroke={palette.edge} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M39 24L43 18M36 21L40 15" stroke={palette.edge} strokeWidth="1.6" strokeLinecap="round" />
      <path d="M12 28L18 22M36 28L30 22" stroke={palette.crimson} strokeWidth="1.7" strokeLinecap="round" />
    </svg>
  );
};

const AssassinBootsSvg: React.FC<{ tier: ArmorSetTier; className: string }> = ({ tier, className }) => {
  const palette = ASSASSIN_TIER_PALETTE[tier] ?? ASSASSIN_TIER_PALETTE.lv1;
  return (
    <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
      <path
        d="M11 11H20V31L24 37H10V27L11 11Z"
        fill={palette.dark}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M28 11H37L38 27V37H24L28 31V11Z"
        fill={palette.shadow}
        stroke={palette.trim}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M11 18L20 15M28 15L37 18" stroke={palette.crimson} strokeWidth="1.8" />
      <path d="M11 26L20 23M28 23L37 26" stroke={palette.crimson} strokeWidth="1.6" />
      <circle cx="15.5" cy="32.5" r="1.6" fill={palette.core} />
      <circle cx="32.5" cy="32.5" r="1.6" fill={palette.core} />
    </svg>
  );
};

function renderAssassinGearSvg(piece: SetPieceKey, tier: ArmorSetTier, className: string): React.ReactNode | null {
  switch (piece) {
    case 'dagger':
      return <AssassinDaggerSvg tier={tier} className={className} />;
    case 'helm':
      return <AssassinHelmSvg tier={tier} className={className} />;
    case 'armor':
      return <AssassinArmorSvg tier={tier} className={className} />;
    case 'arms':
      return <AssassinArmsSvg tier={tier} className={className} />;
    case 'boots':
      return <AssassinBootsSvg tier={tier} className={className} />;
    default:
      return null;
  }
}

const RemoteBagIcon: React.FC<{
  logicalPath: string;
  alt?: string;
  className: string;
  fallback?: React.ReactNode;
}> = ({ logicalPath, alt = '', className, fallback }) => {
  const [failed, setFailed] = useState(false);
  const resolved = resolveAssetUrl(logicalPath);

  if (failed && fallback) {
    return <>{fallback}</>;
  }

  return (
    <img
      src={resolved}
      alt={alt}
      referrerPolicy="no-referrer"
      draggable={false}
      onError={() => {
        reportAssetFailure({
          logicalPath,
          fileName: getAssetFileName(logicalPath),
          url: resolved,
          category: 'image',
          reason: `โหลดไอคอนไอเทม ${getAssetFileName(logicalPath)} ไม่สำเร็จ`,
        });
        setFailed(true);
      }}
      className={`${className} select-none object-contain`}
    />
  );
};

export const BagItemIcon: React.FC<BagItemIconProps> = React.memo(
  ({ itemId, equippedSet = 'lv1', characterClass = 'knight', className = 'h-full w-full' }) => {
    const parsedPiece = parseGearPieceItemId(itemId);
    if (parsedPiece) {
      if (parsedPiece.piece === 'dagger') {
        return (
          <ProcessedIcon
            spec={getAssassinPieceIconSpec('dagger', parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'กริชคู่แอสซิน'}
            className={className}
            fallback={<AssassinDaggerSvg tier={parsedPiece.tier} className={className} />}
          />
        );
      }
      if (
        characterClass === 'assassin' &&
        (parsedPiece.piece === 'helm' ||
          parsedPiece.piece === 'armor' ||
          parsedPiece.piece === 'arms' ||
          parsedPiece.piece === 'boots')
      ) {
        return (
          <ProcessedIcon
            spec={getAssassinPieceIconSpec(parsedPiece.piece, parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์แอสซิน'}
            className={className}
            fallback={renderAssassinGearSvg(parsedPiece.piece, parsedPiece.tier, className)}
          />
        );
      }
      if (parsedPiece.piece === 'orb') {
        return (
          <ProcessedIcon
            spec={getOrbIconSpec(parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'คฑาเวทย์เมจ'}
            className={className}
            fallback={<MysticStaffSvg tier={parsedPiece.tier} className={className} />}
          />
        );
      }
      if (
        characterClass === 'mage' &&
        (parsedPiece.piece === 'helm' ||
          parsedPiece.piece === 'armor' ||
          parsedPiece.piece === 'arms' ||
          parsedPiece.piece === 'boots')
      ) {
        return (
          <ProcessedIcon
            spec={getMagePieceIconSpec(parsedPiece.piece, parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์เมจ'}
            className={className}
            fallback={renderMageGearSvg(parsedPiece.piece, parsedPiece.tier, className)}
          />
        );
      }
      if (parsedPiece.piece === 'bow') {
        return (
          <ProcessedIcon
            spec={getBowIconSpec(parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'ธนูเอลฟ์'}
            className={className}
            fallback={
              <RemoteBagIcon
                logicalPath={getSetPieceIconPath(parsedPiece.tier, parsedPiece.piece)}
                className={className}
              />
            }
          />
        );
      }
      if (
        characterClass === 'elf' &&
        (parsedPiece.piece === 'helm' ||
          parsedPiece.piece === 'armor' ||
          parsedPiece.piece === 'arms' ||
          parsedPiece.piece === 'boots')
      ) {
        return (
          <ProcessedIcon
            spec={getElfPieceIconSpec(parsedPiece.piece, parsedPiece.tier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์เอลฟ์'}
            className={className}
            fallback={
              <RemoteBagIcon
                logicalPath={getSetPieceIconPath(parsedPiece.tier, parsedPiece.piece)}
                className={className}
              />
            }
          />
        );
      }
      return (
        <RemoteBagIcon
          logicalPath={getSetPieceIconPath(parsedPiece.tier, parsedPiece.piece)}
          alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? ''}
          className={className}
        />
      );
    }

    const fullSetTier = itemId.startsWith('set_') ? BAG_ITEM_DEFS[itemId]?.setTier : undefined;
    if (fullSetTier) {
      if (characterClass === 'assassin') {
        return (
          <ProcessedIcon
            spec={getAssassinPieceIconSpec('armor', fullSetTier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'ชุดเกราะแอสซิน'}
            className={className}
            fallback={<AssassinArmorSvg tier={fullSetTier} className={className} />}
          />
        );
      }
      if (characterClass === 'mage') {
        return (
          <ProcessedIcon
            spec={getMagePieceIconSpec('armor', fullSetTier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'ชุดเกราะเมจ'}
            className={className}
            fallback={<MageArmorSvg tier={fullSetTier} className={className} />}
          />
        );
      }
      if (characterClass === 'elf') {
        return (
          <ProcessedIcon
            spec={getElfArmorIconSpec(fullSetTier)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'ชุดเกราะเอลฟ์'}
            className={className}
            fallback={
              <RemoteBagIcon
                logicalPath={getSetPieceIconPath(fullSetTier, 'armor')}
                className={className}
              />
            }
          />
        );
      }
      return (
        <RemoteBagIcon
          logicalPath={getSetPieceIconPath(fullSetTier, 'armor')}
          alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? ''}
          className={className}
        />
      );
    }

    const piece = EQUIP_ICON_PIECE[itemId];
    if (piece) {
      if (
        characterClass === 'assassin' &&
        (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots' || piece === 'dagger')
      ) {
        return (
          <ProcessedIcon
            spec={getAssassinPieceIconSpec(piece, equippedSet)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์แอสซิน'}
            className={className}
            fallback={renderAssassinGearSvg(piece, equippedSet, className)}
          />
        );
      }
      if (piece === 'orb') {
        return (
          <ProcessedIcon
            spec={getOrbIconSpec(equippedSet)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'คฑาเวทย์เมจ'}
            className={className}
            fallback={<MysticStaffSvg tier={equippedSet} className={className} />}
          />
        );
      }
      if (
        characterClass === 'mage' &&
        (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots')
      ) {
        return (
          <ProcessedIcon
            spec={getMagePieceIconSpec(piece, equippedSet)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์เมจ'}
            className={className}
            fallback={renderMageGearSvg(piece, equippedSet, className)}
          />
        );
      }
      if (piece === 'bow') {
        return (
          <ProcessedIcon
            spec={getBowIconSpec(equippedSet)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'ธนูเอลฟ์'}
            className={className}
            fallback={
              <RemoteBagIcon
                logicalPath={getSetPieceIconPath(equippedSet, piece)}
                className={className}
              />
            }
          />
        );
      }
      if (
        characterClass === 'elf' &&
        (piece === 'helm' || piece === 'armor' || piece === 'arms' || piece === 'boots')
      ) {
        return (
          <ProcessedIcon
            spec={getElfPieceIconSpec(piece, equippedSet)}
            alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? 'อุปกรณ์เอลฟ์'}
            className={className}
            fallback={
              <RemoteBagIcon
                logicalPath={getSetPieceIconPath(equippedSet, piece)}
                className={className}
              />
            }
          />
        );
      }
      return (
        <RemoteBagIcon
          logicalPath={getSetPieceIconPath(equippedSet, piece)}
          alt={BAG_ITEM_DEFS[itemId]?.nameTh ?? ''}
          className={className}
        />
      );
    }

    switch (itemId) {
      case 'hp_potion':
        return <RemoteBagIcon logicalPath="/ui/drops/hp-potion.webp" className={className} />;

      case 'exp_potion':
        return <RemoteBagIcon logicalPath="/ui/drops/exp-potion.webp" className={className} />;

      case 'ancient_key':
        return <RemoteBagIcon logicalPath="/ui/drops/ancient-key.webp" className={className} />;

      case 'mana_shard':
        return <RemoteBagIcon logicalPath="/ui/drops/magic-gem.webp" className={className} />;

      case 'magic_scroll':
        return <RemoteBagIcon logicalPath="/ui/drops/magic-scroll.webp" className={className} />;

      case 'warp_scroll':
        return <RemoteBagIcon logicalPath="/ui/drops/warp-scroll.webp" className={className} />;

      case 'transform_scroll':
        return (
          <RemoteBagIcon
            logicalPath={TRANSFORM_SCROLL_ICON_URL}
            alt="ใบคัมภีร์แปลงร่าง"
            className={className}
            fallback={
              <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
                <rect x="10" y="6" width="28" height="36" rx="4" fill="#312e81" stroke="#38bdf8" strokeWidth="2" />
                <path d="M24 12L28 21L36 24L28 27L24 36L20 27L12 24L20 21L24 12Z" fill="#fde047" />
              </svg>
            }
          />
        );

      case 'divine_elixir':
        return (
          <RemoteBagIcon
            logicalPath={DIVINE_ELIXIR_ICON_URL}
            alt="ยาเซราฟิมสวรรค์"
            className={className}
            fallback={
              <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
                <defs>
                  <radialGradient id="elixirGlow" cx="50%" cy="60%" r="50%">
                    <stop offset="0%" stopColor="#e0f2fe" />
                    <stop offset="50%" stopColor="#38bdf8" />
                    <stop offset="100%" stopColor="#1e3a8a" />
                  </radialGradient>
                </defs>
                <path d="M24 4L27 9H21L24 4Z" fill="#fde047" />
                <rect x="19" y="9" width="10" height="4.5" rx="1.2" fill="#d97706" stroke="#fef08a" strokeWidth="1.2" />
                <path
                  d="M20 13.5H28L30 18L37 26.5C38.5 31 35.5 39 24 42C12.5 39 9.5 31 11 26.5L18 18L20 13.5Z"
                  fill="url(#elixirGlow)"
                  stroke="#fef08a"
                  strokeWidth="1.7"
                />
                <path d="M24 22L26 27L31 29L26 31L24 36L22 31L17 29L22 27L24 22Z" fill="#fef9c3" />
              </svg>
            }
          />
        );

      case 'beast_trophy':
        return (
          <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
            <path
              d="M13 13C19 10 27 11 35 17C30 22 29 31 33 40C24 38 17 31 13 13Z"
              fill="#fef3c7"
              stroke="#92400e"
              strokeWidth="1.8"
            />
            <path d="M11 11L19 10L16 18L10 15L11 11Z" fill="#b45309" stroke="#fde68a" strokeWidth="1.2" />
            <path d="M22 19C23 25 25 30 28 35" stroke="#d97706" strokeWidth="1.4" strokeLinecap="round" opacity="0.7" />
          </svg>
        );

      case 'crystal_seal':
        return <RemoteBagIcon logicalPath="/ui/drops/crystal-seal-ore.webp" className={className} />;

      case 'upgrade_stone_normal':
        return <RemoteBagIcon logicalPath="/ui/drops/upgrade-stone-normal.webp" className={className} />;

      case 'upgrade_stone_high':
        return <RemoteBagIcon logicalPath="/ui/drops/upgrade-stone-high.webp" className={className} />;

      case 'upgrade_stone_super':
        return <RemoteBagIcon logicalPath="/ui/drops/upgrade-stone-super.webp" className={className} />;

      case 'mining_gloves':
        return <RemoteBagIcon logicalPath="/ui/drops/mining-gloves.webp" alt="ถุงมือขุดแร่" className={className} />;

      case 'boss_core':
      default:
        return (
          <svg viewBox="0 0 48 48" className={className} fill="none" aria-hidden="true">
            <defs>
              <radialGradient id="coreGrad" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#fef08a" />
                <stop offset="45%" stopColor="#f97316" />
                <stop offset="100%" stopColor="#7c2d12" />
              </radialGradient>
            </defs>
            <polygon
              points="24,4 32,12 43,16 37,27 40,39 28,37 24,45 20,37 8,39 11,27 5,16 16,12"
              fill="#451a03"
              stroke="#fbbf24"
              strokeWidth="1.5"
            />
            <circle cx="24" cy="24" r="11" fill="url(#coreGrad)" stroke="#fde047" strokeWidth="1.6" />
            <path d="M24 16L27 24L24 32L21 24L24 16Z" fill="#fffbeb" />
          </svg>
        );
    }
  },
);

export const SkillIconBadge: React.FC<{
  icon: SpriteIconSpec | string;
  alt: string;
  className?: string;
}> = React.memo(({ icon, alt, className = 'h-full w-full' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const isBareToken = typeof icon === 'string' && !icon.includes('/') && !icon.startsWith('http') && !icon.startsWith('data:');

  return (
    <div className={`${className} flex aspect-square items-center justify-center overflow-hidden rounded-[4px]`}>
      {typeof icon === 'string' ? (
        imgFailed || isBareToken ? (
          <div className="flex h-full w-full items-center justify-center rounded-[4px] bg-purple-950/75 text-xs font-black text-purple-200">
            ✦
          </div>
        ) : (
          <img
            src={resolveAssetUrl(icon)}
            alt={alt}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setImgFailed(true)}
            className="h-full w-full rounded-[4px] object-cover select-none"
          />
        )
      ) : (
        <ProcessedIcon spec={icon} alt={alt} className="h-full w-full rounded-[4px]" />
      )}
    </div>
  );
});
