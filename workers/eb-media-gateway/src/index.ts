/**
 * Everything Beauty — Cloudflare R2 Media Gateway Worker
 *
 * - Authenticated uploads (`POST /upload`) verified against Supabase Auth JWT
 * - Strict per-user key scoping (`${userId}/${folder}/...`) — prevents cross-user overwrite/IDOR
 * - Server-side magic-byte file signature check + size limits (rejects fake/executable files)
 * - Authenticated cleanup (`DELETE /object`) allowing owner or Admin deletion
 * - Edge-cached public delivery (`GET /m/:key+`, `HEAD /m/:key+`) with native HTTP 206 Byte-Range
 *   video streaming, ETag/304 conditional reads, and 1-year immutable caching at Cloudflare edge PoPs
 */

export interface Env {
  MEDIA_BUCKET: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  PUBLIC_MEDIA_ORIGIN?: string;
}

interface R2RangeInput {
  offset?: number;
  length?: number;
  suffix?: number;
}

interface R2HttpMetadata {
  contentType?: string;
  cacheControl?: string;
  contentDisposition?: string;
  contentEncoding?: string;
  contentLanguage?: string;
}

interface R2ObjectBase {
  key: string;
  size: number;
  etag: string;
  httpEtag: string;
  httpMetadata?: R2HttpMetadata;
  range?: { offset: number; length: number };
  writeHttpMetadata(headers: Headers): void;
}

interface R2ObjectBody extends R2ObjectBase {
  body: ReadableStream<Uint8Array>;
}

interface R2Bucket {
  get(
    key: string,
    options?: { range?: R2RangeInput | Headers; onlyIf?: Headers }
  ): Promise<R2ObjectBody | R2ObjectBase | null>;
  head(key: string): Promise<R2ObjectBase | null>;
  put(
    key: string,
    value: ReadableStream | ArrayBuffer | ArrayBufferView | string | Blob,
    options?: {
      httpMetadata?: R2HttpMetadata;
      customMetadata?: Record<string, string>;
    }
  ): Promise<R2ObjectBase | null>;
  delete(keys: string | string[]): Promise<void>;
}

const ALLOWED_FOLDERS = new Set(['avatars', 'banners', 'gallery']);
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 22 * 1024 * 1024;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function resolveCorsOrigin(request: Request): string {
  const origin = (request.headers.get('Origin') || '').trim();
  if (!origin) return 'https://www.everythingbeauty.app';
  if (
    origin === 'https://www.everythingbeauty.app' ||
    origin === 'https://everythingbeauty.app' ||
    /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin) ||
    /^http:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+)(:\d+)?$/i.test(origin)
  ) {
    return origin;
  }
  return 'https://www.everythingbeauty.app';
}

function buildCorsHeaders(request: Request, isPublicRead = false): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': isPublicRead ? '*' : resolveCorsOrigin(request),
    'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-EB-Folder, X-EB-Filename',
    'Access-Control-Max-Age': '86400',
    ...(isPublicRead ? {} : { Vary: 'Origin' }),
  };
}

function json(
  request: Request,
  body: Record<string, unknown>,
  status = 200
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(request, false),
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function detectSignature(bytes: Uint8Array): { kind: 'image' | 'video'; mime: string; ext: string } | null {
  if (bytes.length < 12) return null;

  // WebP: RIFF....WEBP
  if (
    bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
  ) {
    return { kind: 'image', mime: 'image/webp', ext: 'webp' };
  }
  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: 'image', mime: 'image/jpeg', ext: 'jpg' };
  }
  // PNG: 89 50 4E 47
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
    return { kind: 'image', mime: 'image/png', ext: 'png' };
  }
  // GIF: GIF8
  if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) {
    return { kind: 'image', mime: 'image/gif', ext: 'gif' };
  }
  // WebM: 1A 45 DF A3
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: 'video', mime: 'video/webm', ext: 'webm' };
  }
  // ISO BMFF (ftyp): AVIF or MP4/MOV
  if (bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]).toLowerCase();
    if (brand === 'avif' || brand === 'avis') {
      return { kind: 'image', mime: 'image/avif', ext: 'avif' };
    }
    if (brand === 'qt  ') {
      return { kind: 'video', mime: 'video/quicktime', ext: 'mov' };
    }
    return { kind: 'video', mime: 'video/mp4', ext: 'mp4' };
  }

  return null;
}

