import * as THREE from 'three';
import {
  type AssassinCloneMode,
  getAssassinSkillDef,
  getAssassinVfxBudget,
} from '../assassinSkillConfig.js';
import type { QualityLevel } from '../settings';
import {
  type AssAuraShadowSkillGroupHandle,
  createAssAuraShadowSkillGroup,
  hasAssAuraShadowVfxParts,
  preloadOptionalAssAuraModel,
} from './glbModels';

export interface ShadowCloneCallbacks {
  onSpawnShadowParticles?: (pos: THREE.Vector3, count: number, colorHex: number) => void;
  onCloneStrikeArc?: (pos: THREE.Vector3, yaw: number, rollSign: number) => void;
}

interface ShadowCloneSlot {
  root: THREE.Group;
  bodyPivot: THREE.Group;
  assAuraHandle: AssAuraShadowSkillGroupHandle | null;
  proceduralPivot: THREE.Group;
  leftArmPivot: THREE.Group;
  rightArmPivot: THREE.Group;
  auraRing: THREE.Mesh;
  shadowPlumeMesh: THREE.Mesh;
  bodyMat: THREE.MeshStandardMaterial;
  crimsonRimMat: THREE.MeshStandardMaterial;
  daggerMat: THREE.MeshBasicMaterial;
  ringMat: THREE.ShaderMaterial;
  plumeMat: THREE.ShaderMaterial;
}

interface ActiveShadowClone extends ShadowCloneSlot {
  mode: AssassinCloneMode;
  age: number;
  maxAge: number;
  delaySec: number;
  started: boolean;
  dissolved: boolean;
  strikeFired: boolean;
  isBlinkAfterimage: boolean;
  rimHex: number;
  auraEdgeHex: number;
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  yaw: number;
  rollSign: number;
  baseScale: number;
}

const MAX_POOL_CLONES = 10;
const _dirXZ = new THREE.Vector3();
const _rightXZ = new THREE.Vector3();
const _tmpPos = new THREE.Vector3();

function createCloneAbyssRingShader(edgeHex = 0x991b1b): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.85 },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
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
      uniform vec3 uEdgeColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.01) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float ang = atan(p.y, p.x);
        float wisp = sin(ang * 4.0 - uTime * 4.8 + r * 6.5) * 0.5 + 0.5;
        float coreMask = pow(max(1e-4, 1.0 - r), 1.9);
        float _dM = (r - 0.62) / 0.24;
        float rimMask = exp(-_dM * _dM) * (1.0 - smoothstep(0.72, 1.0, r));
        vec3 col = mix(vec3(0.014, 0.009, 0.022), uEdgeColor * 1.02, rimMask * (0.45 + 0.42 * wisp));
        float alpha = clamp((coreMask * 0.46 + rimMask * 0.34 * wisp) * uOpacity, 0.0, 0.76);
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createCloneShadowPlumeShader(edgeHex = 0x7f1d1d): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.72 },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalView = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.01) discard;
        float vFade = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.14, 1.0, vUv.y));
        float flowA = sin(vUv.x * 12.5663 - uTime * 4.2 + vUv.y * 6.0);
        float flowB = cos(vUv.x * 18.8495 + uTime * 3.1 - vUv.y * 8.2);
        float flow = smoothstep(-0.35, 0.90, flowA * 0.56 + flowB * 0.44);
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = pow(clamp(abs(dot(nv, vd)), 1e-4, 1.0), 1.35);
        vec3 col = mix(vec3(0.014, 0.009, 0.022), uEdgeColor * 0.9, pow(max(flow, 1e-4), 1.9) * 0.42);
        float alpha = clamp(vFade * flow * ndv * uOpacity * 0.58, 0.0, 0.72);
        if (alpha < 0.015) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * ShadowCloneManager
 * Pooled Dark-Shadow Assassin Clones rendered with cached `assaura-v1.glb` + volumetric dark shadow aura shell,
 * supporting dash_swap, repeat_strike, surround, hybrid, and Shadow-Blink vanish afterimages.
 */
