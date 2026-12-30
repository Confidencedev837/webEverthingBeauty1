import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion } from 'framer-motion';
import {
  ChevronLeft,
  ChevronRight,
  Maximize,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getOptimizedImageUrl } from '../services/imageOptimizer';

export interface CarouselMediaSlide {
  type: 'image' | 'video';
  url: string;
  thumbnail?: string;
}

const EASE_OUT_CURVE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const SNAP_DURATION_SEC = 0.44;
const RUBBER_BAND_FACTOR = 0.28;

const formatVideoTime = (seconds: number): string => {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
};

/**
 * Minimalist Instagram-style thin circular ring loader.
 * No logo, no text, no broken alt text — just one crisp rotating circular arc.
 */
export const InstagramRingSpinner: React.FC<{
  sizeClass?: string;
  subtle?: boolean;
  staticRing?: boolean;
}> = ({ sizeClass = 'w-20 h-20 sm:w-24 sm:h-24', subtle = false, staticRing = false }) => {
  const gradId = useId();

  return (
    <div
      aria-hidden="true"
      className="absolute inset-0 flex items-center justify-center bg-[#F1EEF6] dark:bg-[#0B0C0E] pointer-events-none select-none"
    >
      <svg
        viewBox="0 0 64 64"
        className={`${sizeClass} ${subtle ? 'opacity-40' : 'opacity-95'} ${
          staticRing ? '' : 'motion-safe:animate-[spin_1.05s_linear_infinite]'
        } text-[#32104D] dark:text-white`}
        fill="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.95" />
            <stop offset="65%" stopColor="currentColor" stopOpacity="0.45" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.06" />
          </linearGradient>
        </defs>
        <circle
          cx="32"
          cy="32"
          r="28"
          stroke="currentColor"
          strokeOpacity="0.14"
          strokeWidth="1.5"
        />
        {!staticRing && (
          <circle
            cx="32"
            cy="32"
            r="28"
            stroke={`url(#${gradId})`}
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeDasharray="132 44"
          />
        )}
      </svg>
    </div>
  );
};

/**
 * Pill-free Instagram pagination dots placed cleanly BELOW the media inside the card.
 * Dynamically scales edge dots when a post has more than 5 slides.
 */
export const InstagramCarouselDots: React.FC<{
  total: number;
  activeIndex: number;
  onSelect?: (index: number) => void;
  className?: string;
}> = ({ total, activeIndex, onSelect, className = '' }) => {
  if (total <= 1) return null;

  const MAX_VISIBLE = 5;
  let start = 0;
  let end = total - 1;

  if (total > MAX_VISIBLE) {
    const half = Math.floor(MAX_VISIBLE / 2);
    start = Math.max(0, Math.min(activeIndex - half, total - MAX_VISIBLE));
    end = start + MAX_VISIBLE - 1;
  }

  const visibleIndices: number[] = [];
  for (let i = start; i <= end; i += 1) {
    visibleIndices.push(i);
  }

  return (
    <div
      role="tablist"
      aria-label="Media slides"
      onClick={(e) => e.stopPropagation()}
      className={`flex items-center justify-center gap-1.5 py-2 select-none ${className}`}
    >
      {visibleIndices.map((idx) => {
        const isCurrent = idx === activeIndex;
        const isLeadingEdge = total > MAX_VISIBLE && idx === start && start > 0;
        const isTrailingEdge = total > MAX_VISIBLE && idx === end && end < total - 1;
        const isEdge = isLeadingEdge || isTrailingEdge;

        return (
          <button
            key={idx}
            type="button"
            role="tab"
            aria-selected={isCurrent}
            aria-label={`Slide ${idx + 1} of ${total}`}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onSelect?.(idx);
            }}
            className="p-0.5 flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-full"
          >
            <span
              className={`block rounded-full transition-all duration-300 ease-out ${
                isCurrent
                  ? 'w-[6.5px] h-[6.5px] bg-brand-interactive dark:bg-brand-accent scale-100'
                  : isEdge
                    ? 'w-[4px] h-[4px] bg-black/20 dark:bg-white/25 scale-90'
                    : 'w-[5.5px] h-[5.5px] bg-black/20 dark:bg-white/25 hover:bg-black/40 dark:hover:bg-white/45'
              }`}
            />
          </button>
        );
      })}
    </div>
  );
};

