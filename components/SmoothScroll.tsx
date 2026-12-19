import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import Lenis from 'lenis';
import {
  normalizeRouteScrollKey,
  saveRouteScrollPosition,
  getRouteScrollPosition,
  consumePendingScrollRestore,
} from '../services/navigationState';

let activeLenis: Lenis | null = null;

export const getLenis = (): Lenis | null => activeLenis;

/** Read current BrowserRouter pathname (with legacy HashRouter fallback) to detect mid-transition clamping. */
function getLiveHashPathname(): string {
  if (typeof window === 'undefined') return '/';
  const rawHash = window.location.hash || '';
  if (rawHash.startsWith('#/')) {
    return normalizeRouteScrollKey(rawHash);
  }
  return normalizeRouteScrollKey(window.location.pathname || '/');
}

function jumpScrollImmediate(targetY: number): void {
  if (typeof window === 'undefined') return;
  const clampedY = Math.max(0, Math.round(targetY));
  const lenis =
    activeLenis ||
    (window as unknown as { lenis?: Lenis | null }).lenis ||
    null;

  if (lenis && typeof lenis.resize === 'function') {
    lenis.resize();
  }
  window.scrollTo(0, clampedY);
  if (lenis && typeof lenis.scrollTo === 'function') {
    lenis.scrollTo(clampedY, { immediate: true });
  }
}

export const smoothScrollTo = (
  target: number | string | HTMLElement,
  options?: { offset?: number; duration?: number; immediate?: boolean }
): void => {
  const lenis =
    activeLenis ||
    (typeof window !== 'undefined'
      ? (window as unknown as { lenis?: Lenis | null }).lenis
      : null);

  if (lenis && typeof lenis.scrollTo === 'function') {
    lenis.scrollTo(target, {
      duration: options?.duration ?? 1.15,
      offset: options?.offset ?? 0,
      immediate: options?.immediate ?? false,
    });
  } else if (typeof window !== 'undefined') {
    if (typeof target === 'number') {
      window.scrollTo({
        top: target,
        behavior: options?.immediate ? 'auto' : 'smooth',
      });
    } else {
      const el = typeof target === 'string' ? document.querySelector(target) : target;
      if (el) {
        el.scrollIntoView({
          behavior: options?.immediate ? 'auto' : 'smooth',
          block: 'start',
        });
      }
    }
  }
};

