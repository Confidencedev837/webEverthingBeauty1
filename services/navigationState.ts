// services/navigationState.ts
// Robust navigation context and state persistence for Everything Beauty

import { useState, useEffect } from 'react';

const LAST_AGENT_KEY = 'eb_nav_last_agent_id';
const LAST_SERVICE_KEY = 'eb_nav_last_service_id';
const ACTIVE_BOOKING_SERVICE_KEY = 'eb_nav_active_booking_service_id';
const BOOKING_DRAFT_PREFIX = 'eb_booking_draft_';
const AGENTS_FILTER_KEY = 'eb_nav_agents_filter';
const SERVICES_FILTER_KEY = 'eb_nav_services_filter';
const POST_AUTH_REDIRECT_KEY = 'eb_post_auth_redirect';
const RECENTLY_VIEWED_SERVICES_KEY = 'eb_recently_viewed_services';
const MAX_RECENTLY_VIEWED_SERVICES = 14;

export type BookingLocationMode = 'choose' | 'gps_confirm' | 'manual';

export interface BookingDraftState {
  currentStep: 1 | 2 | 3 | 4;
  locationMode: BookingLocationMode;
  date: string;
  hasManuallyPickedDate: boolean;
  time: string;
  streetLine: string;
  area: string;
  stateName: string;
  landmark: string;
  gateNote: string;
  phone: string;
  notes: string;
  detectedAddressLabel: string;
  coords: { lat: number; lng: number; accuracy: number } | null;
  pendingBookingId?: string;
  updatedAt: number;
}

export interface AgentsFilterState {
  search: string;
  specialty: string;
  sortBy: string;
  visibleCount: number;
}

export interface ServicesFilterState {
  search: string;
  category: string;
  sortBy: string;
  priceRange: string;
  page: number;
}

export function getLastAgentId(): string | null {
  try {
    return sessionStorage.getItem(LAST_AGENT_KEY);
  } catch {
    return null;
  }
}

export function setLastAgentId(id: string): void {
  if (!id) return;
  try {
    sessionStorage.setItem(LAST_AGENT_KEY, id);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { lastAgentId: id } }));
  } catch {}
}

export function clearLastAgentId(): void {
  try {
    sessionStorage.removeItem(LAST_AGENT_KEY);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { lastAgentId: null } }));
  } catch {}
}

export function getLastServiceId(): string | null {
  try {
    return sessionStorage.getItem(LAST_SERVICE_KEY);
  } catch {
    return null;
  }
}

export function setLastServiceId(id: string): void {
  if (!id) return;
  try {
    sessionStorage.setItem(LAST_SERVICE_KEY, id);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { lastServiceId: id } }));
  } catch {}
}

export function clearLastServiceId(): void {
  try {
    sessionStorage.removeItem(LAST_SERVICE_KEY);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { lastServiceId: null } }));
  } catch {}
}

export function getActiveBookingServiceId(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_BOOKING_SERVICE_KEY);
  } catch {
    return null;
  }
}

export function setActiveBookingServiceId(id: string): void {
  if (!id) return;
  try {
    sessionStorage.setItem(ACTIVE_BOOKING_SERVICE_KEY, id);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { activeBookingServiceId: id } }));
  } catch {}
}

export function clearActiveBookingServiceId(): void {
  try {
    sessionStorage.removeItem(ACTIVE_BOOKING_SERVICE_KEY);
    window.dispatchEvent(new CustomEvent('eb:nav-updated', { detail: { activeBookingServiceId: null } }));
  } catch {}
}

