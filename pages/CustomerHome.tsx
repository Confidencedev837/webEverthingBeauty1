import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import {
  MapPin,
  Star,
  Calendar,
  ChevronRight,
  BadgeCheck,
  X,
  Compass,
  MessageCircle,
  RefreshCw,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Service, Agent, Booking, BookingStatus, UserRole, VerificationStatus } from '../types';
import { MOTION_SPRINGS } from '../components/motion/MotionPrimitives';
import { RectSnapshot, ServiceMorphRouteState } from '../components/motion/iosMorph';
import { useAuth } from '../context/AuthContext';
import {
  getServices,
  getAgents,
  getBookingsForUser,
  getFavoriteServices,
  getMyFollowingIds,
  getCustomerReviewedServiceIds,
  getCached,
} from '../services/supabaseService';
import { getInitialsSvg } from '../services/imageOptimizer';
import {
  getCustomerHomeFilterState,
  setCustomerHomeFilterState,
  getRecentlyViewedServiceIds,
} from '../services/navigationState';
import { searchServicesIntelligently, searchAgentsIntelligently } from '../services/intelligentSearch';
import { CanonicalServiceCategory, canonicalizeCategory } from '../constants';
import {
  formatHumanDateTime,
  isUnpaidBookingExpired,
  parseLagosBookingTimestampMs,
} from '../services/dateFormatter';
import { humanizeError } from '../services/errorFormatter';
import { useSnackbar } from '../components/Snackbar';
import {
  getDistanceKmToLocation,
  formatDistanceAndEta,
  resolveAreaCoordinates,
} from '../services/locationDistance';
import ServiceCard from '../components/ServiceCard';
import ServiceCategoryShelf from '../components/ServiceCategoryShelf';
import ServiceDiscoveryRail from '../components/ServiceDiscoveryRail';
import StickyBookFAB from '../components/StickyBookFAB';
import IntelligentSearchBar from '../components/IntelligentSearchBar';
import HeroPsychologyTypewriter from '../components/HeroPsychologyTypewriter';

