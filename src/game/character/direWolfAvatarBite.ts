import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { getAssassinSkillDef, getAssassinVfxBudget } from '../assassinSkillConfig.js';
import type { QualityLevel } from '../settings';
import {
  getAssSkillRawGltfAsset,
  preloadOptionalAssSkillVfxModel,
} from './glbModels';

export interface DireWolfAvatarBiteSpawnOpts {
  visualOnly?: boolean;
  groundY?: number;
  slopePitch?: number;
  onCameraShake?: (amount: number) => void;
  onTriggerHitStop?: (durationSec: number) => void;
  onSpawnHighlightLight?: (pos: THREE.Vector3, colorHex: number, intensity: number, radius: number) => void;
  onSpawnShadowEmbers?: (pos: THREE.Vector3, count: number, colorHex: number) => void;
}

interface ActiveAvatarBite {
  root: THREE.Group;
  modelRoot: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  biteAction: THREE.AnimationAction | null;
  idleAction: THREE.AnimationAction | null;
  jawPivot: THREE.Object3D | null;
  upperJawObj: THREE.Object3D | null;
  auraRing: THREE.Mesh;
  auraRingMat: THREE.ShaderMaterial;
  clonedMats: THREE.MeshStandardMaterial[];
  hasClipAnim: boolean;
  isProceduralSplitRig: boolean;
  age: number;
  openCrouchSec: number;
  snapDurationSec: number;
  holdThrashSec: number;
  dissolveSec: number;
  totalDurationSec: number;
  jawOpenAngle: number;
  baseScale: number;
  basePos: THREE.Vector3;
  forwardXZ: THREE.Vector3;
  yaw: number;
  slopePitch: number;
  lungeDist: number;
  hitstopSec: number;
  cameraShake: number;
  visualOnly: boolean;
  snapTriggered: boolean;
  dissolveSpawned: boolean;
  fadedOutToIdle: boolean;
  onCameraShake?: (amount: number) => void;
  onTriggerHitStop?: (durationSec: number) => void;
  onSpawnHighlightLight?: (pos: THREE.Vector3, colorHex: number, intensity: number, radius: number) => void;
  onSpawnShadowEmbers?: (pos: THREE.Vector3, count: number, colorHex: number) => void;
}

const BITE_CLIP_REGEX = /bite|jaw|attack|chomp/i;
const IDLE_CLIP_REGEX = /idle|stand|breath/i;
const JAW_NODE_REGEX = /jaw|mouth|lower/i;
const HEAD_NODE_REGEX = /head|snout|upper/i;
const _tmpForward = new THREE.Vector3();
const _tmpBurstPos = new THREE.Vector3();

