import * as THREE from 'three';
import { getAssassinSkillGlbVfxConfig } from '../assassinSkillConfig.js';
import type { QualityLevel } from '../settings';
import {
  type AssAuraShadowSkillGroupHandle,
  createAssAuraShadowSkillGroup,
  hasAssAuraShadowVfxParts,
  preloadOptionalAssAuraModel,
} from './glbModels';

interface AssassinSkillVfxSlot {
  root: THREE.Group;
  glbHandle: AssAuraShadowSkillGroupHandle | null;
  glbBuilt: boolean;
  auraRingMesh: THREE.Mesh;
  auraRingMat: THREE.ShaderMaterial;
  mistColumnMesh: THREE.Mesh;
  mistColumnMat: THREE.ShaderMaterial;
  fallbackGroup: THREE.Group;
  fallbackMats: THREE.MeshBasicMaterial[];
}

interface ActiveAssassinSkillVfx extends AssassinSkillVfxSlot {
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
  spinY: number;
  spinZ: number;
  surgeSpeed: number;
  rimHex: number;
  auraEdgeHex: number;
  dir: THREE.Vector3;
}

const MAX_POOL_SLOTS = 10;
const MAX_ACTIVE_SLOTS = 6;
const _tmpSpawnPos = new THREE.Vector3();
const _tmpForward = new THREE.Vector3();
const _tmpRight = new THREE.Vector3();