export function getBookingDraft(serviceId?: string | null): BookingDraftState | null {
  if (!serviceId) return null;
  try {
    const raw = sessionStorage.getItem(`${BOOKING_DRAFT_PREFIX}${serviceId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BookingDraftState;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveBookingDraft(serviceId: string, draft: BookingDraftState): void {
  if (!serviceId) return;
  try {
    sessionStorage.setItem(`${BOOKING_DRAFT_PREFIX}${serviceId}`, JSON.stringify(draft));
  } catch {}
}

export function clearBookingDraft(serviceId?: string | null): void {
  if (!serviceId) return;
  try {
    sessionStorage.removeItem(`${BOOKING_DRAFT_PREFIX}${serviceId}`);
  } catch {}
}

export function getAgentsFilterState(): AgentsFilterState | null {
  try {
    const raw = sessionStorage.getItem(AGENTS_FILTER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setAgentsFilterState(state: AgentsFilterState): void {
  try {
    sessionStorage.setItem(AGENTS_FILTER_KEY, JSON.stringify(state));
  } catch {}
}

export function getServicesFilterState(): ServicesFilterState | null {
  try {
    const raw = sessionStorage.getItem(SERVICES_FILTER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setServicesFilterState(state: ServicesFilterState): void {
  try {
    sessionStorage.setItem(SERVICES_FILTER_KEY, JSON.stringify(state));
  } catch {}
}

export function useNavigationState() {
  const [lastAgentId, setAgentIdState] = useState<string | null>(getLastAgentId());
  const [lastServiceId, setServiceIdState] = useState<string | null>(getLastServiceId());
  const [activeBookingServiceId, setActiveBookingIdState] = useState<string | null>(getActiveBookingServiceId());

  useEffect(() => {
    const handleUpdate = () => {
      setAgentIdState(getLastAgentId());
      setServiceIdState(getLastServiceId());
      setActiveBookingIdState(getActiveBookingServiceId());
    };

    window.addEventListener('eb:nav-updated', handleUpdate);
    window.addEventListener('storage', handleUpdate);
    return () => {
      window.removeEventListener('eb:nav-updated', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
    };
  }, []);

  return {
    lastAgentId,
    lastServiceId,
    activeBookingServiceId,
    setLastAgent: setLastAgentId,
    clearLastAgent: clearLastAgentId,
    setLastService: setLastServiceId,
    clearLastService: clearLastServiceId
  };
}

/** Validate internal hash-router destination paths and block external or auth loops. */
export function sanitizeInternalRedirect(rawPath?: string | null): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  let cleaned = rawPath.trim();
  if (!cleaned) return null;

  // Strip accidental leading hash prefix when callers pass a hash route
  if (cleaned.startsWith('#')) {
    cleaned = cleaned.slice(1);
  }

  // Must be a single leading slash internal route (never protocol-relative // or scheme URLs)
  if (!cleaned.startsWith('/') || cleaned.startsWith('//')) return null;
  if (/^[a-zA-Z][a-zA-Z\d+\-.]*:/.test(cleaned)) return null;

  const lower = cleaned.toLowerCase();
  if (
    lower.startsWith('/auth') ||
    lower.startsWith('/admin/login') ||
    lower.startsWith('/reset-password') ||
    lower.includes('access_token=') ||
    lower.includes('refresh_token=')
  ) {
    return null;
  }

  return cleaned;
}

const POST_AUTH_REDIRECT_TTL_MS = 30 * 60 * 1000;
const POST_AUTH_COOKIE_NAME = 'eb_post_auth_redirect';

function readCookieValue(name: string): string | null {
  if (typeof document === 'undefined' || !document.cookie) return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(';');
  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (part.startsWith(prefix)) {
      try {
        return decodeURIComponent(part.slice(prefix.length));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function writePostAuthCookie(path: string): void {
  if (typeof document === 'undefined') return;
  try {
    const secureFlag = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${POST_AUTH_COOKIE_NAME}=${encodeURIComponent(path)}; Max-Age=1800; Path=/; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore restricted cookie contexts
  }
}

function clearPostAuthCookie(): void {
  if (typeof document === 'undefined') return;
  try {
    const secureFlag = typeof window !== 'undefined' && window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${POST_AUTH_COOKIE_NAME}=; Max-Age=0; Path=/; SameSite=Lax${secureFlag}`;
  } catch {
    // Ignore restricted cookie contexts
  }
}

export function setPostAuthRedirect(path: string): void {
  const safePath = sanitizeInternalRedirect(path);
  if (!safePath) return;
  try {
    sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safePath);
  } catch {}
  try {
    localStorage.setItem(
      POST_AUTH_REDIRECT_KEY,
      JSON.stringify({ path: safePath, expiresAt: Date.now() + POST_AUTH_REDIRECT_TTL_MS })
    );
  } catch {}
  writePostAuthCookie(safePath);
}

