const COLLECT_ENDPOINT = '/api/analytics/collect';
const SESSION_KEY = 'eb_analytics_sid_v1';
const SEEN_VISITOR_KEY = 'eb_analytics_seen_v1';
const ATTRIBUTION_KEY = 'eb_analytics_attr_v1';

interface StoredAttribution {
  referrer: string;
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
}

interface ActiveVisitState {
  visitId: string;
  sessionId: string;
  startedAtMs: number;
  lastHeartbeatMs: number;
}

let activeVisit: ActiveVisitState | null = null;
let lastTrackedRouteKey = '';
let lastTrackedAtMs = 0;

function generateRandomId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}-${Math.random().toString(36).slice(2, 10)}`;
}

function getOrCreateSessionId(): string {
  try {
    const existing = window.sessionStorage.getItem(SESSION_KEY);
    if (existing && existing.length >= 10) return existing;
    const created = generateRandomId();
    window.sessionStorage.setItem(SESSION_KEY, created);
    return created;
  } catch {
    return generateRandomId();
  }
}

function getAndMarkReturningVisitor(): boolean {
  try {
    const alreadySeen = window.localStorage.getItem(SEEN_VISITOR_KEY);
    if (alreadySeen) return true;
    window.localStorage.setItem(SEEN_VISITOR_KEY, new Date().toISOString());
    return false;
  } catch {
    return false;
  }
}

function resolveSessionAttribution(search: string): StoredAttribution {
  const params = new URLSearchParams(search);
  const utmSource = (params.get('utm_source') || '').trim().slice(0, 80);
  const utmMedium = (params.get('utm_medium') || '').trim().slice(0, 80);
  const utmCampaign = (params.get('utm_campaign') || '').trim().slice(0, 100);
  const docReferrer = typeof document !== 'undefined' ? (document.referrer || '').trim().slice(0, 400) : '';

  let stored: StoredAttribution | null = null;
  try {
    const raw = window.sessionStorage.getItem(ATTRIBUTION_KEY);
    if (raw) stored = JSON.parse(raw) as StoredAttribution;
  } catch {
    stored = null;
  }

  // Prefer fresh UTM tags if present, otherwise keep session's initial landing attribution
  const next: StoredAttribution = {
    referrer: stored?.referrer || docReferrer,
    utmSource: utmSource || stored?.utmSource || '',
    utmMedium: utmMedium || stored?.utmMedium || '',
    utmCampaign: utmCampaign || stored?.utmCampaign || '',
  };

  try {
    window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(next));
  } catch {
    // Storage restricted (e.g. private browsing)
  }

  return next;
}

function getScreenBucket(): string {
  if (typeof window === 'undefined') return '';
  const w = Math.round(window.innerWidth || 0);
  const h = Math.round(window.innerHeight || 0);
  if (!w || !h) return '';
  return `${w}x${h}`;
}

export function flushActiveVisitHeartbeat(useBeacon = false): void {
  if (!activeVisit) return;
  const now = Date.now();
  const durationSeconds = Math.max(0, Math.round((now - activeVisit.startedAtMs) / 1000));
  activeVisit.lastHeartbeatMs = now;

  const payload = JSON.stringify({
    type: 'heartbeat',
    visitId: activeVisit.visitId,
    sessionId: activeVisit.sessionId,
    durationSeconds,
  });

  if (useBeacon && typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
    try {
      const blob = new Blob([payload], { type: 'text/plain;charset=UTF-8' });
      navigator.sendBeacon(COLLECT_ENDPOINT, blob);
      return;
    } catch {
      // Fall back to keepalive fetch
    }
  }

  void fetch(COLLECT_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: payload,
    keepalive: true,
  }).catch(() => {
    // Never interrupt UX for analytics failures
  });
}

export async function recordPageVisit(params: {
  pathname: string;
  search: string;
  userId?: string | null;
  userRole?: string | null;
}): Promise<void> {
  if (typeof window === 'undefined') return;

  // Avoid tracking local Vite dev server unless explicitly enabled
  const host = window.location.hostname;
  if (host === 'localhost' || host === '127.0.0.1') return;

  const cleanPath = (params.pathname || '/').replace(/\/+$/, '') || '/';
  const routeKey = `${cleanPath}|${params.userRole || 'guest'}`;
  const now = Date.now();

  // Deduplicate rapid strict-mode or auth-hydration double fires on the exact same route
  if (routeKey === lastTrackedRouteKey && now - lastTrackedAtMs < 4000) {
    return;
  }

  // Finalize duration of the previous page visit before starting the next
  if (activeVisit) {
    flushActiveVisitHeartbeat(false);
    activeVisit = null;
  }

  lastTrackedRouteKey = routeKey;
  lastTrackedAtMs = now;

  const sessionId = getOrCreateSessionId();
  const isReturning = getAndMarkReturningVisitor();
  const attribution = resolveSessionAttribution(params.search || '');
  const normalizedRole = (params.userRole || 'guest').toLowerCase();

  try {
    const resp = await fetch(COLLECT_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'pageview',
        sessionId,
        isReturning,
        userId: params.userId || null,
        userRole: normalizedRole,
        path: cleanPath,
        pageTitle: (document.title || '').slice(0, 140),
        referrer: attribution.referrer,
        utmSource: attribution.utmSource,
        utmMedium: attribution.utmMedium,
        utmCampaign: attribution.utmCampaign,
        screenBucket: getScreenBucket(),
      }),
    });

    if (!resp.ok) return;
    const data = (await resp.json().catch(() => null)) as { ok?: boolean; visitId?: string | null } | null;
    if (data?.ok && data.visitId) {
      activeVisit = {
        visitId: data.visitId,
        sessionId,
        startedAtMs: Date.now(),
        lastHeartbeatMs: Date.now(),
      };
    }
  } catch {
    // Analytics must fail silently without impacting the user
  }
}
