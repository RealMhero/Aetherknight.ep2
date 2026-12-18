import React, { useEffect, useState } from 'react';
import {
  ASSASSIN_EQUIP_SHEET_URL,
  ASSASSIN_SKILL_SHEET_URL,
  ASSASSIN_WOLF_SKILL_SHEET_URL,
} from '../config/assetManifest';
import type { ArmorSetTier } from '../game/progression';

export const DUAL_SWORDS_SKILL_SHEET_URL =
  '/src/assets/images/skill_icons_dual_swords_1797192189290.jpg';
export const ELF_SET_SHEET_URLS: Record<ArmorSetTier, string> = {
  lv1: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhz32n8H7bPGBCnv1KpoCncSxBp4rjkIjG42sjpu5retzejdbikd6JvzIag5YSBw9MA3SUh67H4lEvF9wtOHpwDpY19VTNzjq5AltUzhMdlc2hRQpVdtVwrxe5LkX7jdrEfR8-pOPtNsRuKnlB0knuxE2igBWlrTfASUx1Ye0LVAnKYJkRXp6H9IOEeCIry/s2304/4438.png',
  lv10: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgrGlhZ8cWi3WonhTWRp-OTZUl3gQ1FUfaQTitA_nf8ymXIOKmAC6H_Kt29GgHB2sAnws5-rWRg0YVnWaWSCS155Cuku1rlbeJSMb3G7vqLFH1L2H8pjf9bF_0JA7lEH40EnkNm0PEnA5RsDjE1ZIpxYwRg15Zxn2Xy9ZegxYBoITa53Ws1kerOaToUEBiI/s2304/4437.png',
  lv20: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEg0NIAW3sWCXW4qG-u_8vvbT3ewnrWcU7Fgtu_Xh41rXf64Ho3Ij0xQV4vDIaqtUYOS_9rOdEUkpu6G0kDdpTl36DoUnXk4018jo_v-CeJ4mVF1GkSSmdSnXuAT6Hw4hEjKMv_RBi9weK4hXAtETIT5mKlXlXaVWw_8q0gHpz02ZejVU_KACqq4o0p5TEn9/s2304/4439.png',
  lv30: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjHL73wLQgwfd5EieLerpVnWX-HDAX2EZJ9RrSfAAxLNZQPVqIN4SNik5MC41sRaOpS-i_21dB71ZyrNocu4f7JQWwO-r4BSFO2cugRSDQHOj1OWHh6emOPfeuOCjZDIlI1NwB0tASPHQXizVvWcFHEKrV20L_zhc_Uvs55xZ3JkAwIC_1BVCOPB8MMzPv4/s2304/4436.png',
  lv40: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEh6aWao6fJcA27moKs792eAboZU4OTAuxmJWFrgpSGZPtxVt260eutKHj9kPEiEHgWCTxd6qLDzckPCgq_dXwP3wMP1sTdWwgBtqIkutR-SZ1tzNAHrj_0eEy67MspscPsHbnmk24pjE7ipV33j_y13gNflQH7wLGLd8c53TPC-ZkShhSOPtl08jpslHykw/s2304/4435.png',
  lv50: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjMwaHSqKeWiQgphElpwLk-6PCySvGHN-n0CMgXFO3TJwomrlz04AAmKMcNTV1Jv0K03zgKuK3WDZ1RFRskT05QPX18p2D5k-UxIZCfNXoDQcDdK06bBq5VMWGkX4kbGYZOd8jXWNnsRN9GOu7WMXWbe1c6CJc5spbVetuhsM_P4asVhUoTI-h5XHCU3aH-/s2304/4434.png',
};
export const BOW_ICONS_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgSNA6LKNEEQpIXPsouE3VSsS8_MuXeL_RO_R4y-rJn8T9Jq6btLUR2lFlA634aRtEn2ZhUq7uvOkKN0Oa8aJSRNrJBu4rPCnvPN_I4XU5X9YJvvUd3XT9SCzLibGsfa2a3hUX385GP0-n23s28o9CKNyyJYjSFEGiDKfgrhVp9bNvgoXd5CN3ZMtwnGYiQ/s2496/3756.png';
export const ELF_BOW_SKILL_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEj596PkRM3xQ0EP8sZRenC9263d2y-Z9RcLZGZn3YBCVkiEdwsaAqTZZ3pnL4jShL1SwqkSX-ooT4VPSUHdyMCbqo4btL_D7uLQsX-XAt1bjnkwr5rF5jMGVvHvf3c4zNoZp8Y90CN0edLAcsEVkDo2YglxqPGwp4DEhyFq_kfqHj3DaAuFDcJ1dtNtcWfv/s1344/4448.png';
export const SERAPH_SKILL_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhWk87ASOixrvwB63mHoH5RxNVFu0l-bEpuuvnIFfRBCoJAtBLVnl3kpvyYPOY10g1mN5wruRIBQXxyowkEb8N8X7TKj_auKA1y4KOwJ-ALTmc1CQKw9tH_977vtTf09eb35h4fPCy-JN6Cm651o_c8MlEWC9QlVsvXJMsEP3IboKfU24Mu7KtnmWU_RbR9/s2304/4453.png';
export const MAGE_ORB_SKILL_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjjOLdotfiDm_tV6yyS0ysxn5V21o9J1mAXIAcRpUV-ksjF2b6CKrNAmBk89_cGGWF-T7mH-a8boDLdQc2cqGlZxszLULWkM4vQzcMEl1YoiyLfS3VHsSFLr3Cxp5WNE46PnOrYp1cIRViyIbScUJx4JQMH5Mf_HnmWWzkNUxhZXL1zzffnued7rN4zuXGD/s2048/4712.png';
export const ORB_ICONS_SHEET_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhE2jQ5JHbU_5to59ia6GaFKTNmrpFyNqlP90j8kr-wOsSIIDrVYGRKFqJsxaZbY1n8mT1ho_s0nm__F6KOoGKNOx9udmI54QetPW7TzLzGsD1iYhrv7-oCWTQ-v2IC5jX8KDqJsLh3TLankGZGTYAG_Gq3IgnNCrJ7jS0Fya3keoECWIKvgIgbVFYE1jXK/s2496/4792.png';
export const MAGE_SET_SHEET_URLS: Record<ArmorSetTier, string> = {
  lv1: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgc3SLj7yp6ukkC4sp78kUzodn4Sny3HyQW8hS5-44T0yNc-02ii-ihQgI8grIE9feY0ZQJ7rJpT1pGHzlfkPrPF4UUxNbt6vCkMy8kIA4gFCwpi6vBiy4Z4yFDK0X1x1_0hesCGOuWWRQALBAtJFC-4d31eGrSK6ow1_FfjC7Y0onwTooTzlfTRYs7HrzR/s2048/4787.png',
  lv10: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEiCLW8dmTvkZRVb3m_SqDBW3CrJ7mw28TNoxLYXp1uoKHUFm7PlQTUrt57Hm3DKNm4V7hFSOq0EFUgESJ-xZxYLESBNypyAM4wcN3JyzUqXAOn_e9tNI5y1QROEZiHkNmWjQbBXQeESKe1p0YgwsOKUQ1fCT4JTYkXn3y8X3wvtLu49kFFKvfNiNa-Yi36f/s1024/4786.png',
  lv20: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjlv0wGT_MpTBvdoCVicWNyJ9Zta3_1c55QMeDO4IANLTFNffAUtzJhEBpNN9_UO_6X-PUCYK-Xs7m7KpKcB_qug1Vo0PzWPTVnnbM36htLHzkjzPaQKS-GAD9ZRhE8vD6M6MSuvM_rCObe5z35NIushh07uI9fXtxeC4qS57nPhUTu6zMTob84oaBZ3xGl/s2048/4790.png',
  lv30: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEitWUw7qDor7XVF-B0zaDxmzYpW5i1ZnqSVncHOef42CnUHMgIodOM0Emu1HQdGeyuBvQ5UhVkXPs0QKuXaXaEhrVaOlpGHsVV7fCqONy9XaMQQP_BGm7rEfJLp8A41KLstIs2FYCN-G7OoJMARD-p0cVp3AFizfYXro1IQZeoWMlDOwyABppKS4boyV4o7/s2048/4788.png',
  lv40: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEgLpHyW96w-7ZIghE3NO6o3rr5QW_ldN1HaQWxSr960Z-dz6dvw_dgzmOkBnIm6GeIcG7IcMzw1ONc0MRK_O3H6D5kf-0zwuPK_XHRESC7i9hGxikxNzu1_6x3TTj_eWzAgGnj7L2PKDIcb_iU5PknZtoCvsfHxYoepPB3NZuAAfRZQ3ThMyNoXPG2xh8pA/s2048/4791.png',
  lv50: 'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEhirbWXnlWVFys4VUQZHGbehJaB4qMptLgBOrwh4R1pBNtgnLoncA5cWiIo37p4EBmkPII8Cijjcs6-Co5CQ-TeYg7gAi77JCBbKAzQnCPsqUd9G2Mtryv0-W7TUcCaNoE8Cmm23N_F12YCW3er-CKZtrba6iuPKgqtqQ7KMgA0gUSCEv24VoMJQw-5y0HZ/s2048/4789.png',
};

