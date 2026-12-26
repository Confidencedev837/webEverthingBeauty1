import React, { useState, useEffect, useLayoutEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Star,
  User,
  Heart,
  Bookmark,
  Send,
  BadgeCheck,
  Clock,
  Calendar,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ServiceMorphRouteState,
  consumePendingReverseHero,
  computeRectFlipDelta,
} from './motion/iosMorph';
import { Service, UserRole } from '../types';
import {
  isVideoUrl,
  setServiceLike,
  setServiceFavorite,
  getLikedServiceIds,
  getFavoriteServiceIds,
  getServiceLikeCount,
  getServiceFavoriteCount,
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from './Snackbar';
import { prepareAuthRedirect } from '../services/navigationState';
import { notifyServiceLiked, notifyServiceSaved, recordServiceActivity } from '../services/emailService';
import { buildPublicShareUrl } from '../constants';
import InstagramMediaCarousel, {
  CarouselMediaSlide,
  InstagramCarouselDots,
} from './InstagramMediaCarousel';

/** Compact counter text for tight mobile action rows: 950 -> "950", 1200 -> "1.2k". */
const formatCompactCount = (value: number): string => {
  if (value < 1000) return String(value);
  const thousands = value / 1000;
  const text =
    thousands >= 10
      ? Math.round(thousands).toString()
      : thousands.toFixed(1).replace(/\.0$/, '');
  return `${text}k`;
};

/** Optional feature-detected haptic pulse for tactile taps on supported mobile devices. */
const triggerHaptic = (pattern: number | number[]) => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore vibration permission errors on restricted browsers
    }
  }
};

interface ServiceCardProps {
  service: Service;
  index: number;
  onBook?: (service: Service) => void;
  isHighlighted?: boolean;
  distanceLabel?: string;
  /** 'post' renders seamlessly on the page like an Instagram post (no outer card box); 'card' keeps a bordered surface */
  variant?: 'post' | 'card';
}

