import crypto from 'node:crypto';

const SUPABASE_URL = (
  process.env.VITE_SUPABASE_URL || 'https://oldcuvmiwnvrtypnxwou.supabase.co'
).replace(/\/+$/, '');
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';

const RATE_WINDOW_MS = 60_000;
const RATE_MAX_HITS = 90;
const ipHits = new Map<string, number[]>();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const NIGERIA_STATE_NAMES: Record<string, string> = {
  AB: 'Abia',
  AD: 'Adamawa',
  AK: 'Akwa Ibom',
  AN: 'Anambra',
  BA: 'Bauchi',
  BY: 'Bayelsa',
  BE: 'Benue',
  BO: 'Borno',
  CR: 'Cross River',
  DE: 'Delta',
  EB: 'Ebonyi',
  ED: 'Edo',
  EK: 'Ekiti',
  EN: 'Enugu',
  FC: 'FCT Abuja',
  GO: 'Gombe',
  IM: 'Imo',
  JI: 'Jigawa',
  KD: 'Kaduna',
  KN: 'Kano',
  KT: 'Katsina',
  KE: 'Kebbi',
  KO: 'Kogi',
  KW: 'Kwara',
  LA: 'Lagos',
  NA: 'Nasarawa',
  NI: 'Niger',
  OG: 'Ogun',
  ON: 'Ondo',
  OS: 'Osun',
  OY: 'Oyo',
  PL: 'Plateau',
  RI: 'Rivers',
  SO: 'Sokoto',
  TA: 'Taraba',
  YO: 'Yobe',
  ZA: 'Zamfara',
};

const BOT_UA_RE =
  /bot|crawler|spider|slurp|mediapartners|facebookexternalhit|whatsapp|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|bingpreview|headlesschrome|playwright|puppeteer|lighthouse|gtmetrix|pagespeed|curl\/|wget\/|python-requests|go-http-client|axios\/|uptime|pingdom|vercel-screenshot/i;