export function getPostAuthRedirect(): string | null {
  try {
    const fromSession = sanitizeInternalRedirect(sessionStorage.getItem(POST_AUTH_REDIRECT_KEY));
    if (fromSession) return fromSession;
  } catch {}

  try {
    const rawLocal = localStorage.getItem(POST_AUTH_REDIRECT_KEY);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal) as { path?: string; expiresAt?: number };
      if (parsed && typeof parsed.path === 'string') {
        if (typeof parsed.expiresAt === 'number' && parsed.expiresAt < Date.now()) {
          localStorage.removeItem(POST_AUTH_REDIRECT_KEY);
        } else {
          const safeLocal = sanitizeInternalRedirect(parsed.path);
          if (safeLocal) return safeLocal;
        }
      }
    }
  } catch {}

  const fromCookie = sanitizeInternalRedirect(readCookieValue(POST_AUTH_COOKIE_NAME));
  if (fromCookie) return fromCookie;

  return null;
}

export function consumePostAuthRedirect(): string | null {
  const safePath = getPostAuthRedirect();
  clearPostAuthRedirect();
  return safePath;
}

export function clearPostAuthRedirect(): void {
  try {
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
  } catch {}
  try {
    localStorage.removeItem(POST_AUTH_REDIRECT_KEY);
  } catch {}
  clearPostAuthCookie();
}

/**
 * Validates a saved or query-provided post-auth destination against the signed-in user's role.
 * Returns null if no allowed custom destination is present so callers can fall back cleanly.
 */
export function resolveRoleSafePostAuthDestination(
  targetRole?: string | null,
  candidatePath?: string | null
): string | null {
  const pending = sanitizeInternalRedirect(candidatePath);
  if (!pending) return null;

  const lowerRole = (targetRole || '').toLowerCase();
  if (lowerRole === 'admin') {
    const blockedForAdmin = ['/dashboard', '/customer', '/agent/dashboard'];
    const isBlocked = blockedForAdmin.some(
      (p) => pending === p || pending.startsWith(`${p}/`) || pending.startsWith(`${p}?`)
    );
    return isBlocked ? null : pending;
  }

  if (lowerRole === 'agent') {
    const blockedForAgent = ['/book', '/booking', '/dashboard', '/customer', '/admin'];
    const isBlocked = blockedForAgent.some(
      (p) => pending === p || pending.startsWith(`${p}/`) || pending.startsWith(`${p}?`)
    );
    return isBlocked ? null : pending;
  }

  const blockedForCustomer = ['/agent/dashboard', '/admin'];
  const isBlocked = blockedForCustomer.some(
    (p) => pending === p || pending.startsWith(`${p}/`) || pending.startsWith(`${p}?`)
  );
  return isBlocked ? null : pending;
}

/** Save an intended destination and return the `/auth?redirect=...` URL to navigate to. */
export function prepareAuthRedirect(intendedPath: string): string {
  const safePath = sanitizeInternalRedirect(intendedPath);
  if (!safePath) return '/auth';
  setPostAuthRedirect(safePath);
  return `/auth?redirect=${encodeURIComponent(safePath)}`;
}

/** Detect Supabase OAuth / email-link token or error callback fragments so 404 never flashes. */
export function isAuthCallbackUrl(hash?: string, search?: string): boolean {
  const h = (hash ?? (typeof window !== 'undefined' ? window.location.hash : '')).toLowerCase();
  const s = (search ?? (typeof window !== 'undefined' ? window.location.search : '')).toLowerCase();
  const combined = `${h}&${s}`;
  return (
    combined.includes('access_token=') ||
    combined.includes('refresh_token=') ||
    combined.includes('token_type=') ||
    combined.includes('error_description=') ||
    combined.includes('type=recovery') ||
    combined.includes('type=signup') ||
    combined.includes('type=magiclink') ||
    combined.includes('type=invite') ||
    /[?&]code=/.test(s)
  );
}

// ==========================================
// SCROLL POSITION & CATALOG RETURN MEMORY
// ==========================================

const SCROLL_POSITIONS_KEY = 'eb_nav_scroll_positions';
const PENDING_SCROLL_RESTORE_KEY = 'eb_nav_pending_scroll_restore';
const CUSTOMER_HOME_FILTER_KEY = 'eb_nav_customer_home_filter';

export interface CustomerHomeFilterState {
  search: string;
  category: string;
  page: number;
}

export function getCustomerHomeFilterState(): CustomerHomeFilterState | null {
  try {
    const raw = sessionStorage.getItem(CUSTOMER_HOME_FILTER_KEY);
    return raw ? (JSON.parse(raw) as CustomerHomeFilterState) : null;
  } catch {
    return null;
  }
}

