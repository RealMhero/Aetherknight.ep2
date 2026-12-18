import * as THREE from 'three';
import { createSkillGlbGroup, getBowKillSkillParts } from './character/glbModels';
import type { DemonMonster } from './monster';
import type { QualityLevel } from './settings';
import type { InteractiveCrystal } from './world';

interface ArrowVisualPoolEntry {
  group: THREE.Group;
  proceduralGroup: THREE.Group;
  glbGroup: THREE.Group;
  glbMats: THREE.MeshStandardMaterial[];
  glbBuilt: boolean;
  trailMesh: THREE.Mesh;
  trailMat: THREE.ShaderMaterial;
  ringMesh: THREE.Mesh;
  ringMat: THREE.MeshBasicMaterial;
}

interface ActiveArrow extends ArrowVisualPoolEntry {
  origin: THREE.Vector3;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  targetMonster: DemonMonster | null;
  age: number;
  maxAge: number;
  maxRange: number;
  sparkTimer: number;
  boltTimer: number;
  isVolley: boolean;
  isDivine: boolean;
  isLightning: boolean;
  isSkyShot: boolean;
  noHoming: boolean;
  customDamage: number | null;
  hitRadius: number;
  visualOnly: boolean;
  sparkTintHex: number;
  pvpTarget?: PvpArrowTarget | null;
}

export interface PvpArrowTarget {
  id: string;
  position: THREE.Vector3;
  bodyRadius: number;
  hpBarHeight: number;
}

export interface ArrowLaunchOptions {
  scale?: number;
  speed?: number;
  damage?: number;
  isLightning?: boolean;
  isSkyShot?: boolean;
  noHoming?: boolean;
  maxAge?: number;
  maxRange?: number;
  hitRadius?: number;
  maxLockRange?: number;
  visualOnly?: boolean;
  sparkTintHex?: number;
  pvpTarget?: PvpArrowTarget | null;
}

