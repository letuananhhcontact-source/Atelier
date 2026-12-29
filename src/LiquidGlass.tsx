import React, { useEffect, useId, useLayoutEffect, useRef } from 'react';
import type { Mode } from './types';
import './LiquidGlass.css';

/**
 * Minimalist non-letter geometric logo for Atelier:
 * Three interlocking translucent Liquid Glass prism lenses (Chat · Work · Code)
 * refracting into a crisp 4-point luminous crystal core inside a dark obsidian squircle.
 */
export function AtelierLogo({ size = 34, tile = true }: { size?: number; tile?: boolean }) {
  const uid = useId().replace(/:/g, '');
  const bgBase = `lg-bg-${uid}`;
  const ambientTop = `lg-at-${uid}`;
  const ambientBot = `lg-ab-${uid}`;
  const rim = `lg-rim-${uid}`;
  const cyan = `lg-cy-${uid}`;
  const violet = `lg-vi-${uid}`;
  const rose = `lg-ro-${uid}`;
  const petalRim = `lg-pr-${uid}`;
  const coreGlow = `lg-cg-${uid}`;
  const lensId = `lg-lens-${uid}`;

  return (
    <svg
      className="atelier-logo-svg"
      width={size}
      height={size}
      viewBox="0 0 512 512"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgBase} x1="48" y1="28" x2="464" y2="484" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#101733" />
          <stop offset="52%" stopColor="#0A0E21" />
          <stop offset="100%" stopColor="#050712" />
        </linearGradient>
        <radialGradient id={ambientTop} cx="0.28" cy="0.20" r="0.65">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#6366F1" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#050712" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={ambientBot} cx="0.76" cy="0.82" r="0.62">
          <stop offset="0%" stopColor="#EC4899" stopOpacity="0.30" />
          <stop offset="55%" stopColor="#8B5CF6" stopOpacity="0.14" />
          <stop offset="100%" stopColor="#050712" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={rim} x1="40" y1="36" x2="472" y2="476" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" stopOpacity="0.85" />
          <stop offset="48%" stopColor="#A78BFA" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#F472B6" stopOpacity="0.78" />
        </linearGradient>
        <linearGradient id={cyan} x1="-36" y1="-156" x2="42" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#A5F3FC" stopOpacity="0.98" />
          <stop offset="44%" stopColor="#38BDF8" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#4F46E5" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id={violet} x1="-36" y1="-156" x2="42" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#DDD6FE" stopOpacity="0.96" />
          <stop offset="45%" stopColor="#8B5CF6" stopOpacity="0.92" />
          <stop offset="100%" stopColor="#3730A3" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id={rose} x1="-36" y1="-156" x2="42" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FBCFE8" stopOpacity="0.96" />
          <stop offset="45%" stopColor="#EC4899" stopOpacity="0.90" />
          <stop offset="100%" stopColor="#7E22CE" stopOpacity="0.58" />
        </linearGradient>
        <linearGradient id={petalRim} x1="-24" y1="-154" x2="24" y2="50" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.34" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0.08" />
        </linearGradient>
        <radialGradient id={coreGlow} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
          <stop offset="45%" stopColor="#E0F2FE" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#818CF8" stopOpacity="0" />
        </radialGradient>
        <path
          id={lensId}
          d="M 0 -158 C 48 -158, 80 -98, 60 -22 C 45 28, 19 50, 0 50 C -19 50, -45 28, -60 -22 C -80 -98, -48 -158, 0 -158 Z"
        />
      </defs>

      {tile && (
        <>
          <rect x="20" y="20" width="472" height="472" rx="124" fill={`url(#${bgBase})`} />
          <rect x="20" y="20" width="472" height="472" rx="124" fill={`url(#${ambientTop})`} />
          <rect x="20" y="20" width="472" height="472" rx="124" fill={`url(#${ambientBot})`} />
          <path
            d="M144 22 H368 C435 22 490 77 490 144 V170 C380 122 212 118 22 184 V144 C22 77 77 22 144 22 Z"
            fill="#FFFFFF"
            fillOpacity="0.065"
          />
          <rect x="24" y="24" width="464" height="464" rx="120" stroke={`url(#${rim})`} strokeWidth="8" />
        </>
      )}

      <g transform={tile ? 'translate(256 280)' : 'translate(256 278) scale(1.16)'}>
        <g style={{ mixBlendMode: 'screen' }}>
          <g transform="rotate(0)">
            <use href={`#${lensId}`} fill={`url(#${cyan})`} />
            <use href={`#${lensId}`} stroke={`url(#${petalRim})`} strokeWidth="4" />
          </g>
          <g transform="rotate(120)">
            <use href={`#${lensId}`} fill={`url(#${violet})`} />
            <use href={`#${lensId}`} stroke={`url(#${petalRim})`} strokeWidth="4" />
          </g>
          <g transform="rotate(240)">
            <use href={`#${lensId}`} fill={`url(#${rose})`} />
            <use href={`#${lensId}`} stroke={`url(#${petalRim})`} strokeWidth="4" />
          </g>
        </g>
        <circle cx="0" cy="0" r="54" fill={`url(#${coreGlow})`} />
        <path
          d="M 0 -42 C 4 -11, 11 -4, 42 0 C 11 4, 4 11, 0 42 C -4 11, -11 4, -42 0 C -11 -4, -4 -11, 0 -42 Z"
          fill="#FFFFFF"
        />
      </g>
    </svg>
  );
}

