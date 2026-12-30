import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import { MOTION_SPRINGS } from '../components/motion/MotionPrimitives';
import { Search, Star, ShieldCheck, BadgeCheck, MapPin, LocateFixed, Award, ArrowRight, Briefcase, Users, ChevronLeft, ChevronRight, ChevronDown, ArrowUp, RefreshCw, AlertCircle, User, X, Compass, Tag, Calendar } from 'lucide-react';
import { Link, useNavigate, useNavigationType, useSearchParams } from 'react-router-dom';
import { Agent, Service, UserRole } from '../types';
import { getAgents, getServices, getCached } from '../services/supabaseService';
import { searchAgentsIntelligently } from '../services/intelligentSearch';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import { humanizeError } from '../services/errorFormatter';
import LoadingState from '../components/LoadingState';
import NearMeLocationNote from '../components/NearMeLocationNote';
import IntelligentSearchBar from '../components/IntelligentSearchBar';
import CategoryDropdown from '../components/CategoryDropdown';
import BookingModal from '../components/BookingModal';
import { CANONICAL_SERVICE_CATEGORIES, canonicalizeCategory } from '../constants';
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
  getLastAgentId,
  clearLastAgentId,
  getAgentsFilterState,
  setAgentsFilterState,
  prepareAuthRedirect
} from '../services/navigationState';

