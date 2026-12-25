import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import { Search, X, Clock, TrendingUp, Tag, User, Star, MapPin, Zap, BadgeCheck, Loader2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Service, Agent, VerificationStatus } from '../types';
import { IOS_MORPH_SNAPPY } from './motion/iosMorph';
import {
  searchUnifiedIntelligently,
  getRecentSearches,
  saveRecentSearch,
  clearRecentSearches,
  TRENDING_SEARCH_TAGS,
  UnifiedSearchResults,
  AiNormalizedQuery,
} from '../services/intelligentSearch';

interface IntelligentSearchBarProps {
  value: string;
  onChange: (query: string) => void;
  services?: Service[];
  agents?: Agent[];
  placeholder?: string;
  className?: string;
  onFilterToggle?: () => void;
  showFiltersToggle?: boolean;
  /** 'glass' renders a liquid-glass pill; it needs colorful content behind it to be visible. */
  variant?: 'default' | 'glass';
  /** Optional Layer 2 normalized query override for complex conversational phrases. */
  aiOverride?: AiNormalizedQuery | null;
  /** Subtle indicator while Layer 2 is refining a complex phrase. */
  isRefining?: boolean;
}

/** Hidden SVG filters referenced by `.glass-search` through backdrop-filter: url(#...). */
const GlassRefractionFilters: React.FC = () => (
  <svg aria-hidden="true" focusable="false" width="0" height="0" className="absolute pointer-events-none">
    <defs>
      <filter id="glass-refraction" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="2" result="softNoise" />
        <feDisplacementMap in="SourceGraphic" in2="softNoise" scale="12" xChannelSelector="R" yChannelSelector="G" />
      </filter>
      <filter id="glass-refraction-focus" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feTurbulence type="fractalNoise" baseFrequency="0.012 0.03" numOctaves="2" seed="7" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="2" result="softNoise" />
        <feDisplacementMap in="SourceGraphic" in2="softNoise" scale="22" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </defs>
  </svg>
);