const SmoothScroll: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { pathname, hash } = useLocation();
  const navigationType = useNavigationType();
  const lenisRef = useRef<Lenis | null>(null);
  const settledRouteKeyRef = useRef<string>(normalizeRouteScrollKey(pathname));
  const isRestoringScrollRef = useRef<boolean>(false);

  // Take manual ownership of scroll restoration so browser clamping does not fight Lenis + HashRouter
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
  }, []);

  // Initialize Lenis smooth scroll
  useEffect(() => {
    let lenisInstance: Lenis | null = null;
    let rafId: number | null = null;
    let resizeObserver: ResizeObserver | null = null;

    try {
      const LenisClass =
        Lenis || (window as unknown as { Lenis?: typeof Lenis }).Lenis;
      if (LenisClass) {
        lenisInstance = new LenisClass({
          duration: 1.15,
          easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          orientation: 'vertical',
          gestureOrientation: 'vertical',
          smoothWheel: true,
          wheelMultiplier: 1.0,
          touchMultiplier: 1.25,
          syncTouch: false,
          autoResize: true,
        });

        lenisRef.current = lenisInstance;
        activeLenis = lenisInstance;
        (window as unknown as { lenis: Lenis | null }).lenis = lenisInstance;

        const raf = (time: number) => {
          lenisInstance?.raf(time);
          rafId = requestAnimationFrame(raf);
        };
        rafId = requestAnimationFrame(raf);

        if (typeof ResizeObserver !== 'undefined') {
          resizeObserver = new ResizeObserver(() => {
            lenisInstance?.resize();
          });
          resizeObserver.observe(document.body);
        }
      }
    } catch (err) {
      console.warn('Lenis smooth scroll initialization notice:', err);
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (resizeObserver) resizeObserver.disconnect();
      if (lenisInstance) {
        lenisInstance.destroy();
        if (activeLenis === lenisInstance) activeLenis = null;
        (window as unknown as { lenis: Lenis | null }).lenis = null;
        lenisRef.current = null;
      }
    };
  }, []);

  // Persist exact scrollY BEFORE clicks/taps change routes, and during passive scrolling
  useEffect(() => {
    const captureCurrentScroll = () => {
      if (isRestoringScrollRef.current) return;
      const liveKey = getLiveHashPathname();
      if (liveKey === settledRouteKeyRef.current) {
        saveRouteScrollPosition(settledRouteKeyRef.current, window.scrollY);
      }
    };

    window.addEventListener('pointerdown', captureCurrentScroll, { capture: true, passive: true });
    window.addEventListener('click', captureCurrentScroll, { capture: true, passive: true });
    window.addEventListener('keydown', captureCurrentScroll, { capture: true, passive: true });
    window.addEventListener('scroll', captureCurrentScroll, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', captureCurrentScroll, { capture: true });
      window.removeEventListener('click', captureCurrentScroll, { capture: true });
      window.removeEventListener('keydown', captureCurrentScroll, { capture: true });
      window.removeEventListener('scroll', captureCurrentScroll);
    };
  }, []);

  // Synchronously restore scroll on Back / explicit breadcrumb return, or reset to top on forward navigation
  useLayoutEffect(() => {
    const routeKey = normalizeRouteScrollKey(pathname);
    settledRouteKeyRef.current = routeKey;

    if (hash) {
      try {
        const id = hash.replace(/^#/, '');
        const target = document.getElementById(id) || document.querySelector(hash);
        if (target) {
          const timer = window.setTimeout(() => {
            smoothScrollTo(target as HTMLElement, { offset: -80, duration: 1.2 });
          }, 80);
          return () => window.clearTimeout(timer);
        }
      } catch {
        // Invalid selector in hash; continue to standard scroll handling
      }
    }

    const explicitRestore = consumePendingScrollRestore(pathname);
    const shouldRestore = navigationType === 'POP' || explicitRestore;

    if (!shouldRestore) {
      isRestoringScrollRef.current = false;
      jumpScrollImmediate(0);
      return;
    }

    const savedY = getRouteScrollPosition(pathname);
    if (savedY === null || savedY <= 0) {
      isRestoringScrollRef.current = false;
      jumpScrollImmediate(0);
      return;
    }

    isRestoringScrollRef.current = true;
    jumpScrollImmediate(savedY);

    let cancelled = false;
    const timers: number[] = [];

    const stopOnUserInput = () => {
      cancelled = true;
      isRestoringScrollRef.current = false;
      timers.forEach((t) => window.clearTimeout(t));
    };

    window.addEventListener('wheel', stopOnUserInput, { passive: true, once: true });
    window.addEventListener('touchstart', stopOnUserInput, { passive: true, once: true });

    // Re-assert target across short layout frames in case async cards or fonts expand document height
    const checkpointsMs = [16, 60, 150, 280];
    checkpointsMs.forEach((delay, idx) => {
      const id = window.setTimeout(() => {
        if (cancelled) return;
        if (Math.abs(window.scrollY - savedY) > 2) {
          jumpScrollImmediate(savedY);
        }
        if (idx === checkpointsMs.length - 1) {
          isRestoringScrollRef.current = false;
        }
      }, delay);
      timers.push(id);
    });

    return () => {
      cancelled = true;
      isRestoringScrollRef.current = false;
      timers.forEach((t) => window.clearTimeout(t));
      window.removeEventListener('wheel', stopOnUserInput);
      window.removeEventListener('touchstart', stopOnUserInput);
    };
  }, [pathname, hash, navigationType]);

  return <>{children}</>;
};

export default SmoothScroll;
