import * as THREE from 'three';
import {
  ARMOR_SET_ORDER,
  DEFAULT_EQUIPPED_GEAR,
  getDominantArmorTier,
  type ArmorSetTier,
  type EquippedGearMap,
  type GearPieceSlot,
  type GearSlotTier,
  type UpgradeVisualTier,
} from '../progression';
import { createBannerNameplateTexture } from '../nameplateRenderer';
import type { CharacterClass } from '../mapData';
import type { ProceduralTexturePack } from '../textures';
import {
  getSkillById,
  type BowPosePreset,
  type DaggerPosePreset,
  type DualSwordPosePreset,
  type MageOrbPosePreset,
} from '../skillConfig';
import { ASSASSIN_WOLF_CLAW_COMBO } from '../assassinSkillConfig.js';
import type { SkillKitId, SkillSlot } from '../skills';
import {
  _baseLeftQuat,
  _baseRightQuat,
  _ikAnchorFallback,
  _ikDirFore,
  _ikDirUpper,
  _ikDownAxis,
  _ikElbow,
  _ikFwdAxis,
  _ikLeftQuat,
  _ikN,
  _ikPole,
  _ikQuat,
  _ikTwistQuat,
  _ikTarget,
  _ikU,
  _ikX,
  _ikY,
  _ikZ,
  _nockWorldMat,
  _nockWorldQuat,
  _strBot,
  _strDiff,
  _strNock,
  _strTop,
  _tmpDir,
  _tmpEuler,
  _tmpHandOrigin,
  _tmpHandOrigin2,
  _tmpVec,
  _yAxis,
  type AttackImpactEvent,
  type BodyElectricSlot,
  type CharacterLocomotionState,
  type CharacterRig,
  type CircleLightningSlot,
  type LightningRibbonSlot,
  type SkillEvent,
  smoothEnvelope,
  type WeaponMaterialPaletteRefs,
  type WeaponMode,
  type WolfRisingPlumeSlot,
} from './types';
import {
  buildCurvedBowAuraMeshGroup,
  updateBodyElectricRibbon,
  updateCircleLightningRibbon,
  updateLightningRibbon,
} from './geometry';
import {
  createAssassinTransformSwordGlbInstance,
  createBowAuraGlbInstance,
  createElfBowAuraGlbInstance,
  createEquippedBowGlbInstance,
  createEquippedDaggerGlbInstance,
  createEquippedOrbGlbInstance,
  createEquippedSwordGlbInstance,
  createGlbCharacterVisuals,
  createMageSeraphOrbGlbInstance,
  createSwordAuraGlbInstance,
  DEFAULT_HAND_GRIP_SOCKETS,
  getEquippedBowSpinePoints,
  onCharacterGlbModelsReady,
  preloadOptionalAssSwordModel,
  type GlbCharacterVisualsHandle,
} from './glbModels';
import { buildCharacterRig } from './rigBuilder';
import { evaluateSkillChoreography, type SkillPoseState } from './skillChoreography';
import {
  clampAndDistributePose,
  clampHeadNeckAngles,
  computeGroundedPelvisY,
  lockRigUnitScalesAndOffsets,
  sanitizeQuaternion,
  wrapSignedAngle,
  type GroundContactResult,
  type HeadNeckClampOut,
  type PoseClampTargets,
} from './poseGuard';

export type {
  AttackImpactEvent,
  CharacterLocomotionState,
  CharacterRig,
  SkillEvent,
  WeaponMode,
} from './types';

export class ArticulatedCharacter {
  public readonly group: THREE.Group;
  public readonly rig: CharacterRig;

  // Gear, character class, weapon & Seraphic transformation toggle
  public characterClass: CharacterClass = 'knight';
  public armorEquipped = true;
  public armorTier: ArmorSetTier = 'lv1';
  public equippedGear: EquippedGearMap = { ...DEFAULT_EQUIPPED_GEAR };
  public weaponMode: WeaponMode = 'sword';
  public transformed = false;
  public weaponUpgradeTier: UpgradeVisualTier = 0;
  public armorButterflyTier: UpgradeVisualTier = 0;
  private baseSwordMeshes: THREE.Object3D[] = [];
  private leftBaseSwordMeshes: THREE.Object3D[] = [];
  private seraphicSwordMeshes: THREE.Object3D[] = [];
  private seraphicProceduralSwordMeshes: THREE.Object3D[] = [];
  private baseBowMeshes: THREE.Object3D[] = [];
  private seraphicBowMeshes: THREE.Object3D[] = [];
  private seraphicProceduralBowMeshes: THREE.Object3D[] = [];
  private baseOrbMeshes: THREE.Object3D[] = [];
  private seraphicOrbMeshes: THREE.Object3D[] = [];
  private leftSeraphicOrbMeshes: THREE.Object3D[] = [];
  private seraphicProceduralOrbMeshes: THREE.Object3D[] = [];
  private leftSeraphicProceduralOrbMeshes: THREE.Object3D[] = [];
  private baseDaggerMeshes: THREE.Object3D[] = [];
  private leftBaseDaggerMeshes: THREE.Object3D[] = [];
  private assTransformProceduralSwordMeshes: THREE.Object3D[] = [];
  private seraphSwordGlbAttached = false;
  private seraphBowGlbAttached = false;
  private seraphOrbGlbAttached = false;
  private assTransformSwordGlbAttached = false;
  private assTransformSwordGlbRootR: THREE.Group | null = null;
  private assTransformSwordGlbRootL: THREE.Group | null = null;
  private seraphBowGlbRoot: THREE.Group | null = null;
  private elfBowGlbRoot: THREE.Group | null = null;
  private seraphOrbGlbRootR: THREE.Group | null = null;
  private seraphOrbGlbRootL: THREE.Group | null = null;
  private equippedSwordGlbsAttached = false;
  private equippedSwordGlbMountsRight: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedSwordGlbMountsLeft: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedBowGlbsAttached = false;
  private equippedBowGlbMounts: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedBowAuraGlbCurves: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedOrbGlbsAttached = false;
  private equippedOrbGlbMounts: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedDaggerGlbsAttached = false;
  private equippedDaggerGlbMountsRight: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private equippedDaggerGlbMountsLeft: Partial<Record<ArmorSetTier, THREE.Group>> = {};
  private glbVisuals: GlbCharacterVisualsHandle | null = null;
  private unsubscribeGlbReady: (() => void) | null = null;
  private selfDisplayName = '';
  private selfLevel = 1;
  private selfIsGm = false;
  private selfGuildName = '';
  private selfNameSprite: THREE.Sprite | null = null;
  private selfNameplateHandle: ReturnType<typeof createBannerNameplateTexture> | null = null;

  // Transformation sequence & aura state
  private transformAnimActive = false;
  private transformAnimElapsed = 0;
  private transformAnimDuration = 1.32;
  private transformToSeraphic = true;
  private transformBurstFired = false;
  private pendingTransformBurst = false;
  private shadowVanished = false;
  private transformBlend = 0;
  private hoverBlend = 0;
  private wingPhase = 0;
  private lightningRibbons: LightningRibbonSlot[] = [];
  private circleLightningRibbons: CircleLightningSlot[] = [];
  private handLightningRightSlots: CircleLightningSlot[] = [];
  private handLightningLeftSlots: CircleLightningSlot[] = [];
  private orbHandLightningRightSlots: CircleLightningSlot[] = [];
  private orbHandLightningLeftSlots: CircleLightningSlot[] = [];
  private baseSwordLightningSlots: LightningRibbonSlot[] = [];
  private leftBaseSwordLightningSlots: LightningRibbonSlot[] = [];
  private baseBowLightningSlots: CircleLightningSlot[] = [];
  private baseOrbLightningSlots: CircleLightningSlot[] = [];
  private leftBaseOrbLightningSlots: CircleLightningSlot[] = [];
  private seraphOrbLightningSlots: CircleLightningSlot[] = [];
  private leftSeraphOrbLightningSlots: CircleLightningSlot[] = [];
  private baseDaggerLightningSlots: LightningRibbonSlot[] = [];
  private leftBaseDaggerLightningSlots: LightningRibbonSlot[] = [];
  private assTransformSwordLightningSlotsRight: LightningRibbonSlot[] = [];
  private assTransformSwordLightningSlotsLeft: LightningRibbonSlot[] = [];
  private wolfShadowElectricSlots: BodyElectricSlot[] = [];
  private bodyElectricSlots: BodyElectricSlot[] = [];
  private wolfRisingPlumes: WolfRisingPlumeSlot[] = [];
  private wolfShadowCylMatOuter!: THREE.ShaderMaterial;
  private wolfShadowCylMatInner!: THREE.ShaderMaterial;
  private wolfShadowPlumeMatA!: THREE.ShaderMaterial;
  private wolfShadowPlumeMatB!: THREE.ShaderMaterial;
  private bladeAuraMat!: THREE.ShaderMaterial;
  private assTransformSwordGlowMat!: THREE.ShaderMaterial;
  private upgradeSwordAuraMat!: THREE.ShaderMaterial;
  private upgradeBowAuraMat!: THREE.ShaderMaterial;
  private upgradeOrbAuraMat!: THREE.ShaderMaterial;
  private upgradeDaggerAuraMat!: THREE.ShaderMaterial;
  private gripRingMat!: THREE.ShaderMaterial;
  private baseBowRingMat!: THREE.ShaderMaterial;
  private baseOrbRingMat!: THREE.ShaderMaterial;
  private orbSeraphRingMat!: THREE.ShaderMaterial;
  private bowStringMat!: THREE.MeshStandardMaterial;
  private weaponMaterials!: WeaponMaterialPaletteRefs;
  private featherWindUniforms = {
    uTime: { value: 0 },
    uWingFlow: { value: 1 },
  };
  private auraParticlePhases!: Float32Array;
  private auraParticleRadii!: Float32Array;
  private auraParticleSpeeds!: Float32Array;
  private auraParticlePositions!: Float32Array;
  private wolfRisingEmberPositions!: Float32Array;
  private wolfRisingEmberPhases!: Float32Array;
  private wolfRisingEmberSpeeds!: Float32Array;
  private wolfDarkMistPositions!: Float32Array;
  private wolfDarkMistPhases!: Float32Array;
  private wolfDarkMistSpeeds!: Float32Array;
  private bowMotePositions!: Float32Array;
  private bowMoteSeeds!: Float32Array;
  private bowMistPositions!: Float32Array;
  private bowMistSeeds!: Float32Array;
  private butterflyMotePositions!: Float32Array;

  // Smooth locomotion state
  private gaitPhase = 0;
  private idleTime = 0;
  private moveBlend = 0; // 0 = idle, 1 = walk, 2 = run
  private leftFistCurl = 0;
  private rightFistCurl = 0;
  private smoothedYawRate = 0;
  private prevCharYaw = Math.PI;

  // Combat state
  private attackActive = false;
  private attackProgress = 0;
  private attackDuration = 0.48;
  private comboStep = 0;
  private attackImpactFired = false;
  private queuedAttack = false;
  private attackCooldown = 0;
  private slideComboMode: 'none' | 'sword_spin' | 'bow_backshot' | 'orb_vortex' | 'dagger_spin' = 'none';
  private hitStopTimer = 0;
  private bowBackshotHasTarget = false;
  private combatStanceWeight = 0;
  private pelvisGaitYaw = 0;
  private smoothedSpinYaw = 0;
  private bowDrawAmount = 0;
  private bowAimPitch = 0;
  private bowIkWeight = 0;
  private readonly poseClampScratch: PoseClampTargets = {
    spineLeanX: 0,
    spineTwistY: 0,
    spineSideZ: 0,
    pelvisYaw: 0,
    pelvisRoll: 0,
    leftHipX: 0,
    rightHipX: 0,
    leftHipY: 0,
    rightHipY: 0,
    leftHipZ: 0,
    rightHipZ: 0,
    leftKneeSwing: 0.08,
    rightKneeSwing: 0.08,
    leftAnkleX: 0,
    rightAnkleX: 0,
    leftShoulderX: 0,
    rightShoulderX: 0,
    leftShoulderY: 0,
    rightShoulderY: 0,
    leftShoulderZ: 0,
    rightShoulderZ: 0,
    leftElbowX: -0.14,
    rightElbowX: -0.14,
    leftWristX: 0,
    rightWristX: 0,
    leftWristY: 0,
    rightWristY: 0,
    leftWristZ: 0,
    rightWristZ: 0,
  };
  private readonly groundContactScratch: GroundContactResult = {
    pelvisY: 0.94,
    runFlightLift: 0,
  };
  private readonly headNeckScratch: HeadNeckClampOut = {
    pitch: 0,
    yaw: 0,
    roll: 0,
  };

  // Exposed HUD & world-interaction state
  public locomotionState: CharacterLocomotionState = 'idle';
  public currentCombo = 0;
  public slashPulse = 0;
  public combatForwardSpeed = 0;
  public slideForwardSpeed = 0;

  // Jump, Slide, Plunge Flip-Stab & Bow Air Volley state
  private isGrounded = true;
  private verticalVel = 0;
  private airWeight = 0;
  private landingImpact = 0;
  private jumpCrouchActive = false;
  private jumpCrouchProgress = 0;
  private readonly jumpCrouchDuration = 0.11;
  private slideActive = false;
  private slideProgress = 0;
  private slideDuration = 0.48;
  private slideCooldown = 0;
  private plungeActive = false;
  private plungeElapsed = 0;
  private plungeSlamTimer = 0;
  private airVolleyActive = false;
  private airVolleyElapsed = 0;
  private readonly airVolleyDuration = 0.94;
  private airVolleyShotsFired = 0;
  private volleyHideArrowTimer = 0;
  private bowAirVolleyUsedInAir = false;

  // Player defeat / kneeling death state
  public dead = false;
  private deathElapsed = 0;

  // Skill Combat System State (9 Dual-Swords + 4 Bow + 4 Seraph Sword + 4 Seraph Bow)
  private skillActive = false;
  private skillKit: SkillKitId = 'normal_sword';
  private skillSlot: SkillSlot = 1;
  private activeSkillId: string | null = null;
  private activePosePreset: DualSwordPosePreset | BowPosePreset | MageOrbPosePreset | DaggerPosePreset | 'legacy' | null = null;
  private activeVfxPreset: string | null = null;
  private activeSkillSlotIndex = 0;
  private skillElapsed = 0;
  private skillDuration = 0.8;
  private skillBeatsFired = 0;
  private skillCooldowns: [number, number, number, number] = [0, 0, 0, 0];
  private skillIdCooldowns: Record<string, number> = {};
  private readonly skillMaxCooldowns: [number, number, number, number] = [3.5, 5.0, 6.5, 9.0];
  private shieldHiddenForThrow = false;
  private skillSlamHoldTimer = 0;
  private pendingSkillJumpVel: number | null = null;

  // Character-select heroic showcase animation state (motion-only, zero light/trail VFX)
  private showcaseActive = false;
  private showcaseElapsed = 0;
  private showcaseDuration = 1.4;
  private showcaseClass: CharacterClass = 'knight';

  private slashCrescentGeo!: THREE.BufferGeometry;
  private spinCrescentGeo!: THREE.BufferGeometry;
  private slashLightIntensity = 0;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(textures: ProceduralTexturePack) {
    this.group = new THREE.Group();
    this.group.name = 'HeroKnightCharacter';

    const built = buildCharacterRig(this.group, textures);
    this.rig = built.rig;
    this.baseSwordMeshes = built.baseSwordMeshes;
    this.leftBaseSwordMeshes = built.leftBaseSwordMeshes;
    this.seraphicSwordMeshes = built.seraphicSwordMeshes;
    this.seraphicProceduralSwordMeshes = built.seraphicProceduralSwordMeshes;
    this.baseBowMeshes = built.baseBowMeshes;
    this.seraphicBowMeshes = built.seraphicBowMeshes;
    this.seraphicProceduralBowMeshes = built.seraphicProceduralBowMeshes;
    this.baseOrbMeshes = built.baseOrbMeshes;
    this.seraphicOrbMeshes = built.seraphicOrbMeshes;
    this.leftSeraphicOrbMeshes = built.leftSeraphicOrbMeshes;
    this.seraphicProceduralOrbMeshes = built.seraphicProceduralOrbMeshes;
    this.leftSeraphicProceduralOrbMeshes = built.leftSeraphicProceduralOrbMeshes;
    this.baseDaggerMeshes = built.baseDaggerMeshes;
    this.leftBaseDaggerMeshes = built.leftBaseDaggerMeshes;
    this.assTransformProceduralSwordMeshes = built.assTransformProceduralSwordMeshes;
    this.assTransformSwordLightningSlotsRight = built.assTransformSwordLightningSlotsRight;
    this.assTransformSwordLightningSlotsLeft = built.assTransformSwordLightningSlotsLeft;
    this.lightningRibbons = built.lightningRibbons;
    this.circleLightningRibbons = built.circleLightningRibbons;
    this.handLightningRightSlots = built.handLightningRightSlots;
    this.handLightningLeftSlots = built.handLightningLeftSlots;
    this.orbHandLightningRightSlots = built.orbHandLightningRightSlots;
    this.orbHandLightningLeftSlots = built.orbHandLightningLeftSlots;
    this.baseSwordLightningSlots = built.baseSwordLightningSlots;
    this.leftBaseSwordLightningSlots = built.leftBaseSwordLightningSlots;
    this.baseBowLightningSlots = built.baseBowLightningSlots;
    this.baseOrbLightningSlots = built.baseOrbLightningSlots;
    this.leftBaseOrbLightningSlots = built.leftBaseOrbLightningSlots;
    this.seraphOrbLightningSlots = built.seraphOrbLightningSlots;
    this.leftSeraphOrbLightningSlots = built.leftSeraphOrbLightningSlots;
    this.baseDaggerLightningSlots = built.baseDaggerLightningSlots;
    this.leftBaseDaggerLightningSlots = built.leftBaseDaggerLightningSlots;
    this.wolfShadowElectricSlots = built.wolfShadowElectricSlots;
    this.bodyElectricSlots = built.bodyElectricSlots;
    this.wolfRisingPlumes = built.wolfRisingPlumes;
    this.wolfShadowCylMatOuter = built.wolfShadowCylMatOuter;
    this.wolfShadowCylMatInner = built.wolfShadowCylMatInner;
    this.wolfShadowPlumeMatA = built.wolfShadowPlumeMatA;
    this.wolfShadowPlumeMatB = built.wolfShadowPlumeMatB;
    this.bladeAuraMat = built.bladeAuraMat;
    this.assTransformSwordGlowMat = built.assTransformSwordGlowMat;
    this.upgradeSwordAuraMat = built.upgradeSwordAuraMat;
    this.upgradeBowAuraMat = built.upgradeBowAuraMat;
    this.upgradeOrbAuraMat = built.upgradeOrbAuraMat;
    this.upgradeDaggerAuraMat = built.upgradeDaggerAuraMat;
    this.gripRingMat = built.gripRingMat;
    this.baseBowRingMat = built.baseBowRingMat;
    this.baseOrbRingMat = built.baseOrbRingMat;
    this.orbSeraphRingMat = built.orbSeraphRingMat;
    this.bowStringMat = built.bowStringMat;
    this.weaponMaterials = built.weaponMaterials;
    this.featherWindUniforms = built.featherWindUniforms;
    this.auraParticlePhases = built.auraParticlePhases;
    this.auraParticleRadii = built.auraParticleRadii;
    this.auraParticleSpeeds = built.auraParticleSpeeds;
    this.auraParticlePositions = built.auraParticlePositions;
    this.wolfRisingEmberPositions = built.wolfRisingEmberPositions;
    this.wolfRisingEmberPhases = built.wolfRisingEmberPhases;
    this.wolfRisingEmberSpeeds = built.wolfRisingEmberSpeeds;
    this.wolfDarkMistPositions = built.wolfDarkMistPositions;
    this.wolfDarkMistPhases = built.wolfDarkMistPhases;
    this.wolfDarkMistSpeeds = built.wolfDarkMistSpeeds;
    this.bowMotePositions = built.bowMotePositions;
    this.bowMoteSeeds = built.bowMoteSeeds;
    this.bowMistPositions = built.bowMistPositions;
    this.bowMistSeeds = built.bowMistSeeds;
    this.butterflyMotePositions = built.butterflyMotePositions;
    this.slashCrescentGeo = built.slashCrescentGeo;
    this.spinCrescentGeo = built.spinCrescentGeo;
    this.disposables = built.disposables;

    this.unsubscribeGlbReady = onCharacterGlbModelsReady(() => {
      this.attachGlbVisuals();
    });

    this.applyEquippedGear(DEFAULT_EQUIPPED_GEAR, true);
    this.setWeaponMode('sword');
  }

  public setSelfIdentity(displayName: string, level: number, isGm = false, guildName = ''): void {
    const cleanName = displayName.trim();
    const cleanGuild = guildName.trim();
    const lv = Math.max(1, Math.min(50, Math.floor(level || 1)));
    if (
      cleanName === this.selfDisplayName &&
      lv === this.selfLevel &&
      isGm === this.selfIsGm &&
      cleanGuild === this.selfGuildName &&
      this.selfNameSprite
    ) {
      return;
    }
    this.selfDisplayName = cleanName;
    this.selfLevel = lv;
    this.selfIsGm = isGm;
    this.selfGuildName = cleanGuild;

    if (!cleanName) {
      if (this.selfNameSprite) this.selfNameSprite.visible = false;
      return;
    }

    if (this.selfNameplateHandle && this.selfNameSprite) {
      this.selfNameplateHandle.dispose();
      this.selfNameSprite.removeFromParent();
      (this.selfNameSprite.material as THREE.SpriteMaterial).dispose();
      this.selfNameplateHandle = null;
      this.selfNameSprite = null;
    }

    const hasLvAlready = /\bLv\.\d+/i.test(cleanName);
    const displayLabel = isGm ? cleanName : (hasLvAlready ? cleanName : `${cleanName} Lv.${lv}`);
    const handle = createBannerNameplateTexture({
      text: displayLabel,
      subtitle: isGm ? `[GM] Lv.${lv}` : undefined,
      guildName: cleanGuild || undefined,
      variant: 'player',
      isMaxLevel: lv >= 50,
      isGm,
    });
    const mat = new THREE.SpriteMaterial({
      map: handle.texture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const scaleFactor = 0.62;
    const widthScale = isGm
      ? Math.max(0.85, Math.min(14.0, handle.worldWidth * scaleFactor))
      : Math.min(14.0, handle.worldWidth * scaleFactor);
    const aspect = handle.worldHeight / Math.max(0.01, handle.worldWidth);
    sprite.scale.set(widthScale, widthScale * aspect, 1);
    const guildLift = cleanGuild ? 0.09 : 0;
    const baseHeadY = isGm ? 2.42 : 2.24;
    sprite.position.set(0, baseHeadY + guildLift + this.hoverBlend * 0.36, 0);
    sprite.renderOrder = 25;
    this.group.add(sprite);

    this.selfNameplateHandle = handle;
    this.selfNameSprite = sprite;
  }

  private attachGlbVisuals(): void {
    if (this.glbVisuals) return;
    const visuals = createGlbCharacterVisuals(this.group, this.rig, this.featherWindUniforms);
    if (!visuals) return;
    this.glbVisuals = visuals;

    // Attach equipped normal dual swords (sword1..50.glb) onto right & left sword mounts
    if (!this.equippedSwordGlbsAttached) {
      let anyAttached = false;
      for (const tier of ARMOR_SET_ORDER) {
        const rightGlb = createEquippedSwordGlbInstance(tier);
        const leftGlb = createEquippedSwordGlbInstance(tier);
        if (rightGlb && leftGlb) {
          this.rig.swordGroup.add(rightGlb.root);
          this.rig.leftSwordGroup.add(leftGlb.root);
          this.equippedSwordGlbMountsRight[tier] = rightGlb.root;
          this.equippedSwordGlbMountsLeft[tier] = leftGlb.root;
          this.disposables.push(rightGlb, leftGlb);
          anyAttached = true;
        }
      }
      this.equippedSwordGlbsAttached = anyAttached;
    }

    // Attach equipped normal bows (bow1..50.glb) onto bowGroup & fit curved upgrade aura per bow model
    if (!this.equippedBowGlbsAttached) {
      let anyBowAttached = false;
      for (const tier of ARMOR_SET_ORDER) {
        const bowGlb = createEquippedBowGlbInstance(tier);
        if (bowGlb) {
          this.rig.bowGroup.add(bowGlb.root);
          this.equippedBowGlbMounts[tier] = bowGlb.root;
          this.disposables.push(bowGlb);
          anyBowAttached = true;

          const spinePts = getEquippedBowSpinePoints(tier);
          if (spinePts) {
            const curvedAura = buildCurvedBowAuraMeshGroup(
              spinePts,
              this.upgradeBowAuraMat,
              this.disposables,
            );
            curvedAura.visible = false;
            this.rig.upgradeBowAuraGroup.add(curvedAura);
            this.equippedBowAuraGlbCurves[tier] = curvedAura;
          }
        }
      }
      this.equippedBowGlbsAttached = anyBowAttached;
    }

    // Attach transformed sword GLB (swordaura.glb) onto right & left seraphic mounts while keeping aura/lightning VFX
    if (!this.seraphSwordGlbAttached) {
      const rightSwordGlb = createSwordAuraGlbInstance();
      const leftSwordGlb = createSwordAuraGlbInstance();
      if (rightSwordGlb && leftSwordGlb) {
        this.rig.sSwordMount.add(rightSwordGlb.root);
        this.rig.leftSeraphSwordMount.add(leftSwordGlb.root);
        this.disposables.push(rightSwordGlb, leftSwordGlb);
        this.seraphSwordGlbAttached = true;
      }
    }

    // Attach transformed bow GLBs (bowaura.glb & effbow-v1.glb) onto seraphBowMount
    if (!this.seraphBowGlbAttached) {
      const bowGlb = createBowAuraGlbInstance();
      if (bowGlb) {
        this.rig.seraphBowMount.add(bowGlb.root);
        this.seraphBowGlbRoot = bowGlb.root;
        this.disposables.push(bowGlb);
        this.seraphBowGlbAttached = true;
      }
      const elfBowGlb = createElfBowAuraGlbInstance();
      if (elfBowGlb) {
        elfBowGlb.root.rotation.set(0, Math.PI * 0.5, 0);
        this.rig.seraphBowMount.add(elfBowGlb.root);
        this.elfBowGlbRoot = elfBowGlb.root;
        this.disposables.push(elfBowGlb);
      }
    }

    // Attach equipped normal orbs (orblv1..50.glb) onto right orbGroup
    if (!this.equippedOrbGlbsAttached) {
      let anyOrbAttached = false;
      for (const tier of ARMOR_SET_ORDER) {
        const orbGlb = createEquippedOrbGlbInstance(tier);
        if (orbGlb) {
          this.rig.orbGroup.add(orbGlb.root);
          this.equippedOrbGlbMounts[tier] = orbGlb.root;
          this.disposables.push(orbGlb);
          anyOrbAttached = true;
        }
      }
      this.equippedOrbGlbsAttached = anyOrbAttached;
    }

    // Attach dual transformed orbs (mageorb-v1.glb) onto right & left seraph orb mounts
    if (!this.seraphOrbGlbAttached) {
      const rightOrbGlb = createMageSeraphOrbGlbInstance();
      const leftOrbGlb = createMageSeraphOrbGlbInstance();
      if (rightOrbGlb && leftOrbGlb) {
        this.rig.seraphOrbMount.add(rightOrbGlb.root);
        this.rig.leftSeraphOrbMount.add(leftOrbGlb.root);
        this.seraphOrbGlbRootR = rightOrbGlb.root;
        this.seraphOrbGlbRootL = leftOrbGlb.root;
        this.disposables.push(rightOrbGlb, leftOrbGlb);
        this.seraphOrbGlbAttached = true;
      }
    }

    // Attach equipped Assassin dual daggers (kitlv1..50.glb) onto right forward & left reverse dagger mounts
    if (!this.equippedDaggerGlbsAttached) {
      let anyDaggerAttached = false;
      for (const tier of ARMOR_SET_ORDER) {
        const rightDagger = createEquippedDaggerGlbInstance(tier);
        const leftDagger = createEquippedDaggerGlbInstance(tier);
        if (rightDagger && leftDagger) {
          this.rig.daggerGroup.add(rightDagger.root);
          this.rig.leftDaggerGroup.add(leftDagger.root);
          this.equippedDaggerGlbMountsRight[tier] = rightDagger.root;
          this.equippedDaggerGlbMountsLeft[tier] = leftDagger.root;
          this.disposables.push(rightDagger, leftDagger);
          anyDaggerAttached = true;
        }
      }
      this.equippedDaggerGlbsAttached = anyDaggerAttached;
    }

    // Attach Assassin Wolf Shadow Form twin transformation swords (asssword-v1.glb) onto left & right hand sockets
    this.tryAttachAssTransformSwords();

    this.glbVisuals.syncFromRig(this.rig, this.transformed || this.transformBlend > 0.03, this.characterClass);
    this.refreshAppearanceVisibility();
  }

  private tryAttachAssTransformSwords(): boolean {
    if (this.assTransformSwordGlbAttached) return true;
    const rightAssSword = createAssassinTransformSwordGlbInstance();
    const leftAssSword = createAssassinTransformSwordGlbInstance();
    if (rightAssSword && leftAssSword) {
      this.rig.assTransformSwordRightGroup.add(rightAssSword.root);
      this.rig.assTransformSwordLeftGroup.add(leftAssSword.root);
      this.assTransformSwordGlbRootR = rightAssSword.root;
      this.assTransformSwordGlbRootL = leftAssSword.root;
      this.disposables.push(rightAssSword, leftAssSword);
      this.assTransformSwordGlbAttached = true;
      return true;
    }
    void preloadOptionalAssSwordModel().then((parts) => {
      if (parts.length > 0 && !this.assTransformSwordGlbAttached) {
        if (this.tryAttachAssTransformSwords()) {
          this.refreshAppearanceVisibility();
        }
      }
    });
    return false;
  }

  public triggerHitStop(durationSec: number): void {
    if (durationSec > 0) {
      this.hitStopTimer = Math.max(this.hitStopTimer, Math.min(0.11, durationSec));
    }
  }

  public setCharacterClass(characterClass: CharacterClass): void {
    this.characterClass = characterClass;
    this.glbVisuals?.syncFromRig(
      this.rig,
      this.transformed || this.transformBlend > 0.03,
      this.characterClass,
    );
    this.refreshAppearanceVisibility();
  }

  public setUpgradeVisualTiers(weaponTier: UpgradeVisualTier, armorButterflyTier: UpgradeVisualTier): void {
    this.weaponUpgradeTier = weaponTier;
    this.armorButterflyTier = armorButterflyTier;
    this.refreshAppearanceVisibility();
  }

  public setArmorEquipped(equipped: boolean): void {
    this.armorEquipped = equipped;
    this.refreshAppearanceVisibility();
  }

  private applySlotMaterialPalette(slot: GearPieceSlot, tier: GearSlotTier): void {
    const m = this.weaponMaterials;
    if (!m) return;
    const effective: ArmorSetTier = tier === 'none' ? 'lv1' : tier;

    if (slot === 'sword') {
      if (effective === 'lv50') {
        m.swordBladeMat.color.setHex(0xffe4e6);
        m.swordBladeMat.emissive.setHex(0xe11d48);
        m.swordBladeMat.emissiveIntensity = 0.92;
        m.swordGuardMat.color.setHex(0xfde047);
        m.swordGuardMat.emissive.setHex(0xb45309);
        m.swordGuardMat.emissiveIntensity = 0.55;
        m.shieldBodyMat.color.setHex(0xf43f5e);
      } else if (effective === 'lv40') {
        m.swordBladeMat.color.setHex(0xfef3c7);
        m.swordBladeMat.emissive.setHex(0xd97706);
        m.swordBladeMat.emissiveIntensity = 0.72;
        m.swordGuardMat.color.setHex(0xfde047);
        m.swordGuardMat.emissive.setHex(0x92400e);
        m.swordGuardMat.emissiveIntensity = 0.48;
        m.shieldBodyMat.color.setHex(0xfbbf24);
      } else if (effective === 'lv30') {
        m.swordBladeMat.color.setHex(0xf3e8ff);
        m.swordBladeMat.emissive.setHex(0x9333ea);
        m.swordBladeMat.emissiveIntensity = 0.62;
        m.swordGuardMat.color.setHex(0xe9d5ff);
        m.swordGuardMat.emissive.setHex(0x6b21a8);
        m.swordGuardMat.emissiveIntensity = 0.42;
        m.shieldBodyMat.color.setHex(0xa855f7);
      } else if (effective === 'lv20') {
        m.swordBladeMat.color.setHex(0xe0f2fe);
        m.swordBladeMat.emissive.setHex(0x0284c7);
        m.swordBladeMat.emissiveIntensity = 0.48;
        m.swordGuardMat.color.setHex(0xfbbf24);
        m.swordGuardMat.emissive.setHex(0x78350f);
        m.swordGuardMat.emissiveIntensity = 0.35;
        m.shieldBodyMat.color.setHex(0x38bdf8);
      } else if (effective === 'lv10') {
        m.swordBladeMat.color.setHex(0xdcfce7);
        m.swordBladeMat.emissive.setHex(0x16a34a);
        m.swordBladeMat.emissiveIntensity = 0.24;
        m.swordGuardMat.color.setHex(0xd4a359);
        m.swordGuardMat.emissive.setHex(0x000000);
        m.swordGuardMat.emissiveIntensity = 0;
        m.shieldBodyMat.color.setHex(0x4ade80);
      } else {
        m.swordBladeMat.color.setHex(0xdbe3eb);
        m.swordBladeMat.emissive.setHex(0x000000);
        m.swordBladeMat.emissiveIntensity = 0;
        m.swordGuardMat.color.setHex(0xb88b4a);
        m.swordGuardMat.emissive.setHex(0x000000);
        m.swordGuardMat.emissiveIntensity = 0;
        m.shieldBodyMat.color.setHex(0x9099a4);
      }
      return;
    }

    if (slot === 'bow') {
      if (effective === 'lv50') {
        m.bowStaveMat.color.setHex(0xffe4e6);
        m.bowTrimMat.color.setHex(0xfde047);
        m.bowTrimMat.emissive.setHex(0xe11d48);
        m.bowTrimMat.emissiveIntensity = 0.78;
      } else if (effective === 'lv40') {
        m.bowStaveMat.color.setHex(0xfef3c7);
        m.bowTrimMat.color.setHex(0xfbbf24);
        m.bowTrimMat.emissive.setHex(0xd97706);
        m.bowTrimMat.emissiveIntensity = 0.62;
      } else if (effective === 'lv30') {
        m.bowStaveMat.color.setHex(0xf3e8ff);
        m.bowTrimMat.color.setHex(0xd8b4fe);
        m.bowTrimMat.emissive.setHex(0x9333ea);
        m.bowTrimMat.emissiveIntensity = 0.55;
      } else if (effective === 'lv20') {
        m.bowStaveMat.color.setHex(0xe0f2fe);
        m.bowTrimMat.color.setHex(0xfbbf24);
        m.bowTrimMat.emissive.setHex(0x0284c7);
        m.bowTrimMat.emissiveIntensity = 0.42;
      } else if (effective === 'lv10') {
        m.bowStaveMat.color.setHex(0x84cc16);
        m.bowTrimMat.color.setHex(0xbef264);
        m.bowTrimMat.emissive.setHex(0x16a34a);
        m.bowTrimMat.emissiveIntensity = 0.25;
      } else {
        m.bowStaveMat.color.setHex(0x9e714c);
        m.bowTrimMat.color.setHex(0xb88b4a);
        m.bowTrimMat.emissive.setHex(0x000000);
        m.bowTrimMat.emissiveIntensity = 0;
      }
    }
  }

  public applyEquippedGear(gear: EquippedGearMap, armorEquipped?: boolean): void {
    this.equippedGear = { ...gear };
    if (armorEquipped !== undefined) {
      this.armorEquipped = armorEquipped;
    }
    this.armorTier = getDominantArmorTier(this.equippedGear);
    const slots: GearPieceSlot[] = ['helm', 'armor', 'arms', 'boots', 'ring', 'neck', 'sword', 'bow', 'orb', 'dagger'];
    for (const s of slots) {
      this.applySlotMaterialPalette(s, this.equippedGear[s]);
    }
    this.refreshAppearanceVisibility();
  }

  public setArmorTier(tier: ArmorSetTier): void {
    this.armorTier = tier;
    this.applyEquippedGear({
      helm: tier,
      armor: tier,
      arms: tier,
      boots: tier,
      ring: tier,
      neck: tier,
      sword: tier,
      bow: tier,
      orb: tier,
      dagger: tier,
    });
  }

  public setWeaponMode(mode: WeaponMode): void {
    this.weaponMode = mode;
    this.attackActive = false;
    this.queuedAttack = false;
    this.airVolleyActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.bowDrawAmount = 0;
    this.bowAimPitch = 0;
    this.bowIkWeight = 0;
    this.refreshAppearanceVisibility();
  }

  public triggerTransform(): { started: boolean; toSeraphic: boolean } {
    if (this.dead || this.transformAnimActive || this.plungeActive || this.airVolleyActive || this.skillActive) {
      return { started: false, toSeraphic: this.transformed };
    }
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.shieldHiddenForThrow = false;

    const toSeraphic = !this.transformed;
    this.transformToSeraphic = toSeraphic;
    this.transformAnimActive = true;
    this.transformAnimElapsed = 0;
    this.transformAnimDuration = toSeraphic ? 1.32 : 0.44;
    this.transformBurstFired = false;
    this.pendingTransformBurst = false;
    return { started: true, toSeraphic };
  }

  public forceTriggerTransform(toSeraphic?: boolean): boolean {
    if (this.dead) return false;
    const next = typeof toSeraphic === 'boolean' ? toSeraphic : !this.transformed;
    if (this.transformAnimActive && this.transformToSeraphic === next) return false;
    if (next === this.transformed && !this.transformAnimActive) return false;

    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.skillActive = false;
    this.plungeSlamTimer = 0;
    this.shieldHiddenForThrow = false;

    this.transformToSeraphic = next;
    this.transformAnimActive = true;
    this.transformAnimElapsed = 0;
    this.transformAnimDuration = next ? 1.32 : 0.44;
    this.transformBurstFired = false;
    this.pendingTransformBurst = false;
    return true;
  }

  public isTransforming(): boolean {
    return this.transformAnimActive;
  }

  public getSkillKitId(): SkillKitId {
    const prefix = this.transformed ? 'seraph_' : 'normal_';
    return `${prefix}${this.weaponMode}` as SkillKitId;
  }

  public getSkillCooldowns(): [number, number, number, number] {
    return [
      Number(this.skillCooldowns[0].toFixed(2)),
      Number(this.skillCooldowns[1].toFixed(2)),
      Number(this.skillCooldowns[2].toFixed(2)),
      Number(this.skillCooldowns[3].toFixed(2)),
    ];
  }

  public getSkillMaxCooldowns(): [number, number, number, number] {
    return [...this.skillMaxCooldowns];
  }

  public isSkillActive(): boolean {
    return this.skillActive || this.skillSlamHoldTimer > 0.05;
  }

  public consumeSkillJumpVel(): number | null {
    const v = this.pendingSkillJumpVel;
    this.pendingSkillJumpVel = null;
    return v;
  }

  public restoreShieldVisibility(): void {
    if (this.shieldHiddenForThrow) {
      this.shieldHiddenForThrow = false;
      this.refreshAppearanceVisibility();
    }
  }

  public getLeftHandWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const targetObj =
      this.characterClass === 'assassin' && this.transformed
        ? this.rig.assTransformSwordLeftGroup
        : this.weaponMode === 'dagger'
          ? this.rig.leftDaggerGroup
          : this.rig.leftSwordGroup;
    out.set(0, 0, 0).applyMatrix4(targetObj.matrixWorld);
    return out;
  }

  public getRightHandWorldPos(out: THREE.Vector3): THREE.Vector3 {
    this.group.updateMatrixWorld(true);
    const targetObj =
      this.characterClass === 'assassin' && this.transformed
        ? this.rig.assTransformSwordRightGroup
        : this.weaponMode === 'dagger'
          ? this.rig.daggerGroup
          : this.rig.swordGroup;
    out.set(0, 0, 0).applyMatrix4(targetObj.matrixWorld);
    return out;
  }

  private syncWeaponHandMounts(seraphBlend: number): void {
    if (!this.rig) return;
    const t = THREE.MathUtils.clamp(seraphBlend, 0, 1);
    const useBow = this.weaponMode === 'bow';
    const useDagger = this.weaponMode === 'dagger';

    // Query exact measured curled palm grip sockets from the active GLB character/armor/aura model
    const baseSockets =
      this.glbVisuals?.getActiveGripSockets(
        this.armorEquipped,
        this.equippedGear,
        false,
        this.characterClass,
      ) ?? DEFAULT_HAND_GRIP_SOCKETS;
    const seraphSockets =
      this.glbVisuals?.getActiveGripSockets(
        this.armorEquipped,
        this.equippedGear,
        true,
        this.characterClass,
      ) ?? DEFAULT_HAND_GRIP_SOCKETS;

    const rX = THREE.MathUtils.lerp(baseSockets.right[0], seraphSockets.right[0], t);
    const rY = THREE.MathUtils.lerp(baseSockets.right[1], seraphSockets.right[1], t);
    const rZ = THREE.MathUtils.lerp(baseSockets.right[2], seraphSockets.right[2], t);

    const lX = THREE.MathUtils.lerp(baseSockets.left[0], seraphSockets.left[0], t);
    const lY = THREE.MathUtils.lerp(baseSockets.left[1], seraphSockets.left[1], t);
    const lZ = THREE.MathUtils.lerp(baseSockets.left[2], seraphSockets.left[2], t);

    // Dual Swords: seated directly inside curled left & right palms angling naturally forward with straight wrists
    this.rig.swordGroup.position.set(rX, rY, rZ);
    this.rig.swordGroup.rotation.set(Math.PI * 0.695, 0, -0.05);
    this.rig.leftSwordGroup.position.set(lX, lY, lZ);
    this.rig.leftSwordGroup.rotation.set(Math.PI * 0.695, 0, 0.05);

    // Assassin Dual Daggers: right forward-strike grip, left angled reverse defensive grip
    this.rig.daggerGroup.position.set(rX, rY, rZ);
    this.rig.daggerGroup.rotation.set(Math.PI * 0.695, 0, -0.05);
    this.rig.leftDaggerGroup.position.set(lX, lY, lZ);
    this.rig.leftDaggerGroup.rotation.set(-Math.PI * 0.34, 0.28, 0.16);

    // Assassin Wolf Shadow Form gauntlet claws (asssword-v1.glb): cuff wraps wolf wrists, claws extend along the hand/forearm line
    const wolfWristSockets = this.glbVisuals?.getAssTransformWristSockets() ?? {
      right: [0.016, -0.008, 0.052] as const,
      left: [-0.016, -0.008, 0.052] as const,
    };
    this.rig.assTransformSwordRightGroup.position.set(
      wolfWristSockets.right[0],
      wolfWristSockets.right[1],
      wolfWristSockets.right[2],
    );
    this.rig.assTransformSwordRightGroup.rotation.set(-0.22, Math.PI * 0.48, -0.06);
    this.rig.assTransformSwordLeftGroup.position.set(
      wolfWristSockets.left[0],
      wolfWristSockets.left[1],
      wolfWristSockets.left[2],
    );
    this.rig.assTransformSwordLeftGroup.rotation.set(-0.22, -Math.PI * 0.48, 0.06);

    // Bow: leather-wrapped central riser seated directly inside the curled left palm & thumb lock
    this.rig.bowGroup.position.set(lX, lY, lZ);
    this.rig.bowGroup.rotation.set(Math.PI * 0.48, 0, 0);

    this.rig.handLightningRightGroup.position.set(rX, rY, rZ);
    this.rig.handLightningLeftGroup.position.copy(
      useBow ? this.rig.bowGroup.position : useDagger ? this.rig.leftDaggerGroup.position : this.rig.leftSwordGroup.position,
    );

    // Mage Staff (t = 0): enclosed firmly inside the curled right palm; Seraph Orbs (t = 1): hover cleanly above palms
    const orbRX = THREE.MathUtils.lerp(rX, seraphSockets.right[0] + 0.006, t);
    const orbRY = THREE.MathUtils.lerp(rY, seraphSockets.right[1] + 0.058, t);
    const orbRZ = THREE.MathUtils.lerp(rZ, seraphSockets.right[2] + 0.095, t);
    const orbLX = THREE.MathUtils.lerp(lX - 0.008, seraphSockets.left[0] - 0.006, t);
    const orbLY = THREE.MathUtils.lerp(lY + 0.048, seraphSockets.left[1] + 0.058, t);
    const orbLZ = THREE.MathUtils.lerp(lZ + 0.068, seraphSockets.left[2] + 0.095, t);
    this.rig.orbGroup.position.set(orbRX, orbRY, orbRZ);
    this.rig.orbGroup.rotation.set(
      THREE.MathUtils.lerp(1.22, 0, t),
      THREE.MathUtils.lerp(0.04, 0, t),
      THREE.MathUtils.lerp(-0.07, 0, t),
    );
    this.rig.orbTipAuraGroup.position.set(0, THREE.MathUtils.lerp(0.80, 0.135, t), 0);
    this.rig.orbTipAuraGroup.scale.setScalar(THREE.MathUtils.lerp(1.22, 1.0, t));
    this.rig.leftOrbGroup.position.set(orbLX, orbLY, orbLZ);
    this.rig.orbHandLightningRightGroup.position.set(rX, rY, rZ);
    this.rig.orbHandLightningLeftGroup.position.set(lX, lY, lZ);
  }

  public getSkillCooldownsById(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [id, cd] of Object.entries(this.skillIdCooldowns)) {
      if (cd > 0.01) out[id] = Number(cd.toFixed(2));
    }
    return out;
  }

