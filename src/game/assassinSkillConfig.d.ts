export type AssassinCloneMode = 'dash_swap' | 'repeat_strike' | 'surround' | 'hybrid';

export interface AssassinAvatarBiteConfig {
  enabled: boolean;
  triggerBeat?: string;
  scale?: number;
  jawOpenAngle?: number;
  openCrouchSec?: number;
  snapDurationSec?: number;
  holdThrashSec?: number;
  hitstopMs?: number;
  lungeDist?: number;
  cameraShake?: number;
  yOffset?: number;
}

export type AssassinShadowBlinkPattern =
  | 'through_back'
  | 'flank_cross'
  | 'surround_triangle'
  | 'sovereign_cross'
  | 'wolf_cross';

export interface AssassinShadowBlinkReturnConfig {
  enabled: boolean;
  vanishAtSec: number;
  hopTimes: number[];
  returnAtSec: number;
  radius: number;
  anglePattern: AssassinShadowBlinkPattern;
}

export interface AssassinVfxBudget {
  particleMult: number;
  boltCountMult: number;
  ribbonSegments: number;
  maxAfterimages: number;
  maxShadowClones: number;
  allowPointLights: boolean;
  maxClawStreaks: number;
  allowAvatarBiteParticles: boolean;
  biteParticleMult: number;
}

export interface AssassinClawComboStepDef {
  step: number;
  duration: number;
  impactNorm: number;
  lungeSpeed: number;
  damageMult: number;
  cameraShake: number;
  description: string;
  scratchColors?: number[];
  scratchCount?: number;
  bloodSparks?: number;
  shockwaveRadius?: number;
  trailingShadowWolf?: boolean;
  sfxCue: string;
}

export interface AssassinSkillDef {
  id: string;
  slotIndex: number;
  sheetIndex: number;
  level: number;
  name: string;
  nameTh: string;
  descTh: string;
  goldCost: number;
  castTime: number;
  duration: number;
  cooldown: number;
  damageScale: number;
  damageMult: number;
  range: number;
  aoeRadius: number;
  dashDuration?: number;
  dashSpeed?: number;
  hitCount?: number;
  afterimageCount?: number;
  cloneCount: number;
  cloneMode: AssassinCloneMode;
  hitstop: number;
  hitStopSec: number;
  cameraShake: number;
  stunSec: number;
  pullStrength?: number;
  buffDurationSec?: number;
  atkBuffPct?: number;
  speedBuffPct?: number;
  avatarBite: AssassinAvatarBiteConfig;
  shadowBlinkReturn?: AssassinShadowBlinkReturnConfig;
  vfxPreset: string;
  form?: 'human' | 'wolf';
  phases: {
    anticipationEnd: number;
    activeEnd: number;
    recoveryEnd: number;
  };
  sfxCue: string;
}

export interface AssassinSkillGlbVfxPreset {
  baseScale: number;
  endScale: number;
  spinY: number;
  spinZ: number;
  tiltX: number;
  rollBase: number;
  surgeDist?: number;
  layers: number;
  duration: number;
  opacity: number;
  colorHex: number;
  emissiveHex: number;
  placeAt: 'strike' | 'target' | 'origin';
  yOffset: number;
  pointLightIntensity: number;
  extraShake: number;
}

export interface AssassinSkillGlbVfxResolvedConfig extends AssassinSkillGlbVfxPreset {
  isSetupBeat: boolean;
  emberCount: number;
}

export declare const SKILLASS_V2_RAW_URL: string;
export declare const SKILLASS_V2_FALLBACK_URL: string;
export declare const ASSAURA_V1_RAW_URL: string;
export declare const ASSAURA_V1_FALLBACK_URL: string;
export declare const ASSASSIN_QUALITY_BUDGETS: Record<'low' | 'medium' | 'high', AssassinVfxBudget>;
export declare function getAssassinVfxBudget(quality?: 'low' | 'medium' | 'high'): AssassinVfxBudget;
export declare const ASSASSIN_THEME_COLORS: Record<string, number>;
export declare const ASSASSIN_WOLF_CLAW_COMBO: AssassinClawComboStepDef[];
export declare const ASSASSIN_HUMAN_SKILLS: AssassinSkillDef[];
export declare const ASSASSIN_WOLF_SKILLS: AssassinSkillDef[];
export declare const ASSASSIN_ALL_SKILLS: AssassinSkillDef[];
export declare const ASSASSIN_SKILLS_BY_ID: Record<string, AssassinSkillDef>;
export declare function getAssassinSkillDef(skillId: string): AssassinSkillDef | null;
export declare const ASSASSIN_SKILL_GLB_VFX_PRESETS: Record<string, AssassinSkillGlbVfxPreset>;
export declare function getAssassinSkillGlbVfxConfig(
  skillId: string,
  beat?: string,
  quality?: 'low' | 'medium' | 'high',
): AssassinSkillGlbVfxResolvedConfig;
