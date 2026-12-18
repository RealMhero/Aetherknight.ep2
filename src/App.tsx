import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { CharacterSelectScreen } from './components/CharacterSelectScreen';
import { GameHUD, type PortalTransitionState } from './components/GameHUD';
import { BlacksmithModal } from './components/hud/BlacksmithModal';
import { type CloudSaveStatus, HomeScreen, type PatchTelemetry } from './components/HomeScreen';
import {
  auth,
  checkFirebaseAuthDomain,
  type FirebaseAuthDomainStatus,
  formatFirebaseAuthError,
  formatFirestoreSaveError,
  registerWithEmail,
  signInWithEmail,
  signInWithGoogle,
  signOutAccount,
  testConnection,
  USE_REALTIME_DATABASE,
} from './firebase/client';
import {
  type CharacterSlotsMap,
  computePlayerSaveDigest,
  createCharacterSlot,
  deleteCharacterSlot,
  deleteGuildInFirebase,
  leaveGuildInFirebase,
  loadCharacterSlotsWithMeta,
  loadGuildFromFirebase,
  loadSingleCharacterSlot,
  loadWorldMapForPortal,
  lockCharacterSlotName,
  type MapLoadSource,
  preloadAllWorldMaps,
  preloadUiAndMediaAssets,
  publishAllWorldMapsToFirebase,
  readLocalCharacterSlots,
  releaseGuildNameInFirebase,
  reserveGuildNameInFirebase,
  saveCharacterSlot,
  saveGuildToFirebase,
  saveTradeReceipt,
  setActiveCharacterSlot,
  subscribeToRtdbConnection,
  subscribeToWorldMap,
} from './firebase/mapService';
import {
  ALL_PRELOAD_MODEL_URLS,
  type AssetFetchMeta,
  bytesToMb,
  hasPatchFirstDownloadCompleted,
  inspectPatchCacheSummary,
  markPatchFirstDownloadCompleted,
  ModelByteProgressTracker,
  preparePatchCacheForVersion,
  TOTAL_KNOWN_MODEL_BYTES,
} from './game/assetDownloader';
import { preloadBlacksmithNpcModel } from './game/blacksmithNpc';
import { preloadCharacterGlbModels } from './game/character/glbModels';
import { preloadVillageGuardModel } from './game/villageGuard';
import { preloadVillageNpcModels } from './game/villageNpcs';
import { preloadAllMonsterGlbModels } from './game/monsterGlbModels';
import { preloadPharaohWorldModels } from './game/world/pharaohModels';
import { preloadTreeGlbModel } from './game/world/treeModel';
import { type BagItemId, DEFAULT_INVENTORY } from './game/inventory';
import {
  type AtmosphereMode,
  type CameraPreset,
  type ExtractStonesResult,
  FantasyGameEngine,
  type HudSnapshot,
  type UpgradeGearResult,
} from './game/GameEngine';
import { playBgm, soundManager } from './game/soundManager';
import {
  ACTIVE_MAP_ID,
  CHARACTER_SLOT_IDS,
  type CharacterClass,
  type CharacterSlotId,
  getFallbackWorldMap,
  type PlayerSaveData,
  type PortalDef,
  VILLAGE_MAP_ID,
  type WorldMapData,
} from './game/mapData';
import {
  type GameSettings,
  getDefaultSkillHotbars,
  loadGameSettings,
  type PlayerPreferences,
  sanitizePlayerPreferences,
  saveGameSettings,
  savePlayerPreferences,
} from './game/settings';
import { RotateCw, Smartphone } from 'lucide-react';
import type { ChatChannel, ChatMessage, GuildState, RemotePlayerSummary } from './shared/multiplayer';
import type { TradeOfferDraft } from './shared/trade';
import {
  type ArmorSetTier,
  createInitialPieceCounts,
  createInitialUpgradeLevels,
  DEFAULT_ALLOCATED_STATS,
  DEFAULT_EQUIPPED_GEAR,
  type GearPieceSlot,
  type GearSlotTier,
  type StatKey,
  TRANSFORM_COOLDOWN_SECONDS,
  type UpgradeStoneType,
} from './game/progression';
import type { SkillSlot } from './game/skills';
import { isSuperGmEmail, sanitizeSafeCharacterName } from './shared/moderation';
import { preloadCustomIconSheets } from './utils/iconProcessor';

const INITIAL_HUD: HudSnapshot = {
  locomotion: 'idle',
  speedMps: 0,
  manaHits: 0,
  monstersSlain: 0,
  bossesSlain: 0,
  highestDamage: 0,
  playerHp: 100,
  playerMaxHp: 100,
  playerLevel: 1,
  playerExp: 0,
  playerExpToNext: 95,
  playerAtk: 10,
  playerDef: 4,
  allocatedStats: { ...DEFAULT_ALLOCATED_STATS },
  availableStatPoints: 0,
  effectiveStr: 0,
  effectiveAgi: 0,
  effectiveInt: 0,
  effectiveVit: 0,
  critChance: 0.12,
  critMultiplier: 1.55,
  skillDamageBonus: 0,
  lifestealPct: 0,
  levelUpFlash: false,
  zoomMultiplier: 1.0,
  boss: {
    alive: false,
    name: 'ไม่มีบอสในเขตปลอดภัย',
    level: 0,
    hp: 0,
    maxHp: 1,
    nextSpawnSec: 0,
    distanceM: 0,
  },
  lockedTarget: {
    active: false,
    name: '',
    level: 0,
    hp: 0,
    maxHp: 1,
    distanceM: 0,
    isBoss: false,
    kind: 'lv3_deer',
  },
  hasLockedTarget: false,
  autoAttackActive: false,
  damagePopups: [],
  hurtFlash: 0,
  comboStep: 0,
  weaponMode: 'sword',
  armorEquipped: true,
  equippedSet: 'lv1',
  equippedGear: { ...DEFAULT_EQUIPPED_GEAR },
  weaponUpgradeTier: 0,
  armorButterflyTier: 0,
  recentLootPopup: null,
  isAirborne: false,
  isSliding: false,
  isPlunging: false,
  isTransformed: false,
  isTransforming: false,
  transformRemainingSec: 0,
  transformCooldownSec: 0,
  transformMaxCooldownSec: TRANSFORM_COOLDOWN_SECONDS,
  transformUnlocked: false,
  transformQuestStatus: 'not_started',
  transformQuestKills: 0,
  isDead: false,
  canRespawn: false,
  coords: { x: 0, z: 12 },
  skillKit: 'normal_sword',
  skillCooldowns: [0, 0, 0, 0],
  skillMaxCooldowns: [2.5, 4.5, 6.0, 10.0],
  activeSkillActive: false,
  hpPotionCooldown: 0,
  hpPotionMaxCooldown: 5,
  hpPotionHotRemaining: 0,
  divineElixirCooldown: 0,
  divineElixirMaxCooldown: 10,
  divineElixirHotRemaining: 0,
  currentMapId: ACTIVE_MAP_ID,
  currentMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  templeFloor: null,
  nearbyPortal: null,
  nearbyBlacksmith: false,
  nearbyShopNpc: false,
  nearbySkillMaster: false,
  nearbyVillageChief: false,
  characterClass: 'knight',
  learnedSkills: ['knight_ds_1'],
  skillHotbars: getDefaultSkillHotbars(),
  skillCooldownsById: {},
  vfxQuality: 'high',
  mining: {
    nearbyOreId: null,
    nearbyOreName: null,
    active: false,
    autoMode: false,
    progress: 0,
    durationSec: 5,
    hasActiveGlove: false,
    gloveDurability: 0,
    toast: null,
  },
  inventory: {
    ...DEFAULT_INVENTORY,
    setCounts: { ...DEFAULT_INVENTORY.setCounts },
    pieceCounts: createInitialPieceCounts(1),
    gearUpgradeLevels: createInitialUpgradeLevels(),
    gearSpecialOptions: {},
  },
  claimedLevelRewards: [],
  onlineCount: 1,
  wsConnected: false,
  selfNetId: null,
  selectedPlayerTarget: null,
  onlinePlayers: [],
  party: null,
  guild: null,
  friends: [],
  pendingInvites: [],
  pvp: {
    active: false,
    matchId: null,
    opponentId: null,
    opponentName: '',
    opponentLevel: 1,
    opponentHp: 0,
    opponentMaxHp: 1,
    remainingSec: 0,
    prepRemainingSec: 0,
    startedAt: 0,
    winnerId: null,
    healLocked: false,
  },
  activeTrade: null,
  directChats: {},
  socialToast: null,
  perf: {
    fps: 60,
    frameMs: 16.7,
    renderPassMs: 2.0,
    gpuMs: null,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    programs: 0,
    shadowMapRes: 1024,
    shadowsEnabled: true,
    lightsCount: 3,
    dpr: 1,
    grass: {
      enabled: true,
      totalTufts: 0,
      visibleTufts: 0,
      nearTufts: 0,
      farTufts: 0,
      culledTufts: 0,
      visibleChunks: 0,
      totalChunks: 0,
      grassDrawCalls: 0,
      grassTriangles: 0,
      cullDistanceM: 48,
      lodDistanceM: 22,
    },
  },
};

const IDLE_PORTAL_TRANSITION: PortalTransitionState = {
  active: false,
  targetMapId: ACTIVE_MAP_ID,
  targetMapName: getFallbackWorldMap(ACTIVE_MAP_ID).name,
  targetBiome: getFallbackWorldMap(ACTIVE_MAP_ID).biome,
  progressPct: 0,
  statusLabel: '',
};

const yieldToBrowserFrame = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => resolve());
  });