const ServiceCard: React.FC<ServiceCardProps> = ({
  service,
  index,
  onBook,
  isHighlighted = false,
  distanceLabel,
  variant = 'card',
}) => {
  const isPostVariant = variant === 'post';
  const { user, currentUser, role } = useAuth();
  const navigate = useNavigate();
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const mediaContainerRef = useRef<HTMLDivElement>(null);

  const [agentAvatarError, setAgentAvatarError] = useState(false);

  const [isLiked, setIsLiked] = useState(Boolean(service.isLiked));
  const [isFavorite, setIsFavorite] = useState(Boolean(service.isFavorite));
  const [likesCount, setLikesCount] = useState<number>(service.likesCount ?? 0);
  const [favoritesCount, setFavoritesCount] = useState<number>(service.favoritesCount ?? 0);
  const [isExpanded, setIsExpanded] = useState(false);

  // Build unified Instagram-style carousel slides (images + videos, deduplicated)
  const mediaSlides = useMemo<CarouselMediaSlide[]>(() => {
    const slides: CarouselMediaSlide[] = [];
    const seen = new Set<string>();

    const pushSlide = (url?: string, explicitType?: 'image' | 'video', thumbnail?: string) => {
      if (!url || !url.trim()) return;
      const cleanUrl = url.trim();
      if (seen.has(cleanUrl)) return;
      seen.add(cleanUrl);
      const resolvedType = explicitType === 'video' || isVideoUrl(cleanUrl) ? 'video' : 'image';
      slides.push({ type: resolvedType, url: cleanUrl, thumbnail });
    };

    pushSlide(service.image);
    if (service.gallery && service.gallery.length > 0) {
      service.gallery.forEach((item) => {
        pushSlide(item.url, item.type, item.thumbnail);
      });
    }

    return slides;
  }, [service.image, service.gallery]);

  const [currentSlideIdx, setCurrentSlideIdx] = useState(0);
  const hasMultipleSlides = mediaSlides.length > 1;

  useEffect(() => {
    setCurrentSlideIdx(0);
    setAgentAvatarError(false);
  }, [service.id]);

  useEffect(() => {
    const targetUserId = user?.id || 'guest_user';
    getServiceLikeCount(service.id).then(setLikesCount);
    getServiceFavoriteCount(service.id).then(setFavoritesCount);
    getLikedServiceIds(targetUserId).then((ids) => setIsLiked(ids.includes(service.id)));
    getFavoriteServiceIds(targetUserId).then((ids) => setIsFavorite(ids.includes(service.id)));

    const onLikesUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ serviceId: string; like: boolean }>;
      if (customEvent.detail?.serviceId === service.id) {
        setIsLiked(customEvent.detail.like);
        getServiceLikeCount(service.id).then(setLikesCount);
      }
    };

    const onFavsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ serviceId: string; favorite: boolean }>;
      if (customEvent.detail?.serviceId === service.id) {
        setIsFavorite(customEvent.detail.favorite);
        getServiceFavoriteCount(service.id).then(setFavoritesCount);
      }
    };

    window.addEventListener('eb:likes-updated', onLikesUpdated);
    window.addEventListener('eb:favorites-updated', onFavsUpdated);
    return () => {
      window.removeEventListener('eb:likes-updated', onLikesUpdated);
      window.removeEventListener('eb:favorites-updated', onFavsUpdated);
    };
  }, [service.id, user]);

  const handleBookClick = () => {
    if (!user) {
      showSnackbar('Please sign in or register to book this service.', 'info');
      navigate(prepareAuthRedirect(`/book/${service.id}`));
      return;
    }
    if (role === UserRole.AGENT) {
      showSnackbar(
        'Beauty Agent accounts cannot book appointments. Please sign in with a customer account.',
        'error'
      );
      return;
    }
    if (onBook) {
      onBook(service);
    } else {
      navigate(`/services/${service.id}?book=true`);
    }
  };

  const [likeBurstKey, setLikeBurstKey] = useState(0);
  const [saveBurstKey, setSaveBurstKey] = useState(0);
  const [shareBurstKey, setShareBurstKey] = useState(0);

  const handleToggleLike = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const targetUserId = user?.id || 'guest_user';
    const nextState = !isLiked;
    triggerHaptic(nextState ? [12, 24, 14] : 8);
    if (nextState) setLikeBurstKey((k) => k + 1);
    setIsLiked(nextState);
    setLikesCount((prev) => Math.max(0, prev + (nextState ? 1 : -1)));

    const res = await setServiceLike(targetUserId, service.id, nextState);
    if (!res.success) {
      setIsLiked(!nextState);
      setLikesCount((prev) => Math.max(0, prev + (nextState ? -1 : 1)));
      showSnackbar(res.error || 'Could not update like', 'error');
      return;
    }
    if (nextState) {
      void recordServiceActivity({
        serviceId: service.id,
        eventType: 'like',
        viewerUserId: user?.id,
        viewerAreaHint: currentUser?.address,
      });
      const previewImg =
        mediaSlides.find((s) => s.type === 'image')?.url ||
        (service.image && !isVideoUrl(service.image) ? service.image : undefined);
      void notifyServiceLiked({
        agentId: service.agentId,
        agentName: service.agentName || 'Beauty Agent',
        serviceId: service.id,
        serviceName: service.name,
        serviceImage: previewImg,
        likesCount: likesCount + 1,
        savesCount: favoritesCount,
        likerId: user?.id,
        likerLocation: currentUser?.address,
        serviceLocation: service.agentLocation,
      });
    }
  };

  const handleToggleFavorite = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const targetUserId = user?.id || 'guest_user';
    const nextState = !isFavorite;
    triggerHaptic(nextState ? 14 : 8);
    if (nextState) setSaveBurstKey((k) => k + 1);
    setIsFavorite(nextState);
    setFavoritesCount((prev) => Math.max(0, prev + (nextState ? 1 : -1)));

    const res = await setServiceFavorite(targetUserId, service.id, nextState);
    if (!res.success) {
      setIsFavorite(!nextState);
      setFavoritesCount((prev) => Math.max(0, prev + (nextState ? -1 : 1)));
      showSnackbar(res.error || 'Could not update favorites', 'error');
      return;
    }
    if (nextState) {
      void recordServiceActivity({
        serviceId: service.id,
        eventType: 'save',
        viewerUserId: user?.id,
        viewerAreaHint: currentUser?.address,
      });
      const previewImg =
        mediaSlides.find((s) => s.type === 'image')?.url ||
        (service.image && !isVideoUrl(service.image) ? service.image : undefined);
      void notifyServiceSaved({
        agentId: service.agentId,
        agentName: service.agentName || 'Beauty Agent',
        serviceId: service.id,
        serviceName: service.name,
        serviceImage: previewImg,
        savesCount: favoritesCount + 1,
        likesCount,
        saverId: user?.id,
        saverLocation: currentUser?.address,
        serviceLocation: service.agentLocation,
      });
    }
    showSnackbar(
      nextState
        ? `Saved "${service.name}" to Favorites!`
        : `Removed "${service.name}" from favorites.`,
      'success'
    );
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    triggerHaptic(10);
    setShareBurstKey((k) => k + 1);
    const shareUrl = buildPublicShareUrl(`/services/${service.slug || service.id}`);
    const pricePart = service.price ? ` (₦${Number(service.price).toLocaleString()})` : '';
    const shareData = {
      title: service.name,
      text: `Take a look at ${service.name} by ${service.agentName || 'a verified beauty agent'}${pricePart} on Everything Beauty`,
      url: shareUrl,
    };

    if (navigator.share) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: unknown) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      showSnackbar('Link copied! Ready to share.', 'info');
    } catch {
      showSnackbar('Could not copy link right now.', 'error');
    }
  };

  // Track viewport visibility so active carousel video only plays while on screen
  const cardRef = useRef<HTMLDivElement>(null);
  const [isInView, setIsInView] = useState(false);

  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          setIsInView(entry.isIntersecting);
        });
      },
      { threshold: 0.35 }
    );

    observer.observe(card);
    return () => observer.disconnect();
  }, []);

  const agentName = service?.agentName || 'Verified Beauty Agent';
  const subtitleParts = [service.category, service.agentLocation].filter(Boolean);
  const hasRating = (service?.rating ?? 0) > 0;

  // Locked-60fps pure-GPU reverse FLIP morph when returning from full-page ServiceDetail
  useLayoutEffect(() => {
    if (prefersReducedMotion) return;
    const fromRect = consumePendingReverseHero(service.id);
    const el = mediaContainerRef.current;
    if (!fromRect || !el) return;

    const toRect = el.getBoundingClientRect();
    const delta = computeRectFlipDelta(fromRect, {
      left: toRect.left,
      top: toRect.top,
      width: toRect.width,
      height: toRect.height,
    });
    if (!delta) return;

    el.animate(
      [
        {
          transform: `translate3d(${delta.dx}px, ${delta.dy}px, 0) scale(${delta.scaleX}, ${delta.scaleY})`,
        },
        {
          transform: 'translate3d(0px, 0px, 0) scale(1, 1)',
        },
      ],
      {
        duration: 320,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    );
  }, [service.id, prefersReducedMotion]);

  const buildMorphNavState = (): ServiceMorphRouteState => {
    const rect = mediaContainerRef.current?.getBoundingClientRect();
    return {
      morphService: service,
      morphSlideIdx: currentSlideIdx,
      sourceMediaRect: rect
        ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
        : null,
    };
  };

  const openMorphedDetail = () => {
    triggerHaptic(8);
    navigate(`/services/${service.slug || service.id}`, {
      state: buildMorphNavState(),
    });
  };

  const handleCardSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('a, button, input, select, textarea, [data-no-card-nav]')) {
      return;
    }
    openMorphedDetail();
  };

  return (
    <div
      id={`service-${service.id}`}
      ref={cardRef}
      onClick={handleCardSurfaceClick}
      className={
        isPostVariant
          ? `group relative w-full min-w-0 overflow-x-clip flex flex-col h-full cursor-pointer bg-transparent py-4 first:pt-1 transition-all duration-200 sm:rounded-3xl sm:overflow-hidden sm:border sm:py-0 sm:first:pt-0 sm:bg-white sm:dark:bg-[#141414] sm:shadow-[0_8px_28px_rgba(50,16,77,0.07)] sm:dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)] sm:hover:shadow-[0_16px_40px_rgba(108,53,166,0.16)] sm:hover:-translate-y-1 sm:transform-gpu ${
              isHighlighted
                ? 'ring-2 ring-amber-400/80 sm:ring-[3px] sm:border-amber-400 sm:shadow-[0_0_32px_rgba(251,191,36,0.38)]'
                : 'sm:border-[#EAE4F2] sm:dark:border-[#242424] sm:hover:border-brand-interactive/35 sm:dark:hover:border-brand-interactive/40'
            }`
          : `group relative w-full min-w-0 rounded-3xl overflow-hidden border transition-all duration-200 flex flex-col h-full transform-gpu active:scale-[0.985] cursor-pointer bg-white dark:bg-[#141414] shadow-[0_8px_28px_rgba(50,16,77,0.07)] dark:shadow-[0_10px_30px_rgba(0,0,0,0.5)] hover:shadow-[0_16px_40px_rgba(108,53,166,0.16)] hover:-translate-y-1 ${isHighlighted
              ? 'ring-[3px] ring-amber-400 border-amber-400 shadow-[0_0_32px_rgba(251,191,36,0.38)]'
              : 'border-[#EAE4F2] dark:border-[#242424] hover:border-brand-interactive/35 dark:hover:border-brand-interactive/40'
            }`
      }
    >
          {/* 1. INSTAGRAM POST HEADER: Specialist Avatar Ring + Name + Category/Location + Rating */}
          <div className={`flex items-center justify-between gap-2.5 min-w-0 ${isPostVariant ? 'px-3.5 pb-2.5 pt-0.5 sm:px-3.5 sm:py-3' : 'px-3.5 py-3'}`}>
            <Link
              to={`/${service?.agentSlug || service?.agentId || ''}`}
              className="flex items-center gap-2.5 min-w-0 group/agent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-xl"
              title={agentName}
            >
              <div className="w-10 h-10 shrink-0 rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] transition-transform duration-200 group-hover/agent:scale-105">
                <div className="w-full h-full rounded-full bg-white dark:bg-[#141414] p-[1.5px]">
                  {service?.agentImage && !agentAvatarError ? (
                    <img
                      src={service.agentImage}
                      alt={agentName}
                      onError={() => setAgentAvatarError(true)}
                      className="w-full h-full rounded-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full rounded-full bg-brand-surface dark:bg-[#252525] text-brand-interactive flex items-center justify-center">
                      <User className="w-4 h-4" />
                    </div>
                  )}
                </div>
              </div>

              <div className="min-w-0">
                <div className="flex items-center gap-1 min-w-0">
                  <p className="text-[14px] font-bold leading-tight text-[#1A1A1A] dark:text-white truncate group-hover/agent:text-brand-interactive transition-colors">
                    {agentName}
                  </p>
                  <BadgeCheck
                    className="w-4 h-4 shrink-0"
                    fill="#1D9BF0"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    aria-label="Verified beauty agent"
                  />
                </div>
                {subtitleParts.length > 0 && (
                  <p className="text-xs font-medium leading-tight mt-0.5 text-[#6C757D] dark:text-[#A0A0A0] truncate">
                    {subtitleParts.join(' \u00b7 ')}
                  </p>
                )}
                {distanceLabel && (
                  <p className="text-[11px] font-semibold leading-tight mt-0.5 text-brand-interactive dark:text-brand-accent truncate">
                    {distanceLabel}
                  </p>
                )}
              </div>
            </Link>

            <div
              className={`shrink-0 inline-flex items-center gap-1 text-xs font-bold ${hasRating
                ? 'text-[#1A1A1A] dark:text-white'
                : 'text-amber-600 dark:text-amber-400'
                }`}
              aria-label={hasRating ? `Rated ${service.rating} out of 5` : 'New service'}
            >
              <Star
                className={`w-3.5 h-3.5 ${hasRating
                  ? 'text-amber-400 fill-amber-400'
                  : 'text-amber-500 fill-amber-400 dark:text-amber-400'
                  }`}
              />
              <span className="tabular-nums">{hasRating ? service.rating : 'New'}</span>
              {(service?.reviewCount ?? 0) > 0 && (
                <span className="text-[11px] font-medium text-[#6C757D] dark:text-[#A0A0A0] tabular-nums">
                  ({service.reviewCount})
                </span>
              )}
            </div>
          </div>

          {/* 2. EDGE-TO-EDGE CONTINUOUS FILMSTRIP MEDIA (Exact Instagram 3:4 Portrait) */}
          <div
            ref={mediaContainerRef}
            className="relative w-full overflow-hidden transform-gpu will-change-transform"
          >
            <InstagramMediaCarousel
              slides={mediaSlides}
              activeIndex={currentSlideIdx}
              onIndexChange={setCurrentSlideIdx}
              aspectClass="aspect-[3/4]"
              frameClassName="rounded-none"
              showCounterBadge={false}
              isInView={isInView}
              videoControls="none"
              ariaLabel={`View ${service.name}`}
              onTapMedia={openMorphedDetail}
              overlay={
                <>
                  {isHighlighted && (
                    <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md bg-amber-400 text-[#191521] text-xs font-bold shadow-md pointer-events-none">
                      New
                    </div>
                  )}

                  {/* Subtle bottom-right scrim so stacked white action icons and counts stay legible over bright media */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/55 via-black/15 to-transparent z-10"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-20 bg-gradient-to-l from-black/35 via-black/10 to-transparent z-10"
                  />

                  {/* 3. RIGHT VERTICAL ACTION RAIL OVER SERVICE MEDIA */}
                  <div
                    className="absolute right-2.5 bottom-3 z-20 flex flex-col items-center gap-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {/* Like button + live count */}
                    <motion.button
                      type="button"
                      onClick={handleToggleLike}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.8 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                      title={isLiked ? 'Unlike service' : 'Like service'}
                      aria-label={`${isLiked ? 'Unlike service' : 'Like service'}, ${likesCount} ${likesCount === 1 ? 'like' : 'likes'
                        }`}
                      aria-pressed={isLiked}
                      className="group/action relative flex flex-col items-center justify-center gap-1 min-w-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                    >
                      <span className="relative w-11 h-11 rounded-full bg-black/38 backdrop-blur-md border border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32)] flex items-center justify-center transition-colors group-hover/action:bg-black/55">
                        {!prefersReducedMotion && likeBurstKey > 0 && isLiked && (
                          <motion.span
                            key={`like-ring-${likeBurstKey}`}
                            initial={{ scale: 0.65, opacity: 0.9 }}
                            animate={{ scale: 1.75, opacity: 0 }}
                            transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full border-2 border-rose-400"
                          />
                        )}
                        <motion.span
                          key={isLiked ? `liked-${likeBurstKey}` : 'unliked'}
                          initial={false}
                          animate={
                            prefersReducedMotion || !isLiked
                              ? { scale: 1, rotate: 0 }
                              : { scale: [1, 1.42, 0.9, 1.08, 1], rotate: [0, -10, 8, 0] }
                          }
                          transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
                          className="inline-flex items-center justify-center"
                        >
                          <Heart
                            className={`w-[21px] h-[21px] transition-colors ${isLiked
                              ? 'fill-rose-500 text-rose-500 drop-shadow-[0_2px_8px_rgba(244,63,94,0.65)]'
                              : 'text-white'
                              }`}
                          />
                        </motion.span>
                      </span>
                      <span className="relative h-4 overflow-hidden flex items-center justify-center">
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span
                            key={likesCount}
                            initial={prefersReducedMotion ? false : { y: 8, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={prefersReducedMotion ? undefined : { y: -8, opacity: 0 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                            className="text-[11.5px] font-bold tabular-nums leading-none text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
                          >
                            {formatCompactCount(likesCount)}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                    </motion.button>

                    {/* Save / Bookmark button + live count */}
                    <motion.button
                      type="button"
                      onClick={handleToggleFavorite}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.8 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                      title={isFavorite ? 'Remove from Favorites' : 'Save to Favorites'}
                      aria-label={`${isFavorite ? 'Remove from Favorites' : 'Save to Favorites'}, ${favoritesCount} ${favoritesCount === 1 ? 'save' : 'saves'
                        }`}
                      aria-pressed={isFavorite}
                      className="group/action relative flex flex-col items-center justify-center gap-1 min-w-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                    >
                      <span className="relative w-11 h-11 rounded-full bg-black/38 backdrop-blur-md border border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32)] flex items-center justify-center transition-colors group-hover/action:bg-black/55">
                        {!prefersReducedMotion && saveBurstKey > 0 && isFavorite && (
                          <motion.span
                            key={`save-ring-${saveBurstKey}`}
                            initial={{ scale: 0.65, opacity: 0.9 }}
                            animate={{ scale: 1.7, opacity: 0 }}
                            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full border-2 border-amber-400"
                          />
                        )}
                        <motion.span
                          key={isFavorite ? `saved-${saveBurstKey}` : 'unsaved'}
                          initial={false}
                          animate={
                            prefersReducedMotion || !isFavorite
                              ? { scale: 1, y: 0 }
                              : { scale: [1, 1.32, 0.94, 1], y: [0, -2, 0] }
                          }
                          transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
                          className="inline-flex items-center justify-center"
                        >
                          <Bookmark
                            className={`w-[20px] h-[20px] transition-colors ${isFavorite
                              ? 'fill-amber-400 text-amber-400 drop-shadow-[0_2px_8px_rgba(251,191,36,0.55)]'
                              : 'text-white'
                              }`}
                          />
                        </motion.span>
                      </span>
                      <span className="relative h-4 overflow-hidden flex items-center justify-center">
                        <AnimatePresence mode="popLayout" initial={false}>
                          <motion.span
                            key={favoritesCount}
                            initial={prefersReducedMotion ? false : { y: 8, opacity: 0 }}
                            animate={{ y: 0, opacity: 1 }}
                            exit={prefersReducedMotion ? undefined : { y: -8, opacity: 0 }}
                            transition={{ duration: 0.2, ease: 'easeOut' }}
                            className="text-[11.5px] font-bold tabular-nums leading-none text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
                          >
                            {formatCompactCount(favoritesCount)}
                          </motion.span>
                        </AnimatePresence>
                      </span>
                    </motion.button>

                    {/* Share button */}
                    <motion.button
                      type="button"
                      onClick={handleShare}
                      whileTap={prefersReducedMotion ? undefined : { scale: 0.8 }}
                      transition={{ type: 'spring', stiffness: 520, damping: 20 }}
                      title="Share service"
                      aria-label={`Share ${service.name}`}
                      className="group/action relative flex flex-col items-center justify-center gap-1 min-w-[44px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white rounded-full"
                    >
                      <span className="relative w-11 h-11 rounded-full bg-black/38 backdrop-blur-md border border-white/20 shadow-[0_6px_18px_rgba(0,0,0,0.32)] flex items-center justify-center transition-colors group-hover/action:bg-black/55">
                        <motion.span
                          key={`share-${shareBurstKey}`}
                          initial={false}
                          animate={
                            prefersReducedMotion || shareBurstKey === 0
                              ? { x: 0, y: 0, scale: 1 }
                              : { x: [0, 3, 0], y: [0, -3, 0], scale: [1, 1.18, 1] }
                          }
                          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
                          className="inline-flex items-center justify-center"
                        >
                          <Send className="w-[19px] h-[19px] text-white" />
                        </motion.span>
                      </span>
                      <span className="text-[11px] font-semibold leading-none text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
                        Share
                      </span>
                    </motion.button>
                  </div>
                </>
              }
            />
          </div>

          {/* Clean Instagram-Style Pagination Dots BELOW the media (no pill wrapper) */}
          {hasMultipleSlides && (
            <InstagramCarouselDots
              total={mediaSlides.length}
              activeIndex={currentSlideIdx}
              onSelect={setCurrentSlideIdx}
              className="pt-2.5 pb-0.5"
            />
          )}

          {/* 4. CAPTION + CONVERSION BOOKING ROW */}
          <div className={`flex flex-col flex-grow min-w-0 ${isPostVariant ? 'px-3.5 pb-1 sm:px-4 sm:pb-3.5' : 'px-4 pb-3.5'} ${hasMultipleSlides ? 'pt-1.5' : 'pt-3'} gap-3`}>
            <div className="space-y-1 min-w-0">
              <Link
                to={`/services/${service.slug || service.id}`}
                state={buildMorphNavState()}
                className="block min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-lg"
              >
                <h3 className="text-[18px] sm:text-[19.5px] font-serif font-bold leading-snug tracking-tight text-[#1A1A1A] dark:text-white line-clamp-1 break-words [overflow-wrap:anywhere] group-hover:text-brand-interactive transition-colors">
                  {service.name}
                </h3>
              </Link>

              {service.description && (
                <p className="text-[13.5px] sm:text-sm text-[#4A4A5A] dark:text-[#B0B0B0] leading-relaxed break-words [overflow-wrap:anywhere]">
                  {isExpanded || service.description.length <= 82 ? (
                    <span>{service.description}</span>
                  ) : (
                    <span>
                      {service.description.slice(0, 82).trimEnd()}...{' '}
                      <button
                        type="button"
                        aria-expanded={false}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setIsExpanded(true);
                        }}
                        className="font-semibold text-[#6C757D] dark:text-[#9A9AA6] hover:text-brand-interactive cursor-pointer inline focus:outline-none"
                      >
                        more
                      </button>
                    </span>
                  )}
                  {isExpanded && service.description.length > 82 && (
                    <button
                      type="button"
                      aria-expanded={true}
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setIsExpanded(false);
                      }}
                      className="ml-1.5 text-xs font-semibold text-[#6C757D] dark:text-[#9A9AA6] hover:text-brand-interactive cursor-pointer inline focus:outline-none"
                    >
                      less
                    </button>
                  )}
                </p>
              )}
            </div>

            {/* Price & Duration paired closely with Google-rounded Book Now button (right-grouped on phones, full dock inside PC cards) */}
            <div
              className={
                isPostVariant
                  ? 'mt-auto pt-1 flex items-center justify-end gap-4 sm:justify-between sm:gap-3 sm:p-2.5 sm:pl-3.5 sm:rounded-2xl sm:bg-brand-surface/75 sm:dark:bg-white/[0.04] sm:border sm:border-brand-interactive/12 sm:dark:border-white/[0.07]'
                  : 'mt-auto p-2.5 pl-3.5 rounded-2xl bg-brand-surface/75 dark:bg-white/[0.04] border border-brand-interactive/12 dark:border-white/[0.07] flex items-center justify-between gap-2.5'
              }
            >
              <div className={isPostVariant ? 'min-w-0 text-right sm:text-left' : 'min-w-0'}>
                <div className="text-[19px] sm:text-[20px] font-black tracking-tight text-brand-primary dark:text-white leading-none tabular-nums truncate">
                  ₦{(service?.price ?? 0).toLocaleString()}
                </div>
                <div
                  className={`flex items-center gap-1 text-[11.5px] font-semibold text-[#6C757D] dark:text-[#A0A0A0] mt-1 ${
                    isPostVariant ? 'justify-end sm:justify-start' : ''
                  }`}
                >
                  <Clock className="w-3 h-3 text-brand-interactive shrink-0" />
                  <span className="truncate">{service.durationMins || 45} mins</span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleBookClick();
                }}
                className="shrink-0 min-h-[44px] px-5 sm:px-6 py-2.5 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-full font-bold text-[13.5px] sm:text-sm inline-flex items-center justify-center gap-2 whitespace-nowrap shadow-sm shadow-brand-interactive/25 transition-all active:scale-95 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Book Now</span>
              </button>
            </div>
          </div>
    </div>
  );
};

export default ServiceCard;