function createSoftBiteAuraShader(colorHex = 0xdc2626): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.52 },
      uColor: { value: new THREE.Color(colorHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.008) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        float ang = atan(p.y, p.x);
        float wisp = 0.72 + 0.28 * sin(ang * 5.0 - uTime * 4.2 + r * 6.0);
        float _dG = (r - 0.52) / 0.26;
        float radialGlow = exp(-_dG * _dG) * (1.0 - smoothstep(0.72, 1.0, r)) * smoothstep(0.0, 0.28, r);
        float haze = pow(max(1e-4, 1.0 - r), 2.2) * 0.42;
        float a = clamp((radialGlow * 0.85 * wisp + haze) * uOpacity, 0.0, 0.72);
        if (a < 0.008) discard;
        gl_FragColor = vec4(uColor * (0.95 + 0.25 * wisp), a);
      }
    `,
  });
}

/**
 * DireWolfAvatarBite
 * Giant Dire Wolf Avatar Bite System for Assassin Lv.40, Lv.50 & Wolf Shadow bursts:
 * - Loads & caches skillass-v2.glb ONCE via glbModels cache and clones safely using SkeletonUtils.clone().
 * - Checks AnimationClips first (bite/jaw/attack/chomp -> AnimationMixer + clampWhenFinished -> idle/fadeout).
 * - When no AnimationClip is present, mounts a Procedural Jaw Rig using bone/mesh name search OR
 *   pre-split upper/lower jaw halves and animates 3 distinct phases:
 *     (a) 0.18s open jaw wide + crouch pullback
 *     (b) lunge forward to target + snap chomp + camera shake + 45-70ms hitstop
 *     (c) 0.35s clamped thrash + shadow particle dissolve & cleanup.
 * - Orients cleanly via XZ lookAt + clamped terrain slope pitch without gimbal flipping.
 */
export class DireWolfAvatarBite {
  private readonly scene: THREE.Scene;
  private quality: QualityLevel = 'high';
  private readonly active: ActiveAvatarBite[] = [];
  private readonly fallbackUpperGeo: THREE.BufferGeometry;
  private readonly fallbackLowerGeo: THREE.BufferGeometry;
  private readonly auraRingGeo: THREE.PlaneGeometry;
  private preloadRequested = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.fallbackUpperGeo = new THREE.ConeGeometry(0.46, 0.96, 6);
    this.fallbackUpperGeo.rotateX(Math.PI * 0.5);
    this.fallbackLowerGeo = new THREE.ConeGeometry(0.38, 0.82, 5);
    this.fallbackLowerGeo.rotateX(Math.PI * 0.5);
    this.auraRingGeo = new THREE.PlaneGeometry(2.15, 2.15);
    this.auraRingGeo.rotateX(-Math.PI * 0.5);
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private cloneMaterialsForInstance(
    rootObj: THREE.Object3D,
    srcTemplateMat: THREE.MeshStandardMaterial | null,
  ): THREE.MeshStandardMaterial[] {
    const mats: THREE.MeshStandardMaterial[] = [];
    rootObj.traverse((node) => {
      if (!(node as THREE.Mesh).isMesh) return;
      const mesh = node as THREE.Mesh;
      const base = srcTemplateMat
        ? srcTemplateMat.clone()
        : ((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.MeshStandardMaterial)?.clone();
      if (!base) return;
      if (srcTemplateMat) {
        base.onBeforeCompile = srcTemplateMat.onBeforeCompile;
        base.customProgramCacheKey = srcTemplateMat.customProgramCacheKey;
      }
      base.color.setHex(0xf1f5f9);
      base.emissive.setHex(0x6b0d1d);
      base.emissiveIntensity = 0.42;
      base.transparent = true;
      base.opacity = 0.98;
      base.blending = THREE.NormalBlending;
      base.depthWrite = true;
      base.side = THREE.DoubleSide;
      mesh.material = base;
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.frustumCulled = false;
      mats.push(base);
    });
    return mats;
  }

  public spawnIfEnabled(
    skillId: string,
    beat: string,
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    opts?: DireWolfAvatarBiteSpawnOpts,
  ): boolean {
    if (!this.scene || !origin || !targetPos) return false;
    const skillDef = getAssassinSkillDef(skillId);
    const biteCfg = skillDef?.avatarBite;
    if (!biteCfg?.enabled) return false;
    if (biteCfg.triggerBeat && biteCfg.triggerBeat !== beat) return false;

    const maxActive = this.quality === 'low' ? 1 : 2;
    if (this.active.length >= maxActive) {
      const oldest = this.active.shift();
      if (oldest) this.cleanupInstance(oldest);
    }

    const rawAsset = getAssSkillRawGltfAsset();
    if (!rawAsset && !this.preloadRequested) {
      this.preloadRequested = true;
      void preloadOptionalAssSkillVfxModel();
    }

    // Orient purely via XZ lookAt toward target + clamped slope pitch
    _tmpForward.set(targetPos.x - origin.x, 0, targetPos.z - origin.z);
    if (_tmpForward.lengthSq() < 0.001) _tmpForward.set(0, 0, 1);
    _tmpForward.normalize();
    const yaw = Math.atan2(_tmpForward.x, _tmpForward.z);
    const slopePitch = THREE.MathUtils.clamp(opts?.slopePitch ?? 0, -0.26, 0.26);

    const budget = getAssassinVfxBudget(this.quality);
    const qualityScale = this.quality === 'low' ? 0.85 : this.quality === 'medium' ? 0.94 : 1.0;
    const baseScale = (biteCfg.scale ?? 2.45) * qualityScale;
    const lungeDist = biteCfg.lungeDist ?? 1.4;
    const groundY = opts?.groundY ?? targetPos.y;
    const basePos = new THREE.Vector3(
      targetPos.x - _tmpForward.x * Math.max(0.45, lungeDist * 0.42),
      Math.max(groundY + (biteCfg.yOffset ?? 1.28), targetPos.y + 0.55),
      targetPos.z - _tmpForward.z * Math.max(0.45, lungeDist * 0.42),
    );

    const root = new THREE.Group();
    root.name = `DireWolfAvatarBite_${skillId}`;
    root.position.copy(basePos);
    root.rotation.set(slopePitch, yaw, 0, 'YXZ');
    root.scale.setScalar(baseScale);

    const auraRingMat = createSoftBiteAuraShader(0xc81e4b);
    const auraRing = new THREE.Mesh(this.auraRingGeo, auraRingMat);
    auraRing.position.set(0, -0.38, 0.15);
    auraRing.frustumCulled = false;
    root.add(auraRing);

    const modelRoot = new THREE.Group();
    root.add(modelRoot);

    let clonedMats: THREE.MeshStandardMaterial[] = [];
    let mixer: THREE.AnimationMixer | null = null;
    let biteAction: THREE.AnimationAction | null = null;
    let idleAction: THREE.AnimationAction | null = null;
    let jawPivot: THREE.Object3D | null = null;
    let upperJawObj: THREE.Object3D | null = null;
    let hasClipAnim = false;
    let isProceduralSplitRig = false;

    if (rawAsset) {
      // Check AnimationClips first (preferring bite/jaw/attack/chomp clips)
      const biteClip =
        rawAsset.animations.find((clip) => BITE_CLIP_REGEX.test(clip.name)) ??
        rawAsset.animations[0] ??
        null;

      if (biteClip) {
        const clonedScene = SkeletonUtils.clone(rawAsset.scene);
        clonedMats = this.cloneMaterialsForInstance(clonedScene, rawAsset.material);
        modelRoot.add(clonedScene);
        mixer = new THREE.AnimationMixer(clonedScene);
        biteAction = mixer.clipAction(biteClip);
        biteAction.setLoop(THREE.LoopOnce, 1);
        biteAction.clampWhenFinished = true;
        biteAction.reset().play();

        const idleClip = rawAsset.animations.find(
          (clip) => clip !== biteClip && IDLE_CLIP_REGEX.test(clip.name),
        );
        if (idleClip) {
          idleAction = mixer.clipAction(idleClip);
          idleAction.setLoop(THREE.LoopRepeat, Infinity);
        }
        hasClipAnim = true;
      } else {
        // No clips: search bone/mesh names for jaw/mouth/lower first
        const clonedScene = SkeletonUtils.clone(rawAsset.scene);
        let foundJawNode: THREE.Object3D | null = null;
        let foundHeadNode: THREE.Object3D | null = null;
        clonedScene.traverse((node) => {
          if (!foundJawNode && JAW_NODE_REGEX.test(node.name)) {
            foundJawNode = node;
          } else if (!foundHeadNode && HEAD_NODE_REGEX.test(node.name)) {
            foundHeadNode = node;
          }
        });

        if (foundJawNode) {
          clonedMats = this.cloneMaterialsForInstance(clonedScene, rawAsset.material);
          modelRoot.add(clonedScene);
          jawPivot = foundJawNode;
          upperJawObj = foundHeadNode ?? modelRoot;
        } else if (rawAsset.upperJawGeo && rawAsset.lowerJawGeo && rawAsset.material) {
          // Single-mesh wolf head: mount cached pre-split upper/lower jaw BufferGeometries
          const upperMat = rawAsset.material.clone();
          upperMat.onBeforeCompile = rawAsset.material.onBeforeCompile;
          upperMat.customProgramCacheKey = rawAsset.material.customProgramCacheKey;
          upperMat.emissive.setHex(0x6b0d1d);
          upperMat.emissiveIntensity = 0.42;
          upperMat.depthWrite = true;

          const lowerMat = upperMat.clone();
          lowerMat.onBeforeCompile = rawAsset.material.onBeforeCompile;
          lowerMat.customProgramCacheKey = rawAsset.material.customProgramCacheKey;
          clonedMats.push(upperMat, lowerMat);

          const upperMesh = new THREE.Mesh(rawAsset.upperJawGeo, upperMat);
          upperMesh.frustumCulled = false;
          const lowerPivot = new THREE.Group();
          lowerPivot.position.copy(rawAsset.jawPivotOffset);
          const lowerMesh = new THREE.Mesh(rawAsset.lowerJawGeo, lowerMat);
          lowerMesh.frustumCulled = false;
          lowerPivot.add(lowerMesh);

          modelRoot.add(upperMesh, lowerPivot);
          upperJawObj = upperMesh;
          jawPivot = lowerPivot;
          isProceduralSplitRig = true;
        } else {
          clonedMats = this.cloneMaterialsForInstance(clonedScene, rawAsset.material);
          modelRoot.add(clonedScene);
          upperJawObj = clonedScene;
        }
      }
    } else {
      // Lightweight fallback procedural wolf jaw if skillass-v2.glb is still downloading
      const fallbackMat = new THREE.MeshStandardMaterial({
        color: 0x110c10,
        emissive: 0x991b1b,
        emissiveIntensity: 0.72,
        roughness: 0.38,
        metalness: 0.3,
        transparent: true,
        opacity: 0.92,
      });
      clonedMats.push(fallbackMat);
      const upperMesh = new THREE.Mesh(this.fallbackUpperGeo, fallbackMat);
      upperMesh.position.y = 0.14;
      const lowerPivot = new THREE.Group();
      lowerPivot.position.set(0, -0.06, -0.06);
      const lowerMesh = new THREE.Mesh(this.fallbackLowerGeo, fallbackMat);
      lowerMesh.position.set(0, -0.06, 0.24);
      lowerPivot.add(lowerMesh);
      modelRoot.add(upperMesh, lowerPivot);
      upperJawObj = upperMesh;
      jawPivot = lowerPivot;
      isProceduralSplitRig = true;
    }

    const openCrouchSec = biteCfg.openCrouchSec ?? 0.18;
    const snapDurationSec = biteCfg.snapDurationSec ?? 0.14;
    const holdThrashSec = biteCfg.holdThrashSec ?? 0.35;
    const dissolveSec = 0.22;
    const totalDurationSec = openCrouchSec + snapDurationSec + holdThrashSec + dissolveSec;
    const hitstopSec = THREE.MathUtils.clamp((biteCfg.hitstopMs ?? 56) / 1000, 0.045, 0.07);

    if (budget.allowPointLights && opts?.onSpawnHighlightLight) {
      opts.onSpawnHighlightLight(basePos, 0xdc2626, 7.6, 17);
    }

    this.scene.add(root);
    this.active.push({
      root,
      modelRoot,
      mixer,
      biteAction,
      idleAction,
      jawPivot,
      upperJawObj,
      auraRing,
      auraRingMat,
      clonedMats,
      hasClipAnim,
      isProceduralSplitRig,
      age: 0,
      openCrouchSec,
      snapDurationSec,
      holdThrashSec,
      dissolveSec,
      totalDurationSec,
      jawOpenAngle: biteCfg.jawOpenAngle ?? 0.78,
      baseScale,
      basePos,
      forwardXZ: _tmpForward.clone(),
      yaw,
      slopePitch,
      lungeDist,
      hitstopSec,
      cameraShake: biteCfg.cameraShake ?? 0.26,
      visualOnly: Boolean(opts?.visualOnly),
      snapTriggered: false,
      dissolveSpawned: false,
      fadedOutToIdle: false,
      onCameraShake: opts?.onCameraShake,
      onTriggerHitStop: opts?.onTriggerHitStop,
      onSpawnHighlightLight: opts?.onSpawnHighlightLight,
      onSpawnShadowEmbers: opts?.onSpawnShadowEmbers,
    });
    return true;
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    const budget = getAssassinVfxBudget(this.quality);

    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i];
      fx.age += safeDt;

      if (fx.age >= fx.totalDurationSec) {
        this.active.splice(i, 1);
        this.cleanupInstance(fx);
        continue;
      }

      if (fx.mixer) {
        fx.mixer.update(safeDt);
      }

      const tOpenEnd = fx.openCrouchSec;
      const tSnapEnd = tOpenEnd + fx.snapDurationSec;
      const tHoldEnd = tSnapEnd + fx.holdThrashSec;

      let alpha = 0.98;
      let lungeOffset = 0;
      let yBob = 0;
      let scaleMod = 1.0;
      let jawAngle = 0;
      let headPitch = 0;
      let thrashRoll = 0;
      let thrashYaw = 0;

      if (fx.age < tOpenEnd) {
        // Phase (a): 0.18s wide jaw open + crouch pullback
        const p = fx.age / fx.openCrouchSec;
        const ease = 1 - Math.pow(1 - p, 2.2);
        alpha = THREE.MathUtils.lerp(0.25, 0.98, Math.min(1, p * 2.1));
        lungeOffset = -0.35 * ease;
        yBob = -0.22 * ease;
        scaleMod = THREE.MathUtils.lerp(0.76, 1.04, ease);
        jawAngle = fx.jawOpenAngle * ease;
        headPitch = -0.18 * ease;
      } else if (fx.age < tSnapEnd) {
        // Phase (b): aggressive lunge forward + snap chomp + hitstop + shake
        const p = (fx.age - tOpenEnd) / fx.snapDurationSec;
        const snapEase = Math.pow(p, 0.65);
        lungeOffset = THREE.MathUtils.lerp(-0.35, fx.lungeDist, snapEase);
        yBob = THREE.MathUtils.lerp(-0.22, 0.04, snapEase);
        scaleMod = THREE.MathUtils.lerp(1.04, 1.16, snapEase);
        jawAngle = THREE.MathUtils.lerp(fx.jawOpenAngle, -0.05, Math.min(1, p * 1.15));
        headPitch = THREE.MathUtils.lerp(-0.18, 0.14, snapEase);

        if (!fx.snapTriggered && p >= 0.72) {
          fx.snapTriggered = true;
          if (!fx.visualOnly) {
            fx.onCameraShake?.(fx.cameraShake);
            fx.onTriggerHitStop?.(fx.hitstopSec);
          }
          _tmpBurstPos
            .copy(fx.basePos)
            .addScaledVector(fx.forwardXZ, fx.lungeDist * 0.75);
          fx.onSpawnShadowEmbers?.(
            _tmpBurstPos,
            Math.max(8, Math.round(28 * budget.biteParticleMult)),
            0xdc2626,
          );
          fx.onSpawnShadowEmbers?.(
            _tmpBurstPos,
            Math.max(4, Math.round(14 * budget.biteParticleMult)),
            0x09090b,
          );
          if (budget.allowPointLights) {
            fx.onSpawnHighlightLight?.(_tmpBurstPos, 0xe11d48, 6.4, 18);
          }
        }
      } else if (fx.age < tHoldEnd) {
        // Phase (c): 0.35s clamped thrash lock
        const p = (fx.age - tSnapEnd) / fx.holdThrashSec;
        if (fx.hasClipAnim && fx.idleAction && !fx.fadedOutToIdle) {
          fx.fadedOutToIdle = true;
          fx.idleAction.reset().play();
          fx.biteAction?.crossFadeTo(fx.idleAction, 0.18, true);
        }
        lungeOffset = fx.lungeDist + Math.sin(p * Math.PI * 5) * 0.08;
        yBob = 0.04 + Math.sin(p * Math.PI * 6) * 0.05;
        scaleMod = 1.16 - p * 0.04;
        jawAngle = -0.04;
        headPitch = 0.12 + Math.sin(p * Math.PI * 5) * 0.06;
        thrashRoll = Math.sin(p * Math.PI * 6) * 0.14;
        thrashYaw = Math.cos(p * Math.PI * 4) * 0.10;
      } else {
        // Dissolve fadeout & shadow burst
        const p = (fx.age - tHoldEnd) / fx.dissolveSec;
        alpha = Math.pow(Math.max(0, 1 - p), 1.45) * 0.96;
        lungeOffset = fx.lungeDist + p * 0.32;
        yBob = 0.06 + p * 0.45;
        scaleMod = 1.12 * (1 + p * 0.18);
        jawAngle = 0;

        if (!fx.dissolveSpawned) {
          fx.dissolveSpawned = true;
          fx.onSpawnShadowEmbers?.(
            fx.root.position,
            Math.max(6, Math.round(20 * budget.biteParticleMult)),
            0x18181b,
          );
          fx.onSpawnShadowEmbers?.(
            fx.root.position,
            Math.max(4, Math.round(12 * budget.biteParticleMult)),
            0xf43f5e,
          );
        }
      }

      fx.root.position
        .copy(fx.basePos)
        .addScaledVector(fx.forwardXZ, lungeOffset);
      fx.root.position.y += yBob;
      fx.root.rotation.set(fx.slopePitch + headPitch, fx.yaw + thrashYaw, thrashRoll, 'YXZ');
      fx.root.scale.setScalar(fx.baseScale * scaleMod);

      if (!fx.hasClipAnim && fx.jawPivot) {
        fx.jawPivot.rotation.x = jawAngle;
        if (fx.upperJawObj && fx.isProceduralSplitRig && fx.upperJawObj !== fx.modelRoot) {
          fx.upperJawObj.rotation.x = -jawAngle * 0.28;
        }
      }

      fx.auraRing.rotation.y += safeDt * 2.6;
      fx.auraRingMat.uniforms.uTime.value = fx.age;
      fx.auraRingMat.uniforms.uOpacity.value = alpha * 0.48;
      for (let m = 0; m < fx.clonedMats.length; m++) {
        const mat = fx.clonedMats[m];
        mat.opacity = alpha;
        mat.depthWrite = alpha > 0.35;
      }
    }
  }

  private cleanupInstance(fx: ActiveAvatarBite): void {
    this.scene.remove(fx.root);
    if (fx.mixer) {
      fx.mixer.stopAllAction();
      fx.mixer.uncacheRoot(fx.modelRoot);
    }
    fx.auraRingMat.dispose();
    for (let i = 0; i < fx.clonedMats.length; i++) {
      fx.clonedMats[i].dispose();
    }
    fx.clonedMats.length = 0;
  }

  public dispose(): void {
    for (let i = 0; i < this.active.length; i++) {
      this.cleanupInstance(this.active[i]);
    }
    this.active.length = 0;
    this.fallbackUpperGeo.dispose();
    this.fallbackLowerGeo.dispose();
    this.auraRingGeo.dispose();
  }
}
