import { supabase } from '../lib/supabase';

export type VisitorAnalyticsRange = '24h' | '7d' | '30d' | 'all';

export interface SiteVisitRow {
  id: string;
  session_id: string;
  visitor_hash: string;
  is_returning: boolean;
  user_id: string | null;
  user_role: string;
  path: string;
  page_group: string;
  page_title: string | null;
  referrer_host: string | null;
  traffic_source: string;
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  country_code: string | null;
  country_name: string | null;
  region: string | null;
  city: string | null;
  timezone: string | null;
  device_type: string;
  os_name: string;
  browser_name: string;
  screen_bucket: string | null;
  duration_seconds: number;
  is_bot: boolean;
  created_at: string;
  last_seen_at: string;
}

export interface AnalyticsBreakdownRow {
  label: string;
  secondary?: string;
  count: number;
  uniqueVisitors: number;
  sharePct: number;
  avgDurationSec?: number;
}

export interface AnalyticsTimelinePoint {
  key: string;
  label: string;
  pageviews: number;
  uniqueVisitors: number;
}

export interface AnalyticsFunnelStep {
  id: string;
  label: string;
  count: number;
  rateFromStartPct: number;
  dropFromPrevPct: number | null;
}

export interface LiveVisitorNow {
  sessionId: string;
  path: string;
  locationLabel: string;
  source: string;
  deviceType: string;
  browserName: string;
  osName: string;
  userRole: string;
  durationSeconds: number;
  lastSeenAt: string;
}

export interface RecentVisitRecord {
  id: string;
  path: string;
  pageGroup: string;
  locationLabel: string;
  countryCode: string | null;
  trafficSource: string;
  referrerHost: string | null;
  utmCampaign: string | null;
  deviceType: string;
  osName: string;
  browserName: string;
  screenBucket: string | null;
  userRole: string;
  isReturning: boolean;
  durationSeconds: number;
  createdAt: string;
}

export interface AdminVisitorAnalyticsReport {
  range: VisitorAnalyticsRange;
  includeAdmin: boolean;
  liveOnlineCount: number;
  liveVisitors: LiveVisitorNow[];
  totalPageviews: number;
  uniqueVisitors: number;
  totalSessions: number;
  avgPagesPerSession: number;
  avgDurationSeconds: number;
  bounceRatePct: number;
  returningSharePct: number;
  newVisitorsCount: number;
  returningVisitorsCount: number;
  botHitsFiltered: number;
  roleSplit: {
    guest: number;
    customer: number;
    agent: number;
    admin: number;
  };
  timeline: AnalyticsTimelinePoint[];
  topPages: AnalyticsBreakdownRow[];
  entryPages: AnalyticsBreakdownRow[];
  pageGroups: AnalyticsBreakdownRow[];
  trafficSources: AnalyticsBreakdownRow[];
  referrers: AnalyticsBreakdownRow[];
  utmCampaigns: AnalyticsBreakdownRow[];
  countries: AnalyticsBreakdownRow[];
  regions: AnalyticsBreakdownRow[];
  cities: AnalyticsBreakdownRow[];
  devices: AnalyticsBreakdownRow[];
  operatingSystems: AnalyticsBreakdownRow[];
  browsers: AnalyticsBreakdownRow[];
  screenSizes: AnalyticsBreakdownRow[];
  funnel: AnalyticsFunnelStep[];
  recentVisits: RecentVisitRecord[];
}

function getRangeStartIso(range: VisitorAnalyticsRange): string | null {
  const now = Date.now();
  if (range === '24h') return new Date(now - 24 * 60 * 60 * 1000).toISOString();
  if (range === '7d') return new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
  if (range === '30d') return new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
  return null;
}

function formatLocationLabel(row: SiteVisitRow): string {
  const parts: string[] = [];
  if (row.city) parts.push(row.city);
  if (row.region && row.region.toLowerCase() !== (row.city || '').toLowerCase()) {
    parts.push(row.region);
  }
  if (row.country_name) parts.push(row.country_name);
  else if (row.country_code) parts.push(row.country_code);
  return parts.length > 0 ? parts.join(', ') : 'Unknown location';
}

