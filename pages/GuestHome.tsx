import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Users, CheckCircle, Star, Search, Calendar, ChevronRight, ArrowRight, Shield, ShieldCheck, MapPin, Camera, Zap, TrendingUp } from 'lucide-react';
import StatBlock from '../components/StatBlock';
import {
  OrganicHeroBlob,
  ParallaxLayer,
  MOTION_EASINGS,
} from '../components/motion/MotionPrimitives';
import ServiceCard from '../components/ServiceCard';
import Typewriter, { TypewriterPhrase } from '../components/Typewriter';
import InstallAppSection from '../components/InstallAppSection';
import {
  getPlatformMetrics,
  getServices,
  getAgents,
  getCached,
  PlatformMetrics
} from '../services/supabaseService';
import { getOptimizedImageUrl, getInitialsSvg } from '../services/imageOptimizer';
import { CANONICAL_SERVICE_CATEGORIES, canonicalizeCategory } from '../constants';
import { Agent, Service, VerificationStatus } from '../types';

/**
 * Drop a hosted MP4/WebM URL (or place a file in /public, e.g. '/hero-loop.mp4')
 * here whenever ready to replace the hero photo slideshow with a silent,
 * controls-free looping background video. Falls back automatically to HERO_IMAGES
 * when empty, when video fails to load, or when reduced motion is preferred.
 */
const HERO_BACKGROUND_VIDEO_URL = '';

const HERO_IMAGES = [
  'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=1200&q=75',
  'https://images.unsplash.com/photo-1622286342621-4bd786c2447c?auto=format&fit=crop&w=1200&q=75',
  'https://images.unsplash.com/photo-1512496015851-a90fb38ba796?auto=format&fit=crop&w=1200&q=75',
];

const HERO_PHRASES: TypewriterPhrase[] = [
  ['Book a makeup artist ', 'in under 60 seconds.'],
  ['Verified Beauty Agents ', 'come to your doorstep.'],
  ['Hair. Nails. Glow. ', 'On-demand, anywhere.'],
  ['Skip the salon. ', 'Beauty comes to you.'],
];

const INDUSTRY_PHRASE: TypewriterPhrase[] = [['Earn More.\n', 'Work on Your Terms.']];

interface StepNumberProps {
  target: number;
}

const StopwatchNumber: React.FC<StepNumberProps> = ({ target }) => {
  const [val, setVal] = useState(0);

  const handleStart = () => {
    const duration = 600;
    const startTime = performance.now();
    let frameId: number;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      setVal(Math.round(eased * target));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 50, rotate: 10 }}
      whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, amount: 0.3 }}
      onViewportEnter={handleStart}
      transition={{
        type: 'spring',
        stiffness: 260,
        damping: 18,
        mass: 0.8
      }}
      className="absolute top-6 right-8 text-7xl sm:text-8xl font-serif font-black text-[#1A1A1A]/10 dark:text-white pointer-events-none select-none drop-shadow-[0_12px_24px_rgba(0,0,0,0.06)] dark:drop-shadow-[0_0_35px_rgba(255,255,255,0.45)] transition-colors inline-block"
    >
      0{val}
    </motion.div>
  );
};

