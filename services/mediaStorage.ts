/**
 * Dual-backend media storage engine for Everything Beauty.
 *
 * - Primary backend (when `VITE_MEDIA_GATEWAY_URL` is configured after enabling Cloudflare R2):
 *   Streams compressed photos & videos directly through the `eb-media-gateway` Cloudflare Worker
 *   into Cloudflare R2 (10 GB free tier, 0 egress fees, immutable 1-year edge caching, HTTP 206 video ranges).
 * - Automatic fallback (active today before R2 is switched on):
 *   Uses Supabase Storage `service_media` cleanly with zero breakage.
 * - Unified cleanup: `deleteMediaObjects()` removes both R2 gateway URLs and legacy Supabase URLs
 *   so orphan files never waste quota on either backend.
 *
 * Note: Private KYC ID documents remain exclusively in Supabase's private `kyc_documents` bucket.
 */

import { supabase } from '../lib/supabase';
import { consumeClientRateLimit } from './rateLimitService';

export type PublicMediaFolder = 'avatars' | 'banners' | 'gallery';

const SUPABASE_DIRECT_ORIGIN = (
  (import.meta.env.VITE_SUPABASE_URL as string) || 'https://oldcuvmiwnvrtypnxwou.supabase.co'
).replace(/\/+$/, '');

const DEFAULT_MEDIA_GATEWAY_ORIGIN = 'https://eb-media-gateway.everythingbeauty.workers.dev';

export function getMediaGatewayOrigin(): string {
  const configured = ((import.meta.env.VITE_MEDIA_GATEWAY_URL as string) || '').trim();
  if (configured.toLowerCase() === 'disabled' || configured.toLowerCase() === 'supabase') {
    return '';
  }
  return (configured || DEFAULT_MEDIA_GATEWAY_ORIGIN).replace(/\/+$/, '');
}

export function isCloudflareR2Enabled(): boolean {
  return getMediaGatewayOrigin().length > 0;
}

/**
 * Extracts the R2 object key from an Everything Beauty R2 gateway URL
 * (e.g. `https://media.everythingbeauty.app/m/<uuid>/gallery/...`).
 */
export function extractR2ObjectKey(rawUrl: string): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const cleaned = rawUrl.split('?')[0].trim();
  const gateway = getMediaGatewayOrigin();

  if (gateway && cleaned.startsWith(`${gateway}/m/`)) {
    try {
      return decodeURIComponent(cleaned.slice(`${gateway}/m/`.length));
    } catch {
      return cleaned.slice(`${gateway}/m/`.length);
    }
  }

  // Also match canonical custom-domain or workers.dev media URLs if gateway origin changed
  const match = cleaned.match(
    /^https:\/\/(?:media\.everythingbeauty\.app|[a-z0-9-]+\.workers\.dev)\/m\/([0-9a-f-]{32,40}\/(?:avatars|banners|gallery)\/.+)$/i
  );
  if (match?.[1]) {
    try {
      return decodeURIComponent(match[1]);
    } catch {
      return match[1];
    }
  }

  return null;
}

