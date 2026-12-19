import React, { useState, useMemo, useRef, useEffect } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import {
  ArrowRight,
  ArrowLeft,
  Check,
  X,
  Upload,
  Trash2,
  Play,
  Star,
  Clock,
  Hash,
  Plus,
  Lightbulb,
  Loader2,
} from 'lucide-react';
import {
  createService,
  uploadMedia,
  deleteMediaFromStorage,
  isVideoUrl,
  invalidateCache,
} from '../../services/supabaseService';
import { compressImageForUpload } from '../../services/imageOptimizer';
import { CanonicalServiceCategory } from '../../constants';
import { useSnackbar } from '../Snackbar';
import ConfirmActionModal from '../ConfirmActionModal';
import AuthenticWorkNotice from './AuthenticWorkNotice';
import { Service } from '../../types';

export interface ServiceCreatorFlowProps {
  agentId: string;
  /** 'modal' renders inside a bottom-sheet/overlay container; 'page' renders full-page studio layout */
  mode?: 'modal' | 'page';
  onClose: () => void;
  onSuccess: (createdService: Partial<Service>) => void;
  /** Incremented by modal wrapper on backdrop click / Escape so close guards always run */
  closeRequestTick?: number;
}

type CreatorStep = 1 | 2 | 3 | 4;

interface CategoryCardMeta {
  id: CanonicalServiceCategory;
  shortTitle: string;
  subtitle: string;
  image: string;
  imageClass: string;
  lightBg: string;
  darkBg: string;
  lightText: string;
  darkText: string;
  ringAccent: string;
  wide?: boolean;
  suggestedTitles: string[];
  suggestedHashtags: string[];
  presetInclusions: string[];
}

const CATEGORY_CARDS: CategoryCardMeta[] = [
  {
    id: 'Hair Styling & Braids',
    shortTitle: 'Hair & Braids',
    subtitle: 'Braids, cornrows, twists & locs',
    image: '/images/categories/hair-braids.webp',
    imageClass: 'h-[86%] sm:h-[90%] right-0.5',
    lightBg: 'bg-[#FDF4D7]',
    darkBg: 'dark:bg-[#2A2315]',
    lightText: 'text-[#735300]',
    darkText: 'dark:text-[#F6D57A]',
    ringAccent: 'ring-[#C99A18]/60 dark:ring-[#F6D57A]/55',
    suggestedTitles: [
      'Medium Knotless Braids',
      'All-Back Cornrows (Ghana Weaving)',
      'Passion Twists with Curls',
      'Dreadlocks Retwist & Styling',
    ],
    suggestedHashtags: [
      '#KnotlessBraids',
      '#GhanaWeaving',
      '#HairStylist',
      '#HomeService',
      '#Braids',
    ],
    presetInclusions: [
      'Clean combs & clips',
      'Scalp oil included',
      'Neat edge styling',
      'Quick consultation first',
    ],
  },
  {
    id: 'Nails & Pedicure',
    shortTitle: 'Nail Bar',
    subtitle: 'Acrylics, gel polish & pedicure',
    image: '/images/categories/nails-pedicure.webp',
    imageClass: 'h-[84%] sm:h-[88%] right-0',
    lightBg: 'bg-[#E6F4EF]',
    darkBg: 'dark:bg-[#142722]',
    lightText: 'text-[#1D5746]',
    darkText: 'dark:text-[#86E0C2]',
    ringAccent: 'ring-[#2D8A6E]/55 dark:ring-[#86E0C2]/50',
    suggestedTitles: [
      'Acrylic Nails with Design',
      'Gel Manicure (Natural Nails)',
      'Full Pedicure & Polish',
      'Fix-On Nails & Shaping',
    ],
    suggestedHashtags: [
      '#AcrylicNails',
      '#GelPolish',
      '#Pedicure',
      '#NailTech',
      '#HomeService',
    ],
    presetInclusions: [
      'Clean nail tools & files',
      'Cuticle care & oil',
      'Long-lasting gel topcoat',
      'Free fix within 3 days',
    ],
  },
  {
    id: 'Makeup',
    shortTitle: 'Makeup',
    subtitle: 'Soft glam, bridal & gele tying',
    image: '/images/categories/makeup.webp',
    imageClass: 'h-[112%] sm:h-[118%] -right-4 sm:-right-2 -bottom-1.5 sm:-bottom-2 max-w-[76%] sm:max-w-[70%]',
    lightBg: 'bg-[#FDE6F0]',
    darkBg: 'dark:bg-[#2B1722]',
    lightText: 'text-[#862657]',
    darkText: 'dark:text-[#F6A5CA]',
    ringAccent: 'ring-[#C94A86]/55 dark:ring-[#F6A5CA]/50',
    suggestedTitles: [
      'Natural Soft Glam Makeup',
      'Party & Owambe Makeup',
      'Traditional Bridal Makeup & Gele',
      'Engagement or Wedding Makeup',
    ],
    suggestedHashtags: [
      '#SoftGlam',
      '#BridalMakeup',
      '#OwambeGlam',
      '#GeleTying',
      '#HomeService',
    ],
    presetInclusions: [
      'Skin prep before makeup',
      'Eyelashes included',
      'Long-lasting setting spray',
      'Clean sanitized brushes',
    ],
  },
  {
    id: 'Barbing & Haircuts',
    shortTitle: 'Barbing',
    subtitle: 'Haircuts, beard trim & kids cut',
    image: '/images/categories/barbing-haircuts.webp',
    imageClass: 'h-[88%] sm:h-[92%] right-0',
    lightBg: 'bg-[#EFE8E2]',
    darkBg: 'dark:bg-[#251E1A]',
    lightText: 'text-[#5C4130]',
    darkText: 'dark:text-[#DFC1AE]',
    ringAccent: 'ring-[#9B7257]/55 dark:ring-[#DFC1AE]/50',
    suggestedTitles: [
      'Clean Haircut & Fade',
      'Haircut & Beard Trim',
      'Executive Grooming & Line-Up',
      'Kids Haircut (Home Visit)',
    ],
    suggestedHashtags: [
      '#Haircut',
      '#HomeBarber',
      '#BeardTrim',
      '#KidsCut',
      '#CleanFade',
    ],
    presetInclusions: [
      'Sterilized clipper blades',
      'Aftershave & hot towel',
      'Neat hairline shaping',
      'Beard oil finish',
    ],
  },
  {
    id: 'Wig Installation & Styling',
    shortTitle: 'Wig Installation & Styling',
    subtitle: 'Frontal, closure, wig washing & straightening',
    image: '/images/categories/wig-styling.webp',
    imageClass: 'h-[112%] sm:h-[118%] right-2 sm:right-5 -bottom-2.5 sm:-bottom-3',
    lightBg: 'bg-[#EFE8FA]',
    darkBg: 'dark:bg-[#21182E]',
    lightText: 'text-[#4D2380]',
    darkText: 'dark:text-[#CFA8FA]',
    ringAccent: 'ring-[#6C35A6]/60 dark:ring-[#CFA8FA]/55',
    wide: true,
    suggestedTitles: [
      'Frontal Wig Installation & Styling',
      'Closure Wig Installation (No Glue)',
      'Wig Washing, Treatment & Styling',
      'Straight Wig Press & Neat Styling',
    ],
    suggestedHashtags: [
      '#WigInstallation',
      '#FrontalWig',
      '#ClosureWig',
      '#WigRevamp',
      '#HomeService',
    ],
    presetInclusions: [
      'Neat cornrow base underneath',
      'Natural-looking hairline prep',
      'Straightening or curls included',
      'Simple care tips afterwards',
    ],
  },
];

