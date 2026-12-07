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

export type BookingLocationMode = 'choose' | 'gps_confirm' | 'manual';

export interface BookingDraftState {
  currentStep: 1 | 2 | 3;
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

export function setPostAuthRedirect(path: string): void {
  const safePath = sanitizeInternalRedirect(path);
  if (!safePath) return;
  try {
    sessionStorage.setItem(POST_AUTH_REDIRECT_KEY, safePath);
  } catch {}
}

export function getPostAuthRedirect(): string | null {
  try {
    return sanitizeInternalRedirect(sessionStorage.getItem(POST_AUTH_REDIRECT_KEY));
  } catch {
    return null;
  }
}

export function consumePostAuthRedirect(): string | null {
  const safePath = getPostAuthRedirect();
  try {
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
  } catch {}
  return safePath;
}

export function clearPostAuthRedirect(): void {
  try {
    sessionStorage.removeItem(POST_AUTH_REDIRECT_KEY);
  } catch {}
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
