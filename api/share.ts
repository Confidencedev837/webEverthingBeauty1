const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || 'https://oldcuvmiwnvrtypnxwou.supabase.co').replace(/\/+$/, '');
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';
const SITE_ORIGIN = 'https://www.everythingbeauty.app';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/logo.jpg`;

let cachedShellHtml = '';
let cachedShellAt = 0;
const SHELL_TTL_MS = 60_000;

const SHARE_RATE_WINDOW_MS = 60_000;
const SHARE_RATE_MAX_HITS = 60;
const shareIpHits = new Map<string, number[]>();

function isShareRateLimited(req: any): boolean {
  const xff = String(req?.headers?.['x-forwarded-for'] || '');
  const ip =
    String(req?.headers?.['cf-connecting-ip'] || '').trim() ||
    xff.split(',')[0]?.trim() ||
    String(req?.headers?.['x-real-ip'] || '').trim() ||
    'unknown';
  const now = Date.now();
  const cutoff = now - SHARE_RATE_WINDOW_MS;
  const recent = (shareIpHits.get(ip) || []).filter((ts) => ts > cutoff);
  if (recent.length >= SHARE_RATE_MAX_HITS) {
    shareIpHits.set(ip, recent);
    return true;
  }
  recent.push(now);
  shareIpHits.set(ip, recent);
  if (shareIpHits.size > 2000) {
    const first = shareIpHits.keys().next().value;
    if (first) shareIpHits.delete(first);
  }
  return false;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toTitleCase(raw: string): string {
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => (word ? word.charAt(0).toUpperCase() + word.slice(1) : ''))
    .join(' ');
}

function truncateClean(raw: string, maxLen: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim();
  if (!cleaned) return '';
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 3);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.trimEnd()}...`;
}

function formatDurationHuman(mins?: number | null): string {
  const value = Number(mins || 0);
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value < 60) return `${value} mins`;
  const hrs = Math.floor(value / 60);
  const rem = value % 60;
  const hrLabel = hrs === 1 ? '1 hr' : `${hrs} hrs`;
  return rem > 0 ? `${hrLabel} ${rem} mins` : hrLabel;
}

function isVideoAsset(url?: string): boolean {
  if (!url) return false;
  return /\.(mp4|mov|webm|m4v)(\?|$)/i.test(url);
}

/**
 * Normalizes any local or proxied `/api/eb/storage/...` URL to the direct public
 * Supabase Storage URL so WhatsApp, Facebook, X, and browsers can always load it.
 */
function normalizeExternalMediaUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';

  const proxyIdx = trimmed.indexOf('/api/eb/');
  if (proxyIdx !== -1) {
    return `${SUPABASE_URL}/${trimmed.slice(proxyIdx + '/api/eb/'.length)}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (trimmed.startsWith('/')) {
    return `${SITE_ORIGIN}${trimmed}`;
  }
  return '';
}

function guessImageMime(url: string): string {
  if (/\.png(\?|$)/i.test(url)) return 'image/png';
  if (/\.webp(\?|$)/i.test(url)) return 'image/webp';
  return 'image/jpeg';
}

function pickPreviewImage(
  imageField?: string | string[] | null,
  gallery?: Array<string | { type?: string; url?: string; thumbnail?: string }> | null,
  fallbackUrl?: string | null
): string {
  const candidates: Array<string | undefined | null> = [];
  if (Array.isArray(imageField)) {
    candidates.push(...imageField);
  } else if (typeof imageField === 'string') {
    candidates.push(imageField);
  }

  if (Array.isArray(gallery)) {
    for (const item of gallery) {
      if (typeof item === 'string') {
        candidates.push(item);
      } else if (item) {
        candidates.push(item.thumbnail, item.url);
      }
    }
  }

  candidates.push(fallbackUrl);

  for (const candidate of candidates) {
    const normalized = normalizeExternalMediaUrl(candidate);
    if (normalized && !isVideoAsset(normalized)) {
      return normalized;
    }
  }

  return DEFAULT_OG_IMAGE;
}

function computeAverageRating(reviews?: Array<{ rating?: number | string }> | null): {
  avg: number;
  count: number;
} {
  if (!Array.isArray(reviews) || reviews.length === 0) {
    return { avg: 0, count: 0 };
  }
  const nums = reviews
    .map((r) => Number(r?.rating))
    .filter((n) => Number.isFinite(n) && n > 0 && n <= 5);
  if (nums.length === 0) return { avg: 0, count: 0 };
  const sum = nums.reduce((acc, n) => acc + n, 0);
  return { avg: Number((sum / nums.length).toFixed(1)), count: nums.length };
}

function isLinkPreviewCrawler(userAgent: string): boolean {
  return /whatsapp|facebookexternalhit|facebot|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|applebot|embedly|quora|outbrain|vkshare|w3c_validator|googlebot|bingbot|bot|crawler|spider|preview/i.test(
    userAgent
  );
}

async function fetchSpaShellHtml(): Promise<string> {
  const now = Date.now();
  if (cachedShellHtml && now - cachedShellAt < SHELL_TTL_MS) {
    return cachedShellHtml;
  }
  try {
    const resp = await fetch(`${SITE_ORIGIN}/index.html`, {
      headers: { Accept: 'text/html' },
    });
    if (resp.ok) {
      const html = await resp.text();
      if (html.includes('<div id="root">')) {
        cachedShellHtml = html;
        cachedShellAt = now;
        return html;
      }
    }
  } catch {
    // Fall back cleanly to lightweight HTML below
  }
  return cachedShellHtml;
}

function buildOgMetaBlock(meta: {
  title: string;
  description: string;
  image: string;
  imageMime: string;
  imageAlt: string;
  canonicalUrl: string;
}): string {
  return [
    `<title>${escapeHtml(meta.title)}</title>`,
    `<meta name="description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:site_name" content="Everything Beauty" />`,
    `<meta property="og:type" content="website" />`,
    `<meta property="og:title" content="${escapeHtml(meta.title)}" />`,
    `<meta property="og:description" content="${escapeHtml(meta.description)}" />`,
    `<meta property="og:image" content="${escapeHtml(meta.image)}" />`,
    `<meta property="og:image:secure_url" content="${escapeHtml(meta.image)}" />`,
    `<meta property="og:image:type" content="${meta.imageMime}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(meta.imageAlt)}" />`,
    `<meta property="og:url" content="${escapeHtml(meta.canonicalUrl)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(meta.title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(meta.description)}" />`,
    `<meta name="twitter:image" content="${escapeHtml(meta.image)}" />`,
    `<link rel="canonical" href="${escapeHtml(meta.canonicalUrl)}" />`,
  ].join('\n  ');
}

function injectMetaIntoShell(shellHtml: string, ogBlock: string): string {
  // Remove existing generic title / description / og / twitter / canonical tags before injecting fresh ones
  const stripped = shellHtml
    .replace(/<title>[\s\S]*?<\/title>/gi, '')
    .replace(/<meta\s+name="description"[^>]*>/gi, '')
    .replace(/<meta\s+property="og:[^"]+"[^>]*>/gi, '')
    .replace(/<meta\s+name="twitter:[^"]+"[^>]*>/gi, '')
    .replace(/<link\s+rel="canonical"[^>]*>/gi, '');

  return stripped.replace(/<\/head>/i, `  ${ogBlock}\n</head>`);
}

export default async function handler(req: any, res: any) {
  const type = req.query?.type === 'agent' ? 'agent' : 'service';
  const id = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
  const userAgent = String(req.headers?.['user-agent'] || '');
  const isBot = isLinkPreviewCrawler(userAgent);

  if (!isBot && isShareRateLimited(req)) {
    res.setHeader('Retry-After', '60');
    res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
    return;
  }

  let resolvedPath = type === 'agent' ? `/${id}` : `/services/${id}`;
  let title = 'Everything Beauty — Verified Nigerian Beauty Agents';
  let description =
    'Book verified makeup artists, hairstylists, nail technicians, and barbers straight to your doorstep.';
  let image = DEFAULT_OG_IMAGE;
  let imageAlt = 'Everything Beauty';

  const supabaseHeaders = {
    apikey: SUPABASE_ANON_KEY,
    Accept: 'application/json',
  };

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  const isSlug = /^[a-z0-9][a-z0-9-]{0,64}$/i.test(id);

  if (isUuid || isSlug) {
    try {
      if (type === 'service') {
        const filter = isUuid
          ? `id=eq.${encodeURIComponent(id)}`
          : `slug=eq.${encodeURIComponent(id.toLowerCase())}`;
        // Single embedded query pulls service, specialist, AND live review ratings in one round trip
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/services?${filter}&select=id,slug,name,category,price,description,image_url,duration_mins,agent:agent_id(slug,full_name,location,avatar_url,banner_url),reviews(rating)`,
          { headers: supabaseHeaders }
        );
        const rows = (await resp.json().catch(() => [])) as any[];
        const row = Array.isArray(rows) ? rows[0] : null;

        if (row) {
          resolvedPath = `/services/${row.slug || row.id}`;
          const agent = Array.isArray(row.agent) ? row.agent[0] : row.agent;
          const priceNgn = Number(row.price || 0);
          const priceLabel = priceNgn > 0 ? `₦${priceNgn.toLocaleString('en-NG')}` : '';
          const durationLabel = formatDurationHuman(row.duration_mins);
          const { avg: ratingAvg, count: reviewCount } = computeAverageRating(row.reviews);
          const ratingLabel =
            reviewCount > 0
              ? `Rated ${ratingAvg}/5 (${reviewCount})`
              : 'New listing';
          const specialistName = agent?.full_name ? toTitleCase(String(agent.full_name)) : '';

          // Clean, readable title — never all caps
          title = priceLabel
            ? `${row.name} · ${priceLabel}`
            : String(row.name || 'Beauty Service');

          // Compact structured metadata: Price · Duration · Rating — short description with "..."
          const metaParts: string[] = [];
          if (priceLabel) metaParts.push(priceLabel);
          if (durationLabel) metaParts.push(durationLabel);
          metaParts.push(ratingLabel);
          if (specialistName) metaParts.push(`by ${specialistName}`);

          const rawDesc = row.description ? String(row.description) : '';
          const shortDesc = truncateClean(rawDesc, 95);
          description = shortDesc
            ? `${metaParts.join(' · ')} — ${shortDesc}`
            : `${metaParts.join(' · ')} · Book on Everything Beauty.`;

          // Always prefer the first real cover image; fall back to specialist portrait if video-only
          image = pickPreviewImage(row.image_url, null, agent?.avatar_url || agent?.banner_url);
          imageAlt = `${row.name}${priceLabel ? ` · ${priceLabel}` : ''}${durationLabel ? ` · ${durationLabel}` : ''}`;
        }
      } else {
        const profileFilter = isUuid
          ? `id=eq.${encodeURIComponent(id)}`
          : `slug=eq.${encodeURIComponent(id.toLowerCase())}`;
        const profileResp = await fetch(
          `${SUPABASE_URL}/rest/v1/profiles?${profileFilter}&select=id,slug,full_name,specialization,location,bio,avatar_url,banner_url,gallery,years_exp`,
          { headers: supabaseHeaders }
        );
        const profiles = (await profileResp.json().catch(() => [])) as any[];
        const row = Array.isArray(profiles) ? profiles[0] : null;

        if (row) {
          resolvedPath = `/${row.slug || row.id}`;
          const servicesResp = await fetch(
            `${SUPABASE_URL}/rest/v1/services?agent_id=eq.${encodeURIComponent(row.id)}&select=id,price,image_url,reviews(rating)&limit=8`,
            { headers: supabaseHeaders }
          );
          const agentServices = ((await servicesResp.json().catch(() => [])) as any[]) || [];

          const fullName = row.full_name ? toTitleCase(String(row.full_name)) : 'Verified Beauty Agent';
          const specialty = row.specialization
            ? toTitleCase(String(row.specialization))
            : 'Beauty Agent';
          const loc = row.location ? String(row.location).trim() : '';

          const prices = agentServices
            .map((s) => Number(s?.price || 0))
            .filter((p) => p > 0);
          const minPrice = prices.length > 0 ? Math.min(...prices) : 0;

          const allRatings = agentServices.flatMap((s) => (Array.isArray(s?.reviews) ? s.reviews : []));
          const { avg: agentAvg, count: agentReviewCount } = computeAverageRating(allRatings);

          title = `${fullName} · ${specialty}`;

          const highlights: string[] = [];
          if (loc) highlights.push(loc);
          if (minPrice > 0) highlights.push(`From ₦${minPrice.toLocaleString('en-NG')}`);
          if (agentReviewCount > 0) highlights.push(`Rated ${agentAvg}/5 (${agentReviewCount})`);
          else if (row.years_exp) highlights.push(`${row.years_exp}+ yrs exp`);

          const bioSnippet = truncateClean(String(row.bio || ''), 95);
          description = bioSnippet
            ? `${highlights.join(' · ')} — ${bioSnippet}`
            : `${highlights.join(' · ')} · Book ${fullName} on Everything Beauty.`;

          let portfolioImage = '';
          for (const svc of agentServices) {
            const candidate = pickPreviewImage(svc?.image_url);
            if (candidate !== DEFAULT_OG_IMAGE) {
              portfolioImage = candidate;
              break;
            }
          }

          image = pickPreviewImage(
            row.avatar_url || row.banner_url,
            row.gallery,
            portfolioImage
          );
          imageAlt = `${fullName} — ${specialty}`;
        }
      }
    } catch {
      // Fallback cleanly to default brand metadata
    }
  }

  const canonicalUrl = `${SITE_ORIGIN}${resolvedPath}`;
  const imageMime = guessImageMime(image);
  const ogBlock = buildOgMetaBlock({
    title,
    description,
    image,
    imageMime,
    imageAlt,
    canonicalUrl,
  });

  res.setHeader('Content-Type', 'text/html; charset=utf-8');

  // Serve the exact SAME real Vite SPA shell with dynamic OG tags baked into <head>
  // to BOTH preview crawlers and human browsers — zero CDN cache-poisoning and zero redirect hops!
  const shell = await fetchSpaShellHtml();
  if (shell) {
    res.setHeader('Cache-Control', 'public, s-maxage=120, stale-while-revalidate=600');
    res.status(200).send(injectMetaIntoShell(shell, ogBlock));
    return;
  }

  // Emergency fallback only if /index.html could not be fetched
  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  ${ogBlock}
</head>
<body style="font-family:system-ui,sans-serif;background:#FAF8FD;color:#191521;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
  <div>
    <p style="font-weight:700;margin-bottom:8px;">${escapeHtml(title)}</p>
    <p style="font-size:14px;color:#5E586B;margin-bottom:16px;">${escapeHtml(description)}</p>
    <a href="${escapeHtml(canonicalUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#6C35A6;color:#fff;text-decoration:none;font-weight:700;font-size:14px;">Open in Everything Beauty</a>
  </div>
</body>
</html>`;

  res.setHeader('Cache-Control', 'no-store');
  res.status(200).send(html);
}
