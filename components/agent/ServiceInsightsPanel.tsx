import React, { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Eye,
  Heart,
  Bookmark,
  Calendar,
  TrendingUp,
  CheckCircle2,
  Share2,
  Pencil,
  Hash,
  ArrowUpRight,
  ChevronRight,
  Play,
} from 'lucide-react';
import { Service, Booking, BookingStatus } from '../../types';
import { ServiceAnalyticsRecord, isVideoUrl } from '../../services/supabaseService';

export interface CombinedServiceMetrics {
  views: number;
  likes: number;
  saves: number;
  bookings: number;
}

export function getMomentumEncouragement(
  metrics: CombinedServiceMetrics,
  hasHashtags: boolean
): { headline: string; subline: string } {
  if (metrics.bookings > 0) {
    return {
      headline:
        metrics.bookings === 1
          ? 'This service already brought in a booking'
          : `Strong momentum — ${metrics.bookings} bookings from this post`,
      subline:
        'Customers trust what they see here. Sharing this link on WhatsApp or TikTok keeps the streak going.',
    };
  }
  if (metrics.saves > 0) {
    return {
      headline:
        metrics.saves === 1
          ? 'Someone saved this to book later'
          : `${metrics.saves} people saved this to come back and book`,
      subline:
        'Saves are one of the strongest signs customers are getting ready to book you. Keep your hours updated.',
    };
  }
  if (metrics.likes > 0 || metrics.views >= 3) {
    return {
      headline: 'People are already noticing your work',
      subline: hasHashtags
        ? 'Your listing is building traction. Adding one fresh photo or short clip usually lifts saves right away.'
        : 'You are getting real attention. Adding 3 hashtags in your description helps even more nearby customers find it.',
    };
  }
  return {
    headline: 'You are live and ahead of the crowd',
    subline: hasHashtags
      ? 'Your service is searchable right now. Share it once on WhatsApp Status to spark your first wave of views.'
      : 'Add 3 hashtags to your description and share your link once today — most beauty agents see their first likes right after.',
  };
}

const InsightsServiceThumb: React.FC<{ service: Service }> = ({ service }) => {
  const [failed, setFailed] = useState(false);
  const src = service.image || service.gallery?.[0]?.url || '';
  const isVid = isVideoUrl(src);

  if (src && !failed) {
    if (isVid) {
      return (
        <div className="relative w-14 h-14 sm:w-16 sm:h-16 rounded-2xl overflow-hidden bg-black shrink-0">
          <video
            src={src}
            className="w-full h-full object-cover"
            muted
            playsInline
          />
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
            <Play className="w-4 h-4 text-white fill-white/90" />
          </span>
        </div>
      );
    }

    return (
      <img
        src={src}
        alt={service.name}
        onError={() => setFailed(true)}
        className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-white/10"
      />
    );
  }

  return (
    <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 flex items-center justify-center text-[11px] font-bold text-center px-1.5 shrink-0">
      {service.category || 'Post'}
    </div>
  );
};

const AnimatedBounceCount: React.FC<{
  value: number;
  delay?: number;
  className?: string;
}> = ({ value, delay = 0, className = '' }) => {
  const prefersReducedMotion = useReducedMotion();
  const [display, setDisplay] = useState(prefersReducedMotion ? value : 0);

  useEffect(() => {
    if (prefersReducedMotion) {
      setDisplay(value);
      return;
    }
    let frameId = 0;
    const durationMs = 460;
    const startDelay = Math.max(0, delay * 1000);
    const timeoutId = window.setTimeout(() => {
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / durationMs);
        // Overshoot-free ease-out cubic for clean numeric roll while Framer handles the bounce
        const eased = 1 - Math.pow(1 - t, 3);
        setDisplay(Math.round(value * eased));
        if (t < 1) {
          frameId = window.requestAnimationFrame(tick);
        }
      };
      frameId = window.requestAnimationFrame(tick);
    }, startDelay);

    return () => {
      window.clearTimeout(timeoutId);
      window.cancelAnimationFrame(frameId);
    };
  }, [value, delay, prefersReducedMotion]);

  return (
    <motion.span
      key={`${value}`}
      initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.68, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={
        prefersReducedMotion
          ? { duration: 0.1 }
          : {
              type: 'spring',
              stiffness: 460,
              damping: 16,
              mass: 0.72,
              delay,
            }
      }
      className={`inline-block tabular-nums ${className}`}
    >
      {display.toLocaleString()}
    </motion.span>
  );
};

interface ServiceRowAnalyticsDrawerProps {
  service: Service;
  metrics: CombinedServiceMetrics;
  onEdit?: () => void;
  onShare?: () => void;
}

/**
 * Animated expandable inline analytics graph that smoothly morphs open directly
 * underneath any tapped service row (no manual scrolling needed on phones).
 */
