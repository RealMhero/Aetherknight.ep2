import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  clearAssetFailure,
  getAssetCandidateUrls,
  getAssetFileName,
  MODEL_MANIFEST,
  reportAssetFailure,
} from '../config/assetManifest';

export const PATCH_VERSION = '2111ktA-v9';
export const PATCH_CACHE_NAME = 'aetherknight-patch-cache-v9';
const PATCH_MARKER_KEY = 'aetherknight_patch_v9_ready';
const LEGACY_PATCH_MARKER_KEYS = [
  'aetherknight_patch_v1_ready',
  'aetherknight_patch_v2_ready',
  'aetherknight_patch_v3_ready',
  'aetherknight_patch_v4_ready',
  'aetherknight_patch_v5_ready',
  'aetherknight_patch_v6_ready',
  'aetherknight_patch_v7_ready',
  'aetherknight_patch_v8_ready',
];

let forceReloadNextPass = false;

export const KNOWN_MODEL_BYTES: Record<string, number> = Object.fromEntries(
  Object.entries(MODEL_MANIFEST).map(([logicalPath, entry]) => [
    logicalPath,
    entry.approxBytes ?? 4 * 1024 * 1024,
  ]),
);

export const KNOWN_MODEL_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(MODEL_MANIFEST).map(([logicalPath, entry]) => [logicalPath, entry.label]),
);

export const ALL_PRELOAD_MODEL_URLS = Object.keys(KNOWN_MODEL_BYTES);

export const TOTAL_KNOWN_MODEL_BYTES = Object.values(KNOWN_MODEL_BYTES).reduce(
  (sum, bytes) => sum + bytes,
  0,
);

export const BYTES_PER_MB = 1024 * 1024;

export function bytesToMb(bytes: number): number {
  return Math.max(0, bytes) / BYTES_PER_MB;
}

export function getKnownModelBytes(url: string): number {
  return KNOWN_MODEL_BYTES[url] ?? 4 * BYTES_PER_MB;
}

export function getModelDisplayLabel(url: string): string {
  return KNOWN_MODEL_LABELS[url] ?? getAssetFileName(url);
}

export function hasPatchFirstDownloadCompleted(): boolean {
  try {
    return window.localStorage.getItem(PATCH_MARKER_KEY) === '1';
  } catch {
    return false;
  }
}

export function markPatchFirstDownloadCompleted(): void {
  forceReloadNextPass = false;
  try {
    window.localStorage.setItem(PATCH_MARKER_KEY, '1');
  } catch {
    // Ignore storage restriction
  }
}

export function clearPatchReadyMarker(): void {
  forceReloadNextPass = true;
  try {
    window.localStorage.removeItem(PATCH_MARKER_KEY);
  } catch {
    // Ignore storage restriction
  }
}

export function isPatchOverwriteActive(): boolean {
  return forceReloadNextPass || !hasPatchFirstDownloadCompleted();
}

export async function preparePatchCacheForVersion(
  forceOverwrite = false,
): Promise<{ isOverwriteUpdate: boolean }> {
  if (typeof window === 'undefined') {
    return { isOverwriteUpdate: false };
  }
  for (const oldKey of LEGACY_PATCH_MARKER_KEYS) {
    try {
      window.localStorage.removeItem(oldKey);
    } catch {
      // Ignore storage restriction
    }
  }
  const needsFreshPatch = forceOverwrite || !hasPatchFirstDownloadCompleted();
  forceReloadNextPass = needsFreshPatch;
  if (forceOverwrite) {
    clearPatchReadyMarker();
  }
  if ('caches' in window) {
    try {
      const cacheNames = await window.caches.keys();
      await Promise.all(
        cacheNames
          .filter((name) => name !== PATCH_CACHE_NAME && name.startsWith('aetherknight-patch-cache'))
          .map((oldName) => window.caches.delete(oldName)),
      );
      if (needsFreshPatch) {
        await window.caches.delete(PATCH_CACHE_NAME);
      }
    } catch {
      // Ignore cache API restriction
    }
  }
  return { isOverwriteUpdate: needsFreshPatch };
}

