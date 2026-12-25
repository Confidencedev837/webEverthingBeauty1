import type { Service } from '../../types';

/**
 * Tuned iOS spring physics — GPU-composited (`transform` + `opacity` only)
 * for locked 60fps on both mobile and desktop, interruptible mid-flight.
 */
export const IOS_MORPH_SPRING = {
  type: 'spring' as const,
  stiffness: 360,
  damping: 32,
  mass: 0.82,
};

export const IOS_MORPH_SNAPPY = {
  type: 'spring' as const,
  stiffness: 450,
  damping: 34,
  mass: 0.72,
};

export const IOS_MORPH_BACKDROP = {
  duration: 0.18,
  ease: [0.22, 1, 0.36, 1] as const,
};

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MorphOriginSnapshot extends RectSnapshot {
  borderRadius: number;
  timestamp: number;
  element: HTMLElement | null;
}

export interface ServiceMorphRouteState {
  morphService?: Service;
  morphSlideIdx?: number;
  sourceMediaRect?: RectSnapshot | null;
}

let lastMorphOrigin: MorphOriginSnapshot | null = null;
let trackerInstalled = false;

interface PendingReverseHero {
  serviceId: string;
  rect: RectSnapshot;
  timestamp: number;
}

let pendingReverseHero: PendingReverseHero | null = null;

/** Saves the full-page hero media rect right before navigating back to `/services`. */
export function setPendingReverseHero(serviceId: string, rect: RectSnapshot): void {
  pendingReverseHero = {
    serviceId,
    rect,
    timestamp: performance.now(),
  };
}

/** Consumes a fresh (< 1200ms) reverse hero rect once when the matching ServiceCard renders. */
export function consumePendingReverseHero(serviceId: string): RectSnapshot | null {
  if (!pendingReverseHero) return null;
  const age = performance.now() - pendingReverseHero.timestamp;
  if (age > 1200 || pendingReverseHero.serviceId !== serviceId) {
    if (age > 1200) pendingReverseHero = null;
    return null;
  }
  const rect = pendingReverseHero.rect;
  pendingReverseHero = null;
  return rect;
}

function parseBorderRadiusPx(el: HTMLElement, width: number, height: number): number {
  if (typeof window === 'undefined') return 16;
  const computed = window.getComputedStyle(el);
  const raw = computed.borderTopLeftRadius || computed.borderRadius || '16px';
  const parsed = parseFloat(raw);
  if (!Number.isFinite(parsed)) return 16;
  const maxVisualRadius = Math.min(width, height) / 2;
  return Math.max(8, Math.min(parsed, maxVisualRadius));
}

function captureElementOrigin(target: EventTarget | null): void {
  if (!(target instanceof HTMLElement)) return;
  const trigger = target.closest(
    'button, a, [role="button"], input, [data-morph-trigger]'
  ) as HTMLElement | null;
  if (!trigger) return;

  const rect = trigger.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return;

  lastMorphOrigin = {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    borderRadius: parseBorderRadiusPx(trigger, rect.width, rect.height),
    timestamp: performance.now(),
    element: trigger,
  };
}

export function initGlobalMorphOriginTracker(): () => void {
  if (typeof document === 'undefined' || trackerInstalled) {
    return () => {};
  }
  trackerInstalled = true;

  const onPointerDown = (event: PointerEvent) => captureElementOrigin(event.target);
  const onClick = (event: MouseEvent) => captureElementOrigin(event.target);

  document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
  document.addEventListener('click', onClick, { capture: true, passive: true });

  return () => {
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
    document.removeEventListener('click', onClick, { capture: true });
    trackerInstalled = false;
  };
}

export function getRecentMorphOrigin(maxAgeMs = 750): MorphOriginSnapshot | null {
  if (typeof window === 'undefined') return null;
  const now = performance.now();

  if (lastMorphOrigin && now - lastMorphOrigin.timestamp <= maxAgeMs) {
    return refreshMorphOrigin(lastMorphOrigin);
  }

  const active = document.activeElement;
  if (
    active instanceof HTMLElement &&
    active !== document.body &&
    active.matches('button, a, [role="button"], input, [data-morph-trigger]')
  ) {
    const rect = active.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        borderRadius: parseBorderRadiusPx(active, rect.width, rect.height),
        timestamp: now,
        element: active,
      };
    }
  }

  return null;
}