  public triggerSkill(slot: SkillSlot): { started: boolean; kit: SkillKitId; slot: SkillSlot } {
    const kit = this.getSkillKitId();
    if (
      this.dead ||
      this.transformAnimActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      this.skillActive ||
      this.skillCooldowns[slot - 1] > 0.01
    ) {
      return { started: false, kit, slot };
    }

    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.skillSlamHoldTimer = 0;

    this.skillActive = true;
    this.skillKit = kit;
    this.skillSlot = slot;
    this.activeSkillId = null;
    this.activePosePreset = null;
    this.activeVfxPreset = null;
    this.activeSkillSlotIndex = slot - 1;
    this.skillElapsed = 0;
    this.skillBeatsFired = 0;
    this.skillCooldowns[slot - 1] = this.skillMaxCooldowns[slot - 1];

    if (kit === 'normal_sword') {
      this.skillDuration = slot === 1 ? 0.80 : slot === 2 ? 0.94 : slot === 3 ? 1.04 : 1.12;
      if (!this.armorEquipped) {
        this.setArmorEquipped(true);
      }
    } else if (kit === 'normal_bow') {
      this.skillDuration = slot === 1 ? 0.78 : slot === 2 ? 1.14 : slot === 3 ? 1.02 : 1.04;
      if (slot === 3) {
        this.pendingSkillJumpVel = 9.6;
      }
    } else if (kit === 'normal_orb') {
      this.skillDuration = slot === 1 ? 0.68 : slot === 2 ? 0.84 : slot === 3 ? 0.96 : 1.05;
    } else if (kit === 'seraph_sword') {
      this.skillDuration = slot === 1 ? 1.08 : slot === 2 ? 0.90 : slot === 3 ? 1.24 : 1.52;
    } else if (kit === 'seraph_orb') {
      this.skillDuration = slot === 1 ? 0.95 : slot === 2 ? 1.12 : slot === 3 ? 1.28 : 1.72;
    } else if (kit === 'normal_dagger') {
      this.skillDuration = slot === 1 ? 0.48 : slot === 2 ? 0.74 : slot === 3 ? 0.66 : 1.02;
    } else if (kit === 'seraph_dagger') {
      this.skillDuration = slot === 1 ? 0.56 : slot === 2 ? 0.72 : slot === 3 ? 0.92 : 1.12;
    } else {
      this.skillDuration = slot === 1 ? 0.92 : slot === 2 ? 1.14 : slot === 3 ? 1.38 : 2.12;
    }

    return { started: true, kit, slot };
  }

  public triggerSkillById(
    skillId: string,
    opts?: { bypassCooldown?: boolean; forceStart?: boolean },
  ): { started: boolean; skillId: string; kit: SkillKitId; slot: SkillSlot } {
    const skill = getSkillById(skillId);
    const currentKit = this.getSkillKitId();
    if (!skill) {
      return { started: false, skillId, kit: currentKit, slot: 1 };
    }
    if (skill.posePreset === 'legacy' && skill.legacySlot) {
      if (opts?.bypassCooldown) {
        this.skillCooldowns[skill.legacySlot - 1] = 0;
      }
      if (opts?.forceStart) {
        this.skillActive = false;
      }
      const res = this.triggerSkill(skill.legacySlot);
      if (res.started) {
        this.activeSkillId = skill.id;
        this.activePosePreset = 'legacy';
        this.activeVfxPreset = skill.vfxPreset;
        this.activeSkillSlotIndex = skill.slotIndex;
        this.skillIdCooldowns[skill.id] = skill.cooldown;
      }
      return { started: res.started, skillId: skill.id, kit: res.kit, slot: res.slot };
    }

    const weaponPart =
      skill.classId === 'mage'
        ? 'orb'
        : skill.classId === 'elf'
          ? 'bow'
          : skill.classId === 'assassin'
            ? 'dagger'
            : 'sword';
    const targetKit: SkillKitId = `${skill.form === 'seraph' ? 'seraph_' : 'normal_'}${weaponPart}` as SkillKitId;
    const remCd = this.skillIdCooldowns[skill.id] ?? 0;
    if (
      this.dead ||
      this.transformAnimActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      (!opts?.forceStart && this.skillActive) ||
      (!opts?.bypassCooldown && remCd > 0.01)
    ) {
      return { started: false, skillId: skill.id, kit: targetKit, slot: 1 };
    }

    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.skillSlamHoldTimer = 0;

    const mappedSlot = (((skill.slotIndex % 4) + 1) as SkillSlot);
    this.skillActive = true;
    this.skillKit = targetKit;
    this.skillSlot = mappedSlot;
    this.activeSkillId = skill.id;
    this.activePosePreset = skill.posePreset;
    this.activeVfxPreset = skill.vfxPreset;
    this.activeSkillSlotIndex = skill.slotIndex;
    this.skillElapsed = 0;
    this.skillDuration = skill.castTime;
    this.skillBeatsFired = 0;
    this.skillIdCooldowns[skill.id] = opts?.bypassCooldown ? 0 : skill.cooldown;
    if (skill.posePreset === 'bow_phoenix_strike') {
      this.pendingSkillJumpVel = 9.4;
    }
    if (!this.armorEquipped) {
      this.setArmorEquipped(true);
    }

    return { started: true, skillId: skill.id, kit: targetKit, slot: mappedSlot };
  }

  public notifySkillPlungeLanded(): void {
    if (this.skillActive && this.skillKit === 'seraph_sword' && this.skillSlot === 3) {
      this.skillSlamHoldTimer = 0.36;
      this.landingImpact = 1.0;
    }
  }

  public consumeTransformBurstEvent(): boolean {
    if (this.pendingTransformBurst) {
      this.pendingTransformBurst = false;
      return true;
    }
    return false;
  }

  public isBowDrawing(): boolean {
    return (
      this.weaponMode === 'bow' &&
      ((this.attackActive && !this.attackImpactFired) || this.airVolleyActive)
    );
  }

  public isInBowAction(): boolean {
    if (this.skillActive && (this.skillKit === 'normal_bow' || this.skillKit === 'seraph_bow')) {
      if (this.activePosePreset && this.activePosePreset !== 'legacy') {
        return true;
      }
      return !(this.skillKit === 'normal_bow' && this.skillSlot === 4) && !(this.skillKit === 'seraph_bow' && this.skillSlot === 4);
    }
    return (
      this.weaponMode === 'bow' &&
      ((this.attackActive && this.attackProgress < 0.82) || this.airVolleyActive)
    );
  }

  public setBowAimPitch(pitch: number): void {
    this.bowAimPitch = THREE.MathUtils.clamp(pitch, -0.78, 0.55);
  }

  public syncTransformState(transformed: boolean): void {
    this.transformed = transformed;
    this.transformBlend = transformed ? 1 : 0;
    this.transformAnimActive = false;
    this.glbVisuals?.syncFromRig(this.rig, transformed, this.characterClass);
    this.refreshAppearanceVisibility();
  }

  public forceTriggerSkill(slot: SkillSlot): void {
    this.skillCooldowns[slot - 1] = 0;
    this.skillActive = false;
    this.triggerSkill(slot);
  }

  public setShadowVanished(vanished: boolean): void {
    this.shadowVanished = vanished;
  }

  public isShadowVanished(): boolean {
    return this.shadowVanished;
  }

  private refreshAppearanceVisibility(): void {
    const showSeraph = this.transformed;
    const useBow = this.weaponMode === 'bow';
    const useOrb = this.weaponMode === 'orb';
    const useDagger = this.weaponMode === 'dagger';
    const useSword = !useBow && !useOrb && !useDagger;
    const isMage = this.characterClass === 'mage';
    const isAssassin = this.characterClass === 'assassin';
    const isWolfForm = isAssassin && showSeraph;

    const equippedSwordTier: ArmorSetTier | null =
      this.equippedGear.sword !== 'none' ? this.equippedGear.sword : null;
    const useGlbSword =
      !showSeraph &&
      useSword &&
      equippedSwordTier !== null &&
      Boolean(this.equippedSwordGlbMountsRight[equippedSwordTier]) &&
      Boolean(this.equippedSwordGlbMountsLeft[equippedSwordTier]);

    const equippedDaggerTier: ArmorSetTier | null =
      this.equippedGear.dagger !== 'none' ? this.equippedGear.dagger : null;
    const useGlbDagger =
      !showSeraph &&
      useDagger &&
      equippedDaggerTier !== null &&
      Boolean(this.equippedDaggerGlbMountsRight[equippedDaggerTier]) &&
      Boolean(this.equippedDaggerGlbMountsLeft[equippedDaggerTier]);

    const equippedBowTier: ArmorSetTier | null =
      this.equippedGear.bow !== 'none' ? this.equippedGear.bow : null;
    const useGlbBow =
      !showSeraph &&
      useBow &&
      equippedBowTier !== null &&
      Boolean(this.equippedBowGlbMounts[equippedBowTier]);

    const equippedOrbTier: ArmorSetTier | null =
      this.equippedGear.orb !== 'none' ? this.equippedGear.orb : null;
    const useGlbOrb =
      !showSeraph &&
      useOrb &&
      equippedOrbTier !== null &&
      Boolean(this.equippedOrbGlbMounts[equippedOrbTier]);

    for (const tier of ARMOR_SET_ORDER) {
      const rMount = this.equippedSwordGlbMountsRight[tier];
      const lMount = this.equippedSwordGlbMountsLeft[tier];
      const showThisTier = !showSeraph && useSword && equippedSwordTier === tier;
      if (rMount) rMount.visible = showThisTier;
      if (lMount) lMount.visible = showThisTier;

      // STRICT RULE: Wolf Shadow Form hides/removes ALL dual daggers from both hands
      const rDaggerMount = this.equippedDaggerGlbMountsRight[tier];
      const lDaggerMount = this.equippedDaggerGlbMountsLeft[tier];
      const showThisDaggerTier = !showSeraph && useDagger && equippedDaggerTier === tier;
      if (rDaggerMount) rDaggerMount.visible = showThisDaggerTier;
      if (lDaggerMount) lDaggerMount.visible = showThisDaggerTier;

      const bMount = this.equippedBowGlbMounts[tier];
      if (bMount) bMount.visible = !showSeraph && useBow && equippedBowTier === tier;

      const bAuraCurve = this.equippedBowAuraGlbCurves[tier];
      if (bAuraCurve) bAuraCurve.visible = !showSeraph && useBow && useGlbBow && equippedBowTier === tier;

      const oMount = this.equippedOrbGlbMounts[tier];
      if (oMount) oMount.visible = !showSeraph && useOrb && equippedOrbTier === tier;
    }

    const useElfSeraphBow = this.characterClass === 'elf' && Boolean(this.elfBowGlbRoot);
    if (this.seraphBowGlbRoot) {
      this.seraphBowGlbRoot.visible = showSeraph && useBow && !useElfSeraphBow;
    }
    if (this.elfBowGlbRoot) {
      this.elfBowGlbRoot.visible = showSeraph && useBow && useElfSeraphBow;
    }
    const hasSeraphBowGlb = useElfSeraphBow ? Boolean(this.elfBowGlbRoot) : Boolean(this.seraphBowGlbRoot);

    if (this.seraphOrbGlbRootR) {
      this.seraphOrbGlbRootR.visible = showSeraph && useOrb;
    }
    if (this.seraphOrbGlbRootL) {
      this.seraphOrbGlbRootL.visible = showSeraph && useOrb;
    }
    const hasSeraphOrbGlb = Boolean(this.seraphOrbGlbRootR && this.seraphOrbGlbRootL);

    for (const m of this.baseSwordMeshes) {
      m.visible = !showSeraph && useSword && !useGlbSword;
    }
    for (const m of this.leftBaseSwordMeshes) {
      m.visible = !showSeraph && useSword && !useGlbSword;
    }
    for (const m of this.baseDaggerMeshes) {
      m.visible = !showSeraph && useDagger && !useGlbDagger;
    }
    for (const m of this.leftBaseDaggerMeshes) {
      m.visible = !showSeraph && useDagger && !useGlbDagger;
    }
    for (const m of this.assTransformProceduralSwordMeshes) {
      m.visible = isWolfForm && !this.assTransformSwordGlbAttached;
    }
    if (this.assTransformSwordGlbRootR) {
      this.assTransformSwordGlbRootR.visible = isWolfForm && this.assTransformSwordGlbAttached;
    }
    if (this.assTransformSwordGlbRootL) {
      this.assTransformSwordGlbRootL.visible = isWolfForm && this.assTransformSwordGlbAttached;
    }
    for (const m of this.seraphicSwordMeshes) {
      m.visible = showSeraph && useSword;
    }
    for (const m of this.seraphicProceduralSwordMeshes) {
      m.visible = showSeraph && useSword && !this.seraphSwordGlbAttached;
    }
    for (const m of this.baseBowMeshes) {
      m.visible = !showSeraph && useBow && !useGlbBow;
    }
    for (const m of this.seraphicBowMeshes) {
      m.visible = showSeraph && useBow;
    }
    for (const m of this.seraphicProceduralBowMeshes) {
      m.visible = showSeraph && useBow && !hasSeraphBowGlb;
    }
    for (const m of this.baseOrbMeshes) {
      m.visible = !showSeraph && useOrb && !useGlbOrb;
    }
    for (const m of this.seraphicOrbMeshes) {
      m.visible = showSeraph && useOrb;
    }
    for (const m of this.leftSeraphicOrbMeshes) {
      m.visible = showSeraph && useOrb;
    }
    for (const m of this.seraphicProceduralOrbMeshes) {
      m.visible = showSeraph && useOrb && !hasSeraphOrbGlb;
    }
    for (const m of this.leftSeraphicProceduralOrbMeshes) {
      m.visible = showSeraph && useOrb && !hasSeraphOrbGlb;
    }

    this.glbVisuals?.applyVisibility(
      this.armorEquipped,
      this.equippedGear,
      showSeraph,
      this.characterClass,
    );

    if (this.bowStringMat) {
      this.bowStringMat.emissive.setHex(showSeraph ? 0x0369a1 : 0x0c4a6e);
      this.bowStringMat.emissiveIntensity = showSeraph ? 0.36 : 0.14;
    }

    this.syncWeaponHandMounts(showSeraph ? 1 : 0);

    if (this.rig) {
      const hasSwordGear = showSeraph || this.equippedGear.sword !== 'none';
      const hasBowGear = showSeraph || this.equippedGear.bow !== 'none';
      const hasOrbGear = showSeraph || this.equippedGear.orb !== 'none';
      const hasDaggerGear = !showSeraph && this.equippedGear.dagger !== 'none';
      const wTier = this.weaponUpgradeTier;
      const bTier = this.armorButterflyTier;

      this.rig.swordGroup.visible = useSword && hasSwordGear;
      this.rig.leftSwordGroup.visible = useSword && hasSwordGear;
      this.rig.shieldGroup.visible = false;
      // Human daggers hidden in Wolf Shadow Form; twin asssword-v1.glb attached in left/right sockets instead
      this.rig.daggerGroup.visible = !showSeraph && useDagger && hasDaggerGear;
      this.rig.leftDaggerGroup.visible = !showSeraph && useDagger && hasDaggerGear;
      this.rig.assTransformSwordRightGroup.visible = isWolfForm;
      this.rig.assTransformSwordLeftGroup.visible = isWolfForm;
      // Keep finger claws hidden while wielding twin transformation swords to avoid hand/hilt clipping
      this.rig.wolfClawRightGroup.visible = false;
      this.rig.wolfClawLeftGroup.visible = false;
      this.rig.wolfShadowAuraGroup.visible = isWolfForm;
      this.rig.wolfShadowElectricGroup.visible = isWolfForm;

      this.rig.bowGroup.visible = useBow && hasBowGear;
      this.rig.bowGripAuraGroup.visible = showSeraph && useBow;
      this.rig.quiverGroup.visible = useBow && hasBowGear;
      if (!this.attackActive && !this.airVolleyActive && !this.skillActive) {
        this.rig.nockedArrow.visible = false;
      }
      this.rig.orbGroup.visible = useOrb && hasOrbGear;
      this.rig.leftOrbGroup.visible = showSeraph && useOrb;

      // Weapon upgrade visuals (+6 subtle, +8 stronger, +13 hand lightning, +15 flowing lightning)
      this.rig.upgradeSwordAuraGroup.visible = !showSeraph && useSword && hasSwordGear && wTier >= 6;
      this.rig.leftUpgradeSwordAuraGroup.visible = !showSeraph && useSword && hasSwordGear && wTier >= 6;
      this.rig.upgradeDaggerAuraGroup.visible = !showSeraph && useDagger && hasDaggerGear && wTier >= 6;
      this.rig.leftUpgradeDaggerAuraGroup.visible = !showSeraph && useDagger && hasDaggerGear && wTier >= 6;
      this.rig.upgradeBowAuraGroup.visible = !showSeraph && useBow && hasBowGear && wTier >= 6;
      const hasMatchedBowCurve = Boolean(
        useGlbBow && equippedBowTier && this.equippedBowAuraGlbCurves[equippedBowTier],
      );
      this.rig.upgradeBowDefaultAura.visible = !hasMatchedBowCurve;
      this.rig.handLightningRightGroup.visible =
        (useSword && hasSwordGear && wTier >= 13) || (!showSeraph && useDagger && hasDaggerGear && wTier >= 13);
      this.rig.handLightningLeftGroup.visible =
        (useBow && hasBowGear && wTier >= 13) ||
        (useSword && hasSwordGear && wTier >= 13) ||
        (!showSeraph && useDagger && hasDaggerGear && wTier >= 13);
      this.rig.baseSwordLightningGroup.visible = !showSeraph && useSword && hasSwordGear && wTier >= 15;
      this.rig.leftBaseSwordLightningGroup.visible = !showSeraph && useSword && hasSwordGear && wTier >= 15;
      this.rig.baseDaggerLightningGroup.visible = !showSeraph && useDagger && hasDaggerGear && wTier >= 15;
      this.rig.leftBaseDaggerLightningGroup.visible = !showSeraph && useDagger && hasDaggerGear && wTier >= 15;
      this.rig.baseBowLightningGroup.visible = !showSeraph && useBow && hasBowGear && wTier >= 15;

      // Mage Orb upgrade visuals (+6/+8 orb tip purple glow, +13 hand lightning, +15 tip + hand lightning)
      this.rig.upgradeOrbAuraGroup.visible = !showSeraph && useOrb && hasOrbGear && wTier >= 6;
      this.rig.leftUpgradeOrbAuraGroup.visible = false;
      this.rig.orbHandLightningRightGroup.visible = useOrb && (showSeraph || (hasOrbGear && wTier >= 13));
      this.rig.orbHandLightningLeftGroup.visible = useOrb && showSeraph;
      this.rig.baseOrbLightningGroup.visible = !showSeraph && useOrb && hasOrbGear && wTier >= 15;
      this.rig.leftBaseOrbLightningGroup.visible = false;

      // Tint transformation aura crimson-black for Assassin, violet for Mage, white-gold/sky for Knight & Elf
      const veilMat = this.rig.auraVeilMesh.material as THREE.ShaderMaterial;
      if (veilMat.uniforms.uTint) {
        const tintVec = veilMat.uniforms.uTint.value as THREE.Vector3;
        if (isAssassin) {
          tintVec.set(1.42, 0.14, 0.22);
        } else if (isMage) {
          tintVec.set(0.72, 0.36, 1.55);
        } else {
          tintVec.set(1.0, 1.0, 1.0);
        }
      }
      const moteMat = this.rig.auraParticles.material as THREE.PointsMaterial;
      moteMat.color.setHex(isAssassin ? 0xf43f5e : isMage ? 0xd8b4fe : 0xfff5db);
      const runeMat = this.rig.auraRuneMesh.material as THREE.MeshBasicMaterial;
      runeMat.color.setHex(isAssassin ? 0xdc2626 : isMage ? 0xc084fc : 0xffffff);

      // Armor Set Shoulder Butterfly (+6 small, +8 +white flicker, +13 orange, +15 large + white&orange aura)
      const showButterfly = !this.dead && this.armorEquipped && bTier >= 6;
      this.rig.butterflyRoot.visible = showButterfly;
      this.rig.butterflyWhiteAura.visible = showButterfly && (bTier === 8 || bTier === 15);
      this.rig.butterflyOrangeAura.visible = showButterfly && (bTier === 13 || bTier === 15);
      this.rig.butterflyMotes.visible = showButterfly && bTier >= 8;
    }
  }

  public triggerAttack(bowBackshotHasTarget = false): boolean {
    if (
      this.dead ||
      this.transformAnimActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      this.plungeSlamTimer > 0.12 ||
      (!this.isGrounded && this.weaponMode === 'bow')
    ) {
      return false;
    }
    const wasSliding = this.slideActive;
    if (wasSliding) {
      this.slideActive = false;
      this.attackCooldown = 0;
    }
    if (this.attackActive) {
      if (this.weaponMode !== 'bow' && this.attackProgress > 0.44) {
        this.queuedAttack = true;
      }
      return false;
    }
    if (!wasSliding && this.attackCooldown > 0) return false;

    this.startAttack(wasSliding, bowBackshotHasTarget);
    return true;
  }

  public forceTriggerAttack(bowBackshotHasTarget = false, isSlideCombo = false): void {
    if (this.dead || this.transformAnimActive) return;
    this.slideActive = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.attackCooldown = 0;
    this.startAttack(isSlideCombo, bowBackshotHasTarget);
  }

  public isAttacking(): boolean {
    return this.attackActive;
  }

  public canAutoNormalAttack(): boolean {
    return (
      !this.dead &&
      !this.transformAnimActive &&
      !this.plungeActive &&
      !this.airVolleyActive &&
      !this.skillActive &&
      this.skillSlamHoldTimer <= 0.05 &&
      !this.slideActive &&
      !this.jumpCrouchActive &&
      this.plungeSlamTimer <= 0.12 &&
      !this.attackActive &&
      this.attackCooldown <= 0
    );
  }

  public startJumpCrouch(): void {
    if (this.dead) return;
    this.jumpCrouchActive = true;
    this.jumpCrouchProgress = 0;
    this.slideActive = false;
  }

  public clearJumpCrouch(): void {
    this.jumpCrouchActive = false;
    this.jumpCrouchProgress = 0;
  }

  public triggerSlide(): boolean {
    if (
      this.dead ||
      !this.isGrounded ||
      this.slideActive ||
      this.slideCooldown > 0 ||
      this.plungeActive ||
      this.airVolleyActive
    ) {
      return false;
    }
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.plungeSlamTimer = 0;
    this.slideActive = true;
    this.slideProgress = 0;
    this.slideCooldown = 0.68;
    return true;
  }

  public forceTriggerSlide(): void {
    if (this.dead) return;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.plungeActive = false;
    this.airVolleyActive = false;
    this.plungeSlamTimer = 0;
    this.slideActive = true;
    this.slideProgress = 0;
    this.slideCooldown = 0.2;
  }

  public isSliding(): boolean {
    return this.slideActive;
  }

  public triggerPlungeSlash(): boolean {
    if (this.dead || this.plungeActive || this.airVolleyActive) return false;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeActive = true;
    this.plungeElapsed = 0;
    this.plungeSlamTimer = 0;
    this.comboStep = 3;
    this.currentCombo = 3;
    return true;
  }

  public canTriggerBowAirVolley(): boolean {
    return (
      !this.dead &&
      this.weaponMode === 'bow' &&
      !this.airVolleyActive &&
      !this.bowAirVolleyUsedInAir &&
      !this.plungeActive &&
      !this.transformAnimActive
    );
  }

  public triggerBowAirVolley(): boolean {
    if (!this.canTriggerBowAirVolley()) return false;
    this.bowAirVolleyUsedInAir = true;
    this.jumpCrouchActive = false;
    this.attackActive = false;
    this.queuedAttack = false;
    this.slideActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = true;
    this.airVolleyElapsed = 0;
    this.airVolleyShotsFired = 0;
    this.volleyHideArrowTimer = 0;
    this.comboStep = 3;
    this.currentCombo = 3;
    return true;
  }

  public isInBowAirVolley(): boolean {
    return this.airVolleyActive;
  }

  public isPlunging(): boolean {
    return this.plungeActive || this.plungeSlamTimer > 0.04;
  }