function createDarkAuraGroundShader(edgeHex = 0x991b1b): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.8 },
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
        float swirl = sin(ang * 4.0 - uTime * 4.8 + r * 7.2) * 0.5 + 0.5;
        float softFall = pow(max(1e-4, 1.0 - r), 1.85);
        float _dO = (r - 0.62) / 0.24;
        float outerRim = exp(-_dO * _dO) * (1.0 - smoothstep(0.72, 1.0, r));
        vec3 darkCore = vec3(0.014, 0.010, 0.022);
        vec3 col = mix(darkCore, uEdgeColor * 1.04, outerRim * (0.42 + 0.42 * swirl));
        float alpha = clamp((softFall * (0.42 + 0.26 * swirl) + outerRim * 0.36) * uOpacity, 0.0, 0.80);
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createDarkMistColumnShader(edgeHex = 0x7f1d1d): THREE.ShaderMaterial {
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
        float wispA = sin(vUv.x * 12.5663 - uTime * 3.8 + vUv.y * 5.8 + sin(vUv.y * 9.0 - uTime * 2.2) * 1.1);
        float wispB = cos(vUv.x * 18.8495 + uTime * 2.9 - vUv.y * 7.6);
        float wisp = smoothstep(-0.35, 0.90, wispA * 0.56 + wispB * 0.44);
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float rim = pow(clamp(abs(dot(nv, vd)), 1e-4, 1.0), 1.35);
        vec3 col = mix(vec3(0.014, 0.009, 0.022), uEdgeColor * 0.88, pow(max(wisp, 1e-4), 1.8) * 0.48);
        float alpha = clamp(vFade * wisp * rim * uOpacity * 0.62, 0.0, 0.74);
        if (alpha < 0.012) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Object-Pooled 3D Assassin Skill VFX Manager (assaura-v1.glb)
 * - Cache & Clone once per pooled slot (zero runtime GLB parses or memory leaks)
 * - Upright Y-up / +Z-forward dark obsidian assaura-v1.glb apparition with Fresnel rim + volumetric dark shadow aura shell
 * - Swirling dark abyss ground vortex + billowing black shadow mist shroud
 * - Procedural dark-crimson fallback when GLB is still streaming
 * - Low / Medium / High quality scaling support
 */
export class AssassinSkillVfxPool {
  private readonly scene: THREE.Scene;
  private readonly pool: AssassinSkillVfxSlot[] = [];
  private readonly active: ActiveAssassinSkillVfx[] = [];
  private readonly fallbackOuterRingGeo: THREE.BufferGeometry;
  private readonly fallbackSlashArcGeo: THREE.BufferGeometry;
  private readonly fallbackCoreDiscGeo: THREE.BufferGeometry;
  private readonly auraRingGeo: THREE.BufferGeometry;
  private readonly mistColumnGeo: THREE.BufferGeometry;
  private preloadingTriggered = false;
  private simTime = 0;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.fallbackOuterRingGeo = new THREE.TorusGeometry(0.42, 0.032, 6, 28);
    this.fallbackOuterRingGeo.rotateX(Math.PI * 0.5);

    this.fallbackSlashArcGeo = new THREE.RingGeometry(0.24, 0.48, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.fallbackSlashArcGeo.rotateX(-Math.PI * 0.5);

    this.fallbackCoreDiscGeo = new THREE.RingGeometry(0.08, 0.22, 20);
    this.fallbackCoreDiscGeo.rotateX(-Math.PI * 0.5);

    this.auraRingGeo = new THREE.PlaneGeometry(1.45, 1.45);
    this.auraRingGeo.rotateX(-Math.PI * 0.5);

    this.mistColumnGeo = new THREE.CylinderGeometry(0.38, 0.62, 1.72, 18, 2, true);
  }

  private ensureGlbOnSlot(
    slot: AssassinSkillVfxSlot,
    rimHex: number,
    auraEdgeHex: number,
    opacity: number,
  ): boolean {
    if (slot.glbBuilt && slot.glbHandle) {
      slot.glbHandle.update(this.simTime, opacity, rimHex, auraEdgeHex);
      return true;
    }

    if (!hasAssAuraShadowVfxParts()) {
      if (!this.preloadingTriggered) {
        this.preloadingTriggered = true;
        void preloadOptionalAssAuraModel();
      }
      return false;
    }

    const handle = createAssAuraShadowSkillGroup({
      rimHex,
      auraEdgeHex,
      auraCoreHex: 0x040207,
      emissiveHex: 0x22040a,
      opacity,
      centeredOrigin: true,
    });
    if (!handle) return false;

    handle.group.rotation.x = 0.20;
    slot.glbHandle = handle;
    slot.glbBuilt = true;
    slot.root.add(handle.group);
    return true;
  }

  private acquireSlot(
    rimHex: number,
    auraEdgeHex: number,
    opacity: number,
    showMistColumn: boolean,
  ): AssassinSkillVfxSlot {
    const recycled = this.pool.pop();
    if (recycled) {
      const hasGlb = this.ensureGlbOnSlot(recycled, rimHex, auraEdgeHex, opacity);
      if (recycled.glbHandle) recycled.glbHandle.group.visible = hasGlb;
      recycled.auraRingMesh.visible = true;
      (recycled.auraRingMat.uniforms.uEdgeColor.value as THREE.Color).setHex(auraEdgeHex);
      recycled.auraRingMat.uniforms.uOpacity.value = opacity * 0.85;
      recycled.mistColumnMesh.visible = showMistColumn;
      (recycled.mistColumnMat.uniforms.uEdgeColor.value as THREE.Color).setHex(auraEdgeHex);
      recycled.mistColumnMat.uniforms.uOpacity.value = opacity * 0.72;
      recycled.fallbackGroup.visible = !hasGlb;
      for (let i = 0; i < recycled.fallbackMats.length; i++) {
        recycled.fallbackMats[i].opacity = opacity;
      }
      return recycled;
    }

    const root = new THREE.Group();
    root.name = 'AssassinSkillVfxPooledSlot';

    const auraRingMat = createDarkAuraGroundShader(auraEdgeHex);
    const auraRingMesh = new THREE.Mesh(this.auraRingGeo, auraRingMat);
    auraRingMesh.position.y = -0.80;
    auraRingMesh.frustumCulled = false;
    auraRingMesh.renderOrder = 2;
    root.add(auraRingMesh);

    const mistColumnMat = createDarkMistColumnShader(auraEdgeHex);
    const mistColumnMesh = new THREE.Mesh(this.mistColumnGeo, mistColumnMat);
    mistColumnMesh.position.y = -0.02;
    mistColumnMesh.visible = showMistColumn;
    mistColumnMesh.frustumCulled = false;
    mistColumnMesh.renderOrder = 2;
    root.add(mistColumnMesh);

    const fallbackGroup = new THREE.Group();
    const outerMat = new THREE.MeshBasicMaterial({
      color: 0x050308,
      transparent: true,
      opacity: opacity * 0.92,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: rimHex,
      transparent: true,
      opacity: opacity * 0.78,
      blending: THREE.NormalBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    const slashA = new THREE.Mesh(this.fallbackSlashArcGeo, outerMat);
    const slashB = new THREE.Mesh(this.fallbackSlashArcGeo, innerMat);
    slashB.rotation.z = Math.PI * 0.52;
    const ring = new THREE.Mesh(this.fallbackOuterRingGeo, innerMat);
    const core = new THREE.Mesh(this.fallbackCoreDiscGeo, outerMat);
    fallbackGroup.add(slashA, slashB, ring, core);
    root.add(fallbackGroup);

    const slot: AssassinSkillVfxSlot = {
      root,
      glbHandle: null,
      glbBuilt: false,
      auraRingMesh,
      auraRingMat,
      mistColumnMesh,
      mistColumnMat,
      fallbackGroup,
      fallbackMats: [outerMat, innerMat],
    };

    const hasGlb = this.ensureGlbOnSlot(slot, rimHex, auraEdgeHex, opacity);
    if (slot.glbHandle) slot.glbHandle.group.visible = hasGlb;
    slot.auraRingMesh.visible = true;
    slot.fallbackGroup.visible = !hasGlb;
    return slot;
  }

  private releaseSlot(slot: ActiveAssassinSkillVfx): void {
    this.scene.remove(slot.root);
    slot.root.visible = false;
    if (this.pool.length < MAX_POOL_SLOTS) {
      this.pool.push({
        root: slot.root,
        glbHandle: slot.glbHandle,
        glbBuilt: slot.glbBuilt,
        auraRingMesh: slot.auraRingMesh,
        auraRingMat: slot.auraRingMat,
        mistColumnMesh: slot.mistColumnMesh,
        mistColumnMat: slot.mistColumnMat,
        fallbackGroup: slot.fallbackGroup,
        fallbackMats: slot.fallbackMats,
      });
    } else {
      slot.auraRingMat.dispose();
      slot.mistColumnMat.dispose();
      slot.glbHandle?.dispose();
      for (let i = 0; i < slot.fallbackMats.length; i++) slot.fallbackMats[i].dispose();
    }
  }

  public spawn(
    skillId: string,
    beat: string,
    origin: THREE.Vector3,
    targetPos: THREE.Vector3,
    forwardDir: THREE.Vector3,
    groundY: number,
    beatIndex: number,
    quality: QualityLevel,
    opts?: {
      visualOnly?: boolean;
      onSpawnHighlightLight?: (pos: THREE.Vector3, colorHex: number, intensity: number, radius: number) => void;
      onSpawnShadowEmbers?: (pos: THREE.Vector3, count: number, colorHex: number) => void;
      onCameraShake?: (amount: number) => void;
    },
  ): void {
    const cfg = getAssassinSkillGlbVfxConfig(skillId, beat, quality);
    _tmpForward.copy(forwardDir);
    if (_tmpForward.lengthSq() < 0.0001) _tmpForward.set(0, 0, 1);
    _tmpForward.y = 0;
    if (_tmpForward.lengthSq() < 0.0001) _tmpForward.set(0, 0, 1);
    _tmpForward.normalize();

    const yaw = Math.atan2(_tmpForward.x, _tmpForward.z);
    _tmpRight.set(_tmpForward.z, 0, -_tmpForward.x);

    if (cfg.placeAt === 'target') {
      _tmpSpawnPos.set(targetPos.x, Math.max(groundY + cfg.yOffset, targetPos.y + 0.25), targetPos.z);
    } else if (cfg.placeAt === 'origin') {
      _tmpSpawnPos.set(origin.x, groundY + cfg.yOffset, origin.z);
    } else {
      _tmpSpawnPos.copy(origin).addScaledVector(_tmpForward, 1.05);
      _tmpSpawnPos.y = Math.max(groundY + cfg.yOffset, origin.y + 0.14);
    }

    // Avoid spawning overlapping shadow GLB apparitions on every rapid sub-beat
    if (
      beat === 'ass_eclipse_mark' ||
      (beat === 'ass_umbral_hit' && beatIndex !== 0 && beatIndex !== 3) ||
      (beat === 'ass_sovereign_rift' && beatIndex !== 1) ||
      (beat === 'wolf_vortex_pull' && beatIndex !== 0)
    ) {
      return;
    }

    const layerCount = Math.max(1, Math.min(2, cfg.layers));
    const altSign = beatIndex % 2 === 0 ? 1 : -1;
    const surgeDist = (cfg as { surgeDist?: number }).surgeDist ?? 0.85;
    const rimHex = cfg.emissiveHex || 0x991b1b;
    const auraEdgeHex =
      skillId === 'assassin_dagger_9' || skillId === 'assassin_wolf_4' ? 0x6b21a8 : 0x991b1b;
    const showMistColumn = quality !== 'low';

    for (let layer = 0; layer < layerCount; layer++) {
      if (this.active.length >= MAX_ACTIVE_SLOTS) {
        const oldest = this.active.shift();
        if (oldest) this.releaseSlot(oldest);
      }

      const sideSign = layer === 0 ? 0 : layer === 1 ? altSign : -altSign;
      const layerScaleMult = layer === 0 ? 1.0 : 0.76;
      const layerOp = cfg.opacity * (layer === 0 ? 1.0 : 0.72);
      const layerDuration = cfg.duration + layer * 0.06;

      const slot = this.acquireSlot(rimHex, auraEdgeHex, layerOp, showMistColumn);

      slot.root.visible = true;
      slot.root.position.copy(_tmpSpawnPos);
      if (layer > 0) {
        slot.root.position.addScaledVector(_tmpRight, sideSign * 0.86);
        slot.root.position.addScaledVector(_tmpForward, -0.48);
        slot.root.position.y += 0.12;
      }

      // Strictly 'YXZ' order so assaura-v1.glb shadow stands upright (+Y up, +Z forward)
      const yawOffset = layer === 0 ? 0 : sideSign * 0.24;
      const bankRoll = layer === 0 ? cfg.rollBase * altSign : sideSign * 0.14;
      slot.root.rotation.set(cfg.tiltX, yaw + yawOffset, bankRoll, 'YXZ');
      slot.root.scale.setScalar(cfg.baseScale * layerScaleMult * 0.78);
      this.scene.add(slot.root);

      this.active.push({
        ...slot,
        age: 0,
        maxAge: layerDuration,
        startScale: cfg.baseScale * layerScaleMult,
        endScale: cfg.endScale * layerScaleMult,
        baseOpacity: layerOp,
        spinY: cfg.spinY * (layer === 0 ? altSign : -sideSign),
        spinZ: cfg.spinZ * altSign,
        surgeSpeed: (surgeDist * (layer === 0 ? 1.0 : 0.75)) / Math.max(0.15, layerDuration),
        rimHex,
        auraEdgeHex,
        dir: _tmpForward.clone(),
      });
    }

    if (cfg.pointLightIntensity > 0 && opts?.onSpawnHighlightLight) {
      opts.onSpawnHighlightLight(_tmpSpawnPos, 0x991b1b, cfg.pointLightIntensity * 0.85, 14);
    }
    if (cfg.emberCount > 0 && opts?.onSpawnShadowEmbers) {
      opts.onSpawnShadowEmbers(_tmpSpawnPos, cfg.emberCount, 0x09090b);
    }
    if (!opts?.visualOnly && cfg.extraShake > 0 && opts?.onCameraShake) {
      opts.onCameraShake(cfg.extraShake);
    }
  }

  public update(dt: number): void {
    const safeDt = Math.min(0.1, Math.max(0, dt));
    this.simTime += safeDt;

    for (let i = this.active.length - 1; i >= 0; i--) {
      const fx = this.active[i];
      fx.age += safeDt;
      const p = fx.age / fx.maxAge;
      if (p >= 1) {
        this.active.splice(i, 1);
        this.releaseSlot(fx);
        continue;
      }

      const popIn = Math.min(1, p / 0.16);
      const popEase = 1 - Math.pow(1 - popIn, 3);
      const growEase = 1 - Math.pow(1 - p, 1.9);
      const targetScale = THREE.MathUtils.lerp(fx.startScale, fx.endScale, growEase);
      const scale = targetScale * THREE.MathUtils.lerp(0.68, 1.0, popEase);
      fx.root.scale.setScalar(scale);

      const surgeDamp = 1 - p * 0.55;
      fx.root.position.addScaledVector(fx.dir, fx.surgeSpeed * surgeDamp * safeDt);
      fx.root.rotation.y += fx.spinY * safeDt;
      fx.root.rotation.z += fx.spinZ * safeDt;

      const fadeIn = Math.min(1, p / 0.10);
      const fadeOut = p > 0.62 ? Math.pow(Math.max(0, (1 - p) / 0.38), 1.35) : 1;
      const alpha = fx.baseOpacity * fadeIn * fadeOut;

      fx.auraRingMat.uniforms.uTime.value = this.simTime;
      fx.auraRingMat.uniforms.uOpacity.value = Math.max(0, alpha * 0.88);
      fx.auraRingMesh.rotation.y += safeDt * 3.2;

      if (fx.mistColumnMesh.visible) {
        fx.mistColumnMat.uniforms.uTime.value = this.simTime;
        fx.mistColumnMat.uniforms.uOpacity.value = Math.max(0, alpha * 0.72);
        fx.mistColumnMesh.rotation.y -= safeDt * 2.4;
      }

      if (fx.glbHandle) {
        fx.glbHandle.update(this.simTime, alpha, fx.rimHex, fx.auraEdgeHex);
      }
      for (let m = 0; m < fx.fallbackMats.length; m++) {
        fx.fallbackMats[m].opacity = m === 0 ? alpha * 0.92 : alpha * 0.78;
      }
    }
  }

  public dispose(): void {
    for (let i = 0; i < this.active.length; i++) {
      const fx = this.active[i];
      this.scene.remove(fx.root);
      fx.auraRingMat.dispose();
      fx.mistColumnMat.dispose();
      fx.glbHandle?.dispose();
      for (let m = 0; m < fx.fallbackMats.length; m++) fx.fallbackMats[m].dispose();
    }
    this.active.length = 0;

    for (let i = 0; i < this.pool.length; i++) {
      const slot = this.pool[i];
      slot.auraRingMat.dispose();
      slot.mistColumnMat.dispose();
      slot.glbHandle?.dispose();
      for (let m = 0; m < slot.fallbackMats.length; m++) slot.fallbackMats[m].dispose();
    }
    this.pool.length = 0;

    this.auraRingGeo.dispose();
    this.mistColumnGeo.dispose();
    this.fallbackOuterRingGeo.dispose();
    this.fallbackSlashArcGeo.dispose();
    this.fallbackCoreDiscGeo.dispose();
  }
}
