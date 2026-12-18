import React, { useCallback, useRef, useState } from 'react';
import { resolveAssetUrl } from '../../config/assetManifest';

interface VirtualJoystickProps {
  isDivine: boolean;
  onJoystickMove: (x: number, y: number) => void;
}

export const VirtualJoystick: React.FC<VirtualJoystickProps> = React.memo(({ isDivine, onJoystickMove }) => {
  const [joystickActive, setJoystickActive] = useState(false);
  const joystickRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLImageElement | null>(null);
  const activePointerId = useRef<number | null>(null);

  const applyKnobTransform = useCallback((dx: number, dy: number) => {
    if (knobRef.current) {
      knobRef.current.style.transform = `translate3d(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px), 0)`;
    }
  }, []);

  const updateStickFromPointer = useCallback(
    (clientX: number, clientY: number) => {
      const el = joystickRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const maxRadius = Math.max(24, rect.width * 0.285);
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;

      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxRadius) {
        dx = (dx / dist) * maxRadius;
        dy = (dy / dist) * maxRadius;
      }

      applyKnobTransform(dx, dy);
      onJoystickMove(dx / maxRadius, dy / maxRadius);
    },
    [applyKnobTransform, onJoystickMove],
  );

  const handleJoystickDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore synthetic events without active pointer capture support
      }
      activePointerId.current = e.pointerId;
      setJoystickActive(true);
      updateStickFromPointer(e.clientX, e.clientY);
    },
    [updateStickFromPointer],
  );

  const handleJoystickMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== activePointerId.current) return;
      e.stopPropagation();
      updateStickFromPointer(e.clientX, e.clientY);
    },
    [updateStickFromPointer],
  );

  const handleJoystickUp = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerId !== activePointerId.current) return;
      e.stopPropagation();
      activePointerId.current = null;
      setJoystickActive(false);
      applyKnobTransform(0, 0);
      onJoystickMove(0, 0);
    },
    [applyKnobTransform, onJoystickMove],
  );

  return (
    <div className="pointer-events-auto flex shrink-0 items-end pb-2.5 pl-2.5 sm:pb-4 sm:pl-4 landscape:pb-[clamp(8px,2.4dvh,20px)] landscape:pl-[clamp(8px,1.6vw,22px)]">
      <div
        ref={joystickRef}
        onPointerDown={handleJoystickDown}
        onPointerMove={handleJoystickMove}
        onPointerUp={handleJoystickUp}
        onPointerCancel={handleJoystickUp}
        role="slider"
        aria-label="จอยสติ๊ก"
        aria-valuenow={joystickActive ? 1 : 0}
        className={`relative aspect-[380/375] touch-none select-none transition-[opacity,transform] duration-150 drop-shadow-[0_8px_18px_rgba(0,0,0,0.85)] portrait:w-[clamp(86px,24.5vw,128px)] landscape:w-[clamp(76px,min(12.2vw,24.5dvh),160px)] ${
          joystickActive ? 'opacity-100 scale-[1.03]' : 'opacity-45 hover:opacity-65'
        } ${
          isDivine ? 'drop-shadow-[0_0_16px_rgba(56,189,248,0.45)]' : ''
        }`}
      >
        <img
          src={resolveAssetUrl('/ui/joystick-base.webp')}
          alt=""
          draggable={false}
          className="pointer-events-none block h-full w-full select-none object-contain"
        />
        <img
          ref={knobRef}
          src={resolveAssetUrl('/ui/joystick-knob.webp')}
          alt=""
          draggable={false}
          className={`pointer-events-none absolute left-1/2 top-1/2 w-[40.5%] select-none object-contain will-change-transform ${
            joystickActive
              ? 'brightness-115 drop-shadow-[0_0_10px_rgba(251,191,36,0.6)]'
              : 'transition-transform duration-150 ease-out drop-shadow-[0_3px_6px_rgba(0,0,0,0.8)]'
          }`}
          style={{ transform: 'translate3d(-50%, -50%, 0)' }}
        />
      </div>
    </div>
  );
});
