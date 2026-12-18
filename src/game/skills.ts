import * as THREE from 'three';
import {
  createOrbAuraVfxInstance,
  createSkillGlbGroup,
  getBowKillSkillParts,
  getSwordAuraSkillParts,
  hasAssAuraShadowVfxParts,
} from './character/glbModels';
import type { DemonMonster } from './monster';
import type { QualityLevel } from './settings';
import type { ProceduralTexturePack } from './textures';
import type { InteractiveCrystal } from './world';
import { getAssassinVfxBudget } from './assassinSkillConfig.js';
import { AssassinSkillVfxPool } from './character/assassinSkillVfxPool';
import { DireWolfAvatarBite } from './character/direWolfAvatarBite';
import { ShadowCloneManager } from './character/shadowCloneManager';

export type SkillSlot = 1 | 2 | 3 | 4;
export type SkillKitId =
  | 'normal_sword'
  | 'normal_bow'
  | 'seraph_sword'
  | 'seraph_bow'
  | 'normal_orb'
  | 'seraph_orb'
  | 'normal_dagger'
  | 'seraph_dagger';

export interface PvpSkillTarget {
  id: string;
  position: THREE.Vector3;
  bodyRadius: number;
  hpBarHeight: number;
}

export interface SkillCallbacks {
  getSurfaceHeight: (x: number, z: number, curY?: number) => number;
  getLeftHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandWorldPos: (out: THREE.Vector3) => THREE.Vector3;
  spawnSparks: (origin: THREE.Vector3, dir: THREE.Vector3, count?: number, tintHex?: number) => void;
  spawnShockwave: (origin: THREE.Vector3, tintHex?: number) => void;
  onMonsterHit: (monster: DemonMonster, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCrystalHit?: (crystal: InteractiveCrystal, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  pvpTarget?: PvpSkillTarget | null;
  onPvpHit?: (playerId: string, damage: number, hitPos: THREE.Vector3, dir: THREE.Vector3) => void;
  onCameraShake: (amount: number) => void;
  onShieldReturned?: () => void;
  onPlaySound?: (kind: 'lightning' | 'catch' | 'magic' | 'divine' | 'compress' | 'slash') => void;
}

const _vA = new THREE.Vector3();
const _vB = new THREE.Vector3();
const _vC = new THREE.Vector3();
const _vEnd = new THREE.Vector3();
const _vDir = new THREE.Vector3();
const _vPerp1 = new THREE.Vector3();
const _vPerp2 = new THREE.Vector3();
const _vMid = new THREE.Vector3();
const _vTmp = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _lookMat = new THREE.Matrix4();
const _lookQuat = new THREE.Quaternion();
const _sparkDummyMat = new THREE.Matrix4();
const _sparkPos = new THREE.Vector3();
const _sparkQuat = new THREE.Quaternion();
const _sparkScale = new THREE.Vector3();
const _sparkEuler = new THREE.Euler();
const _sparkColor = new THREE.Color();
const MAX_INSTANCED_SPARKS = 180;

// Static fixed capacity for dynamic bolt geometries (zero per-frame heap/VBO allocations)
const MAX_BOLT_SEGS = 14;
const MAX_BOLT_BRANCHES = 3;
const BRANCH_SEGS = 4;
const MAX_BOLT_VERTS = (MAX_BOLT_SEGS + 1) * 4 + MAX_BOLT_BRANCHES * (BRANCH_SEGS + 1) * 4; // 120
const MAX_BOLT_INDICES = MAX_BOLT_SEGS * 12 + MAX_BOLT_BRANCHES * BRANCH_SEGS * 12; // 312

const _mainX = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainY = new Float32Array(MAX_BOLT_SEGS + 1);
const _mainZ = new Float32Array(MAX_BOLT_SEGS + 1);
const _brX = new Float32Array(BRANCH_SEGS + 1);
const _brY = new Float32Array(BRANCH_SEGS + 1);
const _brZ = new Float32Array(BRANCH_SEGS + 1);

function createDynamicBoltGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 3), 3);
  posAttr.setUsage(THREE.DynamicDrawUsage);
  const uvAttr = new THREE.BufferAttribute(new Float32Array(MAX_BOLT_VERTS * 2), 2);
  uvAttr.setUsage(THREE.DynamicDrawUsage);
  const idxAttr = new THREE.BufferAttribute(new Uint16Array(MAX_BOLT_INDICES), 1);
  idxAttr.setUsage(THREE.DynamicDrawUsage);

  geo.setAttribute('position', posAttr);
  geo.setAttribute('uv', uvAttr);
  geo.setIndex(idxAttr);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 64);
  geo.setDrawRange(0, 0);
  return geo;
}

/**
 * Zero-allocation cross-ribbon 3D lightning geometry updater writing in-place to pre-allocated VBO/IBO.
 */
function populateBoltGeometry(
  geo: THREE.BufferGeometry,
  start: THREE.Vector3,
  end: THREE.Vector3,
  segmentsInput: number,
  jagAmount: number,
  width: number,
  branchCountInput: number,
  seedOffset: number,
): void {
  const segments = Math.max(2, Math.min(MAX_BOLT_SEGS, segmentsInput));
  const branchCount = Math.max(0, Math.min(MAX_BOLT_BRANCHES, branchCountInput));

  _vDir.subVectors(end, start);
  const totalLen = Math.max(0.05, _vDir.length());
  _vDir.divideScalar(totalLen);

  if (Math.abs(_vDir.y) < 0.92) {
    _vPerp1.crossVectors(_vDir, _up).normalize();
  } else {
    _vPerp1.set(1, 0, 0).cross(_vDir).normalize();
  }
  _vPerp2.crossVectors(_vDir, _vPerp1).normalize();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    let px = start.x + (end.x - start.x) * t;
    let py = start.y + (end.y - start.y) * t;
    let pz = start.z + (end.z - start.z) * t;
    if (i > 0 && i < segments) {
      const env = Math.sin(t * Math.PI);
      const n1 = Math.sin(t * 17.3 + seedOffset * 1.7) * 0.6 + (Math.random() - 0.5) * 0.85;
      const n2 = Math.cos(t * 23.1 + seedOffset * 2.3) * 0.6 + (Math.random() - 0.5) * 0.85;
      const s1 = n1 * jagAmount * env;
      const s2 = n2 * jagAmount * env;
      px += _vPerp1.x * s1 + _vPerp2.x * s2;
      py += _vPerp1.y * s1 + _vPerp2.y * s2;
      pz += _vPerp1.z * s1 + _vPerp2.z * s2;
    }
    _mainX[i] = px;
    _mainY[i] = py;
    _mainZ[i] = pz;
  }

  const posAttr = geo.attributes.position as THREE.BufferAttribute;
  const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
  const idxAttr = geo.index!;
  const posArr = posAttr.array as Float32Array;
  const uvArr = uvAttr.array as Float32Array;
  const idxArr = idxAttr.array as Uint16Array;

  let vCursor = 0;
  let iCursor = 0;

  const appendPolyline = (
    xs: Float32Array,
    ys: Float32Array,
    zs: Float32Array,
    count: number,
    wScale: number,
  ) => {
    for (let p = 0; p < 2; p++) {
      const axis = p === 0 ? _vPerp1 : _vPerp2;
      const baseV = vCursor;
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const taper = (0.38 + 0.62 * Math.sin(t * Math.PI * 0.85 + 0.15)) * width * wScale;
        const px = xs[i];
        const py = ys[i];
        const pz = zs[i];
        const ox = axis.x * taper;
        const oy = axis.y * taper;
        const oz = axis.z * taper;

        const v0 = vCursor * 3;
        posArr[v0] = px - ox;
        posArr[v0 + 1] = py - oy;
        posArr[v0 + 2] = pz - oz;
        posArr[v0 + 3] = px + ox;
        posArr[v0 + 4] = py + oy;
        posArr[v0 + 5] = pz + oz;

        const u0 = vCursor * 2;
        uvArr[u0] = t;
        uvArr[u0 + 1] = 0;
        uvArr[u0 + 2] = t;
        uvArr[u0 + 3] = 1;
        vCursor += 2;
      }

      for (let i = 0; i < count - 1; i++) {
        const a = baseV + i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        idxArr[iCursor++] = a;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = c;
        idxArr[iCursor++] = b;
        idxArr[iCursor++] = d;
        idxArr[iCursor++] = c;
      }
    }
  };

  appendPolyline(_mainX, _mainY, _mainZ, segments + 1, 1.0);

  for (let b = 0; b < branchCount; b++) {
    const pickIdx = Math.max(
      1,
      Math.min(segments - 2, Math.floor((0.2 + (b / Math.max(1, branchCount)) * 0.62) * segments)),
    );
    const sx = _mainX[pickIdx];
    const sy = _mainY[pickIdx];
    const sz = _mainZ[pickIdx];
    const bAngle = seedOffset * 2.1 + b * 2.35 + (Math.random() - 0.5) * 0.9;
    const bLen = totalLen * (0.24 + Math.random() * 0.22);
    const branchDir = _vMid
      .copy(_vDir)
      .multiplyScalar(0.68)
      .addScaledVector(_vPerp1, Math.cos(bAngle) * 0.72)
      .addScaledVector(_vPerp2, Math.sin(bAngle) * 0.72)
      .normalize();

    _brX[0] = sx;
    _brY[0] = sy;
    _brZ[0] = sz;
    for (let s = 1; s <= BRANCH_SEGS; s++) {
      const bt = s / BRANCH_SEGS;
      const j1 = (Math.random() - 0.5) * jagAmount * 0.65;
      const j2 = (Math.random() - 0.5) * jagAmount * 0.65;
      _brX[s] = sx + branchDir.x * bLen * bt + _vPerp1.x * j1 + _vPerp2.x * j2;
      _brY[s] = sy + branchDir.y * bLen * bt + _vPerp1.y * j1 + _vPerp2.y * j2;
      _brZ[s] = sz + branchDir.z * bLen * bt + _vPerp1.z * j1 + _vPerp2.z * j2;
    }
    appendPolyline(_brX, _brY, _brZ, BRANCH_SEGS + 1, 0.52);
  }

  posAttr.needsUpdate = true;
  uvAttr.needsUpdate = true;
  idxAttr.needsUpdate = true;
  geo.setDrawRange(0, iCursor);
}

function createSoftBoltGlowShader(glowHex = 0x38bdf8): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(glowHex) },
      uOpacity: { value: 0.9 },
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
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float dist = abs(vUv.y - 0.5) * 2.0;
        float crossFeather = pow(max(smoothstep(1.0, 0.0, dist), 1e-4), 2.15);
        float coreLine = pow(max(smoothstep(0.55, 0.0, dist), 1e-4), 3.0);
        float endFeather = smoothstep(0.0, 0.10, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float alpha = clamp(crossFeather * endFeather * uOpacity, 0.0, 1.0);
        vec3 deepRim = uColor * 0.24;
        vec3 midCol = uColor * 0.96;
        vec3 hotCore = uColor * 1.48 + vec3(0.09, 0.11, 0.15);
        vec3 col = mix(deepRim, midCol, smoothstep(0.08, 0.62, crossFeather));
        col = mix(col, hotCore, coreLine * 0.72);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

function createDimensionalClawRiftShader(isVoidCore: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOpacity: { value: 1 },
      uProgress: { value: 0 },
      uTime: { value: 0 },
      uEdgeColor: { value: new THREE.Color(0xdc2626) },
      uHotColor: { value: new THREE.Color(0xf43f5e) },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: isVoidCore ? THREE.NormalBlending : THREE.AdditiveBlending,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uOpacity;
      uniform float uProgress;
      uniform float uTime;
      uniform vec3 uEdgeColor;
      uniform vec3 uHotColor;
      varying vec2 vUv;

      void main() {
        if (uOpacity <= 0.004) discard;
        // Swipe reveal along U (vUv.x from 0 to 1)
        float sweepFront = smoothstep(0.0, 0.22, uProgress * 1.25 - vUv.x + 0.18);
        float tipTaper = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
        float taperPow = pow(max(tipTaper, 0.0), 0.62);

        // Jagged spatial fracture distortion perpendicular to the claw arc
        float crack = sin(vUv.x * 26.0 + uTime * 16.0) * 0.12 + sin(vUv.x * 52.0 - uTime * 24.0) * 0.06;
        float dist = abs((vUv.y - 0.5) * 2.0 + crack * (1.0 - taperPow * 0.35));

        ${
          isVoidCore
            ? `
        float coreMask = (1.0 - smoothstep(0.18 * taperPow, 0.48 * taperPow + 0.02, dist)) * sweepFront;
        float edgeCrimson = smoothstep(0.24 * taperPow, 0.50 * taperPow, dist) * (1.0 - smoothstep(0.50 * taperPow, 0.68 * taperPow, dist)) * sweepFront;
        vec3 col = mix(vec3(0.008, 0.002, 0.005), uEdgeColor * 0.72, edgeCrimson);
        float alpha = clamp((coreMask * 0.96 + edgeCrimson * 0.65) * uOpacity * tipTaper, 0.0, 0.96);
        if (alpha <= 0.005) discard;
        gl_FragColor = vec4(col, alpha);
        `
            : `
        float outerGlow = exp(-dist * dist * 2.6) * (1.0 - smoothstep(0.25, 1.0, dist)) * sweepFront;
        float _dRim = (dist - 0.34 * taperPow) / max(0.18, 0.28 * taperPow);
        float riftRim = exp(-_dRim * _dRim) * sweepFront;
        float centerHaze = exp(-dist * dist * 9.5) * sweepFront;
        vec3 col = uEdgeColor * (outerGlow * 0.68 + riftRim * 0.92) + uHotColor * (centerHaze * 0.72 + riftRim * 0.32);
        float alpha = clamp((outerGlow * 0.44 + riftRim * 0.56 + centerHaze * 0.42) * uOpacity * pow(max(tipTaper, 1e-4), 0.92), 0.0, 0.78);
        if (alpha <= 0.004) discard;
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.2)), alpha);
        `
        }
      }
    `,
  });
}

function createCrescentArcShader(
  colorHex: number,
  opacity: number,
  innerR: number,
  outerR: number,
  halfArcRad: number,
  useXZ: boolean,
  isCore = false,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
      uHalfArc: { value: halfArcRad },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uInnerR;
      uniform float uOuterR;
      uniform float uHalfArc;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = ${useXZ ? 'length(vLocalPos.xz)' : 'length(vLocalPos.xy)'};
        float ang = ${
          useXZ
            ? '(abs(vLocalPos.x) + abs(vLocalPos.z) > 1e-5) ? atan(-vLocalPos.z, vLocalPos.x) : 0.0'
            : '(abs(vLocalPos.x) + abs(vLocalPos.y) > 1e-5) ? atan(vLocalPos.y, vLocalPos.x) : 0.0'
        };
        float rNorm = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float radialBell = pow(max(sin(rNorm * 3.14159265), 1e-4), ${isCore ? '1.15' : '1.45'});
        float outerEdge = smoothstep(0.45, 0.92, rNorm);
        float angNorm = clamp(abs(ang) / max(0.001, uHalfArc), 0.0, 1.0);
        float tipFeather = pow(max(smoothstep(1.0, 0.04, angNorm), 1e-4), 1.35);
        float alpha = clamp(radialBell * tipFeather * uOpacity, 0.0, 1.0);
        vec3 deepBody = uColor * 0.22;
        vec3 richMid = uColor * 1.04;
        vec3 razorHot = uColor * 1.45 + vec3(0.10, 0.11, 0.15);
        vec3 hot = mix(deepBody, richMid, radialBell * (1.0 - angNorm * 0.4));
        float razorMask = pow(max(radialBell, 1e-4), 2.8) * (1.0 - angNorm * 0.55) * ${isCore ? '0.68' : '0.32'} + outerEdge * 0.14;
        hot = mix(hot, razorHot, clamp(razorMask, 0.0, 1.0));
        gl_FragColor = vec4(clamp(hot, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

function createVortexBandShader(colorHex: number, phase: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: 0.62 },
      uTime: { value: 0 },
      uPhase: { value: phase },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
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
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uTime;
      uniform float uPhase;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        float vFeather = smoothstep(0.0, 0.34, vUv.y) * smoothstep(1.0, 0.66, vUv.y);
        float swirl = 0.45 + 0.55 * sin(vUv.x * 18.84955 + vUv.y * 5.2 - uTime * 8.0 + uPhase);
        float fine = 0.72 + 0.28 * cos(vUv.x * 31.4159 - vUv.y * 7.0 + uTime * 11.0);
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = abs(dot(nv, vd));
        float edgeGlow = 0.55 + 0.45 * pow(max(1.0 - clamp(ndv, 0.0, 1.0), 1e-4), 1.3);
        float alpha = clamp(vFeather * swirl * fine * edgeGlow * uOpacity, 0.0, 1.0);
        vec3 deepCol = uColor * 0.22;
        vec3 richCol = uColor * 1.02;
        vec3 hotCol = uColor * 1.42 + vec3(0.08, 0.10, 0.14);
        vec3 col = mix(deepCol, richCol, swirl * 0.85);
        col = mix(col, hotCol, pow(max(swirl * edgeGlow, 1e-4), 3.0) * 0.48);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

function createSoftBeamShader(colorHex: number, opacity: number, widthPow = 1.9): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uWidthPow: { value: widthPow },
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
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uWidthPow;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.002) discard;
        float lenFeather = pow(max(sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265), 1e-4), 1.15);
        float widFeather = pow(max(sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265), 1e-4), uWidthPow);
        float mask = lenFeather * widFeather;
        vec3 deepCol = uColor * 0.22;
        vec3 midCol = uColor * 1.0;
        vec3 hotCol = uColor * 1.44 + vec3(0.09, 0.10, 0.14);
        vec3 col = mix(deepCol, midCol, smoothstep(0.1, 0.7, widFeather));
        col = mix(col, hotCol, pow(max(widFeather, 1e-4), 2.8) * 0.55);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(mask * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createRadialRingShader(colorHex: number, opacity: number, innerR: number, outerR: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uInnerR: { value: innerR },
      uOuterR: { value: outerR },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vLocalPos;
      void main() {
        vLocalPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uInnerR;
      uniform float uOuterR;
      varying vec3 vLocalPos;
      void main() {
        if (uOpacity <= 0.002) discard;
        float r = length(vLocalPos.xz);
        float rNorm = clamp((r - uInnerR) / max(0.001, uOuterR - uInnerR), 0.0, 1.0);
        float band = pow(max(sin(rNorm * 3.14159265), 1e-4), 2.05);
        vec3 col = mix(uColor * 0.24, uColor * 1.04, band);
        col = mix(col, uColor * 1.45 + vec3(0.09, 0.10, 0.14), pow(max(band, 1e-4), 3.1) * 0.52);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(band * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createSoftFresnelSphereShader(
  colorHex: number,
  opacity: number,
  edgePow = 2.05,
  coreLift = 0.45,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uEdgePow: { value: edgePow },
      uCoreLift: { value: coreLift },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    vertexShader: `
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vec3 n = normalMatrix * normal;
        vNormalView = dot(n, n) > 1e-6 ? normalize(n) : vec3(0.0, 1.0, 0.0);
        vViewDir = dot(mvPos.xyz, mvPos.xyz) > 1e-6 ? normalize(-mvPos.xyz) : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uEdgePow;
      uniform float uCoreLift;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = abs(dot(nv, vd));
        float softVol = pow(max(clamp(ndv, 0.0, 1.0), 1e-4), uEdgePow);
        float rimGlow = pow(max(1.0 - clamp(ndv, 0.0, 1.0), 1e-4), 2.2);
        vec3 deepShade = uColor * 0.20;
        vec3 richBody = uColor * 1.02;
        vec3 hotCenter = uColor * 1.40 + vec3(0.08, 0.09, 0.13);
        vec3 col = mix(deepShade, richBody, clamp(softVol * 0.9 + rimGlow * 0.45, 0.0, 1.0));
        col = mix(col, hotCenter, pow(max(softVol, 1e-4), 2.8) * uCoreLift);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), clamp(softVol * uOpacity, 0.0, 1.0));
      }
    `,
  });
}

function createSoftConeShader(
  colorHex: number,
  opacity: number,
  edgePow = 1.85,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uOpacity: { value: opacity },
      uEdgePow: { value: edgePow },
    },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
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
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uEdgePow;
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      void main() {
        if (uOpacity <= 0.002) discard;
        float vFeather = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.06, vUv.y);
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = abs(dot(nv, vd));
        float radialFeather = pow(max(clamp(ndv, 0.0, 1.0), 1e-4), uEdgePow);
        float alpha = clamp(vFeather * radialFeather * uOpacity, 0.0, 1.0);
        vec3 col = mix(uColor * 0.22, uColor * 1.02, radialFeather * vFeather);
        col = mix(col, uColor * 1.42 + vec3(0.08, 0.10, 0.14), pow(max(radialFeather * vFeather, 1e-4), 2.6) * 0.48);
        gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(6.0)), alpha);
      }
    `,
  });
}

function createSoftBloodMoonShader(edgeHex = 0xdc2626, hotHex = 0xf43f5e): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.78 },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
      uHotColor: { value: new THREE.Color(hotHex) },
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
      uniform vec3 uEdgeColor;
      uniform vec3 uHotColor;
      varying vec2 vUv;
      void main() {
        if (uOpacity <= 0.005) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r >= 1.0) discard;
        // Soft crescent cutout offset so the moon arc has zero sharp geometry edges
        float innerCut = length(p - vec2(0.18, 0.14));
        float _dHalo = (r - 0.52) / 0.24;
        float outerHalo = exp(-_dHalo * _dHalo) * (1.0 - smoothstep(0.58, 1.0, r));
        float crescent = smoothstep(0.32, 0.58, innerCut) * (1.0 - smoothstep(0.42, 0.84, r));
        float ang = atan(p.y, p.x);
        float wisp = 0.80 + 0.20 * sin(ang * 4.0 - uTime * 3.2 + r * 5.0);
        float tipFeather = smoothstep(-0.2, 0.85, sin(ang * 1.1 + 0.4) * 0.5 + 0.5);
        float corona = pow(max(1e-4, 1.0 - r), 2.1) * 0.34;
        float mask = (outerHalo * 0.42 + crescent * 0.72 * tipFeather + corona) * wisp;
        vec3 col = mix(uEdgeColor * 0.88, uHotColor * 1.05, smoothstep(0.28, 0.90, crescent));
        float a = clamp(mask * uOpacity * 0.78, 0.0, 0.78);
        if (a < 0.006) discard;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
}