async function uploadToCloudflareR2(
  file: File,
  folder: PublicMediaFolder
): Promise<{ url?: string; error?: string; fallbackAllowed?: boolean }> {
  const gateway = getMediaGatewayOrigin();
  if (!gateway) return { fallbackAllowed: true };

  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData?.session?.access_token;
    if (!token) {
      return { error: 'Please sign in again before uploading media.', fallbackAllowed: false };
    }

    const res = await fetch(`${gateway}/upload?folder=${encodeURIComponent(folder)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': file.type || 'application/octet-stream',
        'X-EB-Folder': folder,
        'X-EB-Filename': encodeURIComponent(file.name || 'media'),
      },
      body: file,
    });

    const payload = (await res.json().catch(() => ({}))) as {
      success?: boolean;
      url?: string;
      error?: string;
    };

    if (res.ok && payload.success && payload.url) {
      return { url: payload.url };
    }

    // Do not fall back on intentional client validation errors (400/401/413/415)
    if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
      return { error: payload.error || 'Could not upload this file.', fallbackAllowed: false };
    }

    return { error: payload.error || 'Media gateway unavailable.', fallbackAllowed: true };
  } catch {
    return { error: 'Network error reaching media storage.', fallbackAllowed: true };
  }
}

async function uploadToSupabaseBucket(
  userId: string,
  file: File,
  folder: PublicMediaFolder
): Promise<{ url?: string; error?: string }> {
  const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
  const path = `${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;

  const { error } = await supabase.storage.from('service_media').upload(path, file, {
    cacheControl: '31536000',
    upsert: false,
    contentType: file.type || undefined,
  });
  if (error) return { error: error.message };

  const { data } = supabase.storage.from('service_media').getPublicUrl(path);
  const rawPublicUrl = data.publicUrl || '';
  const proxyIdx = rawPublicUrl.indexOf('/api/eb/');
  const normalizedUrl =
    proxyIdx !== -1
      ? `${SUPABASE_DIRECT_ORIGIN}/${rawPublicUrl.slice(proxyIdx + '/api/eb/'.length)}`
      : rawPublicUrl;

  return { url: normalizedUrl };
}

/**
 * Uploads an already-compressed public image or video to Cloudflare R2 (when enabled)
 * or seamlessly falls back to Supabase `service_media`.
 */
export async function uploadPublicMedia(
  userId: string,
  file: File,
  folder: PublicMediaFolder
): Promise<{ url?: string; error?: string }> {
  try {
    const rateCheck = consumeClientRateLimit({
      bucket: `media:upload:${userId}`,
      maxHits: 25,
      windowSeconds: 600,
      actionLabel: 'upload photos or videos',
    });
    if (!rateCheck.allowed) {
      return { error: rateCheck.error };
    }

    if (isCloudflareR2Enabled()) {
      const r2Result = await uploadToCloudflareR2(file, folder);
      if (r2Result.url) {
        return { url: r2Result.url };
      }
      if (!r2Result.fallbackAllowed) {
        return { error: r2Result.error || 'Upload failed.' };
      }
    }

    return await uploadToSupabaseBucket(userId, file, folder);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Upload failed';
    return { error: msg };
  }
}

/**
 * Removes replaced or discarded media across BOTH Cloudflare R2 and legacy Supabase Storage
 * so orphan files never accumulate on either backend.
 */
export async function deletePublicMedia(urls: string[]): Promise<{ removed: number }> {
  const bySupabaseBucket = new Map<string, string[]>();
  const r2Keys: string[] = [];

  for (const rawUrl of urls) {
    if (!rawUrl || typeof rawUrl !== 'string') continue;

    const r2Key = extractR2ObjectKey(rawUrl);
    if (r2Key) {
      if (!r2Keys.includes(r2Key)) r2Keys.push(r2Key);
      continue;
    }

    const cleaned = rawUrl.split('?')[0].trim();
    const match = cleaned.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/i);
    if (!match) continue;
    const bucket = match[1];
    if (bucket !== 'media' && bucket !== 'service_media') continue;
    let objectPath = match[2];
    try {
      objectPath = decodeURIComponent(objectPath);
    } catch {
      // Keep original path if malformed percent-encoding
    }
    if (!objectPath) continue;
    const existing = bySupabaseBucket.get(bucket) || [];
    if (!existing.includes(objectPath)) {
      existing.push(objectPath);
      bySupabaseBucket.set(bucket, existing);
    }
  }

  let removed = 0;

  // 1. Delete R2 objects via authenticated Media Gateway Worker
  const gateway = getMediaGatewayOrigin();
  if (r2Keys.length > 0 && gateway) {
    try {
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData?.session?.access_token;
      if (token) {
        const res = await fetch(`${gateway}/object`, {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ keys: r2Keys }),
        });
        if (res.ok) {
          const body = (await res.json().catch(() => ({}))) as { removed?: number };
          removed += Number(body.removed || r2Keys.length);
        }
      }
    } catch (err) {
      console.warn('deletePublicMedia (R2) exception:', err);
    }
  }

  // 2. Delete legacy Supabase Storage objects
  for (const [bucket, paths] of bySupabaseBucket.entries()) {
    if (paths.length === 0) continue;
    try {
      const { data, error } = await supabase.storage.from(bucket).remove(paths);
      if (error) {
        console.warn(`deletePublicMedia (${bucket}) warning:`, error.message);
      } else {
        removed += Array.isArray(data) ? data.length : paths.length;
      }
    } catch (err) {
      console.warn(`deletePublicMedia (${bucket}) exception:`, err);
    }
  }

  return { removed };
}
