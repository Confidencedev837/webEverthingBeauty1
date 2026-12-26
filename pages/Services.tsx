import React, { useState, useMemo, useEffect } from 'react';
import { useLocation, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { MOTION_SPRINGS } from '../components/motion/MotionPrimitives';
import { Search, SlidersHorizontal, MapPin, LocateFixed, ChevronLeft, ChevronRight, ArrowUp, RefreshCw, AlertCircle, X, Compass, Tag, Heart, Bookmark, Loader2 } from 'lucide-react';
import { Service, Agent, UserRole } from '../types';
import { getServices, getAgents, getFavoriteServiceIds, getLikedServiceIds, getCached } from '../services/supabaseService';
import { searchServicesIntelligently, AiNormalizedQuery } from '../services/intelligentSearch';
import { shouldTriggerAiNormalization, normalizeSearchQueryWithAi } from '../services/aiSearchService';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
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
  const navigate = useNavigate();
  const location = useLocation();
  const navigationType = useNavigationType();
  const [searchParams] = useSearchParams();
  const isViewAllExplicit = searchParams.get('all') === 'true' || searchParams.get('view') === 'all';

  const savedFilters = useMemo(() => getServicesFilterState(), []);
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);
  const initialCachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);

  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [loading, setLoading] = useState<boolean>(() => !initialCachedServices);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(savedFilters?.search || '');
  const [selectedCategory, setSelectedCategory] = useState(savedFilters?.category || 'All');
  const [specialFilter, setSpecialFilter] = useState<'all' | 'favorites' | 'liked'>('all');
  const [userFavIds, setUserFavIds] = useState<string[]>([]);
  const [userLikedIds, setUserLikedIds] = useState<string[]>([]);
  const [priceRange, setPriceRange] = useState(500000);
  const [sortBy, setSortBy] = useState(savedFilters?.sortBy || 'relevance');
  const [nearMeActive, setNearMeActive] = useState(false);
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<number>(NEAR_ME_DEFAULT_KM);
  const [locatingNearMe, setLocatingNearMe] = useState(false);
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [currentPage, setCurrentPage] = useState(savedFilters?.page || 1);
  const ITEMS_PER_PAGE = 12;

  const handleToggleNearMe = async () => {
    if (nearMeActive) {
      setNearMeActive(false);
      setCurrentPage(1);
      return;
    }
    setLocatingNearMe(true);
    try {
      const coords = await requestOptInUserCoordinates();
      setUserCoords(coords);
      setNearMeActive(true);
      setCurrentPage(1);
      showSnackbar(`Showing services nearest to you (within ${nearMeRadiusKm} km).`, 'success');
    } catch (err) {
      const fallbackCoords = resolveAreaCoordinates(currentUser?.address);
      if (fallbackCoords) {
        setUserCoords(fallbackCoords);
        setNearMeActive(true);
        setCurrentPage(1);
        showSnackbar(
          `Showing services closest to your saved area (within ${nearMeRadiusKm} km).`,
          'info'
        );
      } else {
        showSnackbar(
          err instanceof Error
            ? err.message
            : 'We could not pinpoint your area right now.',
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
      page: currentPage
    });
  }, [search, selectedCategory, sortBy, priceRange, currentPage]);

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
      setCurrentPage(1);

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
    if (targetIdx >= 0) {
      const targetPage = Math.floor(targetIdx / ITEMS_PER_PAGE) + 1;
      if (currentPage !== targetPage) {
        setCurrentPage(targetPage);
      }
    }

    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`service-${highlightedId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 450);

    return () => clearTimeout(scrollTimer);
  }, [highlightedId, sortedServices, currentPage]);

  // Smoothly scroll to the beginning of the services grid when arriving from the "Book Now" FAB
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

  const paginatedServices = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return sortedServices.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [sortedServices, currentPage]);

  const totalPages = Math.ceil(sortedServices.length / ITEMS_PER_PAGE) || 1;

  return (
    <div className="pt-20 sm:pt-24 md:pt-32 pb-12 sm:pb-16 md:pb-24 min-h-screen bg-brand-surface dark:bg-[#0D0D0D]">
      <div className="max-w-7xl mx-auto px-3 sm:px-4 md:px-6 lg:px-8">
        <header className="mb-6 sm:mb-8 md:mb-12">
          <motion.h1
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-2xl sm:text-3xl md:text-4xl lg:text-5xl font-serif font-bold mb-3 sm:mb-4 text-[#1A1A1A] dark:text-white"
          >
            Verified Beauty Services
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 }}
            className="text-sm sm:text-base text-[#6C757D] dark:text-[#B0B0B0] max-w-2xl"
          >
            Connected directly to elite beauty agents across Nigeria. Live availability and upfront pricing.
          </motion.p>
        </header>

        {/* Filters & Search */}
        <section className="mb-6 sm:mb-8 md:mb-12 bg-brand-surface dark:bg-[#0D0D0D] pb-4">
          {/* Centered Intelligent Search Bar with live autocomplete & instant preview */}
          {/* z-40 keeps the whole search block (and its autocomplete dropdown) above the filters and cards below */}
          <div className="relative isolate z-40 mb-6 sm:mb-8 px-3 sm:px-4">
            {/* Soft brand-colored shapes behind the glass so the refraction has something to bend */}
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
                setCurrentPage(1);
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
              className="flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 max-w-2xl mx-auto mb-2"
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
                className="text-xs font-semibold text-brand-interactive dark:text-brand-accent hover:underline flex items-center gap-1 cursor-pointer py-1 transition-colors shrink-0"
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
                {/* Special Filter Tabs: All / Favorites / Liked - No bounding box, bouncy sliding pill */}
                <div className="flex items-center gap-1 sm:gap-2 w-fit">
                  <button
                    onClick={() => { setSpecialFilter('all'); setCurrentPage(1); }}
                    className={`relative px-3.5 sm:px-4 py-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-colors cursor-pointer select-none active:scale-95 ${specialFilter === 'all'
                      ? 'text-white'
                      : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white'
                      }`}
                  >
                    {specialFilter === 'all' && (
                      <motion.div
                        layoutId="specialFilterPill"
                        className="absolute inset-0 bg-brand-interactive rounded-xl sm:rounded-2xl shadow-md shadow-brand-interactive/30"
                        transition={{
                          type: "spring",
                          stiffness: 450,
                          damping: 26,
                          mass: 0.8
                        }}
                      />
                    )}
                    <span className="relative z-10 font-black">All Services</span>
                  </button>

                  <button
                    onClick={() => { setSpecialFilter('favorites'); setCurrentPage(1); }}
                    className={`relative px-3.5 sm:px-4 py-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center space-x-1.5 cursor-pointer select-none active:scale-95 ${specialFilter === 'favorites'
                      ? 'text-white'
                      : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-amber-500'
                      }`}
                  >
                    {specialFilter === 'favorites' && (
                      <motion.div
                        layoutId="specialFilterPill"
                        className="absolute inset-0 bg-amber-500 rounded-xl sm:rounded-2xl shadow-md shadow-amber-500/30"
                        transition={{
                          type: "spring",
                          stiffness: 450,
                          damping: 26,
                          mass: 0.8
                        }}
                      />
                    )}
                    <Bookmark className={`w-3.5 h-3.5 relative z-10 ${specialFilter === 'favorites' ? 'fill-current' : ''}`} />
                    <span className="relative z-10 font-black">Favorites ({userFavIds.length})</span>
                  </button>

                  <button
                    onClick={() => { setSpecialFilter('liked'); setCurrentPage(1); }}
                    className={`relative px-3.5 sm:px-4 py-2 rounded-xl sm:rounded-2xl text-xs sm:text-sm font-bold transition-colors flex items-center space-x-1.5 cursor-pointer select-none active:scale-95 ${specialFilter === 'liked'
                      ? 'text-white'
                      : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-rose-500'
                      }`}
                  >
                    {specialFilter === 'liked' && (
                      <motion.div
                        layoutId="specialFilterPill"
                        className="absolute inset-0 bg-rose-500 rounded-xl sm:rounded-2xl shadow-md shadow-rose-500/30"
                        transition={{
                          type: "spring",
                          stiffness: 450,
                          damping: 26,
                          mass: 0.8
                        }}
                      />
                    )}
                    <Heart className={`w-3.5 h-3.5 relative z-10 ${specialFilter === 'liked' ? 'fill-current' : ''}`} />
                    <span className="relative z-10 font-black">Liked ({userLikedIds.length})</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {/* Prominent Opt-In Near Me Filter (10–40 km adjustable radius, customer/guest only) */}
                  {role !== UserRole.AGENT && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleNearMe()}
                        disabled={locatingNearMe}
                        className={`min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer border shadow-sm ${nearMeActive
                          ? 'bg-brand-interactive text-white border-brand-interactive shadow-[0_8px_20px_rgba(108,53,166,0.32)]'
                          : 'bg-brand-interactive/[0.08] dark:bg-[#1E1A28] text-brand-primary dark:text-white border-brand-interactive/30 hover:border-brand-interactive hover:bg-brand-interactive/15'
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
                              onClick={() => {
                                setNearMeRadiusKm(km);
                                setCurrentPage(1);
                              }}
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

              {/* Visual Studio-Cutout Category Cards right below location & sort filters */}
              <ServiceCategoryShelf
                selectedCategory={selectedCategory}
                categoryCounts={categoryCounts}
                onSelectCategory={(cat) => {
                  setSelectedCategory(cat);
                  setCurrentPage(1);
                }}
              />
            </motion.div>
          )}
        </section>

        {/* Intelligent Zero-Dead-End Fallback Banner */}
        {isSearchActive && intelligentResult.isFallback && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mb-8 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#161616] border border-brand-interactive/30 shadow-[0_4px_20px_rgba(108,53,166,0.1)] max-w-3xl mx-auto"
          >
            <div className="flex items-start space-x-3 mb-4">
              <div className="w-10 h-10 rounded-xl bg-brand-interactive/10 text-brand-interactive flex items-center justify-center shrink-0">
                <Compass className="w-5 h-5 text-brand-interactive" />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-black text-[#1A1A1A] dark:text-white">
                  No exact match for "{search}"
                </h4>
                <p className="text-xs sm:text-sm text-[#6C757D] dark:text-[#A0A0A0] mt-0.5">
                  {intelligentResult.message}
                </p>
              </div>
            </div>

            {intelligentResult.suggestedQueries.length > 0 && (
              <div>
                <span className="text-xs font-bold text-[#6C757D] dark:text-[#9892A8] block mb-2">
                  Did you mean:
                </span>
                <div className="flex flex-wrap gap-2">
                  {intelligentResult.suggestedQueries.map((query) => (
                    <button
                      key={query}
                      onClick={() => {
                        setSearch(query);
                        setCurrentPage(1);
                      }}
                      className="px-3.5 py-1.5 rounded-xl text-xs font-bold bg-brand-surface dark:bg-[#202020] text-[#1A1A1A] dark:text-white border border-[#E2E8F0] dark:border-[#333] hover:border-brand-interactive hover:text-brand-interactive transition-all shadow-sm active:scale-95 cursor-pointer flex items-center space-x-1.5"
                    >
                      <Tag className="w-3 h-3 text-brand-interactive" />
                      <span>{query}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Results */}
        <div id="services-catalog-start">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mb-12">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="h-80 bg-brand-background dark:bg-[#1A1A1A] rounded-3xl animate-pulse border border-[#E9ECEF] dark:border-[#2D2D2D] p-6 flex flex-col justify-between">
                  <div className="w-full h-44 bg-gray-200 dark:bg-white/5 rounded-2xl mb-4" />
                  <div className="space-y-3">
                    <div className="h-4 bg-gray-200 dark:bg-white/5 rounded w-3/4" />
                    <div className="h-3 bg-gray-200 dark:bg-white/5 rounded w-1/2" />
                    <div className="h-4 bg-gray-200 dark:bg-white/5 rounded w-1/4 mt-2" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <LayoutGroup id="services-catalog-grid">
              <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 md:gap-6 lg:gap-8 mb-12">
                {sortedServices.length > 0 ? (
                  paginatedServices.map((service, idx) => {
                    const distKm =
                      nearMeActive && userCoords
                        ? getDistanceKmToLocation(userCoords, service.agentLocation)
                        : null;
                    return (
                      <motion.div
                        key={service.id}
                        layout="position"
                        transition={MOTION_SPRINGS.gentle}
                      >
                        <ServiceCard
                          service={service}
                          index={idx}
                          isHighlighted={service.id === highlightedId}
                          distanceLabel={distKm !== null ? formatDistanceAndEta(distKm) : undefined}
                        />
                      </motion.div>
                    );
                  })
                ) : (
                  <div className="col-span-full py-16 sm:py-24 md:py-32 text-center bg-brand-background dark:bg-[#1A1A1A] rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] p-8 shadow-xl">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-brand-surface dark:bg-brand-interactive/10 rounded-2xl flex items-center justify-center mx-auto mb-4 sm:mb-6 text-brand-interactive shadow-[0_0_15px_rgba(108,53,166,0.2)]">
                      <Search className="w-8 h-8 sm:w-10 sm:h-10" />
                    </div>
                    <h3 className="text-xl sm:text-2xl font-bold mb-2">
                      {nearMeActive ? `No services within ${nearMeRadiusKm} km` : 'No services found'}
                    </h3>
                    <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#A09BAE] px-4 max-w-md mx-auto">
                      {services.length === 0
                        ? 'No beauty services are available right now. Check back soon.'
                        : nearMeActive
                          ? 'Try widening your distance range or view all beauty agents across Nigeria.'
                          : 'Try adjusting your search criteria or explore another category.'}
                    </p>
                    {services.length > 0 && (
                      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
                        {nearMeActive && nearMeRadiusKm < NEAR_ME_MAX_KM && (
                          <button
                            type="button"
                            onClick={() => {
                              setNearMeRadiusKm(NEAR_ME_MAX_KM);
                              setCurrentPage(1);
                            }}
                            className="min-h-[44px] px-6 py-2.5 bg-brand-interactive text-white rounded-full text-xs sm:text-sm font-bold shadow-lg shadow-brand-interactive/20 hover:bg-brand-interactive/90 active:scale-95 transition-all cursor-pointer"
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
                            setCurrentPage(1);
                          }}
                          className={`min-h-[44px] px-6 py-2.5 rounded-full text-xs sm:text-sm font-bold active:scale-95 transition-all cursor-pointer ${nearMeActive && nearMeRadiusKm < NEAR_ME_MAX_KM
                            ? 'bg-brand-surface dark:bg-white/10 text-brand-primary dark:text-white border border-brand-interactive/25'
                            : 'bg-brand-interactive text-white shadow-lg shadow-brand-interactive/20 hover:bg-brand-interactive/90'
                            }`}
                        >
                          {nearMeActive ? 'Show All Locations' : 'Reset Filters'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </motion.div>
            </LayoutGroup>
          )}
        </div>

        {/* Pagination Controls */}
        {sortedServices.length > ITEMS_PER_PAGE && (
          <div className="flex items-center justify-center gap-4 mb-16">
            <button
              onClick={() => {
                setCurrentPage(prev => Math.max(prev - 1, 1));
                smoothScrollTo(300, { duration: 0.9 });
              }}
              disabled={currentPage === 1}
              className="p-3 rounded-2xl bg-brand-background dark:bg-[#1A1A1A] text-[#1A1A1A] dark:text-white shadow-md border border-[#E9ECEF] dark:border-[#2D2D2D] disabled:opacity-30 disabled:cursor-not-allowed hover:bg-brand-interactive hover:text-white hover:shadow-[0_0_15px_rgba(108,53,166,0.3)] transition-all"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <span className="font-black text-lg text-[#6C757D] px-4">
              Page {currentPage} of {totalPages}
            </span>
            <button
              onClick={() => {
                setCurrentPage(prev => Math.min(prev + 1, totalPages));
                smoothScrollTo(300, { duration: 0.9 });
              }}
              disabled={currentPage === totalPages}
              className="p-3 rounded-2xl bg-brand-background dark:bg-[#1A1A1A] text-[#1A1A1A] dark:text-white shadow-md border border-[#E9ECEF] dark:border-[#2D2D2D] disabled:opacity-30 disabled:cursor-not-allowed hover:bg-brand-interactive hover:text-white hover:shadow-[0_0_15px_rgba(108,53,166,0.3)] transition-all"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default Services;
