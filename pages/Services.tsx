import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { motion, LayoutGroup, useReducedMotion } from 'framer-motion';
import { MOTION_SPRINGS } from '../components/motion/MotionPrimitives';
import { Search, MapPin, LocateFixed, X, Compass, Heart, Bookmark, Loader2, ArrowUp, RefreshCw } from 'lucide-react';
import { Service, Agent, UserRole } from '../types';
import { getServices, getAgents, getFavoriteServiceIds, getLikedServiceIds, getCached } from '../services/supabaseService';
import { searchServicesIntelligently, AiNormalizedQuery } from '../services/intelligentSearch';
import { shouldTriggerAiNormalization, normalizeSearchQueryWithAi } from '../services/aiSearchService';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import { humanizeError } from '../services/errorFormatter';
import ServiceCard from '../components/ServiceCard';
import IntelligentSearchBar from '../components/IntelligentSearchBar';
import ServiceCategoryShelf from '../components/ServiceCategoryShelf';
import NearMeLocationNote from '../components/NearMeLocationNote';
import { smoothScrollTo } from '../components/SmoothScroll';
import { CanonicalServiceCategory, canonicalizeCategory } from '../constants';
import {
  Coordinates,
  NEAR_ME_DEFAULT_KM,
  NEAR_ME_MAX_KM,
  NEAR_ME_RADIUS_OPTIONS,
  getDistanceKmToLocation,
  formatDistanceAndEta,
  resolveAreaCoordinates,
  requestOptInUserCoordinates,
} from '../services/locationDistance';
import {
  getLastServiceId,
  clearLastServiceId,
  getActiveBookingServiceId,
  clearActiveBookingServiceId,
  getServicesFilterState,
  setServicesFilterState
} from '../services/navigationState';