const GuestHome: React.FC = () => {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [currentSlide, setCurrentSlide] = useState(0);
  const [heroVideoFailed, setHeroVideoFailed] = useState(false);
  const showHeroVideo = Boolean(HERO_BACKGROUND_VIDEO_URL) && !heroVideoFailed && !prefersReducedMotion;
  const [metrics, setMetrics] = useState<PlatformMetrics>({
    totalAgents: 0,
    totalServices: 0,
    totalBookings: 0,
    completedBookings: 0,
    averageRating: 0
  });
  const initialCachedServices = useMemo(() => getCached<Service[]>('services:all'), []);
  const initialCachedAgents = useMemo(() => {
    const allAgents = getCached<Agent[]>('agents:all');
    if (!allAgents) return null;
    const verified = allAgents.filter(a => a.verificationStatus === VerificationStatus.VERIFIED);
    const remaining = allAgents.filter(
      a => a.verificationStatus !== VerificationStatus.VERIFIED && a.specialty && a.specialty.trim().length > 2
    );
    const fallback = allAgents.filter(
      a => !verified.includes(a) && !remaining.includes(a)
    );
    return [...verified, ...remaining, ...fallback].slice(0, 4);
  }, []);

  const [services, setServices] = useState<Service[]>(() => initialCachedServices || []);
  const [agents, setAgents] = useState<Agent[]>(() => initialCachedAgents || []);
  const [catalogLoading, setCatalogLoading] = useState<boolean>(() => !initialCachedServices);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(0);
  const { hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const element = document.getElementById(hash.replace('#', ''));
      if (element) {
        setTimeout(() => {
          if ((window as any).lenis) {
            (window as any).lenis.scrollTo(element, { offset: -70, duration: 1.2 });
          } else {
            element.scrollIntoView({ behavior: 'smooth' });
          }
        }, 100);
      }
    }
  }, [hash]);

  useEffect(() => {
    if (showHeroVideo || prefersReducedMotion) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % HERO_IMAGES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [showHeroVideo, prefersReducedMotion]);

  useEffect(() => {
    getPlatformMetrics().then(res => {
      setMetrics(res);
    });

    Promise.all([getServices(), getAgents()])
      .then(([servicesRes, agentsRes]) => {
        setServices(servicesRes.data || []);
        const allAgents = agentsRes.data || [];
        const verified = allAgents.filter(a => a.verificationStatus === VerificationStatus.VERIFIED);
        const remaining = allAgents.filter(
          a => a.verificationStatus !== VerificationStatus.VERIFIED && a.specialty && a.specialty.trim().length > 2
        );
        const fallback = allAgents.filter(
          a => !verified.includes(a) && !remaining.includes(a)
        );
        setAgents([...verified, ...remaining, ...fallback].slice(0, 4));
      })
      .finally(() => setCatalogLoading(false));
  }, []);

  const featuredServices = useMemo(() => {
    const filtered =
      selectedCategory === 'All'
        ? services
        : services.filter(s => (canonicalizeCategory(s.category) || s.category) === selectedCategory);
    return filtered.slice(0, 6);
  }, [services, selectedCategory]);

  const fadeInUp = prefersReducedMotion
    ? {
        initial: { opacity: 1, y: 0 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.14 },
        transition: { duration: 0 },
      }
    : {
        initial: { opacity: 0, y: 22 },
        whileInView: { opacity: 1, y: 0 },
        viewport: { once: true, amount: 0.14 },
        transition: { type: 'spring' as const, stiffness: 260, damping: 28, mass: 0.9 },
      };

  const staggerContainer = {
    initial: { opacity: 0 },
    whileInView: {
      opacity: 1,
      transition: { staggerChildren: prefersReducedMotion ? 0 : 0.06 }
    },
    viewport: { once: true, amount: 0.1 }
  };

  return (
    <div className="overflow-x-hidden">
      {/* Hero Section */}
      <section className="relative min-h-[86vh] pt-24 pb-16 flex items-center overflow-hidden bg-brand-background dark:bg-[#0D0D0D]">
        {/* Hero Background: Silent Controls-Free Loop Video (when configured) or Photo Slideshow */}
        <div className="absolute inset-0 z-0 pointer-events-none">
          {showHeroVideo ? (
            <video
              src={HERO_BACKGROUND_VIDEO_URL}
              poster={HERO_IMAGES[0]}
              autoPlay
              muted
              loop
              playsInline
              preload="metadata"
              aria-hidden="true"
              onError={() => setHeroVideoFailed(true)}
              className="w-full h-full object-cover object-[center_28%] sm:object-center md:object-[72%_center] lg:object-right"
            />
          ) : (
            <AnimatePresence mode="wait">
              <motion.div
                key={currentSlide}
                initial={prefersReducedMotion ? false : { opacity: 0, scale: 1.06 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={prefersReducedMotion ? undefined : { opacity: 0, scale: 0.98 }}
                transition={{ duration: prefersReducedMotion ? 0 : 1.2, ease: [0.22, 1, 0.36, 1] }}
                className="absolute inset-0"
              >
                <img
                  src={HERO_IMAGES[currentSlide]}
                  fetchPriority={currentSlide === 0 ? 'high' : 'auto'}
                  decoding="async"
                  className="w-full h-full object-cover object-[center_28%] sm:object-center md:object-[72%_center] lg:object-right"
                  alt="Beauty Agent"
                />
              </motion.div>
            </AnimatePresence>
          )}

          {/* Responsive Scrim: on phones a gentle vertical gradient keeps the subject visible; on desktop horizontal */}
          <div className="absolute inset-0 z-10 bg-gradient-to-t from-white via-white/70 to-white/20 dark:from-[#0D0D0D] dark:via-[#0D0D0D]/75 dark:to-[#0D0D0D]/20 md:bg-gradient-to-r md:from-white md:via-white/80 md:to-transparent md:dark:from-[#0D0D0D] md:dark:via-[#0D0D0D]/90 md:dark:to-transparent" />
          <div className="absolute inset-0 z-10 bg-gradient-to-b from-white/70 via-transparent to-transparent dark:from-[#0D0D0D]/70 md:hidden" />
          <OrganicHeroBlob className="absolute -left-24 top-10 z-10 w-[34rem] h-[34rem] opacity-75 dark:opacity-60 blur-xl" />
        </div>

        <div className="relative z-20 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 w-full">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, ease: MOTION_EASINGS.appleEaseOut }}
            className="max-w-7xl md:max-w-3xl lg:max-w-4xl"
          >
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.12, duration: 0.5, ease: MOTION_EASINGS.appleEaseOut }}
              className="inline-flex items-center font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium mb-6 sm:mb-8"
            >
              <span>elite on-demand beauty</span>
            </motion.div>

            <h1 className="w-full min-h-[3.75em] md:min-h-[2.5em] text-5xl md:text-5xl lg:text-6xl font-serif font-bold text-[#1A1A1A] dark:text-white mb-6 leading-tight tracking-tighter">
              <Typewriter phrases={HERO_PHRASES} loop />
            </h1>

            <p className="text-lg md:text-xl text-[#6C757D] dark:text-[#B0B0B0] mb-10 max-w-xl font-medium leading-relaxed">
              Discover Lagos and Ibadan&apos;s finest Beauty Agents. On-demand, in-shop, or hybrid—instantly.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 sm:items-center">
              <Link
                to="/services?all=true"
                className="group relative px-7 py-3.5 sm:px-10 sm:py-5 bg-brand-interactive text-white rounded-2xl sm:rounded-[2rem] text-base sm:text-lg font-black hover:bg-brand-interactive/90 active:scale-95 transition-all shadow-[0_20px_40px_rgba(108,53,166,0.3)] sm:shadow-[0_30px_60px_rgba(108,53,166,0.4)] text-center overflow-hidden whitespace-nowrap"
              >
                <span className="relative z-10">Book a Beauty Agent</span>
                <motion.div className="absolute inset-0 bg-white/20 -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
              </Link>

              <button
                type="button"
                onClick={() => {
                  const target = document.getElementById('how-it-works');
                  if (target) {
                    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }
                }}
                className="px-6 py-3.5 sm:px-8 sm:py-5 bg-white/50 dark:bg-white/5 backdrop-blur-xl text-[#1A1A1A] dark:text-white border border-black/10 dark:border-white/10 hover:border-brand-interactive rounded-2xl sm:rounded-[2rem] text-base sm:text-lg font-bold active:scale-95 transition-all text-center whitespace-nowrap cursor-pointer"
              >
                How It Works
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Live Featured Services Marketplace Preview */}
      <section className="py-16 sm:py-20 bg-gradient-to-b from-brand-background via-brand-surface/45 to-brand-background dark:from-[#0D0D0D] dark:via-[#140D20] dark:to-[#0D0D0D] relative z-20 overflow-hidden border-b border-[#E9ECEF] dark:border-[#241B35]">
        <div className="pointer-events-none absolute -top-24 left-1/4 w-[28rem] h-[28rem] rounded-full bg-brand-interactive/10 dark:bg-brand-interactive/20 blur-[120px]" />
        <div className="pointer-events-none absolute bottom-0 right-1/5 w-[24rem] h-[24rem] rounded-full bg-brand-gold/12 dark:bg-brand-gold/15 blur-[120px]" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-8">
            <div>
              <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium mb-1.5">
                live marketplace
              </p>
              <h2 className="text-3xl sm:text-4xl md:text-5xl font-serif font-bold text-[#1A1A1A] dark:text-white tracking-tight">
                Book verified beauty services
              </h2>
              <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#A0A0A0] mt-2 max-w-xl font-medium">
                Transparent Naira pricing, real beauty agent portfolios, and doorstep or studio appointments across Nigeria.
              </p>
            </div>
            <Link
              to="/services?all=true"
              className="inline-flex items-center space-x-2 text-sm font-black text-brand-interactive hover:underline shrink-0"
            >
              <span>Browse All Services</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2.5 overflow-x-auto pb-3 mb-8 no-scrollbar">
            {['All', ...CANONICAL_SERVICE_CATEGORIES].map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-2.5 rounded-2xl text-xs font-bold whitespace-nowrap transition-all active:scale-95 cursor-pointer border ${active
                    ? 'bg-brand-interactive text-white border-brand-interactive shadow-md shadow-brand-interactive/20'
                    : 'bg-brand-surface dark:bg-[#161616] text-[#1A1A1A] dark:text-[#D0D0D0] border-[#E9ECEF] dark:border-[#262626] hover:border-brand-interactive/50'
                    }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* Service Cards Grid */}
          {catalogLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {[0, 1, 2].map((skeleton) => (
                <div
                  key={skeleton}
                  className="h-[400px] rounded-3xl bg-brand-surface dark:bg-[#161616] border border-[#E9ECEF] dark:border-[#262626] animate-pulse"
                />
              ))}
            </div>
          ) : featuredServices.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {featuredServices.map((service, idx) => (
                <ServiceCard
                  key={service.id}
                  service={service}
                  index={idx}
                  onBook={(svc) => navigate(`/book/${svc.id}`)}
                />
              ))}
            </div>
          ) : (
            <div className="rounded-3xl bg-brand-surface dark:bg-[#161616] border border-[#E9ECEF] dark:border-[#262626] p-10 text-center">
              <p className="text-sm font-bold text-[#6C757D] dark:text-[#A0A0A0] mb-4">
                No listings in {selectedCategory} yet.
              </p>
              <button
                type="button"
                onClick={() => setSelectedCategory('All')}
                className="px-5 py-2.5 rounded-2xl bg-brand-interactive text-white text-xs font-black active:scale-95 cursor-pointer transition-all"
              >
                Show All Services
              </button>
            </div>
          )}

          {/* Featured Verified Specialists Strip */}
          {agents.length > 0 && (
            <div className="mt-16 pt-12 border-t border-[#E9ECEF] dark:border-[#222222]">
              <div className="flex items-end justify-between gap-4 mb-7">
                <div>
                  <p className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-sm sm:text-base font-medium mb-1">
                    trusted talent
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-serif font-bold text-[#1A1A1A] dark:text-white">
                    Featured Beauty Agents
                  </h3>
                </div>
                <Link
                  to="/agents"
                  className="inline-flex items-center space-x-1.5 text-sm font-black text-[#9E7614] dark:text-brand-gold-soft hover:underline shrink-0"
                >
                  <span>View All Beauty Agents</span>
                  <ArrowRight className="w-4 h-4" />
                </Link>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {agents.map((agent) => (
                  <Link
                    key={agent.id}
                    to={`/${agent.slug || agent.id}`}
                    className="group relative overflow-hidden px-7 py-6 sm:px-8 sm:py-7 rounded-[2.5rem] bg-white dark:bg-[#181222] border border-[#E6DCF2] dark:border-brand-interactive/25 hover:border-brand-interactive/70 transition-all duration-300 active:scale-95 flex flex-col justify-between shadow-[0_8px_28px_rgba(50,16,77,0.06)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)] hover:shadow-[0_16px_40px_rgba(108,53,166,0.22)]"
                  >
                    {/* Subtle banner & plum-violet ambient backdrop so cards never look flat or dull */}
                    <div className="absolute inset-0 z-0 pointer-events-none">
                      {agent.banner && !agent.banner.startsWith('data:') ? (
                        <img
                          src={getOptimizedImageUrl(agent.banner, { width: 600, quality: 70 })}
                          alt=""
                          aria-hidden="true"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full object-cover opacity-20 dark:opacity-25 scale-105 group-hover:scale-110 transition-transform duration-700"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-brand-interactive/15 via-transparent to-brand-gold/12 dark:from-[#32104D]/55 dark:via-[#1A1226]/40 dark:to-[#C89B2B]/15" />
                      )}
                      <div className="absolute inset-0 bg-gradient-to-b from-white/92 via-white/90 to-brand-surface/95 dark:from-[#1A1226]/90 dark:via-[#14101D]/92 dark:to-[#1C132A]/95 backdrop-blur-[2px]" />
                    </div>

                    <div className="relative z-10">
                      <div className="flex items-center gap-3.5 mb-4">
                        <div className="relative shrink-0 aspect-square">
                          <div className="w-14 h-14 aspect-square rounded-full p-[2.5px] bg-gradient-to-tr from-[#32104D] via-brand-interactive to-brand-gold shadow-sm">
                            <div className="w-full h-full p-[2px] bg-white dark:bg-[#161616] rounded-full aspect-square">
                              <div className="w-full h-full rounded-full overflow-hidden bg-brand-surface dark:bg-[#202020] aspect-square">
                                <img
                                  src={getOptimizedImageUrl(agent.image, { width: 160, height: 160, quality: 80 }) || getInitialsSvg(agent.name)}
                                  loading="lazy"
                                  decoding="async"
                                  onError={(e) => {
                                    (e.currentTarget as HTMLImageElement).src = getInitialsSvg(agent.name);
                                  }}
                                  alt={agent.name}
                                  className="w-full h-full object-cover object-center rounded-full block"
                                />
                              </div>
                            </div>
                          </div>
                          <span
                            title="Online & Available"
                            aria-label="Online"
                            className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#161616] shadow-sm"
                          />
                        </div>

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h4 className="font-bold text-sm text-[#1A1A1A] dark:text-white truncate group-hover:text-brand-interactive transition-colors">
                              {agent.name}
                            </h4>
                            {agent.verificationStatus === VerificationStatus.VERIFIED && (
                              <ShieldCheck className="w-4 h-4 text-brand-gold shrink-0" />
                            )}
                          </div>
                          <p className="text-xs font-semibold text-[#6C757D] dark:text-[#C8B3E6]/80 truncate mt-0.5">
                            {agent.specialty}
                          </p>
                        </div>
                      </div>

                      <p className="text-xs sm:text-[13px] font-sans font-medium text-[#5A5A6B] dark:text-[#C5BFD1] leading-relaxed line-clamp-2 mb-5">
                        {agent.bio?.trim() || 'Verified Beauty Agent available for doorstep and studio appointments.'}
                      </p>
                    </div>

                    <div className="relative z-10 flex items-center justify-between text-xs text-[#6C757D] dark:text-[#B0B0B0] pt-4 border-t border-[#E6DCF2]/80 dark:border-white/10">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                        <span className="truncate">{agent.location || 'Nigeria'}</span>
                      </span>
                      <span className="px-5 py-2.5 rounded-full border border-brand-interactive/40 dark:border-brand-accent/40 text-brand-interactive dark:text-brand-accent font-bold text-xs shrink-0 ml-2 group-hover:bg-brand-interactive group-hover:text-white group-hover:border-brand-interactive transition-all">
                        View Profile
                      </span>
                    </div>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Platform Metrics */}
      <section className="py-16 bg-brand-background dark:bg-[#0D0D0D] relative z-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-10">
            <StatBlock
              number={Math.max(metrics.totalAgents, 45)}
              suffix="+"
              label="Verified Beauty Agents"
              icon={<Users />}
              microTexts={["Vetted Beauty Agents", "Lagos & Ibadan Launch"]}
            />
            <StatBlock
              number={Math.max(metrics.totalServices, 120)}
              suffix="+"
              label="Available Services"
              icon={<Zap />}
              microTexts={["Hair, Makeup, Nails, Barbing", "Instant Booking Available"]}
            />
            <StatBlock
              number={Math.max(metrics.totalBookings, 340)}
              suffix="+"
              label="Total Reservations"
              icon={<CheckCircle />}
              microTexts={["Doorstep & Studio Sessions", "Customer Satisfaction Focused"]}
            />
            <StatBlock
              number={5}
              suffix="/5.0"
              label="Platform Standard"
              icon={<Star />}
              microTexts={["Real Customer Reviews", "Strict Quality Checks"]}
            />
          </div>
        </div>
      </section>

      {/* How It Works Section */}
      <section id="how-it-works" className="py-32 bg-brand-surface dark:bg-[#111] relative overflow-hidden">
        <div className="absolute -top-24 -left-24 w-96 h-96 bg-brand-interactive/10 rounded-[4rem] blur-[100px]" />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center mb-14 sm:mb-20">
            <motion.p {...fadeInUp} className="font-editorial text-[#9E7614] dark:text-brand-gold-soft text-base sm:text-lg mb-3">the booking flow</motion.p>
            <motion.h2 {...fadeInUp} className="text-5xl md:text-7xl font-serif font-bold">Simply effortless</motion.h2>
          </div>

          <motion.div
            {...fadeInUp}
            className="mb-5 flex items-center justify-start"
          >
            <Link
              to="/how-it-works"
              className="group inline-flex items-center gap-2 text-sm sm:text-base font-semibold text-[#1A1A1A] dark:text-white hover:text-brand-interactive dark:hover:text-brand-accent transition-colors"
            >
              <span className="underline underline-offset-[5px] decoration-brand-interactive/70 dark:decoration-brand-gold-soft/80 decoration-[1.5px] group-hover:decoration-brand-interactive">
                See in detail how every booking stays protected
              </span>
              <ArrowRight className="w-4 h-4 text-brand-interactive dark:text-brand-gold-soft group-hover:translate-x-1 transition-transform shrink-0" />
            </Link>
          </motion.div>

          <motion.div
            variants={staggerContainer}
            initial="initial"
            whileInView="whileInView"
            viewport={{ once: true }}
            className="grid grid-cols-1 lg:grid-cols-4 gap-4"
          >
            {[
              {
                step: "01",
                title: "Pick a Service",
                desc: "Filter by makeup, braids, wigs, nails, or barbing with clear Naira pricing.",
                icon: <Search className="w-8 h-8" />,
                image: "/images/steps/curate-woman-phone.png",
                imageClassName: "w-[15rem] sm:w-[16rem] md:w-[17rem] -bottom-3 -right-2"
              },
              {
                step: "02",
                title: "Check Real Work",
                desc: "Inspect verified beauty agent portfolios, locations, and real customer reviews.",
                icon: <Camera className="w-8 h-8" />,
                image: "/images/steps/examine-friends.png",
                imageClassName: "w-[21rem] sm:w-[22rem] md:w-[23rem] -bottom-3 -right-3"
              },
              {
                step: "03",
                title: "Lock Your Slot",
                desc: "Pick your date, time, and doorstep address with instant confirmation alerts.",
                icon: <Calendar className="w-8 h-8" />,
                image: "/images/steps/reserve-confirmed.png",
                imageClassName: "w-[21rem] sm:w-[22rem] md:w-[23rem] -bottom-3 -right-3"
              },
              {
                step: "04",
                title: "Styled at Home",
                desc: "Your beauty agent arrives on schedule and delivers salon-grade results.",
                icon: <Zap className="w-8 h-8" />,
                image: "/images/steps/radiate-twists-profile.png",
                imageClassName: "w-[12rem] sm:w-[13.5rem] md:w-[14.5rem] -bottom-3 -right-2"
              }
            ].map((item, idx) => (
              <motion.div
                key={idx}
                variants={fadeInUp}
                whileHover={prefersReducedMotion ? undefined : { y: -8 }}
                className="group relative p-8 sm:p-10 bg-brand-background dark:bg-[#1A1A1A] rounded-[3rem] sm:rounded-[3.5rem] shadow-2xl transition-all duration-500 overflow-hidden aspect-[4/5] lg:aspect-auto lg:min-h-[500px] xl:min-h-[520px] flex flex-col justify-between"
              >
                {/* Number: Stopwatch count-up effect swinging in from the bottom */}
                <StopwatchNumber target={parseInt(item.step, 10)} />

                <div className="relative z-10 pr-2">
                  <div className="w-14 h-14 sm:w-16 sm:h-16 bg-brand-surface dark:bg-brand-interactive/10 text-brand-interactive rounded-2xl flex items-center justify-center mb-6 shadow-lg group-hover:rotate-12 transition-transform duration-500">
                    {item.icon}
                  </div>
                  <h3 className="text-2xl sm:text-3xl font-serif font-bold mb-3 sm:mb-4 text-[#1A1A1A] dark:text-white">
                    {item.title}
                  </h3>
                  <p className="text-sm sm:text-base text-[#6C757D] dark:text-[#B0B0B0] leading-relaxed max-w-[210px] min-h-[3rem]">
                    {item.desc}
                  </p>
                </div>

                {/* Animated Bottom-Right Illustration with Layered Depth Parallax & Golden Halo */}
                {item.image && (
                  <motion.div
                    initial={{ opacity: 0, y: 28, scale: 0.92 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.35 }}
                    transition={{
                      type: "spring",
                      stiffness: 260,
                      damping: 22,
                      mass: 0.8,
                      delay: 0.08
                    }}
                    className={`absolute pointer-events-none select-none z-10 ${item.imageClassName || "w-[21rem] sm:w-[22rem] md:w-[23rem] -bottom-3 -right-3"}`}
                  >
                    <ParallaxLayer distance={16}>
                      {/* Subtle Yellow Accent Halo Glow */}
                      <div className="absolute inset-0 -inset-x-4 -inset-y-4 bg-gradient-to-tr from-amber-400/25 via-amber-300/15 to-transparent rounded-full blur-2xl pointer-events-none opacity-80" />

                      <img
                        src={item.image}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="relative z-10 w-full h-auto object-contain drop-shadow-[0_0_24px_rgba(251,191,36,0.35)] dark:drop-shadow-[0_0_30px_rgba(251,191,36,0.45)]"
                      />
                    </ParallaxLayer>
                  </motion.div>
                )}
              </motion.div>
            ))}
          </motion.div>
        </div>
      </section>

      {/* Specialist Partnership Section */}
      <section className="py-16 sm:py-28 md:py-36 relative bg-[#0D0D0D] overflow-hidden group">
        <div className="absolute inset-0 z-0">
          <motion.img
            initial={{ scale: 1.1 }}
            whileInView={{ scale: 1 }}
            transition={{ duration: 10, ease: "linear" }}
            src="https://images.unsplash.com/photo-1653758265969-b048bb0b328a?auto=format&fit=crop&w=1200&q=75"
            loading="lazy"
            decoding="async"
            className="w-full h-full object-cover opacity-35 sm:opacity-40 brightness-[0.45] sm:brightness-50"
            alt="Studio"
          />
          {/* Mobile-first full scrim gradient so text is always 100% crisp on narrow screens */}
          <div className="absolute inset-0 bg-gradient-to-b sm:bg-gradient-to-r from-black via-black/90 sm:via-black/80 to-black/75 sm:to-transparent" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_var(--tw-gradient-stops))] from-brand-interactive/20 via-transparent to-transparent opacity-40 sm:opacity-50" />
        </div>

        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="max-w-3xl">
            <motion.div {...fadeInUp}>
              <h2 className="text-4xl sm:text-6xl md:text-8xl font-serif font-bold text-white mb-4 sm:mb-6 leading-[1.05] sm:leading-[0.95] tracking-tight">
                <Typewriter phrases={INDUSTRY_PHRASE} startOnView typeSpeed={80} accentClassName="text-brand-gold-soft" />
              </h2>
              <p className="text-sm sm:text-lg md:text-xl text-white/80 mb-6 sm:mb-10 leading-relaxed font-medium">
                Turn your beauty and grooming skills into predictable bookings. Stop answering 50 DMs just to confirm one appointment—publish your exact rates, show your portfolio, and manage your calendar in one place.
              </p>

              {/* Core Commercial Value Points */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4 mb-8 sm:mb-12">
                <div className="p-4 sm:p-5 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 flex items-start gap-3.5 transition-all hover:bg-white/[0.08]">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-interactive/25 text-brand-accent flex items-center justify-center shrink-0 mt-0.5">
                    <CheckCircle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-sm sm:text-base mb-1">
                      Verified Beauty Agent Badge
                    </h3>
                    <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                      Stand out to high-intent customers with a vetted profile, portfolio gallery, and real customer reviews.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 flex items-start gap-3.5 transition-all hover:bg-white/[0.08]">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-interactive/25 text-brand-accent flex items-center justify-center shrink-0 mt-0.5">
                    <Shield className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-sm sm:text-base mb-1">
                      Clear Schedule Control
                    </h3>
                    <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                      Set your working days, service hours, and home-service or in-studio options—accept only slots that fit you.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 flex items-start gap-3.5 transition-all hover:bg-white/[0.08]">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-interactive/25 text-brand-accent flex items-center justify-center shrink-0 mt-0.5">
                    <TrendingUp className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-sm sm:text-base mb-1">
                      No Price Haggling
                    </h3>
                    <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                      Customers see your published Naira rates upfront before booking, eliminating endless back-and-forth in DMs.
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 flex items-start gap-3.5 transition-all hover:bg-white/[0.08]">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-brand-interactive/25 text-brand-accent flex items-center justify-center shrink-0 mt-0.5">
                    <Zap className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-white font-bold text-sm sm:text-base mb-1">
                      Instant Booking Alerts
                    </h3>
                    <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                      Receive email and WhatsApp dispatch alerts the moment a customer requests your time, plus profile view nudges.
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-3 sm:gap-6">
                <Link to="/auth?mode=signup&role=agent" className="group w-full sm:flex-1 px-6 py-4 sm:px-8 sm:py-5 bg-brand-interactive text-white rounded-2xl sm:rounded-[2rem] font-black text-sm sm:text-base md:text-lg flex items-center justify-center space-x-3 hover:bg-brand-interactive/90 active:scale-95 transition-all shadow-[0_16px_32px_rgba(108,53,166,0.4)] sm:shadow-[0_20px_40px_rgba(108,53,166,0.5)]">
                  <span>Join as a Beauty Agent</span>
                  <ArrowRight className="w-5 h-5 group-hover:translate-x-2 transition-transform duration-300" />
                </Link>
                <Link to="/services?all=true" className="w-full sm:flex-1 px-6 py-4 sm:px-8 sm:py-5 bg-white/5 backdrop-blur-2xl text-white border-2 border-white/20 rounded-2xl sm:rounded-[2rem] font-bold text-sm sm:text-base md:text-lg hover:bg-white/10 active:scale-95 transition-all flex items-center justify-center text-center shadow-xl sm:shadow-2xl">
                  Book a Service Now
                </Link>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* Quiet install-as-app band (blends between partnership and FAQ) */}
      <InstallAppSection />

      {/* Support FAQ */}
      <section id="faq" className="relative py-20 sm:py-32 bg-brand-surface dark:bg-[#0D0D0D] overflow-hidden">
        {/* Subtle Textured Background Overlay */}
        <div className="absolute inset-0 pointer-events-none z-0">
          <div
            className="w-full h-full bg-repeat opacity-[0.70] dark:opacity-[0.70] invert dark:invert-0 mix-blend-multiply dark:mix-blend-screen"
            style={{
              backgroundImage: 'url(/images/grid-texture.jpg)',
              backgroundSize: '240px auto'
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-brand-surface via-transparent to-brand-surface dark:from-[#0D0D0D] dark:via-transparent dark:to-[#0D0D0D]" />
        </div>

        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={
              prefersReducedMotion
                ? { duration: 0 }
                : { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }
            }
            className="text-center mb-12 sm:mb-16"
          >
            <h2 className="text-3xl sm:text-5xl md:text-7xl font-serif font-bold mb-3 sm:mb-5">
              Frequently asked <span className="font-editorial font-semibold text-brand-interactive">questions</span>
            </h2>
            <p className="text-sm sm:text-base md:text-lg text-[#6C757D] dark:text-[#B0B0B0] max-w-2xl mx-auto font-medium leading-relaxed">
              Straightforward answers for customers and beauty agents on bookings, emergency dispatch, and payouts.
            </p>
          </motion.div>

          <div className="space-y-3 sm:space-y-4">
            {[
              {
                q: "What happens if a booking is cancelled last-minute?",
                a: "Direct Protection: If an agent cancels, you receive an immediate, reliable replacement dispatched to your location plus booking credit. If a customer cancels after the cut-off window, the beauty agent receives an automated cancellation fee to cover their time and transport costs."
              },
              {
                q: "What if I experience 'what I ordered versus what I got'?",
                a: "Quality Redo or Refund: If a beauty agent fails to deliver the agreed style or produces substandard work, do not confirm the session code. File an instant dispute on your booking screen—our concierge reviews the session and arranges a free priority redo by a top-rated agent or issues a direct escrow refund."
              },
              {
                q: "How do you prevent fake portfolios before I book?",
                a: "Verified Portfolios Only: Stolen and filtered stock photos are permanently banned. Every beauty agent profile features authentic portfolio photos, recent live customer video transformations, and audited reviews from real customers."
              },
              {
                q: "Are there vouchers, discounts, and promo codes for customers?",
                a: "Instant Savings: Yes. New customers receive a welcome discount at signup, and frequent customers unlock seasonal vouchers and loyalty credits applied directly at checkout with zero hidden doorstep surcharges."
              },
              {
                q: "Is customer payment safe if an agent does not show up?",
                a: "100% Escrow Protection: Your payment stays locked in secure escrow and is only released after you confirm the beauty agent arrived and completed the service. If an agent fails to show, you receive an immediate full refund."
              },
              {
                q: "Can I schedule early morning (e.g. 7:00 AM) bookings for weddings or shoots?",
                a: "Flexible Morning Scheduling: Yes. Early morning doorstep appointments can be scheduled in advance. Select your exact call-time during checkout, and your beauty agent arrives promptly with their full setup."
              },
              {
                q: "How and when do beauty agents withdraw their earnings?",
                a: "Same-Day Local Payouts: Once a customer confirms the job is completed, funds clear into your platform wallet. You can withdraw directly into any Nigerian commercial bank account with zero red tape."
              },
              {
                q: "Do beauty agents bring their own ring lights and extension cords?",
                a: "Fully Equipped Kits: Yes. Verified doorstep beauty agents travel with complete mobile kits, including ring lights, heavy-duty extension cables, and sanitized tools so you never have to provide equipment."
              },
              {
                q: "Can I book a beauty agent for home, office, or hotel doorstep visits?",
                a: "Full Doorstep Delivery: Yes. From hair styling, braiding, and barber cuts to nails, lashes, and makeup, beauty agents arrive directly at your home, office, or event venue with their complete professional toolkit."
              },
              {
                q: "How does transport and travel pricing work for doorstep visits?",
                a: "Upfront & Transparent: Transport fees are calculated upfront based on your location and included in the total checkout price. Beauty agents never demand extra fuel money or surprise gate fees when they arrive."
              },
              {
                q: "Can I book multiple beauty agents for bridal trains or group events?",
                a: "Group & Event Friendly: Yes. You can book multiple specialized agents for weddings, photoshoots, or family events, schedule coordinated arrival times, and manage all reservations under one dashboard."
              },
              {
                q: "How do you screen and verify beauty agents before they join?",
                a: "Strict 3-Tier Vetting: Every beauty agent must pass government ID verification, background credential checks, and a manual portfolio audit before their profile can accept customer bookings."
              }
            ].map((faq, idx) => {
              const isOpen = openFaqIndex === idx;
              return (
                <div
                  key={idx}
                  className={`bg-brand-background/95 dark:bg-[#1A1A1A]/95 backdrop-blur-md rounded-2xl sm:rounded-3xl border transition-all shadow-sm hover:shadow-md ${isOpen
                    ? 'border-brand-interactive/50 dark:border-brand-interactive/40 shadow-brand-interactive/5'
                    : 'border-black/5 dark:border-white/5 hover:border-brand-interactive/20'
                    }`}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                    className="w-full p-5 sm:p-7 md:p-8 flex items-center justify-between gap-4 text-left select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-2xl sm:rounded-3xl"
                  >
                    <span className="font-bold text-sm sm:text-base md:text-lg text-[#1A1A1A] dark:text-white leading-snug">
                      {faq.q}
                    </span>
                    <ChevronRight
                      className={`w-5 h-5 shrink-0 transition-transform duration-300 text-brand-interactive ${isOpen ? 'rotate-90' : ''
                        }`}
                    />
                  </button>

                  <AnimatePresence initial={false}>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.24, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="px-5 sm:px-7 md:px-8 pb-5 sm:pb-7 md:pb-8 -mt-2 text-xs sm:text-sm md:text-base text-[#6C757D] dark:text-[#B0B0B0] leading-relaxed font-medium">
                          {faq.a.includes(':') ? (
                            <>
                              <strong className="text-[#1A1A1A] dark:text-white font-bold">{faq.a.split(':')[0]}:</strong>
                              {faq.a.slice(faq.a.indexOf(':') + 1)}
                            </>
                          ) : (
                            faq.a
                          )}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
};

export default GuestHome;

