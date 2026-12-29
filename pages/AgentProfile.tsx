import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence, animate } from 'framer-motion';
import {
  ShieldCheck,
  Star,
  Users,
  Calendar,
  Award,
  Phone,
  MapPin,
  AlertCircle,
  Play,
  User,
  LayoutGrid,
  UserPlus,
  UserCheck,
  Heart,
  Bookmark,
  ChevronLeft,
  Share2,
  Film,
  Layers,
  MessageCircle,
  ExternalLink,
  Check,
  Copy,
  X,
  Clock,
  Rows3,
  ArrowRight,
  BadgeCheck,
  MoreHorizontal,
  Eye
} from 'lucide-react';
import { Agent, Service, VerificationStatus, UserRole } from '../types';
import { smoothScrollTo } from '../components/SmoothScroll';
import InstagramMediaCarousel, {
  CarouselMediaSlide,
  InstagramCarouselDots,
} from '../components/InstagramMediaCarousel';
import ServiceCaptionText from '../components/ServiceCaptionText';
import { formatInstagramPostTime, formatExactPostTooltip } from '../services/dateFormatter';
import { formatPhoneNumberForWhatsApp } from '../services/whatsappService';
import {
  getAgentById,
  getServices,
  getServicesByAgentId,
  isVideoUrl,
  getFollowCounts,
  getFollowers,
  getFollowing,
  getMyFollowingIds,
  setFollow,
  getLikedServiceIds,
  setServiceLike,
  getFavoriteServiceIds,
  setServiceFavorite,
  type SocialUser
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import BookingModal from '../components/BookingModal';
import BookingChatDrawer from '../components/BookingChatDrawer';
import LottieEmptyState from '../components/LottieEmptyState';
import { setLastAgentId, clearLastAgentId, markPendingScrollRestore, prepareAuthRedirect } from '../services/navigationState';
import { canonicalizeCategory, getPublicAppOrigin, buildPublicShareUrl } from '../constants';
import { notifyProfileViewed, notifyServiceLiked } from '../services/emailService';

export function getInitialsSvg(name: string) {
  const initials = name
    ? name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .substring(0, 2)
      .toUpperCase()
    : 'A';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="50" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="38" font-weight="bold" text-anchor="middle" dominant-baseline="central">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

function formatCompactViews(count?: number): string {
  const n = Math.max(0, Math.round(Number(count || 0)));
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(n);
}

function formatCompactNaira(price?: number): string {
  const n = Math.max(0, Math.round(Number(price || 0)));
  if (n >= 1_000_000) return `₦${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1_000) return `₦${Math.round(n / 1_000).toLocaleString()}k`;
  return `₦${n.toLocaleString()}`;
}

// 4 Profile Tabs
type ProfileTab = 'services' | 'reels' | 'community' | 'liked';

// Animated Counter Component for squircle follower/following stats
const AnimatedStatCount: React.FC<{ value: number }> = ({ value }) => {
  const [display, setDisplay] = useState(value);
  const [bump, setBump] = useState(0);
  const prev = React.useRef(value);

  useEffect(() => {
    if (prev.current === value) return;
    const controls = animate(prev.current, value, {
      duration: 0.5,
      ease: 'easeOut',
      onUpdate: (v) => setDisplay(Math.round(v))
    });
    prev.current = value;
    setBump((b) => b + 1);
    return () => controls.stop();
  }, [value]);

  return (
    <motion.span
      key={bump}
      initial={{ scale: bump === 0 ? 1 : 1.3, y: bump === 0 ? 0 : -3 }}
      animate={{ scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 450, damping: 16 }}
      className="inline-block tabular-nums font-black"
    >
      {display.toLocaleString()}
    </motion.span>
  );
};

// Real Social Media Brand SVGs
const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12.031 2C6.516 2 2.025 6.49 2.025 12.006a10.02 10.02 0 0 0 1.583 5.424L2 22l4.707-1.545a9.98 9.98 0 0 0 5.324 1.551h.005c5.514 0 10.005-4.49 10.005-10.006C22.041 6.49 17.55 2 12.031 2zm0 18.326h-.004a8.27 8.27 0 0 1-4.223-1.157l-.303-.18-3.136 1.028 1.047-3.056-.197-.315a8.293 8.293 0 0 1-1.272-4.64c0-4.57 3.719-8.289 8.29-8.289 4.568 0 8.286 3.719 8.286 8.289 0 4.57-3.718 8.29-8.287 8.29zm4.544-6.208c-.249-.125-1.472-.727-1.7-.81-.229-.083-.395-.125-.561.125-.166.25-.644.81-.789.977-.145.166-.291.187-.54.062s-1.05-.387-2-1.234c-.739-.659-1.238-1.473-1.383-1.722-.145-.25-.015-.385.109-.509.112-.112.249-.291.374-.436.125-.145.166-.25.249-.416.083-.166.042-.312-.021-.437-.062-.125-.561-1.352-.769-1.851-.202-.486-.407-.42-.56-.428l-.478-.008c-.166 0-.436.062-.664.312-.229.25-.873.853-.873 2.08s.894 2.413 1.019 2.58c.125.166 1.76 2.687 4.263 3.768.595.257 1.06.41 1.423.526.598.19 1.142.163 1.572.099.48-.072 1.472-.602 1.68-1.185.207-.582.207-1.081.145-1.185-.062-.104-.228-.166-.477-.291z" />
  </svg>
);

const InstagramIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
  </svg>
);

const XTwitterIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
  </svg>
);

const FacebookIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z" />
  </svg>
);

const TikTokIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" fill="currentColor">
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
  </svg>
);

// Custom Share Modal Component
export const getAppBaseUrl = getPublicAppOrigin;

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  agent: Agent;
  handle: string;
}

const ShareModal: React.FC<ShareModalProps> = ({ isOpen, onClose, agent, handle }) => {
  const [copied, setCopied] = useState(false);
  const { showSnackbar } = useSnackbar();
  const shareUrl = buildPublicShareUrl(`/agent/${agent.slug || agent.id}`);
  const shareText = `Book ${agent.name}${agent.specialty ? `, ${agent.specialty} beauty agent` : ''} on Everything Beauty:`;

  if (!isOpen) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    showSnackbar?.('Profile link copied! Ready to share.', 'success');
    setTimeout(() => setCopied(false), 2500);
  };

  const handleWhatsApp = () => {
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText} ${shareUrl}`)}`, '_blank');
  };

  const handleInstagram = () => {
    navigator.clipboard.writeText(shareUrl);
    showSnackbar?.('Profile link copied! Share it on your Instagram Story or DM', 'success');
    window.open('https://www.instagram.com', '_blank');
  };

  const handleTikTok = () => {
    navigator.clipboard.writeText(shareUrl);
    showSnackbar?.('Profile link copied! Paste it in your TikTok bio or video', 'success');
    window.open('https://www.tiktok.com', '_blank');
  };

  const handleTwitter = () => {
    window.open(`https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  const handleFacebook = () => {
    window.open(`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`, '_blank');
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 15 }}
          transition={{ type: 'spring', damping: 25, stiffness: 350 }}
          className="relative w-full max-w-md bg-white dark:bg-[#141414] rounded-3xl shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D] p-5 sm:p-6 overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-3 border-b border-[#E9ECEF] dark:border-[#252525]">
            <div className="flex items-center space-x-2.5">
              <div className="p-2 rounded-xl bg-brand-interactive/10 text-brand-interactive">
                <Share2 className="w-4 h-4" />
              </div>
              <h3 className="font-serif font-black text-base text-[#1A1A1A] dark:text-white">
                Share Beauty Agent Profile
              </h3>
            </div>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/5 text-[#6C757D] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Profile Snapshot */}
          <div className="flex items-center space-x-3 my-4 p-3 rounded-2xl bg-brand-surface dark:bg-[#1C1C1C] border border-[#E9ECEF] dark:border-[#2A2A2A]">
            <img
              src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
              alt={agent.name}
              className="w-12 h-12 rounded-full object-cover shrink-0 border border-black/10 dark:border-white/10"
              onError={(e) => {
                e.currentTarget.src = getInitialsSvg(agent.name);
              }}
            />
            <div className="min-w-0">
              <h4 className="font-bold text-sm text-[#1A1A1A] dark:text-white truncate">
                {agent.name}
              </h4>
              <p className="text-xs text-brand-interactive font-medium truncate">
                {agent.specialty || 'Beauty Agent'}
              </p>
              <p className="text-[11px] text-[#6C757D] dark:text-[#A0A0A0]">
                {handle}
              </p>
            </div>
          </div>

          {/* Quick Social Channels - Real Branded SVGs and Colors */}
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 mb-4">
            {/* WhatsApp */}
            <button
              onClick={handleWhatsApp}
              className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#25D366]/10 hover:bg-[#25D366]/20 border border-[#25D366]/30 text-[#25D366] transition-all group cursor-pointer shadow-sm active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-[#25D366] text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-110 transition-transform">
                <WhatsAppIcon className="w-5 h-5 fill-current" />
              </div>
              <span className="text-[11px] font-black tracking-tight text-[#1A1A1A] dark:text-white">WhatsApp</span>
            </button>

            {/* TikTok */}
            <button
              onClick={handleTikTok}
              className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 border border-[#E9ECEF] dark:border-[#333] text-[#1A1A1A] dark:text-white transition-all group cursor-pointer shadow-sm active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-black dark:bg-white text-white dark:text-black flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-110 transition-transform">
                <TikTokIcon className="w-5 h-5 fill-current" />
              </div>
              <span className="text-[11px] font-black tracking-tight text-[#1A1A1A] dark:text-white">TikTok</span>
            </button>

            {/* Instagram */}
            <button
              onClick={handleInstagram}
              className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#E1306C]/10 hover:bg-[#E1306C]/20 border border-[#E1306C]/30 text-[#E1306C] transition-all group cursor-pointer shadow-sm active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-110 transition-transform">
                <InstagramIcon className="w-5 h-5 fill-current" />
              </div>
              <span className="text-[11px] font-black tracking-tight text-[#1A1A1A] dark:text-white">Instagram</span>
            </button>

            {/* X / Twitter */}
            <button
              onClick={handleTwitter}
              className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 border border-[#E9ECEF] dark:border-[#333] text-[#1A1A1A] dark:text-white transition-all group cursor-pointer shadow-sm active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-black dark:bg-white text-white dark:text-black flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-110 transition-transform">
                <XTwitterIcon className="w-4 h-4 fill-current" />
              </div>
              <span className="text-[11px] font-black tracking-tight text-[#1A1A1A] dark:text-white">X</span>
            </button>

            {/* Facebook */}
            <button
              onClick={handleFacebook}
              className="flex flex-col items-center justify-center p-2.5 rounded-2xl bg-[#1877F2]/10 hover:bg-[#1877F2]/20 border border-[#1877F2]/30 text-[#1877F2] transition-all group cursor-pointer shadow-sm active:scale-95"
            >
              <div className="w-10 h-10 rounded-xl bg-[#1877F2] text-white flex items-center justify-center mb-1.5 shadow-sm group-hover:scale-110 transition-transform">
                <FacebookIcon className="w-5 h-5 fill-current" />
              </div>
              <span className="text-[11px] font-black tracking-tight text-[#1A1A1A] dark:text-white">Facebook</span>
            </button>
          </div>

          {/* Copy Link Strip */}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[#6C757D] dark:text-[#A0A0A0]">
              Page Link
            </label>
            <div className="flex items-center space-x-2">
              <input
                type="text"
                readOnly
                value={shareUrl}
                className="flex-1 px-3 py-2.5 rounded-xl bg-brand-surface dark:bg-[#1C1C1C] text-xs text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none select-all truncate"
              />
              <button
                onClick={handleCopy}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center space-x-1.5 shrink-0 cursor-pointer active:scale-95 ${copied
                  ? 'bg-emerald-600 text-white'
                  : 'bg-brand-interactive text-white hover:bg-[#5B2B8E]'
                  }`}
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 stroke-[3]" />
                    <span>Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

// Auto-plays video tile when scrolled past/into viewport
const AutoPlayVideoTile: React.FC<{ src: string; poster?: string; muted?: boolean }> = ({ src, poster, muted = true }) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = muted;
    }
  }, [muted]);

  useEffect(() => {
    const video = videoRef.current;
    const container = containerRef.current;
    if (!video || !container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            video.play().catch(() => { });
          } else {
            video.pause();
          }
        });
      },
      { threshold: 0.35 }
    );

    observer.observe(container);
    return () => observer.disconnect();
  }, [src]);

  return (
    <div ref={containerRef} className="w-full h-full">
      <video
        ref={videoRef}
        src={src}
        poster={poster}
        muted={muted}
        loop
        playsInline
        preload="metadata"
        className="w-full h-full object-cover"
      />
    </div>
  );
};

// Seamless Edge-to-Edge Instagram Post Item for Services (Zero Floating Card Boxes)
interface InstagramServicePostCardProps {
  service: Service;
  agent: Agent;
  cleanHandle: string;
  isLiked: boolean;
  isFavorite: boolean;
  isOwnProfile: boolean;
  onToggleLike: (e: React.MouseEvent) => void;
  onToggleFavorite: (e: React.MouseEvent) => void;
  onBookService: (service: Service) => void;
  onOpenChat: () => void;
}

const InstagramServicePostCard: React.FC<InstagramServicePostCardProps> = ({
  service,
  agent,
  cleanHandle,
  isLiked,
  isFavorite,
  isOwnProfile,
  onToggleLike,
  onToggleFavorite,
  onBookService,
  onOpenChat,
}) => {
  const { showSnackbar } = useSnackbar();
  const articleRef = useRef<HTMLElement | null>(null);
  const [isInView, setIsInView] = useState(false);
  const [heartBurst, setHeartBurst] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [slideIdx, setSlideIdx] = useState(0);

  useEffect(() => {
    const el = articleRef.current;
    if (!el) return;
    const obs = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => setIsInView(entry.isIntersecting));
      },
      { threshold: 0.35 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const mediaSlides = useMemo<CarouselMediaSlide[]>(() => {
    const list: CarouselMediaSlide[] = [];
    const seen = new Set<string>();
    const add = (url?: string, explicitType?: 'image' | 'video', thumbnail?: string) => {
      if (!url || !url.trim()) return;
      const clean = url.trim();
      if (seen.has(clean)) return;
      seen.add(clean);
      list.push({
        type: explicitType === 'video' || isVideoUrl(clean) ? 'video' : 'image',
        url: clean,
        thumbnail,
      });
    };
    add(service.image);
    (service.gallery || []).forEach((item) => add(item.url, item.type, item.thumbnail));
    return list;
  }, [service.image, service.gallery]);

  const handleMediaDoubleTap = () => {
    setHeartBurst(true);
    setTimeout(() => setHeartBurst(false), 900);
    if (!isLiked) {
      onToggleLike({ stopPropagation: () => { }, preventDefault: () => { } } as React.MouseEvent);
    }
  };

  const handleShareClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const url = buildPublicShareUrl(`/services/${service.slug || service.id}`);
    navigator.clipboard.writeText(url);
    showSnackbar?.(`Direct link to "${service.name}" copied.`, 'success');
  };

  const handleOpenInAppChat = (e: React.MouseEvent) => {
    e.stopPropagation();
    onOpenChat();
  };

  return (
    <motion.article
      ref={articleRef}
      id={`post-service-${service.id}`}
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22 }}
      className="py-5 sm:py-6 first:pt-2 scroll-mt-32 bg-transparent min-w-0 overflow-x-clip"
    >
      {/* 1. COMPACT INSTAGRAM POST HEADER (Unboxed, Direct on Page) */}
      <div className="px-3.5 sm:px-4 md:px-0 pb-2.5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full aspect-square overflow-hidden ring-1 ring-black/[0.08] dark:ring-white/[0.14] bg-brand-surface dark:bg-[#1E1E1E] shrink-0">
            <img
              src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
              alt={agent.name}
              className="w-full h-full rounded-full object-cover object-center block"
              onError={(e) => {
                e.currentTarget.src = getInitialsSvg(agent.name);
              }}
            />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1 min-w-0">
              <span className="font-bold text-[13.5px] sm:text-sm text-[#111111] dark:text-white truncate">
                {cleanHandle}
              </span>
              {agent.verificationStatus === VerificationStatus.VERIFIED && (
                <BadgeCheck
                  className="w-[15px] h-[15px] shrink-0"
                  fill="#1D9BF0"
                  stroke="#FFFFFF"
                  strokeWidth={2}
                  aria-label="Verified beauty agent"
                />
              )}
              {service.category && (
                <>
                  <span className="text-[#8E8E8E] text-xs shrink-0">·</span>
                  <span className="text-[12.5px] font-medium text-[#6C6578] dark:text-[#9A95A6] truncate">
                    {service.category}
                  </span>
                </>
              )}
            </div>
            <p className="text-[12px] text-[#6C6578] dark:text-[#9A95A6] flex items-center gap-1 min-w-0 leading-tight mt-0.5">
              <span className="truncate">
                {service.agentLocation || agent.location || 'Doorstep service'}
              </span>
              {service.createdAt && formatInstagramPostTime(service.createdAt) && (
                <>
                  <span className="shrink-0 opacity-60">·</span>
                  <time
                    dateTime={service.createdAt}
                    title={formatExactPostTooltip(service.createdAt)}
                    className="shrink-0 text-[#8A8496] dark:text-[#8E8999]"
                  >
                    {formatInstagramPostTime(service.createdAt)}
                  </time>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1 text-[12px] font-medium text-[#6C6578] dark:text-[#9A95A6] tabular-nums shrink-0">
          <Clock className="w-3.5 h-3.5 shrink-0 opacity-80" />
          <span>{service.durationMins || 60} min</span>
        </div>
      </div>

      {/* 2. PURE EDGE-TO-EDGE 3:4 MEDIA CANVAS (Zero Floating Price Pills Over Photography) */}
      <InstagramMediaCarousel
        slides={mediaSlides}
        activeIndex={slideIdx}
        onIndexChange={setSlideIdx}
        aspectClass="aspect-[3/4]"
        frameClassName="rounded-none md:rounded-md"
        showCounterBadge={false}
        isInView={isInView}
        videoControls="none"
        ariaLabel={service.name}
        onDoubleTapMedia={handleMediaDoubleTap}
        overlay={
          <AnimatePresence>
            {heartBurst && (
              <motion.div
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: [0, 1.3, 1], opacity: [0, 1, 0] }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.85, ease: 'easeOut' }}
                className="absolute inset-0 flex items-center justify-center pointer-events-none z-20"
              >
                <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-[0_4px_20px_rgba(244,63,94,0.6)]" />
              </motion.div>
            )}
          </AnimatePresence>
        }
      />

      {/* Clean Instagram Carousel Dots Directly Below Media */}
      {mediaSlides.length > 1 && (
        <InstagramCarouselDots
          total={mediaSlides.length}
          activeIndex={slideIdx}
          onSelect={setSlideIdx}
          className="pt-2.5 pb-0.5"
        />
      )}

      {/* 3. AUTHENTIC INSTAGRAM ACTION ROW (Left: Like · Chat · Share | Right: Bookmark — Zero Cropping) */}
      <div className="px-3.5 sm:px-4 md:px-0 pt-2 pb-1 flex items-center justify-between">
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onToggleLike}
            aria-label={isLiked ? 'Unlike service' : 'Like service'}
            title={isLiked ? 'Unlike' : 'Like'}
            className="-ml-1.5 p-1.5 text-[#111111] dark:text-white active:scale-90 transition-transform cursor-pointer"
          >
            <Heart
              className={`w-[24px] h-[24px] stroke-[1.9] transition-colors ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-[#111111] dark:text-white'
                }`}
            />
          </button>

          {!isOwnProfile && (
            <button
              type="button"
              onClick={handleOpenInAppChat}
              aria-label={`Message ${agent.name}`}
              title={`Message ${agent.name}`}
              className="p-1.5 text-[#111111] dark:text-white hover:text-brand-interactive dark:hover:text-brand-accent active:scale-90 transition-all cursor-pointer"
            >
              <MessageCircle className="w-[23px] h-[23px] stroke-[1.9]" />
            </button>
          )}

          <button
            type="button"
            onClick={handleShareClick}
            aria-label={`Share ${service.name}`}
            title="Share service link"
            className="p-1.5 text-[#111111] dark:text-white hover:text-brand-interactive dark:hover:text-brand-accent active:scale-90 transition-all cursor-pointer"
          >
            <Share2 className="w-[21px] h-[21px] stroke-[1.9]" />
          </button>
        </div>

        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={isFavorite ? 'Remove from saved' : 'Save service'}
          title={isFavorite ? 'Remove from saved' : 'Save service'}
          className="-mr-1.5 p-1.5 text-[#111111] dark:text-white active:scale-90 transition-transform cursor-pointer"
        >
          <Bookmark
            className={`w-[23px] h-[23px] stroke-[1.9] transition-colors ${isFavorite ? 'text-amber-500 fill-amber-500' : 'text-[#111111] dark:text-white'
              }`}
          />
        </button>
      </div>

      {/* 4. PRICE, CAPTION & DETAILS (Pure Unboxed Instagram Typography) */}
      <div className="px-3.5 sm:px-4 md:px-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13.5px]">
          <span className="text-[15px] font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
            ₦{service.price.toLocaleString()}
          </span>
          <span className="text-[#8E8E8E]">·</span>
          <span className="inline-flex items-center gap-1 font-semibold text-[#111111] dark:text-white tabular-nums">
            <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
            <span>{service.rating > 0 ? service.rating.toFixed(1) : '5.0'}</span>
            {service.reviewCount > 0 && (
              <span className="font-normal text-[#6C6578] dark:text-[#9A95A6]">
                ({service.reviewCount})
              </span>
            )}
          </span>
          <span className="text-[#8E8E8E]">·</span>
          <span className="text-[13px] font-medium text-[#5E586B] dark:text-[#A8A2B5]">
            Doorstep available
          </span>
        </div>

        <ServiceCaptionText
          description={service.description}
          maxChars={120}
          isExpanded={isExpanded}
          onToggleExpand={setIsExpanded}
          prefixHandle={cleanHandle}
          prefixTitle={service.name}
          className="text-[14px] leading-[1.48] text-[#191521] dark:text-[#EDEDED] break-words [overflow-wrap:anywhere]"
        />

        {/* 5. COMPACT GOOGLE-ROUNDED BOOK CTA + DETAILS LINK */}
        <div className="pt-2.5 flex items-center justify-between gap-3">
          {!isOwnProfile ? (
            <button
              type="button"
              onClick={() => onBookService(service)}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-[13.5px] sm:text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all cursor-pointer shadow-sm shadow-brand-interactive/20 shrink-0"
            >
              <Calendar className="w-4 h-4 shrink-0" />
              <span>Book This Service</span>
            </button>
          ) : (
            <Link
              to={`/services/${service.slug || service.id}`}
              className="min-h-[44px] px-6 py-2.5 rounded-full bg-[#EFEAF6] dark:bg-[#222222] text-[#191521] dark:text-white hover:bg-[#E4DCF0] dark:hover:bg-[#2C2C2C] text-[13.5px] font-bold inline-flex items-center justify-center gap-2 active:scale-[0.97] transition-all shrink-0"
            >
              <span>View Listing</span>
            </Link>
          )}

          <Link
            to={`/services/${service.slug || service.id}`}
            className="text-[13px] font-semibold text-[#6C6578] dark:text-[#9A95A6] hover:text-brand-interactive dark:hover:text-brand-accent transition-colors inline-flex items-center gap-1 py-2 shrink-0"
          >
            <span>Details & reviews</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </motion.article>
  );
};

const AgentProfile: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, currentUser, profile } = useAuth();
  const { showSnackbar } = useSnackbar();

  const servicesSectionRef = useRef<HTMLDivElement>(null);
  const [serviceViewMode, setServiceViewMode] = useState<'grid' | 'feed'>('grid');
  const [isBookingNudgeActive, setIsBookingNudgeActive] = useState(false);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('all');

  const [agent, setAgent] = useState<Agent | null>(null);

  useEffect(() => {
    if (agent?.name) {
      document.title = `${agent.name} — Everything Beauty`;
    }
  }, [agent?.name]);
  const [services, setServices] = useState<Service[]>([]);
  const [allServices, setAllServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Active Tab: services | reels | community | liked
  const [activeTab, setActiveTab] = useState<ProfileTab>('services');
  const [communitySubTab, setCommunitySubTab] = useState<'followers' | 'following'>('followers');

  // Share Modal & Avatar Lightbox state
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isAvatarLightboxOpen, setIsAvatarLightboxOpen] = useState(false);

  useEffect(() => {
    if (!isAvatarLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsAvatarLightboxOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isAvatarLightboxOpen]);

  // Social state
  const [counts, setCounts] = useState<{ followers: number; following: number }>({ followers: 0, following: 0 });
  const [followers, setFollowers] = useState<SocialUser[]>([]);
  const [following, setFollowing] = useState<SocialUser[]>([]);
  const [myFollowingIds, setMyFollowingIds] = useState<string[]>([]);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [followBusy, setFollowBusy] = useState<string | null>(null);

  // Booking Modal
  const [selectedServiceForBooking, setSelectedServiceForBooking] = useState<Service | null>(null);

  // Categories derived for filtering - normalized to canonical pillars
  const serviceCategories = useMemo(() => {
    const cats = new Set<string>();
    services.forEach((s) => {
      const canonical = canonicalizeCategory(s.category);
      if (canonical) {
        cats.add(canonical);
      }
    });
    return ['all', ...Array.from(cats)];
  }, [services]);

  const filteredServices = useMemo(() => {
    if (selectedCategoryFilter === 'all') return services;
    return services.filter((s) => {
      const canonical = canonicalizeCategory(s.category);
      return canonical?.toLowerCase() === selectedCategoryFilter.toLowerCase();
    });
  }, [services, selectedCategoryFilter]);

  // Book Now action: redirects & smoothly scrolls to transformed Instagram-style services feed
  const handleBookNowClick = () => {
    if (services.length === 0) {
      showSnackbar?.('This beauty agent has not published any bookable services yet.', 'info');
      return;
    }
    setActiveTab('services');
    setServiceViewMode('feed');
    setIsBookingNudgeActive(true);

    requestAnimationFrame(() => {
      setTimeout(() => {
        if (servicesSectionRef.current) {
          servicesSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 80);
    });
  };

  // URL listener: supports /agent/:id?book=true and #services
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search);
    const shouldBook = searchParams.get('book') === 'true' || location.hash === '#services';
    if (shouldBook && services.length > 0 && !loading) {
      setActiveTab('services');
      setServiceViewMode('feed');
      setIsBookingNudgeActive(true);
      setTimeout(() => {
        servicesSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }, [location.search, location.hash, services.length, loading]);

  // Fast initial social metrics (counts + my follow status only)
  const loadSocialCounts = async (agentId: string) => {
    try {
      const [c, liked, favs, mine] = await Promise.all([
        getFollowCounts(agentId),
        user ? getLikedServiceIds(user.id) : Promise.resolve([] as string[]),
        user ? getFavoriteServiceIds(user.id) : Promise.resolve([] as string[]),
        user ? getMyFollowingIds(user.id) : Promise.resolve([] as string[])
      ]);

      setCounts({ followers: c.followers, following: c.following });
      setLikedIds(liked);
      setFavoriteIds(favs);
      setMyFollowingIds(mine);
    } catch {
      setCounts({ followers: 0, following: 0 });
    }
  };

  // Lazy-load detailed user list when Community tab is clicked
  const loadCommunityProfiles = async (agentId: string) => {
    try {
      const [fr, fg] = await Promise.all([
        getFollowers(agentId),
        getFollowing(agentId)
      ]);
      setFollowers(fr);
      setFollowing(fg);
    } catch {
      setFollowers([]);
      setFollowing([]);
    }
  };

  const loadData = async () => {
    if (!id) return;
    if (!agent || (agent.id !== id && agent.slug !== id)) {
      setLoading(true);
    }
    setError(null);

    const agentRes = await getAgentById(id);

    if (agentRes.error || !agentRes.data) {
      setError(agentRes.error || 'Artist profile not found');
      clearLastAgentId();
      setLoading(false);
      return;
    }

    const loadedAgent = agentRes.data;
    const realAgentId = loadedAgent.id;
    setAgent(loadedAgent);
    setLastAgentId(loadedAgent.slug || realAgentId);

    // Upgrade legacy /agent/<id>, /agents/<slug>, or /<uuid> URL silently to direct root /<slug>
    const canonicalPath = `/${loadedAgent.slug || realAgentId}`;
    if (location.pathname !== canonicalPath) {
      navigate(`${canonicalPath}${location.search}${location.hash}`, { replace: true });
    }

    const agentServicesRes = await getServicesByAgentId(realAgentId);
    setServices(agentServicesRes.data || []);
    setLoading(false);

    // Fast non-blocking social counts
    void loadSocialCounts(realAgentId);
    void notifyProfileViewed({
      agentId: realAgentId,
      agentName: loadedAgent.name,
      viewerId: user?.id,
      viewerLocation: currentUser?.address || profile?.location || undefined
    });
  };

  // Stale-While-Revalidate: Listen for background fresh updates silently
  useEffect(() => {
    if (!id) return;
    const onCacheUpdated = (e: Event) => {
      const customEvent = e as CustomEvent<{ key: string; data: any }>;
      if (customEvent.detail?.key === `agent:${id}` && customEvent.detail.data) {
        setAgent(customEvent.detail.data);
      }
      if (customEvent.detail?.key === `services:agent:${id}` && customEvent.detail.data) {
        setServices(customEvent.detail.data);
      }
    };
    window.addEventListener('eb:cache-updated', onCacheUpdated);
    return () => window.removeEventListener('eb:cache-updated', onCacheUpdated);
  }, [id]);

  // Lazy-load secondary tabs on demand
  useEffect(() => {
    if (activeTab === 'community' && followers.length === 0 && following.length === 0 && agent?.id) {
      void loadCommunityProfiles(agent.id);
    }
    if (activeTab === 'liked' && allServices.length === 0) {
      getServices().then(res => {
        if (res.data) setAllServices(res.data);
      });
    }
  }, [activeTab, agent?.id]);

  useEffect(() => {
    loadData();
  }, [id, user?.id]);

  const handleToggleFollow = async (targetId: string) => {
    if (!user) {
      const returnPath = agent?.slug || agent?.id || id ? `/${agent?.slug || agent?.id || id}` : '/agents';
      navigate(prepareAuthRedirect(returnPath));
      return;
    }
    const isCurrentlyFollowing = myFollowingIds.includes(targetId);
    setFollowBusy(targetId);
    const res = await setFollow(user.id, targetId, !isCurrentlyFollowing);
    setFollowBusy(null);

    if (!res.success) {
      showSnackbar?.(res.error || 'Could not update follow status', 'error');
      return;
    }

    setMyFollowingIds((prev) =>
      isCurrentlyFollowing ? prev.filter((x) => x !== targetId) : [...prev, targetId]
    );

    if (agent && targetId === agent.id) {
      setCounts((c) => ({
        ...c,
        followers: Math.max(0, c.followers + (isCurrentlyFollowing ? -1 : 1))
      }));
      showSnackbar?.(
        isCurrentlyFollowing ? `Unfollowed ${agent.name}` : `You are now following ${agent.name}`,
        'success'
      );
    }
  };

  const handleToggleLike = async (serviceId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();

    if (!user) {
      const returnPath = agent?.slug || agent?.id || id ? `/${agent?.slug || agent?.id || id}` : '/services';
      navigate(prepareAuthRedirect(returnPath));
      return;
    }

    const isLiked = likedIds.includes(serviceId);
    const res = await setServiceLike(user.id, serviceId, !isLiked);

    if (!res.success) {
      showSnackbar?.(res.error || 'Could not update like', 'error');
      return;
    }

    setLikedIds((prev) =>
      isLiked ? prev.filter((item) => item !== serviceId) : [...prev, serviceId]
    );
    if (!isLiked) {
      const likedService =
        services.find((s) => s.id === serviceId) ||
        allServices.find((s) => s.id === serviceId);
      const targetAgentId = likedService?.agentId || agent?.id;
      if (targetAgentId) {
        void notifyServiceLiked({
          agentId: targetAgentId,
          agentName: likedService?.agentName || agent?.name || 'Beauty Agent',
          serviceId,
          serviceName: likedService?.name || 'your service',
          likerId: user.id,
          likerLocation: currentUser?.address,
          serviceLocation: likedService?.agentLocation || agent?.location,
        });
      }
    }
  };

  const handleToggleFavorite = async (serviceId: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    e?.preventDefault();

    if (!user) {
      const returnPath = agent?.slug || agent?.id || id ? `/${agent?.slug || agent?.id || id}` : '/services';
      navigate(prepareAuthRedirect(returnPath));
      return;
    }

    const isFav = favoriteIds.includes(serviceId);
    const res = await setServiceFavorite(user.id, serviceId, !isFav);

    if (!res.success) {
      showSnackbar?.(res.error || 'Could not update favorites', 'error');
      return;
    }

    setFavoriteIds((prev) =>
      isFav ? prev.filter((item) => item !== serviceId) : [...prev, serviceId]
    );
    showSnackbar?.(isFav ? 'Removed service from favorites' : 'Saved service to favorites!', 'success');
  };

  // Video reels items
  const reelItems: { id: string; url: string; title: string; price?: number; viewsCount?: number; service?: Service }[] = [];
  services.forEach((s) => {
    if (isVideoUrl(s.image)) {
      reelItems.push({ id: s.id, url: s.image, title: s.name, price: s.price, viewsCount: s.viewsCount ?? 0, service: s });
    }
    if (s.gallery) {
      s.gallery.forEach((g, idx) => {
        if (g.type === 'video' || isVideoUrl(g.url)) {
          reelItems.push({ id: `${s.id}-g-${idx}`, url: g.url, title: s.name, price: s.price, viewsCount: s.viewsCount ?? 0, service: s });
        }
      });
    }
  });
  if (agent?.gallery) {
    agent.gallery.forEach((g, idx) => {
      if (g.type === 'video' || isVideoUrl(g.url)) {
        reelItems.push({ id: `agent-g-${idx}`, url: g.url, title: `${agent.name} Portfolio` });
      }
    });
  }

  const likedServices = allServices.filter((s) => likedIds.includes(s.id));
  const isAgentFollowed = agent ? myFollowingIds.includes(agent.id) : false;
  const isOwnProfile = !!user && !!agent && user.id === agent.id;
  const [isInquiryChatOpen, setIsInquiryChatOpen] = useState(false);

  const handleOpenSpecialistChat = () => {
    if (!agent) return;
    if (!user) {
      showSnackbar?.('Please sign in to message this beauty agent.', 'info');
      navigate(prepareAuthRedirect(`/${agent.slug || agent.id}`));
      return;
    }
    if (user.id === agent.id) {
      navigate('/agent/dashboard');
      return;
    }
    setIsInquiryChatOpen(true);
  };

  const cleanHandle = agent?.name
    ? '@' + agent.name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16)
    : '@beauty_specialist';

  if (loading) {
    return (
      <div className="min-h-screen pt-20 pb-20 bg-brand-background dark:bg-[#0D0D0D]">
        <div className="max-w-5xl mx-auto px-4 md:px-8 py-8 space-y-6">
          <div className="flex items-center space-x-6 md:space-x-12">
            <div className="w-18 h-18 sm:w-20 sm:h-20 md:w-36 md:h-36 lg:w-40 lg:h-40 rounded-full bg-gray-200 dark:bg-white/10 animate-pulse shrink-0" />
            <div className="flex-1 space-y-3">
              <div className="h-5 bg-gray-200 dark:bg-white/10 rounded-lg w-1/3 animate-pulse" />
              <div className="h-4 bg-gray-200 dark:bg-white/10 rounded-lg w-1/2 animate-pulse" />
              <div className="h-10 bg-gray-200 dark:bg-white/10 rounded-xl w-2/3 animate-pulse" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-[2px] -mx-4 md:mx-0 md:gap-4 pt-6">
            {[...Array(6)].map((_, i) => (
              <div key={i} className="aspect-[3/4] bg-gray-200 dark:bg-white/10 rounded-none md:rounded-2xl animate-pulse" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error || !agent) {
    return (
      <div className="min-h-screen pt-28 pb-20 text-center bg-brand-background dark:bg-[#0D0D0D] px-4">
        <div className="max-w-md mx-auto p-6 md:p-8 bg-white dark:bg-[#1A1A1A] rounded-2xl md:rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-xl">
          <AlertCircle className="w-10 h-10 md:w-12 md:h-12 text-brand-interactive mx-auto mb-3" />
          <h2 className="text-xl md:text-2xl font-serif font-black mb-1.5 text-[#1A1A1A] dark:text-white">
            Beauty Agent Not Found
          </h2>
          <p className="text-xs md:text-sm text-[#6C757D] mb-6">
            This professional profile is currently unavailable or has been moved.
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={loadData}
              className="px-5 py-2.5 bg-brand-interactive text-white rounded-xl text-xs md:text-sm font-bold shadow-md hover:bg-brand-interactive/90 transition-all cursor-pointer"
            >
              Retry
            </button>
            <Link
              to="/agents?all=true"
              onClick={() => {
                clearLastAgentId();
                markPendingScrollRestore('/agents');
              }}
              className="px-5 py-2.5 bg-brand-surface dark:bg-[#252525] rounded-xl text-xs md:text-sm font-bold text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              All Beauty Agents
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const bannerImgUrl = agent.banner && agent.banner.trim() !== ''
    ? agent.banner
    : 'https://images.unsplash.com/photo-1560066984-138dadb4c035?q=80&w=1600';

  return (
    <div className="min-h-screen bg-brand-background dark:bg-[#0D0D0D] text-[#1A1A1A] dark:text-white pb-20 pt-16 sm:pt-20 transition-colors duration-200">

      {/* 1. MOBILE TOP NAVIGATION BAR (Clean Instagram-style header: minimal back, bold centered handle, share) */}
      <div className="md:hidden sticky top-16 z-30 px-4 h-12 flex items-center justify-between border-b border-black/[0.06] dark:border-white/[0.08] bg-brand-background/95 dark:bg-[#0D0D0D]/95 backdrop-blur-md">
        <button
          type="button"
          onClick={() => {
            clearLastAgentId();
            markPendingScrollRestore('/agents');
            navigate('/agents?all=true');
          }}
          aria-label="Back to all beauty agents"
          className="w-11 h-11 -ml-2.5 flex items-center justify-center text-[#111111] dark:text-white rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
        >
          <ChevronLeft className="w-6 h-6 stroke-[2.2]" />
        </button>

        <button
          type="button"
          onClick={() => smoothScrollTo(0, { duration: 1.0 })}
          className="flex items-center justify-center min-w-0 px-2 cursor-pointer"
        >
          <span className="font-bold text-[17px] tracking-tight text-[#111111] dark:text-white truncate max-w-[220px]">
            {cleanHandle}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setIsShareModalOpen(true)}
          aria-label="Share profile"
          className="w-11 h-11 -mr-2.5 flex items-center justify-center text-[#111111] dark:text-white rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0"
          title="Share profile"
        >
          <Share2 className="w-5 h-5 stroke-[2]" />
        </button>
      </div>

      {/* 2. PROFILE HERO HEADER CONTAINER (Clean solid surface on phones, subtle banner wash on desktop) */}
      <div className="relative overflow-hidden md:border-b md:border-[#E9ECEF]/80 md:dark:border-[#222222]/80">

        {/* Desktop-Only Subtle Banner Backdrop */}
        <div className="hidden md:block absolute inset-0 pointer-events-none z-0 overflow-hidden">
          <img
            src={bannerImgUrl}
            alt=""
            className="w-full h-full object-cover object-center opacity-55 dark:opacity-50 scale-105 transition-opacity duration-500"
            onError={(e) => {
              e.currentTarget.src = 'https://images.unsplash.com/photo-1560066984-138dadb4c035?q=80&w=1600';
            }}
          />
          <div className="absolute inset-0 bg-gradient-to-b from-brand-background/45 via-brand-background/75 to-brand-background dark:from-[#0D0D0D]/45 dark:via-[#0D0D0D]/75 dark:to-[#0D0D0D] backdrop-blur-[1px]" />
        </div>

        {/* Profile Content */}
        <div className="relative z-10 max-w-5xl lg:max-w-6xl mx-auto px-4 md:px-8 lg:px-12 pt-4 sm:pt-5 pb-3 sm:pb-6">

          {/* Desktop Breadcrumb Navigation */}
          <div className="hidden md:flex items-center gap-3 text-sm font-bold text-[#6C757D] dark:text-[#A0A0A0] mb-6">
            <Link
              to="/agents?all=true"
              onClick={() => {
                clearLastAgentId();
                markPendingScrollRestore('/agents');
              }}
              className="min-h-[44px] px-4 py-2.5 rounded-2xl bg-white/90 dark:bg-[#1A1A1A]/90 border border-[#E6DCF2] dark:border-[#2C2438] text-sm font-bold text-[#1A1A1A] dark:text-white hover:border-brand-interactive/50 hover:text-brand-interactive shadow-sm backdrop-blur-md active:scale-95 transition-all inline-flex items-center gap-2"
            >
              <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
              <span>All Beauty Agents</span>
            </Link>
            <span className="text-base text-[#8C839B] dark:text-[#666]">/</span>
            <span className="text-sm font-bold text-[#1A1A1A] dark:text-white truncate max-w-sm">
              {agent.name}
            </span>
          </div>

          {/* ======================================================== */}
          {/* DESKTOP (PC) PROFILE HEADER (md:flex, bigger components) */}
          {/* ======================================================== */}
          <section className="hidden md:flex items-start space-x-10 lg:space-x-16 mb-8 pb-8 border-b border-[#E9ECEF] dark:border-[#222222]">

            {/* PC Big Avatar: Tappable circular portrait with smooth photo expansion */}
            <div className="relative shrink-0 flex flex-col items-center">
              <button
                type="button"
                onClick={() => setIsAvatarLightboxOpen(true)}
                aria-label={`View ${agent.name}'s profile photo`}
                className="group relative w-36 h-36 lg:w-44 lg:h-44 aspect-square rounded-full overflow-hidden ring-[1.5px] ring-black/[0.08] dark:ring-white/[0.14] bg-brand-surface dark:bg-[#191621] shadow-md cursor-pointer active:scale-[0.97] transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#0D0D0D]"
              >
                <img
                  src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
                  alt={agent.name}
                  onError={(e) => {
                    e.currentTarget.src = getInitialsSvg(agent.name);
                  }}
                  className="w-full h-full rounded-full object-cover object-center block transition-transform duration-300 group-hover:scale-105"
                />
              </button>
            </div>

            {/* PC Right Details: Handle, Action Buttons, Stats, Name & Bio */}
            <div className="flex-1 min-w-0 space-y-5 pt-2">

              {/* Top Row: Handle + Blue Verified Tick + Action Buttons (buttons untouched) */}
              <div className="flex items-center flex-wrap gap-4">
                <h1 className="text-2xl lg:text-3xl font-black tracking-tight text-[#1A1A1A] dark:text-white flex items-center gap-1.5">
                  <span>{cleanHandle}</span>
                  {agent.verificationStatus === VerificationStatus.VERIFIED && (
                    <BadgeCheck
                      className="w-6 h-6 text-[#1D9BF0] shrink-0"
                      fill="#1D9BF0"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      aria-label="Verified beauty agent"
                    />
                  )}
                </h1>

                <div className="flex items-center space-x-3 ml-auto">
                  {/* Follow Button (Google-rounded) */}
                  {!isOwnProfile ? (
                    <button
                      onClick={() => handleToggleFollow(agent.id)}
                      disabled={followBusy === agent.id}
                      className={`tactile-3d h-11 px-6 rounded-full text-sm font-bold flex items-center space-x-2 disabled:opacity-60 cursor-pointer ${isAgentFollowed
                        ? 'bg-brand-surface dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] hover:border-rose-500/50 hover:text-rose-500 shadow-sm'
                        : 'bg-gradient-to-r from-[#6C35A6] to-[#7B3DB8] text-white shadow-[0_4px_16px_rgba(108,53,166,0.35)] hover:shadow-[0_6px_22px_rgba(108,53,166,0.5)] border-t border-white/20'
                        }`}
                    >
                      {isAgentFollowed ? (
                        <>
                          <UserCheck className="w-4 h-4" />
                          <span>Following</span>
                        </>
                      ) : (
                        <>
                          <UserPlus className="w-4 h-4" />
                          <span>Follow</span>
                        </>
                      )}
                    </button>
                  ) : (
                    <Link
                      to="/agent/dashboard?tab=profile"
                      className="tactile-3d h-11 px-6 rounded-full text-sm font-bold bg-brand-surface dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] flex items-center space-x-2 hover:border-brand-interactive shadow-sm"
                    >
                      <span>Edit Profile</span>
                    </Link>
                  )}

                  {/* Book Now Button (Google-rounded) */}
                  <button
                    onClick={handleBookNowClick}
                    className="tactile-3d h-11 px-6 rounded-full text-sm font-bold bg-gradient-to-r from-[#6C35A6] to-[#7B3DB8] text-white shadow-[0_4px_16px_rgba(108,53,166,0.35)] hover:shadow-[0_6px_22px_rgba(108,53,166,0.5)] border-t border-white/20 flex items-center space-x-2 cursor-pointer"
                  >
                    <Calendar className="w-4 h-4" />
                    <span>Book Now</span>
                  </button>

                  {/* Protected In-App Permanent Chat Button */}
                  {!isOwnProfile && (
                    <button
                      type="button"
                      onClick={handleOpenSpecialistChat}
                      className="tactile-3d h-11 px-5 rounded-full bg-brand-surface dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] flex items-center space-x-2 hover:border-brand-interactive hover:text-brand-interactive shadow-sm cursor-pointer text-sm font-bold"
                      title={`Message ${agent.name}`}
                    >
                      <MessageCircle className="w-4 h-4 text-brand-interactive" />
                      <span>Message</span>
                    </button>
                  )}

                  {/* Custom Share Button (Opens Share Modal) */}
                  <button
                    onClick={() => setIsShareModalOpen(true)}
                    className="tactile-3d h-11 w-11 rounded-full bg-brand-surface dark:bg-[#202020] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#333] flex items-center justify-center hover:text-brand-interactive cursor-pointer"
                    title="Share profile"
                  >
                    <Share2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Middle Row: Open Unboxed Desktop Stats (Zero Pills) */}
              <div className="flex items-center gap-10 text-base lg:text-lg">
                <button
                  type="button"
                  onClick={() => setActiveTab('services')}
                  className="flex items-baseline gap-1.5 cursor-pointer group"
                >
                  <span className="font-bold tabular-nums text-[#111111] dark:text-white group-hover:text-brand-interactive transition-colors">
                    {services.length}
                  </span>
                  <span className="text-[15px] text-[#5E586B] dark:text-[#B4AFBF]">services</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('community');
                    setCommunitySubTab('followers');
                  }}
                  className="flex items-baseline gap-1.5 cursor-pointer group"
                >
                  <span className="font-bold tabular-nums text-[#111111] dark:text-white group-hover:text-brand-interactive transition-colors">
                    <AnimatedStatCount value={counts.followers} />
                  </span>
                  <span className="text-[15px] text-[#5E586B] dark:text-[#B4AFBF] group-hover:text-brand-interactive transition-colors">
                    followers
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('community');
                    setCommunitySubTab('following');
                  }}
                  className="flex items-baseline gap-1.5 cursor-pointer group"
                >
                  <span className="font-bold tabular-nums text-[#111111] dark:text-white group-hover:text-brand-interactive transition-colors">
                    <AnimatedStatCount value={counts.following} />
                  </span>
                  <span className="text-[15px] text-[#5E586B] dark:text-[#B4AFBF]">following</span>
                </button>
              </div>

              {/* Bottom Row: Name, Specialty, Badges & Bio */}
              <div className="space-y-3">
                <div>
                  <h2 className="text-lg lg:text-xl font-serif font-black text-[#1A1A1A] dark:text-white">
                    {agent.name}
                  </h2>
                  <p className="text-sm font-semibold text-brand-interactive">
                    {agent.specialty || 'Beauty Agent'}
                  </p>
                </div>

                {/* Unboxed inline metadata (no card/pill containers) */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm">
                  {agent.rating > 0 && (
                    <span className="inline-flex items-center text-amber-500 dark:text-amber-400 font-bold">
                      <Star className="w-3.5 h-3.5 fill-current mr-1" />
                      {agent.rating.toFixed(1)}
                      {agent.reviews > 0 && (
                        <span className="ml-1 text-[#6C757D] dark:text-[#A0A0A0] font-medium">
                          ({agent.reviews} reviews)
                        </span>
                      )}
                    </span>
                  )}

                  {agent.location && (
                    <span className="inline-flex items-center text-[#5E586B] dark:text-[#B8B4C4] font-medium">
                      <MapPin className="w-3.5 h-3.5 mr-1 text-brand-interactive shrink-0" />
                      {agent.location}
                    </span>
                  )}

                  {agent.experience > 0 && (
                    <span className="inline-flex items-center text-[#5E586B] dark:text-[#B8B4C4] font-medium">
                      <Award className="w-3.5 h-3.5 mr-1 text-brand-interactive shrink-0" />
                      {agent.experience}+ years experience
                    </span>
                  )}
                </div>

                {/* Clean unboxed bio sitting directly on the page */}
                <p className="text-sm lg:text-base font-medium leading-relaxed text-[#1A1A1A] dark:text-[#E8E6F0] max-w-2xl pt-0.5">
                  {agent.bio && agent.bio.trim() !== ''
                    ? agent.bio
                    : 'Certified Beauty Agent providing on-demand appointments, editorial styling, and custom glam.'}
                </p>
              </div>

            </div>
          </section>

          {/* ========================================================== */}
          {/* MOBILE (PHONE) PROFILE HEADER — Clean Editorial Instagram Scale */}
          {/* ========================================================== */}
          <section className="md:hidden">

            {/* Row 1: Large Clean Circular Avatar + Handle + Open Unboxed Stats */}
            <div className="flex items-center gap-5 mb-4 pt-1">

              {/* Generous Tappable Circular Portrait — Expands to Full Photo Lightbox */}
              <button
                type="button"
                onClick={() => setIsAvatarLightboxOpen(true)}
                aria-label={`View ${agent.name}'s profile photo`}
                className="w-[92px] h-[92px] sm:w-[104px] sm:h-[104px] aspect-square rounded-full overflow-hidden ring-[1.5px] ring-black/[0.08] dark:ring-white/[0.14] bg-brand-surface dark:bg-[#191621] shrink-0 cursor-pointer active:scale-95 transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
              >
                <img
                  src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
                  alt={agent.name}
                  onError={(e) => {
                    e.currentTarget.src = getInitialsSvg(agent.name);
                  }}
                  className="w-full h-full rounded-full object-cover object-center block"
                />
              </button>

              {/* Right Column: Handle + Open Pronounced Left-Aligned Stats (Zero Pills) */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-2.5">
                  <span className="text-[16px] sm:text-[17px] font-bold tracking-tight text-[#111111] dark:text-white truncate">
                    {cleanHandle}
                  </span>
                  <button
                    type="button"
                    onClick={() => setIsShareModalOpen(true)}
                    aria-label="More profile options"
                    className="p-1 text-[#6C6578] dark:text-[#9A95A6] hover:text-[#111111] dark:hover:text-white active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <MoreHorizontal className="w-4 h-4" />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveTab('services')}
                    className="text-left cursor-pointer active:opacity-70 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded"
                  >
                    <span className="block text-[18px] sm:text-[19px] font-bold leading-tight tracking-tight tabular-nums text-[#111111] dark:text-white">
                      {services.length}
                    </span>
                    <span className="block text-[13px] sm:text-[13.5px] font-normal leading-snug text-[#4E485B] dark:text-[#D5D1DE] mt-0.5">
                      services
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('community');
                      setCommunitySubTab('followers');
                    }}
                    className="text-left cursor-pointer active:opacity-70 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded"
                  >
                    <span className="block text-[18px] sm:text-[19px] font-bold leading-tight tracking-tight tabular-nums text-[#111111] dark:text-white">
                      <AnimatedStatCount value={counts.followers} />
                    </span>
                    <span className="block text-[13px] sm:text-[13.5px] font-normal leading-snug text-[#4E485B] dark:text-[#D5D1DE] mt-0.5">
                      followers
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('community');
                      setCommunitySubTab('following');
                    }}
                    className="text-left cursor-pointer active:opacity-70 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded"
                  >
                    <span className="block text-[18px] sm:text-[19px] font-bold leading-tight tracking-tight tabular-nums text-[#111111] dark:text-white">
                      <AnimatedStatCount value={counts.following} />
                    </span>
                    <span className="block text-[13px] sm:text-[13.5px] font-normal leading-snug text-[#4E485B] dark:text-[#D5D1DE] mt-0.5">
                      following
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Row 2: Name + Verified Badge, Specialty, Comfortable Readable Bio & Social Proof */}
            <div className="mb-4 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h1 className="text-[16px] sm:text-[17px] font-bold text-[#111111] dark:text-white leading-snug tracking-tight">
                  {agent.name}
                </h1>
                {agent.verificationStatus === VerificationStatus.VERIFIED && (
                  <BadgeCheck
                    className="w-[18px] h-[18px] text-[#1D9BF0] shrink-0"
                    fill="#1D9BF0"
                    stroke="#FFFFFF"
                    strokeWidth={2}
                    aria-label="Verified beauty agent"
                  />
                )}
              </div>

              <p className="text-[14px] font-medium text-[#6C6578] dark:text-[#9A95A6] leading-snug">
                {agent.specialty || 'Beauty Agent'}
              </p>

              {/* Comfortable Mobile Bio Reading Size (Sweet Spot: 14.5px) */}
              <p className="pt-1 text-[14.5px] sm:text-[15px] font-normal leading-[1.48] text-[#191521] dark:text-[#F2EFF8]">
                {agent.bio && agent.bio.trim() !== ''
                  ? agent.bio
                  : 'Certified Beauty Agent providing on-demand appointments, editorial styling, and custom glam.'}
              </p>

              {/* Unboxed Inline Metadata (Rating · Location · Experience) */}
              {(agent.rating > 0 || agent.location || agent.experience > 0) && (
                <div className="pt-1.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[13.5px]">
                  {agent.rating > 0 && (
                    <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400 font-semibold tabular-nums">
                      <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                      <span>{agent.rating.toFixed(1)}</span>
                      {agent.reviews > 0 && (
                        <span className="text-[#6C6578] dark:text-[#9A95A6] font-normal">
                          ({agent.reviews})
                        </span>
                      )}
                    </span>
                  )}

                  {agent.location && (
                    <span className="inline-flex items-center gap-1 text-[#5E586B] dark:text-[#B8B4C4] font-medium">
                      <MapPin className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent shrink-0" />
                      <span>{agent.location}</span>
                    </span>
                  )}

                  {agent.experience > 0 && (
                    <span className="inline-flex items-center gap-1 text-[#5E586B] dark:text-[#B8B4C4] font-medium">
                      <Award className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent shrink-0" />
                      <span>{agent.experience}+ yrs</span>
                    </span>
                  )}
                </div>
              )}

              {/* Instagram-Style Community Social Proof Row */}
              {followers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('community');
                    setCommunitySubTab('followers');
                  }}
                  className="pt-2 flex items-center gap-2.5 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded"
                >
                  <div className="flex items-center -space-x-2 shrink-0">
                    {followers.slice(0, 2).map((person) => (
                      <img
                        key={person.id}
                        src={person.avatar && person.avatar.trim() !== '' ? person.avatar : getInitialsSvg(person.name)}
                        alt={person.name}
                        onError={(e) => {
                          e.currentTarget.src = getInitialsSvg(person.name);
                        }}
                        className="w-6 h-6 rounded-full aspect-square object-cover ring-2 ring-brand-background dark:ring-[#0D0D0D]"
                      />
                    ))}
                  </div>
                  <span className="text-[13.5px] text-[#5E586B] dark:text-[#B8B4C4] leading-snug truncate">
                    Followed by{' '}
                    <span className="font-semibold text-[#111111] dark:text-white group-hover:text-brand-interactive dark:group-hover:text-brand-accent transition-colors">
                      {followers[0].handle || followers[0].name}
                    </span>
                    {followers.length > 1 && (
                      <>
                        {' '}and{' '}
                        <span className="font-semibold text-[#111111] dark:text-white">
                          {followers.length - 1} {followers.length === 2 ? 'other' : 'others'}
                        </span>
                      </>
                    )}
                  </span>
                </button>
              )}
            </div>

            {/* Row 3: Google-Rounded Action Row — Primary Book Now + Secondary Follow + Circular Message Icon */}
            <div className="flex items-center gap-2 mb-2">
              <button
                type="button"
                onClick={handleBookNowClick}
                className="flex-1 min-h-[44px] px-5 rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white text-[14px] font-bold flex items-center justify-center gap-1.5 active:scale-[0.97] transition-all cursor-pointer"
              >
                <Calendar className="w-4 h-4 shrink-0" />
                <span>Book Now</span>
              </button>

              {!isOwnProfile ? (
                <button
                  type="button"
                  onClick={() => handleToggleFollow(agent.id)}
                  disabled={followBusy === agent.id}
                  className="flex-1 min-h-[44px] px-5 rounded-full text-[14px] font-bold flex items-center justify-center gap-1.5 disabled:opacity-60 active:scale-[0.97] transition-all cursor-pointer bg-[#EFEAF6] dark:bg-[#262626] text-[#191521] dark:text-white hover:bg-[#E4DCF0] dark:hover:bg-[#303030]"
                >
                  {isAgentFollowed ? (
                    <>
                      <UserCheck className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" />
                      <span>Following</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" />
                      <span>Follow</span>
                    </>
                  )}
                </button>
              ) : (
                <Link
                  to="/agent/dashboard?tab=profile"
                  className="flex-1 min-h-[44px] px-5 rounded-full text-[14px] font-bold bg-[#EFEAF6] dark:bg-[#262626] text-[#191521] dark:text-white hover:bg-[#E4DCF0] dark:hover:bg-[#303030] flex items-center justify-center active:scale-[0.97] transition-all"
                >
                  <span>Edit Profile</span>
                </Link>
              )}

              {!isOwnProfile && (
                <button
                  type="button"
                  onClick={handleOpenSpecialistChat}
                  className="w-[44px] h-[44px] rounded-full bg-[#EFEAF6] dark:bg-[#262626] text-[#191521] dark:text-white hover:bg-[#E4DCF0] dark:hover:bg-[#303030] flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
                  title={`Message ${agent.name}`}
                  aria-label={`Message ${agent.name}`}
                >
                  <MessageCircle className="w-[18px] h-[18px]" />
                </button>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* 3. MAIN CONTENT CONTAINER (Pure solid background for tabs and feeds) */}
      <main
        ref={servicesSectionRef}
        id="services-section"
        className="max-w-5xl lg:max-w-6xl mx-auto px-3.5 sm:px-4 md:px-8 lg:px-12 relative z-10 pt-2"
      >

        {/* ======================================================== */}
        {/* 4. THE 4 TABS WITH ANIMATED SLIDER (ALL 4 VISIBLE & SHARP) */}
        {/* ======================================================== */}
        <nav aria-label="Profile tabs" className="border-b border-[#E9ECEF] dark:border-[#222222]">
          <div className="grid grid-cols-4 w-full">

            {/* TAB 1: SERVICES (LayoutGrid) */}
            <button
              type="button"
              onClick={() => setActiveTab('services')}
              className={`relative py-3 sm:py-3.5 flex flex-col md:flex-row items-center justify-center space-y-1 md:space-y-0 md:space-x-2 transition-colors duration-150 active:scale-95 cursor-pointer ${activeTab === 'services'
                ? 'text-[#111111] dark:text-white font-bold'
                : 'text-[#8E8E8E] dark:text-[#767676] hover:text-[#1A1A1A] dark:hover:text-white'
                }`}
              title="Services"
              aria-selected={activeTab === 'services'}
            >
              <LayoutGrid className="w-[22px] h-[22px] shrink-0" />
              <span className="hidden md:inline text-[13px] font-bold">
                Services
              </span>
              {activeTab === 'services' && (
                <motion.div
                  layoutId="profileTabSlider"
                  className="absolute bottom-0 left-3 right-3 sm:left-5 sm:right-5 h-[2px] bg-[#111111] dark:bg-white rounded-full"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
            </button>

            {/* TAB 2: REELS (Film) */}
            <button
              type="button"
              onClick={() => setActiveTab('reels')}
              className={`relative py-3 sm:py-3.5 flex flex-col md:flex-row items-center justify-center space-y-1 md:space-y-0 md:space-x-2 transition-colors duration-150 active:scale-95 cursor-pointer ${activeTab === 'reels'
                ? 'text-[#111111] dark:text-white font-bold'
                : 'text-[#8E8E8E] dark:text-[#767676] hover:text-[#1A1A1A] dark:hover:text-white'
                }`}
              title="Reels"
              aria-selected={activeTab === 'reels'}
            >
              <Film className="w-[22px] h-[22px] shrink-0" />
              <span className="hidden md:inline text-[13px] font-bold">
                Reels
              </span>
              {activeTab === 'reels' && (
                <motion.div
                  layoutId="profileTabSlider"
                  className="absolute bottom-0 left-3 right-3 sm:left-5 sm:right-5 h-[2px] bg-[#111111] dark:bg-white rounded-full"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
            </button>

            {/* TAB 3: COMMUNITY / FOLLOWERS (Users) */}
            <button
              type="button"
              onClick={() => setActiveTab('community')}
              className={`relative py-3 sm:py-3.5 flex flex-col md:flex-row items-center justify-center space-y-1 md:space-y-0 md:space-x-2 transition-colors duration-150 active:scale-95 cursor-pointer ${activeTab === 'community'
                ? 'text-[#111111] dark:text-white font-bold'
                : 'text-[#8E8E8E] dark:text-[#767676] hover:text-[#1A1A1A] dark:hover:text-white'
                }`}
              title="Community"
              aria-selected={activeTab === 'community'}
            >
              <Users className="w-[22px] h-[22px] shrink-0" />
              <span className="hidden md:inline text-[13px] font-bold">
                Community
              </span>
              {activeTab === 'community' && (
                <motion.div
                  layoutId="profileTabSlider"
                  className="absolute bottom-0 left-3 right-3 sm:left-5 sm:right-5 h-[2px] bg-[#111111] dark:bg-white rounded-full"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
            </button>

            {/* TAB 4: LIKED (Heart) */}
            <button
              type="button"
              onClick={() => setActiveTab('liked')}
              className={`relative py-3 sm:py-3.5 flex flex-col md:flex-row items-center justify-center space-y-1 md:space-y-0 md:space-x-2 transition-colors duration-150 active:scale-95 cursor-pointer ${activeTab === 'liked'
                ? 'text-rose-500 font-bold'
                : 'text-[#8E8E8E] dark:text-[#767676] hover:text-rose-500'
                }`}
              title="Liked"
              aria-selected={activeTab === 'liked'}
            >
              <Heart className={`w-[22px] h-[22px] shrink-0 ${activeTab === 'liked' ? 'fill-current' : ''}`} />
              <span className="hidden md:inline text-[13px] font-bold">
                Liked
              </span>
              {activeTab === 'liked' && (
                <motion.div
                  layoutId="profileTabSlider"
                  className="absolute bottom-0 left-3 right-3 sm:left-5 sm:right-5 h-[2px] bg-rose-500 rounded-full"
                  transition={{ type: 'spring', stiffness: 500, damping: 32 }}
                />
              )}
            </button>
          </div>
        </nav>

        {/* ======================================================== */}
        {/* 5. CONTENT FEED: 3-Column Square Tiles */}
        {/* ======================================================== */}
        <div className="pt-2 md:pt-6">
          <AnimatePresence mode="wait">

            {/* TAB 1: SERVICES */}
            {activeTab === 'services' && (
              <motion.div
                key="tab-services"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {/* 1. QUIET BOOKING GUIDE BAR (when customer clicks Book Now or opens with ?book=true) */}
                <AnimatePresence>
                  {isBookingNudgeActive && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      className="mb-3 px-3.5 py-2.5 rounded-xl bg-brand-interactive/[0.06] dark:bg-brand-interactive/[0.14] border border-brand-interactive/15 flex items-center justify-between gap-3"
                    >
                      <p className="text-xs sm:text-[13px] font-medium text-[#191521] dark:text-[#EDEDED] leading-snug">
                        Pick any service from {agent.name.split(' ')[0]} below and tap{' '}
                        <span className="font-bold text-brand-interactive dark:text-brand-accent">Book This Service</span>.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsBookingNudgeActive(false)}
                        aria-label="Dismiss guide"
                        className="p-1 rounded-full text-[#6C6578] hover:text-[#111111] dark:hover:text-white transition-colors cursor-pointer shrink-0"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </motion.div>
                  )}
                </AnimatePresence>

                {services.length > 0 ? (
                  <>
                    {/* Unboxed Editorial Category Filter & View Switcher (Zero Pills, Pure Typographic Hierarchy) */}
                    <div className="flex items-end justify-between gap-4 mb-3 md:mb-5 border-b border-black/[0.07] dark:border-white/[0.08]">
                      {/* Categories: open horizontal typographic tabs with animated hairline underline */}
                      <div className="flex items-center gap-5 sm:gap-6 overflow-x-auto no-scrollbar">
                        {serviceCategories.map((cat) => {
                          const isActive = selectedCategoryFilter === cat;
                          return (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setSelectedCategoryFilter(cat)}
                              className={`relative pb-3 text-[13.5px] sm:text-[14px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${isActive
                                ? 'font-bold text-[#111111] dark:text-white'
                                : 'font-medium text-[#7D758C] dark:text-[#8E889B] hover:text-[#111111] dark:hover:text-white'
                                }`}
                            >
                              {cat === 'all' ? (
                                <>
                                  <span>All Services</span>
                                  <span className="ml-1.5 text-[12px] font-medium tabular-nums opacity-65">
                                    {services.length}
                                  </span>
                                </>
                              ) : (
                                <span>{cat}</span>
                              )}
                              {isActive && (
                                <motion.span
                                  layoutId="agentProfileCategoryUnderline"
                                  transition={{ type: 'spring', stiffness: 480, damping: 32 }}
                                  className="absolute inset-x-0 bottom-0 h-[2px] bg-[#111111] dark:bg-white rounded-full"
                                />
                              )}
                            </button>
                          );
                        })}
                      </div>

                      {/* Unboxed View Switcher: Bare Crisp Icons (Zero Segmented Pill Shell) */}
                      <div className="flex items-center gap-3 pb-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => setServiceViewMode('grid')}
                          aria-label="Grid view"
                          aria-pressed={serviceViewMode === 'grid'}
                          title="Grid view"
                          className={`p-1 transition-colors cursor-pointer active:scale-90 ${serviceViewMode === 'grid'
                            ? 'text-[#111111] dark:text-white'
                            : 'text-[#8E889B] dark:text-[#666075] hover:text-[#111111] dark:hover:text-white'
                            }`}
                        >
                          <LayoutGrid className="w-[18px] h-[18px]" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setServiceViewMode('feed')}
                          aria-label="Feed view"
                          aria-pressed={serviceViewMode === 'feed'}
                          title="Feed view"
                          className={`p-1 transition-colors cursor-pointer active:scale-90 ${serviceViewMode === 'feed'
                            ? 'text-[#111111] dark:text-white'
                            : 'text-[#8E889B] dark:text-[#666075] hover:text-[#111111] dark:hover:text-white'
                            }`}
                        >
                          <Rows3 className="w-[18px] h-[18px]" />
                        </button>
                      </div>
                    </div>

                    {/* Mode 1: Seamless Edge-to-Edge Instagram Post Feed (No Separate Boxed Cards) */}
                    {serviceViewMode === 'feed' ? (
                      <div className="-mx-3.5 sm:-mx-4 md:mx-auto md:max-w-[540px] divide-y divide-black/[0.08] dark:divide-white/[0.09]">
                        {filteredServices.map((service) => (
                          <InstagramServicePostCard
                            key={service.id}
                            service={service}
                            agent={agent}
                            cleanHandle={cleanHandle}
                            isLiked={likedIds.includes(service.id)}
                            isFavorite={favoriteIds.includes(service.id)}
                            isOwnProfile={isOwnProfile}
                            onToggleLike={(e) => handleToggleLike(service.id, e)}
                            onToggleFavorite={(e) => handleToggleFavorite(service.id, e)}
                            onBookService={(s) => {
                              if (!user) {
                                showSnackbar?.('Please sign in or register to book this service.', 'info');
                                navigate(prepareAuthRedirect(`/book/${s.id}`));
                                return;
                              }
                              navigate(`/book/${s.id}`);
                            }}
                            onOpenChat={handleOpenSpecialistChat}
                          />
                        ))}
                      </div>
                    ) : (
                      /* Mode 2: Modern Instagram Tall Portrait 3:4 Grid (Zero Pills, Razor-Thin Dividers) */
                      <div className="grid grid-cols-3 gap-[2px] -mx-3.5 sm:-mx-4 md:mx-0 md:gap-4 lg:gap-5">
                        {filteredServices.map((service) => {
                          const isVideo = isVideoUrl(service.image);
                          const isLiked = likedIds.includes(service.id);
                          const isFavorite = favoriteIds.includes(service.id);
                          const galleryVideos = (service.gallery || []).filter(
                            (item) => item.type === 'video' || isVideoUrl(item.url)
                          );
                          const hasMultipleSlides = (service.gallery?.length || 0) > 1;
                          const firstVideoUrl = isVideo
                            ? service.image
                            : galleryVideos[0]?.url || null;
                          const hasAnyVideo = Boolean(firstVideoUrl);

                          return (
                            <div
                              key={service.id}
                              className="group relative aspect-[3/4] bg-brand-surface dark:bg-[#161616] overflow-hidden md:rounded-2xl cursor-pointer"
                              onClick={() => {
                                setServiceViewMode('feed');
                                setTimeout(() => {
                                  document.getElementById(`post-service-${service.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                }, 60);
                              }}
                            >
                              {/* Media Thumbnail with broken image fallback */}
                              {hasAnyVideo && firstVideoUrl ? (
                                <AutoPlayVideoTile
                                  src={firstVideoUrl}
                                  poster={!isVideo ? service.image : undefined}
                                />
                              ) : service.image ? (
                                <img
                                  src={service.image}
                                  alt={service.name}
                                  className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                                  loading="lazy"
                                  onError={(e) => {
                                    e.currentTarget.src = getInitialsSvg(service.name);
                                  }}
                                />
                              ) : (
                                <div className="w-full h-full flex flex-col items-center justify-center p-2 text-center bg-brand-surface dark:bg-[#1E1E1E]">
                                  <span className="text-[11px] md:text-sm font-bold text-brand-interactive line-clamp-2">
                                    {service.name}
                                  </span>
                                </div>
                              )}

                              {/* Minimal Top-Right Instagram Glyph (Pure White Icon, Zero Box/Pill) */}
                              {(hasAnyVideo || hasMultipleSlides) && (
                                <div
                                  aria-hidden="true"
                                  className="absolute top-2 right-2 md:top-3 md:right-3 text-white pointer-events-none z-10 drop-shadow-[0_1px_5px_rgba(0,0,0,0.7)]"
                                >
                                  {hasAnyVideo ? (
                                    <Play className="w-4 h-4 md:w-[18px] md:h-[18px] fill-white stroke-[1.8]" />
                                  ) : (
                                    <Layers className="w-4 h-4 md:w-[18px] md:h-[18px] stroke-[2]" />
                                  )}
                                </div>
                              )}

                              {/* Subtle Bottom Scrim: Quiet Views Left + Distinct Emerald Green Price Watermark Right */}
                              <div
                                aria-hidden="true"
                                className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/28 to-transparent pointer-events-none"
                              />
                              <div className="absolute inset-x-2 bottom-2 md:inset-x-3 md:bottom-3 flex items-end justify-between gap-1.5 pointer-events-none z-10">
                                <span
                                  aria-label={`${service.viewsCount ?? 0} views`}
                                  className="inline-flex items-center gap-1 text-[11px] md:text-[12.5px] font-medium text-white/90 tabular-nums leading-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]"
                                >
                                  <Eye className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0 opacity-90" />
                                  <span>{formatCompactViews(service.viewsCount)}</span>
                                </span>
                                <span className="text-[12px] md:text-[14.5px] font-bold tracking-tight text-emerald-300 tabular-nums leading-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] shrink-0">
                                  {formatCompactNaira(service.price)}
                                </span>
                              </div>

                              {/* PC Hover Overlay (Clean Unboxed Editorial Info + Quick Actions) */}
                              <div className="absolute inset-0 bg-black/68 opacity-0 group-hover:opacity-100 transition-opacity duration-250 p-4 lg:p-5 hidden md:flex flex-col justify-between text-white pointer-events-auto z-20">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-white/80 line-clamp-1">
                                    {service.category}
                                  </span>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={(e) => handleToggleLike(service.id, e)}
                                      className="p-1 text-white hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                                      title={isLiked ? 'Unlike' : 'Like'}
                                    >
                                      <Heart
                                        className={`w-4 h-4 ${isLiked ? 'text-rose-500 fill-rose-500' : 'text-white'}`}
                                      />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => handleToggleFavorite(service.id, e)}
                                      className="p-1 text-white hover:scale-110 active:scale-95 transition-transform cursor-pointer"
                                      title={isFavorite ? 'Remove from Favorites' : 'Save to Favorites'}
                                    >
                                      <Bookmark
                                        className={`w-4 h-4 ${isFavorite ? 'text-amber-400 fill-amber-400' : 'text-white'}`}
                                      />
                                    </button>
                                  </div>
                                </div>

                                <div>
                                  <p className="text-sm font-bold text-white/95 tabular-nums mb-1">
                                    ₦{service.price.toLocaleString()}
                                  </p>
                                  <h4 className="text-[15px] lg:text-base font-bold line-clamp-2 mb-3 leading-snug">
                                    {service.name}
                                  </h4>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (!user) {
                                          showSnackbar?.('Please sign in or register to book this service.', 'info');
                                          navigate(prepareAuthRedirect(`/book/${service.id}`));
                                          return;
                                        }
                                        navigate(`/book/${service.id}`);
                                      }}
                                      className="flex-1 py-2.5 bg-brand-interactive hover:bg-[#5B2B8E] rounded-xl text-xs font-bold text-white transition-colors cursor-pointer"
                                      title="Book Appointment"
                                    >
                                      Book Now
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setServiceViewMode('feed');
                                        setTimeout(() => {
                                          document.getElementById(`post-service-${service.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                        }, 60);
                                      }}
                                      className="px-3 py-2.5 bg-white/15 hover:bg-white/25 text-white rounded-xl text-xs font-bold transition-colors cursor-pointer"
                                    >
                                      View
                                    </button>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </>
                ) : (
                  <LottieEmptyState type="services" />
                )}
              </motion.div>
            )}

            {/* TAB 2: REELS / VIDEOS */}
            {activeTab === 'reels' && (
              <motion.div
                key="tab-reels"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {reelItems.length > 0 ? (
                  <div className="grid grid-cols-3 gap-[2px] -mx-3.5 sm:-mx-4 md:mx-0 md:gap-4 lg:gap-5">
                    {reelItems.map((reel) => (
                      <div
                        key={reel.id}
                        onClick={() => {
                          if (reel.service) {
                            navigate(`/services/${reel.service.slug || reel.service.id}`);
                          }
                        }}
                        className="group relative aspect-[9/16] md:aspect-[3/4] bg-black overflow-hidden md:rounded-2xl cursor-pointer"
                      >
                        <video
                          src={reel.url}
                          muted
                          loop
                          autoPlay
                          playsInline
                          className="w-full h-full object-cover opacity-95 group-hover:opacity-100 group-hover:scale-105 transition-all duration-500"
                        />
                        <div
                          aria-hidden="true"
                          className="absolute top-2 right-2 md:top-3 md:right-3 text-white pointer-events-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.7)]"
                        >
                          <Play className="w-4 h-4 md:w-[18px] md:h-[18px] fill-white stroke-[1.8]" />
                        </div>
                        <div className="absolute inset-x-0 bottom-0 p-2 md:p-3.5 bg-gradient-to-t from-black/85 via-black/35 to-transparent text-white pointer-events-none">
                          <p className="hidden sm:block text-xs md:text-sm font-semibold line-clamp-1 leading-snug mb-1 drop-shadow-sm">
                            {reel.title}
                          </p>
                          <div className="flex items-end justify-between gap-1.5">
                            <span
                              aria-label={`${reel.viewsCount ?? 0} views`}
                              className="inline-flex items-center gap-1 text-[11px] md:text-[12.5px] font-medium text-white/90 tabular-nums leading-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]"
                            >
                              <Eye className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0 opacity-90" />
                              <span>{formatCompactViews(reel.viewsCount)}</span>
                            </span>
                            {typeof reel.price === 'number' && reel.price > 0 && (
                              <span className="text-[12px] md:text-[14px] font-bold tracking-tight text-emerald-300 tabular-nums leading-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] shrink-0">
                                {formatCompactNaira(reel.price)}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <LottieEmptyState type="reels" />
                )}
              </motion.div>
            )}

            {/* TAB 3: COMMUNITY / FOLLOWERS (Twitter/X Style User Rows) */}
            {activeTab === 'community' && (
              <motion.div
                key="tab-community"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="max-w-2xl mx-auto space-y-4 pt-2"
              >
                {/* Sub-Tabs: Clean Unboxed Followers vs Following Underline Tabs */}
                <div className="flex items-center gap-6 border-b border-[#E9ECEF] dark:border-[#222222]">
                  <button
                    type="button"
                    onClick={() => setCommunitySubTab('followers')}
                    className={`relative pb-3 text-[14px] font-bold transition-colors cursor-pointer ${communitySubTab === 'followers'
                      ? 'text-[#111111] dark:text-white'
                      : 'text-[#6C6578] dark:text-[#9A95A6] hover:text-[#111111] dark:hover:text-white'
                      }`}
                  >
                    <span>Followers</span>{' '}
                    <span className="tabular-nums opacity-75">{counts.followers}</span>
                    {communitySubTab === 'followers' && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#111111] dark:bg-white rounded-full" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCommunitySubTab('following')}
                    className={`relative pb-3 text-[14px] font-bold transition-colors cursor-pointer ${communitySubTab === 'following'
                      ? 'text-[#111111] dark:text-white'
                      : 'text-[#6C6578] dark:text-[#9A95A6] hover:text-[#111111] dark:hover:text-white'
                      }`}
                  >
                    <span>Following</span>{' '}
                    <span className="tabular-nums opacity-75">{counts.following}</span>
                    {communitySubTab === 'following' && (
                      <span className="absolute inset-x-0 bottom-0 h-[2px] bg-[#111111] dark:bg-white rounded-full" />
                    )}
                  </button>
                </div>

                {/* Twitter/X Style User List */}
                <div className="divide-y divide-[#E9ECEF] dark:divide-[#222222] bg-brand-surface/30 dark:bg-[#161616] rounded-2xl p-2 md:p-4 border border-[#E9ECEF] dark:border-[#222222]">
                  {(communitySubTab === 'followers' ? followers : following).length > 0 ? (
                    (communitySubTab === 'followers' ? followers : following).map((person) => {
                      const isFollowingPerson = myFollowingIds.includes(person.id);
                      const isMe = user?.id === person.id;

                      return (
                        <div
                          key={person.id}
                          className="py-3.5 flex items-start justify-between space-x-3"
                        >
                          <div className="flex items-start space-x-3 min-w-0">
                            <img
                              src={person.avatar && person.avatar.trim() !== '' ? person.avatar : getInitialsSvg(person.name)}
                              alt={person.name}
                              onError={(e) => {
                                e.currentTarget.src = getInitialsSvg(person.name);
                              }}
                              className="w-10 h-10 md:w-12 md:h-12 rounded-full object-cover shrink-0 border border-black/5 dark:border-white/10"
                            />
                            <div className="min-w-0">
                              <h4 className="text-xs md:text-sm font-bold text-[#1A1A1A] dark:text-white truncate">
                                {person.name}
                              </h4>
                              <p className="text-[11px] md:text-xs text-[#6C757D] dark:text-[#A0A0A0] truncate">
                                {person.handle}
                              </p>
                              {person.bio && (
                                <p className="text-xs md:text-sm text-[#444] dark:text-[#CCC] mt-1 line-clamp-2 leading-tight">
                                  {person.bio}
                                </p>
                              )}
                            </div>
                          </div>

                          {!isMe && (
                            <button
                              onClick={() => handleToggleFollow(person.id)}
                              disabled={followBusy === person.id}
                              className={`shrink-0 h-8 md:h-9 px-4 rounded-xl text-xs font-black transition-all duration-150 ease-out hover:scale-[1.03] hover:-translate-y-0.5 active:scale-[0.95] active:translate-y-0.5 disabled:opacity-60 cursor-pointer ${isFollowingPerson
                                ? 'bg-brand-surface dark:bg-[#1E1E1E] text-[#1A1A1A] dark:text-white border border-[#E9ECEF] dark:border-[#2D2D2D] hover:border-rose-500/50 hover:text-rose-500'
                                : 'bg-gradient-to-r from-[#6C35A6] to-[#7B3DB8] text-white shadow-sm hover:shadow-[0_4px_12px_rgba(108,53,166,0.4)]'
                                }`}
                            >
                              {isFollowingPerson ? 'Following' : 'Follow'}
                            </button>
                          )}
                        </div>
                      );
                    })
                  ) : (
                    <LottieEmptyState
                      type="community"
                      subType={communitySubTab}
                      description={
                        communitySubTab === 'followers'
                          ? `Be the first to follow ${agent?.name || 'this beauty agent'}`
                          : `${agent?.name || 'This beauty agent'} hasn't followed any accounts yet`
                      }
                    />
                  )}
                </div>
              </motion.div>
            )}

            {/* TAB 4: LIKED SERVICES */}
            {activeTab === 'liked' && (
              <motion.div
                key="tab-liked"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
              >
                {likedServices.length > 0 ? (
                  <div className="grid grid-cols-3 gap-[2px] -mx-3.5 sm:-mx-4 md:mx-0 md:gap-4 lg:gap-5">
                    {likedServices.map((service) => (
                      <div
                        key={service.id}
                        className="group relative aspect-[3/4] bg-brand-surface dark:bg-[#161616] overflow-hidden md:rounded-2xl cursor-pointer"
                        onClick={() => navigate(`/services/${service.slug || service.id}`)}
                      >
                        <img
                          src={service.image || getInitialsSvg(service.name)}
                          alt={service.name}
                          className="w-full h-full object-cover transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105"
                          loading="lazy"
                          onError={(e) => {
                            e.currentTarget.src = getInitialsSvg(service.name);
                          }}
                        />

                        {/* Pure Drop-Shadowed Heart Glyph Top-Right (Zero Box/Pill) */}
                        <div
                          aria-hidden="true"
                          className="absolute top-2 right-2 md:top-3 md:right-3 text-rose-500 pointer-events-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.7)]"
                        >
                          <Heart className="w-4 h-4 md:w-[18px] md:h-[18px] fill-current" />
                        </div>

                        {/* Subtle Bottom Scrim: Views Left + Distinct Emerald Green Price Watermark Right */}
                        <div
                          aria-hidden="true"
                          className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 via-black/28 to-transparent pointer-events-none"
                        />
                        <div className="absolute inset-x-2 bottom-2 md:inset-x-3 md:bottom-3 flex items-end justify-between gap-1.5 pointer-events-none">
                          <span
                            aria-label={`${service.viewsCount ?? 0} views`}
                            className="inline-flex items-center gap-1 text-[11px] md:text-[12.5px] font-medium text-white/90 tabular-nums leading-none drop-shadow-[0_1px_5px_rgba(0,0,0,0.9)]"
                          >
                            <Eye className="w-3 h-3 md:w-3.5 md:h-3.5 shrink-0 opacity-90" />
                            <span>{formatCompactViews(service.viewsCount)}</span>
                          </span>
                          <span className="text-[12px] md:text-[14.5px] font-bold tracking-tight text-emerald-300 tabular-nums leading-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.95)] shrink-0">
                            {formatCompactNaira(service.price)}
                          </span>
                        </div>

                        {/* PC Hover Overlay (Pill-Free) */}
                        <div className="absolute inset-0 bg-black/68 opacity-0 group-hover:opacity-100 transition-opacity duration-250 p-4 lg:p-5 hidden md:flex flex-col justify-end text-white">
                          <p className="text-[15px] font-bold line-clamp-1 leading-snug">{service.name}</p>
                          <span className="text-sm font-bold text-emerald-300 tabular-nums mt-0.5">
                            ₦{service.price.toLocaleString()}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <LottieEmptyState type="liked" />
                )}
              </motion.div>
            )}

          </AnimatePresence>
        </div>

      </main>

      {/* 6. EXPANDED PROFILE PHOTO LIGHTBOX */}
      <AnimatePresence>
        {isAvatarLightboxOpen && agent && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setIsAvatarLightboxOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={`${agent.name} profile photo`}
            className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-xl flex flex-col items-center justify-center p-6"
          >
            <button
              type="button"
              onClick={() => setIsAvatarLightboxOpen(false)}
              aria-label="Close profile photo"
              className="fixed top-5 right-5 w-11 h-11 rounded-full bg-white/12 hover:bg-white/22 text-white flex items-center justify-center active:scale-90 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
            >
              <X className="w-5 h-5" />
            </button>

            <motion.div
              initial={{ scale: 0.72, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.78, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 380, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="flex flex-col items-center gap-5"
            >
              <div className="w-[min(84vw,400px)] aspect-square rounded-full overflow-hidden ring-1 ring-white/15 shadow-[0_24px_70px_rgba(0,0,0,0.65)] bg-[#191621]">
                <img
                  src={agent.image && agent.image.trim() !== '' ? agent.image : getInitialsSvg(agent.name)}
                  alt={agent.name}
                  onError={(e) => {
                    e.currentTarget.src = getInitialsSvg(agent.name);
                  }}
                  className="w-full h-full rounded-full object-cover object-center block"
                />
              </div>

              <div className="text-center space-y-0.5">
                <p className="text-base sm:text-lg font-bold text-white inline-flex items-center gap-1.5">
                  <span>{agent.name}</span>
                  {agent.verificationStatus === VerificationStatus.VERIFIED && (
                    <BadgeCheck
                      className="w-[18px] h-[18px] shrink-0"
                      fill="#1D9BF0"
                      stroke="#FFFFFF"
                      strokeWidth={2}
                      aria-label="Verified beauty agent"
                    />
                  )}
                </p>
                <p className="text-xs sm:text-sm font-medium text-white/65">
                  {cleanHandle}
                </p>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* 7. CUSTOM SHARE MODAL */}
      {agent && (
        <ShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          agent={agent}
          handle={cleanHandle}
        />
      )}

      {/* 7. QUICK BOOKING MODAL */}
      {selectedServiceForBooking && (
        <BookingModal
          service={selectedServiceForBooking}
          isOpen={true}
          onClose={() => setSelectedServiceForBooking(null)}
        />
      )}

      {/* 8. UNIFIED PERMANENT IN-APP CHAT DRAWER */}
      {agent && (
        <BookingChatDrawer
          target={
            isInquiryChatOpen && user
              ? {
                agentId: agent.id,
                agentName: agent.name,
                agentAvatar: agent.image,
                serviceId: services[0]?.id,
                serviceName: services[0]?.name,
                servicePrice: services[0]?.price,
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
          currentUserRole={currentUser?.role === UserRole.ADMIN ? 'ADMIN' : 'CUSTOMER'}
        />
      )}
    </div>
  );
};

export default AgentProfile;