const DURATION_OPTIONS = [
  { label: '30 mins', value: 30 },
  { label: '45 mins', value: 45 },
  { label: '1 hr', value: 60 },
  { label: '1.5 hrs', value: 90 },
  { label: '2 hrs', value: 120 },
  { label: '3 hrs', value: 180 },
  { label: '4+ hrs', value: 240 },
];

const STEP_META: Record<CreatorStep, { title: string; subtitle: string }> = {
  1: {
    title: 'Pick a category',
    subtitle: "You're already off to a great start",
  },
  2: {
    title: 'Name & details',
    subtitle: 'Use simple words clients actually search for',
  },
  3: {
    title: 'Price & time',
    subtitle: 'Clear pricing helps clients book with confidence',
  },
  4: {
    title: 'Photos & publish',
    subtitle: 'Almost live — show real results from your own work',
  },
};

const DRAFT_STORAGE_KEY = 'eb_unified_service_creator_draft_v1';

const STEP_SLIDE_VARIANTS = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 32 : -32,
    opacity: 0,
    scale: 0.985,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -28 : 28,
    opacity: 0,
    scale: 0.985,
  }),
};

/** Animated circular progress ring that starts at 30% for immediate momentum */
const ProgressRing: React.FC<{ percent: number }> = ({ percent }) => {
  const clamped = Math.max(30, Math.min(100, Math.round(percent)));
  const size = 48;
  const strokeWidth = 3.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  const strokeColor =
    clamped >= 88
      ? '#10B981' // warm emerald as they reach the finish line
      : clamped >= 58
        ? '#F59E0B' // warm golden yellow momentum mid-flow
        : '#6C35A6'; // royal violet opening energy

  return (
    <div
      className="relative flex items-center justify-center shrink-0"
      style={{ width: size, height: size }}
      aria-label={`Service creation progress: ${clamped} percent`}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={strokeWidth}
          className="text-black/[0.08] dark:text-white/[0.1]"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference - 0.3 * circumference }}
          animate={{ strokeDashoffset: dashOffset, stroke: strokeColor }}
          transition={{ type: 'spring', stiffness: 180, damping: 24 }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums text-[#191521] dark:text-white">
        {clamped}%
      </span>
    </div>
  );
};

const FriendlyAdvice: React.FC<{ children: React.ReactNode; className?: string }> = ({
  children,
  className = '',
}) => (
  <div
    className={`border-l-2 border-amber-400/90 dark:border-amber-400/75 pl-3.5 py-0.5 flex items-start gap-2 ${className}`}
  >
    <Lightbulb
      className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5"
      aria-hidden="true"
    />
    <p className="text-xs text-[#6E657A] dark:text-[#A39CB2] leading-relaxed">
      {children}
    </p>
  </div>
);