export async function inspectPatchCacheSummary(): Promise<{
  cachedCount: number;
  totalCount: number;
  allCached: boolean;
}> {
  const totalCount = ALL_PRELOAD_MODEL_URLS.length;
  if (forceReloadNextPass || !hasPatchFirstDownloadCompleted()) {
    return { cachedCount: 0, totalCount, allCached: false };
  }
  if (typeof window === 'undefined' || !('caches' in window)) {
    return {
      cachedCount: hasPatchFirstDownloadCompleted() ? totalCount : 0,
      totalCount,
      allCached: hasPatchFirstDownloadCompleted(),
    };
  }
  try {
    const cache = await window.caches.open(PATCH_CACHE_NAME);
    const keys = await cache.keys();
    const cachedPaths = new Set(
      keys.map((req) => {
        try {
          return new URL(req.url).pathname;
        } catch {
          return req.url;
        }
      }),
    );
    let cachedCount = 0;
    for (const url of ALL_PRELOAD_MODEL_URLS) {
      if (cachedPaths.has(url)) cachedCount++;
    }
    return {
      cachedCount,
      totalCount,
      allCached: cachedCount >= totalCount,
    };
  } catch {
    return {
      cachedCount: 0,
      totalCount,
      allCached: false,
    };
  }
}

export interface AssetFetchMeta {
  fromCache: boolean;
}

export interface ByteDownloadSnapshot {
  loadedBytes: number;
  totalBytes: number;
  loadedMb: number;
  totalMb: number;
  fraction: number;
  completedFiles: number;
  totalFiles: number;
  speedMbps: number;
  activeUrl: string | null;
  activeFileLabel: string | null;
  cacheHits: number;
  networkFiles: number;
}

export class ModelByteProgressTracker {
  private readonly loadedByUrl = new Map<string, number>();
  private readonly totalByUrl = new Map<string, number>();
  private readonly completedUrls = new Set<string>();
  private readonly cacheUrls = new Set<string>();
  private readonly networkUrls = new Set<string>();
  private readonly speedSamples: Array<{ timeMs: number; networkBytes: number }> = [];
  private networkLoadedBytes = 0;
  private activeUrl: string | null = null;

  constructor(urls: readonly string[] = ALL_PRELOAD_MODEL_URLS) {
    for (const url of urls) {
      this.loadedByUrl.set(url, 0);
      this.totalByUrl.set(url, getKnownModelBytes(url));
    }
  }

  public update(
    url: string,
    loaded: number,
    total?: number,
    meta?: AssetFetchMeta,
  ): ByteDownloadSnapshot {
    const prevTotal = this.totalByUrl.get(url) ?? getKnownModelBytes(url);
    const resolvedTotal = Math.max(prevTotal, total ?? 0, loaded);
    this.totalByUrl.set(url, resolvedTotal);

    const prevLoaded = this.loadedByUrl.get(url) ?? 0;
    const clampedLoaded = Math.max(prevLoaded, Math.min(resolvedTotal, loaded));
    const delta = Math.max(0, clampedLoaded - prevLoaded);
    this.loadedByUrl.set(url, clampedLoaded);

    if (meta?.fromCache) {
      this.cacheUrls.add(url);
    } else if (delta > 0 || meta?.fromCache === false) {
      this.networkUrls.add(url);
      this.networkLoadedBytes += delta;
      const now = performance.now();
      this.speedSamples.push({ timeMs: now, networkBytes: this.networkLoadedBytes });
      const cutoff = now - 1400;
      while (this.speedSamples.length > 2 && this.speedSamples[0].timeMs < cutoff) {
        this.speedSamples.shift();
      }
    }

    if (clampedLoaded >= resolvedTotal && resolvedTotal > 0) {
      this.completedUrls.add(url);
      if (this.activeUrl === url) {
        this.activeUrl = null;
      }
    } else {
      this.activeUrl = url;
    }

    return this.getSnapshot();
  }

  public complete(url: string, meta?: AssetFetchMeta): ByteDownloadSnapshot {
    const total = this.totalByUrl.get(url) ?? getKnownModelBytes(url);
    return this.update(url, total, total, meta);
  }

  private computeSpeedMbps(): number {
    if (this.speedSamples.length < 2) return 0;
    const first = this.speedSamples[0];
    const last = this.speedSamples[this.speedSamples.length - 1];
    const dtSec = (last.timeMs - first.timeMs) / 1000;
    if (dtSec < 0.08) return 0;
    const dBytes = Math.max(0, last.networkBytes - first.networkBytes);
    return bytesToMb(dBytes) / dtSec;
  }