export function getInitialsSvg(name: string) {
  const initials = name ? name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'A';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

const Agents: React.FC = () => {
  const navigate = useNavigate();
  const navigationType = useNavigationType();
  const [searchParams] = useSearchParams();
  const { user, currentUser, role } = useAuth();
  const { showSnackbar } = useSnackbar();
  const isViewAllExplicit = searchParams.get('all') === 'true' || searchParams.get('view') === 'all';

  // Navigation state persistence & synchronous cache hydration for instant scroll restoration
  const savedFilters = useMemo(() => getAgentsFilterState(), []);
  const initialCachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);

  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [loading, setLoading] = useState<boolean>(() => !initialCachedAgents);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState(savedFilters?.search || '');
  const [selectedSpecialty, setSelectedSpecialty] = useState(savedFilters?.specialty || 'All');
  const [sortBy, setSortBy] = useState(savedFilters?.sortBy || 'relevance');
  const [nearMeActive, setNearMeActive] = useState(false);
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<number>(NEAR_ME_DEFAULT_KM);
  const [locatingNearMe, setLocatingNearMe] = useState(false);
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const [visibleCount, setVisibleCount] = useState(savedFilters?.visibleCount || 10);

  const handleToggleNearMe = async () => {
    if (nearMeActive) {
      setNearMeActive(false);
      return;
    }
    setLocatingNearMe(true);
    try {
      const coords = await requestOptInUserCoordinates();
      setUserCoords(coords);
      setNearMeActive(true);
      showSnackbar(`Showing beauty agents nearest to you (within ${nearMeRadiusKm} km).`, 'success');
    } catch (err) {
      const fallbackCoords = resolveAreaCoordinates(currentUser?.address);
      if (fallbackCoords) {
        setUserCoords(fallbackCoords);
        setNearMeActive(true);
        showSnackbar(
          `Showing beauty agents closest to your saved area (within ${nearMeRadiusKm} km).`,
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
  const [selectedServiceForBooking, setSelectedServiceForBooking] = useState<Service | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const agentsGridRef = useRef<HTMLDivElement>(null);
  const nearIntentHandledRef = useRef(false);

  // Auto-activate Near Me & scroll smoothly to nearby Beauty Agents when arriving via ?near=true
  useEffect(() => {
    const wantsNear = searchParams.get('near') === 'true';
    if (!wantsNear || nearIntentHandledRef.current || loading) return;
    nearIntentHandledRef.current = true;

    const activateNearAndScroll = async () => {
      const savedCoords = resolveAreaCoordinates(currentUser?.address);
      if (savedCoords) {
        setUserCoords(savedCoords);
        setNearMeActive(true);
      } else {
        try {
          const gps = await requestOptInUserCoordinates();
          setUserCoords(gps);
          setNearMeActive(true);
        } catch {
          // Fall back smoothly to Lagos center so nearest agents still display cleanly
          const lagosFallback = resolveAreaCoordinates('Lagos');
          if (lagosFallback) {
            setUserCoords(lagosFallback);
            setNearMeActive(true);
          }
        }
      }

      window.setTimeout(() => {
        agentsGridRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 220);
    };

    void activateNearAndScroll();
  }, [searchParams, loading, currentUser?.address]);

  // Resume last viewed agent profile if user returns via Navbar tab, unless returning via Back (POP) or "View All"
  useEffect(() => {
    if (navigationType === 'POP') {
      clearLastAgentId();
      return;
    }
    if (!isViewAllExplicit) {
      const lastAgentId = getLastAgentId();
      if (lastAgentId) {
        navigate(`/${lastAgentId}`, { replace: true });
        return;
      }
    } else {
      clearLastAgentId();
    }
  }, [isViewAllExplicit, navigate, navigationType]);

  // Persist filter and search state across unmounts
  useEffect(() => {
    setAgentsFilterState({
      search,
      specialty: selectedSpecialty,
      sortBy,
      visibleCount
    });
  }, [search, selectedSpecialty, sortBy, visibleCount]);

  const loadData = async () => {
    if (agents.length === 0) {
      setLoading(true);
    }
    setError(null);
    try {
      // Primary: load agents immediately to display content without network bottleneck
      const agentRes = await getAgents();
      if (agentRes.error) {
        setError(agentRes.error);
      } else {
        setAgents(agentRes.data || []);
      }
    } finally {
      setLoading(false);
    }

    // Secondary: fetch services asynchronously in background without blocking UI
    getServices().then(servRes => {
      if (servRes.data) {
        setServices(servRes.data);
      }
    }).catch(err => {
      console.warn('Background services prefetch:', err);
    });
  };

  useEffect(() => {
    loadData();

    // SWR: Silently accept background data refreshes without freezing UI
    const onCacheUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; data: any }>;
      if (customEvent.detail?.key === 'agents:all' && customEvent.detail.data) {
        setAgents(customEvent.detail.data);
      }
      if (customEvent.detail?.key === 'services:all' && customEvent.detail.data) {
        setServices(customEvent.detail.data);
      }
    };
    window.addEventListener('eb:cache-updated', onCacheUpdated);
    return () => window.removeEventListener('eb:cache-updated', onCacheUpdated);
  }, []);

  const handleBookAgent = (agent: Agent) => {
    const agentService = services.find(s => s.agentId === agent.id);
    if (agentService) {
      if (!user) {
        showSnackbar('Please sign in or register to book this service.', 'info');
        navigate(prepareAuthRedirect(`/book/${agentService.id}`));
        return;
      }
      if (role === UserRole.AGENT) {
        showSnackbar('Beauty Agent accounts cannot book appointments. Please sign in with a customer account.', 'error');
        return;
      }
      navigate(`/book/${agentService.id}`);
    } else {
      navigate(`/${agent.slug || agent.id}`);
    }
  };

  // Single source of truth: 5 canonical pillars - gibberish free
  const specializations = useMemo(() => {
    return ['All', ...CANONICAL_SERVICE_CATEGORIES];
  }, []);

  const isSearchActive = search.trim().length > 0;

  // Real-time intelligent search evaluation
  const intelligentResult = useMemo(() => {
    if (isSearchActive) {
      return searchAgentsIntelligently(agents, search);
    }
    const matched = agents.filter(agent => {
      if (selectedSpecialty === 'All') return true;
      const canonical = canonicalizeCategory(agent.specialty);
      return canonical === selectedSpecialty;
    });
    return {
      matches: matched,
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [] as string[],
      message: null as string | null
    };
  }, [agents, search, isSearchActive, selectedSpecialty]);

  const sortedAgents = useMemo(() => {
    let list = [...intelligentResult.matches];
    if (nearMeActive && userCoords) {
      list = list.filter((a) => {
        const dist = getDistanceKmToLocation(userCoords, a.location);
        return dist !== null && dist <= nearMeRadiusKm;
      });
    }
    if (sortBy === 'rating') return list.sort((a, b) => b.rating - a.rating);
    if (sortBy === 'experience') return list.sort((a, b) => b.experience - a.experience);
    if (nearMeActive && userCoords) {
      return list.sort((a, b) => {
        const da = getDistanceKmToLocation(userCoords, a.location) ?? 9999;
        const db = getDistanceKmToLocation(userCoords, b.location) ?? 9999;
        return da - db;
      });
    }
    return list;
  }, [intelligentResult.matches, sortBy, nearMeActive, userCoords, nearMeRadiusKm]);

  const paginatedAgents = useMemo(() => {
    return sortedAgents.slice(0, visibleCount);
  }, [sortedAgents, visibleCount]);

  const hasMore = visibleCount < sortedAgents.length;

  // Real aggregate stats calculated from loaded agents
  const averageRating = useMemo(() => {
    const rated = agents.filter(a => a.rating > 0);
    if (rated.length === 0) return 0;
    const sum = rated.reduce((acc, a) => acc + a.rating, 0);
    return Number((sum / rated.length).toFixed(1));
  }, [agents]);

  const fadeInUp = {
    initial: { opacity: 0, y: 30 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6 }
  };

  return (
    <div className="pt-16 sm:pt-20 md:pt-24 pb-12 sm:pb-16 md:pb-24 min-h-screen bg-brand-surface dark:bg-[#0D0D0D]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Hero Section */}
        <header className="mb-8 sm:mb-12 md:mb-16 text-center lg:text-left flex flex-col lg:flex-row items-center justify-between gap-8 sm:gap-10 md:gap-12">
          <div className="max-w-2xl">
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-center space-x-2 text-brand-interactive font-editorial text-sm sm:text-base font-medium mb-3 sm:mb-4 justify-center lg:justify-start"
            >
              <Users className="w-4 h-4 text-brand-interactive" />
              <span>verified beauty agents</span>
            </motion.div>
            <motion.h1
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              className="text-3xl sm:text-4xl md:text-5xl lg:text-7xl font-serif font-bold mb-4 sm:mb-6 leading-tight text-[#1A1A1A] dark:text-white"
            >
              Meet verified <span className="font-editorial font-semibold text-brand-interactive">Beauty</span> Agents
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, x: -30 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ delay: 0.1 }}
              className="text-base sm:text-lg md:text-xl text-[#6C757D] dark:text-[#B0B0B0] font-medium leading-relaxed"
            >
              Discover vetted, verified Beauty Agents across Lagos and Ibadan ready to deliver transformative services to your doorstep.
            </motion.p>
          </div>

          {/* Real Metrics from Database */}
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.2 }}
            className="grid grid-cols-2 gap-3 sm:gap-4 md:gap-6 w-full lg:w-auto"
          >
            <div className="p-4 sm:p-6 md:p-8 bg-brand-background dark:bg-[#1A1A1A] rounded-2xl sm:rounded-3xl md:rounded-[2.5rem] shadow-lg sm:shadow-xl border border-transparent hover:border-brand-interactive/20 transition-all text-center flex flex-col items-center justify-center">
              <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/15 flex items-center justify-center mb-2">
                <ShieldCheck className="w-5 h-5 sm:w-6 sm:h-6 text-brand-interactive" strokeWidth={1.8} aria-hidden="true" />
              </div>
              <div className="text-[11px] sm:text-xs font-semibold text-[#5E566B] dark:text-[#B0A8BE]">
                Verified Beauty Agents
              </div>
            </div>
            <div className="p-4 sm:p-6 md:p-8 bg-brand-interactive text-white rounded-2xl sm:rounded-3xl md:rounded-[2.5rem] shadow-lg sm:shadow-xl shadow-brand-interactive/20 transition-all text-center">
              <div className="text-2xl sm:text-3xl md:text-4xl font-serif font-black mb-1 sm:mb-2 flex items-center justify-center space-x-1.5">
                <span>{averageRating > 0 ? averageRating : 'Top Rated'}</span>
                {averageRating > 0 && <Star className="w-5 h-5 sm:w-6 sm:h-6 fill-white text-white inline" />}
              </div>
              <div className="text-[9px] sm:text-[10px] font-bold opacity-80">Quality Standard</div>
            </div>
          </motion.div>
        </header>



        {/* Search & Filter Bar */}
        <section className="mb-8 sm:mb-12 md:mb-16 bg-brand-surface dark:bg-[#0D0D0D] pb-4">
          <div className="space-y-3 sm:space-y-4 md:space-y-6">
            {/* Centered Intelligent Search Bar with live autocomplete & instant preview */}
            <div className="mb-2 px-3 sm:px-4">
              <IntelligentSearchBar
                value={search}
                onChange={(val) => {
                  setSearch(val);
                  setVisibleCount(10);
                }}
                services={services}
                agents={agents}
                placeholder="Search Beauty Agents by name, specialty, location..."
              />
            </div>

            {/* Active Search Strip or Animated Filter Controls */}
            {isSearchActive ? (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-between px-3 sm:px-4 max-w-2xl mx-auto mb-2"
              >
                <div className="flex items-center space-x-2 text-xs font-bold text-[#6C757D] dark:text-[#A0A0A0]">
                  <span className="w-2 h-2 rounded-full bg-brand-interactive animate-ping" />
                  <span>
                    {intelligentResult.isFallback ? (
                      <>
                        Related artists for <span className="text-[#1A1A1A] dark:text-white font-black">"{search}"</span>
                      </>
                    ) : (
                      <>
                        <span className="text-brand-interactive font-black">{sortedAgents.length}</span> live beauty agents for{' '}
                        <span className="text-[#1A1A1A] dark:text-white font-black">"{search}"</span>
                      </>
                    )}
                  </span>
                </div>
                <button
                  onClick={() => setSearch('')}
                  className="text-xs font-black text-brand-interactive hover:underline flex items-center space-x-1 cursor-pointer bg-brand-interactive/10 px-3 py-1.5 rounded-xl transition-all active:scale-95"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear & show filters</span>
                </button>
              </motion.div>
            ) : (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                {/* Sort & Prominent Opt-In Near Me Controls */}
                <div className="flex flex-wrap items-center gap-2.5 px-1">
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
                            ? 'Finding beauty agents nearest to you...'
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

                  {nearMeActive && userCoords && (
                    <div className="basis-full">
                      <NearMeLocationNote
                        coords={userCoords}
                        radiusKm={nearMeRadiusKm}
                        resultCount={sortedAgents.length}
                        noun="specialists"
                      />
                    </div>
                  )}

                  {/* Animated Category Dropdown */}
                  <CategoryDropdown
                    categories={specializations}
                    selected={selectedSpecialty}
                    label="Specialty"
                    onSelect={(spec) => {
                      setSelectedSpecialty(spec);
                      setVisibleCount(10);
                    }}
                  />

                  <div className="flex items-center space-x-3 bg-brand-background dark:bg-[#1A1A1A] px-4 py-2 rounded-full shadow-sm border border-brand-interactive/20">
                    <div className="bg-brand-interactive/10 p-1.5 rounded-full text-brand-interactive">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="flex flex-col pr-2">
                      <span className="text-[10px] font-bold text-[#6C757D] dark:text-[#A09BAE] leading-none mb-0.5">Show first</span>
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value)}
                        aria-label="Sort beauty agents"
                        className="bg-transparent text-[#1A1A1A] dark:text-white outline-none cursor-pointer font-bold text-xs sm:text-sm hover:text-brand-interactive transition-colors appearance-none pr-4"
                      >
                        <option value="relevance" className="bg-white dark:bg-[#1A1A1A]">Recommended</option>
                        <option value="rating" className="bg-white dark:bg-[#1A1A1A]">Highest Rated</option>
                        <option value="experience" className="bg-white dark:bg-[#1A1A1A]">Most Experienced</option>
                      </select>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </div>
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
                <span className="text-xs font-semibold text-[#6C757D] dark:text-[#9A95A6] block mb-2">
                  Did you mean:
                </span>
                <div className="flex flex-wrap gap-2">
                  {intelligentResult.suggestedQueries.map((query) => (
                    <button
                      key={query}
                      onClick={() => {
                        setSearch(query);
                        setVisibleCount(10);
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

        {/* Agents Grid */}
        <div ref={agentsGridRef} className="scroll-mt-28">
          {loading ? (
            <div className="mb-12">
              <LoadingState message="loading agents..." />
            </div>
          ) : (
            <LayoutGroup id="agents-directory-grid">
              <motion.div layout className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 md:gap-6 mb-12">
                {sortedAgents.length > 0 ? (
                  paginatedAgents.map((agent, idx) => (
                    <motion.div
                      key={agent.id}
                      layout="position"
                      initial={{ opacity: 0, y: 16 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      transition={{
                        ...MOTION_SPRINGS.gentle,
                        delay: Math.min(idx * 0.035, 0.24),
                      }}
                      viewport={{ once: true }}
                      className="group relative overflow-hidden bg-white dark:bg-[#161616] rounded-2xl sm:rounded-3xl p-3 sm:p-5 md:p-6 border border-[#E9ECEF] dark:border-[#262626] hover:border-brand-interactive/50 dark:hover:border-brand-interactive/50 shadow-[0_4px_20px_rgba(0,0,0,0.04)] hover:shadow-[0_12px_32px_rgba(108,53,166,0.15)] dark:hover:shadow-[0_12px_32px_rgba(0,0,0,0.6)] hover:-translate-y-1 transition-all duration-300 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 sm:gap-5"
                    >
                      {/* Translucent Banner Backdrop in that 15% sweet spot */}
                      <div className="absolute inset-0 rounded-2xl sm:rounded-3xl overflow-hidden pointer-events-none z-0">
                        {agent.banner && agent.banner.trim() !== '' ? (
                          <img
                            src={agent.banner}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover opacity-15 dark:opacity-15 filter blur-[0.5px] scale-105 group-hover:scale-110 transition-transform duration-700"
                            onError={(e) => { e.currentTarget.style.display = 'none'; }}
                          />
                        ) : (
                          <div className="w-full h-full bg-gradient-to-r from-brand-interactive/10 via-purple-500/5 to-transparent" />
                        )}
                        {/* Glassmorphic Gradient Overlay so text is 100% visible and sharp */}
                        <div className="absolute inset-0 bg-gradient-to-r from-white/96 via-white/92 to-white/98 dark:from-[#161616]/96 dark:via-[#161616]/92 dark:to-[#161616]/98 backdrop-blur-[1px]" />
                      </div>

                      {/* Top / Main Section: Perfectly Round Avatar + Agent Details */}
                      <div className="flex items-start sm:items-center gap-3 sm:gap-4.5 flex-1 min-w-0 z-10">
                        {/* Left: Round Avatar with Brand Instagram Gradient Ring - 100% Circular Guarantees */}
                        <div className="relative shrink-0 aspect-square">
                          <div className="w-14 h-14 sm:w-16 sm:h-16 md:w-20 md:h-20 aspect-square rounded-full p-[2px] sm:p-[2.5px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm group-hover:shadow-[0_0_15px_rgba(244,63,94,0.35)] transition-all duration-300 shrink-0">
                            <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                              <div className="w-full h-full rounded-full overflow-hidden bg-brand-surface dark:bg-[#202020] aspect-square">
                                <img
                                  src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
                                  alt={agent.name}
                                  loading="lazy"
                                  decoding="async"
                                  className="w-full h-full object-cover object-center rounded-full block group-hover:scale-105 transition-transform duration-500"
                                  onError={(e) => { e.currentTarget.src = getInitialsSvg(agent.name); }}
                                />
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Middle: Details, Specialty, Bio, Stats */}
                        <div className="flex-1 min-w-0 space-y-1 sm:space-y-1.5">
                          {/* Header Row: Name + Blue Verified Tick & Unboxed Rating */}
                          <div className="flex items-center justify-between gap-2">
                            <Link
                              to={`/${agent.slug || agent.id}`}
                              className="inline-flex items-center gap-1 min-w-0 text-sm sm:text-base md:text-lg font-serif font-bold text-[#1A1A1A] dark:text-white group-hover:text-brand-interactive transition-colors"
                            >
                              <span className="truncate">{agent.name}</span>
                              {agent.verificationStatus === 'VERIFIED' && (
                                <BadgeCheck
                                  className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0"
                                  fill="#1D9BF0"
                                  stroke="#FFFFFF"
                                  strokeWidth={2}
                                  aria-label="Verified beauty agent"
                                />
                              )}
                            </Link>

                            <div className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 text-[11px] sm:text-xs font-bold shrink-0">
                              <Star className={`w-3.5 h-3.5 ${agent.rating > 0 ? 'fill-amber-400 text-amber-400' : 'fill-amber-400 text-amber-500 dark:text-amber-400'}`} />
                              <span className="tabular-nums">{agent.rating > 0 ? agent.rating.toFixed(1) : 'New'}</span>
                            </div>
                          </div>

                          {/* Specialty & Location (Unboxed, natural case) */}
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span className="text-[11px] sm:text-xs font-semibold text-brand-interactive">
                              {agent.specialty}
                            </span>
                            {agent.location && (
                              <span className="flex items-center text-[11px] sm:text-xs text-[#6C757D] dark:text-[#A0A0A0]">
                                <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-brand-interactive mr-0.5 shrink-0" />
                                <span className="truncate max-w-[120px] sm:max-w-[150px]">{agent.location}</span>
                              </span>
                            )}
                            {nearMeActive && userCoords && (() => {
                              const distKm = getDistanceKmToLocation(userCoords, agent.location);
                              if (distKm === null) return null;
                              return (
                                <span className="text-[11px] font-semibold text-brand-interactive dark:text-brand-accent">
                                  · {formatDistanceAndEta(distKm)}
                                </span>
                              );
                            })()}
                          </div>

                          {/* Bio Snippet */}
                          {agent.bio && (
                            <p className="text-[11px] sm:text-xs text-[#6C757D] dark:text-[#B0B0B0] line-clamp-1 sm:line-clamp-2 leading-relaxed">
                              {agent.bio}
                            </p>
                          )}

                          {/* Compact Inline Stats */}
                          <div className="flex items-center gap-2 sm:gap-3 pt-0.5 text-[10px] sm:text-[11px] font-bold text-[#6C757D] dark:text-[#999]">
                            <span className="flex items-center space-x-1">
                              <Briefcase className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-brand-interactive" />
                              <span>{agent.experience}y exp</span>
                            </span>
                            <span>•</span>
                            <span className="flex items-center space-x-1">
                              <Award className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-brand-interactive" />
                              <span>{agent.services?.length || 0} services</span>
                            </span>
                            {agent.completedBookings && agent.completedBookings > 0 && (
                              <>
                                <span>•</span>
                                <span className="text-emerald-600 dark:text-emerald-400 font-black">
                                  {agent.completedBookings} completed
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Right / Bottom: Actions (Book Now primary + View Profile secondary) */}
                      <div className="w-full sm:w-auto shrink-0 flex sm:flex-col items-center justify-between sm:justify-center gap-2.5 sm:pl-4 sm:border-l sm:border-[#E9ECEF] sm:dark:border-[#262626] z-10 pt-1 sm:pt-0">
                        <button
                          onClick={() => navigate(`/agent/${agent.id}?book=true#services`)}
                          className="flex-[1.6] sm:flex-none sm:w-40 py-2.5 px-5 rounded-2xl bg-brand-interactive text-white font-bold text-xs hover:bg-brand-interactive/90 transition-all flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(108,53,166,0.34)] ring-1 ring-white/20 active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Book Now</span>
                        </button>
                        <Link
                          to={`/${agent.slug || agent.id}`}
                          className="flex-1 sm:flex-none sm:w-40 py-2.5 px-4 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05] text-[#5C556A] dark:text-[#A59EB5] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/[0.08] dark:hover:bg-white/[0.1] font-semibold text-xs transition-all flex items-center justify-center gap-1 active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          <span>View Profile</span>
                          <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                        </Link>
                      </div>
                    </motion.div>
                  ))
                ) : (
                  <div className="col-span-full py-16 sm:py-24 md:py-32 text-center bg-brand-background dark:bg-[#1A1A1A] rounded-3xl md:rounded-[4rem] border border-[#E9ECEF] dark:border-[#2D2D2D] p-8 shadow-lg">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 bg-brand-interactive/10 rounded-2xl flex items-center justify-center mx-auto mb-6 text-brand-interactive shadow-[0_0_20px_rgba(108,53,166,0.15)]">
                      <Search className="w-8 h-8 sm:w-10 sm:h-10" />
                    </div>
                    <h3 className="text-2xl sm:text-3xl font-bold mb-2">
                      {nearMeActive ? `No beauty agents within ${nearMeRadiusKm} km` : 'No Beauty Agents found'}
                    </h3>
                    <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#B0B0B0] max-w-md mx-auto mb-6">
                      {agents.length === 0
                        ? 'No beauty agents have registered yet.'
                        : nearMeActive
                          ? 'Try widening your distance range or view beauty agents across all locations.'
                          : 'Try refining your search terms or selecting another specialization.'}
                    </p>
                    {agents.length > 0 && (
                      <div className="flex flex-wrap items-center justify-center gap-3">
                        {nearMeActive && nearMeRadiusKm < NEAR_ME_MAX_KM && (
                          <button
                            type="button"
                            onClick={() => setNearMeRadiusKm(NEAR_ME_MAX_KM)}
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
                            setSelectedSpecialty('All');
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

        {/* Load More Button */}
        {hasMore && (
          <div ref={loadMoreRef} className="flex justify-center mt-6 sm:mt-10 mb-8 sm:mb-12">
            <motion.button
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                setVisibleCount(prev => prev + 10);
                setTimeout(() => {
                  if (loadMoreRef.current) {
                    loadMoreRef.current.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                  }
                }, 100);
              }}
              className="px-8 py-3.5 sm:px-10 sm:py-4 rounded-2xl bg-brand-background dark:bg-[#1A1A1A] hover:bg-brand-interactive hover:text-white dark:hover:bg-brand-interactive text-brand-interactive border-2 border-brand-interactive/30 hover:border-brand-interactive font-black text-xs sm:text-sm transition-all duration-300 flex items-center space-x-2.5 shadow-lg shadow-brand-interactive/10 hover:shadow-brand-interactive/25 cursor-pointer active:scale-95"
            >
              <span>Load More</span>
              <ChevronDown className="w-4 h-4 sm:w-5 sm:h-5 transition-transform duration-300" />
            </motion.button>
          </div>
        )}

        {/* Join CTA for Agents - Glassmorphic Spring Bounce Banner */}
        <motion.section
          initial={{ opacity: 0, y: 40, scale: 0.94 }}
          whileInView={{ opacity: 1, y: 0, scale: 1 }}
          viewport={{ once: true, amount: 0.25 }}
          transition={{
            type: "spring",
            stiffness: 260,
            damping: 18,
            mass: 0.8
          }}
          whileHover={{ y: -5, transition: { type: "spring", stiffness: 350, damping: 15 } }}
          className="group mt-8 sm:mt-12 p-6 sm:p-8 md:p-9 rounded-2xl sm:rounded-3xl text-white relative overflow-hidden bg-gradient-to-tr from-[#32104D]/90 via-[#6C35A6]/80 to-[#7E42BD]/75 dark:from-[#200A33]/90 dark:via-[#4D2477]/80 dark:to-[#6C35A6]/70 backdrop-blur-2xl border border-white/25 dark:border-white/15 shadow-[0_20px_50px_rgba(108,53,166,0.3)] dark:shadow-[0_25px_60px_rgba(0,0,0,0.6)]"
        >
          {/* Glass Specular Sheen & Frosted Reflections */}
          <div className="absolute inset-0 bg-gradient-to-br from-white/20 via-transparent to-black/30 pointer-events-none" />
          <div className="absolute -top-24 -right-24 w-72 h-72 bg-white/15 rounded-full blur-3xl pointer-events-none group-hover:scale-125 transition-transform duration-700" />
          <div className="absolute -bottom-20 -left-20 w-64 h-64 bg-brand-accent/25 rounded-full blur-3xl pointer-events-none" />

          {/* Left Side: Cutout Image shifted far to the left so the left edge clips off, pulling her face away from the text */}
          <div className="absolute left-0 bottom-0 top-0 w-1/2 flex items-end pointer-events-none z-0">
            <img
              src="/images/agent-earnings.png"
              alt="Beauty Agent Earnings"
              className="h-[92%] sm:h-full w-auto max-w-none object-contain object-bottom-left -translate-x-[36%] sm:-translate-x-[18%] md:-translate-x-[8%] filter drop-shadow-[0_14px_28px_rgba(0,0,0,0.4)] pointer-events-none select-none"
            />
          </div>

          {/* Dark Contrast Scrim / Frosted Shadow Overlay for Crystal-Clear Text Readability */}
          <div className="absolute inset-y-0 right-0 w-[80%] sm:w-[65%] md:w-[55%] bg-gradient-to-l from-[#180529]/95 via-[#220838]/85 to-transparent pointer-events-none z-[5]" />

          <div className="relative z-10 flex flex-row items-end justify-end">
            {/* Right Side: Text & CTA pushed cleanly to the far right with solid backdrop clarity */}
            <div className="w-[60%] sm:w-[52%] md:w-[48%] ml-auto flex flex-col justify-center pb-1 sm:pb-3 space-y-2 sm:space-y-3 pl-2 sm:pl-4">
              <div className="text-white/85 text-[11px] sm:text-xs font-semibold flex items-center gap-1.5">
                <Briefcase className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-brand-accent shrink-0" />
                <span>For Barbers & Beauty Agents</span>
              </div>

              <h2 className="text-base sm:text-xl md:text-2xl lg:text-3xl font-serif font-bold leading-tight drop-shadow-sm">
                Cut hair, braid, do nails, or makeup?
              </h2>

              <p className="text-[11px] sm:text-xs md:text-sm text-white/85 font-medium leading-snug sm:leading-relaxed drop-shadow-sm">
                Stop wasting hours answering DMs just to quote prices. Get booked by paying customers at your own rates, with guaranteed upfront payments sent straight to your bank account.
              </p>

              <div className="pt-1 sm:pt-2">
                <motion.div
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 400, damping: 15 }}
                >
                  <Link
                    to="/auth?mode=signup&role=agent"
                    className="inline-flex items-center justify-center py-2.5 px-3.5 sm:py-3.5 sm:px-6 bg-white/95 dark:bg-white text-brand-primary rounded-xl sm:rounded-2xl font-black text-[11px] sm:text-xs md:text-sm hover:bg-white transition-all shadow-md active:scale-95 text-center cursor-pointer"
                  >
                    <span>Register as a Beauty Agent</span>
                    <ArrowRight className="ml-1.5 sm:ml-2 w-3.5 h-3.5 sm:w-4 sm:h-4 text-brand-interactive shrink-0" />
                  </Link>
                </motion.div>
              </div>
            </div>
          </div>
        </motion.section>
      </div>

      {/* Booking Modal */}
      {selectedServiceForBooking && (
        <BookingModal
          service={selectedServiceForBooking}
          isOpen={isBookingModalOpen}
          onClose={() => setIsBookingModalOpen(false)}
        />
      )}
    </div>
  );
};

export default Agents;
