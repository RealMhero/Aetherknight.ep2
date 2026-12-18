import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Check,
  Edit3,
  Loader2,
  LogOut,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  UserCheck,
} from 'lucide-react';
import type { CharacterSlotsMap } from '../firebase/mapService';
import { formatFirestoreSaveError, getPendingRegistrationName } from '../firebase/client';
import { ArticulatedCharacter } from '../game/character';
import {
  CHARACTER_SLOT_IDS,
  type CharacterClass,
  type CharacterSlotId,
  type PlayerSaveData,
} from '../game/mapData';
import { type EquippedGearMap } from '../game/progression';
import { createProceduralTextures, type ProceduralTexturePack } from '../game/textures';
import { isSuperGmEmail, validateCharacterName } from '../shared/moderation';
import {
  ASSASSIN_CARD_URL,
  ASSASSIN_CLASS_LOGO_URL,
  ELF_CLASS_LOGO_URL,
  KNIGHT_CLASS_LOGO_URL,
  MAGE_CARD_URL,
  MAGE_CLASS_LOGO_URL,
  resolveAssetUrl,
} from '../config/assetManifest';

const CHAR_SELECT_BG_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgFxjwTGIcDg2jbh5-fSO7su-HaImIP_aOTv1ehqpOkf97iRVe7DNy3IHGKhNGV8qLofD88EhXf4ijD3jvfCY2wLGvHAM8MqaNJiWjgI9cmQdO4TVi8YHubljDHZi590C_IillCBc17SkgwDKFLf6MkULEKqtr7rp5dNBD0K3z89Us7Heiq8-l-lszeYYeY/s2688/4464.jpg';
const EMPTY_SLOT_ART_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgMmbft0HyVI92V0y6besOSJwl4GDiRYfjfopIK6TMiex1bVpfr473TJAwkYNHjsfmRDoBdv4eiJArAnrYMxr8EZQItKNI90bLBk1k_PvgTYLBP__OX79_GUSA5KunY_oiT8u-uDVoZd1_aaAvm5YEbMS9lRQnr2sivlM0CVwlXUrIrCM7e9WETfQEeFsDm/s2048/4441.png';
const KNIGHT_CARD_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEipmuNRMuMpJEFJ0P_b5dij9N7hMFdC2X7VY_i8082bBt9FghAmqdE-O0Uw1f4pjrz3EevkU7NYplTSSUhvrQa35rEGq8CKn99Si0A17zUa6CYBq-ZU7Z2iTybRJ__Qf89x0t1RFJZ3zPvnsDs8UKO7b4w5S8ZBez8LLp2hZdFwtwZMVO77Xid4kBE2P0yB/s2304/4450.jpg';
const ELF_CARD_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjRXb3l1p523GKYSdLlFeLX-u0l1RWvFdefmyjM0tquEngKEv5VPtWDMYf-duLeMqz2_lBTM1R9Zi3rmUybUHuanWTsxdMcBg4YFiqGJZbpd1JkszLkNt7T73JX1Ie4YSCNnNEx8q6U74a1O5uPazSX_hl_xVwtAUXs_xTAyhuR7_RT_vVbF1IfrkWYOn2w/s2304/4440.jpg';

const LOGO_URL = resolveAssetUrl('/ui/home-logo.webp');

const SLOT_POSITIONS: Record<CharacterSlotId, [number, number, number]> = {
  slot_1: [-3.15, -1.05, 0.25],
  slot_2: [-1.05, -1.05, -0.25],
  slot_3: [1.05, -1.05, -0.25],
  slot_4: [3.15, -1.05, 0.25],
};

const PREVIEW_GEAR_LV50: EquippedGearMap = {
  helm: 'lv50',
  armor: 'lv50',
  arms: 'lv50',
  boots: 'lv50',
  ring: 'lv50',
  neck: 'lv50',
  sword: 'lv50',
  bow: 'lv50',
  orb: 'lv50',
  dagger: 'lv50',
};

const _scratchCamGoal = new THREE.Vector3();
const _scratchLookGoal = new THREE.Vector3();
const _scratchRaycaster = new THREE.Raycaster();
const _scratchPointer = new THREE.Vector2();

export interface CharacterSelectScreenProps {
  user: User;
  slots: CharacterSlotsMap;
  selectedSlotId: CharacterSlotId | null;
  busy?: boolean;
  cloudError?: string | null;
  onRetrySync?: () => void;
  onSelectSlot: (slotId: CharacterSlotId) => void;
  onEnterWorld: (slotId: CharacterSlotId) => void;
  onCreateCharacter: (
    slotId: CharacterSlotId,
    name: string,
    characterClass: CharacterClass,
  ) => Promise<void>;
  onLockCharacterName?: (slotId: CharacterSlotId, name: string) => Promise<void>;
  onDeleteCharacter: (slotId: CharacterSlotId) => Promise<void>;
  onSignOut: () => void;
}