  public getSnapshot(): ByteDownloadSnapshot {
    let loadedBytes = 0;
    let totalBytes = 0;
    for (const [url, total] of this.totalByUrl.entries()) {
      totalBytes += total;
      loadedBytes += Math.min(total, this.loadedByUrl.get(url) ?? 0);
    }
    const safeTotal = Math.max(1, totalBytes);
    return {
      loadedBytes,
      totalBytes: safeTotal,
      loadedMb: bytesToMb(loadedBytes),
      totalMb: bytesToMb(safeTotal),
      fraction: Math.min(1, Math.max(0, loadedBytes / safeTotal)),
      completedFiles: this.completedUrls.size,
      totalFiles: this.totalByUrl.size,
      speedMbps: this.computeSpeedMbps(),
      activeUrl: this.activeUrl,
      activeFileLabel: this.activeUrl ? getModelDisplayLabel(this.activeUrl) : null,
      cacheHits: this.cacheUrls.size,
      networkFiles: this.networkUrls.size,
    };
  }
}

async function openPatchCacheSafe(): Promise<Cache | null> {
  if (typeof window === 'undefined' || !('caches' in window)) return null;
  try {
    return await window.caches.open(PATCH_CACHE_NAME);
  } catch {
    return null;
  }
}

const MAX_CONCURRENT_NETWORK_DOWNLOADS = 3;
const MAX_DOWNLOAD_ATTEMPTS = 4;
const CHUNK_STALL_TIMEOUT_MS = 25_000;

let activeNetworkDownloads = 0;
const networkDownloadQueue: Array<() => void> = [];
const inFlightNetworkFetches = new Map<string, Promise<ArrayBuffer>>();

function acquireNetworkDownloadSlot(): Promise<void> {
  if (activeNetworkDownloads < MAX_CONCURRENT_NETWORK_DOWNLOADS) {
    activeNetworkDownloads += 1;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    networkDownloadQueue.push(() => {
      activeNetworkDownloads += 1;
      resolve();
    });
  });
}

function releaseNetworkDownloadSlot(): void {
  activeNetworkDownloads = Math.max(0, activeNetworkDownloads - 1);
  const next = networkDownloadQueue.shift();
  if (next) next();
}

function waitMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readResponseBufferWithProgress(
  res: Response,
  expectedTotal: number,
  abortController: AbortController,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  if (!res.body) {
    const buf = await res.arrayBuffer();
    const finalTotal = Math.max(expectedTotal, buf.byteLength);
    onBytes?.(finalTotal, finalTotal, { fromCache: false });
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  let lastEmitAt = 0;
  let stallTimer: ReturnType<typeof setTimeout> | null = null;

  const resetStallTimer = () => {
    if (stallTimer !== null) clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      abortController.abort(new Error('Download stalled'));
    }, CHUNK_STALL_TIMEOUT_MS);
  };

  onBytes?.(0, expectedTotal, { fromCache: false });
  resetStallTimer();

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      resetStallTimer();
      if (!value) continue;
      chunks.push(value);
      loaded += value.byteLength;

      const now = performance.now();
      if (now - lastEmitAt >= 45) {
        lastEmitAt = now;
        const reportedTotal = Math.max(expectedTotal, loaded);
        onBytes?.(loaded, reportedTotal, { fromCache: false });
      }
    }
  } finally {
    if (stallTimer !== null) clearTimeout(stallTimer);
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
  }

  const merged = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const finalTotal = Math.max(expectedTotal, loaded);
  onBytes?.(finalTotal, finalTotal, { fromCache: false });
  return merged.buffer;
}

