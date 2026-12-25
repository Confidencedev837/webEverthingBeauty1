import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import {
  Search,
  MapPin,
  LocateFixed,
  Star,
  Clock,
  Calendar,
  Calendar as CalendarIcon,
  ChevronRight,
  ChevronLeft,
  SlidersHorizontal,
  ArrowRight,
  ShieldCheck,
  BadgeCheck,
  Zap,
  Award,
  CheckCircle2,
  RefreshCw,
  AlertCircle,
  X,
  Compass,
  Tag,
  User,
  Bell,
  Phone
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Service, Agent, Booking, BookingStatus, UserRole, VerificationStatus } from '../types';
import { MOTION_SPRINGS } from '../components/motion/MotionPrimitives';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import { getServices, getAgents, getBookingsForUser, isVideoUrl, getCached } from '../services/supabaseService';
import { getCustomerHomeFilterState, setCustomerHomeFilterState } from '../services/navigationState';
import { searchServicesIntelligently, searchAgentsIntelligently } from '../services/intelligentSearch';
import { CANONICAL_SERVICE_CATEGORIES, canonicalizeCategory } from '../constants';
import { formatHumanDateTime } from '../services/dateFormatter';
import {
  Coordinates,
  NEAR_ME_DEFAULT_KM,
  NEAR_ME_RADIUS_OPTIONS,
  getDistanceKmToLocation,
  formatDistanceAndEta,
  resolveAreaCoordinates,
  requestOptInUserCoordinates,
} from '../services/locationDistance';
import ServiceCard from '../components/ServiceCard';
import BookingModal from '../components/BookingModal';
import Pagination from '../components/Pagination';
import StickyBookFAB from '../components/StickyBookFAB';
import IntelligentSearchBar from '../components/IntelligentSearchBar';
import CategoryDropdown from '../components/CategoryDropdown';
import UsernameTypewriter from '../components/UsernameTypewriter';
import HeroPsychologyTypewriter from '../components/HeroPsychologyTypewriter';

const QUICK_CATEGORIES = ['All', ...CANONICAL_SERVICE_CATEGORIES];

