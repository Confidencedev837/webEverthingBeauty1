import React from 'react';

const CHUNK_RELOAD_KEY = 'eb_chunk_reload_at';
const CHUNK_RELOAD_COOLDOWN_MS = 15_000;

function isChunkLoadError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return /Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk|ChunkLoadError/i.test(
    err.message
  );
}

/**
 * Wraps React.lazy so a stale browser tab encountering a hashed chunk miss
 * right after a fresh production deploy performs one safe automatic reload
 * instead of stranding the user on an error screen.
 */
export function lazyWithRetry<T extends React.ComponentType<any>>(
  factory: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await factory();
    } catch (error) {
      if (typeof window !== 'undefined' && isChunkLoadError(error)) {
        try {
          const lastReload = Number(sessionStorage.getItem(CHUNK_RELOAD_KEY) || '0');
          const now = Date.now();
          if (!lastReload || now - lastReload > CHUNK_RELOAD_COOLDOWN_MS) {
            sessionStorage.setItem(CHUNK_RELOAD_KEY, String(now));
            window.location.reload();
            return await new Promise<never>(() => {});
          }
        } catch {
          // Ignore restricted sessionStorage access
        }
      }
      throw error;
    }
  });
}