export const ServiceRowAnalyticsDrawer: React.FC<ServiceRowAnalyticsDrawerProps> = ({
  service,
  metrics,
  onEdit,
  onShare,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const hasHashtags = /#[a-z0-9_]+/i.test(service.description || '');
  const encouragement = getMomentumEncouragement(metrics, hasHashtags);

  const maxVal = Math.max(metrics.views, metrics.likes, metrics.saves, metrics.bookings, 4);
  const bars = [
    {
      label: 'Views',
      value: metrics.views,
      icon: <Eye className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
      barClass: 'bg-gradient-to-r from-emerald-600 to-lime-400',
      textClass: 'text-emerald-700 dark:text-emerald-300',
    },
    {
      label: 'Likes',
      value: metrics.likes,
      icon: <Heart className="w-3.5 h-3.5 text-rose-500" />,
      barClass: 'bg-gradient-to-r from-rose-500 to-amber-400',
      textClass: 'text-rose-600 dark:text-rose-400',
    },
    {
      label: 'Saves',
      value: metrics.saves,
      icon: <Bookmark className="w-3.5 h-3.5 text-amber-500" />,
      barClass: 'bg-gradient-to-r from-amber-500 to-yellow-300',
      textClass: 'text-amber-600 dark:text-amber-300',
    },
    {
      label: 'Bookings',
      value: metrics.bookings,
      icon: <Calendar className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />,
      barClass: 'bg-gradient-to-r from-emerald-500 to-teal-400',
      textClass: 'text-emerald-600 dark:text-emerald-400',
    },
  ];

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
      transition={{ type: 'spring', stiffness: 360, damping: 32 }}
      className="overflow-hidden"
    >
      <div className="pt-4 pb-2 sm:pl-[76px] space-y-4">
        {/* Warm yellow momentum callout (clean left accent bar, zero card box) */}
        <div className="border-l-2 border-amber-400 pl-3.5 py-0.5">
          <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-[#191521] dark:text-white">
            <TrendingUp className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{encouragement.headline}</span>
          </div>
          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed mt-0.5">
            {encouragement.subline}
          </p>
        </div>

        {/* Clean Animated Horizontal Bar Graph — larger bounce numbers seated right next to each bar */}
        <div className="space-y-3 pt-1">
          {bars.map((bar, idx) => {
            const pct =
              bar.value > 0
                ? Math.max(14, Math.round((bar.value / maxVal) * 100))
                : 5;
            return (
              <div key={bar.label} className="flex items-center gap-2.5">
                <div className="w-[74px] shrink-0 flex items-center gap-1.5 text-xs font-semibold text-[#5E586B] dark:text-[#B5AFC4]">
                  {bar.icon}
                  <span>{bar.label}</span>
                </div>
                <div className="flex-1 flex items-center gap-2 min-w-0">
                  <div className="flex-1 h-2.5 rounded-full bg-[#EFEAF6] dark:bg-white/[0.08] overflow-hidden">
                    <motion.div
                      initial={{ width: 0 }}
                      animate={{ width: `${pct}%` }}
                      transition={
                        prefersReducedMotion
                          ? { duration: 0.1 }
                          : {
                              type: 'spring',
                              stiffness: 185,
                              damping: 20,
                              delay: idx * 0.055,
                            }
                      }
                      className={`h-full rounded-full ${bar.barClass}`}
                    />
                  </div>
                  <AnimatedBounceCount
                    value={bar.value}
                    delay={idx * 0.065 + 0.06}
                    className={`min-w-[26px] text-left text-base sm:text-lg font-extrabold leading-none tracking-tight shrink-0 ${bar.textClass}`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Clean Action Row (strictly max 2 buttons) */}
        {(onEdit || onShare) && (
          <div className="flex items-center gap-2 pt-1">
            {onEdit && (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit();
                }}
                className="min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                {hasHashtags ? (
                  <Pencil className="w-3.5 h-3.5" />
                ) : (
                  <Hash className="w-3.5 h-3.5 text-amber-300" />
                )}
                <span>{hasHashtags ? 'Edit Media & Info' : 'Add Hashtags & Edit'}</span>
              </motion.button>
            )}
            {onShare && (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                onClick={(e) => {
                  e.stopPropagation();
                  onShare();
                }}
                className="min-h-[40px] px-4 rounded-full bg-amber-400/20 hover:bg-amber-400/35 text-amber-900 dark:text-amber-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Share Post</span>
              </motion.button>
            )}
          </div>
        )}
      </div>
    </motion.div>
  );
};

interface AgentInsightsTabProps {
  services: Service[];
  bookings: Booking[];
  analyticsByService: Record<string, ServiceAnalyticsRecord>;
  onEditService: (service: Service) => void;
  onShareService: (service: Service) => void;
  onAddService: () => void;
}

/**
 * Dedicated Insights tab for AgentDashboard:
 * - Warm green gradients (calm, encouraging, zero loud clashing gradients)
 * - Every service shows its real media photo so you instantly recognize the post
 * - Tapping any post morphs open its full graph RIGHT IN PLACE (zero scrolling needed on phone)
 */
export const AgentInsightsTab: React.FC<AgentInsightsTabProps> = ({
  services,
  bookings,
  analyticsByService,
  onEditService,
  onShareService,
  onAddService,
}) => {
  const prefersReducedMotion = useReducedMotion();

  const perService = useMemo(() => {
    return services
      .map((s) => {
        const a = analyticsByService[s.id];
        const bookingCount = bookings.filter(
          (b) => b.serviceId === s.id && b.status !== BookingStatus.CANCELLED
        ).length;
        const metrics: CombinedServiceMetrics = {
          views: Math.max(a?.views ?? 0, s.viewsCount ?? 0),
          likes: a?.likes ?? 0,
          saves: a?.saves ?? 0,
          bookings: bookingCount,
        };
        const totalActivity =
          metrics.views + metrics.likes + metrics.saves + metrics.bookings;
        const score =
          metrics.bookings * 10 + metrics.saves * 4 + metrics.likes * 2 + metrics.views;
        return { service: s, metrics, totalActivity, score };
      })
      .sort((a, b) => b.score - a.score);
  }, [services, bookings, analyticsByService]);

  const [expandedId, setExpandedId] = useState<string | null>(
    () => perService[0]?.service.id || null
  );

  const totals = useMemo(() => {
    return perService.reduce(
      (acc, item) => ({
        views: acc.views + item.metrics.views,
        likes: acc.likes + item.metrics.likes,
        saves: acc.saves + item.metrics.saves,
        bookings: acc.bookings + item.metrics.bookings,
      }),
      { views: 0, likes: 0, saves: 0, bookings: 0 }
    );
  }, [perService]);

  const servicesWithHashtags = useMemo(
    () => services.filter((s) => /#[a-z0-9_]+/i.test(s.description || '')).length,
    [services]
  );

  const milestones = useMemo(
    () => [
      { label: 'Profile live', done: true },
      { label: 'First service posted', done: services.length > 0 },
      { label: 'Hashtags added for discovery', done: servicesWithHashtags > 0 },
      { label: 'Getting views & likes', done: totals.views > 0 || totals.likes > 0 },
      { label: 'Customers saving & booking', done: totals.saves > 0 || totals.bookings > 0 },
    ],
    [services.length, servicesWithHashtags, totals]
  );

  const completedCount = milestones.filter((m) => m.done).length;
  const progressPct = Math.round((completedCount / milestones.length) * 100);
  const nextStep = milestones.find((m) => !m.done);

  const maxActivity = Math.max(...perService.map((p) => p.totalActivity), 5);

  return (
    <div className="max-w-3xl space-y-8">
      {/* 1. Momentum Journey Bar (Warm Green Gradient + Golden-Yellow Accent) */}
      <section className="space-y-4 pb-7 border-b border-[#EFEAF6] dark:border-white/[0.08]">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-amber-600 dark:text-amber-300">
              Your growth momentum
            </p>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#191521] dark:text-white mt-0.5">
              {progressPct === 100
                ? 'You are firing on all cylinders'
                : `You are already ${progressPct}% on your way`}
            </h2>
          </div>
          <span className="text-2xl sm:text-3xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400 shrink-0">
            {progressPct}%
          </span>
        </div>

        <div className="w-full h-2.5 rounded-full bg-[#EFEAF6] dark:bg-white/[0.08] overflow-hidden">
          <motion.div
            initial={{ width: 0 }}
            animate={{ width: `${Math.max(18, progressPct)}%` }}
            transition={
              prefersReducedMotion
                ? { duration: 0.1 }
                : { type: 'spring', stiffness: 130, damping: 20 }
            }
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-400 to-lime-300"
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1">
          {milestones.map((m) => (
            <span
              key={m.label}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                m.done
                  ? 'text-[#191521] dark:text-white'
                  : 'text-[#8C859B] dark:text-[#78728A]'
              }`}
            >
              <CheckCircle2
                className={`w-3.5 h-3.5 shrink-0 ${
                  m.done ? 'text-emerald-500' : 'text-[#C8BFD6] dark:text-white/20'
                }`}
              />
              <span>{m.label}</span>
            </span>
          ))}
        </div>

        {nextStep && (
          <p className="text-xs sm:text-sm text-[#5E586B] dark:text-[#A09BAE] pt-1">
            Next easy win:{' '}
            <span className="font-bold text-[#191521] dark:text-white">
              {nextStep.label}
            </span>{' '}
            — every small update keeps your profile showing up higher.
          </p>
        )}
      </section>

      {/* 2. Open Summary Totals */}
      <section className="grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-6 pb-7 border-b border-[#EFEAF6] dark:border-white/[0.08]">
        <div>
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" />
            <span>Views</span>
          </p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {totals.views}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold text-rose-500 inline-flex items-center gap-1.5">
            <Heart className="w-3.5 h-3.5" />
            <span>Likes</span>
          </p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {totals.likes}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold text-amber-600 dark:text-amber-400 inline-flex items-center gap-1.5">
            <Bookmark className="w-3.5 h-3.5" />
            <span>Saves</span>
          </p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {totals.saves}
          </p>
        </div>
        <div>
          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5" />
            <span>Bookings</span>
          </p>
          <p className="text-2xl sm:text-3xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {totals.bookings}
          </p>
        </div>
      </section>

      {/* 3. Photo-First Warm-Green Bar List — Expands Right In Place (Zero Scrolling!) */}
      {perService.length > 0 ? (
        <section className="space-y-4">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-[#191521] dark:text-white">
              How Each Post Is Doing
            </h3>
            <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-0.5">
              Tap any post below to expand its full breakdown right in place
            </p>
          </div>

          <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08] border-t border-[#EFEAF6] dark:border-white/[0.08]">
            {perService.map((entry, idx) => {
              const isExpanded = expandedId === entry.service.id;
              const barPct =
                entry.totalActivity > 0
                  ? Math.max(14, Math.round((entry.totalActivity / maxActivity) * 100))
                  : 8;

              return (
                <motion.div
                  key={entry.service.id}
                  layout
                  transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                  onClick={() => {
                    if (
                      typeof navigator !== 'undefined' &&
                      typeof navigator.vibrate === 'function'
                    ) {
                      navigator.vibrate(8);
                    }
                    setExpandedId((prev) =>
                      prev === entry.service.id ? null : entry.service.id
                    );
                  }}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedId((prev) =>
                        prev === entry.service.id ? null : entry.service.id
                      );
                    }
                  }}
                  aria-expanded={isExpanded}
                  className="py-4 px-2 -mx-2 rounded-2xl hover:bg-emerald-500/[0.04] transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5">
                    <InsightsServiceThumb service={entry.service} />

                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="font-bold text-sm sm:text-base text-[#191521] dark:text-white truncate">
                          {entry.service.name}
                        </h4>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-xs font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                            {entry.totalActivity}{' '}
                            {entry.totalActivity === 1 ? 'hit' : 'hits'}
                          </span>
                          <motion.span
                            animate={{ rotate: isExpanded ? 90 : 0 }}
                            transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                            className="text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </motion.span>
                        </div>
                      </div>

                      {/* Calm Warm-Green Gradient Bar */}
                      <div className="w-full h-2.5 rounded-full bg-[#EFEAF6] dark:bg-white/[0.07] overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${barPct}%` }}
                          transition={
                            prefersReducedMotion
                              ? { duration: 0.1 }
                              : {
                                  type: 'spring',
                                  stiffness: 160,
                                  damping: 22,
                                  delay: idx * 0.04,
                                }
                          }
                          className="h-full rounded-full bg-gradient-to-r from-emerald-600 via-emerald-500 to-lime-400"
                        />
                      </div>

                      <p className="text-[11.5px] text-[#6E657A] dark:text-[#9892A8] tabular-nums">
                        {entry.metrics.views} views · {entry.metrics.likes} likes ·{' '}
                        {entry.metrics.saves} saves · {entry.metrics.bookings} bookings
                      </p>
                    </div>
                  </div>

                  {/* Morphs open directly underneath THIS post — zero scrolling on phone */}
                  <AnimatePresence initial={false}>
                    {isExpanded && (
                      <ServiceRowAnalyticsDrawer
                        service={entry.service}
                        metrics={entry.metrics}
                        onEdit={() => onEditService(entry.service)}
                        onShare={() => onShareService(entry.service)}
                      />
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })}
          </div>
        </section>
      ) : (
        <div className="py-12 text-center">
          <TrendingUp className="w-9 h-9 text-emerald-500 mx-auto mb-3" />
          <h3 className="text-base font-bold text-[#191521] dark:text-white">
            Post your first service to see live insights
          </h3>
          <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] max-w-sm mx-auto mt-1 mb-5">
            Once your first listing is live, you will see real views, likes, saves, and booking trends here.
          </p>
          <button
            type="button"
            onClick={onAddService}
            className="min-h-[44px] px-6 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <span>Add Your First Service</span>
            <ArrowUpRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