export class ShadowCloneManager {
  private readonly scene: THREE.Scene;
  private quality: QualityLevel = 'high';
  private readonly pool: ShadowCloneSlot[] = [];
  private readonly active: ActiveShadowClone[] = [];
  private preloadingTriggered = false;
  private simTime = 0;

  // Shared geometries built once in constructor (zero runtime allocations)
  private readonly torsoGeo: THREE.CylinderGeometry;
  private readonly shoulderGeo: THREE.BoxGeometry;
  private readonly cloakGeo: THREE.ConeGeometry;
  private readonly headGeo: THREE.SphereGeometry;
  private readonly armGeo: THREE.CylinderGeometry;
  private readonly legGeo: THREE.CylinderGeometry;
  private readonly daggerBladeGeo: THREE.ConeGeometry;
  private readonly eyeSlitGeo: THREE.BoxGeometry;
  private readonly ringGeo: THREE.PlaneGeometry;
  private readonly plumeGeo: THREE.CylinderGeometry;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    this.torsoGeo = new THREE.CylinderGeometry(0.17, 0.14, 0.56, 8);
    this.shoulderGeo = new THREE.BoxGeometry(0.44, 0.12, 0.22);
    this.cloakGeo = new THREE.ConeGeometry(0.32, 0.72, 7, 1, true);
    this.headGeo = new THREE.SphereGeometry(0.155, 10, 8);
    this.armGeo = new THREE.CylinderGeometry(0.052, 0.042, 0.44, 6);
    this.legGeo = new THREE.CylinderGeometry(0.068, 0.048, 0.56, 6);
    this.daggerBladeGeo = new THREE.ConeGeometry(0.032, 0.46, 4);
    this.daggerBladeGeo.rotateX(Math.PI * 0.5);
    this.eyeSlitGeo = new THREE.BoxGeometry(0.15, 0.028, 0.04);
    this.ringGeo = new THREE.PlaneGeometry(1.38, 1.38);
    this.ringGeo.rotateX(-Math.PI * 0.5);
    this.plumeGeo = new THREE.CylinderGeometry(0.34, 0.56, 1.48, 16, 2, true);
    this.plumeGeo.translate(0, 0.74, 0);
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private createBodyMaterial(): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      color: 0x050408,
      emissive: 0x24040a,
      emissiveIntensity: 0.45,
      roughness: 0.44,
      metalness: 0.30,
      transparent: true,
      opacity: 0.88,
      blending: THREE.NormalBlending,
      depthWrite: true,
      side: THREE.FrontSide,
    });
    mat.customProgramCacheKey = () => 'ass_shadow_clone_fresnel_v2';
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 _scN = dot(normal, normal) > 1e-6 ? normalize(normal) : vec3(0.0, 0.0, 1.0);
        vec3 _scV = dot(vViewPosition, vViewPosition) > 1e-6 ? normalize(vViewPosition) : vec3(0.0, 0.0, 1.0);
        float _scRim = pow(1.0 - clamp(abs(dot(_scN, _scV)), 0.0, 1.0), 2.25);
        outgoingLight += vec3(0.82, 0.09, 0.20) * _scRim;
        #include <dithering_fragment>
        `,
      );
    };
    return mat;
  }

  private attachAssAuraIfReady(
    slot: ShadowCloneSlot,
    rimHex: number,
    auraEdgeHex: number,
    opacity: number,
  ): boolean {
    if (slot.assAuraHandle) {
      slot.assAuraHandle.group.visible = true;
      slot.assAuraHandle.update(this.simTime, opacity, rimHex, auraEdgeHex);
      slot.proceduralPivot.visible = false;
      return true;
    }

    if (!hasAssAuraShadowVfxParts()) {
      if (!this.preloadingTriggered) {
        this.preloadingTriggered = true;
        void preloadOptionalAssAuraModel();
      }
      slot.proceduralPivot.visible = true;
      return false;
    }

    const handle = createAssAuraShadowSkillGroup({
      rimHex,
      auraEdgeHex,
      auraCoreHex: 0x040207,
      emissiveHex: 0x22040a,
      opacity,
      centeredOrigin: false,
    });
    if (!handle) {
      slot.proceduralPivot.visible = true;
      return false;
    }

    slot.assAuraHandle = handle;
    slot.bodyPivot.add(handle.group);
    slot.proceduralPivot.visible = false;
    return true;
  }

  private acquireSlot(rimHex = 0x991b1b, auraEdgeHex = 0x7f1d1d): ShadowCloneSlot {
    const recycled = this.pool.pop();
    if (recycled) {
      this.attachAssAuraIfReady(recycled, rimHex, auraEdgeHex, 0.90);
      recycled.bodyMat.opacity = 0.88;
      recycled.crimsonRimMat.opacity = 0.90;
      recycled.daggerMat.opacity = 0.92;
      (recycled.ringMat.uniforms.uEdgeColor.value as THREE.Color).setHex(auraEdgeHex);
      recycled.ringMat.uniforms.uOpacity.value = 0.86;
      (recycled.plumeMat.uniforms.uEdgeColor.value as THREE.Color).setHex(auraEdgeHex);
      recycled.plumeMat.uniforms.uOpacity.value = 0.68;
      recycled.shadowPlumeMesh.visible = this.quality !== 'low';
      recycled.bodyPivot.position.set(0, 0, 0);
      recycled.bodyPivot.rotation.set(0, 0, 0);
      recycled.bodyPivot.scale.setScalar(1);
      recycled.leftArmPivot.rotation.set(-0.35, 0, 0.22);
      recycled.rightArmPivot.rotation.set(-0.45, 0, -0.22);
      recycled.root.scale.setScalar(1);
      return recycled;
    }

    const root = new THREE.Group();
    root.name = 'AssassinShadowClone';

    const bodyPivot = new THREE.Group();
    root.add(bodyPivot);

    const proceduralPivot = new THREE.Group();
    bodyPivot.add(proceduralPivot);

    const bodyMat = this.createBodyMaterial();
    const crimsonRimMat = new THREE.MeshStandardMaterial({
      color: 0x3b0712,
      emissive: 0x991b1b,
      emissiveIntensity: 0.65,
      roughness: 0.36,
      metalness: 0.3,
      transparent: true,
      opacity: 0.90,
      blending: THREE.NormalBlending,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    const daggerMat = new THREE.MeshBasicMaterial({
      color: 0xf43f5e,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    const ringMat = createCloneAbyssRingShader(auraEdgeHex);
    const plumeMat = createCloneShadowPlumeShader(auraEdgeHex);

    const torso = new THREE.Mesh(this.torsoGeo, bodyMat);
    torso.position.y = 0.92;
    const shoulders = new THREE.Mesh(this.shoulderGeo, crimsonRimMat);
    shoulders.position.y = 1.17;
    const cloak = new THREE.Mesh(this.cloakGeo, bodyMat);
    cloak.position.set(0, 0.78, -0.08);
    cloak.rotation.x = 0.14;
    const head = new THREE.Mesh(this.headGeo, bodyMat);
    head.position.set(0, 1.38, 0.03);
    const eyes = new THREE.Mesh(this.eyeSlitGeo, daggerMat);
    eyes.position.set(0, 1.38, 0.16);
    const legL = new THREE.Mesh(this.legGeo, bodyMat);
    legL.position.set(-0.11, 0.34, 0.08);
    legL.rotation.x = -0.28;
    const legR = new THREE.Mesh(this.legGeo, bodyMat);
    legR.position.set(0.11, 0.34, -0.10);
    legR.rotation.x = 0.32;

    const leftArmPivot = new THREE.Group();
    leftArmPivot.position.set(-0.24, 1.14, 0);
    const armL = new THREE.Mesh(this.armGeo, bodyMat);
    armL.position.y = -0.18;
    const daggerL = new THREE.Mesh(this.daggerBladeGeo, daggerMat);
    daggerL.position.set(0, -0.38, 0.24);
    leftArmPivot.add(armL, daggerL);
    leftArmPivot.rotation.set(-0.35, 0, 0.22);

    const rightArmPivot = new THREE.Group();
    rightArmPivot.position.set(0.24, 1.14, 0);
    const armR = new THREE.Mesh(this.armGeo, bodyMat);
    armR.position.y = -0.18;
    const daggerR = new THREE.Mesh(this.daggerBladeGeo, daggerMat);
    daggerR.position.set(0, -0.38, 0.24);
    rightArmPivot.add(armR, daggerR);
    rightArmPivot.rotation.set(-0.45, 0, -0.22);

    proceduralPivot.add(torso, shoulders, cloak, head, eyes, legL, legR, leftArmPivot, rightArmPivot);

    const auraRing = new THREE.Mesh(this.ringGeo, ringMat);
    auraRing.position.y = 0.04;
    auraRing.frustumCulled = false;
    auraRing.renderOrder = 2;
    root.add(auraRing);

    const shadowPlumeMesh = new THREE.Mesh(this.plumeGeo, plumeMat);
    shadowPlumeMesh.position.y = 0.02;
    shadowPlumeMesh.visible = this.quality !== 'low';
    shadowPlumeMesh.frustumCulled = false;
    shadowPlumeMesh.renderOrder = 2;
    root.add(shadowPlumeMesh);

    const slot: ShadowCloneSlot = {
      root,
      bodyPivot,
      assAuraHandle: null,
      proceduralPivot,
      leftArmPivot,
      rightArmPivot,
      auraRing,
      shadowPlumeMesh,
      bodyMat,
      crimsonRimMat,
      daggerMat,
      ringMat,
      plumeMat,
    };

    this.attachAssAuraIfReady(slot, rimHex, auraEdgeHex, 0.90);
    return slot;
  }

  private releaseSlot(clone: ActiveShadowClone): void {
    this.scene.remove(clone.root);
    clone.root.visible = false;
    if (this.pool.length < MAX_POOL_CLONES) {
      this.pool.push({
        root: clone.root,
        bodyPivot: clone.bodyPivot,
        assAuraHandle: clone.assAuraHandle,
        proceduralPivot: clone.proceduralPivot,
        leftArmPivot: clone.leftArmPivot,
        rightArmPivot: clone.rightArmPivot,
        auraRing: clone.auraRing,
        shadowPlumeMesh: clone.shadowPlumeMesh,
        bodyMat: clone.bodyMat,
        crimsonRimMat: clone.crimsonRimMat,
        daggerMat: clone.daggerMat,
        ringMat: clone.ringMat,
        plumeMat: clone.plumeMat,
      });
    } else {
      clone.assAuraHandle?.dispose();
      clone.bodyMat.dispose();
      clone.crimsonRimMat.dispose();
      clone.daggerMat.dispose();
      clone.ringMat.dispose();
      clone.plumeMat.dispose();
    }
  }

  /**
   * Spawns a stationary/lunging `assaura-v1.glb` dark-shadow-with-aura afterimage
   * left behind during Shadow Vanish / Blink hops or Wolf 3rd-hit claw finishers.
   */
  public spawnBlinkAfterimage(
    pos: THREE.Vector3,
    yaw: number,
    targetLookPos?: THREE.Vector3,
    durationSec = 0.34,
    scale = 1.0,
    driftDir?: THREE.Vector3,
    driftSpeed = 0.45,
  ): void {
    if (!this.scene || !pos) return;
    const budget = getAssassinVfxBudget(this.quality);
    const maxCap = Math.max(4, budget.maxShadowClones + 3);
    if (this.active.length >= maxCap) {
      const oldest = this.active.shift();
      if (oldest) this.releaseSlot(oldest);
    }

    const rimHex = 0x991b1b;
    const auraEdgeHex = 0x581c87;
    const slot = this.acquireSlot(rimHex, auraEdgeHex);

    let resolvedYaw = yaw;
    if (targetLookPos) {
      const dx = targetLookPos.x - pos.x;
      const dz = targetLookPos.z - pos.z;
      if (dx * dx + dz * dz > 0.0025) {
        resolvedYaw = Math.atan2(dx, dz);
      }
    }

    const sPos = pos.clone();
    const ePos = pos.clone();
    if (driftDir && driftDir.lengthSq() > 0.0001) {
      ePos.addScaledVector(driftDir, driftSpeed * durationSec);
    } else {
      ePos.x += Math.sin(resolvedYaw) * driftSpeed * durationSec;
      ePos.z += Math.cos(resolvedYaw) * driftSpeed * durationSec;
    }

    slot.root.position.copy(sPos);
    slot.root.rotation.set(0, resolvedYaw, 0, 'YXZ');
    slot.root.scale.setScalar(scale);
    slot.root.visible = true;
    slot.bodyPivot.rotation.x = 0.28;
    this.scene.add(slot.root);

    this.active.push({
      ...slot,
      mode: 'dash_swap',
      age: 0,
      maxAge: Math.max(0.18, durationSec),
      delaySec: 0,
      started: true,
      dissolved: false,
      strikeFired: true,
      isBlinkAfterimage: true,
      rimHex,
      auraEdgeHex,
      startPos: sPos,
      endPos: ePos,
      targetPos: targetLookPos ? targetLookPos.clone() : ePos.clone(),
      yaw: resolvedYaw,
      rollSign: 1,
      baseScale: scale,
    });
  }

  public spawnForSkill(
    skillId: string,
    beat: string,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    targetPos: THREE.Vector3,
    groundY: number,
  ): void {
    if (!this.scene || !origin || !targetPos || !forwardDir) return;
    if (
      beat === 'ass_eclipse_mark' ||
      beat === 'ass_crimson_cut' ||
      beat === 'ass_phantom_feint_2' ||
      beat === 'ass_wolf_blink_strike' ||
      beat === 'ass_sovereign_finisher' ||
      beat === 'wolf_roar_aftershock' ||
      beat === 'wolf_vortex_hit'
    ) {
      return;
    }

    const skillDef = getAssassinSkillDef(skillId);
    if (!skillDef) return;
    const budget = getAssassinVfxBudget(this.quality);
    const requestedCount = Math.max(1, skillDef.cloneCount || 1);
    const count = Math.min(requestedCount, budget.maxShadowClones || 2);
    const mode: AssassinCloneMode = skillDef.cloneMode || 'dash_swap';
    const baseDuration = Math.max(0.38, Math.min(1.15, (skillDef.duration || skillDef.castTime || 0.65) * 0.92));
    const rimHex = 0x991b1b;
    const auraEdgeHex =
      skillId === 'assassin_dagger_9' || skillId === 'assassin_wolf_4' ? 0x6b21a8 : 0x991b1b;

    _dirXZ.set(forwardDir.x, 0, forwardDir.z);
    if (_dirXZ.lengthSq() < 0.0001) _dirXZ.set(0, 0, 1);
    _dirXZ.normalize();
    _rightXZ.set(_dirXZ.z, 0, -_dirXZ.x);

    const baseGroundY = Number.isFinite(groundY) ? groundY : origin.y;
    const maxCap = budget.maxShadowClones + 3;

    for (let i = 0; i < count; i++) {
      if (this.active.length >= maxCap) {
        const oldest = this.active.shift();
        if (oldest) this.releaseSlot(oldest);
      }

      const slot = this.acquireSlot(rimHex, auraEdgeHex);
      const sPos = new THREE.Vector3();
      const ePos = new THREE.Vector3();
      const tPos = new THREE.Vector3(targetPos.x, baseGroundY, targetPos.z);
      const rollSign = i % 2 === 0 ? 1 : -1;
      let delaySec = 0;
      let cloneMode: AssassinCloneMode = mode;

      if (mode === 'hybrid') {
        cloneMode = i < Math.ceil(count / 2) ? 'dash_swap' : 'surround';
      }

      if (cloneMode === 'dash_swap') {
        const sideOffset = (i - (count - 1) * 0.5) * 1.15;
        sPos
          .set(origin.x, baseGroundY, origin.z)
          .addScaledVector(_rightXZ, sideOffset);
        ePos
          .set(targetPos.x, baseGroundY, targetPos.z)
          .addScaledVector(_dirXZ, 1.35)
          .addScaledVector(_rightXZ, -sideOffset * 1.1);
        delaySec = i * 0.04;
      } else if (cloneMode === 'repeat_strike') {
        const lateral = (i % 2 === 0 ? 1 : -1) * (1.0 + Math.floor(i / 2) * 0.55);
        sPos
          .set(targetPos.x, baseGroundY, targetPos.z)
          .addScaledVector(_dirXZ, -1.65)
          .addScaledVector(_rightXZ, lateral);
        ePos
          .set(targetPos.x, baseGroundY, targetPos.z)
          .addScaledVector(_dirXZ, 0.35)
          .addScaledVector(_rightXZ, lateral * 0.3);
        delaySec = i * 0.075;
      } else {
        const angle = (i / count) * Math.PI * 2 + 0.35;
        const radius = Math.min(3.4, Math.max(2.1, (skillDef.aoeRadius || 4.0) * 0.58));
        sPos.set(
          targetPos.x + Math.cos(angle) * radius,
          baseGroundY,
          targetPos.z + Math.sin(angle) * radius,
        );
        ePos.set(
          targetPos.x + Math.cos(angle) * (radius * 0.42),
          baseGroundY,
          targetPos.z + Math.sin(angle) * (radius * 0.42),
        );
        delaySec = i * 0.03;
      }

      const dx = targetPos.x - sPos.x;
      const dz = targetPos.z - sPos.z;
      const yaw =
        dx * dx + dz * dz > 0.001
          ? Math.atan2(dx, dz)
          : Math.atan2(_dirXZ.x, _dirXZ.z);

      slot.root.position.copy(sPos);
      slot.root.rotation.set(0, yaw, 0, 'YXZ');
      slot.root.visible = delaySec <= 0;
      this.scene.add(slot.root);

      this.active.push({
        ...slot,
        mode: cloneMode,
        age: 0,
        maxAge: baseDuration,
        delaySec,
        started: delaySec <= 0,
        dissolved: false,
        strikeFired: false,
        isBlinkAfterimage: false,
        rimHex,
        auraEdgeHex,
        startPos: sPos,
        endPos: ePos,
        targetPos: tPos,
        yaw,
        rollSign,
        baseScale: 1.0,
      });
    }
  }

  public update(dt: number, cb?: ShadowCloneCallbacks): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    this.simTime += safeDt;

    for (let i = this.active.length - 1; i >= 0; i--) {
      const c = this.active[i];
      if (!c.started) {
        c.delaySec -= safeDt;
        if (c.delaySec > 0) continue;
        c.started = true;
        c.root.visible = true;
      }

      c.age += safeDt;
      const p = c.age / c.maxAge;
      if (p >= 1) {
        if (!c.dissolved) {
          c.dissolved = true;
          _tmpPos.set(c.root.position.x, c.root.position.y + 0.92, c.root.position.z);
          cb?.onSpawnShadowParticles?.(_tmpPos, this.quality === 'low' ? 4 : 9, 0x09090b);
          cb?.onSpawnShadowParticles?.(_tmpPos, this.quality === 'low' ? 2 : 5, 0x991b1b);
        }
        this.active.splice(i, 1);
        this.releaseSlot(c);
        continue;
      }

      const moveT = 1 - Math.pow(1 - Math.min(1, p / 0.72), 2.4);
      c.root.position.lerpVectors(c.startPos, c.endPos, moveT);

      if (!c.isBlinkAfterimage) {
        const dx = c.targetPos.x - c.root.position.x;
        const dz = c.targetPos.z - c.root.position.z;
        if (dx * dx + dz * dz > 0.04) {
          c.yaw = Math.atan2(dx, dz);
        }
      }
      c.root.rotation.set(0, c.yaw, 0, 'YXZ');

      if (!c.isBlinkAfterimage) {
        const slashPulse = p < 0.3 ? p / 0.3 : Math.sin(Math.min(1, (p - 0.3) / 0.48) * Math.PI);
        c.bodyPivot.rotation.x = 0.24 * slashPulse;
        c.leftArmPivot.rotation.x = -0.35 - slashPulse * 1.45 * c.rollSign;
        c.rightArmPivot.rotation.x = -0.45 - slashPulse * 1.55 * -c.rollSign;

        if (!c.strikeFired && p >= 0.45) {
          c.strikeFired = true;
          _tmpPos.set(c.root.position.x, c.root.position.y + 1.05, c.root.position.z);
          cb?.onCloneStrikeArc?.(_tmpPos, c.yaw, c.rollSign);
        }
      } else {
        c.bodyPivot.rotation.x = 0.26 + p * 0.12;
      }

      const fadeIn = c.isBlinkAfterimage ? 1 : Math.min(1, p / 0.12);
      const fadeOut = c.isBlinkAfterimage
        ? Math.pow(Math.max(0, 1 - p), 1.35)
        : p > 0.68
          ? Math.pow(Math.max(0, (1 - p) / 0.32), 1.4)
          : 1;
      const alpha = fadeIn * fadeOut * (c.isBlinkAfterimage ? 0.86 : 0.94);

      if (c.assAuraHandle) {
        c.assAuraHandle.update(this.simTime + i * 0.37, alpha, c.rimHex, c.auraEdgeHex);
      }
      c.bodyMat.opacity = 0.88 * alpha;
      c.crimsonRimMat.opacity = 0.90 * alpha;
      c.daggerMat.opacity = 0.92 * alpha;

      c.ringMat.uniforms.uTime.value = this.simTime;
      c.ringMat.uniforms.uOpacity.value = 0.85 * alpha;
      c.auraRing.rotation.y += safeDt * 3.8 * c.rollSign;
      c.auraRing.scale.setScalar((0.86 + p * 0.52) * c.baseScale);

      if (c.shadowPlumeMesh.visible) {
        c.plumeMat.uniforms.uTime.value = this.simTime;
        c.plumeMat.uniforms.uOpacity.value = 0.68 * alpha;
        c.shadowPlumeMesh.rotation.y -= safeDt * 2.8 * c.rollSign;
      }

      if (p > 0.78) {
        const dissolveStretch = 1 + (p - 0.78) * 1.45;
        const shrink = Math.max(0.25, 1 - (p - 0.78) * 1.8);
        c.bodyPivot.scale.set(shrink, dissolveStretch, shrink);
      } else {
        c.bodyPivot.scale.setScalar(1);
      }
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.active.length; i++) {
      const c = this.active[i];
      this.scene.remove(c.root);
      c.assAuraHandle?.dispose();
      c.bodyMat.dispose();
      c.crimsonRimMat.dispose();
      c.daggerMat.dispose();
      c.ringMat.dispose();
      c.plumeMat.dispose();
    }
    this.active.length = 0;

    for (let i = 0; i < this.pool.length; i++) {
      const s = this.pool[i];
      s.assAuraHandle?.dispose();
      s.bodyMat.dispose();
      s.crimsonRimMat.dispose();
      s.daggerMat.dispose();
      s.ringMat.dispose();
      s.plumeMat.dispose();
    }
    this.pool.length = 0;

    this.torsoGeo.dispose();
    this.shoulderGeo.dispose();
    this.cloakGeo.dispose();
    this.headGeo.dispose();
    this.armGeo.dispose();
    this.legGeo.dispose();
    this.daggerBladeGeo.dispose();
    this.eyeSlitGeo.dispose();
    this.ringGeo.dispose();
    this.plumeGeo.dispose();
  }
}