  public notifyPlungeLanded(): void {
    this.plungeActive = false;
    this.plungeSlamTimer = 0.44;
    this.landingImpact = 1.0;
    this.attackCooldown = 0.14;
    if (this.rig) this.rig.pelvis.visible = true;
    if (this.glbVisuals) this.glbVisuals.skinnedGroup.visible = true;
  }

  public triggerHeroicShowcasePose(cls: CharacterClass = this.characterClass): void {
    if (this.dead) return;
    this.showcaseActive = true;
    this.showcaseElapsed = 0;
    this.showcaseClass = cls;
    this.showcaseDuration = cls === 'elf' ? 1.38 : cls === 'mage' ? 1.42 : cls === 'assassin' ? 2.15 : 1.48;
    this.bowDrawAmount = 0;
    this.bowIkWeight = 0;
  }

  public clearHeroicShowcasePose(): void {
    this.showcaseActive = false;
    this.showcaseElapsed = 0;
  }

  public triggerDeath(): void {
    if (this.dead) return;
    this.dead = true;
    this.deathElapsed = 0;
    this.showcaseActive = false;
    this.showcaseElapsed = 0;
    this.attackActive = false;
    this.queuedAttack = false;
    this.jumpCrouchActive = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = false;
    this.transformAnimActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.bowDrawAmount = 0;
    this.bowIkWeight = 0;
    this.combatForwardSpeed = 0;
    this.slideForwardSpeed = 0;
    this.shadowVanished = false;
    this.refreshAppearanceVisibility();
  }

  public revive(): void {
    this.dead = false;
    this.deathElapsed = 0;
    this.attackActive = false;
    this.queuedAttack = false;
    this.jumpCrouchActive = false;
    this.slideActive = false;
    this.plungeActive = false;
    this.plungeSlamTimer = 0;
    this.airVolleyActive = false;
    this.bowAirVolleyUsedInAir = false;
    this.transformAnimActive = false;
    this.skillActive = false;
    this.skillSlamHoldTimer = 0;
    this.shieldHiddenForThrow = false;
    this.shadowVanished = false;
    this.skillCooldowns = [0, 0, 0, 0];
    this.skillIdCooldowns = {};
    this.activeSkillId = null;
    this.activePosePreset = null;
    this.activeVfxPreset = null;
    this.bowDrawAmount = 0;
    this.bowIkWeight = 0;
    this.combatForwardSpeed = 0;
    this.slideForwardSpeed = 0;
    this.landingImpact = 0;
    this.isGrounded = true;
    this.airWeight = 0;
    this.refreshAppearanceVisibility();
  }

  public setAirborneState(grounded: boolean, verticalVel: number, landedJustNow: boolean): void {
    this.isGrounded = grounded;
    this.verticalVel = verticalVel;
    if (grounded) {
      this.bowAirVolleyUsedInAir = false;
    } else {
      this.jumpCrouchActive = false;
    }
    if (landedJustNow && !this.plungeActive) {
      const impact = THREE.MathUtils.clamp(-verticalVel / 13.5, 0.35, 1.0);
      this.landingImpact = Math.max(this.landingImpact, impact);
    }
  }

  private startAttack(fromSlide = false, bowBackshotHasTarget = false): void {
    this.showcaseActive = false;
    this.showcaseElapsed = 0;
    this.attackActive = true;
    this.attackProgress = 0;
    this.attackImpactFired = false;
    this.queuedAttack = false;
    this.slideComboMode = 'none';
    this.bowBackshotHasTarget = false;

    if (this.weaponMode === 'bow') {
      this.comboStep = 1;
      this.currentCombo = 1;
      if (fromSlide) {
        this.slideComboMode = 'bow_backshot';
        this.bowBackshotHasTarget = bowBackshotHasTarget;
        this.attackDuration = 0.64;
      } else {
        this.attackDuration = 0.72;
      }
    } else if (this.weaponMode === 'orb') {
      if (fromSlide) {
        this.slideComboMode = 'orb_vortex';
        this.comboStep = 2;
        this.currentCombo = 2;
        this.attackDuration = 0.66;
      } else {
        this.comboStep = (this.comboStep % 2) + 1;
        this.currentCombo = this.comboStep;
        this.attackDuration = 0.56;
      }
    } else if (this.weaponMode === 'dagger') {
      if (fromSlide) {
        this.slideComboMode = 'dagger_spin';
        this.comboStep = 2;
        this.currentCombo = 2;
        this.attackDuration = 0.44;
      } else {
        this.comboStep = (this.comboStep % 3) + 1;
        this.currentCombo = this.comboStep;
        if (this.characterClass === 'assassin' && this.transformed) {
          const stepDef = ASSASSIN_WOLF_CLAW_COMBO[this.comboStep - 1] ?? ASSASSIN_WOLF_CLAW_COMBO[0];
          this.attackDuration = stepDef.duration;
        } else {
          this.attackDuration = this.comboStep === 1 ? 0.34 : this.comboStep === 2 ? 0.38 : 0.46;
        }
      }
    } else if (fromSlide) {
      this.slideComboMode = 'sword_spin';
      this.comboStep = 2;
      this.currentCombo = 2;
      this.attackDuration = 0.62;
    } else {
      this.comboStep = (this.comboStep % 3) + 1;
      this.currentCombo = this.comboStep;
      this.attackDuration = this.comboStep === 1 ? 0.48 : this.comboStep === 2 ? 0.58 : 0.64;
    }
  }