function getHeader(req: any, name: string): string {
  const val = req?.headers?.[name] ?? req?.headers?.[name.toLowerCase()];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

function getClientIp(req: any): string {
  const xff = getHeader(req, 'x-forwarded-for');
  return (
    getHeader(req, 'x-vercel-forwarded-for').split(',')[0]?.trim() ||
    getHeader(req, 'cf-connecting-ip') ||
    xff.split(',')[0]?.trim() ||
    getHeader(req, 'x-real-ip') ||
    'unknown'
  );
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (ipHits.get(ip) || []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_MAX_HITS) {
    ipHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipHits.set(ip, recent);
  if (ipHits.size > 3000) {
    const first = ipHits.keys().next().value;
    if (first) ipHits.delete(first);
  }
  return false;
}

function safeDecodeHeader(raw: string): string {
  if (!raw) return '';
  try {
    return decodeURIComponent(raw).replace(/\s+/g, ' ').trim();
  } catch {
    return raw.trim();
  }
}

function resolveCountryName(code: string): string | null {
  if (!code || code.length !== 2) return null;
  try {
    const display = new Intl.DisplayNames(['en'], { type: 'region' });
    return display.of(code.toUpperCase()) || code.toUpperCase();
  } catch {
    return code.toUpperCase();
  }
}

function resolveRegionName(countryCode: string, regionCode: string): string | null {
  const clean = safeDecodeHeader(regionCode);
  if (!clean) return null;
  if (countryCode.toUpperCase() === 'NG') {
    return NIGERIA_STATE_NAMES[clean.toUpperCase()] || clean;
  }
  return clean;
}

function parseUserAgent(ua: string): {
  deviceType: 'Mobile' | 'Tablet' | 'Desktop';
  osName: string;
  browserName: string;
  isBot: boolean;
} {
  const isBot = !ua || BOT_UA_RE.test(ua);

  let deviceType: 'Mobile' | 'Tablet' | 'Desktop' = 'Desktop';
  if (/ipad|tablet|playbook|silk|android(?!.*mobile)/i.test(ua)) {
    deviceType = 'Tablet';
  } else if (/iphone|ipod|android.*mobile|windows phone|iemobile|opera mini|mobile/i.test(ua)) {
    deviceType = 'Mobile';
  }

  let osName = 'Other';
  if (/iphone|ipad|ipod/i.test(ua)) osName = 'iOS';
  else if (/android/i.test(ua)) osName = 'Android';
  else if (/windows/i.test(ua)) osName = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) osName = 'macOS';
  else if (/cros/i.test(ua)) osName = 'ChromeOS';
  else if (/linux/i.test(ua)) osName = 'Linux';

  let browserName = 'Other';
  if (/instagram/i.test(ua)) browserName = 'Instagram';
  else if (/whatsapp/i.test(ua)) browserName = 'WhatsApp';
  else if (/musical_ly|tiktok|bytedance/i.test(ua)) browserName = 'TikTok';
  else if (/fban|fbav|fb_iab/i.test(ua)) browserName = 'Facebook';
  else if (/snapchat/i.test(ua)) browserName = 'Snapchat';
  else if (/linkedinapp/i.test(ua)) browserName = 'LinkedIn';
  else if (/twitter/i.test(ua)) browserName = 'X (Twitter)';
  else if (/samsungbrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/edg\//i.test(ua) || /edgios|edga/i.test(ua)) browserName = 'Edge';
  else if (/opr\/|opera/i.test(ua)) browserName = 'Opera';
  else if (/firefox|fxios/i.test(ua)) browserName = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browserName = 'Chrome';
  else if (/safari/i.test(ua)) browserName = 'Safari';

  return { deviceType, osName, browserName, isBot };
}

function parseReferrerAndSource(
  rawReferrer: string,
  utmSource: string,
  browserName: string
): { referrerHost: string | null; trafficSource: string } {
  const cleanUtm = utmSource.trim().toLowerCase();
  let host: string | null = null;

  if (rawReferrer) {
    try {
      const parsed = new URL(rawReferrer);
      const hostname = parsed.hostname.replace(/^www\./i, '').toLowerCase();
      if (
        hostname &&
        hostname !== 'everythingbeauty.app' &&
        !hostname.endsWith('.everythingbeauty.app') &&
        hostname !== 'localhost' &&
        !hostname.endsWith('.vercel.app')
      ) {
        host = hostname.slice(0, 120);
      }
    } catch {
      // Ignore malformed referrer URLs
    }
  }

  const probe = `${cleanUtm} ${host || ''}`.trim();

  if (/\b(ig|instagram)\b|instagram\.com/i.test(probe) || browserName === 'Instagram') {
    return { referrerHost: host || 'instagram.com', trafficSource: 'Instagram' };
  }
  if (/whatsapp|wa\.me|l\.wl\.co/i.test(probe) || browserName === 'WhatsApp') {
    return { referrerHost: host || 'whatsapp.com', trafficSource: 'WhatsApp' };
  }
  if (/tiktok/i.test(probe) || browserName === 'TikTok') {
    return { referrerHost: host || 'tiktok.com', trafficSource: 'TikTok' };
  }
  if (/google\.|gclid|google_search/i.test(probe)) {
    return { referrerHost: host || 'google.com', trafficSource: 'Google' };
  }
  if (/facebook|fb\.com|fbclid|\bfb\b/i.test(probe) || browserName === 'Facebook') {
    return { referrerHost: host || 'facebook.com', trafficSource: 'Facebook' };
  }
  if (/twitter|t\.co|x\.com/i.test(probe) || browserName === 'X (Twitter)') {
    return { referrerHost: host || 'x.com', trafficSource: 'X (Twitter)' };
  }
  if (/youtube|youtu\.be/i.test(probe)) {
    return { referrerHost: host || 'youtube.com', trafficSource: 'YouTube' };
  }
  if (/linkedin|lnkd\.in/i.test(probe) || browserName === 'LinkedIn') {
    return { referrerHost: host || 'linkedin.com', trafficSource: 'LinkedIn' };
  }
  if (/snapchat/i.test(probe) || browserName === 'Snapchat') {
    return { referrerHost: host || 'snapchat.com', trafficSource: 'Snapchat' };
  }
  if (/bing\.com|duckduckgo\.com|yahoo\.com|ecosia\.org/i.test(probe)) {
    return { referrerHost: host, trafficSource: 'Search' };
  }
  if (cleanUtm) {
    const titled = cleanUtm.charAt(0).toUpperCase() + cleanUtm.slice(1, 36);
    return { referrerHost: host, trafficSource: titled };
  }
  if (host) {
    return { referrerHost: host, trafficSource: 'Referral' };
  }
  return { referrerHost: null, trafficSource: 'Direct' };
}

function classifyPageGroup(path: string): string {
  const clean = path.split('?')[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return 'home';
  if (clean === '/services') return 'services';
  if (clean.startsWith('/services/')) return 'service_detail';
  if (clean === '/agents') return 'agents';
  if (clean.startsWith('/book/') || clean.startsWith('/booking/')) return 'booking';
  if (clean === '/auth' || clean === '/reset-password' || clean === '/admin/login') return 'auth';
  if (
    clean === '/dashboard' ||
    clean.startsWith('/customer/') ||
    clean === '/agent/dashboard' ||
    clean.startsWith('/admin/') ||
    clean === '/create-service' ||
    clean === '/agent/create-service'
  ) {
    return 'dashboard';
  }
  if (
    ['/about', '/how-it-works', '/faq', '/contact', '/terms', '/privacy', '/partner-agreement'].includes(clean)
  ) {
    return 'marketing';
  }
  if (clean.startsWith('/agent/') || clean.startsWith('/agents/') || /^\/[^/]+$/.test(clean)) {
    return 'agent_profile';
  }
  return 'other';
}

function parseJsonBody(req: any): Record<string, any> | null {
  if (!req?.body) return null;
  if (typeof req.body === 'object') return req.body as Record<string, any>;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body) as Record<string, any>;
    } catch {
      return null;
    }
  }
  return null;
}