export const CharacterSelectScreen: React.FC<CharacterSelectScreenProps> = ({
  user,
  slots,
  selectedSlotId,
  busy = false,
  cloudError = null,
  onRetrySync,
  onSelectSlot,
  onEnterWorld,
  onCreateCharacter,
  onLockCharacterName,
  onDeleteCharacter,
  onSignOut,
}) => {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [mode, setMode] = useState<'slots' | 'create'>('slots');
  const [creatingSlotId, setCreatingSlotId] = useState<CharacterSlotId>('slot_1');
  const [createClass, setCreateClass] = useState<CharacterClass>('knight');
  const [classDetailOpen, setClassDetailOpen] = useState(false);
  const [nameInput, setNameInput] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [renameModalSlot, setRenameModalSlot] = useState<CharacterSlotId | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [confirmDeleteSlot, setConfirmDeleteSlot] = useState<CharacterSlotId | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [bgFailed, setBgFailed] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const [cardImgFailed, setCardImgFailed] = useState(false);

  const isGm = isSuperGmEmail(user.email);

  const activeSlotSave: PlayerSaveData | null = selectedSlotId
    ? (slots[selectedSlotId] ?? null)
    : null;
  const occupiedCount = useMemo(
    () => CHARACTER_SLOT_IDS.filter((id) => Boolean(slots[id])).length,
    [slots],
  );

  // Shared refs read by the 60fps Three.js loop without re-creating renderer
  const stageStateRef = useRef({
    mode,
    selectedSlotId,
    createClass,
    classDetailOpen,
    previewYaw: 0.16,
  });
  stageStateRef.current.mode = mode;
  stageStateRef.current.selectedSlotId = selectedSlotId;
  stageStateRef.current.createClass = createClass;
  stageStateRef.current.classDetailOpen = classDetailOpen;

  const slotsRef = useRef(slots);
  slotsRef.current = slots;

  const callbacksRef = useRef({
    onSelectSlot,
    onToggleClassDetail: () => setClassDetailOpen((prev) => !prev),
  });

  // Sync 3D Three.js character showcase stage
  const slotCharsRef = useRef<Partial<Record<CharacterSlotId, ArticulatedCharacter>>>({});
  const previewCharRef = useRef<ArticulatedCharacter | null>(null);
  const texturesRef = useRef<ProceduralTexturePack | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const syncActorsRef = useRef<() => void>(() => {});
  const prevCreateShowcaseRef = useRef<{ mode: 'slots' | 'create'; createClass: CharacterClass }>({
    mode: 'slots',
    createClass: 'knight',
  });

  const handleSelectSlotWithPose = (slotId: CharacterSlotId) => {
    onSelectSlot(slotId);
    const save = slotsRef.current[slotId];
    const ch = slotCharsRef.current[slotId];
    if (save && ch) {
      const cls: CharacterClass =
        save.characterClass === 'assassin'
          ? 'assassin'
          : save.characterClass === 'mage'
            ? 'mage'
            : save.characterClass === 'elf'
              ? 'elf'
              : 'knight';
      ch.triggerHeroicShowcasePose(cls);
    }
  };

  callbacksRef.current = {
    onSelectSlot: handleSelectSlotWithPose,
    onToggleClassDetail: () => setClassDetailOpen((prev) => !prev),
  };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch (err) {
      console.warn('CharacterSelectScreen WebGL unavailable, using 2D fallback:', err);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(
      Math.max(1, host.clientWidth || window.innerWidth),
      Math.max(1, host.clientHeight || window.innerHeight),
    );
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = 'block h-full w-full cursor-grab active:cursor-grabbing';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.1,
      80,
    );
    camera.position.set(0, 0.55, 7.6);
    const currentLook = new THREE.Vector3(0, -0.15, 0);
    camera.lookAt(currentLook);

    const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x1e1b24, 1.35);
    scene.add(hemi);
    const keyLight = new THREE.DirectionalLight(0xffe7b8, 2.35);
    keyLight.position.set(3.5, 6.5, 5.2);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x60a5fa, 1.45);
    rimLight.position.set(-4.8, 4.2, -3.5);
    scene.add(rimLight);

    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const textures = createProceduralTextures(maxAniso);
    texturesRef.current = textures;

    // 4 Pedestal discs (pooled geometries & materials)
    const ringGeo = new THREE.RingGeometry(0.76, 0.9, 36);
    ringGeo.rotateX(-Math.PI * 0.5);
    const discGeo = new THREE.CircleGeometry(0.76, 36);
    discGeo.rotateX(-Math.PI * 0.5);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x0f172a,
      transparent: true,
      opacity: 0.52,
    });
    const pedestalGroups: Array<{
      slotId: CharacterSlotId;
      group: THREE.Group;
      ringMat: THREE.MeshBasicMaterial;
    }> = [];

    for (const slotId of CHARACTER_SLOT_IDS) {
      const [px, py, pz] = SLOT_POSITIONS[slotId];
      const pg = new THREE.Group();
      pg.position.set(px, py, pz);
      const rMat = new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.72,
        blending: THREE.AdditiveBlending,
      });
      const ring = new THREE.Mesh(ringGeo, rMat);
      ring.position.y = 0.02;
      const disc = new THREE.Mesh(discGeo, discMat);
      disc.position.y = 0.01;
      pg.add(disc, ring);
      scene.add(pg);
      pedestalGroups.push({ slotId, group: pg, ringMat: rMat });
    }

    // Center creation pedestal
    const createPedestal = new THREE.Group();
    createPedestal.position.set(0, -1.05, 0);
    const createRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.82,
      blending: THREE.AdditiveBlending,
    });
    const cRing = new THREE.Mesh(ringGeo, createRingMat);
    cRing.position.y = 0.02;
    const cDisc = new THREE.Mesh(discGeo, discMat);
    cDisc.position.y = 0.01;
    createPedestal.add(cDisc, cRing);
    createPedestal.visible = false;
    scene.add(createPedestal);

    const previewChar = new ArticulatedCharacter(textures);
    previewChar.group.position.set(0, -1.03, 0);
    previewChar.group.visible = false;
    scene.add(previewChar.group);
    previewCharRef.current = previewChar;

    const syncActors = () => {
      const curSlots = slotsRef.current;
      const curMode = stageStateRef.current.mode;

      for (const slotId of CHARACTER_SLOT_IDS) {
        const save = curSlots[slotId];
        let char = slotCharsRef.current[slotId];

        if (save) {
          if (!char) {
            char = new ArticulatedCharacter(textures);
            slotCharsRef.current[slotId] = char;
            scene.add(char.group);
          }
          const [px, py, pz] = SLOT_POSITIONS[slotId];
          char.group.position.set(px, py + 0.02, pz);
          char.group.rotation.y = slotId === 'slot_1' ? 0.24 : slotId === 'slot_4' ? -0.24 : 0.04;
          const charClass: CharacterClass =
            save.characterClass === 'assassin'
              ? 'assassin'
              : save.characterClass === 'mage'
                ? 'mage'
                : save.characterClass === 'elf'
                  ? 'elf'
                  : 'knight';
          char.setCharacterClass(charClass);
          char.applyEquippedGear(
            save.equippedGear ?? PREVIEW_GEAR_LV50,
            typeof save.armorEquipped === 'boolean' ? save.armorEquipped : true,
          );
          char.setWeaponMode(
            charClass === 'assassin'
              ? 'dagger'
              : charClass === 'mage'
                ? 'orb'
                : charClass === 'elf'
                  ? 'bow'
                  : 'sword',
          );
          char.setSelfIdentity(save.displayName, save.level, isGm);
          char.group.visible = curMode === 'slots';
        } else if (char) {
          scene.remove(char.group);
          char.dispose();
          delete slotCharsRef.current[slotId];
        }
      }

      for (const p of pedestalGroups) {
        p.group.visible = curMode === 'slots';
      }

      createPedestal.visible = curMode === 'create';
      previewChar.group.visible = curMode === 'create';
      if (curMode === 'create') {
        const cls = stageStateRef.current.createClass;
        previewChar.setCharacterClass(cls);
        previewChar.applyEquippedGear(PREVIEW_GEAR_LV50, true);
        previewChar.setWeaponMode(
          cls === 'assassin' ? 'dagger' : cls === 'mage' ? 'orb' : cls === 'elf' ? 'bow' : 'sword',
        );
        previewChar.setSelfIdentity(
          cls === 'assassin'
            ? 'Shadow Assassin · Lv.50 Preview'
            : cls === 'mage'
              ? 'Arcane Mage · Lv.50 Preview'
              : cls === 'elf'
                ? 'Elf · Lv.50 Preview'
                : 'Royal Knight · Lv.50 Preview',
          50,
          false,
        );
        createRingMat.color.setHex(
          cls === 'assassin' ? 0xdc2626 : cls === 'mage' ? 0xa855f7 : cls === 'elf' ? 0x38bdf8 : 0xfbbf24,
        );
      }
    };
    syncActorsRef.current = syncActors;
    syncActors();

    // Pointer interaction (tap character or drag to rotate in create mode)
    let pointerDown = false;
    let pointerDragged = false;
    let downX = 0;
    let downY = 0;
    let lastX = 0;

    const onPointerDown = (e: PointerEvent) => {
      pointerDown = true;
      pointerDragged = false;
      downX = e.clientX;
      downY = e.clientY;
      lastX = e.clientX;
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerDown) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) {
        pointerDragged = true;
      }
      if (stageStateRef.current.mode === 'create') {
        stageStateRef.current.previewYaw += dx * 0.012;
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!pointerDown) return;
      pointerDown = false;
      if (pointerDragged) return;

      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      _scratchPointer.set(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        -((e.clientY - rect.top) / rect.height) * 2 + 1,
      );
      _scratchRaycaster.setFromCamera(_scratchPointer, camera);

      if (stageStateRef.current.mode === 'create') {
        const hits = _scratchRaycaster.intersectObject(previewChar.group, true);
        if (hits.length > 0) {
          callbacksRef.current.onToggleClassDetail();
        }
        return;
      }

      // Slots mode: pick clicked character
      for (const slotId of CHARACTER_SLOT_IDS) {
        const ch = slotCharsRef.current[slotId];
        if (!ch || !ch.group.visible) continue;
        const hits = _scratchRaycaster.intersectObject(ch.group, true);
        if (hits.length > 0) {
          callbacksRef.current.onSelectSlot(slotId);
          return;
        }
      }
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);

    let contextLost = false;
    const onContextLost = (e: Event) => {
      e.preventDefault();
      contextLost = true;
    };
    const onContextRestored = () => {
      contextLost = false;
    };
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const onResize = () => {
      const w = host.clientWidth || window.innerWidth;
      const h = host.clientHeight || window.innerHeight;
      camera.aspect = Math.max(1, w) / Math.max(1, h);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    window.addEventListener('resize', onResize);
    const resizeObs = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    resizeObs?.observe(host);
    onResize();

    let rafId = 0;
    let lastMs = performance.now();
    const tick = (nowMs: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastMs) * 0.001));
      lastMs = nowMs;
      if (contextLost) return;

      const st = stageStateRef.current;

      if (st.mode === 'slots') {
        for (const slotId of CHARACTER_SLOT_IDS) {
          const ch = slotCharsRef.current[slotId];
          if (ch) {
            ch.group.visible = true;
            ch.update(dt, 0, false);
          }
          const ped = pedestalGroups.find((p) => p.slotId === slotId);
          if (ped) {
            const isSel = st.selectedSlotId === slotId;
            ped.ringMat.color.setHex(isSel ? 0x38bdf8 : 0xf59e0b);
            ped.ringMat.opacity = isSel ? 0.96 : 0.45;
          }
        }
        previewChar.group.visible = false;

        if (st.selectedSlotId && slotCharsRef.current[st.selectedSlotId]) {
          const [tx, ty, tz] = SLOT_POSITIONS[st.selectedSlotId];
          _scratchCamGoal.set(tx * 0.68, ty + 1.5, tz + 4.35);
          _scratchLookGoal.set(tx, ty + 1.05, tz);
        } else {
          _scratchCamGoal.set(0, 0.55, 7.6);
          _scratchLookGoal.set(0, -0.15, 0);
        }
      } else {
        for (const slotId of CHARACTER_SLOT_IDS) {
          const ch = slotCharsRef.current[slotId];
          if (ch) ch.group.visible = false;
        }
        previewChar.group.visible = true;
        previewChar.group.rotation.y = st.previewYaw;
        previewChar.update(dt, 0, false);

        if (st.classDetailOpen) {
          // Zoom closer & offset slightly right so side info card shines cleanly
          _scratchCamGoal.set(0.75, 0.18, 3.05);
          _scratchLookGoal.set(0.32, 0.02, 0);
        } else {
          _scratchCamGoal.set(0, 0.28, 4.45);
          _scratchLookGoal.set(0, -0.08, 0);
        }
      }

      camera.position.x = THREE.MathUtils.damp(camera.position.x, _scratchCamGoal.x, 7.5, dt);
      camera.position.y = THREE.MathUtils.damp(camera.position.y, _scratchCamGoal.y, 7.5, dt);
      camera.position.z = THREE.MathUtils.damp(camera.position.z, _scratchCamGoal.z, 7.5, dt);
      currentLook.x = THREE.MathUtils.damp(currentLook.x, _scratchLookGoal.x, 7.5, dt);
      currentLook.y = THREE.MathUtils.damp(currentLook.y, _scratchLookGoal.y, 7.5, dt);
      currentLook.z = THREE.MathUtils.damp(currentLook.z, _scratchLookGoal.z, 7.5, dt);
      camera.lookAt(currentLook);

      renderer.render(scene, camera);
    };
    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObs?.disconnect();
      window.removeEventListener('resize', onResize);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored);

      for (const slotId of CHARACTER_SLOT_IDS) {
        const ch = slotCharsRef.current[slotId];
        if (ch) {
          ch.dispose();
          delete slotCharsRef.current[slotId];
        }
      }
      previewChar.dispose();
      previewCharRef.current = null;
      ringGeo.dispose();
      discGeo.dispose();
      discMat.dispose();
      createRingMat.dispose();
      for (const p of pedestalGroups) {
        p.ringMat.dispose();
      }
      textures.dispose();
      texturesRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentElement === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, [isGm]);

  // Re-sync 3D models whenever slots, mode, or createClass change
  useEffect(() => {
    syncActorsRef.current();
    const prev = prevCreateShowcaseRef.current;
    if (mode === 'create') {
      if (prev.mode !== 'create' || prev.createClass !== createClass) {
        previewCharRef.current?.triggerHeroicShowcasePose(createClass);
      }
    } else if (prev.mode === 'create') {
      previewCharRef.current?.clearHeroicShowcasePose();
    }
    prevCreateShowcaseRef.current = { mode, createClass };
  }, [slots, mode, createClass]);

  const handleOpenCreateForSlot = (slotId: CharacterSlotId) => {
    setCreatingSlotId(slotId);
    setCreateClass('knight');
    setClassDetailOpen(false);
    const rawCandidate = (getPendingRegistrationName(false, user.email) || user.displayName || '').trim();
    const candidateCheck = validateCharacterName(rawCandidate, {
      minLength: 2,
      maxLength: 24,
      allowGm: isGm,
    });
    const usedByOwnSlot = candidateCheck.ok && CHARACTER_SLOT_IDS.some(
      (id) => slots[id]?.displayName?.trim().toLowerCase() === candidateCheck.cleanName.toLowerCase(),
    );
    setNameInput(candidateCheck.ok && !usedByOwnSlot ? candidateCheck.cleanName : '');
    setCreateError(null);
    setCardImgFailed(false);
    stageStateRef.current.previewYaw = 0.16;
    setMode('create');
  };

  const handleSwitchCreateClass = (nextCls: CharacterClass) => {
    setCreateClass(nextCls);
    setCardImgFailed(false);
    stageStateRef.current.previewYaw = nextCls === 'elf' ? -0.16 : 0.16;
  };

  const handleSubmitCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const check = validateCharacterName(nameInput, {
      minLength: 2,
      maxLength: 24,
      allowGm: isGm,
    });
    if (!check.ok) {
      setCreateError(check.reason);
      return;
    }
    setSubmitting(true);
    setCreateError(null);
    try {
      await onCreateCharacter(creatingSlotId, check.cleanName, createClass);
      setMode('slots');
    } catch (err) {
      setCreateError(formatFirestoreSaveError(err, err instanceof Error ? err.message : 'สร้างตัวละครไม่สำเร็จ'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteSlot || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteCharacter(confirmDeleteSlot);
      setConfirmDeleteSlot(null);
    } catch (err) {
      setDeleteError(formatFirestoreSaveError(err, err instanceof Error ? err.message : 'ไม่สามารถลบตัวละครได้'));
    } finally {
      setDeleting(false);
    }
  };

  const handleSubmitRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameModalSlot || !onLockCharacterName || renaming) return;
    const check = validateCharacterName(renameInput, {
      minLength: 2,
      maxLength: 24,
      allowGm: isGm,
    });
    if (!check.ok) {
      setRenameError(check.reason);
      return;
    }
    setRenaming(true);
    setRenameError(null);
    try {
      await onLockCharacterName(renameModalSlot, check.cleanName);
      setRenameModalSlot(null);
    } catch (err) {
      setRenameError(formatFirestoreSaveError(err, err instanceof Error ? err.message : 'ไม่สามารถบันทึกชื่อตัวละครได้'));
    } finally {
      setRenaming(false);
    }
  };

  return (
    <section
      aria-label="หน้าเลือกและสร้างตัวละคร Aetherknight"
      className="fixed inset-0 z-40 flex h-[100dvh] w-screen flex-col justify-between overflow-hidden bg-[#060912] text-amber-50 select-none"
    >
      {/* Background Image (4431.jpg) */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden bg-[radial-gradient(ellipse_at_top,_#1e3a5f_0%,_#060912_75%)]">
        {!bgFailed && (
          <img
            src={CHAR_SELECT_BG_URL}
            alt="Aetherknight Sanctuary Backdrop"
            referrerPolicy="no-referrer"
            onError={() => setBgFailed(true)}
            className="h-full w-full object-cover object-center opacity-75"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#05070e]/92 via-black/25 to-[#05070e]/80" />
      </div>

      {/* Interactive 3D Three.js Stage */}
      <div ref={hostRef} className="fixed inset-0 z-10" />

      {/* Top Header: Account Card + Game Logo Underneath on Left, Sign Out on Right */}
      <header className="pointer-events-none relative z-20 flex w-full items-start justify-between px-4 pt-2.5 sm:px-6 sm:pt-3">
        <div className="flex flex-col items-start gap-1.5">
          <div className="pointer-events-auto flex items-center gap-2 rounded-xl border border-amber-400/35 bg-stone-950/80 px-3 py-1.5 text-xs">
            <UserCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            <div className="min-w-0">
              <div className="truncate font-bold text-amber-100">{user.email || 'สมาชิก Aetherknight'}</div>
              <div className="text-[10px] text-amber-300/80 tabular-nums">
                สล็อตตัวละคร {occupiedCount} / 4
              </div>
            </div>
          </div>

          {/* Floating/Glowing Game Logo Placed Cleanly Below Account Card */}
          <div className="aether-logo-float flex flex-col items-start pl-0.5">
            {!logoFailed ? (
              <img
                src={LOGO_URL}
                alt="Aetherknight"
                referrerPolicy="no-referrer"
                onError={() => setLogoFailed(true)}
                className="h-[clamp(34px,5.4dvh,52px)] w-auto object-contain drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]"
              />
            ) : (
              <span className="font-display bg-gradient-to-b from-amber-100 via-amber-300 to-amber-500 bg-clip-text text-xl font-black tracking-wider text-transparent">
                AETHERKNIGHT
              </span>
            )}
            <span className="font-display pl-0.5 text-[9.5px] font-bold tracking-[0.24em] text-sky-200/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
              {mode === 'slots' ? 'CHARACTER SELECTION' : 'CREATE YOUR HERO'}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={onSignOut}
          disabled={busy}
          className="pointer-events-auto knight-btn knight-ornate-btn inline-flex min-w-fit items-center gap-1.5 whitespace-nowrap rounded-xl px-3.5 py-2 text-xs font-bold text-rose-100 disabled:opacity-50"
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">สลับบัญชี</span>
        </button>
      </header>

      {cloudError && (
        <div className="pointer-events-auto relative z-20 mx-auto mt-1.5 flex w-[min(92vw,540px)] items-center justify-between gap-2 rounded-xl border border-rose-400/55 bg-rose-950/90 px-3 py-2 text-[11px] font-bold text-rose-100 shadow-lg">
          <span className="min-w-0 truncate">{cloudError}</span>
          {onRetrySync && (
            <button
              type="button"
              onClick={onRetrySync}
              className="shrink-0 rounded-lg border border-rose-300/60 bg-rose-800/80 px-2.5 py-1 text-[10.5px] font-extrabold text-white hover:bg-rose-700"
            >
              ซิงค์ใหม่
            </button>
          )}
        </div>
      )}

      {/* Center / Side Overlay for Create View */}
      {mode === 'create' && (
        <div className="pointer-events-none relative z-20 flex flex-1 items-center justify-between overflow-hidden px-4 sm:px-8">
          {/* Left Class Selector */}
          <div className="pointer-events-auto flex max-h-[calc(100dvh-76px)] w-[min(48vw,340px)] flex-col gap-2.5 overflow-y-auto rounded-2xl border border-amber-400/45 bg-stone-950/88 p-3.5 shadow-[0_14px_34px_rgba(0,0,0,0.85)]">
            <div className="flex items-center justify-between gap-2 border-b border-amber-400/20 pb-2">
              <span className="font-display text-xs font-black tracking-wide text-amber-200 sm:text-sm">
                เลือกอาชีพ · ช่องที่ {CHARACTER_SLOT_IDS.indexOf(creatingSlotId) + 1}
              </span>
              <button
                type="button"
                onClick={() => setMode('slots')}
                className="knight-ornate-btn inline-flex min-w-fit shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[11px] font-bold text-amber-100"
              >
                <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                <span>กลับ</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => handleSwitchCreateClass('knight')}
              className={`knight-btn knight-ornate-btn flex w-full items-center justify-start gap-2.5 rounded-xl p-2.5 text-left transition-all ${
                createClass === 'knight'
                  ? 'knight-ornate-btn-active ring-2 ring-amber-300/80'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-amber-300/60 bg-stone-950/85 p-0.5">
                <img
                  src={KNIGHT_CLASS_LOGO_URL}
                  alt="Royal Knight"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-black text-amber-200">Royal Knight</div>
                <div className="text-[10.5px] text-amber-100/85">อัศวินดาบคู่ · ถึก เลือดเยอะ พลังป้องกันสูง</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchCreateClass('elf')}
              className={`knight-btn knight-ornate-btn flex w-full items-center justify-start gap-2.5 rounded-xl p-2.5 text-left transition-all ${
                createClass === 'elf'
                  ? 'knight-ornate-btn-active ring-2 ring-sky-300/80'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-sky-300/60 bg-stone-950/85 p-0.5">
                <img
                  src={ELF_CLASS_LOGO_URL}
                  alt="Elf Archer"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-black text-sky-200">Elf Archer</div>
                <div className="text-[10.5px] text-sky-100/85">เอลฟ์นักธนู · เลือดและดาเมจสมดุล คริติคอลแม่นยำ</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchCreateClass('mage')}
              className={`knight-btn knight-ornate-btn flex w-full items-center justify-start gap-2.5 rounded-xl p-2.5 text-left transition-all ${
                createClass === 'mage'
                  ? 'knight-ornate-btn-active ring-2 ring-purple-300/80'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-purple-300/60 bg-stone-950/85 p-0.5">
                <img
                  src={MAGE_CLASS_LOGO_URL}
                  alt="Arcane Mage"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-black text-purple-200">Arcane Mage</div>
                <div className="text-[10.5px] text-purple-100/85">จอมเวทอสุนีบาต · ตัวบางเลือดน้อย ดาเมจรุนแรงที่สุด</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchCreateClass('assassin')}
              className={`knight-btn knight-ornate-btn flex w-full items-center justify-start gap-2.5 rounded-xl p-2.5 text-left transition-all ${
                createClass === 'assassin'
                  ? 'knight-ornate-btn-active ring-2 ring-rose-400/85'
                  : 'opacity-80 hover:opacity-100'
              }`}
            >
              <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-rose-400/65 bg-stone-950/85 p-0.5">
                <img
                  src={ASSASSIN_CLASS_LOGO_URL}
                  alt="Shadow Assassin"
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-full w-full object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-black text-rose-300">Shadow Assassin</div>
                <div className="text-[10.5px] text-rose-100/85">แอสซาซินกริชคู่ · ว่องไว คริโหด แปลงร่างหมาป่าทมิฬ</div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setClassDetailOpen((prev) => !prev)}
              className="knight-ornate-btn inline-flex w-full items-center justify-center gap-1.5 whitespace-normal rounded-lg px-4 py-2 text-center text-[11px] font-bold leading-snug text-sky-100"
            >
              <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{classDetailOpen ? 'ซูมออกดูเต็มตัว' : 'คลิกตัวละคร / ซูมดูรายละเอียดอาชีพ'}</span>
            </button>

            <form onSubmit={(e) => void handleSubmitCreate(e)} className="space-y-2 border-t border-amber-400/20 pt-2">
              <label htmlFor="create-char-name" className="block text-[10.5px] font-bold text-amber-200">
                ตั้งชื่อตัวละคร (2–24 ตัวอักษร · ห้ามซ้ำทั้งเซิร์ฟเวอร์)
              </label>
              <input
                id="create-char-name"
                type="text"
                required
                maxLength={24}
                value={nameInput}
                onChange={(e) => {
                  setNameInput(e.target.value);
                  if (createError) setCreateError(null);
                }}
                placeholder={isGm ? 'ชื่อ GM (เช่น GM Aether)' : 'เช่น อัศวินสายฟ้า'}
                className="w-full rounded-lg border border-amber-400/45 bg-black/65 px-2.5 py-2 text-xs font-bold text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300"
              />
              {createError && (
                <p className="rounded border border-rose-400/50 bg-rose-950/80 px-2 py-1 text-[10.5px] font-bold text-rose-200">
                  {createError}
                </p>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="knight-btn knight-ornate-btn knight-ornate-btn-active flex w-full items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-xs font-black text-amber-100 disabled:opacity-60"
              >
                {submitting ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="h-4 w-4 text-emerald-300" aria-hidden="true" />
                )}
                <span>{submitting ? 'กำลังสร้างตัวละคร...' : 'ยืนยันสร้างตัวละคร'}</span>
              </button>
            </form>
          </div>

          {/* Right Class Info Card (Shown smoothly when user clicks the 3D model or toggle button) */}
          {classDetailOpen && (
            <div className="pointer-events-auto max-h-[calc(100dvh-76px)] w-[min(44vw,310px)] overflow-y-auto overflow-x-hidden rounded-2xl border border-amber-300/60 bg-stone-950/92 shadow-[0_18px_42px_rgba(0,0,0,0.9)] transition-all">
              <div className="flex items-center gap-2 border-b border-amber-400/25 bg-stone-950/95 px-3 py-2">
                <img
                  src={
                    createClass === 'assassin'
                      ? ASSASSIN_CLASS_LOGO_URL
                      : createClass === 'mage'
                        ? MAGE_CLASS_LOGO_URL
                        : createClass === 'elf'
                          ? ELF_CLASS_LOGO_URL
                          : KNIGHT_CLASS_LOGO_URL
                  }
                  alt={
                    createClass === 'assassin'
                      ? 'Assassin Crest'
                      : createClass === 'mage'
                        ? 'Mage Crest'
                        : createClass === 'elf'
                          ? 'Elf Crest'
                          : 'Knight Crest'
                  }
                  referrerPolicy="no-referrer"
                  draggable={false}
                  className="h-8 w-8 shrink-0 object-contain"
                />
                <span className="font-display text-xs font-black text-amber-200">
                  {createClass === 'assassin'
                    ? 'Shadow Assassin · แอสซาซินกริชคู่'
                    : createClass === 'mage'
                      ? 'Arcane Mage · จอมเวทอสุนีบาต'
                      : createClass === 'elf'
                        ? 'Elf Archer · นักธนูเอลฟ์'
                        : 'Royal Knight · อัศวินหลวง'}
                </span>
              </div>
              {!cardImgFailed ? (
                <img
                  src={
                    createClass === 'assassin'
                      ? ASSASSIN_CARD_URL
                      : createClass === 'mage'
                        ? MAGE_CARD_URL
                        : createClass === 'elf'
                          ? ELF_CARD_URL
                          : KNIGHT_CARD_URL
                  }
                  alt={
                    createClass === 'assassin'
                      ? 'รายละเอียดอาชีพ Shadow Assassin'
                      : createClass === 'mage'
                        ? 'รายละเอียดอาชีพ Arcane Mage'
                        : createClass === 'elf'
                          ? 'รายละเอียดอาชีพ Elf'
                          : 'รายละเอียดอาชีพ Royal Knight'
                  }
                  referrerPolicy="no-referrer"
                  onError={() => setCardImgFailed(true)}
                  className="h-auto max-h-[52dvh] w-full object-cover"
                />
              ) : (
                <div className="space-y-2 p-4 text-xs">
                  <div className="font-display text-base font-black text-amber-200">
                    {createClass === 'assassin'
                      ? 'Shadow Assassin (แอสซาซินกริชคู่)'
                      : createClass === 'mage'
                        ? 'Arcane Mage (จอมเวทอสุนีบาต)'
                        : createClass === 'elf'
                          ? 'Elf (นักธนูเอลฟ์)'
                          : 'Royal Knight (อัศวินหลวง)'}
                  </div>
                  <p className="text-amber-100/80">
                    {createClass === 'assassin'
                      ? 'นักฆ่ากริชคู่จอมว่องไว เชี่ยวชาญการพุ่งประชิดสังหารและคริติคอลรุนแรง พร้อมพลังแปลงร่างเงาหมาป่าทมิฬโจมตีด้วยกรงเล็บ'
                      : createClass === 'mage'
                        ? 'จอมเวทตัวบางเลือดน้อย แต่ปลดปล่อยมหาเวทสายฟ้าม่วงที่รุนแรงที่สุดในเกมทั้งระยะไกลและวงกว้าง'
                        : createClass === 'elf'
                          ? 'นักธนูสมดุลคล่องตัว เลือดและพลังโจมตีปานกลาง พร้อมอัตราคริติคอลเฉียบคม (ถึกน้อยกว่าอัศวิน)'
                          : 'อัศวินสายแทงค์เลือดเยอะและเกราะหนาที่สุด ยืนปะทะระยะประชิดได้อย่างมั่นคงพร้อมคอมโบดาบคู่ 9 ท่า'}
                  </p>
                </div>
              )}
              <div className="flex items-center justify-between border-t border-amber-400/25 bg-stone-950/95 px-3 py-2 text-[11px]">
                <span className="font-bold text-amber-200">
                  {createClass === 'assassin'
                    ? 'อาวุธประจำอาชีพ: กริชคู่ (Dual Daggers)'
                    : createClass === 'mage'
                      ? 'อาวุธประจำอาชีพ: คฑาเวท (Mystic Staff)'
                      : createClass === 'elf'
                        ? 'อาวุธประจำอาชีพ: ธนู (Bow)'
                        : 'อาวุธประจำอาชีพ: ดาบคู่ (Dual Swords)'}
                </span>
                <button
                  type="button"
                  onClick={() => setClassDetailOpen(false)}
                  className="text-sky-300 underline hover:text-sky-200"
                >
                  ซ่อนป้าย
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom 4-Slot Action Bar (Slots View) */}
      {mode === 'slots' && (
        <footer className="pointer-events-none relative z-20 flex w-full flex-col items-center gap-2 px-3 pb-3 sm:px-6 sm:pb-4">
          {/* 4 Character Slot Cards */}
          <div className="pointer-events-auto grid w-full max-w-5xl grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
            {CHARACTER_SLOT_IDS.map((slotId, idx) => {
              const save = slots[slotId];
              const isSelected = selectedSlotId === slotId;

              if (!save) {
                return (
                  <button
                    key={slotId}
                    type="button"
                    onClick={() => handleOpenCreateForSlot(slotId)}
                    className="knight-btn group relative flex flex-col items-center justify-center gap-1 rounded-2xl border border-amber-400/35 bg-stone-950/75 px-2 py-2.5 text-center shadow-lg transition-all hover:border-amber-300 hover:bg-stone-900/90"
                  >
                    <div className="relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border border-amber-400/40 bg-black/60 sm:h-13 sm:w-13">
                      <img
                        src={EMPTY_SLOT_ART_URL}
                        alt={`สร้างตัวละครช่อง ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover opacity-80 transition-transform group-hover:scale-105"
                      />
                      <Plus className="absolute h-5 w-5 text-amber-200 drop-shadow-[0_2px_6px_rgba(0,0,0,1)]" aria-hidden="true" />
                    </div>
                    <div className="text-[11px] font-extrabold text-amber-200 sm:text-xs">
                      สร้างตัวละคร #{idx + 1}
                    </div>
                    <div className="text-[9.5px] text-amber-100/60">คลิกเพื่อเลือกอาชีพ</div>
                  </button>
                );
              }

              const clsLabel =
                save.characterClass === 'assassin'
                  ? 'Assassin'
                  : save.characterClass === 'mage'
                    ? 'Arcane Mage'
                    : save.characterClass === 'elf'
                      ? 'Elf'
                      : 'Royal Knight';

              return (
                <button
                  key={slotId}
                  type="button"
                  onClick={() => handleSelectSlotWithPose(slotId)}
                  className={`knight-btn knight-ornate-btn relative flex w-full flex-col items-center justify-center gap-1 overflow-hidden rounded-2xl px-3 py-2.5 text-center transition-all ${
                    isSelected
                      ? 'knight-ornate-btn-active ring-2 ring-sky-300/85'
                      : 'opacity-90 hover:opacity-100'
                  }`}
                >
                  <div className="absolute inset-0 pointer-events-none overflow-hidden z-0 opacity-25">
                    <img
                      src={
                        save.characterClass === 'assassin'
                          ? ASSASSIN_CARD_URL
                          : save.characterClass === 'mage'
                            ? MAGE_CARD_URL
                            : save.characterClass === 'elf'
                              ? ELF_CARD_URL
                              : KNIGHT_CARD_URL
                      }
                      alt=""
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover object-top scale-125 translate-y-[-10%]"
                    />
                  </div>
                  <span className="absolute top-1 left-1.5 z-10 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-extrabold text-amber-200/90 tabular-nums">
                    ช่องที่ {idx + 1}
                  </span>
                  <div className="relative z-10 mt-1 flex w-full items-center justify-center gap-1.5">
                    <img
                      src={
                        save.characterClass === 'assassin'
                          ? ASSASSIN_CLASS_LOGO_URL
                          : save.characterClass === 'mage'
                            ? MAGE_CLASS_LOGO_URL
                            : save.characterClass === 'elf'
                              ? ELF_CLASS_LOGO_URL
                              : KNIGHT_CLASS_LOGO_URL
                      }
                      alt={clsLabel}
                      referrerPolicy="no-referrer"
                      draggable={false}
                      className="h-6 w-6 shrink-0 rounded bg-stone-950/75 object-contain p-0.5"
                    />
                    <span className="truncate font-display text-xs font-black text-amber-100 sm:text-sm">
                      {save.displayName}
                    </span>
                    <span className="shrink-0 rounded border border-amber-300/50 bg-amber-950/85 px-1.5 py-0.5 text-[10px] font-black text-amber-300 tabular-nums">
                      Lv.{save.level}
                    </span>
                  </div>
                  <div className="relative z-10 flex w-full items-center justify-center gap-3 text-[10px] text-amber-200/85">
                    <span
                      className={
                        save.characterClass === 'assassin'
                          ? 'text-rose-300 font-bold'
                          : save.characterClass === 'mage'
                            ? 'text-purple-300 font-bold'
                            : save.characterClass === 'elf'
                              ? 'text-sky-300 font-bold'
                              : 'text-amber-300 font-bold'
                      }
                    >
                      {clsLabel}
                    </span>
                    <span className="truncate">{save.gold.toLocaleString()} G</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected Character Action Bar */}
          {activeSlotSave && selectedSlotId && (
            <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => onEnterWorld(selectedSlotId)}
                className="knight-btn knight-ornate-btn knight-ornate-btn-active inline-flex w-auto min-w-fit max-w-[92vw] items-center justify-center gap-2.5 whitespace-nowrap rounded-2xl px-7 py-2.5 text-sm font-black text-amber-100 disabled:opacity-60 sm:text-base"
              >
                <Shield className="h-4.5 w-4.5 shrink-0 text-amber-300" aria-hidden="true" />
                <span>
                  เข้าสู่เกมด้วย {activeSlotSave.displayName} (ช่องที่ {CHARACTER_SLOT_IDS.indexOf(selectedSlotId) + 1})
                </span>
              </button>

              {onLockCharacterName && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    const seedCheck = validateCharacterName(activeSlotSave.displayName || '', {
                      minLength: 2,
                      maxLength: 24,
                      allowGm: isGm,
                    });
                    setRenameInput(seedCheck.ok ? seedCheck.cleanName : '');
                    setRenameError(null);
                    setRenameModalSlot(selectedSlotId);
                  }}
                  className="knight-btn knight-ornate-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-extrabold text-sky-100 disabled:opacity-50"
                >
                  <Edit3 className="h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                  <span>ตั้งชื่อตัวละคร</span>
                </button>
              )}

              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDeleteSlot(selectedSlotId);
                }}
                className="knight-btn knight-ornate-btn inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-extrabold text-rose-100 disabled:opacity-50"
              >
                <Trash2 className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
                <span>ลบตัวละคร</span>
              </button>
            </div>
          )}
        </footer>
      )}

      {/* In-UI Set & Save Character Name Modal */}
      {renameModalSlot && slots[renameModalSlot] && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <form onSubmit={(e) => void handleSubmitRename(e)} className="knight-panel w-[min(92vw,390px)] rounded-2xl p-5">
            <div className="flex items-center justify-center gap-2 text-sky-300">
              <Edit3 className="h-6 w-6" aria-hidden="true" />
              <h3 className="font-display text-base font-black text-amber-100">
                ตั้งชื่อตัวละครและบันทึกข้อมูล
              </h3>
            </div>
            <p className="mt-1.5 text-center text-[11px] text-amber-100/75">
              ตั้งชื่อ 2–24 ตัวอักษร (ไม่ซ้ำกับผู้เล่นอื่นในระบบ และบันทึกบนฐานข้อมูลทันที)
            </p>
            <input
              type="text"
              required
              maxLength={24}
              value={renameInput}
              onChange={(e) => {
                setRenameInput(e.target.value);
                if (renameError) setRenameError(null);
              }}
              placeholder={isGm ? 'ชื่อ GM (เช่น GM Aether)' : 'พิมพ์ชื่อตัวละครที่ต้องการ'}
              className="mt-3 w-full rounded-lg border border-amber-400/45 bg-black/70 px-3 py-2 text-xs font-bold text-amber-50 placeholder-amber-200/40 outline-none focus:border-amber-300"
            />
            {renameError && (
              <p className="mt-2 rounded-lg border border-rose-400/50 bg-rose-950/80 px-2.5 py-1.5 text-[11px] font-bold text-rose-200">
                {renameError}
              </p>
            )}
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={renaming}
                onClick={() => {
                  setRenameError(null);
                  setRenameModalSlot(null);
                }}
                className="knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold text-amber-100"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                disabled={renaming}
                className="knight-ornate-btn knight-ornate-btn-active min-w-fit flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-extrabold text-amber-100 disabled:opacity-60"
              >
                {renaming ? 'กำลังบันทึก...' : 'ยืนยันบันทึกชื่อ'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* In-UI Delete Confirmation Modal */}
      {confirmDeleteSlot && slots[confirmDeleteSlot] && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <div className="knight-panel w-[min(92vw,380px)] rounded-2xl p-5 text-center">
            <Trash2 className="mx-auto mb-2 h-8 w-8 text-rose-400" aria-hidden="true" />
            <h3 className="font-display text-base font-black text-amber-100">
              ยืนยันการลบตัวละคร?
            </h3>
            <p className="mt-1.5 text-xs text-amber-100/80">
              ตัวละคร <strong className="text-rose-300">{slots[confirmDeleteSlot]?.displayName}</strong>{' '}
              (Lv.{slots[confirmDeleteSlot]?.level}) จะถูกลบถาวรและไม่สามารถกู้คืนได้
            </p>
            {deleteError && (
              <p className="mt-2.5 rounded-lg border border-rose-400/50 bg-rose-950/80 px-2.5 py-1.5 text-[11px] font-bold text-rose-200">
                {deleteError}
              </p>
            )}
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <button
                type="button"
                disabled={deleting}
                onClick={() => {
                  setDeleteError(null);
                  setConfirmDeleteSlot(null);
                }}
                className="knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-bold text-amber-100"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirmDelete()}
                className="knight-ornate-btn min-w-fit flex-1 whitespace-nowrap rounded-xl px-4 py-2.5 text-xs font-extrabold text-rose-100 disabled:opacity-60"
              >
                {deleting ? 'กำลังลบ...' : 'ยืนยันลบถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default CharacterSelectScreen;