export function setCustomerHomeFilterState(state: CustomerHomeFilterState): void {
  try {
    sessionStorage.setItem(CUSTOMER_HOME_FILTER_KEY, JSON.stringify(state));
  } catch {}
}

/** Normalize hash/router pathnames so `/services?all=true` and `/services` share one scroll slot. */
export function normalizeRouteScrollKey(rawPathname: string): string {
  if (!rawPathname) return '/';
  const withoutHashPrefix = rawPathname.startsWith('#') ? rawPathname.slice(1) : rawPathname;
  const basePath = withoutHashPrefix.split('?')[0].split('#')[0].trim() || '/';
  const withSlash = basePath.startsWith('/') ? basePath : `/${basePath}`;
  return withSlash.length > 1 && withSlash.endsWith('/') ? withSlash.slice(0, -1) : withSlash;
}

function readScrollMap(): Record<string, number> {
  try {
    const raw = sessionStorage.getItem(SCROLL_POSITIONS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

export function saveRouteScrollPosition(pathname: string, scrollY: number): void {
  if (typeof window === 'undefined' || !Number.isFinite(scrollY) || scrollY < 0) return;
  const key = normalizeRouteScrollKey(pathname);
  try {
    const map = readScrollMap();
    map[key] = Math.round(scrollY);
    sessionStorage.setItem(SCROLL_POSITIONS_KEY, JSON.stringify(map));
  } catch {}
}

export function getRouteScrollPosition(pathname: string): number | null {
  const key = normalizeRouteScrollKey(pathname);
  const map = readScrollMap();
  const val = map[key];
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : null;
}

/**
 * Flag an explicit in-page back link (such as `< Services` or `< All Specialists`,
 * which executes a PUSH rather than a browser POP) so SmoothScroll restores the saved scroll offset.
 */
export function markPendingScrollRestore(targetPathname: string): void {
  try {
    sessionStorage.setItem(PENDING_SCROLL_RESTORE_KEY, normalizeRouteScrollKey(targetPathname));
  } catch {}
}

export function consumePendingScrollRestore(currentPathname: string): boolean {
  try {
    const pending = sessionStorage.getItem(PENDING_SCROLL_RESTORE_KEY);
    if (!pending) return false;
    const currentKey = normalizeRouteScrollKey(currentPathname);
    if (pending === currentKey) {
      sessionStorage.removeItem(PENDING_SCROLL_RESTORE_KEY);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

interface RecentlyViewedServiceEntry {
  id: string;
  viewedAt: number;
}

function readRecentlyViewedEntries(): RecentlyViewedServiceEntry[] {
  try {
    const raw = localStorage.getItem(RECENTLY_VIEWED_SERVICES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RecentlyViewedServiceEntry =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof (item as RecentlyViewedServiceEntry).id === 'string' &&
        (item as RecentlyViewedServiceEntry).id.trim().length > 0 &&
        typeof (item as RecentlyViewedServiceEntry).viewedAt === 'number'
    );
  } catch {
    return [];
  }
}

/**
 * Record a viewed service in localStorage (deduplicated, most-recent-first)
 * so ServiceDetail can render a live "Recently viewed" discovery rail.
 */
export function recordRecentlyViewedService(serviceId: string): void {
  const cleanId = serviceId?.trim();
  if (!cleanId) return;
  try {
    const existing = readRecentlyViewedEntries().filter((entry) => entry.id !== cleanId);
    const next: RecentlyViewedServiceEntry[] = [
      { id: cleanId, viewedAt: Date.now() },
      ...existing,
    ].slice(0, MAX_RECENTLY_VIEWED_SERVICES);
    localStorage.setItem(RECENTLY_VIEWED_SERVICES_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('eb:recently-viewed-updated', { detail: { serviceId: cleanId } }));
    }
  } catch {
    // Ignore storage quota or private-mode access errors
  }
}

/**
 * Return recently viewed service IDs ordered most-recent-first,
 * optionally excluding the currently open service.
 */
export function getRecentlyViewedServiceIds(excludeServiceId?: string, limit = 10): string[] {
  const entries = readRecentlyViewedEntries();
  const seen = new Set<string>();
  const result: string[] = [];
  for (const entry of entries) {
    if (excludeServiceId && entry.id === excludeServiceId) continue;
    if (seen.has(entry.id)) continue;
    seen.add(entry.id);
    result.push(entry.id);
    if (result.length >= limit) break;
  }
  return result;
}
