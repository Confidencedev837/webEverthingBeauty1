import React, { useState, useMemo } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Radio,
  Globe,
  MapPin,
  Smartphone,
  Monitor,
  Tablet,
  ExternalLink,
  Download,
  Clock,
  Users,
  Eye,
  ArrowUpRight,
  Search,
  X,
  ShieldCheck,
  Filter,
} from 'lucide-react';
import {
  AdminVisitorAnalyticsReport,
  AnalyticsBreakdownRow,
  VisitorAnalyticsRange,
  formatDurationCompact,
} from '../../services/adminVisitorAnalyticsService';
import { exportRowsToCsv } from '../../services/adminOpsService';
import { formatChatListTimestamp } from '../../services/dateFormatter';
import { useSnackbar } from '../Snackbar';

type BreakdownView = 'pages' | 'sources' | 'geography' | 'tech' | 'recent';

interface AdminVisitorAnalyticsPanelProps {
  report: AdminVisitorAnalyticsReport | null;
  loading: boolean;
  range: VisitorAnalyticsRange;
  includeAdmin: boolean;
  onChangeRange: (next: VisitorAnalyticsRange) => void;
  onToggleIncludeAdmin: (next: boolean) => void;
}

const RANGE_OPTIONS: ReadonlyArray<{ id: VisitorAnalyticsRange; label: string }> = [
  { id: '24h', label: '24 Hours' },
  { id: '7d', label: '7 Days' },
  { id: '30d', label: '30 Days' },
  { id: 'all', label: 'All Time' },
];

const BREAKDOWN_TABS: ReadonlyArray<{ id: BreakdownView; label: string }> = [
  { id: 'pages', label: 'Pages & Funnel' },
  { id: 'sources', label: 'Sources & Campaigns' },
  { id: 'geography', label: 'Locations (Vercel)' },
  { id: 'tech', label: 'Devices & Browsers' },
  { id: 'recent', label: 'Live Visit Log' },
];