export function refreshMorphOrigin(snapshot: MorphOriginSnapshot | null): MorphOriginSnapshot | null {
  if (!snapshot) return null;
  if (snapshot.element && snapshot.element.isConnected) {
    const rect = snapshot.element.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      return {
        ...snapshot,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        borderRadius: parseBorderRadiusPx(snapshot.element, rect.width, rect.height),
      };
    }
  }
  return snapshot;
}

export type OriginMorphTransform = {
  x: number;
  y: number;
  scaleX: number;
  scaleY: number;
  opacity: number;
};

/**
 * Pure GPU-composited (`transform` + `opacity` ONLY — zero software border-radius/blur repaint)
 * FLIP vector from the tapped control to the modal/sheet surface.
 */
export function computeOriginMorphKeyframes(
  origin: MorphOriginSnapshot | null,
  options: {
    targetWidth: number;
    targetHeight: number;
    targetPlacement: 'center' | 'bottom-sheet' | 'right-drawer';
  }
): {
  initial: OriginMorphTransform;
  animate: OriginMorphTransform;
  exit: OriginMorphTransform;
} {
  const { targetWidth, targetHeight, targetPlacement } = options;

  if (typeof window === 'undefined' || !origin) {
    if (targetPlacement === 'right-drawer') {
      return {
        initial: { x: 64, y: 0, scaleX: 0.96, scaleY: 0.96, opacity: 0 },
        animate: { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 },
        exit: { x: 48, y: 0, scaleX: 0.96, scaleY: 0.96, opacity: 0 },
      };
    }
    const fallbackY = targetPlacement === 'bottom-sheet' ? 48 : 20;
    return {
      initial: { x: 0, y: fallbackY, scaleX: 0.92, scaleY: 0.92, opacity: 0 },
      animate: { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 },
      exit: { x: 0, y: fallbackY * 0.75, scaleX: 0.94, scaleY: 0.94, opacity: 0 },
    };
  }

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const clampedTargetW = Math.min(targetWidth, vw - (targetPlacement === 'center' ? 32 : 0));
  const clampedTargetH =
    targetPlacement === 'right-drawer' ? vh : Math.min(targetHeight, vh * 0.88);

  const targetCenterX =
    targetPlacement === 'right-drawer' && vw >= 640
      ? vw - clampedTargetW / 2
      : vw / 2;
  const targetCenterY =
    targetPlacement === 'bottom-sheet' && vw < 640
      ? vh - clampedTargetH / 2
      : vh / 2;

  const srcCenterX = origin.left + origin.width / 2;
  const srcCenterY = origin.top + origin.height / 2;

  const dx = Math.max(-vw * 0.45, Math.min(vw * 0.45, srcCenterX - targetCenterX));
  const dy = Math.max(-vh * 0.45, Math.min(vh * 0.45, srcCenterY - targetCenterY));

  const scaleX = Math.max(0.24, Math.min(0.95, origin.width / Math.max(1, clampedTargetW)));
  const scaleY = Math.max(0.18, Math.min(0.95, origin.height / Math.max(1, clampedTargetH)));

  return {
    initial: { x: dx, y: dy, scaleX, scaleY, opacity: 0.25 },
    animate: { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 },
    exit: { x: dx, y: dy, scaleX, scaleY, opacity: 0 },
  };
}

/**
 * Computes pure GPU FLIP deltas between a source DOMRect and a destination DOMRect
 * for 1-element 60fps full-page hero morph transitions.
 */
export function computeRectFlipDelta(
  from: RectSnapshot,
  to: RectSnapshot
): { dx: number; dy: number; scaleX: number; scaleY: number } | null {
  if (from.width <= 0 || from.height <= 0 || to.width <= 0 || to.height <= 0) {
    return null;
  }
  const fromCX = from.left + from.width / 2;
  const fromCY = from.top + from.height / 2;
  const toCX = to.left + to.width / 2;
  const toCY = to.top + to.height / 2;

  const dx = fromCX - toCX;
  const dy = fromCY - toCY;
  const scaleX = Math.max(0.2, Math.min(2.5, from.width / to.width));
  const scaleY = Math.max(0.2, Math.min(2.5, from.height / to.height));

  // Ignore negligible movement or wildly off-screen rects
  if (Math.abs(dx) > window.innerWidth * 1.6 || Math.abs(dy) > window.innerHeight * 1.6) {
    return null;
  }
  return { dx, dy, scaleX, scaleY };
}