export const IntelligentSearchBar: React.FC<IntelligentSearchBarProps> = ({
  value,
  onChange,
  services = [],
  agents = [],
  placeholder = 'Search services, beauty agents, hairstyles, glam, locations...',
  className = '',
  onFilterToggle,
  showFiltersToggle = false,
  variant = 'default',
  aiOverride = null,
  isRefining = false,
}) => {
  const isGlass = variant === 'glass';
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion() ?? false;
  const [isOpen, setIsOpen] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [unifiedResults, setUnifiedResults] = useState<UnifiedSearchResults | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load recent searches
  useEffect(() => {
    setRecentSearches(getRecentSearches());
  }, []);

  // Compute live unified preview when user types
  useEffect(() => {
    if (value.trim().length > 0) {
      const res = searchUnifiedIntelligently(services, agents, value, aiOverride);
      setUnifiedResults(res);
    } else {
      setUnifiedResults(null);
    }
  }, [value, services, agents, aiOverride]);

  // Click outside listener to dismiss flyout
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleSelectQuery = (query: string) => {
    saveRecentSearch(query);
    setRecentSearches(getRecentSearches());
    onChange(query);
    setIsOpen(false);
  };

  const handleClearHistory = (e: React.MouseEvent) => {
    e.stopPropagation();
    clearRecentSearches();
    setRecentSearches([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      setIsOpen(false);
      inputRef.current?.blur();
    } else if (e.key === 'Enter') {
      if (value.trim()) {
        saveRecentSearch(value);
        setRecentSearches(getRecentSearches());
      }
      setIsOpen(false);
    }
  };

  const intent = unifiedResults?.intent;
  const hasIntentInsights = Boolean(
    isRefining ||
      (intent &&
        (intent.detectedLocationLabel ||
          intent.detectedMaxPrice ||
          intent.detectedMinPrice ||
          intent.detectedMaxDurationMins ||
          intent.matchedCategories.length > 0 ||
          intent.aiSummary))
  );

  return (
    <div ref={containerRef} className={`relative max-w-2xl mx-auto w-full z-40 h-[56px] sm:h-[64px] ${className}`}>
      {isGlass && <GlassRefractionFilters />}

      {/* Unified Smooth Expanding Search Surface (GPU-light, zero layout-thrash lag) */}
      <div
        className={`absolute inset-x-0 top-0 overflow-hidden transition-all duration-200 ${
          isOpen
            ? 'z-50 rounded-3xl bg-white dark:bg-[#151518] border border-brand-interactive/35 shadow-[0_20px_54px_rgba(20,8,38,0.18)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.7)]'
            : isGlass
              ? 'z-10 rounded-[28px] glass-search border border-white/40 dark:border-white/15'
              : 'z-10 rounded-[28px] bg-white dark:bg-[#161616] border border-[#E2E8F0] dark:border-[#2C2C2C] shadow-[0_8px_30px_rgba(0,0,0,0.06),0_1px_3px_rgba(0,0,0,0.04)] dark:shadow-[0_10px_35px_rgba(0,0,0,0.5),0_2px_8px_rgba(0,0,0,0.3)]'
        }`}
      >
        {/* Top Search Input Row (stays anchored inside the continuously morphing container) */}
        <div className="relative group flex items-center">
          <div
            className={`absolute left-5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center transition-colors z-10 ${
              isOpen ? 'text-brand-interactive' : 'text-[#6C757D] group-focus-within:text-brand-interactive'
            }`}
          >
            <Search className="w-5 h-5" />
          </div>

          <input
            ref={inputRef}
            type="text"
            value={value}
            placeholder={placeholder}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              onChange(e.target.value);
              if (!isOpen) setIsOpen(true);
            }}
            onKeyDown={handleKeyDown}
            style={{ paddingLeft: '3.5rem', paddingRight: showFiltersToggle ? '6rem' : '3.5rem' }}
            className="relative z-10 w-full app-search-input h-[56px] sm:h-[64px] text-sm sm:text-base font-medium bg-transparent border-0 outline-none text-[#1A1A1A] dark:text-white placeholder:text-[#5F6670] dark:placeholder:text-[#9898A4]"
          />

          <div className="absolute right-3.5 top-1/2 -translate-y-1/2 flex items-center space-x-1.5 z-10">
            {value && (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                onClick={() => {
                  onChange('');
                  setIsOpen(true);
                  inputRef.current?.focus();
                }}
                className="p-2 rounded-full text-[#6C757D] hover:text-[#1A1A1A] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
                title="Clear search"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </motion.button>
            )}

            {showFiltersToggle && onFilterToggle && (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                onClick={onFilterToggle}
                className="px-3 py-1.5 rounded-xl bg-brand-surface dark:bg-[#222] border border-[#E2E8F0] dark:border-[#333] hover:border-brand-interactive text-xs font-bold text-[#6C757D] hover:text-brand-interactive transition-colors cursor-pointer"
              >
                Filters
              </motion.button>
            )}
          </div>
        </div>

        {/* Continuously Stretched Autocomplete & Suggestions Interior */}
        <AnimatePresence initial={false}>
          {isOpen && (
            <motion.div
              key="search-morph-interior"
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={IOS_MORPH_SNAPPY}
              className="border-t border-black/[0.06] dark:border-white/[0.08] max-h-[70vh] overflow-y-auto overscroll-contain"
              data-lenis-prevent
            >
              {/* Natural Language Intent Strip (clean, unboxed, zero pills) */}
              {hasIntentInsights && (
                <div className="px-4 py-3 bg-brand-interactive/[0.04] dark:bg-brand-interactive/10 border-b border-brand-interactive/15 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs">
                  {isRefining ? (
                    <span className="font-semibold text-brand-interactive dark:text-brand-accent flex items-center gap-1.5">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Understanding your search...</span>
                    </span>
                  ) : (
                    <>
                      <span className="font-semibold text-brand-interactive dark:text-brand-accent flex items-center gap-1">
                        <Zap className="w-3.5 h-3.5" />
                        <span>{intent?.aiSummary ? intent.aiSummary : 'Understood:'}</span>
                      </span>
                      {!intent?.aiSummary && intent?.matchedCategories?.map((cat) => (
                        <span key={cat} className="font-semibold text-[#1A1A1A] dark:text-white">
                          {cat}
                        </span>
                      ))}
                      {intent?.detectedLocationLabel && (
                        <span className="font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-brand-interactive" />
                          <span>{intent.detectedLocationLabel}</span>
                        </span>
                      )}
                      {intent?.detectedMinPrice && intent?.detectedMaxPrice ? (
                        <span className="font-semibold text-[#1A1A1A] dark:text-white tabular-nums">
                          ₦{intent.detectedMinPrice.toLocaleString()} – ₦{intent.detectedMaxPrice.toLocaleString()}
                        </span>
                      ) : intent?.detectedMaxPrice ? (
                        <span className="font-semibold text-[#1A1A1A] dark:text-white tabular-nums">
                          Under ₦{intent.detectedMaxPrice.toLocaleString()}
                        </span>
                      ) : null}
                      {intent?.detectedMaxDurationMins && (
                        <span className="font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1">
                          <Clock className="w-3 h-3 text-amber-500" />
                          <span>Within {intent.detectedMaxDurationMins} mins</span>
                        </span>
                      )}
                      {intent?.isLuxuryIntent && (
                        <span className="font-semibold text-amber-600 dark:text-amber-400">
                          Luxury tier
                        </span>
                      )}
                    </>
                  )}
                </div>
              )}

              {/* When search has text: Live Autocomplete & Matches Preview */}
              {value.trim().length > 0 && unifiedResults && (
                <div className="p-4 space-y-4">
                  {/* Top Matching Services Preview (Instant Row Hits) */}
                  {unifiedResults.services.length > 0 && (
                    <div>
                      <span className="text-xs font-semibold text-[#6C757D] dark:text-[#8E8E9A] block mb-2">
                        Matching services
                      </span>
                      <div className="divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                        {unifiedResults.services.map((svc) => (
                          <motion.div
                            key={svc.id}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.985 }}
                            onClick={() => {
                              saveRecentSearch(value);
                              setIsOpen(false);
                              navigate(`/services/${svc.slug || svc.id}`);
                            }}
                            className="flex items-center justify-between gap-3 py-2.5 px-2 -mx-2 rounded-xl hover:bg-brand-interactive/[0.07] transition-colors cursor-pointer group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <div className="w-11 h-11 rounded-xl bg-brand-surface dark:bg-[#222] overflow-hidden shrink-0">
                                {svc.image ? (
                                  <img
                                    src={svc.image}
                                    alt={svc.name}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-brand-interactive">
                                    <Tag className="w-4 h-4" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-bold text-[#1A1A1A] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                                  {svc.name}
                                </p>
                                <p className="text-[11px] text-[#6C757D] dark:text-[#9A9AA6] truncate">
                                  {[svc.agentName, svc.agentLocation, svc.durationMins ? `${svc.durationMins} mins` : null]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs sm:text-sm font-bold text-brand-primary dark:text-brand-accent tabular-nums shrink-0">
                              ₦{(svc.price ?? 0).toLocaleString()}
                            </span>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}
                  {/* Live Suggestions */}
                  {unifiedResults.suggestions.length > 0 && (
                    <div>
                      <span className="text-xs font-semibold text-[#6C757D] dark:text-[#8E8E9A] block mb-2">
                        Suggested searches
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {unifiedResults.suggestions.map((sug) => (
                          <motion.button
                            key={sug}
                            type="button"
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                            onClick={() => handleSelectQuery(sug)}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-surface/80 dark:bg-white/[0.06] text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/12 hover:text-brand-interactive transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Tag className="w-3 h-3 text-brand-interactive" />
                            <span>{sug}</span>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Top Specialist Matches Preview */}
                  {unifiedResults.agents.length > 0 && (
                    <div>
                      <span className="text-xs font-semibold text-[#6C757D] dark:text-[#8E8E9A] block mb-2">
                        Matching beauty agents
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {unifiedResults.agents.map((agent) => (
                          <motion.div
                            key={agent.id}
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                            onClick={() => {
                              saveRecentSearch(value);
                              setIsOpen(false);
                              navigate(`/${agent.slug || agent.id}`);
                            }}
                            className="flex items-center p-2.5 rounded-2xl bg-brand-surface/65 dark:bg-white/[0.04] hover:bg-brand-interactive/10 transition-colors cursor-pointer group"
                          >
                            <div className="w-10 h-10 rounded-full aspect-square bg-brand-interactive/10 text-brand-interactive flex items-center justify-center font-bold text-xs overflow-hidden shrink-0 mr-3">
                              {(agent.image || agent.avatar) ? (
                                <img
                                  src={agent.image || agent.avatar}
                                  alt={agent.name}
                                  className="w-full h-full rounded-full object-cover"
                                />
                              ) : (
                                <User className="w-4 h-4" />
                              )}
                            </div>
                            <div className="truncate flex-1 min-w-0">
                              <div className="flex items-center gap-1 min-w-0">
                                <span className="text-xs font-bold text-[#1A1A1A] dark:text-white group-hover:text-brand-interactive transition-colors truncate">
                                  {agent.name}
                                </span>
                                {agent.verificationStatus === VerificationStatus.VERIFIED && (
                                  <BadgeCheck
                                    className="w-3.5 h-3.5 shrink-0"
                                    fill="#1D9BF0"
                                    stroke="#FFFFFF"
                                    strokeWidth={2}
                                    aria-label="Verified beauty agent"
                                  />
                                )}
                              </div>
                              <div className="text-[11px] text-[#6C757D] dark:text-[#9A9AA6] truncate">
                                {agent.specialty}
                              </div>
                            </div>
                            <div className="flex items-center space-x-1 text-xs font-bold text-[#1A1A1A] dark:text-white shrink-0 ml-2">
                              <Star className="w-3 h-3 text-amber-400 fill-current" />
                              <span className="tabular-nums">{(agent.rating ?? 5.0).toFixed(1)}</span>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Press Enter helper */}
                  <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between text-xs text-[#6C757D]">
                    <span>
                      Press <kbd className="px-1.5 py-0.5 rounded bg-black/5 dark:bg-white/10 font-mono font-bold">Enter</kbd> to see all matching results
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        saveRecentSearch(value);
                        setIsOpen(false);
                      }}
                      className="font-semibold text-brand-interactive hover:underline cursor-pointer"
                    >
                      View All
                    </button>
                  </div>
                </div>
              )}

              {/* When search is empty: Recent & Trending */}
              {value.trim().length === 0 && (
                <div className="p-4 space-y-5">
                  {/* Recent Searches */}
                  {recentSearches.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-[#6C757D] dark:text-[#8E8E9A] flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-brand-interactive" />
                          <span>Recent searches</span>
                        </span>
                        <button
                          type="button"
                          onClick={handleClearHistory}
                          className="text-xs text-[#6C757D] hover:text-brand-interactive hover:underline cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {recentSearches.map((term) => (
                          <motion.button
                            key={term}
                            type="button"
                            whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                            onClick={() => handleSelectQuery(term)}
                            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-surface/80 dark:bg-white/[0.06] text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/12 hover:text-brand-interactive transition-colors cursor-pointer flex items-center gap-1.5"
                          >
                            <Clock className="w-3 h-3 text-[#6C757D]" />
                            <span>{term}</span>
                          </motion.button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Trending Beauty Searches */}
                  <div>
                    <span className="text-xs font-semibold text-[#6C757D] dark:text-[#8E8E9A] flex items-center gap-1.5 mb-2.5">
                      <TrendingUp className="w-3.5 h-3.5 text-brand-interactive" />
                      <span>Popular right now</span>
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {TRENDING_SEARCH_TAGS.map((tag) => (
                        <motion.button
                          key={tag}
                          type="button"
                          whileTap={prefersReducedMotion ? undefined : { scale: 0.95 }}
                          onClick={() => handleSelectQuery(tag)}
                          className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-brand-surface/80 dark:bg-white/[0.06] text-[#1A1A1A] dark:text-white hover:bg-brand-interactive/12 hover:text-brand-interactive transition-colors cursor-pointer flex items-center gap-1.5"
                        >
                          <Tag className="w-3 h-3 text-brand-interactive" />
                          <span>{tag}</span>
                        </motion.button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default IntelligentSearchBar;