export type SheetBackgroundMode = 'dark' | 'light' | 'alpha';

export interface SpriteIconSpec {
  sheetUrl: string;
  cols: number;
  rows: number;
  index: number;
  bgMode: SheetBackgroundMode;
  autoGridByAspect?: boolean;
  fallbackImageUrl?: string;
  padRatio?: number;
  insetCropRatio?: number;
  cellBottomCropRatio?: number;
  colXRanges?: ReadonlyArray<readonly [number, number]>;
  rowYRanges?: ReadonlyArray<readonly [number, number]>;
}

const processedIconCache = new Map<string, string>();
const inFlightSheetJobs = new Map<string, Promise<string[]>>();

function makeSpecCacheKey(spec: SpriteIconSpec, index: number): string {
  const pad = spec.padRatio ?? 0.08;
  const inset = spec.insetCropRatio ?? 0;
  const bottomCrop = spec.cellBottomCropRatio ?? 0;
  const colRanges = spec.colXRanges ? spec.colXRanges.map((r) => `${r[0]}:${r[1]}`).join(',') : '';
  const rowRanges = spec.rowYRanges ? spec.rowYRanges.map((r) => `${r[0]}:${r[1]}`).join(',') : '';
  return `${spec.sheetUrl}|${spec.cols}x${spec.rows}|${spec.bgMode}|p${pad}|i${inset}|b${bottomCrop}|c${colRanges}|r${rowRanges}|${index}`;
}