const BreakdownList: React.FC<{
  title: string;
  subtitle?: string;
  rows: AnalyticsBreakdownRow[];
  emptyText: string;
  showDuration?: boolean;
}> = ({ title, subtitle, rows, emptyText, showDuration = false }) => {
  const maxCount = Math.max(1, ...rows.map((r) => r.count));

  return (
    <div className="space-y-3 min-w-0">
      <div>
        <h3 className="text-sm font-bold text-[#191521] dark:text-white">{title}</h3>
        {subtitle && (
          <p className="text-xs text-[#655E75] dark:text-[#9C96AD] mt-0.5">{subtitle}</p>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-xs text-[#6E677D] dark:text-[#9690A6] py-5 border-y border-[#E5DCF2] dark:border-white/[0.08]">
          {emptyText}
        </p>
      ) : (
        <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
          {rows.map((row, idx) => {
            const widthPct = Math.max(4, Math.round((row.count / maxCount) * 100));
            return (
              <div key={`${row.label}-${idx}`} className="py-2.5 space-y-1.5 min-w-0">
                <div className="flex items-baseline justify-between gap-3 text-xs min-w-0">
                  <div className="min-w-0 flex items-baseline gap-2">
                    <span className="font-bold text-[#191521] dark:text-white truncate">
                      {row.label}
                    </span>
                    {row.secondary && (
                      <span className="text-[11px] text-[#6E677D] dark:text-[#9690A6] truncate">
                        {row.secondary}
                      </span>
                    )}
                  </div>
                  <div className="shrink-0 text-right tabular-nums text-[11.5px]">
                    <span className="font-bold text-[#191521] dark:text-white">
                      {row.count.toLocaleString()}
                    </span>
                    <span className="text-[#6E677D] dark:text-[#9690A6]">
                      {' · '}
                      {row.uniqueVisitors} uniq · {row.sharePct}%
                      {showDuration && row.avgDurationSec ? ` · ${formatDurationCompact(row.avgDurationSec)}` : ''}
                    </span>
                  </div>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#ECE6F6] dark:bg-white/[0.07] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-brand-interactive dark:bg-brand-accent transition-all duration-300"
                    style={{ width: `${widthPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

const AdminVisitorAnalyticsPanel: React.FC<AdminVisitorAnalyticsPanelProps> = ({
  report,
  loading,
  range,
  includeAdmin,
  onChangeRange,
  onToggleIncludeAdmin,
}) => {
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [subView, setSubView] = useState<BreakdownView>('pages');
  const [selectedBarKey, setSelectedBarKey] = useState<string | null>(null);
  const [recentQuery, setRecentQuery] = useState('');

  const timelineMax = useMemo(() => {
    const list = report?.timeline || [];
    return Math.max(1, ...list.map((p) => p.pageviews));
  }, [report?.timeline]);

  const activeBar = useMemo(() => {
    const list = report?.timeline || [];
    if (list.length === 0) return null;
    if (selectedBarKey) {
      const found = list.find((p) => p.key === selectedBarKey);
      if (found) return found;
    }
    return list[list.length - 1];
  }, [report?.timeline, selectedBarKey]);

  const filteredRecent = useMemo(() => {
    const list = report?.recentVisits || [];
    const q = recentQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (v) =>
        v.path.toLowerCase().includes(q) ||
        v.locationLabel.toLowerCase().includes(q) ||
        v.trafficSource.toLowerCase().includes(q) ||
        v.browserName.toLowerCase().includes(q) ||
        v.osName.toLowerCase().includes(q) ||
        v.deviceType.toLowerCase().includes(q) ||
        v.userRole.toLowerCase().includes(q) ||
        (v.referrerHost || '').toLowerCase().includes(q)
    );
  }, [report?.recentVisits, recentQuery]);

  const handleExportVisitorsCsv = () => {
    const list = report?.recentVisits || [];
    if (list.length === 0) {
      showSnackbar('No visitor records in this timeframe to export.', 'info');
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    exportRowsToCsv(
      `everything-beauty-visitors-${range}-${today}.csv`,
      [
        'Visited At',
        'Page Path',
        'Section',
        'Location',
        'Country Code',
        'Traffic Source',
        'Referrer',
        'UTM Campaign',
        'Device',
        'OS',
        'Browser',
        'Screen Size',
        'Role',
        'Visitor Type',
        'Duration (Seconds)',
      ],
      list.map((v) => [
        v.createdAt,
        v.path,
        v.pageGroup,
        v.locationLabel,
        v.countryCode || '',
        v.trafficSource,
        v.referrerHost || 'Direct',
        v.utmCampaign || '',
        v.deviceType,
        v.osName,
        v.browserName,
        v.screenBucket || '',
        v.userRole,
        v.isReturning ? 'Returning' : 'New',
        v.durationSeconds,
      ])
    );
    showSnackbar(`Exported ${list.length} visitor records to CSV.`, 'success');
  };

  const renderDeviceIcon = (deviceType: string) => {
    if (deviceType === 'Mobile') return <Smartphone className="w-3.5 h-3.5 shrink-0 text-brand-interactive" />;
    if (deviceType === 'Tablet') return <Tablet className="w-3.5 h-3.5 shrink-0 text-brand-interactive" />;
    return <Monitor className="w-3.5 h-3.5 shrink-0 text-brand-interactive" />;
  };

  return (
    <div className="space-y-8 min-w-0 overflow-x-clip">
      {/* Top Range Selector + Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#E5DCF2] dark:border-white/[0.08]">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar">
          {RANGE_OPTIONS.map((opt) => {
            const active = range === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  setSelectedBarKey(null);
                  onChangeRange(opt.id);
                }}
                className={`relative pb-2.5 text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'font-bold text-[#191521] dark:text-white'
                    : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                }`}
              >
                <span>{opt.label}</span>
                {active && (
                  <motion.span
                    layoutId="visitor-range-underline"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 32 }
                    }
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onToggleIncludeAdmin(!includeAdmin)}
            className={`min-h-[40px] px-4 rounded-full text-xs font-bold border inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all ${
              includeAdmin
                ? 'bg-brand-interactive text-white border-brand-interactive'
                : 'bg-white dark:bg-white/[0.05] text-[#4E475B] dark:text-[#CFC9DE] border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50'
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            <span>{includeAdmin ? 'Including Admin' : 'Admin Excluded'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportVisitorsCsv}
            className="min-h-[40px] px-4 rounded-full bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Live Online Visitors Right Now + Vercel Companion Link */}
      <section className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-l-2 border-emerald-500 pl-4 py-1.5">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-700 dark:text-emerald-400">
            <Radio className="w-4 h-4 shrink-0" />
            <span className="tabular-nums">
              {loading && !report
                ? 'Checking live visitors...'
                : `${report?.liveOnlineCount || 0} ${(report?.liveOnlineCount || 0) === 1 ? 'visitor' : 'visitors'} online in the last 5 minutes`}
            </span>
          </div>
          <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
            Powered directly by Vercel edge geolocation headers and live session heartbeats — zero ad-blocker drop-off, privacy-safe daily visitor hashing, and automatic crawler filtering ({report?.botHitsFiltered || 0} bot hits excluded).
          </p>
        </div>

        <a
          href="https://vercel.com/confidence-s-projects/everything-beautyapp/analytics"
          target="_blank"
          rel="noopener noreferrer"
          className="self-start lg:self-center shrink-0 min-h-[40px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5 active:scale-95 transition-all"
        >
          <span>Vercel Web Analytics</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </a>
      </section>

      {/* Active Online Visitors Detail List (when anyone is browsing right now) */}
      {(report?.liveVisitors || []).length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-bold text-emerald-700 dark:text-emerald-400">
            Browsing right now
          </h2>
          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {(report?.liveVisitors || []).slice(0, 6).map((lv) => (
              <div
                key={lv.sessionId}
                className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {renderDeviceIcon(lv.deviceType)}
                  <span className="font-bold text-[#191521] dark:text-white truncate">
                    {lv.path}
                  </span>
                  <span className="text-[#6E677D] dark:text-[#9690A6] truncate">
                    · {lv.locationLabel}
                  </span>
                </div>
                <div className="text-[11.5px] text-[#5E586B] dark:text-[#A09BAE] tabular-nums shrink-0">
                  {lv.source} · {lv.browserName} on {lv.osName} · {lv.userRole} · {formatDurationCompact(lv.durationSeconds)}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Headline Visitor KPIs (8 real unboxed metrics) */}
      <section
        aria-label="Visitor headline metrics"
        className="grid grid-cols-2 sm:grid-cols-4 gap-y-5 gap-x-4 py-5 border-y border-[#E5DCF2] dark:border-white/[0.08]"
      >
        <div>
          <div className="text-xs font-semibold text-brand-interactive inline-flex items-center gap-1.5">
            <Eye className="w-3.5 h-3.5" />
            <span>Pageviews</span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {(report?.totalPageviews || 0).toLocaleString()}
          </div>
          <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            {report?.avgPagesPerSession || 0} pages per session
          </p>
        </div>

        <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
          <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
            <Users className="w-3.5 h-3.5" />
            <span>Unique Visitors</span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {(report?.uniqueVisitors || 0).toLocaleString()}
          </div>
          <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            {(report?.totalSessions || 0).toLocaleString()} total sessions
          </p>
        </div>

        <div className="sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08]">
          <div className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] inline-flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5" />
            <span>Avg Stay &amp; Bounce</span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {formatDurationCompact(report?.avgDurationSeconds || 0)}
          </div>
          <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            {report?.bounceRatePct || 0}% single-page bounce
          </p>
        </div>

        <div className="pl-4 border-l border-[#E5DCF2] dark:border-white/[0.08]">
          <div className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] inline-flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>New vs Returning</span>
          </div>
          <div className="text-2xl font-bold tabular-nums text-[#191521] dark:text-white mt-1">
            {report?.newVisitorsCount || 0} / {report?.returningVisitorsCount || 0}
          </div>
          <p className="text-[11px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
            {report?.returningSharePct || 0}% returning · Guests {report?.roleSplit.guest || 0} · Customers {report?.roleSplit.customer || 0} · Agents {report?.roleSplit.agent || 0}
          </p>
        </div>
      </section>

      {/* Interactive Traffic Timeline Bar Chart */}
      <section className="space-y-3 pb-6 border-b border-[#E5DCF2] dark:border-white/[0.08]">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-[#191521] dark:text-white">
              Traffic Over Time ({range === '24h' ? 'Hourly' : 'Daily'})
            </h2>
            <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5">
              Tap or hover any bar to inspect exact pageviews and unique visitors for that window.
            </p>
          </div>
          {activeBar && (
            <div className="text-xs font-bold tabular-nums text-brand-interactive">
              {activeBar.label}: {activeBar.pageviews.toLocaleString()} views · {activeBar.uniqueVisitors.toLocaleString()} unique
            </div>
          )}
        </div>

        <div className="pt-2 overflow-x-auto no-scrollbar">
          <div className="min-w-[460px] h-44 flex items-end gap-1.5 border-b border-[#E5DCF2] dark:border-white/[0.08] pb-2">
            {(report?.timeline || []).map((pt, idx) => {
              const barPct = pt.pageviews > 0 ? Math.max(8, Math.round((pt.pageviews / timelineMax) * 100)) : 3;
              const isSelected = activeBar?.key === pt.key;
              const showTick =
                (report?.timeline.length || 0) <= 10 ||
                idx === 0 ||
                idx === (report?.timeline.length || 1) - 1 ||
                idx % Math.ceil((report?.timeline.length || 1) / 6) === 0;
              return (
                <button
                  key={pt.key}
                  type="button"
                  onMouseEnter={() => setSelectedBarKey(pt.key)}
                  onFocus={() => setSelectedBarKey(pt.key)}
                  onClick={() => setSelectedBarKey(pt.key)}
                  aria-label={`${pt.label}: ${pt.pageviews} views, ${pt.uniqueVisitors} unique visitors`}
                  className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 group cursor-pointer focus:outline-none"
                >
                  <div className="w-full flex-1 flex items-end justify-center">
                    <div
                      className={`w-full max-w-[26px] rounded-t-md transition-all duration-200 ${
                        pt.pageviews === 0
                          ? 'bg-[#E5DCF2]/70 dark:bg-white/[0.06]'
                          : isSelected
                            ? 'bg-brand-interactive dark:bg-brand-accent'
                            : 'bg-brand-interactive/55 dark:bg-brand-accent/55 group-hover:bg-brand-interactive dark:group-hover:bg-brand-accent'
                      }`}
                      style={{ height: `${barPct}%` }}
                    />
                  </div>
                  <span
                    className={`text-[10px] tabular-nums leading-none whitespace-nowrap ${
                      isSelected
                        ? 'font-bold text-[#191521] dark:text-white'
                        : showTick
                          ? 'text-[#6E677D] dark:text-[#9690A6]'
                          : 'text-transparent'
                    }`}
                  >
                    {pt.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Detailed Breakdown Section Tabs */}
      <div className="space-y-6">
        <div className="flex items-center gap-5 overflow-x-auto no-scrollbar border-b border-black/[0.08] dark:border-white/[0.09]">
          {BREAKDOWN_TABS.map((tab) => {
            const active = subView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubView(tab.id)}
                className={`relative pb-3 text-xs sm:text-sm whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'font-bold text-[#191521] dark:text-white'
                    : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                }`}
              >
                <span>{tab.label}</span>
                {active && (
                  <motion.span
                    layoutId="visitor-breakdown-subtab"
                    transition={
                      prefersReducedMotion
                        ? { duration: 0 }
                        : { type: 'spring', stiffness: 460, damping: 32 }
                    }
                    className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* SUB-TAB 1: PAGES & CONVERSION FUNNEL */}
        {subView === 'pages' && (
          <div className="space-y-8">
            {/* Conversion Funnel */}
            <section className="space-y-3">
              <div>
                <h3 className="text-sm font-bold text-[#191521] dark:text-white">
                  Visitor-to-Booking Funnel
                </h3>
                <p className="text-xs text-[#655E75] dark:text-[#9C96AD] mt-0.5">
                  Tracks how sessions move from landing on Everything Beauty to browsing services, starting checkout/sign-up, and placing live bookings.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 py-4 border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {(report?.funnel || []).map((step, i) => (
                  <div
                    key={step.id}
                    className={
                      i > 0
                        ? 'sm:pl-4 sm:border-l border-[#E5DCF2] dark:border-white/[0.08] space-y-1.5'
                        : 'space-y-1.5'
                    }
                  >
                    <p className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE]">
                      {i + 1}. {step.label}
                    </p>
                    <div className="flex items-baseline gap-2">
                      <span className="text-xl font-bold tabular-nums text-[#191521] dark:text-white">
                        {step.count.toLocaleString()}
                      </span>
                      <span className="text-xs font-bold tabular-nums text-brand-interactive">
                        {step.rateFromStartPct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full rounded-full bg-[#ECE6F6] dark:bg-white/[0.07] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-brand-interactive dark:bg-brand-accent"
                        style={{ width: `${Math.max(step.count > 0 ? 6 : 0, step.rateFromStartPct)}%` }}
                      />
                    </div>
                    {step.dropFromPrevPct !== null && (
                      <p className="text-[11px] text-[#6E677D] dark:text-[#9690A6] tabular-nums">
                        {step.dropFromPrevPct}% drop-off from step {i}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </section>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
              <BreakdownList
                title="Most Visited Pages"
                subtitle="Exact routes ranked by views, unique visitors, and average stay."
                rows={report?.topPages || []}
                emptyText="Page traffic appears automatically as visitors browse the live site."
                showDuration
              />
              <div className="space-y-8">
                <BreakdownList
                  title="Top Landing (Entry) Pages"
                  subtitle="The very first page each visitor session opens."
                  rows={report?.entryPages || []}
                  emptyText="Landing pages will populate as new sessions arrive."
                />
                <BreakdownList
                  title="Traffic by Site Section"
                  rows={report?.pageGroups || []}
                  emptyText="Section distribution will appear once visits are recorded."
                />
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: TRAFFIC SOURCES, REFERRERS & UTM CAMPAIGNS */}
        {subView === 'sources' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <BreakdownList
              title="Traffic Channels"
              subtitle="Instagram, WhatsApp, Google, TikTok, Direct, and social/in-app referrals."
              rows={report?.trafficSources || []}
              emptyText="Traffic channels populate automatically as links are opened."
            />
            <div className="space-y-8">
              <BreakdownList
                title="Exact Referring Domains"
                subtitle="External hosts sending visitors to everythingbeauty.app."
                rows={report?.referrers || []}
                emptyText="No external referring domains recorded in this period yet."
              />
              <BreakdownList
                title="UTM Marketing Campaigns"
                subtitle="Add ?utm_source=instagram&utm_campaign=lagos_launch to track ads and bio links."
                rows={report?.utmCampaigns || []}
                emptyText="No UTM-tagged links visited in this period yet."
              />
            </div>
          </div>
        )}

        {/* SUB-TAB 3: GEOGRAPHY (VERCEL EDGE CITIES, STATES & COUNTRIES) */}
        {subView === 'geography' && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <BreakdownList
              title="Top Cities"
              subtitle="Detected at Vercel edge from live visitor traffic."
              rows={report?.cities || []}
              emptyText="Visitor cities appear here in real time from Vercel edge geolocation."
            />
            <BreakdownList
              title="States & Regions"
              subtitle="Nigerian states (Lagos, Oyo, FCT Abuja, Rivers, etc.) and global regions."
              rows={report?.regions || []}
              emptyText="State and regional breakdown will populate as visitors arrive."
            />
            <BreakdownList
              title="Countries"
              subtitle="Country-level traffic share."
              rows={report?.countries || []}
              emptyText="Country data will populate as visitors arrive."
            />
          </div>
        )}

        {/* SUB-TAB 4: DEVICES, OS, BROWSERS & SCREEN SIZES */}
        {subView === 'tech' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <BreakdownList
              title="Devices (Phone vs Desktop)"
              subtitle="Helps verify mobile-first priority on iPhone and Android."
              rows={report?.devices || []}
              emptyText="Device split will appear as visitors browse."
            />
            <BreakdownList
              title="Browsers & In-App Webviews"
              subtitle="Detects Safari, Chrome, plus Instagram, WhatsApp, and TikTok in-app browsers."
              rows={report?.browsers || []}
              emptyText="Browser details will appear as visitors browse."
            />
            <BreakdownList
              title="Operating Systems"
              rows={report?.operatingSystems || []}
              emptyText="OS breakdown will appear as visitors browse."
            />
            <BreakdownList
              title="Top Viewport Sizes"
              subtitle="Real screen dimensions of your visitors."
              rows={report?.screenSizes || []}
              emptyText="Viewport dimensions will appear as visitors browse."
            />
          </div>
        )}

        {/* SUB-TAB 5: LIVE RECENT VISITS LOG */}
        {subView === 'recent' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-[#191521] dark:text-white">
                  Recent Real Visits ({filteredRecent.length})
                </h3>
                <p className="text-xs text-[#655E75] dark:text-[#9C96AD] mt-0.5">
                  Latest 50 non-bot visits with location, source, device, and stay time.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={recentQuery}
                  onChange={(e) => setRecentQuery(e.target.value)}
                  placeholder="Filter city, page, browser, source..."
                  className="w-full min-h-[40px] pl-9 pr-8 py-1.5 rounded-full bg-white dark:bg-white/[0.05] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-xs font-medium outline-none focus:border-brand-interactive"
                />
                {recentQuery && (
                  <button
                    type="button"
                    onClick={() => setRecentQuery('')}
                    aria-label="Clear filter"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {filteredRecent.length === 0 ? (
              <p className="text-xs text-[#6E677D] dark:text-[#9690A6] py-8 border-y border-[#E5DCF2] dark:border-white/[0.08] text-center">
                No matching visits recorded in this period yet. Visit any public page on everythingbeauty.app to see live telemetry stream in immediately.
              </p>
            ) : (
              <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
                {filteredRecent.map((v) => (
                  <div
                    key={v.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        {renderDeviceIcon(v.deviceType)}
                        <span className="font-bold text-[#191521] dark:text-white break-all">
                          {v.path}
                        </span>
                        <span className="text-[#6E677D] dark:text-[#9690A6]">
                          · {v.pageGroup}
                        </span>
                        <span className="font-semibold text-brand-interactive">
                          · {v.trafficSource}
                          {v.utmCampaign ? ` (${v.utmCampaign})` : ''}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-[#5E586B] dark:text-[#A09BAE]">
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{v.locationLabel}</span>
                        </span>
                        <span>
                          {v.browserName} · {v.osName}
                          {v.screenBucket ? ` · ${v.screenBucket}` : ''}
                        </span>
                        <span>
                          {v.isReturning ? 'Returning' : 'New'} · {v.userRole}
                        </span>
                        {v.referrerHost && (
                          <span className="inline-flex items-center gap-0.5">
                            <ArrowUpRight className="w-3 h-3 shrink-0" />
                            <span>{v.referrerHost}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-left sm:text-right tabular-nums text-[11.5px]">
                      <div className="font-bold text-[#191521] dark:text-white">
                        {formatChatListTimestamp(v.createdAt)}
                      </div>
                      <div className="text-[#6E677D] dark:text-[#9690A6]">
                        {v.durationSeconds > 0
                          ? `Stayed ${formatDurationCompact(v.durationSeconds)}`
                          : 'Landing hit'}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Subtle Footer Note on Geo Precision */}
      <p className="text-[11.5px] text-[#6E677D] dark:text-[#9690A6] flex items-start gap-2">
        <Globe className="w-3.5 h-3.5 shrink-0 mt-0.5 text-brand-interactive" />
        <span>
          City and state geolocation is supplied directly by Vercel&apos;s edge network on every request. No raw IP addresses are stored in Supabase — unique visitors are counted using a daily rotating one-way hash.
        </span>
      </p>
    </div>
  );
};

export default AdminVisitorAnalyticsPanel;