async function verifySupabaseJwt(
  request: Request,
  env: Env
): Promise<{ userId: string; accessToken: string } | null> {
  const authHeader = (request.headers.get('Authorization') || '').trim();
  if (!authHeader.startsWith('Bearer ')) return null;
  const accessToken = authHeader.slice(7).trim();
  if (!accessToken || accessToken.length < 20) return null;

  const supabaseOrigin = env.SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(`${supabaseOrigin}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: env.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) return null;

  const payload = (await res.json()) as { id?: string };
  if (!payload?.id || !UUID_RE.test(payload.id)) return null;
  return { userId: payload.id, accessToken };
}

async function isSupabaseAdmin(
  userId: string,
  accessToken: string,
  env: Env
): Promise<boolean> {
  const supabaseOrigin = env.SUPABASE_URL.replace(/\/+$/, '');
  const res = await fetch(
    `${supabaseOrigin}/rest/v1/profiles?id=eq.${encodeURIComponent(userId)}&select=user_type`,
    {
      method: 'GET',
      headers: {
        apikey: env.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );
  if (!res.ok) return false;
  const rows = (await res.json()) as Array<{ user_type?: string }>;
  return rows[0]?.user_type === 'admin';
}

function generateSafeRandomSuffix(): string {
  const bytes = new Uint8Array(6);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function parseSingleByteRange(rangeHeader: string, totalSize: number): { offset: number; length: number } | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match) return null;
  const startStr = match[1];
  const endStr = match[2];
  if (startStr === '' && endStr === '') return null;

  if (startStr === '') {
    const suffixLen = Number.parseInt(endStr, 10);
    if (!Number.isFinite(suffixLen) || suffixLen <= 0) return null;
    const length = Math.min(suffixLen, totalSize);
    return { offset: totalSize - length, length };
  }

  const start = Number.parseInt(startStr, 10);
  const end = endStr === '' ? totalSize - 1 : Math.min(Number.parseInt(endStr, 10), totalSize - 1);
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= totalSize) {
    return null;
  }
  return { offset: start, length: end - start + 1 };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
}

export default {
  async fetch(request: Request, env: Env, ctx?: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, false) });
    }

    if (pathname === '/health' && request.method === 'GET') {
      return json(request, { ok: true, service: 'eb-media-gateway' }, 200);
    }

    // 1. PUBLIC EDGE-CACHED MEDIA READS (`GET /m/:key+` and `HEAD /m/:key+`)
    if ((request.method === 'GET' || request.method === 'HEAD') && pathname.startsWith('/m/')) {
      const rawKey = decodeURIComponent(pathname.slice(3)).replace(/^\/+/, '');
      if (!rawKey || rawKey.includes('..')) {
        return new Response('Not found', { status: 404, headers: buildCorsHeaders(request, true) });
      }

      const rangeHeader = request.headers.get('Range');
      const cache = (caches as unknown as { default?: Cache }).default;

      // Serve full non-range GET requests directly from Cloudflare's edge cache when warm
      if (cache && request.method === 'GET' && !rangeHeader) {
        const cached = await cache.match(request);
        if (cached) return cached;
      }

      if (request.method === 'HEAD') {
        const headObj = await env.MEDIA_BUCKET.head(rawKey);
        if (!headObj) {
          return new Response(null, { status: 404, headers: buildCorsHeaders(request, true) });
        }
        const headers = new Headers(buildCorsHeaders(request, true));
        headObj.writeHttpMetadata(headers);
        headers.set('ETag', headObj.httpEtag);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Content-Length', String(headObj.size));
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        return new Response(null, { status: 200, headers });
      }

      if (rangeHeader) {
        const headObj = await env.MEDIA_BUCKET.head(rawKey);
        if (!headObj) {
          return new Response('Not found', { status: 404, headers: buildCorsHeaders(request, true) });
        }
        const parsedRange = parseSingleByteRange(rangeHeader, headObj.size);
        if (!parsedRange) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: {
              ...buildCorsHeaders(request, true),
              'Content-Range': `bytes */${headObj.size}`,
            },
          });
        }

        const rangeObj = await env.MEDIA_BUCKET.get(rawKey, { range: parsedRange });
        if (!rangeObj || !('body' in rangeObj)) {
          return new Response('Not found', { status: 404, headers: buildCorsHeaders(request, true) });
        }

        const headers = new Headers(buildCorsHeaders(request, true));
        rangeObj.writeHttpMetadata(headers);
        headers.set('ETag', rangeObj.httpEtag);
        headers.set('Accept-Ranges', 'bytes');
        headers.set('Content-Length', String(parsedRange.length));
        headers.set(
          'Content-Range',
          `bytes ${parsedRange.offset}-${parsedRange.offset + parsedRange.length - 1}/${headObj.size}`
        );
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
        headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
        return new Response(rangeObj.body, { status: 206, headers });
      }

      const object = await env.MEDIA_BUCKET.get(rawKey, { onlyIf: request.headers });
      if (!object) {
        return new Response('Not found', { status: 404, headers: buildCorsHeaders(request, true) });
      }

      const headers = new Headers(buildCorsHeaders(request, true));
      object.writeHttpMetadata(headers);
      headers.set('ETag', object.httpEtag);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');

      if (!('body' in object)) {
        return new Response(null, { status: 304, headers });
      }

      headers.set('Content-Length', String(object.size));
      const response = new Response(object.body, { status: 200, headers });
      if (cache && ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(cache.put(request, response.clone()).catch(() => {}));
      }
      return response;
    }

    // 2. AUTHENTICATED MEDIA UPLOAD (`POST /upload`)
    if (request.method === 'POST' && pathname === '/upload') {
      const auth = await verifySupabaseJwt(request, env);
      if (!auth) {
        return json(request, { success: false, error: 'Please sign in to upload media.' }, 401);
      }

      const folder = (request.headers.get('X-EB-Folder') || url.searchParams.get('folder') || 'gallery')
        .trim()
        .toLowerCase();
      if (!ALLOWED_FOLDERS.has(folder)) {
        return json(request, { success: false, error: 'Invalid upload folder.' }, 400);
      }

      const contentLength = Number(request.headers.get('Content-Length') || '0');
      if (contentLength > MAX_VIDEO_BYTES) {
        return json(request, { success: false, error: 'File exceeds the 22 MB upload limit.' }, 413);
      }

      const rawBuffer = await request.arrayBuffer();
      if (rawBuffer.byteLength === 0) {
        return json(request, { success: false, error: 'Uploaded file is empty.' }, 400);
      }

      const detected = detectSignature(new Uint8Array(rawBuffer, 0, Math.min(16, rawBuffer.byteLength)));
      if (!detected) {
        return json(
          request,
          { success: false, error: 'Only real JPG, PNG, WebP, AVIF, MP4, MOV, or WebM files are allowed.' },
          415
        );
      }

      const limit = detected.kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
      if (rawBuffer.byteLength > limit) {
        return json(
          request,
          {
            success: false,
            error:
              detected.kind === 'video'
                ? 'Compressed videos must stay under 22 MB.'
                : 'Photos must stay under 12 MB.',
          },
          413
        );
      }

      const key = `${auth.userId}/${folder}/${Date.now()}-${generateSafeRandomSuffix()}.${detected.ext}`;
      await env.MEDIA_BUCKET.put(key, rawBuffer, {
        httpMetadata: {
          contentType: detected.mime,
          cacheControl: 'public, max-age=31536000, immutable',
        },
        customMetadata: {
          uploadedBy: auth.userId,
          folder,
          kind: detected.kind,
        },
      });

      const publicBase = (env.PUBLIC_MEDIA_ORIGIN || url.origin).replace(/\/+$/, '');
      const publicUrl = `${publicBase}/m/${key}`;

      return json(
        request,
        {
          success: true,
          url: publicUrl,
          key,
          bytes: rawBuffer.byteLength,
          contentType: detected.mime,
        },
        200
      );
    }

    // 3. AUTHENTICATED MEDIA CLEANUP (`DELETE /object`)
    if (request.method === 'DELETE' && pathname === '/object') {
      const auth = await verifySupabaseJwt(request, env);
      if (!auth) {
        return json(request, { success: false, error: 'Authentication required.' }, 401);
      }

      const payload = (await request.json().catch(() => ({}))) as { keys?: unknown };
      const requestedKeys = Array.isArray(payload.keys)
        ? payload.keys
            .filter((k): k is string => typeof k === 'string')
            .map((k) => k.trim().replace(/^\/+/, ''))
            .filter((k) => k.length > 0 && !k.includes('..'))
            .slice(0, 25)
        : [];

      if (requestedKeys.length === 0) {
        return json(request, { success: true, removed: 0 }, 200);
      }

      const ownedPrefix = `${auth.userId}/`;
      const needsAdminCheck = requestedKeys.some((k) => !k.startsWith(ownedPrefix));
      const allowedKeys = needsAdminCheck && (await isSupabaseAdmin(auth.userId, auth.accessToken, env))
        ? requestedKeys
        : requestedKeys.filter((k) => k.startsWith(ownedPrefix));

      if (allowedKeys.length === 0) {
        return json(request, { success: false, error: 'Not authorized to remove these files.' }, 403);
      }

      await env.MEDIA_BUCKET.delete(allowedKeys);
      return json(request, { success: true, removed: allowedKeys.length }, 200);
    }

    return json(request, { success: false, error: 'Not found' }, 404);
  },
};
