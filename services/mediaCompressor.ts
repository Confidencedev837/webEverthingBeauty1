/**
 * Ultra-fast client-side media compression engine for Everything Beauty.
 *
 * - Images: Hardware `createImageBitmap` + off-main-thread `OffscreenCanvas` Web Worker
 *   with 2-pass sharp downscaling and perceptual binary-search WebP encoding (strips EXIF).
 * - Videos: Lazy-loaded pure-TypeScript WebCodecs GPU transcoder (`mediabunny`) producing
 *   fast-start (`moov`-at-front) 720p H.264 MP4s in seconds, with native `MediaRecorder`
 *   fallback and automatic WebP poster frame extraction.
 * - Zero impact on browsing visitors: `mediabunny` is dynamically imported ONLY when an
 *   upload actually contains a video that needs compression.
 */

export type ImageCompressionPreset = 'avatar' | 'service' | 'banner' | 'kyc';

export interface ImagePresetConfig {
  maxEdge: number;
  targetBytes: number;
  minQuality: number;
  maxQuality: number;
}

export const IMAGE_COMPRESSION_PRESETS: Record<ImageCompressionPreset, ImagePresetConfig> = {
  avatar: {
    maxEdge: 480,
    targetBytes: 48 * 1024, // <= 48 KB crisp Retina avatar
    minQuality: 0.68,
    maxQuality: 0.86,
  },
  service: {
    maxEdge: 1080,
    targetBytes: 155 * 1024, // <= 155 KB crisp 1080px portfolio photo
    minQuality: 0.66,
    maxQuality: 0.84,
  },
  banner: {
    maxEdge: 1440,
    targetBytes: 220 * 1024, // <= 220 KB wide cover photo
    minQuality: 0.68,
    maxQuality: 0.84,
  },
  kyc: {
    maxEdge: 1400,
    targetBytes: 280 * 1024, // Extra crisp for readable ID text
    minQuality: 0.74,
    maxQuality: 0.88,
  },
};

export interface MediaCompressionResult {
  file: File;
  originalBytes: number;
  compressedBytes: number;
  savedPercent: number;
  durationMs: number;
  engine: 'worker-webp' | 'canvas-webp' | 'webcodecs-mp4' | 'mediarecorder' | 'passthrough';
  width?: number;
  height?: number;
  videoDurationSec?: number;
  posterFile?: File | null;
}

export interface VideoCompressionOptions {
  /** Max short/long bounding box (720p portrait = 720x1280, landscape = 1280x720). */
  maxShortEdge?: number;
  maxLongEdge?: number;
  /** Maximum allowed clip length in seconds. Default 60s. */
  maxDurationSec?: number;
  /** Maximum acceptable raw input size in MB before rejecting. Default 80 MB. */
  maxRawInputMb?: number;
  /** Maximum acceptable final upload size in MB after compression. Default 20 MB. */
  maxFinalOutputMb?: number;
  /** Target video bitrate in bits/sec for fallback/guardrails. Default 1.4 Mbps. */
  targetBitrateBps?: number;
  /** Progress callback (0 to 100) + calm human phase label. */
  onProgress?: (percent: number, stage: string) => void;
  signal?: AbortSignal;
}

export interface MediaValidationResult {
  valid: boolean;
  kind: 'image' | 'video' | 'unknown';
  detectedMime?: string;
  error?: string;
}

