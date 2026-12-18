import React, { useEffect, useState } from 'react';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import {
  type AssetLoadFailure,
  clearAllAssetFailures,
  subscribeAssetFailures,
} from '../config/assetManifest';

interface AssetFailureBannerProps {
  onRetry?: () => void;
  compact?: boolean;
}

export const AssetFailureBanner: React.FC<AssetFailureBannerProps> = ({
  onRetry,
  compact = false,
}) => {
  const [failures, setFailures] = useState<AssetLoadFailure[]>([]);

  useEffect(() => subscribeAssetFailures(setFailures), []);

  if (failures.length === 0) return null;

  return (
    <div
      role="alert"
      className={`pointer-events-auto rounded-xl border border-rose-400/75 bg-stone-950/95 text-rose-100 shadow-[0_12px_32px_rgba(0,0,0,0.9)] ${
        compact ? 'max-w-[min(92vw,380px)] p-2.5 text-[11px]' : 'w-full max-w-md p-3 text-xs'
      }`}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1.5 font-extrabold text-rose-300">
          <AlertTriangle className="h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
          <span>พบไฟล์ที่โหลดไม่สำเร็จ ({failures.length} ไฟล์)</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1 rounded border border-amber-300/50 bg-amber-950/70 px-1.5 py-0.5 text-[10px] font-bold text-amber-200 hover:bg-amber-900/80"
            >
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>ลองใหม่</span>
            </button>
          )}
          <button
            type="button"
            onClick={clearAllAssetFailures}
            aria-label="ปิดรายการแจ้งเตือนไฟล์"
            className="rounded border border-rose-400/35 bg-rose-950/70 p-0.5 text-rose-200 hover:bg-rose-900/80"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <ul className="mt-2 max-h-28 space-y-1 overflow-y-auto pr-1 text-[10.5px]">
        {failures.map((item) => (
          <li
            key={item.logicalPath}
            className="rounded border border-rose-500/25 bg-black/45 px-2 py-1 leading-snug"
          >
            <div className="font-bold text-amber-200">
              • {item.fileName}{' '}
              <span className="text-[9.5px] font-normal text-rose-300/80">
                [{item.category}]
              </span>
            </div>
            <div className="break-words text-[10px] text-rose-200/90">สาเหตุ: {item.reason}</div>
          </li>
        ))}
      </ul>
    </div>
  );
};