export interface ArrowImpactCallbacks {
  getSurfaceHeight: (x: number, z: number, curY?: number) => number;
  spawnSparks: (origin: THREE.Vector3, dir: THREE.Vector3, count?: number, tintHex?: number) => void;
  onMonsterHit: (monster: DemonMonster, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  pvpTarget?: PvpArrowTarget | null;
  onPvpPlayerHit?: (playerId: string, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCrystalHit?: (crystal: InteractiveCrystal, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onVolleyGroundHit?: (hitPos: THREE.Vector3) => void;
  onVisualVolleyImpact?: (hitPos: THREE.Vector3) => void;
  onLightningArc?: (from: THREE.Vector3, to: THREE.Vector3, isGiant: boolean) => void;
}

const _tmpForward = new THREE.Vector3();
const _tmpNegForward = new THREE.Vector3();
const _tmpTarget = new THREE.Vector3();
const _tmpToTarget = new THREE.Vector3();
const _tmpTail = new THREE.Vector3();
const _tmpGroundHit = new THREE.Vector3();
const _upAxis = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _lookQuat = new THREE.Quaternion();
const _tintScratch = new THREE.Color();

function closestPointOnSegmentSq(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  px: number,
  py: number,
  pz: number,
  yScale = 1.0,
): number {
  const abx = bx - ax;
  const aby = (by - ay) * yScale;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((px - ax) * abx + (py - ay) * yScale * aby + (pz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const cx = ax + abx * t - px;
  const cy = (ay + (by - ay) * t - py) * yScale;
  const cz = az + abz * t - pz;
  return cx * cx + cy * cy + cz * cz;
}

function createArrowTrailMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uCoreColor: { value: new THREE.Color(1.9, 1.8, 1.05) },
      uEdgeColor: { value: new THREE.Color(0.28, 0.92, 1.25) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uCoreColor;
      uniform vec3 uEdgeColor;
      varying vec2 vUv;

      void main() {
        // vUv.y: 0 = tail end, 1 = arrowhead tip
        float headMask = smoothstep(1.0, 0.72, vUv.y);
        float tailMask = smoothstep(0.0, 0.65, vUv.y);
        float spiral = 0.5 + 0.5 * sin(vUv.x * 25.1327 + vUv.y * 14.0 - uTime * 28.0);
        float streak = 0.5 + 0.5 * cos(vUv.x * 12.566 - vUv.y * 9.0 + uTime * 22.0);
        float alpha = headMask * tailMask * mix(0.35, 1.0, spiral * 0.65 + streak * 0.35);
        vec3 col = mix(uEdgeColor, uCoreColor, clamp(vUv.y * 0.85 + spiral * 0.2, 0.0, 1.0));
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(alpha * 0.92, 0.0, 1.0));
      }
    `,
  });
}

export class ArrowProjectileManager {
  private scene: THREE.Scene;
  private activeArrows: ActiveArrow[] = [];
  private arrowPool: ArrowVisualPoolEntry[] = [];
  private quality: QualityLevel = 'high';
  private elapsed = 0;

  private shaftGeo: THREE.BufferGeometry;
  private headGeo: THREE.BufferGeometry;
  private collarGeo: THREE.BufferGeometry;
  private fletchGeo: THREE.BufferGeometry;
  private trailGeo: THREE.BufferGeometry;
  private ringGeo: THREE.BufferGeometry;

  private shaftMat: THREE.MeshStandardMaterial;
  private headMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private fletchMat: THREE.MeshStandardMaterial;
  private prewarmArrow: ArrowVisualPoolEntry | null = null;
  private disposables: Array<{ dispose: () => void }> = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    // Fallback sculpted procedural 3D Arrow oriented along +Z (used before bowkill.glb finishes loading)
    this.shaftGeo = new THREE.CylinderGeometry(0.011, 0.013, 0.86, 8);
    this.shaftGeo.rotateX(Math.PI * 0.5);

    this.headGeo = new THREE.ConeGeometry(0.036, 0.14, 4);
    this.headGeo.scale(1.15, 1, 0.45);
    this.headGeo.rotateX(Math.PI * 0.5);

    this.collarGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.035, 8);
    this.collarGeo.rotateX(Math.PI * 0.5);

    this.fletchGeo = new THREE.BoxGeometry(0.004, 0.044, 0.15);

    // Tapered glowing wind trail trailing behind the arrow (-Z)
    this.trailGeo = new THREE.CylinderGeometry(0.016, 0.19, 1.75, 18, 6, true);
    this.trailGeo.rotateX(Math.PI * 0.5);
    this.trailGeo.translate(0, 0, -0.78);

    // Subtle shock halo around arrowhead
    this.ringGeo = new THREE.RingGeometry(0.08, 0.16, 20);

    this.shaftMat = new THREE.MeshStandardMaterial({
      color: 0x5c3c24,
      roughness: 0.72,
      metalness: 0.05,
    });
    this.headMat = new THREE.MeshStandardMaterial({
      color: 0xe6f9ff,
      emissive: 0x38bdf8,
      emissiveIntensity: 1.25,
      roughness: 0.18,
      metalness: 0.88,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xd4a454,
      roughness: 0.3,
      metalness: 0.85,
    });
    this.fletchMat = new THREE.MeshStandardMaterial({
      color: 0xfef3c7,
      emissive: 0x10b981,
      emissiveIntensity: 0.42,
      roughness: 0.55,
    });

    this.disposables.push(
      this.shaftGeo,
      this.headGeo,
      this.collarGeo,
      this.fletchGeo,
      this.trailGeo,
      this.ringGeo,
      this.shaftMat,
      this.headMat,
      this.goldMat,
      this.fletchMat,
    );

    // Pre-populate arrow pool & place tiny hidden arrow in scene so renderer.compile compiles trailMat shader upfront
    for (let i = 0; i < 6; i++) {
      this.arrowPool.push(this.createPoolEntry());
    }
    const warmup = this.createPoolEntry();
    warmup.group.scale.setScalar(0.0001);
    warmup.group.position.set(0, -50, 0);
    this.scene.add(warmup.group);
    this.prewarmArrow = warmup;
  }

  public finishPrewarm(): void {
    if (this.prewarmArrow) {
      this.scene.remove(this.prewarmArrow.group);
      this.prewarmArrow.group.scale.setScalar(1);
      this.prewarmArrow.group.position.set(0, 0, 0);
      this.arrowPool.push(this.prewarmArrow);
      this.prewarmArrow = null;
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
  }

  private createPoolEntry(): ArrowVisualPoolEntry {
    const group = new THREE.Group();
    const proceduralGroup = new THREE.Group();

    const shaft = new THREE.Mesh(this.shaftGeo, this.shaftMat);
    const head = new THREE.Mesh(this.headGeo, this.headMat);
    head.position.z = 0.48;
    const collar = new THREE.Mesh(this.collarGeo, this.goldMat);
    collar.position.z = 0.41;
    proceduralGroup.add(shaft, head, collar);

    for (let i = 0; i < 3; i++) {
      const f = new THREE.Mesh(this.fletchGeo, this.fletchMat);
      const a = (i / 3) * Math.PI * 2;
      f.rotation.z = a;
      f.position.set(Math.sin(-a) * 0.022, Math.cos(a) * 0.022, -0.34);
      proceduralGroup.add(f);
    }

    const glbGroup = new THREE.Group();
    glbGroup.scale.setScalar(1.24);
    glbGroup.visible = false;

    const trailMat = createArrowTrailMaterial();
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x9ef9ff,
      transparent: true,
      opacity: 0.68,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const trailMesh = new THREE.Mesh(this.trailGeo, trailMat);
    const ringMesh = new THREE.Mesh(this.ringGeo, ringMat);
    ringMesh.position.z = 0.44;
    group.add(proceduralGroup, glbGroup, trailMesh, ringMesh);

    this.disposables.push(trailMat, ringMat);

    return {
      group,
      proceduralGroup,
      glbGroup,
      glbMats: [],
      glbBuilt: false,
      trailMesh,
      trailMat,
      ringMesh,
      ringMat,
    };
  }

  private acquireArrowMesh(
    sparkTintHex: number,
    isDivine: boolean,
    isLightning: boolean,
  ): ArrowVisualPoolEntry {
    const entry = this.arrowPool.pop() ?? this.createPoolEntry();
    entry.group.visible = true;
    entry.group.scale.setScalar(1);
    entry.group.rotation.set(0, 0, 0);
    entry.trailMesh.scale.set(1, 1, 1);
    entry.trailMesh.rotation.set(0, 0, 0);
    entry.ringMesh.scale.setScalar(1);

    if (!entry.glbBuilt) {
      const parts = getBowKillSkillParts();
      if (parts.length > 0) {
        const built = createSkillGlbGroup(parts, sparkTintHex, isLightning || isDivine ? 1.5 : 1.05);
        entry.glbGroup.add(built.group);
        entry.glbMats = built.mats;
        for (const m of built.mats) {
          this.disposables.push(m);
        }
        entry.glbBuilt = true;
      }
    }

    if (entry.glbBuilt) {
      entry.glbGroup.visible = true;
      entry.proceduralGroup.visible = false;
      for (let i = 0; i < entry.glbMats.length; i++) {
        entry.glbMats[i].emissive.setHex(sparkTintHex);
        entry.glbMats[i].emissiveIntensity = isLightning || isDivine ? 1.55 : 1.05;
        entry.glbMats[i].opacity = 1.0;
      }
    } else {
      entry.glbGroup.visible = false;
      entry.proceduralGroup.visible = true;
    }

    _tintScratch.setHex(sparkTintHex);
    entry.trailMat.uniforms.uEdgeColor.value.set(
      _tintScratch.r * 1.15,
      _tintScratch.g * 1.15,
      _tintScratch.b * 1.15,
    );
    entry.trailMat.uniforms.uCoreColor.value.set(
      isDivine ? 2.0 : 1.55,
      isDivine ? 1.9 : 1.75,
      isDivine ? 1.35 : 1.85,
    );
    entry.ringMat.color.setHex(sparkTintHex);

    return entry;
  }

  private releaseArrowMesh(a: ActiveArrow): void {
    this.scene.remove(a.group);
    if (this.arrowPool.length < 28) {
      this.arrowPool.push({
        group: a.group,
        proceduralGroup: a.proceduralGroup,
        glbGroup: a.glbGroup,
        glbMats: a.glbMats,
        glbBuilt: a.glbBuilt,
        trailMesh: a.trailMesh,
        trailMat: a.trailMat,
        ringMesh: a.ringMesh,
        ringMat: a.ringMat,
      });
    }
  }

  public findBestTarget(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    monsters: DemonMonster[],
    maxRange = 10.0,
  ): DemonMonster | null {
    let best: DemonMonster | null = null;
    let bestDist = Infinity;
    let bestAlign = -Infinity;

    for (const m of monsters) {
      if (m.state === 'dead') continue;
      if (Math.abs(m.position.y - origin.y) > 6.2) continue;
      const dx = m.position.x - origin.x;
      const dz = m.position.z - origin.z;
      const horizDist = Math.hypot(dx, dz);
      if (horizDist > maxRange || horizDist < 0.35) continue;

      const centerY = m.position.y + m.stats.hpBarHeight * 0.48;
      _tmpToTarget.set(dx, centerY - origin.y, dz).normalize();
      const align = _tmpToTarget.dot(forwardDir);

      // Always choose the closest monster first (tie-broken by facing alignment)
      if (
        horizDist < bestDist - 0.15 ||
        (Math.abs(horizDist - bestDist) <= 0.15 && align > bestAlign)
      ) {
        best = m;
        bestDist = horizDist;
        bestAlign = align;
      }
    }
    return best;
  }

  public launchArrow(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    monsters: DemonMonster[],
    preferredTarget: DemonMonster | null = null,
    isVolley = false,
    isDivine = false,
    options?: ArrowLaunchOptions,
  ): void {
    _tmpForward.copy(forwardDir).normalize();
    const lockRange = options?.maxLockRange ?? 12.0;
    let targetMonster: DemonMonster | null =
      options?.noHoming || options?.isSkyShot
        ? null
        : preferredTarget &&
            preferredTarget.state !== 'dead' &&
            Math.abs(preferredTarget.position.y - origin.y) <= 6.2 &&
            Math.hypot(preferredTarget.position.x - origin.x, preferredTarget.position.z - origin.z) <= lockRange
          ? preferredTarget
          : null;

    if (!targetMonster && !options?.noHoming && !options?.isSkyShot) {
      const candidate = this.findBestTarget(origin, _tmpForward, monsters, 10.0);
      if (candidate) {
        _tmpTarget.set(candidate.position.x, candidate.position.y + candidate.stats.hpBarHeight * 0.48, candidate.position.z);
        _tmpToTarget.subVectors(_tmpTarget, origin).normalize();
        if (_tmpToTarget.dot(_tmpForward) > (isVolley ? 0.55 : 0.78)) {
          targetMonster = candidate;
        }
      }
    }

    const pvpTarget =
      !options?.noHoming && !options?.isSkyShot && options?.pvpTarget ? options.pvpTarget : null;

    if (pvpTarget && !isVolley) {
      _tmpTarget.set(pvpTarget.position.x, pvpTarget.position.y + pvpTarget.hpBarHeight * 0.48, pvpTarget.position.z);
      _tmpToTarget.subVectors(_tmpTarget, origin).normalize();
      if (_tmpToTarget.dot(_tmpForward) > 0.25) {
        _tmpForward.lerp(_tmpToTarget, 0.94).normalize();
      }
    } else if (targetMonster && !isVolley) {
      _tmpTarget.set(targetMonster.position.x, targetMonster.position.y + targetMonster.stats.hpBarHeight * 0.48, targetMonster.position.z);
      _tmpToTarget.subVectors(_tmpTarget, origin).normalize();
      const align = _tmpToTarget.dot(_tmpForward);
      if (align > 0.35) {
        _tmpForward.lerp(_tmpToTarget, 0.92).normalize();
      }
    } else if (!isVolley && !options?.isSkyShot) {
      _tmpForward.y += 0.028;
      _tmpForward.normalize();
    }

    const sparkTintHex =
      options?.sparkTintHex ?? (isDivine || options?.isLightning ? 0xbae6fd : 0x7ef9ff);
    const speed = options?.speed ?? ((isVolley ? 42.0 : 35.0) + (isDivine ? 6.0 : 0));
    const entry = this.acquireArrowMesh(sparkTintHex, isDivine, Boolean(options?.isLightning));
    const { group, trailMesh } = entry;
    const baseScale = options?.scale ?? (isDivine ? 1.22 : 1.0);
    if (baseScale !== 1.0) {
      group.scale.setScalar(baseScale);
      trailMesh.scale.set(1.38, 1.38, 1.25);
    }
    group.position.copy(origin);
    _tmpTarget.copy(origin).add(_tmpForward);
    _lookMat.lookAt(origin, _tmpTarget, _upAxis);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);

    this.scene.add(group);
    this.activeArrows.push({
      ...entry,
      origin: origin.clone(),
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: _tmpForward.clone().multiplyScalar(speed),
      targetMonster: pvpTarget || isVolley || options?.noHoming || options?.isSkyShot ? null : targetMonster,
      pvpTarget: isVolley ? null : pvpTarget,
      age: 0,
      maxAge: options?.maxAge ?? (options?.isSkyShot ? 0.45 : 2.1),
      maxRange: options?.maxRange ?? (options?.isSkyShot ? 30 : 24),
      sparkTimer: 0,
      boltTimer: 0,
      isVolley,
      isDivine,
      isLightning: Boolean(options?.isLightning),
      isSkyShot: Boolean(options?.isSkyShot),
      noHoming: Boolean(options?.noHoming),
      customDamage: options?.damage ?? null,
      hitRadius: options?.hitRadius ?? (baseScale > 1.8 ? 1.85 : 1.2),
      visualOnly: Boolean(options?.visualOnly),
      sparkTintHex,
    });
  }

  public update(
    dt: number,
    monsters: DemonMonster[],
    crystals: InteractiveCrystal[],
    callbacks: ArrowImpactCallbacks,
  ): void {
    this.elapsed += dt;

    let leadArrowPos: THREE.Vector3 | null = null;

    for (let i = this.activeArrows.length - 1; i >= 0; i--) {
      const a = this.activeArrows[i];
      a.age += dt;
      a.trailMat.uniforms.uTime.value = this.elapsed + i * 0.17;

      // Gentle mid-flight homing correction toward locked demon monster or PVP opponent
      if (!a.noHoming && a.pvpTarget) {
        _tmpTarget.set(
          a.pvpTarget.position.x,
          a.pvpTarget.position.y + a.pvpTarget.hpBarHeight * 0.48,
          a.pvpTarget.position.z,
        );
        _tmpToTarget.subVectors(_tmpTarget, a.pos);
        const d = _tmpToTarget.length();
        if (d > 0.35) {
          _tmpToTarget.divideScalar(d);
          const speed = a.vel.length();
          _tmpForward.copy(a.vel).divideScalar(speed);
          _tmpForward.lerp(_tmpToTarget, Math.min(1, dt * 12.5)).normalize();
          a.vel.copy(_tmpForward).multiplyScalar(speed);
        }
      } else if (!a.noHoming && a.targetMonster && a.targetMonster.state !== 'dead') {
        _tmpTarget.set(
          a.targetMonster.position.x,
          a.targetMonster.position.y + a.targetMonster.stats.hpBarHeight * 0.48,
          a.targetMonster.position.z,
        );
        _tmpToTarget.subVectors(_tmpTarget, a.pos);
        const d = _tmpToTarget.length();
        if (d > 0.35) {
          _tmpToTarget.divideScalar(d);
          const speed = a.vel.length();
          _tmpForward.copy(a.vel).divideScalar(speed);
          _tmpForward.lerp(_tmpToTarget, Math.min(1, dt * 11.5)).normalize();
          a.vel.copy(_tmpForward).multiplyScalar(speed);
        }
      } else if (!a.isSkyShot) {
        // Calibrated gravity arc when unguided
        a.vel.y -= (a.isLightning ? 1.45 : 3.85) * dt;
      }

      a.prevPos.copy(a.pos);
      a.pos.addScaledVector(a.vel, dt);
      a.group.position.copy(a.pos);

      // Align arrow +Z tip along velocity vector
      _tmpForward.copy(a.vel).normalize();
      _tmpTarget.copy(a.pos).add(_tmpForward);
      _lookMat.lookAt(a.pos, _tmpTarget, _upAxis);
      _lookQuat.setFromRotationMatrix(_lookMat);
      a.group.quaternion.copy(_lookQuat);
      a.group.rotateY(Math.PI);

      // Dynamic spiral aerodynamic roll & pulsing halo around bowkill arrow
      if (a.glbBuilt) {
        a.glbGroup.rotation.z = this.elapsed * (a.isLightning ? 12.0 : 7.5) + i;
      }
      a.trailMesh.rotation.z = this.elapsed * 14.0;
      const ringScale = 0.85 + Math.sin(this.elapsed * 24.0 + i) * 0.22;
      a.ringMesh.scale.setScalar(ringScale);

      // Continuous luminous mana sparks & natural lightning arcs trailing behind arrow!
      a.sparkTimer -= dt;
      if (a.sparkTimer <= 0) {
        const sparkCooldown =
          this.quality === 'low' ? 0.065 : this.quality === 'medium' ? 0.042 : a.isDivine || a.isLightning ? 0.025 : 0.032;
        a.sparkTimer = sparkCooldown;
        _tmpNegForward.copy(_tmpForward).negate();
        callbacks.spawnSparks(
          a.pos,
          _tmpNegForward,
          a.isLightning ? 4 : a.isDivine ? 3 : 2,
          a.sparkTintHex,
        );
      }
      if (a.isLightning && callbacks.onLightningArc) {
        a.boltTimer -= dt;
        if (a.boltTimer <= 0) {
          a.boltTimer = this.quality === 'low' ? 0.14 : this.quality === 'medium' ? 0.1 : 0.075;
          _tmpTail.copy(a.pos).addScaledVector(_tmpForward, -(a.hitRadius > 1.5 ? 2.4 : 1.35));
          callbacks.onLightningArc(_tmpTail, a.pos, a.hitRadius > 1.5);
        }
      }

      if (!leadArrowPos) {
        leadArrowPos = a.pos;
      }

      // 1. Check Demon Monster collision via swept segment distance (prevents tunneling) & strict maxRange
      const travelDistSq =
        (a.pos.x - a.origin.x) * (a.pos.x - a.origin.x) +
        (a.pos.z - a.origin.z) * (a.pos.z - a.origin.z);
      const outOfRange = !a.isSkyShot && travelDistSq > a.maxRange * a.maxRange;

      let hit = false;
      if (!outOfRange && !a.isSkyShot && !a.pvpTarget) {
        for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
          const m = monsters[mIdx];
          if (m.state === 'dead') continue;
          if (Math.abs(m.position.y - a.pos.y) > 6.2) continue;
          const mY = m.position.y + m.stats.hpBarHeight * 0.48;
          const rSum = a.hitRadius + Math.min(0.45, m.stats.bodyRadius * 0.25);
          const distSq = closestPointOnSegmentSq(
            a.prevPos.x,
            a.prevPos.y,
            a.prevPos.z,
            a.pos.x,
            a.pos.y,
            a.pos.z,
            m.position.x,
            mY,
            m.position.z,
            0.78,
          );
          if (distSq <= rSum * rSum) {
            if (!a.visualOnly) {
              const dmg = a.customDamage ?? ((a.isVolley ? 36 : 44) + (a.isDivine ? 16 : 0));
              callbacks.onMonsterHit(m, dmg, a.pos, _tmpForward);
            }
            callbacks.spawnSparks(
              a.pos,
              _tmpForward,
              a.isLightning || a.isDivine ? 28 : 20,
              a.sparkTintHex,
            );
            if (a.isVolley || a.isLightning) {
              if (!a.visualOnly) {
                callbacks.onVolleyGroundHit?.(a.pos);
              } else {
                callbacks.onVisualVolleyImpact?.(a.pos);
              }
            }
            hit = true;
            break;
          }
        }
      }

      // 1b. Check PVP Opponent collision
      const pvp = callbacks.pvpTarget ?? a.pvpTarget ?? null;
      if (!outOfRange && !hit && !a.isSkyShot && !a.visualOnly && pvp && callbacks.onPvpPlayerHit) {
        const pY = pvp.position.y + pvp.hpBarHeight * 0.48;
        const rSum = a.hitRadius + Math.min(0.45, pvp.bodyRadius * 0.25);
        const distSq = closestPointOnSegmentSq(
          a.prevPos.x,
          a.prevPos.y,
          a.prevPos.z,
          a.pos.x,
          a.pos.y,
          a.pos.z,
          pvp.position.x,
          pY,
          pvp.position.z,
          0.78,
        );
        if (distSq <= rSum * rSum) {
          const dmg = a.customDamage ?? ((a.isVolley ? 36 : 44) + (a.isDivine ? 16 : 0));
          callbacks.onPvpPlayerHit(pvp.id, dmg, a.pos, _tmpForward);
          callbacks.spawnSparks(
            a.pos,
            _tmpForward,
            a.isLightning || a.isDivine ? 28 : 20,
            a.sparkTintHex,
          );
          if (a.isVolley || a.isLightning) {
            callbacks.onVolleyGroundHit?.(a.pos);
          }
          hit = true;
        }
      }

      // 2. Check ground / maxRange / lifetime expiry (sampled at pos & midpoint)
      const groundY = callbacks.getSurfaceHeight(a.pos.x, a.pos.z, a.pos.y);
      const midGroundY = callbacks.getSurfaceHeight((a.prevPos.x + a.pos.x) * 0.5, (a.prevPos.z + a.pos.z) * 0.5, a.pos.y);
      const hitFloor = !a.isSkyShot && (a.pos.y <= groundY + 0.05 || (a.prevPos.y + a.pos.y) * 0.5 <= midGroundY + 0.03);
      if (!hit && (hitFloor || outOfRange || a.age >= a.maxAge)) {
        if (hitFloor) {
          if (a.isVolley || a.isLightning) {
            _tmpGroundHit.set(a.pos.x, groundY, a.pos.z);
            if (!a.visualOnly && callbacks.onVolleyGroundHit) {
              callbacks.onVolleyGroundHit(_tmpGroundHit);
            } else if (a.visualOnly && callbacks.onVisualVolleyImpact) {
              callbacks.onVisualVolleyImpact(_tmpGroundHit);
            } else {
              callbacks.spawnSparks(a.pos, _upAxis, 12, a.sparkTintHex);
            }
          } else {
            callbacks.spawnSparks(a.pos, _upAxis, 10, a.sparkTintHex);
          }
        }
        hit = true;
      }

      if (hit) {
        this.releaseArrowMesh(a);
        this.activeArrows.splice(i, 1);
      }
    }
  }

  public dispose(): void {
    for (const a of this.activeArrows) {
      this.scene.remove(a.group);
    }
    this.activeArrows.length = 0;
    this.arrowPool.length = 0;
    this.disposables.forEach((d) => d.dispose());
  }
}