export function formatBytesCompact(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${Math.round(kb)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(mb >= 10 ? 0 : 1)} MB`;
}

export function formatCompressionSummary(originalBytes: number, compressedBytes: number): string {
  if (originalBytes <= 0 || compressedBytes >= originalBytes) {
    return formatBytesCompact(compressedBytes);
  }
  const pct = Math.max(1, Math.round((1 - compressedBytes / originalBytes) * 100));
  return `${formatBytesCompact(originalBytes)} -> ${formatBytesCompact(compressedBytes)} (${pct}% smaller)`;
}

function replaceExtension(filename: string, nextExt: string): string {
  const cleanExt = nextExt.startsWith('.') ? nextExt : `.${nextExt}`;
  const base = (filename || 'media').replace(/\.[^/.]+$/, '').trim() || 'media';
  return `${base}${cleanExt}`;
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/**
 * Inspects actual leading magic bytes (not file extensions) so spoofed scripts,
 * HTML files, or corrupted uploads are rejected before spending CPU or bandwidth.
 */
export async function validateMediaSignature(file: File): Promise<MediaValidationResult> {
  if (!file || file.size === 0) {
    return { valid: false, kind: 'unknown', error: 'This file appears to be empty. Please choose another file.' };
  }

  try {
    const headerBuf = await file.slice(0, 16).arrayBuffer();
    const b = new Uint8Array(headerBuf);
    if (b.length < 4) {
      return { valid: false, kind: 'unknown', error: 'This file could not be read. Please pick a valid photo or video.' };
    }

    // JPEG: FF D8 FF
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
      return { valid: true, kind: 'image', detectedMime: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
      return { valid: true, kind: 'image', detectedMime: 'image/png' };
    }
    // WebP: RIFF....WEBP
    if (
      b.length >= 12 &&
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50
    ) {
      return { valid: true, kind: 'image', detectedMime: 'image/webp' };
    }
    // GIF: GIF87a / GIF89a
    if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) {
      return { valid: true, kind: 'image', detectedMime: 'image/gif' };
    }
    // WebM / Matroska: 1A 45 DF A3
    if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) {
      return { valid: true, kind: 'video', detectedMime: 'video/webm' };
    }
    // Ogg: OggS
    if (b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) {
      return { valid: true, kind: 'video', detectedMime: 'video/ogg' };
    }
    // ISO BMFF (ftyp at bytes 4..7): distinguishes AVIF/HEIC images from MP4/MOV videos
    if (
      b.length >= 12 &&
      b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70
    ) {
      const brand = String.fromCharCode(b[8], b[9], b[10], b[11]).toLowerCase();
      if (brand === 'avif' || brand === 'avis') {
        return { valid: true, kind: 'image', detectedMime: 'image/avif' };
      }
      if (brand === 'heic' || brand === 'heix' || brand === 'hevc' || brand === 'mif1' || brand === 'msf1') {
        return { valid: true, kind: 'image', detectedMime: 'image/heic' };
      }
      return {
        valid: true,
        kind: 'video',
        detectedMime: brand === 'qt  ' ? 'video/quicktime' : 'video/mp4',
      };
    }

    // Fallback for uncommon mobile MOV/MP4 boxes starting with wide/moov/mdat
    if (
      b.length >= 8 &&
      ((b[4] === 0x6d && b[5] === 0x6f && b[6] === 0x6f && b[7] === 0x76) ||
        (b[4] === 0x6d && b[5] === 0x64 && b[6] === 0x61 && b[7] === 0x74) ||
        (b[4] === 0x77 && b[5] === 0x69 && b[6] === 0x64 && b[7] === 0x65))
    ) {
      return { valid: true, kind: 'video', detectedMime: 'video/quicktime' };
    }

    return {
      valid: false,
      kind: 'unknown',
      error: 'Unsupported file format. Please upload a real JPG, PNG, WebP photo or MP4, MOV, WebM video.',
    };
  } catch {
    return { valid: false, kind: 'unknown', error: 'Could not read this file. Please try again.' };
  }
}

// ============================================================================
// PART 1: OFF-MAIN-THREAD ADAPTIVE IMAGE WORKER (ZERO UI LAG)
// ============================================================================

const IMAGE_WORKER_SOURCE = `
self.onmessage = async (event) => {
  const { id, file, maxEdge, targetBytes, minQuality, maxQuality } = event.data;
  try {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      bitmap = await createImageBitmap(file);
    }

    const srcW = bitmap.width;
    const srcH = bitmap.height;
    const longEdge = Math.max(srcW, srcH);
    const scale = longEdge > maxEdge ? maxEdge / longEdge : 1;
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    // Progressive 2-pass downscale when shrinking > 2.2x preserves sharp hair/nail/makeup detail
    let source = bitmap;
    let intermediate = null;
    if (scale < 0.45) {
      const midW = Math.max(targetW, Math.round(targetW * 1.8));
      const midH = Math.max(targetH, Math.round(targetH * 1.8));
      intermediate = new OffscreenCanvas(midW, midH);
      const midCtx = intermediate.getContext('2d');
      if (midCtx) {
        midCtx.imageSmoothingEnabled = true;
        midCtx.imageSmoothingQuality = 'high';
        midCtx.drawImage(bitmap, 0, 0, midW, midH);
        source = intermediate;
      }
    }

    const canvas = new OffscreenCanvas(targetW, targetH);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      self.postMessage({ id, ok: false, error: '2d context unavailable' });
      return;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, targetW, targetH);
    bitmap.close();

    const encode = async (mime, q) => {
      try {
        const b = await canvas.convertToBlob({ type: mime, quality: q });
        return b && b.size > 0 ? b : null;
      } catch {
        return null;
      }
    };

    // Detect WebP encode support (falls back to JPEG if a rare browser lacks WebP encode)
    let mime = 'image/webp';
    let bestBlob = await encode(mime, maxQuality);
    if (!bestBlob || bestBlob.type !== 'image/webp') {
      mime = 'image/jpeg';
      bestBlob = await encode(mime, maxQuality);
    }

    if (!bestBlob) {
      self.postMessage({ id, ok: false, error: 'Canvas encode returned empty' });
      return;
    }

    // Adaptive binary search (max 3 extra quick passes) ONLY if output exceeds targetBytes
    if (bestBlob.size > targetBytes && maxQuality > minQuality) {
      let low = minQuality;
      let high = maxQuality;
      let smallestMeetingTarget = null;
      let smallestOverall = bestBlob;

      for (let i = 0; i < 3; i += 1) {
        const mid = Number(((low + high) / 2).toFixed(3));
        const candidate = await encode(mime, mid);
        if (!candidate) break;
        if (candidate.size < smallestOverall.size) {
          smallestOverall = candidate;
        }
        if (candidate.size <= targetBytes) {
          smallestMeetingTarget = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (smallestMeetingTarget) {
        bestBlob = smallestMeetingTarget;
      } else {
        const floorBlob = await encode(mime, minQuality);
        bestBlob = floorBlob && floorBlob.size < smallestOverall.size ? floorBlob : smallestOverall;
      }
    }

    self.postMessage({
      id,
      ok: true,
      blob: bestBlob,
      mime,
      width: targetW,
      height: targetH,
    });
  } catch (err) {
    self.postMessage({ id, ok: false, error: err && err.message ? err.message : 'Worker failed' });
  }
};
`;

interface WorkerResponse {
  id: number;
  ok: boolean;
  blob?: Blob;
  mime?: string;
  width?: number;
  height?: number;
  error?: string;
}

let sharedImageWorker: Worker | null = null;
let imageWorkerDisabled = false;
let workerJobSeq = 0;
const pendingWorkerJobs = new Map<
  number,
  { resolve: (res: WorkerResponse) => void; reject: (err: Error) => void }
>();

function getImageWorker(): Worker | null {
  if (imageWorkerDisabled || typeof window === 'undefined') return null;
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') {
    imageWorkerDisabled = true;
    return null;
  }
  if (sharedImageWorker) return sharedImageWorker;

  try {
    const workerBlob = new Blob([IMAGE_WORKER_SOURCE], { type: 'application/javascript' });
    const workerUrl = URL.createObjectURL(workerBlob);
    const worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const payload = event.data;
      const job = pendingWorkerJobs.get(payload.id);
      if (!job) return;
      pendingWorkerJobs.delete(payload.id);
      job.resolve(payload);
    };

    worker.onerror = () => {
      imageWorkerDisabled = true;
      sharedImageWorker = null;
      for (const [, job] of pendingWorkerJobs) {
        job.reject(new Error('Worker runtime error'));
      }
      pendingWorkerJobs.clear();
      worker.terminate();
    };

    sharedImageWorker = worker;
    return worker;
  } catch {
    imageWorkerDisabled = true;
    return null;
  }
}

async function compressImageViaMainThread(
  file: File,
  config: ImagePresetConfig
): Promise<{ blob: Blob; mime: string; width: number; height: number } | null> {
  const objectUrl = URL.createObjectURL(file);
  try {
    let sourceWidth = 0;
    let sourceHeight = 0;
    let drawSource: CanvasImageSource;
    let closeBitmap: (() => void) | null = null;

    if (typeof createImageBitmap === 'function') {
      try {
        const bm = await createImageBitmap(file, { imageOrientation: 'from-image' });
        sourceWidth = bm.width;
        sourceHeight = bm.height;
        drawSource = bm;
        closeBitmap = () => bm.close();
      } catch {
        const img = await loadHtmlImage(objectUrl);
        sourceWidth = img.naturalWidth;
        sourceHeight = img.naturalHeight;
        drawSource = img;
      }
    } else {
      const img = await loadHtmlImage(objectUrl);
      sourceWidth = img.naturalWidth;
      sourceHeight = img.naturalHeight;
      drawSource = img;
    }

    if (sourceWidth <= 0 || sourceHeight <= 0) {
      closeBitmap?.();
      return null;
    }

    const longEdge = Math.max(sourceWidth, sourceHeight);
    const scale = longEdge > config.maxEdge ? config.maxEdge / longEdge : 1;
    const targetW = Math.max(1, Math.round(sourceWidth * scale));
    const targetH = Math.max(1, Math.round(sourceHeight * scale));

    let finalSource: CanvasImageSource = drawSource;
    if (scale < 0.45) {
      const midCanvas = document.createElement('canvas');
      midCanvas.width = Math.max(targetW, Math.round(targetW * 1.8));
      midCanvas.height = Math.max(targetH, Math.round(targetH * 1.8));
      const midCtx = midCanvas.getContext('2d');
      if (midCtx) {
        midCtx.imageSmoothingEnabled = true;
        midCtx.imageSmoothingQuality = 'high';
        midCtx.drawImage(drawSource, 0, 0, midCanvas.width, midCanvas.height);
        finalSource = midCanvas;
      }
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      closeBitmap?.();
      return null;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(finalSource, 0, 0, targetW, targetH);
    closeBitmap?.();

    const toBlobAsync = (mime: string, q: number) =>
      new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b && b.size > 0 ? b : null), mime, q);
      });

    let mime = 'image/webp';
    let bestBlob = await toBlobAsync(mime, config.maxQuality);
    if (!bestBlob || bestBlob.type !== 'image/webp') {
      mime = 'image/jpeg';
      bestBlob = await toBlobAsync(mime, config.maxQuality);
    }
    if (!bestBlob) return null;

    if (bestBlob.size > config.targetBytes && config.maxQuality > config.minQuality) {
      let low = config.minQuality;
      let high = config.maxQuality;
      let smallestMeetingTarget: Blob | null = null;
      let smallestOverall = bestBlob;

      for (let i = 0; i < 3; i += 1) {
        const mid = Number(((low + high) / 2).toFixed(3));
        const candidate = await toBlobAsync(mime, mid);
        if (!candidate) break;
        if (candidate.size < smallestOverall.size) smallestOverall = candidate;
        if (candidate.size <= config.targetBytes) {
          smallestMeetingTarget = candidate;
          low = mid;
        } else {
          high = mid;
        }
      }

      if (smallestMeetingTarget) {
        bestBlob = smallestMeetingTarget;
      } else {
        const floorBlob = await toBlobAsync(mime, config.minQuality);
        bestBlob = floorBlob && floorBlob.size < smallestOverall.size ? floorBlob : smallestOverall;
      }
    }

    return { blob: bestBlob, mime, width: targetW, height: targetH };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image'));
    img.src = src;
  });
}

/**
 * Compresses any photo using hardware decoding and adaptive perceptual WebP encoding.
 * Keeps crisp visual fidelity while typically shrinking 4–8 MB phone shots to 80–160 KB.
 */
export async function compressImageSmart(
  file: File,
  preset: ImageCompressionPreset = 'service',
  overrides?: Partial<ImagePresetConfig>
): Promise<MediaCompressionResult> {
  const startedAt = performance.now();
  const originalBytes = file.size;

  // Never re-encode animated GIFs or SVGs
  if (
    !file.type.startsWith('image/') ||
    file.type === 'image/gif' ||
    file.type === 'image/svg+xml'
  ) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      durationMs: Math.round(performance.now() - startedAt),
      engine: 'passthrough',
    };
  }

  const baseConfig = IMAGE_COMPRESSION_PRESETS[preset];
  const config: ImagePresetConfig = {
    maxEdge: overrides?.maxEdge ?? baseConfig.maxEdge,
    targetBytes: overrides?.targetBytes ?? baseConfig.targetBytes,
    minQuality: overrides?.minQuality ?? baseConfig.minQuality,
    maxQuality: overrides?.maxQuality ?? baseConfig.maxQuality,
  };

  let encoded: { blob: Blob; mime: string; width: number; height: number } | null = null;
  let engine: MediaCompressionResult['engine'] = 'canvas-webp';

  const worker = getImageWorker();
  if (worker) {
    try {
      const id = ++workerJobSeq;
      const res = await new Promise<WorkerResponse>((resolve, reject) => {
        pendingWorkerJobs.set(id, { resolve, reject });
        worker.postMessage({
          id,
          file,
          maxEdge: config.maxEdge,
          targetBytes: config.targetBytes,
          minQuality: config.minQuality,
          maxQuality: config.maxQuality,
        });
      });
      if (res.ok && res.blob && res.mime && res.width && res.height) {
        encoded = {
          blob: res.blob,
          mime: res.mime,
          width: res.width,
          height: res.height,
        };
        engine = 'worker-webp';
      }
    } catch {
      encoded = null;
    }
  }

  if (!encoded) {
    try {
      encoded = await compressImageViaMainThread(file, config);
      engine = 'canvas-webp';
    } catch {
      encoded = null;
    }
  }

  if (!encoded) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      durationMs: Math.round(performance.now() - startedAt),
      engine: 'passthrough',
    };
  }

  // Always prefer re-encoded WebP if it's smaller OR if the original had a non-WebP format with EXIF metadata
  const shouldKeepEncoded =
    encoded.blob.size < originalBytes ||
    (file.type !== 'image/webp' && encoded.blob.size <= Math.max(config.targetBytes, originalBytes * 1.05));

  if (!shouldKeepEncoded) {
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      durationMs: Math.round(performance.now() - startedAt),
      engine: 'passthrough',
      width: encoded.width,
      height: encoded.height,
    };
  }

  const ext = encoded.mime === 'image/webp' ? '.webp' : '.jpg';
  const compressedFile = new File([encoded.blob], replaceExtension(file.name, ext), {
    type: encoded.mime,
    lastModified: Date.now(),
  });

  const savedPercent =
    originalBytes > 0
      ? Math.max(0, Math.round((1 - compressedFile.size / originalBytes) * 100))
      : 0;

  return {
    file: compressedFile,
    originalBytes,
    compressedBytes: compressedFile.size,
    savedPercent,
    durationMs: Math.round(performance.now() - startedAt),
    engine,
    width: encoded.width,
    height: encoded.height,
  };
}

// ============================================================================
// PART 2: HARDWARE GPU VIDEO COMPRESSOR (MEDIABUNNY WEBCODECS + FALLBACK)
// ============================================================================

interface VideoProbeInfo {
  durationSec: number;
  width: number;
  height: number;
  posterFile: File | null;
}

async function probeVideoAndExtractPoster(file: File): Promise<VideoProbeInfo> {
  if (typeof document === 'undefined') {
    return { durationSec: 0, width: 0, height: 0, posterFile: null };
  }

  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video metadata timeout')), 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Could not read video file'));
      };
      video.src = url;
    });

    const durationSec = Number.isFinite(video.duration) ? video.duration : 0;
    const width = video.videoWidth || 0;
    const height = video.videoHeight || 0;

    // Extract a lightweight WebP poster frame from near the start
    let posterFile: File | null = null;
    if (width > 0 && height > 0) {
      try {
        const seekTarget = durationSec > 0.6 ? Math.min(0.4, durationSec * 0.12) : 0;
        await new Promise<void>((resolve) => {
          const timeout = window.setTimeout(resolve, 2200);
          const finish = () => {
            window.clearTimeout(timeout);
            resolve();
          };
          video.onseeked = finish;
          video.onloadeddata = finish;
          try {
            video.currentTime = seekTarget;
          } catch {
            finish();
          }
        });

        const longEdge = Math.max(width, height);
        const scale = longEdge > 720 ? 720 / longEdge : 1;
        const pw = Math.max(2, Math.round(width * scale));
        const ph = Math.max(2, Math.round(height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = pw;
        canvas.height = ph;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, pw, ph);
          const posterBlob = await new Promise<Blob | null>((resolve) => {
            canvas.toBlob((b) => resolve(b && b.size > 0 ? b : null), 'image/webp', 0.76);
          });
          if (posterBlob) {
            posterFile = new File([posterBlob], replaceExtension(file.name, '-poster.webp'), {
              type: 'image/webp',
              lastModified: Date.now(),
            });
          }
        }
      } catch {
        posterFile = null;
      }
    }

    return { durationSec, width, height, posterFile };
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(url);
  }
}

function computeTargetVideoDimensions(
  srcWidth: number,
  srcHeight: number,
  maxShortEdge: number,
  maxLongEdge: number
): { width: number; height: number } {
  if (srcWidth <= 0 || srcHeight <= 0) {
    return { width: 720, height: 1280 };
  }
  const isPortrait = srcHeight >= srcWidth;
  const currentShort = isPortrait ? srcWidth : srcHeight;
  const currentLong = isPortrait ? srcHeight : srcWidth;

  const shortScale = currentShort > maxShortEdge ? maxShortEdge / currentShort : 1;
  const longScale = currentLong > maxLongEdge ? maxLongEdge / currentLong : 1;
  const scale = Math.min(1, shortScale, longScale);

  return {
    width: makeEven(srcWidth * scale),
    height: makeEven(srcHeight * scale),
  };
}

/**
 * Tier 1: Hardware-accelerated WebCodecs MP4 compression via dynamically imported `mediabunny`.
 * Produces fast-start (`moov`-at-front) 720p H.264 + AAC MP4 files at 3x–10x faster than real-time.
 */
async function transcodeViaMediabunny(
  file: File,
  maxShortEdge: number,
  maxLongEdge: number,
  onProgress?: (pct: number, stage: string) => void,
  signal?: AbortSignal
): Promise<{ file: File; width: number; height: number } | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoDecoder === 'undefined') {
    return null;
  }

  onProgress?.(6, 'Starting fast video optimizer...');

  // Dynamic import ensures browsing visitors NEVER download mediabunny
  const mb = await import('mediabunny');
  const input = new mb.Input({
    formats: mb.ALL_FORMATS,
    source: new mb.BlobSource(file),
  });

  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) return null;

    const srcW = (await videoTrack.getDisplayWidth()) || 720;
    const srcH = (await videoTrack.getDisplayHeight()) || 1280;
    const { width: targetW, height: targetH } = computeTargetVideoDimensions(
      srcW,
      srcH,
      maxShortEdge,
      maxLongEdge
    );

    const canH264 = await mb.canEncodeVideo('avc', {
      width: targetW,
      height: targetH,
      quality: mb.QUALITY_MEDIUM,
      frameRate: 30,
    });
    if (!canH264) return null;

    const canAac = await mb.canEncodeAudio('aac', {
      numberOfChannels: 2,
      sampleRate: 44100,
      quality: mb.QUALITY_LOW,
    }).catch(() => false);

    const target = new mb.BufferTarget();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
      target,
    });

    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: 'primary',
      showWarnings: false,
      video: {
        codec: 'avc',
        width: targetW,
        height: targetH,
        fit: 'contain',
        frameRate: 30,
        keyFrameInterval: 2,
        quality: mb.QUALITY_MEDIUM,
        forceTranscode: true,
      },
      audio: canAac
        ? {
            codec: 'aac',
            numberOfChannels: 2,
            sampleRate: 44100,
            quality: mb.QUALITY_LOW,
          }
        : { discard: false },
    });

    if (!conversion.isValid) {
      return null;
    }

    if (signal) {
      if (signal.aborted) {
        await conversion.cancel();
        throw new Error('Video optimization was cancelled.');
      }
      signal.addEventListener(
        'abort',
        () => {
          void conversion.cancel();
        },
        { once: true }
      );
    }

    conversion.onProgress = (progress: number) => {
      const pct = Math.min(96, Math.max(8, Math.round(8 + progress * 88)));
      onProgress?.(pct, `Optimizing video... ${pct}%`);
    };

    await conversion.execute();

    const buffer = target.buffer;
    if (!buffer || buffer.byteLength === 0) return null;

    const outFile = new File([buffer], replaceExtension(file.name, '.mp4'), {
      type: 'video/mp4',
      lastModified: Date.now(),
    });
    return { file: outFile, width: targetW, height: targetH };
  } finally {
    input.dispose();
  }
}

/**
 * Tier 2: Native browser MediaRecorder fallback for older devices without WebCodecs.
 */
async function transcodeViaMediaRecorder(
  file: File,
  probe: VideoProbeInfo,
  maxShortEdge: number,
  maxLongEdge: number,
  targetBitrateBps: number,
  onProgress?: (pct: number, stage: string) => void,
  signal?: AbortSignal
): Promise<{ file: File; width: number; height: number } | null> {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') return null;

  const candidateMimes = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  const chosenMime = candidateMimes.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  });
  if (!chosenMime) return null;

  const { width: targetW, height: targetH } = computeTargetVideoDimensions(
    probe.width,
    probe.height,
    maxShortEdge,
    maxLongEdge
  );

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = objectUrl;
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = 'anonymous';

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => reject(new Error('Video load timeout')), 8000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error('Video decode error'));
      };
    });

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx || typeof canvas.captureStream !== 'function') return null;

    const stream = canvas.captureStream(30);
    const recorder = new MediaRecorder(stream, {
      mimeType: chosenMime,
      videoBitsPerSecond: targetBitrateBps,
    });

    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const donePromise = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: chosenMime.split(';')[0] }));
      recorder.onerror = () => reject(new Error('Recorder error'));
    });

    let rafId = 0;
    const drawLoop = () => {
      if (video.paused || video.ended) return;
      ctx.drawImage(video, 0, 0, targetW, targetH);
      if (probe.durationSec > 0) {
        const pct = Math.min(96, Math.max(8, Math.round((video.currentTime / probe.durationSec) * 92)));
        onProgress?.(pct, `Optimizing video... ${pct}%`);
      }
      rafId = window.requestAnimationFrame(drawLoop);
    };

    if (signal) {
      signal.addEventListener(
        'abort',
        () => {
          video.pause();
          if (recorder.state !== 'inactive') recorder.stop();
        },
        { once: true }
      );
    }

    recorder.start(500);
    await video.play();
    drawLoop();

    await new Promise<void>((resolve) => {
      video.onended = () => resolve();
      window.setTimeout(resolve, Math.max(5000, Math.ceil((probe.durationSec + 4) * 1000)));
    });

    window.cancelAnimationFrame(rafId);
    if (recorder.state !== 'inactive') recorder.stop();
    const outBlob = await donePromise;
    stream.getTracks().forEach((t) => t.stop());

    if (!outBlob || outBlob.size === 0) return null;
    const baseMime = chosenMime.split(';')[0];
    const ext = baseMime.includes('mp4') ? '.mp4' : '.webm';
    return {
      file: new File([outBlob], replaceExtension(file.name, ext), {
        type: baseMime,
        lastModified: Date.now(),
      }),
      width: targetW,
      height: targetH,
    };
  } catch {
    return null;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Compresses agent videos before upload so 25–60 MB camera clips shrink to ~2–4 MB
 * fast-start 720p MP4s that load almost instantly for browsing customers.
 */
export async function compressVideoSmart(
  file: File,
  options: VideoCompressionOptions = {}
): Promise<MediaCompressionResult> {
  const startedAt = performance.now();
  const originalBytes = file.size;

  const maxShortEdge = options.maxShortEdge ?? 720;
  const maxLongEdge = options.maxLongEdge ?? 1280;
  const maxDurationSec = options.maxDurationSec ?? 60;
  const maxRawInputMb = options.maxRawInputMb ?? 80;
  const maxFinalOutputMb = options.maxFinalOutputMb ?? 20;
  const targetBitrateBps = options.targetBitrateBps ?? 1_400_000;

  if (originalBytes > maxRawInputMb * 1024 * 1024) {
    throw new Error(`This video is over ${maxRawInputMb} MB. Please trim it to a shorter highlight clip first.`);
  }

  options.onProgress?.(3, 'Checking video...');
  const probe = await probeVideoAndExtractPoster(file);

  if (probe.durationSec > maxDurationSec + 1.5) {
    throw new Error(
      `Please keep videos under ${maxDurationSec} seconds so customers can watch them quickly on mobile.`
    );
  }

  // Zero-wait passthrough if already web-ready MP4/WebM, <= 3.2 MB, and <= 720p
  const isWebContainer = file.type === 'video/mp4' || file.type === 'video/webm';
  const maxSide = Math.max(probe.width, probe.height);
  const minSide = Math.min(probe.width, probe.height);
  if (
    isWebContainer &&
    originalBytes <= 3.2 * 1024 * 1024 &&
    maxSide > 0 &&
    maxSide <= maxLongEdge &&
    minSide <= maxShortEdge
  ) {
    options.onProgress?.(100, 'Ready to upload');
    return {
      file,
      originalBytes,
      compressedBytes: originalBytes,
      savedPercent: 0,
      durationMs: Math.round(performance.now() - startedAt),
      engine: 'passthrough',
      width: probe.width,
      height: probe.height,
      videoDurationSec: probe.durationSec,
      posterFile: probe.posterFile,
    };
  }

  // Tier 1: Hardware-accelerated WebCodecs GPU compression (`mediabunny`)
  let result: { file: File; width: number; height: number } | null = null;
  let engine: MediaCompressionResult['engine'] = 'passthrough';

  try {
    result = await transcodeViaMediabunny(
      file,
      maxShortEdge,
      maxLongEdge,
      options.onProgress,
      options.signal
    );
    if (result) engine = 'webcodecs-mp4';
  } catch (err) {
    if (options.signal?.aborted) throw err;
    result = null;
  }

  // Tier 2: Native MediaRecorder fallback when WebCodecs isn't supported for this device/codec
  if (!result && probe.durationSec > 0 && probe.durationSec <= 45) {
    result = await transcodeViaMediaRecorder(
      file,
      probe,
      maxShortEdge,
      maxLongEdge,
      targetBitrateBps,
      options.onProgress,
      options.signal
    );
    if (result) engine = 'mediarecorder';
  }

  // Only swap in compressed video when it actually saved space (or converted non-web MOV -> MP4)
  const finalFile =
    result && (result.file.size < originalBytes || !isWebContainer)
      ? result.file
      : file;

  if (finalFile.size > maxFinalOutputMb * 1024 * 1024) {
    throw new Error(
      `This video is still over ${maxFinalOutputMb} MB after optimization. Please trim it to a shorter clip.`
    );
  }

  const savedPercent =
    originalBytes > 0 && finalFile.size < originalBytes
      ? Math.max(0, Math.round((1 - finalFile.size / originalBytes) * 100))
      : 0;

  options.onProgress?.(100, 'Optimized');

  return {
    file: finalFile,
    originalBytes,
    compressedBytes: finalFile.size,
    savedPercent,
    durationMs: Math.round(performance.now() - startedAt),
    engine: finalFile === file ? 'passthrough' : engine,
    width: result?.width ?? probe.width,
    height: result?.height ?? probe.height,
    videoDurationSec: probe.durationSec,
    posterFile: probe.posterFile,
  };
}

/**
 * Single unified entry point for all image & video uploads across Everything Beauty.
 * Validates real magic bytes first, then runs the optimal fast compressor.
 */
export async function prepareMediaForUpload(
  file: File,
  options: {
    imagePreset?: ImageCompressionPreset;
    videoOptions?: VideoCompressionOptions;
  } = {}
): Promise<MediaCompressionResult> {
  const sig = await validateMediaSignature(file);
  if (!sig.valid) {
    throw new Error(sig.error || 'Unsupported file format.');
  }

  if (sig.kind === 'video') {
    return compressVideoSmart(file, options.videoOptions);
  }

  if (file.size > 20 * 1024 * 1024) {
    throw new Error('This photo is over 20 MB. Please choose a smaller image.');
  }

  options.videoOptions?.onProgress?.(25, 'Optimizing photo...');
  const imgResult = await compressImageSmart(file, options.imagePreset ?? 'service');
  options.videoOptions?.onProgress?.(100, 'Ready');
  return imgResult;
}