  public update(
    rawDt: number,
    moveIntensity: number,
    isRunning: boolean,
    onAttackImpact?: (ev: AttackImpactEvent) => void,
    onSkillEvent?: (ev: SkillEvent) => void,
  ): void {
    // Clamp frame delta to prevent skeleton damping overshoots during mobile lag spikes or tab switches
    const frameDt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0), 0.05) : 0;
    let dt = frameDt;
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - frameDt);
      dt = frameDt * 0.04;
    }
    this.idleTime += dt;
    for (let i = 0; i < 4; i++) {
      if (this.skillCooldowns[i] > 0) {
        this.skillCooldowns[i] = Math.max(0, this.skillCooldowns[i] - frameDt);
      }
    }
    for (const id of Object.keys(this.skillIdCooldowns)) {
      const rem = this.skillIdCooldowns[id];
      if (rem > 0) {
        this.skillIdCooldowns[id] = Math.max(0, rem - frameDt);
      }
    }
    if (this.skillSlamHoldTimer > 0) {
      this.skillSlamHoldTimer = Math.max(0, this.skillSlamHoldTimer - dt);
    }
    if (this.attackCooldown > 0) {
      this.attackCooldown = Math.max(0, this.attackCooldown - frameDt);
    }
    if (this.slideCooldown > 0) {
      this.slideCooldown = Math.max(0, this.slideCooldown - frameDt);
    }
    if (this.landingImpact > 0) {
      this.landingImpact = Math.max(0, this.landingImpact - dt * 3.4);
    }
    if (this.plungeSlamTimer > 0) {
      this.plungeSlamTimer = Math.max(0, this.plungeSlamTimer - dt);
    }
    if (this.volleyHideArrowTimer > 0) {
      this.volleyHideArrowTimer = Math.max(0, this.volleyHideArrowTimer - dt);
    }
    this.airWeight = THREE.MathUtils.damp(this.airWeight, this.isGrounded ? 0 : 1, this.isGrounded ? 18 : 16, dt);
    this.transformBlend = THREE.MathUtils.damp(this.transformBlend, this.transformed ? 1 : 0, 8.5, dt);
    this.hoverBlend = THREE.MathUtils.damp(
      this.hoverBlend,
      this.transformed &&
        this.characterClass !== 'assassin' &&
        !this.dead &&
        !this.slideActive &&
        !this.plungeActive &&
        !this.skillActive
        ? 1
        : 0,
      6.5,
      dt,
    );

    // Track angular turn velocity for natural lean & cape sway
    let yawDiff = this.group.rotation.y - this.prevCharYaw;
    if (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    if (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    this.prevCharYaw = this.group.rotation.y;
    const rawYawRate = dt > 0.001 ? yawDiff / dt : 0;
    this.smoothedYawRate = THREE.MathUtils.damp(this.smoothedYawRate, THREE.MathUtils.clamp(rawYawRate, -6, 6), 8, dt);

    // Smooth locomotion state blend: 0 = idle, 1 = walk, 2 = run
    let targetBlend = 0;
    if (moveIntensity > 0.04) {
      this.showcaseActive = false;
      targetBlend = isRunning
        ? 1 + THREE.MathUtils.clamp((moveIntensity - 0.52) / 0.48, 0, 1)
        : THREE.MathUtils.clamp(moveIntensity / 0.55, 0.3, 1);
      this.locomotionState = isRunning ? 'run' : 'walk';
    } else {
      this.locomotionState = 'idle';
    }

    this.moveBlend = THREE.MathUtils.damp(this.moveBlend, targetBlend, 8.5, dt);

    if (this.moveBlend > 0.02) {
      const walkFreq = 6.2;
      const runFreq = 10.4;
      const freq =
        this.moveBlend <= 1
          ? THREE.MathUtils.lerp(4.0, walkFreq, this.moveBlend)
          : THREE.MathUtils.lerp(walkFreq, runFreq, this.moveBlend - 1);
      this.gaitPhase += dt * freq;
    }

    const walkW = THREE.MathUtils.clamp(this.moveBlend, 0, 1) * (1 - THREE.MathUtils.clamp(this.moveBlend - 1, 0, 1));
    const runW = THREE.MathUtils.clamp(this.moveBlend - 1, 0, 1);
    const idleW = 1 - THREE.MathUtils.clamp(this.moveBlend, 0, 1);

    const isBow = this.weaponMode === 'bow';
    const isOrb = this.weaponMode === 'orb';
    const isDagger = this.weaponMode === 'dagger';
    const isWolfForm = this.characterClass === 'assassin' && this.transformed;
    const hasSwordWeapon = !isBow && !isOrb && !isDagger && (this.transformed || this.equippedGear.sword !== 'none');
    const hasDaggerWeapon = isDagger && !isWolfForm && this.equippedGear.dagger !== 'none';
    const hasOrbWeapon = isOrb && (this.transformed || this.equippedGear.orb !== 'none');
    const hasArmorStance =
      this.transformed ||
      (this.armorEquipped &&
        (this.equippedGear.helm !== 'none' ||
          this.equippedGear.armor !== 'none' ||
          this.equippedGear.arms !== 'none' ||
          this.equippedGear.boots !== 'none'));
    const hasWeaponGear = hasArmorStance || hasSwordWeapon || hasDaggerWeapon || isWolfForm || isBow || hasOrbWeapon;

    // 1. BIOMECHANICAL LOWER-BODY GAIT & GROUNDED STANCE
    const s = Math.sin(this.gaitPhase);
    const c = Math.cos(this.gaitPhase);
    const activeGait = walkW + runW;

    const isAssassinRun = this.characterClass === 'assassin';
    const ninjaStrideBoost = isAssassinRun ? 1 + runW * 0.14 : 1;
    const hipFwdAmp = (walkW * 0.44 + runW * 0.72) * ninjaStrideBoost;
    const hipBackAmp = (walkW * 0.36 + runW * 0.58) * ninjaStrideBoost;
    const kneeSwingPeak = (walkW * 0.64 + runW * 1.08) * (isAssassinRun ? 1 + runW * 0.08 : 1);
    const kneeStanceYield = walkW * 0.15 + runW * 0.25;

    const idleAliveW = idleW * (1 - this.combatStanceWeight) * (this.dead ? 0 : 1);
    const breathCycle = Math.sin(this.idleTime * 2.05);
    const weightShift = Math.sin(this.idleTime * 0.76);
    const armMicroSway = Math.sin(this.idleTime * 1.48 + 0.55);
    const armCounterSway = Math.cos(this.idleTime * 1.24 - 0.35);

    // Relaxed natural bilateral weight shift & soft knees in Idle (preserves original GLB silhouette without bow-leg spread)
    const idleLeftKneeRelax = Math.max(0, -weightShift) * 0.036 * idleAliveW;
    const idleRightKneeRelax = Math.max(0, weightShift) * 0.036 * idleAliveW;

    const idleHipLeftX = (hasWeaponGear ? -0.036 : -0.026) - idleLeftKneeRelax * 0.45;
    const idleHipRightX = (hasWeaponGear ? -0.028 : -0.020) - idleRightKneeRelax * 0.45;
    const idleKneeLeft = (hasWeaponGear ? 0.058 : 0.044) + idleLeftKneeRelax;
    const idleKneeRight = (hasWeaponGear ? 0.048 : 0.038) + idleRightKneeRelax;
    const idleSpread = hasWeaponGear ? 0.042 : 0.024;

    // Asymmetric natural stride: deeper forward reach than trailing push-off
    let leftHipX =
      (-Math.max(0, s) * hipFwdAmp + Math.max(0, -s) * hipBackAmp) +
      idleW * idleHipLeftX;
    let rightHipX =
      (-Math.max(0, -s) * hipFwdAmp + Math.max(0, s) * hipBackAmp) +
      idleW * idleHipRightX;
    let leftHipZ = -(idleSpread * idleW + 0.022 * activeGait) + weightShift * 0.012 * idleAliveW;
    let rightHipZ = idleSpread * idleW + 0.022 * activeGait + weightShift * 0.012 * idleAliveW;
    // Keep feet aligned cleanly along travel axis during walk/run and subtle in idle (no duck-foot splay)
    let leftHipY = -0.024 * idleW;
    let rightHipY = 0.032 * idleW;

    // Swing-phase knee flexion peaks through mid-swing (c > 0 left, c < 0 right)
    // plus weight-acceptance knee cushion immediately after heel strike
    const leftSwingClear = Math.max(0, c) * kneeSwingPeak + Math.max(0, -s) * (walkW * 0.24 + runW * 0.42);
    const leftStanceCushion = Math.max(0, -c) * kneeStanceYield + Math.max(0, s) * (walkW * 0.09 + runW * 0.18);
    const rightSwingClear = Math.max(0, -c) * kneeSwingPeak + Math.max(0, s) * (walkW * 0.24 + runW * 0.42);
    const rightStanceCushion = Math.max(0, c) * kneeStanceYield + Math.max(0, -s) * (walkW * 0.09 + runW * 0.18);

    let leftKneeSwing = leftSwingClear + leftStanceCushion + idleW * idleKneeLeft;
    let rightKneeSwing = rightSwingClear + rightStanceCushion + idleW * idleKneeRight;

    // 3-beat grounded foot roll: heel-strike dorsiflexion -> flat sole mid-stance -> toe push-off plantarflexion
    const leftHeelStrike = Math.max(0, s) * Math.max(0, c * 0.65 + 0.55) * (walkW * 0.16 + runW * 0.10);
    const rightHeelStrike = Math.max(0, -s) * Math.max(0, -c * 0.65 + 0.55) * (walkW * 0.16 + runW * 0.10);
    const leftPushOff = Math.max(0, -s) * (walkW * 0.28 + runW * 0.46);
    const rightPushOff = Math.max(0, s) * (walkW * 0.28 + runW * 0.46);
    const leftFlatTarget = -(leftHipX + leftKneeSwing);
    const rightFlatTarget = -(rightHipX + rightKneeSwing);
    const leftStanceBlend = THREE.MathUtils.clamp(0.48 - 0.56 * c, 0, 1);
    const rightStanceBlend = THREE.MathUtils.clamp(0.48 + 0.56 * c, 0, 1);
    const gaitAnkleLeft = leftFlatTarget * leftStanceBlend + leftPushOff - leftHeelStrike;
    const gaitAnkleRight = rightFlatTarget * rightStanceBlend + rightPushOff - rightHeelStrike;
    let leftAnkleX = idleW * -(idleHipLeftX + idleKneeLeft) + activeGait * gaitAnkleLeft;
    let rightAnkleX = idleW * -(idleHipRightX + idleKneeRight) + activeGait * gaitAnkleRight;

    const breathBob = breathCycle * 0.009 * idleAliveW;
    const breathArmSway = (armMicroSway * 0.026 + breathCycle * 0.018) * idleAliveW;
    // Lateral hip shift over planted stance leg + slow weight shift in idle
    const targetPelvisX = -c * (walkW * 0.025 + runW * 0.014) + weightShift * 0.022 * idleAliveW;

    let pelvisYaw =
      s * (walkW * 0.078 + runW * 0.135) +
      idleW * (hasWeaponGear && !isBow ? 0.08 : 0) +
      Math.sin(this.idleTime * 0.62) * 0.040 * idleAliveW;
    let pelvisRoll =
      c * (walkW * 0.036 + runW * 0.048) -
      this.smoothedYawRate * 0.028 * activeGait +
      weightShift * 0.024 * idleAliveW;

    // 2. UPPER BODY & NATURAL COUNTER-SWING ACROSS ALL CLASSES
    // Assassin sprints with an agile low-center ninja forward lean and fluid backward swept arms
    let spineLeanX =
      walkW * (isAssassinRun ? 0.12 : 0.062) +
      runW * (isAssassinRun ? 0.42 : hasSwordWeapon && !isBow ? 0.225 : 0.205) +
      idleW * (hasWeaponGear ? 0.048 : 0.022) +
      (-0.032 * breathCycle + Math.sin(this.idleTime * 0.88) * 0.014) * idleAliveW;
    let spineTwistY =
      -s * (walkW * 0.095 + runW * (isAssassinRun ? 0.15 : hasSwordWeapon && !isBow ? 0.19 : 0.17)) +
      idleW * (hasWeaponGear && !isBow ? 0.16 : isBow ? 0.02 : 0.08) +
      (-weightShift * (isBow ? 0.022 : 0.045) + Math.sin(this.idleTime * 0.54) * (isBow ? 0.022 : 0.040)) * idleAliveW;
    let spineSideZ = -c * (walkW * 0.016 + runW * 0.026) - weightShift * (isBow ? 0.012 : 0.022) * idleAliveW;

    const armAmp = walkW * 0.36 + runW * 0.78;
    const leftArmFwdFlex = Math.max(0, -s);
    const rightArmFwdFlex = Math.max(0, s);

    let leftShoulderX = isBow
      ? (0.04 + breathCycle * 0.012 + armCounterSway * 0.008) * idleW + (-0.06 * walkW - 0.28 * runW + s * armAmp * 0.24)
      : isWolfForm
        ? (-0.34 + breathArmSway) * idleW + (s * armAmp * 0.22 + 0.18 * walkW) + (0.94 + s * 0.12) * runW
        : hasDaggerWeapon
          ? (-0.28 + breathArmSway) * idleW + (s * armAmp * 0.22 + 0.18 * walkW) + (0.96 + s * 0.12) * runW
          : hasOrbWeapon
            ? ((this.transformed ? -0.30 : 0.04) + breathArmSway) * idleW + (s * armAmp * 0.64 - 0.04 * walkW - 0.14 * runW)
            : hasSwordWeapon
              ? (-0.01 + breathArmSway) * idleW + (s * armAmp * 0.58 - 0.04 * walkW - 0.14 * runW)
              : s * armAmp + breathArmSway;
    let leftShoulderZ = isBow
      ? -(0.14 * idleW + breathCycle * 0.010 * idleAliveW + 0.12 * activeGait)
      : isWolfForm
        ? -(0.28 * idleW + breathCycle * 0.02 * idleAliveW + 0.18 * walkW + 0.34 * runW)
        : hasDaggerWeapon
          ? -(0.18 * idleW + breathCycle * 0.016 * idleAliveW + 0.16 * walkW + 0.34 * runW)
          : hasOrbWeapon
            ? -(0.15 * idleW + breathCycle * 0.018 * idleAliveW + 0.11 * walkW + 0.15 * runW)
            : hasSwordWeapon
              ? -(0.22 * idleW + breathCycle * 0.020 * idleAliveW + 0.16 * walkW + 0.20 * runW)
              : -(0.07 * idleW + 0.08 * walkW + 0.11 * runW);
    let leftShoulderY = isBow
      ? 0.03 * idleW + 0.06 * walkW + 0.08 * runW + armMicroSway * 0.014 * idleAliveW
      : isWolfForm
        ? 0.18 * idleW + armMicroSway * 0.025 * idleAliveW + 0.10 * walkW - 0.14 * runW
        : hasDaggerWeapon
          ? 0.34 * idleW + armMicroSway * 0.016 * idleAliveW + 0.08 * walkW - 0.14 * runW
          : hasOrbWeapon
            ? (this.transformed ? 0.18 : 0.08) * idleW + armMicroSway * 0.028 * idleAliveW + s * 0.06 * activeGait
            : hasSwordWeapon
              ? 0.10 * idleW + armMicroSway * 0.020 * idleAliveW + 0.10 * activeGait
              : 0.05 * idleW + s * 0.05 * activeGait;
    let leftElbowX = isBow
      ? -(0.16 * idleW + breathCycle * 0.010 * idleAliveW + 0.22 * walkW + 0.56 * runW + leftArmFwdFlex * 0.08 * activeGait)
      : isWolfForm
        ? -(0.72 * idleW + breathCycle * 0.024 * idleAliveW + 0.34 * walkW + 0.24 * runW)
        : hasDaggerWeapon
          ? -(0.92 * idleW + breathCycle * 0.02 * idleAliveW + 0.34 * walkW + 0.22 * runW)
          : hasOrbWeapon
            ? -((this.transformed ? 0.68 : 0.26) * idleW + armCounterSway * 0.030 * idleAliveW + 0.36 * walkW + 0.88 * runW + leftArmFwdFlex * (0.16 * walkW + 0.30 * runW))
            : hasSwordWeapon
              ? -(0.32 * idleW + breathCycle * 0.022 * idleAliveW + 0.42 * walkW + 0.84 * runW + leftArmFwdFlex * (0.16 * walkW + 0.28 * runW))
              : -(0.16 * idleW + 0.30 * walkW + 1.02 * runW + leftArmFwdFlex * (0.18 * walkW + 0.32 * runW));

    let rightShoulderX = isBow
      ? (0.04 + armCounterSway * 0.014) * idleW + (-s * armAmp * 0.64 - 0.04 * walkW - 0.14 * runW)
      : isWolfForm
        ? (-0.34 - breathArmSway) * idleW + (-s * armAmp * 0.22 + 0.18 * walkW) + (0.94 - s * 0.12) * runW
        : hasDaggerWeapon
          ? (-0.22 - breathArmSway) * idleW + (-s * armAmp * 0.22 + 0.18 * walkW) + (0.96 - s * 0.12) * runW
          : hasOrbWeapon
            ? ((this.transformed ? -0.34 : -0.18) - breathArmSway * 0.65) * idleW +
              (-s * armAmp * (this.transformed ? 0.56 : 0.24) - (this.transformed ? 0.08 : 0.16) * walkW - (this.transformed ? 0.18 : 0.24) * runW)
            : hasSwordWeapon
              ? (0.06 - breathArmSway) * idleW + (-s * armAmp * 0.58 - 0.04 * walkW - 0.14 * runW)
              : -s * armAmp - breathArmSway;
    let rightShoulderZ = isBow
      ? 0.14 * idleW + breathCycle * 0.010 * idleAliveW + 0.11 * activeGait
      : isWolfForm
        ? 0.28 * idleW + breathCycle * 0.02 * idleAliveW + 0.18 * walkW + 0.34 * runW
        : hasDaggerWeapon
          ? 0.22 * idleW + breathCycle * 0.018 * idleAliveW + 0.16 * walkW + 0.34 * runW
          : hasOrbWeapon
            ? (this.transformed ? 0.15 : 0.18) * idleW + breathCycle * 0.016 * idleAliveW + (this.transformed ? 0.13 : 0.16) * walkW + (this.transformed ? 0.16 : 0.18) * runW
            : hasSwordWeapon
              ? 0.22 * idleW + breathCycle * 0.020 * idleAliveW + 0.16 * walkW + 0.20 * runW
              : 0.05 * idleW + 0.08 * walkW + 0.11 * runW;
    let rightShoulderY = isBow
      ? -0.03 * idleW - armCounterSway * 0.012 * idleAliveW - s * 0.04 * activeGait
      : isWolfForm
        ? -0.18 * idleW - armMicroSway * 0.025 * idleAliveW - 0.10 * walkW + 0.14 * runW
        : hasDaggerWeapon
          ? -0.16 * idleW - armMicroSway * 0.016 * idleAliveW - 0.08 * walkW + 0.14 * runW
          : hasOrbWeapon
            ? -0.08 * idleW - armMicroSway * 0.020 * idleAliveW - 0.06 * activeGait
            : hasSwordWeapon
              ? -0.10 * idleW - armMicroSway * 0.020 * idleAliveW - 0.10 * activeGait
              : -0.04 * idleW - s * 0.05 * activeGait;
    let rightElbowX = isBow
      ? -(0.16 * idleW + armMicroSway * 0.012 * idleAliveW + 0.26 * walkW + 0.78 * runW + rightArmFwdFlex * (0.14 * walkW + 0.28 * runW))
      : isWolfForm
        ? -(0.72 * idleW + breathCycle * 0.024 * idleAliveW + 0.34 * walkW + 0.24 * runW)
        : hasDaggerWeapon
          ? -(0.52 * idleW + breathCycle * 0.02 * idleAliveW + 0.32 * walkW + 0.22 * runW)
          : hasOrbWeapon
            ? -((this.transformed ? 0.66 : 0.82) * idleW +
              breathCycle * 0.024 * idleAliveW +
              (this.transformed ? 0.46 : 0.78) * walkW +
              (this.transformed ? 0.82 : 0.90) * runW +
              rightArmFwdFlex * ((this.transformed ? 0.12 : 0.08) * walkW + (this.transformed ? 0.24 : 0.14) * runW))
            : hasSwordWeapon
              ? -(0.36 * idleW + breathCycle * 0.022 * idleAliveW + 0.42 * walkW + 0.84 * runW + rightArmFwdFlex * (0.16 * walkW + 0.28 * runW))
              : -(0.14 * idleW + 0.30 * walkW + 1.00 * runW + rightArmFwdFlex * (0.18 * walkW + 0.32 * runW));

    let leftWristX =
      isBow
        ? 0.28 * idleW + 0.18 * walkW + 0.06 * runW + armMicroSway * 0.008 * idleAliveW
        : isAssassinRun
          ? -0.18 * runW + armMicroSway * 0.010 * idleAliveW
          : hasSwordWeapon
            ? 0.03 * idleW + armMicroSway * 0.012 * idleAliveW + 0.08 * walkW + 0.12 * runW
            : hasOrbWeapon
              ? Math.sin(this.idleTime * 1.75) * 0.045 * idleAliveW
              : 0;
    let leftWristY =
      isBow
        ? 0.04 * idleW + 0.03 * activeGait
        : hasSwordWeapon && !isAssassinRun
          ? 0.04 * idleW + 0.04 * runW
          : 0;
    let leftWristZ =
      isBow
        ? -0.06 * idleW - 0.04 * activeGait
        : hasSwordWeapon && !isAssassinRun
          ? -0.04 * idleW - 0.04 * runW
          : 0;
    let rightWristX =
      isAssassinRun
        ? -0.18 * runW + armCounterSway * 0.010 * idleAliveW
        : hasSwordWeapon && !isBow
          ? 0.03 * idleW - armMicroSway * 0.012 * idleAliveW + 0.08 * walkW + 0.12 * runW
          : hasOrbWeapon
            ? (this.transformed ? 0.16 : -0.08) * idleW + Math.cos(this.idleTime * 1.75) * 0.03 * idleAliveW + (this.transformed ? 0 : -0.06 * activeGait)
            : 0.02 * idleW + armCounterSway * 0.012 * idleAliveW;
    let rightWristY =
      hasSwordWeapon && !isBow && !isAssassinRun
        ? -0.04 * idleW - 0.04 * runW
        : hasOrbWeapon
          ? (this.transformed ? -0.08 : -0.04) * idleW
          : isBow
            ? -0.03 * idleW
            : 0;
    let rightWristZ =
      hasSwordWeapon && !isBow && !isAssassinRun
        ? 0.04 * idleW + 0.04 * runW
        : hasOrbWeapon && !this.transformed
          ? -0.06 * idleW
          : isBow
            ? 0.04 * idleW
            : 0;

    let targetLeftFist = hasWeaponGear ? 0.96 : runW * 0.85 + walkW * 0.25;
    let targetRightFist = hasWeaponGear ? 0.98 : runW * 0.85 + walkW * 0.25;

    // 3. FLUID ARCHERY DRAW & 3-HIT COMBO
    let slashOpacity = 0;
    let slashScale = 1;
    let slashProgress = 0;
    let leftSlashOpacity = 0;
    let leftSlashScale = 1;
    let leftSlashProgress = 0;
    let bashOpacity = 0;
    let bashScale = 1;
    let bashProgress = 0;
    let targetSlashLight = 0;
    let targetSlashPulse = 0;
    let targetCombatForwardSpeed = 0;
    let targetSlideForwardSpeed = 0;
    let spinYawAdditive = 0;
    let pelvisPitchFlip = 0;
    let customPelvisYOverride: number | null = null;
    let showcaseAirLift = 0;

    // 2A. SERAPHIC FLOATING HOVER POSTURE (natural fluid levitation with relaxed limbs & gentle glide sway)
    const isMageClass = this.characterClass === 'mage';
    const baseHoverHeight = isMageClass ? 0.28 : 0.36;
    const hoverBobAmp = isMageClass ? 0.036 : 0.048;
    const hoverLift =
      this.hoverBlend *
      (1 - this.airWeight) *
      (baseHoverHeight + Math.sin(this.idleTime * 2.05) * hoverBobAmp);
    if (this.hoverBlend > 0.01 && !this.attackActive && !this.slideActive && !this.plungeActive && !this.airVolleyActive && !this.transformAnimActive) {
      const hw = this.hoverBlend * (1 - this.airWeight);
      const floatBob = Math.sin(this.idleTime * 2.05) * 0.032;
      const glideSway = s * (walkW * 0.12 + runW * 0.22);

      // Relaxed, natural hovering legs (never stiff bent crouch; smooth forward glide lean when moving)
      const hoverLeftHipX = isMageClass
        ? THREE.MathUtils.lerp(-0.22 + floatBob, -0.18 - glideSway * 0.45, activeGait)
        : THREE.MathUtils.lerp(-0.34 + floatBob, -0.26 - glideSway * 0.5, activeGait);
      const hoverRightHipX = isMageClass
        ? THREE.MathUtils.lerp(0.12 - floatBob * 0.5, 0.18 + glideSway * 0.45, activeGait)
        : THREE.MathUtils.lerp(0.16 - floatBob * 0.5, 0.22 + glideSway * 0.5, activeGait);
      const hoverLeftKnee = isMageClass
        ? THREE.MathUtils.lerp(0.42, 0.36 + c * 0.08, activeGait)
        : THREE.MathUtils.lerp(0.68, 0.56 + c * 0.10, activeGait);
      const hoverRightKnee = isMageClass
        ? THREE.MathUtils.lerp(0.24, 0.28 - c * 0.08, activeGait)
        : THREE.MathUtils.lerp(0.22, 0.30 - c * 0.10, activeGait);

      leftHipX = THREE.MathUtils.lerp(leftHipX, hoverLeftHipX, hw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, hoverRightHipX, hw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.07, hw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.07, hw);
      leftHipY = THREE.MathUtils.lerp(leftHipY, -0.03 * idleW, hw);
      rightHipY = THREE.MathUtils.lerp(rightHipY, 0.04 * idleW, hw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, hoverLeftKnee, hw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, hoverRightKnee, hw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, isMageClass ? 0.26 : 0.34, hw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, isMageClass ? 0.28 : 0.38, hw);

      pelvisYaw = THREE.MathUtils.lerp(pelvisYaw, (isBow ? 0.02 : 0.06) * idleW + glideSway * 0.20, hw);
      pelvisRoll = THREE.MathUtils.lerp(pelvisRoll, c * 0.022 * activeGait - this.smoothedYawRate * 0.04 * activeGait, hw);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.03 * idleW + 0.15 * walkW + 0.26 * runW, hw);
      spineTwistY = THREE.MathUtils.lerp(spineTwistY, (isBow ? 0.02 : 0.10) * idleW - glideSway * 0.22, hw);

      leftShoulderX = THREE.MathUtils.lerp(
        leftShoulderX,
        (isBow ? 0.03 : 0.02) * idleW + glideSway * 0.45 + 0.05 * activeGait + floatBob,
        hw,
      );
      leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, this.transformed && !isBow ? -0.20 : -0.14, hw);
      leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, this.transformed && !isBow ? 0.10 : isBow ? 0.03 * idleW + 0.08 * activeGait : 0.14, hw);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, (isBow ? -0.18 : -0.32) * idleW - 0.30 * activeGait, hw);
      if (this.transformed && !isBow) {
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.06 * idleW + 0.06 * activeGait, hw);
        leftWristY = THREE.MathUtils.lerp(leftWristY, 0.04 * idleW, hw);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.04 * idleW, hw);
      } else if (isBow) {
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.24 * idleW + 0.12 * activeGait, hw);
        leftWristY = THREE.MathUtils.lerp(leftWristY, 0.04 * idleW, hw);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.06 * idleW, hw);
      }

      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, (isBow ? 0.03 : 0.02) * idleW - glideSway * 0.45 + 0.05 * activeGait - floatBob, hw);
      rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, this.transformed && !isBow ? 0.20 : 0.14, hw);
      rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, this.transformed && !isBow ? -0.10 : -0.03, hw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, (isBow ? -0.18 : -0.34) * idleW - 0.34 * activeGait, hw);
      if (this.transformed && !isBow) {
        rightWristX = THREE.MathUtils.lerp(rightWristX, 0.06 * idleW + 0.06 * activeGait, hw);
        rightWristY = THREE.MathUtils.lerp(rightWristY, -0.04 * idleW, hw);
        rightWristZ = THREE.MathUtils.lerp(rightWristZ, 0.04 * idleW, hw);
      }
    }

    // 2B. 4-PHASE JUMP CYCLE: PRE-JUMP CROUCH -> LAUNCH EXTENSION -> APEX TUCK -> DESCENT REACH -> LANDING ABSORB
    if (this.jumpCrouchActive && this.isGrounded) {
      this.jumpCrouchProgress = Math.min(1, this.jumpCrouchProgress + dt / this.jumpCrouchDuration);
      const cw = smoothEnvelope(this.jumpCrouchProgress);
      leftHipX = THREE.MathUtils.lerp(leftHipX, -0.68, cw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, -0.62, cw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, cw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, cw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.28, cw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.22, cw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(leftHipX + leftKneeSwing), cw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(rightHipX + rightKneeSwing), cw);

      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.32, cw);
      leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, 0.44, cw);
      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, 0.46, cw);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.62, cw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.56, cw);
      // Pelvis height is solved automatically via computeGroundedPelvisY so both feet stay flush on y = 0
    }

    if (this.airWeight > 0.01 && !this.plungeActive && !this.airVolleyActive && !this.transformAnimActive && !this.skillActive) {
      const aw = this.airWeight;
      const launchStretch = THREE.MathUtils.clamp((this.verticalVel - 4.4) / 5.6, 0, 1);
      const apexTuck = THREE.MathUtils.clamp(1 - Math.abs(this.verticalVel) / 7.2, 0, 1);
      const descentReach = THREE.MathUtils.clamp((-this.verticalVel - 2.6) / 6.8, 0, 1);

      // Launch extends legs downward -> Apex tucks knees athletically -> Descent extends feet to anticipate landing
      const airLeftHip =
        THREE.MathUtils.lerp(-0.34, -0.66, apexTuck) + launchStretch * 0.30 + descentReach * 0.16;
      const airRightHip =
        THREE.MathUtils.lerp(0.12, -0.26, apexTuck) + launchStretch * 0.36 - descentReach * 0.24;
      const airLeftKnee =
        THREE.MathUtils.lerp(0.56, 1.16, apexTuck) * (1 - launchStretch * 0.56) * (1 - descentReach * 0.34) +
        descentReach * 0.26;
      const airRightKnee =
        THREE.MathUtils.lerp(0.46, 0.76, apexTuck) * (1 - launchStretch * 0.50) * (1 - descentReach * 0.30) +
        descentReach * 0.28;
      const airLeftAnkle = 0.26 + launchStretch * 0.18 - descentReach * 0.22;
      const airRightAnkle = 0.32 + launchStretch * 0.18 - descentReach * 0.24;

      leftHipX = THREE.MathUtils.lerp(leftHipX, airLeftHip, aw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, airRightHip, aw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.17, aw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.17, aw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, airLeftKnee, aw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, airRightKnee, aw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, airLeftAnkle, aw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, airRightAnkle, aw);

      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.14 - launchStretch * 0.14 + descentReach * 0.08, aw);
      if (!this.attackActive) {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.64 - launchStretch * 0.58 + descentReach * 0.24, aw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.18 - descentReach * 0.12, aw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.82 + launchStretch * 0.36, aw);
        rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.56 - launchStretch * 0.50 + descentReach * 0.24, aw);
        rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.18 + descentReach * 0.12, aw);
        rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.74 + launchStretch * 0.32, aw);
      }
    }

    if (
      this.landingImpact > 0.01 &&
      this.isGrounded &&
      !this.slideActive &&
      !this.jumpCrouchActive &&
      !this.transformed &&
      !this.transformAnimActive &&
      this.plungeSlamTimer <= 0
    ) {
      const lw = Math.sin(this.landingImpact * Math.PI * 0.5);
      leftHipX -= 0.40 * lw;
      rightHipX -= 0.36 * lw;
      leftKneeSwing += 0.62 * lw;
      rightKneeSwing += 0.58 * lw;
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(leftHipX + leftKneeSwing), lw * 0.85);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(rightHipX + rightKneeSwing), lw * 0.85);
      spineLeanX += 0.24 * lw;
      leftShoulderX += 0.18 * lw;
      rightShoulderX += 0.16 * lw;
      leftElbowX -= 0.20 * lw;
      rightElbowX -= 0.18 * lw;
      targetSlashPulse = Math.max(targetSlashPulse, lw * 0.52);
    }

    if (
      this.attackActive ||
      this.skillActive ||
      this.plungeActive ||
      this.airVolleyActive ||
      this.slideActive ||
      this.transformAnimActive ||
      this.dead
    ) {
      this.showcaseActive = false;
    }

    this.combatStanceWeight = THREE.MathUtils.damp(
      this.combatStanceWeight,
      this.attackActive ||
        this.plungeActive ||
        this.airVolleyActive ||
        this.plungeSlamTimer > 0 ||
        this.skillActive ||
        this.showcaseActive
        ? 1
        : 0,
      this.attackActive || this.plungeActive || this.airVolleyActive || this.skillActive || this.showcaseActive
        ? 14
        : 8,
      dt,
    );

    let bowIkTarget = 0;
    let bowRecoilFollow = 0;
    let bowHeadYawOverride: number | null = null;
    let bowHeadPitchOverride: number | null = null;
    let nockArrowScale = 1;

    if (this.attackActive) {
      this.attackProgress += dt / this.attackDuration;
      const p = Math.min(this.attackProgress, 1);
      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      const wind = p < 0.26 ? smoothEnvelope(p / 0.26) : 1 - smoothEnvelope((p - 0.26) / 0.22);
      const hipDrive =
        p < 0.14
          ? 0
          : p < 0.46
            ? smoothEnvelope((p - 0.14) / 0.32)
            : 1 - smoothEnvelope((p - 0.46) / 0.54);
      const strike =
        p < 0.20
          ? 0
          : p < 0.52
            ? smoothEnvelope((p - 0.20) / 0.32)
            : 1 - smoothEnvelope((p - 0.52) / 0.48);
      const elbowSnap =
        p < 0.24
          ? 0
          : p < 0.54
            ? smoothEnvelope((p - 0.24) / 0.30)
            : 1 - smoothEnvelope((p - 0.54) / 0.46);

      if (isBow && this.slideComboMode === 'bow_backshot') {
        // SLIDE + BOW ATTACK: Slide lunge forward while whipping 180° backward to shoot
        const stanceW = this.combatStanceWeight;
        const whipIn = p < 0.34 ? smoothEnvelope(p / 0.34) : p < 0.68 ? 1 : 1 - smoothEnvelope((p - 0.68) / 0.32);
        const holdAim = whipIn;
        const drawCurve =
          p < 0.38
            ? 0.18 + 0.82 * smoothEnvelope(p / 0.38)
            : p < 0.45
              ? 1.0
              : Math.max(0, 1 - smoothEnvelope((p - 0.45) / 0.08));
        bowRecoilFollow = p > 0.45 && p < 0.72 ? Math.sin(((p - 0.45) / 0.27) * Math.PI) : 0;

        this.bowDrawAmount = drawCurve;
        bowIkTarget = holdAim;
        const slidePulse = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) : 0;
        targetCombatForwardSpeed = 8.4 * slidePulse;
        spinYawAdditive = this.bowBackshotHasTarget ? 0 : Math.PI * whipIn;
        if (p > 0.78) {
          nockArrowScale = smoothEnvelope((p - 0.78) / 0.22);
        }

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.58 * holdAim, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.38 * holdAim, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.92 * holdAim, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.42 * holdAim, stanceW);
        customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.68, whipIn);

        pelvisYaw = 0.14 * holdAim;
        spineTwistY = 0.68 * holdAim;
        spineLeanX = 0.06 * holdAim - 0.04 * bowRecoilFollow;
        bowHeadYawOverride = -(pelvisYaw + spineTwistY);
        bowHeadPitchOverride = 0.04 * holdAim - this.bowAimPitch * 0.92 - spineLeanX * 0.78;

        leftShoulderX = -1.58 * holdAim - this.bowAimPitch * holdAim;
        leftShoulderZ = -0.95 * holdAim;
        leftShoulderY = 0.14 * holdAim;
        leftElbowX = -0.16 * holdAim;
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.126, holdAim);
        leftWristY = THREE.MathUtils.lerp(leftWristY, -0.162, holdAim);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.368, holdAim);

        if (p > 0.40 && p < 0.74) {
          const rWave = Math.sin(((p - 0.40) / 0.34) * Math.PI);
          targetSlashPulse = rWave * 0.55;
          targetSlashLight = rWave * 2.4;
          this.rig.slashLight.color.setHex(0x7ef9ff);
          this.rig.slashLight.position.set(0.0, 1.38, -0.95);
        }
      } else if (isBow) {
        const stanceW = this.combatStanceWeight;
        const holdAim = p < 0.78 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.78) / 0.22);
        const drawCurve =
          p < 0.10
            ? 0.06 * smoothEnvelope(p / 0.10)
            : p < 0.46
              ? 0.06 + 0.94 * smoothEnvelope((p - 0.10) / 0.36)
              : p < 0.54
                ? 1.0
                : Math.max(0, 1 - smoothEnvelope((p - 0.54) / 0.07));
        bowRecoilFollow = p > 0.54 && p < 0.80 ? Math.sin(((p - 0.54) / 0.26) * Math.PI) : 0;

        this.bowDrawAmount = drawCurve;
        bowIkTarget = holdAim;
        targetCombatForwardSpeed = 0;
        if (p > 0.84) {
          nockArrowScale = smoothEnvelope((p - 0.84) / 0.16);
        }

        const archerLeftHipX = -0.28 * holdAim;
        const archerRightHipX = 0.16 * holdAim;
        const archerLeftKnee = 0.48 * holdAim;
        const archerRightKnee = 0.40 * holdAim;

        leftHipX = THREE.MathUtils.lerp(leftHipX, archerLeftHipX, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, archerRightHipX, stanceW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.19 * holdAim, stanceW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.19 * holdAim, stanceW);
        leftHipY = THREE.MathUtils.lerp(leftHipY, -0.14 * holdAim, stanceW);
        rightHipY = THREE.MathUtils.lerp(rightHipY, 0.22 * holdAim, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, archerLeftKnee, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, archerRightKnee, stanceW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(archerLeftHipX + archerLeftKnee), stanceW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(archerRightHipX + archerRightKnee), stanceW);

        pelvisYaw = 0.14 * holdAim;
        spineTwistY = 0.68 * holdAim;
        spineLeanX = 0.04 * holdAim - 0.04 * bowRecoilFollow;
        bowHeadYawOverride = -(pelvisYaw + spineTwistY);
        bowHeadPitchOverride = 0.04 * holdAim - this.bowAimPitch * 0.92 - spineLeanX * 0.78;

        leftShoulderX = -1.58 * holdAim - this.bowAimPitch * holdAim;
        leftShoulderZ = -0.95 * holdAim;
        leftShoulderY = 0.14 * holdAim;
        leftElbowX = -0.16 * holdAim;
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.126, holdAim);
        leftWristY = THREE.MathUtils.lerp(leftWristY, -0.162, holdAim);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.368, holdAim);

        if (p > 0.50 && p < 0.80) {
          const rWave = Math.sin(((p - 0.50) / 0.30) * Math.PI);
          targetSlashPulse = rWave * 0.45;
          targetSlashLight = rWave * 2.1;
          this.rig.slashLight.color.setHex(0x7ef9ff);
          this.rig.slashLight.position.set(0.0, 1.42, 0.95);
        }
      } else if (isOrb && this.slideComboMode === 'orb_vortex') {
        // SLIDE + MAGE ATTACK: Dash-slide forward & thrust both hands to conjure purple lightning black hole
        const recoverW = p > 0.74 ? 1 - smoothEnvelope((p - 0.74) / 0.26) : 1;
        const stanceW = this.combatStanceWeight * recoverW;
        const slidePulse = p < 0.42 ? Math.sin((p / 0.42) * Math.PI) : 0;
        targetCombatForwardSpeed = 7.4 * slidePulse;

        const coil = p < 0.20 ? smoothEnvelope(p / 0.20) : 1 - smoothEnvelope((p - 0.20) / 0.14);
        const castFwd =
          p < 0.16
            ? 0
            : p < 0.52
              ? smoothEnvelope((p - 0.16) / 0.36)
              : 1 - smoothEnvelope((p - 0.52) / 0.48);

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.64 * stanceW, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.44 * stanceW, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.96 * stanceW, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.48 * stanceW, stanceW);
        customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.66, castFwd * recoverW);

        pelvisYaw = (-0.18 * coil + 0.12 * castFwd) * recoverW;
        spineTwistY = (-0.28 * coil + 0.18 * castFwd) * recoverW;
        spineLeanX += (-0.10 * coil + 0.30 * castFwd) * recoverW;

        rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.46 * coil - 1.42 * castFwd, recoverW);
        rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.38 * coil + 0.06 * castFwd, recoverW);
        rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.22 * coil + 0.18 * castFwd, recoverW);
        rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.24 * coil - 0.16 * castFwd, recoverW);
        rightWristX = THREE.MathUtils.lerp(rightWristX, (this.transformed ? 0.24 : 0.72) * castFwd, recoverW);

        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.44 * coil - 1.38 * castFwd, recoverW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.36 * coil - 0.06 * castFwd, recoverW);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.22 * coil - 0.18 * castFwd, recoverW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.22 * coil - 0.18 * castFwd, recoverW);
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.26 * castFwd, recoverW);

        if (p > 0.18 && p < 0.78) {
          const rWave = Math.sin(((p - 0.18) / 0.60) * Math.PI);
          bashOpacity = Math.max(bashOpacity, rWave * 0.56);
          bashScale = 0.92 + rWave * 0.28;
          bashProgress = (p - 0.18) / 0.60;
          this.rig.bashTrailMesh.position.set(0, 1.15, 1.18);
          this.rig.bashTrailMesh.rotation.set(0, 0, p * 4.5);
          targetSlashPulse = rWave * 0.68;
          targetSlashLight = rWave * (this.transformed ? 3.8 : 2.8);
          this.rig.slashLight.color.setHex(0x9333ea);
          this.rig.slashLight.position.set(0.0, 1.25, 1.15);
        }
      } else if (isOrb) {
        // MAGE ORB BASIC CAST: Stationary arcane bolt projection (alternating hands when transformed)
        const recoverW = p > 0.72 ? 1 - smoothEnvelope((p - 0.72) / 0.28) : 1;
        const stanceW = this.combatStanceWeight * recoverW;
        targetCombatForwardSpeed = 0;

        const drawBack = p < 0.22 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.22) / 0.16);
        const castFwd =
          p < 0.18
            ? 0
            : p < 0.46
              ? smoothEnvelope((p - 0.18) / 0.28)
              : 1 - smoothEnvelope((p - 0.46) / 0.54);
        const useLeftCast = this.transformed && this.comboStep === 2;
        const sgn = useLeftCast ? -1 : 1;

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.28 * stanceW, stanceW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.22 * stanceW, stanceW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, stanceW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, stanceW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.42 * stanceW, stanceW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.38 * stanceW, stanceW);

        pelvisYaw = (-0.20 * drawBack + 0.28 * castFwd) * sgn * recoverW;
        spineTwistY = (-0.34 * drawBack + 0.50 * castFwd) * sgn * recoverW;
        spineLeanX += (-0.08 * drawBack + 0.14 * castFwd) * recoverW;

        if (useLeftCast) {
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.62 * drawBack - 1.38 * castFwd, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.45 * drawBack + 0.08 * castFwd, recoverW);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.32 * drawBack - 0.24 * castFwd, recoverW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.36 * drawBack - 0.16 * castFwd, recoverW);
          leftWristX = THREE.MathUtils.lerp(leftWristX, 0.26 * castFwd, recoverW);
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.38, recoverW * 0.7);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.84, recoverW * 0.7);
        } else {
          const staffCastWrist = this.transformed ? 0.26 : 0.46;
          const staffCastShoulder = this.transformed ? -1.38 : -1.16;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.58 * drawBack + staffCastShoulder * castFwd, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.42 * drawBack + 0.10 * castFwd, recoverW);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.28 * drawBack + 0.18 * castFwd, recoverW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.18 * drawBack - 0.24 * castFwd, recoverW);
          rightWristX = THREE.MathUtils.lerp(rightWristX, staffCastWrist * castFwd, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.34, recoverW * 0.7);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.76, recoverW * 0.7);
        }

        if (p > 0.20 && p < 0.72) {
          const rWave = Math.sin(((p - 0.20) / 0.52) * Math.PI);
          targetSlashPulse = rWave * 0.45;
          targetSlashLight = rWave * (this.transformed ? 3.2 : 2.2);
          this.rig.slashLight.color.setHex(0xc084fc);
          this.rig.slashLight.position.set(0.0, 1.38, 0.92);
        }
      } else if (hasSwordWeapon) {
        if (this.comboStep === 1) {
          // COMBO 1: Explosive forward lunge with deep diagonal cross-cut & rising reverse cleave
          const recoverW = p > 0.74 ? 1 - smoothEnvelope((p - 0.74) / 0.26) : 1;
          const stanceW = this.combatStanceWeight * (0.62 + 0.38 * hipDrive) * recoverW;
          const stepPulse = p > 0.12 && p < 0.44 ? Math.sin(((p - 0.12) / 0.32) * Math.PI) : 0;
          targetCombatForwardSpeed = 4.1 * stepPulse;

          const lungeLeftHip = -0.66 * stanceW;
          const lungeRightHip = 0.42 * stanceW;
          const lungeLeftKnee = 0.94 * stanceW;
          const lungeRightKnee = 0.38 * stanceW;
          leftHipX = THREE.MathUtils.lerp(leftHipX, lungeLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, lungeRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.16, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.28, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, lungeLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, lungeRightKnee, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(lungeLeftHip + lungeLeftKnee), stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.32 * stanceW, stanceW);

          const rightCoil = p < 0.20 ? smoothEnvelope(p / 0.20) : 1 - smoothEnvelope((p - 0.20) / 0.14);
          const rightCut =
            p < 0.16
              ? 0
              : p < 0.48
                ? smoothEnvelope((p - 0.16) / 0.32)
                : 1 - smoothEnvelope((p - 0.48) / 0.52);
          const leftCoil = p < 0.26 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.26) / 0.14);
          const leftCut =
            p < 0.24
              ? 0
              : p < 0.60
                ? smoothEnvelope((p - 0.24) / 0.36)
                : 1 - smoothEnvelope((p - 0.60) / 0.40);

          pelvisYaw = (-0.34 * rightCoil + 0.48 * rightCut - 0.24 * leftCut) * recoverW;
          pelvisRoll = (-0.08 * rightCoil + 0.10 * rightCut - 0.06 * leftCut) * recoverW;

          spineTwistY = (-0.62 * rightCoil + 0.90 * rightCut - 0.60 * leftCut) * recoverW;
          spineLeanX += (-0.12 * rightCoil + 0.34 * (rightCut * 0.72 + leftCut * 0.45)) * recoverW;
          spineSideZ = (0.18 * rightCoil - 0.22 * rightCut + 0.14 * leftCut) * recoverW;

          // Right arm: deep coiled wind-up behind shoulder -> fierce downward diagonal slash across the hip
          rightShoulderX = THREE.MathUtils.lerp(
            rightShoulderX,
            -2.28 * rightCoil + 0.08 * rightCut,
            recoverW,
          );
          rightShoulderZ = THREE.MathUtils.lerp(
            rightShoulderZ,
            0.94 * rightCoil - 0.58 * rightCut + 0.14,
            recoverW,
          );
          rightShoulderY = THREE.MathUtils.lerp(
            rightShoulderY,
            -0.68 * rightCoil + 0.88 * rightCut,
            recoverW,
          );
          rightElbowX = THREE.MathUtils.lerp(
            rightElbowX,
            -1.38 * rightCoil - 0.18 * rightCut - 0.26 * (1 - rightCoil) * (1 - rightCut),
            recoverW,
          );
          rightWristX = THREE.MathUtils.lerp(
            rightWristX,
            0.36 * rightCoil - 0.66 * rightCut,
            recoverW,
          );
          rightWristY = THREE.MathUtils.lerp(
            rightWristY,
            -0.28 * rightCoil + 0.42 * rightCut,
            recoverW,
          );
          rightWristZ = THREE.MathUtils.lerp(
            rightWristZ,
            0.52 * rightCoil - 0.36 * rightCut,
            recoverW,
          );

          // Left arm: tucked low back -> explosive rising cross-cut to complete the steel X-cleave
          leftShoulderX = THREE.MathUtils.lerp(
            leftShoulderX,
            -0.48 * leftCoil - 1.66 * leftCut,
            recoverW,
          );
          leftShoulderZ = THREE.MathUtils.lerp(
            leftShoulderZ,
            -0.86 * leftCoil + 0.58 * leftCut - 0.14,
            recoverW,
          );
          leftShoulderY = THREE.MathUtils.lerp(
            leftShoulderY,
            0.58 * leftCoil - 0.84 * leftCut,
            recoverW,
          );
          leftElbowX = THREE.MathUtils.lerp(
            leftElbowX,
            -1.26 * leftCoil - 0.18 * leftCut - 0.24 * (1 - leftCoil) * (1 - leftCut),
            recoverW,
          );
          leftWristX = THREE.MathUtils.lerp(
            leftWristX,
            0.32 * leftCoil - 0.64 * leftCut,
            recoverW,
          );
          leftWristY = THREE.MathUtils.lerp(
            leftWristY,
            0.28 * leftCoil - 0.40 * leftCut,
            recoverW,
          );
          leftWristZ = THREE.MathUtils.lerp(
            leftWristZ,
            -0.44 * leftCoil + 0.34 * leftCut,
            recoverW,
          );

          if (p > 0.16 && p < 0.76) {
            const localT = THREE.MathUtils.clamp((p - 0.16) / 0.44, 0, 1);
            const arc = p < 0.62 ? Math.sin(localT * Math.PI) : 0;
            const trailPeak = this.transformed ? 0.64 : 0.52;
            slashOpacity = arc * trailPeak;
            slashScale = 1.00 + arc * 0.18;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = arc * 0.72;
            targetSlashLight = arc * (this.transformed ? 2.8 : 1.9);
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0.05, 1.24, 0.42);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.42, -0.74, 0.34);
            this.rig.slashLight.color.setHex(this.transformed ? 0x7dd3fc : 0xe2e8f0);
            this.rig.slashLight.position.set(Math.cos(slashProgress * Math.PI) * 0.78, 1.28, 0.88);

            if (p > 0.24) {
              const lLocalT = THREE.MathUtils.clamp((p - 0.24) / 0.48, 0, 1);
              const lArc = Math.sin(lLocalT * Math.PI);
              leftSlashOpacity = lArc * (this.transformed ? 0.60 : 0.48);
              leftSlashScale = 0.98 + lArc * 0.18;
              leftSlashProgress = smoothEnvelope(lLocalT);
              if (this.rig.leftSlashTrailMesh.geometry !== this.slashCrescentGeo) {
                this.rig.leftSlashTrailMesh.geometry = this.slashCrescentGeo;
              }
              this.rig.leftSlashTrailMesh.position.set(-0.05, 1.28, 0.44);
              this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.42, 0.76, -0.36);
              targetSlashLight = Math.max(targetSlashLight, lArc * (this.transformed ? 2.7 : 1.8));
            }
          }
        } else if (this.comboStep === 2) {
          // COMBO 2: Predatory low-crouched cyclone cleave with staggered blade levels
          const coil = p < 0.18 ? smoothEnvelope(p / 0.18) : 1 - smoothEnvelope((p - 0.18) / 0.14);
          const spinT = THREE.MathUtils.clamp((p - 0.13) / 0.60, 0, 1);
          const spinProg = smoothEnvelope(spinT);
          const spinActive = p > 0.13 && p < 0.78 ? Math.sin(((p - 0.13) / 0.65) * Math.PI) : 0;
          const recoverW = p > 0.74 ? 1 - smoothEnvelope((p - 0.74) / 0.26) : 1;

          targetCombatForwardSpeed =
            this.slideComboMode === 'sword_spin' ? 8.2 * spinActive : 3.1 * spinActive;

          spinYawAdditive = -Math.PI * 2 * spinProg;
          pelvisYaw = 0.34 * coil * (1 - spinProg) * recoverW;
          pelvisRoll = -0.14 * spinActive;

          const stanceW = this.combatStanceWeight * recoverW;
          const pivotLeftHip = -0.44 * spinActive - 0.24 * coil;
          const pivotRightHip = 0.16 * coil - 0.36 * spinActive;
          const pivotLeftKnee = 0.66 + 0.26 * spinActive;
          const pivotRightKnee = 0.78 * spinActive + 0.34 * coil;

          leftHipX = THREE.MathUtils.lerp(leftHipX, pivotLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, pivotRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.24, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.32 * spinActive + 0.18, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.16, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.24, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, pivotLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, pivotRightKnee, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(pivotLeftHip + pivotLeftKnee), stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.34 * spinActive, stanceW);

          spineLeanX += (-0.08 * coil + 0.34 * spinActive) * recoverW;
          spineTwistY = (0.44 * coil - 0.56 * spinActive) * recoverW;
          spineSideZ = -0.18 * spinActive;

          // Staggered dual-blade cyclone (right sweeps higher-forward, left sweeps low-wide)
          rightShoulderX = THREE.MathUtils.lerp(
            rightShoulderX,
            -1.32 * spinActive - 0.88 * coil,
            recoverW,
          );
          rightShoulderZ = THREE.MathUtils.lerp(
            rightShoulderZ,
            0.96 * spinActive - 0.28 * coil + 0.22,
            recoverW,
          );
          rightShoulderY = THREE.MathUtils.lerp(
            rightShoulderY,
            -0.44 * spinActive + 0.48 * coil,
            recoverW,
          );
          rightElbowX = THREE.MathUtils.lerp(
            rightElbowX,
            -0.34 * spinActive - 1.44 * coil,
            recoverW,
          );
          rightWristX = THREE.MathUtils.lerp(rightWristX, -0.54 * spinActive + 0.20 * coil, recoverW);
          rightWristY = THREE.MathUtils.lerp(rightWristY, -0.52 * spinActive, recoverW);
          rightWristZ = THREE.MathUtils.lerp(rightWristZ, -0.68 * spinActive, recoverW);

          leftShoulderX = THREE.MathUtils.lerp(
            leftShoulderX,
            -0.92 * spinActive - 0.72 * coil,
            recoverW,
          );
          leftShoulderZ = THREE.MathUtils.lerp(
            leftShoulderZ,
            -0.92 * spinActive + 0.24 * coil - 0.22,
            recoverW,
          );
          leftShoulderY = THREE.MathUtils.lerp(
            leftShoulderY,
            0.38 * spinActive - 0.46 * coil,
            recoverW,
          );
          leftElbowX = THREE.MathUtils.lerp(
            leftElbowX,
            -0.44 * spinActive - 1.40 * coil,
            recoverW,
          );
          leftWristX = THREE.MathUtils.lerp(leftWristX, -0.48 * spinActive + 0.18 * coil, recoverW);
          leftWristY = THREE.MathUtils.lerp(leftWristY, 0.52 * spinActive, recoverW);
          leftWristZ = THREE.MathUtils.lerp(leftWristZ, 0.64 * spinActive, recoverW);

          if (p > 0.14 && p < 0.80) {
            const localT = (p - 0.14) / 0.66;
            const arc = Math.sin(localT * Math.PI);
            slashOpacity = arc * (this.transformed ? 0.64 : 0.52);
            slashScale = 1.02 + arc * 0.16;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = arc * 0.76;
            targetSlashLight = arc * (this.transformed ? 3.0 : 2.1);
            if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.12, 0.16);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0.14, -spinProg * Math.PI * 0.64);
            this.rig.slashLight.color.setHex(this.transformed ? 0x67e8f9 : 0xe2e8f0);
            const orbitAng = spinProg * Math.PI * 2;
            this.rig.slashLight.position.set(Math.sin(orbitAng) * 0.98, 1.24, Math.cos(orbitAng) * 0.98);

            leftSlashOpacity = arc * (this.transformed ? 0.56 : 0.44);
            leftSlashScale = 1.06 + arc * 0.16;
            leftSlashProgress = smoothEnvelope(localT);
            if (this.rig.leftSlashTrailMesh.geometry !== this.spinCrescentGeo) {
              this.rig.leftSlashTrailMesh.geometry = this.spinCrescentGeo;
            }
            this.rig.leftSlashTrailMesh.position.set(0, 1.30, 0.18);
            this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.5, -0.14, -spinProg * Math.PI * 0.64 + Math.PI);
          }
        } else {
          // COMBO 3: Overhead Twin-Blade X-Execution Finisher (replaces stiff poke with crushing cross-slash)
          const coil = p < 0.25 ? smoothEnvelope(p / 0.23) : 1 - smoothEnvelope((p - 0.23) / 0.15);
          const cleaveR =
            p < 0.20
              ? 0
              : p < 0.52
                ? smoothEnvelope((p - 0.20) / 0.22)
                : 1 - smoothEnvelope((p - 0.52) / 0.48);
          const cleaveL =
            p < 0.23
              ? 0
              : p < 0.56
                ? smoothEnvelope((p - 0.23) / 0.23)
                : 1 - smoothEnvelope((p - 0.56) / 0.44);
          const recoverW = p > 0.72 ? 1 - smoothEnvelope((p - 0.72) / 0.28) : 1;

          const dashBurst = p > 0.20 && p < 0.50 ? Math.sin(((p - 0.20) / 0.30) * Math.PI) : 0;
          targetCombatForwardSpeed = 7.2 * dashBurst;

          const stanceW = this.combatStanceWeight * recoverW;
          const lungeRightHip = -0.22 * coil - 0.80 * cleaveR;
          const lungeLeftHip = -0.16 * coil + 0.56 * cleaveR;
          const lungeRightKnee = 0.56 * coil + 1.14 * cleaveR;
          const lungeLeftKnee = 0.48 * coil + 0.26 * cleaveR;

          leftHipX = THREE.MathUtils.lerp(leftHipX, lungeLeftHip, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, lungeRightHip, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22, stanceW);
          leftHipY = THREE.MathUtils.lerp(leftHipY, -0.26, stanceW);
          rightHipY = THREE.MathUtils.lerp(rightHipY, 0.14, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, lungeLeftKnee, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, lungeRightKnee, stanceW);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(lungeRightHip + lungeRightKnee), stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.44 * cleaveR - 0.20 * coil, stanceW);

          pelvisYaw = (-0.22 * coil + 0.28 * cleaveR - 0.14 * cleaveL) * recoverW;
          pelvisRoll = 0.08 * cleaveR * recoverW;

          spineTwistY = (-0.26 * coil + 0.36 * cleaveR - 0.22 * cleaveL) * recoverW;
          spineLeanX += (-0.18 * coil + 0.46 * cleaveR) * recoverW;
          spineSideZ = 0.08 * cleaveR * recoverW;

          // Gather high overhead -> whip BOTH blades fiercely downward & across past the hips
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -2.34 * coil + 0.12 * cleaveL, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.76 * coil + 0.52 * cleaveL, recoverW);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.42 * coil - 0.72 * cleaveL, recoverW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.32 * coil - 0.14 * cleaveL, recoverW);
          leftWristX = THREE.MathUtils.lerp(leftWristX, 0.36 * coil - 0.76 * cleaveL, recoverW);
          leftWristY = THREE.MathUtils.lerp(leftWristY, 0.24 * coil - 0.36 * cleaveL, recoverW);
          leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.34 * coil + 0.38 * cleaveL, recoverW);

          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -2.38 * coil + 0.16 * cleaveR, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.76 * coil - 0.54 * cleaveR, recoverW);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.44 * coil + 0.74 * cleaveR, recoverW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.34 * coil - 0.12 * cleaveR, recoverW);
          rightWristX = THREE.MathUtils.lerp(rightWristX, 0.38 * coil - 0.78 * cleaveR, recoverW);
          rightWristY = THREE.MathUtils.lerp(rightWristY, -0.24 * coil + 0.38 * cleaveR, recoverW);
          rightWristZ = THREE.MathUtils.lerp(rightWristZ, 0.34 * coil - 0.38 * cleaveR, recoverW);

          if (p > 0.20 && p < 0.72) {
            const localT = (p - 0.20) / 0.52;
            const pWave = Math.sin(localT * Math.PI);
            const cleaveArc = smoothEnvelope(THREE.MathUtils.clamp((p - 0.20) / 0.42, 0, 1));

            slashOpacity = pWave * (this.transformed ? 0.66 : 0.54);
            slashScale = 1.06 + pWave * 0.20;
            slashProgress = cleaveArc;
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0.06, 1.24, 0.52);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.34, -0.82, 0.56);

            leftSlashOpacity = pWave * (this.transformed ? 0.64 : 0.52);
            leftSlashScale = 1.06 + pWave * 0.20;
            leftSlashProgress = cleaveArc;
            if (this.rig.leftSlashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.leftSlashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.leftSlashTrailMesh.position.set(-0.06, 1.24, 0.52);
            this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.34, 0.82, -0.56);

            bashOpacity = pWave * (this.transformed ? 0.60 : 0.46);
            bashScale = (this.transformed ? 0.92 : 0.84) + pWave * 0.26;
            bashProgress = localT;
            targetSlashPulse = pWave * 0.82;
            targetSlashLight = pWave * (this.transformed ? 3.2 : 2.3);
            this.rig.bashTrailMesh.position.set(0, 1.20, 1.12 + cleaveR * 0.38);
            this.rig.bashTrailMesh.rotation.set(0, 0, localT * 1.6);
            this.rig.slashLight.color.setHex(this.transformed ? 0xbae6fd : 0xf1f5f9);
            this.rig.slashLight.position.set(0, 1.24, 1.28 + cleaveR * 0.40);
          }
        }
      } else if (isWolfForm) {
        // WOLF SHADOW FORM: 3-hit Triple Claw Combo (zero weapons held)
        const recoverW = p > 0.76 ? 1 - smoothEnvelope((p - 0.76) / 0.24) : 1;
        const stanceW = this.combatStanceWeight * (0.65 + 0.35 * hipDrive) * recoverW;
        const lungePulse = p > 0.14 && p < 0.56 ? Math.sin(((p - 0.14) / 0.42) * Math.PI) : 0;
        const stepDef = ASSASSIN_WOLF_CLAW_COMBO[this.comboStep - 1] ?? ASSASSIN_WOLF_CLAW_COMBO[0];
        targetCombatForwardSpeed = stepDef.lungeSpeed * lungePulse;
        targetLeftFist = 0.35; // splayed shadow claws
        targetRightFist = 0.35;

        if (this.comboStep === 1) {
          // Beat 1: Fast downward diagonal right claw slash
          const rSwipe = p < 0.20 ? smoothEnvelope(p / 0.20) : 1 - smoothEnvelope((p - 0.20) / 0.16);
          const rCut = p >= 0.16 ? Math.sin(Math.min(1, (p - 0.16) / 0.56) * Math.PI) : 0;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.68, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.38, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.02, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.48, stanceW);
          pelvisYaw = (-0.36 * rSwipe + 0.52 * rCut) * recoverW;
          spineTwistY = (-0.58 * rSwipe + 0.88 * rCut) * recoverW;
          spineLeanX += 0.36 * rCut * recoverW;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -2.14 * rSwipe + 0.14 * rCut, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.86 * rSwipe - 0.62 * rCut, recoverW);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.52 * rSwipe + 0.78 * rCut, recoverW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.16 * rSwipe - 0.22 * rCut, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.44, recoverW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.84, recoverW);
          if (rCut > 0.02) {
            slashOpacity = rCut * 0.78;
            slashScale = 1.18 + rCut * 0.22;
            slashProgress = smoothEnvelope(Math.min(1, (p - 0.16) / 0.52));
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0.06, 1.18, 0.46);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.40, -0.78, 0.36);
            this.rig.slashLight.color.setHex(0xdc2626);
            targetSlashLight = rCut * 3.4;
          }
        } else if (this.comboStep === 2) {
          // Beat 2: Diagonal upward left counter-claw slash
          const lCoil = p < 0.22 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.22) / 0.14);
          const lCut = p >= 0.18 ? Math.sin(Math.min(1, (p - 0.18) / 0.58) * Math.PI) : 0;
          leftHipX = THREE.MathUtils.lerp(leftHipX, 0.34, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, -0.66, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.48, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.02, stanceW);
          pelvisYaw = (0.38 * lCoil - 0.54 * lCut) * recoverW;
          spineTwistY = (0.62 * lCoil - 0.88 * lCut) * recoverW;
          spineLeanX += 0.28 * lCut * recoverW;
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.44 * lCoil - 1.78 * lCut, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.78 * lCoil + 0.58 * lCut, recoverW);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.48 * lCoil - 0.78 * lCut, recoverW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.16 * lCoil - 0.22 * lCut, recoverW);
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -0.44, recoverW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.84, recoverW);
          if (lCut > 0.02) {
            leftSlashOpacity = lCut * 0.78;
            leftSlashScale = 1.22 + lCut * 0.22;
            leftSlashProgress = smoothEnvelope(Math.min(1, (p - 0.18) / 0.52));
            if (this.rig.leftSlashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.leftSlashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.leftSlashTrailMesh.position.set(-0.06, 1.22, 0.46);
            this.rig.leftSlashTrailMesh.rotation.set(Math.PI * 0.40, 0.78, -0.36);
            this.rig.slashLight.color.setHex(0xf43f5e);
            targetSlashLight = lCut * 3.6;
          }
        } else {
          // Beat 3: Crouch-leap simultaneous double-claw slam
          const crouch = p < 0.22 ? smoothEnvelope(p / 0.22) : 1 - smoothEnvelope((p - 0.22) / 0.14);
          const leap = p >= 0.18 && p < 0.54 ? Math.sin(((p - 0.18) / 0.36) * Math.PI) : 0;
          const slam = p >= 0.42 ? Math.sin(Math.min(1, (p - 0.42) / 0.48) * Math.PI) : 0;
          customPelvisYOverride = 0.92 - 0.28 * crouch + 0.42 * leap - 0.32 * slam;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.78 * Math.max(crouch, slam), stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.42 * slam - 0.56 * crouch, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.24 * Math.max(crouch, slam), stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.18 * crouch + 0.44 * slam, stanceW);
          spineLeanX += (0.38 * crouch - 0.14 * leap + 0.52 * slam) * recoverW;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -2.26 * leap + 0.20 * slam, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.78 * leap - 0.52 * slam, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -2.26 * leap + 0.20 * slam, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.78 * leap + 0.52 * slam, recoverW);
          if (slam > 0.02) {
            slashOpacity = slam * 0.80;
            leftSlashOpacity = slam * 0.80;
            slashScale = 1.38;
            leftSlashScale = 1.38;
            slashProgress = smoothEnvelope(Math.min(1, (p - 0.42) / 0.44));
            leftSlashProgress = slashProgress;
            bashOpacity = slam * 0.64;
            bashScale = 1.12 + slam * 0.30;
            bashProgress = slam;
            this.rig.bashTrailMesh.position.set(0, 1.16, 1.24);
            this.rig.slashLight.color.setHex(0xe11d48);
            targetSlashLight = slam * 4.4;
          }
        }
      } else if (hasDaggerWeapon) {
        // HUMAN ASSASSIN: Fast 3-hit dual-dagger combo (forward right + reverse-grip left)
        const recoverW = p > 0.74 ? 1 - smoothEnvelope((p - 0.74) / 0.26) : 1;
        const stanceW = this.combatStanceWeight * (0.65 + 0.35 * hipDrive) * recoverW;
        if (this.comboStep === 1) {
          targetCombatForwardSpeed = 4.6 * (p > 0.10 && p < 0.46 ? Math.sin(((p - 0.10) / 0.36) * Math.PI) : 0);
          const slash = p >= 0.14 ? Math.sin(Math.min(1, (p - 0.14) / 0.58) * Math.PI) : 0;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.58, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.38, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.90, stanceW);
          pelvisYaw = 0.44 * slash * recoverW;
          spineTwistY = 0.76 * slash * recoverW;
          spineLeanX += 0.30 * slash * recoverW;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.62 * slash, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.64 * (1 - slash) - 0.42 * slash, recoverW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.24, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.46, recoverW);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.38, recoverW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.96, recoverW);
          if (slash > 0.02) {
            slashOpacity = slash * 0.64;
            slashScale = 1.08 + slash * 0.16;
            slashProgress = smoothEnvelope((p - 0.14) / 0.58);
            this.rig.slashLight.color.setHex(0xe11d48);
            targetSlashLight = slash * 2.4;
          }
        } else if (this.comboStep === 2) {
          const spinT = THREE.MathUtils.clamp((p - 0.12) / 0.62, 0, 1);
          const spinActive = p > 0.12 && p < 0.78 ? Math.sin(((p - 0.12) / 0.66) * Math.PI) : 0;
          spinYawAdditive = -Math.PI * 2 * smoothEnvelope(spinT);
          targetCombatForwardSpeed = this.slideComboMode === 'dagger_spin' ? 8.8 * spinActive : 3.8 * spinActive;
          spineLeanX += 0.32 * spinActive * recoverW;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.32 * spinActive, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.96 * spinActive, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.32 * spinActive, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.96 * spinActive, recoverW);
          if (spinActive > 0.02) {
            slashOpacity = spinActive * 0.68;
            leftSlashOpacity = spinActive * 0.64;
            slashScale = 1.18;
            leftSlashScale = 1.18;
            slashProgress = spinT;
            leftSlashProgress = (spinT + 0.5) % 1;
            this.rig.slashLight.color.setHex(0xdc2626);
            targetSlashLight = spinActive * 2.8;
          }
        } else {
          const cross = p >= 0.22 ? Math.sin(Math.min(1, (p - 0.22) / 0.56) * Math.PI) : 0;
          targetCombatForwardSpeed = 6.8 * cross;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.68 * cross, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.44 * cross, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.04 * cross, stanceW);
          spineLeanX += 0.38 * cross * recoverW;
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.86 * cross, recoverW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, -0.52 * cross + 0.42, recoverW);
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.86 * cross, recoverW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, 0.52 * cross - 0.42, recoverW);
          if (cross > 0.02) {
            slashOpacity = cross * 0.72;
            leftSlashOpacity = cross * 0.72;
            slashScale = 1.24;
            leftSlashScale = 1.24;
            slashProgress = smoothEnvelope((p - 0.22) / 0.56);
            leftSlashProgress = slashProgress;
            bashOpacity = cross * 0.52;
            bashScale = 1.02 + cross * 0.22;
            bashProgress = slashProgress;
            this.rig.bashTrailMesh.position.set(0, 1.18, 1.18);
            this.rig.slashLight.color.setHex(0xbe123c);
            targetSlashLight = cross * 3.2;
          }
        }
      } else {
        // Unarmored bare-handed 3-hit martial combo
        const isSpin = this.comboStep === 2;
        const isThrust = this.comboStep === 3;
        const stanceW = this.combatStanceWeight * (0.5 + 0.5 * hipDrive);

        if (isSpin) {
          const spinT = THREE.MathUtils.clamp((p - 0.16) / 0.56, 0, 1);
          const spinProg = smoothEnvelope(spinT);
          const spinActive = p > 0.16 && p < 0.74 ? Math.sin(((p - 0.16) / 0.58) * Math.PI) : 0;
          spinYawAdditive = -Math.PI * 2 * spinProg;
          targetCombatForwardSpeed = 1.8 * spinActive;
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.25, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.25 * spinActive + 0.14, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.46, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.55 * spinActive + 0.28, stanceW);
          rightShoulderX = -1.42 * spinActive;
          rightShoulderZ = 1.18 * spinActive + 0.25;
          rightElbowX = -0.22 * spinActive;
          leftShoulderX = -0.85;
          leftElbowX = -1.65;
          if (p > 0.16 && p < 0.78) {
            const localT = (p - 0.16) / 0.62;
            const wave = Math.sin(localT * Math.PI);
            slashOpacity = wave * 0.48;
            slashScale = 0.94 + wave * 0.14;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = wave * 0.45;
            targetSlashLight = wave * 1.8;
            if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.22, 0.1);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.5, 0, -spinProg * Math.PI * 0.5);
            this.rig.slashLight.color.setHex(0x94a3b8);
            this.rig.slashLight.position.set(0, 1.30, 0.85);
          }
        } else if (isThrust) {
          const lungeWave = p > 0.22 && p < 0.52 ? Math.sin(((p - 0.22) / 0.30) * Math.PI) : 0;
          targetCombatForwardSpeed = 5.0 * lungeWave;
          rightHipX = THREE.MathUtils.lerp(rightHipX, -0.62 * strike, stanceW);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.82 * strike, stanceW);
          leftHipX = THREE.MathUtils.lerp(leftHipX, 0.46 * strike, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.17, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.17, stanceW);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.42 * strike, stanceW);
          spineTwistY = -0.45 * strike;
          spineLeanX += 0.32 * strike;
          rightShoulderX = 0.35 * wind - 1.56 * strike;
          rightElbowX = -1.55 * wind - 0.08 * elbowSnap;
          leftShoulderX = -0.75;
          leftElbowX = -1.65;
          if (p > 0.24 && p < 0.72) {
            const localT = (p - 0.24) / 0.48;
            const wave = Math.sin(localT * Math.PI);
            bashOpacity = wave * 0.46;
            bashScale = 0.82 + wave * 0.24;
            bashProgress = localT;
            targetSlashLight = wave * 2.1;
            this.rig.bashTrailMesh.position.set(0.14, 1.22, 1.08 + wave * 0.22);
            this.rig.slashLight.color.setHex(0xe2e8f0);
            this.rig.slashLight.position.set(0.14, 1.26, 1.25);
          }
        } else {
          targetCombatForwardSpeed = 2.0 * (p > 0.14 && p < 0.42 ? Math.sin(((p - 0.14) / 0.28) * Math.PI) : 0);
          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.40 * stanceW, stanceW);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.56 * stanceW, stanceW);
          rightHipX = THREE.MathUtils.lerp(rightHipX, 0.28 * stanceW, stanceW);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.16, stanceW);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.16, stanceW);
          pelvisYaw = -0.18 * wind + 0.26 * hipDrive;
          spineTwistY = -0.30 * wind + 0.52 * strike;
          spineLeanX += 0.24 * strike;
          rightShoulderX = 0.35 * wind - 1.58 * strike;
          rightShoulderZ = 0.14 * strike + 0.18 * wind;
          rightElbowX = -1.35 * wind - 0.08 * elbowSnap;
          leftShoulderX = -0.85 * Math.max(strike, wind);
          leftShoulderZ = -0.25;
          leftElbowX = -1.75;
          if (p > 0.20 && p < 0.76) {
            const localT = (p - 0.20) / 0.56;
            const wave = Math.sin(localT * Math.PI);
            slashOpacity = wave * 0.44;
            slashScale = 0.86 + wave * 0.16;
            slashProgress = smoothEnvelope(localT);
            targetSlashPulse = wave * 0.42;
            targetSlashLight = wave * 1.6;
            if (this.rig.slashTrailMesh.geometry !== this.slashCrescentGeo) {
              this.rig.slashTrailMesh.geometry = this.slashCrescentGeo;
            }
            this.rig.slashTrailMesh.position.set(0, 1.24, 0.36);
            this.rig.slashTrailMesh.rotation.set(Math.PI * 0.48, 0, 0.24);
            this.rig.slashLight.color.setHex(0xcbd5e1);
            this.rig.slashLight.position.set(0, 1.28, 0.85);
          }
        }
      }
    } else {
      this.rig.bashTrailMesh.position.set(-0.22, 1.24, 0.72);
    }

    // 3B. EXPLOSIVE FORWARD-SPRING DASH SLIDE
    if (this.slideActive) {
      this.slideProgress += dt / this.slideDuration;
      const sp = Math.min(this.slideProgress, 1);
      const slideIn = sp < 0.08 ? smoothEnvelope(sp / 0.08) : 1;
      const slideOut = sp > 0.72 ? 1 - smoothEnvelope((sp - 0.72) / 0.28) : 1;
      const sw = slideIn * slideOut;

      const burstCurve =
        sp < 0.06 ? smoothEnvelope(sp / 0.06) : Math.pow(Math.max(0, 1 - (sp - 0.06) / 0.94), 1.25);
      targetSlideForwardSpeed = 16.8 * burstCurve;
      targetSlashPulse = Math.max(targetSlashPulse, sw * 1.18);
      targetLeftFist = 0.94;
      targetRightFist = 0.96;

      leftHipX = THREE.MathUtils.lerp(leftHipX, 0.76, sw);
      rightHipX = THREE.MathUtils.lerp(rightHipX, -1.04, sw);
      leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, sw);
      rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.16, sw);
      leftHipY = THREE.MathUtils.lerp(leftHipY, -0.10, sw);
      rightHipY = THREE.MathUtils.lerp(rightHipY, 0.08, sw);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.26, sw);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.88, sw);
      leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, 0.50, sw);
      rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.16, sw);

      pelvisYaw = THREE.MathUtils.lerp(pelvisYaw, -0.24, sw);
      pelvisRoll = THREE.MathUtils.lerp(pelvisRoll, -0.08, sw);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.48, sw);
      spineTwistY = THREE.MathUtils.lerp(spineTwistY, 0.24, sw);
      spineSideZ = THREE.MathUtils.lerp(spineSideZ, 0.06, sw);

      if (!isBow && hasSwordWeapon) {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, 0.84, sw);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.16, sw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.28, sw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.28, sw);
        leftWristX = THREE.MathUtils.lerp(leftWristX, -0.42, sw);
      } else {
        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.18, sw);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.36, sw);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.20, sw);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.74, sw);
      }

      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, 0.86, sw);
      rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.28, sw);
      rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.16, sw);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.28, sw);
      rightWristX = THREE.MathUtils.lerp(rightWristX, -0.42, sw);

      customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.58, sw);

      if (sp > 0.04 && sp < 0.68) {
        const dashWave = Math.sin(((sp - 0.04) / 0.64) * Math.PI);
        bashOpacity = Math.max(bashOpacity, dashWave * 0.48);
        bashScale = 0.86 + dashWave * 0.24;
        bashProgress = (sp - 0.04) / 0.64;
        this.rig.bashTrailMesh.position.set(0, 0.82, 0.95);
        this.rig.bashTrailMesh.rotation.set(0, 0, sp * 2.2);
      }

      if (sp >= 1) {
        this.slideActive = false;
      }
    }

    // 3C. SWORD / MAGE JUMP + ATTACK: FORWARD FLIP OR TWO-HANDED ORB/STAFF SLAM
    if (this.plungeActive) {
      this.plungeElapsed += dt;
      if (isOrb) {
        // MAGE JUMP + ATTACK: Raise magic orb/staff overhead with BOTH hands & drive downward into the ground
        const windT = THREE.MathUtils.clamp(this.plungeElapsed / 0.20, 0, 1);
        const windEase = smoothEnvelope(windT);
        const diveT = THREE.MathUtils.clamp((this.plungeElapsed - 0.14) / 0.18, 0, 1);
        const diveEase = smoothEnvelope(diveT);

        targetLeftFist = 1.0;
        targetRightFist = 1.0;

        pelvisPitchFlip = 0.24 * diveEase;
        pelvisYaw = 0;
        pelvisRoll = 0;

        leftHipX = THREE.MathUtils.lerp(-0.56, -0.64, diveEase);
        rightHipX = THREE.MathUtils.lerp(-0.32, 0.18, diveEase);
        leftHipZ = -0.18;
        rightHipZ = 0.18;
        leftKneeSwing = THREE.MathUtils.lerp(1.12, 1.04, diveEase);
        rightKneeSwing = THREE.MathUtils.lerp(0.88, 0.68, diveEase);
        leftAnkleX = THREE.MathUtils.lerp(0.28, 0.20, diveEase);
        rightAnkleX = THREE.MathUtils.lerp(0.28, 0.24, diveEase);

        spineLeanX = THREE.MathUtils.lerp(-0.16 * windEase, 0.46, diveEase);
        spineTwistY = 0;
        spineSideZ = 0;

        // Both hands grip magic orb/staff together overhead -> plunge down center
        rightShoulderX = THREE.MathUtils.lerp(-2.36 * windEase, -1.04, diveEase);
        rightShoulderZ = THREE.MathUtils.lerp(0.18, 0.04, diveEase);
        rightShoulderY = THREE.MathUtils.lerp(0.16, 0.22, diveEase);
        rightElbowX = THREE.MathUtils.lerp(-0.88, -0.18, diveEase);
        rightWristX = THREE.MathUtils.lerp(-0.22, 0.78, diveEase);
        rightWristY = 0;
        rightWristZ = 0;

        leftShoulderX = THREE.MathUtils.lerp(-2.34 * windEase, -1.04, diveEase);
        leftShoulderZ = THREE.MathUtils.lerp(-0.18, -0.04, diveEase);
        leftShoulderY = THREE.MathUtils.lerp(-0.16, -0.22, diveEase);
        leftElbowX = THREE.MathUtils.lerp(-0.88, -0.18, diveEase);
        leftWristX = THREE.MathUtils.lerp(-0.22, 0.78, diveEase);
        leftWristY = 0;
        leftWristZ = 0;

        const airArc = Math.min(1, this.plungeElapsed * 5.0);
        targetSlashLight = airArc * 3.2;
        this.rig.slashLight.color.setHex(0xa855f7);
        this.rig.slashLight.position.set(0, 1.15 - diveEase * 0.45, 0.82);

        if (diveEase > 0.25) {
          const beamW = (diveEase - 0.25) / 0.75;
          bashOpacity = beamW * 0.54;
          bashScale = 0.92 + beamW * 0.26;
          bashProgress = (this.plungeElapsed * 2.8) % 1;
          this.rig.bashTrailMesh.position.set(0, 0.62, 0.72);
          this.rig.bashTrailMesh.rotation.set(Math.PI * 0.5, 0, this.plungeElapsed * 6.5);
        }
      } else if (this.characterClass === 'assassin') {
        // ASSASSIN JUMP + ATTACK: Shadow-vanish upward -> reappear & somersault flip -> downward heel/axe-kick slam (red VFX)
        const vanishWindow = this.plungeElapsed >= 0.02 && this.plungeElapsed < 0.13;
        this.rig.pelvis.visible = !vanishWindow;
        if (this.glbVisuals) {
          this.glbVisuals.skinnedGroup.visible = !vanishWindow;
        }

        const flipT = THREE.MathUtils.clamp((this.plungeElapsed - 0.12) / 0.28, 0, 1);
        const flipEase = smoothEnvelope(flipT);
        const kickT = THREE.MathUtils.clamp((this.plungeElapsed - 0.34) / 0.15, 0, 1);
        const kickEase = smoothEnvelope(kickT);

        targetLeftFist = 1.0;
        targetRightFist = 1.0;

        pelvisPitchFlip = Math.PI * 2 * flipEase;
        pelvisYaw = -0.18 * kickEase;
        pelvisRoll = 0.08 * kickEase;

        // Tuck tightly during somersault, then snap right leg straight downward for the diving heel slam
        leftHipX = THREE.MathUtils.lerp(-1.06, 0.42, kickEase);
        rightHipX = THREE.MathUtils.lerp(-0.98, -0.58, kickEase);
        leftHipZ = THREE.MathUtils.lerp(-0.14, -0.22, kickEase);
        rightHipZ = THREE.MathUtils.lerp(0.14, 0.10, kickEase);
        leftKneeSwing = THREE.MathUtils.lerp(1.56, 1.18, kickEase);
        rightKneeSwing = THREE.MathUtils.lerp(1.50, 0.14, kickEase);
        leftAnkleX = THREE.MathUtils.lerp(0.32, 0.26, kickEase);
        rightAnkleX = THREE.MathUtils.lerp(0.30, 0.44, kickEase);

        spineLeanX = THREE.MathUtils.lerp(0.56, 0.26, kickEase);
        spineTwistY = THREE.MathUtils.lerp(0.10, -0.32, kickEase);
        spineSideZ = THREE.MathUtils.lerp(0, -0.12, kickEase);

        // Arms tucked cleanly for mid-air flip, then swept back/outward for athletic martial-arts kick balance
        leftShoulderX = THREE.MathUtils.lerp(-0.92, 0.86, kickEase);
        leftShoulderZ = THREE.MathUtils.lerp(-0.32, -0.54, kickEase);
        leftShoulderY = THREE.MathUtils.lerp(0.18, -0.14, kickEase);
        leftElbowX = THREE.MathUtils.lerp(-1.12, -0.34, kickEase);
        leftWristX = THREE.MathUtils.lerp(-0.2, -0.15, kickEase);

        rightShoulderX = THREE.MathUtils.lerp(-0.92, 0.72, kickEase);
        rightShoulderZ = THREE.MathUtils.lerp(0.32, 0.50, kickEase);
        rightShoulderY = THREE.MathUtils.lerp(-0.18, 0.14, kickEase);
        rightElbowX = THREE.MathUtils.lerp(-1.12, -0.40, kickEase);
        rightWristX = THREE.MathUtils.lerp(-0.2, -0.15, kickEase);

        const airArc = Math.min(1, this.plungeElapsed * 6.0);
        slashOpacity = airArc * (0.48 + (1 - flipT) * 0.22);
        slashScale = 1.02 + Math.sin(flipT * Math.PI) * 0.18;
        slashProgress = Math.max(0.12, flipT);
        targetSlashLight = airArc * 3.2;
        if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
          this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
        }
        this.rig.slashTrailMesh.position.set(0, 1.08 - kickEase * 0.35, 0.16);
        this.rig.slashTrailMesh.rotation.set(0, Math.PI * 0.5, -flipEase * Math.PI * 0.92);
        this.rig.slashLight.color.setHex(kickEase > 0.35 ? 0xf43f5e : 0xdc2626);
        this.rig.slashLight.position.set(0, 1.05 - kickEase * 0.35, 0.78);

        if (kickEase > 0.25) {
          const beamW = (kickEase - 0.25) / 0.75;
          bashOpacity = beamW * 0.52;
          bashScale = 0.94 + beamW * 0.22;
          bashProgress = (this.plungeElapsed * 3.0) % 1;
          this.rig.bashTrailMesh.position.set(0.08, 0.42, 0.52);
          this.rig.bashTrailMesh.rotation.set(Math.PI * 0.46, 0, this.plungeElapsed * 7.2);
        }
      } else {
        const flipDuration = 0.42;
        const flipT = THREE.MathUtils.clamp(this.plungeElapsed / flipDuration, 0, 1);
        const flipEase = smoothEnvelope(flipT);
        const diveT = THREE.MathUtils.clamp((this.plungeElapsed - 0.30) / 0.16, 0, 1);
        const diveEase = smoothEnvelope(diveT);

        targetLeftFist = 1.0;
        targetRightFist = 1.0;

        pelvisPitchFlip = Math.PI * 2 * flipEase;
        pelvisYaw = 0;
        pelvisRoll = 0;

        leftHipX = THREE.MathUtils.lerp(-0.96, -0.52, diveEase);
        rightHipX = THREE.MathUtils.lerp(-0.88, 0.20, diveEase);
        leftHipZ = -0.16;
        rightHipZ = 0.16;
        leftKneeSwing = THREE.MathUtils.lerp(1.52, 0.96, diveEase);
        rightKneeSwing = THREE.MathUtils.lerp(1.46, 0.60, diveEase);
        leftAnkleX = THREE.MathUtils.lerp(0.32, 0.22, diveEase);
        rightAnkleX = THREE.MathUtils.lerp(0.32, 0.26, diveEase);

        spineLeanX = THREE.MathUtils.lerp(0.46, 0.34, diveEase);
        spineTwistY = THREE.MathUtils.lerp(0.08, 0.16, diveEase);
        spineSideZ = 0;

        rightShoulderX = THREE.MathUtils.lerp(-1.56, -1.04, diveEase);
        rightShoulderZ = THREE.MathUtils.lerp(0.32, 0.12, diveEase);
        rightShoulderY = 0.04;
        rightElbowX = THREE.MathUtils.lerp(-1.14, -0.14, diveEase);
        rightWristX = THREE.MathUtils.lerp(-0.35, 0.72, diveEase);
        rightWristY = 0;
        rightWristZ = 0;

        if (hasSwordWeapon) {
          leftShoulderX = THREE.MathUtils.lerp(-1.56, -1.04, diveEase);
          leftShoulderZ = THREE.MathUtils.lerp(-0.32, -0.12, diveEase);
          leftShoulderY = -0.04;
          leftElbowX = THREE.MathUtils.lerp(-1.14, -0.14, diveEase);
          leftWristX = THREE.MathUtils.lerp(-0.35, 0.72, diveEase);
          leftWristY = 0;
          leftWristZ = 0;
        } else {
          leftShoulderX = THREE.MathUtils.lerp(-1.08, -0.52, diveEase);
          leftShoulderY = 0.28;
          leftShoulderZ = THREE.MathUtils.lerp(-0.20, -0.40, diveEase);
          leftElbowX = THREE.MathUtils.lerp(-1.44, -1.08, diveEase);
        }

        const airArc = Math.min(1, this.plungeElapsed * 5.0);
        slashOpacity = airArc * (1 - diveEase * 0.45) * 0.56;
        slashScale = 0.98 + Math.sin(flipT * Math.PI) * 0.16;
        slashProgress = flipT;
        targetSlashLight = airArc * 2.8;
        if (this.rig.slashTrailMesh.geometry !== this.spinCrescentGeo) {
          this.rig.slashTrailMesh.geometry = this.spinCrescentGeo;
        }
        this.rig.slashTrailMesh.position.set(0, 1.15, 0.12);
        this.rig.slashTrailMesh.rotation.set(0, Math.PI * 0.5, -flipEase * Math.PI * 0.85);
        this.rig.slashLight.color.setHex(0x7ef9ff);
        this.rig.slashLight.position.set(0, 1.0 + (1 - diveEase) * 0.4, 0.85);

        if (hasSwordWeapon) {
          leftSlashOpacity = slashOpacity * 0.84;
          leftSlashScale = slashScale * 1.03;
          leftSlashProgress = slashProgress;
          if (this.rig.leftSlashTrailMesh.geometry !== this.spinCrescentGeo) {
            this.rig.leftSlashTrailMesh.geometry = this.spinCrescentGeo;
          }
          this.rig.leftSlashTrailMesh.position.set(-0.14, 1.15, 0.12);
          this.rig.leftSlashTrailMesh.rotation.set(0, Math.PI * 0.5, -flipEase * Math.PI * 0.85 + 0.4);
        }

        if (diveEase > 0.35) {
          const beamW = (diveEase - 0.35) / 0.65;
          bashOpacity = beamW * 0.46;
          bashScale = 0.88 + beamW * 0.2;
          bashProgress = (this.plungeElapsed * 2.5) % 1;
          this.rig.bashTrailMesh.position.set(0, 0.65, 0.65);
          this.rig.bashTrailMesh.rotation.set(Math.PI * 0.5, 0, this.plungeElapsed * 6.0);
        }
      }
    } else if (this.plungeSlamTimer > 0) {
      this.rig.pelvis.visible = true;
      if (this.glbVisuals) {
        this.glbVisuals.skinnedGroup.visible = true;
      }
      const slamNorm = this.plungeSlamTimer / 0.44;
      const slamW = smoothEnvelope(Math.min(1, slamNorm * 1.45));

      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      if (this.characterClass === 'assassin') {
        // Low ninja heel-slam impact absorb (right foot planted ahead, left knee flexed, arms swept back/out)
        leftHipX = THREE.MathUtils.lerp(leftHipX, 0.48, slamW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, -0.72, slamW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, slamW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, slamW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.24, slamW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.58, slamW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.44, slamW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.14, slamW);

        spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.46, slamW);
        spineTwistY = THREE.MathUtils.lerp(spineTwistY, -0.26, slamW);

        rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, 0.82, slamW);
        rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.48, slamW);
        rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.32, slamW);
        rightWristX = THREE.MathUtils.lerp(rightWristX, -0.15, slamW);

        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, 0.88, slamW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.50, slamW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.30, slamW);
        leftWristX = THREE.MathUtils.lerp(leftWristX, -0.15, slamW);

        customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.50, slamW);
        targetSlashPulse = Math.max(targetSlashPulse, slamW * 1.25);
        targetSlashLight = Math.max(targetSlashLight, slamW * 3.8);
        this.rig.slashLight.color.setHex(0xdc2626);
        this.rig.slashLight.position.set(0, 0.36, 0.78);
      } else {
        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.88, slamW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.36, slamW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22, slamW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22, slamW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.50, slamW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.56, slamW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.62, slamW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.42, slamW);

        spineLeanX = THREE.MathUtils.lerp(spineLeanX, isOrb ? 0.54 : 0.48, slamW);
        spineTwistY = THREE.MathUtils.lerp(spineTwistY, hasSwordWeapon || isOrb ? 0 : 0.22, slamW);

        if (isOrb) {
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.04, slamW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.04, slamW);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, 0.22, slamW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.16, slamW);
          rightWristX = THREE.MathUtils.lerp(rightWristX, 0.80, slamW);
          rightWristY = 0;
          rightWristZ = 0;

          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.04, slamW);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.04, slamW);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, -0.22, slamW);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.16, slamW);
          leftWristX = THREE.MathUtils.lerp(leftWristX, 0.80, slamW);
          leftWristY = 0;
          leftWristZ = 0;

          customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.50, slamW);
          targetSlashPulse = Math.max(targetSlashPulse, slamW * 1.25);
          targetSlashLight = Math.max(targetSlashLight, slamW * 3.8);
          this.rig.slashLight.color.setHex(0xc084fc);
          this.rig.slashLight.position.set(0, 0.36, 0.82);
        } else {
          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.04, slamW);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.12, slamW);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.12, slamW);
          rightWristX = THREE.MathUtils.lerp(rightWristX, 0.72, slamW);
          rightWristY = 0;
          rightWristZ = 0;

          if (hasSwordWeapon) {
            leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.04, slamW);
            leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.14, slamW);
            leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.12, slamW);
            leftWristX = THREE.MathUtils.lerp(leftWristX, 0.72, slamW);
            leftWristY = 0;
            leftWristZ = 0;
          } else {
            leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.48, slamW);
            leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.46, slamW);
            leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.12, slamW);
          }

          customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.54, slamW);
          targetSlashPulse = Math.max(targetSlashPulse, slamW * 1.25);
          targetSlashLight = Math.max(targetSlashLight, slamW * 3.4);
          this.rig.slashLight.color.setHex(0x9ef9ff);
          this.rig.slashLight.position.set(0, 0.42, 0.85);
        }
      }
    } else {
      this.rig.pelvis.visible = true;
      if (this.glbVisuals) {
        this.glbVisuals.skinnedGroup.visible = true;
      }
    }
    if (this.shadowVanished) {
      this.rig.pelvis.visible = false;
      if (this.glbVisuals) {
        this.glbVisuals.skinnedGroup.visible = false;
      }
    }

    // 3D. BOW JUMP + ATTACK: MID-AIR HOVER VOLLEY
    if (this.airVolleyActive && isBow) {
      this.airVolleyElapsed += dt;
      const t = this.airVolleyElapsed;
      const vt = Math.min(t / this.airVolleyDuration, 1);
      const holdAim = vt < 0.84 ? smoothEnvelope(vt / 0.16) : 1 - smoothEnvelope((vt - 0.84) / 0.16);

      let volleyDraw = 0;
      if (t < 0.26) {
        volleyDraw = 0.15 + 0.85 * smoothEnvelope(t / 0.22);
      } else if (t < 0.30) {
        volleyDraw = 1.0 - smoothEnvelope((t - 0.26) / 0.04);
      } else if (t < 0.50) {
        volleyDraw = 0.12 + 0.88 * smoothEnvelope((t - 0.30) / 0.17);
      } else if (t < 0.54) {
        volleyDraw = 1.0 - smoothEnvelope((t - 0.50) / 0.04);
      } else if (t < 0.74) {
        volleyDraw = 0.12 + 0.88 * smoothEnvelope((t - 0.54) / 0.17);
      } else {
        volleyDraw = Math.max(0, 1.0 - smoothEnvelope((t - 0.74) / 0.06));
      }

      const recoil1 = t >= 0.26 && t < 0.36 ? Math.sin(((t - 0.26) / 0.10) * Math.PI) : 0;
      const recoil2 = t >= 0.50 && t < 0.60 ? Math.sin(((t - 0.50) / 0.10) * Math.PI) : 0;
      const recoil3 = t >= 0.74 && t < 0.86 ? Math.sin(((t - 0.74) / 0.12) * Math.PI) : 0;
      bowRecoilFollow = Math.max(recoil1, recoil2, recoil3);

      this.bowDrawAmount = volleyDraw;
      bowIkTarget = holdAim;
      targetLeftFist = 1.0;
      targetRightFist = 1.0;

      const tuckPrep = smoothEnvelope(Math.min(1, vt / 0.22));
      const landPrep = vt > 0.78 ? smoothEnvelope((vt - 0.78) / 0.22) : 0;
      const airScissor = tuckPrep * (1 - landPrep * 0.55);
      const kick = bowRecoilFollow * 0.16;

      leftHipX = THREE.MathUtils.lerp(-0.42, -0.66 - kick * 0.4, airScissor);
      rightHipX = THREE.MathUtils.lerp(-0.18, 0.28 + kick * 0.7, airScissor);
      leftHipZ = -0.20 * holdAim;
      rightHipZ = 0.20 * holdAim;
      leftHipY = -0.14 * holdAim;
      rightHipY = 0.22 * holdAim;
      leftKneeSwing = THREE.MathUtils.lerp(0.84, 1.24 + kick * 0.45, airScissor);
      rightKneeSwing = THREE.MathUtils.lerp(0.68, 0.58 + kick * 0.5, airScissor);
      leftAnkleX = 0.30 * holdAim;
      rightAnkleX = 0.36 * holdAim;

      const downwardPitch = THREE.MathUtils.clamp(this.bowAimPitch - 0.16, -0.64, -0.34);
      pelvisYaw = 0.14 * holdAim;
      pelvisRoll = (-0.06 * holdAim - bowRecoilFollow * 0.05) * (1 - landPrep * 0.6);
      spineTwistY = 0.66 * holdAim;
      spineLeanX = (0.14 * holdAim - 0.06 * bowRecoilFollow) * (1 - landPrep * 0.4);
      bowHeadYawOverride = -(pelvisYaw + spineTwistY);
      bowHeadPitchOverride = -downwardPitch * 0.78;

      leftShoulderX = -1.58 * holdAim - downwardPitch * holdAim;
      leftShoulderZ = -0.94 * holdAim;
      leftShoulderY = 0.14 * holdAim;
      leftElbowX = -0.16 * holdAim;
      leftWristX = THREE.MathUtils.lerp(leftWristX, 0.126, holdAim);
      leftWristY = THREE.MathUtils.lerp(leftWristY, -0.162, holdAim);
      leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.368, holdAim);

      targetSlashLight = Math.max(targetSlashLight, (0.32 + bowRecoilFollow * 1.1) * 4.4 * holdAim);
      this.rig.slashLight.color.setHex(0x0284c7);
      this.rig.slashLight.position.set(0, 1.38, 0.95);

      if (vt >= 1) {
        this.airVolleyActive = false;
        this.attackCooldown = 0.12;
      }
    }

    // 3E. TRANSFORMATION CHOREOGRAPHY
    let transformAuraBoost = 0;
    let transformBeamOpacity = 0;
    let wingBurstSpread = 0;
    if (this.transformAnimActive) {
      this.transformAnimElapsed += dt;
      const tp = Math.min(this.transformAnimElapsed / this.transformAnimDuration, 1);

      if (this.transformToSeraphic) {
        if (tp < 0.40) {
          const cw = smoothEnvelope(tp / 0.24);
          transformAuraBoost = cw * 0.9;

          leftHipX = THREE.MathUtils.lerp(leftHipX, -0.44, cw);
          rightHipX = THREE.MathUtils.lerp(rightHipX, -0.40, cw);
          leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.18, cw);
          rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.18, cw);
          leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.84, cw);
          rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.78, cw);
          leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -0.38, cw);
          rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -0.36, cw);

          spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.24, cw);
          spineTwistY = 0;
          leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.96, cw);
          leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.72, cw);
          leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, 0.36, cw);
          leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.52, cw);

          rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.06, cw);
          rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.74, cw);
          rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, -0.36, cw);
          rightElbowX = THREE.MathUtils.lerp(rightElbowX, -1.54, cw);

          targetLeftFist = 1.0;
          targetRightFist = 1.0;
          customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.74, cw);
        } else {
          if (!this.transformBurstFired) {
            this.transformBurstFired = true;
            this.pendingTransformBurst = true;
            this.transformed = true;
            this.refreshAppearanceVisibility();
          }

          const spreadT = THREE.MathUtils.clamp((tp - 0.40) / 0.24, 0, 1);
          const settleT = THREE.MathUtils.clamp((tp - 0.74) / 0.26, 0, 1);
          const spreadW = smoothEnvelope(spreadT) * (1 - smoothEnvelope(settleT));
          const beamEnv = tp < 0.78 ? Math.sin(((tp - 0.40) / 0.38) * Math.PI) : 0;

          transformAuraBoost = 1.0 + Math.max(0, beamEnv) * 1.4;
          transformBeamOpacity = Math.max(0, beamEnv);
          wingBurstSpread =
            smoothEnvelope(spreadT) * (1 - smoothEnvelope(settleT) * 0.75);
          targetSlashLight = Math.max(targetSlashLight, Math.max(0, beamEnv) * 4.8);
          this.rig.slashLight.color.setHex(this.characterClass === 'mage' ? 0xc084fc : 0xe0f2fe);
          this.rig.slashLight.position.set(0, 1.5, 0.4);

          leftHipX = THREE.MathUtils.lerp(-0.44, -0.66, spreadW);
          rightHipX = THREE.MathUtils.lerp(-0.40, 0.24, spreadW);
          leftKneeSwing = THREE.MathUtils.lerp(0.84, 1.24, spreadW);
          rightKneeSwing = THREE.MathUtils.lerp(0.78, 0.32, spreadW);
          leftAnkleX = 0.42;
          rightAnkleX = 0.48;

          spineLeanX = THREE.MathUtils.lerp(0.24, -0.22, spreadW);
          spineTwistY = 0;

          leftShoulderX = THREE.MathUtils.lerp(-0.96, -0.26, smoothEnvelope(spreadT));
          leftShoulderY = THREE.MathUtils.lerp(0.72, -0.44, smoothEnvelope(spreadT));
          leftShoulderZ = THREE.MathUtils.lerp(0.36, -1.32, smoothEnvelope(spreadT));
          leftElbowX = THREE.MathUtils.lerp(-1.52, -0.18, smoothEnvelope(spreadT));

          rightShoulderX = THREE.MathUtils.lerp(-1.06, -0.26, smoothEnvelope(spreadT));
          rightShoulderY = THREE.MathUtils.lerp(-0.74, 0.44, smoothEnvelope(spreadT));
          rightShoulderZ = THREE.MathUtils.lerp(-0.36, 1.32, smoothEnvelope(spreadT));
          rightElbowX = THREE.MathUtils.lerp(-1.54, -0.18, smoothEnvelope(spreadT));

          if (settleT > 0) {
            const se = smoothEnvelope(settleT);
            leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.14, se);
            leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.22, se);
            leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.68, se);
            rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.14, se);
            rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.22, se);
            rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.64, se);
            spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.06, se);
          }

          targetLeftFist = isBow ? 0.35 : 0.96;
          targetRightFist = 0.96;
        }
      } else {
        if (!this.transformBurstFired && tp >= 0.38) {
          this.transformBurstFired = true;
          this.pendingTransformBurst = true;
          this.transformed = false;
          this.refreshAppearanceVisibility();
        }
        transformAuraBoost = (1 - tp) * 0.85;
      }

      if (tp >= 1) {
        this.transformAnimActive = false;
      }
    }

    // 3F. KNIGHT DEFEAT: SLOWLY SINK ONTO BOTH KNEES
    if (this.dead) {
      this.deathElapsed += dt;
      const tDrop = smoothEnvelope(this.deathElapsed / 0.52);
      const tKneel = smoothEnvelope((this.deathElapsed - 0.42) / 0.88);
      const breathFaint = Math.sin(this.idleTime * 1.4) * 0.012 * (1 - tKneel * 0.6);

      leftHipX = THREE.MathUtils.lerp(-0.74 * tDrop, -0.32, tKneel);
      rightHipX = THREE.MathUtils.lerp(0.24 * tDrop, -0.28, tKneel);
      leftHipZ = THREE.MathUtils.lerp(-0.18, -0.14, tKneel);
      rightHipZ = THREE.MathUtils.lerp(0.18, 0.14, tKneel);
      leftHipY = THREE.MathUtils.lerp(-0.10, -0.06, tKneel);
      rightHipY = THREE.MathUtils.lerp(0.12, 0.06, tKneel);
      leftKneeSwing = THREE.MathUtils.lerp(1.26 * tDrop, 1.84, tKneel);
      rightKneeSwing = THREE.MathUtils.lerp(1.52 * tDrop, 1.88, tKneel);
      leftAnkleX = THREE.MathUtils.lerp(-0.48 * tDrop, 0.34, tKneel);
      rightAnkleX = THREE.MathUtils.lerp(0.42 * tDrop, 0.34, tKneel);

      pelvisYaw = THREE.MathUtils.lerp(-0.14 * tDrop, 0, tKneel);
      pelvisRoll = THREE.MathUtils.lerp(0.06 * tDrop, 0, tKneel);
      spineLeanX = THREE.MathUtils.lerp(0.28 * tDrop, 0.62, tKneel) + breathFaint;
      spineTwistY = THREE.MathUtils.lerp(-0.18 * tDrop, 0, tKneel);
      spineSideZ = 0;

      leftShoulderX = THREE.MathUtils.lerp(-0.62 * tDrop, -0.18, tKneel);
      leftShoulderZ = THREE.MathUtils.lerp(-0.24, -0.16, tKneel);
      leftShoulderY = THREE.MathUtils.lerp(0.28 * tDrop, 0.08, tKneel);
      leftElbowX = THREE.MathUtils.lerp(-1.24 * tDrop, -0.44, tKneel);
      leftWristX = THREE.MathUtils.lerp(0, 0.24, tKneel);
      leftWristY = 0;
      leftWristZ = 0;

      rightShoulderX = THREE.MathUtils.lerp(-0.68 * tDrop, -0.14, tKneel);
      rightShoulderZ = THREE.MathUtils.lerp(0.24, 0.18, tKneel);
      rightShoulderY = THREE.MathUtils.lerp(-0.22 * tDrop, -0.06, tKneel);
      rightElbowX = THREE.MathUtils.lerp(-1.32 * tDrop, -0.36, tKneel);
      rightWristX = THREE.MathUtils.lerp(0, 0.42, tKneel);
      rightWristY = 0;
      rightWristZ = 0;

      bowHeadPitchOverride = THREE.MathUtils.lerp(-0.18 * tDrop, 0.56, tKneel);
      bowHeadYawOverride = THREE.MathUtils.lerp(0.12 * tDrop, 0, tKneel);
      bowIkTarget = 0;
      this.bowDrawAmount = 0;
      targetLeftFist = 0.45;
      targetRightFist = hasWeaponGear ? 0.72 : 0.45;
      targetCombatForwardSpeed = 0;
      targetSlideForwardSpeed = 0;
      targetSlashLight = 0;
      slashOpacity = 0;
      leftSlashOpacity = 0;
      bashOpacity = 0;

      customPelvisYOverride = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(0.92, 0.62, tDrop),
        0.45,
        tKneel,
      );
    }

    // 3G. 16-SKILL CHOREOGRAPHY (modular evaluator)
    if (this.skillActive && !this.dead) {
      this.skillElapsed += dt;
      targetLeftFist = isBow ? 0.94 : 1.0;
      targetRightFist = 1.0;

      const skillState: SkillPoseState = {
        skillKit: this.skillKit,
        skillSlot: this.skillSlot,
        skillId: this.activeSkillId,
        skillSlotIndex: this.activeSkillSlotIndex,
        posePreset: this.activePosePreset,
        vfxPreset: this.activeVfxPreset,
        skillElapsed: this.skillElapsed,
        skillDuration: this.skillDuration,
        skillBeatsFired: this.skillBeatsFired,
        shieldHiddenForThrow: this.shieldHiddenForThrow,
        bowAimPitch: this.bowAimPitch,
        bowDrawAmount: this.bowDrawAmount,
        bowIkTarget,
        bowRecoilFollow,
        bowHeadYawOverride,
        bowHeadPitchOverride,
        targetCombatForwardSpeed,
        targetSlashLight,
        pelvisYaw,
        pelvisPitchFlip,
        spinYawAdditive,
        spineLeanX,
        spineTwistY,
        leftHipX,
        rightHipX,
        leftKneeSwing,
        rightKneeSwing,
        leftShoulderX,
        leftShoulderY,
        leftShoulderZ,
        leftElbowX,
        leftWristX,
        leftWristY,
        rightShoulderX,
        rightShoulderY,
        rightShoulderZ,
        rightElbowX,
        rightWristX,
        rightWristY,
        slashOpacity,
        slashScale,
        slashProgress,
        leftSlashOpacity,
        leftSlashScale,
        leftSlashProgress,
        bashOpacity,
        bashScale,
        bashProgress,
        wingBurstSpread,
        transformAuraBoost,
        customPelvisYOverride,
        pendingSkillJumpVel: this.pendingSkillJumpVel,
        refreshVisibilityNeeded: false,
        skillFinished: false,
      };

      evaluateSkillChoreography(
        skillState,
        this.group,
        this.rig,
        this.slashCrescentGeo,
        (out) => this.getLeftHandWorldPos(out),
        onSkillEvent,
      );

      this.skillBeatsFired = skillState.skillBeatsFired;
      this.shieldHiddenForThrow = skillState.shieldHiddenForThrow;
      this.bowDrawAmount = skillState.bowDrawAmount;
      this.pendingSkillJumpVel = skillState.pendingSkillJumpVel;

      bowIkTarget = skillState.bowIkTarget;
      bowRecoilFollow = skillState.bowRecoilFollow;
      bowHeadYawOverride = skillState.bowHeadYawOverride;
      bowHeadPitchOverride = skillState.bowHeadPitchOverride;
      // Keep player stationary on the spot during skill casts (no forward/back lunge)
      targetCombatForwardSpeed = 0;
      targetSlashLight = skillState.targetSlashLight;
      pelvisYaw = skillState.pelvisYaw;
      pelvisPitchFlip = skillState.pelvisPitchFlip;
      spinYawAdditive = skillState.spinYawAdditive;
      spineLeanX = skillState.spineLeanX;
      spineTwistY = skillState.spineTwistY;
      leftHipX = skillState.leftHipX;
      rightHipX = skillState.rightHipX;
      leftKneeSwing = skillState.leftKneeSwing;
      rightKneeSwing = skillState.rightKneeSwing;
      leftShoulderX = skillState.leftShoulderX;
      leftShoulderY = skillState.leftShoulderY;
      leftShoulderZ = skillState.leftShoulderZ;
      leftElbowX = skillState.leftElbowX;
      leftWristX = skillState.leftWristX;
      leftWristY = skillState.leftWristY;
      if (isBow && skillState.bowIkTarget > 0.01) {
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.02, skillState.bowIkTarget);
      }
      rightShoulderX = skillState.rightShoulderX;
      rightShoulderY = skillState.rightShoulderY;
      rightShoulderZ = skillState.rightShoulderZ;
      rightElbowX = skillState.rightElbowX;
      rightWristX = skillState.rightWristX;
      rightWristY = skillState.rightWristY;
      slashOpacity = skillState.slashOpacity;
      slashScale = skillState.slashScale;
      slashProgress = skillState.slashProgress;
      leftSlashOpacity = skillState.leftSlashOpacity;
      leftSlashScale = skillState.leftSlashScale;
      leftSlashProgress = skillState.leftSlashProgress;
      bashOpacity = skillState.bashOpacity;
      bashScale = skillState.bashScale;
      bashProgress = skillState.bashProgress;
      wingBurstSpread = skillState.wingBurstSpread;
      transformAuraBoost = skillState.transformAuraBoost;
      customPelvisYOverride = skillState.customPelvisYOverride;

      if (skillState.skillFinished) {
        this.skillActive = false;
        this.activeSkillId = null;
        this.activePosePreset = null;
        this.activeVfxPreset = null;
      }
      if (skillState.refreshVisibilityNeeded) {
        this.refreshAppearanceVisibility();
      }
    } else if (this.skillSlamHoldTimer > 0) {
      const w = smoothEnvelope(Math.min(1, (this.skillSlamHoldTimer / 0.36) * 1.4));
      leftHipX = THREE.MathUtils.lerp(leftHipX, -0.88, w);
      rightHipX = THREE.MathUtils.lerp(rightHipX, 0.36, w);
      leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.5, w);
      rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.54, w);
      spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.46, w);
      leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.04, w);
      rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.04, w);
      leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.12, w);
      rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.12, w);
      leftWristX = THREE.MathUtils.lerp(leftWristX, 0.72, w);
      rightWristX = THREE.MathUtils.lerp(rightWristX, 0.72, w);
      customPelvisYOverride = THREE.MathUtils.lerp(0.92, 0.54, w);
    } else if (this.showcaseActive && !this.dead) {
      // 3H. CHARACTER-SELECT HEROIC SHOWCASE ANIMATIONS (motion-only, zero light/trail VFX)
      this.showcaseElapsed += dt;
      const p = Math.min(this.showcaseElapsed / Math.max(0.1, this.showcaseDuration), 1);
      const recoverW = p > 0.80 ? 1 - smoothEnvelope((p - 0.80) / 0.20) : 1;
      const enterW = p < 0.14 ? smoothEnvelope(p / 0.14) : 1;
      const activeW = enterW * recoverW;

      if (this.showcaseClass === 'elf') {
        // Elf Archer: 360° athletic spin dropping into a low crouched draw & release shot
        const spinT = THREE.MathUtils.clamp((p - 0.04) / 0.36, 0, 1);
        const spinProg = smoothEnvelope(spinT);
        spinYawAdditive = spinT > 0 && p < 0.96 ? -Math.PI * 2 * spinProg : 0;

        const crouchW = p < 0.36 ? smoothEnvelope(p / 0.36) : p < 0.78 ? 1 : 1 - smoothEnvelope((p - 0.78) / 0.22);
        const aimW = p < 0.24 ? 0 : p < 0.44 ? smoothEnvelope((p - 0.24) / 0.20) : p < 0.80 ? 1 : 1 - smoothEnvelope((p - 0.80) / 0.20);
        const drawCurve =
          p < 0.34
            ? 0
            : p < 0.62
              ? smoothEnvelope((p - 0.34) / 0.28)
              : p < 0.70
                ? 1.0
                : Math.max(0, 1 - smoothEnvelope((p - 0.70) / 0.07));
        bowRecoilFollow = p > 0.70 && p < 0.90 ? Math.sin(((p - 0.70) / 0.20) * Math.PI) : 0;

        this.bowDrawAmount = drawCurve;
        bowIkTarget = aimW;
        if (p > 0.86) {
          nockArrowScale = smoothEnvelope((p - 0.86) / 0.14);
        }

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.74, crouchW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.22, crouchW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 1.24, crouchW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 1.12, crouchW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.20, crouchW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.20, crouchW);
        leftHipY = THREE.MathUtils.lerp(leftHipY, -0.18, crouchW);
        rightHipY = THREE.MathUtils.lerp(rightHipY, 0.22, crouchW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(-0.74 + 1.24), crouchW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -0.34, crouchW);

        pelvisYaw = 0.14 * aimW;
        spineTwistY = 0.68 * aimW;
        spineLeanX = THREE.MathUtils.lerp(spineLeanX, 0.08 - 0.04 * bowRecoilFollow, crouchW);
        bowHeadYawOverride = -(pelvisYaw + spineTwistY);
        bowHeadPitchOverride = 0.03 * crouchW;

        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -1.58, aimW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.92, aimW);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.14, aimW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -0.16, aimW);
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.126, aimW);
        leftWristY = THREE.MathUtils.lerp(leftWristY, -0.162, aimW);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.368, aimW);
        targetLeftFist = hasWeaponGear ? 0.96 : 0.7;
        targetRightFist = hasWeaponGear ? 0.98 : 0.7;
      } else if (this.showcaseClass === 'mage') {
        // Arcane Mage: sweeping arcane gather into commanding two-hand/staff incantation pose
        const gatherW = p < 0.24 ? smoothEnvelope(p / 0.24) : 1 - smoothEnvelope((p - 0.24) / 0.16);
        const castW =
          p < 0.20
            ? 0
            : p < 0.46
              ? smoothEnvelope((p - 0.20) / 0.26)
              : p < 0.78
                ? 1
                : 1 - smoothEnvelope((p - 0.78) / 0.22);
        const incantPulse = p > 0.42 && p < 0.78 ? Math.sin(((p - 0.42) / 0.36) * Math.PI * 2) * 0.05 : 0;

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.34, activeW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.24, activeW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.16, activeW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.16, activeW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.48, activeW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.36, activeW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(-0.34 + 0.48), activeW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, -(0.24 + 0.36) * 0.6, activeW);

        pelvisYaw = (-0.22 * gatherW + 0.24 * castW) * recoverW;
        spineTwistY = (-0.36 * gatherW + 0.44 * castW) * recoverW;
        spineLeanX = THREE.MathUtils.lerp(spineLeanX, -0.14 * gatherW + 0.16 * castW, activeW);
        spineSideZ = (-0.08 * gatherW + 0.05 * castW) * recoverW;

        rightShoulderX = THREE.MathUtils.lerp(rightShoulderX, -1.36 * gatherW - (1.28 + incantPulse) * castW, recoverW);
        rightShoulderZ = THREE.MathUtils.lerp(rightShoulderZ, 0.48 * gatherW + 0.18 * castW, recoverW);
        rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.26 * gatherW + 0.22 * castW, recoverW);
        rightElbowX = THREE.MathUtils.lerp(rightElbowX, -0.94 * gatherW - 0.22 * castW, recoverW);
        rightWristX = THREE.MathUtils.lerp(rightWristX, -0.10 * gatherW + (this.transformed ? 0.22 : 0.42) * castW, recoverW);
        rightWristY = THREE.MathUtils.lerp(rightWristY, -0.14 * castW, recoverW);

        leftShoulderX = THREE.MathUtils.lerp(leftShoulderX, -0.78 * gatherW - (0.86 - incantPulse) * castW, recoverW);
        leftShoulderZ = THREE.MathUtils.lerp(leftShoulderZ, -0.34 * gatherW - 0.74 * castW, recoverW);
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, -0.22 * gatherW - 0.18 * castW, recoverW);
        leftElbowX = THREE.MathUtils.lerp(leftElbowX, -1.16 * gatherW - 0.32 * castW, recoverW);
        leftWristX = THREE.MathUtils.lerp(leftWristX, -0.26 * castW, recoverW);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.24 * castW, recoverW);

        targetLeftFist = THREE.MathUtils.lerp(hasWeaponGear ? 0.92 : 0.3, 0.20, castW);
        targetRightFist = hasWeaponGear ? 0.98 : 0.5;
      } else if (this.showcaseClass === 'knight') {
        // Royal Knight: Heroic two-hit dual-sword combo slash -> twin X-guard battle finish
        const rCoil = p < 0.16 ? smoothEnvelope(p / 0.16) : 1 - smoothEnvelope((p - 0.16) / 0.12);
        const rCut = p < 0.14 ? 0 : p < 0.44 ? smoothEnvelope((p - 0.14) / 0.22) : 1 - smoothEnvelope((p - 0.44) / 0.26);
        const lCoil = p < 0.34 ? 0 : p < 0.48 ? smoothEnvelope((p - 0.34) / 0.14) : 1 - smoothEnvelope((p - 0.48) / 0.12);
        const lCut = p < 0.44 ? 0 : p < 0.76 ? smoothEnvelope((p - 0.44) / 0.20) : 1 - smoothEnvelope((p - 0.76) / 0.24);
        const guardHold = p < 0.62 ? 0 : p < 0.76 ? smoothEnvelope((p - 0.62) / 0.14) : 1 - smoothEnvelope((p - 0.76) / 0.24);

        leftHipX = THREE.MathUtils.lerp(leftHipX, -0.58 * activeW, activeW);
        rightHipX = THREE.MathUtils.lerp(rightHipX, 0.36 * activeW, activeW);
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.20 * activeW, activeW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.20 * activeW, activeW);
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, 0.88 * activeW, activeW);
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, 0.36 * activeW, activeW);
        leftAnkleX = THREE.MathUtils.lerp(leftAnkleX, -(-0.58 + 0.88) * activeW, activeW);
        rightAnkleX = THREE.MathUtils.lerp(rightAnkleX, 0.26 * activeW, activeW);

        pelvisYaw = (-0.26 * rCoil + 0.34 * rCut - 0.28 * lCut) * recoverW;
        pelvisRoll = (-0.06 * rCoil + 0.08 * rCut - 0.08 * lCut) * recoverW;
        spineTwistY = (-0.44 * rCoil + 0.52 * rCut - 0.48 * lCut) * recoverW;
        spineLeanX = THREE.MathUtils.lerp(spineLeanX, -0.10 * rCoil + 0.26 * rCut + 0.20 * lCut + 0.12 * guardHold, activeW);
        spineSideZ = (0.12 * rCoil - 0.14 * rCut + 0.14 * lCut) * recoverW;

        rightShoulderX = THREE.MathUtils.lerp(
          rightShoulderX,
          -1.96 * rCoil + 0.14 * rCut - 0.64 * lCut - 0.34 * guardHold,
          recoverW,
        );
        rightShoulderZ = THREE.MathUtils.lerp(
          rightShoulderZ,
          0.78 * rCoil - 0.26 * rCut + 0.82 * lCut + 0.24 * guardHold,
          recoverW,
        );
        rightShoulderY = THREE.MathUtils.lerp(
          rightShoulderY,
          -0.40 * rCoil + 0.42 * rCut - 0.22 * guardHold,
          recoverW,
        );
        rightElbowX = THREE.MathUtils.lerp(
          rightElbowX,
          -1.18 * rCoil - 0.24 * rCut - 0.46 * lCut - 0.72 * guardHold,
          recoverW,
        );
        rightWristX = THREE.MathUtils.lerp(rightWristX, 0.26 * rCoil - 0.46 * rCut - 0.18 * guardHold, recoverW);
        rightWristY = THREE.MathUtils.lerp(rightWristY, -0.22 * rCoil + 0.32 * rCut, recoverW);

        leftShoulderX = THREE.MathUtils.lerp(
          leftShoulderX,
          -0.36 * rCoil - 0.54 * lCoil - 1.56 * lCut - 0.36 * guardHold,
          recoverW,
        );
        leftShoulderZ = THREE.MathUtils.lerp(
          leftShoulderZ,
          -0.44 * rCoil - 0.78 * lCoil + 0.28 * lCut - 0.26 * guardHold,
          recoverW,
        );
        leftShoulderY = THREE.MathUtils.lerp(
          leftShoulderY,
          0.36 * lCoil - 0.42 * lCut + 0.22 * guardHold,
          recoverW,
        );
        leftElbowX = THREE.MathUtils.lerp(
          leftElbowX,
          -0.84 * rCoil - 1.24 * lCoil - 0.22 * lCut - 0.74 * guardHold,
          recoverW,
        );
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.24 * lCoil - 0.44 * lCut - 0.18 * guardHold, recoverW);
        leftWristY = THREE.MathUtils.lerp(leftWristY, 0.22 * lCoil - 0.30 * lCut, recoverW);

        targetLeftFist = 0.98;
        targetRightFist = 0.98;
      } else if (this.showcaseClass === 'assassin') {
        // Shadow Assassin: Deep ninja crouch -> high 360° jumping somersault flip -> cushioned landing into cool ninja stance
        const ninjaRecoverW = p > 0.88 ? 1 - smoothEnvelope((p - 0.88) / 0.12) : 1;
        const ninjaActiveW = enterW * ninjaRecoverW;

        const crouchW =
          p < 0.13
            ? smoothEnvelope(p / 0.13)
            : p < 0.22
              ? 1 - smoothEnvelope((p - 0.13) / 0.09)
              : 0;
        const flipActive = p >= 0.13 && p < 0.54;
        const flipT = flipActive ? THREE.MathUtils.clamp((p - 0.13) / 0.41, 0, 1) : 0;
        const tuckW = flipActive ? Math.sin(flipT * Math.PI) : 0;
        const landAbsorbW = p >= 0.54 && p < 0.68 ? Math.sin(((p - 0.54) / 0.14) * Math.PI) : 0;
        const poiseW = p >= 0.50 ? smoothEnvelope(Math.min(1, (p - 0.50) / 0.16)) * ninjaRecoverW : 0;

        if (flipActive) {
          showcaseAirLift = Math.sin(flipT * Math.PI) * 0.96;
          pelvisPitchFlip = smoothEnvelope(flipT) * Math.PI * 2;
        }

        const baseHipL = -0.56 * ninjaActiveW;
        const baseHipR = 0.42 * ninjaActiveW;
        const baseKneeL = 0.92 + landAbsorbW * 0.34;
        const baseKneeR = 0.46 + landAbsorbW * 0.30;

        leftHipX = THREE.MathUtils.lerp(leftHipX, baseHipL - tuckW * 0.52 - crouchW * 0.12, Math.max(ninjaActiveW, tuckW));
        rightHipX = THREE.MathUtils.lerp(rightHipX, baseHipR - tuckW * 0.96 - crouchW * 0.28, Math.max(ninjaActiveW, tuckW));
        leftKneeSwing = THREE.MathUtils.lerp(leftKneeSwing, baseKneeL + tuckW * 0.92 + crouchW * 0.18, Math.max(ninjaActiveW, tuckW));
        rightKneeSwing = THREE.MathUtils.lerp(rightKneeSwing, baseKneeR + tuckW * 1.24 + crouchW * 0.42, Math.max(ninjaActiveW, tuckW));
        leftHipZ = THREE.MathUtils.lerp(leftHipZ, -0.22 * poiseW, ninjaActiveW);
        rightHipZ = THREE.MathUtils.lerp(rightHipZ, 0.22 * poiseW, ninjaActiveW);
        leftHipY = THREE.MathUtils.lerp(leftHipY, -0.18 * poiseW, ninjaActiveW);
        rightHipY = THREE.MathUtils.lerp(rightHipY, 0.22 * poiseW, ninjaActiveW);

        pelvisYaw = (-0.18 * crouchW - 0.42 * poiseW) * ninjaRecoverW;
        spineTwistY = (-0.24 * crouchW - 0.52 * poiseW) * ninjaRecoverW;
        spineLeanX = THREE.MathUtils.lerp(
          spineLeanX,
          0.34 * crouchW + 0.44 * tuckW + 0.22 * poiseW + 0.12 * landAbsorbW,
          Math.max(ninjaActiveW, tuckW),
        );

        // Head turns crisply toward the viewer to lock gaze during the sideways ninja stance
        const gazeBlend = Math.max(crouchW * 0.4, poiseW);
        if (gazeBlend > 0.02) {
          bowHeadYawOverride = 0.88 * gazeBlend;
          bowHeadPitchOverride = (0.07 + crouchW * 0.05) * gazeBlend;
        }

        // Left arm: reverse-grip dagger raised cleanly across chest/chin guard after flip
        leftShoulderX = THREE.MathUtils.lerp(
          leftShoulderX,
          0.38 * crouchW - 0.94 * tuckW - 0.92 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        leftShoulderY = THREE.MathUtils.lerp(leftShoulderY, 0.56 * poiseW, ninjaRecoverW);
        leftShoulderZ = THREE.MathUtils.lerp(
          leftShoulderZ,
          -0.28 * crouchW - 0.16 * tuckW - 0.32 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        leftElbowX = THREE.MathUtils.lerp(
          leftElbowX,
          -0.44 * crouchW - 1.38 * tuckW - 1.24 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        leftWristX = THREE.MathUtils.lerp(leftWristX, 0.18 * poiseW, ninjaRecoverW);
        leftWristZ = THREE.MathUtils.lerp(leftWristZ, -0.22 * poiseW, ninjaRecoverW);

        // Right arm: swept back during anticipation/sprint-poise for unmistakable silhouette
        rightShoulderX = THREE.MathUtils.lerp(
          rightShoulderX,
          0.62 * crouchW - 0.94 * tuckW + 0.46 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        rightShoulderY = THREE.MathUtils.lerp(rightShoulderY, -0.38 * poiseW, ninjaRecoverW);
        rightShoulderZ = THREE.MathUtils.lerp(
          rightShoulderZ,
          0.34 * crouchW + 0.16 * tuckW + 0.36 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        rightElbowX = THREE.MathUtils.lerp(
          rightElbowX,
          -0.26 * crouchW - 1.38 * tuckW - 0.34 * poiseW,
          Math.max(ninjaRecoverW, tuckW),
        );
        rightWristX = THREE.MathUtils.lerp(rightWristX, -0.24 * poiseW, ninjaRecoverW);

        targetLeftFist = 0.98;
        targetRightFist = 0.98;
      }

      // Strictly zero light / slash trail / blast VFX during character-select showcase
      targetCombatForwardSpeed = 0;
      targetSlideForwardSpeed = 0;
      targetSlashLight = 0;
      targetSlashPulse = 0;
      slashOpacity = 0;
      leftSlashOpacity = 0;
      bashOpacity = 0;

      if (p >= 1) {
        this.showcaseActive = false;
        this.showcaseElapsed = 0;
      }
    }

    this.slashPulse = THREE.MathUtils.damp(this.slashPulse, targetSlashPulse, 15, dt);
    this.combatForwardSpeed = THREE.MathUtils.damp(this.combatForwardSpeed, targetCombatForwardSpeed, 17, dt);
    this.slideForwardSpeed = THREE.MathUtils.damp(this.slideForwardSpeed, targetSlideForwardSpeed, 22, dt);

    // 1. Strict anatomical joint clamping + shoulder-to-wrist axial twist distribution (zero-allocation)
    const pc = this.poseClampScratch;
    pc.spineLeanX = spineLeanX;
    pc.spineTwistY = spineTwistY;
    pc.spineSideZ = spineSideZ;
    pc.pelvisYaw = pelvisYaw;
    pc.pelvisRoll = pelvisRoll;
    pc.leftHipX = leftHipX;
    pc.rightHipX = rightHipX;
    pc.leftHipY = leftHipY;
    pc.rightHipY = rightHipY;
    pc.leftHipZ = leftHipZ;
    pc.rightHipZ = rightHipZ;
    pc.leftKneeSwing = leftKneeSwing;
    pc.rightKneeSwing = rightKneeSwing;
    pc.leftAnkleX = leftAnkleX;
    pc.rightAnkleX = rightAnkleX;
    pc.leftShoulderX = leftShoulderX;
    pc.rightShoulderX = rightShoulderX;
    pc.leftShoulderY = leftShoulderY;
    pc.rightShoulderY = rightShoulderY;
    pc.leftShoulderZ = leftShoulderZ;
    pc.rightShoulderZ = rightShoulderZ;
    pc.leftElbowX = leftElbowX;
    pc.rightElbowX = rightElbowX;
    pc.leftWristX = leftWristX;
    pc.rightWristX = rightWristX;
    pc.leftWristY = leftWristY;
    pc.rightWristY = rightWristY;
    pc.leftWristZ = leftWristZ;
    pc.rightWristZ = rightWristZ;

    const allowBowAimSpine = isBow && !this.dead && (bowIkTarget > 0.002 || this.bowIkWeight > 0.002);
    clampAndDistributePose(pc, this.dead, allowBowAimSpine);

    spineLeanX = pc.spineLeanX;
    spineTwistY = pc.spineTwistY;
    spineSideZ = pc.spineSideZ;
    pelvisYaw = pc.pelvisYaw;
    pelvisRoll = pc.pelvisRoll;
    leftHipX = pc.leftHipX;
    rightHipX = pc.rightHipX;
    leftHipY = pc.leftHipY;
    rightHipY = pc.rightHipY;
    leftHipZ = pc.leftHipZ;
    rightHipZ = pc.rightHipZ;
    leftKneeSwing = pc.leftKneeSwing;
    rightKneeSwing = pc.rightKneeSwing;
    leftAnkleX = pc.leftAnkleX;
    rightAnkleX = pc.rightAnkleX;
    leftShoulderX = pc.leftShoulderX;
    rightShoulderX = pc.rightShoulderX;
    leftShoulderY = pc.leftShoulderY;
    rightShoulderY = pc.rightShoulderY;
    leftShoulderZ = pc.leftShoulderZ;
    rightShoulderZ = pc.rightShoulderZ;
    leftElbowX = pc.leftElbowX;
    rightElbowX = pc.rightElbowX;
    leftWristX = pc.leftWristX;
    rightWristX = pc.rightWristX;
    leftWristY = pc.leftWristY;
    rightWristY = pc.rightWristY;
    leftWristZ = pc.leftWristZ;
    rightWristZ = pc.rightWristZ;

    // 2. Exact forward-kinematic ground contact & foot-locking pelvis Y solver (post-clamp)
    computeGroundedPelvisY(
      {
        leftHipX,
        leftHipZ,
        leftKneeX: leftKneeSwing,
        leftAnkleX,
        rightHipX,
        rightHipZ,
        rightKneeX: rightKneeSwing,
        rightAnkleX,
        idleW,
        walkW,
        runW,
        gaitPhase: this.gaitPhase,
        airWeight: this.airWeight,
        combatStanceWeight: this.combatStanceWeight,
        breathBob,
        hoverLift,
        isPlunging: this.plungeActive,
        isSliding: this.slideActive,
        isDead: this.dead,
        customPelvisYOverride,
        airLift: showcaseAirLift,
      },
      this.groundContactScratch,
    );
    const targetPelvisY = this.groundContactScratch.pelvisY;

    // Apply Smooth Lower-Body, Grounded Ankle Roll & Pelvis Damping
    this.rig.leftHip.rotation.x = THREE.MathUtils.damp(this.rig.leftHip.rotation.x, leftHipX, 15, dt);
    this.rig.rightHip.rotation.x = THREE.MathUtils.damp(this.rig.rightHip.rotation.x, rightHipX, 15, dt);
    this.rig.leftHip.rotation.z = THREE.MathUtils.damp(this.rig.leftHip.rotation.z, leftHipZ, 14, dt);
    this.rig.rightHip.rotation.z = THREE.MathUtils.damp(this.rig.rightHip.rotation.z, rightHipZ, 14, dt);
    this.rig.leftHip.rotation.y = THREE.MathUtils.damp(this.rig.leftHip.rotation.y, leftHipY, 14, dt);
    this.rig.rightHip.rotation.y = THREE.MathUtils.damp(this.rig.rightHip.rotation.y, rightHipY, 14, dt);

    this.rig.leftKnee.rotation.x = THREE.MathUtils.damp(this.rig.leftKnee.rotation.x, leftKneeSwing, 15, dt);
    this.rig.rightKnee.rotation.x = THREE.MathUtils.damp(this.rig.rightKnee.rotation.x, rightKneeSwing, 15, dt);

    this.rig.leftAnkle.rotation.x = THREE.MathUtils.damp(this.rig.leftAnkle.rotation.x, leftAnkleX, 14, dt);
    this.rig.rightAnkle.rotation.x = THREE.MathUtils.damp(this.rig.rightAnkle.rotation.x, rightAnkleX, 14, dt);
    this.rig.leftAnkle.rotation.z = THREE.MathUtils.damp(this.rig.leftAnkle.rotation.z, -leftHipZ * 0.68, 14, dt);
    this.rig.rightAnkle.rotation.z = THREE.MathUtils.damp(this.rig.rightAnkle.rotation.z, -rightHipZ * 0.68, 14, dt);

    this.rig.leftTasset.rotation.z = THREE.MathUtils.damp(
      this.rig.leftTasset.rotation.z,
      -0.06 + leftHipZ * 0.85 - Math.max(0, -leftHipX) * 0.35,
      12,
      dt,
    );
    this.rig.rightTasset.rotation.z = THREE.MathUtils.damp(
      this.rig.rightTasset.rotation.z,
      0.06 + rightHipZ * 0.85 + Math.max(0, -rightHipX) * 0.35,
      12,
      dt,
    );

    this.rig.pelvis.position.x = THREE.MathUtils.damp(this.rig.pelvis.position.x, targetPelvisX, 12, dt);
    this.rig.pelvis.position.y = THREE.MathUtils.damp(this.rig.pelvis.position.y, targetPelvisY, 18, dt);
    this.pelvisGaitYaw = THREE.MathUtils.damp(this.pelvisGaitYaw, pelvisYaw, 13, dt);
    if (Math.abs(pelvisPitchFlip) > 0.005) {
      this.rig.pelvis.rotation.x = THREE.MathUtils.damp(this.rig.pelvis.rotation.x, pelvisPitchFlip, 26, dt);
    } else {
      const curRx = wrapSignedAngle(this.rig.pelvis.rotation.x);
      this.rig.pelvis.rotation.x = THREE.MathUtils.damp(curRx, 0, 18, dt);
    }
    // Smooth spin crossfade: track active spin closely, and smoothly decay modulo 2*PI to 0 on exit/interrupt
    if (Math.abs(spinYawAdditive) > 0.004) {
      this.smoothedSpinYaw = THREE.MathUtils.damp(this.smoothedSpinYaw, spinYawAdditive, 28, dt);
    } else {
      const wrappedSpin = wrapSignedAngle(this.smoothedSpinYaw);
      this.smoothedSpinYaw = THREE.MathUtils.damp(wrappedSpin, 0, 18, dt);
    }
    this.rig.pelvis.rotation.y = this.pelvisGaitYaw + this.smoothedSpinYaw;
    this.rig.pelvis.rotation.z = THREE.MathUtils.damp(this.rig.pelvis.rotation.z, pelvisRoll, 12, dt);

    // Apply Smooth Exponential Damping to Spine, Neck, Head, Arms & Wrists
    const swordAttackSnap = this.attackActive && !isBow && hasSwordWeapon;
    const assassinActionSnap =
      this.characterClass === 'assassin' && (this.attackActive || this.skillActive || this.slideActive);
    const spineRate = assassinActionSnap ? 24 : swordAttackSnap ? 21 : 14;
    const armRate = assassinActionSnap ? 29 : swordAttackSnap ? 24 : 16;

    this.rig.waist.rotation.x = THREE.MathUtils.damp(this.rig.waist.rotation.x, spineLeanX * 0.48, spineRate, dt);
    this.rig.waist.rotation.y = THREE.MathUtils.damp(this.rig.waist.rotation.y, spineTwistY * 0.45, spineRate + 1, dt);
    this.rig.waist.rotation.z = THREE.MathUtils.damp(this.rig.waist.rotation.z, spineSideZ * 0.45, spineRate, dt);

    this.rig.chest.rotation.x = THREE.MathUtils.damp(this.rig.chest.rotation.x, spineLeanX * 0.52, spineRate, dt);
    this.rig.chest.rotation.y = THREE.MathUtils.damp(this.rig.chest.rotation.y, spineTwistY * 0.55, spineRate + 1, dt);
    this.rig.chest.rotation.z = THREE.MathUtils.damp(this.rig.chest.rotation.z, spineSideZ * 0.55, spineRate, dt);

    // Enforce strict unit scale (1,1,1) & canonical rest bone lengths across entire CharacterRig
    lockRigUnitScalesAndOffsets(this.rig);

    // Recompute bow head yaw using post-clamp pelvisYaw & spineTwistY so archer gaze stays locked on target
    if (isBow && bowHeadYawOverride !== null && !this.dead) {
      bowHeadYawOverride = -(pelvisYaw + spineTwistY);
    }
    const idleLookYaw = (Math.sin(this.idleTime * 0.56) * 0.11 + Math.sin(this.idleTime * 1.15) * 0.032) * idleAliveW;
    const idleLookPitch = (Math.sin(this.idleTime * 0.92 + 0.5) * 0.038 + breathCycle * 0.016) * idleAliveW;
    const idleHeadTiltZ = (Math.sin(this.idleTime * 0.46 - 0.7) * 0.036 - weightShift * 0.018) * idleAliveW;

    const rawLookPitch =
      bowHeadPitchOverride !== null
        ? bowHeadPitchOverride
        : -spineLeanX * 0.78 + idleLookPitch;
    const rawLookYaw =
      bowHeadYawOverride !== null
        ? bowHeadYawOverride
        : -spineTwistY * (idleW > 0.5 && !isBow ? 0.42 : 0.65) + idleLookYaw;
    clampHeadNeckAngles(
      rawLookPitch,
      rawLookYaw,
      idleHeadTiltZ,
      this.headNeckScratch,
      (isBow || this.showcaseActive) && bowHeadYawOverride !== null && !this.dead ? 1.05 : 0.78,
    );
    const totalLookPitch = this.headNeckScratch.pitch;
    const totalLookYaw = this.headNeckScratch.yaw;
    const clampedHeadRoll = this.headNeckScratch.roll;
    this.rig.neck.rotation.x = THREE.MathUtils.damp(this.rig.neck.rotation.x, totalLookPitch * 0.35, 14, dt);
    this.rig.neck.rotation.y = THREE.MathUtils.damp(this.rig.neck.rotation.y, totalLookYaw * 0.38, 15, dt);
    this.rig.head.rotation.x = THREE.MathUtils.damp(this.rig.head.rotation.x, totalLookPitch * 0.65, 14, dt);
    this.rig.head.rotation.y = THREE.MathUtils.damp(this.rig.head.rotation.y, totalLookYaw * 0.62, 15, dt);
    this.rig.head.rotation.z = THREE.MathUtils.damp(this.rig.head.rotation.z, clampedHeadRoll, 10, dt);

    // Update dynamic Bowstring vertices & Nocked Arrow position first so IK tracks exact draw length
    if (!this.attackActive && !this.airVolleyActive && !this.skillActive && !this.showcaseActive) {
      this.bowDrawAmount = THREE.MathUtils.damp(this.bowDrawAmount, 0, 20, dt);
    }
    this.bowIkWeight = THREE.MathUtils.damp(this.bowIkWeight, bowIkTarget, 16, dt);

    if (isBow) {
      const pullZ = -0.25 - this.bowDrawAmount * 0.41;
      _strNock.set(0, 0, pullZ);
      const arrowVisible =
        this.skillActive
          ? bowIkTarget > 0.1 && this.bowDrawAmount > 0.05
          : this.showcaseActive
            ? bowIkTarget > 0.1 && this.bowDrawAmount > 0.05
            : this.airVolleyActive
              ? this.volleyHideArrowTimer <= 0 && this.airVolleyElapsed < 0.78 && this.bowDrawAmount > 0.05
              : this.attackActive && !this.attackImpactFired && this.bowDrawAmount > 0.03;
      this.rig.nockedArrow.visible = arrowVisible;
      this.rig.nockedArrow.scale.setScalar(nockArrowScale);
      this.rig.nockedArrow.position.set(0.024, 0.02, pullZ);

      const updateStringHalf = (seg: THREE.Mesh, endPt: THREE.Vector3) => {
        _strDiff.subVectors(endPt, _strNock);
        const len = Math.max(0.05, _strDiff.length());
        seg.position.copy(_strNock).addScaledVector(_strDiff, 0.5);
        seg.scale.set(1, len, 1);
        _strDiff.divideScalar(len);
        seg.quaternion.setFromUnitVectors(_yAxis, _strDiff);
      };
      updateStringHalf(this.rig.bowStringTop, _strTop);
      updateStringHalf(this.rig.bowStringBottom, _strBot);
    }

    // Left Arm (zero-twist swing-twist bow stance when drawing bow; shoulder-height extension with outward elbow, never inverted)
    if (isBow && this.bowIkWeight > 0.002) {
      const totalBodyYaw = this.pelvisGaitYaw + this.rig.waist.rotation.y + this.rig.chest.rotation.y;
      const aimInwardOffset = Math.atan2(0.18 * Math.cos(totalBodyYaw), 0.58);
      const aimYawLocal = THREE.MathUtils.clamp(-totalBodyYaw + aimInwardOffset, -0.96, 0.36);
      const desiredPitch = THREE.MathUtils.clamp(-leftShoulderX - 1.50, -0.78, 0.96);
      const cosP = Math.cos(desiredPitch);
      _ikDirUpper
        .set(
          Math.sin(aimYawLocal) * cosP,
          Math.sin(desiredPitch),
          Math.cos(aimYawLocal) * cosP,
        )
        .normalize();

      _ikLeftQuat.setFromUnitVectors(_ikDownAxis, _ikDirUpper);
      // Keep forearm crease (+Z local) inward (+X) and gently above horizontal (>= 0.12) so LeftElbow points OUTWARD (-X) & never inverts upward
      _ikY.set(0.990 * Math.cos(aimYawLocal), 0.140, -0.990 * Math.sin(aimYawLocal)).normalize();
      _ikZ.copy(_ikY).addScaledVector(_ikDirUpper, -_ikY.dot(_ikDirUpper));
      if (_ikZ.lengthSq() > 1e-6) {
        _ikZ.normalize();
        _ikX.copy(_ikFwdAxis).applyQuaternion(_ikLeftQuat);
        _ikY.crossVectors(_ikX, _ikZ);
        const sinT = _ikY.dot(_ikDirUpper);
        const cosT = THREE.MathUtils.clamp(_ikX.dot(_ikZ), -1, 1);
        _ikTwistQuat.setFromAxisAngle(_ikDirUpper, Math.atan2(sinT, cosT));
        _ikLeftQuat.premultiply(_ikTwistQuat);
      }

      _tmpEuler.set(leftShoulderX, leftShoulderY, leftShoulderZ, 'XYZ');
      _baseLeftQuat.setFromEuler(_tmpEuler);
      _baseLeftQuat.slerp(_ikLeftQuat, this.bowIkWeight);
      const slerpLeftAlpha = 1 - Math.exp(-24 * dt);
      this.rig.leftShoulder.quaternion.slerp(_baseLeftQuat, slerpLeftAlpha);
      sanitizeQuaternion(this.rig.leftShoulder.quaternion);

      const clampedLeftElbowX = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(leftElbowX, -0.16, this.bowIkWeight),
        -1.48,
        -0.08,
      );
      this.rig.leftElbow.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.rig.leftElbow.rotation.x, clampedLeftElbowX, armRate + 2, dt),
        -1.48,
        -0.08,
      );
      // Smooth anatomical forearm supination so LeftHand palm faces inward & bow grip locks cleanly without clipping
      this.rig.leftElbow.rotation.y = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.leftElbow.rotation.y,
          THREE.MathUtils.lerp(0, -1.24, this.bowIkWeight),
          armRate + 2,
          dt,
        ),
        -1.32,
        0.22,
      );
      this.rig.leftWrist.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.leftWrist.rotation.x,
          THREE.MathUtils.lerp(leftWristX, 0.126, this.bowIkWeight),
          armRate + 1,
          dt,
        ),
        -0.54,
        0.58,
      );
      this.rig.leftWrist.rotation.y = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.leftWrist.rotation.y,
          THREE.MathUtils.lerp(leftWristY, -0.162, this.bowIkWeight),
          armRate + 1,
          dt,
        ),
        -0.44,
        0.44,
      );
      this.rig.leftWrist.rotation.z = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.leftWrist.rotation.z,
          THREE.MathUtils.lerp(leftWristZ, -0.368, this.bowIkWeight),
          armRate + 1,
          dt,
        ),
        -0.44,
        0.38,
      );
    } else {
      this.rig.leftShoulder.rotation.x = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.x, leftShoulderX, armRate, dt);
      this.rig.leftShoulder.rotation.z = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.z, leftShoulderZ, armRate, dt);
      this.rig.leftShoulder.rotation.y = THREE.MathUtils.damp(this.rig.leftShoulder.rotation.y, leftShoulderY, armRate, dt);
      this.rig.leftElbow.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.rig.leftElbow.rotation.x, THREE.MathUtils.clamp(leftElbowX, -1.48, -0.06), armRate + 1, dt),
        -1.48,
        -0.06,
      );
      this.rig.leftElbow.rotation.y = THREE.MathUtils.damp(this.rig.leftElbow.rotation.y, 0, armRate + 1, dt);
      this.rig.leftWrist.rotation.x = THREE.MathUtils.damp(this.rig.leftWrist.rotation.x, leftWristX, armRate, dt);
      this.rig.leftWrist.rotation.y = THREE.MathUtils.damp(this.rig.leftWrist.rotation.y, leftWristY, armRate, dt);
      this.rig.leftWrist.rotation.z = THREE.MathUtils.damp(this.rig.leftWrist.rotation.z, leftWristZ, armRate, dt);
    }

    // Solve 2-Bone Right Arm Swing-Twist IK for Archery (exact shoulder->elbow=0.265, elbow->wrist=0.351)
    if (isBow && this.bowIkWeight > 0.002) {
      const totalBodyYaw = this.pelvisGaitYaw + this.rig.waist.rotation.y + this.rig.chest.rotation.y;
      const cosBody = Math.cos(totalBodyYaw);
      const sinBody = Math.sin(totalBodyYaw);
      this.rig.chest.updateMatrixWorld(true);
      _ikTarget.copy(_strNock);
      this.rig.bowGroup.localToWorld(_ikTarget);
      this.rig.chest.worldToLocal(_ikTarget);
      // Offset in character-aligned cheek/jawline space (+0.042 X, +0.064 Y, -0.022 Z) rotated into chest local
      _ikTarget.x += 0.042 * cosBody - -0.022 * sinBody;
      _ikTarget.y += 0.064;
      _ikTarget.z += -0.042 * sinBody + -0.022 * cosBody;

      // Enforce anatomical jawline/cheek draw anchor bounds so RightHand never clips chest or face
      _ikTarget.x = THREE.MathUtils.clamp(_ikTarget.x, -0.14, 0.16);
      _ikTarget.y = THREE.MathUtils.clamp(_ikTarget.y, 0.22, 0.44);
      _ikTarget.z = THREE.MathUtils.clamp(_ikTarget.z, -0.14, 0.28);
      const drawTrack = THREE.MathUtils.smoothstep(this.bowDrawAmount, 0.04, 0.30);
      _ikAnchorFallback.set(0.068, 0.345, 0.055);
      if (bowRecoilFollow > 0.005) {
        _ikAnchorFallback.x += 0.065 * bowRecoilFollow;
        _ikAnchorFallback.y += 0.020 * bowRecoilFollow;
        _ikAnchorFallback.z -= 0.092 * bowRecoilFollow;
      }
      _ikTarget.lerp(_ikAnchorFallback, 1 - drawTrack);

      const S = this.rig.rightShoulder.position;
      _ikU.subVectors(_ikTarget, S);
      const rawDist = _ikU.length();
      const L1 = 0.265;
      const L2 = 0.351;
      const dist = THREE.MathUtils.clamp(rawDist, 0.270, L1 + L2 - 0.025);
      if (rawDist > 0.0001) {
        _ikU.divideScalar(rawDist);
      } else {
        _ikU.set(-0.9, 0, 0.43).normalize();
      }

      // Compute outward-right level pole in character space, rotated into chest-local space so RightElbow stays level with RightShoulder
      _ikPole.set(0.92, -0.22, -0.32).applyAxisAngle(_yAxis, -totalBodyYaw).normalize();
      _ikN.copy(_ikPole).addScaledVector(_ikU, -_ikPole.dot(_ikU));
      if (_ikN.lengthSq() < 0.001) {
        _ikPole.set(0.82, -0.18, -0.54).applyAxisAngle(_yAxis, -totalBodyYaw).normalize();
        _ikN.copy(_ikPole).addScaledVector(_ikU, -_ikPole.dot(_ikU));
      }
      if (_ikN.lengthSq() < 1e-6) {
        _ikN.set(0.9, 0, -0.3);
      }
      _ikN.normalize();

      const a = THREE.MathUtils.clamp((L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), -L1 * 0.96, L1 * 0.96);
      const h = Math.sqrt(Math.max(0.0001, L1 * L1 - a * a));
      _ikElbow.copy(S).addScaledVector(_ikU, a).addScaledVector(_ikN, h);

      _ikDirUpper.subVectors(_ikElbow, S).normalize();
      // Joint clamp: prevent RightArm upper bone from inverting inward/backward across torso or flipping excessively above shoulder
      _ikDirUpper.x = Math.max(_ikDirUpper.x, 0.14);
      _ikDirUpper.y = THREE.MathUtils.clamp(_ikDirUpper.y, -0.45, 0.45);
      _ikDirUpper.normalize();
      _ikDirFore.subVectors(_ikElbow, S).negate().addScaledVector(_ikU, dist).normalize();

      // Swing-twist quaternion from rest (-Y arm, +Z elbow bend) -> exact upper-arm & forearm plane without 180° flips
      _ikQuat.setFromUnitVectors(_ikDownAxis, _ikDirUpper);
      _ikX.copy(_ikFwdAxis).applyQuaternion(_ikQuat);
      _ikZ.copy(_ikDirFore).addScaledVector(_ikDirUpper, -_ikDirFore.dot(_ikDirUpper));
      if (_ikZ.lengthSq() > 1e-6) {
        _ikZ.normalize();
        _ikY.crossVectors(_ikX, _ikZ);
        const sinT = _ikY.dot(_ikDirUpper);
        const cosT = THREE.MathUtils.clamp(_ikX.dot(_ikZ), -1, 1);
        _ikTwistQuat.setFromAxisAngle(_ikDirUpper, Math.atan2(sinT, cosT));
        _ikQuat.premultiply(_ikTwistQuat);
      }

      const elbowBend = THREE.MathUtils.clamp(
        Math.acos(THREE.MathUtils.clamp(_ikDirUpper.dot(_ikDirFore), -1, 1)),
        0.10,
        2.22,
      );
      _tmpEuler.set(rightShoulderX, rightShoulderY, rightShoulderZ, 'XYZ');
      _baseRightQuat.setFromEuler(_tmpEuler);
      _baseRightQuat.slerp(_ikQuat, this.bowIkWeight);

      const slerpAlpha = 1 - Math.exp(-24 * dt);
      this.rig.rightShoulder.quaternion.slerp(_baseRightQuat, slerpAlpha);
      sanitizeQuaternion(this.rig.rightShoulder.quaternion);
      const targetElbow = THREE.MathUtils.clamp(
        THREE.MathUtils.lerp(rightElbowX, -elbowBend, this.bowIkWeight),
        -2.22,
        -0.08,
      );
      this.rig.rightElbow.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, targetElbow, 24, dt),
        -2.22,
        -0.08,
      );
      this.rig.rightWrist.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.rightWrist.rotation.x,
          THREE.MathUtils.lerp(rightWristX, 0.06, this.bowIkWeight),
          20,
          dt,
        ),
        -0.54,
        0.58,
      );
      this.rig.rightWrist.rotation.y = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.rightWrist.rotation.y,
          THREE.MathUtils.lerp(rightWristY, -0.14, this.bowIkWeight),
          20,
          dt,
        ),
        -0.44,
        0.44,
      );
      this.rig.rightWrist.rotation.z = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(
          this.rig.rightWrist.rotation.z,
          THREE.MathUtils.lerp(rightWristZ, -0.08, this.bowIkWeight),
          20,
          dt,
        ),
        -0.38,
        0.38,
      );
    } else {
      this.rig.rightShoulder.rotation.x = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.x, rightShoulderX, armRate + 1, dt);
      this.rig.rightShoulder.rotation.z = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.z, rightShoulderZ, armRate, dt);
      this.rig.rightShoulder.rotation.y = THREE.MathUtils.damp(this.rig.rightShoulder.rotation.y, rightShoulderY, armRate, dt);
      this.rig.rightElbow.rotation.x = THREE.MathUtils.clamp(
        THREE.MathUtils.damp(this.rig.rightElbow.rotation.x, THREE.MathUtils.clamp(rightElbowX, -1.48, -0.06), armRate + 2, dt),
        -1.48,
        -0.06,
      );
      this.rig.rightWrist.rotation.x = THREE.MathUtils.damp(this.rig.rightWrist.rotation.x, rightWristX, armRate + 1, dt);
      this.rig.rightWrist.rotation.y = THREE.MathUtils.damp(this.rig.rightWrist.rotation.y, rightWristY, armRate + 1, dt);
      this.rig.rightWrist.rotation.z = THREE.MathUtils.damp(this.rig.rightWrist.rotation.z, rightWristZ, armRate + 1, dt);
    }

    // Trigger attack impact / arrow release / arcane orb bolt
    if (this.attackActive) {
      const p = Math.min(this.attackProgress, 1);
      const isBowBackshot = isBow && this.slideComboMode === 'bow_backshot';
      const isSwordSlideSpin = !isBow && !isOrb && !isDagger && this.slideComboMode === 'sword_spin';
      const isDaggerSlideSpin = isDagger && this.slideComboMode === 'dagger_spin';
      const isOrbVortex = isOrb && this.slideComboMode === 'orb_vortex';
      const wolfStepDef = isWolfForm ? ASSASSIN_WOLF_CLAW_COMBO[this.comboStep - 1] ?? ASSASSIN_WOLF_CLAW_COMBO[0] : null;
      const impactTime = isBowBackshot
        ? 0.44
        : isBow
          ? 0.54
          : isOrbVortex
            ? 0.34
            : isOrb
              ? 0.34
              : wolfStepDef
                ? wolfStepDef.impactNorm
                : isDagger
                  ? this.comboStep === 3
                    ? 0.44
                    : 0.34
                  : this.comboStep === 2
                    ? 0.36
                    : this.comboStep === 3
                      ? 0.38
                      : 0.30;
      if (p >= impactTime && !this.attackImpactFired) {
        this.attackImpactFired = true;
        if (onAttackImpact) {
          this.group.updateMatrixWorld(true);
          let hasHandOrigin = false;
          let hasSecondaryHandOrigin = false;
          if (this.transformed) {
            hasHandOrigin = true;
            if (isBow) {
              _tmpHandOrigin.set(0, 0, 0).applyMatrix4(this.rig.leftSwordGroup.matrixWorld);
            } else if (isOrb) {
              const castHand = isOrbVortex || this.comboStep !== 2 ? this.rig.orbGroup : this.rig.leftOrbGroup;
              _tmpHandOrigin.set(0, 0.04, 0.04).applyMatrix4(castHand.matrixWorld);
              if (isOrbVortex) {
                _tmpHandOrigin2.set(0, 0.04, 0.04).applyMatrix4(this.rig.leftOrbGroup.matrixWorld);
                hasSecondaryHandOrigin = true;
              }
            } else if (isWolfForm) {
              if (this.comboStep === 2) {
                _tmpHandOrigin.set(0, -0.32, 0.02).applyMatrix4(this.rig.assTransformSwordLeftGroup.matrixWorld);
              } else if (this.comboStep === 3) {
                _tmpHandOrigin.set(0, -0.32, 0.02).applyMatrix4(this.rig.assTransformSwordRightGroup.matrixWorld);
                _tmpHandOrigin2.set(0, -0.32, 0.02).applyMatrix4(this.rig.assTransformSwordLeftGroup.matrixWorld);
                hasSecondaryHandOrigin = true;
              } else {
                _tmpHandOrigin.set(0, -0.32, 0.02).applyMatrix4(this.rig.assTransformSwordRightGroup.matrixWorld);
              }
            } else if (this.comboStep === 2) {
              _tmpHandOrigin.set(0, 0, 0).applyMatrix4(this.rig.leftSwordGroup.matrixWorld);
            } else if (this.comboStep === 3 || isSwordSlideSpin) {
              _tmpHandOrigin.set(0, 0, 0).applyMatrix4(this.rig.swordGroup.matrixWorld);
              _tmpHandOrigin2.set(0, 0, 0).applyMatrix4(this.rig.leftSwordGroup.matrixWorld);
              hasSecondaryHandOrigin = true;
            } else {
              _tmpHandOrigin.set(0, 0, 0).applyMatrix4(this.rig.swordGroup.matrixWorld);
            }
          }
          if (isBow) {
            this.rig.nockedArrow.updateMatrixWorld(true);
            _tmpVec.set(0, 0, 0.38).applyMatrix4(this.rig.nockedArrow.matrixWorld);
            if (isBowBackshot && !this.bowBackshotHasTarget) {
              _tmpDir.set(0, 0, -1).applyQuaternion(this.group.quaternion).normalize();
            } else {
              _nockWorldMat.copy(this.rig.nockedArrow.matrixWorld);
              _nockWorldQuat.setFromRotationMatrix(_nockWorldMat);
              _tmpDir.set(0, 0, 1).applyQuaternion(_nockWorldQuat).normalize();
            }
            this.rig.nockedArrow.visible = false;
          } else if (isOrb) {
            _tmpDir.set(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
            const castHand =
              !isOrbVortex && this.transformed && this.comboStep === 2 ? this.rig.leftOrbGroup : this.rig.orbGroup;
            castHand.updateMatrixWorld(true);
            _tmpVec
              .set(0, this.transformed ? 0.08 : 0.84, this.transformed ? 0.08 : 0.02)
              .applyMatrix4(castHand.matrixWorld);
            _tmpVec.addScaledVector(_tmpDir, 0.16);
          } else {
            _tmpDir.set(0, 0, 1).applyQuaternion(this.group.quaternion).normalize();
            const reachForward = isSwordSlideSpin || isDaggerSlideSpin
              ? 0.45
              : this.comboStep === 3
                ? 1.75
                : this.comboStep === 2
                  ? 0.85
                  : 1.42;
            _tmpVec.copy(this.group.position).addScaledVector(_tmpDir, hasSwordWeapon || hasDaggerWeapon || isWolfForm ? reachForward : 1.08);
            _tmpVec.y += 1.22;
          }
          onAttackImpact({
            worldOrigin: _tmpVec.clone(),
            forwardDir: _tmpDir.clone(),
            comboStep: this.comboStep,
            isShieldBash: !isBow && !isOrb && (hasSwordWeapon || isWolfForm) && this.comboStep === 3,
            weapon: this.weaponMode,
            isSlideCombo: isBowBackshot || isSwordSlideSpin || isDaggerSlideSpin || isOrbVortex,
            handOrigin: hasHandOrigin ? _tmpHandOrigin.clone() : undefined,
            secondaryHandOrigin: hasSecondaryHandOrigin ? _tmpHandOrigin2.clone() : undefined,
          });
        }
      }

      if (p >= 1) {
        this.attackActive = false;
        this.slideComboMode = 'none';
        this.bowBackshotHasTarget = false;
        this.attackCooldown = 0.04;
        if (this.queuedAttack) {
          this.startAttack();
        }
      }
    }

    // Trigger 3 downward arrows during Bow Mid-Air Hover Volley
    if (this.airVolleyActive && isBow && onAttackImpact) {
      const shotTimes = [0.26, 0.50, 0.74];
      if (
        this.airVolleyShotsFired < shotTimes.length &&
        this.airVolleyElapsed >= shotTimes[this.airVolleyShotsFired]
      ) {
        const shotIdx = this.airVolleyShotsFired;
        this.airVolleyShotsFired += 1;
        this.volleyHideArrowTimer = 0.06;

        this.group.updateMatrixWorld(true);
        this.rig.nockedArrow.updateMatrixWorld(true);
        _tmpVec.set(0, 0, 0.38).applyMatrix4(this.rig.nockedArrow.matrixWorld);
        _nockWorldMat.copy(this.rig.nockedArrow.matrixWorld);
        _nockWorldQuat.setFromRotationMatrix(_nockWorldMat);
        _tmpDir.set(0, 0, 1).applyQuaternion(_nockWorldQuat).normalize();
        this.rig.nockedArrow.visible = false;
        if (this.transformed) {
          _tmpHandOrigin.set(0, 0, 0).applyMatrix4(this.rig.leftSwordGroup.matrixWorld);
        }

        onAttackImpact({
          worldOrigin: _tmpVec.clone(),
          forwardDir: _tmpDir.clone(),
          comboStep: shotIdx + 1,
          isShieldBash: false,
          weapon: 'bow',
          isAerialVolley: true,
          volleyShotIndex: shotIdx,
          handOrigin: this.transformed ? _tmpHandOrigin.clone() : undefined,
        });
      }
    }

    // Finger grip curl
    this.leftFistCurl = THREE.MathUtils.damp(this.leftFistCurl, targetLeftFist, 15, dt);
    this.rightFistCurl = THREE.MathUtils.damp(this.rightFistCurl, targetRightFist, 15, dt);
    this.rig.leftFingers.rotation.z = this.leftFistCurl * 1.45;
    this.rig.rightFingers.rotation.z = -this.rightFistCurl * 1.45;
    this.rig.leftThumb.rotation.z = this.leftFistCurl * 0.78;
    this.rig.rightThumb.rotation.z = -this.rightFistCurl * 0.78;

    // 4. DYNAMIC FLOWING CAPE CLOTH SIMULATION (Bone transform reference)
    const airCapeLift = this.airWeight * 0.48 + (this.slideActive ? 0.36 : 0) + (this.plungeActive ? 0.42 : 0);
    const speedLift =
      walkW * 0.18 +
      runW * 0.46 +
      targetSlashPulse * 0.28 +
      airCapeLift +
      Math.min((targetCombatForwardSpeed + targetSlideForwardSpeed) * 0.06, 0.45);
    const flutter = Math.sin(this.idleTime * (2.6 + runW * 6.5 + this.airWeight * 5.0)) * (0.04 + runW * 0.08 + this.airWeight * 0.06);
    const flutter2 = Math.cos(this.idleTime * (3.1 + runW * 7.2 + this.airWeight * 5.5) - 0.8) * (0.05 + runW * 0.11 + this.airWeight * 0.08);

    this.rig.capeUpper.rotation.x = THREE.MathUtils.damp(
      this.rig.capeUpper.rotation.x,
      0.08 + speedLift + flutter * 0.5,
      9,
      dt,
    );
    this.rig.capeUpper.rotation.z = THREE.MathUtils.damp(
      this.rig.capeUpper.rotation.z,
      this.smoothedYawRate * 0.09 + ((this.comboStep === 2 && this.attackActive) || this.plungeActive ? 0.35 : 0),
      8,
      dt,
    );
    this.rig.capeMid.rotation.x = THREE.MathUtils.damp(
      this.rig.capeMid.rotation.x,
      0.06 + speedLift * 0.55 + flutter,
      8,
      dt,
    );
    this.rig.capeLower.rotation.x = THREE.MathUtils.damp(
      this.rig.capeLower.rotation.x,
      0.04 + speedLift * 0.35 + flutter2,
      7,
      dt,
    );

    // Fluid Combat Slash, Left Dual-Slash, Thrust Shockwave Cone & Dynamic Lighting Uniforms
    const seraphTint = this.transformBlend;
    const isCrimsonSlash = this.characterClass === 'assassin';
    const isWolfBasicOrSkill = isCrimsonSlash && this.transformed;
    const slashCoreR = isWolfBasicOrSkill ? 1.38 : isCrimsonSlash ? 1.28 : THREE.MathUtils.lerp(1.02, 1.14, seraphTint);
    const slashCoreG = isWolfBasicOrSkill ? 0.12 : isCrimsonSlash ? 0.18 : THREE.MathUtils.lerp(1.08, 1.28, seraphTint);
    const slashCoreB = isWolfBasicOrSkill ? 0.22 : isCrimsonSlash ? 0.24 : THREE.MathUtils.lerp(1.16, 1.44, seraphTint);
    const slashEdgeR = isWolfBasicOrSkill ? 0.24 : isCrimsonSlash ? 0.85 : THREE.MathUtils.lerp(0.34, 0.24, seraphTint);
    const slashEdgeG = isWolfBasicOrSkill ? 0.01 : isCrimsonSlash ? 0.06 : THREE.MathUtils.lerp(0.54, 0.66, seraphTint);
    const slashEdgeB = isWolfBasicOrSkill ? 0.04 : isCrimsonSlash ? 0.14 : THREE.MathUtils.lerp(0.76, 1.04, seraphTint);

    const slashMat = this.rig.slashTrailMesh.material as THREE.ShaderMaterial;
    slashMat.uniforms.uOpacity.value = slashOpacity;
    slashMat.uniforms.uProgress.value = slashProgress;
    slashMat.uniforms.uTime.value = this.idleTime;
    (slashMat.uniforms.uCoreColor.value as THREE.Color).setRGB(slashCoreR, slashCoreG, slashCoreB);
    (slashMat.uniforms.uEdgeColor.value as THREE.Color).setRGB(slashEdgeR, slashEdgeG, slashEdgeB);
    this.rig.slashTrailMesh.visible = slashOpacity > 0.004;
    this.rig.slashTrailMesh.scale.setScalar(slashScale);

    const leftSlashMat = this.rig.leftSlashTrailMesh.material as THREE.ShaderMaterial;
    leftSlashMat.uniforms.uOpacity.value = leftSlashOpacity;
    leftSlashMat.uniforms.uProgress.value = leftSlashProgress;
    leftSlashMat.uniforms.uTime.value = this.idleTime;
    (leftSlashMat.uniforms.uCoreColor.value as THREE.Color).setRGB(slashCoreR, slashCoreG, slashCoreB);
    (leftSlashMat.uniforms.uEdgeColor.value as THREE.Color).setRGB(slashEdgeR, slashEdgeG, slashEdgeB);
    this.rig.leftSlashTrailMesh.visible = leftSlashOpacity > 0.004;
    this.rig.leftSlashTrailMesh.scale.setScalar(leftSlashScale);

    const bashMat = this.rig.bashTrailMesh.material as THREE.ShaderMaterial;
    bashMat.uniforms.uOpacity.value = bashOpacity;
    bashMat.uniforms.uProgress.value = bashProgress;
    bashMat.uniforms.uTime.value = this.idleTime;
    this.rig.bashTrailMesh.visible = bashOpacity > 0.004;
    this.rig.bashTrailMesh.scale.setScalar(bashScale);

    this.slashLightIntensity = THREE.MathUtils.damp(
      this.slashLightIntensity,
      targetSlashLight,
      targetSlashLight > this.slashLightIntensity ? 28 : 14,
      dt,
    );
    this.rig.slashLight.intensity = this.slashLightIntensity;

    // 5. SILKY MULTI-AXIS SERAPHIC WING WAVES, FANTASY AURA & LIGHTNING BLADES
    const wingBeatFreq = 2.05 + runW * 2.15 + this.airWeight * 1.2 + wingBurstSpread * 1.9;
    this.wingPhase += dt * wingBeatFreq;
    this.featherWindUniforms.uTime.value = this.idleTime;
    this.featherWindUniforms.uWingFlow.value =
      0.88 + runW * 0.72 + (this.slideActive ? 0.65 : 0) + wingBurstSpread * 0.9 + (this.attackActive ? 0.35 : 0);

    const showWings = this.characterClass !== 'assassin' && (this.transformed || this.transformBlend > 0.03);
    this.rig.leftWingRoot.visible = showWings;
    this.rig.rightWingRoot.visible = showWings;
    if (showWings) {
      const wScale = THREE.MathUtils.clamp(0.18 + (this.transformBlend + wingBurstSpread * 0.06) * 0.80, 0.18, 1.0);
      this.rig.leftWingRoot.scale.setScalar(wScale);
      this.rig.rightWingRoot.scale.setScalar(wScale);

      const flapRoot = Math.sin(this.wingPhase);
      const flapMid = Math.sin(this.wingPhase - 0.56);
      const flapTip = Math.sin(this.wingPhase - 1.16);
      const pitchRoot = Math.cos(this.wingPhase);
      const pitchMid = Math.cos(this.wingPhase - 0.56);
      const pitchTip = Math.cos(this.wingPhase - 1.16);

      const tuckFold = this.plungeActive ? 0.34 : 0;
      const deathWingDroop = this.dead ? smoothEnvelope(this.deathElapsed / 1.1) : 0;
      const sweepBack =
        0.16 +
        runW * 0.28 +
        (this.slideActive ? 0.30 : 0) -
        wingBurstSpread * 0.16 +
        tuckFold +
        deathWingDroop * 0.30;

      // Negative yaw on left wing & positive yaw on right wing sweeps wings backward (-Z) smoothly
      this.rig.leftWingRoot.rotation.x = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.x,
        0.05 + pitchRoot * 0.08 - runW * 0.08,
        9.5,
        dt,
      );
      this.rig.leftWingRoot.rotation.y = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.y,
        -(sweepBack + flapRoot * (0.17 + wingBurstSpread * 0.08)),
        10.0,
        dt,
      );
      this.rig.leftWingRoot.rotation.z = THREE.MathUtils.damp(
        this.rig.leftWingRoot.rotation.z,
        -0.02 - flapRoot * (1 - deathWingDroop * 0.75) * 0.11 - wingBurstSpread * 0.15 + tuckFold * 0.26 + deathWingDroop * 0.38,
        10.0,
        dt,
      );

      // Mid & Tip follow phase-lagged Y-wave + soft pitch with restrained Z-camber so flyaura-v1 never stretches or tears
      this.rig.leftWingMid.rotation.x = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.x, pitchMid * 0.08, 8.0, dt);
      this.rig.leftWingMid.rotation.y = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.y, -(0.11 + flapMid * 0.15), 8.2, dt);
      this.rig.leftWingMid.rotation.z = THREE.MathUtils.damp(this.rig.leftWingMid.rotation.z, -0.02 - flapMid * 0.045, 8.2, dt);

      this.rig.leftWingTip.rotation.x = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.x, pitchTip * 0.10, 6.2, dt);
      this.rig.leftWingTip.rotation.y = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.y, -(0.08 + flapTip * 0.19), 6.4, dt);
      this.rig.leftWingTip.rotation.z = THREE.MathUtils.damp(this.rig.leftWingTip.rotation.z, -0.015 - flapTip * 0.055, 6.4, dt);

      this.rig.rightWingRoot.rotation.x = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.x,
        0.05 + pitchRoot * 0.08 - runW * 0.08,
        9.5,
        dt,
      );
      this.rig.rightWingRoot.rotation.y = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.y,
        sweepBack + flapRoot * (0.17 + wingBurstSpread * 0.08),
        10.0,
        dt,
      );
      this.rig.rightWingRoot.rotation.z = THREE.MathUtils.damp(
        this.rig.rightWingRoot.rotation.z,
        0.02 + flapRoot * (1 - deathWingDroop * 0.75) * 0.11 + wingBurstSpread * 0.15 - tuckFold * 0.26 - deathWingDroop * 0.38,
        10.0,
        dt,
      );

      this.rig.rightWingMid.rotation.x = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.x, pitchMid * 0.08, 8.0, dt);
      this.rig.rightWingMid.rotation.y = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.y, 0.11 + flapMid * 0.15, 8.2, dt);
      this.rig.rightWingMid.rotation.z = THREE.MathUtils.damp(this.rig.rightWingMid.rotation.z, 0.02 + flapMid * 0.045, 8.2, dt);

      this.rig.rightWingTip.rotation.x = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.x, pitchTip * 0.10, 6.2, dt);
      this.rig.rightWingTip.rotation.y = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.y, 0.08 + flapTip * 0.19, 6.4, dt);
      this.rig.rightWingTip.rotation.z = THREE.MathUtils.damp(this.rig.rightWingTip.rotation.z, 0.015 + flapTip * 0.055, 6.4, dt);
    }

    this.syncWeaponHandMounts(this.transformBlend);
    if (isOrb && (this.plungeActive || this.plungeSlamTimer > 0)) {
      this.rig.orbGroup.position.x -= 0.04;
      this.rig.orbGroup.rotation.x += 0.42;
      this.rig.leftOrbGroup.position.x += 0.04;
    }
    this.glbVisuals?.syncFromRig(this.rig, showWings, this.characterClass);

    if (this.transformed && this.weaponMode === 'sword') {
      for (let i = 0; i < this.lightningRibbons.length; i++) {
        updateLightningRibbon(this.lightningRibbons[i], this.idleTime);
      }
      this.bladeAuraMat.uniforms.uTime.value = this.idleTime;
      this.bladeAuraMat.uniforms.uIntensity.value =
        0.65 + Math.sin(this.idleTime * 7.5) * 0.12 + (this.attackActive || this.skillActive ? 0.34 : 0);
    } else if (this.transformed && this.weaponMode === 'bow') {
      const drawBoost = this.bowDrawAmount + (this.skillActive ? 0.45 : 0);
      for (let i = 0; i < this.circleLightningRibbons.length; i++) {
        updateCircleLightningRibbon(this.circleLightningRibbons[i], this.idleTime, drawBoost);
      }
      this.gripRingMat.uniforms.uTime.value = this.idleTime;
      this.gripRingMat.uniforms.uIntensity.value = 0.56 + Math.sin(this.idleTime * 6.5) * 0.08 + drawBoost * 0.25;
      this.rig.bowGripAuraGroup.scale.setScalar(1 + drawBoost * 0.14);
    } else if (this.transformed && this.weaponMode === 'orb') {
      const orbBoost = this.attackActive || this.skillActive ? 0.36 : 0.06;
      for (let i = 0; i < this.seraphOrbLightningSlots.length; i++) {
        updateCircleLightningRibbon(this.seraphOrbLightningSlots[i], this.idleTime, orbBoost);
      }
      for (let i = 0; i < this.leftSeraphOrbLightningSlots.length; i++) {
        updateCircleLightningRibbon(this.leftSeraphOrbLightningSlots[i], this.idleTime + 0.7, orbBoost);
      }
      this.orbSeraphRingMat.uniforms.uTime.value = this.idleTime;
      this.orbSeraphRingMat.uniforms.uIntensity.value =
        0.58 + Math.sin(this.idleTime * 8.2) * 0.10 + orbBoost * 0.28;
      this.rig.seraphOrbMount.rotation.y = this.idleTime * 0.9;
      this.rig.leftSeraphOrbMount.rotation.y = -this.idleTime * 0.9;
      if (this.rig.orbHandLightningRightGroup.visible) {
        this.rig.orbHandLightningRightGroup.rotation.y = this.idleTime * 3.8;
        this.rig.orbHandLightningRightGroup.rotation.z = this.idleTime * 2.4;
        for (let i = 0; i < this.orbHandLightningRightSlots.length; i++) {
          updateCircleLightningRibbon(this.orbHandLightningRightSlots[i], this.idleTime, 0.36);
        }
      }
      if (this.rig.orbHandLightningLeftGroup.visible) {
        this.rig.orbHandLightningLeftGroup.rotation.y = -this.idleTime * 3.8;
        this.rig.orbHandLightningLeftGroup.rotation.z = this.idleTime * 2.4;
        for (let i = 0; i < this.orbHandLightningLeftSlots.length; i++) {
          updateCircleLightningRibbon(this.orbHandLightningLeftSlots[i], this.idleTime, 0.36);
        }
      }
    } else if (this.transformed && this.weaponMode === 'dagger') {
      if (this.rig.wolfShadowElectricGroup.visible) {
        for (let i = 0; i < this.wolfShadowElectricSlots.length; i++) {
          const slot = this.wolfShadowElectricSlots[i];
          const crackle = 0.52 + 0.48 * Math.abs(Math.sin(this.idleTime * 20.0 + slot.phaseOffset * 4.5));
          slot.mat.opacity = THREE.MathUtils.clamp((slot.isCore ? 0.62 : 0.36) * crackle, 0, 0.72);
          updateBodyElectricRibbon(slot, this.idleTime, hoverLift, this.attackActive || this.skillActive ? 0.38 : 0.08);
        }
      }
      // Animate gauntlet claw black-crimson lightning aura & deep red additive glow along -Y
      const combatBoost = this.attackActive || this.skillActive ? 0.38 : 0;
      this.assTransformSwordGlowMat.uniforms.uTime.value = this.idleTime;
      this.assTransformSwordGlowMat.uniforms.uIntensity.value =
        0.58 + Math.sin(this.idleTime * 8.2) * 0.14 + combatBoost;
      for (let i = 0; i < this.assTransformSwordLightningSlotsRight.length; i++) {
        updateLightningRibbon(this.assTransformSwordLightningSlotsRight[i], this.idleTime, 0.04, -0.66);
      }
      for (let i = 0; i < this.assTransformSwordLightningSlotsLeft.length; i++) {
        updateLightningRibbon(this.assTransformSwordLightningSlotsLeft[i], this.idleTime, 0.04, -0.66);
      }
      const wolfPulse = 1 + Math.sin(this.idleTime * 3.4) * 0.04;
      this.rig.wolfShadowAuraGroup.rotation.y = Math.sin(this.idleTime * 1.8) * 0.06;
      this.rig.wolfShadowAuraGroup.scale.set(wolfPulse, 1 + Math.cos(this.idleTime * 2.9) * 0.035, wolfPulse);
    }

    // Weapon Upgrade Effects (+6 subtle, +8 stronger, +13 hand lightning, +15 flowing weapon/orb lightning)
    const wTier = this.weaponUpgradeTier;
    if (!this.transformed && wTier >= 6) {
      const glowLevel = wTier >= 15 ? 0.82 : wTier >= 13 ? 0.68 : wTier >= 8 ? 0.56 : 0.30;
      const combatBoost = this.attackActive || this.skillActive ? 0.18 : 0;
      if (this.weaponMode === 'sword') {
        this.upgradeSwordAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeSwordAuraMat.uniforms.uIntensity.value = glowLevel + combatBoost;
      } else if (this.weaponMode === 'dagger') {
        this.upgradeDaggerAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeDaggerAuraMat.uniforms.uIntensity.value = glowLevel + combatBoost;
      } else if (this.weaponMode === 'bow') {
        this.upgradeBowAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeBowAuraMat.uniforms.uIntensity.value = glowLevel * 0.56 + combatBoost * 0.36;
      } else if (this.weaponMode === 'orb') {
        this.upgradeOrbAuraMat.uniforms.uTime.value = this.idleTime;
        this.upgradeOrbAuraMat.uniforms.uIntensity.value = glowLevel + combatBoost;
      }
    }
    if (!this.transformed && wTier >= 13) {
      if (this.weaponMode === 'sword' || this.weaponMode === 'dagger') {
        if (this.rig.handLightningRightGroup.visible) {
          this.rig.handLightningRightGroup.rotation.y = this.idleTime * 3.4;
          this.rig.handLightningRightGroup.rotation.z = this.idleTime * 2.1;
          for (let i = 0; i < this.handLightningRightSlots.length; i++) {
            updateCircleLightningRibbon(this.handLightningRightSlots[i], this.idleTime, wTier >= 15 ? 0.35 : 0.05);
          }
        }
        if (this.rig.handLightningLeftGroup.visible) {
          this.rig.handLightningLeftGroup.rotation.y = -this.idleTime * 3.4;
          this.rig.handLightningLeftGroup.rotation.z = this.idleTime * 2.1;
          for (let i = 0; i < this.handLightningLeftSlots.length; i++) {
            const slot = this.handLightningLeftSlots[i];
            (slot.mesh.material as THREE.MeshBasicMaterial).opacity = slot.isWhite ? 0.96 : 0.88;
            updateCircleLightningRibbon(slot, this.idleTime, wTier >= 15 ? 0.35 : 0.05);
          }
        }
      } else if (this.weaponMode === 'bow' && this.rig.handLightningLeftGroup.visible) {
        this.rig.handLightningLeftGroup.rotation.y = -this.idleTime * 2.1;
        this.rig.handLightningLeftGroup.rotation.z = this.idleTime * 1.4;
        for (let i = 0; i < this.handLightningLeftSlots.length; i++) {
          const slot = this.handLightningLeftSlots[i];
          (slot.mesh.material as THREE.MeshBasicMaterial).opacity = slot.isWhite ? 0.24 : 0.16;
          updateCircleLightningRibbon(slot, this.idleTime, wTier >= 15 ? 0.14 : 0.03);
        }
      } else if (this.weaponMode === 'orb' && this.rig.orbHandLightningRightGroup.visible) {
        this.rig.orbHandLightningRightGroup.rotation.y = this.idleTime * 3.8;
        this.rig.orbHandLightningRightGroup.rotation.z = this.idleTime * 2.3;
        for (let i = 0; i < this.orbHandLightningRightSlots.length; i++) {
          updateCircleLightningRibbon(this.orbHandLightningRightSlots[i], this.idleTime, wTier >= 15 ? 0.38 : 0.08);
        }
      }
    }
    if (!this.transformed && wTier >= 15) {
      if (this.weaponMode === 'sword') {
        if (this.rig.baseSwordLightningGroup.visible) {
          for (let i = 0; i < this.baseSwordLightningSlots.length; i++) {
            updateLightningRibbon(this.baseSwordLightningSlots[i], this.idleTime);
          }
        }
        if (this.rig.leftBaseSwordLightningGroup.visible) {
          for (let i = 0; i < this.leftBaseSwordLightningSlots.length; i++) {
            updateLightningRibbon(this.leftBaseSwordLightningSlots[i], this.idleTime);
          }
        }
        this.bladeAuraMat.uniforms.uTime.value = this.idleTime;
        this.bladeAuraMat.uniforms.uIntensity.value =
          0.85 + Math.sin(this.idleTime * 7.5) * 0.15 + (this.attackActive || this.skillActive ? 0.55 : 0);
      } else if (this.weaponMode === 'dagger') {
        if (this.rig.baseDaggerLightningGroup.visible) {
          for (let i = 0; i < this.baseDaggerLightningSlots.length; i++) {
            updateLightningRibbon(this.baseDaggerLightningSlots[i], this.idleTime);
          }
        }
        if (this.rig.leftBaseDaggerLightningGroup.visible) {
          for (let i = 0; i < this.leftBaseDaggerLightningSlots.length; i++) {
            updateLightningRibbon(this.leftBaseDaggerLightningSlots[i], this.idleTime);
          }
        }
      } else if (this.weaponMode === 'bow' && this.rig.baseBowLightningGroup.visible) {
        const bt = this.idleTime;
        const drawBoost = this.bowDrawAmount + (this.skillActive ? 0.4 : 0);
        for (let i = 0; i < this.baseBowLightningSlots.length; i++) {
          updateCircleLightningRibbon(this.baseBowLightningSlots[i], bt, drawBoost * 0.45);
        }
        this.baseBowRingMat.uniforms.uTime.value = bt;
        this.baseBowRingMat.uniforms.uIntensity.value =
          0.30 + Math.sin(bt * 2.6) * 0.04 + drawBoost * 0.14;

        // Drifting misty light-dust particles along the bow stave & limbs
        const mCount = this.bowMoteSeeds.length;
        for (let i = 0; i < mCount; i++) {
          const seed = this.bowMoteSeeds[i];
          const phase = (bt * (0.28 + (i % 4) * 0.07) + i / mCount) % 1;
          const u = phase * 2 - 1; // -1 (bottom tip) -> +1 (top tip)
          const y = u * 0.66;
          const spineZ = -0.24 * u * u;
          const swirlAng = bt * (1.2 + (i % 3) * 0.35) + seed;
          const driftRad = 0.035 + (i % 5) * 0.016 + Math.sin(bt * 2.1 + seed) * 0.012;
          this.bowMotePositions[i * 3] = Math.cos(swirlAng) * driftRad;
          this.bowMotePositions[i * 3 + 1] = y + Math.sin(bt * 1.8 + seed) * 0.03;
          this.bowMotePositions[i * 3 + 2] = spineZ + Math.sin(swirlAng) * driftRad;
        }
        (this.rig.bowUpgradeMotes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        const bowMoteMat = this.rig.bowUpgradeMotes.material as THREE.PointsMaterial;
        bowMoteMat.opacity = 0.48 + Math.sin(bt * 3.1) * 0.08 + drawBoost * 0.18;

        // Soft volumetric mist puffs gently enveloping the bow arc
        const mistCount = this.bowMistSeeds.length;
        for (let i = 0; i < mistCount; i++) {
          const seed = this.bowMistSeeds[i];
          const u = ((i / Math.max(1, mistCount - 1)) * 2 - 1) * 0.92;
          const y = u * 0.64 + Math.sin(bt * 1.15 + seed) * 0.045;
          const spineZ = -0.23 * u * u;
          const sway = 0.025 + Math.sin(bt * 1.45 + seed) * 0.018;
          this.bowMistPositions[i * 3] = Math.cos(bt * 0.9 + seed) * sway;
          this.bowMistPositions[i * 3 + 1] = y;
          this.bowMistPositions[i * 3 + 2] = spineZ + Math.sin(bt * 0.95 + seed) * sway;
        }
        (this.rig.bowUpgradeMist.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
        const bowMistMat = this.rig.bowUpgradeMist.material as THREE.PointsMaterial;
        bowMistMat.opacity = 0.14 + Math.sin(bt * 2.4) * 0.025 + drawBoost * 0.06;
      } else if (this.weaponMode === 'orb' && this.rig.baseOrbLightningGroup.visible) {
        const orbBoost = this.attackActive || this.skillActive ? 0.4 : 0.06;
        for (let i = 0; i < this.baseOrbLightningSlots.length; i++) {
          updateCircleLightningRibbon(this.baseOrbLightningSlots[i], this.idleTime, orbBoost);
        }
        this.baseOrbRingMat.uniforms.uTime.value = this.idleTime;
        this.baseOrbRingMat.uniforms.uIntensity.value =
          0.88 + Math.sin(this.idleTime * 7.5) * 0.15 + orbBoost * 0.4;
      }
    }

    // Shoulder Butterfly Companion (+6 small, +8 white flicker, +13 orange, +15 large white+orange aura)
    const bTier = this.armorButterflyTier;
    if (this.rig.butterflyRoot.visible && bTier >= 6) {
      const bt = this.idleTime;
      const bfScale = bTier >= 15 ? 1.22 : bTier >= 13 ? 0.98 : bTier >= 8 ? 0.92 : 0.72;
      this.rig.butterflyMotion.scale.setScalar(bfScale);
      // Gentle hover & wandering movement around the right shoulder
      this.rig.butterflyMotion.position.set(
        Math.sin(bt * 1.85) * 0.048,
        Math.sin(bt * 2.95) * 0.032 + 0.015,
        Math.cos(bt * 1.45) * 0.036,
      );
      this.rig.butterflyMotion.rotation.set(
        Math.sin(bt * 2.4) * 0.14,
        Math.sin(bt * 1.35) * 0.42,
        Math.cos(bt * 2.05) * 0.16,
      );
      const wingFlap = 0.22 + Math.sin(bt * 12.2) * 0.66;
      this.rig.butterflyLeftWing.rotation.y = wingFlap;
      this.rig.butterflyRightWing.rotation.y = -wingFlap;

      if (this.rig.butterflyWhiteAura.visible) {
        const wMat = this.rig.butterflyWhiteAura.material as THREE.ShaderMaterial;
        wMat.uniforms.uTime.value = bt;
        const flicker = 0.68 + 0.32 * Math.sin(bt * 14.0) * Math.cos(bt * 8.5);
        wMat.uniforms.uOpacity.value = (bTier === 15 ? 0.92 : 0.85) * flicker;
        this.rig.butterflyWhiteAura.scale.setScalar(bTier === 15 ? 1.18 : 0.95);
      }
      if (this.rig.butterflyOrangeAura.visible) {
        const oMat = this.rig.butterflyOrangeAura.material as THREE.ShaderMaterial;
        oMat.uniforms.uTime.value = bt + 1.3;
        const flicker = 0.72 + 0.28 * Math.sin(bt * 10.8 + 0.8);
        oMat.uniforms.uOpacity.value = (bTier === 15 ? 1.0 : 0.95) * flicker;
        this.rig.butterflyOrangeAura.scale.setScalar(bTier === 15 ? 1.42 : 1.08);
      }
      if (this.rig.butterflyMotes.visible) {
        const mMat = this.rig.butterflyMotes.material as THREE.PointsMaterial;
        mMat.color.setHex(bTier === 13 ? 0xfb923c : bTier === 15 ? 0xfda4af : 0xf43f5e);
        mMat.opacity = 0.75 + Math.sin(bt * 7.5) * 0.2;
        for (let i = 0; i < 6; i++) {
          const ang = bt * (2.2 + (i % 2) * 0.9) + i * 1.047;
          const r = 0.085 + (i % 3) * 0.022;
          this.butterflyMotePositions[i * 3] = Math.cos(ang) * r;
          this.butterflyMotePositions[i * 3 + 1] = Math.sin(bt * 3.1 + i) * 0.045;
          this.butterflyMotePositions[i * 3 + 2] = Math.sin(ang) * r;
        }
        (this.rig.butterflyMotes.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    }

    const auraVis = Math.max(this.transformBlend, transformAuraBoost * 0.72);
    this.rig.auraGroup.visible = !this.shadowVanished && auraVis > 0.015;
    if (this.rig.auraGroup.visible) {
      const isElfAura = this.characterClass === 'elf';
      const isMageAura = this.characterClass === 'mage';
      const isAssassinAura = this.characterClass === 'assassin';
      const outerShockHex = isAssassinAura ? 0x991b1b : isMageAura ? 0x7e22ce : isElfAura ? 0x4ade80 : 0xe2e8f0;
      const coreShockHex = isAssassinAura ? 0xf43f5e : isMageAura ? 0xd8b4fe : isElfAura ? 0xbbf7d0 : 0xffffff;
      const runeHex = isAssassinAura ? 0xdc2626 : isMageAura ? 0x9333ea : isElfAura ? 0x86efac : 0xffffff;
      const moteHex = isAssassinAura ? 0xf43f5e : isMageAura ? 0xc084fc : isElfAura ? 0xbbf7d0 : 0xf8fafc;

      const veilMat = this.rig.auraVeilMesh.material as THREE.ShaderMaterial;
      veilMat.uniforms.uTime.value = this.idleTime;
      if (isAssassinAura) {
        (veilMat.uniforms.uTint.value as THREE.Vector3).set(1.42, 0.14, 0.22);
      } else if (isMageAura) {
        (veilMat.uniforms.uTint.value as THREE.Vector3).set(0.68, 0.22, 1.48);
      } else if (isElfAura) {
        (veilMat.uniforms.uTint.value as THREE.Vector3).set(0.56, 1.50, 0.72);
      } else {
        (veilMat.uniforms.uTint.value as THREE.Vector3).set(1.12, 1.16, 1.26);
      }
      const steadyVeil = auraVis * 0.06 + transformBeamOpacity * 0.48;
      veilMat.uniforms.uOpacity.value = THREE.MathUtils.clamp(steadyVeil, 0, 0.70);
      veilMat.uniforms.uBoost.value = transformAuraBoost * 0.72;
      this.rig.auraVeilMesh.visible = steadyVeil > 0.015;
      this.rig.auraVeilMesh.position.y = 1.15 + hoverLift;
      const veilScale = 0.92 + Math.sin(this.idleTime * 2.8) * 0.04 + transformAuraBoost * 0.12;
      this.rig.auraVeilMesh.scale.set(veilScale, 1 + transformAuraBoost * 0.15, veilScale);

      const runeMat = this.rig.auraRuneMesh.material as THREE.MeshBasicMaterial;
      runeMat.color.setHex(runeHex);
      runeMat.opacity = THREE.MathUtils.clamp(auraVis * 0.48 + transformBeamOpacity * 0.35, 0, 0.82);
      this.rig.auraRuneMesh.rotation.y = this.idleTime * 0.85;
      const runeScale = 0.86 + transformAuraBoost * 0.28 + Math.sin(this.idleTime * 2.2) * 0.03;
      this.rig.auraRuneMesh.scale.setScalar(runeScale);

      const beamMat = this.rig.transformBeamMesh.material as THREE.ShaderMaterial;
      beamMat.uniforms.uTime.value = this.idleTime;
      beamMat.uniforms.uOpacity.value = transformBeamOpacity;
      this.rig.transformBeamMesh.visible = transformBeamOpacity > 0.005;

      const moteMat = this.rig.auraParticles.material as THREE.PointsMaterial;
      moteMat.color.setHex(moteHex);
      moteMat.opacity = THREE.MathUtils.clamp(auraVis * 0.50 + transformBeamOpacity * 0.25, 0, 0.78);
      const moteCount = this.auraParticlePhases.length;
      for (let i = 0; i < moteCount; i++) {
        const yCycle = (this.idleTime * this.auraParticleSpeeds[i] + i * 0.17) % 1;
        const ang = this.auraParticlePhases[i] + this.idleTime * (1.2 + (i % 3) * 0.35);
        const rad = this.auraParticleRadii[i] * (0.88 + yCycle * 0.25 + transformAuraBoost * 0.15);
        this.auraParticlePositions[i * 3] = Math.cos(ang) * rad;
        this.auraParticlePositions[i * 3 + 1] = 0.18 + hoverLift * 0.5 + yCycle * 2.35;
        this.auraParticlePositions[i * 3 + 2] = Math.sin(ang) * rad;
      }
      (this.rig.auraParticles.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      const showElectric = this.transformed || this.transformBlend > 0.03;
      this.rig.bodyElectricGroup.visible = showElectric;
      if (showElectric) {
        const shockBoost = transformAuraBoost * 0.6 + (this.attackActive || this.skillActive ? 0.16 : 0);
        for (let i = 0; i < this.bodyElectricSlots.length; i++) {
          const slot = this.bodyElectricSlots[i];
          const pairPhase = Math.floor(i / 2) * 2.1;
          const rawWave =
            Math.sin(this.idleTime * 7.8 + pairPhase * 1.9) *
            Math.sin(this.idleTime * 3.4 + pairPhase * 0.85);
          const sparkGate = rawWave > 0 ? Math.pow(rawWave, 1.65) : 0;
          const flashWindow = transformAuraBoost > 0.1 ? Math.max(sparkGate, transformAuraBoost * 0.65) : sparkGate;
          const visible = flashWindow > 0.08;
          slot.mesh.visible = visible;
          if (!visible) continue;
          slot.mat.color.setHex(slot.isCore ? coreShockHex : outerShockHex);
          const crackle = 0.55 + 0.45 * Math.abs(Math.sin(this.idleTime * 22.0 + slot.phaseOffset * 5.0));
          slot.mat.opacity = THREE.MathUtils.clamp(
            (slot.isCore ? 0.56 : 0.34) * auraVis * flashWindow * crackle,
            0,
            0.62,
          );
          updateBodyElectricRibbon(slot, this.idleTime, hoverLift, shockBoost);
        }
      }

      const showWolfRising = isAssassinAura && auraVis > 0.02;
      this.rig.wolfRisingShadowGroup.visible = showWolfRising;
      if (showWolfRising) {
        const wt = this.idleTime;
        const wolfIntensity = 1.0 + transformAuraBoost * 0.75 + (this.attackActive || this.skillActive ? 0.32 : 0);
        const cylOp = THREE.MathUtils.clamp(auraVis * 0.74 + transformBeamOpacity * 0.25, 0, 0.88);
        const plumeOp = THREE.MathUtils.clamp(auraVis * 0.86 + transformBeamOpacity * 0.20, 0, 0.94);

        this.wolfShadowCylMatOuter.uniforms.uTime.value = wt;
        this.wolfShadowCylMatOuter.uniforms.uOpacity.value = cylOp * 0.82;
        this.wolfShadowCylMatOuter.uniforms.uIntensity.value = wolfIntensity;

        this.wolfShadowCylMatInner.uniforms.uTime.value = wt * 1.18 + 1.1;
        this.wolfShadowCylMatInner.uniforms.uOpacity.value = cylOp;
        this.wolfShadowCylMatInner.uniforms.uIntensity.value = wolfIntensity * 1.12;

        this.wolfShadowPlumeMatA.uniforms.uTime.value = wt;
        this.wolfShadowPlumeMatA.uniforms.uOpacity.value = plumeOp;
        this.wolfShadowPlumeMatA.uniforms.uIntensity.value = wolfIntensity;

        this.wolfShadowPlumeMatB.uniforms.uTime.value = wt * 1.14 + 0.7;
        this.wolfShadowPlumeMatB.uniforms.uOpacity.value = plumeOp * 0.92;
        this.wolfShadowPlumeMatB.uniforms.uIntensity.value = wolfIntensity * 1.08;

        this.rig.wolfRisingShadowGroup.position.y = hoverLift * 0.45;
        const outerCyl = this.rig.wolfRisingShadowGroup.children[0];
        const innerCyl = this.rig.wolfRisingShadowGroup.children[1];
        if (outerCyl) outerCyl.rotation.y = wt * 0.42;
        if (innerCyl) innerCyl.rotation.y = -wt * 0.68;

        for (let i = 0; i < this.wolfRisingPlumes.length; i++) {
          const slot = this.wolfRisingPlumes[i];
          const life = (wt * slot.speed + slot.phase) % 1;
          const swirl = slot.angle + wt * 0.52 + life * 0.85;
          const rad = slot.radius * (0.94 + Math.sin(life * Math.PI) * 0.34);
          slot.mesh.position.set(
            Math.cos(swirl) * rad,
            0.05 + life * 2.30,
            Math.sin(swirl) * rad,
          );
          slot.mesh.rotation.y = -swirl + Math.PI * 0.5;
          slot.mesh.rotation.z = Math.sin(wt * 2.4 + slot.phase * 6.28) * 0.14;
          const lifeScale = Math.sin(life * Math.PI);
          const scaleFactor = 0.45 + lifeScale * 0.75;
          slot.mesh.scale.set(
            slot.baseScaleX * scaleFactor,
            slot.baseScaleY * (0.72 + lifeScale * 0.52),
            1,
          );
        }

        const emberMat = this.rig.wolfRisingEmbers.material as THREE.PointsMaterial;
        emberMat.opacity = THREE.MathUtils.clamp(auraVis * 0.68 + transformBeamOpacity * 0.14, 0, 0.78);
        const emberCount = this.wolfRisingEmberPhases.length;
        for (let i = 0; i < emberCount; i++) {
          const eCycle = (wt * this.wolfRisingEmberSpeeds[i] + i * 0.13) % 1;
          const eAng = this.wolfRisingEmberPhases[i] + wt * (1.35 + (i % 3) * 0.3) + eCycle * 1.1;
          const eRad = (0.36 + (i % 4) * 0.16) * (0.88 + Math.sin(eCycle * Math.PI) * 0.32);
          this.wolfRisingEmberPositions[i * 3] = Math.cos(eAng) * eRad;
          this.wolfRisingEmberPositions[i * 3 + 1] = 0.06 + eCycle * 2.44;
          this.wolfRisingEmberPositions[i * 3 + 2] = Math.sin(eAng) * eRad;
        }
        (this.rig.wolfRisingEmbers.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

        const darkMistMat = this.rig.wolfDarkMistParticles.material as THREE.PointsMaterial;
        darkMistMat.opacity = THREE.MathUtils.clamp(auraVis * 0.78 + transformBeamOpacity * 0.15, 0, 0.86);
        const mistCount = this.wolfDarkMistPhases.length;
        for (let i = 0; i < mistCount; i++) {
          const mCycle = (wt * this.wolfDarkMistSpeeds[i] + i * 0.19) % 1;
          const mAng = this.wolfDarkMistPhases[i] - wt * (0.95 + (i % 3) * 0.22) + mCycle * 0.85;
          const mRad = (0.28 + (i % 5) * 0.14) * (0.90 + Math.sin(mCycle * Math.PI) * 0.42);
          this.wolfDarkMistPositions[i * 3] = Math.cos(mAng) * mRad;
          this.wolfDarkMistPositions[i * 3 + 1] = 0.08 + mCycle * 2.25;
          this.wolfDarkMistPositions[i * 3 + 2] = Math.sin(mAng) * mRad;
        }
        (this.rig.wolfDarkMistParticles.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
    } else {
      this.rig.bodyElectricGroup.visible = false;
      this.rig.wolfRisingShadowGroup.visible = false;
    }
    if (this.selfNameSprite) {
      this.selfNameSprite.visible = !this.shadowVanished;
      const guildLift = this.selfGuildName ? 0.09 : 0;
      const baseHeadY = this.selfIsGm ? 2.42 : 2.24;
      this.selfNameSprite.position.y = baseHeadY + guildLift + hoverLift;
    }
  }

  public dispose(): void {
    this.unsubscribeGlbReady?.();
    this.unsubscribeGlbReady = null;
    this.glbVisuals?.dispose();
    this.glbVisuals = null;
    if (this.selfNameplateHandle) {
      this.selfNameplateHandle.dispose();
      this.selfNameplateHandle = null;
    }
    if (this.selfNameSprite) {
      this.selfNameSprite.removeFromParent();
      (this.selfNameSprite.material as THREE.SpriteMaterial).dispose();
      this.selfNameSprite = null;
    }
    this.disposables.forEach((d) => d.dispose());
  }
}