export default async function handler(req: any, res: any) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ ok: false, error: 'Method not allowed' });
    return;
  }

  const clientIp = getClientIp(req);
  if (isRateLimited(clientIp)) {
    res.status(429).json({ ok: false, error: 'Rate limit exceeded' });
    return;
  }

  const body = parseJsonBody(req);
  if (!body) {
    res.status(400).json({ ok: false, error: 'Invalid payload' });
    return;
  }

  const rpcHeaders = {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    'Content-Type': 'application/json',
  };

  // Mode 1: Heartbeat / duration update on leave or active stay
  if (body.type === 'heartbeat') {
    const visitId = typeof body.visitId === 'string' ? body.visitId.trim() : '';
    const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim().slice(0, 80) : '';
    const durationSeconds = Math.max(0, Math.min(7200, Math.round(Number(body.durationSeconds || 0))));

    if (!UUID_RE.test(visitId) || sessionId.length < 8) {
      res.status(200).json({ ok: false });
      return;
    }

    try {
      await fetch(`${SUPABASE_URL}/rest/v1/rpc/update_site_visit_heartbeat`, {
        method: 'POST',
        headers: rpcHeaders,
        body: JSON.stringify({
          p_visit_id: visitId,
          p_session_id: sessionId,
          p_duration_seconds: durationSeconds,
        }),
      });
    } catch (err) {
      console.error('analytics heartbeat error:', err);
    }

    res.status(200).json({ ok: true });
    return;
  }

  // Mode 2: Pageview capture with native Vercel edge geolocation headers
  const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim().slice(0, 80) : '';
  if (sessionId.length < 8) {
    res.status(400).json({ ok: false, error: 'Missing sessionId' });
    return;
  }

  const rawPath = typeof body.path === 'string' ? body.path.trim() : '/';
  const cleanPath = (rawPath.startsWith('/') ? rawPath : `/${rawPath}`).split('?')[0].slice(0, 240);
  const pageTitle = typeof body.pageTitle === 'string' ? body.pageTitle.trim().slice(0, 140) : null;
  const rawReferrer = typeof body.referrer === 'string' ? body.referrer.trim().slice(0, 400) : '';
  const utmSource = typeof body.utmSource === 'string' ? body.utmSource.trim().slice(0, 80) : '';
  const utmMedium = typeof body.utmMedium === 'string' ? body.utmMedium.trim().slice(0, 80) : '';
  const utmCampaign = typeof body.utmCampaign === 'string' ? body.utmCampaign.trim().slice(0, 100) : '';
  const screenBucket = typeof body.screenBucket === 'string' ? body.screenBucket.trim().slice(0, 24) : null;
  const isReturning = Boolean(body.isReturning);
  const userId =
    typeof body.userId === 'string' && UUID_RE.test(body.userId.trim()) ? body.userId.trim() : null;
  const rawRole = typeof body.userRole === 'string' ? body.userRole.trim().toLowerCase() : 'guest';
  const userRole = ['guest', 'customer', 'agent', 'admin'].includes(rawRole) ? rawRole : 'guest';

  const userAgent = getHeader(req, 'user-agent');
  const { deviceType, osName, browserName, isBot } = parseUserAgent(userAgent);
  const { referrerHost, trafficSource } = parseReferrerAndSource(rawReferrer, utmSource, browserName);
  const pageGroup = classifyPageGroup(cleanPath);

  // Native Vercel Edge Geolocation Headers (zero external API keys, zero quota limits)
  const countryCode = getHeader(req, 'x-vercel-ip-country').toUpperCase().slice(0, 2);
  const countryName = resolveCountryName(countryCode);
  const region = resolveRegionName(countryCode, getHeader(req, 'x-vercel-ip-country-region'));
  const city = safeDecodeHeader(getHeader(req, 'x-vercel-ip-city')).slice(0, 80) || null;
  const timezone = safeDecodeHeader(getHeader(req, 'x-vercel-ip-timezone')).slice(0, 60) || null;

  // Privacy-safe daily visitor fingerprint hash (never stores raw IP)
  const utcDay = new Date().toISOString().slice(0, 10);
  const visitorHash = crypto
    .createHash('sha256')
    .update(`${clientIp}|${userAgent.slice(0, 160)}|${utcDay}|eb-v1`)
    .digest('hex')
    .slice(0, 32);

  try {
    const rpcResp = await fetch(`${SUPABASE_URL}/rest/v1/rpc/record_site_visit`, {
      method: 'POST',
      headers: rpcHeaders,
      body: JSON.stringify({
        p_session_id: sessionId,
        p_visitor_hash: visitorHash,
        p_is_returning: isReturning,
        p_user_id: userId,
        p_user_role: userRole,
        p_path: cleanPath,
        p_page_group: pageGroup,
        p_page_title: pageTitle,
        p_referrer_host: referrerHost,
        p_traffic_source: trafficSource,
        p_utm_source: utmSource || null,
        p_utm_medium: utmMedium || null,
        p_utm_campaign: utmCampaign || null,
        p_country_code: countryCode || null,
        p_country_name: countryName,
        p_region: region,
        p_city: city,
        p_timezone: timezone,
        p_device_type: deviceType,
        p_os_name: osName,
        p_browser_name: browserName,
        p_screen_bucket: screenBucket,
        p_is_bot: isBot,
      }),
    });

    if (!rpcResp.ok) {
      const errTxt = await rpcResp.text().catch(() => '');
      console.error('record_site_visit rpc failed:', rpcResp.status, errTxt.slice(0, 200));
      res.status(200).json({ ok: false });
      return;
    }

    const visitId = await rpcResp.json().catch(() => null);
    res.status(200).json({ ok: true, visitId: typeof visitId === 'string' ? visitId : null });
  } catch (err) {
    console.error('analytics collect exception:', err);
    res.status(200).json({ ok: false });
  }
}
