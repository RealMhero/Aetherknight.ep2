import React from 'react';
import { resolveAssetUrl } from '../../config/assetManifest';

export const BowIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.1"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
    aria-hidden="true"
  >
    <path d="M5 19C5 11.2 10.2 5 18 5" />
    <path d="M5 19L18 5" opacity="0.65" />
    <path d="M4 20L19 5" />
    <path d="M15 5H19V9" />
    <path d="M3.5 17.5L6.5 20.5" />
  </svg>
);

export const KnightCrestIcon: React.FC<{ className?: string; divine?: boolean }> = ({ className, divine }) => (
  <svg viewBox="0 0 32 36" fill="none" className={className} aria-hidden="true">
    <path
      d="M16 2L29 6.5V16.5C29 24.5 23.4 30.8 16 34C8.6 30.8 3 24.5 3 16.5V6.5L16 2Z"
      fill={divine ? 'url(#crestDivine)' : 'url(#crestGold)'}
      stroke={divine ? '#BAE6FD' : '#E6B86A'}
      strokeWidth="2"
    />
    <path d="M16 7V28M9 14H23" stroke={divine ? '#E0F2FE' : '#FDE68A'} strokeWidth="2.2" strokeLinecap="round" />
    <defs>
      <linearGradient id="crestGold" x1="16" y1="2" x2="16" y2="34" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#991B1B" />
        <stop offset="100%" stopColor="#3B0808" />
      </linearGradient>
      <linearGradient id="crestDivine" x1="16" y1="2" x2="16" y2="34" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#0369A1" />
        <stop offset="100%" stopColor="#0C1F38" />
      </linearGradient>
    </defs>
  </svg>
);

export const ORNATE_MODAL_BG_URL =
  'https://blogger.googleusercontent.com/img/b/R29vZ2xl/AVvXsEjQt-yy2fE0xNgyHKnXsPDucjVKh20cGa9YD1Ez__YsIxiO9z1fH8ExoZXrQ6Oay5FhhW9FzhEiqMNLvrnuQBjpW5-O3fFFER4zGWbfZdp8PfhXSaWQ9bM2BvE_KuLonCTcuY8g1RWGBrCt-yImfHwOneZ30NledDedOtQcT6fkkX4ZRbk2nefg4WH6QUcH/s2688/3379.png';

export const OrnateModalFrame: React.FC<{
  title: string;
  headingId?: string;
  onClose?: () => void;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}> = React.memo(({ title, headingId, onClose, className = '', bodyClassName = '', children }) => (
  <div
    className={`relative flex max-h-[92dvh] flex-col select-none drop-shadow-[0_18px_36px_rgba(0,0,0,0.92)] ${className}`}
  >
    {/* Top Ornate Cap with Banner Title & Top-Right X Rosette */}
    <div className="relative z-10 aspect-[760/139] w-full shrink-0">
      <img
        src={resolveAssetUrl('/ui/modal-top.webp')}
        alt=""
        draggable={false}
        className="pointer-events-none block h-full w-full select-none object-fill"
      />
      <div className="pointer-events-none absolute left-[31%] top-[44.5%] flex h-[22%] w-[38%] items-center justify-center px-2">
        <h2
          id={headingId}
          className="font-display truncate text-center text-[clamp(11px,1.65vw,17px)] font-extrabold tracking-wider text-stone-900 drop-shadow-[0_1px_0_rgba(255,248,225,0.65)]"
        >
          {title}
        </h2>
      </div>
      {onClose && (
        <button
          type="button"
          onClick={onClose}
          aria-label="ปิดหน้าต่าง"
          className="tactile-hud-btn absolute left-[91.2%] top-[29.5%] h-[38%] w-[7.2%] rounded-full transition-colors hover:bg-amber-300/20 hover:ring-2 hover:ring-amber-300/60 focus-visible:outline-2 focus-visible:outline-amber-300"
        />
      )}
    </div>

    {/* Seamless Tileable Middle Parchment Interior continuous with modal-top and modal-bot */}
    <div
      className={`relative z-0 -my-px min-h-0 flex-1 overflow-y-auto px-[7.6%] pb-2.5 pt-1.5 text-amber-100 ${bodyClassName}`}
      style={{
        backgroundImage: `url('${resolveAssetUrl('/ui/modal-mid.webp')}')`,
        backgroundSize: '100% auto',
        backgroundRepeat: 'repeat-y',
        backgroundPosition: 'top center',
        backgroundColor: '#24160c',
      }}
    >
      {children}
    </div>

    {/* Bottom Ornate Cap with Lions, Ruby Fleur-de-lis & Chains */}
    <div className="pointer-events-none relative z-10 aspect-[760/74] w-full shrink-0">
      <img
        src={resolveAssetUrl('/ui/modal-bot.webp')}
        alt=""
        draggable={false}
        className="block h-full w-full select-none object-fill"
      />
    </div>
  </div>
));

export function formatCountdown(totalSec: number): string {
  const m = Math.floor(totalSec / 60);
  const s = Math.max(0, totalSec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