/** Minimalist prism-droplet spark mark used in welcome kicker */
export function AtelierSpark() {
  const uid = useId().replace(/:/g, '');
  const grad = `spark-${uid}`;
  return (
    <svg className="atelier-spark-svg" width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id={grad} x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38BDF8" />
          <stop offset="52%" stopColor="#8B5CF6" />
          <stop offset="100%" stopColor="#EC4899" />
        </linearGradient>
      </defs>
      <path
        d="M12 2.2 C13.2 8.1, 15.9 10.8, 21.8 12 C15.9 13.2, 13.2 15.9, 12 21.8 C10.8 15.9, 8.1 13.2, 2.2 12 C8.1 10.8, 10.8 8.1, 12 2.2 Z"
        fill={`url(#${grad})`}
      />
      <circle cx="18.6" cy="5.4" r="1.8" fill="#38BDF8" />
    </svg>
  );
}

const TILT_SELECTOR =
  '.prompt-grid > button, .new-chat, .connect-card, .library-grid section > button, .generated-file, .usage-balance';
const GLOW_SELECTOR =
  '.prompt-grid > button, .new-chat, .connect-card, .library-grid section > button, .generated-file, .usage-balance, .composer, .session-controls label, .mode-switch, .connection-pill, .tool-activity, .message.user .markdown, .history-item, .usage-orb, .welcome-kicker, .folder-start';

/**
 * Ambient 3-Color Aurora Canvas + SVG Metaball Filters + GPU Pointer-Tracking Engine.
 * Tracks cursor position passively in rAF to illuminate 3-color specular rims and tilt cards smoothly.
 */
