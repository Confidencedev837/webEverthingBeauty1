import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from 'react';
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence, useScroll, useAnimationControls, useMotionValueEvent, useReducedMotion } from 'framer-motion';
import { Star, Clock, MapPin, Heart, Bookmark, Share2, Check, ArrowRight, Calendar, Play, Pause, Volume2, VolumeX, Maximize, ChevronLeft, MessageSquare, Send, AlertCircle, RefreshCw, User, X } from 'lucide-react';
import { Service, Review, ServiceGalleryItem, UserRole } from '../types';
import {
  getServiceById,
  getServicesByAgentId,
  getServicesByIds,
  getReviewsForService,
  createReview,
  isVideoUrl,
  getCached,
  getLikedServiceIds,
  setServiceLike,
  getFavoriteServiceIds,
  setServiceFavorite,
  getServiceLikeCount,
  incrementServiceView
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import { buildPublicShareUrl } from '../constants';
import { notifyServiceLiked, notifyServiceMilestone, recordServiceActivity } from '../services/emailService';
import BookingModal from '../components/BookingModal';
import BookingChatDrawer from '../components/BookingChatDrawer';
import ServiceDiscoveryRail from '../components/ServiceDiscoveryRail';
import InstagramMediaCarousel, {
  CarouselMediaSlide,
  InstagramCarouselDots,
} from '../components/InstagramMediaCarousel';
import ServiceCaptionText from '../components/ServiceCaptionText';
import { formatInstagramPostTime, formatExactPostTooltip } from '../services/dateFormatter';
import {
  setLastServiceId,
  clearLastServiceId,
  markPendingScrollRestore,
  prepareAuthRedirect,
  getBookingDraft,
  recordRecentlyViewedService,
  getRecentlyViewedServiceIds,
} from '../services/navigationState';
import {
  ServiceMorphRouteState,
  RectSnapshot,
  computeRectFlipDelta,
  setPendingReverseHero,
} from '../components/motion/iosMorph';

const ServiceDetail: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const routeState = location.state as ServiceMorphRouteState | null;
  const initialMorphService = routeState?.morphService ?? (id ? getCached<Service>(`service:${id}`) ?? null : null);

  const { user, currentUser, role, loading: authLoading } = useAuth();
  const { showSnackbar } = useSnackbar();
  const [service, setService] = useState<Service | null>(initialMorphService);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(!initialMorphService);
  const [error, setError] = useState<string | null>(null);
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [isInquiryChatOpen, setIsInquiryChatOpen] = useState(false);
  const [isLiked, setIsLiked] = useState(Boolean(initialMorphService?.isLiked));
  const [isFavorite, setIsFavorite] = useState(Boolean(initialMorphService?.isFavorite));
  const [likesCount, setLikesCount] = useState(initialMorphService?.likesCount ?? 0);
  const [currentMediaIndex, setCurrentMediaIndex] = useState(routeState?.morphSlideIdx ?? 0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoError, setVideoError] = useState(false);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const heroMediaRef = useRef<HTMLDivElement>(null);
  const lastFlippedKeyRef = useRef<string | null>(null);
  const prevRouteIdRef = useRef<string | undefined>(id);
  const discoveryRequestIdRef = useRef(0);

  const [moreByAgentServices, setMoreByAgentServices] = useState<Service[]>([]);
  const [loadingMoreByAgent, setLoadingMoreByAgent] = useState(false);
  const [recentlyViewedServices, setRecentlyViewedServices] = useState<Service[]>([]);
  const [loadingRecentlyViewed, setLoadingRecentlyViewed] = useState(false);

  // Sync immediate morph preview & reset local media UI when switching services in-place
  useLayoutEffect(() => {
    if (prevRouteIdRef.current === id) return;
    prevRouteIdRef.current = id;

    const nextPreview =
      routeState?.morphService ?? (id ? getCached<Service>(`service:${id}`) ?? null : null);
    if (nextPreview) {
      setService(nextPreview);
      setLoading(false);
    }
    setMoreByAgentServices([]);
    setLoadingMoreByAgent(true);
    setCurrentMediaIndex(routeState?.morphSlideIdx ?? 0);
    setIsPlaying(false);
    setVideoError(false);
    setIsLightboxOpen(false);
    setIsDescExpanded(false);
    setShowReviewForm(false);
    setReviewError(null);
    if (!routeState?.sourceMediaRect) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    }
  }, [id, routeState?.morphService, routeState?.morphSlideIdx, routeState?.sourceMediaRect, prefersReducedMotion]);

  // Pure GPU-composited 60fps FLIP morph from tapped ServiceCard / Rail tile media -> full-page hero media
  useLayoutEffect(() => {
    if (prefersReducedMotion) return;
    const fromRect = routeState?.sourceMediaRect;
    const el = heroMediaRef.current;
    if (!fromRect || !el) return;

    const flipKey = `${service?.id || id || ''}:${Math.round(fromRect.left)}:${Math.round(fromRect.top)}:${Math.round(fromRect.width)}`;
    if (lastFlippedKeyRef.current === flipKey) return;
    lastFlippedKeyRef.current = flipKey;

    window.scrollTo(0, 0);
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
        duration: 340,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      }
    );
  }, [routeState?.sourceMediaRect, prefersReducedMotion, service?.id, id]);

  const handleBackToServices = useCallback(() => {
    clearLastServiceId();
    markPendingScrollRestore('/services');
    const rect = heroMediaRef.current?.getBoundingClientRect();
    if (service?.id && rect && rect.width > 0 && rect.height > 0) {
      setPendingReverseHero(service.id, {
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
      });
    }
  }, [service?.id]);
  const [hasNudged, setHasNudged] = useState(false);
  const touchStartX = useRef<number | null>(null);
  const touchEndX = useRef<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoCurrentTime, setVideoCurrentTime] = useState('0:00');
  const [videoDuration, setVideoDuration] = useState('0:00');
  const [isMuted, setIsMuted] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [controlsActivity, setControlsActivity] = useState(0);

  const [showReviewForm, setShowReviewForm] = useState(false);
  const [newRating, setNewRating] = useState(5);
  const [newComment, setNewComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [isDescExpanded, setIsDescExpanded] = useState(false);

  useEffect(() => {
    if (service?.name) {
      document.title = `${service.name} — Everything Beauty`;
    }
  }, [service?.name]);

  const shimmerControls = useAnimationControls();
  const lastScrollY = useRef(0);
  const isShimmerRunning = useRef(false);

  const triggerShimmer = useCallback(() => {
    if (isShimmerRunning.current) return;
    isShimmerRunning.current = true;
    shimmerControls.set({ x: '-100%', opacity: 1 });
    shimmerControls.start({
      x: '100%',
      opacity: [0.2, 1, 1, 0.2],
      transition: { duration: 0.85, ease: [0.25, 0.46, 0.45, 0.94] }
    }).then(() => {
      setTimeout(() => {
        isShimmerRunning.current = false;
      }, 300);
    });
  }, [shimmerControls]);

  const { scrollY } = useScroll();

  useMotionValueEvent(scrollY, "change", (currentY) => {
    const delta = Math.abs(currentY - lastScrollY.current);
    if (delta > 16 && !isShimmerRunning.current) {
      lastScrollY.current = currentY;
      triggerShimmer();
    }
  });

  const loadData = async () => {
    if (!id) return;
    const cached = getCached<Service>(`service:${id}`);
    if (!cached && (!service || (service.id !== id && service.slug !== id))) {
      setLoading(true);
    }
    setError(null);
    const serviceRes = await getServiceById(id);

    if (serviceRes.error || !serviceRes.data) {
      setError(serviceRes.error || 'Service not found');
      clearLastServiceId();
      setLoading(false);
      return;
    }

    const realService = serviceRes.data;
    const realId = realService.id;
    setService(realService);
    setLastServiceId(realService.slug || realId);

    // Upgrade legacy UUID URL silently to clean slug URL while preserving morph background state
    if (realService.slug && id !== realService.slug) {
      navigate(`/services/${realService.slug}${location.search}${location.hash}`, {
        replace: true,
        state: location.state,
      });
    }

    const reviewsRes = await getReviewsForService(realId);

    // Track a real view once per session (ignoring the owning beauty agent viewing their own listing)
    if (!user || user.id !== realService.agentId) {
      void recordServiceActivity({
        serviceId: realId,
        eventType: 'view',
        viewerUserId: user?.id,
        viewerAreaHint: currentUser?.address,
      });
      void incrementServiceView(realId).then((newCount) => {
        if (newCount && newCount > 0) {
          void notifyServiceMilestone({
            agentId: realService.agentId,
            agentName: realService.agentName || 'Beauty Agent',
            serviceId: realId,
            serviceName: realService.name,
            serviceImage: realService.image,
            metric: 'views',
            count: newCount,
            viewerLocation: currentUser?.address,
            serviceLocation: realService.agentLocation,
          });
        }
      });
    }

    if (reviewsRes.data) {
      setReviews(reviewsRes.data);
    }

    // Load like count, liked status, and favorite status using real UUID
    getServiceLikeCount(realId).then(setLikesCount);
    const effectiveUserId = user?.id || 'guest_user';
    getLikedServiceIds(effectiveUserId).then((ids) => setIsLiked(ids.includes(realId)));
    getFavoriteServiceIds(effectiveUserId).then((ids) => setIsFavorite(ids.includes(realId)));

    setLoading(false);

    // Record view in recently-viewed history & fetch both discovery rails in parallel
    const reqId = ++discoveryRequestIdRef.current;
    const priorRecentIds = getRecentlyViewedServiceIds(realId, 10);
    recordRecentlyViewedService(realId);

    if (realService.agentId) {
      setLoadingMoreByAgent(true);
      void getServicesByAgentId(realService.agentId)
        .then((res) => {
          if (discoveryRequestIdRef.current !== reqId) return;
          const others = (res.data || []).filter((item) => item.id !== realId);
          setMoreByAgentServices(others);
        })
        .finally(() => {
          if (discoveryRequestIdRef.current === reqId) {
            setLoadingMoreByAgent(false);
          }
        });
    } else {
      setMoreByAgentServices([]);
      setLoadingMoreByAgent(false);
    }

    if (priorRecentIds.length > 0) {
      setLoadingRecentlyViewed(true);
      void getServicesByIds(priorRecentIds)
        .then((res) => {
          if (discoveryRequestIdRef.current !== reqId) return;
          const recent = (res.data || []).filter((item) => item.id !== realId);
          setRecentlyViewedServices(recent);
        })
        .finally(() => {
          if (discoveryRequestIdRef.current === reqId) {
            setLoadingRecentlyViewed(false);
          }
        });
    } else {
      setRecentlyViewedServices([]);
      setLoadingRecentlyViewed(false);
    }
  };

  useEffect(() => {
    loadData();

    // SWR: Listen for fresh background updates
    if (!id) return;
    const onCacheUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; data: any }>;
      if (customEvent.detail?.key === `service:${id}` && customEvent.detail.data) {
        setService(customEvent.detail.data);
      }
    };

    const onLikesUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ serviceId: string; like: boolean }>;
      if (customEvent.detail?.serviceId === id) {
        setIsLiked(customEvent.detail.like);
        getServiceLikeCount(id).then(setLikesCount);
      }
    };

    const onFavsUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ serviceId: string; favorite: boolean }>;
      if (customEvent.detail?.serviceId === id) {
        setIsFavorite(customEvent.detail.favorite);
      }
    };

    window.addEventListener('eb:cache-updated', onCacheUpdated);
    window.addEventListener('eb:likes-updated', onLikesUpdated);
    window.addEventListener('eb:favorites-updated', onFavsUpdated);
    return () => {
      window.removeEventListener('eb:cache-updated', onCacheUpdated);
      window.removeEventListener('eb:likes-updated', onLikesUpdated);
      window.removeEventListener('eb:favorites-updated', onFavsUpdated);
    };
  }, [id, user]);

  const handleToggleLike = async () => {
    if (!service) return;
    const targetUserId = user?.id || 'guest_user';
    const nextState = !isLiked;
    setIsLiked(nextState);
    setLikesCount((prev) => Math.max(0, prev + (nextState ? 1 : -1)));

    const res = await setServiceLike(targetUserId, service.id, nextState);
    if (!res.success) {
      setIsLiked(!nextState);
      setLikesCount((prev) => Math.max(0, prev + (nextState ? -1 : 1)));
      showSnackbar(res.error || 'Could not update like status', 'error');
      return;
    }
    if (nextState) {
      void recordServiceActivity({
        serviceId: service.id,
        eventType: 'like',
        viewerUserId: user?.id,
        viewerAreaHint: currentUser?.address,
      });
      void notifyServiceLiked({
        agentId: service.agentId,
        agentName: service.agentName || 'Beauty Agent',
        serviceId: service.id,
        serviceName: service.name,
        likerId: user?.id,
        likerLocation: currentUser?.address,
        serviceLocation: service.agentLocation,
      });
    }
  };

  const handleToggleFavorite = async () => {
    if (!service) return;
    const targetUserId = user?.id || 'guest_user';
    const nextState = !isFavorite;
    setIsFavorite(nextState);

    const res = await setServiceFavorite(targetUserId, service.id, nextState);
    if (!res.success) {
      setIsFavorite(!nextState);
      showSnackbar(res.error || 'Could not update favorite status', 'error');
      return;
    }
    if (nextState) {
      void recordServiceActivity({
        serviceId: service.id,
        eventType: 'save',
        viewerUserId: user?.id,
        viewerAreaHint: currentUser?.address,
      });
    }
    showSnackbar(
      nextState
        ? 'Saved to Favorites! Access it anytime in your dashboard.'
        : 'Removed from your favorites.',
      'success'
    );
  };

  const handleShare = async () => {
    if (!service) return;
    const shareUrl = buildPublicShareUrl(`/services/${service.slug || service.id}`);
    const shareData = {
      title: service.name,
      text: `Check out ${service.name} on Everything Beauty`,
      url: shareUrl,
    };
    if (navigator.share) {
      try {
        await navigator.share(shareData);
      } catch (err: any) {
        if (err.name !== 'AbortError') {
          navigator.clipboard.writeText(shareUrl);
          showSnackbar('Link copied! Ready to share.', 'info');
        }
      }
    } else {
      navigator.clipboard.writeText(shareUrl);
      showSnackbar('Link copied! Ready to share.', 'info');
    }
  };

  const formatTime = (seconds: number) => {
    if (isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const showVideoControls = () => {
    setControlsVisible(true);
    setControlsActivity((count) => count + 1);
  };

  // Controls are always visible while paused; during playback they fade out after a short idle time
  const areControlsShown = !isPlaying || controlsVisible;

  useEffect(() => {
    if (!isPlaying || !controlsVisible) return;
    const hideTimer = window.setTimeout(() => setControlsVisible(false), 2500);
    return () => window.clearTimeout(hideTimer);
  }, [isPlaying, controlsVisible, controlsActivity]);

  useEffect(() => {
    if (!isPlaying) setControlsVisible(true);
  }, [isPlaying]);

  const handleVideoTap = () => {
    if (!isPlaying) return;
    if (controlsVisible) {
      setControlsVisible(false);
    } else {
      showVideoControls();
    }
  };

  const togglePlay = () => {
    if (!videoRef.current) return;
    if (isPlaying) {
      videoRef.current.pause();
      setIsPlaying(false);
    } else {
      videoRef.current.play().then(() => setIsPlaying(true)).catch(() => { });
    }
  };

  const handleTimeUpdate = () => {
    if (!videoRef.current) return;
    const cur = videoRef.current.currentTime;
    const dur = videoRef.current.duration;
    setVideoCurrentTime(formatTime(cur));
    if (dur && !isNaN(dur)) {
      setVideoDuration(formatTime(dur));
      setVideoProgress((cur / dur) * 100);
    }
  };

  const handleSeek = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!videoRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    videoRef.current.currentTime = pos * (videoRef.current.duration || 0);
  };

  const toggleMute = () => {
    if (!videoRef.current) return;
    videoRef.current.muted = !videoRef.current.muted;
    setIsMuted(videoRef.current.muted);
  };

  const toggleFullscreen = () => {
    if (!videoRef.current) return;
    if (videoRef.current.requestFullscreen) {
      videoRef.current.requestFullscreen();
    }
  };

  const handleNextSlide = () => {
    if (!service) return;
    const mediaList = service.gallery && service.gallery.length > 0
      ? service.gallery
      : (service.image ? [{ type: isVideoUrl(service.image) ? 'video' : 'image', url: service.image }] : []);
    if (mediaList.length <= 1) return;
    setCurrentMediaIndex(prev => (prev === mediaList.length - 1 ? 0 : prev + 1));
  };

  const handlePrevSlide = () => {
    if (!service) return;
    const mediaList = service.gallery && service.gallery.length > 0
      ? service.gallery
      : (service.image ? [{ type: isVideoUrl(service.image) ? 'video' : 'image', url: service.image }] : []);
    if (mediaList.length <= 1) return;
    setCurrentMediaIndex(prev => (prev === 0 ? mediaList.length - 1 : prev - 1));
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0].clientX;
    touchEndX.current = null;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    touchEndX.current = e.touches[0].clientX;
  };

  const handleTouchEnd = () => {
    if (touchStartX.current === null || touchEndX.current === null) return;
    const diff = touchStartX.current - touchEndX.current;
    if (diff > 45) {
      handleNextSlide();
    } else if (diff < -45) {
      handlePrevSlide();
    }
    touchStartX.current = null;
    touchEndX.current = null;
  };

  useEffect(() => {
    if (!loading && !authLoading && service) {
      const searchParams = new URLSearchParams(location.search);
      if (searchParams.get('book') === 'true') {
        if (!user) {
          showSnackbar('Please sign in or register to book this service.', 'info');
          navigate(prepareAuthRedirect(`/book/${service.id}`), { replace: true });
          return;
        }
        if (role === UserRole.AGENT) {
          showSnackbar('Beauty Agent accounts cannot book appointments. Please sign in with a customer account.', 'error');
          navigate(`/services/${service.id}`, { replace: true });
          return;
        }
        navigate(`/book/${service.id}`);
      }
    }
  }, [loading, authLoading, user, service, location.search, navigate, role, showSnackbar]);

  const handleBookClick = () => {
    if (!service) return;
    if (!user) {
      showSnackbar('Please sign in or register to book this service.', 'info');
      navigate(prepareAuthRedirect(`/book/${service.id}`));
      return;
    }
    if (role === UserRole.AGENT) {
      showSnackbar('Beauty Agent accounts cannot book appointments. Please sign in with a customer account.', 'error');
      return;
    }
    navigate(`/book/${service.id}`);
  };

  const handleSelectDiscoveryService = useCallback(
    (targetService: Service, sourceMediaRect: RectSnapshot | null) => {
      const morphState: ServiceMorphRouteState = {
        morphService: targetService,
        sourceMediaRect,
        morphSlideIdx: 0,
      };
      navigate(`/services/${targetService.slug || targetService.id}`, {
        state: morphState,
      });
    },
    [navigate]
  );

  const handleBookDiscoveryService = useCallback(
    (targetService: Service) => {
      if (!user) {
        showSnackbar('Please sign in or register to book this service.', 'info');
        navigate(prepareAuthRedirect(`/book/${targetService.id}`));
        return;
      }
      if (role === UserRole.AGENT) {
        showSnackbar('Beauty Agent accounts cannot book appointments. Please sign in with a customer account.', 'error');
        return;
      }
      navigate(`/book/${targetService.id}`);
    },
    [user, role, navigate, showSnackbar]
  );

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!service || !newComment.trim()) return;
    if (!user) {
      setReviewError('Please log in to submit a verified review.');
      return;
    }
    setSubmittingReview(true);
    setReviewError(null);

    const success = await createReview({
      customerId: user.id,
      serviceId: service.id,
      rating: newRating,
      comment: newComment
    });

    if (success) {
      setReviews(prev => [
        {
          id: 'new-' + Date.now(),
          userName: currentUser?.name || 'You',
          userAvatar: currentUser?.avatar || '',
          date: new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          rating: newRating,
          text: newComment,
          serviceName: service.name,
          serviceId: service.id,
          customerId: user.id
        },
        ...prev
      ]);
      setNewComment('');
      setShowReviewForm(false);
    } else {
      setReviewError('Failed to post review. Please try again.');
    }
    setSubmittingReview(false);
  };

  if (loading) {
    return (
      <div className="pt-24 pb-24 bg-brand-background dark:bg-[#0D0D0D] min-h-screen">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="h-6 bg-gray-200 dark:bg-white/5 rounded w-48 mb-8 animate-pulse" />
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
            <div className="lg:col-span-2 space-y-6">
              <div className="h-96 bg-gray-200 dark:bg-white/5 rounded-[2rem] animate-pulse" />
              <div className="h-8 bg-gray-200 dark:bg-white/5 rounded w-3/4 animate-pulse" />
              <div className="h-4 bg-gray-200 dark:bg-white/5 rounded w-1/2 animate-pulse" />
            </div>
            <div className="lg:col-span-1">
              <div className="h-80 bg-gray-200 dark:bg-white/5 rounded-[2.5rem] animate-pulse" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (error || !service) {
    return (
      <div className="min-h-screen pt-32 text-center bg-brand-background dark:bg-[#0D0D0D] px-4">
        <div className="max-w-md mx-auto p-8 bg-brand-background dark:bg-[#1A1A1A] rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-xl">
          <AlertCircle className="w-12 h-12 text-brand-interactive mx-auto mb-4" />
          <h2 className="text-2xl font-serif font-bold mb-2">Service not found</h2>
          <p className="text-sm text-[#6C757D] mb-6">We could not find this service. It may have been removed or updated.</p>
          <div className="flex justify-center gap-4">
            <button
              onClick={loadData}
              className="px-6 py-2.5 bg-brand-interactive text-white rounded-xl text-xs font-bold"
            >
              Retry
            </button>
            <Link
              to="/services?all=true"
              onClick={() => {
                clearLastServiceId();
                markPendingScrollRestore('/services');
              }}
              className="px-6 py-2.5 bg-brand-surface dark:bg-[#252525] rounded-xl text-xs font-bold text-[#6C757D]"
            >
              All Services
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const gallery: ServiceGalleryItem[] = service.gallery && service.gallery.length > 0
    ? service.gallery
    : (service.image ? [{ type: isVideoUrl(service.image) ? 'video' : 'image', url: service.image }] : []);
  const carouselSlides: CarouselMediaSlide[] = gallery.map((item) => ({
    type: item.type === 'video' || isVideoUrl(item.url) ? 'video' : 'image',
    url: item.url,
    thumbnail: item.thumbnail,
  }));
  const currentMedia = gallery[currentMediaIndex] || gallery[0];

  return (
    <div className="pt-24 pb-24 min-h-screen bg-brand-background dark:bg-[#0D0D0D] relative overflow-hidden">
      {/* Luxury Beauty Ambient Backdrop Mesh for Glassmorphic Layers */}
      <div className="glass-ambient-mesh" aria-hidden="true" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
        {/* Breadcrumbs */}
        <nav className="flex items-center gap-3 text-sm font-bold text-[#6C757D] dark:text-[#A0A0A0] mb-6 sm:mb-8">
          <Link
            to="/services?all=true"
            onClick={handleBackToServices}
            className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/90 dark:bg-[#1A1A1A]/90 border border-[#E6DCF2] dark:border-[#2C2438] text-sm font-bold text-[#1A1A1A] dark:text-white hover:border-brand-interactive/50 hover:text-brand-interactive shadow-sm backdrop-blur-md active:scale-95 transition-all inline-flex items-center gap-2 shrink-0"
          >
            <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
            <span>Services</span>
          </Link>
          <span className="text-base text-[#8C839B] dark:text-[#666]">/</span>
          <span className="text-sm font-bold text-brand-interactive truncate max-w-[200px] sm:max-w-md">
            {service.category}
          </span>
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
          {/* Main Content */}
          <div className="lg:col-span-2">
            <div className="mb-8 group">
              {/* Continuous Zero-Gap Instagram Filmstrip Viewer (Pure GPU FLIP Hero Target) */}
              <div
                ref={heroMediaRef}
                className="relative w-full max-w-2xl mx-auto lg:max-w-none transform-gpu will-change-transform"
              >
                <InstagramMediaCarousel
                  slides={carouselSlides}
                  activeIndex={currentMediaIndex}
                  onIndexChange={setCurrentMediaIndex}
                  aspectClass="aspect-[3/4] max-h-[78vh]"
                  frameClassName="rounded-[2rem] shadow-2xl"
                  isPriorityLcp
                  videoControls="full"
                  ariaLabel={service.name}
                  optimizeWidth={1080}
                  counterBadgePositionClass="top-4 left-4"
                  onTapMedia={(idx) => {
                    const tapped = carouselSlides[idx];
                    if (tapped && tapped.type === 'image') {
                      setIsLightboxOpen(true);
                    }
                  }}
                  overlay={
                    <>
                      {/* Top-Right Standalone Glassmorphic Action Buttons */}
                      <div className="absolute top-4 right-4 sm:top-5 sm:right-5 z-20 flex items-center space-x-2 sm:space-x-2.5">
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleToggleLike(); }}
                          title={isLiked ? 'Unlike service' : 'Like service'}
                          className={`p-2.5 sm:p-3 backdrop-blur-xl rounded-2xl border transition-all duration-200 shadow-xl flex items-center space-x-1.5 active:scale-95 cursor-pointer ${isLiked
                            ? 'bg-rose-950/60 border-rose-500/60 text-rose-400 shadow-rose-500/25'
                            : 'bg-black/45 hover:bg-black/65 border-white/25 hover:border-white/45 text-white hover:text-rose-400'
                            }`}
                        >
                          <Heart className={`w-5 h-5 ${isLiked ? 'fill-current text-rose-500' : ''}`} />
                          <span className="text-xs sm:text-sm font-black tracking-tight tabular-nums">{likesCount}</span>
                        </button>

                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleToggleFavorite(); }}
                          title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
                          className={`p-2.5 sm:p-3 backdrop-blur-xl rounded-2xl border transition-all duration-200 shadow-xl flex items-center active:scale-95 cursor-pointer ${isFavorite
                            ? 'bg-amber-950/60 border-amber-500/60 text-amber-400 shadow-amber-500/25'
                            : 'bg-black/45 hover:bg-black/65 border-white/25 hover:border-white/45 text-white hover:text-amber-400'
                            }`}
                        >
                          <Bookmark className={`w-5 h-5 ${isFavorite ? 'fill-current text-amber-500' : ''}`} />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleShare(); }}
                          title="Share service"
                          className="p-2.5 sm:p-3 bg-black/45 hover:bg-black/65 backdrop-blur-xl rounded-2xl border border-white/25 hover:border-white/45 text-white hover:text-brand-interactive transition-all duration-200 shadow-xl active:scale-95 cursor-pointer"
                        >
                          <Share2 className="w-5 h-5" />
                        </button>
                      </div>
                    </>
                  }
                />

                {/* Clean Pill-Free Instagram Dots BELOW Media */}
                {carouselSlides.length > 1 && (
                  <InstagramCarouselDots
                    total={carouselSlides.length}
                    activeIndex={currentMediaIndex}
                    onSelect={setCurrentMediaIndex}
                    className="pt-3 pb-1"
                  />
                )}
              </div>

              {/* Hero Action Row: Thumbnail Strip on Left + Radiant Book Now Button on Right */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mt-4 relative z-20 px-1">
                {/* Thumbnail Strip */}
                {gallery.length > 1 ? (
                  <div className="flex space-x-3 overflow-x-auto pb-1 scrollbar-hide flex-1 min-w-0">
                    {gallery.map((item, idx) => (
                      <button
                        key={idx}
                        onClick={() => {
                          setCurrentMediaIndex(idx);
                          setIsPlaying(item.type === 'video');
                        }}
                        className={`relative flex-shrink-0 w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 transition-all ${currentMediaIndex === idx
                          ? 'border-brand-interactive ring-2 ring-brand-interactive/40 shadow-lg'
                          : 'border-white/10 dark:border-white/5 opacity-70 hover:opacity-100'
                          }`}
                      >
                        {item.type === 'video' ? (
                          <div className="relative w-full h-full bg-black flex items-center justify-center text-white">
                            <Play className="w-6 h-6" />
                          </div>
                        ) : (
                          <img src={item.url} className="w-full h-full object-cover" alt="" />
                        )}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="hidden sm:block flex-1" />
                )}

                {/* The Radiant Book Now Button - Right where circled by the user */}
                <motion.button
                  whileHover={{ scale: 1.02 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={handleBookClick}
                  onMouseEnter={triggerShimmer}
                  className="relative overflow-hidden group shrink-0 py-4 sm:py-5 px-7 sm:px-10 rounded-[2.2rem] bg-gradient-to-r from-[#6C35A6] via-[#8238CA] to-[#32104D] text-white tracking-wide shadow-[0_16px_40px_rgba(108,53,166,0.5),inset_0_1px_1px_rgba(255,255,255,0.4)] hover:shadow-[0_20px_48px_rgba(108,53,166,0.65)] border border-white/35 active:outline-none transition-all flex items-center justify-between gap-6 sm:gap-9 cursor-pointer active:translate-y-0.5"
                >
                  {/* Dynamic Shimmer Light Sweep (triggers on scroll up/down and on hover) */}
                  <motion.span
                    animate={shimmerControls}
                    initial={{ x: '-100%' }}
                    className="absolute inset-0 w-full h-full bg-gradient-to-r from-transparent via-white/35 to-transparent pointer-events-none"
                  />
                  <div className="flex items-center gap-3.5">
                    <Calendar className="w-5 h-5 sm:w-6 sm:h-6 shrink-0 text-white" />
                    <span className="font-black text-white text-base sm:text-lg">
                      {getBookingDraft(service.id) ? 'Resume Booking' : 'Book Appointment'}
                    </span>
                  </div>
                  <span className="font-black text-white text-xl sm:text-2xl lg:text-[26px] tracking-tight leading-none">
                    ₦{(service.price ?? 0).toLocaleString()}
                  </span>
                </motion.button>
              </div>
            </div>

            <div className="mt-6 sm:mt-8 mb-12">
              {/* Category Kicker - Clean natural sentence-case typography */}
              {service.category && (
                <div className="mb-2">
                  <span className="text-xs sm:text-sm font-semibold text-brand-interactive dark:text-brand-accent">
                    {service.category}
                  </span>
                </div>
              )}

              {/* Title & Clean Quick Actions */}
              <div className="flex flex-row items-center justify-between gap-3 sm:gap-4 mb-3 w-full">
                <h1 className="text-2xl sm:text-3xl lg:text-4xl font-serif font-black tracking-tight text-[#1A1A1A] dark:text-white flex-1 min-w-0 line-clamp-1">
                  {service.name}
                </h1>

                {/* Clean Icons on the side with +23% touch padding and generous breathing space */}
                <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                  {/* Like Button */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleToggleLike(); }}
                    title={isLiked ? "Unlike service" : "Like service"}
                    aria-label={isLiked ? "Unlike service" : "Like service"}
                    className="p-2 sm:p-2.5 flex items-center space-x-1.5 transition-transform duration-200 active:scale-90 cursor-pointer group/like focus:outline-none"
                  >
                    <Heart className={`w-5 h-5 transition-all duration-200 ${isLiked
                      ? 'fill-rose-500 text-rose-500 scale-110 drop-shadow-sm'
                      : 'text-[#6C757D] dark:text-[#9E9E9E] group-hover/like:text-rose-500 group-hover/like:scale-110'
                      }`} />
                    <span className={`text-sm font-black transition-colors ${isLiked ? 'text-rose-500' : 'text-[#6C757D] dark:text-[#9E9E9E] group-hover/like:text-rose-500'
                      }`}>
                      {likesCount}
                    </span>
                  </button>

                  {/* Bookmark Button */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleToggleFavorite(); }}
                    title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                    aria-label={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                    className="p-2 sm:p-2.5 flex items-center justify-center transition-transform duration-200 active:scale-90 cursor-pointer group/fav focus:outline-none"
                  >
                    <Bookmark className={`w-5 h-5 transition-all duration-200 ${isFavorite
                      ? 'fill-amber-500 text-amber-500 scale-110 drop-shadow-sm'
                      : 'text-[#6C757D] dark:text-[#9E9E9E] group-hover/fav:text-amber-500 group-hover/fav:scale-110'
                      }`} />
                  </button>

                  {/* Share Button */}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); handleShare(); }}
                    title="Share service"
                    aria-label="Share service"
                    className="p-2 sm:p-2.5 flex items-center justify-center text-[#6C757D] dark:text-[#9E9E9E] hover:text-brand-interactive dark:hover:text-brand-accent transition-transform duration-200 active:scale-90 cursor-pointer group/share focus:outline-none"
                  >
                    <Share2 className="w-5 h-5 group-hover/share:scale-110 transition-transform" />
                  </button>
                </div>
              </div>

              {/* Metadata Data Strip - Bold, compact, high-contrast typography without bounding boxes */}
              <div className="flex flex-wrap items-center gap-x-3.5 sm:gap-x-4 gap-y-2 mb-6 text-sm">
                {/* Rating */}
                <div className="flex items-center space-x-1.5">
                  <Star className={`w-4 h-4 shrink-0 ${service.rating > 0 ? 'text-amber-400 fill-current' : 'text-gray-300 dark:text-gray-600'}`} />
                  <span className="font-black text-[#1A1A1A] dark:text-white tracking-tight">
                    {service.rating > 0 ? service.rating : 'New'}
                  </span>
                  <span className="text-xs font-semibold text-[#6C757D] dark:text-[#888]">
                    ({reviews.length} reviews)
                  </span>
                </div>

                {/* Divider */}
                {(service.durationMins ?? 0) > 0 && (
                  <span className="text-gray-300 dark:text-[#333] font-black select-none text-xs">•</span>
                )}

                {/* Duration */}
                {(service.durationMins ?? 0) > 0 && (
                  <div className="flex items-center space-x-1.5">
                    <Clock className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" />
                    <span className="font-black tracking-tight text-[#1A1A1A] dark:text-white">
                      ~{service.durationMins} mins
                    </span>
                  </div>
                )}

                {/* Divider */}
                {service.agentLocation && (
                  <span className="text-gray-300 dark:text-[#333] font-black select-none text-xs">•</span>
                )}

                {/* State / Location */}
                {service.agentLocation && (
                  <div className="flex items-center space-x-1.5">
                    <MapPin className="w-4 h-4 text-rose-500 shrink-0" />
                    <span className="font-black tracking-tight text-[#1A1A1A] dark:text-white">
                      {service.agentLocation}
                    </span>
                  </div>
                )}

                {/* Humanized Posted Timestamp */}
                {service.createdAt && formatInstagramPostTime(service.createdAt) && (() => {
                  const rawLabel = formatInstagramPostTime(service.createdAt);
                  const lowered =
                    rawLabel === 'Just now' || rawLabel === 'Yesterday' || rawLabel === 'A long time ago'
                      ? rawLabel.charAt(0).toLowerCase() + rawLabel.slice(1)
                      : rawLabel;
                  return (
                    <>
                      <span className="text-gray-300 dark:text-[#333] font-black select-none text-xs">•</span>
                      <time
                        dateTime={service.createdAt}
                        title={formatExactPostTooltip(service.createdAt)}
                        className="text-xs sm:text-sm font-medium text-[#6C757D] dark:text-[#9A95A6]"
                      >
                        Posted {lowered}
                      </time>
                    </>
                  );
                })()}
              </div>

              {/* Specialist Row with Direct Pre-Booking / Unified Chat Trigger */}
              {service.agentId && (
                <div className="mb-8 p-3.5 sm:p-4 rounded-2xl bg-brand-surface/75 dark:bg-white/[0.04] border border-[#E6DFEE] dark:border-white/[0.08] flex items-center justify-between gap-3">
                  <Link
                    to={`/${service.agentSlug || service.agentId}`}
                    className="flex items-center gap-3 min-w-0 group/spec"
                  >
                    <div className="w-11 h-11 rounded-full aspect-square p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shrink-0">
                      <div className="w-full h-full rounded-full aspect-square bg-white dark:bg-[#141414] overflow-hidden flex items-center justify-center">
                        {service.agentImage ? (
                          <img
                            src={service.agentImage}
                            alt={service.agentName}
                            className="w-full h-full rounded-full aspect-square object-cover"
                          />
                        ) : (
                          <User className="w-5 h-5 text-brand-interactive" />
                        )}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-[#1A1A1A] dark:text-white truncate group-hover/spec:text-brand-interactive transition-colors">
                        {service.agentName || 'Verified Beauty Agent'}
                      </p>
                      <p className="text-xs text-[#6C757D] dark:text-[#A0A0A0] truncate">
                        {[service.agentSpecialty || service.category, service.agentLocation]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </div>
                  </Link>

                  {(!user || user.id !== service.agentId) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (!user) {
                          showSnackbar('Please sign in to message this beauty agent.', 'info');
                          navigate(prepareAuthRedirect(`/services/${service.id}`));
                          return;
                        }
                        if (role === UserRole.AGENT && user.id === service.agentId) {
                          return;
                        }
                        setIsInquiryChatOpen(true);
                      }}
                      className="shrink-0 min-h-[42px] px-5 py-2 rounded-full bg-white dark:bg-[#1C1C22] hover:bg-brand-interactive hover:text-white text-[#1A1A1A] dark:text-white border border-[#E2D8EE] dark:border-white/10 text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer shadow-sm"
                    >
                      <MessageSquare className="w-4 h-4 text-brand-interactive group-hover:text-current shrink-0" />
                      <span>Message Beauty Agent</span>
                    </button>
                  )}
                </div>
              )}

              {/* Description - Glassmorphic like Client Reviews */}
              {service.description && (
                <div className="mb-8">
                  <div className="text-xs font-semibold text-brand-interactive dark:text-brand-accent mb-2.5">
                    About this service
                  </div>
                  <div className="glass-panel p-6 sm:p-7 overflow-hidden">
                    <ServiceCaptionText
                      description={service.description}
                      maxChars={220}
                      isExpanded={isDescExpanded}
                      onToggleExpand={setIsDescExpanded}
                      className="text-base sm:text-lg lg:text-[19px] leading-relaxed font-normal text-[#2A2A2A] dark:text-[#E2DCE8] tracking-normal break-words [overflow-wrap:anywhere]"
                    />
                  </div>
                </div>
              )}

              {/* Features / What's Included */}
              {service.features && service.features.length > 0 && (
                <div className="mb-10">
                  <div className="text-xs font-semibold text-brand-interactive dark:text-brand-accent mb-3">
                    What's included
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {service.features.map((item, i) => (
                      <div
                        key={i}
                        className="p-3.5 rounded-2xl flex items-center space-x-3 bg-white/70 dark:bg-white/[0.05] backdrop-blur-xl border border-white/60 dark:border-white/10 shadow-sm transition-transform hover:-translate-y-0.5"
                      >
                        <div className="w-6 h-6 rounded-lg bg-emerald-500/15 flex items-center justify-center text-emerald-600 dark:text-emerald-400 flex-shrink-0 shadow-inner">
                          <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                        </div>
                        <span className="text-xs sm:text-sm font-semibold text-[#1A1A1A] dark:text-white">{item}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Reviews Section */}
              <section className="relative">
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-3">
                    <h3 className="text-xl sm:text-2xl font-serif font-black text-[#1B1420] dark:text-white">
                      Customer Reviews
                    </h3>
                    <span className="glass-pill px-3 py-1 text-xs font-black text-brand-interactive dark:text-brand-accent">
                      {reviews.length}
                    </span>
                  </div>

                  {/* Clean Glass CTA Button */}
                  <button
                    onClick={() => setShowReviewForm(!showReviewForm)}
                    className="glass-btn px-4 py-2 rounded-xl text-sm font-bold text-brand-interactive dark:text-brand-accent flex items-center gap-2 cursor-pointer active:scale-95"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>{showReviewForm ? 'Cancel Review' : 'Write a review'}</span>
                  </button>
                </div>

                {reviewError && (
                  <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/40 text-red-500 rounded-xl text-xs flex items-center gap-2">
                    <AlertCircle className="w-4 h-4" />
                    <span>{reviewError}</span>
                  </div>
                )}

                {/* Review Form - Exact Glassmorphic Spec */}
                <AnimatePresence>
                  {showReviewForm && (
                    <motion.form
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      onSubmit={handleReviewSubmit}
                      className="glass-panel mb-8 p-6 sm:p-7 space-y-5 relative z-10 overflow-hidden"
                    >
                      {/* Rating Row with Stars Tray */}
                      <div className="flex items-center justify-between flex-wrap gap-3">
                        <span className="text-base font-bold tracking-tight text-[#1B1420] dark:text-[#FDFBFF]">
                          Your Rating:
                        </span>
                        <div className="glass-pill px-3 py-1.5 flex items-center space-x-1">
                          {[1, 2, 3, 4, 5].map(star => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setNewRating(star)}
                              className="w-10 h-10 flex items-center justify-center rounded-xl transition-all duration-200 hover:scale-115 active:scale-95 cursor-pointer hover:bg-black/5 dark:hover:bg-white/10"
                              aria-label={`Rate ${star} stars`}
                            >
                              <Star className={`w-5 h-5 transition-all duration-200 ${star <= newRating
                                ? 'text-amber-400 fill-amber-400 drop-shadow-sm'
                                : 'text-gray-300 dark:text-gray-600 hover:text-amber-300'
                                }`} />
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Frosted Glass Textarea */}
                      <div>
                        <textarea
                          required
                          placeholder="Share your genuine experience with this service..."
                          value={newComment}
                          onChange={(e) => setNewComment(e.target.value)}
                          className="glass-input w-full p-4 sm:p-5 rounded-2xl text-base leading-relaxed text-[#1B1420] dark:text-[#FDFBFF] placeholder-[#6C757D] dark:placeholder-[#A0A0A0] outline-none transition-all h-28 resize-none"
                        />
                      </div>

                      {/* Submit Button */}
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          disabled={submittingReview}
                          className="px-6 py-3.5 min-h-[44px] rounded-2xl bg-brand-interactive hover:bg-brand-primary text-white font-bold text-base flex items-center space-x-2.5 shadow-md shadow-brand-interactive/20 active:scale-95 transition-all disabled:opacity-50 cursor-pointer"
                        >
                          <Send className="w-4 h-4" />
                          <span>{submittingReview ? 'Submitting...' : 'Post Review'}</span>
                        </button>
                      </div>
                    </motion.form>
                  )}
                </AnimatePresence>

                <div className="space-y-4 sm:space-y-5">
                  {reviews.length > 0 ? (
                    reviews.map(review => (
                      <div key={review.id} className="glass-panel p-6 sm:p-7">
                        <div className="flex justify-between items-start mb-3">
                          <div className="flex items-center space-x-3.5">
                            <div className="w-11 h-11 rounded-xl bg-brand-interactive/10 flex items-center justify-center text-brand-interactive font-bold overflow-hidden shadow-sm border border-brand-interactive/20">
                              {review.userAvatar ? (
                                <img src={review.userAvatar} className="w-full h-full object-cover" alt="" />
                              ) : (
                                <User className="w-5 h-5" />
                              )}
                            </div>
                            <div>
                              <div className="text-base font-bold text-[#1B1420] dark:text-[#FDFBFF]">{review.userName}</div>
                              <div className="text-xs font-medium text-[#6C757D] dark:text-[#A0A0A0] flex items-center mt-0.5">
                                <Calendar className="w-3.5 h-3.5 mr-1" /> {review.date}
                              </div>
                            </div>
                          </div>
                          <div className="flex text-amber-400">
                            {[...Array(5)].map((_, i) => (
                              <Star key={i} className={`w-4 h-4 ${i < review.rating ? 'fill-current' : 'text-gray-300 dark:text-gray-700'}`} />
                            ))}
                          </div>
                        </div>
                        <p className="text-base text-[#2E2436] dark:text-[#E2DCE8] leading-relaxed pl-1 font-medium">"{review.text}"</p>
                      </div>
                    ))
                  ) : (
                    <div className="glass-panel p-8 text-center text-[#6C757D] dark:text-[#A0A0A0]">
                      <p className="text-base font-medium">No customer reviews yet. Be the first to book and share your feedback!</p>
                    </div>
                  )}
                </div>
              </section>
            </div>
          </div>

          {/* Sidebar Booking Card */}
          <div className="lg:col-span-1">
            <div className="sticky top-28 space-y-5">
              <motion.div
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                className="p-5 sm:p-6 bg-brand-background dark:bg-[#1A1A1A] rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-lg"
              >
                <div className="mb-4">
                  <div className="text-[#6C757D] dark:text-[#9A95A6] text-xs font-semibold mb-1">Service price</div>
                  <div className="text-3xl sm:text-4xl lg:text-[44px] font-serif font-black text-[#111111] dark:text-white tracking-tight">₦{(service.price ?? 0).toLocaleString()}</div>
                </div>

                <div className="space-y-2.5 mb-5">
                  <div className="flex items-center text-xs sm:text-sm p-2.5 rounded-xl bg-brand-surface dark:bg-[#222222]">
                    <Check className="w-3.5 h-3.5 text-brand-interactive mr-2.5 shrink-0" />
                    <span className="text-[#1A1A1A] dark:text-white">Expert consultation included</span>
                  </div>
                  <div className="flex items-center text-xs sm:text-sm p-2.5 rounded-xl bg-brand-surface dark:bg-[#222222]">
                    <Check className="w-3.5 h-3.5 text-brand-interactive mr-2.5 shrink-0" />
                    <span className="text-[#1A1A1A] dark:text-white">Direct on-demand scheduling</span>
                  </div>
                </div>

                <button
                  onClick={handleBookClick}
                  className="w-full py-3.5 px-4 bg-brand-interactive text-white rounded-xl font-bold text-sm sm:text-base hover:bg-brand-interactive/90 transition-all shadow-md shadow-brand-interactive/20 active:scale-[0.98] flex items-center justify-center space-x-2 cursor-pointer"
                >
                  <Calendar className="w-4 h-4" />
                  <span>Book Appointment</span>
                </button>
              </motion.div>

              {service.agentId && (
                <motion.div
                  initial={{ opacity: 0, x: 20 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.15 }}
                  className="p-5 bg-brand-interactive/5 dark:bg-brand-interactive/10 rounded-3xl border border-brand-interactive/15"
                >
                  <div className="flex items-center mb-4">
                    {service.agentImage ? (
                      <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm mr-3.5 shrink-0">
                        <img src={service.agentImage} className="w-12 h-12 rounded-full object-cover border-2 border-white dark:border-[#1A1A1A]" alt="" />
                      </div>
                    ) : (
                      <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm mr-3.5 shrink-0">
                        <div className="w-12 h-12 rounded-full bg-brand-surface dark:bg-[#1A1A1A] text-brand-interactive flex items-center justify-center font-bold border-2 border-white dark:border-[#1A1A1A]">
                          <User className="w-6 h-6" />
                        </div>
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-bold text-brand-interactive dark:text-brand-accent mb-0.5">Service by</div>
                      <div className="text-base sm:text-lg font-serif font-black text-[#1A1A1A] dark:text-white leading-snug">{service.agentName}</div>
                      <div className="text-xs font-bold text-[#6C757D] dark:text-[#A0A0A0]">{service.agentSpecialty}</div>
                    </div>
                  </div>
                  <Link to={`/${service.agentSlug || service.agentId}`} className="flex items-center text-xs font-bold text-brand-interactive group">
                    View Beauty Agent Profile <ArrowRight className="ml-1.5 w-4 h-4 group-hover:translate-x-1 transition-transform" />
                  </Link>
                </motion.div>
              )}
            </div>
          </div>
        </div>

        {/* Discovery Row 1: More Services by this Beauty Agent */}
        <ServiceDiscoveryRail
          title={
            <>
              More from{' '}
              <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                {(service.agentName || 'this Beauty Agent').trim().split(/\s+/)[0]}
              </span>
            </>
          }
          subtitle={`Other treatments and looks by ${service.agentName || 'this Beauty Agent'}`}
          services={moreByAgentServices}
          loading={loadingMoreByAgent}
          showAgentName={false}
          viewAllTo={service.agentId ? `/${service.agentSlug || service.agentId}` : undefined}
          viewAllLabel="View All"
          currentUserId={user?.id}
          onSelectService={handleSelectDiscoveryService}
          onBookService={handleBookDiscoveryService}
        />

        {/* Discovery Row 2: Recently Viewed Services */}
        <ServiceDiscoveryRail
          title={
            <>
              Recently{' '}
              <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                viewed
              </span>
            </>
          }
          subtitle="Looks you checked out earlier"
          services={recentlyViewedServices}
          loading={loadingRecentlyViewed}
          showAgentName={true}
          viewAllTo="/services?all=true"
          viewAllLabel="Explore All"
          currentUserId={user?.id}
          onSelectService={handleSelectDiscoveryService}
          onBookService={handleBookDiscoveryService}
        />
      </div>

      {/* Fullscreen Lightbox Image / Gallery Modal */}
      <AnimatePresence>
        {isLightboxOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[100] bg-black/95 backdrop-blur-2xl flex flex-col justify-between p-4 sm:p-6"
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
          >
            {/* Top Bar with Counter and Close Button */}
            <div className="flex items-center justify-between z-20">
              <div className="px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md text-white text-xs font-mono font-bold border border-white/15">
                {currentMediaIndex + 1} / {gallery.length || 1}
              </div>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-3 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/20 text-white backdrop-blur-xl transition-all active:scale-95 shadow-xl"
                aria-label="Close fullscreen"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Center Content with Full Image / Video & Drag Swipe */}
            <div className="flex-1 flex items-center justify-center p-2 relative overflow-hidden">
              <motion.div
                key={`lightbox-${currentMediaIndex}`}
                drag="x"
                dragConstraints={{ left: 0, right: 0 }}
                dragElastic={0.25}
                onDragEnd={(_, info) => {
                  if (info.offset.x < -40 || info.velocity.x < -300) {
                    handleNextSlide();
                  } else if (info.offset.x > 40 || info.velocity.x > 300) {
                    handlePrevSlide();
                  }
                }}
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.2 }}
                className="max-w-full max-h-[82vh] flex items-center justify-center cursor-grab active:cursor-grabbing"
              >
                {currentMedia?.type === 'video' ? (
                  <video
                    src={currentMedia.url}
                    className="max-w-full max-h-[76vh] object-contain rounded-2xl shadow-2xl"
                    controls
                    autoPlay
                  />
                ) : (
                  <img
                    src={currentMedia?.url || ''}
                    className="max-w-full max-h-[78vh] object-contain rounded-2xl shadow-2xl select-none"
                    alt={service.name}
                  />
                )}
              </motion.div>
            </div>

            {/* Bottom Gallery Thumbnail Strip */}
            {gallery.length > 1 && (
              <div className="flex justify-center items-center space-x-2.5 overflow-x-auto py-2 z-20">
                {gallery.map((item, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentMediaIndex(idx)}
                    className={`relative w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 ${currentMediaIndex === idx
                      ? 'border-brand-interactive ring-2 ring-brand-interactive/50 scale-105'
                      : 'border-white/20 opacity-60 hover:opacity-100'
                      }`}
                  >
                    {item.type === 'video' ? (
                      <div className="w-full h-full bg-black flex items-center justify-center text-white">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </div>
                    ) : (
                      <img src={item.url} className="w-full h-full object-cover" alt="" />
                    )}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <BookingModal
        service={service}
        isOpen={isBookingOpen}
        onClose={() => setIsBookingOpen(false)}
      />

      <BookingChatDrawer
        target={
          isInquiryChatOpen && user
            ? {
              agentId: service.agentId,
              agentName: service.agentName || 'Beauty Agent',
              agentAvatar: service.agentImage,
              serviceId: service.id,
              serviceName: service.name,
              servicePrice: service.price,
              customerId: user.id,
              customerName: currentUser?.name || 'Customer',
              customerAvatar: currentUser?.avatar,
            }
            : null
        }
        isOpen={isInquiryChatOpen}
        onClose={() => setIsInquiryChatOpen(false)}
        currentUserId={user?.id || currentUser?.id || ''}
        currentUserName={currentUser?.name || 'Customer'}
        currentUserRole={role === UserRole.ADMIN ? 'ADMIN' : 'CUSTOMER'}
      />
    </div>
  );
};

export default ServiceDetail;