function createShadowSmokeTexture(): THREE.CanvasTexture {
  const size = 192;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const lobes = [
      { x: 0.50, y: 0.50, r: 0.42, a: 0.62 },
      { x: 0.36, y: 0.46, r: 0.30, a: 0.48 },
      { x: 0.64, y: 0.44, r: 0.29, a: 0.46 },
      { x: 0.48, y: 0.34, r: 0.28, a: 0.40 },
      { x: 0.56, y: 0.62, r: 0.30, a: 0.42 },
      { x: 0.40, y: 0.62, r: 0.24, a: 0.36 },
      { x: 0.68, y: 0.58, r: 0.22, a: 0.30 },
    ];
    for (let i = 0; i < lobes.length; i++) {
      const l = lobes[i];
      const cx = l.x * size;
      const cy = l.y * size;
      const rad = l.r * size;
      const g = ctx.createRadialGradient(cx, cy, rad * 0.05, cx, cy, rad);
      g.addColorStop(0, `rgba(255,255,255,${l.a.toFixed(3)})`);
      g.addColorStop(0.45, `rgba(235,230,245,${(l.a * 0.55).toFixed(3)})`);
      g.addColorStop(0.78, `rgba(210,200,225,${(l.a * 0.16).toFixed(3)})`);
      g.addColorStop(1, 'rgba(200,190,220,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, cy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Multiply subtle outer radial mask so edges reach zero cleanly
    ctx.globalCompositeOperation = 'destination-in';
    const mask = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.06, size * 0.5, size * 0.5, size * 0.49);
    mask.addColorStop(0, 'rgba(255,255,255,1)');
    mask.addColorStop(0.65, 'rgba(255,255,255,0.72)');
    mask.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = mask;
    ctx.fillRect(0, 0, size, size);
    ctx.globalCompositeOperation = 'source-over';
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

const SHADOW_NOISE_GLSL = `
  float sHash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }
  float sNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = sHash(i);
    float b = sHash(i + vec2(1.0, 0.0));
    float c = sHash(i + vec2(0.0, 1.0));
    float d = sHash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }
  float sFbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 3; i++) {
      v += a * sNoise(p);
      p = p * 2.05 + vec2(3.7, 1.9);
      a *= 0.5;
    }
    return v;
  }
`;

function createShadowBlinkCoreShader(edgeHex = 0x991b1b): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.78 },
      uEdgeColor: { value: new THREE.Color(edgeHex) },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: `
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uTime;
      void main() {
        vLocalPos = position;
        float ripple = sin(position.y * 4.5 - uTime * 4.6) * cos(position.x * 4.2 + uTime * 3.4) * 0.09;
        vec3 displaced = position + normal * ripple;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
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
      varying vec3 vLocalPos;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      ${SHADOW_NOISE_GLSL}
      void main() {
        if (uOpacity <= 0.008) discard;
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float ndv = abs(dot(nv, vd));
        // Soft billowing cloud fade toward silhouette edge — zero hard ball outline
        float softSphere = pow(clamp(ndv, 1e-4, 1.0), 1.65);
        float n1 = sFbm(vLocalPos.xy * 2.4 + vec2(uTime * 0.65, -uTime * 1.15));
        float n2 = sFbm(vLocalPos.zy * 2.8 - vec2(uTime * 0.55, uTime * 0.95));
        float mist = smoothstep(0.18, 0.88, n1 * 0.56 + n2 * 0.44);
        float halo = smoothstep(0.08, 0.68, mist) * smoothstep(0.0, 0.42, ndv);
        vec3 col = mix(vec3(0.016, 0.012, 0.028), uEdgeColor * 0.78, smoothstep(0.32, 0.92, (1.0 - ndv) * 0.62 + mist * 0.46));
        float alpha = clamp((softSphere * (0.36 + mist * 0.58) + halo * 0.24) * uOpacity * 0.82, 0.0, 0.78);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createShadowBlinkPlumeShader(edgeHex = 0x581c87): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.74 },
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
      uniform float uTime;
      void main() {
        vUv = uv;
        float sway = sin(uv.y * 5.0 - uTime * 3.8 + uv.x * 12.5663) * 0.08 * uv.y;
        vec3 displaced = position + normal * sway;
        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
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
      ${SHADOW_NOISE_GLSL}
      void main() {
        if (uOpacity <= 0.008) discard;
        float vMask = smoothstep(0.0, 0.28, vUv.y) * (1.0 - smoothstep(0.10, 1.0, vUv.y));
        float seamlessX = sin(vUv.x * 6.2831853) * 1.45;
        float seamlessZ = cos(vUv.x * 6.2831853) * 1.45;
        float n1 = sFbm(vec2(seamlessX + uTime * 0.55, vUv.y * 3.1 - uTime * 1.35));
        float n2 = sFbm(vec2(seamlessZ - uTime * 0.42, vUv.y * 2.6 - uTime * 0.92));
        float swirl = smoothstep(0.22, 0.86, n1 * 0.55 + n2 * 0.45);
        vec3 nv = dot(vNormalView, vNormalView) > 1e-6 ? normalize(vNormalView) : vec3(0.0, 1.0, 0.0);
        vec3 vd = dot(vViewDir, vViewDir) > 1e-6 ? normalize(vViewDir) : vec3(0.0, 0.0, 1.0);
        float soft = pow(clamp(abs(dot(nv, vd)), 1e-4, 1.0), 1.45);
        vec3 col = mix(vec3(0.014, 0.010, 0.024), uEdgeColor * 0.86, pow(max(swirl, 1e-4), 1.8) * 0.42);
        float alpha = clamp(vMask * swirl * soft * uOpacity * 0.68, 0.0, 0.72);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

function createShadowBlinkGroundShader(edgeHex = 0x991b1b): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0.76 },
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
      ${SHADOW_NOISE_GLSL}
      void main() {
        if (uOpacity <= 0.008) discard;
        vec2 p = (vUv - 0.5) * 2.0;
        float r = length(p);
        if (r > 1.0) discard;
        float swirlN = sFbm(p * 2.6 + vec2(uTime * 0.42, -uTime * 0.36));
        float poolMask = pow(max(1e-4, 1.0 - r), 1.95) * (0.58 + 0.52 * swirlN);
        float _dBand = (r - 0.58) / 0.24;
        float rimBand = exp(-_dBand * _dBand) * (1.0 - smoothstep(0.68, 1.0, r)) * swirlN;
        vec3 col = mix(vec3(0.012, 0.009, 0.020), uEdgeColor * 0.92, clamp(rimBand * 1.15, 0.0, 0.85));
        float alpha = clamp((poolMask * 0.68 + rimBand * 0.34) * uOpacity, 0.0, 0.78);
        if (alpha < 0.008) discard;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

interface TransientBolt {
  meshCore: THREE.Mesh;
  meshGlow: THREE.Mesh;
  matCore: THREE.MeshBasicMaterial;
  matGlow: THREE.ShaderMaterial;
  age: number;
  maxAge: number;
  start: THREE.Vector3;
  end: THREE.Vector3;
  jag: number;
  width: number;
  branches: number;
  segments: number;
  reseedTimer: number;
}

export interface SkillSpawnContextOpts {
  visualOnly?: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface BoomerangShield {
  group: THREE.Group;
  tetherA: TransientBolt;
  tetherB: TransientBolt;
  mats: THREE.MeshStandardMaterial[];
  pos: THREE.Vector3;
  startPos: THREE.Vector3;
  apexPos: THREE.Vector3;
  age: number;
  outboundDur: number;
  returnDur: number;
  outboundHitSet: Set<DemonMonster>;
  returnHitSet: Set<DemonMonster>;
  pvpOutboundHit?: boolean;
  pvpReturnHit?: boolean;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  onReturned?: () => void;
}

interface SwordEnergyWave {
  group: THREE.Group;
  origin: THREE.Vector3;
  maxRange: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  hitSet: Set<DemonMonster>;
  pvpHit?: boolean;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  visualOnly: boolean;
  customOuterMat?: THREE.ShaderMaterial;
  customCoreMat?: THREE.ShaderMaterial;
  extraMats?: THREE.MeshStandardMaterial[];
}

interface SkyArrowRain {
  runeMesh: THREE.Mesh;
  groundRuneMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  targetMonster: DemonMonster | null;
  center: THREE.Vector3;
  aoeRadius: number;
  age: number;
  maxAge: number;
  shotsFired: number;
  fallingArrows: Array<{
    mesh: THREE.Group;
    mats: THREE.MeshStandardMaterial[];
    pos: THREE.Vector3;
    velY: number;
    done: boolean;
  }>;
  visualOnly: boolean;
}

interface GroundEruptionSpear {
  mesh: THREE.Group;
  mats: THREE.MeshStandardMaterial[];
  basePos: THREE.Vector3;
  maxHeight: number;
  delay: number;
  age: number;
  maxAge: number;
  erupted: boolean;
}

interface GodSwordDrop {
  group: THREE.Group;
  runeMesh: THREE.Mesh;
  groundRuneMesh: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  groundRuneMat: THREE.MeshBasicMaterial;
  extraMats: THREE.MeshStandardMaterial[];
  targetPos: THREE.Vector3;
  aoeRadius: number;
  startY: number;
  age: number;
  impactAge: number;
  maxAge: number;
  impacted: boolean;
  isArrow: boolean;
  visualOnly: boolean;
}

type PhantomSwordMode = 'sweep' | 'orbit' | 'thrust' | 'plunge';

interface PhantomSwordPoolSlot {
  root: THREE.Group;
  pivot: THREE.Group;
  glbGroup: THREE.Group;
  glbMats: THREE.MeshStandardMaterial[];
  glbBuilt: boolean;
  fallbackGroup: THREE.Group;
}

interface ActivePhantomSword extends PhantomSwordPoolSlot {
  mode: PhantomSwordMode;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  sweepSpeed: number;
  startAngle: number;
  orbitRadius: number;
  orbitHeight: number;
  anchorPos: THREE.Vector3;
  dir: THREE.Vector3;
  thrustDist: number;
  plungeDropHeight: number;
}

interface WingBurstEffect {
  group: THREE.Group;
  matSky: THREE.MeshBasicMaterial;
  matGold: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
}

interface LightningCageEffect {
  groundRune: THREE.Mesh;
  skyRune: THREE.Mesh;
  runeMat: THREE.MeshBasicMaterial;
  pillars: TransientBolt[];
  center: THREE.Vector3;
  maxRadius: number;
  groundY: number;
  age: number;
  compressStart: number;
  detonateAge: number;
  maxAge: number;
  tickCount: number;
  compressSoundPlayed: boolean;
  detonated: boolean;
  visualOnly: boolean;
}

interface HandAuraEffect {
  group: THREE.Group;
  orbMat: THREE.SpriteMaterial;
  bolt: TransientBolt;
  useBothHands: boolean;
  age: number;
  maxAge: number;
  getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
  getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
}

type MageProjectileKind = 'basic' | 'bolt' | 'chain' | 'lance';

interface MageOrbPoolSlot {
  group: THREE.Group;
  coreMesh: THREE.Mesh;
  shellMesh: THREE.Mesh;
  haloMesh: THREE.Mesh;
  gyroMesh: THREE.Mesh;
  lanceMesh: THREE.Mesh;
  lanceSheathMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  coreMat: THREE.ShaderMaterial;
  shellMat: THREE.ShaderMaterial;
  haloMat: THREE.ShaderMaterial;
  gyroMat: THREE.MeshBasicMaterial;
  lanceMat: THREE.ShaderMaterial;
  glowSpriteMat: THREE.SpriteMaterial;
  orbAuraPivot: THREE.Group | null;
  orbAuraMats: THREE.MeshStandardMaterial[];
}

interface MageOrbProjectile extends MageOrbPoolSlot {
  kind: MageProjectileKind;
  origin: THREE.Vector3;
  maxRange: number;
  chainRadius: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  speed: number;
  age: number;
  maxAge: number;
  hitRadius: number;
  damage: number;
  colorHex: number;
  coreHex: number;
  targetMonster: DemonMonster | null;
  pvpTarget?: PvpSkillTarget | null;
  pvpHit?: boolean;
  noHoming: boolean;
  visualOnly: boolean;
  pierce: boolean;
  chainCount: number;
  spiralBolts: boolean;
  hitSet: Set<DemonMonster>;
  crystalHitSet: Set<InteractiveCrystal>;
  sparkTimer: number;
  spiralTimer: number;
}

interface MageNovaPoolSlot {
  group: THREE.Group;
  sphereMesh: THREE.Mesh;
  innerSphereMesh: THREE.Mesh;
  spireMesh: THREE.Mesh;
  gyroOuterMesh: THREE.Mesh;
  gyroInnerMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  runeMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  sphereMat: THREE.ShaderMaterial;
  innerSphereMat: THREE.ShaderMaterial;
  spireMat: THREE.ShaderMaterial;
  gyroMat: THREE.MeshBasicMaterial;
  ringMat: THREE.ShaderMaterial;
  runeMat: THREE.MeshBasicMaterial;
  glowSpriteMat: THREE.SpriteMaterial;
  orbAuraPivot: THREE.Group | null;
  orbAuraMats: THREE.MeshStandardMaterial[];
}

interface MageNovaEffect extends MageNovaPoolSlot {
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  spinSpeed: number;
  baseOpacity: number;
  sparkHex: number;
  sparkTimer: number;
  implode: boolean;
}

interface MageMeteorPoolSlot {
  group: THREE.Group;
  rockMesh: THREE.Mesh;
  crystalMesh: THREE.Mesh;
  tailMesh: THREE.Mesh;
  ringMesh: THREE.Mesh;
  glowSprite: THREE.Sprite;
  rockMat: THREE.MeshStandardMaterial;
  crystalMat: THREE.ShaderMaterial;
  tailMat: THREE.ShaderMaterial;
  ringMat: THREE.ShaderMaterial;
  glowSpriteMat: THREE.SpriteMaterial;
  orbAuraPivot: THREE.Group | null;
  orbAuraMats: THREE.MeshStandardMaterial[];
}

interface MageMeteorEffect extends MageMeteorPoolSlot {
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  age: number;
  impactAge: number;
  maxAge: number;
  impacted: boolean;
  colorHex: number;
  coreHex: number;
  sparkTimer: number;
}

interface SoftGlowFlashSlot {
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
}

interface ActiveSoftGlowFlash extends SoftGlowFlashSlot {
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
  baseOpacity: number;
}

export class SkillVFXManager {
  private scene: THREE.Scene;
  private textures: ProceduralTexturePack;
  private quality: QualityLevel = 'high';

  private bolts: TransientBolt[] = [];
  private boltPool: TransientBolt[] = [];

  private boomerangs: BoomerangShield[] = [];
  private swordWaves: SwordEnergyWave[] = [];
  private arrowRains: SkyArrowRain[] = [];
  private groundSpears: GroundEruptionSpear[] = [];
  private godDrops: GodSwordDrop[] = [];
  private wingBursts: WingBurstEffect[] = [];
  private cages: LightningCageEffect[] = [];
  private handAuras: HandAuraEffect[] = [];
  private phantomSwords: ActivePhantomSword[] = [];
  private phantomSwordPool: PhantomSwordPoolSlot[] = [];
  private mageOrbs: MageOrbProjectile[] = [];
  private mageOrbPool: MageOrbPoolSlot[] = [];
  private mageNovas: MageNovaEffect[] = [];
  private mageNovaPool: MageNovaPoolSlot[] = [];
  private mageMeteors: MageMeteorEffect[] = [];
  private mageMeteorPool: MageMeteorPoolSlot[] = [];
  private glowFlashes: ActiveSoftGlowFlash[] = [];
  private glowFlashPool: SoftGlowFlashSlot[] = [];

  // Pooled 3D Tilted Crescent Slash Arcs
  private slashArcs: Array<{
    group: THREE.Group;
    outerMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    outerMat: THREE.ShaderMaterial;
    coreMat: THREE.ShaderMaterial;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    sweepSpeed: number;
    baseZ: number;
  }> = [];
  private slashArcPool: Array<{
    group: THREE.Group;
    outerMesh: THREE.Mesh;
    coreMesh: THREE.Mesh;
    outerMat: THREE.ShaderMaterial;
    coreMat: THREE.ShaderMaterial;
  }> = [];

  // Pooled 3D Cyclone / Tornado Vortexes
  private vortexCyclones: Array<{
    group: THREE.Group;
    bandMeshes: THREE.Mesh[];
    bandMats: THREE.ShaderMaterial[];
    runeMesh: THREE.Mesh;
    runeMat: THREE.MeshBasicMaterial;
    center: THREE.Vector3;
    groundY: number;
    age: number;
    maxAge: number;
    targetScale: number;
    spinDir: number;
    sparkTimer: number;
    sparkHex: number;
  }> = [];
  private vortexPool: Array<{
    group: THREE.Group;
    bandMeshes: THREE.Mesh[];
    bandMats: THREE.ShaderMaterial[];
    runeMesh: THREE.Mesh;
    runeMat: THREE.MeshBasicMaterial;
  }> = [];

  // Pooled Ground-Hugging Fissure Cracks
  private groundFissures: Array<{
    group: THREE.Group;
    mainMat: THREE.ShaderMaterial;
    edgeMat: THREE.MeshBasicMaterial;
    runeMesh: THREE.Mesh;
    age: number;
    maxAge: number;
    targetScale: number;
  }> = [];
  private fissurePool: Array<{
    group: THREE.Group;
    mainMat: THREE.ShaderMaterial;
    edgeMat: THREE.MeshBasicMaterial;
    runeMesh: THREE.Mesh;
  }> = [];
  // Active Mage Slide+Attack Purple Lightning Black-Hole Singularity Vortices
  private blackHoleVortices: Array<{
    group: THREE.Group;
    coreMesh: THREE.Mesh;
    accretionMesh: THREE.Mesh;
    gyroOuter: THREE.Mesh;
    gyroInner: THREE.Mesh;
    runeMesh: THREE.Mesh;
    glowSprite: THREE.Sprite;
    coreMat: THREE.MeshBasicMaterial;
    accretionMat: THREE.ShaderMaterial;
    gyroMat: THREE.MeshBasicMaterial;
    runeMat: THREE.MeshBasicMaterial;
    glowSpriteMat: THREE.SpriteMaterial;
    orbAuraPivot: THREE.Group | null;
    orbAuraMats: THREE.MeshStandardMaterial[];
    center: THREE.Vector3;
    groundY: number;
    radius: number;
    damage: number;
    visualOnly: boolean;
    age: number;
    maxAge: number;
    tickTimer: number;
    boltTimer: number;
    detonated: boolean;
  }> = [];

  // Pooled Dual-Swords Ring / Cross / Slash Bursts (zero mid-combat allocations)
  private dsBursts: Array<{
    group: THREE.Group;
    ringMesh: THREE.Mesh;
    ringMat: THREE.ShaderMaterial;
    crossMesh: THREE.Mesh;
    crossMat: THREE.ShaderMaterial;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    spinSpeed: number;
    baseOpacity: number;
  }> = [];
  private dsBurstPool: Array<{
    group: THREE.Group;
    ringMesh: THREE.Mesh;
    ringMat: THREE.ShaderMaterial;
    crossMesh: THREE.Mesh;
    crossMat: THREE.ShaderMaterial;
  }> = [];

  // InstancedMesh High-FPS Spark / Shard Emitter (single draw call!)
  private instSparkGeo: THREE.OctahedronGeometry;
  private instSparkMat: THREE.MeshBasicMaterial;
  private instSparkMesh: THREE.InstancedMesh;
  private sparkActive = new Uint8Array(MAX_INSTANCED_SPARKS);
  private sparkPx = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkPy = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkPz = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVx = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVy = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkVz = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkAge = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkMaxAge = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkSize = new Float32Array(MAX_INSTANCED_SPARKS);
  private sparkCursor = 0;

  // Dual-Swords & Advanced Skill pooled shared geometries
  private dsRingGeo: THREE.RingGeometry;
  private dsCrossGeo: THREE.PlaneGeometry;
  private slashCrescentOuterGeo: THREE.RingGeometry;
  private slashCrescentCoreGeo: THREE.RingGeometry;
  private vortexBandGeo: THREE.CylinderGeometry;
  private fissureBeamGeo: THREE.PlaneGeometry;
  private mageOrbCoreGeo: THREE.OctahedronGeometry;
  private mageOrbShellGeo: THREE.SphereGeometry;
  private mageOrbGyroGeo: THREE.TorusGeometry;
  private mageLanceConeGeo: THREE.ConeGeometry;
  private mageLanceSheathGeo: THREE.CylinderGeometry;
  private mageNovaSphereGeo: THREE.SphereGeometry;
  private mageNovaCoreGeo: THREE.OctahedronGeometry;
  private mageNovaTorusGeo: THREE.TorusGeometry;
  private mageNovaSpireGeo: THREE.CylinderGeometry;
  private mageMeteorRockGeo: THREE.DodecahedronGeometry;
  private mageMeteorCrystalGeo: THREE.OctahedronGeometry;
  private mageMeteorTailGeo: THREE.ConeGeometry;
  private wolfShadowBodyGeo: THREE.ConeGeometry;
  private wolfShadowEarGeo: THREE.ConeGeometry;
  private wolfShadowEyeGeo: THREE.BoxGeometry;
  private bloodMoonArcGeo: THREE.PlaneGeometry;
  private dimClawGeo: THREE.PlaneGeometry;
  private dimClaws: Array<{
    group: THREE.Group;
    voidMat: THREE.ShaderMaterial;
    glowMat: THREE.ShaderMaterial;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    driftDir: THREE.Vector3;
  }> = [];
  private dimClawPool: Array<{
    group: THREE.Group;
    voidMat: THREE.ShaderMaterial;
    glowMat: THREE.ShaderMaterial;
  }> = [];
  private wolfEchoes: Array<{
    group: THREE.Group;
    mats: Array<THREE.MeshBasicMaterial | THREE.ShaderMaterial>;
    age: number;
    maxAge: number;
    driftDir: THREE.Vector3;
    driftSpeed: number;
    startScale: number;
    endScale: number;
  }> = [];
  private shadowSmokeTex: THREE.CanvasTexture;
  private shadowSmokePuffs: Array<{
    sprite: THREE.Sprite;
    mat: THREE.SpriteMaterial;
    vel: THREE.Vector3;
    rotSpeed: number;
    age: number;
    maxAge: number;
    startScale: number;
    endScale: number;
    baseOpacity: number;
  }> = [];
  private shadowSmokePool: Array<{ sprite: THREE.Sprite; mat: THREE.SpriteMaterial }> = [];
  private shadowBlinkSphereGeo: THREE.SphereGeometry;
  private shadowBlinkDomeGeo: THREE.CylinderGeometry;
  private shadowBlinkRingGeo: THREE.PlaneGeometry;
  private shadowBlinkVfx: Array<{
    group: THREE.Group;
    coreMesh: THREE.Mesh;
    plumeMesh: THREE.Mesh;
    groundMesh: THREE.Mesh;
    coreMat: THREE.ShaderMaterial;
    plumeMat: THREE.ShaderMaterial;
    groundMat: THREE.ShaderMaterial;
    phase: 'vanish' | 'blink' | 'return';
    age: number;
    maxAge: number;
    baseScale: number;
  }> = [];
  private shadowBlinkPool: Array<{
    group: THREE.Group;
    coreMesh: THREE.Mesh;
    plumeMesh: THREE.Mesh;
    groundMesh: THREE.Mesh;
    coreMat: THREE.ShaderMaterial;
    plumeMat: THREE.ShaderMaterial;
    groundMat: THREE.ShaderMaterial;
  }> = [];
  private assassinGlbPool: AssassinSkillVfxPool;
  private shadowCloneManager: ShadowCloneManager;
  private direWolfBite: DireWolfAvatarBite;

  // Static pre-allocated PointLights (prevents ALL Three.js shader recompilation freezes!)
  private skillLights: THREE.PointLight[] = [];
  private skillLightDecay: number[] = [0, 0, 0, 0, 0, 0];
  private lightCursor = 0;

  // Shared cached geometries (created ONCE at startup — zero mid-combat geometry building!)
  private unitRunePlaneGeo: THREE.PlaneGeometry;
  private unitQuadGeo: THREE.PlaneGeometry;
  private spearShaftGeo: THREE.CylinderGeometry;
  private spearHeadGeo: THREE.ConeGeometry;
  private skyArrowShaftGeo: THREE.CylinderGeometry;
  private skyArrowHeadGeo: THREE.ConeGeometry;
  private shieldBackGeo: THREE.ExtrudeGeometry;
  private shieldFaceGeo: THREE.BoxGeometry;
  private shieldCrossVGeo: THREE.BoxGeometry;
  private shieldCrossHGeo: THREE.BoxGeometry;
  private waveOuterGeo: THREE.RingGeometry;
  private waveCoreGeo: THREE.RingGeometry;
  private godBladeGeo: THREE.ConeGeometry;
  private godRidgeGeo: THREE.BoxGeometry;
  private godGuardGeo: THREE.BoxGeometry;
  private godHiltGeo: THREE.CylinderGeometry;
  private godPommelGeo: THREE.OctahedronGeometry;
  private godArrowHeadGeo: THREE.ConeGeometry;
  private godArrowCollarGeo: THREE.CylinderGeometry;
  private godArrowShaftGeo: THREE.CylinderGeometry;
  private godArrowFletchGeo: THREE.BoxGeometry;

  // Shared reusable materials
  private waveMat: THREE.ShaderMaterial;
  private waveOuterMat: THREE.ShaderMaterial;
  private spearShaftMat: THREE.MeshStandardMaterial;
  private spearHeadMat: THREE.MeshStandardMaterial;
  private goldMat: THREE.MeshStandardMaterial;
  private silverMat: THREE.MeshStandardMaterial;
  private divineBladeMat: THREE.MeshStandardMaterial;
  private shieldWoodMat: THREE.MeshStandardMaterial;
  private shieldSteelMat: THREE.MeshStandardMaterial;
  private shieldBronzeMat: THREE.MeshStandardMaterial;
  private prewarmGroup: THREE.Group;

  constructor(scene: THREE.Scene, textures: ProceduralTexturePack) {
    this.scene = scene;
    this.textures = textures;
    this.assassinGlbPool = new AssassinSkillVfxPool(scene);
    this.shadowCloneManager = new ShadowCloneManager(scene);
    this.direWolfBite = new DireWolfAvatarBite(scene);

    // 6 permanent zero-shadow PointLights for diffused atmospheric skill VFX lighting (never added/removed mid-game)
    for (let i = 0; i < 6; i++) {
      const pt = new THREE.PointLight(0x38bdf8, 0, 26, 1.52);
      pt.castShadow = false;
      this.scene.add(pt);
      this.skillLights.push(pt);
    }

    // Shared geometries
    this.unitRunePlaneGeo = new THREE.PlaneGeometry(1, 1);
    this.unitRunePlaneGeo.rotateX(-Math.PI * 0.5);

    this.unitQuadGeo = new THREE.PlaneGeometry(1, 1);

    this.spearShaftGeo = new THREE.CylinderGeometry(0.032, 0.045, 2.2, 8);
    this.spearHeadGeo = new THREE.ConeGeometry(0.11, 0.42, 4);

    this.skyArrowShaftGeo = new THREE.CylinderGeometry(0.032, 0.038, 1.45, 8);
    this.skyArrowHeadGeo = new THREE.ConeGeometry(0.11, 0.36, 4);

    const shieldShape = new THREE.Shape();
    const hw = 0.26;
    const hh = 0.38;
    shieldShape.moveTo(-hw, hh * 0.85);
    shieldShape.quadraticCurveTo(0, hh * 1.05, hw, hh * 0.85);
    shieldShape.lineTo(hw * 0.96, hh * 0.1);
    shieldShape.quadraticCurveTo(hw * 0.82, -hh * 0.55, 0, -hh);
    shieldShape.quadraticCurveTo(-hw * 0.82, -hh * 0.55, -hw * 0.96, hh * 0.1);
    shieldShape.closePath();
    this.shieldBackGeo = new THREE.ExtrudeGeometry(shieldShape, {
      depth: 0.025,
      bevelEnabled: true,
      bevelSize: 0.008,
      bevelThickness: 0.008,
      bevelSegments: 1,
    });
    this.shieldFaceGeo = new THREE.BoxGeometry(0.4, 0.56, 0.032);
    this.shieldCrossVGeo = new THREE.BoxGeometry(0.065, 0.52, 0.045);
    this.shieldCrossHGeo = new THREE.BoxGeometry(0.34, 0.065, 0.045);

    this.waveOuterGeo = new THREE.RingGeometry(0.95, 1.95, 24, 1, -Math.PI * 0.42, Math.PI * 0.84);
    this.waveCoreGeo = new THREE.RingGeometry(1.18, 1.72, 24, 1, -Math.PI * 0.36, Math.PI * 0.72);

    this.godBladeGeo = new THREE.ConeGeometry(0.56, 6.2, 4);
    this.godBladeGeo.scale(1.4, 1, 0.28);
    this.godBladeGeo.rotateX(Math.PI);
    this.godRidgeGeo = new THREE.BoxGeometry(0.22, 5.2, 0.14);
    this.godGuardGeo = new THREE.BoxGeometry(2.6, 0.34, 0.48);
    this.godHiltGeo = new THREE.CylinderGeometry(0.14, 0.17, 1.55, 10);
    this.godPommelGeo = new THREE.OctahedronGeometry(0.32, 0);

    this.godArrowHeadGeo = new THREE.ConeGeometry(0.62, 1.65, 4);
    this.godArrowHeadGeo.scale(1.25, 1, 0.55);
    this.godArrowHeadGeo.rotateX(Math.PI);
    this.godArrowCollarGeo = new THREE.CylinderGeometry(0.28, 0.38, 0.35, 8);
    this.godArrowShaftGeo = new THREE.CylinderGeometry(0.11, 0.14, 4.6, 10);
    this.godArrowFletchGeo = new THREE.BoxGeometry(0.06, 1.35, 0.52);

    // Shared luminous crescent materials (deep saturated tones)
    this.waveMat = createCrescentArcShader(0x0284c7, 0.9, 1.18, 1.72, Math.PI * 0.36, false, true);
    this.waveOuterMat = createCrescentArcShader(0x0369a1, 0.8, 0.95, 1.95, Math.PI * 0.42, false, false);
    this.spearShaftMat = new THREE.MeshStandardMaterial({
      color: 0x0e7490,
      emissive: 0x0369a1,
      emissiveIntensity: 0.95,
      roughness: 0.24,
      metalness: 0.84,
    });
    this.spearHeadMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.25,
      roughness: 0.16,
      metalness: 0.9,
    });
    this.goldMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      emissive: 0x92400e,
      emissiveIntensity: 0.48,
      roughness: 0.26,
      metalness: 0.9,
    });
    this.silverMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      emissive: 0x0369a1,
      emissiveIntensity: 0.52,
      roughness: 0.18,
      metalness: 0.92,
    });
    this.divineBladeMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 1.15,
      roughness: 0.16,
      metalness: 0.88,
    });
    this.shieldWoodMat = new THREE.MeshStandardMaterial({
      map: textures.shieldWood,
      color: 0x9e714c,
      roughness: 0.75,
    });
    this.shieldSteelMat = new THREE.MeshStandardMaterial({
      map: textures.shieldFiligree,
      color: 0xaab4c0,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.35,
      roughness: 0.3,
      metalness: 0.8,
    });
    this.shieldBronzeMat = new THREE.MeshStandardMaterial({
      color: 0xd4a654,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.3,
      metalness: 0.85,
    });

    this.dsRingGeo = new THREE.RingGeometry(0.62, 1.0, 28);
    this.dsRingGeo.rotateX(-Math.PI * 0.5);
    this.dsCrossGeo = new THREE.PlaneGeometry(1.8, 0.22);

    this.slashCrescentOuterGeo = new THREE.RingGeometry(0.92, 1.88, 28, 1, -Math.PI * 0.52, Math.PI * 1.04);
    this.slashCrescentOuterGeo.rotateX(-Math.PI * 0.5);
    this.slashCrescentCoreGeo = new THREE.RingGeometry(1.16, 1.62, 28, 1, -Math.PI * 0.44, Math.PI * 0.88);
    this.slashCrescentCoreGeo.rotateX(-Math.PI * 0.5);

    this.vortexBandGeo = new THREE.CylinderGeometry(1.08, 0.72, 0.75, 24, 1, true);
    this.fissureBeamGeo = new THREE.PlaneGeometry(2.8, 0.34);
    this.fissureBeamGeo.rotateX(-Math.PI * 0.5);
    this.mageOrbCoreGeo = new THREE.OctahedronGeometry(0.19, 1);
    this.mageOrbShellGeo = new THREE.SphereGeometry(0.35, 16, 12);
    this.mageOrbGyroGeo = new THREE.TorusGeometry(0.4, 0.026, 8, 28);
    this.mageLanceConeGeo = new THREE.ConeGeometry(0.28, 2.15, 4);
    this.mageLanceConeGeo.rotateX(Math.PI * 0.5);
    this.mageLanceSheathGeo = new THREE.CylinderGeometry(0.08, 0.24, 1.38, 8, 1, true);
    this.mageLanceSheathGeo.rotateX(Math.PI * 0.5);
    this.mageNovaSphereGeo = new THREE.SphereGeometry(1.0, 22, 16);
    this.mageNovaCoreGeo = new THREE.OctahedronGeometry(0.56, 1);
    this.mageNovaTorusGeo = new THREE.TorusGeometry(1.04, 0.036, 8, 36);
    this.mageNovaSpireGeo = new THREE.CylinderGeometry(0.18, 0.94, 2.55, 12, 1, true);
    this.mageMeteorRockGeo = new THREE.DodecahedronGeometry(0.44, 1);
    this.mageMeteorCrystalGeo = new THREE.OctahedronGeometry(0.68, 0);
    this.mageMeteorTailGeo = new THREE.ConeGeometry(0.48, 2.8, 6, 1, true);
    this.wolfShadowBodyGeo = new THREE.ConeGeometry(0.62, 1.85, 6);
    this.wolfShadowEarGeo = new THREE.ConeGeometry(0.16, 0.56, 4);
    this.wolfShadowEyeGeo = new THREE.BoxGeometry(0.14, 0.045, 0.08);
    this.bloodMoonArcGeo = new THREE.PlaneGeometry(5.1, 5.1);

    // Curved spatial-tear blade plane for Black-Red Dimensional Rift Claw slashes
    this.dimClawGeo = new THREE.PlaneGeometry(1.65, 0.34, 16, 2);
    const dimPos = this.dimClawGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < dimPos.count; i++) {
      const x = dimPos.getX(i);
      const y = dimPos.getY(i);
      const normX = x / 0.825;
      // Curve arc slightly toward attacker and arch cleanly like curved talon rifts
      const curveY = (1 - normX * normX) * 0.14;
      const curveZ = -normX * normX * 0.18;
      dimPos.setXYZ(i, x, y + curveY, curveZ);
    }
    dimPos.needsUpdate = true;
    this.dimClawGeo.computeVertexNormals();

    this.shadowSmokeTex = createShadowSmokeTexture();
    this.shadowBlinkSphereGeo = new THREE.SphereGeometry(0.96, 18, 14);
    this.shadowBlinkDomeGeo = new THREE.CylinderGeometry(0.68, 1.08, 2.35, 20, 4, true);
    this.shadowBlinkDomeGeo.translate(0, 1.15, 0);
    this.shadowBlinkRingGeo = new THREE.PlaneGeometry(3.2, 3.2);
    this.shadowBlinkRingGeo.rotateX(-Math.PI * 0.5);

    this.instSparkGeo = new THREE.OctahedronGeometry(0.11, 0);
    this.instSparkMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.instSparkMesh = new THREE.InstancedMesh(
      this.instSparkGeo,
      this.instSparkMat,
      MAX_INSTANCED_SPARKS,
    );
    this.instSparkMesh.frustumCulled = false;
    this.instSparkMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    _sparkDummyMat.makeScale(0, 0, 0);
    _sparkColor.setHex(0xfbbf24);
    for (let i = 0; i < MAX_INSTANCED_SPARKS; i++) {
      this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
      this.instSparkMesh.setColorAt(i, _sparkColor);
    }
    this.instSparkMesh.instanceMatrix.needsUpdate = true;
    if (this.instSparkMesh.instanceColor) {
      this.instSparkMesh.instanceColor.needsUpdate = true;
    }
    this.scene.add(this.instSparkMesh);

    for (let i = 0; i < 12; i++) {
      this.dsBurstPool.push(this.createDsBurstInstance());
      this.slashArcPool.push(this.createSlashArcInstance());
    }
    for (let i = 0; i < 6; i++) {
      this.vortexPool.push(this.createVortexInstance());
      this.fissurePool.push(this.createFissureInstance());
      this.mageNovaPool.push(this.createMageNovaSlot());
    }
    for (let i = 0; i < 12; i++) {
      this.phantomSwordPool.push(this.createPhantomSwordSlot());
      this.mageOrbPool.push(this.createMageOrbSlot());
      this.mageMeteorPool.push(this.createMageMeteorSlot());
    }

    // Pre-populate lightning bolt pool so first cast uses ready VBOs/materials!
    for (let i = 0; i < 16; i++) {
      this.boltPool.push(this.createBoltInstance());
    }
    for (let i = 0; i < 6; i++) {
      this.shadowBlinkPool.push(this.createShadowBlinkSlot());
    }

    // Tiny hidden warmup cluster so renderer.compile compiles all skill shader variants at startup
    this.prewarmGroup = new THREE.Group();
    this.prewarmGroup.scale.setScalar(0.0001);
    this.prewarmGroup.position.set(0, -50, 0);
    const dummyMatRune = new THREE.MeshBasicMaterial({
      map: textures.magicRuneRing,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummyMatFeather = new THREE.MeshBasicMaterial({
      map: textures.featherVane,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummySpriteMat = new THREE.SpriteMaterial({
      map: textures.sparkSprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const dummySoftGlowMat = new THREE.SpriteMaterial({
      map: textures.softGlowSprite,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.prewarmGroup.add(
      new THREE.Mesh(this.unitQuadGeo, this.waveMat),
      new THREE.Mesh(this.unitQuadGeo, this.waveOuterMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearShaftMat),
      new THREE.Mesh(this.unitQuadGeo, this.spearHeadMat),
      new THREE.Mesh(this.unitQuadGeo, this.goldMat),
      new THREE.Mesh(this.unitQuadGeo, this.silverMat),
      new THREE.Mesh(this.unitQuadGeo, this.divineBladeMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldWoodMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldSteelMat),
      new THREE.Mesh(this.unitQuadGeo, this.shieldBronzeMat),
      new THREE.Mesh(this.dsRingGeo, this.instSparkMat),
      new THREE.Mesh(this.unitRunePlaneGeo, dummyMatRune),
      new THREE.Mesh(this.unitQuadGeo, dummyMatFeather),
      new THREE.Mesh(this.unitQuadGeo, this.boltPool[0].matGlow),
      new THREE.Mesh(this.slashCrescentOuterGeo, this.slashArcPool[0].outerMat),
      new THREE.Mesh(this.vortexBandGeo, this.vortexPool[0].bandMats[0]),
      new THREE.Mesh(this.fissureBeamGeo, this.fissurePool[0].mainMat),
      new THREE.Mesh(this.dsRingGeo, this.dsBurstPool[0].ringMat),
      new THREE.Mesh(this.dsCrossGeo, this.dsBurstPool[0].crossMat),
      new THREE.Mesh(this.mageOrbShellGeo, this.mageOrbPool[0].shellMat),
      new THREE.Mesh(this.mageNovaSpireGeo, this.mageNovaPool[0].spireMat),
      new THREE.Sprite(dummySpriteMat),
      new THREE.Sprite(dummySoftGlowMat),
    );
    this.scene.add(this.prewarmGroup);
  }

  public finishPrewarm(): void {
    if (this.prewarmGroup.parent) {
      this.scene.remove(this.prewarmGroup);
      this.prewarmGroup.traverse((o) => {
        if ((o instanceof THREE.Mesh || o instanceof THREE.Sprite) && o.material instanceof THREE.Material) {
          if (
            o.material !== this.waveMat &&
            o.material !== this.waveOuterMat &&
            o.material !== this.spearShaftMat &&
            o.material !== this.spearHeadMat &&
            o.material !== this.goldMat &&
            o.material !== this.silverMat &&
            o.material !== this.divineBladeMat &&
            o.material !== this.shieldWoodMat &&
            o.material !== this.shieldSteelMat &&
            o.material !== this.shieldBronzeMat &&
            o.material !== this.instSparkMat &&
            o.material !== this.boltPool[0]?.matGlow &&
            o.material !== this.slashArcPool[0]?.outerMat &&
            o.material !== this.vortexPool[0]?.bandMats[0] &&
            o.material !== this.fissurePool[0]?.mainMat &&
            o.material !== this.dsBurstPool[0]?.ringMat &&
            o.material !== this.dsBurstPool[0]?.crossMat &&
            o.material !== this.mageOrbPool[0]?.shellMat &&
            o.material !== this.mageNovaPool[0]?.spireMat
          ) {
            o.material.dispose();
          }
        }
      });
    }
  }

  public setQuality(quality: QualityLevel): void {
    this.quality = quality;
    this.shadowCloneManager.setQuality(quality);
    this.direWolfBite.setQuality(quality);
  }

  public spawnSoftGlowFlash(
    pos: THREE.Vector3,
    colorHex: number,
    scale = 2.4,
    maxAge = 0.34,
    opacity = 0.45,
  ): void {
    const maxFlashes = this.quality === 'low' ? 8 : this.quality === 'medium' ? 14 : 22;
    if (this.glowFlashes.length >= maxFlashes) {
      const oldest = this.glowFlashes.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        if (this.glowFlashPool.length < 24) {
          this.glowFlashPool.push({ sprite: oldest.sprite, mat: oldest.mat });
        } else {
          oldest.mat.dispose();
        }
      }
    }
    let slot = this.glowFlashPool.pop();
    if (!slot) {
      const mat = new THREE.SpriteMaterial({
        map: this.textures.softGlowSprite,
        color: colorHex,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.frustumCulled = false;
      slot = { sprite, mat };
    }
    slot.mat.color.setHex(colorHex);
    slot.mat.opacity = opacity;
    slot.sprite.position.copy(pos);
    slot.sprite.scale.setScalar(scale * 0.62);
    this.scene.add(slot.sprite);
    this.glowFlashes.push({
      ...slot,
      age: 0,
      maxAge,
      startScale: scale * 0.62,
      endScale: scale * 1.28,
      baseOpacity: opacity,
    });
  }

  private flashSkillLight(pos: THREE.Vector3, colorHex: number, intensity: number, distance = 20): void {
    if (this.quality === 'low') return;
    const idx = this.lightCursor;
    this.lightCursor = (this.lightCursor + 1) % this.skillLights.length;
    const pt = this.skillLights[idx];
    const clampedIntensity = Math.min(intensity * 0.68, 6.2);
    pt.position.copy(pos);
    pt.color.setHex(colorHex);
    pt.distance = Math.max(distance, 19);
    pt.intensity = clampedIntensity;
    this.skillLightDecay[idx] = clampedIntensity * 2.25;
    this.spawnSoftGlowFlash(pos, colorHex, Math.max(2.4, distance * 0.18), 0.34, 0.22);
  }

  private createBoltInstance(): TransientBolt {
    const geoCore = createDynamicBoltGeometry();
    const geoGlow = createDynamicBoltGeometry();
    const matCore = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGlow = createSoftBoltGlowShader(0x38bdf8);
    const meshCore = new THREE.Mesh(geoCore, matCore);
    const meshGlow = new THREE.Mesh(geoGlow, matGlow);
    meshCore.frustumCulled = false;
    meshGlow.frustumCulled = false;

    return {
      meshCore,
      meshGlow,
      matCore,
      matGlow,
      age: 0,
      maxAge: 0.26,
      start: new THREE.Vector3(),
      end: new THREE.Vector3(),
      jag: 0.34,
      width: 0.045,
      branches: 2,
      segments: 10,
      reseedTimer: 0.05,
    };
  }

  private acquireBoltInstance(): TransientBolt {
    return this.boltPool.pop() ?? this.createBoltInstance();
  }

  private recycleBolt(b: TransientBolt): void {
    this.scene.remove(b.meshCore, b.meshGlow);
    b.meshCore.visible = true;
    b.meshGlow.visible = true;
    if (this.boltPool.length < 60) {
      this.boltPool.push(b);
    } else {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
  }

  public spawnLightningBolt(
    start: THREE.Vector3,
    end: THREE.Vector3,
    opts?: {
      maxAge?: number;
      jag?: number;
      width?: number;
      branches?: number;
      glowHex?: number;
      withLight?: boolean;
      segments?: number;
    },
  ): void {
    const maxBolts = this.quality === 'low' ? 12 : this.quality === 'medium' ? 22 : 36;
    if (this.bolts.length >= maxBolts) {
      const oldest = this.bolts.shift();
      if (oldest) this.recycleBolt(oldest);
    }

    const b = this.boltPool.pop() ?? this.createBoltInstance();
    const maxAge = opts?.maxAge ?? 0.26;
    const jag = opts?.jag ?? 0.34;
    const width = opts?.width ?? 0.045;
    const rawBranches = opts?.branches ?? 2;
    const branches =
      this.quality === 'low' ? 0 : this.quality === 'medium' ? Math.min(1, rawBranches) : rawBranches;
    const glowHex = opts?.glowHex ?? 0x38bdf8;
    const rawSegs = opts?.segments ?? 12;
    const segments =
      this.quality === 'low'
        ? Math.max(5, Math.round(rawSegs * 0.5))
        : this.quality === 'medium'
          ? Math.max(7, Math.round(rawSegs * 0.75))
          : rawSegs;

    b.age = 0;
    b.maxAge = maxAge;
    b.start.copy(start);
    b.end.copy(end);
    b.jag = jag;
    b.width = width;
    b.branches = branches;
    b.segments = segments;
    b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
    b.matCore.color.setHex(glowHex).lerp(_sparkColor.setHex(0xe2e8f0), 0.22);
    b.matCore.opacity = 0.9;
    b.matGlow.uniforms.uColor.value.setHex(glowHex);
    b.matGlow.uniforms.uOpacity.value = 0.88;

    const seed = Math.random() * 100;
    populateBoltGeometry(b.meshCore.geometry, start, end, segments, jag, width * 0.50, branches, seed);
    populateBoltGeometry(b.meshGlow.geometry, start, end, segments, jag, width * 2.15, branches, seed);

    this.scene.add(b.meshGlow, b.meshCore);

    if (opts?.withLight) {
      _vMid.lerpVectors(start, end, 0.72);
      this.flashSkillLight(_vMid, glowHex, 8.5, 16);
    }

    this.bolts.push(b);
  }

  /**
   * Transformed-form basic attack VFX: forked electric purple lightning arcs emitted organically
   * from the attacking hand toward the enemy (or forward aim point).
   */
  public spawnTransformedHandLightning(
    handOrigin: THREE.Vector3,
    targetPos: THREE.Vector3,
    opts?: {
      strands?: number;
      width?: number;
      maxAge?: number;
      withImpactFlash?: boolean;
    },
  ): void {
    const dist = Math.max(0.4, handOrigin.distanceTo(targetPos));
    const strands = this.quality === 'low' ? 1 : (opts?.strands ?? 2);
    const width = opts?.width ?? 0.04;
    const maxAge = opts?.maxAge ?? 0.24;
    const segments = THREE.MathUtils.clamp(Math.round(dist * 1.45), 7, 14);
    const jag = THREE.MathUtils.clamp(dist * 0.088, 0.16, 0.5);
    const palette = [0x6d28d9, 0x9333ea, 0x4c1d95];

    this.spawnSoftGlowFlash(handOrigin, 0x7e22ce, 1.25, 0.2, 0.42);

    for (let s = 0; s < strands; s++) {
      const startPt =
        s === 0
          ? _vA.copy(handOrigin)
          : _vA.set(
              handOrigin.x + (Math.random() - 0.5) * 0.08,
              handOrigin.y + (Math.random() - 0.5) * 0.08,
              handOrigin.z + (Math.random() - 0.5) * 0.08,
            );
      const endPt =
        s === 0
          ? _vB.copy(targetPos)
          : _vB.set(
              targetPos.x + (Math.random() - 0.5) * 0.22,
              targetPos.y + (Math.random() - 0.5) * 0.22,
              targetPos.z + (Math.random() - 0.5) * 0.22,
            );
      this.spawnLightningBolt(startPt, endPt, {
        maxAge: maxAge + s * 0.03,
        jag: jag * (s === 0 ? 1.0 : 1.24),
        width: s === 0 ? width : width * 0.76,
        branches: s === 0 ? 2 : 1,
        segments,
        glowHex: palette[s % palette.length],
        withLight: false,
      });
    }

    if (opts?.withImpactFlash !== false) {
      this.spawnSoftGlowFlash(targetPos, 0x7e22ce, 1.8, 0.26, 0.46);
      this.spawnInstancedSparks(targetPos, 11, 0xa21caf, 6.8, 0.96);
      this.flashSkillLight(targetPos, 0x7e22ce, 5.8, 14);
    }
  }

  public spawnRadialLightningBurst(
    center: THREE.Vector3,
    radius: number,
    boltCount = 10,
    glowHex = 0x38bdf8,
  ): void {
    const scaledBolts =
      this.quality === 'low'
        ? Math.max(3, Math.round(boltCount * 0.45))
        : this.quality === 'medium'
          ? Math.max(5, Math.round(boltCount * 0.7))
          : boltCount;
    for (let i = 0; i < scaledBolts; i++) {
      const ang = (i / scaledBolts) * Math.PI * 2 + (Math.random() - 0.5) * 0.25;
      const elev = (Math.random() - 0.25) * 0.55;
      const r = radius * (0.72 + Math.random() * 0.38);
      _vEnd.set(
        center.x + Math.cos(ang) * r,
        Math.max(center.y - 0.5, center.y + elev * radius * 0.45),
        center.z + Math.sin(ang) * r,
      );
      this.spawnLightningBolt(center, _vEnd, {
        maxAge: 0.34,
        jag: 0.38,
        width: 0.052,
        branches: 2,
        glowHex,
        withLight: i === 0,
      });
    }
  }

  /** Normal Sword Skill 2: Throw Phantom Lightning Blade Vortex + Live Tether Pull (uses swordaura.glb) */
  public launchShieldBoomerang(
    startPos: THREE.Vector3,
    apexPos: THREE.Vector3,
    opts?: SkillSpawnContextOpts,
  ): void {
    const group = new THREE.Group();
    const bladeContainer = new THREE.Group();
    const extraMats: THREE.MeshStandardMaterial[] = [];
    const swordParts = getSwordAuraSkillParts();

    if (swordParts.length > 0) {
      const built = createSkillGlbGroup(swordParts, 0x0284c7, 1.35);
      built.group.scale.setScalar(0.86);
      // Normalized swordaura spans y: [0..1.85]; shift -0.92 along blade axis so it spins cleanly around its center
      built.group.position.set(0, -0.8, 0);
      bladeContainer.add(built.group);
      bladeContainer.rotation.x = Math.PI * 0.5;
      extraMats.push(...built.mats);
    } else {
      bladeContainer.scale.setScalar(0.16);
      bladeContainer.rotation.x = Math.PI * 0.5;
      bladeContainer.position.z = -0.35;
      const blade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
      blade.position.y = 3.1;
      const coreRidge = new THREE.Mesh(this.godRidgeGeo, this.silverMat);
      coreRidge.position.y = 3.5;
      const guard = new THREE.Mesh(this.godGuardGeo, this.goldMat);
      guard.position.y = 6.25;
      const hilt = new THREE.Mesh(this.godHiltGeo, this.goldMat);
      hilt.position.y = 7.1;
      const pommel = new THREE.Mesh(this.godPommelGeo, this.spearHeadMat);
      pommel.position.y = 7.95;
      bladeContainer.add(blade, coreRidge, guard, hilt, pommel);
    }

    const spinRing = new THREE.Mesh(this.waveCoreGeo, this.waveMat);
    spinRing.rotation.x = Math.PI * 0.5;
    spinRing.scale.setScalar(0.68);
    const outerHalo = new THREE.Mesh(this.waveOuterGeo, this.waveOuterMat);
    outerHalo.rotation.x = Math.PI * 0.5;
    outerHalo.rotation.z = Math.PI;
    outerHalo.scale.setScalar(0.72);
    group.add(bladeContainer, spinRing, outerHalo);
    group.position.copy(startPos);
    this.scene.add(group);

    const tetherA = this.acquireBoltInstance();
    tetherA.matCore.opacity = 0.88;
    tetherA.matGlow.uniforms.uColor.value.setHex(0x0284c7);
    tetherA.matGlow.uniforms.uOpacity.value = 0.82;
    tetherA.meshCore.geometry.setDrawRange(0, 0);
    tetherA.meshGlow.geometry.setDrawRange(0, 0);

    const tetherB = this.acquireBoltInstance();
    tetherB.matCore.opacity = 0.78;
    tetherB.matGlow.uniforms.uColor.value.setHex(0x0369a1);
    tetherB.matGlow.uniforms.uOpacity.value = 0.58;
    tetherB.meshCore.geometry.setDrawRange(0, 0);
    tetherB.meshGlow.geometry.setDrawRange(0, 0);

    this.scene.add(tetherA.meshGlow, tetherA.meshCore, tetherB.meshCore);

    this.flashSkillLight(startPos, 0x0284c7, 5.4, 11);

    this.boomerangs.push({
      group,
      tetherA,
      tetherB,
      mats: extraMats,
      pos: startPos.clone(),
      startPos: startPos.clone(),
      apexPos: apexPos.clone(),
      age: 0,
      outboundDur: 0.38,
      returnDur: 0.46,
      outboundHitSet: new Set(),
      returnHitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
      getLeftHandPos: opts?.getLeftHandPos,
      onReturned: opts?.onReturned,
    });
  }

  /** Giant Flying Sword Energy Wave + Gliding swordaura.glb Blade */
  public launchSwordWave(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    opts?: { visualOnly?: boolean; outerHex?: number; coreHex?: number; maxRange?: number },
  ): void {
    const outerHex = opts?.outerHex ?? 0x0369a1;
    const coreHex = opts?.coreHex ?? 0x0ea5e9;
    const hasCustomTint = opts?.outerHex !== undefined || opts?.coreHex !== undefined;
    const outerMat = hasCustomTint
      ? createCrescentArcShader(outerHex, 0.82, 0.95, 1.95, Math.PI * 0.42, false, false)
      : this.waveOuterMat;
    const coreMat = hasCustomTint
      ? createCrescentArcShader(coreHex, 0.98, 1.18, 1.72, Math.PI * 0.36, false, true)
      : this.waveMat;

    const group = new THREE.Group();
    const crescentOuter = new THREE.Mesh(this.waveOuterGeo, outerMat);
    crescentOuter.rotation.x = Math.PI * 0.5;
    crescentOuter.rotation.z = -Math.PI * 0.5;
    group.add(crescentOuter);

    const crescentCore = new THREE.Mesh(this.waveCoreGeo, coreMat);
    crescentCore.rotation.x = Math.PI * 0.5;
    crescentCore.rotation.z = -Math.PI * 0.5;
    group.add(crescentCore);

    const fin = new THREE.Mesh(this.waveCoreGeo, outerMat);
    fin.rotation.set(Math.PI * 0.32, 0, -Math.PI * 0.5);
    fin.scale.setScalar(0.82);
    group.add(fin);

    const extraMats: THREE.MeshStandardMaterial[] = [];
    const swordParts = getSwordAuraSkillParts();
    if (swordParts.length > 0) {
      const built = createSkillGlbGroup(swordParts, outerHex, 1.6);
      built.group.scale.setScalar(1.08);
      // Point blade forward along +Z sweeping edgewise inside the crescent wave
      built.group.rotation.set(Math.PI * 0.5, 0, Math.PI * 0.25);
      built.group.position.set(0, 0.15, -0.65);
      group.add(built.group);
      extraMats.push(...built.mats);
    }

    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    group.position.copy(origin);
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);

    this.scene.add(group);
    this.flashSkillLight(origin, outerHex, 6.5, 11);

    this.swordWaves.push({
      group,
      origin: origin.clone(),
      maxRange: Math.max(2, opts?.maxRange ?? 16),
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(23.5),
      age: 0,
      maxAge: 0.92,
      hitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      visualOnly: Boolean(opts?.visualOnly),
      customOuterMat: hasCustomTint ? outerMat : undefined,
      customCoreMat: hasCustomTint ? coreMat : undefined,
      extraMats,
    });
  }

  /** Normal Bow Skill 2: Overhead Spinning Rune Portal + Ground Marker + Falling bowkill.glb Lightning Arrows */
  public spawnSkyArrowRain(
    center: THREE.Vector3,
    targetMonster: DemonMonster | null,
    opts?: { visualOnly?: boolean; aoeRadius?: number },
  ): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x7dd3fc,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(4.6, 1, 4.6);
    runeMesh.position.set(center.x, center.y + 6.6, center.z);
    runeMesh.frustumCulled = false;

    const groundRuneMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    groundRuneMesh.scale.set(3.8, 1, 3.8);
    groundRuneMesh.position.set(center.x, center.y + 0.08, center.z);
    groundRuneMesh.frustumCulled = false;

    this.scene.add(runeMesh, groundRuneMesh);
    this.flashSkillLight(groundRuneMesh.position, 0x38bdf8, 8.8, 16);

    this.arrowRains.push({
      runeMesh,
      groundRuneMesh,
      runeMat,
      targetMonster,
      center: center.clone(),
      aoeRadius: Math.max(1.2, opts?.aoeRadius ?? 3.2),
      age: 0,
      maxAge: 1.55,
      shotsFired: 0,
      fallingArrows: [],
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Normal Bow Skill 3: Ground-Erupting bowkill.glb Lightning Arrows */
  public spawnGroundArrowEruption(center: THREE.Vector3, getSurfaceHeight: (x: number, z: number) => number): void {
    const count = this.quality === 'low' ? 6 : this.quality === 'medium' ? 9 : 12;
    const innerRingCount = Math.max(2, Math.floor(count * 0.42));
    const bowKillParts = getBowKillSkillParts();

    for (let i = 0; i < count; i++) {
      const ring = i < innerRingCount ? 0 : 1;
      const idxInRing = ring === 0 ? i : i - innerRingCount;
      const ringCount = ring === 0 ? innerRingCount : count - innerRingCount;
      const ang = (idxInRing / ringCount) * Math.PI * 2 + ring * 0.45;
      const rad = ring === 0 ? 1.75 : 3.75;
      const sx = center.x + Math.cos(ang) * rad;
      const sz = center.z + Math.sin(ang) * rad;
      const sy = getSurfaceHeight(sx, sz);

      const spear = new THREE.Group();
      const mats: THREE.MeshStandardMaterial[] = [];

      if (bowKillParts.length > 0) {
        const built = createSkillGlbGroup(bowKillParts, ring === 0 ? 0x7dd3fc : 0x38bdf8, 1.65);
        built.group.scale.setScalar(2.05);
        // Normalized bowkill tip points +Z; rotateX(-PI/2) points sharp arrowhead straight UP (+Y)
        built.group.rotation.x = -Math.PI * 0.5;
        built.group.position.y = 1.25;
        spear.add(built.group);
        mats.push(...built.mats);
      } else {
        const shaft = new THREE.Mesh(this.spearShaftGeo, this.spearShaftMat);
        shaft.position.y = 1.1;
        const head = new THREE.Mesh(this.spearHeadGeo, this.spearHeadMat);
        head.position.y = 2.32;
        spear.add(shaft, head);
      }

      spear.position.set(sx, sy - 2.3, sz);
      spear.rotation.z = -Math.cos(ang) * 0.16;
      spear.rotation.x = Math.sin(ang) * 0.16;
      this.scene.add(spear);

      this.groundSpears.push({
        mesh: spear,
        mats,
        basePos: new THREE.Vector3(sx, sy, sz),
        maxHeight: 2.1 + (i % 3) * 0.25,
        delay: ring * 0.08 + (idxInRing % 3) * 0.03,
        age: 0,
        maxAge: 0.95,
        erupted: false,
      });
    }
    this.flashSkillLight(center, 0x7dd3fc, 9.6, 17);
  }

  /** Seraph Sword Skill 4 / Dual Judgement & Seraph Bow Skill 2 / Bow Apocalypse: Colossal swordaura.glb or bowkill.glb Sky Drop */
  public spawnGodDrop(
    targetPos: THREE.Vector3,
    isArrow: boolean,
    opts?: { visualOnly?: boolean; aoeRadius?: number },
  ): void {
    const group = new THREE.Group();
    const skyY = targetPos.y + 16.5;
    const extraMats: THREE.MeshStandardMaterial[] = [];

    if (!isArrow) {
      const swordParts = getSwordAuraSkillParts();
      if (swordParts.length > 0) {
        const built = createSkillGlbGroup(swordParts, 0x38bdf8, 1.75);
        // Normalized swordaura has hilt at y=0 and blade tip at y=1.85; flipping PI around X puts tip down at y=0 and hilt up at y=+8.14m
        built.group.scale.setScalar(4.4);
        built.group.rotation.x = Math.PI;
        built.group.position.y = 8.14;
        group.add(built.group);
        extraMats.push(...built.mats);
      } else {
        const blade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
        blade.position.y = 3.1;
        const coreRidge = new THREE.Mesh(this.godRidgeGeo, this.silverMat);
        coreRidge.position.y = 3.5;
        const guard = new THREE.Mesh(this.godGuardGeo, this.goldMat);
        guard.position.y = 6.25;
        const hilt = new THREE.Mesh(this.godHiltGeo, this.goldMat);
        hilt.position.y = 7.1;
        const pommel = new THREE.Mesh(this.godPommelGeo, this.spearHeadMat);
        pommel.position.y = 7.95;
        group.add(blade, coreRidge, guard, hilt, pommel);
      }
    } else {
      const bowKillParts = getBowKillSkillParts();
      if (bowKillParts.length > 0) {
        const built = createSkillGlbGroup(bowKillParts, 0x7dd3fc, 1.8);
        // Normalized bowkill tip is +Z -> rotateX(+PI/2) points tip straight DOWN (-Y); center shaft cleanly above y=0
        built.group.scale.setScalar(6.2);
        built.group.rotation.x = Math.PI * 0.5;
        built.group.position.y = 3.6;
        group.add(built.group);
        extraMats.push(...built.mats);
      } else {
        const head = new THREE.Mesh(this.godArrowHeadGeo, this.spearHeadMat);
        head.position.y = 0.85;
        const collar = new THREE.Mesh(this.godArrowCollarGeo, this.goldMat);
        collar.position.y = 1.7;
        const shaft = new THREE.Mesh(this.godArrowShaftGeo, this.divineBladeMat);
        shaft.position.y = 4.05;
        for (let f = 0; f < 3; f++) {
          const a = (f / 3) * Math.PI * 2;
          const fletch = new THREE.Mesh(this.godArrowFletchGeo, this.goldMat);
          fletch.rotation.y = a;
          fletch.position.set(Math.sin(a) * 0.24, 5.85, Math.cos(a) * 0.24);
          group.add(fletch);
        }
        group.add(head, collar, shaft);
      }
    }

    group.position.set(targetPos.x, skyY, targetPos.z);
    this.scene.add(group);

    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: isArrow ? 0x0284c7 : 0xd97706,
      transparent: true,
      opacity: 0.86,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const groundRuneMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: isArrow ? 0x0369a1 : 0xb45309,
      transparent: true,
      opacity: 0.8,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeSize = isArrow ? 5.8 : 7.0;
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(runeSize, 1, runeSize);
    runeMesh.position.set(targetPos.x, targetPos.y + 13.5, targetPos.z);
    runeMesh.frustumCulled = false;

    const groundRuneMesh = new THREE.Mesh(this.unitRunePlaneGeo, groundRuneMat);
    groundRuneMesh.scale.set(runeSize * 0.82, 1, runeSize * 0.82);
    groundRuneMesh.position.set(targetPos.x, targetPos.y + 0.09, targetPos.z);
    groundRuneMesh.frustumCulled = false;

    this.scene.add(runeMesh, groundRuneMesh);

    this.flashSkillLight(group.position, isArrow ? 0x0284c7 : 0xb45309, 7.2, 16);

    this.godDrops.push({
      group,
      runeMesh,
      groundRuneMesh,
      runeMat,
      groundRuneMat,
      extraMats,
      targetPos: targetPos.clone(),
      aoeRadius: Math.max(2.0, opts?.aoeRadius ?? (isArrow ? 6.5 : 7.2)),
      startY: skyY,
      age: 0,
      impactAge: 0.28,
      maxAge: 1.45,
      impacted: false,
      isArrow,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Radiant Avian / Phoenix Wing Projection behind arrow strike */
  public spawnWingBurst(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    primaryHex = 0x0284c7,
    secondaryHex = 0xd97706,
    scale = 1.0,
  ): void {
    const group = new THREE.Group();
    group.position.copy(origin);
    const dir = _vDir.copy(forwardDir).setY(0).normalize();
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    group.quaternion.copy(_lookQuat);
    group.rotateY(Math.PI);
    group.scale.setScalar(scale);

    const matSky = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: primaryHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const matGold = new THREE.MeshBasicMaterial({
      map: this.textures.featherVane,
      color: secondaryHex,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    for (const side of [-1, 1]) {
      for (let f = 0; f < 6; f++) {
        const feather = new THREE.Mesh(this.unitQuadGeo, f % 2 === 0 ? matSky : matGold);
        feather.scale.set(0.95 - f * 0.08, 2.9 - f * 0.22, 1);
        feather.position.set(side * (1.25 + f * 0.42), 0.35 + f * 0.14, -0.35 - f * 0.12);
        feather.rotation.z = side * (-0.52 - f * 0.16);
        feather.rotation.y = side * -0.22;
        feather.frustumCulled = false;
        group.add(feather);
      }
    }

    this.scene.add(group);
    this.wingBursts.push({
      group,
      matSky,
      matGold,
      age: 0,
      maxAge: 0.72,
    });
  }

  /** Seraph Bow Skill 4: Ground + Sky Rune Circles & Compressing Lightning Prison Cage */
  public spawnLightningCage(
    center: THREE.Vector3,
    groundY: number,
    opts?: { visualOnly?: boolean; maxRadius?: number },
  ): void {
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x0284c7,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const groundRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    groundRune.scale.set(11.2, 1, 11.2);
    groundRune.position.set(center.x, groundY + 0.12, center.z);
    groundRune.frustumCulled = false;

    const skyRune = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    skyRune.scale.set(11.2, 1, 11.2);
    skyRune.position.set(center.x, groundY + 7.4, center.z);
    skyRune.frustumCulled = false;

    this.scene.add(groundRune, skyRune);

    const pillarCount = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
    const pillars: TransientBolt[] = [];
    for (let i = 0; i < pillarCount; i++) {
      const pl = this.acquireBoltInstance();
      pl.matCore.color.setHex(0x0ea5e9);
      pl.matCore.opacity = 0.88;
      pl.matGlow.uniforms.uColor.value.setHex(0x0369a1);
      pl.matGlow.uniforms.uOpacity.value = 0.86;
      pl.meshCore.geometry.setDrawRange(0, 0);
      pl.meshGlow.geometry.setDrawRange(0, 0);
      this.scene.add(pl.meshGlow, pl.meshCore);
      pillars.push(pl);
    }

    _vMid.set(center.x, groundY + 3.5, center.z);
    this.flashSkillLight(_vMid, 0x0369a1, 7.2, 16);

    this.cages.push({
      groundRune,
      skyRune,
      runeMat,
      pillars,
      center: center.clone(),
      maxRadius: Math.max(2.5, opts?.maxRadius ?? 6.8),
      groundY,
      age: 0,
      compressStart: 1.02,
      detonateAge: 1.62,
      maxAge: 2.1,
      tickCount: 0,
      compressSoundPlayed: false,
      detonated: false,
      visualOnly: Boolean(opts?.visualOnly),
    });
  }

  /** Glowing Lightning Hand Aura while character raises weapons skyward */
  public spawnHandChargeAura(
    duration: number,
    useBothHands: boolean,
    opts?: Pick<SkillSpawnContextOpts, 'getLeftHandPos' | 'getRightHandPos'>,
  ): void {
    const group = new THREE.Group();
    const orbMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: 0x0284c7,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const orb = new THREE.Sprite(orbMat);
    orb.scale.setScalar(1.85);
    group.add(orb);

    const bolt = this.acquireBoltInstance();
    bolt.matCore.color.setHex(0x0ea5e9);
    bolt.matCore.opacity = 0.88;
    bolt.matGlow.uniforms.uColor.value.setHex(0x0369a1);
    bolt.matGlow.uniforms.uOpacity.value = 0.86;
    bolt.meshCore.geometry.setDrawRange(0, 0);
    bolt.meshGlow.geometry.setDrawRange(0, 0);
    this.scene.add(group, bolt.meshGlow, bolt.meshCore);

    this.handAuras.push({
      group,
      orbMat,
      bolt,
      useBothHands,
      age: 0,
      maxAge: duration,
      getLeftHandPos: opts?.getLeftHandPos,
      getRightHandPos: opts?.getRightHandPos,
    });
  }

  private createSlashArcInstance() {
    const group = new THREE.Group();
    const outerMat = createCrescentArcShader(0x0369a1, 0.9, 0.92, 1.88, Math.PI * 0.52, true, false);
    const coreMat = createCrescentArcShader(0x0ea5e9, 0.94, 1.16, 1.62, Math.PI * 0.44, true, true);
    const outerMesh = new THREE.Mesh(this.slashCrescentOuterGeo, outerMat);
    const coreMesh = new THREE.Mesh(this.slashCrescentCoreGeo, coreMat);
    coreMesh.position.y = 0.02;
    group.add(outerMesh, coreMesh);
    group.frustumCulled = false;
    return { group, outerMesh, coreMesh, outerMat, coreMat };
  }

  private createVortexInstance() {
    const group = new THREE.Group();
    const bandMeshes: THREE.Mesh[] = [];
    const bandMats: THREE.ShaderMaterial[] = [];
    for (let i = 0; i < 4; i++) {
      const mat = createVortexBandShader(i % 2 === 0 ? 0xb45309 : 0xd97706, i * 1.35);
      const mesh = new THREE.Mesh(this.vortexBandGeo, mat);
      const t = i / 3;
      const rad = 0.7 + t * 0.72;
      mesh.scale.set(rad, 0.85 + t * 0.45, rad);
      mesh.position.y = 0.45 + i * 0.68;
      mesh.rotation.z = (i % 2 === 0 ? 1 : -1) * 0.14;
      mesh.frustumCulled = false;
      group.add(mesh);
      bandMeshes.push(mesh);
      bandMats.push(mat);
    }
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.scale.set(3.2, 1, 3.2);
    runeMesh.position.y = 0.07;
    runeMesh.frustumCulled = false;
    group.add(runeMesh);
    group.frustumCulled = false;
    return { group, bandMeshes, bandMats, runeMesh, runeMat };
  }

  private createFissureInstance() {
    const group = new THREE.Group();
    const mainMat = createSoftBeamShader(0xf43f5e, 0.94, 1.9);
    const edgeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beamA = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamA.rotation.y = Math.PI * 0.25;
    beamA.position.y = 0.05;
    const beamB = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamB.rotation.y = -Math.PI * 0.25;
    beamB.position.y = 0.055;
    const beamC = new THREE.Mesh(this.fissureBeamGeo, mainMat);
    beamC.scale.set(0.75, 1, 0.75);
    beamC.position.y = 0.052;
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, edgeMat);
    runeMesh.scale.set(2.8, 1, 2.8);
    runeMesh.position.y = 0.04;
    group.add(beamA, beamB, beamC, runeMesh);
    group.frustumCulled = false;
    return { group, mainMat, edgeMat, runeMesh };
  }

  public spawnSlashCrescentBurst(
    origin: THREE.Vector3,
    yaw: number,
    pitch: number,
    roll: number,
    outerHex: number,
    coreHex: number,
    startScale = 0.78,
    endScale = 1.65,
    maxAge = 0.28,
    sweepSpeed = 7.5,
  ): void {
    const inst = this.slashArcPool.pop() ?? this.createSlashArcInstance();
    inst.outerMat.uniforms.uColor.value.setHex(outerHex);
    inst.coreMat.uniforms.uColor.value.setHex(coreHex);
    inst.outerMat.uniforms.uOpacity.value = 0.95;
    inst.coreMat.uniforms.uOpacity.value = 1.0;
    inst.group.position.copy(origin);
    inst.group.rotation.set(pitch, yaw, roll, 'YXZ');
    inst.group.scale.setScalar(startScale);
    inst.outerMesh.rotation.y = -0.55;
    inst.coreMesh.rotation.y = -0.55;
    this.scene.add(inst.group);

    this.slashArcs.push({
      ...inst,
      age: 0,
      maxAge,
      startScale,
      endScale,
      sweepSpeed,
      baseZ: roll,
    });
  }

  public spawnVortexCyclone(
    center: THREE.Vector3,
    groundY: number,
    outerHex: number,
    coreHex: number,
    radius = 2.4,
    height = 1.15,
    spinDir = 1,
    maxAge = 0.72,
  ): void {
    const inst = this.vortexPool.pop() ?? this.createVortexInstance();
    for (let i = 0; i < inst.bandMats.length; i++) {
      inst.bandMats[i].uniforms.uColor.value.setHex(i % 2 === 0 ? outerHex : coreHex);
      inst.bandMats[i].uniforms.uOpacity.value = 0.72;
      inst.bandMats[i].uniforms.uTime.value = 0;
    }
    inst.runeMat.color.setHex(outerHex);
    inst.runeMat.opacity = 0.88;
    inst.group.position.set(center.x, groundY + 0.06, center.z);
    inst.group.scale.set(radius * 0.55, height, radius * 0.55);
    this.scene.add(inst.group);

    this.vortexCyclones.push({
      ...inst,
      center: center.clone(),
      groundY,
      age: 0,
      maxAge,
      targetScale: radius * 0.72,
      spinDir,
      sparkTimer: 0,
      sparkHex: coreHex,
    });
  }

  public spawnGroundFissure(
    center: THREE.Vector3,
    yaw: number,
    groundY: number,
    mainHex: number,
    edgeHex: number,
    targetScale = 1.65,
    maxAge = 0.62,
  ): void {
    const inst = this.fissurePool.pop() ?? this.createFissureInstance();
    inst.mainMat.uniforms.uColor.value.setHex(mainHex);
    inst.edgeMat.color.setHex(edgeHex);
    inst.mainMat.uniforms.uOpacity.value = 0.96;
    inst.edgeMat.opacity = 0.88;
    inst.group.position.set(center.x, groundY + 0.05, center.z);
    inst.group.rotation.set(0, yaw, 0);
    inst.group.scale.setScalar(0.35);
    this.scene.add(inst.group);

    this.groundFissures.push({
      ...inst,
      age: 0,
      maxAge,
      targetScale,
    });
  }

  public spawnStarlightBurst(center: THREE.Vector3, groundY: number, _forwardDir: THREE.Vector3): void {
    _vMid.set(center.x, groundY, center.z);
    this.spawnGroundFissure(center, Math.random() * Math.PI, groundY, 0x0369a1, 0x0284c7, 1.85, 0.68);
    this.spawnSlashCrescentBurst(
      _vA.set(center.x, center.y + 0.45, center.z),
      Math.random() * Math.PI,
      0.35,
      0.65,
      0x0369a1,
      0x38bdf8,
      0.7,
      2.3,
      0.36,
      9.0,
    );
    this.spawnSlashCrescentBurst(
      _vA,
      Math.random() * Math.PI,
      -0.35,
      -0.65,
      0xb45309,
      0x0284c7,
      0.7,
      2.1,
      0.36,
      -9.0,
    );
    this.spawnRadialLightningBurst(center, 5.4, 8, 0x0284c7);
    this.spawnInstancedSparks(center, 34, 0xd97706, 10.2, 1.35);
    this.flashSkillLight(center, 0x0284c7, 7.6, 15);
  }

  private createDsBurstInstance() {
    const group = new THREE.Group();
    const ringMat = createRadialRingShader(0xb45309, 0.9, 0.62, 1.0);
    const crossMat = createSoftBeamShader(0x0284c7, 0.88, 2.2);
    const ringMesh = new THREE.Mesh(this.dsRingGeo, ringMat);
    const crossMesh = new THREE.Mesh(this.dsCrossGeo, crossMat);
    const crossMeshB = new THREE.Mesh(this.dsCrossGeo, crossMat);
    crossMeshB.rotation.z = Math.PI * 0.5;
    crossMesh.add(crossMeshB);
    crossMesh.rotation.x = -Math.PI * 0.5;
    crossMesh.position.y = 0.04;
    group.add(ringMesh, crossMesh);
    group.frustumCulled = false;
    return { group, ringMesh, ringMat, crossMesh, crossMat };
  }

  public spawnInstancedSparks(
    origin: THREE.Vector3,
    count: number,
    colorHex: number,
    speed = 7.5,
    sizeScale = 1.0,
  ): void {
    const scaledCount =
      this.quality === 'low'
        ? Math.max(4, Math.round(count * 0.4))
        : this.quality === 'medium'
          ? Math.max(7, Math.round(count * 0.7))
          : count;
    _sparkColor.setHex(colorHex);
    for (let i = 0; i < scaledCount; i++) {
      const slot = this.sparkCursor;
      this.sparkCursor = (this.sparkCursor + 1) % MAX_INSTANCED_SPARKS;
      const ang = Math.random() * Math.PI * 2;
      const elev = 0.25 + Math.random() * 0.85;
      const spd = speed * (0.45 + Math.random() * 0.85);
      this.sparkActive[slot] = 1;
      this.sparkPx[slot] = origin.x + (Math.random() - 0.5) * 0.35;
      this.sparkPy[slot] = origin.y + Math.random() * 0.4;
      this.sparkPz[slot] = origin.z + (Math.random() - 0.5) * 0.35;
      this.sparkVx[slot] = Math.cos(ang) * spd;
      this.sparkVy[slot] = elev * spd * 0.65;
      this.sparkVz[slot] = Math.sin(ang) * spd;
      this.sparkAge[slot] = 0;
      this.sparkMaxAge[slot] = 0.28 + Math.random() * 0.26;
      this.sparkSize[slot] = (0.7 + Math.random() * 0.75) * sizeScale;
      this.instSparkMesh.setColorAt(slot, _sparkColor);
    }
    if (this.instSparkMesh.instanceColor) {
      this.instSparkMesh.instanceColor.needsUpdate = true;
    }
  }

  private createPhantomSwordSlot(): PhantomSwordPoolSlot {
    const root = new THREE.Group();
    const pivot = new THREE.Group();
    const glbGroup = new THREE.Group();
    glbGroup.visible = false;

    const fallbackGroup = new THREE.Group();
    const fBlade = new THREE.Mesh(this.godBladeGeo, this.divineBladeMat);
    fBlade.scale.setScalar(0.28);
    fBlade.rotation.x = Math.PI;
    fBlade.position.y = 0.95;
    fallbackGroup.add(fBlade);

    pivot.add(glbGroup, fallbackGroup);
    root.add(pivot);
    root.frustumCulled = false;

    return {
      root,
      pivot,
      glbGroup,
      glbMats: [],
      glbBuilt: false,
      fallbackGroup,
    };
  }

  private acquirePhantomSwordSlot(emissiveHex: number, intensity: number): PhantomSwordPoolSlot {
    const slot = this.phantomSwordPool.pop() ?? this.createPhantomSwordSlot();
    slot.root.visible = true;
    slot.root.scale.setScalar(1);
    slot.root.rotation.set(0, 0, 0);
    slot.pivot.position.set(0, 0, 0);
    slot.pivot.rotation.set(0, 0, 0);
    slot.pivot.scale.setScalar(1);

    if (!slot.glbBuilt) {
      const parts = getSwordAuraSkillParts();
      if (parts.length > 0) {
        const built = createSkillGlbGroup(parts, emissiveHex, intensity);
        slot.glbGroup.add(built.group);
        slot.glbMats = built.mats;
        slot.glbBuilt = true;
      }
    }

    if (slot.glbBuilt) {
      slot.glbGroup.visible = true;
      slot.fallbackGroup.visible = false;
      for (let i = 0; i < slot.glbMats.length; i++) {
        slot.glbMats[i].emissive.setHex(emissiveHex);
        slot.glbMats[i].emissiveIntensity = intensity;
        slot.glbMats[i].opacity = 1.0;
      }
    } else {
      slot.glbGroup.visible = false;
      slot.fallbackGroup.visible = true;
    }

    return slot;
  }

  /** Pooled sweeping swordaura.glb phantom blade arc */
  public spawnPhantomSwordSlash(
    origin: THREE.Vector3,
    yaw: number,
    pitch: number,
    roll: number,
    emissiveHex = 0x38bdf8,
    startScale = 0.85,
    endScale = 1.38,
    maxAge = 0.32,
    sweepSpeed = 10.5,
  ): void {
    const slot = this.acquirePhantomSwordSlot(emissiveHex, 1.6);
    slot.root.position.copy(origin);
    slot.root.rotation.set(pitch, yaw, roll, 'YXZ');
    slot.root.scale.setScalar(startScale);
    // Point blade outward horizontally along +Z/-X plane so Y rotation sweeps like a giant slash arc
    slot.pivot.rotation.set(Math.PI * 0.5, -0.78, 0, 'YXZ');
    slot.pivot.position.set(0, 0, 0.28);
    this.scene.add(slot.root);

    this.phantomSwords.push({
      ...slot,
      mode: 'sweep',
      age: 0,
      maxAge,
      startScale,
      endScale,
      sweepSpeed,
      startAngle: -0.78,
      orbitRadius: 0,
      orbitHeight: 0,
      anchorPos: origin.clone(),
      dir: new THREE.Vector3(),
      thrustDist: 0,
      plungeDropHeight: 0,
    });
  }

  /** Pooled orbiting ring of glowing swordaura.glb phantom blades around player/vortex */
  public spawnPhantomSwordOrbit(
    center: THREE.Vector3,
    groundY: number,
    emissiveHex = 0xfbbf24,
    bladeCount = 4,
    radius = 2.05,
    spinDir = 1,
    maxAge = 0.68,
    bladeScale = 0.82,
  ): void {
    const count = this.quality === 'low' ? Math.max(2, Math.floor(bladeCount * 0.5)) : bladeCount;
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2;
      const slot = this.acquirePhantomSwordSlot(emissiveHex, 1.65);
      slot.root.position.set(
        center.x + Math.cos(ang) * radius,
        groundY + 0.85 + (i % 2) * 0.25,
        center.z + Math.sin(ang) * radius,
      );
      slot.root.scale.setScalar(bladeScale);
      slot.pivot.rotation.set(Math.PI * 0.38, 0, spinDir * 0.42);
      this.scene.add(slot.root);

      this.phantomSwords.push({
        ...slot,
        mode: 'orbit',
        age: 0,
        maxAge,
        startScale: bladeScale,
        endScale: bladeScale * 1.18,
        sweepSpeed: spinDir * 8.6,
        startAngle: ang,
        orbitRadius: radius,
        orbitHeight: groundY + 0.72 + (i % 2) * 0.24,
        anchorPos: center.clone(),
        dir: new THREE.Vector3(),
        thrustDist: 0,
        plungeDropHeight: 0,
      });
    }
  }

  /** Pooled forward-lunging swordaura.glb pierce projectile phantom blade */
  public spawnPhantomSwordThrust(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    emissiveHex = 0x7dd3fc,
    distance = 5.4,
    scale = 1.15,
    maxAge = 0.34,
  ): void {
    const slot = this.acquirePhantomSwordSlot(emissiveHex, 1.8);
    const dir = _vDir.copy(forwardDir).normalize();
    slot.root.position.copy(origin);
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    slot.root.quaternion.copy(_lookQuat);
    slot.root.rotateY(Math.PI);
    slot.root.scale.setScalar(scale * 0.78);
    // Point blade tip straight along forward (+Z) & spin spirally on thrust
    slot.pivot.rotation.set(Math.PI * 0.5, 0, 0);
    this.scene.add(slot.root);

    this.phantomSwords.push({
      ...slot,
      mode: 'thrust',
      age: 0,
      maxAge,
      startScale: scale * 0.78,
      endScale: scale * 1.25,
      sweepSpeed: 16.0,
      startAngle: 0,
      orbitRadius: 0,
      orbitHeight: 0,
      anchorPos: origin.clone(),
      dir: dir.clone(),
      thrustDist: distance,
      plungeDropHeight: 0,
    });
  }

  /** Pooled sky-to-ground plunging swordaura.glb blade sticking briefly into impact fissure */
  public spawnPhantomSwordPlunge(
    targetPos: THREE.Vector3,
    yaw: number,
    emissiveHex = 0xf43f5e,
    scale = 1.45,
    tiltX = 0.14,
    tiltZ = 0.18,
    maxAge = 0.68,
  ): void {
    const slot = this.acquirePhantomSwordSlot(emissiveHex, 1.85);
    const dropHeight = 5.8;
    slot.root.position.set(targetPos.x, targetPos.y + dropHeight, targetPos.z);
    slot.root.rotation.set(tiltX, yaw, tiltZ, 'YXZ');
    slot.root.scale.setScalar(scale);
    // Flip normalized swordaura tip DOWN (-Y) at y=0
    slot.pivot.rotation.set(Math.PI, 0, 0);
    slot.pivot.position.set(0, 1.85, 0);
    this.scene.add(slot.root);

    this.phantomSwords.push({
      ...slot,
      mode: 'plunge',
      age: 0,
      maxAge,
      startScale: scale,
      endScale: scale * 1.1,
      sweepSpeed: 0,
      startAngle: 0,
      orbitRadius: 0,
      orbitHeight: 0,
      anchorPos: targetPos.clone(),
      dir: new THREE.Vector3(),
      thrustDist: 0,
      plungeDropHeight: dropHeight,
    });
  }

  public spawnDualSwordSkillVfx(
    preset: string,
    beat: string,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    opts?: { visualOnly?: boolean; groundY?: number; beatIndex?: number },
  ): void {
    const groundY = opts?.groundY ?? origin.y - 1.15;
    const yaw = Math.atan2(forwardDir.x, forwardDir.z);
    const beatIdx = opts?.beatIndex ?? 0;

    let ringHex = 0x0284c7;
    let crossHex = 0xb45309;
    let sparkHex = 0xd97706;
    let endScale = 3.1;
    let duration = 0.38;

    if (preset.includes('crimson')) {
      ringHex = 0xbe123c;
      crossHex = 0xd97706;
      sparkHex = 0xe11d48;
      endScale = 4.2;
      duration = 0.44;
    } else if (preset.includes('gold')) {
      ringHex = 0xb45309;
      crossHex = 0xd97706;
      sparkHex = 0xf59e0b;
      endScale = 3.7;
      duration = 0.4;
    } else {
      ringHex = 0x0369a1;
      crossHex = 0x0284c7;
      sparkHex = 0x38bdf8;
    }

    const burst = this.dsBurstPool.pop() ?? this.createDsBurstInstance();
    burst.ringMat.uniforms.uColor.value.setHex(ringHex);
    burst.crossMat.uniforms.uColor.value.setHex(crossHex);
    burst.ringMat.uniforms.uOpacity.value = 0.92;
    burst.crossMat.uniforms.uOpacity.value = 0.88;
    burst.group.position.set(origin.x, groundY + 0.08, origin.z);
    burst.group.scale.setScalar(0.5);
    burst.group.rotation.y = yaw;
    this.scene.add(burst.group);

    this.dsBursts.push({
      ...burst,
      age: 0,
      maxAge: duration,
      startScale: 0.5,
      endScale,
      spinSpeed: preset.includes('cyclone') || preset.includes('vortex') ? 9.2 : 3.0,
      baseOpacity: 0.88,
    });

    const strikePos = _vA.copy(origin).addScaledVector(forwardDir, 0.85);
    strikePos.y = Math.max(groundY + 1.18, origin.y);
    const groundHit = _vC.set(strikePos.x, groundY, strikePos.z);

    if (preset === 'steel_cross_cleave') {
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.25, 0.62, 0x0369a1, 0x38bdf8, 0.72, 1.65, 0.26, 8.5);
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.25, -0.62, 0xb45309, 0xf59e0b, 0.72, 1.65, 0.26, -8.5);
      this.spawnPhantomSwordSlash(strikePos, yaw, 0.24, 0.62, 0x0284c7, 0.88, 1.35, 0.3, 10.5);
      this.spawnPhantomSwordSlash(strikePos, yaw, 0.24, -0.62, 0xd97706, 0.88, 1.35, 0.3, -10.5);
    } else if (preset === 'gold_cyclone_ring') {
      if (beat === 'ds_spin') {
        this.spawnVortexCyclone(origin, groundY, 0xb45309, 0xd97706, 2.25, 1.05, 1, 0.62);
        this.spawnPhantomSwordOrbit(origin, groundY, 0xd97706, 4, 2.0, 1, 0.62, 0.88);
      } else {
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.08, 0.14, 0xd97706, 1.0, 1.48, 0.32, 12.5);
      }
      this.spawnSlashCrescentBurst(strikePos, yaw, 0.08, 0.14, 0xb45309, 0xf59e0b, 0.85, 2.15, 0.32, 11.5);
    } else if (preset === 'steel_gold_pierce') {
      if (beat === 'ds_lunge') {
        this.spawnLightningBolt(origin, _vB.copy(origin).addScaledVector(forwardDir, 4.2), {
          maxAge: 0.22,
          jag: 0.22,
          width: 0.048,
          branches: 2,
          glowHex: 0xd97706,
        });
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.0, Math.PI * 0.5, 0x0369a1, 0x38bdf8, 0.55, 1.45, 0.22, 10.0);
        this.spawnPhantomSwordThrust(origin, forwardDir, 0x0284c7, 5.2, 1.15, 0.3);
      } else {
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.18, 0.45, 0xb45309, 0xf59e0b, 0.8, 1.85, 0.28, 9.0);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.18, -0.45, 0x1e3a8a, 0x0284c7, 0.8, 1.85, 0.28, -9.0);
        this.spawnPhantomSwordThrust(origin, forwardDir, 0xd97706, 4.4, 1.32, 0.34);
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.16, 0.42, 0xd97706, 0.95, 1.42, 0.3, 10.5);
      }
    } else if (preset === 'gold_crimson_flurry') {
      const sideSign = beatIdx % 2 === 0 ? 1 : -1;
      const isImp = beat === 'ds_impact';
      this.spawnSlashCrescentBurst(
        strikePos,
        yaw,
        0.15,
        sideSign * 0.55,
        isImp ? 0x9f1239 : 0xb45309,
        isImp ? 0xe11d48 : 0xf59e0b,
        0.75,
        isImp ? 2.1 : 1.55,
        0.24,
        sideSign * 11.0,
      );
      this.spawnPhantomSwordSlash(
        strikePos,
        yaw,
        0.14,
        sideSign * 0.55,
        isImp ? 0xbe123c : 0xd97706,
        isImp ? 1.05 : 0.84,
        isImp ? 1.52 : 1.24,
        0.26,
        sideSign * 12.5,
      );
      if (isImp) {
        this.spawnPhantomSwordPlunge(groundHit, yaw, 0xbe123c, 1.25, 0.12, 0.14, 0.52);
      }
    } else if (preset === 'crimson_x_fissure') {
      if (beat === 'ds_charge') {
        this.spawnHandChargeAura(0.38, true);
        this.spawnPhantomSwordOrbit(origin, groundY, 0xbe123c, 2, 1.35, -1, 0.42, 0.78);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xbe123c, 0xd97706, 1.85, 0.65);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.35, 0.72, 0x9f1239, 0xe11d48, 0.8, 2.15, 0.32, 9.0);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.35, -0.72, 0xb45309, 0xf59e0b, 0.8, 2.15, 0.32, -9.0);
        this.spawnPhantomSwordPlunge(groundHit, yaw, 0xbe123c, 1.48, 0.24, 0.36, 0.65);
        this.spawnPhantomSwordPlunge(groundHit, yaw, 0xd97706, 1.48, 0.24, -0.36, 0.65);
        this.spawnRadialLightningBurst(strikePos, 4.4, 6, 0xbe123c);
      }
    } else if (preset === 'gold_tempest_vortex') {
      if (beat === 'ds_vortex') {
        const sDir = beatIdx % 2 === 0 ? 1 : -1;
        this.spawnVortexCyclone(origin, groundY, 0xb45309, 0xbe123c, 2.75, 1.25, sDir, 0.55);
        this.spawnPhantomSwordOrbit(origin, groundY, 0xd97706, 5, 2.45, sDir, 0.62, 0.96);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xb45309, 0xbe123c, 1.75, 0.52);
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.1, 0.12, 0xb45309, 0xf59e0b, 0.9, 2.45, 0.34, 12.0);
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.08, 0.12, 0xd97706, 1.1, 1.65, 0.36, 13.0);
      }
    } else if (preset === 'steel_gold_ascension') {
      if (beat === 'ds_upper') {
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.15, Math.PI * 0.48, 0x0369a1, 0x38bdf8, 0.78, 1.9, 0.28, 10.5);
        this.spawnSlashCrescentBurst(strikePos, yaw, -0.15, -Math.PI * 0.48, 0xb45309, 0xf59e0b, 0.78, 1.9, 0.28, -10.5);
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.18, Math.PI * 0.46, 0x0284c7, 0.95, 1.45, 0.32, 12.0);
        this.spawnPhantomSwordSlash(strikePos, yaw, -0.18, -Math.PI * 0.46, 0xd97706, 0.95, 1.45, 0.32, -12.0);
      } else if (beat === 'ds_jump') {
        this.spawnVortexCyclone(origin, groundY, 0x0369a1, 0xd97706, 1.65, 1.4, 1, 0.45);
        this.spawnPhantomSwordOrbit(origin, groundY, 0x0284c7, 3, 1.55, 1, 0.48, 0.82);
      } else {
        this.spawnGroundFissure(origin, yaw, groundY, 0xb45309, 0x0284c7, 1.8, 0.62);
        this.spawnPhantomSwordPlunge(groundHit, yaw, 0xd97706, 1.65, 0.08, 0.1, 0.68);
        this.spawnRadialLightningBurst(strikePos, 4.6, 7, 0xd97706);
      }
    } else if (preset === 'crimson_phantom_barrage') {
      if (beat === 'ds_wave') {
        this.launchSwordWave(strikePos, forwardDir, {
          visualOnly: opts?.visualOnly,
          outerHex: 0x9f1239,
          coreHex: 0xd97706,
        });
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.12, 0.3, 0x9f1239, 0xd97706, 0.9, 2.15, 0.3, 9.5);
        this.spawnPhantomSwordThrust(strikePos, forwardDir, 0xbe123c, 6.2, 1.25, 0.36);
      } else {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.2, sgn * 0.58, 0x9f1239, 0xe11d48, 0.72, 1.72, 0.22, sgn * 12.0);
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.18, sgn * 0.56, 0xbe123c, 0.9, 1.38, 0.26, sgn * 13.5);
      }
    } else if (preset === 'crimson_gold_judgement') {
      if (beat === 'ds_judgement_cast') {
        this.spawnVortexCyclone(origin, groundY, 0x9f1239, 0xb45309, 3.0, 1.45, 1, 0.72);
        this.spawnPhantomSwordOrbit(origin, groundY, 0xbe123c, 6, 2.65, 1, 0.76, 1.02);
        this.spawnHandChargeAura(0.45, true);
      } else if (beat === 'ds_judgement_flurry') {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        this.spawnSlashCrescentBurst(strikePos, yaw, 0.14, sgn * 0.45, 0x9f1239, 0xd97706, 0.95, 2.35, 0.28, sgn * 12.5);
        this.spawnPhantomSwordSlash(strikePos, yaw, 0.14, sgn * 0.45, 0xbe123c, 1.12, 1.72, 0.3, sgn * 14.0);
      } else if (beat === 'ds_judgement_finish') {
        this.spawnGroundFissure(origin, yaw, groundY, 0x9f1239, 0xd97706, 2.35, 0.85);
        this.spawnGodDrop(_vB.set(origin.x, groundY, origin.z), false, { visualOnly: true });
        this.spawnRadialLightningBurst(strikePos, 6.2, 10, 0xbe123c);
        this.spawnInstancedSparks(strikePos, 44, 0xd97706, 11.4, 1.55);
      }
    }

    this.spawnInstancedSparks(
      strikePos,
      preset.includes('judgement') ? 32 : 18,
      sparkHex,
      8.8,
      preset.includes('judgement') ? 1.35 : 1.0,
    );
    this.flashSkillLight(strikePos, ringHex, preset.includes('judgement') ? 7.4 : 5.6, 13);
  }

  private createMageOrbSlot(): MageOrbPoolSlot {
    const group = new THREE.Group();
    const coreMat = createSoftFresnelSphereShader(0x7e22ce, 0.92, 1.5, 0.52);
    const shellMat = createSoftFresnelSphereShader(0x4c1d95, 0.66, 2.35, 0.32);
    const haloMat = createRadialRingShader(0x6d28d9, 0.86, 0.62, 1.0);
    const gyroMat = new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lanceMat = createSoftConeShader(0x3730a3, 0.88, 1.65);
    const glowSpriteMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: 0x581c87,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const coreMesh = new THREE.Mesh(this.mageOrbCoreGeo, coreMat);
    const shellMesh = new THREE.Mesh(this.mageOrbShellGeo, shellMat);
    const haloMesh = new THREE.Mesh(this.dsRingGeo, haloMat);
    haloMesh.rotation.x = Math.PI * 0.5;
    haloMesh.scale.setScalar(0.68);
    const gyroMesh = new THREE.Mesh(this.mageOrbGyroGeo, gyroMat);
    gyroMesh.rotation.set(0.65, 0.4, 0);
    const lanceMesh = new THREE.Mesh(this.mageLanceConeGeo, lanceMat);
    lanceMesh.position.z = 0.25;
    lanceMesh.visible = false;
    const lanceSheathMesh = new THREE.Mesh(this.mageLanceSheathGeo, lanceMat);
    lanceSheathMesh.position.z = -0.35;
    lanceSheathMesh.visible = false;
    const glowSprite = new THREE.Sprite(glowSpriteMat);
    glowSprite.scale.setScalar(1.75);

    group.add(glowSprite, shellMesh, coreMesh, haloMesh, gyroMesh, lanceMesh, lanceSheathMesh);
    group.frustumCulled = false;
    const slot: MageOrbPoolSlot = {
      group,
      coreMesh,
      shellMesh,
      haloMesh,
      gyroMesh,
      lanceMesh,
      lanceSheathMesh,
      glowSprite,
      coreMat,
      shellMat,
      haloMat,
      gyroMat,
      lanceMat,
      glowSpriteMat,
      orbAuraPivot: null,
      orbAuraMats: [],
    };
    this.syncSlotOrbAura(slot, 0.94, 0.94, 0.94, 0, 0xa855f7, 0.92, 0.88);
    return slot;
  }

  private syncSlotOrbAura(
    slot: {
      group: THREE.Group;
      orbAuraPivot: THREE.Group | null;
      orbAuraMats: THREE.MeshStandardMaterial[];
    },
    scaleX: number,
    scaleY: number,
    scaleZ: number,
    yOffset: number,
    colorHex: number,
    emissiveIntensity: number,
    opacity: number,
  ): void {
    if (!slot.orbAuraPivot) {
      const inst = createOrbAuraVfxInstance(colorHex, emissiveIntensity, opacity);
      if (!inst) return;
      const pivot = new THREE.Group();
      pivot.frustumCulled = false;
      pivot.add(inst.group);
      slot.group.add(pivot);
      slot.orbAuraPivot = pivot;
      slot.orbAuraMats = inst.mats;
    }
    slot.orbAuraPivot.visible = true;
    slot.orbAuraPivot.position.set(0, yOffset, 0);
    slot.orbAuraPivot.scale.set(scaleX, scaleY, scaleZ);
    slot.orbAuraPivot.rotation.set(0, 0, 0);
    for (let k = 0; k < slot.orbAuraMats.length; k++) {
      const m = slot.orbAuraMats[k];
      m.emissive.setHex(colorHex);
      m.emissiveIntensity = emissiveIntensity;
      m.opacity = opacity;
    }
  }

  private createMageNovaSlot(): MageNovaPoolSlot {
    const group = new THREE.Group();
    const sphereMat = createSoftFresnelSphereShader(0x4c1d95, 0.56, 2.4, 0.34);
    const innerSphereMat = createSoftFresnelSphereShader(0x7e22ce, 0.76, 1.75, 0.52);
    const spireMat = createSoftConeShader(0x581c87, 0.5, 1.9);
    const gyroMat = new THREE.MeshBasicMaterial({
      color: 0xd97706,
      transparent: true,
      opacity: 0.76,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ringMat = createRadialRingShader(0x7e22ce, 0.9, 0.62, 1.0);
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0xa21caf,
      transparent: true,
      opacity: 0.82,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowSpriteMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: 0x581c87,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const sphereMesh = new THREE.Mesh(this.mageNovaSphereGeo, sphereMat);
    const innerSphereMesh = new THREE.Mesh(this.mageNovaCoreGeo, innerSphereMat);
    const spireMesh = new THREE.Mesh(this.mageNovaSpireGeo, spireMat);
    spireMesh.position.y = 1.25;
    const gyroOuterMesh = new THREE.Mesh(this.mageNovaTorusGeo, gyroMat);
    gyroOuterMesh.position.y = 0.95;
    gyroOuterMesh.rotation.set(0.45, 0, 0.32);
    const gyroInnerMesh = new THREE.Mesh(this.mageNovaTorusGeo, gyroMat);
    gyroInnerMesh.position.y = 0.95;
    gyroInnerMesh.scale.setScalar(0.76);
    gyroInnerMesh.rotation.set(-0.55, 0.7, -0.4);
    const ringMesh = new THREE.Mesh(this.dsRingGeo, ringMat);
    ringMesh.position.y = 0.08;
    ringMesh.scale.setScalar(1.38);
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.position.y = 0.06;
    runeMesh.scale.setScalar(2.45);
    const glowSprite = new THREE.Sprite(glowSpriteMat);
    glowSprite.position.y = 0.95;
    glowSprite.scale.setScalar(3.6);

    group.add(glowSprite, sphereMesh, innerSphereMesh, spireMesh, gyroOuterMesh, gyroInnerMesh, ringMesh, runeMesh);
    group.frustumCulled = false;
    const slot: MageNovaPoolSlot = {
      group,
      sphereMesh,
      innerSphereMesh,
      spireMesh,
      gyroOuterMesh,
      gyroInnerMesh,
      ringMesh,
      runeMesh,
      glowSprite,
      sphereMat,
      innerSphereMat,
      spireMat,
      gyroMat,
      ringMat,
      runeMat,
      glowSpriteMat,
      orbAuraPivot: null,
      orbAuraMats: [],
    };
    this.syncSlotOrbAura(slot, 1.34, 1.34, 1.34, 0.95, 0xa855f7, 0.9, 0.86);
    return slot;
  }

  private createMageMeteorSlot(): MageMeteorPoolSlot {
    const group = new THREE.Group();
    const rockMat = new THREE.MeshStandardMaterial({
      color: 0x2e1065,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.95,
      roughness: 0.36,
      metalness: 0.46,
      transparent: true,
      opacity: 0.96,
    });
    const crystalMat = createSoftFresnelSphereShader(0x9333ea, 0.74, 1.9, 0.4);
    const tailMat = createSoftConeShader(0x6d28d9, 0.62, 1.95);
    const ringMat = createRadialRingShader(0xa21caf, 0.84, 0.62, 1.0);
    const glowSpriteMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: 0x6d28d9,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const rockMesh = new THREE.Mesh(this.mageMeteorRockGeo, rockMat);
    const crystalMesh = new THREE.Mesh(this.mageMeteorCrystalGeo, crystalMat);
    const tailMesh = new THREE.Mesh(this.mageMeteorTailGeo, tailMat);
    tailMesh.position.y = 1.45;
    const ringMesh = new THREE.Mesh(this.dsRingGeo, ringMat);
    ringMesh.scale.setScalar(1.4);
    const glowSprite = new THREE.Sprite(glowSpriteMat);
    glowSprite.scale.setScalar(2.85);

    group.add(glowSprite, rockMesh, crystalMesh, tailMesh);
    group.frustumCulled = false;
    const slot: MageMeteorPoolSlot = {
      group,
      rockMesh,
      crystalMesh,
      tailMesh,
      ringMesh,
      glowSprite,
      rockMat,
      crystalMat,
      tailMat,
      ringMat,
      glowSpriteMat,
      orbAuraPivot: null,
      orbAuraMats: [],
    };
    this.syncSlotOrbAura(slot, 1.44, 1.44, 1.44, 0, 0xc084fc, 0.96, 0.86);
    return slot;
  }

  public spawnMageMeteorStrike(
    targetPos: THREE.Vector3,
    groundY: number,
    colorHex: number,
    coreHex: number,
    scale = 1.0,
    impactDelay = 0.28,
  ): void {
    const slot = this.mageMeteorPool.pop() ?? this.createMageMeteorSlot();
    slot.rockMat.emissive.setHex(colorHex);
    slot.rockMat.opacity = 0.96;
    slot.crystalMat.uniforms.uColor.value.setHex(coreHex);
    slot.crystalMat.uniforms.uOpacity.value = 0.72;
    slot.tailMat.uniforms.uColor.value.setHex(colorHex);
    slot.tailMat.uniforms.uOpacity.value = 0.62;
    slot.ringMat.uniforms.uColor.value.setHex(coreHex);
    slot.ringMat.uniforms.uOpacity.value = 0.84;
    slot.glowSpriteMat.color.setHex(colorHex);
    slot.glowSpriteMat.opacity = 0.56;
    this.syncSlotOrbAura(slot, 1.44, 1.44, 1.44, 0, colorHex, 0.96, 0.86);

    const driftX = (Math.random() - 0.5) * 3.8;
    const driftZ = (Math.random() - 0.5) * 3.8;
    const startPos = new THREE.Vector3(targetPos.x + driftX, groundY + 13.5 + Math.random() * 2.5, targetPos.z + driftZ);
    const landPos = new THREE.Vector3(targetPos.x, groundY, targetPos.z);

    slot.group.position.copy(startPos);
    slot.group.scale.setScalar(scale);
    slot.group.visible = true;
    slot.ringMesh.position.set(landPos.x, groundY + 0.08, landPos.z);
    slot.ringMesh.scale.setScalar(0.5 * scale);
    this.scene.add(slot.group, slot.ringMesh);

    this.mageMeteors.push({
      ...slot,
      startPos,
      targetPos: landPos,
      age: 0,
      impactAge: impactDelay,
      maxAge: impactDelay + 0.36,
      impacted: false,
      colorHex,
      coreHex,
      sparkTimer: 0,
    });
  }

  public spawnMageNovaSphere(
    center: THREE.Vector3,
    groundY: number,
    outerHex: number,
    coreHex: number,
    startScale = 0.45,
    endScale = 4.6,
    maxAge = 0.58,
    opts?: { implode?: boolean; baseOpacity?: number; spinSpeed?: number },
  ): void {
    const slot = this.mageNovaPool.pop() ?? this.createMageNovaSlot();
    slot.sphereMat.uniforms.uColor.value.setHex(outerHex);
    slot.innerSphereMat.uniforms.uColor.value.setHex(coreHex);
    slot.spireMat.uniforms.uColor.value.setHex(outerHex);
    slot.gyroMat.color.setHex(coreHex);
    slot.ringMat.uniforms.uColor.value.setHex(outerHex);
    slot.runeMat.color.setHex(coreHex);
    slot.glowSpriteMat.color.setHex(outerHex);

    const baseOpacity = opts?.baseOpacity ?? 0.54;
    slot.sphereMat.uniforms.uOpacity.value = baseOpacity;
    slot.innerSphereMat.uniforms.uOpacity.value = Math.min(0.92, baseOpacity * 1.25);
    slot.spireMat.uniforms.uOpacity.value = Math.min(0.75, baseOpacity * 0.95);
    slot.gyroMat.opacity = 0.85;
    slot.ringMat.uniforms.uOpacity.value = 0.92;
    slot.runeMat.opacity = 0.8;
    slot.glowSpriteMat.opacity = 0.5;
    this.syncSlotOrbAura(
      slot,
      1.34,
      1.34,
      1.34,
      0.95,
      outerHex,
      0.92,
      Math.min(0.88, baseOpacity * 1.35),
    );

    slot.group.position.set(center.x, groundY + 0.04, center.z);
    slot.group.scale.setScalar(startScale);
    slot.sphereMesh.position.y = 0.95;
    slot.innerSphereMesh.position.y = 0.95;
    this.scene.add(slot.group);

    this.mageNovas.push({
      ...slot,
      age: 0,
      maxAge,
      startScale,
      endScale,
      spinSpeed: opts?.spinSpeed ?? 4.2,
      baseOpacity,
      sparkHex: coreHex,
      sparkTimer: 0,
      implode: Boolean(opts?.implode),
    });
  }

  public spawnMageBlackHoleVortex(
    center: THREE.Vector3,
    groundY: number,
    monsters: DemonMonster[],
    opts?: {
      visualOnly?: boolean;
      damage?: number;
      radius?: number;
      maxAge?: number;
    },
  ): void {
    const radius = opts?.radius ?? 6.2;
    const damage = opts?.damage ?? 22;
    const maxAge = opts?.maxAge ?? 1.25;
    const visualOnly = Boolean(opts?.visualOnly);

    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x05010d,
      transparent: true,
      opacity: 0.98,
    });
    const accretionMat = createSoftFresnelSphereShader(0x7e22ce, 0.88, 1.55, 0.25);
    const gyroMat = new THREE.MeshBasicMaterial({
      color: 0xc084fc,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const runeMat = new THREE.MeshBasicMaterial({
      map: this.textures.magicRuneRing,
      color: 0x9333ea,
      transparent: true,
      opacity: 0.88,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const glowSpriteMat = new THREE.SpriteMaterial({
      map: this.textures.softGlowSprite,
      color: 0x7e22ce,
      transparent: true,
      opacity: 0.64,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const coreMesh = new THREE.Mesh(this.mageNovaSphereGeo, coreMat);
    coreMesh.scale.setScalar(0.58);
    const accretionMesh = new THREE.Mesh(this.mageNovaSphereGeo, accretionMat);
    accretionMesh.scale.setScalar(0.96);
    const gyroOuter = new THREE.Mesh(this.mageNovaTorusGeo, gyroMat);
    gyroOuter.scale.setScalar(1.22);
    gyroOuter.rotation.set(0.55, 0.2, 0.35);
    const gyroInner = new THREE.Mesh(this.mageNovaTorusGeo, gyroMat);
    gyroInner.scale.setScalar(0.88);
    gyroInner.rotation.set(-0.62, 0.8, -0.4);
    const runeMesh = new THREE.Mesh(this.unitRunePlaneGeo, runeMat);
    runeMesh.position.y = -1.16;
    runeMesh.scale.setScalar(radius * 0.72);
    const glowSprite = new THREE.Sprite(glowSpriteMat);
    glowSprite.scale.setScalar(4.4);

    group.add(glowSprite, coreMesh, accretionMesh, gyroOuter, gyroInner, runeMesh);
    group.position.set(center.x, groundY + 1.24, center.z);
    group.scale.setScalar(0.25);
    group.frustumCulled = false;

    const bhSlot: {
      group: THREE.Group;
      orbAuraPivot: THREE.Group | null;
      orbAuraMats: THREE.MeshStandardMaterial[];
    } = {
      group,
      orbAuraPivot: null,
      orbAuraMats: [],
    };
    this.syncSlotOrbAura(bhSlot, 1.38, 1.38, 1.38, 0, 0x9333ea, 0.96, 0.9);
    this.scene.add(group);

    const bhCenter = new THREE.Vector3(center.x, groundY + 1.24, center.z);
    this.spawnVortexCyclone(center, groundY, 0x6b21a8, 0xc084fc, radius * 0.65, 1.45, 1, maxAge * 0.95);
    this.spawnGroundFissure(center, Math.random() * Math.PI, groundY, 0x7e22ce, 0xe879f9, 1.95, maxAge);
    this.spawnRadialLightningBurst(bhCenter, radius * 0.72, 10, 0xa855f7);
    this.flashSkillLight(bhCenter, 0x9333ea, 8.8, 19);

    // Initial inward snap bolts from surrounding rim/monsters
    let snapped = 0;
    for (let i = 0; i < monsters.length && snapped < 4; i++) {
      const m = monsters[i];
      if (m.state === 'dead') continue;
      if (Math.abs(m.position.y - groundY) > 6.2) continue;
      const d = Math.hypot(m.position.x - center.x, m.position.z - center.z);
      if (d <= radius) {
        _vA.set(m.position.x, m.position.y + m.stats.hpBarHeight * 0.5, m.position.z);
        this.spawnLightningBolt(_vA, bhCenter, {
          maxAge: 0.24,
          jag: 0.34,
          width: 0.048,
          branches: 2,
          glowHex: 0xa855f7,
        });
        snapped++;
      }
    }

    this.blackHoleVortices.push({
      group,
      coreMesh,
      accretionMesh,
      gyroOuter,
      gyroInner,
      runeMesh,
      glowSprite,
      coreMat,
      accretionMat,
      gyroMat,
      runeMat,
      glowSpriteMat,
      orbAuraPivot: bhSlot.orbAuraPivot,
      orbAuraMats: bhSlot.orbAuraMats,
      center: bhCenter,
      groundY,
      radius,
      damage,
      visualOnly,
      age: 0,
      maxAge,
      tickTimer: 0.08,
      boltTimer: 0.05,
      detonated: false,
    });
  }

  public spawnMageStaffSlamLightning(
    origin: THREE.Vector3,
    groundY: number,
    isTransformed: boolean,
  ): void {
    const outerHex = isTransformed ? 0x9333ea : 0x7e22ce;
    const coreHex = isTransformed ? 0xf5d0fe : 0xe879f9;
    this.spawnMageNovaSphere(
      origin,
      groundY,
      outerHex,
      coreHex,
      0.35,
      isTransformed ? 4.4 : 3.6,
      0.52,
      { baseOpacity: 0.72, spinSpeed: 7.5 },
    );
    this.spawnGroundFissure(
      origin,
      Math.random() * Math.PI,
      groundY,
      outerHex,
      coreHex,
      isTransformed ? 2.45 : 2.0,
      0.76,
    );

    const strikeCenter = _vA.set(origin.x, groundY + 0.36, origin.z);
    const boltCount = this.quality === 'low' ? 6 : isTransformed ? 12 : 9;
    const spreadRadius = isTransformed ? 6.2 : 5.1;
    for (let i = 0; i < boltCount; i++) {
      const ang = (i / boltCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.28;
      const dist = spreadRadius * (0.68 + Math.random() * 0.36);
      _vB.set(
        origin.x + Math.cos(ang) * dist,
        groundY + 0.16 + Math.random() * 0.42,
        origin.z + Math.sin(ang) * dist,
      );
      this.spawnLightningBolt(strikeCenter, _vB, {
        maxAge: 0.34,
        jag: 0.38,
        width: isTransformed ? 0.062 : 0.05,
        branches: 2,
        glowHex: i % 2 === 0 ? 0xa855f7 : 0xc084fc,
        withLight: i === 0,
      });
    }
    this.spawnRadialLightningBurst(strikeCenter, spreadRadius * 0.92, boltCount, 0xa855f7);
    this.spawnInstancedSparks(strikeCenter, isTransformed ? 36 : 26, coreHex, 10.5, 1.35);
    this.flashSkillLight(strikeCenter, outerHex, 8.8, 20);
  }

  public launchMageBasicOrb(
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    _monsters: DemonMonster[],
    targetMonster: DemonMonster | null,
    isDivineOrb: boolean,
    opts?: {
      noHoming?: boolean;
      visualOnly?: boolean;
      speed?: number;
      damage?: number;
      hitRadius?: number;
      scale?: number;
      maxAge?: number;
      colorHex?: number;
      coreHex?: number;
      chainCount?: number;
      pierce?: boolean;
      spiralBolts?: boolean;
      kind?: MageProjectileKind;
      maxRange?: number;
      chainRadius?: number;
      pvpTarget?: PvpSkillTarget | null;
    },
  ): void {
    const slot = this.mageOrbPool.pop() ?? this.createMageOrbSlot();
    const kind: MageProjectileKind = opts?.kind ?? 'basic';
    const colorHex = opts?.colorHex ?? (isDivineOrb ? 0xe879f9 : 0xa855f7);
    const coreHex = opts?.coreHex ?? (isDivineOrb ? 0xfdf4ff : 0xe9d5ff);
    const scale = opts?.scale ?? (isDivineOrb ? 1.28 : 1.0);
    const speed = opts?.speed ?? (isDivineOrb ? 38 : 34);
    const maxAge = opts?.maxAge ?? (kind === 'lance' ? 0.62 : 0.95);

    slot.coreMat.uniforms.uColor.value.setHex(coreHex);
    slot.shellMat.uniforms.uColor.value.setHex(colorHex);
    slot.haloMat.uniforms.uColor.value.setHex(colorHex);
    slot.gyroMat.color.setHex(coreHex);
    slot.lanceMat.uniforms.uColor.value.setHex(colorHex);
    slot.glowSpriteMat.color.setHex(colorHex);

    slot.coreMat.uniforms.uOpacity.value = 0.88;
    slot.shellMat.uniforms.uOpacity.value = 0.54;
    slot.haloMat.uniforms.uOpacity.value = 0.82;
    slot.gyroMat.opacity = 0.78;
    slot.lanceMat.uniforms.uOpacity.value = 0.86;
    slot.glowSpriteMat.opacity = 0.62;
    this.syncSlotOrbAura(
      slot,
      0.94,
      0.94,
      kind === 'lance' ? 1.62 : 0.94,
      0,
      colorHex,
      isDivineOrb ? 0.98 : 0.88,
      0.88,
    );

    slot.lanceMesh.visible = kind === 'lance';
    slot.lanceSheathMesh.visible = kind === 'lance';
    slot.coreMesh.scale.setScalar(kind === 'lance' ? 1.25 : 1.05);
    slot.shellMesh.scale.set(
      kind === 'lance' ? 0.92 : 1.0,
      kind === 'lance' ? 0.92 : 1.0,
      kind === 'lance' ? 2.55 : 1.0,
    );
    slot.group.position.copy(origin);
    slot.group.scale.setScalar(scale);

    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    _vEnd.copy(origin).add(dir);
    _lookMat.lookAt(origin, _vEnd, _up);
    _lookQuat.setFromRotationMatrix(_lookMat);
    slot.group.quaternion.copy(_lookQuat);
    slot.group.rotateY(Math.PI);

    this.scene.add(slot.group);
    this.flashSkillLight(origin, colorHex, isDivineOrb ? 8.6 : 6.4, 13);

    this.mageOrbs.push({
      ...slot,
      kind,
      origin: origin.clone(),
      maxRange: Math.max(2, opts?.maxRange ?? (kind === 'basic' ? 20 : 18)),
      chainRadius: Math.max(1.5, opts?.chainRadius ?? 4.5),
      pos: origin.clone(),
      vel: dir.clone().multiplyScalar(speed),
      speed,
      age: 0,
      maxAge,
      hitRadius: opts?.hitRadius ?? (kind === 'lance' ? 1.75 : 1.25),
      damage: opts?.damage ?? (isDivineOrb ? 56 : 44),
      colorHex,
      coreHex,
      targetMonster,
      pvpTarget: opts?.pvpTarget ?? null,
      pvpHit: false,
      noHoming: Boolean(opts?.noHoming),
      visualOnly: Boolean(opts?.visualOnly),
      pierce: Boolean(opts?.pierce ?? (kind === 'lance')),
      chainCount: opts?.chainCount ?? (kind === 'chain' ? 3 : 0),
      spiralBolts: Boolean(opts?.spiralBolts ?? (kind === 'bolt' || kind === 'lance')),
      hitSet: new Set(),
      crystalHitSet: new Set(),
      sparkTimer: 0,
      spiralTimer: 0,
    });
  }

  public spawnMageSkillVfx(
    presetOrSkillId: string,
    beat: string,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    targetPos: THREE.Vector3,
    monsters: DemonMonster[],
    opts?: {
      visualOnly?: boolean;
      groundY?: number;
      beatIndex?: number;
      getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
      getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
      damageScale?: number;
      aoeRadius?: number;
      range?: number;
      baseDamage?: number;
      targetMonster?: DemonMonster | null;
      pvpTarget?: PvpSkillTarget | null;
    },
  ): void {
    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const groundY = opts?.groundY ?? targetPos.y;
    const beatIdx = opts?.beatIndex ?? 0;
    const visualOnly = Boolean(opts?.visualOnly);
    const baseDmg = opts?.baseDamage ?? Math.round(48 * (opts?.damageScale ?? 1.0));
    const aoeRadius = opts?.aoeRadius ?? 4.8;

    const skillRange = Math.max(2, opts?.range ?? 17);

    const resolveTargetDir = (from: THREE.Vector3, out: THREE.Vector3) => {
      out.set(targetPos.x - from.x, targetPos.y + 1.15 - from.y, targetPos.z - from.z);
      if (out.lengthSq() < 0.04) {
        out.copy(dir);
      } else {
        out.normalize();
      }
      return out;
    };

    if (beat === 'mage_bolt' || presetOrSkillId === 'mage_orb_1') {
      const aimDir = resolveTargetDir(origin, _vA);
      const beamEnd = _vB.copy(origin).addScaledVector(aimDir, 13.5);
      const handBaseY = Math.max(groundY, origin.y - 0.95);
      this.spawnMageNovaSphere(_vTmp.set(origin.x, handBaseY, origin.z), handBaseY, 0x3730a3, 0x0284c7, 0.28, 0.72, 0.26, {
        baseOpacity: 0.44,
        spinSpeed: 7.5,
      });
      this.spawnLightningBolt(origin, beamEnd, {
        maxAge: 0.24,
        jag: 0.22,
        width: 0.056,
        branches: 2,
        glowHex: 0x0284c7,
        withLight: true,
      });
      this.launchMageBasicOrb(origin, aimDir, monsters, opts?.targetMonster ?? null, false, {
        kind: 'bolt',
        speed: 44,
        scale: 1.45,
        damage: baseDmg,
        hitRadius: 1.45,
        maxRange: skillRange,
        colorHex: 0x4338ca,
        coreHex: 0x0ea5e9,
        spiralBolts: true,
        noHoming: visualOnly,
        visualOnly,
        pvpTarget: opts?.pvpTarget ?? null,
      });
      this.spawnInstancedSparks(origin, 16, 0x0284c7, 7.5, 1.05);
      return;
    }

    if (beat === 'mage_chain' || presetOrSkillId === 'mage_orb_2') {
      const aimDir = resolveTargetDir(origin, _vA);
      const handBaseY = Math.max(groundY, origin.y - 0.95);
      this.spawnMageNovaSphere(_vTmp.set(origin.x, handBaseY, origin.z), handBaseY, 0x581c87, 0xd97706, 0.3, 0.78, 0.28, {
        baseOpacity: 0.46,
        spinSpeed: 8.2,
      });
      this.launchMageBasicOrb(origin, aimDir, monsters, opts?.targetMonster ?? null, true, {
        kind: 'chain',
        speed: 41,
        scale: 1.58,
        damage: baseDmg,
        hitRadius: 1.55,
        maxRange: skillRange,
        chainRadius: aoeRadius,
        colorHex: 0x6d28d9,
        coreHex: 0xd97706,
        chainCount: 3,
        spiralBolts: true,
        noHoming: visualOnly,
        visualOnly,
        pvpTarget: opts?.pvpTarget ?? null,
      });
      this.spawnRadialLightningBurst(origin, 2.2, 5, 0x7e22ce);
      return;
    }

    if (beat === 'mage_lance' || presetOrSkillId === 'mage_orb_3') {
      const aimDir = resolveTargetDir(origin, _vA);
      const lanceTip = _vB.copy(origin).addScaledVector(aimDir, 15.5);
      const handBaseY = Math.max(groundY, origin.y - 0.95);
      this.spawnMageNovaSphere(_vTmp.set(origin.x, handBaseY, origin.z), handBaseY, 0x4c1d95, 0x0369a1, 0.34, 0.88, 0.3, {
        baseOpacity: 0.5,
        spinSpeed: 9.0,
      });
      this.spawnLightningBolt(origin, lanceTip, {
        maxAge: 0.28,
        jag: 0.16,
        width: 0.072,
        branches: 2,
        glowHex: 0x6d28d9,
        withLight: true,
      });
      this.launchMageBasicOrb(origin, aimDir, monsters, opts?.targetMonster ?? null, true, {
        kind: 'lance',
        speed: 48,
        scale: 1.75,
        maxAge: 0.56,
        damage: baseDmg,
        hitRadius: 1.95,
        maxRange: opts?.range ?? 18,
        colorHex: 0x4c1d95,
        coreHex: 0x0284c7,
        pierce: true,
        spiralBolts: true,
        noHoming: true,
        visualOnly,
        pvpTarget: opts?.pvpTarget ?? null,
      });
      this.spawnSlashCrescentBurst(origin, yaw, 0, Math.PI * 0.5, 0x581c87, 0x0284c7, 0.6, 1.85, 0.25, 10.5);
      return;
    }

    if (beat === 'mage_tempest' || presetOrSkillId === 'mage_orb_4') {
      const gy = groundY;
      this.spawnMageNovaSphere(origin, gy, 0x581c87, 0x0284c7, 0.65, aoeRadius * 0.72, 0.52, {
        baseOpacity: 0.36,
        spinSpeed: 6.8,
      });
      this.spawnRadialLightningBurst(_vA.set(origin.x, gy + 0.85, origin.z), aoeRadius * 1.05, 10, 0x6d28d9);
      const ringBolts = this.quality === 'low' ? 4 : 8;
      for (let i = 0; i < ringBolts; i++) {
        const ang = (i / ringBolts) * Math.PI * 2;
        const r = aoeRadius * 0.85;
        _vA.set(origin.x + Math.cos(ang) * r, gy + 0.08, origin.z + Math.sin(ang) * r);
        _vB.set(_vA.x, gy + 3.8 + Math.random() * 1.4, _vA.z);
        this.spawnLightningBolt(_vA, _vB, {
          maxAge: 0.34,
          jag: 0.32,
          width: 0.048,
          branches: 1,
          glowHex: 0x4338ca,
          withLight: i === 0,
        });
      }
      this.spawnInstancedSparks(_vA.set(origin.x, gy + 0.6, origin.z), 28, 0x7e22ce, 8.8, 1.2);
      return;
    }

    if (beat === 'mage_nova' || presetOrSkillId === 'mage_orb_5') {
      const gy = groundY;
      this.spawnMageNovaSphere(origin, gy, 0x581c87, 0xa21caf, 0.45, aoeRadius * 0.88, 0.64, {
        baseOpacity: 0.58,
        spinSpeed: 4.5,
      });
      this.spawnGroundFissure(origin, yaw, gy, 0x6d28d9, 0xa21caf, 1.75, 0.62);
      this.spawnRadialLightningBurst(_vA.set(origin.x, gy + 1.25, origin.z), aoeRadius, 8, 0x86198f);
      this.spawnInstancedSparks(_vA, 34, 0x9333ea, 10.2, 1.35);
      this.flashSkillLight(_vA, 0x7e22ce, 7.6, 15);
      return;
    }

    if (beat === 'mage_vortex' || beat === 'mage_vortex_pulse' || presetOrSkillId === 'mage_orb_6') {
      const gy = groundY;
      if (beat === 'mage_vortex') {
        this.spawnVortexCyclone(targetPos, gy, 0x3730a3, 0x7e22ce, aoeRadius * 0.78, 1.55, 1, 1.15);
        this.spawnMageNovaSphere(targetPos, gy, 0x312e81, 0x6d28d9, 1.8, 0.55, 0.55, {
          implode: true,
          baseOpacity: 0.4,
          spinSpeed: -7.5,
        });
      } else {
        this.spawnMageNovaSphere(targetPos, gy, 0x4338ca, 0x7e22ce, 0.5, aoeRadius * 0.72, 0.48, {
          baseOpacity: 0.46,
          spinSpeed: 7.4,
        });
        this.spawnRadialLightningBurst(_vA.set(targetPos.x, gy + 1.4, targetPos.z), aoeRadius, 10, 0x4338ca);
        this.spawnGroundFissure(targetPos, yaw, gy, 0x3730a3, 0x6d28d9, 1.85, 0.62);
        this.spawnInstancedSparks(_vA, 30, 0x7e22ce, 9.6, 1.3);
      }
      return;
    }

    if (beat === 'mage_cataclysm' || beat === 'mage_cataclysm_aftershock' || presetOrSkillId === 'mage_orb_7') {
      const gy = groundY;
      const strikeCount = beat === 'mage_cataclysm_aftershock' ? 6 : 8;
      for (let i = 0; i < strikeCount; i++) {
        const ang = (i / strikeCount) * Math.PI * 2 + beatIdx * 0.4;
        const rad = i === 0 ? 0.3 : aoeRadius * (0.45 + (i % 3) * 0.22);
        _vB.set(targetPos.x + Math.cos(ang) * rad, gy + 0.05, targetPos.z + Math.sin(ang) * rad);
        _vA.set(_vB.x + (Math.random() - 0.5) * 1.4, gy + 14.5, _vB.z + (Math.random() - 0.5) * 1.4);
        this.spawnLightningBolt(_vA, _vB, {
          maxAge: 0.38,
          jag: 0.48,
          width: i === 0 ? 0.082 : 0.062,
          branches: 3,
          glowHex: i % 2 === 0 ? 0x7e22ce : 0x3730a3,
          withLight: i === 0,
        });
        if (i % 2 === 0) {
          this.spawnInstancedSparks(_vB, 14, 0x7e22ce, 9.5, 1.3);
          this.spawnMageMeteorStrike(_vB, gy, 0x4c1d95, 0x9333ea, 0.85, 0.16 + (i % 3) * 0.06);
        }
      }
      this.spawnMageNovaSphere(targetPos, gy, 0x4c1d95, 0x0284c7, 0.55, aoeRadius * 0.78, 0.56, {
        baseOpacity: 0.5,
        spinSpeed: 6.4,
      });
      this.spawnGroundFissure(targetPos, yaw, gy, 0x4c1d95, 0x7e22ce, 2.25, 0.82);
      this.flashSkillLight(targetPos, 0x6d28d9, 8.2, 18);
      return;
    }

    if (beat === 'mage_sovereign' || beat === 'mage_sovereign_burst' || presetOrSkillId === 'mage_orb_8') {
      const gy = groundY;
      if (beat === 'mage_sovereign') {
        this.spawnHandChargeAura(0.55, true, {
          getLeftHandPos: opts?.getLeftHandPos,
          getRightHandPos: opts?.getRightHandPos,
        });
        this.spawnMageNovaSphere(origin, gy, 0x6d28d9, 0xd97706, 0.6, aoeRadius * 0.65, 0.5, {
          baseOpacity: 0.44,
          spinSpeed: 5.5,
        });
        this.flashSkillLight(origin, 0xb45309, 6.8, 16);
      } else {
        this.spawnMageNovaSphere(origin, gy, 0x4c1d95, 0xd97706, 0.65, aoeRadius * 0.96, 0.72, {
          baseOpacity: 0.62,
          spinSpeed: 6.6,
        });
        this.spawnGroundFissure(origin, yaw, gy, 0x6d28d9, 0xd97706, 2.45, 0.88);
        this.spawnRadialLightningBurst(_vA.set(origin.x, gy + 1.35, origin.z), aoeRadius * 1.1, 12, 0x86198f);
        this.spawnInstancedSparks(_vA, 46, 0xf59e0b, 11.6, 1.5);
        this.flashSkillLight(_vA, 0x7e22ce, 7.6, 18);
      }
      return;
    }

    if (
      beat === 'mage_apocalypse_summon' ||
      beat === 'mage_apocalypse_meteor' ||
      beat === 'mage_apocalypse_finale' ||
      presetOrSkillId === 'mage_orb_9'
    ) {
      const gy = groundY;
      if (beat === 'mage_apocalypse_summon') {
        this.spawnHandChargeAura(0.68, true, {
          getLeftHandPos: opts?.getLeftHandPos,
          getRightHandPos: opts?.getRightHandPos,
        });
        this.spawnVortexCyclone(origin, gy, 0x4c1d95, 0x86198f, aoeRadius * 0.86, 1.95, 1, 1.25);
        this.spawnMageNovaSphere(origin, gy, 0x581c87, 0xa21caf, 0.55, aoeRadius * 0.72, 0.62, {
          baseOpacity: 0.46,
          spinSpeed: 6.4,
        });
        this.flashSkillLight(origin, 0x6d28d9, 7.4, 18);
      } else if (beat === 'mage_apocalypse_meteor') {
        const meteorCount = this.quality === 'low' ? 3 : 5;
        for (let m = 0; m < meteorCount; m++) {
          const ang = (m / meteorCount) * Math.PI * 2 + Math.random() * 0.45;
          const rad = aoeRadius * (0.25 + (m % 3) * 0.28);
          _vB.set(origin.x + Math.cos(ang) * rad, gy, origin.z + Math.sin(ang) * rad);
          this.spawnMageMeteorStrike(_vB, gy, 0x581c87, 0xd97706, 1.15, 0.22 + m * 0.05);
        }
        for (let i = 0; i < 9; i++) {
          const ang = (i / 9) * Math.PI * 2 + Math.random() * 0.3;
          const rad = aoeRadius * (0.28 + (i % 3) * 0.28);
          _vB.set(origin.x + Math.cos(ang) * rad, gy + 0.08, origin.z + Math.sin(ang) * rad);
          _vA.set(_vB.x, gy + 16.0, _vB.z);
          this.spawnLightningBolt(_vA, _vB, {
            maxAge: 0.44,
            jag: 0.52,
            width: 0.075,
            branches: 3,
            glowHex: i % 2 === 0 ? 0x86198f : 0x4338ca,
            withLight: i === 0,
          });
        }
        this.spawnMageNovaSphere(origin, gy, 0x581c87, 0xa21caf, 0.8, aoeRadius * 0.82, 0.58, {
          baseOpacity: 0.56,
          spinSpeed: 7.4,
        });
        this.spawnInstancedSparks(origin, 40, 0xa21caf, 11.4, 1.48);
        this.flashSkillLight(origin, 0x7e22ce, 8.2, 18);
      } else {
        this.spawnMageMeteorStrike(origin, gy, 0x4c1d95, 0xd97706, 1.6, 0.16);
        this.spawnMageNovaSphere(origin, gy, 0x4c1d95, 0xd97706, 0.75, aoeRadius * 1.06, 0.82, {
          baseOpacity: 0.72,
          spinSpeed: 8.6,
        });
        this.spawnGroundFissure(origin, yaw, gy, 0x6d28d9, 0xd97706, 2.75, 1.0);
        this.spawnRadialLightningBurst(_vA.set(origin.x, gy + 1.5, origin.z), aoeRadius * 1.16, 14, 0x86198f);
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2;
          _vA.set(origin.x + Math.cos(ang) * 2.2, gy + 0.1, origin.z + Math.sin(ang) * 2.2);
          _vB.set(_vA.x, gy + 14.0, _vA.z);
          this.spawnLightningBolt(_vA, _vB, {
            maxAge: 0.46,
            jag: 0.44,
            width: 0.072,
            branches: 2,
            glowHex: 0xd97706,
            withLight: i === 0,
          });
        }
        this.spawnInstancedSparks(_vA.set(origin.x, gy + 1.2, origin.z), 54, 0xa21caf, 12.8, 1.65);
        this.flashSkillLight(_vA, 0x7e22ce, 8.8, 20);
      }
      return;
    }

    // Seraph Orb Skills (mage_seraph_1 .. mage_seraph_4)
    if (beat === 'seraph_orb_barrage' || presetOrSkillId === 'mage_seraph_1') {
      const aimDir = resolveTargetDir(origin, _vA);
      const handBaseY = Math.max(groundY, origin.y - 0.95);
      this.spawnMageNovaSphere(_vTmp.set(origin.x, handBaseY, origin.z), handBaseY, 0x86198f, 0xd97706, 0.32, 0.84, 0.28, {
        baseOpacity: 0.48,
        spinSpeed: 8.6,
      });
      for (const off of [-0.14, 0, 0.14]) {
        const c = Math.cos(off);
        const s = Math.sin(off);
        const fanDir = _vB.set(aimDir.x * c - aimDir.z * s, aimDir.y, aimDir.x * s + aimDir.z * c).normalize();
        this.launchMageBasicOrb(origin, fanDir, monsters, off === 0 ? (opts?.targetMonster ?? null) : null, true, {
          kind: 'bolt',
          speed: 45,
          scale: off === 0 ? 1.52 : 1.28,
          damage: Math.round(baseDmg * (off === 0 ? 0.58 : 0.36)),
          maxRange: opts?.range ?? 18,
          colorHex: 0x86198f,
          coreHex: 0xd97706,
          spiralBolts: off === 0,
          noHoming: visualOnly || off !== 0,
          visualOnly,
          pvpTarget: off === 0 ? (opts?.pvpTarget ?? null) : null,
        });
      }
      this.spawnInstancedSparks(origin, 18, 0xa21caf, 8.6, 1.15);
      return;
    }

    if (beat === 'seraph_orb_maelstrom' || presetOrSkillId === 'mage_seraph_2') {
      const gy = groundY;
      this.spawnVortexCyclone(targetPos, gy, 0x6d28d9, 0xd97706, aoeRadius * 0.85, 1.75, beatIdx === 0 ? 1 : -1, 1.05);
      this.spawnMageNovaSphere(targetPos, gy, 0x581c87, 0xd97706, 0.55, aoeRadius * 0.82, 0.62, {
        baseOpacity: 0.46,
        spinSpeed: 8.0,
      });
      this.spawnRadialLightningBurst(_vA.set(targetPos.x, gy + 1.3, targetPos.z), aoeRadius, 10, 0x86198f);
      return;
    }

    if (beat === 'seraph_orb_singularity' || beat === 'seraph_orb_singularity_pop' || presetOrSkillId === 'mage_seraph_3') {
      const gy = groundY;
      if (beat === 'seraph_orb_singularity') {
        this.spawnHandChargeAura(0.58, true, {
          getLeftHandPos: opts?.getLeftHandPos,
          getRightHandPos: opts?.getRightHandPos,
        });
        this.spawnMageNovaSphere(targetPos, gy, 0x3730a3, 0x86198f, aoeRadius * 0.95, 0.45, 0.56, {
          implode: true,
          baseOpacity: 0.56,
          spinSpeed: -9.0,
        });
      } else {
        this.spawnMageNovaSphere(targetPos, gy, 0x6d28d9, 0xd97706, 0.55, aoeRadius * 0.98, 0.7, {
          baseOpacity: 0.65,
          spinSpeed: 7.2,
        });
        this.spawnGroundFissure(targetPos, yaw, gy, 0x86198f, 0xd97706, 2.35, 0.82);
        this.spawnRadialLightningBurst(_vA.set(targetPos.x, gy + 1.4, targetPos.z), aoeRadius * 1.1, 12, 0xd97706);
        this.spawnInstancedSparks(_vA, 44, 0xa21caf, 11.8, 1.5);
      }
      return;
    }

    // seraph_orb_judgement / seraph_orb_judgement_end (mage_seraph_4)
    const gy = groundY;
    if (beat === 'seraph_orb_judgement') {
      if (beatIdx === 0) {
        this.spawnMageNovaSphere(origin, gy, 0x86198f, 0xd97706, 0.52, aoeRadius * 0.72, 0.58, {
          baseOpacity: 0.46,
          spinSpeed: 7.2,
        });
        this.spawnVortexCyclone(targetPos, gy, 0x581c87, 0xd97706, aoeRadius * 0.92, 2.0, 1, 1.3);
      }
      const seraphMeteors = this.quality === 'low' ? 2 : 3;
      for (let m = 0; m < seraphMeteors; m++) {
        const ang = (m / seraphMeteors) * Math.PI * 2 + beatIdx * 0.7;
        const rad = aoeRadius * (0.28 + (m % 2) * 0.32);
        _vB.set(targetPos.x + Math.cos(ang) * rad, gy, targetPos.z + Math.sin(ang) * rad);
        this.spawnMageMeteorStrike(_vB, gy, 0x86198f, 0xd97706, 1.2, 0.18 + m * 0.06);
      }
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + beatIdx * 0.5;
        const rad = aoeRadius * (0.3 + (i % 3) * 0.28);
        _vB.set(targetPos.x + Math.cos(ang) * rad, gy + 0.06, targetPos.z + Math.sin(ang) * rad);
        _vA.set(_vB.x, gy + 15.5, _vB.z);
        this.spawnLightningBolt(_vA, _vB, {
          maxAge: 0.42,
          jag: 0.48,
          width: 0.075,
          branches: 3,
          glowHex: i % 2 === 0 ? 0xd97706 : 0x86198f,
          withLight: i === 0,
        });
      }
      this.flashSkillLight(targetPos, 0xb45309, 8.2, 18);
    } else {
      this.spawnMageMeteorStrike(targetPos, gy, 0x86198f, 0xd97706, 1.65, 0.14);
      this.spawnMageNovaSphere(targetPos, gy, 0x6d28d9, 0xd97706, 0.75, aoeRadius * 1.1, 0.86, {
        baseOpacity: 0.76,
        spinSpeed: 9.0,
      });
      this.spawnGroundFissure(targetPos, yaw, gy, 0x86198f, 0xd97706, 2.85, 1.0);
      this.spawnRadialLightningBurst(_vA.set(targetPos.x, gy + 1.5, targetPos.z), aoeRadius * 1.18, 14, 0xd97706);
      this.spawnInstancedSparks(_vA, 58, 0xf59e0b, 13.4, 1.7);
      this.flashSkillLight(_vA, 0x86198f, 8.8, 20);
    }
  }

  private createShadowBlinkSlot(): {
    group: THREE.Group;
    coreMesh: THREE.Mesh;
    plumeMesh: THREE.Mesh;
    groundMesh: THREE.Mesh;
    coreMat: THREE.ShaderMaterial;
    plumeMat: THREE.ShaderMaterial;
    groundMat: THREE.ShaderMaterial;
  } {
    const group = new THREE.Group();
    group.name = 'BlackShadowBlinkVfx';

    const coreMat = createShadowBlinkCoreShader(0x991b1b);
    const coreMesh = new THREE.Mesh(this.shadowBlinkSphereGeo, coreMat);
    coreMesh.position.y = 0.96;
    coreMesh.renderOrder = 4;

    const plumeMat = createShadowBlinkPlumeShader(0x581c87);
    const plumeMesh = new THREE.Mesh(this.shadowBlinkDomeGeo, plumeMat);
    plumeMesh.position.y = 0.02;
    plumeMesh.renderOrder = 3;

    const groundMat = createShadowBlinkGroundShader(0x991b1b);
    const groundMesh = new THREE.Mesh(this.shadowBlinkRingGeo, groundMat);
    groundMesh.position.y = 0.04;
    groundMesh.renderOrder = 2;

    group.add(groundMesh, plumeMesh, coreMesh);
    group.frustumCulled = false;
    return { group, coreMesh, plumeMesh, groundMesh, coreMat, plumeMat, groundMat };
  }

  private spawnShadowSmokePuff(
    pos: THREE.Vector3,
    velX: number,
    velY: number,
    velZ: number,
    colorHex: number,
    startScale: number,
    endScale: number,
    maxAge: number,
    baseOpacity: number,
    additive = false,
  ): void {
    const maxPuffs = this.quality === 'low' ? 18 : this.quality === 'medium' ? 32 : 48;
    if (this.shadowSmokePuffs.length >= maxPuffs) {
      const oldest = this.shadowSmokePuffs.shift();
      if (oldest) {
        this.scene.remove(oldest.sprite);
        if (this.shadowSmokePool.length < 48) {
          this.shadowSmokePool.push({ sprite: oldest.sprite, mat: oldest.mat });
        } else {
          oldest.mat.dispose();
        }
      }
    }
    let slot = this.shadowSmokePool.pop();
    if (!slot) {
      const mat = new THREE.SpriteMaterial({
        map: this.shadowSmokeTex,
        color: colorHex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.frustumCulled = false;
      sprite.renderOrder = additive ? 3 : 4;
      slot = { sprite, mat };
    }
    slot.mat.color.setHex(colorHex);
    slot.mat.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    slot.mat.rotation = Math.random() * Math.PI * 2;
    slot.mat.opacity = 0;
    slot.sprite.position.copy(pos);
    slot.sprite.scale.setScalar(startScale);
    slot.sprite.renderOrder = additive ? 3 : 4;
    this.scene.add(slot.sprite);

    this.shadowSmokePuffs.push({
      sprite: slot.sprite,
      mat: slot.mat,
      vel: new THREE.Vector3(velX, velY, velZ),
      rotSpeed: (Math.random() - 0.5) * 1.45,
      age: 0,
      maxAge,
      startScale,
      endScale,
      baseOpacity,
    });
  }

  /**
   * Spawns a 3D multi-layered soft black shadow smoke vortex & billowing wispy mist burst
   * for vanish/blink/return steps, paired with an `assaura-v1.glb` shadow afterimage.
   */
  public spawnBlackShadowBlinkVfx(
    pos: THREE.Vector3,
    yaw: number,
    scale = 1.0,
    phase: 'vanish' | 'blink' | 'return' = 'blink',
    targetLookPos?: THREE.Vector3,
  ): void {
    const budget = getAssassinVfxBudget(this.quality);
    if (this.shadowBlinkVfx.length >= 10) {
      const oldest = this.shadowBlinkVfx.shift();
      if (oldest) {
        this.scene.remove(oldest.group);
        this.shadowBlinkPool.push({
          group: oldest.group,
          coreMesh: oldest.coreMesh,
          plumeMesh: oldest.plumeMesh,
          groundMesh: oldest.groundMesh,
          coreMat: oldest.coreMat,
          plumeMat: oldest.plumeMat,
          groundMat: oldest.groundMat,
        });
      }
    }

    const slot = this.shadowBlinkPool.pop() ?? this.createShadowBlinkSlot();
    const edgeHex = phase === 'return' ? 0xc81e4b : phase === 'vanish' ? 0x581c87 : 0x7f1d1d;
    const plumeEdgeHex = phase === 'blink' ? 0x4c1d95 : 0x6b172c;

    (slot.coreMat.uniforms.uEdgeColor.value as THREE.Color).setHex(edgeHex);
    (slot.plumeMat.uniforms.uEdgeColor.value as THREE.Color).setHex(plumeEdgeHex);
    (slot.groundMat.uniforms.uEdgeColor.value as THREE.Color).setHex(edgeHex);
    slot.coreMat.uniforms.uTime.value = 0;
    slot.plumeMat.uniforms.uTime.value = 0;
    slot.groundMat.uniforms.uTime.value = 0;
    slot.coreMat.uniforms.uOpacity.value = 0.78;
    slot.plumeMat.uniforms.uOpacity.value = 0.72;
    slot.groundMat.uniforms.uOpacity.value = 0.76;
    slot.plumeMesh.visible = this.quality !== 'low';

    slot.group.position.copy(pos);
    slot.group.rotation.set(0, yaw, 0);
    slot.group.scale.setScalar(scale);
    this.scene.add(slot.group);

    this.shadowBlinkVfx.push({
      ...slot,
      phase,
      age: 0,
      maxAge: phase === 'return' ? 0.88 : phase === 'vanish' ? 0.80 : 0.58,
      baseScale: scale,
    });

    if (phase === 'vanish' || phase === 'blink') {
      this.shadowCloneManager.spawnBlinkAfterimage(
        pos,
        yaw,
        targetLookPos,
        phase === 'vanish' ? 0.62 : 0.48,
        scale * 0.98,
      );
    }

    // Multi-layered wispy billowing black shadow smoke puffs + subtle ambient haze
    const basePuffs = phase === 'return' ? 9 : phase === 'vanish' ? 8 : 5;
    const puffCount = Math.max(3, Math.round(basePuffs * (this.quality === 'low' ? 0.5 : this.quality === 'medium' ? 0.8 : 1.0)));
    for (let i = 0; i < puffCount; i++) {
      const ang = (i / puffCount) * Math.PI * 2 + Math.random() * 0.55;
      const rad = (0.18 + Math.random() * 0.42) * scale;
      const py = pos.y + 0.28 + Math.random() * 1.18;
      _vB.set(pos.x + Math.cos(ang) * rad, py, pos.z + Math.sin(ang) * rad);
      const speedOut = phase === 'return' ? 0.85 + Math.random() * 0.95 : 0.42 + Math.random() * 0.68;
      const velY = 0.45 + Math.random() * 0.95;
      const darkTone = i % 3 === 0 ? 0x050308 : i % 3 === 1 ? 0x0f0816 : 0x1c0814;
      const puffAge = (phase === 'vanish' ? 0.66 : phase === 'return' ? 0.78 : 0.52) + Math.random() * 0.26;
      this.spawnShadowSmokePuff(
        _vB,
        Math.cos(ang) * speedOut,
        velY,
        Math.sin(ang) * speedOut,
        darkTone,
        (0.95 + Math.random() * 0.45) * scale,
        (2.35 + Math.random() * 1.05) * scale,
        puffAge,
        0.54 + Math.random() * 0.16,
        false,
      );
    }

    // Soft colored ambient mist halo behind the dark smoke
    _vA.set(pos.x, pos.y + 0.96, pos.z);
    this.spawnSoftGlowFlash(_vA, edgeHex, (phase === 'return' ? 3.4 : 2.6) * scale, phase === 'return' ? 0.68 : 0.56, phase === 'return' ? 0.26 : 0.20);

    this.spawnInstancedSparks(_vA, Math.round((phase === 'return' ? 14 : 9) * budget.particleMult), 0x050408, 3.8, 1.15);
    this.spawnInstancedSparks(_vA, Math.round((phase === 'return' ? 10 : 6) * budget.particleMult), edgeHex, 4.4, 1.02);
    if (phase === 'return' && budget.allowPointLights) {
      this.flashSkillLight(_vA, 0x991b1b, 3.8, 11);
    }
  }

  private spawnWolfShadowEcho(
    origin: THREE.Vector3,
    yaw: number,
    driftDir: THREE.Vector3,
    opts?: {
      maxAge?: number;
      startScale?: number;
      endScale?: number;
      driftSpeed?: number;
      tintHex?: number;
      eyeHex?: number;
      yOffset?: number;
    },
  ): void {
    if (hasAssAuraShadowVfxParts()) {
      _vA.set(origin.x, origin.y + (opts?.yOffset ?? 0), origin.z);
      this.shadowCloneManager.spawnBlinkAfterimage(
        _vA,
        yaw,
        undefined,
        opts?.maxAge ?? 0.44,
        opts?.startScale ?? 1.02,
        driftDir,
        opts?.driftSpeed ?? 2.2,
      );
      return;
    }

    const budget = getAssassinVfxBudget(this.quality);
    if (this.wolfEchoes.length >= Math.max(4, budget.maxAfterimages * 3)) {
      const oldest = this.wolfEchoes.shift();
      if (oldest) {
        this.scene.remove(oldest.group);
        for (let k = 0; k < oldest.mats.length; k++) oldest.mats[k].dispose();
      }
    }

    const group = new THREE.Group();
    const shadowMat = new THREE.MeshBasicMaterial({
      color: opts?.tintHex ?? 0x18181b,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rimMat = new THREE.MeshBasicMaterial({
      color: 0x991b1b,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const eyeMat = new THREE.MeshBasicMaterial({
      color: opts?.eyeHex ?? 0xf43f5e,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const torso = new THREE.Mesh(this.wolfShadowBodyGeo, shadowMat);
    torso.position.set(0, 0.92, 0);
    torso.rotation.x = Math.PI * 0.14;
    const auraShell = new THREE.Mesh(this.wolfShadowBodyGeo, rimMat);
    auraShell.position.copy(torso.position);
    auraShell.rotation.copy(torso.rotation);
    auraShell.scale.setScalar(1.12);

    const earL = new THREE.Mesh(this.wolfShadowEarGeo, shadowMat);
    earL.position.set(-0.24, 1.88, 0.12);
    earL.rotation.z = 0.24;
    const earR = new THREE.Mesh(this.wolfShadowEarGeo, shadowMat);
    earR.position.set(0.24, 1.88, 0.12);
    earR.rotation.z = -0.24;

    const eyeL = new THREE.Mesh(this.wolfShadowEyeGeo, eyeMat);
    eyeL.position.set(-0.12, 1.56, 0.34);
    eyeL.rotation.z = -0.18;
    const eyeR = new THREE.Mesh(this.wolfShadowEyeGeo, eyeMat);
    eyeR.position.set(0.12, 1.56, 0.34);
    eyeR.rotation.z = 0.18;

    group.add(torso, auraShell, earL, earR, eyeL, eyeR);
    group.position.set(origin.x, origin.y + (opts?.yOffset ?? 0), origin.z);
    group.rotation.y = yaw;
    const startScale = opts?.startScale ?? 0.95;
    group.scale.setScalar(startScale);
    group.frustumCulled = false;
    this.scene.add(group);

    this.wolfEchoes.push({
      group,
      mats: [shadowMat, rimMat, eyeMat],
      age: 0,
      maxAge: opts?.maxAge ?? 0.42,
      driftDir: driftDir.clone().normalize(),
      driftSpeed: opts?.driftSpeed ?? 2.4,
      startScale,
      endScale: opts?.endScale ?? startScale * 1.18,
    });
  }

  private spawnBloodMoonArc(
    origin: THREE.Vector3,
    yaw: number,
    scale = 1.65,
    maxAge = 1.15,
  ): void {
    const group = new THREE.Group();
    const moonMat = createSoftBloodMoonShader(0xc81e4b, 0xfb7185);
    const outerMesh = new THREE.Mesh(this.bloodMoonArcGeo, moonMat);
    outerMesh.renderOrder = 3;

    const haloMat = createSoftBloodMoonShader(0x881337, 0xd946ef);
    const haloMesh = new THREE.Mesh(this.bloodMoonArcGeo, haloMat);
    haloMesh.scale.setScalar(1.36);
    haloMesh.position.z = -0.06;
    haloMesh.renderOrder = 2;

    group.add(haloMesh, outerMesh);
    group.position.set(origin.x, origin.y + 3.25, origin.z);
    group.rotation.set(0, yaw, Math.PI * 0.12);
    group.scale.setScalar(scale * 0.65);
    group.frustumCulled = false;
    this.scene.add(group);

    this.spawnSoftGlowFlash(group.position, 0xc81e4b, scale * 3.8, maxAge * 0.96, 0.28);

    this.wolfEchoes.push({
      group,
      mats: [moonMat, haloMat],
      age: 0,
      maxAge,
      driftDir: new THREE.Vector3(0, 1, 0),
      driftSpeed: 0.48,
      startScale: scale * 0.65,
      endScale: scale * 1.38,
    });
  }

  private acquireDimClawInstance(): {
    group: THREE.Group;
    voidMat: THREE.ShaderMaterial;
    glowMat: THREE.ShaderMaterial;
  } {
    const recycled = this.dimClawPool.pop();
    if (recycled) return recycled;

    const group = new THREE.Group();
    const voidMat = createDimensionalClawRiftShader(true);
    const glowMat = createDimensionalClawRiftShader(false);

    // 4 parallel layered claw spatial tears (pitch-black core + crimson-rose dimensional glow)
    const offsets = [
      { y: 0.24, z: -0.02, sx: 0.88, sy: 0.88, rotZ: 0.04 },
      { y: 0.08, z: 0.02, sx: 1.04, sy: 1.02, rotZ: 0.01 },
      { y: -0.08, z: 0.02, sx: 1.0, sy: 1.0, rotZ: -0.01 },
      { y: -0.24, z: -0.02, sx: 0.84, sy: 0.86, rotZ: -0.04 },
    ];
    for (let i = 0; i < offsets.length; i++) {
      const o = offsets[i];
      const glowMesh = new THREE.Mesh(this.dimClawGeo, glowMat);
      glowMesh.position.set(0, o.y, o.z - 0.005);
      glowMesh.scale.set(o.sx * 1.04, o.sy * 1.18, 1);
      glowMesh.rotation.z = o.rotZ;
      glowMesh.renderOrder = 5;

      const voidMesh = new THREE.Mesh(this.dimClawGeo, voidMat);
      voidMesh.position.set(0, o.y, o.z);
      voidMesh.scale.set(o.sx, o.sy, 1);
      voidMesh.rotation.z = o.rotZ;
      voidMesh.renderOrder = 6;

      group.add(glowMesh, voidMesh);
    }
    group.frustumCulled = false;
    return { group, voidMat, glowMat };
  }

  private spawnDimensionalClawRift(
    origin: THREE.Vector3,
    yaw: number,
    pitch: number,
    roll: number,
    forwardDir: THREE.Vector3,
    startScale = 0.88,
    endScale = 1.48,
    maxAge = 0.34,
    edgeHex = 0xdc2626,
    hotHex = 0xf43f5e,
  ): void {
    if (this.dimClaws.length >= 16) {
      const oldest = this.dimClaws.shift();
      if (oldest) {
        this.scene.remove(oldest.group);
        this.dimClawPool.push({
          group: oldest.group,
          voidMat: oldest.voidMat,
          glowMat: oldest.glowMat,
        });
      }
    }
    const inst = this.acquireDimClawInstance();
    inst.voidMat.uniforms.uEdgeColor.value.setHex(edgeHex);
    inst.glowMat.uniforms.uEdgeColor.value.setHex(edgeHex);
    inst.glowMat.uniforms.uHotColor.value.setHex(hotHex);
    inst.voidMat.uniforms.uOpacity.value = 1;
    inst.glowMat.uniforms.uOpacity.value = 1;
    inst.voidMat.uniforms.uProgress.value = 0.08;
    inst.glowMat.uniforms.uProgress.value = 0.08;

    inst.group.position.copy(origin);
    inst.group.rotation.set(pitch, yaw, roll, 'YXZ');
    inst.group.scale.setScalar(startScale);
    this.scene.add(inst.group);

    this.dimClaws.push({
      ...inst,
      age: 0,
      maxAge,
      startScale,
      endScale,
      driftDir: forwardDir.clone().normalize(),
    });
  }

  public spawnWolfClawImpactVfx(
    step: number,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    charPos: THREE.Vector3,
    opts?: {
      groundY?: number;
      spawnShockwave?: (pos: THREE.Vector3, hex: number) => void;
    },
  ): void {
    const budget = getAssassinVfxBudget(this.quality);
    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const groundY = opts?.groundY ?? charPos.y;
    const strikePos = _vA.copy(origin);

    if (step === 1) {
      // Beat 1: Right diagonal downward black-red dimensional rift claw tear
      this.spawnDimensionalClawRift(strikePos, yaw, 0.14, -0.58, dir, 0.86, 1.38, 0.30, 0xdc2626, 0xfb7185);
      _vB.copy(strikePos).addScaledVector(dir, -0.35);
      _vB.y += 0.28;
      _vC.copy(strikePos).addScaledVector(dir, 0.45);
      _vC.y -= 0.28;
      this.spawnLightningBolt(_vB, _vC, {
        maxAge: 0.16,
        jag: 0.18,
        width: 0.038,
        branches: 1,
        glowHex: 0xdc2626,
      });
      this.spawnInstancedSparks(strikePos, Math.round(14 * budget.particleMult), 0xdc2626, 8.6, 0.96);
      this.spawnInstancedSparks(strikePos, Math.round(8 * budget.particleMult), 0x18181b, 6.8, 0.92);
    } else if (step === 2) {
      // Beat 2: Left diagonal upward counter black-red dimensional rift claw tear
      this.spawnDimensionalClawRift(strikePos, yaw, -0.14, 0.56, dir, 0.92, 1.48, 0.32, 0xe11d48, 0xfda4af);
      _vB.copy(strikePos).addScaledVector(dir, -0.35);
      _vB.y -= 0.28;
      _vC.copy(strikePos).addScaledVector(dir, 0.48);
      _vC.y += 0.32;
      this.spawnLightningBolt(_vB, _vC, {
        maxAge: 0.18,
        jag: 0.20,
        width: 0.042,
        branches: 1,
        glowHex: 0xf43f5e,
      });
      this.spawnInstancedSparks(strikePos, Math.round(22 * budget.particleMult), 0xf43f5e, 9.8, 1.15);
      this.spawnInstancedSparks(strikePos, Math.round(10 * budget.particleMult), 0x09090b, 7.2, 0.96);
    } else {
      // Beat 3: X-cross dual black-red dimensional rift claw rupture + spatial ground crack
      this.spawnDimensionalClawRift(strikePos, yaw, 0.18, -0.52, dir, 1.02, 1.72, 0.36, 0xdc2626, 0xfda4af);
      this.spawnDimensionalClawRift(strikePos, yaw, 0.18, 0.52, dir, 1.02, 1.72, 0.36, 0x991b1b, 0xf43f5e);
      this.spawnGroundFissure(strikePos, yaw, groundY, 0x090407, 0xdc2626, 1.55, 0.52);
      _vB.set(strikePos.x, groundY + 0.08, strikePos.z);
      opts?.spawnShockwave?.(_vB, 0xdc2626);
      this.spawnRadialLightningBurst(
        strikePos,
        1.65,
        Math.max(3, Math.round(5 * budget.boltCountMult)),
        0xdc2626,
      );
      this.spawnInstancedSparks(strikePos, Math.round(28 * budget.particleMult), 0xf43f5e, 10.8, 1.28);
      this.spawnInstancedSparks(strikePos, Math.round(14 * budget.particleMult), 0x09090b, 8.2, 1.1);
      if (budget.allowPointLights) {
        this.flashSkillLight(strikePos, 0xdc2626, 6.4, 14);
      }
    }
  }

  public spawnAssassinSkillVfx(
    skillId: string,
    beat: string,
    origin: THREE.Vector3,
    forwardDir: THREE.Vector3,
    targetPos: THREE.Vector3,
    opts?: {
      visualOnly?: boolean;
      groundY?: number;
      slopePitch?: number;
      beatIndex?: number;
      aoeRadius?: number;
      getLeftHandPos?: (out: THREE.Vector3) => THREE.Vector3;
      getRightHandPos?: (out: THREE.Vector3) => THREE.Vector3;
      onCameraShake?: (amount: number) => void;
      onTriggerHitStop?: (durationSec: number) => void;
    },
  ): void {
    const budget = getAssassinVfxBudget(this.quality);
    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const groundY = opts?.groundY ?? targetPos.y;
    const beatIdx = opts?.beatIndex ?? 0;
    const aoeRadius = opts?.aoeRadius ?? 4.2;
    const strikePos = _vA.copy(origin).addScaledVector(dir, 1.25);
    strikePos.y = Math.max(groundY + 1.15, origin.y);
    const backDir = _vTmp.copy(dir).multiplyScalar(-1);

    // Spawn pooled Shadow Clones (dash_swap / repeat_strike / surround / hybrid)
    this.shadowCloneManager.spawnForSkill(skillId, beat, origin, dir, targetPos, groundY);

    // Trigger Giant Dire Wolf Avatar Bite (Lv.40 & Lv.50 + Wolf bursts); yield GLB pool on bite beats
    const spawnedBite = this.direWolfBite.spawnIfEnabled(skillId, beat, origin, targetPos, {
      visualOnly: opts?.visualOnly,
      groundY,
      slopePitch: opts?.slopePitch,
      onCameraShake: opts?.onCameraShake,
      onTriggerHitStop: opts?.onTriggerHitStop,
      onSpawnHighlightLight: (pos, colorHex, intensity, radius) => {
        this.flashSkillLight(pos, colorHex, intensity, radius);
      },
      onSpawnShadowEmbers: (pos, count, colorHex) => {
        this.spawnInstancedSparks(pos, count, colorHex, 10.6, 1.32);
      },
    });

    if (!spawnedBite) {
      // Spawn cached & Object-Pooled skillass-v2.glb 3D VFX (with procedural fallback & Low/Med/High scaling)
      this.assassinGlbPool.spawn(skillId, beat, origin, targetPos, dir, groundY, beatIdx, this.quality, {
        visualOnly: opts?.visualOnly,
        onSpawnHighlightLight: (pos, colorHex, intensity, radius) => {
          this.flashSkillLight(pos, colorHex, intensity, radius);
        },
        onSpawnShadowEmbers: (pos, count, colorHex) => {
          this.spawnInstancedSparks(pos, count, colorHex, 9.6, 1.22);
        },
        onCameraShake: opts?.onCameraShake,
      });
    }

    const spawnDimAirSlash = (
      atPos: THREE.Vector3,
      pitch: number,
      roll: number,
      startS: number,
      endS: number,
      ageSec: number,
      edgeHex = 0xdc2626,
      hotHex = 0xf43f5e,
      yawOffset = 0,
    ) => {
      this.spawnDimensionalClawRift(atPos, yaw + yawOffset, pitch, roll, dir, startS, endS, ageSec, edgeHex, hotHex);
      this.spawnSlashCrescentBurst(
        atPos,
        yaw + yawOffset,
        pitch,
        roll,
        0x090205,
        hotHex,
        startS * 0.72,
        endS * 1.18,
        ageSec * 0.82,
        (roll >= 0 ? 1 : -1) * 13.5,
      );
    };

    // 1. Shadow Jab (Lv.1): snappy black-crimson dimensional puncture tear
    if (beat === 'ass_shadow_jab' || skillId === 'assassin_dagger_1') {
      const sgn = beatIdx % 2 === 0 ? 1 : -1;
      spawnDimAirSlash(strikePos, 0.08, sgn * 0.42, 0.72, 1.24, 0.24, 0xdc2626, 0xf43f5e);
      this.spawnInstancedSparks(strikePos, Math.round(12 * budget.particleMult), 0x09090b, 7.6, 0.95);
      this.spawnInstancedSparks(strikePos, Math.round(10 * budget.particleMult), 0xdc2626, 6.8, 0.90);
      return;
    }

    // 2. Crimson Step (Lv.10): red-black air-tear dash wake + horizontal spatial cleave
    if (beat === 'ass_crimson_step' || beat === 'ass_crimson_cut' || skillId === 'assassin_dagger_2') {
      if (beat === 'ass_crimson_step') {
        _vB.set(origin.x, groundY + 1.05, origin.z);
        this.spawnDimensionalClawRift(_vB, yaw, 0.14, 0.24, backDir, 0.78, 1.32, 0.28, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(14 * budget.particleMult), 0x09090b, 8.2, 1.0);
        this.spawnInstancedSparks(_vB, Math.round(14 * budget.particleMult), 0xdc2626, 9.2, 1.05);
      } else {
        spawnDimAirSlash(strikePos, 0.06, 0.22, 0.88, 1.56, 0.28, 0xdc2626, 0xfb7185);
        this.spawnInstancedSparks(strikePos, Math.round(20 * budget.particleMult), 0xf43f5e, 9.4, 1.08);
      }
      return;
    }

    // 3. Fang Cross (Lv.15): twin X-cross red-black dimensional air rips
    if (beat === 'ass_fang_cross' || skillId === 'assassin_dagger_3') {
      spawnDimAirSlash(strikePos, 0.20, 0.66, 0.92, 1.66, 0.30, 0xdc2626, 0xfb7185);
      spawnDimAirSlash(strikePos, 0.20, -0.66, 0.92, 1.66, 0.30, 0x991b1b, 0xf43f5e);
      this.spawnInstancedSparks(strikePos, Math.round(22 * budget.particleMult), 0xdc2626, 9.8, 1.12);
      this.spawnInstancedSparks(strikePos, Math.round(12 * budget.particleMult), 0x09090b, 7.6, 1.0);
      if (budget.allowPointLights) this.flashSkillLight(strikePos, 0xdc2626, 5.8, 13);
      return;
    }

    // 4. Phantom Feint (Lv.20): spatial afterimage crack + dual dimensional air slice
    if (beat === 'ass_phantom_feint_1' || beat === 'ass_phantom_feint_2' || skillId === 'assassin_dagger_4') {
      if (beat === 'ass_phantom_feint_1') {
        _vB.set(origin.x, groundY + 1.08, origin.z);
        this.spawnDimensionalClawRift(_vB, yaw, -0.18, 0.45, backDir, 0.85, 1.42, 0.32, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0x09090b, 7.4, 1.05);
        this.spawnInstancedSparks(_vB, Math.round(10 * budget.particleMult), 0xdc2626, 8.0, 0.95);
      } else {
        spawnDimAirSlash(strikePos, 0.14, 0.46, 0.94, 1.72, 0.30, 0xdc2626, 0xfb7185);
        spawnDimAirSlash(strikePos, -0.14, -0.46, 0.94, 1.72, 0.30, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(strikePos, Math.round(24 * budget.particleMult), 0xf43f5e, 9.6, 1.15);
      }
      return;
    }

    // 5. Blood Crescent (Lv.25): sweeping red-black horizon air rupture + jagged spatial fracture
    if (beat === 'ass_blood_crescent' || skillId === 'assassin_dagger_5') {
      spawnDimAirSlash(strikePos, 0.08, 0.16, 1.08, 2.02, 0.34, 0xdc2626, 0xfda4af);
      spawnDimAirSlash(strikePos, -0.08, -0.16, 1.0, 1.88, 0.32, 0x991b1b, 0xf43f5e);
      _vB.copy(strikePos).addScaledVector(dir, -0.6);
      _vC.copy(strikePos).addScaledVector(dir, 1.2);
      this.spawnLightningBolt(_vB, _vC, {
        maxAge: 0.24,
        jag: 0.28,
        width: 0.048,
        branches: Math.max(1, Math.round(2 * budget.boltCountMult)),
        glowHex: 0xdc2626,
      });
      this.spawnInstancedSparks(strikePos, Math.round(26 * budget.particleMult), 0xdc2626, 10.4, 1.25);
      this.spawnInstancedSparks(strikePos, Math.round(14 * budget.particleMult), 0x09090b, 8.2, 1.05);
      if (budget.allowPointLights) this.flashSkillLight(strikePos, 0xdc2626, 6.8, 15);
      return;
    }

    // 6. Wolf Blink Strike (Lv.30): dimensional shadow crack dash -> crossing red-black spatial execution
    if (beat === 'ass_wolf_blink_dash' || beat === 'ass_wolf_blink_strike' || skillId === 'assassin_dagger_6') {
      if (beat === 'ass_wolf_blink_dash') {
        _vB.set(origin.x, groundY + 1.08, origin.z);
        spawnDimAirSlash(_vB, 0.12, -0.44, 0.88, 1.48, 0.28, 0xdc2626, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(18 * budget.particleMult), 0x09090b, 8.4, 1.05);
        this.spawnInstancedSparks(_vB, Math.round(14 * budget.particleMult), 0xdc2626, 9.8, 1.05);
      } else {
        _vB.set(targetPos.x, groundY + 1.22, targetPos.z);
        spawnDimAirSlash(_vB, 0.22, 0.56, 1.08, 1.98, 0.36, 0xdc2626, 0xfda4af);
        spawnDimAirSlash(_vB, -0.18, -0.56, 1.08, 1.98, 0.36, 0x991b1b, 0xf43f5e);
        this.spawnLightningBolt(origin, _vB, {
          maxAge: 0.24,
          jag: 0.32,
          width: 0.056,
          branches: Math.max(1, Math.round(2 * budget.boltCountMult)),
          glowHex: 0xdc2626,
          withLight: budget.allowPointLights,
        });
        this.spawnInstancedSparks(_vB, Math.round(28 * budget.particleMult), 0xf43f5e, 11.2, 1.3);
        this.spawnInstancedSparks(_vB, Math.round(14 * budget.particleMult), 0x09090b, 8.4, 1.15);
      }
      return;
    }

    // 7. Umbral Flurry (Lv.35): rapid criss-crossing red-black air dimension rips (zero geometric cylinder bands)
    if (beat === 'ass_umbral_hit' || skillId === 'assassin_dagger_7') {
      const sgn = beatIdx % 2 === 0 ? 1 : -1;
      const yawOff = (beatIdx - 1.5) * 0.32;
      spawnDimAirSlash(strikePos, 0.16 * sgn, sgn * 0.58, 0.88, 1.62, 0.26, 0xdc2626, 0xf43f5e, yawOff);
      this.spawnInstancedSparks(strikePos, Math.round(14 * budget.particleMult), 0xf43f5e, 10.0, 1.05);
      this.spawnInstancedSparks(strikePos, Math.round(10 * budget.particleMult), 0x09090b, 7.6, 0.98);
      return;
    }

    // 8. Eclipse Execution (Lv.40): target mark rift -> devastating multi-angle dimensional air shatter
    if (beat === 'ass_eclipse_mark' || beat === 'ass_eclipse_cleave' || skillId === 'assassin_dagger_8') {
      if (beat === 'ass_eclipse_mark') {
        _vB.set(origin.x, groundY + 1.05, origin.z);
        this.spawnDimensionalClawRift(_vB, yaw, 0.08, -0.35, dir, 0.78, 1.28, 0.26, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0xdc2626, 8.8, 1.1);
      } else {
        _vB.set(targetPos.x, groundY + 1.22, targetPos.z);
        spawnDimAirSlash(_vB, 0.22, 0.62, 1.25, 2.38, 0.42, 0xdc2626, 0xfda4af, 0.25);
        spawnDimAirSlash(_vB, -0.18, -0.62, 1.25, 2.38, 0.42, 0x991b1b, 0xf43f5e, -0.25);
        spawnDimAirSlash(_vB, 0.06, 0.04, 1.18, 2.24, 0.38, 0xe11d48, 0xfb7185, 0.95);
        this.spawnRadialLightningBurst(
          _vB,
          aoeRadius * 0.92,
          Math.max(4, Math.round(8 * budget.boltCountMult)),
          0xdc2626,
        );
        this.spawnInstancedSparks(_vB, Math.round(36 * budget.particleMult), 0xf43f5e, 12.0, 1.45);
        this.spawnInstancedSparks(_vB, Math.round(18 * budget.particleMult), 0x09090b, 9.2, 1.25);
        if (budget.allowPointLights) this.flashSkillLight(_vB, 0xdc2626, 7.6, 17);
      }
      return;
    }

    // 9. Sovereign of Shadows (Lv.50): pure red-black dimensional space sundering (no spheres or torus rings)
    if (
      beat === 'ass_sovereign_domain' ||
      beat === 'ass_sovereign_rift' ||
      beat === 'ass_sovereign_finisher' ||
      skillId === 'assassin_dagger_9'
    ) {
      if (beat === 'ass_sovereign_domain') {
        _vB.set(origin.x, groundY + 1.18, origin.z);
        spawnDimAirSlash(_vB, 0.14, 0.46, 1.18, 2.15, 0.44, 0x991b1b, 0xf43f5e, 0.35);
        spawnDimAirSlash(_vB, -0.14, -0.46, 1.18, 2.15, 0.44, 0xdc2626, 0xfb7185, -0.35);
        this.spawnInstancedSparks(_vB, Math.round(24 * budget.particleMult), 0x09090b, 9.0, 1.25);
        this.spawnInstancedSparks(_vB, Math.round(18 * budget.particleMult), 0xdc2626, 10.2, 1.2);
      } else if (beat === 'ass_sovereign_rift') {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        spawnDimAirSlash(strikePos, 0.16 * sgn, sgn * 0.54, 1.05, 1.92, 0.30, 0xdc2626, 0xfda4af, (beatIdx - 1.5) * 0.45);
        this.spawnLightningBolt(origin, _vB.copy(origin).addScaledVector(dir, 5.2), {
          maxAge: 0.24,
          jag: 0.36,
          width: 0.056,
          branches: Math.max(1, Math.round(2 * budget.boltCountMult)),
          glowHex: 0xf43f5e,
        });
        this.spawnInstancedSparks(strikePos, Math.round(20 * budget.particleMult), 0xdc2626, 11.4, 1.3);
      } else {
        _vB.set(targetPos.x, groundY + 1.32, targetPos.z);
        for (let k = 0; k < 4; k++) {
          const ang = (k / 4) * Math.PI + 0.32;
          const sgn = k % 2 === 0 ? 1 : -1;
          spawnDimAirSlash(_vB, 0.22 * sgn, sgn * (0.42 + (k % 2) * 0.32), 1.34, 2.58, 0.46, 0xdc2626, 0xfda4af, ang);
        }
        this.spawnRadialLightningBurst(
          _vB,
          aoeRadius * 1.08,
          Math.max(5, Math.round(10 * budget.boltCountMult)),
          0xf43f5e,
        );
        this.spawnInstancedSparks(_vB, Math.round(44 * budget.particleMult), 0xdc2626, 13.0, 1.6);
        this.spawnInstancedSparks(_vB, Math.round(24 * budget.particleMult), 0x09090b, 10.2, 1.45);
        if (budget.allowPointLights) this.flashSkillLight(_vB, 0xdc2626, 8.4, 19);
      }
      return;
    }

    // 10. Wolf Slot 1: Savage Rend — fierce red-black dimensional claw slashes
    if (beat === 'wolf_rend_r' || beat === 'wolf_rend_l' || skillId === 'assassin_wolf_1') {
      const sgn = beat === 'wolf_rend_l' ? 1 : -1;
      spawnDimAirSlash(strikePos, 0.16 * sgn, sgn * 0.56, 0.98, 1.82, 0.32, 0xdc2626, 0xfda4af);
      this.spawnInstancedSparks(strikePos, Math.round(22 * budget.particleMult), 0xf43f5e, 9.8, 1.2);
      this.spawnInstancedSparks(strikePos, Math.round(12 * budget.particleMult), 0x09090b, 7.8, 1.05);
      return;
    }

    // 11. Wolf Slot 2: Dire Pounce — spatial shadow tear leap & X-cross dimensional slam
    if (beat === 'wolf_pounce_leap' || beat === 'wolf_pounce_slam' || skillId === 'assassin_wolf_2') {
      if (beat === 'wolf_pounce_leap') {
        _vB.set(origin.x, groundY + 1.05, origin.z);
        this.spawnDimensionalClawRift(_vB, yaw, -0.16, 0.42, backDir, 0.88, 1.48, 0.30, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0x09090b, 8.6, 1.1);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0xdc2626, 9.4, 1.1);
      } else {
        _vB.set(targetPos.x, groundY + 1.18, targetPos.z);
        spawnDimAirSlash(_vB, 0.24, 0.62, 1.14, 2.08, 0.36, 0xdc2626, 0xfda4af);
        spawnDimAirSlash(_vB, 0.24, -0.62, 1.14, 2.08, 0.36, 0x991b1b, 0xf43f5e);
        this.spawnInstancedSparks(_vB, Math.round(28 * budget.particleMult), 0xf43f5e, 11.0, 1.35);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0x09090b, 8.6, 1.2);
        if (budget.allowPointLights) this.flashSkillLight(_vB, 0xdc2626, 6.8, 15);
      }
      return;
    }

    // 12. Wolf Slot 3: Crimson Claw Vortex — spiraling omni-angle dimensional air slashes (no geometric rings)
    if (beat === 'wolf_vortex_pull' || beat === 'wolf_vortex_hit' || skillId === 'assassin_wolf_3') {
      _vB.set(origin.x, groundY + 1.18, origin.z);
      if (beat === 'wolf_vortex_pull') {
        const sgn = beatIdx % 2 === 0 ? 1 : -1;
        spawnDimAirSlash(_vB, 0.14 * sgn, sgn * 0.44, 1.08, 1.92, 0.30, 0xdc2626, 0xf43f5e, beatIdx * 1.15);
        this.spawnInstancedSparks(_vB, Math.round(18 * budget.particleMult), 0xdc2626, 10.2, 1.2);
        this.spawnInstancedSparks(_vB, Math.round(12 * budget.particleMult), 0x09090b, 8.2, 1.1);
      } else {
        spawnDimAirSlash(_vB, 0.22, 0.64, 1.26, 2.38, 0.40, 0xdc2626, 0xfda4af, 0.4);
        spawnDimAirSlash(_vB, -0.22, -0.64, 1.26, 2.38, 0.40, 0x991b1b, 0xf43f5e, -0.4);
        this.spawnRadialLightningBurst(
          _vB,
          aoeRadius * 0.92,
          Math.max(4, Math.round(9 * budget.boltCountMult)),
          0xdc2626,
        );
        this.spawnInstancedSparks(_vB, Math.round(32 * budget.particleMult), 0xf43f5e, 11.8, 1.4);
        this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0x09090b, 9.2, 1.25);
      }
      return;
    }

    // 13. Wolf Slot 4: Fenrir Roar — Soft Atmospheric Blood Moon + Diffused Crimson-Violet Bloom
    if (beat === 'wolf_roar_moon') {
      _vB.set(origin.x - dir.x * 1.4, groundY, origin.z - dir.z * 1.4);
      this.spawnBloodMoonArc(_vB, yaw, 1.92, 1.28);
      _vC.set(origin.x, groundY + 1.35, origin.z);
      this.spawnSoftGlowFlash(_vC, 0x9f1239, 5.2, 0.72, 0.24);
      this.spawnSoftGlowFlash(_vC, 0x581c87, 6.4, 0.85, 0.18);
      spawnDimAirSlash(_vC, 0.14, 0.42, 1.18, 2.15, 0.52, 0xbe123c, 0xfda4af);
      this.spawnInstancedSparks(_vC, Math.round(18 * budget.particleMult), 0xe11d48, 7.2, 1.18);
      this.spawnInstancedSparks(_vC, Math.round(12 * budget.particleMult), 0x09090b, 5.8, 1.12);
    } else if (beat === 'wolf_roar_burst') {
      _vB.set(origin.x, groundY + 1.35, origin.z);
      // Large feathered crimson-rose & deep-violet bloom clouds for soft diffused light
      this.spawnSoftGlowFlash(_vB, 0xe11d48, 6.8, 0.88, 0.30);
      this.spawnSoftGlowFlash(_vB, 0x7e22ce, 8.4, 1.02, 0.20);
      for (let k = 0; k < 4; k++) {
        const ang = (k / 4) * Math.PI + 0.28;
        const sgn = k % 2 === 0 ? 1 : -1;
        spawnDimAirSlash(_vB, 0.20 * sgn, sgn * 0.56, 1.32, 2.58, 0.56, 0xbe123c, 0xfda4af, ang);
      }
      this.spawnRadialLightningBurst(
        _vB,
        aoeRadius * 1.05,
        Math.max(4, Math.round(9 * budget.boltCountMult)),
        0xe11d48,
      );
      this.spawnInstancedSparks(_vB, Math.round(36 * budget.particleMult), 0xfb7185, 9.6, 1.48);
      this.spawnInstancedSparks(_vB, Math.round(20 * budget.particleMult), 0x09090b, 7.2, 1.38);
      if (budget.allowPointLights) this.flashSkillLight(_vB, 0xe11d48, 5.8, 19);
    } else {
      _vC.set(origin.x, groundY + 1.25, origin.z);
      this.spawnSoftGlowFlash(_vC, 0xbe123c, 5.6, 0.72, 0.22);
      const boltCount = Math.max(3, Math.round(5 * budget.boltCountMult));
      for (let i = 0; i < boltCount; i++) {
        const ang = (i / boltCount) * Math.PI * 2 + Math.random() * 0.4;
        const rad = aoeRadius * (0.35 + (i % 3) * 0.24);
        _vB.set(origin.x + Math.cos(ang) * rad, groundY + 0.08, origin.z + Math.sin(ang) * rad);
        _vC.set(_vB.x, groundY + 13.0, _vB.z);
        this.spawnLightningBolt(_vC, _vB, {
          maxAge: 0.42,
          jag: 0.42,
          width: 0.058,
          branches: 2,
          glowHex: i % 2 === 0 ? 0xc81e4b : 0xfb7185,
          withLight: budget.allowPointLights && i === 0,
        });
      }
      this.spawnInstancedSparks(origin, Math.round(22 * budget.particleMult), 0xe11d48, 8.2, 1.3);
    }
  }

  public spawnAssassinPlungeVanishVfx(pos: THREE.Vector3, forwardDir: THREE.Vector3): void {
    const budget = getAssassinVfxBudget(this.quality);
    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);

    _vA.set(pos.x, pos.y + 0.95, pos.z);
    this.spawnBlackShadowBlinkVfx(pos, yaw, 0.94, 'vanish');
    this.spawnSoftGlowFlash(_vA, 0x991b1b, 1.9, 0.24, 0.65);
    this.spawnDimensionalClawRift(_vA, yaw, -0.35, 0.48, _up, 0.72, 1.32, 0.26, 0xdc2626, 0xf43f5e);
    this.spawnInstancedSparks(_vA, Math.round(16 * budget.particleMult), 0xdc2626, 9.6, 1.05);
    this.spawnInstancedSparks(_vA, Math.round(14 * budget.particleMult), 0x050408, 7.2, 1.0);
    if (budget.allowPointLights) this.flashSkillLight(_vA, 0xdc2626, 5.2, 12);
  }

  public spawnAssassinPlungeSlamVfx(
    impactPos: THREE.Vector3,
    groundY: number,
    forwardDir: THREE.Vector3,
  ): void {
    const budget = getAssassinVfxBudget(this.quality);
    const dir = _vDir.copy(forwardDir);
    if (dir.lengthSq() < 0.0001) dir.set(0, 0, 1);
    dir.normalize();
    const yaw = Math.atan2(dir.x, dir.z);

    _vA.set(impactPos.x, groundY + 0.48, impactPos.z);
    this.spawnDimensionalClawRift(_vA, yaw, Math.PI * 0.42, 0.35, dir, 1.05, 2.05, 0.36, 0xdc2626, 0xfda4af);
    this.spawnDimensionalClawRift(_vA, yaw + Math.PI * 0.5, Math.PI * 0.42, -0.35, dir, 1.05, 2.05, 0.36, 0x991b1b, 0xf43f5e);
    this.spawnRadialLightningBurst(
      _vB.set(impactPos.x, groundY + 0.42, impactPos.z),
      3.4,
      Math.max(4, Math.round(8 * budget.boltCountMult)),
      0xdc2626,
    );
    this.spawnInstancedSparks(_vB, Math.round(32 * budget.particleMult), 0xf43f5e, 11.4, 1.35);
    this.spawnInstancedSparks(_vB, Math.round(16 * budget.particleMult), 0x09090b, 8.6, 1.2);
    if (budget.allowPointLights) this.flashSkillLight(_vB, 0xdc2626, 7.2, 16);
  }

  public update(
    dt: number,
    playerPos: THREE.Vector3,
    monsters: DemonMonster[],
    crystals: InteractiveCrystal[],
    cb: SkillCallbacks,
  ): void {
    this.assassinGlbPool.update(dt);
    this.shadowCloneManager.update(dt, {
      onSpawnShadowParticles: (pos, count, colorHex) => {
        this.spawnInstancedSparks(pos, count, colorHex, 7.8, 1.08);
      },
      onCloneStrikeArc: (pos, yaw, rollSign) => {
        _vTmp.set(Math.sin(yaw), 0, Math.cos(yaw));
        this.spawnDimensionalClawRift(pos, yaw, 0.14 * rollSign, 0.48 * rollSign, _vTmp, 0.65, 1.18, 0.22, 0xdc2626, 0xf43f5e);
      },
    });
    this.direWolfBite.update(dt);
    // Decay static skill point lights
    for (let i = 0; i < this.skillLights.length; i++) {
      const pt = this.skillLights[i];
      if (pt.intensity > 0) {
        pt.intensity = Math.max(0, pt.intensity - this.skillLightDecay[i] * dt);
      }
    }

    // 0b. Pooled Soft Glow Bloom Flashes
    for (let i = this.glowFlashes.length - 1; i >= 0; i--) {
      const gf = this.glowFlashes[i];
      gf.age += dt;
      const p = gf.age / gf.maxAge;
      if (p >= 1) {
        this.scene.remove(gf.sprite);
        if (this.glowFlashPool.length < 24) {
          this.glowFlashPool.push({ sprite: gf.sprite, mat: gf.mat });
        } else {
          gf.mat.dispose();
        }
        this.glowFlashes.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      gf.sprite.scale.setScalar(THREE.MathUtils.lerp(gf.startScale, gf.endScale, easeOut));
      gf.mat.opacity = Math.pow(1 - p, 1.55) * gf.baseOpacity;
    }

    // 1. Transient Jagged Lightning Bolts
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.age += dt;
      const p = b.age / b.maxAge;
      if (p >= 1) {
        this.recycleBolt(b);
        this.bolts.splice(i, 1);
        continue;
      }

      b.reseedTimer -= dt;
      if (b.reseedTimer <= 0) {
        b.reseedTimer = this.quality === 'low' ? 0.085 : this.quality === 'medium' ? 0.065 : 0.048;
        const seed = Math.random() * 100;
        populateBoltGeometry(b.meshCore.geometry, b.start, b.end, b.segments, b.jag, b.width * 0.50, b.branches, seed);
        populateBoltGeometry(b.meshGlow.geometry, b.start, b.end, b.segments, b.jag, b.width * 2.15, b.branches, seed);
      }

      const fade = Math.pow(1 - p, 1.35);
      b.matCore.opacity = fade;
      b.matGlow.uniforms.uOpacity.value = fade * 0.88;
    }

    // 2. Throwing Boomerang Shield + Live Hand Lightning Tether
    for (let i = this.boomerangs.length - 1; i >= 0; i--) {
      const bm = this.boomerangs[i];
      bm.age += dt;
      if (bm.getLeftHandPos) {
        bm.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }

      let finished = false;
      if (bm.age <= bm.outboundDur) {
        const t = bm.age / bm.outboundDur;
        const ease = 1 - Math.pow(1 - t, 2);
        bm.pos.lerpVectors(bm.startPos, bm.apexPos, ease);
        bm.pos.y += Math.sin(t * Math.PI) * 0.35;
      } else {
        const rt = (bm.age - bm.outboundDur) / bm.returnDur;
        if (rt >= 1) {
          finished = true;
        } else {
          const ease = rt * rt * (3 - 2 * rt);
          bm.pos.lerpVectors(bm.apexPos, _vA, ease);
          bm.pos.y += Math.sin(rt * Math.PI) * 0.28;
        }
      }

      bm.group.position.copy(bm.pos);
      bm.group.rotation.y += dt * 26;
      if (this.quality !== 'low') {
        this.skillLights[0].position.copy(bm.pos);
        this.skillLights[0].intensity = 5.5;
      }

      // Live natural lightning tether pulling between hand & spinning shield
      const seed = bm.age * 35;
      const tetherSegs = this.quality === 'low' ? 6 : 10;
      const tetherBranches = this.quality === 'low' ? 0 : 1;
      populateBoltGeometry(bm.tetherA.meshCore.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.028, tetherBranches, seed);
      populateBoltGeometry(bm.tetherA.meshGlow.geometry, _vA, bm.pos, tetherSegs, 0.24, 0.078, tetherBranches, seed);
      populateBoltGeometry(bm.tetherB.meshCore.geometry, _vA, bm.pos, Math.max(5, tetherSegs - 2), 0.34, 0.022, 0, seed + 19.4);

      bm.sparkTimer -= dt;
      if (bm.sparkTimer <= 0) {
        bm.sparkTimer = this.quality === 'low' ? 0.08 : 0.045;
        cb.spawnSparks(bm.pos, _up, 4, 0x7dd3fc);
      }

      const isReturning = bm.age > bm.outboundDur;
      const hitSet = isReturning ? bm.returnHitSet : bm.outboundHitSet;
      for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
        const m = monsters[mIdx];
        if (m.state === 'dead') continue;
        if (Math.abs(m.position.y - bm.pos.y) > 6.2) continue;
        if (hitSet.has(m)) continue;
        const mY = m.position.y + m.stats.hpBarHeight * 0.48;
        const d = Math.hypot(m.position.x - bm.pos.x, (mY - bm.pos.y) * 0.75, m.position.z - bm.pos.z);
        if (d <= 1.65) {
          hitSet.add(m);
          if (!bm.visualOnly) {
            _vDir.subVectors(m.position, playerPos).normalize();
            cb.onMonsterHit(m, isReturning ? 44 : 50, bm.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(bm.pos, _up, 20, 0x7dd3fc);
          this.spawnLightningBolt(_vA, bm.pos, { maxAge: 0.22, jag: 0.28, width: 0.04, branches: 2 });
        }
      }

      const pvpT = cb.pvpTarget;
      const alreadyPvpHit = isReturning ? bm.pvpReturnHit : bm.pvpOutboundHit;
      if (pvpT && !alreadyPvpHit && cb.onPvpHit) {
        const pY = pvpT.position.y + pvpT.hpBarHeight * 0.48;
        const dP = Math.hypot(pvpT.position.x - bm.pos.x, (pY - bm.pos.y) * 0.75, pvpT.position.z - bm.pos.z);
        if (dP <= 1.75 && Math.abs(pvpT.position.y - bm.pos.y) <= 6.2) {
          if (isReturning) bm.pvpReturnHit = true;
          else bm.pvpOutboundHit = true;
          if (!bm.visualOnly) {
            _vDir.subVectors(pvpT.position, playerPos).normalize();
            cb.onPvpHit(pvpT.id, isReturning ? 44 : 50, bm.pos, _vDir);
            cb.onPlaySound?.('lightning');
          }
          cb.spawnSparks(bm.pos, _up, 20, 0x7dd3fc);
          this.spawnLightningBolt(_vA, bm.pos, { maxAge: 0.22, jag: 0.28, width: 0.04, branches: 2 });
        }
      }

      if (finished) {
        this.scene.remove(bm.group);
        for (let k = 0; k < bm.mats.length; k++) bm.mats[k].dispose();
        this.recycleBolt(bm.tetherA);
        this.recycleBolt(bm.tetherB);
        this.boomerangs.splice(i, 1);
        if (bm.onReturned) {
          bm.onReturned();
        } else {
          cb.onShieldReturned?.();
        }
        if (!bm.visualOnly) {
          cb.onPlaySound?.('catch');
        }
      }
    }

    // 3. Giant Sword Energy Waves
    for (let i = this.swordWaves.length - 1; i >= 0; i--) {
      const w = this.swordWaves[i];
      w.age += dt;
      w.pos.addScaledVector(w.vel, dt);
      const gy = cb.getSurfaceHeight(w.pos.x, w.pos.z, w.pos.y);
      w.pos.y = Math.max(gy + 1.15, w.pos.y);
      w.group.position.copy(w.pos);

      const scaleBoost = 1 + (w.age / w.maxAge) * 0.45;
      w.group.scale.setScalar(scaleBoost);
      if (w.customOuterMat && w.customCoreMat) {
        const wFade = Math.max(0, 1 - Math.pow(w.age / w.maxAge, 2.4));
        w.customOuterMat.uniforms.uOpacity.value = wFade * 0.85;
        w.customCoreMat.uniforms.uOpacity.value = wFade * 0.98;
      }

      w.sparkTimer -= dt;
      if (w.sparkTimer <= 0) {
        w.sparkTimer = this.quality === 'low' ? 0.075 : 0.04;
        cb.spawnSparks(w.pos, _up, 4, 0x7dd3fc);
      }

      const wDx = w.pos.x - w.origin.x;
      const wDz = w.pos.z - w.origin.z;
      const waveOutOfRange = wDx * wDx + wDz * wDz > w.maxRange * w.maxRange;

      if (!waveOutOfRange) {
        for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
          const m = monsters[mIdx];
          if (m.state === 'dead' || w.hitSet.has(m)) continue;
          if (Math.abs(m.position.y - w.pos.y) > 6.2) continue;
          const d = Math.hypot(m.position.x - w.pos.x, m.position.z - w.pos.z);
          if (d <= 2.25) {
            w.hitSet.add(m);
            if (!w.visualOnly) {
              _vDir.copy(w.vel).normalize();
              cb.onMonsterHit(m, 76, w.pos, _vDir);
              cb.onPlaySound?.('lightning');
            }
            cb.spawnSparks(w.pos, _up, 24, 0xfde047);
            _vA.set(m.position.x, m.position.y + 3.2, m.position.z);
            _vB.set(m.position.x, m.position.y + 0.3, m.position.z);
            this.spawnLightningBolt(_vA, _vB, { maxAge: 0.25, jag: 0.28, width: 0.048, branches: 2 });
          }
        }

        const pvpWaveT = cb.pvpTarget;
        if (pvpWaveT && !w.pvpHit && cb.onPvpHit && Math.abs(pvpWaveT.position.y - w.pos.y) <= 6.2) {
          const dP = Math.hypot(pvpWaveT.position.x - w.pos.x, pvpWaveT.position.z - w.pos.z);
          if (dP <= 2.25) {
            w.pvpHit = true;
            if (!w.visualOnly) {
              _vDir.copy(w.vel).normalize();
              cb.onPvpHit(pvpWaveT.id, 76, w.pos, _vDir);
              cb.onPlaySound?.('lightning');
            }
            cb.spawnSparks(w.pos, _up, 24, 0xfde047);
            _vA.set(pvpWaveT.position.x, pvpWaveT.position.y + 3.2, pvpWaveT.position.z);
            _vB.set(pvpWaveT.position.x, pvpWaveT.position.y + 0.3, pvpWaveT.position.z);
            this.spawnLightningBolt(_vA, _vB, { maxAge: 0.25, jag: 0.28, width: 0.048, branches: 2 });
          }
        }
      }

      if (waveOutOfRange || w.age >= w.maxAge) {
        this.scene.remove(w.group);
        w.customOuterMat?.dispose();
        w.customCoreMat?.dispose();
        if (w.extraMats) {
          for (let k = 0; k < w.extraMats.length; k++) w.extraMats[k].dispose();
        }
        this.swordWaves.splice(i, 1);
      }
    }

    // 4. Overhead Magic Rune + 3 Blue-Lightning bowkill.glb Sky Arrows
    const bowKillPartsForRain = getBowKillSkillParts();
    for (let i = this.arrowRains.length - 1; i >= 0; i--) {
      const ar = this.arrowRains[i];
      ar.age += dt;
      if (ar.targetMonster && ar.targetMonster.state !== 'dead') {
        ar.center.lerp(ar.targetMonster.position, Math.min(1, dt * 6));
      }
      ar.runeMesh.position.set(ar.center.x, ar.center.y + 6.8, ar.center.z);
      ar.runeMesh.rotation.y += dt * 2.8;
      const arGroundY = cb.getSurfaceHeight(ar.center.x, ar.center.z, ar.center.y);
      ar.groundRuneMesh.position.set(ar.center.x, arGroundY + 0.08, ar.center.z);
      ar.groundRuneMesh.rotation.y -= dt * 2.2;

      const fadeIn = Math.min(1, ar.age / 0.2);
      const fadeOut = ar.age > ar.maxAge - 0.35 ? Math.max(0, (ar.maxAge - ar.age) / 0.35) : 1;
      ar.runeMat.opacity = fadeIn * fadeOut * 0.92;
      const runeScale = 4.6 * (0.85 + Math.sin(ar.age * 6) * 0.06);
      ar.runeMesh.scale.set(runeScale, 1, runeScale);
      ar.groundRuneMesh.scale.set(runeScale * 0.84, 1, runeScale * 0.84);

      const dropTimes = [0.28, 0.5, 0.72];
      while (ar.shotsFired < dropTimes.length && ar.age >= dropTimes[ar.shotsFired]) {
        const idx = ar.shotsFired;
        ar.shotsFired++;
        const offsetX = (idx - 1) * 0.72;
        const offsetZ = idx === 1 ? -0.45 : 0.38;
        const dropStart = new THREE.Vector3(ar.center.x + offsetX, ar.center.y + 6.7, ar.center.z + offsetZ);

        const arrowGrp = new THREE.Group();
        const mats: THREE.MeshStandardMaterial[] = [];
        if (bowKillPartsForRain.length > 0) {
          const built = createSkillGlbGroup(bowKillPartsForRain, 0x38bdf8, 1.75);
          built.group.scale.setScalar(1.78);
          built.group.rotation.x = Math.PI * 0.5; // +Z tip -> -Y straight down
          arrowGrp.add(built.group);
          mats.push(...built.mats);
        } else {
          const shaft = new THREE.Mesh(this.skyArrowShaftGeo, this.spearShaftMat);
          const head = new THREE.Mesh(this.skyArrowHeadGeo, this.spearHeadMat);
          head.rotation.x = Math.PI;
          head.position.y = -0.82;
          arrowGrp.add(shaft, head);
        }
        arrowGrp.position.copy(dropStart);
        this.scene.add(arrowGrp);

        ar.fallingArrows.push({
          mesh: arrowGrp,
          mats,
          pos: dropStart,
          velY: -29,
          done: false,
        });
        cb.onPlaySound?.('lightning');
      }

      for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
        const fa = ar.fallingArrows[fIdx];
        if (fa.done) continue;
        fa.pos.y += fa.velY * dt;
        fa.mesh.position.copy(fa.pos);
        fa.mesh.rotation.y += dt * 10.0;
        const gy = cb.getSurfaceHeight(fa.pos.x, fa.pos.z, fa.pos.y);
        if (fa.pos.y <= gy + 0.35) {
          fa.done = true;
          fa.pos.y = gy;
          this.scene.remove(fa.mesh);
          for (let k = 0; k < fa.mats.length; k++) fa.mats[k].dispose();

          _vA.set(fa.pos.x, gy + 6.7, fa.pos.z);
          this.spawnLightningBolt(_vA, fa.pos, { maxAge: 0.28, jag: 0.32, width: 0.055, branches: 2, withLight: true });
          cb.spawnShockwave(fa.pos, 0x38bdf8);
          cb.spawnSparks(fa.pos, _up, 20, 0x7dd3fc);
          if (!ar.visualOnly) {
            cb.onCameraShake(0.12);
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.abs(m.position.y - fa.pos.y) > 6.2) continue;
              if (Math.hypot(m.position.x - fa.pos.x, m.position.z - fa.pos.z) <= ar.aoeRadius) {
                cb.onMonsterHit(m, 54, fa.pos, _up);
              }
            }
            const pvpRainT = cb.pvpTarget;
            if (pvpRainT && cb.onPvpHit && Math.abs(pvpRainT.position.y - fa.pos.y) <= 6.2) {
              if (Math.hypot(pvpRainT.position.x - fa.pos.x, pvpRainT.position.z - fa.pos.z) <= ar.aoeRadius) {
                cb.onPvpHit(pvpRainT.id, 54, fa.pos, _up);
              }
            }
          }
        }
      }

      if (ar.age >= ar.maxAge) {
        this.scene.remove(ar.runeMesh, ar.groundRuneMesh);
        ar.runeMat.dispose();
        for (let fIdx = 0; fIdx < ar.fallingArrows.length; fIdx++) {
          const fa = ar.fallingArrows[fIdx];
          if (!fa.done) {
            this.scene.remove(fa.mesh);
            for (let k = 0; k < fa.mats.length; k++) fa.mats[k].dispose();
          }
        }
        this.arrowRains.splice(i, 1);
      }
    }

    // 5. Ground-Erupting bowkill.glb Lightning Arrows (Normal Bow 3)
    for (let i = this.groundSpears.length - 1; i >= 0; i--) {
      const gs = this.groundSpears[i];
      gs.age += dt;
      if (gs.age < gs.delay) continue;
      const t = (gs.age - gs.delay) / (gs.maxAge - gs.delay);
      if (t >= 1) {
        this.scene.remove(gs.mesh);
        for (let k = 0; k < gs.mats.length; k++) gs.mats[k].dispose();
        this.groundSpears.splice(i, 1);
        continue;
      }
      if (!gs.erupted) {
        gs.erupted = true;
        _vA.set(gs.basePos.x, gs.basePos.y + gs.maxHeight + 0.5, gs.basePos.z);
        this.spawnLightningBolt(gs.basePos, _vA, { maxAge: 0.28, jag: 0.24, width: 0.036, branches: 1 });
        cb.spawnSparks(gs.basePos, _up, 7, 0x7dd3fc);
      }
      const rise = t < 0.16 ? t / 0.16 : t > 0.65 ? Math.max(0, 1 - (t - 0.65) / 0.35) : 1;
      gs.mesh.position.y = gs.basePos.y - 2.3 + rise * (gs.maxHeight + 0.1);
    }

    // 6. Colossal God Sword (swordaura.glb) / Giant Celestial Sky-Arrow (bowkill.glb) Drops
    for (let i = this.godDrops.length - 1; i >= 0; i--) {
      const gd = this.godDrops[i];
      gd.age += dt;
      gd.runeMesh.rotation.y += dt * 2.2;
      gd.groundRuneMesh.rotation.y -= dt * 2.6;

      if (!gd.impacted) {
        const dropT = Math.min(1, gd.age / gd.impactAge);
        const ease = dropT * dropT * dropT;
        gd.group.position.y = THREE.MathUtils.lerp(gd.startY, gd.targetPos.y - 0.45, ease);
        gd.group.rotation.y += dt * (gd.isArrow ? 5.2 : 3.2);
        const gPulse = 0.65 + dropT * 0.45;
        gd.groundRuneMesh.scale.setScalar((gd.isArrow ? 5.8 : 7.0) * gPulse);

        if (dropT >= 1) {
          gd.impacted = true;
          if (!gd.visualOnly) {
            cb.onPlaySound?.('divine');
            cb.onCameraShake(gd.isArrow ? 0.32 : 0.42);
          }
          cb.spawnShockwave(gd.targetPos, gd.isArrow ? 0x0284c7 : 0xd97706);
          cb.spawnShockwave(gd.targetPos, gd.isArrow ? 0x0369a1 : 0xbe123c);
          cb.spawnSparks(gd.targetPos, _up, 42, gd.isArrow ? 0x38bdf8 : 0xf59e0b);
          this.flashSkillLight(gd.targetPos, gd.isArrow ? 0x0284c7 : 0xd97706, 7.6, 17);

          const dropBoltCount = this.quality === 'low' ? 3 : this.quality === 'medium' ? 4 : 6;
          for (let b = 0; b < dropBoltCount; b++) {
            const ang = (b / dropBoltCount) * Math.PI * 2 + Math.random() * 0.35;
            const r = 1.6 + Math.random() * 2.6;
            _vA.set(gd.targetPos.x + Math.cos(ang) * r * 0.55, gd.targetPos.y + 13.5, gd.targetPos.z + Math.sin(ang) * r * 0.55);
            _vB.set(gd.targetPos.x + Math.cos(ang) * r, gd.targetPos.y, gd.targetPos.z + Math.sin(ang) * r);
            this.spawnLightningBolt(_vA, _vB, {
              maxAge: 0.42,
              jag: 0.48,
              width: 0.068,
              branches: 3,
              glowHex: gd.isArrow ? 0x0284c7 : 0xb45309,
              withLight: false,
            });
          }

          if (!gd.visualOnly) {
            const radius = gd.aoeRadius;
            const dmg = gd.isArrow ? 125 : 140;
            for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
              const m = monsters[mIdx];
              if (m.state === 'dead') continue;
              if (Math.abs(m.position.y - gd.targetPos.y) > 6.2) continue;
              if (Math.hypot(m.position.x - gd.targetPos.x, m.position.z - gd.targetPos.z) <= radius) {
                _vDir.subVectors(m.position, gd.targetPos).normalize();
                cb.onMonsterHit(m, dmg, gd.targetPos, _vDir);
              }
            }
            const pvpGdT = cb.pvpTarget;
            if (pvpGdT && cb.onPvpHit && Math.abs(pvpGdT.position.y - gd.targetPos.y) <= 6.2) {
              if (Math.hypot(pvpGdT.position.x - gd.targetPos.x, pvpGdT.position.z - gd.targetPos.z) <= radius) {
                _vDir.subVectors(pvpGdT.position, gd.targetPos).normalize();
                cb.onPvpHit(pvpGdT.id, dmg, gd.targetPos, _vDir);
              }
            }
          }
        }
      } else {
        const postT = (gd.age - gd.impactAge) / (gd.maxAge - gd.impactAge);
        const fade = Math.max(0, 1 - Math.max(0, postT - 0.45) / 0.55);
        gd.runeMat.opacity = fade * 0.85;
        gd.groundRuneMat.opacity = fade * 0.9;
        gd.groundRuneMesh.scale.setScalar((gd.isArrow ? 5.8 : 7.0) * (1.0 + postT * 0.32));
        gd.group.scale.y = Math.max(0.01, fade);
        for (let k = 0; k < gd.extraMats.length; k++) {
          gd.extraMats[k].opacity = fade;
        }
        if (gd.age >= gd.maxAge) {
          this.scene.remove(gd.group, gd.runeMesh, gd.groundRuneMesh);
          gd.runeMat.dispose();
          gd.groundRuneMat.dispose();
          for (let k = 0; k < gd.extraMats.length; k++) gd.extraMats[k].dispose();
          this.godDrops.splice(i, 1);
        }
      }
    }

    // 7. Giant Radiant Avian Wing Burst (Seraph Bow 1)
    for (let i = this.wingBursts.length - 1; i >= 0; i--) {
      const wb = this.wingBursts[i];
      wb.age += dt;
      const p = wb.age / wb.maxAge;
      if (p >= 1) {
        this.scene.remove(wb.group);
        wb.matSky.dispose();
        wb.matGold.dispose();
        this.wingBursts.splice(i, 1);
        continue;
      }
      const expand = 0.72 + p * 1.18;
      wb.group.scale.set(expand, expand, 1);
      const alpha = Math.sin(p * Math.PI) * 0.92;
      wb.matSky.opacity = alpha;
      wb.matGold.opacity = alpha;
    }

    // 8. Dual Magic Rune + Compressing Lightning Prison Cage (Seraph Bow 4)
    for (let i = this.cages.length - 1; i >= 0; i--) {
      const cg = this.cages[i];
      cg.age += dt;
      const p = cg.age / cg.maxAge;

      if (p >= 1) {
        this.scene.remove(cg.groundRune, cg.skyRune);
        cg.runeMat.dispose();
        for (let k = 0; k < cg.pillars.length; k++) {
          this.recycleBolt(cg.pillars[k]);
        }
        this.cages.splice(i, 1);
        continue;
      }

      cg.groundRune.rotation.y += dt * 1.8;
      cg.skyRune.rotation.y -= dt * 2.2;

      let cageRadius = 5.2;
      if (cg.age >= cg.compressStart && cg.age < cg.detonateAge) {
        if (!cg.compressSoundPlayed) {
          cg.compressSoundPlayed = true;
          cb.onPlaySound?.('compress');
        }
        const ct = (cg.age - cg.compressStart) / (cg.detonateAge - cg.compressStart);
        const ease = ct * ct;
        cageRadius = THREE.MathUtils.lerp(5.2, 0.42, ease);
        cg.skyRune.position.y = THREE.MathUtils.lerp(cg.groundY + 7.4, cg.groundY + 2.2, ease);
      } else if (cg.age >= cg.detonateAge) {
        cageRadius = 0.42;
      }

      const ringWorldSize = Math.max(0.06, cageRadius / 5.2) * 11.2;
      cg.groundRune.scale.set(ringWorldSize, 1, ringWorldSize);
      cg.skyRune.scale.set(ringWorldSize, 1, ringWorldSize);

      const runeAlpha =
        cg.age < 0.25
          ? (cg.age / 0.25) * 0.92
          : cg.age >= cg.detonateAge
            ? Math.max(0, 1 - (cg.age - cg.detonateAge) / (cg.maxAge - cg.detonateAge)) * 0.85
            : 0.92;
      cg.runeMat.opacity = runeAlpha;

      const pillarVisible = cg.age < cg.detonateAge + 0.12;
      const pillarSegs = this.quality === 'low' ? 6 : this.quality === 'medium' ? 8 : 10;
      const pillarBranches = this.quality === 'low' ? 0 : 1;
      for (let k = 0; k < cg.pillars.length; k++) {
        const pl = cg.pillars[k];
        pl.meshCore.visible = pillarVisible;
        pl.meshGlow.visible = pillarVisible;
        if (!pillarVisible) continue;
        const ang = (k / cg.pillars.length) * Math.PI * 2 + cg.age * 0.85;
        const px = cg.center.x + Math.cos(ang) * cageRadius;
        const pz = cg.center.z + Math.sin(ang) * cageRadius;
        _vA.set(px, cg.groundY + 0.1, pz);
        _vB.set(px, cg.skyRune.position.y, pz);
        const seed = cg.age * 42 + k * 7.3;
        populateBoltGeometry(pl.meshCore.geometry, _vA, _vB, pillarSegs, 0.26, 0.036, pillarBranches, seed);
        populateBoltGeometry(pl.meshGlow.geometry, _vA, _vB, pillarSegs, 0.26, 0.11, pillarBranches, seed);
      }

      const tickInterval = 0.36;
      if (cg.age < cg.detonateAge && cg.age >= (cg.tickCount + 1) * tickInterval) {
        cg.tickCount++;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('lightning');
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.abs(m.position.y - cg.groundY) > 6.2) continue;
            const dist = Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z);
            if (dist <= cageRadius) {
              const pull = m.isBoss ? 0.14 : 0.35;
              m.position.x = THREE.MathUtils.lerp(m.position.x, cg.center.x, pull);
              m.position.z = THREE.MathUtils.lerp(m.position.z, cg.center.z, pull);
              cb.onMonsterHit(m, 20, m.position, _up);
            }
          }
          const pvpCageTick = cb.pvpTarget;
          if (pvpCageTick && cb.onPvpHit && Math.abs(pvpCageTick.position.y - cg.groundY) <= 6.2) {
            const distP = Math.hypot(pvpCageTick.position.x - cg.center.x, pvpCageTick.position.z - cg.center.z);
            if (distP <= cageRadius) {
              cb.onPvpHit(pvpCageTick.id, 20, pvpCageTick.position, _up);
            }
          }
        }
      }

      if (!cg.detonated && cg.age >= cg.detonateAge) {
        cg.detonated = true;
        if (!cg.visualOnly) {
          cb.onPlaySound?.('divine');
          cb.onCameraShake(0.45);
        }
        _vMid.set(cg.center.x, cg.groundY + 0.15, cg.center.z);
        cb.spawnShockwave(_vMid, 0x0369a1);
        cb.spawnShockwave(_vMid, 0xd97706);
        cb.spawnSparks(_vMid, _up, 48, 0x0284c7);
        this.flashSkillLight(_vMid, 0x0369a1, 8.2, 17);
        _vA.set(cg.center.x, cg.groundY + 1.4, cg.center.z);
        this.spawnRadialLightningBurst(_vA, 7.8, 12, 0x0284c7);

        if (!cg.visualOnly) {
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.abs(m.position.y - cg.groundY) > 6.2) continue;
            if (Math.hypot(m.position.x - cg.center.x, m.position.z - cg.center.z) <= cg.maxRadius) {
              _vDir.subVectors(m.position, _vMid).normalize();
              cb.onMonsterHit(m, 155, _vMid, _vDir);
            }
          }
          const pvpCageDet = cb.pvpTarget;
          if (pvpCageDet && cb.onPvpHit && Math.abs(pvpCageDet.position.y - cg.groundY) <= 6.2) {
            if (Math.hypot(pvpCageDet.position.x - cg.center.x, pvpCageDet.position.z - cg.center.z) <= cg.maxRadius) {
              _vDir.subVectors(pvpCageDet.position, _vMid).normalize();
              cb.onPvpHit(pvpCageDet.id, 155, _vMid, _vDir);
            }
          }
        }
      }
    }

    // 9. Hand Lightning Charge Aura
    for (let i = this.handAuras.length - 1; i >= 0; i--) {
      const ha = this.handAuras[i];
      ha.age += dt;
      if (ha.age >= ha.maxAge) {
        this.scene.remove(ha.group);
        ha.orbMat.dispose();
        this.recycleBolt(ha.bolt);
        this.handAuras.splice(i, 1);
        continue;
      }

      if (ha.getLeftHandPos) {
        ha.getLeftHandPos(_vA);
      } else {
        cb.getLeftHandWorldPos(_vA);
      }
      if (ha.useBothHands) {
        if (ha.getRightHandPos) {
          ha.getRightHandPos(_vB);
        } else {
          cb.getRightHandWorldPos(_vB);
        }
        ha.group.position.lerpVectors(_vA, _vB, 0.5);
      } else {
        ha.group.position.copy(_vA);
        _vC.set(0, 1.35, 0);
        _vB.copy(_vA).add(_vC);
      }
      const pulse = 0.9 + Math.sin(ha.age * 24) * 0.25;
      ha.group.scale.setScalar(pulse);
      const fade = ha.age > ha.maxAge - 0.25 ? (ha.maxAge - ha.age) / 0.25 : 1;
      ha.orbMat.opacity = fade * 0.88;

      const seed = ha.age * 45;
      const segs = this.quality === 'low' ? 5 : 8;
      populateBoltGeometry(ha.bolt.meshCore.geometry, _vA, _vB, segs, 0.22, 0.025, 1, seed);
      populateBoltGeometry(ha.bolt.meshGlow.geometry, _vA, _vB, segs, 0.22, 0.068, 1, seed);
    }

    // 10. Pooled Dual-Swords Expanding Ring / Cross Bursts
    for (let i = this.dsBursts.length - 1; i >= 0; i--) {
      const db = this.dsBursts[i];
      db.age += dt;
      const p = db.age / db.maxAge;
      if (p >= 1) {
        this.scene.remove(db.group);
        if (this.dsBurstPool.length < 24) {
          this.dsBurstPool.push({
            group: db.group,
            ringMesh: db.ringMesh,
            ringMat: db.ringMat,
            crossMesh: db.crossMesh,
            crossMat: db.crossMat,
          });
        } else {
          db.ringMat.dispose();
          db.crossMat.dispose();
        }
        this.dsBursts.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      const scale = THREE.MathUtils.lerp(db.startScale, db.endScale, easeOut);
      db.group.scale.setScalar(scale);
      db.group.rotation.y += db.spinSpeed * dt;
      const alpha = Math.min(1, db.age / 0.04) * (1 - p) * db.baseOpacity;
      db.ringMat.uniforms.uOpacity.value = alpha;
      db.crossMat.uniforms.uOpacity.value = alpha * 0.88;
    }

    // 10b. Pooled 3D Crescent Slash Arcs
    for (let i = this.slashArcs.length - 1; i >= 0; i--) {
      const sa = this.slashArcs[i];
      sa.age += dt;
      const p = sa.age / sa.maxAge;
      if (p >= 1) {
        this.scene.remove(sa.group);
        if (this.slashArcPool.length < 28) {
          this.slashArcPool.push({
            group: sa.group,
            outerMesh: sa.outerMesh,
            coreMesh: sa.coreMesh,
            outerMat: sa.outerMat,
            coreMat: sa.coreMat,
          });
        } else {
          sa.outerMat.dispose();
          sa.coreMat.dispose();
        }
        this.slashArcs.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.3);
      const scale = THREE.MathUtils.lerp(sa.startScale, sa.endScale, easeOut);
      sa.group.scale.setScalar(scale);
      sa.outerMesh.rotation.y += sa.sweepSpeed * dt;
      sa.coreMesh.rotation.y += sa.sweepSpeed * dt;
      const alpha = Math.pow(1 - p, 1.35);
      sa.outerMat.uniforms.uOpacity.value = alpha * 0.92;
      sa.coreMat.uniforms.uOpacity.value = alpha * 1.0;
    }

    // 10c. Pooled 3D Vortex Cyclones
    for (let i = this.vortexCyclones.length - 1; i >= 0; i--) {
      const vc = this.vortexCyclones[i];
      vc.age += dt;
      const p = vc.age / vc.maxAge;
      if (p >= 1) {
        this.scene.remove(vc.group);
        if (this.vortexPool.length < 12) {
          this.vortexPool.push({
            group: vc.group,
            bandMeshes: vc.bandMeshes,
            bandMats: vc.bandMats,
            runeMesh: vc.runeMesh,
            runeMat: vc.runeMat,
          });
        } else {
          vc.bandMats.forEach((m) => m.dispose());
          vc.runeMat.dispose();
        }
        this.vortexCyclones.splice(i, 1);
        continue;
      }
      const fade = p < 0.16 ? p / 0.16 : 1 - Math.pow((p - 0.16) / 0.84, 1.5);
      const grow = THREE.MathUtils.lerp(0.65, vc.targetScale, 1 - Math.pow(1 - p, 2));
      vc.group.scale.set(grow, vc.group.scale.y * (1 + dt * 0.28), grow);
      vc.runeMesh.rotation.y += vc.spinDir * dt * 4.5;
      vc.runeMat.opacity = fade * 0.82;
      for (let b = 0; b < vc.bandMeshes.length; b++) {
        vc.bandMeshes[b].rotation.y += vc.spinDir * (7.5 + b * 2.4) * dt;
        vc.bandMats[b].uniforms.uTime.value = vc.age;
        vc.bandMats[b].uniforms.uOpacity.value = fade * (0.72 - b * 0.08);
      }
      vc.sparkTimer -= dt;
      if (vc.sparkTimer <= 0) {
        vc.sparkTimer = this.quality === 'low' ? 0.12 : 0.065;
        _vA.set(vc.center.x, vc.groundY + 0.55, vc.center.z);
        this.spawnInstancedSparks(_vA, 4, vc.sparkHex, 6.2, 0.9);
      }
    }

    // 10d. Pooled Ground Fissure Cracks
    for (let i = this.groundFissures.length - 1; i >= 0; i--) {
      const gf = this.groundFissures[i];
      gf.age += dt;
      const p = gf.age / gf.maxAge;
      if (p >= 1) {
        this.scene.remove(gf.group);
        if (this.fissurePool.length < 12) {
          this.fissurePool.push({
            group: gf.group,
            mainMat: gf.mainMat,
            edgeMat: gf.edgeMat,
            runeMesh: gf.runeMesh,
          });
        } else {
          gf.mainMat.dispose();
          gf.edgeMat.dispose();
        }
        this.groundFissures.splice(i, 1);
        continue;
      }
      const expand = THREE.MathUtils.lerp(0.45, gf.targetScale, 1 - Math.pow(1 - Math.min(1, p * 2.4), 2.5));
      gf.group.scale.set(expand, 1, expand);
      gf.runeMesh.rotation.y += dt * 2.2;
      const fade = p < 0.25 ? 1 : Math.max(0, 1 - (p - 0.25) / 0.75);
      gf.mainMat.uniforms.uOpacity.value = fade * 0.96;
      gf.edgeMat.opacity = fade * 0.84;
    }

    // 10e. Pooled Animated Phantom Sword (swordaura.glb) Blades
    for (let i = this.phantomSwords.length - 1; i >= 0; i--) {
      const ps = this.phantomSwords[i];
      ps.age += dt;
      const p = ps.age / ps.maxAge;
      if (p >= 1) {
        this.scene.remove(ps.root);
        if (this.phantomSwordPool.length < 20) {
          this.phantomSwordPool.push({
            root: ps.root,
            pivot: ps.pivot,
            glbGroup: ps.glbGroup,
            glbMats: ps.glbMats,
            glbBuilt: ps.glbBuilt,
            fallbackGroup: ps.fallbackGroup,
          });
        } else {
          for (let k = 0; k < ps.glbMats.length; k++) ps.glbMats[k].dispose();
        }
        this.phantomSwords.splice(i, 1);
        continue;
      }

      let fade = 1;
      if (ps.mode === 'sweep') {
        const easeOut = 1 - Math.pow(1 - p, 2.2);
        ps.root.scale.setScalar(THREE.MathUtils.lerp(ps.startScale, ps.endScale, easeOut));
        ps.pivot.rotation.y = ps.startAngle + ps.age * ps.sweepSpeed;
        fade = Math.pow(1 - p, 1.3);
      } else if (ps.mode === 'orbit') {
        const ang = ps.startAngle + ps.age * ps.sweepSpeed;
        const radScale = 1 + Math.sin(p * Math.PI) * 0.26;
        ps.root.position.set(
          ps.anchorPos.x + Math.cos(ang) * ps.orbitRadius * radScale,
          ps.orbitHeight + Math.sin(p * Math.PI) * 0.65,
          ps.anchorPos.z + Math.sin(ang) * ps.orbitRadius * radScale,
        );
        ps.root.rotation.y = -ang + Math.PI * 0.5;
        fade = p < 0.16 ? p / 0.16 : 1 - Math.pow((p - 0.16) / 0.84, 1.4);
      } else if (ps.mode === 'thrust') {
        const ease = 1 - Math.pow(1 - p, 2.4);
        ps.root.position.copy(ps.anchorPos).addScaledVector(ps.dir, ps.thrustDist * ease);
        ps.root.scale.setScalar(THREE.MathUtils.lerp(ps.startScale, ps.endScale, ease));
        ps.pivot.rotation.y += ps.sweepSpeed * dt;
        fade = p > 0.55 ? Math.max(0, 1 - (p - 0.55) / 0.45) : 1;
      } else {
        // plunge
        const dropPhase = Math.min(1, p / 0.26);
        const dropEase = dropPhase * dropPhase * dropPhase;
        const slamY = THREE.MathUtils.lerp(ps.anchorPos.y + ps.plungeDropHeight, ps.anchorPos.y - 0.15, dropEase);
        const jitter = dropPhase >= 1 && p < 0.42 ? Math.sin(ps.age * 70) * 0.035 : 0;
        ps.root.position.set(ps.anchorPos.x + jitter, slamY, ps.anchorPos.z + jitter);
        fade = p > 0.62 ? Math.max(0, 1 - (p - 0.62) / 0.38) : 1;
      }

      if (ps.glbBuilt) {
        for (let k = 0; k < ps.glbMats.length; k++) {
          ps.glbMats[k].opacity = fade;
        }
      }
    }

    // 10f. Pooled Mage Arcane / Lightning Orb Projectiles & Lances
    for (let i = this.mageOrbs.length - 1; i >= 0; i--) {
      const orb = this.mageOrbs[i];
      orb.age += dt;

      if (!orb.noHoming && !orb.pierce) {
        if (orb.targetMonster && orb.targetMonster.state !== 'dead') {
          _vA.set(
            orb.targetMonster.position.x,
            orb.targetMonster.position.y + orb.targetMonster.stats.hpBarHeight * 0.48,
            orb.targetMonster.position.z,
          );
          _vDir.subVectors(_vA, orb.pos).normalize();
          const curSpeed = orb.vel.length() || orb.speed;
          orb.vel.lerp(_vDir.multiplyScalar(curSpeed), Math.min(1, dt * 11)).setLength(curSpeed);
        } else if (orb.pvpTarget || cb.pvpTarget) {
          const pt = orb.pvpTarget ?? cb.pvpTarget!;
          _vA.set(pt.position.x, pt.position.y + pt.hpBarHeight * 0.48, pt.position.z);
          _vDir.subVectors(_vA, orb.pos).normalize();
          const curSpeed = orb.vel.length() || orb.speed;
          orb.vel.lerp(_vDir.multiplyScalar(curSpeed), Math.min(1, dt * 11)).setLength(curSpeed);
        }
      }

      orb.pos.addScaledVector(orb.vel, dt);
      orb.group.position.copy(orb.pos);
      orb.haloMesh.rotation.z += dt * 12.0;
      orb.gyroMesh.rotation.x += dt * 9.5;
      orb.gyroMesh.rotation.y += dt * 13.5;
      orb.coreMesh.rotation.y += dt * 11.0;
      if (orb.orbAuraPivot) {
        orb.orbAuraPivot.rotation.y += dt * 7.2;
        orb.orbAuraPivot.rotation.z += dt * 4.4;
      }

      const orbLifeT = orb.age / orb.maxAge;
      const orbFadeIn = Math.min(1, orb.age / 0.045);
      const orbFade = (orbLifeT > 0.72 ? Math.max(0, 1 - (orbLifeT - 0.72) / 0.28) : 1) * orbFadeIn;
      orb.coreMat.uniforms.uOpacity.value = 0.88 * orbFade;
      orb.shellMat.uniforms.uOpacity.value = 0.54 * orbFade;
      orb.haloMat.uniforms.uOpacity.value = 0.82 * orbFade;
      orb.gyroMat.opacity = 0.78 * orbFade;
      orb.lanceMat.uniforms.uOpacity.value = 0.86 * orbFade;
      orb.glowSpriteMat.opacity = (0.58 + Math.sin(orb.age * 18) * 0.06) * orbFade;
      for (let k = 0; k < orb.orbAuraMats.length; k++) {
        orb.orbAuraMats[k].opacity = 0.88 * orbFade;
      }

      orb.sparkTimer -= dt;
      if (orb.sparkTimer <= 0) {
        orb.sparkTimer = this.quality === 'low' ? 0.06 : 0.032;
        cb.spawnSparks(orb.pos, _up, orb.kind === 'basic' ? 3 : 5, orb.colorHex);
      }

      if (orb.spiralBolts) {
        orb.spiralTimer -= dt;
        if (orb.spiralTimer <= 0) {
          orb.spiralTimer = this.quality === 'low' ? 0.095 : 0.055;
          const ang = orb.age * 16;
          _vA.set(
            orb.pos.x + Math.cos(ang) * 0.48,
            orb.pos.y + Math.sin(ang) * 0.48,
            orb.pos.z + Math.sin(ang * 0.7) * 0.48,
          );
          this.spawnLightningBolt(orb.pos, _vA, {
            maxAge: 0.14,
            jag: 0.18,
            width: 0.03,
            branches: 1,
            glowHex: orb.colorHex,
          });
        }
      }

      const oDx = orb.pos.x - orb.origin.x;
      const oDz = orb.pos.z - orb.origin.z;
      const orbOutOfRange = oDx * oDx + oDz * oDz > orb.maxRange * orb.maxRange;

      let hitDone = orbOutOfRange;
      if (!orbOutOfRange) {
        for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
          const m = monsters[mIdx];
          if (m.state === 'dead' || orb.hitSet.has(m)) continue;
          if (Math.abs(m.position.y - orb.pos.y) > 5.8) continue;
          const mY = m.position.y + m.stats.hpBarHeight * 0.48;
          const dist = Math.hypot(m.position.x - orb.pos.x, (mY - orb.pos.y) * 0.75, m.position.z - orb.pos.z);
          if (dist <= orb.hitRadius + Math.min(0.45, m.stats.bodyRadius * 0.25)) {
            orb.hitSet.add(m);
            _vDir.copy(orb.vel).normalize();
            if (!orb.visualOnly) {
              cb.onMonsterHit(m, orb.damage, orb.pos, _vDir);
              cb.onPlaySound?.('lightning');
            }
            cb.spawnSparks(orb.pos, _up, orb.kind === 'basic' ? 16 : 26, orb.coreHex);
            this.flashSkillLight(orb.pos, orb.colorHex, orb.kind === 'basic' ? 7.8 : 10.2, 16);

            if (orb.chainCount > 0) {
              let chained = 0;
              _vA.set(m.position.x, mY, m.position.z);
              for (let j = 0; j < monsters.length && chained < orb.chainCount; j++) {
                const other = monsters[j];
                if (other === m || other.state === 'dead' || orb.hitSet.has(other)) continue;
                if (Math.abs(other.position.y - m.position.y) > 5.5) continue;
                const cd = Math.hypot(other.position.x - m.position.x, other.position.z - m.position.z);
                if (cd <= orb.chainRadius) {
                  orb.hitSet.add(other);
                  chained++;
                  _vB.set(other.position.x, other.position.y + other.stats.hpBarHeight * 0.48, other.position.z);
                  this.spawnLightningBolt(_vA, _vB, {
                    maxAge: 0.28,
                    jag: 0.36,
                    width: 0.056,
                    branches: 2,
                    glowHex: orb.colorHex,
                    withLight: chained === 1,
                  });
                  cb.spawnSparks(_vB, _up, 16, orb.coreHex);
                  if (!orb.visualOnly) {
                    cb.onMonsterHit(other, Math.round(orb.damage * 0.72), _vB, _vDir);
                  }
                }
              }
            }

            if (!orb.pierce) {
              hitDone = true;
              break;
            } else {
              cb.spawnShockwave(orb.pos, orb.colorHex);
            }
          }
        }

        const pvpOrbT = orb.pvpTarget ?? cb.pvpTarget;
        if (!hitDone && pvpOrbT && !orb.pvpHit && cb.onPvpHit && Math.abs(pvpOrbT.position.y - orb.pos.y) <= 5.8) {
          const pY = pvpOrbT.position.y + pvpOrbT.hpBarHeight * 0.48;
          const distP = Math.hypot(pvpOrbT.position.x - orb.pos.x, (pY - orb.pos.y) * 0.75, pvpOrbT.position.z - orb.pos.z);
          if (distP <= orb.hitRadius + Math.min(0.45, pvpOrbT.bodyRadius * 0.25)) {
            orb.pvpHit = true;
            _vDir.copy(orb.vel).normalize();
            if (!orb.visualOnly) {
              cb.onPvpHit(pvpOrbT.id, orb.damage, orb.pos, _vDir);
              cb.onPlaySound?.('lightning');
            }
            cb.spawnSparks(orb.pos, _up, orb.kind === 'basic' ? 16 : 26, orb.coreHex);
            this.flashSkillLight(orb.pos, orb.colorHex, orb.kind === 'basic' ? 7.8 : 10.2, 16);
            if (!orb.pierce) {
              hitDone = true;
            } else {
              cb.spawnShockwave(orb.pos, orb.colorHex);
            }
          }
        }

        if (!hitDone && crystals.length > 0 && cb.onCrystalHit) {
          for (let cIdx = 0; cIdx < crystals.length; cIdx++) {
            const c = crystals[cIdx];
            if (orb.crystalHitSet.has(c)) continue;
            const distC = Math.hypot(c.position.x - orb.pos.x, c.position.z - orb.pos.z);
            if (distC < orb.hitRadius + 0.85 && Math.abs(c.position.y - orb.pos.y) < 3.6) {
              orb.crystalHitSet.add(c);
              _vDir.copy(orb.vel).normalize();
              if (!orb.visualOnly) {
                cb.onCrystalHit(c, orb.pos, _vDir);
              }
              cb.spawnSparks(orb.pos, _up, 14, orb.coreHex);
              if (!orb.pierce) {
                hitDone = true;
                break;
              }
            }
          }
        }
      }

      const gy = cb.getSurfaceHeight(orb.pos.x, orb.pos.z, orb.pos.y);
      if (orb.pos.y <= gy + 0.05) {
        cb.spawnSparks(orb.pos, _up, 10, orb.colorHex);
        hitDone = true;
      }

      if (hitDone || orb.age >= orb.maxAge) {
        this.scene.remove(orb.group);
        if (this.mageOrbPool.length < 28) {
          this.mageOrbPool.push({
            group: orb.group,
            coreMesh: orb.coreMesh,
            shellMesh: orb.shellMesh,
            haloMesh: orb.haloMesh,
            gyroMesh: orb.gyroMesh,
            lanceMesh: orb.lanceMesh,
            lanceSheathMesh: orb.lanceSheathMesh,
            glowSprite: orb.glowSprite,
            coreMat: orb.coreMat,
            shellMat: orb.shellMat,
            haloMat: orb.haloMat,
            gyroMat: orb.gyroMat,
            lanceMat: orb.lanceMat,
            glowSpriteMat: orb.glowSpriteMat,
            orbAuraPivot: orb.orbAuraPivot,
            orbAuraMats: orb.orbAuraMats,
          });
        } else {
          orb.coreMat.dispose();
          orb.shellMat.dispose();
          orb.haloMat.dispose();
          orb.gyroMat.dispose();
          orb.lanceMat.dispose();
          orb.glowSpriteMat.dispose();
          for (let k = 0; k < orb.orbAuraMats.length; k++) {
            orb.orbAuraMats[k].dispose();
          }
        }
        this.mageOrbs.splice(i, 1);
      }
    }

    // 10g. Pooled Mage Expanding / Imploding Energy Nova Spheres + 3D Gyro Rings
    for (let i = this.mageNovas.length - 1; i >= 0; i--) {
      const nv = this.mageNovas[i];
      nv.age += dt;
      const p = nv.age / nv.maxAge;
      if (p >= 1) {
        this.scene.remove(nv.group);
        if (this.mageNovaPool.length < 16) {
          this.mageNovaPool.push({
            group: nv.group,
            sphereMesh: nv.sphereMesh,
            innerSphereMesh: nv.innerSphereMesh,
            spireMesh: nv.spireMesh,
            gyroOuterMesh: nv.gyroOuterMesh,
            gyroInnerMesh: nv.gyroInnerMesh,
            ringMesh: nv.ringMesh,
            runeMesh: nv.runeMesh,
            glowSprite: nv.glowSprite,
            sphereMat: nv.sphereMat,
            innerSphereMat: nv.innerSphereMat,
            spireMat: nv.spireMat,
            gyroMat: nv.gyroMat,
            ringMat: nv.ringMat,
            runeMat: nv.runeMat,
            glowSpriteMat: nv.glowSpriteMat,
            orbAuraPivot: nv.orbAuraPivot,
            orbAuraMats: nv.orbAuraMats,
          });
        } else {
          nv.sphereMat.dispose();
          nv.innerSphereMat.dispose();
          nv.spireMat.dispose();
          nv.gyroMat.dispose();
          nv.ringMat.dispose();
          nv.runeMat.dispose();
          nv.glowSpriteMat.dispose();
          for (let k = 0; k < nv.orbAuraMats.length; k++) {
            nv.orbAuraMats[k].dispose();
          }
        }
        this.mageNovas.splice(i, 1);
        continue;
      }

      const ease = nv.implode ? Math.pow(p, 1.8) : 1 - Math.pow(1 - p, 2.2);
      const scale = THREE.MathUtils.lerp(nv.startScale, nv.endScale, ease);
      nv.group.scale.setScalar(scale);
      nv.runeMesh.rotation.y += nv.spinSpeed * dt;
      nv.sphereMesh.rotation.y -= nv.spinSpeed * 0.65 * dt;
      nv.innerSphereMesh.rotation.y += nv.spinSpeed * 1.4 * dt;
      nv.innerSphereMesh.rotation.x += nv.spinSpeed * 0.7 * dt;
      nv.gyroOuterMesh.rotation.y += nv.spinSpeed * 1.6 * dt;
      nv.gyroOuterMesh.rotation.x += nv.spinSpeed * 0.55 * dt;
      nv.gyroInnerMesh.rotation.z -= nv.spinSpeed * 1.9 * dt;
      nv.spireMesh.rotation.y -= nv.spinSpeed * 1.1 * dt;
      if (nv.orbAuraPivot) {
        nv.orbAuraPivot.rotation.y += nv.spinSpeed * 1.15 * dt;
        nv.orbAuraPivot.rotation.x = Math.sin(nv.age * 3.5) * 0.14;
      }
      const fadeIn = nv.implode ? 1 : Math.min(1, nv.age / 0.055);
      const alpha = (nv.implode ? Math.sin(p * Math.PI) : Math.pow(1 - p, 1.45)) * fadeIn;
      nv.sphereMat.uniforms.uOpacity.value = alpha * nv.baseOpacity * 0.92;
      nv.innerSphereMat.uniforms.uOpacity.value = alpha * Math.min(0.84, nv.baseOpacity * 1.18);
      nv.spireMat.uniforms.uOpacity.value = alpha * Math.min(0.68, nv.baseOpacity * 0.9);
      nv.gyroMat.opacity = alpha * 0.78;
      nv.ringMat.uniforms.uOpacity.value = alpha * 0.84;
      nv.runeMat.opacity = alpha * 0.8;
      nv.glowSpriteMat.opacity = alpha * 0.54;
      for (let k = 0; k < nv.orbAuraMats.length; k++) {
        nv.orbAuraMats[k].opacity = alpha * Math.min(0.88, nv.baseOpacity * 1.35);
      }

      nv.sparkTimer -= dt;
      if (nv.sparkTimer <= 0) {
        nv.sparkTimer = this.quality === 'low' ? 0.11 : 0.06;
        _vA.set(nv.group.position.x, nv.group.position.y + 0.85, nv.group.position.z);
        this.spawnInstancedSparks(_vA, 4, nv.sparkHex, 7.5, 1.1);
      }
    }

    // 10h. Pooled 3D Crystal-Asteroid Meteor Strikes
    for (let i = this.mageMeteors.length - 1; i >= 0; i--) {
      const mt = this.mageMeteors[i];
      mt.age += dt;
      if (!mt.impacted) {
        const dropT = Math.min(1, mt.age / mt.impactAge);
        const ease = dropT * dropT;
        mt.group.position.lerpVectors(mt.startPos, mt.targetPos, ease);
        mt.rockMesh.rotation.x += dt * 7.5;
        mt.rockMesh.rotation.y += dt * 9.2;
        mt.crystalMesh.rotation.y -= dt * 11.0;
        if (mt.orbAuraPivot) {
          mt.orbAuraPivot.rotation.y -= dt * 8.5;
          mt.orbAuraPivot.rotation.z += dt * 4.2;
          for (let k = 0; k < mt.orbAuraMats.length; k++) {
            mt.orbAuraMats[k].opacity = 0.68 + dropT * 0.24;
          }
        }
        mt.glowSpriteMat.opacity = 0.5 + dropT * 0.22;
        mt.ringMesh.scale.setScalar(0.55 + dropT * 1.35);
        mt.ringMat.uniforms.uOpacity.value = 0.5 + dropT * 0.36;

        mt.sparkTimer -= dt;
        if (mt.sparkTimer <= 0) {
          mt.sparkTimer = this.quality === 'low' ? 0.08 : 0.04;
          cb.spawnSparks(mt.group.position, _up, 4, mt.coreHex);
        }

        if (dropT >= 1) {
          mt.impacted = true;
          mt.group.visible = false;
          this.spawnInstancedSparks(mt.targetPos, 24, mt.coreHex, 10.5, 1.35);
          cb.spawnShockwave(mt.targetPos, mt.colorHex);
          this.flashSkillLight(mt.targetPos, mt.coreHex, 8.6, 18);
        }
      } else {
        const postT = (mt.age - mt.impactAge) / Math.max(0.05, mt.maxAge - mt.impactAge);
        const fade = Math.max(0, 1 - postT);
        mt.ringMesh.scale.setScalar(1.9 + postT * 2.2);
        mt.ringMat.uniforms.uOpacity.value = fade * 0.84;
        if (mt.age >= mt.maxAge) {
          this.scene.remove(mt.group, mt.ringMesh);
          if (this.mageMeteorPool.length < 24) {
            this.mageMeteorPool.push({
              group: mt.group,
              rockMesh: mt.rockMesh,
              crystalMesh: mt.crystalMesh,
              tailMesh: mt.tailMesh,
              ringMesh: mt.ringMesh,
              glowSprite: mt.glowSprite,
              rockMat: mt.rockMat,
              crystalMat: mt.crystalMat,
              tailMat: mt.tailMat,
              ringMat: mt.ringMat,
              glowSpriteMat: mt.glowSpriteMat,
              orbAuraPivot: mt.orbAuraPivot,
              orbAuraMats: mt.orbAuraMats,
            });
          } else {
            mt.rockMat.dispose();
            mt.crystalMat.dispose();
            mt.tailMat.dispose();
            mt.ringMat.dispose();
            mt.glowSpriteMat.dispose();
            for (let k = 0; k < mt.orbAuraMats.length; k++) {
              mt.orbAuraMats[k].dispose();
            }
          }
          this.mageMeteors.splice(i, 1);
        }
      }
    }

    // 10i. Mage Black-Hole Singularity Vortices (Pull + Purple Lightning)
    for (let i = this.blackHoleVortices.length - 1; i >= 0; i--) {
      const bh = this.blackHoleVortices[i];
      bh.age += dt;
      const p = bh.age / bh.maxAge;
      if (p >= 1) {
        this.scene.remove(bh.group);
        bh.coreMat.dispose();
        bh.accretionMat.dispose();
        bh.gyroMat.dispose();
        bh.runeMat.dispose();
        bh.glowSpriteMat.dispose();
        for (let k = 0; k < bh.orbAuraMats.length; k++) {
          bh.orbAuraMats[k].dispose();
        }
        this.blackHoleVortices.splice(i, 1);
        continue;
      }

      const growIn = Math.min(1, bh.age / 0.14);
      const shrinkOut = p > 0.84 ? Math.max(0, 1 - (p - 0.84) / 0.16) : 1;
      const pulse = 1 + Math.sin(bh.age * 16) * 0.06;
      const sc = (0.3 + 0.95 * growIn) * shrinkOut * pulse;
      bh.group.scale.setScalar(Math.max(0.05, sc));
      bh.accretionMesh.rotation.y += dt * 5.2;
      bh.gyroOuter.rotation.y += dt * 8.4;
      bh.gyroOuter.rotation.x += dt * 3.1;
      bh.gyroInner.rotation.z -= dt * 9.5;
      bh.runeMesh.rotation.y -= dt * 4.4;
      if (bh.orbAuraPivot) {
        bh.orbAuraPivot.rotation.y -= dt * 6.8;
        bh.orbAuraPivot.rotation.z += dt * 3.2;
        for (let k = 0; k < bh.orbAuraMats.length; k++) {
          bh.orbAuraMats[k].opacity = 0.88 * shrinkOut;
        }
      }
      bh.coreMat.opacity = 0.98 * shrinkOut;
      bh.accretionMat.uniforms.uOpacity.value = 0.86 * shrinkOut;
      bh.gyroMat.opacity = 0.85 * shrinkOut;
      bh.runeMat.opacity = 0.84 * shrinkOut;
      bh.glowSpriteMat.opacity = 0.62 * shrinkOut;

      bh.boltTimer -= dt;
      if (bh.boltTimer <= 0) {
        bh.boltTimer = this.quality === 'low' ? 0.16 : 0.09;
        const arcCount = this.quality === 'low' ? 1 : 2;
        for (let b = 0; b < arcCount; b++) {
          const ang = Math.random() * Math.PI * 2;
          const rimR = bh.radius * (0.55 + Math.random() * 0.35);
          _vA.set(
            bh.center.x + Math.cos(ang) * rimR,
            bh.groundY + 0.45 + Math.random() * 1.45,
            bh.center.z + Math.sin(ang) * rimR,
          );
          this.spawnLightningBolt(_vA, bh.center, {
            maxAge: 0.18,
            jag: 0.32,
            width: 0.044,
            branches: 1,
            glowHex: b % 2 === 0 ? 0xa855f7 : 0xc084fc,
          });
        }
        this.spawnInstancedSparks(bh.center, 4, 0xc084fc, 5.5, 1.0);
      }

      if (!bh.visualOnly) {
        for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
          const m = monsters[mIdx];
          if (m.state === 'dead') continue;
          if (Math.abs(m.position.y - bh.groundY) > 6.2) continue;
          const dx = bh.center.x - m.position.x;
          const dz = bh.center.z - m.position.z;
          const dist = Math.hypot(dx, dz);
          if (dist <= bh.radius && dist > 0.65) {
            const pullScale = m.isBoss ? 0.35 : 1.0;
            const step = Math.min(dist - 0.55, 7.6 * pullScale * dt);
            m.position.x += (dx / dist) * step;
            m.position.z += (dz / dist) * step;
            m.position.y = cb.getSurfaceHeight(m.position.x, m.position.z, m.position.y);
          }
        }

        bh.tickTimer -= dt;
        if (bh.tickTimer <= 0) {
          bh.tickTimer = 0.28;
          for (let mIdx = 0; mIdx < monsters.length; mIdx++) {
            const m = monsters[mIdx];
            if (m.state === 'dead') continue;
            if (Math.abs(m.position.y - bh.groundY) > 6.2) continue;
            const dx = bh.center.x - m.position.x;
            const dz = bh.center.z - m.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= bh.radius) {
              _vA.set(m.position.x, m.position.y + m.stats.hpBarHeight * 0.48, m.position.z);
              _vDir.copy(bh.center).sub(_vA);
              if (_vDir.lengthSq() < 0.0001) _vDir.set(0, 1, 0);
              else _vDir.normalize();
              cb.onMonsterHit(m, bh.damage, _vA, _vDir);
              this.spawnLightningBolt(bh.center, _vA, {
                maxAge: 0.22,
                jag: 0.3,
                width: 0.046,
                branches: 1,
                glowHex: 0xc084fc,
              });
              cb.spawnSparks(_vA, _up, 8, 0xc084fc);
            }
          }
          const pvpBhT = cb.pvpTarget;
          if (pvpBhT && cb.onPvpHit && Math.abs(pvpBhT.position.y - bh.groundY) <= 6.2) {
            const dx = bh.center.x - pvpBhT.position.x;
            const dz = bh.center.z - pvpBhT.position.z;
            const dist = Math.hypot(dx, dz);
            if (dist <= bh.radius) {
              _vA.set(pvpBhT.position.x, pvpBhT.position.y + pvpBhT.hpBarHeight * 0.48, pvpBhT.position.z);
              _vDir.copy(bh.center).sub(_vA);
              if (_vDir.lengthSq() < 0.0001) _vDir.set(0, 1, 0);
              else _vDir.normalize();
              cb.onPvpHit(pvpBhT.id, bh.damage, _vA, _vDir);
              this.spawnLightningBolt(bh.center, _vA, {
                maxAge: 0.22,
                jag: 0.3,
                width: 0.046,
                branches: 1,
                glowHex: 0xc084fc,
              });
              cb.spawnSparks(_vA, _up, 8, 0xc084fc);
            }
          }
        }
      }

      if (p >= 0.88 && !bh.detonated) {
        bh.detonated = true;
        _vA.set(bh.center.x, bh.groundY + 0.14, bh.center.z);
        cb.spawnShockwave(_vA, 0xa855f7);
        this.spawnRadialLightningBurst(bh.center, bh.radius * 0.9, 10, 0xc084fc);
        this.flashSkillLight(bh.center, 0xc084fc, 8.8, 20);
      }
    }

    // 10b. Wolf Shadow Echoes & Blood Moon Crescents
    for (let i = this.wolfEchoes.length - 1; i >= 0; i--) {
      const we = this.wolfEchoes[i];
      we.age += dt;
      const p = we.age / we.maxAge;
      if (p >= 1) {
        this.scene.remove(we.group);
        for (let k = 0; k < we.mats.length; k++) we.mats[k].dispose();
        this.wolfEchoes.splice(i, 1);
        continue;
      }
      we.group.position.addScaledVector(we.driftDir, we.driftSpeed * dt);
      we.group.scale.setScalar(THREE.MathUtils.lerp(we.startScale, we.endScale, p));
      const fadeIn = Math.min(1, p / 0.14);
      const fadeOut = Math.pow(Math.max(0, 1 - p), 1.38);
      const fade = fadeIn * fadeOut;
      for (let k = 0; k < we.mats.length; k++) {
        const m = we.mats[k];
        if (m instanceof THREE.ShaderMaterial) {
          if (m.uniforms.uTime) m.uniforms.uTime.value = we.age;
          const baseOp = k === 0 ? 0.78 : 0.46;
          if (m.uniforms.uOpacity) m.uniforms.uOpacity.value = baseOp * fade;
        } else {
          const baseOp = k === 0 ? 0.72 : k === 1 ? 0.52 : 0.92;
          m.opacity = baseOp * fade;
        }
      }
    }

    // 10b-1. Pooled Billowing Soft Black Shadow Smoke Puffs
    for (let i = this.shadowSmokePuffs.length - 1; i >= 0; i--) {
      const pf = this.shadowSmokePuffs[i];
      pf.age += dt;
      const p = pf.age / pf.maxAge;
      if (p >= 1) {
        this.scene.remove(pf.sprite);
        if (this.shadowSmokePool.length < 48) {
          this.shadowSmokePool.push({ sprite: pf.sprite, mat: pf.mat });
        } else {
          pf.mat.dispose();
        }
        this.shadowSmokePuffs.splice(i, 1);
        continue;
      }
      const damp = 1 - p * 0.65;
      pf.sprite.position.addScaledVector(pf.vel, damp * dt);
      pf.mat.rotation += pf.rotSpeed * dt;
      const easeOut = 1 - Math.pow(1 - p, 2.0);
      pf.sprite.scale.setScalar(THREE.MathUtils.lerp(pf.startScale, pf.endScale, easeOut));
      const fadeIn = Math.min(1, p / 0.16);
      const fadeOut = Math.pow(Math.max(0, 1 - p), 1.48);
      pf.mat.opacity = pf.baseOpacity * fadeIn * fadeOut;
    }

    // 10b-2. Pooled 3D Black Shadow Vanish-Blink-Return Vortexes
    for (let i = this.shadowBlinkVfx.length - 1; i >= 0; i--) {
      const sb = this.shadowBlinkVfx[i];
      sb.age += dt;
      const p = sb.age / sb.maxAge;
      if (p >= 1) {
        this.scene.remove(sb.group);
        if (this.shadowBlinkPool.length < 10) {
          this.shadowBlinkPool.push({
            group: sb.group,
            coreMesh: sb.coreMesh,
            plumeMesh: sb.plumeMesh,
            groundMesh: sb.groundMesh,
            coreMat: sb.coreMat,
            plumeMat: sb.plumeMat,
            groundMat: sb.groundMat,
          });
        } else {
          sb.coreMat.dispose();
          sb.plumeMat.dispose();
          sb.groundMat.dispose();
        }
        this.shadowBlinkVfx.splice(i, 1);
        continue;
      }

      const easeOut = 1 - Math.pow(1 - p, 2.1);
      const fadeIn = Math.min(1, p / 0.12);
      const fade = fadeIn * Math.pow(Math.max(0, 1 - p), 1.42);

      sb.coreMat.uniforms.uTime.value = sb.age;
      sb.plumeMat.uniforms.uTime.value = sb.age;
      sb.groundMat.uniforms.uTime.value = sb.age;

      if (sb.phase === 'vanish') {
        // Billow softly outward & lift into thin air as character disappears into mist
        const coreS = THREE.MathUtils.lerp(0.82, 1.56, easeOut);
        sb.coreMesh.scale.setScalar(coreS);
        sb.plumeMesh.scale.set(0.95 + easeOut * 0.45, 0.85 + easeOut * 0.72, 0.95 + easeOut * 0.45);
        sb.groundMesh.scale.setScalar(0.92 + easeOut * 0.35);
      } else if (sb.phase === 'return') {
        // Soft billowing expansion lifting upward as player re-emerges
        const burstS = THREE.MathUtils.lerp(0.55, 1.72, easeOut);
        sb.coreMesh.scale.setScalar(burstS);
        sb.plumeMesh.scale.set(0.88 + easeOut * 0.68, 0.76 + easeOut * 0.78, 0.88 + easeOut * 0.68);
        sb.groundMesh.scale.setScalar(THREE.MathUtils.lerp(0.62, 1.52, easeOut));
      } else {
        // Soft swirling shadow veil at blink waypoints
        sb.coreMesh.scale.set(0.88 + easeOut * 0.52, 0.96 + easeOut * 0.42, 0.88 + easeOut * 0.52);
        sb.plumeMesh.scale.setScalar(0.86 + easeOut * 0.42);
        sb.groundMesh.scale.setScalar(0.80 + easeOut * 0.46);
      }

      sb.plumeMesh.rotation.y += dt * (sb.phase === 'vanish' ? -2.8 : 2.8);
      sb.groundMesh.rotation.y -= dt * 2.1;
      sb.coreMat.uniforms.uOpacity.value = 0.78 * fade;
      sb.plumeMat.uniforms.uOpacity.value = 0.72 * fade;
      sb.groundMat.uniforms.uOpacity.value = 0.76 * fade;
    }

    // 10c. Pooled Black-Red Dimensional Rift Claw Tears
    for (let i = this.dimClaws.length - 1; i >= 0; i--) {
      const dc = this.dimClaws[i];
      dc.age += dt;
      const p = dc.age / dc.maxAge;
      if (p >= 1) {
        this.scene.remove(dc.group);
        this.dimClawPool.push({
          group: dc.group,
          voidMat: dc.voidMat,
          glowMat: dc.glowMat,
        });
        this.dimClaws.splice(i, 1);
        continue;
      }
      const easeOut = 1 - Math.pow(1 - p, 2.2);
      dc.group.position.addScaledVector(dc.driftDir, 1.15 * (1 - p * 0.65) * dt);
      dc.group.scale.setScalar(THREE.MathUtils.lerp(dc.startScale, dc.endScale, easeOut));
      const fade = p < 0.16 ? p / 0.16 : Math.pow(Math.max(0, (1 - p) / 0.84), 1.35);
      dc.voidMat.uniforms.uProgress.value = Math.min(1, p * 2.4);
      dc.glowMat.uniforms.uProgress.value = Math.min(1, p * 2.4);
      dc.voidMat.uniforms.uTime.value = dc.age;
      dc.glowMat.uniforms.uTime.value = dc.age;
      dc.voidMat.uniforms.uOpacity.value = fade * 0.96;
      dc.glowMat.uniforms.uOpacity.value = fade;
    }

    // 11. InstancedMesh Zero-Allocation Spark Shards
    let anySparkUpdated = false;
    for (let i = 0; i < MAX_INSTANCED_SPARKS; i++) {
      if (!this.sparkActive[i]) continue;
      anySparkUpdated = true;
      this.sparkAge[i] += dt;
      const p = this.sparkAge[i] / this.sparkMaxAge[i];
      if (p >= 1) {
        this.sparkActive[i] = 0;
        _sparkDummyMat.makeScale(0, 0, 0);
        this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
        continue;
      }
      this.sparkVy[i] -= 13.5 * dt;
      this.sparkPx[i] += this.sparkVx[i] * dt;
      this.sparkPy[i] += this.sparkVy[i] * dt;
      this.sparkPz[i] += this.sparkVz[i] * dt;
      const s = this.sparkSize[i] * (1 - p);
      _sparkPos.set(this.sparkPx[i], this.sparkPy[i], this.sparkPz[i]);
      _sparkEuler.set(p * 6.0 + i, p * 4.5, 0);
      _sparkQuat.setFromEuler(_sparkEuler);
      _sparkScale.set(s * 0.65, s * 2.1, s * 0.65);
      _sparkDummyMat.compose(_sparkPos, _sparkQuat, _sparkScale);
      this.instSparkMesh.setMatrixAt(i, _sparkDummyMat);
    }
    if (anySparkUpdated) {
      this.instSparkMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.finishPrewarm();
    for (const b of this.bolts) {
      this.scene.remove(b.meshCore, b.meshGlow);
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.bolts.length = 0;

    for (const b of this.boltPool) {
      b.meshCore.geometry.dispose();
      b.meshGlow.geometry.dispose();
      b.matCore.dispose();
      b.matGlow.dispose();
    }
    this.boltPool.length = 0;

    for (const pt of this.skillLights) {
      this.scene.remove(pt);
    }
    this.skillLights.length = 0;

    for (const bm of this.boomerangs) {
      this.scene.remove(bm.group);
      for (let k = 0; k < bm.mats.length; k++) bm.mats[k].dispose();
      this.recycleBolt(bm.tetherA);
      this.recycleBolt(bm.tetherB);
    }
    this.boomerangs.length = 0;

    for (const w of this.swordWaves) {
      this.scene.remove(w.group);
      w.customOuterMat?.dispose();
      w.customCoreMat?.dispose();
      if (w.extraMats) {
        for (let k = 0; k < w.extraMats.length; k++) w.extraMats[k].dispose();
      }
    }
    this.swordWaves.length = 0;

    for (const ar of this.arrowRains) {
      this.scene.remove(ar.runeMesh, ar.groundRuneMesh);
      ar.runeMat.dispose();
      for (const fa of ar.fallingArrows) {
        if (!fa.done) {
          this.scene.remove(fa.mesh);
          for (let k = 0; k < fa.mats.length; k++) fa.mats[k].dispose();
        }
      }
    }
    this.arrowRains.length = 0;

    for (const gs of this.groundSpears) {
      this.scene.remove(gs.mesh);
      for (let k = 0; k < gs.mats.length; k++) gs.mats[k].dispose();
    }
    this.groundSpears.length = 0;

    for (const gd of this.godDrops) {
      this.scene.remove(gd.group, gd.runeMesh, gd.groundRuneMesh);
      gd.runeMat.dispose();
      gd.groundRuneMat.dispose();
      for (let k = 0; k < gd.extraMats.length; k++) gd.extraMats[k].dispose();
    }
    this.godDrops.length = 0;

    for (const wb of this.wingBursts) {
      this.scene.remove(wb.group);
      wb.matSky.dispose();
      wb.matGold.dispose();
    }
    this.wingBursts.length = 0;

    for (const cg of this.cages) {
      this.scene.remove(cg.groundRune, cg.skyRune);
      cg.runeMat.dispose();
      for (let k = 0; k < cg.pillars.length; k++) {
        this.recycleBolt(cg.pillars[k]);
      }
    }
    this.cages.length = 0;

    for (const ha of this.handAuras) {
      this.scene.remove(ha.group);
      ha.orbMat.dispose();
      this.recycleBolt(ha.bolt);
    }
    this.handAuras.length = 0;

    for (const db of this.dsBursts) {
      this.scene.remove(db.group);
      db.ringMat.dispose();
      db.crossMat.dispose();
    }
    this.dsBursts.length = 0;
    for (const db of this.dsBurstPool) {
      db.ringMat.dispose();
      db.crossMat.dispose();
    }
    this.dsBurstPool.length = 0;

    for (const sa of this.slashArcs) {
      this.scene.remove(sa.group);
      sa.outerMat.dispose();
      sa.coreMat.dispose();
    }
    this.slashArcs.length = 0;
    for (const sa of this.slashArcPool) {
      sa.outerMat.dispose();
      sa.coreMat.dispose();
    }
    this.slashArcPool.length = 0;

    for (const vc of this.vortexCyclones) {
      this.scene.remove(vc.group);
      vc.bandMats.forEach((m) => m.dispose());
      vc.runeMat.dispose();
    }
    this.vortexCyclones.length = 0;
    for (const vc of this.vortexPool) {
      vc.bandMats.forEach((m) => m.dispose());
      vc.runeMat.dispose();
    }
    this.vortexPool.length = 0;

    for (const gf of this.groundFissures) {
      this.scene.remove(gf.group);
      gf.mainMat.dispose();
      gf.edgeMat.dispose();
    }
    this.groundFissures.length = 0;
    for (const gf of this.fissurePool) {
      gf.mainMat.dispose();
      gf.edgeMat.dispose();
    }
    this.fissurePool.length = 0;

    for (const ps of this.phantomSwords) {
      this.scene.remove(ps.root);
      for (let k = 0; k < ps.glbMats.length; k++) ps.glbMats[k].dispose();
    }
    this.phantomSwords.length = 0;
    for (const ps of this.phantomSwordPool) {
      for (let k = 0; k < ps.glbMats.length; k++) ps.glbMats[k].dispose();
    }
    this.phantomSwordPool.length = 0;

    for (const orb of this.mageOrbs) {
      this.scene.remove(orb.group);
      orb.coreMat.dispose();
      orb.shellMat.dispose();
      orb.haloMat.dispose();
      orb.gyroMat.dispose();
      orb.lanceMat.dispose();
      orb.glowSpriteMat.dispose();
      for (let k = 0; k < orb.orbAuraMats.length; k++) orb.orbAuraMats[k].dispose();
    }
    this.mageOrbs.length = 0;
    for (const orb of this.mageOrbPool) {
      orb.coreMat.dispose();
      orb.shellMat.dispose();
      orb.haloMat.dispose();
      orb.gyroMat.dispose();
      orb.lanceMat.dispose();
      orb.glowSpriteMat.dispose();
      for (let k = 0; k < orb.orbAuraMats.length; k++) orb.orbAuraMats[k].dispose();
    }
    this.mageOrbPool.length = 0;

    for (const nv of this.mageNovas) {
      this.scene.remove(nv.group);
      nv.sphereMat.dispose();
      nv.innerSphereMat.dispose();
      nv.spireMat.dispose();
      nv.gyroMat.dispose();
      nv.ringMat.dispose();
      nv.runeMat.dispose();
      nv.glowSpriteMat.dispose();
      for (let k = 0; k < nv.orbAuraMats.length; k++) nv.orbAuraMats[k].dispose();
    }
    this.mageNovas.length = 0;
    for (const nv of this.mageNovaPool) {
      nv.sphereMat.dispose();
      nv.innerSphereMat.dispose();
      nv.spireMat.dispose();
      nv.gyroMat.dispose();
      nv.ringMat.dispose();
      nv.runeMat.dispose();
      nv.glowSpriteMat.dispose();
      for (let k = 0; k < nv.orbAuraMats.length; k++) nv.orbAuraMats[k].dispose();
    }
    this.mageNovaPool.length = 0;

    for (const mt of this.mageMeteors) {
      this.scene.remove(mt.group, mt.ringMesh);
      mt.rockMat.dispose();
      mt.crystalMat.dispose();
      mt.tailMat.dispose();
      mt.ringMat.dispose();
      mt.glowSpriteMat.dispose();
      for (let k = 0; k < mt.orbAuraMats.length; k++) mt.orbAuraMats[k].dispose();
    }
    this.mageMeteors.length = 0;
    for (const mt of this.mageMeteorPool) {
      mt.rockMat.dispose();
      mt.crystalMat.dispose();
      mt.tailMat.dispose();
      mt.ringMat.dispose();
      mt.glowSpriteMat.dispose();
      for (let k = 0; k < mt.orbAuraMats.length; k++) mt.orbAuraMats[k].dispose();
    }
    this.mageMeteorPool.length = 0;

    for (const gf of this.glowFlashes) {
      this.scene.remove(gf.sprite);
      gf.mat.dispose();
    }
    this.glowFlashes.length = 0;
    for (const gf of this.glowFlashPool) {
      gf.mat.dispose();
    }
    this.glowFlashPool.length = 0;

    for (const we of this.wolfEchoes) {
      this.scene.remove(we.group);
      for (let k = 0; k < we.mats.length; k++) we.mats[k].dispose();
    }
    this.wolfEchoes.length = 0;
    for (const dc of this.dimClaws) {
      this.scene.remove(dc.group);
      dc.voidMat.dispose();
      dc.glowMat.dispose();
    }
    this.dimClaws.length = 0;
    for (const dc of this.dimClawPool) {
      dc.voidMat.dispose();
      dc.glowMat.dispose();
    }
    this.dimClawPool.length = 0;
    for (const sb of this.shadowBlinkVfx) {
      this.scene.remove(sb.group);
      sb.coreMat.dispose();
      sb.plumeMat.dispose();
      sb.groundMat.dispose();
    }
    this.shadowBlinkVfx.length = 0;
    for (const sb of this.shadowBlinkPool) {
      sb.coreMat.dispose();
      sb.plumeMat.dispose();
      sb.groundMat.dispose();
    }
    this.shadowBlinkPool.length = 0;
    for (const pf of this.shadowSmokePuffs) {
      this.scene.remove(pf.sprite);
      pf.mat.dispose();
    }
    this.shadowSmokePuffs.length = 0;
    for (const pf of this.shadowSmokePool) {
      pf.mat.dispose();
    }
    this.shadowSmokePool.length = 0;
    this.shadowSmokeTex.dispose();
    this.shadowBlinkSphereGeo.dispose();
    this.shadowBlinkDomeGeo.dispose();
    this.shadowBlinkRingGeo.dispose();
    this.assassinGlbPool.dispose();
    this.shadowCloneManager.dispose();
    this.direWolfBite.dispose();
    this.wolfShadowBodyGeo.dispose();
    this.wolfShadowEarGeo.dispose();
    this.wolfShadowEyeGeo.dispose();
    this.bloodMoonArcGeo.dispose();
    this.dimClawGeo.dispose();

    this.scene.remove(this.instSparkMesh);
    this.instSparkMesh.dispose();
    this.instSparkGeo.dispose();
    this.instSparkMat.dispose();
    this.dsRingGeo.dispose();
    this.dsCrossGeo.dispose();
    this.slashCrescentOuterGeo.dispose();
    this.slashCrescentCoreGeo.dispose();
    this.vortexBandGeo.dispose();
    this.fissureBeamGeo.dispose();
    this.mageOrbCoreGeo.dispose();
    this.mageOrbShellGeo.dispose();
    this.mageOrbGyroGeo.dispose();
    this.mageLanceConeGeo.dispose();
    this.mageLanceSheathGeo.dispose();
    this.mageNovaSphereGeo.dispose();
    this.mageNovaCoreGeo.dispose();
    this.mageNovaTorusGeo.dispose();
    this.mageNovaSpireGeo.dispose();
    this.mageMeteorRockGeo.dispose();
    this.mageMeteorCrystalGeo.dispose();
    this.mageMeteorTailGeo.dispose();

    this.unitRunePlaneGeo.dispose();
    this.unitQuadGeo.dispose();
    this.spearShaftGeo.dispose();
    this.spearHeadGeo.dispose();
    this.skyArrowShaftGeo.dispose();
    this.skyArrowHeadGeo.dispose();
    this.shieldBackGeo.dispose();
    this.shieldFaceGeo.dispose();
    this.shieldCrossVGeo.dispose();
    this.shieldCrossHGeo.dispose();
    this.waveOuterGeo.dispose();
    this.waveCoreGeo.dispose();
    this.godBladeGeo.dispose();
    this.godRidgeGeo.dispose();
    this.godGuardGeo.dispose();
    this.godHiltGeo.dispose();
    this.godPommelGeo.dispose();
    this.godArrowHeadGeo.dispose();
    this.godArrowCollarGeo.dispose();
    this.godArrowShaftGeo.dispose();
    this.godArrowFletchGeo.dispose();

    this.waveMat.dispose();
    this.waveOuterMat.dispose();
    this.spearShaftMat.dispose();
    this.spearHeadMat.dispose();
    this.goldMat.dispose();
    this.silverMat.dispose();
    this.divineBladeMat.dispose();
    this.shieldWoodMat.dispose();
    this.shieldSteelMat.dispose();
    this.shieldBronzeMat.dispose();
  }
}