const Services: React.FC = () => {
  const { user, currentUser, role } = useAuth();
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams] = useSearchParams();
  const isViewAllExplicit = searchParams.get('all') === 'true' || searchParams.get('view') === 'all';
  const urlCategoryParam = searchParams.get('category');
  const urlQueryParam = searchParams.get('q');

  const savedFilters = useMemo(() => getServicesFilterState(), []);
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);
  const initialCachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);

  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [loading, setLoading] = useState<boolean>(() => !initialCachedServices);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(
    urlQueryParam ? urlQueryParam : urlCategoryParam ? '' : (savedFilters?.search || '')
  );
  const [selectedCategory, setSelectedCategory] = useState(() => {
    if (urlCategoryParam) {
      return canonicalizeCategory(urlCategoryParam) || 'All';
    }
    return savedFilters?.category || 'All';
  });
  const [specialFilter, setSpecialFilter] = useState<'all' | 'favorites' | 'liked'>('all');
  const [userFavIds, setUserFavIds] = useState<string[]>([]);
  const [userLikedIds, setUserLikedIds] = useState<string[]>([]);
  const [priceRange] = useState(500000);
  const [sortBy, setSortBy] = useState(savedFilters?.sortBy || 'relevance');
  const [nearMeActive, setNearMeActive] = useState(false);
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<number>(NEAR_ME_DEFAULT_KM);
  const [locatingNearMe, setLocatingNearMe] = useState(false);
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const BATCH_SIZE = 9;
  const [visibleCount, setVisibleCount] = useState<number>(BATCH_SIZE);
  const [discoveryVisibleCount, setDiscoveryVisibleCount] = useState<number>(0);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  // Sync URL ?category=... when navigated from CustomerHome or deep link
  useEffect(() => {
    if (!urlCategoryParam) return;
    const canon = canonicalizeCategory(urlCategoryParam) || 'All';
    setSelectedCategory(canon);
    setSpecialFilter('all');
    setSearch('');
    setVisibleCount(BATCH_SIZE);
    setDiscoveryVisibleCount(0);
  }, [urlCategoryParam]);

  // Sync URL ?q=... when navigated from clickable #hashtags or shared search links
  useEffect(() => {
    if (!urlQueryParam) return;
    setSearch(urlQueryParam);
    setSelectedCategory('All');
    setSpecialFilter('all');
    setVisibleCount(BATCH_SIZE);
    setDiscoveryVisibleCount(0);
  }, [urlQueryParam]);

  const handleToggleNearMe = async () => {
    if (nearMeActive) {
      setNearMeActive(false);
      setVisibleCount(BATCH_SIZE);
      setDiscoveryVisibleCount(0);
      return;
    }
    setLocatingNearMe(true);
    try {
      const coords = await requestOptInUserCoordinates();
      setUserCoords(coords);
      setNearMeActive(true);
      setVisibleCount(BATCH_SIZE);
      setDiscoveryVisibleCount(0);
      showSnackbar(`Showing services nearest to you (within ${nearMeRadiusKm} km).`, 'success');
    } catch (err) {
      const fallbackCoords = resolveAreaCoordinates(currentUser?.address);
      if (fallbackCoords) {
        setUserCoords(fallbackCoords);
        setNearMeActive(true);
        setVisibleCount(BATCH_SIZE);
        setDiscoveryVisibleCount(0);
        showSnackbar(
          `Showing services closest to your saved area (within ${nearMeRadiusKm} km).`,
          'info'
        );
      } else {
        showSnackbar(
          humanizeError(err, 'We could not pinpoint your area right now.'),
          'error'
        );
      }
    } finally {
      setLocatingNearMe(false);
    }
  };

  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  useEffect(() => {
    const hasHighlight = location.search.includes('highlight') || location.hash.includes('service-');
    if (navigationType === 'POP') {
      // Browser Back / mobile swipe-back should stay on the Services catalog and restore scroll
      clearLastServiceId();
      return;
    }
    if (user && !isViewAllExplicit && !hasHighlight) {
      const activeBookingId = getActiveBookingServiceId();
      if (activeBookingId) {
        navigate(`/book/${activeBookingId}`, { replace: true });
        return;
      }
      const lastServiceId = getLastServiceId();
      if (lastServiceId) {
        navigate(`/services/${lastServiceId}`, { replace: true });
        return;
      }
    } else if (isViewAllExplicit) {
      clearActiveBookingServiceId();
      clearLastServiceId();
    }
  }, [isViewAllExplicit, location.search, location.hash, navigate, navigationType]);

  // Persist filter state across unmounts
  useEffect(() => {
    setServicesFilterState({
      search,
      category: selectedCategory,
      sortBy,
      priceRange: String(priceRange),
      page: 1
    });
  }, [search, selectedCategory, sortBy, priceRange]);

  // Reset progressive infinite-scroll window whenever active filters change
  useEffect(() => {
    setVisibleCount(BATCH_SIZE);
    setDiscoveryVisibleCount(0);
  }, [search, selectedCategory, specialFilter, sortBy, nearMeActive, nearMeRadiusKm]);

  // Parse target highlighted service from URL query param (?highlight=id or ?new=id) or hash (#service-id)
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const paramHighlight = params.get('highlight') || params.get('new');
    const hashHighlight = location.hash ? location.hash.replace('#service-', '').replace('#', '') : null;
    const targetId = paramHighlight || hashHighlight;

    if (targetId) {
      setHighlightedId(targetId);
      setSelectedCategory('All');
      setSearch('');
      setVisibleCount(BATCH_SIZE);
      setDiscoveryVisibleCount(0);

      // Keep the newly posted highlight visible long enough to admire (like LinkedIn)
      const timer = setTimeout(() => {
        setHighlightedId(null);
      }, 10000);
      return () => clearTimeout(timer);
    }
  }, [location.search, location.hash]);

  const loadData = async () => {
    if (services.length === 0) {
      setLoading(true);
    }
    setError(null);

    try {
      // Primary: load services immediately to populate the catalog without network delay
      const servRes = await getServices();
      if (servRes.error) {
        setError(servRes.error);
      } else {
        setServices(servRes.data || []);
      }
    } finally {
      setLoading(false);
    }

    // Secondary: fetch background enhancements concurrently without blocking catalog display
    const targetUserId = user?.id || 'guest_user';
    Promise.all([
      getAgents(),
      getFavoriteServiceIds(targetUserId),
      getLikedServiceIds(targetUserId)
    ]).then(([agentRes, favIds, likedIds]) => {
      if (agentRes.data) {
        setAgents(agentRes.data);
      }
      setUserFavIds(favIds || []);
      setUserLikedIds(likedIds || []);
    }).catch(err => {
      console.warn('Background services metadata prefetch:', err);
    });
  };

  useEffect(() => {
    loadData();

    // SWR: Silently accept background data refreshes without freezing UI
    const onCacheUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; data: any }>;
      if (customEvent.detail?.key === 'services:all' && customEvent.detail.data) {
        setServices(customEvent.detail.data);
      }
      if (customEvent.detail?.key === 'agents:all' && customEvent.detail.data) {
        setAgents(customEvent.detail.data);
      }
    };

    const targetUserId = user?.id || 'guest_user';
    const onFavsUpdated = () => {
      getFavoriteServiceIds(targetUserId).then(setUserFavIds);
    };
    const onLikesUpdated = () => {
      getLikedServiceIds(targetUserId).then(setUserLikedIds);
    };

    window.addEventListener('eb:cache-updated', onCacheUpdated);
    window.addEventListener('eb:favorites-updated', onFavsUpdated);
    window.addEventListener('eb:likes-updated', onLikesUpdated);
    return () => {
      window.removeEventListener('eb:cache-updated', onCacheUpdated);
      window.removeEventListener('eb:favorites-updated', onFavsUpdated);
      window.removeEventListener('eb:likes-updated', onLikesUpdated);
    };
  }, [user]);

  // Live count per canonical category for the visual cutout category shelf
  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<CanonicalServiceCategory, number>> = {};
    for (const s of services || []) {
      const canon = canonicalizeCategory(s?.category);
      if (canon) {
        counts[canon] = (counts[canon] ?? 0) + 1;
      }
    }
    return counts;
  }, [services]);

  const isSearchActive = search.trim().length > 0;
  const [aiNormState, setAiNormState] = useState<{ query: string; data: AiNormalizedQuery } | null>(null);
  const [isRefiningSearch, setIsRefiningSearch] = useState(false);

  const activeAiOverride = useMemo(() => {
    const trimmed = search.trim().toLowerCase();
    if (!trimmed || !aiNormState || aiNormState.query !== trimmed) return null;
    return aiNormState.data;
  }, [search, aiNormState]);

  // Layer 1: Instant local Nigerian beauty semantic search (<2ms)
  const localSearchResult = useMemo(() => {
    if (!isSearchActive) return null;
    return searchServicesIntelligently(services || [], search, priceRange);
  }, [services, search, isSearchActive, priceRange]);

  // Layer 2: Optional Gemini Flash normalization fallback for complex/unmatched natural sentences
  useEffect(() => {
    const trimmed = search.trim();
    const normKey = trimmed.toLowerCase();
    if (!isSearchActive || !localSearchResult) {
      setIsRefiningSearch(false);
      return;
    }
    if (aiNormState?.query === normKey) {
      setIsRefiningSearch(false);
      return;
    }
    if (!shouldTriggerAiNormalization(trimmed, localSearchResult)) {
      setIsRefiningSearch(false);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setIsRefiningSearch(true);
      void normalizeSearchQueryWithAi(trimmed, controller.signal).then((normalized) => {
        if (controller.signal.aborted) return;
        setIsRefiningSearch(false);
        if (normalized) {
          setAiNormState({ query: normKey, data: normalized });
        }
      });
    }, 520);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [search, isSearchActive, localSearchResult, aiNormState?.query]);

  // Real-time hybrid intelligent search evaluation (Layer 1 + optional Layer 2 normalization)
  const intelligentResult = useMemo(() => {
    if (isSearchActive) {
      const base = activeAiOverride
        ? searchServicesIntelligently(services || [], search, priceRange, activeAiOverride)
        : localSearchResult || searchServicesIntelligently(services || [], search, priceRange);
      let matches = base.matches;
      if (specialFilter === 'favorites') {
        matches = matches.filter(s => userFavIds.includes(s.id));
      } else if (specialFilter === 'liked') {
        matches = matches.filter(s => userLikedIds.includes(s.id));
      }
      return { ...base, matches };
    }
    const matched = (services || []).filter(service => {
      if (!service) return false;
      if (specialFilter === 'favorites' && !userFavIds.includes(service.id)) return false;
      if (specialFilter === 'liked' && !userLikedIds.includes(service.id)) return false;
      const matchesCategory = selectedCategory === 'All' || canonicalizeCategory(service.category) === selectedCategory;
      const matchesPrice = (service.price ?? 0) <= priceRange;
      return matchesCategory && matchesPrice;
    });
    return {
      matches: matched,
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [] as string[],
      message: null as string | null,
      intent: undefined,
    };
  }, [services, search, isSearchActive, selectedCategory, priceRange, specialFilter, userFavIds, userLikedIds, activeAiOverride, localSearchResult]);

  const sortedServices = useMemo(() => {
    let list = [...(intelligentResult?.matches || [])];
    if (nearMeActive && userCoords) {
      list = list.filter((s) => {
        const dist = getDistanceKmToLocation(userCoords, s.agentLocation);
        return dist !== null && dist <= nearMeRadiusKm;
      });
    }
    if (sortBy === 'price_low') list.sort((a, b) => (a.price ?? 0) - (b.price ?? 0));
    else if (sortBy === 'price_high') list.sort((a, b) => (b.price ?? 0) - (a.price ?? 0));
    else if (sortBy === 'rating') list.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    else if (nearMeActive && userCoords) {
      list.sort((a, b) => {
        const da = getDistanceKmToLocation(userCoords, a.agentLocation) ?? 9999;
        const db = getDistanceKmToLocation(userCoords, b.agentLocation) ?? 9999;
        return da - db;
      });
    }

    // Pin newly posted highlighted service straight to the very top (LinkedIn-style)
    if (highlightedId) {
      const idx = list.findIndex((s) => s.id === highlightedId);
      if (idx > 0) {
        const [featured] = list.splice(idx, 1);
        list.unshift(featured);
      }
    }
    return list;
  }, [intelligentResult?.matches, sortBy, nearMeActive, userCoords, nearMeRadiusKm, highlightedId]);

  // Smooth scroll and focus on newly published highlighted service
  useEffect(() => {
    if (!highlightedId || sortedServices.length === 0) return;

    const targetIdx = sortedServices.findIndex((s) => s.id === highlightedId);
    if (targetIdx >= visibleCount) {
      setVisibleCount(targetIdx + BATCH_SIZE);
    }

    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`service-${highlightedId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 450);

    return () => clearTimeout(scrollTimer);
  }, [highlightedId, sortedServices, visibleCount]);

  // Smoothly scroll to the beginning of the services stream when arriving from the "Book Now" FAB
  useEffect(() => {
    if (searchParams.get('scroll') !== 'catalog' || loading) return;
    const timer = setTimeout(() => {
      const el = document.getElementById('services-catalog-start');
      if (el) {
        const y = el.getBoundingClientRect().top + window.scrollY - 96;
        window.scrollTo({ top: Math.max(0, y), behavior: 'smooth' });
      }
    }, 180);
    return () => clearTimeout(timer);
  }, [searchParams, loading]);

  const visibleServices = useMemo(() => {
    return sortedServices.slice(0, visibleCount);
  }, [sortedServices, visibleCount]);

  // Continuous discovery feed: once filtered/searched matches finish, keep the stream alive with other verified looks
  const discoveryContinuationPool = useMemo(() => {
    const isNarrowed =
      selectedCategory !== 'All' || isSearchActive || specialFilter !== 'all' || nearMeActive;
    if (!isNarrowed || sortedServices.length === 0) return [] as Service[];
    const shownIds = new Set(sortedServices.map((s) => s.id));
    return (services || []).filter((s) => s && !shownIds.has(s.id));
  }, [services, sortedServices, selectedCategory, isSearchActive, specialFilter, nearMeActive]);

  const visibleDiscoveryServices = useMemo(() => {
    if (visibleCount < sortedServices.length) return [] as Service[];
    return discoveryContinuationPool.slice(0, discoveryVisibleCount);
  }, [visibleCount, sortedServices.length, discoveryContinuationPool, discoveryVisibleCount]);

  const hasMorePrimary = visibleCount < sortedServices.length;
  const hasMoreDiscovery =
    !hasMorePrimary && discoveryVisibleCount < discoveryContinuationPool.length;
  const hasMoreToLoad = hasMorePrimary || hasMoreDiscovery;

  // Seamless IntersectionObserver infinite scroll: loads the next services automatically as the user scrolls
  useEffect(() => {
    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel || loading || !hasMoreToLoad) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        if (hasMorePrimary) {
          setVisibleCount((prev) => Math.min(prev + BATCH_SIZE, sortedServices.length));
        } else if (hasMoreDiscovery) {
          setDiscoveryVisibleCount((prev) =>
            Math.min(prev + BATCH_SIZE, discoveryContinuationPool.length)
          );
        }
      },
      { rootMargin: '550px 0px' }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [
    loading,
    hasMoreToLoad,
    hasMorePrimary,
    hasMoreDiscovery,
    sortedServices.length,
    discoveryContinuationPool.length,
  ]);

  return (
    <div className="pt-20 sm:pt-24 md:pt-28 pb-28 sm:pb-24 min-h-screen overflow-x-clip bg-brand-surface dark:bg-[#0D0D0D]">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <header className="mb-5 sm:mb-7 md:mb-10">
          <motion.h1
            initial={{ opacity: 0, y: -14 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-serif font-bold mb-2 sm:mb-3 text-[#1A1A1A] dark:text-white"
          >
            Verified Beauty Services
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.08 }}
            className="text-sm sm:text-base text-[#6C757D] dark:text-[#B0B0B0] max-w-2xl"
          >
            Scroll real looks from verified Beauty Agents across Lagos and Ibadan. Upfront pricing, doorstep service.
          </motion.p>
        </header>

        {/* Filters & Search */}
        <section className="mb-5 sm:mb-8 bg-brand-surface dark:bg-[#0D0D0D] pb-3">
          {/* Centered Intelligent Search Bar with live autocomplete & instant preview */}
          <div className="relative isolate z-40 mb-5 sm:mb-7 px-1 sm:px-4">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
              <span className="absolute -top-6 left-[10%] w-40 h-40 rounded-full bg-brand-interactive/25 blur-2xl" />
              <span className="absolute -bottom-8 right-[8%] w-44 h-44 rounded-full bg-[#F43F5E]/20 blur-2xl" />
              <span className="absolute top-1/2 left-[42%] -translate-y-1/2 w-14 h-14 rounded-full border-2 border-brand-accent/60" />
            </div>
            <IntelligentSearchBar
              variant="glass"
              value={search}
              onChange={(val) => {
                setSearch(val);
              }}
              services={services}
              agents={agents}
              aiOverride={activeAiOverride}
              isRefining={isRefiningSearch}
              placeholder='Try "cheap nails", "sharp barber", "soft glam"...'
            />
          </div>

          {/* Active Search Strip or Animated Filter Controls */}
          {isSearchActive ? (
            <motion.div
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex flex-wrap items-center justify-between gap-2 px-1 sm:px-4 max-w-2xl mx-auto mb-2"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-medium text-[#6C757D] dark:text-[#A0A0A0]">
                {isRefiningSearch ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-brand-interactive dark:text-brand-accent">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Refining your search...</span>
                  </span>
                ) : intelligentResult.isFallback ? (
                  <span>
                    Closest matches for <span className="text-[#1A1A1A] dark:text-white font-bold">&ldquo;{search}&rdquo;</span>
                  </span>
                ) : (
                  <span>
                    <span className="text-brand-interactive dark:text-brand-accent font-bold tabular-nums">{sortedServices.length}</span>{' '}
                    {sortedServices.length === 1 ? 'service' : 'services'} matched
                    {intelligentResult.intent?.matchedCategories?.[0] && (
                      <> · <span className="text-[#1A1A1A] dark:text-white font-semibold">{intelligentResult.intent.matchedCategories[0]}</span></>
                    )}
                    {intelligentResult.intent?.detectedLocationLabel && (
                      <> · <span className="text-[#1A1A1A] dark:text-white font-semibold">{intelligentResult.intent.detectedLocationLabel}</span></>
                    )}
                    {intelligentResult.intent?.detectedMaxPrice && (
                      <> · <span className="text-[#1A1A1A] dark:text-white font-semibold">Under ₦{intelligentResult.intent.detectedMaxPrice.toLocaleString()}</span></>
                    )}
                    {intelligentResult.intent?.detectedMaxDurationMins && (
                      <> · <span className="text-[#1A1A1A] dark:text-white font-semibold">Within {intelligentResult.intent.detectedMaxDurationMins} mins</span></>
                    )}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setAiNormState(null);
                }}
                className="min-h-[34px] px-3.5 py-1 rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/20 text-xs font-bold text-brand-interactive dark:text-brand-accent hover:bg-brand-interactive hover:text-white inline-flex items-center gap-1 cursor-pointer transition-colors shrink-0 active:scale-95"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear Search</span>
              </button>
            </motion.div>
          ) : (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.2 }}
            >
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
                {/* Unboxed Animated-Underline Tabs: All Services / Favorites / Liked (Zero Cramped Pills) */}
                <LayoutGroup id="services-special-tabs">
                  <div
                    role="tablist"
                    aria-label="Filter services view"
                    className="flex items-center gap-6 border-b border-black/[0.08] dark:border-white/[0.09] w-full sm:w-auto overflow-x-auto no-scrollbar"
                  >
                    {(
                      [
                        { id: 'all', label: 'All Services', count: null, icon: null },
                        { id: 'favorites', label: 'Saved', count: userFavIds.length, icon: Bookmark },
                        { id: 'liked', label: 'Liked', count: userLikedIds.length, icon: Heart },
                      ] as const
                    ).map((tab) => {
                      const active = specialFilter === tab.id;
                      const Icon = tab.icon;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSpecialFilter(tab.id)}
                          className={`relative pb-3 text-[13.5px] sm:text-sm whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 ${active
                            ? 'font-bold text-[#111111] dark:text-white'
                            : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#111111] dark:hover:text-white'
                            }`}
                        >
                          {Icon && (
                            <Icon
                              className={`w-3.5 h-3.5 ${active && tab.id === 'liked'
                                ? 'text-rose-500 fill-rose-500'
                                : active && tab.id === 'favorites'
                                  ? 'text-amber-500 fill-amber-500'
                                  : ''
                                }`}
                            />
                          )}
                          <span>{tab.label}</span>
                          {tab.count !== null && (
                            <span className="text-[11.5px] font-semibold tabular-nums opacity-70">
                              {tab.count}
                            </span>
                          )}
                          {active && (
                            <motion.span
                              layoutId="services-special-tab-underline"
                              transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                              className={`absolute inset-x-0 bottom-0 h-[2px] rounded-full ${tab.id === 'liked'
                                ? 'bg-rose-500'
                                : tab.id === 'favorites'
                                  ? 'bg-amber-500'
                                  : 'bg-brand-interactive dark:bg-brand-accent'
                                }`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </LayoutGroup>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Prominent Opt-In Near Me Filter (Google-rounded) */}
                  {role !== UserRole.AGENT && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleNearMe()}
                        disabled={locatingNearMe}
                        className={`min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer border shadow-sm ${nearMeActive
                          ? 'bg-brand-interactive text-white border-brand-interactive shadow-sm shadow-brand-interactive/25'
                          : 'bg-white dark:bg-[#1A1A1A] text-brand-primary dark:text-white border-brand-interactive/25 hover:border-brand-interactive'
                          }`}
                      >
                        <LocateFixed className={`w-4 h-4 text-brand-interactive ${nearMeActive ? '!text-white' : ''} ${locatingNearMe ? 'animate-spin' : ''}`} />
                        <span>
                          {locatingNearMe
                            ? 'Finding services nearest to you...'
                            : nearMeActive
                              ? `Nearest (${nearMeRadiusKm} km)`
                              : 'Find Nearest to Me'}
                        </span>
                        {nearMeActive && <X className="w-3.5 h-3.5 opacity-85" />}
                      </button>

                      {nearMeActive && (
                        <div
                          role="group"
                          aria-label="Distance range"
                          className="inline-flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#1A1A1A] border border-brand-interactive/25 shadow-sm"
                        >
                          {NEAR_ME_RADIUS_OPTIONS.map((km) => (
                            <button
                              key={km}
                              type="button"
                              onClick={() => setNearMeRadiusKm(km)}
                              className={`min-h-[34px] px-3 rounded-full text-xs font-bold transition-all active:scale-95 cursor-pointer ${nearMeRadiusKm === km
                                ? 'bg-brand-interactive text-white'
                                : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive'
                                }`}
                            >
                              {km} km
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {nearMeActive && userCoords && role !== UserRole.AGENT && (
                    <div className="basis-full">
                      <NearMeLocationNote
                        coords={userCoords}
                        radiusKm={nearMeRadiusKm}
                        resultCount={sortedServices.length}
                        noun="services"
                      />
                    </div>
                  )}

                  {/* Sort Control */}
                  <div className="flex items-center space-x-3 bg-brand-background dark:bg-[#1A1A1A] px-4 py-2 rounded-full shadow-sm border border-brand-interactive/20 w-fit">
                    <div className="bg-brand-interactive/10 p-1.5 rounded-full">
                      <MapPin className="w-4 h-4 text-brand-interactive" />
                    </div>
                    <div className="flex flex-col pr-2">
                      <span className="text-[10px] font-bold text-[#6C757D] dark:text-[#A09BAE] leading-none mb-0.5">Show first</span>
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        aria-label="Sort services"
                        className="bg-transparent text-[#1A1A1A] dark:text-white outline-none cursor-pointer font-bold text-xs sm:text-sm hover:text-brand-interactive transition-colors appearance-none pr-4"
                      >
                        <option value="relevance" className="bg-white dark:bg-[#1A1A1A]">Recommended</option>
                        <option value="rating" className="bg-white dark:bg-[#1A1A1A]">Highest Rated</option>
                        <option value="price_low" className="bg-white dark:bg-[#1A1A1A]">Lowest Price</option>
                        <option value="price_high" className="bg-white dark:bg-[#1A1A1A]">Highest Price</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* Visual Studio-Cutout Category Cards with prominent Show All Services control */}
              <ServiceCategoryShelf
                selectedCategory={selectedCategory}
                categoryCounts={categoryCounts}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                }}
              />
            </motion.div>
          )}
        </section>

        {/* Intelligent Zero-Dead-End Fallback Note (Unboxed hairline) */}
        {isSearchActive && intelligentResult.isFallback && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-7 border-l-2 border-brand-interactive/60 pl-4 py-1 max-w-3xl space-y-2.5"
          >
            <div className="flex items-start gap-2.5">
              <Compass className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0 mt-0.5" />
              <div>
                <h4 className="text-sm sm:text-base font-bold text-[#1A1A1A] dark:text-white">
                  No exact match for &ldquo;{search}&rdquo;
                </h4>
                <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                  {intelligentResult.message}
                </p>
              </div>
            </div>

            {intelligentResult.suggestedQueries.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 pl-6">
                <span className="text-xs font-semibold text-[#6C6578] dark:text-[#9A95A6]">
                  Try instead:
                </span>
                {intelligentResult.suggestedQueries.map((query) => (
                  <button
                    key={query}
                    type="button"
                    onClick={() => setSearch(query)}
                    className="min-h-[34px] px-3.5 py-1 rounded-full text-xs font-bold bg-white dark:bg-[#1A1A1A] text-[#1A1A1A] dark:text-white border border-black/10 dark:border-white/15 hover:border-brand-interactive hover:text-brand-interactive transition-all active:scale-95 cursor-pointer"
                  >
                    {query}
                  </button>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {/* Seamless Instagram-Style Continuous Services Stream */}
        <div id="services-catalog-start">
          {loading ? (
            <div className="-mx-3 sm:mx-0 flex flex-col divide-y divide-black/[0.06] dark:divide-white/[0.08] sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:divide-y-0 sm:gap-x-7 sm:gap-y-10">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="py-4 sm:py-0 animate-pulse space-y-3">
                  <div className="px-3.5 sm:px-0 flex items-center gap-2.5">
                    <div className="w-10 h-10 rounded-full bg-black/10 dark:bg-white/10" />
                    <div className="space-y-1.5 flex-1">
                      <div className="h-3.5 w-32 rounded bg-black/10 dark:bg-white/10" />
                      <div className="h-2.5 w-24 rounded bg-black/10 dark:bg-white/10" />
                    </div>
                  </div>
                  <div className="w-full aspect-[3/4] sm:rounded-2xl bg-black/10 dark:bg-white/10" />
                  <div className="px-3.5 sm:px-0 space-y-2">
                    <div className="h-4 w-3/4 rounded bg-black/10 dark:bg-white/10" />
                    <div className="h-3 w-1/2 rounded bg-black/10 dark:bg-white/10" />
                  </div>
                </div>
              ))}
            </div>
          ) : error && services.length === 0 ? (
            <div className="py-16 text-center space-y-4">
              <p className="text-base font-bold text-[#191521] dark:text-white">
                Could not load services right now
              </p>
              <p className="text-sm text-[#5E586B] dark:text-[#A09BAE] max-w-sm mx-auto">
                Check your connection and try again.
              </p>
              <button
                type="button"
                onClick={() => void loadData()}
                className="min-h-[44px] px-6 py-2.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-sm font-bold inline-flex items-center gap-2 active:scale-95 transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Try Again</span>
              </button>
            </div>
          ) : (
            <>
              <LayoutGroup id="services-catalog-grid">
                <motion.div
                  layout
                  className="-mx-3 sm:mx-0 flex flex-col divide-y divide-black/[0.08] dark:divide-white/[0.09] sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:divide-y-0 sm:gap-6 lg:gap-7"
                >
                  {sortedServices.length > 0 ? (
                    visibleServices.map((service, idx) => {
                      const distKm =
                        nearMeActive && userCoords
                          ? getDistanceKmToLocation(userCoords, service.agentLocation)
                          : null;
                      return (
                        <motion.div
                          key={service.id}
                          layout="position"
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={MOTION_SPRINGS.gentle}
                          className="min-w-0"
                        >
                          <ServiceCard
                            service={service}
                            index={idx}
                            variant="post"
                            isHighlighted={service.id === highlightedId}
                            distanceLabel={distKm !== null ? formatDistanceAndEta(distKm) : undefined}
                          />
                        </motion.div>
                      );
                    })
                  ) : (
                    <div className="col-span-full py-16 sm:py-24 text-center px-5">
                      <div className="w-14 h-14 bg-brand-interactive/10 rounded-full flex items-center justify-center mx-auto mb-4 text-brand-interactive">
                        <Search className="w-6 h-6" />
                      </div>
                      <h3 className="text-lg sm:text-2xl font-serif font-bold mb-2 text-[#191521] dark:text-white">
                        {nearMeActive ? `No services within ${nearMeRadiusKm} km` : 'No services found'}
                      </h3>
                      <p className="text-sm text-[#6C757D] dark:text-[#A09BAE] max-w-md mx-auto">
                        {services.length === 0
                          ? 'No beauty services are available right now. Check back soon.'
                          : nearMeActive
                            ? 'Try widening your distance range or view all beauty agents across Nigeria.'
                            : 'Try another search term or switch back to all categories.'}
                      </p>
                      {services.length > 0 && (
                        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                          {nearMeActive && nearMeRadiusKm < NEAR_ME_MAX_KM && (
                            <button
                              type="button"
                              onClick={() => setNearMeRadiusKm(NEAR_ME_MAX_KM)}
                              className="min-h-[44px] px-6 py-2.5 bg-brand-interactive text-white rounded-full text-xs sm:text-sm font-bold shadow-sm hover:bg-[#5B2B8E] active:scale-95 transition-all cursor-pointer"
                            >
                              Widen to {NEAR_ME_MAX_KM} km
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setNearMeActive(false);
                              setSearch('');
                              setSelectedCategory('All');
                              setSpecialFilter('all');
                            }}
                            className={`min-h-[44px] px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold active:scale-95 transition-all cursor-pointer ${nearMeActive && nearMeRadiusKm < NEAR_ME_MAX_KM
                              ? 'bg-white dark:bg-[#1E1E1E] text-brand-primary dark:text-white border border-brand-interactive/25'
                              : 'bg-brand-interactive text-white shadow-sm hover:bg-[#5B2B8E]'
                              }`}
                          >
                            {nearMeActive ? 'Show All Locations' : 'Show All Services'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </motion.div>
              </LayoutGroup>

              {/* Continuous Discovery Continuation: Seamless next looks once a filtered category ends */}
              {visibleDiscoveryServices.length > 0 && (
                <div className="mt-10 sm:mt-14 pt-8 border-t border-black/[0.08] dark:border-white/[0.09]">
                  <div className="flex items-center justify-between gap-3 mb-5 sm:mb-7">
                    <div>
                      <h2 className="text-lg sm:text-2xl font-serif font-bold text-[#191521] dark:text-white">
                        Keep exploring
                      </h2>
                      <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE]">
                        More verified looks across Lagos and Ibadan
                      </p>
                    </div>
                    {selectedCategory !== 'All' && (
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedCategory('All');
                          setSearch('');
                          setSpecialFilter('all');
                          smoothScrollTo(0, { duration: 0.7 });
                        }}
                        className="min-h-[38px] px-4 py-1.5 rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/20 text-brand-interactive dark:text-brand-accent hover:bg-brand-interactive hover:text-white text-xs font-bold transition-colors active:scale-95 cursor-pointer shrink-0"
                      >
                        Show All Services
                      </button>
                    )}
                  </div>

                  <div className="-mx-3 sm:mx-0 flex flex-col divide-y divide-black/[0.08] dark:divide-white/[0.09] sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:divide-y-0 sm:gap-6 lg:gap-7">
                    {visibleDiscoveryServices.map((service, idx) => (
                      <motion.div
                        key={`discover-${service.id}`}
                        initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={MOTION_SPRINGS.gentle}
                        className="min-w-0"
                      >
                        <ServiceCard
                          service={service}
                          index={idx}
                          variant="post"
                        />
                      </motion.div>
                    ))}
                  </div>
                </div>
              )}

              {/* Infinite Scroll Sentinel */}
              <div ref={loadMoreSentinelRef} className="py-8 flex flex-col items-center justify-center">
                {hasMoreToLoad ? (
                  <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#6C6578] dark:text-[#9A95A6]">
                    <Loader2 className="w-4 h-4 animate-spin text-brand-interactive dark:text-brand-accent" />
                    <span>Loading more services...</span>
                  </div>
                ) : sortedServices.length > 0 ? (
                  <div className="pt-4 text-center space-y-3">
                    <p className="text-xs sm:text-sm font-medium text-[#6C6578] dark:text-[#9A95A6]">
                      You have seen all available services right now
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <Link
                        to="/agents?all=true"
                        className="min-h-[42px] px-5 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center active:scale-95 transition-all"
                      >
                        Browse Beauty Agents
                      </Link>
                      <button
                        type="button"
                        onClick={() => smoothScrollTo(0, { duration: 0.75 })}
                        className="min-h-[42px] px-5 py-2 rounded-full bg-white dark:bg-[#1A1A1A] border border-black/10 dark:border-white/15 text-[#191521] dark:text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        <span>Back to Top</span>
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export default Services;