const CustomerHome: React.FC = () => {
  const { user, currentUser, role } = useAuth();
  const { showSnackbar, dismissSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const navigate = useNavigate();

  const savedHomeFilters = useMemo(() => getCustomerHomeFilterState(), []);
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);
  const initialCachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);

  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [userBookings, setUserBookings] = useState<Booking[]>([]);
  const [savedServices, setSavedServices] = useState<Service[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [reviewedServiceIds, setReviewedServiceIds] = useState<string[]>([]);
  const [recentIds, setRecentIds] = useState<string[]>(() => getRecentlyViewedServiceIds(undefined, 10));
  const [loading, setLoading] = useState<boolean>(() => !initialCachedServices && !initialCachedAgents);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [search, setSearch] = useState(savedHomeFilters?.search || '');
  const [searchTab, setSearchTab] = useState<'all' | 'services' | 'agents'>('all');

  useEffect(() => {
    setCustomerHomeFilterState({
      search,
      category: 'All',
      page: 1,
    });
  }, [search]);

  const loadData = useCallback(async () => {
    if (services.length === 0 && agents.length === 0) {
      setLoading(true);
    }
    setLoadError(null);
    try {
      const [servicesRes, agentsRes, bookingsRes, favsList, followList, reviewedList] =
        await Promise.all([
          getServices(),
          getAgents(),
          user ? getBookingsForUser(user.id, 'customer') : Promise.resolve({ data: [] as Booking[] }),
          user ? getFavoriteServices(user.id) : Promise.resolve([] as Service[]),
          user ? getMyFollowingIds(user.id) : Promise.resolve([] as string[]),
          user ? getCustomerReviewedServiceIds(user.id) : Promise.resolve([] as string[]),
        ]);

      if (servicesRes?.data) setServices(servicesRes.data);
      if (agentsRes?.data) setAgents(agentsRes.data);
      if (bookingsRes?.data) setUserBookings(bookingsRes.data);
      setSavedServices(favsList || []);
      setFollowingIds(followList || []);
      setReviewedServiceIds(reviewedList || []);
      setRecentIds(getRecentlyViewedServiceIds(undefined, 10));

      if (servicesRes?.error && (!servicesRes?.data || servicesRes.data.length === 0)) {
        const msg = humanizeError(servicesRes.error, 'Could not refresh your feed right now.');
        setLoadError(msg);
        showSnackbar(msg, 'error', { key: 'customer-home-load' });
      } else {
        dismissSnackbar('customer-home-load');
      }
    } catch (err) {
      console.error('CustomerHome load error:', err);
      const msg = humanizeError(err, 'Could not refresh your feed right now.');
      setLoadError(msg);
      showSnackbar(msg, 'error', { key: 'customer-home-load' });
    } finally {
      setLoading(false);
    }
  }, [user, showSnackbar, dismissSnackbar]);

  useEffect(() => {
    void loadData();

    const onCacheUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; data: unknown }>;
      if (customEvent.detail?.key === 'services:all' && Array.isArray(customEvent.detail.data)) {
        setServices(customEvent.detail.data as Service[]);
      }
      if (customEvent.detail?.key === 'agents:all' && Array.isArray(customEvent.detail.data)) {
        setAgents(customEvent.detail.data as Agent[]);
      }
    };

    const onFavoritesUpdated = () => {
      if (user) {
        getFavoriteServices(user.id).then(setSavedServices).catch(() => { });
      }
    };

    window.addEventListener('eb:cache-updated', onCacheUpdated);
    window.addEventListener('eb:favorites-updated', onFavoritesUpdated);
    return () => {
      window.removeEventListener('eb:cache-updated', onCacheUpdated);
      window.removeEventListener('eb:favorites-updated', onFavoritesUpdated);
    };
  }, [loadData, user]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const firstName = currentUser?.name?.split(' ')[0] || 'Friend';
  const userLocation = currentUser?.address || 'Lagos & Ibadan';
  const savedCoords = useMemo(
    () => resolveAreaCoordinates(currentUser?.address),
    [currentUser?.address]
  );

  // Live personal pulse derivations (strictly exclude expired past-date unpaid bookings)
  const upcomingBooking = useMemo(() => {
    const active = userBookings.filter(
      (b) =>
        (b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED) &&
        !isUnpaidBookingExpired(b)
    );
    return active.sort((a, b) => {
      const aConfirmed = a.status === BookingStatus.CONFIRMED ? 0 : 1;
      const bConfirmed = b.status === BookingStatus.CONFIRMED ? 0 : 1;
      if (aConfirmed !== bConfirmed) return aConfirmed - bConfirmed;
      const ta = parseLagosBookingTimestampMs(a.date, a.time) ?? Number.MAX_SAFE_INTEGER;
      const tb = parseLagosBookingTimestampMs(b.date, b.time) ?? Number.MAX_SAFE_INTEGER;
      return ta - tb;
    })[0] || null;
  }, [userBookings]);

  const assignedAgent = useMemo(() => {
    if (!upcomingBooking) return null;
    return agents.find((a) => a.id === upcomingBooking.agentId) || null;
  }, [upcomingBooking, agents]);

  const unratedCompletedBooking = useMemo(() => {
    if (upcomingBooking) return null;
    return (
      userBookings.find(
        (b) =>
          b.status === BookingStatus.COMPLETED &&
          Boolean(b.serviceId) &&
          !reviewedServiceIds.includes(b.serviceId)
      ) || null
    );
  }, [upcomingBooking, userBookings, reviewedServiceIds]);

  const lastCompletedBooking = useMemo(() => {
    if (upcomingBooking || unratedCompletedBooking) return null;
    return (
      userBookings.find(
        (b) => b.status === BookingStatus.COMPLETED && Boolean(b.serviceId)
      ) || null
    );
  }, [upcomingBooking, unratedCompletedBooking, userBookings]);

  // Live category counts for the studio-cutout launcher shelf
  const categoryCounts = useMemo(() => {
    const counts: Partial<Record<CanonicalServiceCategory, number>> = {};
    for (const s of services) {
      const canon = canonicalizeCategory(s?.category);
      if (canon) {
        counts[canon] = (counts[canon] ?? 0) + 1;
      }
    }
    return counts;
  }, [services]);

  // Circular Stories-style Beauty Agents row: Followed first, then nearest/top-rated
  const featuredAgents = useMemo(() => {
    const followSet = new Set(followingIds);
    return [...agents]
      .sort((a, b) => {
        const af = followSet.has(a.id) ? 0 : 1;
        const bf = followSet.has(b.id) ? 0 : 1;
        if (af !== bf) return af - bf;

        if (savedCoords) {
          const da = getDistanceKmToLocation(savedCoords, a.location) ?? 9999;
          const db = getDistanceKmToLocation(savedCoords, b.location) ?? 9999;
          if (Math.abs(da - db) > 2) return da - db;
        }
        return (b.rating || 5) - (a.rating || 5);
      })
      .slice(0, 12);
  }, [agents, followingIds, savedCoords]);

  // Personalised horizontal media rails
  const recentlyViewedServices = useMemo(() => {
    if (recentIds.length === 0 || services.length === 0) return [] as Service[];
    const byId = new Map(services.map((s) => [s.id, s]));
    const ordered: Service[] = [];
    for (const rid of recentIds) {
      const found = byId.get(rid);
      if (found) ordered.push(found);
    }
    return ordered.slice(0, 10);
  }, [recentIds, services]);

  const popularNearYouServices = useMemo(() => {
    if (services.length === 0) return [] as Service[];
    return [...services]
      .sort((a, b) => {
        if (savedCoords) {
          const da = getDistanceKmToLocation(savedCoords, a.agentLocation) ?? 9999;
          const db = getDistanceKmToLocation(savedCoords, b.agentLocation) ?? 9999;
          if (Math.abs(da - db) > 4) return da - db;
        }
        const scoreA = (a.rating || 4.8) * 10 + (a.likesCount || 0) * 0.4 + (a.viewsCount || 0) * 0.05;
        const scoreB = (b.rating || 4.8) * 10 + (b.likesCount || 0) * 0.4 + (b.viewsCount || 0) * 0.05;
        return scoreB - scoreA;
      })
      .slice(0, 10);
  }, [services, savedCoords]);

  // Instant search state
  const isSearchActive = search.trim().length > 0;
  const intelligentServicesResult = useMemo(() => {
    if (!isSearchActive) {
      return {
        matches: [] as Service[],
        isFallback: false,
        suggestedQueries: [] as string[],
        message: null as string | null,
      };
    }
    return searchServicesIntelligently(services, search);
  }, [services, search, isSearchActive]);

  const intelligentAgentsResult = useMemo(() => {
    if (!isSearchActive) {
      return {
        matches: [] as Agent[],
        isFallback: false,
        suggestedQueries: [] as string[],
        message: null as string | null,
      };
    }
    return searchAgentsIntelligently(agents, search);
  }, [agents, search, isSearchActive]);

  const filteredServices = intelligentServicesResult.matches;
  const filteredAgents = intelligentAgentsResult.matches;

  const handleSelectServiceWithMorph = useCallback(
    (service: Service, sourceMediaRect: RectSnapshot | null) => {
      const navState: ServiceMorphRouteState = {
        morphService: service,
        morphSlideIdx: 0,
        sourceMediaRect,
      };
      navigate(`/services/${service.slug || service.id}`, { state: navState });
    },
    [navigate]
  );

  const handleBookService = useCallback(
    (service: Service) => {
      navigate(`/book/${service.id}`);
    },
    [navigate]
  );

  const handleLaunchCategory = useCallback(
    (category: string) => {
      if (!category || category === 'All') {
        navigate('/services?all=true');
        return;
      }
      navigate(`/services?all=true&category=${encodeURIComponent(category)}`);
    },
    [navigate]
  );

  return (
    <div className="pt-20 sm:pt-24 pb-28 min-h-screen overflow-x-clip bg-brand-surface dark:bg-[#0D0D0D] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* 1. COMPACT PERSONAL HERO & UNIVERSAL SEARCH */}
        <section className="pt-3 pb-6 sm:pb-8">
          <div className="mb-4 sm:mb-5">
            <h1 className="text-2xl sm:text-4xl lg:text-[42px] font-serif font-bold text-[#191521] dark:text-white tracking-tight min-h-[2.8rem] sm:min-h-[3.4rem] flex items-center leading-tight">
              <HeroPsychologyTypewriter
                greeting={greeting}
                userName={firstName}
                onSelectPrompt={(category) => {
                  if (category) {
                    handleLaunchCategory(category);
                  }
                }}
              />
            </h1>
            <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-1">
              Doorstep beauty brought to you across {userLocation}.
            </p>
          </div>

          <div className="pt-1">
            <IntelligentSearchBar
              value={search}
              onChange={(val) => setSearch(val)}
              services={services}
              agents={agents}
              placeholder='Try "cheap nails", "sharp barber", "soft glam"...'
            />
          </div>
        </section>

        <AnimatePresence mode="wait">
          {isSearchActive ? (
            /* =========================================================================
               UNIFIED INSTANT SEARCH FEED (Unboxed animated underline tabs)
               ========================================================================= */
            <motion.div
              key="home-search-feed"
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0, y: -6 }}
              transition={{ duration: 0.2 }}
              className="mb-12"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-4 mb-2">
                <p className="text-xs sm:text-sm font-medium text-[#5E586B] dark:text-[#A09BAE]">
                  {intelligentServicesResult.isFallback ? (
                    <>
                      Closest matches for <span className="text-[#191521] dark:text-white font-bold">&ldquo;{search}&rdquo;</span>
                    </>
                  ) : (
                    <>
                      <span className="text-[#191521] dark:text-white font-bold tabular-nums">{filteredServices.length}</span>{' '}
                      {filteredServices.length === 1 ? 'service' : 'services'} and{' '}
                      <span className="text-[#191521] dark:text-white font-bold tabular-nums">{filteredAgents.length}</span>{' '}
                      {filteredAgents.length === 1 ? 'Beauty Agent' : 'Beauty Agents'} for{' '}
                      <span className="text-[#191521] dark:text-white font-bold">&ldquo;{search}&rdquo;</span>
                    </>
                  )}
                </p>
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="min-h-[34px] px-3.5 py-1 rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/20 text-xs font-bold text-brand-interactive dark:text-brand-accent hover:bg-brand-interactive hover:text-white inline-flex items-center gap-1 cursor-pointer self-start sm:self-auto shrink-0 transition-colors active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear Search</span>
                </button>
              </div>

              <LayoutGroup id="cust-home-search-tabs">
                <div
                  role="tablist"
                  aria-label="Search result sections"
                  className="flex items-center gap-6 border-b border-black/[0.08] dark:border-white/[0.09] mb-7 overflow-x-auto no-scrollbar"
                >
                  {(
                    [
                      { id: 'all', label: 'All Results', count: filteredServices.length + filteredAgents.length },
                      { id: 'services', label: 'Services', count: filteredServices.length },
                      { id: 'agents', label: 'Beauty Agents', count: filteredAgents.length },
                    ] as const
                  ).map((tab) => {
                    const active = searchTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setSearchTab(tab.id)}
                        className={`relative pb-3 text-xs sm:text-sm whitespace-nowrap inline-flex items-baseline gap-1.5 cursor-pointer transition-colors ${active
                          ? 'font-bold text-[#191521] dark:text-white'
                          : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                          }`}
                      >
                        <span>{tab.label}</span>
                        <span className="text-[11px] font-semibold tabular-nums opacity-70">
                          {tab.count}
                        </span>
                        {active && (
                          <motion.span
                            layoutId="cust-home-search-tab-underline"
                            transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                            className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              </LayoutGroup>

              {intelligentServicesResult.isFallback && (
                <div className="mb-8 border-l-2 border-brand-interactive/60 pl-4 py-1 max-w-3xl space-y-2.5">
                  <div className="flex items-start gap-2.5">
                    <Compass className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-sm font-bold text-[#191521] dark:text-white">
                        No exact match for &ldquo;{search}&rdquo;
                      </h4>
                      <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        {intelligentServicesResult.message}
                      </p>
                    </div>
                  </div>

                  {intelligentServicesResult.suggestedQueries.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      <span className="text-xs font-semibold text-[#6C6578] dark:text-[#9A95A6]">
                        Try instead:
                      </span>
                      {intelligentServicesResult.suggestedQueries.map((query) => (
                        <button
                          key={query}
                          type="button"
                          onClick={() => setSearch(query)}
                          className="min-h-[34px] px-3.5 py-1 rounded-full bg-white dark:bg-[#1A1A1A] border border-black/10 dark:border-white/15 text-xs font-bold text-[#191521] dark:text-white hover:border-brand-interactive hover:text-brand-interactive cursor-pointer transition-colors active:scale-95"
                        >
                          {query}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Matching Beauty Agents */}
              {(searchTab === 'all' || searchTab === 'agents') && filteredAgents.length > 0 && (
                <div className="mb-10">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="text-lg sm:text-xl font-serif font-bold text-[#191521] dark:text-white">
                      Matching Beauty Agents ({filteredAgents.length})
                    </h2>
                    {searchTab === 'all' && filteredAgents.length > 4 && (
                      <button
                        type="button"
                        onClick={() => setSearchTab('agents')}
                        className="text-xs font-bold text-brand-interactive dark:text-brand-accent hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                      >
                        <span>See all {filteredAgents.length}</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="divide-y divide-black/[0.07] dark:divide-white/[0.08] md:grid md:grid-cols-2 md:divide-y-0 md:gap-4">
                    {(searchTab === 'all' ? filteredAgents.slice(0, 4) : filteredAgents).map((agent) => (
                      <div
                        key={agent.id}
                        className="py-3.5 md:p-4 md:rounded-3xl md:bg-white md:dark:bg-[#161616] md:border md:border-black/[0.06] md:dark:border-white/[0.08] flex items-center justify-between gap-3"
                      >
                        <Link
                          to={`/${agent.slug || agent.id}`}
                          className="flex items-center gap-3 min-w-0 flex-1 group"
                        >
                          <img
                            src={agent.image || agent.avatar || getInitialsSvg(agent.name)}
                            alt={agent.name}
                            className="w-13 h-13 rounded-full aspect-square object-cover ring-1 ring-black/[0.08] dark:ring-white/[0.14] shrink-0"
                          />
                          <div className="min-w-0">
                            <h3 className="font-bold text-sm sm:text-[15px] text-[#191521] dark:text-white flex items-center gap-1 group-hover:text-brand-interactive transition-colors">
                              <span className="truncate">{agent.name}</span>
                              {agent.verificationStatus === VerificationStatus.VERIFIED && (
                                <BadgeCheck
                                  className="w-4 h-4 shrink-0"
                                  fill="#1D9BF0"
                                  stroke="#FFFFFF"
                                  strokeWidth={2}
                                  aria-label="Verified beauty agent"
                                />
                              )}
                            </h3>
                            <p className="text-xs font-medium text-brand-interactive dark:text-brand-accent truncate">
                              {agent.specialty || 'Beauty Agent'}
                            </p>
                            <div className="flex items-center gap-1.5 text-[11.5px] text-[#6C6578] dark:text-[#9A95A6] mt-0.5">
                              <span className="inline-flex items-center font-semibold text-amber-500 tabular-nums">
                                <Star className="w-3 h-3 fill-current mr-0.5" />
                                {(agent.rating ?? 5.0).toFixed(1)}
                              </span>
                              <span>·</span>
                              <span className="inline-flex items-center truncate">
                                <MapPin className="w-3 h-3 mr-0.5 shrink-0" />
                                <span className="truncate">{agent.location || 'Lagos'}</span>
                              </span>
                            </div>
                          </div>
                        </Link>

                        <Link
                          to={`/${agent.slug || agent.id}`}
                          className="min-h-[40px] px-4 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-bold inline-flex items-center justify-center shrink-0 active:scale-95 transition-all"
                        >
                          View Profile
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Services (Unboxed Post Stream) */}
              {(searchTab === 'all' || searchTab === 'services') && (
                <div>
                  <h2 className="text-lg sm:text-xl font-serif font-bold text-[#191521] dark:text-white mb-4">
                    Available Services ({filteredServices.length})
                  </h2>

                  {filteredServices.length > 0 ? (
                    <div className="-mx-4 sm:mx-0 flex flex-col divide-y divide-black/[0.08] dark:divide-white/[0.09] sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:divide-y-0 sm:gap-6 lg:gap-7">
                      {filteredServices.map((service, index) => (
                        <motion.div
                          key={service.id}
                          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={MOTION_SPRINGS.gentle}
                          className="min-w-0"
                        >
                          <ServiceCard
                            service={service}
                            index={index}
                            variant="post"
                            onBook={handleBookService}
                          />
                        </motion.div>
                      ))}
                    </div>
                  ) : (
                    <div className="py-12 text-center">
                      <p className="text-sm text-[#6C6578] dark:text-[#9A95A6]">
                        No services matched &ldquo;{search}&rdquo;.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {searchTab === 'agents' && filteredAgents.length === 0 && (
                <div className="py-12 text-center">
                  <p className="text-sm text-[#6C6578] dark:text-[#9A95A6]">
                    No Beauty Agents matched &ldquo;{search}&rdquo;.
                  </p>
                </div>
              )}
            </motion.div>
          ) : (
            /* =========================================================================
               PERSONAL CONCIERGE & EDITORIAL HOME (Zero Duplicate Grids or Pagination)
               ========================================================================= */
            <motion.div
              key="home-concierge-feed"
              initial={prefersReducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={prefersReducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="space-y-10 sm:space-y-12"
            >
              {/* 2. LIVE PERSONAL PULSE: Active Visit, Unrated Visit, or 1-Tap Book Again */}
              {upcomingBooking && (() => {
                const booking = upcomingBooking;
                const agentInfo = assignedAgent;

                return (
                  <motion.section
                    initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={MOTION_SPRINGS.gentle}
                    className="py-5 px-4 sm:px-6 rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] shadow-[0_12px_32px_-14px_rgba(50,16,77,0.14)] relative overflow-hidden"
                  >
                    <span
                      aria-hidden="true"
                      className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-brand-interactive to-brand-accent"
                    />

                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
                        <div className="w-20 sm:w-24 aspect-[3/4] sm:aspect-[4/3] rounded-2xl overflow-hidden bg-brand-surface dark:bg-[#201D29] shrink-0">
                          {booking.serviceImage ? (
                            <img
                              src={booking.serviceImage}
                              alt={booking.serviceName}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-brand-interactive font-bold text-sm">
                              {booking.serviceName.slice(0, 1).toUpperCase()}
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold">
                            <span
                              className={`inline-flex items-center gap-1.5 ${booking.status === BookingStatus.CONFIRMED
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-amber-600 dark:text-amber-400'
                                }`}
                            >
                              <span
                                className={`w-2 h-2 rounded-full ${booking.status === BookingStatus.CONFIRMED
                                  ? 'bg-emerald-500'
                                  : 'bg-amber-500'
                                  }`}
                              />
                              <span>
                                {booking.status === BookingStatus.CONFIRMED
                                  ? 'Confirmed visit'
                                  : 'Awaiting confirmation'}
                              </span>
                            </span>
                            <span className="text-[#8C859B]">·</span>
                            <span className="font-bold tabular-nums text-[#191521] dark:text-white">
                              ₦{Math.round(booking.price || 0).toLocaleString()}
                            </span>
                          </div>

                          <h2 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white leading-snug truncate">
                            {booking.serviceName}
                          </h2>

                          <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE]">
                            {formatHumanDateTime(booking.date, booking.time)}
                            {booking.address ? ` · ${booking.address}` : ''}
                          </p>

                          <div className="pt-1 flex items-center gap-2 text-xs text-[#463F54] dark:text-[#C0BBD0]">
                            <img
                              src={
                                agentInfo?.avatar ||
                                agentInfo?.image ||
                                booking.agentAvatar ||
                                getInitialsSvg(agentInfo?.name || booking.agentName || 'EB')
                              }
                              alt={agentInfo?.name || booking.agentName || 'Beauty Agent'}
                              className="w-6 h-6 rounded-full aspect-square object-cover shrink-0"
                            />
                            <span className="font-semibold text-[#191521] dark:text-white truncate">
                              {agentInfo?.name || booking.agentName || 'Beauty Agent'}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <Link
                          to="/dashboard"
                          className="flex-1 sm:flex-none min-h-[44px] px-5 py-2 bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold rounded-full transition-all inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                        >
                          <span>Manage Visit</span>
                          <ChevronRight className="w-4 h-4" />
                        </Link>
                        <Link
                          to="/dashboard?tab=messages"
                          aria-label="Open messages"
                          className="min-h-[44px] px-4 py-2 rounded-full bg-[#EFEAF6] dark:bg-[#242030] hover:bg-[#E4DCF0] dark:hover:bg-[#2E2940] text-[#191521] dark:text-white text-xs sm:text-sm font-bold transition-all inline-flex items-center justify-center gap-1.5 active:scale-95"
                        >
                          <MessageCircle className="w-4 h-4 text-brand-interactive dark:text-brand-accent" />
                          <span>Message</span>
                        </Link>
                      </div>
                    </div>
                  </motion.section>
                );
              })()}

              {unratedCompletedBooking && role !== UserRole.AGENT && (
                <motion.section
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={MOTION_SPRINGS.gentle}
                  className="py-4 px-4 sm:px-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E5DCF2] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-full bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
                      <Star className="w-5 h-5 fill-current" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                        How was {unratedCompletedBooking.serviceName}?
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                        Share a quick rating for {unratedCompletedBooking.agentName} to help others book with confidence.
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/dashboard?tab=history"
                    className="shrink-0 min-h-[42px] px-5 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                  >
                    <span>Leave a Review</span>
                    <ChevronRight className="w-4 h-4" />
                  </Link>
                </motion.section>
              )}

              {lastCompletedBooking && role !== UserRole.AGENT && (
                <motion.section
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={MOTION_SPRINGS.gentle}
                  className="py-3.5 px-4 sm:px-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E5DCF2] dark:border-white/[0.08] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {lastCompletedBooking.serviceImage ? (
                      <img
                        src={lastCompletedBooking.serviceImage}
                        alt={lastCompletedBooking.serviceName}
                        className="w-12 h-12 rounded-2xl object-cover shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-2xl bg-brand-interactive/12 text-brand-interactive font-bold text-sm flex items-center justify-center shrink-0">
                        {lastCompletedBooking.serviceName.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                        Ready for {lastCompletedBooking.serviceName} again?
                      </p>
                      <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                        with {lastCompletedBooking.agentName} · ₦{Math.round(lastCompletedBooking.price || 0).toLocaleString()}
                      </p>
                    </div>
                  </div>
                  <Link
                    to={`/book/${lastCompletedBooking.serviceId}`}
                    className="shrink-0 min-h-[42px] px-5 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Book Again</span>
                  </Link>
                </motion.section>
              )}

              {/* 3. VISUAL CATEGORY LAUNCHER (Jumps directly into filtered /services) */}
              <section aria-label="Choose a beauty category">
                <ServiceCategoryShelf
                  headerLabel="What are you getting done?"
                  selectedCategory="All"
                  categoryCounts={categoryCounts}
                  onSelectCategory={handleLaunchCategory}
                />
              </section>

              {/* 4. CIRCULAR BEAUTY AGENTS STORIES STRIP (Zero Cards, Social Feel) */}
              {(loading || featuredAgents.length > 0) && (
                <section aria-label="Beauty Agents near you">
                  <div className="flex items-end justify-between gap-3 mb-4">
                    <div>
                      <h2 className="text-lg sm:text-2xl font-serif font-bold text-[#191521] dark:text-white leading-tight">
                        {followingIds.length > 0 ? 'Following & Nearby Beauty Agents' : 'Beauty Agents Near You'}
                      </h2>
                      <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                        Tap a Beauty Agent to explore their portfolio and posts
                      </p>
                    </div>
                    <Link
                      to="/agents?all=true"
                      className="text-xs sm:text-[13px] font-bold text-brand-interactive dark:text-brand-accent hover:underline inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap py-1"
                    >
                      <span>View all</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>

                  {loading && featuredAgents.length === 0 ? (
                    <div className="flex gap-4 overflow-hidden py-1">
                      {[1, 2, 3, 4, 5, 6].map((i) => (
                        <div key={i} className="w-[82px] shrink-0 flex flex-col items-center gap-2 animate-pulse">
                          <div className="w-[74px] h-[74px] rounded-full bg-black/10 dark:bg-white/10" />
                          <div className="h-3 w-14 rounded bg-black/10 dark:bg-white/10" />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 py-1">
                      {featuredAgents.map((agent) => {
                        const isFollowed = followingIds.includes(agent.id);
                        const distKm = savedCoords
                          ? getDistanceKmToLocation(savedCoords, agent.location)
                          : null;
                        const subText =
                          isFollowed
                            ? 'Following'
                            : distKm !== null
                              ? formatDistanceAndEta(distKm)
                              : agent.specialty || agent.location || 'Lagos';

                        return (
                          <Link
                            key={agent.id}
                            to={`/${agent.slug || agent.id}`}
                            className="group w-[84px] sm:w-[96px] shrink-0 snap-start flex flex-col items-center text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-2xl"
                          >
                            <div className="relative">
                              <div className="w-[76px] h-[76px] sm:w-[86px] sm:h-[86px] aspect-square rounded-full p-[2.5px] bg-gradient-to-tr from-[#32104D] via-[#7B3DB8] to-[#F5B041] transition-transform duration-200 group-hover:scale-[1.04] group-active:scale-95">
                                <div className="w-full h-full rounded-full p-[2.5px] bg-brand-surface dark:bg-[#0D0D0D] aspect-square">
                                  <div className="w-full h-full rounded-full overflow-hidden aspect-square bg-white dark:bg-[#161616]">
                                    <img
                                      src={agent.image || agent.avatar || getInitialsSvg(agent.name)}
                                      alt={agent.name}
                                      loading="lazy"
                                      onError={(e) => {
                                        e.currentTarget.src = getInitialsSvg(agent.name);
                                      }}
                                      className="w-full h-full rounded-full object-cover object-center block"
                                    />
                                  </div>
                                </div>
                              </div>

                              {agent.verificationStatus === VerificationStatus.VERIFIED && (
                                <span className="absolute bottom-0 right-0 rounded-full bg-brand-surface dark:bg-[#0D0D0D] p-[1.5px]">
                                  <BadgeCheck
                                    className="w-4 h-4"
                                    fill="#1D9BF0"
                                    stroke="#FFFFFF"
                                    strokeWidth={2}
                                    aria-label="Verified beauty agent"
                                  />
                                </span>
                              )}
                            </div>

                            <span className="mt-2 text-[13px] font-bold text-[#191521] dark:text-white leading-tight truncate w-full group-hover:text-brand-interactive dark:group-hover:text-brand-accent transition-colors">
                              {agent.name}
                            </span>
                            <span className="text-[11px] font-medium text-[#6C6578] dark:text-[#9A95A6] leading-tight truncate w-full mt-0.5">
                              {subText}
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* 5. PERSONALISED HORIZONTAL MEDIA RAILS (60fps FLIP Morph, Zero Duplicate Vertical Grids) */}
              {recentlyViewedServices.length > 0 && (
                <ServiceDiscoveryRail
                  title="Pick up where you left off"
                  subtitle="Services you checked out recently"
                  services={recentlyViewedServices}
                  showAgentName
                  currentUserId={user?.id}
                  onSelectService={handleSelectServiceWithMorph}
                  onBookService={handleBookService}
                />
              )}

              {savedServices.length > 0 && (
                <ServiceDiscoveryRail
                  title="Saved for later"
                  subtitle="Looks you bookmarked to come back to"
                  services={savedServices.slice(0, 10)}
                  showAgentName
                  viewAllTo="/dashboard?tab=saved"
                  viewAllLabel="All Saved"
                  currentUserId={user?.id}
                  onSelectService={handleSelectServiceWithMorph}
                  onBookService={handleBookService}
                />
              )}

              {loadError && services.length === 0 ? (
                <div className="py-12 text-center space-y-3">
                  <p className="text-sm font-bold text-[#191521] dark:text-white">
                    Could not load nearby looks right now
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
                <ServiceDiscoveryRail
                  title="Fresh & popular near you"
                  subtitle="Verified looks ready to book at your doorstep"
                  services={popularNearYouServices}
                  loading={loading && services.length === 0}
                  showAgentName
                  viewAllTo="/services?all=true"
                  viewAllLabel="Explore All"
                  currentUserId={user?.id}
                  onSelectService={handleSelectServiceWithMorph}
                  onBookService={handleBookService}
                />
              )}

              {/* 6. CALM CLOSING LAUNCHER (Zero Pagination Wall) */}
              <section className="pt-6 border-t border-black/[0.08] dark:border-white/[0.09] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-serif font-bold text-[#191521] dark:text-white">
                    Ready to scroll the full feed?
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
                    Browse every verified service or discover Beauty Agents in your area.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <Link
                    to="/services?all=true"
                    className="min-h-[44px] px-6 py-2.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center active:scale-95 transition-all shadow-sm"
                  >
                    Explore All Services
                  </Link>
                  <Link
                    to="/agents?all=true"
                    className="min-h-[44px] px-6 py-2.5 rounded-full bg-white dark:bg-[#1A1A1A] border border-black/10 dark:border-white/15 text-[#191521] dark:text-white hover:border-brand-interactive text-xs sm:text-sm font-bold inline-flex items-center justify-center active:scale-95 transition-all"
                  >
                    Browse Beauty Agents
                  </Link>
                </div>
              </section>
            </motion.div>
          )}
        </AnimatePresence>

      </div>

      {/* STICKY QUICK BOOK FAB */}
      <StickyBookFAB
        services={services}
        onSelectService={handleBookService}
      />
    </div>
  );
};

export default CustomerHome;