export function LiquidGlassBackdrop({ mode }: { mode: Mode }) {
  useEffect(() => {
    let raf = 0;
    let lastX = 0;
    let lastY = 0;
    let activeGlowEls = new Set<HTMLElement>();
    let activeTiltEl: HTMLElement | null = null;

    const resetEl = (el: HTMLElement) => {
      el.style.removeProperty('--glow-alpha');
      el.style.removeProperty('--rx');
      el.style.removeProperty('--ry');
      el.style.removeProperty('--tx');
      el.style.removeProperty('--ty');
    };

    const update = () => {
      raf = 0;
      const target = document.elementFromPoint(lastX, lastY) as HTMLElement | null;
      const nextGlow = new Set<HTMLElement>();

      if (target) {
        let node: HTMLElement | null = target;
        while (node && node !== document.body) {
          if (node.matches?.(GLOW_SELECTOR)) {
            nextGlow.add(node);
            const r = node.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) {
              const mx = lastX - r.left;
              const my = lastY - r.top;
              node.style.setProperty('--mx', `${mx.toFixed(1)}px`);
              node.style.setProperty('--my', `${my.toFixed(1)}px`);
              node.style.setProperty('--glow-alpha', '1');
            }
          }
          node = node.parentElement;
        }

        const tiltTarget = target.closest?.(TILT_SELECTOR) as HTMLElement | null;
        if (activeTiltEl && activeTiltEl !== tiltTarget) {
          activeTiltEl.style.removeProperty('--rx');
          activeTiltEl.style.removeProperty('--ry');
          activeTiltEl.style.removeProperty('--tx');
          activeTiltEl.style.removeProperty('--ty');
        }
        activeTiltEl = tiltTarget;

        if (tiltTarget) {
          const r = tiltTarget.getBoundingClientRect();
          if (r.width > 0 && r.height > 0) {
            const nx = ((lastX - r.left) / r.width - 0.5) * 2; // -1 .. +1
            const ny = ((lastY - r.top) / r.height - 0.5) * 2; // -1 .. +1
            const rx = (-ny * 4.2).toFixed(2);
            const ry = (nx * 4.8).toFixed(2);
            const tx = (nx * 2.8).toFixed(2);
            const ty = (ny * 2.4 - 2.0).toFixed(2);
            tiltTarget.style.setProperty('--rx', `${rx}deg`);
            tiltTarget.style.setProperty('--ry', `${ry}deg`);
            tiltTarget.style.setProperty('--tx', `${tx}px`);
            tiltTarget.style.setProperty('--ty', `${ty}px`);
          }
        }
      }

      for (const prev of activeGlowEls) {
        if (!nextGlow.has(prev)) resetEl(prev);
      }
      activeGlowEls = nextGlow;
    };

    const onMove = (e: PointerEvent) => {
      lastX = e.clientX;
      lastY = e.clientY;
      if (!raf) raf = requestAnimationFrame(update);
    };

    const onLeave = () => {
      if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
      for (const el of activeGlowEls) resetEl(el);
      activeGlowEls.clear();
      if (activeTiltEl) {
        resetEl(activeTiltEl);
        activeTiltEl = null;
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('mouseleave', onLeave);
    window.addEventListener('blur', onLeave);
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('mouseleave', onLeave);
      window.removeEventListener('blur', onLeave);
    };
  }, []);

  return (
    <>
      <div className={`aurora-canvas aurora-mode-${mode}`} aria-hidden="true">
        <div className="aurora-orb aurora-orb-1" />
        <div className="aurora-orb aurora-orb-2" />
        <div className="aurora-orb aurora-orb-3" />
        <div className="aurora-orb aurora-orb-4" />
      </div>
      <svg className="liquid-svg-defs" width="0" height="0" aria-hidden="true">
        <defs>
          {/* High-cohesion water-droplet metaball filter: fuses head, bridge & trailing drop into a real liquid jump */}
          <filter id="atelier-goo-pill" x="-45%" y="-75%" width="190%" height="250%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="7" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 25 -9"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
          <filter id="atelier-goo-soft" x="-40%" y="-60%" width="180%" height="220%" colorInterpolationFilters="sRGB">
            <feGaussianBlur in="SourceGraphic" stdDeviation="5.5" result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -8"
              result="goo"
            />
            <feComposite in="SourceGraphic" in2="goo" operator="atop" />
          </filter>
        </defs>
      </svg>
    </>
  );
}

type Rect = { x: number; y: number; w: number; h: number };

/**
 * 3-Blob Viscous Water-Droplet Morphing Indicator ("Giọt nước nhảy từ bên này qua bên kia").
 * Always runs on GPU Web Animations API (even when Windows OS MinAnimate=0) so every click
 * produces an unmistakable, fluid water-droplet stretch, bridge snap, and elastic landing wobble.
 */
