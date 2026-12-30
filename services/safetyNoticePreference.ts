import { supabase } from '../lib/supabase';

/** Re-show the dashboard safety reminder once every 7 days after an agent closes it. */
export const AGENT_SAFETY_NOTICE_COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000;

const USER_METADATA_KEY = 'agent_safety_notice_dismissed_at';
const LOCAL_STORAGE_PREFIX = 'eb_agent_safety_notice_dismissed_at_v1_';

interface MinimalAuthUser {
  id?: string | null;
  user_metadata?: Record<string, unknown> | null;
}

function parseIsoTimestamp(raw: unknown): number | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : null;
}

function readLocalDismissedMs(userId: string): number | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    return parseIsoTimestamp(window.localStorage.getItem(`${LOCAL_STORAGE_PREFIX}${userId}`));
  } catch {
    return null;
  }
}

function writeLocalDismissedIso(userId: string, iso: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.setItem(`${LOCAL_STORAGE_PREFIX}${userId}`, iso);
  } catch {
    // Ignore restricted browser storage modes
  }
}

/**
 * Returns true if the signed-in Beauty Agent dismissed the notice less than 7 days ago.
 * Checks both Supabase Auth user_metadata (cross-device / cross-login) and a per-user
 * localStorage mirror (instant zero-flicker across page reloads).
 */
export function isAgentSafetyNoticeHidden(
  user: MinimalAuthUser | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const userId = user?.id;
  if (!userId) return true;

  const metaMs = parseIsoTimestamp(user.user_metadata?.[USER_METADATA_KEY]);
  const localMs = readLocalDismissedMs(userId);
  const latestMs = Math.max(metaMs ?? 0, localMs ?? 0);

  if (latestMs <= 0) return false;
  return nowMs - latestMs < AGENT_SAFETY_NOTICE_COOLDOWN_MS;
}

/**
 * Persists the current dismissal timestamp both locally (immediate, prevents reload flicker)
 * and on the user's Supabase Auth metadata (persists across refreshes, new logins, and devices)
 * so the notice stays hidden for 7 days and returns automatically once a week.
 */
export async function dismissAgentSafetyNotice(userId: string): Promise<string> {
  const nowIso = new Date().toISOString();
  writeLocalDismissedIso(userId, nowIso);

  try {
    const { error } = await supabase.auth.updateUser({
      data: {
        [USER_METADATA_KEY]: nowIso,
      },
    });
    if (error) {
      console.warn('[SafetyNotice] Could not sync dismissal to account metadata:', error.message);
    }
  } catch (err: unknown) {
    console.warn('[SafetyNotice] Failed syncing dismissal to account metadata:', err);
  }

  return nowIso;
}
