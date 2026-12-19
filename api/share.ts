const SUPABASE_URL = (process.env.VITE_SUPABASE_URL || 'https://oldcuvmiwnvrtypnxwou.supabase.co').replace(/\/+$/, '');
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  process.env.SUPABASE_ANON_KEY ||
  'sb_publishable_5_65_nDIk9Y8yLmK8-IOIg_OSQPGEMc';
const SITE_ORIGIN = 'https://www.everythingbeauty.app';
const DEFAULT_OG_IMAGE = `${SITE_ORIGIN}/logo.jpg`;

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
 * Rewrites any local or proxied `/api/eb/storage/...` URL to the direct public
 * Supabase Storage URL so WhatsApp / Facebook / X crawlers can always download it.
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

function isLinkPreviewCrawler(userAgent: string): boolean {
  return /whatsapp|facebookexternalhit|facebot|twitterbot|linkedinbot|telegrambot|slackbot|discordbot|pinterest|applebot|embedly|quora|outbrain|vkshare|w3c_validator/i.test(
    userAgent
  );
}

export default async function handler(req: any, res: any) {
  const type = req.query?.type === 'agent' ? 'agent' : 'service';
  const id = typeof req.query?.id === 'string' ? req.query.id.trim() : '';
  const userAgent = String(req.headers?.['user-agent'] || '');
  const isBot = isLinkPreviewCrawler(userAgent);

  let resolvedPath = type === 'agent' ? `/${id}` : `/services/${id}`;
  let title = 'Everything Beauty — Verified Nigerian Beauty Specialists';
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
        const resp = await fetch(
          `${SUPABASE_URL}/rest/v1/services?${filter}&select=id,slug,name,category,price,description,image_url,duration_mins,agent:agent_id(slug,full_name,location,avatar_url,banner_url)`,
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
          const specialistName = agent?.full_name ? toTitleCase(String(agent.full_name)) : '';
          const locationText = agent?.location ? String(agent.location).trim() : '';

          // Punchy WhatsApp title carrying name + price immediately
          title = priceLabel
            ? `${row.name} · ${priceLabel}`
            : `${row.name} | Everything Beauty`;

          // Clear structured preview details: duration, specialist, location, brief intro
          const metaBits: string[] = [];
          if (durationLabel) metaBits.push(durationLabel);
          if (priceLabel) metaBits.push(priceLabel);
          if (specialistName) metaBits.push(`by ${specialistName}`);
          if (locationText) metaBits.push(locationText);

          const rawDesc = row.description ? String(row.description).replace(/\s+/g, ' ').trim() : '';
          const shortDesc = rawDesc.length > 90 ? `${rawDesc.slice(0, 87)}...` : rawDesc;
          description = shortDesc
            ? `${metaBits.join(' · ')} — ${shortDesc}`
            : `${metaBits.join(' · ')} · Book safely on Everything Beauty.`;

          image = pickPreviewImage(row.image_url, null, agent?.avatar_url || agent?.banner_url);
          imageAlt = `${row.name}${priceLabel ? ` (${priceLabel})` : ''}${durationLabel ? ` · ${durationLabel}` : ''}`;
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
        const agentServicesResp = row?.id
          ? await fetch(
              `${SUPABASE_URL}/rest/v1/services?agent_id=eq.${encodeURIComponent(row.id)}&select=id,name,price,image_url&limit=5`,
              { headers: supabaseHeaders }
            )
          : null;
        const agentServices = agentServicesResp
          ? ((await agentServicesResp.json().catch(() => [])) as any[])
          : [];

        if (row) {
          resolvedPath = `/${row.slug || row.id}`;
          const fullName = row.full_name ? toTitleCase(String(row.full_name)) : 'Verified Specialist';
          const specialty = row.specialization
            ? toTitleCase(String(row.specialization))
            : 'Beauty Specialist';
          const loc = row.location ? String(row.location).trim() : '';

          const prices = Array.isArray(agentServices)
            ? agentServices.map((s) => Number(s?.price || 0)).filter((p) => p > 0)
            : [];
          const minPrice = prices.length > 0 ? Math.min(...prices) : 0;
          const serviceCount = Array.isArray(agentServices) ? agentServices.length : 0;

          title = `${fullName} · ${specialty}`;

          const highlights: string[] = [];
          if (loc) highlights.push(loc);
          if (row.years_exp) highlights.push(`${row.years_exp}+ yrs exp`);
          if (minPrice > 0) highlights.push(`From ₦${minPrice.toLocaleString('en-NG')}`);
          if (serviceCount > 0) highlights.push(`${serviceCount} service${serviceCount === 1 ? '' : 's'}`);

          const rawBio = row.bio ? String(row.bio).replace(/\s+/g, ' ').trim() : '';
          const bioSnippet = rawBio.length > 90 ? `${rawBio.slice(0, 87)}...` : rawBio;
          const prefix = highlights.length > 0 ? `${highlights.join(' · ')}` : '';
          description = bioSnippet
            ? `${prefix ? `${prefix} — ` : ''}${bioSnippet}`
            : `${prefix ? `${prefix} · ` : ''}Book ${fullName} on Everything Beauty.`;

          let portfolioImage = '';
          if (Array.isArray(agentServices)) {
            for (const svc of agentServices) {
              const candidate = pickPreviewImage(svc?.image_url);
              if (candidate !== DEFAULT_OG_IMAGE) {
                portfolioImage = candidate;
                break;
              }
            }
          }

          image = pickPreviewImage(
            row.avatar_url || row.banner_url,
            row.gallery,
            portfolioImage
          );
          imageAlt = `${fullName} — ${specialty} on Everything Beauty`;
        }
      }
    } catch {
      // Fall back to default brand metadata cleanly
    }
  }

  const canonicalUrl = `${SITE_ORIGIN}${resolvedPath}`;
  const targetAppUrl = `${SITE_ORIGIN}${resolvedPath}`;
  const imageMime = guessImageMime(image);

  const redirectHead = isBot
    ? ''
    : `\n  <meta http-equiv="refresh" content="0;url=${escapeHtml(targetAppUrl)}" />`;
  const redirectScript = isBot
    ? ''
    : `\n  <script>window.location.replace(${JSON.stringify(targetAppUrl)});</script>`;

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}" />
  <meta property="og:site_name" content="Everything Beauty" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="${escapeHtml(title)}" />
  <meta property="og:description" content="${escapeHtml(description)}" />
  <meta property="og:image" content="${escapeHtml(image)}" />
  <meta property="og:image:secure_url" content="${escapeHtml(image)}" />
  <meta property="og:image:type" content="${imageMime}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />
  <meta property="og:url" content="${escapeHtml(canonicalUrl)}" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${escapeHtml(title)}" />
  <meta name="twitter:description" content="${escapeHtml(description)}" />
  <meta name="twitter:image" content="${escapeHtml(image)}" />
  <link rel="canonical" href="${escapeHtml(canonicalUrl)}" />${redirectHead}
</head>
<body style="font-family:system-ui,sans-serif;background:#FAF8FD;color:#191521;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:24px;text-align:center;">
  <div>
    <p style="font-weight:700;margin-bottom:8px;">${escapeHtml(title)}</p>
    <p style="font-size:14px;color:#5E586B;margin-bottom:16px;">${escapeHtml(description)}</p>
    <a href="${escapeHtml(targetAppUrl)}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#6C35A6;color:#fff;text-decoration:none;font-weight:700;font-size:14px;">Open in Everything Beauty</a>
  </div>${redirectScript}
</body>
</html>`;

  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600');
  res.status(200).send(html);
}
