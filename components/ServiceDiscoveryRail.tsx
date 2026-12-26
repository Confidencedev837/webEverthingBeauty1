import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { animate, motion, useReducedMotion } from 'framer-motion';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImageOff,
  Layers,
  Play,
  Star,
} from 'lucide-react';
import { Service } from '../types';
import { isVideoUrl } from '../services/supabaseService';
import { getOptimizedImageUrl } from '../services/imageOptimizer';
import { InstagramRingSpinner } from './InstagramMediaCarousel';
import { RectSnapshot } from './motion/iosMorph';

export interface ServiceDiscoveryRailProps {
  title: React.ReactNode;
  subtitle?: string;
  services: Service[];
  loading?: boolean;
  showAgentName?: boolean;
  viewAllTo?: string;
  viewAllLabel?: string;
  currentUserId?: string;
  onSelectService: (service: Service, sourceMediaRect: RectSnapshot | null) => void;
  onBookService: (service: Service) => void;
}

const RAIL_SPRING = {
  type: 'spring' as const,
  stiffness: 260,
  damping: 28,
  mass: 0.9,
};

const TILE_SPRING = {
  type: 'spring' as const,
  stiffness: 320,
  damping: 30,
  mass: 0.85,
};

interface DiscoveryTileProps {
  service: Service;
  index: number;
  showAgentName: boolean;
  isOwnService: boolean;
  prefersReducedMotion: boolean;
  onSelectService: (service: Service, sourceMediaRect: RectSnapshot | null) => void;
  onBookService: (service: Service) => void;
}