export function LiquidIndicator({
  containerRef,
  activeKey,
  selector = '.active',
  axis = 'x',
  variant = 'pill',
}: {
  containerRef: React.RefObject<HTMLElement | null>;
  activeKey: string;
  selector?: string;
  axis?: 'x' | 'y';
  variant?: 'pill' | 'tab' | 'nav';
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const bridgeRef = useRef<HTMLDivElement>(null);
  const tailRef = useRef<HTMLDivElement>(null);
  const lensRef = useRef<HTMLDivElement>(null);
  const glintRef = useRef<HTMLSpanElement>(null);
  const prevRectRef = useRef<Rect | null>(null);
  const animationsRef = useRef<Animation[]>([]);

  const measureActive = (): Rect | null => {
    const container = containerRef.current;
    if (!container) return null;
    const target = container.querySelector<HTMLElement>(selector);
    if (!target) return null;
    const cRect = container.getBoundingClientRect();
    const tRect = target.getBoundingClientRect();
    if (tRect.width === 0 || tRect.height === 0) return null;
    return {
      x: tRect.left - cRect.left + container.scrollLeft,
      y: tRect.top - cRect.top + container.scrollTop,
      w: tRect.width,
      h: tRect.height,
    };
  };

  const applyStaticRect = (rect: Rect | null) => {
    const root = rootRef.current;
    const els = [headRef.current, bridgeRef.current, tailRef.current, lensRef.current];
    if (!root) return;
    if (!rect) {
      root.style.opacity = '0';
      return;
    }
    root.style.opacity = '1';
    for (const el of els) {
      if (!el) continue;
      el.style.width = `${rect.w}px`;
      el.style.height = `${rect.h}px`;
      el.style.transform = `translate3d(${rect.x}px, ${rect.y}px, 0) scale(1, 1)`;
    }
  };

  useLayoutEffect(() => {
    const container = containerRef.current;
    const root = rootRef.current;
    const head = headRef.current;
    const bridge = bridgeRef.current;
    const tail = tailRef.current;
    const lens = lensRef.current;
    const glint = glintRef.current;
    if (!container || !root || !head || !bridge || !tail || !lens) return;

    // Capture live mid-flight position if user clicks rapidly between cells
    let startRect = prevRectRef.current;
    if (animationsRef.current.length > 0) {
      const cRect = container.getBoundingClientRect();
      const lRect = lens.getBoundingClientRect();
      if (lRect.width > 0 && lRect.height > 0) {
        startRect = {
          x: lRect.left - cRect.left + container.scrollLeft,
          y: lRect.top - cRect.top + container.scrollTop,
          w: lRect.width,
          h: lRect.height,
        };
      }
      for (const anim of animationsRef.current) anim.cancel();
      animationsRef.current = [];
    }

    const nextRect = measureActive();
    if (!nextRect) {
      applyStaticRect(null);
      return;
    }

    if (!startRect) {
      applyStaticRect(nextRect);
      prevRectRef.current = nextRect;
      return;
    }

    const dx = nextRect.x - startRect.x;
    const dy = nextRect.y - startRect.y;
    const dist = Math.hypot(dx, dy);

    if (dist < 2 && Math.abs(nextRect.w - startRect.w) < 2 && Math.abs(nextRect.h - startRect.h) < 2) {
      applyStaticRect(nextRect);
      prevRectRef.current = nextRect;
      return;
    }

    applyStaticRect(nextRect);
    prevRectRef.current = nextRect;

    // True water-droplet jump & stretch physics
    const span = axis === 'x' ? Math.max(nextRect.w, 48) : Math.max(nextRect.h, 36);
    const ratio = Math.min(dist / span, 3.0);
    const stretch = 1 + Math.min(0.46, 0.16 + ratio * 0.14);
    const pinch = 1 / (1 + Math.min(0.30, 0.10 + ratio * 0.09));
    const sx = axis === 'x' ? stretch : pinch;
    const sy = axis === 'x' ? pinch : stretch;

    // Subtle parabolic hop perpendicular to movement so droplet visibly leaps across cells
    const hopX = axis === 'y' ? -2.5 : 0;
    const hopY = axis === 'x' ? -3.2 : 0;

    // Elastic jelly wobble on impact
    const squashX = axis === 'x' ? 0.905 : 1.085;
    const squashY = axis === 'x' ? 1.085 : 0.905;
    const reboundX = axis === 'x' ? 1.04 : 0.972;
    const reboundY = axis === 'x' ? 0.972 : 1.04;

    const midX = startRect.x + dx * 0.56 + hopX;
    const midY = startRect.y + dy * 0.56 + hopY;
    const midW = startRect.w + (nextRect.w - startRect.w) * 0.62;
    const midH = startRect.h + (nextRect.h - startRect.h) * 0.62;

    const duration = Math.round(Math.min(680, Math.max(520, 480 + ratio * 75)));

    // 1. Leading Droplet Head: S-curve leap over 0..66% (~360ms), then elastic jelly wobble 66..100%
    const headAnim = head.animate(
      [
        {
          width: `${startRect.w}px`,
          height: `${startRect.h}px`,
          transform: `translate3d(${startRect.x}px, ${startRect.y}px, 0) scale(1, 1)`,
          easing: 'cubic-bezier(0.35, 0, 0.25, 1)',
          offset: 0,
        },
        {
          width: `${midW}px`,
          height: `${midH}px`,
          transform: `translate3d(${midX}px, ${midY}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
          easing: 'cubic-bezier(0.22, 0.68, 0.32, 1)',
          offset: 0.36,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(${squashX}, ${squashY})`,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          offset: 0.68,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(${reboundX}, ${reboundY})`,
          easing: 'ease-out',
          offset: 0.85,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(1, 1)`,
          offset: 1,
        },
      ],
      { duration, easing: 'linear', fill: 'forwards' }
    );

    // 2. Viscous Liquid Bridge: stretches across the gap connecting origin & destination, then snaps into head
    const bridgeMidX = startRect.x + dx * 0.42 + hopX * 0.6;
    const bridgeMidY = startRect.y + dy * 0.42 + hopY * 0.6;
    const bridgeStretchX = axis === 'x' ? Math.min(2.1, 1.28 + ratio * 0.38) : 0.64;
    const bridgeStretchY = axis === 'y' ? Math.min(2.1, 1.28 + ratio * 0.38) : 0.64;

    const bridgeAnim = bridge.animate(
      [
        {
          width: `${startRect.w}px`,
          height: `${startRect.h}px`,
          transform: `translate3d(${startRect.x}px, ${startRect.y}px, 0) scale(0.95, 0.95)`,
          easing: 'cubic-bezier(0.32, 0, 0.28, 1)',
          offset: 0,
        },
        {
          width: `${midW}px`,
          height: `${midH}px`,
          transform: `translate3d(${bridgeMidX}px, ${bridgeMidY}px, 0) scale(${bridgeStretchX.toFixed(3)}, ${bridgeStretchY.toFixed(3)})`,
          easing: 'cubic-bezier(0.25, 0.6, 0.35, 1)',
          offset: 0.38,
        },
        {
          width: `${nextRect.w * 0.92}px`,
          height: `${nextRect.h * 0.92}px`,
          transform: `translate3d(${startRect.x + dx * 0.82}px, ${startRect.y + dy * 0.82}px, 0) scale(${(sx * 0.95).toFixed(3)}, ${(sy * 0.80).toFixed(3)})`,
          easing: 'ease-out',
          offset: 0.64,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(1, 1)`,
          offset: 0.84,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(1, 1)`,
          offset: 1,
        },
      ],
      { duration, easing: 'linear', fill: 'forwards' }
    );

    // 3. Trailing Satellite Droplet: clings to origin via surface tension, pinches into a drop, then slingshots in!
    const lagX = startRect.x + dx * 0.12;
    const lagY = startRect.y + dy * 0.12;
    const snapX = startRect.x + dx * 0.72 + hopX * 0.4;
    const snapY = startRect.y + dy * 0.72 + hopY * 0.4;

    const tailAnim = tail.animate(
      [
        {
          width: `${startRect.w}px`,
          height: `${startRect.h}px`,
          transform: `translate3d(${startRect.x}px, ${startRect.y}px, 0) scale(0.96, 0.96)`,
          easing: 'ease-in-out',
          offset: 0,
        },
        {
          width: `${startRect.w * 0.84}px`,
          height: `${startRect.h * 0.84}px`,
          transform: `translate3d(${lagX}px, ${lagY}px, 0) scale(0.72, 0.64)`,
          easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
          offset: 0.30,
        },
        {
          width: `${nextRect.w * 0.84}px`,
          height: `${nextRect.h * 0.84}px`,
          transform: `translate3d(${snapX}px, ${snapY}px, 0) scale(${(sx * 0.90).toFixed(3)}, ${(sy * 0.74).toFixed(3)})`,
          easing: 'ease-out',
          offset: 0.64,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(${reboundX}, ${reboundY})`,
          offset: 0.88,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(1, 1)`,
          offset: 1,
        },
      ],
      { duration, easing: 'linear', fill: 'forwards' }
    );

    // 4. Crisp 3-Color Specular Glass Meniscus Shell: leaps and wobbles with optical refraction glint
    const lensAnim = lens.animate(
      [
        {
          width: `${startRect.w}px`,
          height: `${startRect.h}px`,
          transform: `translate3d(${startRect.x}px, ${startRect.y}px, 0) scale(1, 1)`,
          easing: 'cubic-bezier(0.35, 0, 0.25, 1)',
          offset: 0,
        },
        {
          width: `${midW}px`,
          height: `${midH}px`,
          transform: `translate3d(${midX}px, ${midY}px, 0) scale(${(1 + (sx - 1) * 0.85).toFixed(3)}, ${(1 + (sy - 1) * 0.85).toFixed(3)})`,
          easing: 'cubic-bezier(0.22, 0.68, 0.32, 1)',
          offset: 0.37,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(${squashX}, ${squashY})`,
          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
          offset: 0.70,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(${reboundX}, ${reboundY})`,
          easing: 'ease-out',
          offset: 0.86,
        },
        {
          width: `${nextRect.w}px`,
          height: `${nextRect.h}px`,
          transform: `translate3d(${nextRect.x}px, ${nextRect.y}px, 0) scale(1, 1)`,
          offset: 1,
        },
      ],
      { duration, easing: 'linear', fill: 'forwards' }
    );

    const activeAnims = [headAnim, bridgeAnim, tailAnim, lensAnim];

    if (glint) {
      const dir = (axis === 'x' ? dx : dy) >= 0 ? 1 : -1;
      const glintAnim = glint.animate(
        [
          { opacity: 0, transform: `translateX(${-55 * dir}%) skewX(-20deg)` },
          { opacity: 0.95, transform: `translateX(${8 * dir}%) skewX(-20deg)`, offset: 0.38 },
          { opacity: 0, transform: `translateX(${75 * dir}%) skewX(-20deg)` },
        ],
        { duration, easing: 'ease-out' }
      );
      activeAnims.push(glintAnim);
    }

    animationsRef.current = activeAnims;
    lensAnim.onfinish = () => {
      for (const a of activeAnims) a.cancel();
      if (animationsRef.current === activeAnims) animationsRef.current = [];
      applyStaticRect(nextRect);
    };
  }, [activeKey, axis, selector]);

  // Keep indicator aligned on window/panel resize without interrupting active droplet jumps
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const sync = () => {
      if (animationsRef.current.length > 0) return;
      const rect = measureActive();
      if (rect) prevRectRef.current = rect;
      applyStaticRect(rect);
    };
    const observer = new ResizeObserver(sync);
    observer.observe(container);
    window.addEventListener('resize', sync);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
    };
  }, [activeKey, selector]);

  return (
    <div
      ref={rootRef}
      className={`liquid-indicator liquid-indicator-${variant} liquid-axis-${axis}`}
      aria-hidden="true"
    >
      <div className="liquid-goo-stage">
        <div ref={tailRef} className="liquid-blob liquid-blob-tail" />
        <div ref={bridgeRef} className="liquid-blob liquid-blob-bridge" />
        <div ref={headRef} className="liquid-blob liquid-blob-head" />
      </div>
      <div ref={lensRef} className="liquid-lens-shell">
        <span ref={glintRef} className="liquid-lens-glint" />
      </div>
    </div>
  );
}
