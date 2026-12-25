import { supabase } from '../lib/supabase';
import type { AiNormalizedQuery, IntelligentSearchResult } from './intelligentSearch';

interface CachedEntry {
  expiresAt: number;
  data: AiNormalizedQuery | null;
}

const CLIENT_CACHE_TTL_MS = 15 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 3500;
const clientCache = new Map<string, CachedEntry>();
let remoteUnavailableForSession = false;

function normalizeKey(query: string): string {
  return query.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Decides whether Layer 2 (Gemini Flash Edge Function) should wake up to help normalize
 * a conversational or unrecognized query. Keeps 95%+ of searches instant (<2ms) locally.
 */
export function shouldTriggerAiNormalization<T>(
  query: string,
  localResult: IntelligentSearchResult<T>
): boolean {
  if (remoteUnavailableForSession) return false;
  const trimmed = query.trim();
  if (trimmed.length < 7 || trimmed.length > 220) return false;

  const wordCount = trimmed.split(/\s+/).filter(Boolean).length;
  const isComplexSentence = wordCount >= 4;

  // Wake Layer 2 only when local engine fell back, has low confidence, or saw a rich natural sentence with weak matches
  return (
    localResult.isFallback ||
    localResult.confidence === 'low' ||
    (isComplexSentence && localResult.matches.length === 0)
  );
}

/**
 * Calls the `ai-search-normalize` Supabase Edge Function with client caching and
 * graceful zero-error fallback so searches never stall or break.
 */
export async function normalizeSearchQueryWithAi(
  rawQuery: string,
  signal?: AbortSignal
): Promise<AiNormalizedQuery | null> {
  if (remoteUnavailableForSession) return null;
  const key = normalizeKey(rawQuery);
  if (key.length < 4) return null;

  const cached = clientCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  let timedOut = false;
  const timeoutPromise = new Promise<null>((resolve) => {
    const timer = window.setTimeout(() => {
      timedOut = true;
      resolve(null);
    }, REQUEST_TIMEOUT_MS);
    signal?.addEventListener(
      'abort',
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
      { once: true }
    );
  });

  const invokePromise = supabase.functions
    .invoke('ai-search-normalize', {
      body: { query: rawQuery.trim() },
    })
    .then(({ data, error }) => {
      if (error || !data || typeof data !== 'object') return null;
      const response = data as {
        ok?: boolean;
        reason?: string;
        normalized?: AiNormalizedQuery | null;
      };
      // If GEMINI_API_KEY isn't configured yet, stop calling for this browser session cleanly
      if (response.reason === 'not_configured') {
        remoteUnavailableForSession = true;
        return null;
      }
      if (!response.ok || !response.normalized) return null;
      return response.normalized;
    })
    .catch(() => null);

  const result = await Promise.race([invokePromise, timeoutPromise]);
  if (signal?.aborted || timedOut) return null;

  if (clientCache.size > 100) {
    const oldest = clientCache.keys().next().value;
    if (oldest) clientCache.delete(oldest);
  }
  clientCache.set(key, {
    expiresAt: Date.now() + CLIENT_CACHE_TTL_MS,
    data: result,
  });

  return result;
}