function buildBreakdown(
  rows: SiteVisitRow[],
  keyFn: (r: SiteVisitRow) => { key: string; label: string; secondary?: string } | null,
  limit = 10
): AnalyticsBreakdownRow[] {
  const total = rows.length;
  const map = new Map<
    string,
    { label: string; secondary?: string; count: number; visitors: Set<string>; durSum: number; durCount: number }
  >();

  for (const r of rows) {
    const info = keyFn(r);
    if (!info || !info.key) continue;
    let entry = map.get(info.key);
    if (!entry) {
      entry = {
        label: info.label,
        secondary: info.secondary,
        count: 0,
        visitors: new Set<string>(),
        durSum: 0,
        durCount: 0,
      };
      map.set(info.key, entry);
    }
    entry.count += 1;
    entry.visitors.add(r.visitor_hash);
    if (r.duration_seconds > 0) {
      entry.durSum += r.duration_seconds;
      entry.durCount += 1;
    }
  }

  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || b.visitors.size - a.visitors.size)
    .slice(0, limit)
    .map((item) => ({
      label: item.label,
      secondary: item.secondary,
      count: item.count,
      uniqueVisitors: item.visitors.size,
      sharePct: total > 0 ? Math.round((item.count / total) * 100) : 0,
      avgDurationSec: item.durCount > 0 ? Math.round(item.durSum / item.durCount) : 0,
    }));
}

function buildTimeline(rows: SiteVisitRow[], range: VisitorAnalyticsRange): AnalyticsTimelinePoint[] {
  const now = new Date();
  const buckets: Array<{ key: string; label: string; pageviews: number; visitors: Set<string> }> = [];
  const bucketMap = new Map<string, { key: string; label: string; pageviews: number; visitors: Set<string> }>();

  if (range === '24h') {
    for (let i = 23; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 60 * 60 * 1000);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}`;
      const hr = dt.getHours();
      const label = hr === 0 ? '12a' : hr < 12 ? `${hr}a` : hr === 12 ? '12p' : `${hr - 12}p`;
      const bucket = { key, label, pageviews: 0, visitors: new Set<string>() };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }

    for (const r of rows) {
      const dt = new Date(r.created_at);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}T${String(dt.getHours()).padStart(2, '0')}`;
      const b = bucketMap.get(key);
      if (b) {
        b.pageviews += 1;
        b.visitors.add(r.visitor_hash);
      }
    }
  } else {
    const days = range === '7d' ? 7 : 30;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

    for (let i = days - 1; i >= 0; i -= 1) {
      const dt = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const label = `${months[dt.getMonth()]} ${dt.getDate()}`;
      const bucket = { key, label, pageviews: 0, visitors: new Set<string>() };
      buckets.push(bucket);
      bucketMap.set(key, bucket);
    }

    for (const r of rows) {
      const dt = new Date(r.created_at);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
      const b = bucketMap.get(key);
      if (b) {
        b.pageviews += 1;
        b.visitors.add(r.visitor_hash);
      }
    }
  }

  return buckets.map((b) => ({
    key: b.key,
    label: b.label,
    pageviews: b.pageviews,
    uniqueVisitors: b.visitors.size,
  }));
}