interface SlideVideoPlayerProps {
  slide: CarouselMediaSlide;
  isActive: boolean;
  isNearActive: boolean;
  isInView: boolean;
  isNearViewport: boolean;
  isPriorityLcp: boolean;
  prefersReducedMotion: boolean;
  videoControls: 'none' | 'full';
  muted: boolean;
  onToggleMute: () => void;
  fallbackPoster?: string;
}

const SlideVideoPlayer: React.FC<SlideVideoPlayerProps> = ({
  slide,
  isActive,
  isNearActive,
  isInView,
  isNearViewport,
  isPriorityLcp,
  prefersReducedMotion,
  videoControls,
  muted,
  onToggleMute,
  fallbackPoster,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hideControlsTimerRef = useRef<number | null>(null);

  const [ready, setReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);
  const [errored, setErrored] = useState(false);
  const [progress, setProgress] = useState(0);
  const [currentTimeText, setCurrentTimeText] = useState('0:00');
  const [durationText, setDurationText] = useState('0:00');
  const [controlsVisible, setControlsVisible] = useState(true);

  const effectiveMuted = videoControls === 'none' ? true : muted;
  const shouldAttachSource = isPriorityLcp || (isNearViewport && (isActive || isNearActive));
  const shouldAutoPlay = !prefersReducedMotion && isActive && isInView && shouldAttachSource;

  const attemptAutoPlay = useCallback(() => {
    const video = videoRef.current;
    if (!video || errored || userPaused || !shouldAutoPlay) return;
    video.muted = effectiveMuted;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => setPlaying(true))
        .catch(() => {
          if (!video.muted) {
            video.muted = true;
            video
              .play()
              .then(() => setPlaying(true))
              .catch(() => setPlaying(false));
          } else {
            setPlaying(false);
          }
        });
    }
  }, [errored, userPaused, shouldAutoPlay, effectiveMuted]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.muted = effectiveMuted;
  }, [effectiveMuted]);

  useEffect(() => {
    if (!isActive || !isInView) {
      if (!isActive) setUserPaused(false);
      const video = videoRef.current;
      if (video && !video.paused) {
        video.pause();
      }
      setPlaying(false);
    } else if (shouldAutoPlay) {
      attemptAutoPlay();
    }
  }, [isActive, isInView, shouldAutoPlay, attemptAutoPlay]);

  const pingControls = useCallback(() => {
    if (videoControls !== 'full') return;
    setControlsVisible(true);
    if (hideControlsTimerRef.current) {
      window.clearTimeout(hideControlsTimerRef.current);
    }
    hideControlsTimerRef.current = window.setTimeout(() => {
      setControlsVisible(false);
    }, 2600);
  }, [videoControls]);

  useEffect(() => {
    if (videoControls !== 'full') return;
    if (!playing) {
      setControlsVisible(true);
      if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
    } else {
      pingControls();
    }
    return () => {
      if (hideControlsTimerRef.current) window.clearTimeout(hideControlsTimerRef.current);
    };
  }, [playing, videoControls, pingControls]);

  const handleTogglePlay = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    if (playing) {
      setUserPaused(true);
      video.pause();
      setPlaying(false);
    } else {
      setUserPaused(false);
      video
        .play()
        .then(() => {
          setPlaying(true);
          pingControls();
        })
        .catch(() => setPlaying(false));
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration) || video.duration <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * video.duration;
    setProgress(ratio * 100);
    setCurrentTimeText(formatVideoTime(video.currentTime));
    pingControls();
  };

  const handleFullscreen = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const video = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (!video) return;
    if (video.requestFullscreen) {
      void video.requestFullscreen();
    } else if (typeof video.webkitEnterFullscreen === 'function') {
      video.webkitEnterFullscreen();
    }
  };

  const areControlsShown = videoControls === 'full' && (!playing || controlsVisible);

  return (
    <div className="relative w-full h-full bg-[#F1EEF6] dark:bg-[#0B0C0E] overflow-hidden">
      {(!ready || errored) && <InstagramRingSpinner subtle={errored} staticRing={errored} />}
      {!errored && (
        <video
          ref={videoRef}
          src={shouldAttachSource ? slide.url : undefined}
          width={720}
          height={960}
          {...(!isPriorityLcp ? ({ loading: 'lazy' } as Record<string, string>) : {})}
          poster={
            shouldAttachSource && (slide.thumbnail || fallbackPoster)
              ? getOptimizedImageUrl(slide.thumbnail || fallbackPoster || '', { width: 720, quality: 78 })
              : undefined
          }
          preload={isInView && isActive ? 'auto' : shouldAttachSource ? 'metadata' : 'none'}
          autoPlay={shouldAutoPlay}
          muted={effectiveMuted}
          loop
          playsInline
          controls={false}
          draggable={false}
          disablePictureInPicture={videoControls === 'none'}
          onLoadedData={() => {
            setReady(true);
            attemptAutoPlay();
          }}
          onCanPlay={() => {
            setReady(true);
            attemptAutoPlay();
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onTimeUpdate={() => {
            const video = videoRef.current;
            if (!video || videoControls !== 'full') return;
            const cur = video.currentTime;
            const dur = video.duration;
            setCurrentTimeText(formatVideoTime(cur));
            if (Number.isFinite(dur) && dur > 0) {
              setDurationText(formatVideoTime(dur));
              setProgress((cur / dur) * 100);
            }
          }}
          onError={() => setErrored(true)}
          onClick={
            videoControls === 'full'
              ? (e) => {
                  e.stopPropagation();
                  if (controlsVisible && playing) {
                    setControlsVisible(false);
                  } else {
                    pingControls();
                  }
                }
              : undefined
          }
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            ready ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {videoControls === 'full' && ready && !errored && (
        <>
          <div
            aria-hidden="true"
            className={`absolute inset-x-0 bottom-0 h-32 z-10 pointer-events-none bg-gradient-to-t from-black/65 via-black/25 to-transparent transition-opacity duration-300 ${
              areControlsShown ? 'opacity-100' : 'opacity-0'
            }`}
          />

          <button
            type="button"
            data-no-card-nav="true"
            onClick={handleTogglePlay}
            aria-label={playing ? 'Pause video' : 'Play video'}
            tabIndex={areControlsShown ? 0 : -1}
            className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-20 w-14 h-14 rounded-full backdrop-blur-md bg-black/40 hover:bg-black/60 border border-white/25 text-white flex items-center justify-center active:scale-95 transition-all duration-200 cursor-pointer ${
              areControlsShown ? 'opacity-100 scale-100' : 'opacity-0 scale-90 pointer-events-none'
            }`}
          >
            {playing ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <div
            data-no-card-nav="true"
            onClick={(e) => e.stopPropagation()}
            className="absolute bottom-3 left-3.5 right-3.5 sm:bottom-4 sm:left-5 sm:right-5 z-20 flex items-center gap-2.5 text-white"
          >
            <span
              className={`text-[11px] font-semibold tabular-nums text-white/90 drop-shadow transition-opacity duration-200 ${
                areControlsShown ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {currentTimeText}
            </span>

            <div
              role="slider"
              aria-label="Seek video"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              onClick={handleSeek}
              className="flex-1 py-2.5 cursor-pointer"
            >
              <div
                className={`w-full rounded-full bg-white/30 overflow-hidden transition-all duration-200 ${
                  areControlsShown ? 'h-1.5' : 'h-[3px]'
                }`}
              >
                <div
                  className="h-full bg-white rounded-full"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>

            <span
              className={`text-[11px] font-semibold tabular-nums text-white/90 drop-shadow transition-opacity duration-200 ${
                areControlsShown ? 'opacity-100' : 'opacity-0'
              }`}
            >
              {durationText}
            </span>

            <div
              className={`flex items-center gap-0.5 transition-opacity duration-200 ${
                areControlsShown ? 'opacity-100' : 'opacity-0 pointer-events-none'
              }`}
            >
              <button
                type="button"
                data-no-card-nav="true"
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onToggleMute();
                  pingControls();
                }}
                aria-label={muted ? 'Unmute video' : 'Mute video'}
                tabIndex={areControlsShown ? 0 : -1}
                className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                data-no-card-nav="true"
                onClick={handleFullscreen}
                aria-label="Fullscreen video"
                tabIndex={areControlsShown ? 0 : -1}
                className="w-9 h-9 rounded-full flex items-center justify-center text-white hover:bg-white/15 active:scale-90 transition-all cursor-pointer"
              >
                <Maximize className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

interface SlideImageProps {
  url: string;
  isPriorityLcp: boolean;
  isHiddenSlide: boolean;
  optimizeWidth?: number;
}

const SlideImage: React.FC<SlideImageProps> = ({
  url,
  isPriorityLcp,
  isHiddenSlide,
  optimizeWidth = 760,
}) => {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const src =
    attempt === 0
      ? getOptimizedImageUrl(url, { width: optimizeWidth, quality: 82 })
      : url;

  useEffect(() => {
    setErrored(false);
    const el = imgRef.current;
    if (el && el.complete && el.naturalWidth > 0) {
      setLoaded(true);
    } else {
      setLoaded(false);
    }
  }, [src]);

  // Modern Web Guidance: high priority on above-the-fold LCP image, low on hidden carousel slides, standard lazy below the fold
  const fetchPriorityAttr = isPriorityLcp && !isHiddenSlide
    ? 'high'
    : isHiddenSlide
      ? 'low'
      : undefined;
  const shouldLazyLoad = !(isPriorityLcp && !isHiddenSlide);

  return (
    <div className="relative w-full h-full bg-[#F1EEF6] dark:bg-[#0B0C0E] overflow-hidden">
      {!loaded && <InstagramRingSpinner subtle={errored} staticRing={errored} />}
      {!errored && (
        <img
          ref={imgRef}
          src={src}
          alt=""
          draggable={false}
          loading={shouldLazyLoad ? 'lazy' : undefined}
          fetchPriority={fetchPriorityAttr}
          decoding="async"
          onLoad={() => setLoaded(true)}
          onError={() => {
            if (attempt === 0 && src !== url) {
              setAttempt(1);
            } else {
              setErrored(true);
            }
          }}
          className={`w-full h-full object-cover transition-opacity duration-300 ${
            loaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}
    </div>
  );
};

export interface InstagramMediaCarouselProps {
  slides: CarouselMediaSlide[];
  activeIndex: number;
  onIndexChange: (nextIndex: number) => void;
  /** Exact 3:4 Instagram portrait ratio by default. */
  aspectClass?: string;
  /** Container rounding/classes (e.g. '' inside card, 'rounded-[2rem]' on detail page). */
  frameClassName?: string;
  isInView?: boolean;
  /** Mark true ONLY for the 1–2 primary above-the-fold LCP cards so their hero media loads first. */
  isPriorityLcp?: boolean;
  /** 'none' for feed cards (pure autoplay, zero controls); 'full' for full service detail page. */
  videoControls?: 'none' | 'full';
  ariaLabel?: string;
  showCounterBadge?: boolean;
  counterBadgePositionClass?: string;
  optimizeWidth?: number;
  onTapMedia?: (index: number) => void;
  onDoubleTapMedia?: () => void;
  /** Optional overlays rendered inside the media frame (e.g. right-side Like/Save rail). */
  overlay?: React.ReactNode;
}

const InstagramMediaCarousel: React.FC<InstagramMediaCarouselProps> = ({
  slides,
  activeIndex,
  onIndexChange,
  aspectClass = 'aspect-[3/4]',
  frameClassName = '',
  isInView = true,
  isPriorityLcp = false,
  videoControls = 'none',
  ariaLabel = 'Service gallery',
  showCounterBadge = true,
  counterBadgePositionClass = 'top-3 right-3',
  optimizeWidth = 760,
  onTapMedia,
  onDoubleTapMedia,
  overlay,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const x = useMotionValue(0);
  const prefersReducedMotion = useReducedMotion();
  const animControlsRef = useRef<ReturnType<typeof animate> | null>(null);
  const containerWidthRef = useRef(0);
  const suppressTapUntilRef = useRef(0);
  const lastTapTimeRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const dragRef = useRef<{
    active: boolean;
    pointerId: number | null;
    startX: number;
    startY: number;
    baseOffset: number;
    lock: 'none' | 'x' | 'y';
    lastX: number;
    lastTime: number;
    velocityX: number;
  }>({
    active: false,
    pointerId: null,
    startX: 0,
    startY: 0,
    baseOffset: 0,
    lock: 'none',
    lastX: 0,
    lastTime: 0,
    velocityX: 0,
  });

  const [isDragging, setIsDragging] = useState(false);
  const [muted, setMuted] = useState(true);
  const [isNearViewport, setIsNearViewport] = useState<boolean>(isPriorityLcp);

  useEffect(() => {
    if (isPriorityLcp) {
      setIsNearViewport(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setIsNearViewport(true);
      return;
    }
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setIsNearViewport(true);
            obs.disconnect();
            break;
          }
        }
      },
      { rootMargin: '220px 0px', threshold: 0.01 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, [isPriorityLcp]);

  const hasMultiple = slides.length > 1;
  const fallbackPoster = slides.find((s) => s.type === 'image')?.url;

  const stopAnimation = useCallback(() => {
    if (animControlsRef.current) {
      animControlsRef.current.stop();
      animControlsRef.current = null;
    }
  }, []);

  const animateToSlide = useCallback(
    (targetIdx: number, immediate = false) => {
      const clamped = Math.max(0, Math.min(targetIdx, Math.max(0, slides.length - 1)));
      const width = containerRef.current?.clientWidth || containerWidthRef.current || 0;
      const targetX = -clamped * width;

      stopAnimation();

      if (immediate || prefersReducedMotion || width <= 0) {
        x.set(targetX);
      } else {
        const currentX = x.get();
        const distRatio = Math.min(1, Math.abs(targetX - currentX) / width);
        const duration = Math.max(0.24, Math.min(SNAP_DURATION_SEC, 0.24 + distRatio * 0.22));
        animControlsRef.current = animate(x, targetX, {
          duration,
          ease: EASE_OUT_CURVE,
        });
      }

      if (clamped !== activeIndex) {
        onIndexChange(clamped);
      }
    },
    [slides.length, activeIndex, onIndexChange, prefersReducedMotion, stopAnimation, x]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const syncSize = () => {
      const nextWidth = el.clientWidth;
      if (nextWidth > 0 && nextWidth !== containerWidthRef.current) {
        containerWidthRef.current = nextWidth;
        if (!dragRef.current.active) {
          stopAnimation();
          x.set(-activeIndex * nextWidth);
        }
      }
    };

    syncSize();
    const ro = new ResizeObserver(syncSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, [activeIndex, stopAnimation, x]);

  useEffect(() => {
    if (dragRef.current.active) return;
    const width = containerRef.current?.clientWidth || containerWidthRef.current;
    if (width <= 0) return;
    const targetX = -activeIndex * width;
    if (Math.abs(x.get() - targetX) > 1) {
      stopAnimation();
      if (prefersReducedMotion) {
        x.set(targetX);
      } else {
        const distRatio = Math.min(1, Math.abs(targetX - x.get()) / width);
        const duration = Math.max(0.24, Math.min(SNAP_DURATION_SEC, 0.24 + distRatio * 0.22));
        animControlsRef.current = animate(x, targetX, {
          duration,
          ease: EASE_OUT_CURVE,
        });
      }
    }
  }, [activeIndex, prefersReducedMotion, stopAnimation, x]);

  useEffect(() => {
    return () => {
      stopAnimation();
      if (tapTimerRef.current) window.clearTimeout(tapTimerRef.current);
    };
  }, [stopAnimation]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasMultiple) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [role="slider"]')) return;

    const el = containerRef.current;
    if (!el) return;
    containerWidthRef.current = el.clientWidth || containerWidthRef.current;

    stopAnimation();
    const now = performance.now();
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      baseOffset: x.get(),
      lock: 'none',
      lastX: e.clientX,
      lastTime: now,
      velocityX: 0,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || d.pointerId !== e.pointerId) return;

    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;

    if (d.lock === 'none') {
      if (Math.abs(dx) < 5 && Math.abs(dy) < 5) return;
      if (Math.abs(dx) >= Math.abs(dy)) {
        d.lock = 'x';
        setIsDragging(true);
        try {
          containerRef.current?.setPointerCapture(e.pointerId);
        } catch {
          // Ignore pointer capture rejection
        }
      } else {
        d.lock = 'y';
        d.active = false;
        return;
      }
    }

    if (d.lock === 'x') {
      const width = containerWidthRef.current || 1;
      const minX = -(slides.length - 1) * width;
      const maxX = 0;

      let nextX = d.baseOffset + dx;
      if (nextX > maxX) {
        nextX = maxX + (nextX - maxX) * RUBBER_BAND_FACTOR;
      } else if (nextX < minX) {
        nextX = minX + (nextX - minX) * RUBBER_BAND_FACTOR;
      }

      const now = performance.now();
      const dt = now - d.lastTime;
      if (dt > 0) {
        d.velocityX = (e.clientX - d.lastX) / dt;
        d.lastX = e.clientX;
        d.lastTime = now;
      }

      x.set(nextX);
    }
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = dragRef.current;
    if (!d.active || (d.pointerId !== null && d.pointerId !== e.pointerId)) return;

    const wasHorizontal = d.lock === 'x';
    const dx = e.clientX - d.startX;
    const velocityX = d.velocityX;
    d.active = false;
    d.lock = 'none';
    d.pointerId = null;
    setIsDragging(false);

    if (wasHorizontal) {
      suppressTapUntilRef.current = Date.now() + 260;
      const width = containerWidthRef.current || 1;
      const startIdx = Math.max(0, Math.min(slides.length - 1, Math.round(-d.baseOffset / width)));
      let targetIdx = Math.round(-x.get() / width);

      if (velocityX < -0.28 && dx < -16) {
        targetIdx = startIdx + 1;
      } else if (velocityX > 0.28 && dx > 16) {
        targetIdx = startIdx - 1;
      } else if (Math.abs(dx) > width * 0.18) {
        targetIdx = dx < 0 ? startIdx + 1 : startIdx - 1;
      }

      animateToSlide(targetIdx);
      try {
        if (containerRef.current?.hasPointerCapture(e.pointerId)) {
          containerRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore
      }
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a, [role="slider"]')) return;

    if (Date.now() < suppressTapUntilRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }

    if (onDoubleTapMedia) {
      const now = Date.now();
      if (now - lastTapTimeRef.current < 280) {
        if (tapTimerRef.current) {
          window.clearTimeout(tapTimerRef.current);
          tapTimerRef.current = null;
        }
        lastTapTimeRef.current = 0;
        e.stopPropagation();
        onDoubleTapMedia();
        return;
      }
      lastTapTimeRef.current = now;
      if (onTapMedia) {
        tapTimerRef.current = window.setTimeout(() => {
          onTapMedia(activeIndex);
        }, 280);
      }
      return;
    }

    if (onTapMedia) {
      e.stopPropagation();
      onTapMedia(activeIndex);
    }
  };

  return (
    <div
      ref={containerRef}
      data-no-card-nav="true"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onClick={handleSurfaceClick}
      className={`relative w-full ${aspectClass} overflow-hidden bg-[#F1EEF6] dark:bg-[#0B0C0E] select-none touch-pan-y ${
        hasMultiple ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : ''
      } ${frameClassName}`}
      aria-label={ariaLabel}
    >
      <motion.div
        style={{ x }}
        className="flex w-full h-full will-change-transform"
      >
        {slides.length > 0 ? (
          slides.map((slide, idx) => {
            const isNearActive = Math.abs(idx - activeIndex) <= 1;
            return (
              <div
                key={`${slide.url}-${idx}`}
                className="relative w-full h-full min-w-full shrink-0 overflow-hidden bg-[#F1EEF6] dark:bg-[#0B0C0E]"
              >
                {slide.type === 'video' ? (
                  <SlideVideoPlayer
                    slide={slide}
                    isActive={idx === activeIndex}
                    isNearActive={isNearActive}
                    isInView={isInView}
                    isNearViewport={isNearViewport}
                    isPriorityLcp={isPriorityLcp && idx === 0}
                    prefersReducedMotion={Boolean(prefersReducedMotion)}
                    videoControls={videoControls}
                    muted={muted}
                    onToggleMute={() => setMuted((m) => !m)}
                    fallbackPoster={fallbackPoster}
                  />
                ) : (
                  <SlideImage
                    url={slide.url}
                    isPriorityLcp={isPriorityLcp}
                    isHiddenSlide={idx !== activeIndex}
                    optimizeWidth={optimizeWidth}
                  />
                )}
              </div>
            );
          })
        ) : (
          <div className="relative w-full h-full min-w-full shrink-0">
            <InstagramRingSpinner subtle staticRing />
          </div>
        )}
      </motion.div>

      {showCounterBadge && hasMultiple && (
        <div
          className={`absolute ${counterBadgePositionClass} z-20 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-sm text-[11px] font-semibold text-white tabular-nums pointer-events-none`}
        >
          {activeIndex + 1}/{slides.length}
        </div>
      )}

      {hasMultiple && activeIndex > 0 && (
        <button
          type="button"
          data-no-card-nav="true"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            animateToSlide(activeIndex - 1);
          }}
          aria-label="Previous slide"
          className="hidden sm:flex absolute left-2.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer active:scale-90"
        >
          <ChevronLeft className="w-4 h-4 stroke-[2.4]" />
        </button>
      )}
      {hasMultiple && activeIndex < slides.length - 1 && (
        <button
          type="button"
          data-no-card-nav="true"
          onClick={(e) => {
            e.preventDefault();
            e.stopPropagation();
            animateToSlide(activeIndex + 1);
          }}
          aria-label="Next slide"
          className="hidden sm:flex absolute right-2.5 top-1/2 -translate-y-1/2 z-20 w-7 h-7 rounded-full bg-black/50 hover:bg-black/75 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity duration-200 cursor-pointer active:scale-90"
        >
          <ChevronRight className="w-4 h-4 stroke-[2.4]" />
        </button>
      )}

      {overlay}
    </div>
  );
};

export default InstagramMediaCarousel;