export const ServiceCreatorFlow: React.FC<ServiceCreatorFlowProps> = ({
  agentId,
  mode = 'modal',
  onClose,
  onSuccess,
  closeRequestTick = 0,
}) => {
  const { showSnackbar } = useSnackbar();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const [step, setStep] = useState<CreatorStep>(1);
  const [direction, setDirection] = useState<number>(1);

  // Core service fields
  const [category, setCategory] = useState<CanonicalServiceCategory | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [durationMins, setDurationMins] = useState<number>(60);
  const [features, setFeatures] = useState<string[]>([]);
  const [customFeature, setCustomFeature] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [newlyUploadedUrls, setNewlyUploadedUrls] = useState<string[]>([]);
  const [certifyAuthentic, setCertifyAuthentic] = useState(false);

  // Secondary UI states
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isPublishing, setIsPublishing] = useState(false);
  const [publishDone, setPublishDone] = useState(false);
  const [publishedService, setPublishedService] = useState<Partial<Service> | null>(null);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const handoffTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (handoffTimerRef.current !== null) {
        window.clearTimeout(handoffTimerRef.current);
      }
    };
  }, []);

  // Restore saved draft (text fields only) on initial mount
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(DRAFT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as {
        category?: CanonicalServiceCategory | null;
        name?: string;
        description?: string;
        price?: string;
        durationMins?: number;
        features?: string[];
      };
      if (parsed.category && CATEGORY_CARDS.some((c) => c.id === parsed.category)) {
        setCategory(parsed.category);
      }
      if (parsed.name) setName(parsed.name);
      if (parsed.description) setDescription(parsed.description);
      if (parsed.price) setPrice(parsed.price);
      if (parsed.durationMins) setDurationMins(parsed.durationMins);
      if (Array.isArray(parsed.features)) setFeatures(parsed.features);
    } catch {
      // Ignore malformed sessionStorage drafts
    }
  }, []);

  // Persist draft quietly while editing
  useEffect(() => {
    if (publishDone) return;
    try {
      const hasAnyInput = Boolean(category || name.trim() || description.trim() || price.trim());
      if (!hasAnyInput) return;
      sessionStorage.setItem(
        DRAFT_STORAGE_KEY,
        JSON.stringify({ category, name, description, price, durationMins, features })
      );
    } catch {
      // Non-critical storage quota error
    }
  }, [category, name, description, price, durationMins, features, publishDone]);

  // Scroll step body cleanly back to top when step changes
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [step]);

  const activeCategoryMeta = useMemo(() => {
    return CATEGORY_CARDS.find((c) => c.id === category) || CATEGORY_CARDS[0];
  }, [category]);

  const numericPrice = useMemo(() => {
    const cleaned = price.replace(/[^\d.]/g, '');
    const parsed = parseFloat(cleaned);
    return Number.isFinite(parsed) ? parsed : 0;
  }, [price]);

  const trimmedDescLen = description.trim().length;

  // Endowed progress calculation: begins at 30% on Step 1 so the user feels momentum immediately
  const progressPercent = useMemo(() => {
    if (publishDone) return 100;
    if (step === 1) {
      return category ? 40 : 30;
    }
    if (step === 2) {
      let score = 52;
      if (name.trim().length >= 3) score += 8;
      if (trimmedDescLen >= 30) score += 10;
      else if (trimmedDescLen > 0) score += Math.round((trimmedDescLen / 30) * 6);
      return score;
    }
    if (step === 3) {
      let score = 74;
      if (numericPrice >= 500) score += 8;
      if (features.length > 0) score += 4;
      return score;
    }
    // Step 4
    let score = 88;
    if (mediaUrls.length > 0) score += 7;
    if (certifyAuthentic) score += 5;
    return Math.min(100, score);
  }, [step, category, name, trimmedDescLen, numericPrice, features.length, mediaUrls.length, certifyAuthentic, publishDone]);

  const hasUnsavedWork = Boolean(
    name.trim() || description.trim() || price.trim() || mediaUrls.length > 0
  );

  const handleRequestClose = () => {
    if (isPublishing || isUploading) return;
    if (hasUnsavedWork) {
      setConfirmDiscardOpen(true);
      return;
    }
    onClose();
  };

  // Honor external close requests (e.g. backdrop click or Escape key) through the same guard
  useEffect(() => {
    if (closeRequestTick > 0) {
      handleRequestClose();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [closeRequestTick]);

  const handleConfirmDiscard = () => {
    if (newlyUploadedUrls.length > 0) {
      void deleteMediaFromStorage(newlyUploadedUrls);
    }
    try {
      sessionStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
    setConfirmDiscardOpen(false);
    onClose();
  };

  const goToStep = (nextStep: CreatorStep) => {
    setDirection(nextStep > step ? 1 : -1);
    setStep(nextStep);
  };

  const handleNext = () => {
    if (step === 1) {
      if (!category) {
        showSnackbar('Tap a category first so clients can find your service.', 'error');
        return;
      }
      goToStep(2);
      return;
    }

    if (step === 2) {
      if (name.trim().length < 3) {
        showSnackbar('Give your service a short, clear name (at least 3 letters).', 'error');
        return;
      }
      if (trimmedDescLen < 30) {
        showSnackbar('Add a little more detail about what the client gets (at least 30 characters).', 'error');
        return;
      }
      goToStep(3);
      return;
    }

    if (step === 3) {
      if (numericPrice < 500) {
        showSnackbar('Enter a clear price of at least ₦500.', 'error');
        return;
      }
      goToStep(4);
    }
  };

  const handlePriceChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, '');
    if (!digitsOnly) {
      setPrice('');
      return;
    }
    const formatted = Number(digitsOnly).toLocaleString('en-NG');
    setPrice(formatted);
  };

  const handleAppendHashtag = (tag: string) => {
    if (description.toLowerCase().includes(tag.toLowerCase())) return;
    setDescription((prev) => {
      const trimmed = prev.trimEnd();
      return trimmed ? `${trimmed} ${tag}` : tag;
    });
  };

  const toggleFeature = (item: string) => {
    setFeatures((prev) =>
      prev.includes(item) ? prev.filter((f) => f !== item) : [...prev, item]
    );
  };

  const handleAddCustomFeature = () => {
    const cleaned = customFeature.trim();
    if (!cleaned) return;
    if (!features.includes(cleaned)) {
      setFeatures((prev) => [...prev, cleaned]);
    }
    setCustomFeature('');
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    if (!agentId) {
      showSnackbar('Please sign in again before uploading media.', 'error');
      return;
    }

    const remainingSlots = Math.max(0, 6 - mediaUrls.length);
    if (remainingSlots === 0) {
      showSnackbar('You can add up to 6 photos or videos per service.', 'info');
      return;
    }

    const selectedFiles = Array.from(files).slice(0, remainingSlots);
    setIsUploading(true);
    setUploadProgress(18);

    const progressTimer = window.setInterval(() => {
      setUploadProgress((prev) => {
        if (prev < 60) return prev + 11;
        if (prev < 88) return prev + 4;
        if (prev < 95) return prev + 1;
        return prev;
      });
    }, 110);

    const addedUrls: string[] = [];

    try {
      for (const rawFile of selectedFiles) {
        const isVideo = rawFile.type.startsWith('video/');
        const maxMb = isVideo ? 30 : 12;
        if (rawFile.size > maxMb * 1024 * 1024) {
          showSnackbar(
            `${rawFile.name} is a bit large. Keep ${isVideo ? 'videos under 30MB' : 'photos under 12MB'}.`,
            'error'
          );
          continue;
        }

        const preparedFile = isVideo
          ? rawFile
          : await compressImageForUpload(rawFile, 1400, 0.84);

        const res = await uploadMedia(agentId, preparedFile, 'gallery');
        if (res.url) {
          addedUrls.push(res.url);
        } else {
          showSnackbar(res.error || 'Could not upload that file. Please try again.', 'error');
        }
      }

      window.clearInterval(progressTimer);
      setUploadProgress(100);

      if (addedUrls.length > 0) {
        setMediaUrls((prev) => [...prev, ...addedUrls]);
        setNewlyUploadedUrls((prev) => [...prev, ...addedUrls]);
        showSnackbar(
          addedUrls.length === 1 ? 'Added to your service.' : `${addedUrls.length} items added to your service.`,
          'info'
        );
      }
    } catch {
      window.clearInterval(progressTimer);
      showSnackbar('Upload hiccupped. Please try again.', 'error');
    } finally {
      window.clearInterval(progressTimer);
      setTimeout(() => {
        setIsUploading(false);
        setUploadProgress(0);
      }, 280);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleRemoveMedia = (url: string) => {
    setMediaUrls((prev) => prev.filter((item) => item !== url));
    if (newlyUploadedUrls.includes(url)) {
      setNewlyUploadedUrls((prev) => prev.filter((item) => item !== url));
      void deleteMediaFromStorage([url]);
    }
  };

  const handleMakeCover = (url: string) => {
    setMediaUrls((prev) => [url, ...prev.filter((item) => item !== url)]);
  };

  const handlePublish = async () => {
    if (!agentId) {
      showSnackbar('Please sign in to publish your service.', 'error');
      return;
    }
    if (!category) {
      goToStep(1);
      return;
    }
    if (mediaUrls.length === 0) {
      showSnackbar('Add at least one real photo or short video of your own work.', 'error');
      return;
    }
    if (!certifyAuthentic) {
      showSnackbar('Tick the confirmation box to confirm these are real shots of your own work.', 'error');
      return;
    }

    setIsPublishing(true);
    try {
      const res = await createService({
        agentId,
        name: name.trim(),
        description: description.trim(),
        price: numericPrice,
        category,
        durationMins,
        imageUrl: mediaUrls,
        features,
      });

      if (!res.success) {
        showSnackbar(res.error || 'We could not publish right now. Please try again.', 'error');
        setIsPublishing(false);
        return;
      }

      setPublishDone(true);
      try {
        sessionStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }

      invalidateCache('services');
      invalidateCache('agents');
      window.dispatchEvent(
        new CustomEvent('eb:cache-updated', { detail: { key: 'services:all', data: null } })
      );

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate([15, 45, 25]);
      }

      const createdPayload: Partial<Service> = {
        id: res.data?.id || '',
        agentId,
        name: name.trim(),
        description: description.trim(),
        price: numericPrice,
        category,
        durationMins,
        image: mediaUrls[0] || '',
        gallery: mediaUrls.map((url) => ({
          type: isVideoUrl(url) ? 'video' : 'image',
          url,
        })),
        features,
      };
      setPublishedService(createdPayload);

      // Let the celebratory publish animation play cleanly before opening share sheet
      handoffTimerRef.current = window.setTimeout(() => {
        onSuccess(createdPayload);
      }, 2100);
    } catch {
      showSnackbar('Something went wrong while publishing. Please try again.', 'error');
      setIsPublishing(false);
    }
  };

  const formatDurationLabel = (mins: number) => {
    const match = DURATION_OPTIONS.find((d) => d.value === mins);
    return match ? match.label : `${mins} mins`;
  };

  const headerMeta = STEP_META[step];

  return (
    <div
      className={`flex flex-col ${
        mode === 'modal'
          ? 'h-full max-h-[92dvh] sm:max-h-[88vh]'
          : 'min-h-[calc(100dvh-5rem)] max-w-2xl mx-auto'
      }`}
    >
      {/* Top Progress Header — Ring starts at 30% */}
      <div className="shrink-0 px-5 sm:px-7 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
        <div className="flex items-center gap-3.5 min-w-0">
          <ProgressRing percent={progressPercent} />
          <div className="min-w-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`hdr-${step}`}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <h2 className="text-base sm:text-lg font-bold tracking-tight text-[#191521] dark:text-white truncate">
                  {publishDone ? 'All set' : headerMeta.title}
                </h2>
                <p className="text-xs text-[#6E657A] dark:text-[#9892A8] truncate mt-0.5">
                  {publishDone
                    ? 'Your new service is now live for clients'
                    : headerMeta.subtitle}
                </p>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={handleRequestClose}
          aria-label="Close service creator"
          className="w-10 h-10 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#6E657A] dark:text-[#9892A8] hover:text-[#191521] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
        >
          <X className="w-5 h-5" />
        </motion.button>
      </div>

      {/* Scrollable Step Canvas */}
      <div
        ref={scrollContainerRef}
        data-lenis-prevent
        className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-7 py-5 sm:py-6"
      >
        <LayoutGroup id={`creator-flow-${mode}`}>
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            {/* ================= PUBLISHED CELEBRATION ================= */}
            {publishDone && (
              <motion.div
                key="publish-celebration"
                initial={{ opacity: 0, scale: 0.94, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ type: 'spring', stiffness: 320, damping: 26 }}
                className="py-10 sm:py-14 flex flex-col items-center text-center space-y-6"
              >
                {/* Animated ring + concentric ripples + spring check */}
                <div className="relative w-24 h-24 flex items-center justify-center">
                  <motion.span
                    initial={{ scale: 0.7, opacity: 0.55 }}
                    animate={{ scale: 1.75, opacity: 0 }}
                    transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full border-2 border-emerald-500/45 pointer-events-none"
                  />
                  <motion.span
                    initial={{ scale: 0.8, opacity: 0.45 }}
                    animate={{ scale: 1.4, opacity: 0 }}
                    transition={{ duration: 0.95, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="absolute inset-0 rounded-full bg-emerald-500/15 pointer-events-none"
                  />
                  <svg
                    className="w-24 h-24 -rotate-90"
                    viewBox="0 0 96 96"
                    aria-hidden="true"
                  >
                    <circle
                      cx="48"
                      cy="48"
                      r="42"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="4"
                      className="text-emerald-500/15"
                    />
                    <motion.circle
                      cx="48"
                      cy="48"
                      r="42"
                      fill="none"
                      stroke="#10B981"
                      strokeWidth="4.5"
                      strokeLinecap="round"
                      strokeDasharray={2 * Math.PI * 42}
                      initial={{ strokeDashoffset: 2 * Math.PI * 42 }}
                      animate={{ strokeDashoffset: 0 }}
                      transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </svg>
                  <motion.div
                    initial={{ scale: 0, rotate: -18 }}
                    animate={{ scale: 1, rotate: 0 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 20, delay: 0.22 }}
                    className="absolute w-14 h-14 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow-lg shadow-emerald-500/30"
                  >
                    <Check className="w-8 h-8 stroke-[3]" />
                  </motion.div>
                </div>

                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.28, duration: 0.3 }}
                  className="space-y-1.5 max-w-sm"
                >
                  <h3 className="text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                    Your service is now{' '}
                    <span className="font-editorial font-normal text-emerald-600 dark:text-emerald-400">
                      live
                    </span>
                  </h3>
                  <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] leading-relaxed">
                    Clients around you can now see your work, message you directly, and book.
                  </p>
                </motion.div>

                {/* Live posted service preview strip */}
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.38, duration: 0.32 }}
                  className="w-full max-w-xs flex items-center gap-3.5 text-left pt-4 border-t border-black/[0.06] dark:border-white/[0.08]"
                >
                  <div className="w-16 h-16 rounded-2xl overflow-hidden bg-brand-surface dark:bg-white/[0.06] shrink-0">
                    {mediaUrls[0] && isVideoUrl(mediaUrls[0]) ? (
                      <video
                        src={mediaUrls[0]}
                        className="w-full h-full object-cover"
                        muted
                        playsInline
                      />
                    ) : mediaUrls[0] ? (
                      <img
                        src={mediaUrls[0]}
                        alt={name}
                        className="w-full h-full object-cover"
                      />
                    ) : null}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-[#191521] dark:text-white truncate">
                      {name.trim()}
                    </p>
                    <p className="text-xs text-[#6E657A] dark:text-[#9892A8] truncate mt-0.5">
                      {activeCategoryMeta.shortTitle} · {formatDurationLabel(durationMins)}
                    </p>
                    <p className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                      ₦{numericPrice.toLocaleString('en-NG')}
                    </p>
                  </div>
                </motion.div>

                <motion.button
                  type="button"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.46, duration: 0.25 }}
                  whileTap={{ scale: 0.96 }}
                  onClick={() => {
                    if (handoffTimerRef.current !== null) {
                      window.clearTimeout(handoffTimerRef.current);
                      handoffTimerRef.current = null;
                    }
                    if (publishedService) {
                      onSuccess(publishedService);
                    }
                  }}
                  className="min-h-[48px] px-7 rounded-full bg-brand-interactive hover:bg-brand-interactive/92 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
                >
                  <span>Share Your Service</span>
                  <ArrowRight className="w-4 h-4" />
                </motion.button>
              </motion.div>
            )}

            {/* ================= STEP 1: VISUAL CUTOUT CATEGORY GRID ================= */}
            {!publishDone && step === 1 && (
              <motion.div
                key="step-1"
                custom={direction}
                variants={STEP_SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                <div>
                  <h3 className="text-2xl sm:text-[1.7rem] font-bold tracking-tight text-[#191521] dark:text-white leading-tight">
                    What kind of{' '}
                    <span className="font-editorial font-normal text-brand-interactive">
                      service
                    </span>{' '}
                    are you offering?
                  </h3>
                  <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-1.5">
                    Tap the category that fits best. Clients browse by these visual shelves first.
                  </p>
                </div>

                {/* 2-column Pastel Cutout Grid + Full-Width 5th Hero Tile (zero dead void) */}
                <div className="grid grid-cols-2 gap-3 sm:gap-3.5">
                  {CATEGORY_CARDS.map((card) => {
                    const isSelected = category === card.id;
                    return (
                      <motion.button
                        key={card.id}
                        type="button"
                        whileTap={{ scale: 0.965 }}
                        transition={{ type: 'spring', stiffness: 480, damping: 26 }}
                        onClick={() => setCategory(card.id)}
                        aria-pressed={isSelected}
                        className={`group relative text-left overflow-hidden rounded-[1.5rem] cursor-pointer transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive ${
                          card.wide
                            ? 'col-span-2 h-[116px] sm:h-[130px]'
                            : 'h-[118px] sm:h-[136px]'
                        } ${card.lightBg} ${card.darkBg}`}
                      >
                        {/* Shared-element morphing selection ring */}
                        {isSelected && (
                          <motion.div
                            layoutId="creator-selected-cat-ring"
                            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                            className={`absolute inset-0 rounded-[1.5rem] ring-2 ring-inset ${card.ringAccent} pointer-events-none z-20`}
                          />
                        )}

                        {/* Top-left crisp title + consistent friendly subtitle on every card */}
                        <div className="relative z-10 p-3.5 sm:p-4 max-w-[60%] sm:max-w-[58%] flex flex-col justify-between h-full">
                          <div>
                            <span
                              className={`block text-[15px] sm:text-base font-bold tracking-tight leading-snug ${card.lightText} ${card.darkText}`}
                            >
                              {card.shortTitle}
                            </span>
                            <span
                              className={`block text-[11px] sm:text-xs font-medium leading-snug mt-0.5 opacity-80 ${card.lightText} ${card.darkText}`}
                            >
                              {card.subtitle}
                            </span>
                          </div>

                          {/* Morphing selection indicator */}
                          <AnimatePresence>
                            {isSelected && (
                              <motion.span
                                initial={{ scale: 0.4, opacity: 0 }}
                                animate={{ scale: 1, opacity: 1 }}
                                exit={{ scale: 0.5, opacity: 0 }}
                                transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                                className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-interactive dark:text-white"
                              >
                                <span className="w-5 h-5 rounded-full bg-brand-interactive text-white inline-flex items-center justify-center">
                                  <Check className="w-3 h-3 stroke-[3]" />
                                </span>
                                <span>Selected</span>
                              </motion.span>
                            )}
                          </AnimatePresence>
                        </div>

                        {/* Crisp corner cutout photo anchored flush to bottom-right */}
                        <motion.img
                          src={card.image}
                          alt={card.shortTitle}
                          loading="eager"
                          animate={{
                            scale: isSelected ? 1.05 : 1,
                            y: isSelected ? -2 : 0,
                          }}
                          transition={{ type: 'spring', stiffness: 360, damping: 24 }}
                          className={`absolute w-auto object-contain object-bottom pointer-events-none select-none ${
                            card.imageClass.includes('bottom-') ? '' : 'bottom-0'
                          } ${card.imageClass.includes('max-w-') ? '' : 'max-w-[62%]'} ${card.imageClass}`}
                        />
                      </motion.button>
                    );
                  })}
                </div>

                <FriendlyAdvice>
                  Post one clear look per service instead of bundling everything together — clients
                  book faster when they instantly recognize the exact style they want.
                </FriendlyAdvice>
              </motion.div>
            )}

            {/* ================= STEP 2: NAME, STORY & DISCOVERY HASHTAGS ================= */}
            {!publishDone && step === 2 && (
              <motion.div
                key="step-2"
                custom={direction}
                variants={STEP_SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-6"
              >
                {/* Quiet chosen category reminder */}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => goToStep(1)}
                    className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer transition-opacity hover:opacity-85 ${activeCategoryMeta.lightBg} ${activeCategoryMeta.darkBg} ${activeCategoryMeta.lightText} ${activeCategoryMeta.darkText}`}
                  >
                    <span>{activeCategoryMeta.shortTitle}</span>
                    <span className="opacity-65 font-semibold">Change</span>
                  </button>
                </div>

                {/* Service Name */}
                <div className="space-y-2.5">
                  <label
                    htmlFor="creator-service-name"
                    className="block text-sm font-bold text-[#191521] dark:text-white"
                  >
                    What should clients call this service? <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="creator-service-name"
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={`e.g. ${activeCategoryMeta.suggestedTitles[0]}`}
                    maxLength={80}
                    autoFocus
                    className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] text-sm sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder-[#9B94A6] outline-none transition-all"
                  />

                  {/* One-tap realistic title ideas */}
                  <div className="space-y-1.5 pt-0.5">
                    <span className="text-[11px] font-semibold text-[#7A7288] dark:text-[#8E89A0]">
                      Tap an idea to fill it in:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCategoryMeta.suggestedTitles.map((idea) => {
                        const isPicked = name === idea;
                        return (
                          <motion.button
                            key={idea}
                            type="button"
                            whileTap={{ scale: 0.95 }}
                            onClick={() => setName(idea)}
                            className={`px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                              isPicked
                                ? 'bg-brand-interactive text-white'
                                : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#4E465C] dark:text-[#C5BED1] hover:bg-brand-interactive/10 hover:text-brand-interactive'
                            }`}
                          >
                            {idea}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Description & Hashtags */}
                <div className="space-y-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="creator-service-desc"
                      className="text-sm font-bold text-[#191521] dark:text-white"
                    >
                      Tell clients what they&apos;ll get{' '}
                      <span className="font-normal text-xs text-[#6E657A] dark:text-[#9892A8]">
                        (service description)
                      </span>{' '}
                      <span className="text-rose-500">*</span>
                    </label>
                    <span
                      className={`text-xs font-bold tabular-nums transition-colors ${
                        trimmedDescLen >= 30
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-amber-600 dark:text-amber-400'
                      }`}
                    >
                      {trimmedDescLen >= 30
                        ? 'Looks great'
                        : `${30 - trimmedDescLen} more letters`}
                    </span>
                  </div>

                  <textarea
                    id="creator-service-desc"
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Explain what is included, if the client needs to provide anything (like hair or extensions), and add 2–3 hashtags so nearby clients find you..."
                    className="w-full px-4 py-3.5 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] text-sm text-[#191521] dark:text-white placeholder-[#9B94A6] outline-none resize-none leading-relaxed transition-all"
                  />

                  {/* Slim progress meter toward 30 chars */}
                  <div className="h-1 w-full rounded-full bg-black/[0.06] dark:bg-white/[0.07] overflow-hidden">
                    <motion.div
                      animate={{
                        width: `${Math.min(100, (trimmedDescLen / 30) * 100)}%`,
                      }}
                      transition={{ type: 'spring', stiffness: 260, damping: 28 }}
                      className={`h-full rounded-full ${
                        trimmedDescLen >= 30 ? 'bg-emerald-500' : 'bg-amber-400'
                      }`}
                    />
                  </div>

                  {/* Golden-yellow discovery hashtag chips */}
                  <div className="pt-1.5 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                      <Hash className="w-3.5 h-3.5 text-amber-500" />
                      <span>Tap hashtags to boost local discovery</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeCategoryMeta.suggestedHashtags.map((tag) => {
                        const used = description.toLowerCase().includes(tag.toLowerCase());
                        return (
                          <motion.button
                            key={tag}
                            type="button"
                            whileTap={{ scale: 0.94 }}
                            onClick={() => handleAppendHashtag(tag)}
                            className={`px-3 py-1.5 rounded-full text-xs font-bold transition-colors cursor-pointer ${
                              used
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-400/15 dark:bg-amber-400/12 text-amber-800 dark:text-amber-300 hover:bg-amber-400/25'
                            }`}
                          >
                            {used ? `Added ${tag}` : tag}
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  <FriendlyAdvice className="mt-2">
                    Adding 2–4 real hashtags helps our discovery feed place your work in front of
                    clients searching for this exact look near you.
                  </FriendlyAdvice>
                </div>
              </motion.div>
            )}

            {/* ================= STEP 3: PRICE, DURATION & WHAT'S INCLUDED ================= */}
            {!publishDone && step === 3 && (
              <motion.div
                key="step-3"
                custom={direction}
                variants={STEP_SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-6"
              >
                {/* Price input */}
                <div className="space-y-2">
                  <label
                    htmlFor="creator-service-price"
                    className="block text-sm font-bold text-[#191521] dark:text-white"
                  >
                    How much do you charge? <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-4 text-xl sm:text-2xl font-bold text-[#6E657A] dark:text-[#9892A8] select-none">
                      ₦
                    </span>
                    <input
                      id="creator-service-price"
                      type="text"
                      inputMode="numeric"
                      value={price}
                      onChange={(e) => handlePriceChange(e.target.value)}
                      placeholder="25,000"
                      autoFocus
                      className="w-full min-h-[58px] pl-10 pr-4 py-3 rounded-2xl bg-black/[0.03] dark:bg-white/[0.05] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] text-2xl sm:text-[1.75rem] font-bold tabular-nums text-[#191521] dark:text-white placeholder-[#B2AABF] dark:placeholder-[#555] outline-none transition-all"
                    />
                  </div>
                  <FriendlyAdvice>
                    Clients book twice as fast when the full price is clear upfront. Your earnings
                    unlock in your dashboard 2 hours after the appointment finishes.
                  </FriendlyAdvice>
                </div>

                {/* Duration selector with shared-element pill morph */}
                <div className="space-y-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <div className="flex items-center gap-1.5 text-sm font-bold text-[#191521] dark:text-white">
                    <Clock className="w-4 h-4 text-brand-interactive" />
                    <span>About how long does it take?</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {DURATION_OPTIONS.map((opt) => {
                      const active = durationMins === opt.value;
                      return (
                        <motion.button
                          key={opt.value}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          onClick={() => setDurationMins(opt.value)}
                          className={`relative min-h-[42px] px-4 rounded-full text-xs sm:text-sm font-bold cursor-pointer transition-colors ${
                            active
                              ? 'text-white'
                              : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#4E465C] dark:text-[#C5BED1] hover:bg-black/[0.08] dark:hover:bg-white/[0.1]'
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="creator-duration-active"
                              transition={{ type: 'spring', stiffness: 440, damping: 28 }}
                              className="absolute inset-0 rounded-full bg-brand-interactive"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Optional extras / inclusions */}
                <div className="space-y-2.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                  <div>
                    <span className="block text-sm font-bold text-[#191521] dark:text-white">
                      What&apos;s included?{' '}
                      <span className="font-normal text-xs text-[#7A7288] dark:text-[#8E89A0]">
                        (Optional)
                      </span>
                    </span>
                    <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                      Small extras like sanitized tools or lashes help clients trust your price.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {activeCategoryMeta.presetInclusions.map((item) => {
                      const picked = features.includes(item);
                      return (
                        <motion.button
                          key={item}
                          type="button"
                          whileTap={{ scale: 0.95 }}
                          onClick={() => toggleFeature(item)}
                          className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                            picked
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 ring-1 ring-inset ring-emerald-500/35'
                              : 'bg-black/[0.04] dark:bg-white/[0.06] text-[#4E465C] dark:text-[#C5BED1] hover:bg-black/[0.07]'
                          }`}
                        >
                          {picked ? (
                            <Check className="w-3.5 h-3.5 stroke-[2.6]" />
                          ) : (
                            <Plus className="w-3.5 h-3.5 opacity-65" />
                          )}
                          <span>{item}</span>
                        </motion.button>
                      );
                    })}
                  </div>

                  {/* Custom extra input */}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="text"
                      value={customFeature}
                      onChange={(e) => setCustomFeature(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleAddCustomFeature();
                        }
                      }}
                      placeholder="Add another perk (e.g. Free edge lay)"
                      className="flex-1 min-h-[44px] px-4 py-2 rounded-full bg-black/[0.03] dark:bg-white/[0.05] border border-transparent focus:border-brand-interactive text-xs sm:text-sm text-[#191521] dark:text-white placeholder-[#9B94A6] outline-none transition-all"
                    />
                    <motion.button
                      type="button"
                      whileTap={{ scale: 0.94 }}
                      onClick={handleAddCustomFeature}
                      disabled={!customFeature.trim()}
                      className="min-h-[44px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] text-brand-primary dark:text-white text-xs font-bold disabled:opacity-40 cursor-pointer shrink-0"
                    >
                      Add
                    </motion.button>
                  </div>

                  {/* Display custom features that aren't in presets */}
                  {features.filter((f) => !activeCategoryMeta.presetInclusions.includes(f)).length >
                    0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {features
                        .filter((f) => !activeCategoryMeta.presetInclusions.includes(f))
                        .map((feat) => (
                          <span
                            key={feat}
                            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-interactive/12 text-brand-interactive text-xs font-bold"
                          >
                            <span>{feat}</span>
                            <button
                              type="button"
                              onClick={() => toggleFeature(feat)}
                              aria-label={`Remove ${feat}`}
                              className="hover:text-rose-500 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* ================= STEP 4: REAL PHOTOS & VIDEOS + FINAL PREVIEW ================= */}
            {!publishDone && step === 4 && (
              <motion.div
                key="step-4"
                custom={direction}
                variants={STEP_SLIDE_VARIANTS}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-5"
              >
                {/* Authentic work warning (no AI photos/videos) */}
                <AuthenticWorkNotice />

                {/* Upload trigger */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-[#191521] dark:text-white">
                      Photos or short videos ({mediaUrls.length}/6){' '}
                      <span className="text-rose-500">*</span>
                    </span>
                  </div>

                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*,video/*"
                    onChange={handleFileUpload}
                    className="hidden"
                  />

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={isUploading || mediaUrls.length >= 6}
                    onClick={() => fileInputRef.current?.click()}
                    className="relative overflow-hidden w-full py-6 px-4 rounded-2xl border border-dashed border-[#CFC2E2] dark:border-white/15 hover:border-brand-interactive bg-brand-surface/55 dark:bg-white/[0.03] flex flex-col items-center justify-center gap-2 text-center transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    {isUploading && (
                      <motion.div
                        initial={{ width: '0%' }}
                        animate={{ width: `${uploadProgress}%` }}
                        className="absolute bottom-0 left-0 h-1 bg-brand-interactive"
                      />
                    )}
                    <div className="w-11 h-11 rounded-full bg-brand-interactive/12 text-brand-interactive flex items-center justify-center">
                      {isUploading ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Upload className="w-5 h-5" />
                      )}
                    </div>
                    <div>
                      <span className="block text-sm font-bold text-[#191521] dark:text-white">
                        {isUploading
                          ? `Uploading... ${uploadProgress}%`
                          : 'Upload Photos or Videos'}
                      </span>
                      <span className="block text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                        Clear daylight shots and short 5–15s clips perform best
                      </span>
                    </div>
                  </motion.button>

                  {/* Media thumbnail grid */}
                  {mediaUrls.length > 0 && (
                    <div className="grid grid-cols-3 gap-2.5 pt-1">
                      {mediaUrls.map((url, idx) => {
                        const isVid = isVideoUrl(url);
                        const isCover = idx === 0;
                        return (
                          <motion.div
                            key={url}
                            layout
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.85, opacity: 0 }}
                            className="relative aspect-square rounded-2xl overflow-hidden bg-black/10 dark:bg-white/5"
                          >
                            {isVid ? (
                              <div className="relative w-full h-full bg-black">
                                <video
                                  src={url}
                                  className="w-full h-full object-cover"
                                  muted
                                  playsInline
                                />
                                <span className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
                                  <Play className="w-6 h-6 text-white/90" />
                                </span>
                              </div>
                            ) : (
                              <img
                                src={url}
                                alt={`Uploaded work ${idx + 1}`}
                                className="w-full h-full object-cover"
                              />
                            )}

                            {isCover ? (
                              <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-amber-400 text-[#191521] text-[10px] font-bold">
                                Cover
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleMakeCover(url)}
                                className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-black/70 hover:bg-amber-400 hover:text-[#191521] text-white text-[10px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer"
                              >
                                <Star className="w-2.5 h-2.5" />
                                <span>Cover</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => handleRemoveMedia(url)}
                              aria-label="Remove item"
                              className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </motion.div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Live Client Preview Strip (no nested cards, crisp hairline separation) */}
                <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                  <span className="block text-xs font-semibold text-[#7A7288] dark:text-[#8E89A0]">
                    How clients will see this post
                  </span>
                  <div className="flex items-center gap-3.5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl overflow-hidden bg-brand-surface dark:bg-white/[0.06] shrink-0 flex items-center justify-center">
                      {mediaUrls[0] ? (
                        isVideoUrl(mediaUrls[0]) ? (
                          <video
                            src={mediaUrls[0]}
                            className="w-full h-full object-cover"
                            muted
                            playsInline
                          />
                        ) : (
                          <img
                            src={mediaUrls[0]}
                            alt={name || 'Preview'}
                            className="w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <img
                          src={activeCategoryMeta.image}
                          alt={activeCategoryMeta.shortTitle}
                          className="w-12 h-12 object-contain opacity-60"
                        />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm sm:text-base font-bold text-[#191521] dark:text-white truncate">
                        {name.trim() || 'Your service title'}
                      </p>
                      <p className="text-xs text-[#6E657A] dark:text-[#9892A8] truncate mt-0.5">
                        {activeCategoryMeta.shortTitle} · {formatDurationLabel(durationMins)}
                      </p>
                      <p className="text-sm font-bold text-brand-interactive tabular-nums mt-1">
                        ₦{numericPrice.toLocaleString('en-NG')}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Real-work confirmation checkbox */}
                <label className="flex items-start gap-3 pt-3 border-t border-black/[0.06] dark:border-white/[0.08] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={certifyAuthentic}
                    onChange={(e) => setCertifyAuthentic(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-[#CFC2E2] dark:border-white/25 text-brand-interactive focus:ring-brand-interactive cursor-pointer shrink-0"
                  />
                  <span className="text-xs font-semibold text-[#191521] dark:text-white leading-snug">
                    I confirm these are real photos or videos of my own work — not AI-generated,
                    stock, or taken from another specialist.
                  </span>
                </label>
              </motion.div>
            )}
          </AnimatePresence>
        </LayoutGroup>
      </div>

      {/* Sticky Bottom Action Bar — Strictly Max 2 Buttons Per Row */}
      {!publishDone && (
      <div className="shrink-0 px-5 sm:px-7 py-4 border-t border-black/[0.06] dark:border-white/[0.08] bg-brand-background/95 dark:bg-[#111111]/95 backdrop-blur-md">
        <div className="flex items-center gap-3">
          {step > 1 && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              disabled={isPublishing}
              onClick={() => goToStep((step - 1) as CreatorStep)}
              className="min-h-[48px] px-5 rounded-full bg-black/[0.05] dark:bg-white/[0.08] hover:bg-black/[0.08] dark:hover:bg-white/[0.12] text-[#191521] dark:text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-45 cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Go Back</span>
            </motion.button>
          )}

          {step < 4 ? (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              onClick={handleNext}
              className="flex-1 min-h-[48px] px-6 rounded-full bg-brand-interactive hover:bg-brand-interactive/92 text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <span>Continue</span>
              <ArrowRight className="w-4 h-4" />
            </motion.button>
          ) : (
            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              transition={{ type: 'spring', stiffness: 520, damping: 24 }}
              disabled={isPublishing || isUploading || publishDone}
              onClick={handlePublish}
              className={`flex-1 min-h-[48px] px-6 rounded-full text-white text-sm font-bold inline-flex items-center justify-center gap-2 shadow-sm transition-colors disabled:opacity-75 cursor-pointer ${
                publishDone
                  ? 'bg-emerald-600'
                  : 'bg-brand-interactive hover:bg-brand-interactive/92'
              }`}
            >
              {publishDone ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>Published</span>
                </>
              ) : isPublishing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Publishing...</span>
                </>
              ) : (
                <span>Publish Service</span>
              )}
            </motion.button>
          )}
        </div>
      </div>
      )}

      {/* Custom Confirmation Modal if closing with unsaved progress */}
      <ConfirmActionModal
        isOpen={confirmDiscardOpen}
        question="Are you sure you want to leave before publishing?"
        description="Any photos or videos you uploaded right now will be removed."
        cancelLabel="Go Back"
        confirmLabel="Yes, Leave"
        tone="danger"
        onClose={() => setConfirmDiscardOpen(false)}
        onConfirm={handleConfirmDiscard}
      />
    </div>
  );
};

export default ServiceCreatorFlow;
