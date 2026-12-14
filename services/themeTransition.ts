import { ThemeMode } from '../types';

/** Viewport coordinates (px) the theme reveal circle expands from. */
export interface ThemeTransitionOrigin {
  x: number;
  y: number;
}

/** Returns the center of an element, used as the reveal origin. */
export const getOriginFromElement = (element: Element): ThemeTransitionOrigin => {
  const rect = element.getBoundingClientRect();
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
};

/** Resolves whether a theme mode renders dark right now. */
export const resolveIsDark = (mode: ThemeMode): boolean =>
  mode === ThemeMode.DARK ||
  (mode === ThemeMode.SYSTEM && window.matchMedia('(prefers-color-scheme: dark)').matches);

// Even in-out curve so the circle visibly grows across the whole screen instead of
// jumping most of the way in the first few frames (which made the old ease-out feel instant).
const REVEAL_DURATION_MS = 900;
const REVEAL_EASING = 'cubic-bezier(0.65, 0, 0.35, 1)';

/**
 * Runs `applyTheme` inside a circular reveal that spreads from `origin` across the viewport.
 * Falls back to an instant switch when the View Transitions API is missing,
 * the user prefers reduced motion, or no origin is available.
 *
 * `applyTheme` must update the DOM synchronously (the browser snapshots before and after it).
 */
export const runThemeTransition = (
  applyTheme: () => void,
  origin: ThemeTransitionOrigin | undefined
): void => {
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (!origin || prefersReducedMotion || typeof document.startViewTransition !== 'function') {
    applyTheme();
    return;
  }

  const endRadius = Math.hypot(
    Math.max(origin.x, window.innerWidth - origin.x),
    Math.max(origin.y, window.innerHeight - origin.y)
  );

  const transition = document.startViewTransition(applyTheme);

  transition.ready
    .then(() => {
      document.documentElement.animate(
        {
          clipPath: [
            `circle(0px at ${origin.x}px ${origin.y}px)`,
            `circle(${endRadius}px at ${origin.x}px ${origin.y}px)`,
          ],
        },
        {
          duration: REVEAL_DURATION_MS,
          easing: REVEAL_EASING,
          pseudoElement: '::view-transition-new(root)',
        }
      );
    })
    .catch((error: unknown) => {
      // The transition was skipped (e.g. tab hidden); the theme is still applied by applyTheme.
      console.warn('Theme reveal animation skipped', error);
    });
};