function loadCorsImage(url: string, withCors: boolean): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (withCors) {
      img.crossOrigin = 'anonymous';
    }
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite sheet: ${url}`));
    img.src = url;
  });
}

function isBackgroundPixel(
  r: number,
  g: number,
  b: number,
  a: number,
  mode: SheetBackgroundMode,
): { bg: boolean; softFactor: number } {
  if (a <= 12) return { bg: true, softFactor: 0 };
  if (mode === 'alpha') {
    return { bg: false, softFactor: 1 };
  }
  if (mode === 'dark') {
    const maxCh = Math.max(r, g, b);
    const luma = 0.299 * r + 0.587 * g + 0.114 * b;
    if (maxCh <= 24 && luma <= 20) return { bg: true, softFactor: 0 };
    if (maxCh <= 46 && luma <= 38) {
      const t = (luma - 18) / 20;
      return { bg: false, softFactor: Math.max(0, Math.min(1, t)) };
    }
    return { bg: false, softFactor: 1 };
  }

  // Light / white / neutral cream background removal
  const minCh = Math.min(r, g, b);
  const spread = Math.max(r, g, b) - minCh;
  if (minCh >= 232 && spread <= 22) return { bg: true, softFactor: 0 };
  if (minCh >= 205 && spread <= 28) {
    const t = (232 - minCh) / 27;
    return { bg: false, softFactor: Math.max(0, Math.min(1, t)) };
  }
  return { bg: false, softFactor: 1 };
}

function floodFillRemoveBackground(
  imageData: ImageData,
  mode: SheetBackgroundMode,
): ImageData {
  const { width, height, data } = imageData;
  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const enqueueIfBg = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const p = y * width + x;
    if (visited[p]) return;
    const off = p * 4;
    const check = isBackgroundPixel(data[off], data[off + 1], data[off + 2], data[off + 3], mode);
    if (check.bg) {
      visited[p] = 1;
      queue[tail++] = p;
    }
  };

  // Seed flood-fill from all 4 outer edges of each cell
  for (let x = 0; x < width; x++) {
    enqueueIfBg(x, 0);
    enqueueIfBg(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueueIfBg(0, y);
    enqueueIfBg(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const off = p * 4;
    data[off + 3] = 0;

    const x = p % width;
    const y = (p - x) / width;
    enqueueIfBg(x - 1, y);
    enqueueIfBg(x + 1, y);
    enqueueIfBg(x, y - 1);
    enqueueIfBg(x, y + 1);
  }

  // Soft radial edge feather on 1px halo pixels bordering transparent background
  const softMap = new Uint8Array(total);
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const p = y * width + x;
      if (visited[p]) continue;
      const off = p * 4;
      const check = isBackgroundPixel(
        data[off],
        data[off + 1],
        data[off + 2],
        data[off + 3],
        mode,
      );
      if (check.softFactor < 1) {
        const hasBgNeighbor =
          visited[p - 1] || visited[p + 1] || visited[p - width] || visited[p + width];
        if (hasBgNeighbor) {
          softMap[p] = Math.round(data[off + 3] * check.softFactor);
        }
      }
    }
  }

  for (let p = 0; p < total; p++) {
    if (softMap[p] > 0) {
      data[p * 4 + 3] = softMap[p];
    }
  }

  return imageData;
}

function cropTrimTransparentCell(
  srcCanvas: HTMLCanvasElement,
  targetSize = 192,
  padRatio = 0.08,
  insetCropRatio = 0,
): string {
  const ctx = srcCanvas.getContext('2d');
  if (!ctx) return srcCanvas.toDataURL('image/png');
  const { width, height } = srcCanvas;
  const imgData = ctx.getImageData(0, 0, width, height);
  const { data } = imgData;

  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > 24) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = targetSize;
  outCanvas.height = targetSize;
  const outCtx = outCanvas.getContext('2d');
  if (!outCtx) return srcCanvas.toDataURL('image/png');

  if (maxX < minX || maxY < minY) {
    outCtx.drawImage(srcCanvas, 0, 0, targetSize, targetSize);
    return outCanvas.toDataURL('image/png');
  }

  const rawW = Math.max(1, maxX - minX + 1);
  const rawH = Math.max(1, maxY - minY + 1);
  const insetX = insetCropRatio > 0 ? Math.floor(rawW * insetCropRatio) : 0;
  const insetY = insetCropRatio > 0 ? Math.floor(rawH * insetCropRatio) : 0;
  const cropX = Math.min(maxX, minX + insetX);
  const cropY = Math.min(maxY, minY + insetY);
  const cropW = Math.max(1, rawW - insetX * 2);
  const cropH = Math.max(1, rawH - insetY * 2);

  const pad = targetSize * Math.max(0, Math.min(0.25, padRatio));
  const maxSpan = targetSize - pad * 2;
  const scale = padRatio === 0 ? Math.max(maxSpan / cropW, maxSpan / cropH) : Math.min(maxSpan / cropW, maxSpan / cropH);
  const drawW = cropW * scale;
  const drawH = cropH * scale;
  const dx = (targetSize - drawW) * 0.5;
  const dy = (targetSize - drawH) * 0.5;

  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(srcCanvas, cropX, cropY, cropW, cropH, dx, dy, drawW, drawH);
  return outCanvas.toDataURL('image/png');
}

async function sliceAndCleanSheet(spec: SpriteIconSpec): Promise<string[]> {
  const pad = spec.padRatio ?? 0.08;
  const inset = spec.insetCropRatio ?? 0;
  const bottomCrop = Math.max(0, Math.min(0.45, spec.cellBottomCropRatio ?? 0));
  const colRanges = spec.colXRanges ? spec.colXRanges.map((r) => `${r[0]}:${r[1]}`).join(',') : '';
  const rowRanges = spec.rowYRanges ? spec.rowYRanges.map((r) => `${r[0]}:${r[1]}`).join(',') : '';
  const jobKey = `${spec.sheetUrl}|${spec.cols}x${spec.rows}|${spec.bgMode}|p${pad}|i${inset}|b${bottomCrop}|c${colRanges}|r${rowRanges}`;
  const existing = inFlightSheetJobs.get(jobKey);
  if (existing) return existing;

  const job = (async () => {
    const img = await loadCorsImage(spec.sheetUrl, true);
    const natW = img.naturalWidth;
    const natH = img.naturalHeight;
    let cols = spec.cols;
    let rows = spec.rows;
    if (spec.autoGridByAspect && natH > 0) {
      const ratio = natW / natH;
      if (ratio >= 3.2) {
        cols = 6;
        rows = 1;
      } else if (ratio >= 1.2) {
        cols = 3;
        rows = 2;
      } else {
        cols = 2;
        rows = 3;
      }
    }

    const totalCells = cols * rows;
    const defaultCellW = Math.floor(natW / cols);
    const defaultCellH = Math.floor(natH / rows);
    if (defaultCellW <= 4 || defaultCellH <= 4) {
      throw new Error('Sprite sheet dimensions too small to slice');
    }

    const cellCanvas = document.createElement('canvas');
    cellCanvas.width = defaultCellW;
    cellCanvas.height = defaultCellH;
    const cellCtx = cellCanvas.getContext('2d', { willReadFrequently: true });
    if (!cellCtx) {
      throw new Error('2D canvas unavailable');
    }

    const urls: string[] = [];
    for (let idx = 0; idx < totalCells; idx++) {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const customCol = spec.colXRanges?.[col];
      const srcX = customCol ? Math.max(0, Math.floor(natW * customCol[0])) : col * defaultCellW;
      const srcW = customCol
        ? Math.max(4, Math.min(natW - srcX, Math.floor(natW * customCol[1]) - srcX))
        : defaultCellW;
      const customRow = spec.rowYRanges?.[row];
      const srcY = customRow ? Math.max(0, Math.floor(natH * customRow[0])) : row * defaultCellH;
      const rawCellH = customRow
        ? Math.max(4, Math.min(natH - srcY, Math.floor(natH * customRow[1]) - srcY))
        : defaultCellH;
      const srcH = Math.max(4, Math.floor(rawCellH * (1 - bottomCrop)));
      if (cellCanvas.width !== srcW || cellCanvas.height !== srcH) {
        cellCanvas.width = srcW;
        cellCanvas.height = srcH;
      }
      cellCtx.clearRect(0, 0, srcW, srcH);
      cellCtx.drawImage(
        img,
        srcX,
        srcY,
        srcW,
        srcH,
        0,
        0,
        srcW,
        srcH,
      );
      const raw = cellCtx.getImageData(0, 0, srcW, srcH);
      floodFillRemoveBackground(raw, spec.bgMode);
      cellCtx.putImageData(raw, 0, 0);
      const cleanDataUrl = cropTrimTransparentCell(
        cellCanvas,
        192,
        spec.padRatio ?? 0.08,
        spec.insetCropRatio ?? 0,
      );
      urls.push(cleanDataUrl);
      processedIconCache.set(makeSpecCacheKey(spec, idx), cleanDataUrl);
    }
    return urls;
  })().catch((err) => {
    inFlightSheetJobs.delete(jobKey);
    throw err;
  });

  inFlightSheetJobs.set(jobKey, job);
  return job;
}

export async function getProcessedSpriteIconUrl(spec: SpriteIconSpec): Promise<string> {
  const key = makeSpecCacheKey(spec, spec.index);
  const cached = processedIconCache.get(key);
  if (cached) return cached;
  const list = await sliceAndCleanSheet(spec);
  return list[spec.index] ?? list[0] ?? '';
}

const TIER_TO_INDEX: Record<ArmorSetTier, number> = {
  lv1: 0,
  lv10: 1,
  lv20: 2,
  lv30: 3,
  lv40: 4,
  lv50: 5,
};

export function getDualSwordSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: DUAL_SWORDS_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
  };
}

export function getElfBowSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: ELF_BOW_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
    insetCropRatio: 0.075,
  };
}

export function getSeraphSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(7, Math.floor(slotIndex)));
  return {
    sheetUrl: SERAPH_SKILL_SHEET_URL,
    cols: 4,
    rows: 2,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0,
    insetCropRatio: 0.06,
  };
}

export function getMageOrbSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: MAGE_ORB_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'light',
    padRatio: 0.02,
    insetCropRatio: 0.03,
    cellBottomCropRatio: 0.175,
  };
}

const MAGE_SERAPH_ICON_MAP = [3, 5, 6, 8] as const;

export function getMageSeraphSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(3, Math.floor(slotIndex)));
  return getMageOrbSkillIconSpec(MAGE_SERAPH_ICON_MAP[clamped] ?? 8);
}

const ASSASSIN_SKILL_COL_X_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0669, 0.2866],
  [0.3906, 0.6104],
  [0.7139, 0.9331],
];

const ASSASSIN_SKILL_ROW_Y_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0679, 0.2881],
  [0.3916, 0.6118],
  [0.7148, 0.9346],
];

export function getAssassinSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(8, Math.floor(slotIndex)));
  return {
    sheetUrl: ASSASSIN_SKILL_SHEET_URL,
    cols: 3,
    rows: 3,
    index: clamped,
    bgMode: 'alpha',
    padRatio: 0,
    insetCropRatio: 0.02,
    colXRanges: ASSASSIN_SKILL_COL_X_RANGES,
    rowYRanges: ASSASSIN_SKILL_ROW_Y_RANGES,
  };
}

export function getAssassinWolfSkillIconSpec(slotIndex: number): SpriteIconSpec {
  const clamped = Math.max(0, Math.min(3, Math.floor(slotIndex)));
  return {
    sheetUrl: ASSASSIN_WOLF_SKILL_SHEET_URL,
    cols: 2,
    rows: 2,
    index: clamped,
    bgMode: 'dark',
    padRatio: 0.02,
    insetCropRatio: 0.04,
  };
}

const ELF_PIECE_INDEX: Record<'helm' | 'armor' | 'arms' | 'boots', number> = {
  helm: 0,
  armor: 1,
  arms: 2,
  boots: 3,
};

const ELF_SET_COL_X_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.120, 0.444],
  [0.556, 0.878],
];

const ELF_SET_ROW_Y_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.042, 0.475],
  [0.527, 0.957],
];

export function getElfPieceIconSpec(
  piece: 'helm' | 'armor' | 'arms' | 'boots',
  tier: ArmorSetTier,
): SpriteIconSpec {
  return {
    sheetUrl: ELF_SET_SHEET_URLS[tier] ?? ELF_SET_SHEET_URLS.lv1,
    cols: 2,
    rows: 2,
    index: ELF_PIECE_INDEX[piece] ?? 1,
    bgMode: 'light',
    padRatio: 0,
    insetCropRatio: 0.095,
    colXRanges: ELF_SET_COL_X_RANGES,
    rowYRanges: ELF_SET_ROW_Y_RANGES,
    fallbackImageUrl: `/ui/sets/${tier}_${piece}.webp`,
  };
}

export function getElfArmorIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return getElfPieceIconSpec('armor', tier);
}

export function getElfHelmIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return getElfPieceIconSpec('helm', tier);
}

export function getElfArmsIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return getElfPieceIconSpec('arms', tier);
}

export function getElfBootsIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return getElfPieceIconSpec('boots', tier);
}

const MAGE_SET_ROW_Y_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.106, 0.548],
  [0.550, 0.988],
];

export function getMagePieceIconSpec(
  piece: 'helm' | 'armor' | 'arms' | 'boots',
  tier: ArmorSetTier,
): SpriteIconSpec {
  return {
    sheetUrl: MAGE_SET_SHEET_URLS[tier] ?? MAGE_SET_SHEET_URLS.lv1,
    cols: 2,
    rows: 2,
    index: ELF_PIECE_INDEX[piece] ?? 1,
    bgMode: 'light',
    padRatio: 0.02,
    rowYRanges: MAGE_SET_ROW_Y_RANGES,
  };
}

export function getBowIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  const legacyPrefix =
    tier === 'lv1' || tier === 'lv10'
      ? 'starter'
      : tier === 'lv20' || tier === 'lv30'
        ? 'kings1'
        : 'kings2';
  return {
    sheetUrl: BOW_ICONS_SHEET_URL,
    cols: 3,
    rows: 2,
    index: TIER_TO_INDEX[tier] ?? 0,
    bgMode: 'light',
    autoGridByAspect: true,
    fallbackImageUrl: `/ui/sets/${legacyPrefix}_bow.webp`,
  };
}

const ORB_COL_X_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0569, 0.3149],
  [0.3702, 0.6294],
  [0.6831, 0.9447],
];

const ORB_ROW_Y_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0493, 0.4417],
  [0.5258, 0.9327],
];

export function getOrbIconSpec(tier: ArmorSetTier): SpriteIconSpec {
  return {
    sheetUrl: ORB_ICONS_SHEET_URL,
    cols: 3,
    rows: 2,
    index: TIER_TO_INDEX[tier] ?? 0,
    bgMode: 'dark',
    padRatio: 0,
    insetCropRatio: 0.045,
    colXRanges: ORB_COL_X_RANGES,
    rowYRanges: ORB_ROW_Y_RANGES,
  };
}

const ASSASSIN_PIECE_ROW: Record<'helm' | 'armor' | 'arms' | 'boots' | 'dagger', number> = {
  helm: 0,
  armor: 1,
  arms: 2,
  boots: 3,
  dagger: 4,
};

const ASSASSIN_EQUIP_COL_X_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0186, 0.1631],
  [0.1826, 0.3271],
  [0.3457, 0.4912],
  [0.5049, 0.6602],
  [0.6670, 0.8242],
  [0.8281, 0.9902],
];

const ASSASSIN_EQUIP_ROW_Y_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0.0488, 0.2109],
  [0.2349, 0.3965],
  [0.4204, 0.5820],
  [0.6060, 0.7676],
  [0.7915, 0.9531],
];

export function getAssassinPieceIconSpec(
  piece: 'helm' | 'armor' | 'arms' | 'boots' | 'dagger',
  tier: ArmorSetTier,
): SpriteIconSpec {
  const row = ASSASSIN_PIECE_ROW[piece] ?? 1;
  const col = TIER_TO_INDEX[tier] ?? 0;
  return {
    sheetUrl: ASSASSIN_EQUIP_SHEET_URL,
    cols: 6,
    rows: 5,
    index: row * 6 + col,
    bgMode: 'alpha',
    padRatio: 0.02,
    colXRanges: ASSASSIN_EQUIP_COL_X_RANGES,
    rowYRanges: ASSASSIN_EQUIP_ROW_Y_RANGES,
  };
}

export function preloadCustomIconSheets(): void {
  void sliceAndCleanSheet(getDualSwordSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getElfBowSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getSeraphSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getMageOrbSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getAssassinSkillIconSpec(0)).catch(() => {});
  void sliceAndCleanSheet(getAssassinWolfSkillIconSpec(0)).catch(() => {});
  for (const tier of ['lv1', 'lv10', 'lv20', 'lv30', 'lv40', 'lv50'] as const) {
    void sliceAndCleanSheet(getElfPieceIconSpec('armor', tier)).catch(() => {});
    void sliceAndCleanSheet(getMagePieceIconSpec('armor', tier)).catch(() => {});
  }
  void sliceAndCleanSheet(getAssassinPieceIconSpec('armor', 'lv1')).catch(() => {});
  void sliceAndCleanSheet(getBowIconSpec('lv1')).catch(() => {});
  void sliceAndCleanSheet(getOrbIconSpec('lv1')).catch(() => {});
}

interface ProcessedIconProps {
  spec: SpriteIconSpec;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export const ProcessedIcon: React.FC<ProcessedIconProps> = React.memo(
  ({ spec, alt, className = 'h-full w-full', fallback }) => {
    const cacheKey = makeSpecCacheKey(spec, spec.index);
    const [resolvedUrl, setResolvedUrl] = useState<string | null>(
      () => processedIconCache.get(cacheKey) ?? null,
    );
    const [failed, setFailed] = useState(false);

    useEffect(() => {
      let active = true;
      const hit = processedIconCache.get(cacheKey);
      if (hit) {
        setResolvedUrl(hit);
        setFailed(false);
        return;
      }
      setFailed(false);
      getProcessedSpriteIconUrl(spec)
        .then((url) => {
          if (active && url) {
            setResolvedUrl(url);
          }
        })
        .catch(() => {
          if (active) {
            setFailed(true);
          }
        });
      return () => {
        active = false;
      };
    }, [cacheKey, spec]);

    if (resolvedUrl) {
      return React.createElement('img', {
        src: resolvedUrl,
        alt,
        referrerPolicy: 'no-referrer',
        draggable: false,
        className: `${className} select-none object-contain`,
      });
    }

    if (failed) {
      if (fallback) {
        return React.createElement(React.Fragment, null, fallback);
      }
      // Graceful CSS grid sprite slice fallback if CORS readback is blocked
      const col = spec.index % spec.cols;
      const row = Math.floor(spec.index / spec.cols);
      const posX = spec.cols > 1 ? (col / (spec.cols - 1)) * 100 : 50;
      const posY = spec.rows > 1 ? (row / (spec.rows - 1)) * 100 : 50;
      return React.createElement('div', {
        role: 'img',
        'aria-label': alt,
        className: `${className} select-none rounded-md bg-no-repeat ${
          spec.bgMode === 'dark' ? 'mix-blend-screen' : ''
        }`,
        style: {
          backgroundImage: `url("${spec.sheetUrl}")`,
          backgroundSize: `${spec.cols * 100}% ${spec.rows * 100}%`,
          backgroundPosition: `${posX}% ${posY}%`,
        },
      });
    }

    return React.createElement('div', {
      'aria-label': alt,
      className: `${className} rounded-md bg-slate-900/55`,
    });
  },
);