const CustomerHome: React.FC = () => {
  const { user, currentUser, role } = useAuth();
  const prefersReducedMotion = useReducedMotion();
  const { showSnackbar } = useSnackbar();
  const [nearMeActive, setNearMeActive] = useState(false);
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<number>(NEAR_ME_DEFAULT_KM);
  const [locatingNearMe, setLocatingNearMe] = useState(false);
  const [userCoords, setUserCoords] = useState<Coordinates | null>(null);
  const savedHomeFilters = useMemo(() => getCustomerHomeFilterState(), []);
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);
  const initialCachedAgents = useMemo(() => getCached<Agent[]>('agents:all'), []);

  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [userBookings, setUserBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !initialCachedServices && !initialCachedAgents);

  const [search, setSearch] = useState(savedHomeFilters?.search || '');
  const [selectedCategory, setSelectedCategory] = useState(savedHomeFilters?.category || 'All');
  const [currentPage, setCurrentPage] = useState(savedHomeFilters?.page || 1);
  const ITEMS_PER_PAGE = 6;

  useEffect(() => {
    setCustomerHomeFilterState({
      search,
      category: selectedCategory,
      page: currentPage,
    });
  }, [search, selectedCategory, currentPage]);

  const [selectedServiceForBooking, setSelectedServiceForBooking] = useState<Service | null>(null);
  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);

  const quickStripRef = useRef<HTMLDivElement>(null);

  const loadData = async () => {
    if (services.length === 0 && agents.length === 0) {
      setLoading(true);
    }
    const [servicesRes, agentsRes, bookingsRes] = await Promise.all([
      getServices(),
      getAgents(),
      user ? getBookingsForUser(user.id, 'customer') : Promise.resolve({ data: [] })
    ]);

    if (servicesRes.data) setServices(servicesRes.data);
    if (agentsRes.data) setAgents(agentsRes.data);
    if (bookingsRes.data) setUserBookings(bookingsRes.data);
    setLoading(false);
  };

  useEffect(() => {
    loadData();
  }, [user]);

  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const firstName = currentUser?.name?.split(' ')[0] || 'Friend';
  const userLocation = currentUser?.address || 'Lagos, Nigeria';

  const navigate = useNavigate();
  const [searchTab, setSearchTab] = useState<'all' | 'services' | 'specialists'>('all');

  const upcomingBooking = useMemo(() => {
    return userBookings.find(
      b => b.status === BookingStatus.PENDING || b.status === BookingStatus.CONFIRMED
    );
  }, [userBookings]);

  const assignedAgent = useMemo(() => {
    if (!upcomingBooking) return null;
    return agents.find(a => a.id === upcomingBooking.agentId) || null;
  }, [upcomingBooking, agents]);

  const isSearchActive = search.trim().length > 0;

  const intelligentResult = useMemo(() => {
    if (isSearchActive) {
      return searchServicesIntelligently(services, search);
    }
    const matched = services.filter(service => {
      if (selectedCategory === 'All') return true;
      const canonical = canonicalizeCategory(service.category);
      return canonical === selectedCategory;
    });
    return {
      matches: matched,
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [] as string[],
      message: null as string | null
    };
  }, [services, search, isSearchActive, selectedCategory]);

  const filteredServices = useMemo(() => {
    const base = intelligentResult.matches;
    if (!nearMeActive || !userCoords) return base;
    return base
      .filter((s) => {
        const dist = getDistanceKmToLocation(userCoords, s.agentLocation);
        return dist !== null && dist <= nearMeRadiusKm;
      })
      .sort((a, b) => {
        const da = getDistanceKmToLocation(userCoords, a.agentLocation) ?? 9999;
        const db = getDistanceKmToLocation(userCoords, b.agentLocation) ?? 9999;
        return da - db;
      });
  }, [intelligentResult.matches, nearMeActive, userCoords, nearMeRadiusKm]);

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

  const intelligentAgentsResult = useMemo(() => {
    if (isSearchActive) {
      return searchAgentsIntelligently(agents, search);
    }
    return {
      matches: [] as Agent[],
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [] as string[],
      message: null as string | null
    };
  }, [agents, search, isSearchActive]);

  const filteredAgents = intelligentAgentsResult.matches;

  const paginatedServices = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return filteredServices.slice(start, start + ITEMS_PER_PAGE);
  }, [filteredServices, currentPage]);

  const totalPages = Math.ceil(filteredServices.length / ITEMS_PER_PAGE) || 1;

  const topAgents = useMemo(() => {
    let list = [...agents];
    if (nearMeActive && userCoords) {
      list = list
        .filter((a) => {
          const dist = getDistanceKmToLocation(userCoords, a.location);
          return dist !== null && dist <= nearMeRadiusKm;
        })
        .sort((a, b) => {
          const da = getDistanceKmToLocation(userCoords, a.location) ?? 9999;
          const db = getDistanceKmToLocation(userCoords, b.location) ?? 9999;
          return da - db;
        });
      return list.slice(0, 6);
    }
    return list.sort((a, b) => (b.rating || 5) - (a.rating || 5)).slice(0, 6);
  }, [agents, nearMeActive, userCoords, nearMeRadiusKm]);

  const lastCompletedBooking = useMemo(() => {
    return (
      userBookings.find(
        (b) => b.status === BookingStatus.COMPLETED && Boolean(b.serviceId)
      ) || null
    );
  }, [userBookings]);

  const handleBookSpecialist = (agent: Agent) => {
    navigate(`/${agent.slug || agent.id}?book=true#services`);
  };

  // Horizontal Quick Strip scroll helper
  const scrollQuickStrip = (direction: 'left' | 'right') => {
    if (quickStripRef.current) {
      const offset = direction === 'left' ? -340 : 340;
      quickStripRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  const handleBookService = (service: Service) => {
    navigate(`/book/${service.id}`);
  };

  const handleBookingSuccess = () => {
    setIsBookingModalOpen(false);
    // Reload bookings so active banner reflects the new booking
    if (user) {
      getBookingsForUser(user.id, 'customer').then(res => {
        if (res.data) setUserBookings(res.data);
      });
    }
  };

  return (
    <div className="pt-20 sm:pt-24 pb-28 min-h-screen bg-brand-surface dark:bg-[#0D0D0D] transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">

        {/* --- 1. WELCOME HERO & SEARCH BAR --- */}
        <section className="pt-4 pb-6 sm:pb-10">
          <div className="mb-5 sm:mb-6">
            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-serif font-black text-[#1A1A1A] dark:text-white tracking-tight min-h-[3.2rem] sm:min-h-[3.8rem] flex items-center">
              <HeroPsychologyTypewriter
                greeting={greeting}
                userName={firstName}
                onSelectPrompt={(category) => {
                  if (category) {
                    setSelectedCategory(category);
                    setCurrentPage(1);
                    window.scrollTo({ top: 480, behavior: 'smooth' });
                  }
                }}
              />
            </h1>
            <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] mt-1">
              Braids, glam, nails, and grooming — brought to your door in {userLocation}.
            </p>
          </div>

          {/* Centered Search Bar with generous padding & multi-layer depth */}
          <div className="pt-2 pb-1 px-3 sm:px-4">
            <IntelligentSearchBar
              value={search}
              onChange={(val) => {
                setSearch(val);
                setCurrentPage(1);
              }}
              services={services}
              agents={agents}
              placeholder="Search by hair, makeup glam, lash tech, barber, or pro name..."
            />

            {/* Prominent Above-the-Fold Near Me Control (10–40 km) */}
            {role !== UserRole.AGENT && (
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleNearMe()}
                  disabled={locatingNearMe}
                  className={`min-h-[44px] px-5 py-2 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all active:scale-95 cursor-pointer border shadow-sm ${nearMeActive
                    ? 'bg-brand-interactive text-white border-brand-interactive shadow-[0_8px_20px_rgba(108,53,166,0.32)]'
                    : 'bg-white dark:bg-[#1A1A1A] text-brand-primary dark:text-white border-brand-interactive/30 hover:border-brand-interactive hover:bg-brand-interactive/[0.06]'
                    }`}
                >
                  <LocateFixed className={`w-4 h-4 text-brand-interactive ${nearMeActive ? '!text-white' : ''} ${locatingNearMe ? 'animate-spin' : ''}`} />
                  <span>
                    {locatingNearMe
                      ? 'Finding services nearest to you...'
                      : nearMeActive
                        ? `Nearest to You (${nearMeRadiusKm} km)`
                        : 'Find Services Nearest to Me'}
                  </span>
                  {nearMeActive && <X className="w-3.5 h-3.5 opacity-85" />}
                </button>

                {nearMeActive && (
                  <LayoutGroup id="cust-home-radius">
                    <div
                      role="group"
                      aria-label="Distance range"
                      className="inline-flex items-center gap-1 p-1 rounded-full bg-white dark:bg-[#1A1A1A] border border-brand-interactive/25 shadow-sm"
                    >
                      {NEAR_ME_RADIUS_OPTIONS.map((km) => {
                        const selected = nearMeRadiusKm === km;
                        return (
                          <button
                            key={km}
                            type="button"
                            onClick={() => {
                              setNearMeRadiusKm(km);
                              setCurrentPage(1);
                            }}
                            className={`relative min-h-[34px] px-3 rounded-full text-xs font-bold transition-colors active:scale-95 cursor-pointer ${selected
                              ? 'text-white'
                              : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive'
                              }`}
                          >
                            {selected && (
                              <motion.span
                                layoutId="cust-home-radius-pill"
                                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                                className="absolute inset-0 rounded-full bg-brand-interactive"
                                aria-hidden="true"
                              />
                            )}
                            <span className="relative z-10">{km} km</span>
                          </button>
                        );
                      })}
                    </div>
                  </LayoutGroup>
                )}
              </div>
            )}

            {isSearchActive && (
              <motion.div
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                className="flex items-center justify-between px-2 max-w-2xl mx-auto mt-3"
              >
                <div className="flex items-center space-x-2 text-xs font-bold text-[#6C757D] dark:text-[#A0A0A0]">
                  <span className="w-2 h-2 rounded-full bg-brand-interactive animate-ping" />
                  <span>
                    {intelligentResult.isFallback ? (
                      <>
                        Related recommendations for <span className="text-[#1A1A1A] dark:text-white font-black">"{search}"</span>
                      </>
                    ) : (
                      <>
                        <span className="text-brand-interactive font-black">{filteredServices.length}</span> live services found for{' '}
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
                  <span>Clear search</span>
                </button>
              </motion.div>
            )}
          </div>
        </section>

        {isSearchActive ? (
          /* =========================================================================
             X / LINKEDIN STYLE SOCIAL UNIFIED SEARCH FEED
             Direct Booking Focused • Instant 1-Tap Booking • Services & Agents Tabs
             ========================================================================= */
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.2 }}
            className="mb-16"
          >
            {/* 1. Search Result Metrics & Quick Clear */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6 p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#161616] border border-[#E2E8F0] dark:border-[#262626] shadow-sm">
              <div className="flex items-center space-x-2.5 text-xs sm:text-sm font-bold text-[#6C757D] dark:text-[#A0A0A0]">
                <span className="w-2.5 h-2.5 rounded-full bg-brand-interactive animate-ping shrink-0" />
                <span>
                  {intelligentResult.isFallback ? (
                    <>
                      Related recommendations for <span className="text-[#1A1A1A] dark:text-white font-black">"{search}"</span>
                    </>
                  ) : (
                    <>
                      <span className="text-brand-interactive font-black">{filteredServices.length}</span> Services and{' '}
                      <span className="text-brand-interactive font-black">{filteredAgents.length}</span> Beauty Agents found for{' '}
                      <span className="text-[#1A1A1A] dark:text-white font-black">"{search}"</span>
                    </>
                  )}
                </span>
              </div>
              <button
                onClick={() => setSearch('')}
                className="text-xs font-black text-brand-interactive hover:underline flex items-center space-x-1.5 cursor-pointer bg-brand-interactive/10 px-3.5 py-2 rounded-xl transition-all active:scale-95 self-start sm:self-auto shrink-0"
              >
                <X className="w-3.5 h-3.5" />
                <span>Clear & show home</span>
              </button>
            </div>

            {/* 2. Social-Style Segmented Navigation (X / LinkedIn style) */}
            <div className="flex items-center space-x-2 border-b border-[#E9ECEF] dark:border-[#262626] pb-3 mb-8 overflow-x-auto no-scrollbar">
              <button
                onClick={() => setSearchTab('all')}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center space-x-2 whitespace-nowrap ${searchTab === 'all'
                  ? 'bg-brand-interactive text-white shadow-md shadow-brand-interactive/20 font-black'
                  : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
              >
                <span>All Results</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${searchTab === 'all' ? 'bg-white/20 text-white' : 'bg-black/5 dark:bg-white/10 text-[#6C757D] dark:text-[#AAA]'
                  }`}>
                  {filteredServices.length + filteredAgents.length}
                </span>
              </button>

              <button
                onClick={() => setSearchTab('services')}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center space-x-2 whitespace-nowrap ${searchTab === 'services'
                  ? 'bg-brand-interactive text-white shadow-md shadow-brand-interactive/20 font-black'
                  : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
              >
                <span>Services</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${searchTab === 'services' ? 'bg-white/20 text-white' : 'bg-black/5 dark:bg-white/10 text-[#6C757D] dark:text-[#AAA]'
                  }`}>
                  {filteredServices.length}
                </span>
              </button>

              <button
                onClick={() => setSearchTab('specialists')}
                className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-all cursor-pointer flex items-center space-x-2 whitespace-nowrap ${searchTab === 'specialists'
                  ? 'bg-brand-interactive text-white shadow-md shadow-brand-interactive/20 font-black'
                  : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/5'
                  }`}
              >
                <span>Beauty Agents</span>
                <span className={`px-2 py-0.5 rounded-lg text-[10px] font-black ${searchTab === 'specialists' ? 'bg-white/20 text-white' : 'bg-black/5 dark:bg-white/10 text-[#6C757D] dark:text-[#AAA]'
                  }`}>
                  {filteredAgents.length}
                </span>
              </button>
            </div>

            {/* 3. Intelligent Zero-Dead-End Fallback Banner */}
            {intelligentResult.isFallback && (
              <div className="mb-8 p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#161616] border border-brand-interactive/30 shadow-[0_4px_20px_rgba(108,53,166,0.1)] max-w-3xl mx-auto">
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
                    <span className="text-[11px] font-black uppercase tracking-wider text-[#6C757D] dark:text-[#888] block mb-2">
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
              </div>
            )}

            {/* 4. Tab Views */}
            {/* --- TAB: ALL --- */}
            {searchTab === 'all' && (
              <div className="space-y-12">
                {/* Specialists Section */}
                {filteredAgents.length > 0 && (
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <span className="text-[10px] font-black uppercase tracking-wider text-brand-interactive block">Verified Beauty Agents</span>
                        <h3 className="text-lg sm:text-xl font-serif font-black text-[#1A1A1A] dark:text-white">
                          Matching Beauty Agents ({filteredAgents.length})
                        </h3>
                      </div>
                      {filteredAgents.length > 2 && (
                        <button
                          onClick={() => setSearchTab('specialists')}
                          className="text-xs font-bold text-brand-interactive hover:underline flex items-center space-x-1 cursor-pointer"
                        >
                          <span>See all {filteredAgents.length}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredAgents.slice(0, 4).map((agent) => (
                        <div
                          key={agent.id}
                          className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E9ECEF] dark:border-[#262626] hover:border-brand-interactive/40 transition-all shadow-sm hover:shadow-md flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 relative overflow-hidden group"
                        >
                          {/* Translucent Banner Backdrop in that 15% sweet spot */}
                          {agent.banner && agent.banner.trim() !== '' && (
                            <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none z-0">
                              <img
                                src={agent.banner}
                                alt=""
                                className="w-full h-full object-cover opacity-15 dark:opacity-15 filter blur-[0.5px] scale-105 group-hover:scale-110 transition-transform duration-700"
                                onError={(e) => { e.currentTarget.style.display = 'none'; }}
                              />
                              <div className="absolute inset-0 bg-gradient-to-r from-white/96 via-white/92 to-white/98 dark:from-[#161616]/96 dark:via-[#161616]/92 dark:to-[#161616]/98 backdrop-blur-[1px]" />
                            </div>
                          )}

                          <div className="flex items-center space-x-3.5 min-w-0 relative z-10">
                            {/* Round circle avatar with brand Instagram gradient ring */}
                            <div className="relative shrink-0 aspect-square">
                              <div className="w-14 h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm shrink-0">
                                <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                                  <div className="w-full h-full rounded-full overflow-hidden aspect-square">
                                    <img
                                      src={agent.image || agent.avatar || `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${agent.name.slice(0, 2).toUpperCase()}</text></svg>`)}`}
                                      alt={agent.name}
                                      className="w-full h-full rounded-full object-cover object-center block"
                                    />
                                  </div>
                                </div>
                              </div>
                            </div>
                            <div className="min-w-0">
                              <h4 className="font-bold text-sm sm:text-base text-[#1A1A1A] dark:text-white flex items-center gap-1 min-w-0">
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
                              </h4>
                              <p className="text-xs text-brand-interactive font-medium truncate">
                                {agent.specialty}
                              </p>
                              <div className="flex items-center space-x-2 text-[11px] text-[#6C757D] dark:text-[#888] mt-0.5">
                                <div className="flex items-center font-bold text-amber-500">
                                  <Star className="w-3 h-3 fill-current mr-0.5" />
                                  <span>{(agent.rating ?? 5.0).toFixed(1)}</span>
                                </div>
                                <span>•</span>
                                <span className="flex items-center truncate">
                                  <MapPin className="w-3 h-3 mr-0.5" />
                                  {agent.location || 'Nigeria'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center space-x-2 w-full sm:w-auto shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-[#E9ECEF] dark:border-[#222] relative z-10">
                            <button
                              onClick={() => handleBookSpecialist(agent)}
                              className="flex-1 sm:flex-none px-5 py-2.5 rounded-full bg-brand-interactive text-white text-xs font-black shadow-md shadow-brand-interactive/20 hover:bg-brand-interactive/90 active:scale-95 transition-all cursor-pointer whitespace-nowrap flex items-center justify-center space-x-1.5"
                            >
                              <Calendar className="w-3.5 h-3.5" />
                              <span>Book Now</span>
                            </button>
                            <Link
                              to={`/${agent.slug || agent.id}`}
                              className="px-5 py-2.5 rounded-full border border-brand-interactive/40 dark:border-brand-accent/40 text-brand-interactive dark:text-brand-accent hover:bg-brand-interactive hover:text-white hover:border-brand-interactive text-xs font-bold active:scale-95 transition-all text-center whitespace-nowrap"
                            >
                              View Profile
                            </Link>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Services Section */}
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-brand-interactive block">Bookable Treatments</span>
                      <h3 className="text-lg sm:text-xl font-serif font-black text-[#1A1A1A] dark:text-white">
                        Available Services ({filteredServices.length})
                      </h3>
                    </div>
                  </div>

                  {filteredServices.length > 0 ? (
                    <LayoutGroup id="cust-home-all-services">
                      <motion.div layout className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                        {filteredServices.map((service, index) => (
                          <motion.div
                            key={service.id}
                            layout="position"
                            transition={MOTION_SPRINGS.gentle}
                          >
                            <ServiceCard
                              service={service}
                              index={index}
                              onBook={handleBookService}
                            />
                          </motion.div>
                        ))}
                      </motion.div>
                    </LayoutGroup>
                  ) : (
                    <div className="text-center py-12 bg-white dark:bg-[#161616] rounded-3xl border border-[#E9ECEF] dark:border-[#262626]">
                      <p className="text-sm text-[#6C757D]">No matching service treatments found.</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* --- TAB: SERVICES ONLY --- */}
            {searchTab === 'services' && (
              <div>
                {filteredServices.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                    {filteredServices.map((service, index) => (
                      <ServiceCard
                        key={service.id}
                        service={service}
                        index={index}
                        onBook={handleBookService}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 bg-white dark:bg-[#161616] rounded-3xl border border-[#E9ECEF] dark:border-[#262626]">
                    <p className="text-sm text-[#6C757D]">No services found matching "{search}".</p>
                  </div>
                )}
              </div>
            )}

            {/* --- TAB: SPECIALISTS ONLY --- */}
            {searchTab === 'specialists' && (
              <div>
                {filteredAgents.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {filteredAgents.map((agent) => (
                      <div
                        key={agent.id}
                        className="p-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E9ECEF] dark:border-[#262626] hover:border-brand-interactive/40 transition-all shadow-sm flex flex-col justify-between relative overflow-hidden group"
                      >
                        {/* Translucent Banner Backdrop at 15% */}
                        {agent.banner && agent.banner.trim() !== '' && (
                          <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none z-0">
                            <img
                              src={agent.banner}
                              alt=""
                              className="w-full h-full object-cover opacity-15 dark:opacity-15 filter blur-[0.5px] scale-105 group-hover:scale-110 transition-transform duration-700"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-b from-white/96 via-white/92 to-white/98 dark:from-[#161616]/96 dark:via-[#161616]/92 dark:to-[#161616]/98 backdrop-blur-[1px]" />
                          </div>
                        )}

                        <div className="flex items-start space-x-3.5 mb-4 relative z-10">
                          {/* Round circle avatar with brand Instagram gradient ring */}
                          <div className="relative shrink-0 aspect-square">
                            <div className="w-14 h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm shrink-0">
                              <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                                <div className="w-full h-full rounded-full overflow-hidden aspect-square">
                                  <img
                                    src={agent.image || agent.avatar || `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${agent.name.slice(0, 2).toUpperCase()}</text></svg>`)}`}
                                    alt={agent.name}
                                    className="w-full h-full rounded-full object-cover object-center block"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-bold text-base text-[#1A1A1A] dark:text-white flex items-center gap-1 min-w-0">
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
                              </h4>
                              <div className="flex items-center text-xs font-black text-amber-500">
                                <Star className="w-3.5 h-3.5 fill-current mr-0.5" />
                                <span>{(agent.rating ?? 5.0).toFixed(1)}</span>
                              </div>
                            </div>
                            <div className="text-xs text-brand-interactive font-medium truncate">
                              {agent.specialty}
                            </div>
                            <div className="flex items-center space-x-2 text-[11px] text-[#6C757D] dark:text-[#888] mt-1">
                              <span className="flex items-center">
                                <MapPin className="w-3 h-3 mr-0.5" />
                                {agent.location || 'Nigeria'}
                              </span>
                              <span>•</span>
                              <span>{agent.experience || 3}+ yrs exp</span>
                            </div>
                          </div>
                        </div>

                        {agent.bio && (
                          <p className="text-xs text-[#6C757D] dark:text-[#A0A0A0] line-clamp-2 mb-4 relative z-10">
                            {agent.bio}
                          </p>
                        )}

                        <div className="pt-3 border-t border-[#E9ECEF] dark:border-[#222] flex items-center justify-between gap-3 relative z-10">
                          <Link
                            to={`/${agent.slug || agent.id}`}
                            className="px-3.5 py-2.5 rounded-2xl text-xs font-semibold text-[#6C757D] dark:text-[#9E9AA8] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition-all whitespace-nowrap"
                          >
                            View Portfolio
                          </Link>

                          <button
                            onClick={() => handleBookSpecialist(agent)}
                            className="flex-1 py-2.5 px-5 rounded-2xl bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold shadow-[0_8px_22px_rgba(108,53,166,0.36)] ring-1 ring-white/20 active:scale-95 transition-all cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Book Now</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-16 bg-white dark:bg-[#161616] rounded-3xl border border-[#E9ECEF] dark:border-[#262626]">
                    <p className="text-sm text-[#6C757D]">No beauty agents found matching "{search}".</p>
                  </div>
                )}
              </div>
            )}
          </motion.div>
        ) : (
          /* =========================================================================
             STANDARD HOME SECTIONS (Rendered when no search is active)
             ========================================================================= */
          <>
            {/* --- 2. UPCOMING BOOKING BANNER (Bolt-Style Dispatch Alert) --- */}
            {(upcomingBooking || (typeof window !== 'undefined' && window.location.search.includes('previewBooking'))) && (() => {
              const booking = upcomingBooking || {
                id: 'preview-bolt-1',
                serviceId: 'srv-1',
                serviceName: 'Knotless Box Braids (Waist Length)',
                serviceImage: 'https://images.unsplash.com/photo-1522335789203-aabd1fc54bc9?q=80&w=600',
                customerId: 'cust-1',
                customerName: 'Chiamaka',
                customerAvatar: '',
                customerPhone: '+2348012345678',
                agentId: 'agent-1',
                agentName: 'Chioma Okafor',
                agentAvatar: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?q=80&w=400',
                date: 'Saturday, Oct 18',
                time: '2:30 PM',
                price: 25000,
                status: BookingStatus.CONFIRMED,
                address: '14 Admiralty Way, Lekki Phase 1, Lagos',
                notes: 'Please buzz apartment 4B at the gate.',
                createdAt: new Date().toISOString()
              };

              const agentInfo = assignedAgent || (booking.agentName ? {
                id: booking.agentId,
                name: booking.agentName,
                avatar: booking.agentAvatar,
                rating: 4.9,
                reviewsCount: 38,
                specialty: 'Master Braider & Stylist',
                phone: booking.customerPhone
              } : null);

              return (
                <motion.section
                  initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="mb-10 py-5 px-4 sm:px-6 rounded-3xl bg-white dark:bg-[#16141F] border border-[#E6DCF3] dark:border-white/[0.08] shadow-[0_12px_32px_-12px_rgba(50,16,77,0.12)] relative overflow-hidden"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-brand-interactive to-brand-accent"
                  />

                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 sm:gap-4 min-w-0">
                      <div className="w-20 sm:w-24 aspect-[4/3] rounded-2xl overflow-hidden bg-brand-surface dark:bg-[#201D29] shrink-0">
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
                              (agentInfo as any)?.avatar ||
                              (agentInfo as any)?.image ||
                              booking.agentAvatar ||
                              `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${((agentInfo as any)?.name || booking.agentName || 'EB').slice(0, 2).toUpperCase()}</text></svg>`)}`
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

                    <Link
                      to="/dashboard"
                      className="shrink-0 min-h-[42px] px-5 py-2 bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs sm:text-sm font-bold rounded-full transition-all inline-flex items-center justify-center gap-1.5 shadow-sm active:scale-95"
                    >
                      <span>Manage Visit</span>
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                </motion.section>
              );
            })()}

            {/* --- 2B. SMART BOOK-AGAIN SHORTCUT (Returning clients with no active upcoming visit) --- */}
            {!upcomingBooking && lastCompletedBooking && role !== UserRole.AGENT && (
              <motion.section
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="mb-8 py-3.5 px-4 sm:px-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E5DCF2] dark:border-white/[0.08] shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {lastCompletedBooking.serviceImage ? (
                    <img
                      src={lastCompletedBooking.serviceImage}
                      alt={lastCompletedBooking.serviceName}
                      className="w-12 h-9 aspect-[4/3] rounded-xl object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-9 rounded-xl bg-brand-interactive/12 text-brand-interactive font-bold text-xs flex items-center justify-center shrink-0">
                      {lastCompletedBooking.serviceName.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-[#191521] dark:text-white truncate">
                      Ready for {lastCompletedBooking.serviceName} again?
                    </p>
                    <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate">
                      with {lastCompletedBooking.agentName} · ₦{Math.round(lastCompletedBooking.price || 0).toLocaleString()}
                    </p>
                  </div>
                </div>
                <Link
                  to={`/book/${lastCompletedBooking.serviceId}`}
                  className="shrink-0 min-h-[40px] px-5 py-2 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-all active:scale-95"
                >
                  <span>Book Again</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </motion.section>
            )}

            {/* --- 3. SPECIALISTS NEAR YOU (Immediately reacts to Near Me) --- */}
            <motion.section
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{ type: 'spring', stiffness: 340, damping: 30 }}
              className="mb-12"
            >
              <div className="flex items-center justify-between gap-3 mb-4">
                <h2 className="text-lg sm:text-2xl font-serif font-black text-[#1A1A1A] dark:text-white">
                  {nearMeActive ? `Beauty Agents Within ${nearMeRadiusKm} km` : 'Beauty Agents Near You'}
                </h2>
                <Link
                  to="/agents?all=true"
                  className="text-xs font-bold text-brand-interactive hover:underline inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap"
                >
                  <span>View all</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              {topAgents.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
                  {topAgents.map((agent, agentIdx) => {
                    const distKm =
                      nearMeActive && userCoords
                        ? getDistanceKmToLocation(userCoords, agent.location)
                        : null;
                    return (
                      <motion.div
                        key={agent.id}
                        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 16, scale: 0.98 }}
                        whileInView={{ opacity: 1, y: 0, scale: 1 }}
                        viewport={{ once: true, amount: 0.15 }}
                        transition={{ type: 'spring', stiffness: 360, damping: 28, delay: Math.min(agentIdx * 0.05, 0.25) }}
                        whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                        className="p-4 sm:p-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E9ECEF] dark:border-[#2D2D2D] hover:border-brand-interactive/40 transition-colors shadow-sm flex flex-col justify-between relative overflow-hidden group"
                      >
                        {/* Translucent Banner Backdrop */}
                        <div className="absolute inset-0 rounded-3xl overflow-hidden pointer-events-none z-0">
                          {agent.banner && agent.banner.trim() !== '' ? (
                            <img
                              src={agent.banner}
                              alt=""
                              className="w-full h-full object-cover opacity-15 dark:opacity-15 filter blur-[0.5px] scale-105 group-hover:scale-110 transition-transform duration-700"
                              onError={(e) => { e.currentTarget.style.display = 'none'; }}
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-r from-brand-interactive/10 via-purple-500/5 to-transparent" />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-b from-white/96 via-white/92 to-white/98 dark:from-[#161616]/96 dark:via-[#161616]/92 dark:to-[#161616]/98 backdrop-blur-[1px]" />
                        </div>

                        <div className="flex items-start space-x-3.5 relative z-10">
                          <div className="relative shrink-0 aspect-square">
                            <div className="w-14 h-14 aspect-square rounded-full p-[2px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-sm shrink-0">
                              <div className="w-full h-full p-0.5 bg-white dark:bg-[#161616] rounded-full aspect-square">
                                <div className="w-full h-full rounded-full overflow-hidden aspect-square">
                                  <img
                                    src={agent.image || agent.avatar || `data:image/svg+xml;base64,${btoa(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${agent.name.slice(0, 2).toUpperCase()}</text></svg>`)}`}
                                    alt={agent.name}
                                    className="w-full h-full rounded-full object-cover object-center block"
                                  />
                                </div>
                              </div>
                            </div>
                          </div>

                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-2">
                              <h4 className="font-bold text-[15px] sm:text-base text-[#1A1A1A] dark:text-white flex items-center gap-1 min-w-0">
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
                              </h4>
                              <div className="flex items-center text-xs font-bold text-amber-500 shrink-0">
                                <Star className="w-3.5 h-3.5 fill-current mr-0.5" />
                                <span>{(agent.rating ?? 5.0).toFixed(1)}</span>
                              </div>
                            </div>
                            <div className="text-xs text-brand-interactive font-medium truncate">
                              {agent.specialty}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-1.5 text-[11px] text-[#6C757D] dark:text-[#888] mt-1">
                              <span className="flex items-center truncate">
                                <MapPin className="w-3 h-3 mr-0.5 shrink-0" />
                                <span className="truncate">{agent.location || 'Lagos'}</span>
                              </span>
                              {distKm !== null ? (
                                <span className="font-semibold text-brand-interactive dark:text-brand-accent">
                                  · {formatDistanceAndEta(distKm)}
                                </span>
                              ) : (
                                <>
                                  <span className="shrink-0">·</span>
                                  <span className="shrink-0">{agent.experience || 3}+ yrs exp</span>
                                </>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-4 pt-3 border-t border-[#E9ECEF] dark:border-[#262626] flex items-center justify-between gap-2.5 relative z-10">
                          <Link
                            to={`/${agent.slug || agent.id}`}
                            className="px-3.5 py-2 rounded-full text-xs font-semibold text-[#6C757D] dark:text-[#9E9AA8] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/[0.04] dark:hover:bg-white/[0.06] active:scale-95 transition-all whitespace-nowrap"
                          >
                            View Portfolio
                          </Link>

                          <button
                            type="button"
                            onClick={() => handleBookSpecialist(agent)}
                            className="flex-1 py-2.5 px-5 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold active:scale-95 transition-all cursor-pointer shadow-[0_8px_20px_rgba(108,53,166,0.32)] flex items-center justify-center gap-1.5 whitespace-nowrap"
                          >
                            <Calendar className="w-3.5 h-3.5" />
                            <span>Book Now</span>
                          </button>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-10 px-5 rounded-3xl bg-white dark:bg-[#161616] border border-[#E5DCF2] dark:border-white/[0.08] text-center space-y-3">
                  <p className="text-sm font-bold text-[#1A1A1A] dark:text-white">
                    No beauty agents found within {nearMeRadiusKm} km yet
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {nearMeRadiusKm < 40 && (
                      <button
                        type="button"
                        onClick={() => setNearMeRadiusKm(40)}
                        className="px-4 py-2 rounded-full bg-brand-interactive text-white text-xs font-bold cursor-pointer active:scale-95 transition-transform"
                      >
                        Widen to 40 km
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setNearMeActive(false)}
                      className="px-4 py-2 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-xs font-bold text-[#1A1A1A] dark:text-white cursor-pointer active:scale-95 transition-transform"
                    >
                      Show All Areas
                    </button>
                  </div>
                </div>
              )}
            </motion.section>

            {/* --- 4. UNIFIED SERVICES FEED (With Animated Category Dropdown) --- */}
            <section>
              <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
                <h2 className="text-lg sm:text-2xl font-serif font-black text-[#1A1A1A] dark:text-white">
                  {nearMeActive ? `Services Within ${nearMeRadiusKm} km` : 'Services You Can Book'}
                </h2>
                <CategoryDropdown
                  categories={QUICK_CATEGORIES}
                  selected={selectedCategory}
                  label="Category"
                  onSelect={(cat) => {
                    setSelectedCategory(cat);
                    setCurrentPage(1);
                  }}
                />
              </div>

              {loading ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <div
                      key={i}
                      className="h-80 rounded-3xl bg-gray-200 dark:bg-gray-800 animate-pulse"
                    />
                  ))}
                </div>
              ) : paginatedServices.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  {paginatedServices.map((service, index) => {
                    const distKm =
                      nearMeActive && userCoords
                        ? getDistanceKmToLocation(userCoords, service.agentLocation)
                        : null;
                    return (
                      <ServiceCard
                        key={service.id}
                        service={service}
                        index={index}
                        onBook={handleBookService}
                        distanceLabel={distKm !== null ? formatDistanceAndEta(distKm) : undefined}
                      />
                    );
                  })}
                </div>
              ) : (
                <div className="text-center py-16 bg-white dark:bg-[#141414] rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-xl">
                  <div className="w-12 h-12 rounded-2xl bg-brand-interactive/10 text-brand-interactive flex items-center justify-center mx-auto mb-3 shadow-[0_0_15px_rgba(108,53,166,0.2)]">
                    <Search className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-lg text-[#1A1A1A] dark:text-white mb-1">
                    No services found
                  </h3>
                  <p className="text-xs text-[#6C757D] max-w-sm mx-auto mb-4">
                    We couldn't find any services matching "{search}". Try searching for hair, nails, or lashes.
                  </p>
                  <button
                    onClick={() => {
                      setSearch('');
                      setSelectedCategory('All');
                    }}
                    className="px-4 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Reset Search
                  </button>
                </div>
              )}

              {/* Tactile Pagination Component */}
              {totalPages > 1 && (
                <Pagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={(page) => {
                    setCurrentPage(page);
                    window.scrollTo({ top: 400, behavior: 'smooth' });
                  }}
                />
              )}
            </section>
          </>
        )}

      </div>

      {/* --- 7. STICKY "BOOK NOW" FAB --- */}
      <StickyBookFAB
        services={services}
        onSelectService={handleBookService}
      />

      {/* --- 8. BOOKING MODAL ON HOME --- */}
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

export default CustomerHome;