async function fetchSingleAttempt(
  fetchUrl: string,
  logicalUrl: string,
  fallbackBytes: number,
  attempt: number,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  const abortController = new AbortController();
  const fileName = getAssetFileName(logicalUrl);
  const connectTimer = setTimeout(() => {
    abortController.abort(new Error(`หมดเวลาการเชื่อมต่อ (${fileName})`));
  }, CHUNK_STALL_TIMEOUT_MS);

  let res: Response;
  try {
    res = await fetch(fetchUrl, {
      mode: 'cors',
      signal: abortController.signal,
      cache: forceReloadNextPass || attempt > 0 ? 'reload' : 'default',
    });
  } finally {
    clearTimeout(connectTimer);
  }

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} ${res.statusText || 'Error'} จาก ${fetchUrl}`);
  }

  const headerLen = Number(res.headers.get('content-length') ?? '0');
  const isCompressed = Boolean(res.headers.get('content-encoding'));
  const expectedTotal =
    !isCompressed && Number.isFinite(headerLen) && headerLen > 0
      ? headerLen
      : fallbackBytes;

  try {
    if (attempt >= MAX_DOWNLOAD_ATTEMPTS - 1) {
      const buf = await res.arrayBuffer();
      const finalTotal = Math.max(expectedTotal, buf.byteLength);
      onBytes?.(finalTotal, finalTotal, { fromCache: false });
      return buf;
    }
    return await readResponseBufferWithProgress(res, expectedTotal, abortController, onBytes);
  } catch (err) {
    abortController.abort();
    throw err;
  }
}

export async function fetchArrayBufferWithProgress(
  logicalUrl: string,
  onBytes?: (loaded: number, total: number, meta?: AssetFetchMeta) => void,
): Promise<ArrayBuffer> {
  const fallbackBytes = getKnownModelBytes(logicalUrl);
  const cache = await openPatchCacheSafe();

  if (cache && !forceReloadNextPass) {
    try {
      const cachedRes = await cache.match(logicalUrl);
      if (cachedRes && cachedRes.ok) {
        const cachedVer = cachedRes.headers.get('X-Patch-Version');
        const cachedBuf = await cachedRes.arrayBuffer();
        if (cachedBuf.byteLength > 0 && cachedVer === PATCH_VERSION) {
          clearAssetFailure(logicalUrl);
          const finalTotal = Math.max(fallbackBytes, cachedBuf.byteLength);
          onBytes?.(finalTotal, finalTotal, { fromCache: true });
          return cachedBuf;
        }
        await cache.delete(logicalUrl).catch(() => {});
      }
    } catch {
      // Fall through to GitHub network fetch if Cache match fails
    }
  }

  const existingInFlight = inFlightNetworkFetches.get(logicalUrl);
  if (existingInFlight) {
    const buf = await existingInFlight;
    const finalTotal = Math.max(fallbackBytes, buf.byteLength);
    onBytes?.(finalTotal, finalTotal, { fromCache: true });
    return buf;
  }

  const candidateUrls = getAssetCandidateUrls(logicalUrl);
  const fileName = getAssetFileName(logicalUrl);

  const transferPromise = (async (): Promise<ArrayBuffer> => {
    await acquireNetworkDownloadSlot();
    try {
      let lastError: unknown = null;
      let lastUrl = candidateUrls[0] ?? logicalUrl;
      for (let attempt = 0; attempt < MAX_DOWNLOAD_ATTEMPTS; attempt++) {
        const fetchUrl = candidateUrls[attempt % candidateUrls.length] ?? logicalUrl;
        lastUrl = fetchUrl;
        try {
          const buffer = await fetchSingleAttempt(
            fetchUrl,
            logicalUrl,
            fallbackBytes,
            attempt,
            onBytes,
          );
          if (buffer.byteLength <= 0) {
            throw new Error(`ไฟล์ว่างเปล่า (0 bytes)`);
          }
          clearAssetFailure(logicalUrl);
          if (cache) {
            try {
              await cache.put(
                logicalUrl,
                new Response(buffer.slice(0), {
                  status: 200,
                  headers: {
                    'Content-Type': 'model/gltf-binary',
                    'Content-Length': String(buffer.byteLength),
                    'X-Patch-Version': PATCH_VERSION,
                  },
                }),
              );
            } catch {
              // Ignore cache storage quota errors so gameplay continues
            }
          }
          return buffer;
        } catch (err) {
          lastError = err;
          if (attempt < MAX_DOWNLOAD_ATTEMPTS - 1) {
            await waitMs(350 * Math.pow(2, attempt));
          }
        }
      }
      const reason =
        lastError instanceof Error ? lastError.message : 'ไม่สามารถเชื่อมต่อ GitHub / jsDelivr CDN';
      reportAssetFailure({
        logicalPath: logicalUrl,
        url: lastUrl,
        category: 'model',
        fileName,
        reason,
      });
      throw new Error(`โหลดไฟล์ ${fileName} ไม่สำเร็จ: ${reason}`);
    } finally {
      releaseNetworkDownloadSlot();
      inFlightNetworkFetches.delete(logicalUrl);
    }
  })();

  inFlightNetworkFetches.set(logicalUrl, transferPromise);
  return transferPromise;
}

export function parseGlbArrayBuffer(
  loader: GLTFLoader,
  buffer: ArrayBuffer,
  resourcePath = '',
): Promise<GLTF> {
  return new Promise<GLTF>((resolve, reject) => {
    loader.parse(buffer, resourcePath, resolve, reject);
  });
}