export function formatDurationCompact(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  if (s < 60) return `${s}s`;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export async function fetchAdminVisitorAnalytics(
  range: VisitorAnalyticsRange = '7d',
  includeAdmin = false
): Promise<AdminVisitorAnalyticsReport> {
  const startIso = getRangeStartIso(range);
  const liveSinceIso = new Date(Date.now() - 5 * 60 * 1000).toISOString();

  let visitsQuery = supabase
    .from('site_visits')
    .select(
      'id, session_id, visitor_hash, is_returning, user_id, user_role, path, page_group, page_title, referrer_host, traffic_source, utm_source, utm_medium, utm_campaign, country_code, country_name, region, city, timezone, device_type, os_name, browser_name, screen_bucket, duration_seconds, is_bot, created_at, last_seen_at'
    )
    .order('created_at', { ascending: false })
    .limit(5000);

  if (startIso) {
    visitsQuery = visitsQuery.gte('created_at', startIso);
  }

  let bookingsFunnelQuery = supabase
    .from('bookings')
    .select('id, status, payment_status, created_at')
    .is('archived_at', null);

  if (startIso) {
    bookingsFunnelQuery = bookingsFunnelQuery.gte('created_at', startIso);
  }

  const [visitsRes, liveRes, bookingsFunnelRes] = await Promise.all([
    visitsQuery,
    supabase
      .from('site_visits')
      .select(
        'id, session_id, visitor_hash, user_role, path, traffic_source, country_code, country_name, region, city, device_type, os_name, browser_name, duration_seconds, is_bot, last_seen_at'
      )
      .gte('last_seen_at', liveSinceIso)
      .eq('is_bot', false)
      .order('last_seen_at', { ascending: false })
      .limit(200),
    bookingsFunnelQuery,
  ]);

  const rawRows = (visitsRes.data || []) as SiteVisitRow[];
  const botHitsFiltered = rawRows.filter((r) => r.is_bot).length;
  const rows = rawRows.filter((r) => {
    if (r.is_bot) return false;
    if (!includeAdmin && (r.user_role === 'admin' || r.path.startsWith('/admin'))) return false;
    return true;
  });

  // Live online visitors (deduplicated by session_id within last 5 minutes)
  const liveRaw = (liveRes.data || []) as SiteVisitRow[];
  const liveBySession = new Map<string, LiveVisitorNow>();
  for (const r of liveRaw) {
    if (!includeAdmin && (r.user_role === 'admin' || r.path.startsWith('/admin'))) continue;
    if (liveBySession.has(r.session_id)) continue;
    liveBySession.set(r.session_id, {
      sessionId: r.session_id,
      path: r.path,
      locationLabel: formatLocationLabel(r),
      source: r.traffic_source || 'Direct',
      deviceType: r.device_type || 'Desktop',
      browserName: r.browser_name || 'Other',
      osName: r.os_name || 'Other',
      userRole: r.user_role || 'guest',
      durationSeconds: Number(r.duration_seconds || 0),
      lastSeenAt: r.last_seen_at,
    });
  }
  const liveVisitors = Array.from(liveBySession.values()).slice(0, 20);

  // Session-level aggregation for bounce rate, pages/session, entry pages, funnel
  const uniqueVisitorMap = new Map<string, boolean>();
  const sessionsMap = new Map<
    string,
    {
      pages: number;
      firstRow: SiteVisitRow;
      exploredCatalog: boolean;
      startedBookingOrAuth: boolean;
    }
  >();

  let durSum = 0;
  let durCount = 0;
  const roleSplit = { guest: 0, customer: 0, agent: 0, admin: 0 };

  // Process oldest -> newest so firstRow is genuinely the session's landing/entry page
  const chronological = [...rows].reverse();
  for (const r of chronological) {
    const prevReturning = uniqueVisitorMap.get(r.visitor_hash);
    uniqueVisitorMap.set(r.visitor_hash, Boolean(prevReturning || r.is_returning));

    if (r.duration_seconds > 0) {
      durSum += r.duration_seconds;
      durCount += 1;
    }

    if (r.user_role === 'customer') roleSplit.customer += 1;
    else if (r.user_role === 'agent') roleSplit.agent += 1;
    else if (r.user_role === 'admin') roleSplit.admin += 1;
    else roleSplit.guest += 1;

    const explored =
      r.page_group === 'services' ||
      r.page_group === 'service_detail' ||
      r.page_group === 'agents' ||
      r.page_group === 'agent_profile';
    const bookingIntent = r.page_group === 'booking' || r.page_group === 'auth';

    const existing = sessionsMap.get(r.session_id);
    if (!existing) {
      sessionsMap.set(r.session_id, {
        pages: 1,
        firstRow: r,
        exploredCatalog: explored,
        startedBookingOrAuth: bookingIntent,
      });
    } else {
      existing.pages += 1;
      if (explored) existing.exploredCatalog = true;
      if (bookingIntent) existing.startedBookingOrAuth = true;
    }
  }

  const totalPageviews = rows.length;
  const uniqueVisitors = uniqueVisitorMap.size;
  const totalSessions = sessionsMap.size;
  const avgPagesPerSession =
    totalSessions > 0 ? Number((totalPageviews / totalSessions).toFixed(1)) : 0;
  const avgDurationSeconds = durCount > 0 ? Math.round(durSum / durCount) : 0;

  let singlePageSessions = 0;
  let catalogSessions = 0;
  let intentSessions = 0;
  const entryRows: SiteVisitRow[] = [];

  for (const sess of sessionsMap.values()) {
    if (sess.pages === 1) singlePageSessions += 1;
    if (sess.exploredCatalog) catalogSessions += 1;
    if (sess.startedBookingOrAuth) intentSessions += 1;
    entryRows.push(sess.firstRow);
  }

  const bounceRatePct =
    totalSessions > 0 ? Math.round((singlePageSessions / totalSessions) * 100) : 0;

  let returningVisitorsCount = 0;
  for (const isRet of uniqueVisitorMap.values()) {
    if (isRet) returningVisitorsCount += 1;
  }
  const newVisitorsCount = Math.max(0, uniqueVisitors - returningVisitorsCount);
  const returningSharePct =
    uniqueVisitors > 0 ? Math.round((returningVisitorsCount / uniqueVisitors) * 100) : 0;

  const bookingsCreated = (bookingsFunnelRes.data || []).length;
  const baseSessions = Math.max(totalSessions, 1);

  const funnel: AnalyticsFunnelStep[] = [
    {
      id: 'visited',
      label: 'Site sessions',
      count: totalSessions,
      rateFromStartPct: totalSessions > 0 ? 100 : 0,
      dropFromPrevPct: null,
    },
    {
      id: 'explored',
      label: 'Explored services or beauty agents',
      count: catalogSessions,
      rateFromStartPct: totalSessions > 0 ? Math.round((catalogSessions / baseSessions) * 100) : 0,
      dropFromPrevPct:
        totalSessions > 0 ? Math.max(0, 100 - Math.round((catalogSessions / baseSessions) * 100)) : null,
    },
    {
      id: 'intent',
      label: 'Opened booking or sign-up',
      count: intentSessions,
      rateFromStartPct: totalSessions > 0 ? Math.round((intentSessions / baseSessions) * 100) : 0,
      dropFromPrevPct:
        catalogSessions > 0
          ? Math.max(0, 100 - Math.round((intentSessions / catalogSessions) * 100))
          : null,
    },
    {
      id: 'booked',
      label: 'Live bookings created',
      count: bookingsCreated,
      rateFromStartPct: totalSessions > 0 ? Math.min(100, Math.round((bookingsCreated / baseSessions) * 100)) : 0,
      dropFromPrevPct:
        intentSessions > 0
          ? Math.max(0, 100 - Math.min(100, Math.round((bookingsCreated / intentSessions) * 100)))
          : null,
    },
  ];

  const pageGroupLabels: Record<string, string> = {
    home: 'Home page',
    services: 'Services feed',
    service_detail: 'Service details',
    agents: 'Beauty Agents directory',
    agent_profile: 'Beauty Agent profiles',
    booking: 'Booking checkout',
    auth: 'Sign in & onboarding',
    dashboard: 'Dashboards',
    marketing: 'Info, FAQ & Legal',
    other: 'Other pages',
  };

  const recentVisits: RecentVisitRecord[] = rows.slice(0, 50).map((r) => ({
    id: r.id,
    path: r.path,
    pageGroup: pageGroupLabels[r.page_group] || r.page_group,
    locationLabel: formatLocationLabel(r),
    countryCode: r.country_code,
    trafficSource: r.traffic_source || 'Direct',
    referrerHost: r.referrer_host,
    utmCampaign: r.utm_campaign,
    deviceType: r.device_type || 'Desktop',
    osName: r.os_name || 'Other',
    browserName: r.browser_name || 'Other',
    screenBucket: r.screen_bucket,
    userRole: r.user_role || 'guest',
    isReturning: r.is_returning,
    durationSeconds: Number(r.duration_seconds || 0),
    createdAt: r.created_at,
  }));

  return {
    range,
    includeAdmin,
    liveOnlineCount: liveBySession.size,
    liveVisitors,
    totalPageviews,
    uniqueVisitors,
    totalSessions,
    avgPagesPerSession,
    avgDurationSeconds,
    bounceRatePct,
    returningSharePct,
    newVisitorsCount,
    returningVisitorsCount,
    botHitsFiltered,
    roleSplit,
    timeline: buildTimeline(rows, range),
    topPages: buildBreakdown(rows, (r) => ({ key: r.path, label: r.path, secondary: pageGroupLabels[r.page_group] || r.page_group }), 12),
    entryPages: buildBreakdown(entryRows, (r) => ({ key: r.path, label: r.path, secondary: pageGroupLabels[r.page_group] || r.page_group }), 8),
    pageGroups: buildBreakdown(rows, (r) => ({ key: r.page_group, label: pageGroupLabels[r.page_group] || r.page_group }), 10),
    trafficSources: buildBreakdown(rows, (r) => ({ key: r.traffic_source || 'Direct', label: r.traffic_source || 'Direct' }), 10),
    referrers: buildBreakdown(
      rows,
      (r) => (r.referrer_host ? { key: r.referrer_host, label: r.referrer_host, secondary: r.traffic_source } : null),
      10
    ),
    utmCampaigns: buildBreakdown(
      rows,
      (r) =>
        r.utm_campaign || r.utm_source
          ? {
              key: `${r.utm_source || 'none'}|${r.utm_medium || 'none'}|${r.utm_campaign || 'none'}`,
              label: r.utm_campaign || r.utm_source || 'Campaign',
              secondary: [r.utm_source, r.utm_medium].filter(Boolean).join(' / ') || undefined,
            }
          : null,
      10
    ),
    countries: buildBreakdown(
      rows,
      (r) => {
        const label = r.country_name || r.country_code || 'Unknown';
        return { key: label, label, secondary: r.country_code || undefined };
      },
      10
    ),
    regions: buildBreakdown(
      rows,
      (r) =>
        r.region
          ? {
              key: `${r.region}|${r.country_code || ''}`,
              label: r.region,
              secondary: r.country_name || r.country_code || undefined,
            }
          : null,
      12
    ),
    cities: buildBreakdown(
      rows,
      (r) =>
        r.city
          ? {
              key: `${r.city}|${r.region || ''}|${r.country_code || ''}`,
              label: r.city,
              secondary: [r.region, r.country_name || r.country_code].filter(Boolean).join(', ') || undefined,
            }
          : null,
      15
    ),
    devices: buildBreakdown(rows, (r) => ({ key: r.device_type || 'Desktop', label: r.device_type || 'Desktop' }), 5),
    operatingSystems: buildBreakdown(rows, (r) => ({ key: r.os_name || 'Other', label: r.os_name || 'Other' }), 8),
    browsers: buildBreakdown(rows, (r) => ({ key: r.browser_name || 'Other', label: r.browser_name || 'Other' }), 10),
    screenSizes: buildBreakdown(
      rows,
      (r) => (r.screen_bucket ? { key: r.screen_bucket, label: r.screen_bucket } : null),
      8
    ),
    funnel,
    recentVisits,
  };
}