const DiscoveryTile: React.FC<DiscoveryTileProps> = ({
  service,
  index,
  showAgentName,
  isOwnService,
  prefersReducedMotion,
  onSelectService,
  onBookService,
}) => {
  const mediaContainerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [attempt, setAttempt] = useState<0 | 1>(0);
  const [imageLoaded, setImageLoaded] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const gallery =
    service.gallery && service.gallery.length > 0
      ? service.gallery
      : service.image
        ? [{ type: isVideoUrl(service.image) ? ('video' as const) : ('image' as const), url: service.image }]
        : [];

  const primarySlide = gallery[0];
  const isVideo = primarySlide?.type === 'video' || (primarySlide?.url ? isVideoUrl(primarySlide.url) : false);
  const videoPoster =
    (isVideo ? primarySlide?.thumbnail : undefined) ||
    gallery.find((item) => item.type !== 'video' && item.url && !isVideoUrl(item.url))?.url ||
    (service.image && !isVideoUrl(service.image) ? service.image : undefined);
  const rawImageUrl = !isVideo && primarySlide?.url ? primarySlide.url.trim() : '';
  const optimizedImageUrl = rawImageUrl
    ? getOptimizedImageUrl(rawImageUrl, { width: 640, quality: 80 })
    : '';
  const activeImageSrc = attempt === 0 ? optimizedImageUrl : rawImageUrl;
  const hasMultipleSlides = gallery.length > 1;

  useEffect(() => {
    setAttempt(0);
    setImageFailed(false);
  }, [rawImageUrl]);

  // Synchronously reveal already-cached images (e.g. Recently Viewed) so the spinner never gets stuck
  useEffect(() => {
    if (!activeImageSrc) {
      setImageLoaded(false);
      return;
    }
    const el = imgRef.current;
    if (el && el.complete) {
      if (el.naturalWidth > 0) {
        setImageLoaded(true);
      } else if (attempt === 0 && rawImageUrl && rawImageUrl !== optimizedImageUrl) {
        setAttempt(1);
      } else {
        setImageFailed(true);
        setImageLoaded(true);
      }
    } else {
      setImageLoaded(false);
    }
  }, [activeImageSrc, attempt, rawImageUrl, optimizedImageUrl]);

  const measureMediaRect = (): RectSnapshot | null => {
    const rect = mediaContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    return {
      left: rect.left,
      top: rect.top,
      width: rect.width,
      height: rect.height,
    };
  };

  const handleOpenService = () => {
    onSelectService(service, measureMediaRect());
  };

  const metaLine = showAgentName
    ? [service.agentName || 'Beauty Agent', service.category].filter(Boolean).join(' · ')
    : [
        service.category,
        service.durationMins && service.durationMins > 0 ? `~${service.durationMins} min` : '',
      ]
        .filter(Boolean)
        .join(' · ');

  return (
    <motion.article
      initial={prefersReducedMotion ? false : { opacity: 0, y: 18, scale: 0.97 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={{ once: true, amount: 0.15 }}
      transition={
        prefersReducedMotion
          ? { duration: 0 }
          : { ...TILE_SPRING, delay: Math.min(index, 5) * 0.045 }
      }
      className="group/tile snap-start shrink-0 w-[68vw] max-w-[258px] sm:w-[252px] lg:w-[270px] flex flex-col"
    >
      {/* Media-First Rounded Portrait Container (No Boxed Card Shell) */}
      <motion.div
        ref={mediaContainerRef}
        role="button"
        tabIndex={0}
        aria-label={`View ${service.name} priced at ₦${service.price.toLocaleString()}`}
        onClick={handleOpenService}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleOpenService();
          }
        }}
        whileTap={prefersReducedMotion ? undefined : { scale: 0.975 }}
        transition={{ type: 'spring', stiffness: 460, damping: 28 }}
        className="relative w-full aspect-[4/5] rounded-[1.75rem] overflow-hidden bg-brand-surface dark:bg-[#191621] ring-1 ring-black/[0.06] dark:ring-white/[0.08] cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
      >
        {isVideo && primarySlide?.url ? (
          <video
            src={primarySlide.url}
            poster={videoPoster ? getOptimizedImageUrl(videoPoster, { width: 640, quality: 75 }) : undefined}
            muted
            loop
            autoPlay
            playsInline
            preload="metadata"
            className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/tile:scale-[1.04]"
          />
        ) : activeImageSrc && !imageFailed ? (
          <>
            {!imageLoaded && <InstagramRingSpinner sizeClass="w-12 h-12" subtle />}
            <img
              ref={imgRef}
              src={activeImageSrc}
              alt={service.name}
              loading={index < 4 ? 'eager' : 'lazy'}
              decoding="async"
              onLoad={() => setImageLoaded(true)}
              onError={() => {
                if (attempt === 0 && rawImageUrl && rawImageUrl !== optimizedImageUrl) {
                  setAttempt(1);
                } else {
                  setImageFailed(true);
                  setImageLoaded(true);
                }
              }}
              className={`w-full h-full object-cover transition-all duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover/tile:scale-[1.04] ${
                imageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
            />
          </>
        ) : (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#8C839B] dark:text-[#6E677D]">
            <ImageOff className="w-7 h-7 stroke-[1.5]" />
            <span className="text-xs font-medium">Preview unavailable</span>
          </div>
        )}

        {/* Minimal Top-Right Media Glyph — Zero Pill Background */}
        {(isVideo || hasMultipleSlides) && (
          <div
            aria-hidden="true"
            className="absolute top-3.5 right-3.5 pointer-events-none text-white drop-shadow-[0_1px_5px_rgba(0,0,0,0.65)]"
          >
            {isVideo ? (
              <Play className="w-4 h-4 fill-white stroke-[1.8]" />
            ) : (
              <Layers className="w-4 h-4 stroke-[2]" />
            )}
          </div>
        )}

        {/* Subtle Instagram-Film Bottom Scrim */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/78 via-black/28 to-transparent pointer-events-none"
        />

        {/* Pill-Free Price Hovering Cleanly at the Bottom Edge Next to Meta */}
        <div className="absolute inset-x-4 bottom-3.5 flex items-end justify-between gap-2 pointer-events-none">
          <span className="text-[19px] sm:text-[20px] font-extrabold tracking-tight text-white tabular-nums leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.55)]">
            ₦{service.price.toLocaleString()}
          </span>

          {service.rating > 0 ? (
            <span className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-white/95 tabular-nums leading-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.65)]">
              <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
              <span>{service.rating.toFixed(1)}</span>
            </span>
          ) : service.durationMins && service.durationMins > 0 ? (
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-white/90 tabular-nums leading-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.65)]">
              <Clock className="w-3 h-3" />
              <span>~{service.durationMins}m</span>
            </span>
          ) : null}
        </div>
      </motion.div>

      {/* Open, Unboxed Editorial Typography + Tactile Book Now CTA */}
      <div className="pt-3 px-0.5 flex flex-col flex-1 justify-between gap-3">
        <button
          type="button"
          onClick={handleOpenService}
          className="text-left group/title focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-lg cursor-pointer"
        >
          <h3 className="text-[15px] sm:text-[15.5px] font-bold text-[#191521] dark:text-white leading-snug tracking-tight line-clamp-1 group-hover/title:text-brand-interactive dark:group-hover/title:text-brand-accent transition-colors">
            {service.name}
          </h3>
          {metaLine && (
            <p className="text-[12.5px] font-medium text-[#6C6478] dark:text-[#9F98AD] leading-snug line-clamp-1 mt-0.5">
              {metaLine}
            </p>
          )}
        </button>

        {isOwnService ? (
          <button
            type="button"
            onClick={handleOpenService}
            className="min-h-[44px] w-full rounded-full border border-[#DCD2EC] dark:border-white/[0.14] bg-transparent hover:border-brand-interactive dark:hover:border-brand-accent text-[#261A38] dark:text-white text-[13px] font-bold active:scale-[0.97] transition-all inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
          >
            View Details
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onBookService(service)}
            className="min-h-[44px] w-full rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-[13px] font-bold shadow-sm shadow-brand-interactive/15 active:scale-[0.97] transition-all inline-flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
          >
            Book Now
          </button>
        )}
      </div>
    </motion.article>
  );
};

const ServiceDiscoveryRail: React.FC<ServiceDiscoveryRailProps> = ({
  title,
  subtitle,
  services,
  loading = false,
  showAgentName = false,
  viewAllTo,
  viewAllLabel = 'View All',
  currentUserId,
  onSelectService,
  onBookService,
}) => {
  const prefersReducedMotion = useReducedMotion() ?? false;
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const springAnimRef = useRef<{ stop: () => void } | null>(null);

  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isSpringGliding, setIsSpringGliding] = useState(false);

  const updateScrollMetrics = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    const overflow = maxScroll > 8;
    setHasOverflow(overflow);
    setCanScrollLeft(el.scrollLeft > 8);
    setCanScrollRight(overflow && el.scrollLeft < maxScroll - 8);
    setScrollProgress(overflow ? Math.min(1, Math.max(0, el.scrollLeft / maxScroll)) : 0);
  }, []);

  useEffect(() => {
    updateScrollMetrics();
    const el = scrollContainerRef.current;
    if (!el) return;

    const handleResize = () => updateScrollMetrics();
    window.addEventListener('resize', handleResize, { passive: true });
    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(updateScrollMetrics);
      resizeObserver.observe(el);
    }

    return () => {
      window.removeEventListener('resize', handleResize);
      resizeObserver?.disconnect();
    };
  }, [services.length, loading, updateScrollMetrics]);

  useEffect(() => {
    return () => {
      springAnimRef.current?.stop();
    };
  }, []);

  const scrollByStride = (direction: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    springAnimRef.current?.stop();

    const firstChild = el.firstElementChild as HTMLElement | null;
    const gapPx = window.innerWidth >= 640 ? 20 : 16;
    const tileStride = firstChild ? firstChild.offsetWidth + gapPx : 280;
    const stepDistance = window.innerWidth >= 1024 ? tileStride * 2 : tileStride;
    const maxScroll = Math.max(0, el.scrollWidth - el.clientWidth);
    const rawTarget = el.scrollLeft + direction * stepDistance;
    // Align target cleanly to exact tile snap boundary (or edges)
    const snappedTarget =
      rawTarget <= 12
        ? 0
        : rawTarget >= maxScroll - 12
          ? maxScroll
          : Math.min(maxScroll, Math.max(0, Math.round(rawTarget / tileStride) * tileStride));

    if (prefersReducedMotion) {
      el.scrollLeft = snappedTarget;
      updateScrollMetrics();
      return;
    }

    setIsSpringGliding(true);
    springAnimRef.current = animate(el.scrollLeft, snappedTarget, {
      type: 'spring',
      stiffness: 270,
      damping: 32,
      mass: 0.85,
      onUpdate: (latest) => {
        el.scrollLeft = latest;
      },
      onComplete: () => {
        setIsSpringGliding(false);
        updateScrollMetrics();
      },
    });
  };

  if (!loading && services.length === 0) {
    return null;
  }

  const thumbWidthPct = hasOverflow ? Math.max(22, Math.min(60, 100 / Math.max(1.6, services.length * 0.55))) : 100;
  const thumbTravelPct = 100 - thumbWidthPct;

  return (
    <motion.section
      initial={prefersReducedMotion ? false : { opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.1 }}
      transition={prefersReducedMotion ? { duration: 0 } : RAIL_SPRING}
      className="mt-14 sm:mt-16 pt-10 sm:pt-12 border-t border-[#EAE2F4] dark:border-white/[0.08]"
    >
      {/* Section Header */}
      <div className="flex items-end justify-between gap-4 mb-6 sm:mb-7">
        <div className="min-w-0">
          <h2 className="text-[22px] sm:text-[26px] font-bold tracking-tight text-[#191521] dark:text-white leading-tight">
            {title}
          </h2>
          {subtitle && (
            <p className="text-[13.5px] sm:text-sm font-medium text-[#6C6478] dark:text-[#9F98AD] mt-1">
              {subtitle}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {viewAllTo && !loading && (
            <Link
              to={viewAllTo}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-1 text-[13.5px] font-bold text-brand-interactive dark:text-brand-accent hover:opacity-80 transition-opacity group/viewall"
            >
              <span>{viewAllLabel}</span>
              <ArrowRight className="w-4 h-4 transition-transform group-hover/viewall:translate-x-0.5" />
            </Link>
          )}

          {/* Desktop Spring-Glide Navigation Controls */}
          {!loading && hasOverflow && (
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => scrollByStride(-1)}
                disabled={!canScrollLeft}
                aria-label="Scroll previous services"
                className="w-10 h-10 rounded-full border border-[#E2D8F0] dark:border-white/[0.12] bg-white dark:bg-[#18161F] text-[#261A38] dark:text-white flex items-center justify-center hover:border-brand-interactive dark:hover:border-brand-accent hover:text-brand-interactive dark:hover:text-brand-accent disabled:opacity-30 disabled:pointer-events-none active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
              >
                <ChevronLeft className="w-4 h-4 stroke-[2.25]" />
              </button>
              <button
                type="button"
                onClick={() => scrollByStride(1)}
                disabled={!canScrollRight}
                aria-label="Scroll next services"
                className="w-10 h-10 rounded-full border border-[#E2D8F0] dark:border-white/[0.12] bg-white dark:bg-[#18161F] text-[#261A38] dark:text-white flex items-center justify-center hover:border-brand-interactive dark:hover:border-brand-accent hover:text-brand-interactive dark:hover:text-brand-accent disabled:opacity-30 disabled:pointer-events-none active:scale-95 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
              >
                <ChevronRight className="w-4 h-4 stroke-[2.25]" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Horizontal Filmstrip Track with Snap-Mandatory Physics */}
      {loading ? (
        <div className="flex gap-4 sm:gap-5 overflow-hidden -mx-4 px-4 sm:mx-0 sm:px-0">
          {[0, 1, 2, 3].map((slot) => (
            <div
              key={slot}
              className="shrink-0 w-[68vw] max-w-[258px] sm:w-[252px] lg:w-[270px] flex flex-col gap-3"
            >
              <div className="w-full aspect-[4/5] rounded-[1.75rem] bg-[#ECE5F5] dark:bg-white/[0.06] animate-pulse" />
              <div className="space-y-2 px-0.5">
                <div className="h-4 w-3/4 rounded-full bg-[#ECE5F5] dark:bg-white/[0.06] animate-pulse" />
                <div className="h-3 w-1/2 rounded-full bg-[#ECE5F5] dark:bg-white/[0.05] animate-pulse" />
                <div className="h-11 w-full rounded-full bg-[#ECE5F5] dark:bg-white/[0.06] animate-pulse mt-1" />
              </div>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div
            ref={scrollContainerRef}
            onScroll={updateScrollMetrics}
            onPointerDown={() => {
              if (springAnimRef.current) {
                springAnimRef.current.stop();
                setIsSpringGliding(false);
              }
            }}
            style={{ scrollPaddingInline: '16px' }}
            className={`flex gap-4 sm:gap-5 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 pb-2 ${
              isSpringGliding ? '' : 'snap-x snap-mandatory'
            }`}
          >
            {services.map((item, idx) => (
              <DiscoveryTile
                key={item.id}
                service={item}
                index={idx}
                showAgentName={showAgentName}
                isOwnService={Boolean(currentUserId && currentUserId === item.agentId)}
                prefersReducedMotion={prefersReducedMotion}
                onSelectService={onSelectService}
                onBookService={onBookService}
              />
            ))}
          </div>

          {/* Sleek Hairline Scroll Progress Track */}
          {hasOverflow && (
            <div
              aria-hidden="true"
              className="mt-5 h-[2px] w-full max-w-[180px] rounded-full bg-[#EAE2F4] dark:bg-white/[0.08] overflow-hidden"
            >
              <div
                className="h-full rounded-full bg-brand-interactive dark:bg-brand-accent transition-transform duration-150 ease-out"
                style={{
                  width: `${thumbWidthPct}%`,
                  transform: `translate3d(${(scrollProgress * thumbTravelPct * 100) / thumbWidthPct}%, 0, 0)`,
                }}
              />
            </div>
          )}
        </>
      )}
    </motion.section>
  );
};

export default ServiceDiscoveryRail;