export function App() {
  const canvasHostRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<FantasyGameEngine | null>(null);
  const mapWarpBusyRef = useRef(false);
  const appliedSessionKeyRef = useRef<string | null>(null);
  const appliedCloudDigestRef = useRef('');
  const cloudSaveHydratedUidRef = useRef<string | null>(null);
  const cloudLoadSettledUidRef = useRef<string | null>(null);
  const pendingFlushTimerRef = useRef<number | null>(null);
  const saveInFlightRef = useRef(false);
  const pendingFlushFollowupRef = useRef(false);
  const guildPointsSaveTimerRef = useRef<number | null>(null);
  const forceRepatchRef = useRef(false);
  const lastSavedDigestRef = useRef('');
  const lastSaveWriteMsRef = useRef(0);
  const saveRevisionRef = useRef<number>(0);
  const lastTradeIdRef = useRef<string | undefined>(undefined);
  const autoFsAttemptedRef = useRef(false);
  const lastSavedCountersRef = useRef<{
    level: number;
    bossesSlain: number;
    monstersSlain: number;
    mapId: string;
    posX: number;
    posY: number;
    posZ: number;
  }>({
    level: 1,
    bossesSlain: 0,
    monstersSlain: 0,
    mapId: ACTIVE_MAP_ID,
    posX: 0,
    posY: 0,
    posZ: 14,
  });

  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authDomainStatus, setAuthDomainStatus] = useState<FirebaseAuthDomainStatus | null>(null);
  const [saveStatus, setSaveStatus] = useState<CloudSaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [saveErrorMessage, setSaveErrorMessage] = useState<string | null>(null);
  const [publishingMap, setPublishingMap] = useState(false);
  const [publishResult, setPublishResult] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [screen, setScreen] = useState<'home' | 'charSelect' | 'playing'>('home');
  const screenRef = useRef<'home' | 'charSelect' | 'playing'>('home');
  useEffect(() => {
    screenRef.current = screen;
  }, [screen]);
  const [mapData, setMapData] = useState<WorldMapData | null>(null);
  const [mapSource, setMapSource] = useState<MapLoadSource | null>(null);
  const [preloadPct, setPreloadPct] = useState(0);
  const [preloadLabel, setPreloadLabel] = useState('กำลังเตรียมอัพเดทแพทช์เกม...');
  const [preloadLoadedMb, setPreloadLoadedMb] = useState(0);
  const [preloadTotalMb, setPreloadTotalMb] = useState(() => bytesToMb(TOTAL_KNOWN_MODEL_BYTES));
  const [patchTelemetry, setPatchTelemetry] = useState<PatchTelemetry>(() => ({
    activeFileLabel: null,
    completedFiles: 0,
    totalFiles: ALL_PRELOAD_MODEL_URLS.length,
    speedMbps: 0,
    isCachedMode: hasPatchFirstDownloadCompleted(),
    isOverwriteMode: false,
    cacheHits: 0,
    networkFiles: 0,
  }));
  const [bootError, setBootError] = useState<string | null>(null);
  const [bootRetryKey, setBootRetryKey] = useState(0);
  const [engineReady, setEngineReady] = useState(false);
  const [cloudLoadSettledUid, setCloudLoadSettledUid] = useState<string | null>(null);

  const [characterSlots, setCharacterSlots] = useState<CharacterSlotsMap>({});
  const characterSlotsRef = useRef<CharacterSlotsMap>({});
  useEffect(() => {
    characterSlotsRef.current = characterSlots;
  }, [characterSlots]);

  const [selectedSlotId, setSelectedSlotId] = useState<CharacterSlotId | null>(null);
  const selectedSlotIdRef = useRef<CharacterSlotId | null>(null);
  useEffect(() => {
    selectedSlotIdRef.current = selectedSlotId;
  }, [selectedSlotId]);

  const [charSelectBusy, setCharSelectBusy] = useState(false);
  const autoEnteredCharSelectRef = useRef(false);

  const [playerSave, setPlayerSave] = useState<PlayerSaveData | null>(null);
  const playerSaveRef = useRef<PlayerSaveData | null>(null);
  useEffect(() => {
    playerSaveRef.current = playerSave;
  }, [playerSave]);

  const [portalTransition, setPortalTransition] = useState<PortalTransitionState>(
    IDLE_PORTAL_TRANSITION,
  );

  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('standard');
  const [atmosphere, setAtmosphere] = useState<AtmosphereMode>('day');
  const armorEquippedRef = useRef(true);
  const [muted, setMuted] = useState(() => soundManager.muted);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [entryPromptOpen, setEntryPromptOpen] = useState(false);
  const [settings, setSettings] = useState<GameSettings>(() => loadGameSettings());
  const prefsRef = useRef<PlayerPreferences>({
    cameraPreset: 'standard',
    atmosphere: 'day',
    muted: soundManager.muted,
    quality: settings.quality,
    targetFps: settings.targetFps,
    hdrEnabled: settings.hdrEnabled,
    freezeScenery: settings.freezeScenery,
    showProfiler: settings.showProfiler,
    masterVolume: settings.masterVolume,
    bgmVolume: settings.bgmVolume,
    sfxVolume: settings.sfxVolume,
    sfxMuted: settings.sfxMuted,
    vocalMuted: settings.vocalMuted,
    skillHotbars: getDefaultSkillHotbars(),
  });
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [portraitBlocked, setPortraitBlocked] = useState(false);
  const [mapPreparing, setMapPreparing] = useState(false);
  const [blacksmithOpen, setBlacksmithOpen] = useState(false);
  const [shopOpenCounter, setShopOpenCounter] = useState(0);
  const [skillMasterOpenCounter, setSkillMasterOpenCounter] = useState(0);
  const [villageChiefOpenCounter, setVillageChiefOpenCounter] = useState(0);

  useEffect(() => {
    armorEquippedRef.current = hud.armorEquipped;
  }, [hud.armorEquipped]);

  // Verify Firebase connection & authorized domain status once at startup
  useEffect(() => {
    void testConnection();
    void checkFirebaseAuthDomain().then(setAuthDomainStatus);
  }, []);

  // Optional RTDB connection monitor if configured
  useEffect(() => {
    if (!USE_REALTIME_DATABASE) return;
    return subscribeToRtdbConnection((connected) => {
      if (!connected) {
        setSaveStatus((prev) => (prev === 'saved' ? 'idle' : prev));
      }
    });
  }, []);

  // Persist UI/camera/audio/graphics preferences locally and keep prefsRef fresh
  useEffect(() => {
    const nextPrefs: PlayerPreferences = {
      cameraPreset,
      atmosphere,
      muted,
      quality: settings.quality,
      targetFps: settings.targetFps,
      hdrEnabled: settings.hdrEnabled,
      freezeScenery: settings.freezeScenery,
      showProfiler: settings.showProfiler,
      masterVolume: settings.masterVolume,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      sfxMuted: settings.sfxMuted,
      vocalMuted: settings.vocalMuted,
      skillHotbars: prefsRef.current.skillHotbars ?? getDefaultSkillHotbars(),
    };
    prefsRef.current = nextPrefs;
    if (user?.uid) {
      savePlayerPreferences(user.uid, nextPrefs);
    }
  }, [cameraPreset, atmosphere, muted, settings, user?.uid]);

  // Play gentle Tree Village BGM while on the home/title or character select screen
  useEffect(() => {
    if (screen === 'home' || screen === 'charSelect') {
      playBgm('bgm_tree_village', 0.4);
    }
  }, [screen]);

  // Preload & process custom sprite icon sheets early
  useEffect(() => {
    preloadCustomIconSheets();
  }, []);

  // Firebase Auth listener & 4-Slot Cloud Character hydration
  useEffect(() => {
    let activeUid: string | null = null;
    let loadFailSafeTimer: number | null = null;

    const clearFailSafeTimer = () => {
      if (loadFailSafeTimer !== null) {
        window.clearTimeout(loadFailSafeTimer);
        loadFailSafeTimer = null;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      clearFailSafeTimer();
      setUser(nextUser);
      setAuthLoading(false);
      setAuthError(null);

      if (!nextUser) {
        activeUid = null;
        autoEnteredCharSelectRef.current = false;
        appliedSessionKeyRef.current = null;
        appliedCloudDigestRef.current = '';
        cloudSaveHydratedUidRef.current = null;
        cloudLoadSettledUidRef.current = null;
        setCloudLoadSettledUid(null);
        if (pendingFlushTimerRef.current !== null) {
          window.clearTimeout(pendingFlushTimerRef.current);
          pendingFlushTimerRef.current = null;
        }
        lastSavedDigestRef.current = '';
        lastSaveWriteMsRef.current = 0;
        saveRevisionRef.current = 0;
        lastTradeIdRef.current = undefined;
        lastSavedCountersRef.current = {
          level: 1,
          bossesSlain: 0,
          monstersSlain: 0,
          mapId: ACTIVE_MAP_ID,
          posX: 0,
          posY: 0,
          posZ: 14,
        };
        mapWarpBusyRef.current = false;
        setMapPreparing(false);
        setCharSelectBusy(false);
        setBlacksmithOpen(false);
        setChatMessages([]);
        setHud(INITIAL_HUD);
        characterSlotsRef.current = {};
        setCharacterSlots({});
        selectedSlotIdRef.current = null;
        setSelectedSlotId(null);
        playerSaveRef.current = null;
        setPlayerSave(null);
        setSaveStatus('idle');
        setSaveErrorMessage(null);
        setScreen('home');
        engineRef.current?.disconnectAndResetSession();
        return;
      }

      activeUid = nextUser.uid;
      autoEnteredCharSelectRef.current = false;
      cloudSaveHydratedUidRef.current = null;
      cloudLoadSettledUidRef.current = null;
      setCloudLoadSettledUid(null);
      appliedSessionKeyRef.current = null;
      appliedCloudDigestRef.current = '';
      if (pendingFlushTimerRef.current !== null) {
        window.clearTimeout(pendingFlushTimerRef.current);
        pendingFlushTimerRef.current = null;
      }
      lastSavedDigestRef.current = '';
      lastSaveWriteMsRef.current = 0;
      saveRevisionRef.current = 0;
      lastTradeIdRef.current = undefined;
      characterSlotsRef.current = {};
      setCharacterSlots({});
      selectedSlotIdRef.current = null;
      setSelectedSlotId(null);
      playerSaveRef.current = null;
      setPlayerSave(null);
      setSaveStatus('saving');
      setSaveErrorMessage(null);

      void loadCharacterSlotsWithMeta(nextUser)
        .then((res) => {
          clearFailSafeTimer();
          if (activeUid !== nextUser.uid) return;
          if (screenRef.current === 'playing') return;
          const nextSlots: CharacterSlotsMap = res.fromServer
            ? res.slots
            : Object.keys(res.slots).length > 0
              ? res.slots
              : characterSlotsRef.current;
          const currentSel = selectedSlotIdRef.current;
          const nextSel =
            (currentSel && nextSlots[currentSel] ? currentSel : null) ??
            (res.activeSlotId && nextSlots[res.activeSlotId] ? res.activeSlotId : null) ??
            CHARACTER_SLOT_IDS.find((id) => Boolean(nextSlots[id])) ??
            null;
          cloudSaveHydratedUidRef.current = nextUser.uid;
          cloudLoadSettledUidRef.current = nextUser.uid;
          setCloudLoadSettledUid(nextUser.uid);
          characterSlotsRef.current = nextSlots;
          setCharacterSlots(nextSlots);
          selectedSlotIdRef.current = nextSel;
          setSelectedSlotId(nextSel);
          const nextSave = nextSel ? nextSlots[nextSel] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
          setSaveStatus('saved');
          setLastSavedAt(Date.now());
          setSaveErrorMessage(null);
        })
        .catch((err) => {
          clearFailSafeTimer();
          if (activeUid !== nextUser.uid) return;
          const localFallback = readLocalCharacterSlots(nextUser.uid, isSuperGmEmail(nextUser.email));
          const firstSlot = CHARACTER_SLOT_IDS.find((id) => Boolean(localFallback[id])) ?? null;
          cloudSaveHydratedUidRef.current = nextUser.uid;
          cloudLoadSettledUidRef.current = nextUser.uid;
          setCloudLoadSettledUid(nextUser.uid);
          characterSlotsRef.current = localFallback;
          setCharacterSlots(localFallback);
          selectedSlotIdRef.current = firstSlot;
          setSelectedSlotId(firstSlot);
          const nextSave = firstSlot ? localFallback[firstSlot] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
          setSaveStatus('error');
          setSaveErrorMessage(formatFirestoreSaveError(err, 'โหลดจากหน่วยความจำเครื่อง (ออฟไลน์/สิทธิ์จำกัด)'));
        });

      // Fail-safe backup timer if Firestore cold connection stalls beyond 9s
      loadFailSafeTimer = window.setTimeout(() => {
        if (activeUid === nextUser.uid && cloudLoadSettledUidRef.current !== nextUser.uid) {
          const localFallback = readLocalCharacterSlots(nextUser.uid, isSuperGmEmail(nextUser.email));
          const firstSlot = CHARACTER_SLOT_IDS.find((id) => Boolean(localFallback[id])) ?? null;
          cloudSaveHydratedUidRef.current = nextUser.uid;
          cloudLoadSettledUidRef.current = nextUser.uid;
          setCloudLoadSettledUid(nextUser.uid);
          characterSlotsRef.current = localFallback;
          setCharacterSlots(localFallback);
          selectedSlotIdRef.current = firstSlot;
          setSelectedSlotId(firstSlot);
          const nextSave = firstSlot ? localFallback[firstSlot] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
          setSaveStatus('idle');
          setSaveErrorMessage(null);
        }
      }, 9000);
    });

    return () => {
      clearFailSafeTimer();
      unsubAuth();
    };
  }, []);

  const cancelPendingFlush = useCallback(() => {
    pendingFlushFollowupRef.current = false;
    if (pendingFlushTimerRef.current !== null) {
      window.clearTimeout(pendingFlushTimerRef.current);
      pendingFlushTimerRef.current = null;
    }
    if (guildPointsSaveTimerRef.current !== null) {
      window.clearTimeout(guildPointsSaveTimerRef.current);
      guildPointsSaveTimerRef.current = null;
    }
  }, []);

  const flushPlayerProgress = useCallback(
    async (force = false): Promise<boolean> => {
      const activeUser = auth.currentUser;
      const engine = engineRef.current;
      if (!activeUser || !engine || mapWarpBusyRef.current) return false;
      if (!force && screenRef.current !== 'playing') return false;
      if (cloudSaveHydratedUidRef.current !== activeUser.uid) return false;

      // Strict per-slot ownership check: engine, selected slot, and applied session key must all agree 100%
      const engineUid = engine.getActiveUserId();
      const engineSlotId = engine.getActiveSlotId();
      const expectedSessionKey = engineSlotId ? `${activeUser.uid}:${engineSlotId}` : null;
      if (
        !engineSlotId ||
        !expectedSessionKey ||
        engineUid !== activeUser.uid ||
        selectedSlotIdRef.current !== engineSlotId ||
        appliedSessionKeyRef.current !== expectedSessionKey
      ) {
        return false;
      }

      const activeSlotId: CharacterSlotId = engineSlotId;
      const saved = characterSlotsRef.current[activeSlotId] ?? playerSaveRef.current;
      if (saved && saved.slotId && saved.slotId !== activeSlotId) {
        return false;
      }

      const fallbackName =
        saved?.characterNameLocked &&
        typeof saved.displayName === 'string' &&
        saved.displayName.length >= 1 &&
        saved.displayName.length <= 48
          ? saved.displayName
          : sanitizeSafeCharacterName(
              saved?.displayName || activeUser.displayName,
              'อัศวินแห่งเอเธอร์',
              48,
              { allowGm: isSuperGmEmail(activeUser.email) },
            );
      const rawSnap = engine.getPlayerSaveSnapshot(
        activeUser.uid,
        fallbackName,
        prefsRef.current,
      );
      if (rawSnap.slotId !== activeSlotId) {
        return false;
      }
      if (saved && saved.characterClass && rawSnap.characterClass !== saved.characterClass) {
        console.error('[flushPlayerProgress] Blocked cross-class snapshot write:', {
          activeSlotId,
          expectedClass: saved.characterClass,
          snapshotClass: rawSnap.characterClass,
        });
        return false;
      }

      const nextRevision = Math.min(
        1_000_000_000,
        Math.max(saved?.saveRevision ?? 0, saveRevisionRef.current) + 1,
      );
      const snap: PlayerSaveData = {
        ...rawSnap,
        userId: activeUser.uid,
        slotId: activeSlotId,
        saveRevision: nextRevision,
        ...(lastTradeIdRef.current ? { lastTradeId: lastTradeIdRef.current } : {}),
      };

      const digest = computePlayerSaveDigest(snap);
      if (!force && digest === lastSavedDigestRef.current) {
        if (pendingFlushTimerRef.current !== null) {
          window.clearTimeout(pendingFlushTimerRef.current);
          pendingFlushTimerRef.current = null;
        }
        return true;
      }

      const now = Date.now();
      const prev = lastSavedCountersRef.current;
      const movedDist = Math.hypot(
        snap.lastPosX - prev.posX,
        (snap.lastPosY ?? 0) - prev.posY,
        snap.lastPosZ - prev.posZ,
      );
      const majorMilestone =
        force ||
        snap.level > prev.level ||
        snap.bossesSlain > prev.bossesSlain ||
        snap.lastMapId !== prev.mapId ||
        snap.playerHp <= 0;

      const minIntervalMs = movedDist >= 4 ? 3000 : 6000;
      const elapsedMs = now - lastSaveWriteMsRef.current;

      if (!majorMilestone && elapsedMs < minIntervalMs) {
        if (pendingFlushTimerRef.current === null && typeof window !== 'undefined') {
          const scheduledSessionKey = expectedSessionKey;
          const delayMs = Math.max(1500, minIntervalMs - elapsedMs);
          pendingFlushTimerRef.current = window.setTimeout(() => {
            pendingFlushTimerRef.current = null;
            if (
              screenRef.current === 'playing' &&
              appliedSessionKeyRef.current === scheduledSessionKey
            ) {
              void flushPlayerProgress(false);
            }
          }, delayMs);
        }
        return false;
      }

      if (saveInFlightRef.current) {
        pendingFlushFollowupRef.current = true;
        return false;
      }

      if (pendingFlushTimerRef.current !== null) {
        window.clearTimeout(pendingFlushTimerRef.current);
        pendingFlushTimerRef.current = null;
      }

      saveInFlightRef.current = true;
      lastSaveWriteMsRef.current = now;
      if (appliedSessionKeyRef.current === expectedSessionKey) {
        saveRevisionRef.current = nextRevision;
        playerSaveRef.current = snap;
        setPlayerSave(snap);
        const updatedMap = { ...characterSlotsRef.current, [activeSlotId]: snap };
        characterSlotsRef.current = updatedMap;
        setCharacterSlots(updatedMap);
      }

      setSaveStatus('saving');
      try {
        const syncedRevision = await saveCharacterSlot(activeUser, activeSlotId, snap);
        if (appliedSessionKeyRef.current === expectedSessionKey) {
          if (typeof syncedRevision === 'number' && syncedRevision > saveRevisionRef.current) {
            saveRevisionRef.current = syncedRevision;
            const syncedSnap = { ...snap, saveRevision: syncedRevision };
            playerSaveRef.current = syncedSnap;
            setPlayerSave(syncedSnap);
            const syncedMap = { ...characterSlotsRef.current, [activeSlotId]: syncedSnap };
            characterSlotsRef.current = syncedMap;
            setCharacterSlots(syncedMap);
          }
          lastSavedDigestRef.current = digest;
          lastSavedCountersRef.current = {
            level: snap.level,
            bossesSlain: snap.bossesSlain,
            monstersSlain: snap.monstersSlain,
            mapId: snap.lastMapId,
            posX: snap.lastPosX,
            posY: snap.lastPosY ?? 0,
            posZ: snap.lastPosZ,
          };
        }
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
        return true;
      } catch (err) {
        if (appliedSessionKeyRef.current === expectedSessionKey) {
          lastSavedDigestRef.current = '';
        }
        setSaveStatus('error');
        setSaveErrorMessage(formatFirestoreSaveError(err, 'ซิงค์เซฟขึ้น Firebase ไม่สำเร็จ'));
        return false;
      } finally {
        saveInFlightRef.current = false;
        if (pendingFlushFollowupRef.current) {
          pendingFlushFollowupRef.current = false;
          if (
            typeof window !== 'undefined' &&
            screenRef.current === 'playing' &&
            appliedSessionKeyRef.current === expectedSessionKey &&
            pendingFlushTimerRef.current === null
          ) {
            const scheduledSessionKey = expectedSessionKey;
            pendingFlushTimerRef.current = window.setTimeout(() => {
              pendingFlushTimerRef.current = null;
              if (
                screenRef.current === 'playing' &&
                appliedSessionKeyRef.current === scheduledSessionKey
              ) {
                void flushPlayerProgress(false);
              }
            }, 600);
          }
        }
      }
    },
    [],
  );

  const handleSignInGoogle = useCallback(async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleSignInEmail = useCallback(async (email: string, password: string) => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithEmail(email, password);
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const handleRegisterEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      setAuthBusy(true);
      setAuthError(null);
      try {
        await registerWithEmail(email, password, displayName);
      } catch (err) {
        setAuthError(formatFirebaseAuthError(err));
      } finally {
        setAuthBusy(false);
      }
    },
    [],
  );

  const handleSignOut = useCallback(async () => {
    setAuthBusy(true);
    try {
      if (screenRef.current === 'playing') {
        await flushPlayerProgress(true);
      }
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      await signOutAccount();
    } catch (err) {
      setAuthError(formatFirebaseAuthError(err));
    } finally {
      setAuthBusy(false);
    }
  }, [cancelPendingFlush, flushPlayerProgress]);

  const handleSwitchAccount = useCallback(() => {
    setBlacksmithOpen(false);
    void handleSignOut();
  }, [handleSignOut]);

  const handleSyncSaveNow = useCallback(async () => {
    if (screenRef.current === 'playing' && engineRef.current) {
      await flushPlayerProgress(true);
      return;
    }
    if (user) {
      cancelPendingFlush();
      setSaveStatus('saving');
      setSaveErrorMessage(null);
      try {
        if (!user.emailVerified) {
          await user.reload().catch(() => undefined);
          await user.getIdToken(true).catch(() => undefined);
        }
        const refreshedUser = auth.currentUser ?? user;
        const res = await loadCharacterSlotsWithMeta(refreshedUser);
        if (auth.currentUser?.uid !== user.uid) return;
        const slotsMap = res.slots;
        const currentSel = selectedSlotIdRef.current;
        const nextSel =
          (currentSel && slotsMap[currentSel] ? currentSel : null) ??
          (res.activeSlotId && slotsMap[res.activeSlotId] ? res.activeSlotId : null) ??
          CHARACTER_SLOT_IDS.find((id) => Boolean(slotsMap[id])) ??
          null;
        setUser(refreshedUser);
        cloudSaveHydratedUidRef.current = user.uid;
        cloudLoadSettledUidRef.current = user.uid;
        appliedCloudDigestRef.current = '';
        appliedSessionKeyRef.current = null;
        setCloudLoadSettledUid(user.uid);
        characterSlotsRef.current = slotsMap;
        setCharacterSlots(slotsMap);
        selectedSlotIdRef.current = nextSel;
        setSelectedSlotId(nextSel);
        const nextSave = nextSel ? slotsMap[nextSel] ?? null : null;
        playerSaveRef.current = nextSave;
        setPlayerSave(nextSave);
        setSaveStatus('saved');
        setLastSavedAt(Date.now());
        setSaveErrorMessage(null);
      } catch (err) {
        setSaveStatus('error');
        setSaveErrorMessage(formatFirestoreSaveError(err, 'ไม่สามารถโหลดสล็อตตัวละครจาก Firebase ได้'));
      }
    }
  }, [cancelPendingFlush, flushPlayerProgress, user]);

  const handlePublishMap = useCallback(async () => {
    setPublishingMap(true);
    setPublishResult(null);
    try {
      const published = await publishAllWorldMapsToFirebase();
      setPublishResult(`อัปโหลดครบ ${published.length} แมพแล้ว`);
    } catch (err) {
      setPublishResult(formatFirestoreSaveError(err, 'อัปโหลดแมพไม่สำเร็จ'));
    } finally {
      setPublishingMap(false);
    }
  }, []);

  const handleRetryBoot = useCallback(() => {
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังเริ่มต้นโหลดแพทช์ใหม่อีกครั้ง...');
    setBootRetryKey((k) => k + 1);
    if (user && cloudSaveHydratedUidRef.current !== user.uid) {
      void handleSyncSaveNow();
    }
  }, [user, handleSyncSaveNow]);

  const handleForceRepatch = useCallback(() => {
    forceRepatchRef.current = true;
    cancelPendingFlush();
    appliedSessionKeyRef.current = null;
    setBootError(null);
    setEngineReady(false);
    setPreloadPct(2);
    setPreloadLoadedMb(0);
    setPreloadLabel('กำลังล้างแคชเก่าและอัพเดทแพทช์ทับไฟล์เดิม 100%...');
    setBootRetryKey((k) => k + 1);
  }, [cancelPendingFlush]);

  // First-Launch Patch Download & 3D World Boot BEFORE Login Screen
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      try {
        setBootError(null);
        setEngineReady(false);
        setPreloadPct(2);
        setPreloadLabel('กำลังตรวจสอบเวอร์ชันแพทช์และแคชไฟล์เกม...');

        const forceRepatch = forceRepatchRef.current;
        forceRepatchRef.current = false;
        const { isOverwriteUpdate: isOverwrite } = await preparePatchCacheForVersion(forceRepatch);
        if (cancelled) return;

        const saveSnapshot = playerSaveRef.current;
        const startMapId =
          saveSnapshot && saveSnapshot.playerHp <= 0
            ? VILLAGE_MAP_ID
            : saveSnapshot?.lastMapId || ACTIVE_MAP_ID;

        const cacheSummary = await inspectPatchCacheSummary();
        if (cancelled) return;

        const tracker = new ModelByteProgressTracker(ALL_PRELOAD_MODEL_URLS);
        let highestPct = 2;
        let activeStageLabel = isOverwrite
          ? 'พบแพทช์ใหม่ · กำลังดาวน์โหลดทับไฟล์เดิม 100%...'
          : cacheSummary.allCached
            ? 'ตรวจพบแคชแพทช์ล่าสุดในเครื่อง กำลังโหลดจากแคช...'
            : 'กำลังดาวน์โหลดไฟล์แพทช์และโมเดล 3D เข้าเครื่อง...';
        let lastUiFlushAt = 0;

        const flushProgress = (force = false) => {
          if (cancelled) return;
          const now = performance.now();
          if (!force && now - lastUiFlushAt < 50) return;
          lastUiFlushAt = now;
          const snap = tracker.getSnapshot();
          highestPct = Math.max(highestPct, Math.min(84, Math.round(3 + snap.fraction * 81)));
          const cachedMode =
            !isOverwrite && snap.networkFiles === 0 && (cacheSummary.allCached || snap.cacheHits > 0);
          setPreloadLoadedMb(snap.loadedMb);
          setPreloadTotalMb(snap.totalMb);
          setPreloadPct(highestPct);
          setPreloadLabel(activeStageLabel);
          setPatchTelemetry({
            activeFileLabel: snap.activeFileLabel,
            completedFiles: snap.completedFiles,
            totalFiles: snap.totalFiles,
            speedMbps: snap.speedMbps,
            isCachedMode: cachedMode,
            isOverwriteMode: isOverwrite,
            cacheHits: snap.cacheHits,
            networkFiles: snap.networkFiles,
          });
        };

        const onModelBytes = (
          url: string,
          loaded: number,
          total: number,
          meta?: AssetFetchMeta,
        ) => {
          tracker.update(url, loaded, total, meta);
          flushProgress(false);
        };

        flushProgress(true);

        const [preloaded] = await Promise.all([
          preloadAllWorldMaps(startMapId, (done, total, mapName) => {
            if (!cancelled) {
              activeStageLabel = `โหลดข้อมูลแมพ "${mapName}" (${done}/${total})...`;
              flushProgress(true);
            }
          }),
          preloadUiAndMediaAssets((_pct, label) => {
            if (!cancelled && tracker.getSnapshot().activeFileLabel === null) {
              activeStageLabel = label;
              flushProgress(false);
            }
          }, isOverwrite).catch((err) => {
            console.warn('Preload UI and media assets warning:', err);
          }),
          preloadCharacterGlbModels((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload character GLB models warning:', err);
          }),
          preloadBlacksmithNpcModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload blacksmith NPC model warning:', err);
          }),
          preloadVillageGuardModel((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload village guard model warning:', err);
          }),
          preloadVillageNpcModels((_frac, label) => {
            if (!cancelled) {
              activeStageLabel = label;
              flushProgress(true);
            }
          }, onModelBytes).catch((err) => {
            console.warn('Preload village NPC models warning:', err);
          }),
          preloadTreeGlbModel((loaded, total, meta) =>
            onModelBytes('/models/tonmai1-v1.glb', loaded, total, meta),
          ).catch((err) => {
            console.warn('Preload tree GLB model warning:', err);
          }),
          preloadPharaohWorldModels(onModelBytes).catch((err) => {
            console.warn('Preload pharaoh world models warning:', err);
          }),
          preloadAllMonsterGlbModels(
            onModelBytes,
            (done, total, file) => {
              if (!cancelled) {
                activeStageLabel = `โหลดโมเดลมอนสเตอร์และบอส (${done}/${total}) · ${file}`;
                flushProgress(true);
              }
            },
            yieldToBrowserFrame,
          ).catch((err) => {
            console.warn('Preload monster GLB models warning:', err);
          }),
        ]);

        if (cancelled) return;
        markPatchFirstDownloadCompleted();
        setMapData(preloaded.mapData);
        setMapSource(preloaded.source);
        const fullSnap = tracker.getSnapshot();
        setPreloadLoadedMb(fullSnap.loadedMb);
        setPreloadTotalMb(fullSnap.totalMb);
        highestPct = Math.max(highestPct, 85);
        setPreloadPct(highestPct);
        setPreloadLabel(`กำลังประกอบโลก 3D "${preloaded.mapData.name}"...`);
        setPatchTelemetry({
          activeFileLabel: null,
          completedFiles: fullSnap.completedFiles,
          totalFiles: fullSnap.totalFiles,
          speedMbps: 0,
          isCachedMode:
            !isOverwrite &&
            fullSnap.networkFiles === 0 &&
            (cacheSummary.allCached || fullSnap.cacheHits > 0),
          isOverwriteMode: isOverwrite,
          cacheHits: fullSnap.cacheHits,
          networkFiles: fullSnap.networkFiles,
        });

        const host = canvasHostRef.current;
        if (!host) return;

        const engine = await FantasyGameEngine.createAsync(host, setHud, {
          mapData: preloaded.mapData,
          initialPaused: true,
          yieldFrame: yieldToBrowserFrame,
          onProgress: (rawEnginePct, label) => {
            if (!cancelled) {
              const t = Math.min(1, Math.max(0, (rawEnginePct - 46) / 48));
              highestPct = Math.max(highestPct, Math.min(99, Math.round(85 + t * 14)));
              setPreloadPct(highestPct);
              setPreloadLabel(label);
            }
          },
          isCancelled: () => cancelled,
        });

        if (cancelled) {
          engine.dispose();
          return;
        }

        engine.applySettings(settings);
        engine.setOnChatUpdate(setChatMessages);
        engineRef.current = engine;
        setPreloadPct(100);
        setPreloadLabel('อัพเดทแพทช์เสร็จสมบูรณ์ 100% · พร้อมเข้าสู่ระบบและเล่นเกม');
        setEngineReady(true);
      } catch (err) {
        console.error('Engine bootstrap error:', err);
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'ไม่สามารถโหลดแพทช์เกมได้');
          setPreloadLabel('โหลดแพทช์ไม่สำเร็จ กรุณากดลองใหม่อีกครั้ง');
        }
      }
    };

    void boot();

    return () => {
      cancelled = true;
      engineRef.current?.dispose();
      engineRef.current = null;
    };
  }, [bootRetryKey]);

  // Sync engine & SoundManager settings when user updates preferences
  useEffect(() => {
    saveGameSettings(settings);
    soundManager.applyMixSettings({
      masterVolume: settings.masterVolume,
      bgmVolume: settings.bgmVolume,
      sfxVolume: settings.sfxVolume,
      sfxMuted: false,
      vocalMuted: false,
    });
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Real-Time Subscription to Active World Map
  const activeMapId = mapData?.mapId ?? ACTIVE_MAP_ID;
  useEffect(() => {
    const unsubMap = subscribeToWorldMap(activeMapId, (remoteMap, source) => {
      setMapData(remoteMap);
      setMapSource(source);
    });
    return () => {
      unsubMap();
    };
  }, [activeMapId]);

  // Character slot saves & target maps are hydrated cleanly on demand in handleEnterWorldFromSlot

  // Real-time autosave when gameplay stats, equipment, or position change + save on tab hide/leave
  useEffect(() => {
    if (screen !== 'playing') return;
    void flushPlayerProgress(false);
  }, [
    screen,
    hud.playerLevel,
    hud.playerExp,
    hud.playerHp,
    hud.monstersSlain,
    hud.bossesSlain,
    hud.manaHits,
    hud.highestDamage,
    hud.currentMapId,
    hud.templeFloor?.floor,
    hud.coords.x,
    hud.coords.z,
    hud.inventory.gold,
    hud.inventory.hpPotions,
    hud.inventory.expPotions,
    hud.inventory.divineElixirs,
    hud.inventory.warpScrolls,
    hud.inventory.transformScrolls,
    hud.transformRemainingSec,
    playerSave?.displayName,
    playerSave?.characterNameLocked,
    hud.inventory.manaShards,
    hud.inventory.ancientKeys,
    hud.inventory.magicScrolls,
    hud.inventory.beastTrophies,
    hud.inventory.bossCores,
    hud.inventory.crystalSeals,
    hud.inventory.upgradeStonesNormal,
    hud.inventory.upgradeStonesHigh,
    hud.inventory.upgradeStonesSuper,
    hud.inventory.miningGloves,
    hud.inventory.miningGloveDurability,
    hud.inventory.setCounts,
    hud.inventory.pieceCounts,
    hud.inventory.gearUpgradeLevels,
    hud.inventory.gearSpecialOptions,
    hud.allocatedStats,
    hud.equippedSet,
    hud.equippedGear,
    hud.armorEquipped,
    hud.weaponMode,
    hud.isTransformed,
    hud.characterClass,
    hud.learnedSkills,
    hud.skillHotbars,
    cameraPreset,
    atmosphere,
    muted,
    settings,
    flushPlayerProgress,
  ]);

  useEffect(() => {
    if (screen !== 'playing') return;
    const id = window.setInterval(() => {
      void flushPlayerProgress(false);
    }, 10000);
    return () => window.clearInterval(id);
  }, [screen, flushPlayerProgress]);

  useEffect(() => {
    const handleBeforeLeave = () => {
      if (screenRef.current === 'playing') {
        engineRef.current?.leavePartyBeforeExit();
        void flushPlayerProgress(true);
      }
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden' && screenRef.current === 'playing') {
        void flushPlayerProgress(true);
      }
    };
    window.addEventListener('pagehide', handleBeforeLeave);
    window.addEventListener('beforeunload', handleBeforeLeave);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.removeEventListener('pagehide', handleBeforeLeave);
      window.removeEventListener('beforeunload', handleBeforeLeave);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [flushPlayerProgress]);

  // Handle Portal Warp with Map Scene Loading Overlay & Steady Bottom Progress Bar
  const handlePortalWarp = useCallback(
    async (portal: PortalDef) => {
      const engine = engineRef.current;
      if (!engine || mapWarpBusyRef.current) return;
      mapWarpBusyRef.current = true;

      const targetMeta = getFallbackWorldMap(portal.targetMapId);
      setPortalTransition({
        active: true,
        targetMapId: portal.targetMapId,
        targetMapName: portal.label || targetMeta.name,
        targetBiome: targetMeta.biome,
        progressPct: 8,
        statusLabel: `กำลังเตรียมเปิดประตูวาปสู่ "${portal.label || targetMeta.name}"...`,
      });

      try {
        const res = await loadWorldMapForPortal(portal.targetMapId, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          { x: portal.spawnX, z: portal.spawnZ, yaw: portal.spawnYaw },
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Portal transition failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    },
    [flushPlayerProgress],
  );

  // On Death Respawn -> Always Return to Starter Safe Village (หมู่บ้านสเตมิน่า)
  const handleRespawn = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.respawnPlayer();
      void flushPlayerProgress(true);
      return;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 12,
      statusLabel: `กำลังนำอัศวินกลับไปฟื้นคืนพลังที่ "${villageMeta.name}"...`,
    });

    try {
      const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
        setPortalTransition((prev) => ({
          ...prev,
          progressPct: pct,
          statusLabel,
        }));
      });
      setMapData(res.mapData);
      setMapSource(res.source);

      await engine.transitionToMap(
        res.mapData,
        res.mapData.playerSpawn,
        yieldToBrowserFrame,
        (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            targetMapId: res.mapData.mapId,
            targetMapName: res.mapData.name,
            targetBiome: res.mapData.biome,
            progressPct: pct,
            statusLabel,
          }));
        },
      );
      engine.completeVillageRespawn();
      void flushPlayerProgress(true);
    } catch (err) {
      console.error('Village respawn warp failed:', err);
      engine.respawnPlayer();
    } finally {
      setTimeout(() => {
        setPortalTransition(IDLE_PORTAL_TRANSITION);
        mapWarpBusyRef.current = false;
      }, 280);
    }
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnPortalEnter((portal) => {
      void handlePortalWarp(portal);
    });
  }, [handlePortalWarp, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnRespawnRequested(() => {
      void handleRespawn();
    });
    return () => {
      engineRef.current?.setOnRespawnRequested(undefined);
    };
  }, [handleRespawn, engineReady]);

  const handleOpenBlacksmith = useCallback(() => {
    engineRef.current?.setPaused(true);
    setBlacksmithOpen(true);
  }, []);

  const handleCloseBlacksmith = useCallback(() => {
    setBlacksmithOpen(false);
    engineRef.current?.setPaused(false);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnBlacksmithInteract(() => {
      handleOpenBlacksmith();
    });
    return () => {
      engineRef.current?.setOnBlacksmithInteract(undefined);
    };
  }, [handleOpenBlacksmith, engineReady]);

  const handleOpenShop = useCallback(() => {
    setBlacksmithOpen(false);
    setShopOpenCounter((n) => n + 1);
  }, []);

  useEffect(() => {
    engineRef.current?.setOnShopInteract(() => {
      handleOpenShop();
    });
    return () => {
      engineRef.current?.setOnShopInteract(undefined);
    };
  }, [handleOpenShop, engineReady]);

  useEffect(() => {
    engineRef.current?.setOnSkillMasterInteract(() => {
      setBlacksmithOpen(false);
      setSkillMasterOpenCounter((n) => n + 1);
    });
    return () => {
      engineRef.current?.setOnSkillMasterInteract(undefined);
    };
  }, [engineReady]);

  useEffect(() => {
    engineRef.current?.setOnVillageChiefInteract(() => {
      setBlacksmithOpen(false);
      setVillageChiefOpenCounter((n) => n + 1);
    });
    return () => {
      engineRef.current?.setOnVillageChiefInteract(undefined);
    };
  }, [engineReady]);

  const handleWarpToVillage = useCallback((): boolean => {
    const engine = engineRef.current;
    if (!engine || mapWarpBusyRef.current) return false;

    if (engine.getCurrentMapId() === VILLAGE_MAP_ID) {
      engine.resetCharacterPosition();
      void flushPlayerProgress(true);
      return true;
    }

    mapWarpBusyRef.current = true;
    const villageMeta = getFallbackWorldMap(VILLAGE_MAP_ID);
    setPortalTransition({
      active: true,
      targetMapId: VILLAGE_MAP_ID,
      targetMapName: villageMeta.name,
      targetBiome: villageMeta.biome,
      progressPct: 14,
      statusLabel: `กำลังใช้ใบวาร์ปกลับสู่ "${villageMeta.name}"...`,
    });

    void (async () => {
      try {
        const res = await loadWorldMapForPortal(VILLAGE_MAP_ID, (pct, statusLabel) => {
          setPortalTransition((prev) => ({
            ...prev,
            progressPct: pct,
            statusLabel,
          }));
        });
        setMapData(res.mapData);
        setMapSource(res.source);

        await engine.transitionToMap(
          res.mapData,
          res.mapData.playerSpawn,
          yieldToBrowserFrame,
          (pct, statusLabel) => {
            setPortalTransition((prev) => ({
              ...prev,
              targetMapId: res.mapData.mapId,
              targetMapName: res.mapData.name,
              targetBiome: res.mapData.biome,
              progressPct: pct,
              statusLabel,
            }));
          },
        );
        void flushPlayerProgress(true);
      } catch (err) {
        console.error('Warp scroll failed:', err);
        engine.setPortalTransitionBusy(false);
      } finally {
        setTimeout(() => {
          setPortalTransition(IDLE_PORTAL_TRANSITION);
          mapWarpBusyRef.current = false;
        }, 280);
      }
    })();

    return true;
  }, [flushPlayerProgress]);

  useEffect(() => {
    engineRef.current?.setOnWarpToVillage(handleWarpToVillage);
    return () => {
      engineRef.current?.setOnWarpToVillage(undefined);
    };
  }, [handleWarpToVillage, engineReady]);

  // Fullscreen status sync
  useEffect(() => {
    const syncFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', syncFs);
    return () => document.removeEventListener('fullscreenchange', syncFs);
  }, []);

  const requestLandscapeFullscreenAuto = useCallback(async () => {
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe/browser policies
    }
    try {
      const orientation = window.screen?.orientation as unknown as {
        lock?: (mode: string) => Promise<void>;
      } | undefined;
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Orientation lock requires fullscreen + mobile browser support
    }
  }, []);

  const enterLandscapeFullscreen = useCallback(async () => {
    await requestLandscapeFullscreenAuto();
    setEntryPromptOpen(false);
  }, [requestLandscapeFullscreenAuto]);

  // Enforce fullscreen landscape mode once logged in (on charSelect & gameplay)
  useEffect(() => {
    const checkOrientation = () => {
      const loggedIn = Boolean(user) || screen !== 'home';
      const isPortrait = window.innerHeight > window.innerWidth + 24;
      setPortraitBlocked(loggedIn && isPortrait);
    };
    checkOrientation();
    window.addEventListener('resize', checkOrientation, { passive: true });
    window.addEventListener('orientationchange', checkOrientation, { passive: true });
    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, [user, screen]);

  // Trigger fullscreen + landscape lock automatically when login succeeds
  useEffect(() => {
    if (!user) return;
    void requestLandscapeFullscreenAuto();
  }, [user, requestLandscapeFullscreenAuto]);

  // Auto-transition to Landscape + Character Select after patch 100% & login succeed
  useEffect(() => {
    if (
      screen !== 'home' ||
      !engineReady ||
      !user ||
      cloudLoadSettledUid !== user.uid ||
      mapPreparing ||
      autoEnteredCharSelectRef.current
    ) {
      return;
    }
    autoEnteredCharSelectRef.current = true;
    void soundManager.unlock();
    void requestLandscapeFullscreenAuto();
    setScreen('charSelect');
  }, [screen, engineReady, user, cloudLoadSettledUid, mapPreparing, requestLandscapeFullscreenAuto]);

  // Fallback first-pointer auto landscape fullscreen during gameplay / charSelect
  useEffect(() => {
    if ((screen !== 'playing' && screen !== 'charSelect') || isFullscreen || autoFsAttemptedRef.current) return;
    const onFirstPointer = () => {
      autoFsAttemptedRef.current = true;
      void requestLandscapeFullscreenAuto();
    };
    window.addEventListener('pointerdown', onFirstPointer, { once: true, passive: true });
    return () => window.removeEventListener('pointerdown', onFirstPointer);
  }, [screen, isFullscreen, requestLandscapeFullscreenAuto]);

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await requestLandscapeFullscreenAuto();
      }
    } catch {
      // Ignore fullscreen denial in embedded iframes
    }
  }, [requestLandscapeFullscreenAuto]);

  const handleStartGame = useCallback(() => {
    if (!engineReady || !engineRef.current || !user) return;
    if (cloudLoadSettledUidRef.current !== user.uid) return;
    void soundManager.unlock();
    void requestLandscapeFullscreenAuto();
    setScreen('charSelect');
  }, [engineReady, user, requestLandscapeFullscreenAuto]);

  const handleSelectCharacterSlot = useCallback(
    (slotId: CharacterSlotId) => {
      cancelPendingFlush();
      setSelectedSlotId(slotId);
      selectedSlotIdRef.current = slotId;
      const chosen = characterSlotsRef.current[slotId] ?? null;
      setPlayerSave(chosen);
      playerSaveRef.current = chosen;
      const activeUser = auth.currentUser ?? user;
      if (activeUser && chosen) {
        void setActiveCharacterSlot(activeUser, slotId);
      }
    },
    [cancelPendingFlush, user],
  );

  const handleCreateCharacterInSlot = useCallback(
    async (slotId: CharacterSlotId, name: string, characterClass: CharacterClass) => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) return;
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      const created = await createCharacterSlot(activeUser, slotId, name, characterClass);
      const strictCreated: PlayerSaveData = { ...created, userId: activeUser.uid, slotId };
      cloudSaveHydratedUidRef.current = activeUser.uid;
      cloudLoadSettledUidRef.current = activeUser.uid;
      setCloudLoadSettledUid(activeUser.uid);
      const nextSlots = { ...characterSlotsRef.current, [slotId]: strictCreated };
      characterSlotsRef.current = nextSlots;
      setCharacterSlots(nextSlots);
      setSelectedSlotId(slotId);
      selectedSlotIdRef.current = slotId;
      setPlayerSave(strictCreated);
      playerSaveRef.current = strictCreated;
      setSaveStatus('saved');
      setLastSavedAt(Date.now());
      setSaveErrorMessage(null);
    },
    [cancelPendingFlush, user],
  );

  const handleLockCharacterNameInSlot = useCallback(
    async (slotId: CharacterSlotId, name: string) => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) return;
      const updated = await lockCharacterSlotName(activeUser, slotId, name);
      const strictUpdated: PlayerSaveData = { ...updated, userId: activeUser.uid, slotId };
      cloudSaveHydratedUidRef.current = activeUser.uid;
      cloudLoadSettledUidRef.current = activeUser.uid;
      setCloudLoadSettledUid(activeUser.uid);
      const nextSlots = { ...characterSlotsRef.current, [slotId]: strictUpdated };
      characterSlotsRef.current = nextSlots;
      setCharacterSlots(nextSlots);
      if (selectedSlotIdRef.current === slotId) {
        setPlayerSave(strictUpdated);
        playerSaveRef.current = strictUpdated;
      }
      setSaveStatus('saved');
      setLastSavedAt(Date.now());
      setSaveErrorMessage(null);
    },
    [user],
  );

  const handleDeleteCharacterInSlot = useCallback(
    async (slotId: CharacterSlotId) => {
      const activeUser = auth.currentUser ?? user;
      if (!activeUser) return;
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      const targetSave =
        characterSlotsRef.current[slotId] ??
        (await loadSingleCharacterSlot(activeUser, slotId).catch(() => null));
      if (targetSave?.guildId) {
        if (targetSave.guildRole === 'leader') {
          await deleteGuildInFirebase(targetSave.guildId, targetSave.guildName).catch(() => undefined);
        } else {
          await leaveGuildInFirebase(
            targetSave.guildId,
            activeUser.uid,
            slotId,
            targetSave.displayName,
          ).catch(() => undefined);
        }
      }
      await deleteCharacterSlot(activeUser, slotId);
      setCharacterSlots((prev) => {
        const next = { ...prev };
        delete next[slotId];
        characterSlotsRef.current = next;
        const fallbackSlot = CHARACTER_SLOT_IDS.find((id) => Boolean(next[id])) ?? null;
        setSelectedSlotId(fallbackSlot);
        selectedSlotIdRef.current = fallbackSlot;
        const fallbackSave = fallbackSlot ? next[fallbackSlot] ?? null : null;
        setPlayerSave(fallbackSave);
        playerSaveRef.current = fallbackSave;
        if (fallbackSlot) {
          void setActiveCharacterSlot(activeUser, fallbackSlot);
        }
        return next;
      });
    },
    [cancelPendingFlush, user],
  );

  const handleEnterWorldFromSlot = useCallback(
    async (slotId: CharacterSlotId) => {
      const engine = engineRef.current;
      const activeUser = auth.currentUser ?? user;
      const cachedSlotSave = characterSlotsRef.current[slotId];
      if (!engineReady || !engine || !activeUser || !cachedSlotSave || mapWarpBusyRef.current) return;
      if (cloudSaveHydratedUidRef.current !== activeUser.uid) return;

      // Immediately cancel any pending autosave and unlock session BEFORE any async or state updates
      cancelPendingFlush();
      appliedSessionKeyRef.current = null;
      setCharSelectBusy(true);
      void soundManager.unlock();

      try {
        // Fetch authoritative character document directly from Firebase for this exact slotId
        const serverSlotSave = await loadSingleCharacterSlot(activeUser, slotId).catch(() => null);
        if (auth.currentUser?.uid !== activeUser.uid) return;
        const rawSlotSave = serverSlotSave ?? cachedSlotSave;
        if (!rawSlotSave) {
          setSaveStatus('error');
          setSaveErrorMessage('ไม่พบข้อมูลตัวละครในสล็อตที่เลือก กรุณารีเฟรช');
          return;
        }
        const slotSave: PlayerSaveData = {
          ...rawSlotSave,
          userId: activeUser.uid,
          slotId,
        };

        // Sync UI & activeSlotId on Firebase to this exact slot
        const updatedSlotsMap = { ...characterSlotsRef.current, [slotId]: slotSave };
        characterSlotsRef.current = updatedSlotsMap;
        setCharacterSlots(updatedSlotsMap);
        selectedSlotIdRef.current = slotId;
        setSelectedSlotId(slotId);
        playerSaveRef.current = slotSave;
        setPlayerSave(slotSave);
        saveRevisionRef.current = Math.max(0, Math.floor(slotSave.saveRevision ?? 0));
        lastTradeIdRef.current = slotSave.lastTradeId;
        void setActiveCharacterSlot(activeUser, slotId);

        const diedBeforeClose = slotSave.playerHp <= 0;
        const targetMapId = diedBeforeClose ? VILLAGE_MAP_ID : (slotSave.lastMapId || VILLAGE_MAP_ID);
        const isGm = isSuperGmEmail(activeUser.email);

        const prefs = sanitizePlayerPreferences(slotSave.preferences, activeUser.uid);
        prefsRef.current = prefs;
        const restoredSettings: GameSettings = {
          quality: prefs.quality,
          targetFps: prefs.targetFps,
          hdrEnabled: prefs.hdrEnabled,
          freezeScenery: prefs.freezeScenery,
          showProfiler: prefs.showProfiler,
          masterVolume: prefs.masterVolume,
          bgmVolume: prefs.bgmVolume,
          sfxVolume: prefs.sfxVolume,
          sfxMuted: false,
          vocalMuted: false,
        };
        setSettings(restoredSettings);
        engine.applySettings(restoredSettings);
        setCameraPreset(prefs.cameraPreset);
        engine.setCameraPreset(prefs.cameraPreset);
        setAtmosphere(prefs.atmosphere);
        engine.setAtmosphere(prefs.atmosphere);
        setMuted(prefs.muted);
        soundManager.applyMixSettings({
          masterVolume: prefs.masterVolume,
          bgmVolume: prefs.bgmVolume,
          sfxVolume: prefs.sfxVolume,
          muted: prefs.muted,
          sfxMuted: false,
          vocalMuted: false,
        });
        engine.sound.muted = prefs.muted;

        if (targetMapId !== engine.getCurrentMapId()) {
          mapWarpBusyRef.current = true;
          const loaded = await loadWorldMapForPortal(targetMapId);
          setMapData(loaded.mapData);
          setMapSource(loaded.source);
          const spawnTarget = diedBeforeClose
            ? loaded.mapData.playerSpawn
            : { x: slotSave.lastPosX, z: slotSave.lastPosZ, yaw: slotSave.lastYaw };
          await engine.transitionToMap(loaded.mapData, spawnTarget, yieldToBrowserFrame);
        }

        // Apply exact slot save to engine (binds activeUserId & activeSlotId inside engine)
        engine.applyPlayerSave(slotSave, !diedBeforeClose, isGm);
        engine.setSkillHotbars(prefs.skillHotbars ?? getDefaultSkillHotbars());
        engine.setPlayerIdentity(slotSave.displayName, slotSave.characterNameLocked, isGm);
        if (diedBeforeClose) {
          engine.completeVillageRespawn();
        }

        // Hydrate shared Guild from Firestore (authoritative membership, level, and points)
        const legacyLocalGuild =
          slotSave.guildId === undefined ? engine.getCurrentGuildState() : null;
        const targetGuildId = slotSave.guildId || legacyLocalGuild?.id || '';
        if (targetGuildId) {
          const cloudGuild = await loadGuildFromFirebase(targetGuildId).catch(() => null);
          if (auth.currentUser?.uid !== activeUser.uid) return;
          if (cloudGuild) {
            const staleNotice = `คุณไม่ได้เป็นสมาชิกของกิลด์ "${cloudGuild.name}" แล้ว`;
            engine.hydrateGuildFromCloud(cloudGuild, staleNotice);
          } else if (
            slotSave.guildId === undefined &&
            legacyLocalGuild &&
            (legacyLocalGuild.role === 'leader' ||
              legacyLocalGuild.leaderUid === activeUser.uid ||
              legacyLocalGuild.leaderName === slotSave.displayName)
          ) {
            const migratedGuild: GuildState = {
              ...legacyLocalGuild,
              leaderUid: activeUser.uid,
              role: 'leader',
              members: (legacyLocalGuild.members.length > 0
                ? legacyLocalGuild.members
                : [
                    {
                      id: 'local',
                      uid: activeUser.uid,
                      slotId,
                      name: slotSave.displayName,
                      level: slotSave.level,
                      characterClass: slotSave.characterClass,
                      role: 'leader' as const,
                      online: true,
                      contributedPoints: 0,
                    },
                  ]
              ).map((m) =>
                m.role === 'leader' || m.name === slotSave.displayName
                  ? { ...m, uid: m.uid ?? activeUser.uid, slotId: m.slotId ?? slotId }
                  : m,
              ),
            };
            await reserveGuildNameInFirebase(migratedGuild.name, migratedGuild.id).catch(
              () => undefined,
            );
            await saveGuildToFirebase(migratedGuild).catch(() => undefined);
            engine.hydrateGuildFromCloud(migratedGuild);
          } else if (slotSave.guildId) {
            engine.hydrateGuildFromCloud(
              null,
              slotSave.guildName ? `กิลด์ "${slotSave.guildName}" ถูกยุบไปแล้ว` : undefined,
            );
          }
        }

        const snap = engine.getPlayerSaveSnapshot(activeUser.uid, slotSave.displayName, prefs);
        const cloudDigest = computePlayerSaveDigest(slotSave);
        appliedCloudDigestRef.current = cloudDigest;
        const guildChangedOnHydrate =
          (snap.guildId ?? '') !== (slotSave.guildId ?? '') ||
          (snap.guildName ?? '') !== (slotSave.guildName ?? '') ||
          (snap.guildRole ?? 'none') !== (slotSave.guildRole ?? 'none');
        const rewardOrExpiryMutated =
          (snap.claimedLevelRewards?.includes(1) ?? false) !==
            (slotSave.claimedLevelRewards?.includes(1) ?? false) ||
          (snap.gearItems?.length ?? 0) !== (slotSave.gearItems?.length ?? 0) ||
          guildChangedOnHydrate;
        lastSavedDigestRef.current = rewardOrExpiryMutated ? cloudDigest : computePlayerSaveDigest(snap);
        lastSavedCountersRef.current = {
          level: snap.level,
          bossesSlain: snap.bossesSlain,
          monstersSlain: snap.monstersSlain,
          mapId: snap.lastMapId,
          posX: snap.lastPosX,
          posY: snap.lastPosY ?? 0,
          posZ: snap.lastPosZ,
        };
        // Only unlock autosaves AFTER the exact slot is fully applied inside the engine
        appliedSessionKeyRef.current = `${activeUser.uid}:${slotId}`;
        if (guildChangedOnHydrate) {
          void flushPlayerProgress(true);
        }

        engine.connectOnline(slotSave.displayName || activeUser.displayName || 'Knight');
        engine.startGameplay();
        setScreen('playing');
        setEntryPromptOpen(false);
        autoFsAttemptedRef.current = false;
        void requestLandscapeFullscreenAuto();
      } catch (err) {
        console.error('Failed to enter world with slot:', err);
        appliedSessionKeyRef.current = null;
      } finally {
        mapWarpBusyRef.current = false;
        setCharSelectBusy(false);
      }
    },
    [cancelPendingFlush, engineReady, user, requestLandscapeFullscreenAuto],
  );

  const handleSwitchCharacter = useCallback(async () => {
    setBlacksmithOpen(false);
    if (screenRef.current === 'playing') {
      await flushPlayerProgress(true);
    }
    cancelPendingFlush();
    appliedSessionKeyRef.current = null;
    appliedCloudDigestRef.current = '';
    saveRevisionRef.current = 0;
    lastTradeIdRef.current = undefined;
    engineRef.current?.disconnectAndResetSession();
    engineRef.current?.setPaused(true);
    setScreen('charSelect');

    // Refresh all 4 slots cleanly from Firebase when returning to Character Select
    const activeUser = auth.currentUser ?? user;
    if (activeUser) {
      try {
        const res = await loadCharacterSlotsWithMeta(activeUser);
        if (auth.currentUser?.uid !== activeUser.uid || screenRef.current === 'playing') return;
        if (res.fromServer) {
          characterSlotsRef.current = res.slots;
          setCharacterSlots(res.slots);
          const curSel = selectedSlotIdRef.current;
          const nextSel =
            (curSel && res.slots[curSel] ? curSel : null) ??
            (res.activeSlotId && res.slots[res.activeSlotId] ? res.activeSlotId : null) ??
            CHARACTER_SLOT_IDS.find((id) => Boolean(res.slots[id])) ??
            null;
          selectedSlotIdRef.current = nextSel;
          setSelectedSlotId(nextSel);
          const nextSave = nextSel ? res.slots[nextSel] ?? null : null;
          playerSaveRef.current = nextSave;
          setPlayerSave(nextSave);
        }
      } catch (err) {
        console.warn('Refresh slots on switch character warning:', err);
      }
    }
  }, [cancelPendingFlush, flushPlayerProgress, user]);

  // HUD Callbacks
  const handleJoystickMove = useCallback((x: number, y: number) => {
    engineRef.current?.setJoystickInput(x, y);
  }, []);
  const handlePunch = useCallback(() => engineRef.current?.triggerAttack(), []);
  const handleJump = useCallback(() => engineRef.current?.triggerJump(), []);
  const handleSlide = useCallback(() => engineRef.current?.triggerSlide(), []);
  const handleToggleTransform = useCallback(() => {
    engineRef.current?.triggerTransform();
  }, []);
  const handleSkillTrigger = useCallback((slot: SkillSlot) => engineRef.current?.triggerSkill(slot), []);
  const handleSkillTriggerById = useCallback((skillId: string) => {
    engineRef.current?.triggerSkillById(skillId);
  }, []);
  const handleSkillBarSlotTrigger = useCallback((slotIndex: number) => {
    engineRef.current?.triggerSkillBarSlot(slotIndex);
  }, []);
  const handleAssignHotbarSlot = useCallback(
    (
      characterClass: CharacterClass,
      form: 'normal' | 'seraph',
      slotIndex: number,
      skillId: string,
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.assignHotbarSlot(characterClass, form, slotIndex, skillId);
      const nextBars = engine.getSkillHotbars();
      prefsRef.current = { ...prefsRef.current, skillHotbars: nextBars };
      if (user?.uid) {
        savePlayerPreferences(user.uid, prefsRef.current);
      }
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress, user?.uid],
  );
  const handleSwapHotbarSlots = useCallback(
    (
      characterClass: CharacterClass,
      form: 'normal' | 'seraph',
      fromIndex: number,
      toIndex: number,
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      engine.swapHotbarSlots(characterClass, form, fromIndex, toIndex);
      const nextBars = engine.getSkillHotbars();
      prefsRef.current = { ...prefsRef.current, skillHotbars: nextBars };
      if (user?.uid) {
        savePlayerPreferences(user.uid, prefsRef.current);
      }
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress, user?.uid],
  );
  const handleResetSkillHotbars = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resetSkillHotbars();
    const nextBars = engine.getSkillHotbars();
    prefsRef.current = { ...prefsRef.current, skillHotbars: nextBars };
    if (user?.uid) {
      savePlayerPreferences(user.uid, prefsRef.current);
    }
    void flushPlayerProgress(true);
  }, [flushPlayerProgress, user?.uid]);
  const handleLearnSkill = useCallback(
    (skillId: string): { ok: boolean; message?: string } => {
      const res = engineRef.current?.learnSkill(skillId) ?? {
        ok: false,
        message: 'เอนจินเกมยังไม่พร้อม',
      };
      if (res.ok) {
        void flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleAcceptTransformQuest = useCallback((): { ok: boolean; message: string } => {
    const res = engineRef.current?.acceptTransformQuest() ?? {
      ok: false,
      message: 'เอนจินเกมยังไม่พร้อม',
    };
    if (res.ok) {
      void flushPlayerProgress(true);
    }
    return res;
  }, [flushPlayerProgress]);
  const handleCompleteTransformQuest = useCallback((): { ok: boolean; message: string } => {
    const res = engineRef.current?.completeTransformQuest() ?? {
      ok: false,
      message: 'เอนจินเกมยังไม่พร้อม',
    };
    if (res.ok) {
      void flushPlayerProgress(true);
    }
    return res;
  }, [flushPlayerProgress]);
  const handleDebugSkillTrigger = useCallback((skillId: string) => {
    engineRef.current?.triggerSkillById(skillId, { debugBypass: true, forceStart: true });
  }, []);
  const handleDebugAllSkillsCombo = useCallback(() => {
    engineRef.current?.triggerDebugAllSkillsCombo();
  }, []);
  const handleUseHpPotion = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.useInventoryItem('hp_potion')) {
      void flushPlayerProgress(true);
    }
  }, [flushPlayerProgress]);
  const handleUseDivineElixir = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.useInventoryItem('divine_elixir')) {
      void flushPlayerProgress(true);
    }
  }, [flushPlayerProgress]);
  const handleSendChat = useCallback((channel: ChatChannel, text: string) => {
    engineRef.current?.sendChat(channel, text);
  }, []);
  const handleCameraPresetChange = useCallback(
    (preset: CameraPreset) => {
      setCameraPreset(preset);
      engineRef.current?.setCameraPreset(preset);
      prefsRef.current = { ...prefsRef.current, cameraPreset: preset };
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleZoomStep = useCallback((delta: number) => engineRef.current?.adjustZoomMultiplier(delta), []);
  const handleSetZoom = useCallback((mult: number) => engineRef.current?.setZoomMultiplier(mult), []);
  const handleAtmosphereChange = useCallback(
    (mode: AtmosphereMode) => {
      setAtmosphere(mode);
      engineRef.current?.setAtmosphere(mode);
      prefsRef.current = { ...prefsRef.current, atmosphere: mode };
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleToggleArmor = useCallback(() => {
    const next = !armorEquippedRef.current;
    engineRef.current?.setArmorEquipped(next);
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleEquipArmorSet = useCallback(
    (tier: ArmorSetTier): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipArmorSet(tier) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleEquipGearPiece = useCallback(
    (piece: GearPieceSlot, tier: GearSlotTier, gearUid?: string): { ok: boolean; message: string } => {
      const res = engineRef.current?.equipGearPiece(piece, tier, gearUid) ?? {
        ok: false,
        message: 'ยังไม่พร้อมสวมใส่',
      };
      if (res.ok) {
        void flushPlayerProgress(true);
      }
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUseItem = useCallback(
    (itemId: BagItemId) => {
      const ok = engineRef.current?.useInventoryItem(itemId) ?? false;
      if (ok) {
        void flushPlayerProgress(true);
      }
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopItem = useCallback(
    (itemId: 'hp_potion' | 'divine_elixir' | 'warp_scroll' | 'mining_gloves' | 'transform_scroll') => {
      const ok = engineRef.current?.buyShopItem(itemId, 1) ?? false;
      if (ok) void flushPlayerProgress(true);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleBuyShopGear = useCallback(
    (tier: ArmorSetTier, target: GearPieceSlot | 'full_set') => {
      const res = engineRef.current?.buyShopGear(tier, target) ?? {
        ok: false,
        message: 'ยังไม่พร้อมซื้อสินค้า',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleExtractStones = useCallback(
    (kind: UpgradeStoneType, batchCount = 1): ExtractStonesResult => {
      const res = engineRef.current?.extractUpgradeStones(kind, batchCount) ?? {
        ok: false,
        attempted: 0,
        succeeded: 0,
        failed: 0,
        message: 'ไม่พบโรงตีเหล็ก',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleUpgradeGear = useCallback(
    (
      tier: ArmorSetTier,
      piece: GearPieceSlot,
      stoneType: UpgradeStoneType,
      gearUid?: string,
    ): UpgradeGearResult => {
      const res = engineRef.current?.upgradeGearItem(tier, piece, stoneType, gearUid) ?? {
        ok: false,
        message: 'ไม่พบแท่นอัพเกรด',
      };
      if (res.ok) void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleStartMining = useCallback(() => {
    engineRef.current?.startMining(false);
  }, []);
  const handleToggleAutoMining = useCallback(() => {
    engineRef.current?.toggleAutoMining();
  }, []);
  const handleSellInventoryItem = useCallback(
    (itemId: BagItemId, sellAll = false, gearUid?: string) => {
      const ok = engineRef.current?.sellInventoryItem(itemId, sellAll, gearUid) ?? false;
      if (ok) void flushPlayerProgress(true);
      return ok;
    },
    [flushPlayerProgress],
  );
  const handleToggleMute = useCallback(() => {
    void soundManager.unlock();
    setMuted((prev) => {
      const next = !prev;
      soundManager.muted = next;
      if (engineRef.current) {
        engineRef.current.sound.muted = next;
      }
      prefsRef.current = { ...prefsRef.current, muted: next };
      void flushPlayerProgress(true);
      return next;
    });
  }, [flushPlayerProgress]);
  const handleSettingsChange = useCallback(
    (updater: React.SetStateAction<GameSettings>) => {
      setSettings((prev) => {
        const next = typeof updater === 'function' ? updater(prev) : updater;
        prefsRef.current = {
          ...prefsRef.current,
          quality: next.quality,
          targetFps: next.targetFps,
          hdrEnabled: next.hdrEnabled,
          freezeScenery: next.freezeScenery,
          showProfiler: next.showProfiler,
          masterVolume: next.masterVolume,
          bgmVolume: next.bgmVolume,
          sfxVolume: next.sfxVolume,
          sfxMuted: false,
          vocalMuted: false,
        };
        void flushPlayerProgress(true);
        return next;
      });
    },
    [flushPlayerProgress],
  );
  const handleDismissEntryPrompt = useCallback(() => setEntryPromptOpen(false), []);
  const handleSetGrassCullDistance = useCallback(
    (m: number) => engineRef.current?.setGrassCullDistance(m),
    [],
  );
  const handleSetGrassLodDistance = useCallback(
    (m: number) => engineRef.current?.setGrassLodDistance(m),
    [],
  );
  const handleSetGrassEnabled = useCallback(
    (on: boolean) => engineRef.current?.setGrassEnabled(on),
    [],
  );
  const handleGmAddLevels = useCallback(
    (delta: number) => {
      engineRef.current?.gmAddLevels(delta);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmSetLevel = useCallback(
    (level: number) => {
      engineRef.current?.gmSetLevel(level);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmAddGold = useCallback(
    (amount: number) => {
      engineRef.current?.gmAddGold(amount);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmSpawnAllItems = useCallback(() => {
    engineRef.current?.gmGiveAllItems();
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);
  const handleGmSpawnItem = useCallback(
    (itemId: BagItemId, qty: number) => {
      engineRef.current?.gmGiveSingleItem(itemId, qty);
      void flushPlayerProgress(true);
    },
    [flushPlayerProgress],
  );
  const handleGmMaxUpgrades = useCallback(() => {
    engineRef.current?.gmMaxAllUpgrades();
    void flushPlayerProgress(true);
  }, [flushPlayerProgress]);

  const handleSelectPlayerTarget = useCallback((player: RemotePlayerSummary) => {
    engineRef.current?.selectPlayerTarget(player);
  }, []);
  const handleSelectPlayerById = useCallback((playerId: string) => {
    engineRef.current?.selectPlayerTargetById(playerId);
  }, []);
  const handleSelectPlayerByName = useCallback((name: string, fallbackId?: string) => {
    engineRef.current?.selectPlayerTargetByName(name, fallbackId);
  }, []);
  const handleClearPlayerTarget = useCallback(() => {
    engineRef.current?.clearSelectedPlayerTarget(false);
  }, []);
  const handleInviteParty = useCallback((targetId: string, targetName: string) => {
    engineRef.current?.inviteToParty(targetId, targetName);
  }, []);
  const handleLeaveParty = useCallback(() => {
    engineRef.current?.leaveParty();
  }, []);
  const handleKickPartyMember = useCallback((targetId: string) => {
    engineRef.current?.kickPartyMember(targetId);
  }, []);
  const handleDisbandParty = useCallback(() => {
    engineRef.current?.disbandParty();
  }, []);
  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    engineRef.current.setOnGuildCallbacks({
      onGuildDisbanded: (guildName, guildId) => {
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        if (guildId) {
          void deleteGuildInFirebase(guildId, guildName);
        } else {
          void releaseGuildNameInFirebase(guildName);
        }
        void flushPlayerProgress(true);
      },
      onGuildCreateRejected: (guildName) => {
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        void releaseGuildNameInFirebase(guildName);
        void flushPlayerProgress(true);
      },
      onGuildStateChanged: (guild, reason, prevGuild) => {
        const activeUser = auth.currentUser;
        if (!activeUser) return;
        if (reason === 'points') {
          if (!guild) return;
          if (guildPointsSaveTimerRef.current !== null) {
            window.clearTimeout(guildPointsSaveTimerRef.current);
          }
          guildPointsSaveTimerRef.current = window.setTimeout(() => {
            guildPointsSaveTimerRef.current = null;
            if (auth.currentUser?.uid === activeUser.uid) {
              void saveGuildToFirebase(guild);
            }
          }, 2500);
          return;
        }
        if (guildPointsSaveTimerRef.current !== null) {
          window.clearTimeout(guildPointsSaveTimerRef.current);
          guildPointsSaveTimerRef.current = null;
        }
        if (guild && (reason === 'create' || reason === 'sync')) {
          void saveGuildToFirebase(guild);
          const curSave = playerSaveRef.current;
          if (
            !curSave ||
            (curSave.guildId ?? '') !== guild.id ||
            (curSave.guildName ?? '') !== guild.name ||
            (curSave.guildRole ?? 'none') !== (guild.role ?? 'member')
          ) {
            void flushPlayerProgress(true);
          }
          return;
        }
        if (reason === 'leave') {
          const slotId = engineRef.current?.getActiveSlotId() ?? selectedSlotIdRef.current ?? undefined;
          const charName = playerSaveRef.current?.displayName;
          if (prevGuild?.id) {
            void leaveGuildInFirebase(prevGuild.id, activeUser.uid, slotId, charName);
          }
          void flushPlayerProgress(true);
          return;
        }
        if (reason === 'kicked') {
          void flushPlayerProgress(true);
        }
      },
    });
  }, [engineReady, flushPlayerProgress]);

  useEffect(() => {
    if (!engineReady || !engineRef.current) return;
    engineRef.current.setOnTradeCompleted((receipt) => {
      lastTradeIdRef.current = receipt.tradeId;
      void flushPlayerProgress(true);
      const activeUser = auth.currentUser;
      if (activeUser) {
        const selfName =
          playerSaveRef.current?.displayName || activeUser.displayName || 'Knight';
        void saveTradeReceipt(activeUser, selfName, receipt);
      }
    });
    return () => {
      engineRef.current?.setOnTradeCompleted(undefined);
    };
  }, [engineReady, flushPlayerProgress]);

  const handleCreateGuild = useCallback(
    async (guildName: string): Promise<{ ok: boolean; message: string }> => {
      const engine = engineRef.current;
      if (!engine) {
        return { ok: false, message: 'ยังไม่พร้อมสร้างกิลด์ในขณะนี้' };
      }
      const precheck = engine.canCreateGuildViaChief(guildName);
      if (!precheck.ok || !precheck.cleanName) {
        return { ok: false, message: precheck.message };
      }
      const cleanName = precheck.cleanName;
      const guildId = `guild_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

      // 1. Check live multiplayer server registry before reserving or deducting gold
      try {
        const resp = await fetch(`/api/guilds/check?name=${encodeURIComponent(cleanName)}`, {
          signal: AbortSignal.timeout(4000),
        });
        if (resp.ok) {
          const checkJson = (await resp.json()) as { available?: boolean; reason?: string };
          if (checkJson.available === false) {
            return {
              ok: false,
              message: checkJson.reason || `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
            };
          }
        }
      } catch {
        // Offline or unreachable HTTP endpoint; continue to Firebase & engine checks
      }

      // 2. Atomically claim unique guild name in Firebase Firestore
      const fbReserve = await reserveGuildNameInFirebase(cleanName, guildId);
      if (!fbReserve.ok) {
        return {
          ok: false,
          message: fbReserve.reason || `ชื่อกิลด์ "${cleanName}" ถูกใช้งานแล้ว กรุณาตั้งชื่ออื่น`,
        };
      }

      const finalName = fbReserve.cleanName ?? cleanName;
      const res = engine.createGuildViaChief(finalName, guildId);
      if (!res.ok) {
        if (fbReserve.reservedInFirebase) {
          await releaseGuildNameInFirebase(finalName);
        }
        return res;
      }
      void flushPlayerProgress(true);
      return res;
    },
    [flushPlayerProgress],
  );
  const handleInviteGuild = useCallback((targetId: string, targetName: string) => {
    engineRef.current?.inviteToGuild(targetId, targetName);
  }, []);
  const handleLeaveGuild = useCallback(() => {
    engineRef.current?.leaveGuild();
  }, []);
  const handleDisbandGuild = useCallback(() => {
    engineRef.current?.disbandGuild();
  }, []);
  const handleKickGuildMember = useCallback((targetId: string, targetName?: string) => {
    engineRef.current?.kickGuildMember(targetId, targetName);
  }, []);
  const handleSetGuildRole = useCallback(
    (targetId: string, targetName: string | undefined, role: 'vice_leader' | 'member') => {
      engineRef.current?.setGuildMemberRole(targetId, targetName, role);
    },
    [],
  );
  const handleLevelUpGuild = useCallback(() => {
    engineRef.current?.levelUpGuild();
  }, []);
  const handleAddFriend = useCallback((player: RemotePlayerSummary) => {
    engineRef.current?.addFriend(player);
  }, []);
  const handleRemoveFriend = useCallback((friendId: string) => {
    engineRef.current?.removeFriend(friendId);
  }, []);
  const handleSendFriendChat = useCallback((toId: string, toName: string, text: string) => {
    engineRef.current?.sendFriendChat(toId, toName, text);
  }, []);
  const handleChallengePvp = useCallback((targetId: string, targetName: string) => {
    engineRef.current?.challengePvp(targetId, targetName);
  }, []);
  const handleRespondPendingInvite = useCallback((inviteId: string, accept: boolean) => {
    engineRef.current?.respondPendingInvite(inviteId, accept);
  }, []);
  const handleForfeitPvp = useCallback(() => {
    engineRef.current?.forfeitPvp();
  }, []);
  const handleRequestTrade = useCallback((targetId: string, targetName: string) => {
    engineRef.current?.requestTrade(targetId, targetName);
  }, []);
  const handleUpdateTradeOffer = useCallback((offer: TradeOfferDraft) => {
    engineRef.current?.updateTradeOffer(offer);
  }, []);
  const handleConfirmTrade = useCallback((version: number, confirm: boolean) => {
    engineRef.current?.confirmTrade(version, confirm);
  }, []);
  const handleCancelTrade = useCallback(() => {
    engineRef.current?.cancelTrade();
  }, []);

  const isCurrentUserGm = isSuperGmEmail(user?.email);

  return (
    <main className="relative h-[100dvh] w-screen overflow-hidden bg-[#07090e]">
      {/* Live 3D Three.js Viewport */}
      <div
        ref={canvasHostRef}
        className="h-full w-full"
        aria-label="พื้นที่เล่นเกม 3D Aetherknight"
      />

      {/* Pre-Login Patch Gate -> Member Login -> Auto-Load Save Entry Screen */}
      {screen === 'home' && (
        <HomeScreen
          user={user}
          authLoading={authLoading}
          authBusy={authBusy}
          authError={authError}
          authDomainStatus={authDomainStatus}
          saveStatus={saveStatus}
          lastSavedAt={lastSavedAt}
          saveErrorMessage={saveErrorMessage}
          mapData={mapData}
          mapSource={mapSource}
          preloadPct={preloadPct}
          preloadLabel={preloadLabel}
          preloadLoadedMb={preloadLoadedMb}
          preloadTotalMb={preloadTotalMb}
          patchTelemetry={patchTelemetry}
          bootError={bootError}
          onRetryBoot={handleRetryBoot}
          onForceRepatch={handleForceRepatch}
          engineReady={engineReady}
          cloudSettled={Boolean(user && cloudLoadSettledUid === user.uid)}
          isReady={Boolean(user) && engineReady && !mapPreparing && cloudLoadSettledUid === user?.uid}
          mapPreparing={mapPreparing}
          playerSave={playerSave}
          onSignInGoogle={() => void handleSignInGoogle()}
          onSignInEmail={(email, pw) => void handleSignInEmail(email, pw)}
          onRegisterEmail={(email, pw, name) => void handleRegisterEmail(email, pw, name)}
          onSignOut={() => void handleSignOut()}
          onSyncSaveNow={() => void handleSyncSaveNow()}
          onPublishMap={() => void handlePublishMap()}
          publishingMap={publishingMap}
          publishResult={publishResult}
          onStartGame={handleStartGame}
        />
      )}

      {/* 4-Slot 3D Character Selection & Creation Screen */}
      {screen === 'charSelect' && user && (
        <CharacterSelectScreen
          user={user}
          slots={characterSlots}
          selectedSlotId={selectedSlotId}
          busy={charSelectBusy || mapPreparing}
          cloudError={saveStatus === 'error' ? saveErrorMessage : null}
          onRetrySync={() => void handleSyncSaveNow()}
          onSelectSlot={handleSelectCharacterSlot}
          onEnterWorld={(slotId) => void handleEnterWorldFromSlot(slotId)}
          onCreateCharacter={handleCreateCharacterInSlot}
          onLockCharacterName={handleLockCharacterNameInSlot}
          onDeleteCharacter={handleDeleteCharacterInSlot}
          onSignOut={() => void handleSignOut()}
        />
      )}

      {/* Active In-Game HUD + Map Loading Overlay */}
      {screen === 'playing' && (
        <GameHUD
          hud={hud}
          playerName={playerSave?.displayName || user?.displayName || 'อัศวินแห่งเอเธอร์'}
          chatMessages={chatMessages}
          cameraPreset={cameraPreset}
          atmosphere={atmosphere}
          armorEquipped={hud.armorEquipped}
          muted={muted}
          isFullscreen={isFullscreen}
          entryPromptOpen={entryPromptOpen}
          portalTransition={portalTransition}
          settings={settings}
          onSettingsChange={handleSettingsChange}
          onEnterLandscapeFullscreen={enterLandscapeFullscreen}
          onDismissEntryPrompt={handleDismissEntryPrompt}
          onUsePortal={(portal) => {
            void handlePortalWarp(portal);
          }}
          onJoystickMove={handleJoystickMove}
          onPunch={handlePunch}
          onJump={handleJump}
          onSlide={handleSlide}
          onToggleTransform={handleToggleTransform}
          onSkillTrigger={handleSkillTrigger}
          onSkillTriggerById={handleSkillTriggerById}
          skillHotbars={hud.skillHotbars}
          onSkillBarSlotTrigger={handleSkillBarSlotTrigger}
          onAssignHotbarSlot={handleAssignHotbarSlot}
          onSwapHotbarSlots={handleSwapHotbarSlots}
          onResetSkillHotbars={handleResetSkillHotbars}
          onDebugSkillTrigger={handleDebugSkillTrigger}
          onDebugAllSkillsCombo={handleDebugAllSkillsCombo}
          onUseHpPotion={handleUseHpPotion}
          onUseDivineElixir={handleUseDivineElixir}
          onSendChat={handleSendChat}
          onCameraPresetChange={handleCameraPresetChange}
          onZoomStep={handleZoomStep}
          onSetZoom={handleSetZoom}
          onToggleFullscreen={toggleFullscreen}
          onAtmosphereChange={handleAtmosphereChange}
          onToggleArmor={handleToggleArmor}
          onUseItem={handleUseItem}
          onEquipArmorSet={handleEquipArmorSet}
          onEquipGearPiece={handleEquipGearPiece}
          onAllocateStat={(stat: StatKey, amount = 1) => {
            if (engineRef.current?.allocateStatPoint(stat, amount)) {
              void flushPlayerProgress(true);
            }
          }}
          onResetStats={() => {
            if (engineRef.current?.resetAllocatedStats()) {
              void flushPlayerProgress(true);
            }
          }}
          onBuyShopItem={handleBuyShopItem}
          onBuyShopGear={handleBuyShopGear}
          onSellInventoryItem={handleSellInventoryItem}
          onOpenBlacksmith={handleOpenBlacksmith}
          openShopCounter={shopOpenCounter}
          onOpenShop={handleOpenShop}
          openSkillMasterCounter={skillMasterOpenCounter}
          onLearnSkill={handleLearnSkill}
          openVillageChiefCounter={villageChiefOpenCounter}
          onAcceptTransformQuest={handleAcceptTransformQuest}
          onCompleteTransformQuest={handleCompleteTransformQuest}
          onStartMining={handleStartMining}
          onToggleAutoMining={handleToggleAutoMining}
          onToggleMute={handleToggleMute}
          onSwitchCharacter={() => void handleSwitchCharacter()}
          onSwitchAccount={handleSwitchAccount}
          onRespawn={handleRespawn}
          onSetGrassCullDistance={handleSetGrassCullDistance}
          onSetGrassLodDistance={handleSetGrassLodDistance}
          onSetGrassEnabled={handleSetGrassEnabled}
          isGmAccount={isCurrentUserGm}
          onGmAddLevels={handleGmAddLevels}
          onGmSetLevel={handleGmSetLevel}
          onGmAddGold={handleGmAddGold}
          onGmSpawnAllItems={handleGmSpawnAllItems}
          onGmSpawnItem={handleGmSpawnItem}
          onGmMaxUpgrades={handleGmMaxUpgrades}
          onSelectPlayerTarget={handleSelectPlayerTarget}
          onSelectPlayerById={handleSelectPlayerById}
          onSelectPlayerByName={handleSelectPlayerByName}
          onClearPlayerTarget={handleClearPlayerTarget}
          onInviteParty={handleInviteParty}
          onLeaveParty={handleLeaveParty}
          onKickPartyMember={handleKickPartyMember}
          onDisbandParty={handleDisbandParty}
          onCreateGuild={handleCreateGuild}
          onInviteGuild={handleInviteGuild}
          onLeaveGuild={handleLeaveGuild}
          onDisbandGuild={handleDisbandGuild}
          onKickGuildMember={handleKickGuildMember}
          onSetGuildRole={handleSetGuildRole}
          onLevelUpGuild={handleLevelUpGuild}
          onAddFriend={handleAddFriend}
          onRemoveFriend={handleRemoveFriend}
          onSendFriendChat={handleSendFriendChat}
          onChallengePvp={handleChallengePvp}
          onRespondPendingInvite={handleRespondPendingInvite}
          onForfeitPvp={handleForfeitPvp}
          onRequestTrade={handleRequestTrade}
          onUpdateTradeOffer={handleUpdateTradeOffer}
          onConfirmTrade={handleConfirmTrade}
          onCancelTrade={handleCancelTrade}
        />
      )}

      {/* Blacksmith NPC Dialog: Stone Extraction & Side-by-Side Bag + +15 Upgrade UI */}
      {screen === 'playing' && blacksmithOpen && (
        <BlacksmithModal
          inventory={hud.inventory}
          equippedGear={hud.equippedGear}
          characterClass={hud.characterClass}
          onClose={handleCloseBlacksmith}
          onExtractStones={handleExtractStones}
          onUpgradeGear={handleUpgradeGear}
        />
      )}

      {/* Forced Fullscreen Landscape Lock Overlay after Login */}
      {portraitBlocked && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="กรุณาหมุนหน้าจอเป็นแนวนอน"
          className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-stone-950/95 px-6 text-center text-amber-100"
        >
          <div className="mb-4 flex items-center justify-center gap-3 text-amber-300">
            <Smartphone className="h-12 w-12 -rotate-90 drop-shadow-[0_0_16px_rgba(251,191,36,0.45)]" />
            <RotateCw className="h-8 w-8 animate-spin" style={{ animationDuration: '3.2s' }} />
          </div>
          <h2 className="font-display text-lg font-extrabold tracking-wide text-amber-200">
            กรุณาหมุนหน้าจอเป็นแนวนอน
          </h2>
          <p className="mt-2 max-w-xs text-xs leading-relaxed text-amber-100/80">
            เพื่อประสบการณ์การเล่นเต็มจอที่คมชัดและควบคุมสกิลได้ครบถ้วน กรุณาหมุนอุปกรณ์เป็นแนวนอนหรือแตะปุ่มด้านล่าง
          </p>
          <button
            type="button"
            onClick={() => void requestLandscapeFullscreenAuto()}
            className="knight-btn knight-ornate-btn knight-ornate-btn-active mt-5 inline-flex items-center gap-2 rounded-lg px-6 py-2.5 text-xs font-extrabold text-amber-50"
          >
            <RotateCw className="h-4 w-4 text-amber-300" />
            <span>เข้าสู่โหมดแนวนอนเต็มจอ</span>
          </button>
        </div>
      )}
    </main>
  );
}

export default App;
