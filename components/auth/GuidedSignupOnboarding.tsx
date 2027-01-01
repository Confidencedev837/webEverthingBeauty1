import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, LayoutGroup, useReducedMotion } from 'framer-motion';
import {
  User as UserIcon,
  Scissors,
  Camera,
  ImagePlus,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Phone,
  MapPin,
  Store,
  Home,
  ArrowRight,
  ArrowLeft,
  Check,
  ShieldCheck,
  Loader2,
  X,
  ChevronDown,
  LocateFixed,
} from 'lucide-react';
import DobInput from '../DobInput';
import { SERVICE_CATEGORY_VISUALS } from '../ServiceCategoryShelf';
import { validateAdultDob } from '../../services/safetyService';
import {
  LAUNCH_CITY_REGIONS,
  LaunchCityId,
  detectLaunchCityFromCoords,
} from '../../services/launchLocations';
import { getInitialsSvg } from '../../services/imageOptimizer';
import { MicroParticleBurst } from '../motion/MotionPrimitives';
import { useSnackbar } from '../Snackbar';

export const LAUNCH_CITIES = ['Lagos', 'Ibadan'] as const;

const EXPERIENCE_OPTIONS = [
  { value: '1', label: '1 yr' },
  { value: '2', label: '2 yrs' },
  { value: '3', label: '3 yrs' },
  { value: '5', label: '5+ yrs' },
  { value: '8', label: '8+ yrs' },
] as const;

const PHONE_REGEX = /^0\d{10}$/;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = /^image\/(jpeg|jpg|png|webp|heic|heif)$/i;

const SPRING_STEP = {
  type: 'spring' as const,
  stiffness: 340,
  damping: 30,
  mass: 0.84,
};

const SPRING_TAB = {
  type: 'spring' as const,
  stiffness: 460,
  damping: 32,
  mass: 0.72,
};

const STEP_VARIANTS = {
  enter: (direction: number) => ({
    x: direction >= 0 ? 30 : -30,
    opacity: 0,
    scale: 0.985,
  }),
  center: {
    x: 0,
    opacity: 1,
    scale: 1,
  },
  exit: (direction: number) => ({
    x: direction >= 0 ? -26 : 26,
    opacity: 0,
    scale: 0.985,
  }),
};

const triggerHaptic = (ms = 10): void => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Optional haptics unavailable on this device
    }
  }
};

function slugifyHandle(input: string): string {
  const cleaned = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 22);
  return cleaned ? `@${cleaned}` : '@yourhandle';
}

function buildStarterBio(specialty: string, area: string, city: string, delivery: 'doorstep' | 'in_shop'): string {
  const craft = specialty.trim();
  if (!craft) return '';
  const where = area.trim() ? `${area.trim()}, ${city}` : city;
  return delivery === 'doorstep'
    ? `${craft} Beauty Agent based in ${where}. Available for doorstep appointments.`
    : `${craft} Beauty Agent based in ${where}. Book an appointment at my studio.`;
}

function getPasswordStrength(pwLength: number, hasLetter: boolean, hasNumberOrSymbol: boolean): {
  score: 0 | 1 | 2 | 3;
  label: string;
  barClass: string;
} {
  if (pwLength === 0) return { score: 0, label: '', barClass: 'bg-transparent' };
  if (pwLength < 8) return { score: 1, label: 'Keep going (min 8 chars)', barClass: 'bg-amber-500' };
  if (pwLength >= 10 && hasLetter && hasNumberOrSymbol) {
    return { score: 3, label: 'Strong password', barClass: 'bg-emerald-500' };
  }
  return { score: 2, label: 'Good password', barClass: 'bg-brand-interactive' };
}

export interface GuidedSignupValues {
  userType: 'customer' | 'agent';
  fullName: string;
  brandName: string;
  email: string;
  password: string;
  phone: string;
  location: string;
  specificArea: string;
  specialization: string;
  yearsExp: string;
  serviceDelivery: 'doorstep' | 'in_shop';
  bio: string;
  dateOfBirth: string;
  acceptedTerms: boolean;
  avatarFile: File | null;
  bannerFile: File | null;
}

export interface GuidedSignupOnboardingProps {
  mode: 'email' | 'google';
  values: GuidedSignupValues;
  /** True only when arrived via an explicit role link (e.g. /join or ?role=agent) or after picking a role pre-Google. */
  rolePreselected?: boolean;
  onChange: (patch: Partial<GuidedSignupValues>) => void;
  onSubmit: () => Promise<void>;
  onSwitchToLogin?: () => void;
  onGoogleClick?: () => void;
  googleLoading?: boolean;
  googleEmail?: string;
  googleAvatarUrl?: string;
  loading: boolean;
  submitProgress: number;
  submitSuccess: boolean;
  errorMsg: string | null;
  onClearError: () => void;
  termsErrorFlash: boolean;
  previewMode?: boolean;
  onPreviewExit?: () => void;
}

const CityDropdown: React.FC<{
  value: LaunchCityId;
  onChange: (city: LaunchCityId) => void;
  reduced: boolean;
}> = ({ value, onChange, reduced }) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const activeRegion =
    LAUNCH_CITY_REGIONS.find((r) => r.id === value) || LAUNCH_CITY_REGIONS[0];

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          triggerHaptic(8);
          setOpen((prev) => !prev);
        }}
        className={`w-full min-h-[52px] px-4 py-3 rounded-2xl bg-white dark:bg-[#17161E] border text-left flex items-center justify-between gap-3 transition-all cursor-pointer ${open
            ? 'border-brand-interactive ring-2 ring-brand-interactive/15'
            : 'border-[#E3DCF0] dark:border-white/[0.1] hover:border-brand-interactive/50'
          }`}
      >
        <div className="min-w-0 flex items-center gap-2.5">
          <MapPin className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0" />
          <div className="min-w-0">
            <span className="block text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white leading-tight">
              {activeRegion.label}
            </span>
          </div>
        </div>
        <motion.span
          animate={{ rotate: open ? 180 : 0 }}
          transition={{ duration: reduced ? 0 : 0.2 }}
          className="text-[#6C6578] dark:text-[#9A95A6] shrink-0"
        >
          <ChevronDown className="w-4 h-4" />
        </motion.span>
      </button>

      <AnimatePresence>
        {open && (
          <motion.ul
            role="listbox"
            aria-label="Select city"
            initial={reduced ? { opacity: 1 } : { opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="absolute left-0 right-0 mt-2 z-40 rounded-2xl bg-white dark:bg-[#1A1824] border border-[#E5DCF2] dark:border-white/[0.12] shadow-[0_18px_40px_-10px_rgba(25,12,42,0.22)] dark:shadow-[0_20px_44px_-8px_rgba(0,0,0,0.65)] p-1.5 space-y-1"
          >
            {LAUNCH_CITY_REGIONS.map((region) => {
              const isSelected = region.id === value;
              return (
                <li key={region.id} role="option" aria-selected={isSelected}>
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic(8);
                      onChange(region.id);
                      setOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${isSelected
                        ? 'bg-brand-interactive/10 dark:bg-brand-interactive/20 text-[#191521] dark:text-white'
                        : 'text-[#191521] dark:text-[#EAE6F3] hover:bg-black/[0.035] dark:hover:bg-white/[0.05]'
                      }`}
                  >
                    <div className="min-w-0">
                      <span className="block text-sm font-bold leading-snug">
                        {region.label}
                      </span>
                      <span className="block text-[11.5px] text-[#7D758C] dark:text-[#9A95A6] truncate">
                        {region.sampleAreas}
                      </span>
                    </div>
                    {isSelected && (
                      <Check className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0 stroke-[2.6]" />
                    )}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
};

const GoogleGlyph: React.FC = () => (
  <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

const GuidedSignupOnboarding: React.FC<GuidedSignupOnboardingProps> = ({
  mode,
  values,
  rolePreselected = false,
  onChange,
  onSubmit,
  onSwitchToLogin,
  onGoogleClick,
  googleLoading = false,
  googleEmail,
  googleAvatarUrl,
  loading,
  submitProgress,
  submitSuccess,
  errorMsg,
  onClearError,
  termsErrorFlash,
  previewMode = false,
  onPreviewExit,
}) => {
  const prefersReduced = useReducedMotion() ?? false;
  const { showSnackbar, dismissSnackbar } = useSnackbar();
  const topRef = useRef<HTMLDivElement | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const bannerInputRef = useRef<HTMLInputElement | null>(null);

  // Explicit un-defaulted role state on Step 1 unless arrived via a dedicated role link (/join, ?role=agent)
  const [selectedRole, setSelectedRole] = useState<'customer' | 'agent' | null>(
    rolePreselected ? values.userType : null
  );
  const [roleChoiceFlash, setRoleChoiceFlash] = useState(false);

  // Step 1 = Role Choice (dedicated, zero inputs)
  // Step 2 = Name (& Business Name + Google option)
  // Agent: 1 Role -> 2 Name -> 3 Photo -> 4 Craft -> 5 City/Phone -> 6 DOB/Bio -> 7 Credentials/Terms (7 steps)
  // Customer: 1 Role -> 2 Name -> 3 City/Phone -> 4 DOB -> 5 Credentials/Terms (5 steps)
  const isAgent = (selectedRole ?? values.userType) === 'agent';
  const totalSteps = selectedRole === null ? 5 : isAgent ? 7 : 5;

  const [step, setStep] = useState(() => (rolePreselected ? 2 : 1));
  const [direction, setDirection] = useState(1);
  const [showPassword, setShowPassword] = useState(false);
  const [hasCustomizedBio, setHasCustomizedBio] = useState(Boolean(values.bio.trim()));
  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsStatusNote, setGpsStatusNote] = useState<string | null>(null);
  const [localTermsFlash, setLocalTermsFlash] = useState(false);

  // Keep synced if user navigates to ?role=agent while already mounted on /auth
  useEffect(() => {
    if (rolePreselected) {
      setSelectedRole(values.userType);
      setStep((prev) => (prev === 1 ? 2 : prev));
    }
  }, [rolePreselected, values.userType]);

  // Local object URLs for instant crisp image previews (cleaned up automatically)
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState<string | null>(null);
  const [bannerPreviewUrl, setBannerPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!values.avatarFile) {
      setAvatarPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(values.avatarFile);
    setAvatarPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [values.avatarFile]);

  useEffect(() => {
    if (!values.bannerFile) {
      setBannerPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(values.bannerFile);
    setBannerPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [values.bannerFile]);

  // Pre-fill safe defaults (city + experience) without assuming the agent's craft before they choose it
  useEffect(() => {
    const patch: Partial<GuidedSignupValues> = {};
    if (!LAUNCH_CITIES.includes(values.location as (typeof LAUNCH_CITIES)[number])) {
      patch.location = 'Lagos';
    }
    if (isAgent && !values.yearsExp) {
      patch.yearsExp = '2';
    }
    if (Object.keys(patch).length > 0) {
      onChange(patch);
    }
  }, [isAgent]); // eslint-disable-line react-hooks/exhaustive-deps

  // Draft a simple starter bio only after the agent picks their actual category (unless they edited it)
  useEffect(() => {
    if (!isAgent || hasCustomizedBio || !values.specialization.trim()) return;
    const starter = buildStarterBio(
      values.specialization,
      values.specificArea,
      values.location || 'Lagos',
      values.serviceDelivery
    );
    if (values.bio !== starter) {
      onChange({ bio: starter });
    }
  }, [isAgent, hasCustomizedBio, values.specialization, values.specificArea, values.location, values.serviceDelivery]); // eslint-disable-line react-hooks/exhaustive-deps

  const safeStep = Math.min(step, totalSteps);
  const isFinalStep = safeStep === totalSteps;
  const rawFirstName = values.fullName.trim().split(/\s+/)[0] || '';
  const firstName = rawFirstName ? rawFirstName.charAt(0).toUpperCase() + rawFirstName.slice(1) : '';
  const studioTitle = values.brandName.trim() || values.fullName.trim() || 'Your Profile';
  const studioHandle = slugifyHandle(values.brandName.trim() || values.fullName.trim());
  const activeCity = LAUNCH_CITIES.includes(values.location as (typeof LAUNCH_CITIES)[number])
    ? (values.location as LaunchCityId)
    : 'Lagos';
  const resolvedAvatarPreview = avatarPreviewUrl || googleAvatarUrl || null;

  // Endowed progress starts at 30% on Step 1 and shifts color across stages:
  // Royal Violet (< 55%) -> Warm Amber (55%-84%) -> Warm Emerald (85%-100%)
  const progressPercent = useMemo(() => {
    if (submitSuccess) return 100;
    const base = 30;
    const stepPct =
      totalSteps <= 1
        ? 100
        : Math.round(base + ((safeStep - 1) / (totalSteps - 1)) * (92 - base));
    if (loading && submitProgress > 0) {
      return Math.max(stepPct, Math.min(99, submitProgress));
    }
    return stepPct;
  }, [safeStep, totalSteps, submitSuccess, loading, submitProgress]);

  const progressStageColor =
    submitSuccess || progressPercent >= 85
      ? '#10B981'
      : progressPercent >= 55
        ? '#F59E0B'
        : '#6C35A6';

  const progressTextClass =
    submitSuccess || progressPercent >= 85
      ? 'text-emerald-600 dark:text-emerald-400'
      : progressPercent >= 55
        ? 'text-amber-600 dark:text-amber-400'
        : 'text-brand-interactive dark:text-brand-accent';

  // Password metrics computed strictly from length + character classes (never stores/logs characters)
  const pwLength = values.password.length;
  const pwHasLetter = /[A-Za-z]/.test(values.password);
  const pwHasNumberOrSymbol = /[^A-Za-z\s]/.test(values.password);
  const pwStrength = getPasswordStrength(pwLength, pwHasLetter, pwHasNumberOrSymbol);

  const stepHeader = useMemo(() => {
    if (safeStep === 1) {
      return {
        title: 'How are you joining',
        accent: 'Everything Beauty?',
        subtitle:
          mode === 'google'
            ? 'Pick your account type so we set up the right dashboard for your Google account.'
            : 'Pick your account type first so we set up the right workspace for you.',
      };
    }

    if (isAgent) {
      switch (safeStep) {
        case 2:
          return {
            title: 'Set up your',
            accent: 'Beauty Agent profile',
            subtitle: 'Tell us what to call you and your business.',
          };
        case 3:
          return {
            title: 'Add a profile photo',
            accent: '',
            subtitle: avatarPreviewUrl
              ? 'Photo added. You can change it anytime.'
              : 'Customers like knowing who they are booking.',
          };
        case 4:
          return {
            title: 'What service do you offer?',
            accent: '',
            subtitle: 'Choose your main category and how you take appointments.',
          };
        case 5:
          return {
            title: 'Where are you based?',
            accent: '',
            subtitle: 'Select your city and add your WhatsApp number for booking updates.',
          };
        case 6:
          return {
            title: 'A few final details',
            accent: '',
            subtitle: 'Confirm your date of birth and review your short bio.',
          };
        default:
          return {
            title: firstName ? `Almost done, ${firstName}` : 'Almost done',
            accent: '',
            subtitle:
              mode === 'email'
                ? 'Add your email and password to create your Beauty Agent account.'
                : 'Review your Beauty Agent details and accept our terms to finish.',
          };
      }
    }

    switch (safeStep) {
      case 2:
        return {
          title: 'Create your',
          accent: 'customer account',
          subtitle: 'Book verified Beauty Agents in Lagos and Ibadan.',
        };
      case 3:
        return {
          title: 'Where are you located?',
          accent: '',
          subtitle: 'Helps us show Beauty Agents near you and send booking updates.',
        };
      case 4:
        return {
          title: 'Confirm your date of birth',
          accent: '',
          subtitle: 'You must be 18 or older to book appointments on Everything Beauty.',
        };
      default:
        return {
          title: firstName ? `Almost done, ${firstName}` : 'Almost done',
          accent: '',
          subtitle:
            mode === 'email'
              ? 'Add your email and password to finish setting up your customer account.'
              : 'Review your details and accept our terms to finish.',
        };
    }
  }, [isAgent, safeStep, firstName, avatarPreviewUrl, mode]);

  const scrollToTop = (): void => {
    topRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'nearest' });
  };

  const clearFeedback = (): void => {
    dismissSnackbar('auth-onboarding-error');
    onClearError();
  };

  const flagError = (message: string): void => {
    showSnackbar(message, 'error', { key: 'auth-onboarding-error' });
    triggerHaptic(18);
  };

  // Surface parent/server errors immediately via Snackbar so the user never has to scroll up
  useEffect(() => {
    if (errorMsg) {
      showSnackbar(errorMsg, 'error', { key: 'auth-onboarding-error' });
    }
  }, [errorMsg, showSnackbar]);

  const handleDetectExactLocation = async (): Promise<void> => {
    if (locatingGps) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      flagError('Location access is not available on this browser. You can type your address below.');
      return;
    }

    clearFeedback();
    setGpsStatusNote(null);
    setLocatingGps(true);
    triggerHaptic(10);

    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 10000,
          maximumAge: 30000,
        });
      });

      const lat = Number(position.coords.latitude.toFixed(6));
      const lng = Number(position.coords.longitude.toFixed(6));
      const detectedCity = detectLaunchCityFromCoords(lat, lng);

      let readableAddress = '';
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5500);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
          { signal: controller.signal }
        );
        clearTimeout(timer);

        if (res.ok) {
          const payload = await res.json();
          const addr = (payload?.address || {}) as Record<string, string>;
          const road = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
          const area =
            addr.suburb ||
            addr.neighbourhood ||
            addr.city_district ||
            addr.quarter ||
            addr.town ||
            addr.city ||
            '';
          readableAddress = [road, area].filter(Boolean).join(', ');
        }
      } catch {
        // Fallback handled below if reverse lookup times out
      }

      if (!detectedCity) {
        setGpsStatusNote(
          readableAddress
            ? `Detected "${readableAddress}". We are currently live in Lagos and Ibadan only — pick either city above or edit below.`
            : 'Your device appears outside Lagos and Ibadan. You can still pick either city above and enter your area.'
        );
        if (readableAddress) {
          onChange({ specificArea: readableAddress });
        }
        return;
      }

      const patch: Partial<GuidedSignupValues> = { location: detectedCity };
      if (readableAddress) {
        patch.specificArea = readableAddress;
      }
      onChange(patch);
      setGpsStatusNote(
        readableAddress
          ? `Found in ${detectedCity}. Edit below if needed.`
          : `Confirmed ${detectedCity}. Add your street or area below.`
      );
      triggerHaptic(12);
    } catch (err) {
      const geoCode =
        err && typeof err === 'object' && 'code' in err ? Number((err as { code: unknown }).code) : 0;
      if (geoCode === 1) {
        flagError(
          'Location permission is turned off. Allow location in your browser settings, or type your address below.'
        );
      } else if (geoCode === 3) {
        flagError('Location lookup took too long. Try again or type your address below.');
      } else {
        flagError('Could not detect your address. Allow location access or type your address below.');
      }
    } finally {
      setLocatingGps(false);
    }
  };

  const handleImageSelection = (file: File | undefined, kind: 'avatar' | 'banner'): void => {
    if (!file) return;
    if (!ALLOWED_IMAGE_MIME.test(file.type)) {
      flagError('Please choose a clear JPG, PNG, or WebP photo.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      flagError('Photo is over 12 MB. Please choose a smaller image.');
      return;
    }
    clearFeedback();
    triggerHaptic(10);
    if (kind === 'avatar') {
      onChange({ avatarFile: file });
    } else {
      onChange({ bannerFile: file });
    }
  };

  const validateStep = (): boolean => {
    clearFeedback();

    if (safeStep === 1) {
      if (!selectedRole) {
        setRoleChoiceFlash(true);
        flagError('Pick whether you want to book beauty services or offer services as a Beauty Agent.');
        return false;
      }
      return true;
    }

    if (safeStep === 2) {
      if (values.fullName.trim().length < 2) {
        flagError('Please enter your name to continue.');
        return false;
      }
      return true;
    }

    if (isAgent) {
      if (safeStep === 3) {
        // Avatar and banner are intentionally friction-free (encouraged, never blocking)
        return true;
      }
      if (safeStep === 4) {
        if (!values.specialization.trim()) {
          flagError('Tap your main beauty category so customers can discover you.');
          return false;
        }
        return true;
      }
      if (safeStep === 5) {
        if (!LAUNCH_CITIES.includes(values.location as (typeof LAUNCH_CITIES)[number])) {
          flagError('We are currently live in Lagos and Ibadan.');
          return false;
        }
        const cleanedPhone = values.phone.replace(/\s+/g, '');
        if (!PHONE_REGEX.test(cleanedPhone)) {
          flagError('Enter an 11-digit Nigerian WhatsApp number starting with 0 (e.g. 08012345678).');
          return false;
        }
        return true;
      }
      if (safeStep === 6) {
        const dobCheck = validateAdultDob(values.dateOfBirth);
        if (!dobCheck.valid) {
          flagError(dobCheck.error || 'You must be at least 18 years old to join Everything Beauty.');
          return false;
        }
        return true;
      }
    } else {
      if (safeStep === 3) {
        if (!LAUNCH_CITIES.includes(values.location as (typeof LAUNCH_CITIES)[number])) {
          flagError('We are currently live in Lagos and Ibadan.');
          return false;
        }
        const cleanedPhone = values.phone.replace(/\s+/g, '');
        if (!PHONE_REGEX.test(cleanedPhone)) {
          flagError('Enter an 11-digit Nigerian WhatsApp number starting with 0 (e.g. 08012345678).');
          return false;
        }
        return true;
      }
      if (safeStep === 4) {
        const dobCheck = validateAdultDob(values.dateOfBirth);
        if (!dobCheck.valid) {
          flagError(dobCheck.error || 'You must be at least 18 years old to join Everything Beauty.');
          return false;
        }
        return true;
      }
    }

    // Final step checks
    if (mode === 'email') {
      if (!values.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
        flagError('Please enter a valid email address.');
        return false;
      }
      if (values.password.length < 8) {
        flagError('Please choose a password with at least 8 characters.');
        return false;
      }
    }

    if (!values.acceptedTerms) {
      setLocalTermsFlash(true);
      flagError('Please tick the Terms of Service and Privacy Policy box first.');
      return false;
    }

    return true;
  };

  const goNext = (): void => {
    if (!validateStep()) return;
    triggerHaptic(10);
    setDirection(1);
    setStep((prev) => Math.min(prev + 1, totalSteps));
    scrollToTop();
  };

  const goBack = (): void => {
    if (safeStep <= 1) return;
    triggerHaptic(8);
    clearFeedback();
    setDirection(-1);
    setStep((prev) => Math.max(prev - 1, 1));
    scrollToTop();
  };

  const handleFormSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!isFinalStep) {
      goNext();
      return;
    }
    if (!validateStep()) return;
    if (previewMode) {
      showSnackbar('Preview mode — sign up normally to save your real profile.', 'info');
      return;
    }
    triggerHaptic(14);
    await onSubmit();
  };

  return (
    <div ref={topRef} className="w-full">
      {/* Hidden native file inputs */}
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={(e) => {
          handleImageSelection(e.target.files?.[0], 'avatar');
          e.target.value = '';
        }}
      />
      <input
        ref={bannerInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic"
        className="hidden"
        onChange={(e) => {
          handleImageSelection(e.target.files?.[0], 'banner');
          e.target.value = '';
        }}
      />

      {/* Preview Mode Exit Notice */}
      {previewMode && onPreviewExit && (
        <div className="mb-4 pb-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <span className="text-xs font-semibold text-brand-interactive dark:text-brand-accent">
            Interactive onboarding preview
          </span>
          <button
            type="button"
            onClick={onPreviewExit}
            className="text-xs font-semibold text-[#6C6578] dark:text-[#A09BAE] hover:text-brand-interactive cursor-pointer"
          >
            Back to Sign In
          </button>
        </div>
      )}

      {/* Top Progress Header + Clear Progress Bar */}
      <div className="mb-5 space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            {safeStep > 1 ? (
              <button
                type="button"
                onClick={goBack}
                disabled={loading}
                aria-label="Go back to previous step"
                className="w-9 h-9 -ml-2 rounded-full flex items-center justify-center text-[#191521] dark:text-white hover:bg-black/[0.05] dark:hover:bg-white/[0.08] active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-40"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
            ) : onSwitchToLogin && mode === 'email' ? (
              <button
                type="button"
                onClick={onSwitchToLogin}
                className="min-h-[36px] pr-2 text-xs font-semibold text-[#6C6578] dark:text-[#A09BAE] hover:text-brand-interactive dark:hover:text-brand-accent transition-colors cursor-pointer"
              >
                Have an account? <span className="font-bold text-brand-interactive dark:text-brand-accent">Sign In</span>
              </button>
            ) : null}

            <span className="text-xs font-semibold text-[#6C6578] dark:text-[#9A95A6] tabular-nums whitespace-nowrap">
              Step {safeStep} of {totalSteps}
            </span>
          </div>

          <span className={`text-xs font-bold tabular-nums shrink-0 transition-colors duration-300 ${progressTextClass}`}>
            {progressPercent}%
          </span>
        </div>

        {/* Distinct, Stage-Colored Progress Bar (Violet -> Amber -> Emerald) */}
        <div
          role="progressbar"
          aria-valuenow={progressPercent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Sign up progress ${progressPercent} percent`}
          className="w-full h-2.5 rounded-full bg-[#ECE5F5] dark:bg-white/[0.1] overflow-hidden p-[2px]"
        >
          <motion.div
            className="h-full rounded-full"
            initial={false}
            animate={{
              width: `${progressPercent}%`,
              backgroundColor: progressStageColor,
            }}
            transition={prefersReduced ? { duration: 0 } : { type: 'spring', stiffness: 210, damping: 28 }}
          />
        </div>
      </div>

      {/* Persistent Role Context Strip on Steps 2+ (Impossible to lose track of account type) */}
      {safeStep >= 2 && selectedRole && (
        <div className="mb-5 pb-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${isAgent
                  ? 'bg-brand-interactive text-white'
                  : 'bg-[#ECE5F5] dark:bg-white/[0.1] text-brand-interactive dark:text-brand-accent'
                }`}
            >
              {isAgent ? <Scissors className="w-3.5 h-3.5" /> : <UserIcon className="w-3.5 h-3.5" />}
            </span>
            <p className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D7D1E2] truncate">
              Setting up a{' '}
              <span className="font-bold text-[#191521] dark:text-white">
                {isAgent ? 'Beauty Agent' : 'Customer'}
              </span>{' '}
              account
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => {
              triggerHaptic(8);
              clearFeedback();
              setDirection(-1);
              setStep(1);
              scrollToTop();
            }}
            className="text-xs font-bold text-brand-interactive dark:text-brand-accent hover:underline shrink-0 cursor-pointer disabled:opacity-40"
          >
            Switch
          </button>
        </div>
      )}

      {/* LIVE MORPHING STUDIO PREVIEW CARD (Beauty Agents on Step 2+ — builds ownership immediately) */}
      <AnimatePresence initial={false}>
        {isAgent && safeStep >= 2 && (
          <motion.div
            key="live-studio-preview"
            initial={prefersReduced ? false : { opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReduced ? undefined : { opacity: 0, y: -10, scale: 0.98 }}
            transition={SPRING_STEP}
            className="mb-6 rounded-[1.5rem] overflow-hidden bg-white dark:bg-[#16161B] border border-black/[0.07] dark:border-white/[0.08] shadow-[0_8px_28px_rgba(32,12,56,0.06)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.45)]"
          >
            {/* Optional Cover Banner Strip */}
            <div className="relative h-[66px] sm:h-[74px] w-full overflow-hidden bg-gradient-to-r from-[#32104D] via-[#6C35A6] to-[#4A1C78]">
              <AnimatePresence mode="wait">
                {bannerPreviewUrl && (
                  <motion.img
                    key={bannerPreviewUrl}
                    src={bannerPreviewUrl}
                    alt="Studio cover preview"
                    initial={prefersReduced ? false : { opacity: 0, scale: 1.06 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={prefersReduced ? undefined : { opacity: 0 }}
                    transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                    className="w-full h-full object-cover"
                  />
                )}
              </AnimatePresence>
              <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />
              <span className="absolute top-2.5 right-3 text-[11px] font-semibold text-white/85 drop-shadow-sm">
                Live preview
              </span>
            </div>

            {/* Overlapping Circular Avatar + Live Studio Identity */}
            <div className="px-4 pb-3.5 -mt-8 relative flex items-end gap-3.5">
              <motion.button
                type="button"
                onClick={() => avatarInputRef.current?.click()}
                aria-label="Choose profile photo"
                whileTap={prefersReduced ? undefined : { scale: 0.94 }}
                className="relative w-[66px] h-[66px] rounded-full aspect-square overflow-hidden ring-[3px] ring-white dark:ring-[#16161B] bg-brand-surface dark:bg-[#23202D] shrink-0 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
              >
                <AnimatePresence mode="wait">
                  <motion.img
                    key={resolvedAvatarPreview || studioTitle}
                    src={resolvedAvatarPreview || getInitialsSvg(studioTitle)}
                    alt={studioTitle}
                    initial={prefersReduced ? false : { opacity: 0, scale: 0.88 }}
                    animate={{ opacity: 1, scale: 1 }}
                    exit={prefersReduced ? undefined : { opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 26 }}
                    className="w-full h-full rounded-full object-cover"
                  />
                </AnimatePresence>
                <span className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                  <Camera className="w-4 h-4" />
                </span>
              </motion.button>

              <div className="min-w-0 flex-1 pt-9">
                <p className="text-[15px] font-bold text-[#191521] dark:text-white truncate leading-snug">
                  {studioTitle}
                </p>
                <p className="text-xs font-medium text-[#6C6578] dark:text-[#9A95A6] truncate">
                  {studioHandle}
                  {values.specialization.trim() ? ` · ${values.specialization.trim()}` : ' · Beauty Agent'}
                  {values.specificArea.trim()
                    ? ` · ${values.specificArea.trim()}, ${activeCity}`
                    : safeStep >= 5
                      ? ` · ${activeCity}`
                      : ''}
                </p>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Step Headline + Personalized Encouragement */}
      <AnimatePresence mode="wait" custom={direction} initial={false}>
        <motion.div
          key={`heading-${values.userType}-${safeStep}`}
          custom={direction}
          variants={prefersReduced ? undefined : STEP_VARIANTS}
          initial={prefersReduced ? false : 'enter'}
          animate="center"
          exit={prefersReduced ? undefined : 'exit'}
          transition={SPRING_STEP}
          className="mb-5"
        >
          <h2 className="text-[26px] sm:text-[30px] font-bold tracking-tight text-[#191521] dark:text-white leading-tight">
            {stepHeader.title}
            {stepHeader.accent ? (
              <>
                {' '}
                <span className="font-editorial font-normal text-brand-interactive dark:text-brand-accent">
                  {stepHeader.accent}
                </span>
              </>
            ) : null}
          </h2>
          <p className="text-[13.5px] sm:text-sm font-medium text-[#6C6578] dark:text-[#9F98AD] mt-1.5 leading-relaxed">
            {stepHeader.subtitle}
          </p>
        </motion.div>
      </AnimatePresence>

      <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
        <div className="overflow-x-clip">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={`body-${values.userType}-${safeStep}`}
              custom={direction}
              variants={prefersReduced ? undefined : STEP_VARIANTS}
              initial={prefersReduced ? false : 'enter'}
              animate="center"
              exit={prefersReduced ? undefined : 'exit'}
              transition={SPRING_STEP}
              className="space-y-4"
            >
              {/* ==================== STEP 1: DEDICATED UNMISTAKABLE ROLE CHOICE (BOTH EMAIL & GOOGLE) ==================== */}
              {safeStep === 1 && (
                <div
                  role="radiogroup"
                  aria-label="Choose your Everything Beauty account type"
                  className="space-y-3"
                >
                  {(
                    [
                      {
                        id: 'customer' as const,
                        title: 'I want to book beauty services',
                        roleLabel: 'Customer',
                        description:
                          'Discover and book verified makeup artists, hairstylists, nail techs, and barbers in Lagos and Ibadan.',
                        icon: UserIcon,
                      },
                      {
                        id: 'agent' as const,
                        title: 'I offer beauty services',
                        roleLabel: 'Beauty Agent',
                        description:
                          'Create your studio profile, list your prices, and receive upfront escrow-protected bookings.',
                        icon: Scissors,
                      },
                    ] as const
                  ).map((option) => {
                    const active = selectedRole === option.id;
                    const Icon = option.icon;
                    return (
                      <motion.button
                        key={option.id}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        whileTap={prefersReduced ? undefined : { scale: 0.985 }}
                        onClick={() => {
                          triggerHaptic(10);
                          clearFeedback();
                          setRoleChoiceFlash(false);
                          setSelectedRole(option.id);
                          onChange({ userType: option.id });
                        }}
                        className={`w-full min-h-[104px] p-4 sm:p-5 rounded-3xl border-2 text-left flex items-start gap-4 transition-all cursor-pointer ${active
                            ? 'border-brand-interactive bg-brand-interactive/[0.06] dark:bg-brand-interactive/[0.16] shadow-[0_10px_28px_-12px_rgba(108,53,166,0.32)]'
                            : roleChoiceFlash
                              ? 'border-amber-500/80 bg-amber-500/[0.04] dark:bg-amber-500/[0.08]'
                              : 'border-[#E3DCF0] dark:border-white/[0.1] bg-white dark:bg-[#17161E] hover:border-brand-interactive/50'
                          }`}
                      >
                        <div
                          className={`w-12 h-12 rounded-full aspect-square flex items-center justify-center shrink-0 transition-colors ${active || option.id === 'agent'
                              ? active
                                ? 'bg-brand-interactive text-white'
                                : 'bg-brand-interactive/12 dark:bg-brand-interactive/25 text-brand-interactive dark:text-brand-accent'
                              : 'bg-[#F1ECF7] dark:bg-white/[0.08] text-[#4C435C] dark:text-[#CFC9DE]'
                            }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5">
                            <span className="text-[15px] sm:text-base font-bold text-[#191521] dark:text-white leading-snug">
                              {option.title}
                            </span>
                          </div>
                          <p className="text-xs font-bold text-brand-interactive dark:text-brand-accent">
                            {option.roleLabel} account
                          </p>
                          <p className="text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A49EB4] leading-relaxed">
                            {option.description}
                          </p>
                        </div>

                        <span
                          aria-hidden="true"
                          className={`mt-1 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-all ${active
                              ? 'border-brand-interactive bg-brand-interactive text-white scale-105'
                              : 'border-[#CFC5DF] dark:border-white/[0.22]'
                            }`}
                        >
                          {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                        </span>
                      </motion.button>
                    );
                  })}

                  {mode === 'google' && googleEmail && (
                    <p className="text-xs text-[#6C6578] dark:text-[#9A95A6] pt-1">
                      Signed in with Google as{' '}
                      <span className="font-semibold text-[#191521] dark:text-white">{googleEmail}</span>
                    </p>
                  )}
                </div>
              )}

              {/* ==================== STEP 2: NAME FIRST (BOTH ROLES) ==================== */}
              {safeStep === 2 && (
                <>
                  {/* Full Name Input immediately under the heading */}
                  <div className="space-y-1.5">
                    <label
                      htmlFor="eb-onboard-fullname"
                      className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                    >
                      <span>Your full name</span>
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="eb-onboard-fullname"
                      type="text"
                      autoComplete="name"
                      placeholder="First and last name"
                      value={values.fullName}
                      onChange={(e) => {
                        clearFeedback();
                        onChange({ fullName: e.target.value });
                      }}
                      className="w-full min-h-[52px] px-4 py-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                    />
                  </div>

                  {/* Second field: Studio Name for Agents OR Optional Photo for Customers */}
                  {isAgent ? (
                    <div className="space-y-1.5">
                      <label
                        htmlFor="eb-onboard-brand"
                        className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center justify-between"
                      >
                        <span>Business or studio name</span>
                        <span className="text-[11.5px] font-medium text-[#8C849A]">Optional</span>
                      </label>
                      <input
                        id="eb-onboard-brand"
                        type="text"
                        autoComplete="organization"
                        placeholder="Your business or brand name"
                        value={values.brandName}
                        onChange={(e) => onChange({ brandName: e.target.value })}
                        className="w-full min-h-[52px] px-4 py-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                      />
                    </div>
                  ) : (
                    <div className="pt-1 flex items-center gap-3.5">
                      <button
                        type="button"
                        onClick={() => avatarInputRef.current?.click()}
                        className="relative w-16 h-16 rounded-full aspect-square overflow-hidden ring-[1.5px] ring-black/[0.08] dark:ring-white/[0.14] bg-brand-surface dark:bg-[#1C1926] shrink-0 cursor-pointer group active:scale-95 transition-transform"
                        aria-label="Add optional profile photo"
                      >
                        <img
                          src={resolvedAvatarPreview || getInitialsSvg(values.fullName || 'You')}
                          alt="Profile preview"
                          className="w-full h-full rounded-full object-cover"
                        />
                        <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                          <Camera className="w-4 h-4" />
                        </span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          className="text-sm font-bold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer"
                        >
                          {resolvedAvatarPreview ? 'Change profile photo' : 'Add a profile photo'}
                        </button>
                        <p className="text-xs text-[#6C6578] dark:text-[#9A95A6] mt-0.5">
                          Optional. You can add or change this anytime.
                        </p>
                      </div>
                      {values.avatarFile && (
                        <button
                          type="button"
                          onClick={() => onChange({ avatarFile: null })}
                          aria-label="Remove profile photo"
                          className="p-2 text-[#7D758C] hover:text-rose-500 cursor-pointer"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* ==================== AGENT STEP 3: PHOTO & OPTIONAL BANNER ==================== */}
              {isAgent && safeStep === 3 && (
                <div className="space-y-5">
                  {/* Profile Photo Picker */}
                  <div className="flex items-center gap-4 py-1">
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.95 }}
                      onClick={() => avatarInputRef.current?.click()}
                      className="relative w-[84px] h-[84px] rounded-full aspect-square overflow-hidden ring-[1.5px] ring-brand-interactive/35 dark:ring-brand-accent/40 bg-brand-surface dark:bg-[#1B1825] shrink-0 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                      aria-label="Upload profile picture"
                    >
                      <img
                        src={resolvedAvatarPreview || getInitialsSvg(studioTitle)}
                        alt="Studio avatar"
                        className="w-full h-full rounded-full object-cover"
                      />
                      <span className="absolute inset-x-0 bottom-0 py-1 bg-black/55 text-white flex items-center justify-center">
                        <Camera className="w-3.5 h-3.5" />
                      </span>
                    </motion.button>

                    <div className="min-w-0 flex-1 space-y-1">
                      <p className="text-[15px] font-bold text-[#191521] dark:text-white">
                        Profile photo
                      </p>
                      <p className="text-xs text-[#6C6578] dark:text-[#9A95A6] leading-relaxed">
                        {resolvedAvatarPreview
                          ? 'Ready for your profile. You can change it anytime.'
                          : 'Use a clear photo of yourself or your studio logo.'}
                      </p>
                      <div className="pt-1 flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          className="text-xs font-bold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer"
                        >
                          {resolvedAvatarPreview ? 'Change Photo' : 'Choose Photo'}
                        </button>
                        {values.avatarFile && (
                          <button
                            type="button"
                            onClick={() => onChange({ avatarFile: null })}
                            className="text-xs font-semibold text-[#7D758C] hover:text-rose-500 cursor-pointer"
                          >
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Optional Studio Cover Banner */}
                  <div className="pt-4 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-bold text-[#191521] dark:text-white">
                        Cover photo
                      </span>
                      <span className="text-xs font-medium text-[#8C849A]">Optional</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => bannerInputRef.current?.click()}
                      className="w-full h-28 rounded-2xl overflow-hidden border border-dashed border-[#D3C7E6] dark:border-white/[0.16] hover:border-brand-interactive bg-[#F7F3FC] dark:bg-[#171520] flex flex-col items-center justify-center gap-1.5 relative group cursor-pointer active:scale-[0.99] transition-all"
                    >
                      {bannerPreviewUrl ? (
                        <>
                          <img
                            src={bannerPreviewUrl}
                            alt="Cover photo preview"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 text-white text-xs font-bold">
                            <ImagePlus className="w-4 h-4" />
                            <span>Change Cover Photo</span>
                          </span>
                        </>
                      ) : (
                        <>
                          <ImagePlus className="w-5 h-5 text-brand-interactive dark:text-brand-accent" />
                          <span className="text-xs font-bold text-[#2C223D] dark:text-white">
                            Add a cover photo of your work
                          </span>
                          <span className="text-[11.5px] text-[#7D758C] dark:text-[#9A95A6]">
                            You can skip this and add one later
                          </span>
                        </>
                      )}
                    </button>

                    {values.bannerFile && (
                      <button
                        type="button"
                        onClick={() => onChange({ bannerFile: null })}
                        className="text-xs font-semibold text-[#7D758C] hover:text-rose-500 cursor-pointer"
                      >
                        Remove cover banner
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* ==================== AGENT STEP 4: CRAFT & DELIVERY ==================== */}
              {isAgent && safeStep === 4 && (
                <div className="space-y-5">
                  {/* Visual Studio-Cutout Category Cards (2+2+1 zero-void grid) */}
                  <LayoutGroup id={`onboarding-cat-${mode}`}>
                    <div className="grid grid-cols-2 gap-2.5">
                      {SERVICE_CATEGORY_VISUALS.map((card) => {
                        const isSelected = values.specialization === card.id;
                        return (
                          <motion.button
                            key={card.id}
                            type="button"
                            aria-pressed={isSelected}
                            whileTap={prefersReduced ? undefined : { scale: 0.965 }}
                            onClick={() => {
                              triggerHaptic(8);
                              clearFeedback();
                              onChange({ specialization: card.id });
                            }}
                            className={`relative text-left overflow-hidden rounded-[1.35rem] cursor-pointer transition-opacity ${card.wide ? 'col-span-2 h-[96px]' : 'h-[104px]'
                              } ${card.lightBg} ${card.darkBg}`}
                          >
                            {isSelected && (
                              <motion.div
                                layoutId={`onboarding-cat-ring-${mode}`}
                                transition={prefersReduced ? { duration: 0 } : SPRING_TAB}
                                className={`absolute inset-0 rounded-[1.35rem] ring-2 ring-inset ${card.ringAccent} pointer-events-none z-20`}
                              />
                            )}
                            <div className="relative z-10 p-3 max-w-[65%] flex flex-col justify-between h-full">
                              <div>
                                <span className={`block text-[14px] font-bold leading-snug ${card.lightText} ${card.darkText}`}>
                                  {card.shelfTitle}
                                </span>
                                <span className={`block text-[11px] font-medium opacity-80 leading-snug mt-0.5 ${card.lightText} ${card.darkText}`}>
                                  {card.shelfHint}
                                </span>
                              </div>
                              {isSelected && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-brand-interactive dark:text-white">
                                  <span className="w-4 h-4 rounded-full bg-brand-interactive text-white inline-flex items-center justify-center">
                                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                                  </span>
                                  <span>Selected</span>
                                </span>
                              )}
                            </div>
                            <img
                              src={card.image}
                              alt={card.shelfTitle}
                              loading="eager"
                              className={`absolute w-auto object-contain object-bottom pointer-events-none select-none ${card.shelfImageClass.includes('bottom-') ? '' : 'bottom-0'
                                } ${card.shelfImageClass.includes('max-w-') ? '' : 'max-w-[54%]'} ${card.shelfImageClass}`}
                            />
                          </motion.button>
                        );
                      })}
                    </div>
                  </LayoutGroup>

                  {/* Pre-filled Service Delivery + Experience */}
                  <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-3.5">
                    <div>
                      <p className="text-xs font-semibold text-[#3C354A] dark:text-[#D1CBD9] mb-2">
                        How do you work?
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {(
                          [
                            { id: 'doorstep', label: 'Doorstep Visits', hint: 'You go to the customer', icon: Home },
                            { id: 'in_shop', label: 'Studio / Salon', hint: 'Customers come to you', icon: Store },
                          ] as const
                        ).map((opt) => {
                          const active = values.serviceDelivery === opt.id;
                          const Icon = opt.icon;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                triggerHaptic(8);
                                onChange({ serviceDelivery: opt.id });
                              }}
                              className={`p-3 rounded-2xl border text-left cursor-pointer active:scale-[0.98] transition-all ${active
                                  ? 'border-brand-interactive bg-brand-interactive/[0.07] dark:bg-brand-interactive/15'
                                  : 'border-[#E4DDF0] dark:border-white/[0.09] bg-white dark:bg-[#17161E]'
                                }`}
                            >
                              <div className="flex items-center justify-between mb-1">
                                <Icon className={`w-4 h-4 ${active ? 'text-brand-interactive dark:text-brand-accent' : 'text-[#7D758C]'}`} />
                                {active && <Check className="w-4 h-4 text-brand-interactive dark:text-brand-accent stroke-[2.6]" />}
                              </div>
                              <span className="block text-[13px] font-bold text-[#191521] dark:text-white leading-snug">
                                {opt.label}
                              </span>
                              <span className="block text-[11px] text-[#7D758C] dark:text-[#9A95A6] mt-0.5">
                                {opt.hint}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Clean Unboxed Experience Selector */}
                    <div className="flex items-center justify-between gap-3 pt-1">
                      <span className="text-xs font-semibold text-[#3C354A] dark:text-[#D1CBD9] shrink-0">
                        Experience
                      </span>
                      <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
                        {EXPERIENCE_OPTIONS.map((opt) => {
                          const active = values.yearsExp === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => onChange({ yearsExp: opt.value })}
                              className={`relative pb-1 text-xs cursor-pointer transition-colors shrink-0 ${active
                                  ? 'font-bold text-brand-interactive dark:text-brand-accent'
                                  : 'font-medium text-[#7D758C] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
                                }`}
                            >
                              {opt.label}
                              {active && (
                                <span className="absolute inset-x-0 bottom-0 h-[2px] bg-brand-interactive dark:bg-brand-accent rounded-full" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* ==================== LOCATION & WHATSAPP (AGENT STEP 5 / CUSTOMER STEP 3) ==================== */}
              {((isAgent && safeStep === 5) || (!isAgent && safeStep === 3)) && (
                <div className="space-y-4">
                  {/* Animated City Dropdown + Clear Launch Explanation */}
                  <div className="space-y-1.5">
                    <label className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5">
                      <span>City</span>
                      <span className="text-rose-500">*</span>
                    </label>
                    <CityDropdown
                      value={activeCity}
                      reduced={prefersReduced}
                      onChange={(city) => {
                        setGpsStatusNote(null);
                        onChange({ location: city });
                      }}
                    />
                    <p className="text-[11.5px] text-[#7D758C] dark:text-[#9A95A6]">
                      Currently live in Lagos and Ibadan. More cities are coming soon.
                    </p>
                  </div>

                  {/* Exact GPS Address Detection + Editable Address Field */}
                  <div className="space-y-2.5">
                    <label
                      htmlFor="eb-onboard-area"
                      className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] block"
                    >
                      Address
                    </label>

                    {/* Prominent 1-tap GPS action button (impossible to miss on mobile & desktop) */}
                    <motion.button
                      type="button"
                      whileTap={prefersReduced ? undefined : { scale: 0.98 }}
                      onClick={() => void handleDetectExactLocation()}
                      disabled={locatingGps}
                      aria-busy={locatingGps}
                      className={`group w-full min-h-[54px] px-2.5 pr-4 py-2 rounded-full border-[1.5px] flex items-center gap-3 transition-all cursor-pointer disabled:opacity-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#121018] ${
                        gpsStatusNote
                          ? 'border-emerald-500/45 bg-emerald-500/[0.08] dark:bg-emerald-500/[0.12] hover:bg-emerald-500/[0.13]'
                          : 'border-brand-interactive/45 dark:border-brand-accent/45 bg-brand-interactive/[0.06] dark:bg-brand-interactive/[0.14] hover:bg-brand-interactive/[0.11] dark:hover:bg-brand-interactive/[0.22]'
                      }`}
                    >
                      <span
                        className={`w-9 h-9 rounded-full aspect-square flex items-center justify-center shrink-0 text-white shadow-sm transition-colors ${
                          gpsStatusNote ? 'bg-emerald-600' : 'bg-brand-interactive'
                        }`}
                      >
                        {locatingGps ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : gpsStatusNote ? (
                          <Check className="w-4 h-4 stroke-[2.5]" />
                        ) : (
                          <LocateFixed className="w-4 h-4" />
                        )}
                      </span>

                      <span className="flex-1 min-w-0 text-left">
                        <span className="block text-sm font-bold text-[#191521] dark:text-white leading-tight truncate">
                          {locatingGps
                            ? 'Finding your address...'
                            : gpsStatusNote
                              ? 'Update Current Location'
                              : 'Use My Current Location'}
                        </span>
                        <span
                          className={`block text-[11.5px] font-medium leading-tight mt-0.5 truncate ${
                            gpsStatusNote
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-[#655D75] dark:text-[#A9A2B8]'
                          }`}
                        >
                          {locatingGps
                            ? 'Allow location access if your phone asks'
                            : gpsStatusNote || 'Tap once to fill your street automatically'}
                        </span>
                      </span>

                      <ArrowRight
                        className={`w-4 h-4 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                          gpsStatusNote
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-brand-interactive dark:text-brand-accent'
                        }`}
                      />
                    </motion.button>

                    {/* Editable Address Input with leading pin and 1-tap clear */}
                    <div className="relative">
                      <MapPin
                        className="w-4 h-4 text-[#8C849B] dark:text-[#8E88A0] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="eb-onboard-area"
                        type="text"
                        autoComplete="street-address"
                        placeholder="Or type your street, estate, or area"
                        value={values.specificArea}
                        onChange={(e) => {
                          setGpsStatusNote(null);
                          onChange({ specificArea: e.target.value });
                        }}
                        className="w-full min-h-[52px] pl-11 pr-10 py-3 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                      />
                      {values.specificArea && (
                        <button
                          type="button"
                          onClick={() => {
                            setGpsStatusNote(null);
                            onChange({ specificArea: '' });
                          }}
                          aria-label="Clear address"
                          className="w-7 h-7 rounded-full absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#8C849B] hover:text-[#191521] dark:hover:text-white hover:bg-black/[0.06] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {/* WhatsApp Phone Number */}
                  <div className="space-y-1.5 pt-1">
                    <label
                      htmlFor="eb-onboard-phone"
                      className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                      <span>WhatsApp phone number</span>
                      <span className="text-rose-500">*</span>
                    </label>
                    <input
                      id="eb-onboard-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={11}
                      placeholder="Enter 11-digit number"
                      value={values.phone}
                      onChange={(e) => {
                        clearFeedback();
                        const digits = e.target.value.replace(/\D/g, '').slice(0, 11);
                        onChange({ phone: digits });
                      }}
                      className="w-full min-h-[52px] px-4 py-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold tabular-nums text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                    />
                    <p className="text-[11.5px] text-[#7D758C] dark:text-[#9A95A6]">
                      11 Nigerian digits starting with 0 — make sure this number is accurate for booking updates.
                    </p>
                  </div>
                </div>
              )}

              {/* ==================== AGE CHECK + AUTO BIO (AGENT STEP 6 / CUSTOMER STEP 4) ==================== */}
              {((isAgent && safeStep === 6) || (!isAgent && safeStep === 4)) && (
                <div className="space-y-5">
                  <DobInput
                    value={values.dateOfBirth}
                    onChange={(dob) => {
                      clearFeedback();
                      onChange({ dateOfBirth: dob });
                    }}
                  />

                  {isAgent ? (
                    <div className="space-y-1.5 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="eb-onboard-bio"
                          className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9]"
                        >
                          Short bio
                        </label>
                        <span className="text-[11.5px] font-medium text-[#7D758C] dark:text-[#9A95A6]">
                          {hasCustomizedBio ? 'Edited' : 'Drafted for you'}
                        </span>
                      </div>
                      <textarea
                        id="eb-onboard-bio"
                        rows={3}
                        maxLength={240}
                        placeholder="Write a short note about what you do"
                        value={values.bio}
                        onChange={(e) => {
                          setHasCustomizedBio(true);
                          onChange({ bio: e.target.value });
                        }}
                        className="w-full p-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-sm font-medium leading-relaxed text-[#191521] dark:text-white transition-all resize-none"
                      />
                      <p className="text-[11.5px] text-[#7D758C] dark:text-[#9A95A6]">
                        Customers see this on your profile. Feel free to edit it in your own words.
                      </p>
                    </div>
                  ) : (
                    <div className="border-l-2 border-brand-interactive/50 pl-3.5 py-0.5 flex items-start gap-2.5 text-xs text-[#5E586B] dark:text-[#B4AFBF] leading-relaxed">
                      <ShieldCheck className="w-4 h-4 text-brand-interactive dark:text-brand-accent shrink-0 mt-0.5" />
                      <span>
                        We only ask for this once to keep doorstep bookings safe for everyone.
                      </span>
                    </div>
                  )}
                </div>
              )}

              {/* ==================== FINAL STEP: CREDENTIALS (EMAIL MODE) + TERMS ==================== */}
              {isFinalStep && (
                <div className="space-y-4">
                  {mode === 'email' ? (
                    <>
                      <div className="space-y-1.5">
                        <label
                          htmlFor="eb-onboard-email"
                          className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                        >
                          <Mail className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                          <span>Email address</span>
                          <span className="text-rose-500">*</span>
                        </label>
                        <input
                          id="eb-onboard-email"
                          type="email"
                          autoComplete="email"
                          placeholder="Enter your email"
                          value={values.email}
                          onChange={(e) => {
                            clearFeedback();
                            onChange({ email: e.target.value });
                          }}
                          className="w-full min-h-[52px] px-4 py-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                        />
                      </div>

                      <div className="space-y-2">
                        <label
                          htmlFor="eb-onboard-password"
                          className="text-xs sm:text-[13px] font-semibold text-[#3C354A] dark:text-[#D1CBD9] flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                          <span>Create password</span>
                          <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input
                            id="eb-onboard-password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="new-password"
                            placeholder="At least 8 characters"
                            value={values.password}
                            onChange={(e) => {
                              clearFeedback();
                              onChange({ password: e.target.value });
                            }}
                            className="w-full min-h-[52px] pl-4 pr-12 py-3.5 rounded-2xl bg-white dark:bg-[#17161E] border border-[#E3DCF0] dark:border-white/[0.1] focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/15 outline-none text-base sm:text-[15px] font-semibold text-[#191521] dark:text-white placeholder:text-[#9A93A8] transition-all"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-xl flex items-center justify-center text-[#7D758C] hover:text-brand-interactive cursor-pointer"
                          >
                            {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                        </div>

                        {/* Slim Animated Password Strength Bar (driven solely by length/variety flags) */}
                        <div className="space-y-1.5 pt-0.5">
                          <div className="h-[3px] w-full rounded-full bg-black/[0.07] dark:bg-white/[0.08] overflow-hidden">
                            <motion.div
                              initial={false}
                              animate={{
                                width:
                                  pwStrength.score === 0
                                    ? '0%'
                                    : pwStrength.score === 1
                                      ? '36%'
                                      : pwStrength.score === 2
                                        ? '72%'
                                        : '100%',
                              }}
                              transition={{ duration: prefersReduced ? 0 : 0.25 }}
                              className={`h-full rounded-full ${pwStrength.barClass}`}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11.5px]">
                            <span
                              className={`inline-flex items-center gap-1 font-medium ${pwLength >= 8
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-[#7D758C] dark:text-[#9A95A6]'
                                }`}
                            >
                              <Check className={`w-3.5 h-3.5 ${pwLength >= 8 ? 'opacity-100' : 'opacity-35'}`} />
                              <span>8+ characters</span>
                            </span>
                            {pwStrength.label && (
                              <span className="font-semibold text-[#5E586B] dark:text-[#B4AFBF]">
                                {pwStrength.label}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </>
                  ) : (
                    /* Google Mode Calm Final Summary */
                    <div className="py-3 border-y border-black/[0.06] dark:border-white/[0.08] space-y-2 text-xs sm:text-[13px]">
                      <div className="flex items-center justify-between">
                        <span className="text-[#7D758C] dark:text-[#9A95A6]">Account type</span>
                        <span className="font-bold text-brand-interactive dark:text-brand-accent">
                          {isAgent ? 'Beauty Agent' : 'Customer'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7D758C] dark:text-[#9A95A6]">Google account</span>
                        <span className="font-semibold text-[#191521] dark:text-white truncate max-w-[210px]">
                          {googleEmail || 'Verified'}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7D758C] dark:text-[#9A95A6]">Address</span>
                        <span className="font-semibold text-[#191521] dark:text-white">
                          {values.specificArea.trim() ? `${values.specificArea.trim()}, ${activeCity}` : activeCity}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-[#7D758C] dark:text-[#9A95A6]">WhatsApp</span>
                        <span className="font-semibold tabular-nums text-[#191521] dark:text-white">
                          {values.phone}
                        </span>
                      </div>
                    </div>
                  )}

                  {/* Terms & Privacy Consent Directly Above Final Submit Button */}
                  <label
                    className={`flex items-start gap-2.5 px-3 py-2.5 rounded-2xl cursor-pointer select-none transition-colors border ${(termsErrorFlash || localTermsFlash) && !values.acceptedTerms
                        ? 'border-amber-500 bg-amber-500/10'
                        : 'border-transparent hover:bg-black/[0.025] dark:hover:bg-white/[0.03]'
                      }`}
                  >
                    <input
                      type="checkbox"
                      checked={values.acceptedTerms}
                      onChange={(e) => {
                        setLocalTermsFlash(false);
                        clearFeedback();
                        onChange({ acceptedTerms: e.target.checked });
                      }}
                      className="mt-0.5 w-4 h-4 rounded border-[#CFC2E2] dark:border-white/25 text-brand-interactive focus:ring-brand-interactive cursor-pointer shrink-0"
                    />
                    <span className="text-xs text-[#5E566B] dark:text-[#A9A2B8] leading-relaxed">
                      I agree to the{' '}
                      <a
                        href="/terms"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-brand-interactive dark:text-brand-accent hover:underline"
                      >
                        Terms of Service
                      </a>{' '}
                      and{' '}
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-brand-interactive dark:text-brand-accent hover:underline"
                      >
                        Privacy Policy
                      </a>
                      {isAgent && (
                        <>
                          {' '}and{' '}
                          <a
                            href="/partner-agreement"
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="font-semibold text-brand-interactive dark:text-brand-accent hover:underline"
                          >
                            Partner Agreement
                          </a>
                        </>
                      )}
                      .
                    </span>
                  </label>
                </div>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Thumb-Friendly Primary Navigation Row (Max 2 Controls, Google-Rounded) */}
        <div className="pt-1 flex items-center gap-3">
          {safeStep > 1 && (
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
              onClick={goBack}
              disabled={loading}
              className="min-h-[52px] px-5 rounded-full border border-[#E3DCF0] dark:border-white/[0.12] bg-white dark:bg-[#17161E] text-sm font-bold text-[#191521] dark:text-white hover:border-brand-interactive/50 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5 shrink-0 disabled:opacity-40"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </motion.button>
          )}

          <motion.button
            type="submit"
            disabled={loading}
            whileTap={prefersReduced ? undefined : { scale: 0.975 }}
            className={`relative overflow-hidden flex-1 min-h-[52px] py-3.5 px-6 rounded-full font-bold text-sm sm:text-[15px] text-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-85 transition-colors shadow-[0_12px_28px_-8px_rgba(108,53,166,0.45)] ${submitSuccess
                ? 'bg-emerald-600'
                : safeStep === 1 && !selectedRole
                  ? 'bg-brand-interactive/60 hover:bg-brand-interactive/75'
                  : 'bg-brand-interactive hover:bg-[#5B2B8E]'
              }`}
          >
            {loading && !submitSuccess && (
              <div
                className="absolute bottom-0 left-0 h-1 bg-white/75 transition-all duration-150 ease-out"
                style={{ width: `${submitProgress}%` }}
              />
            )}

            {submitSuccess ? (
              <span className="relative inline-flex items-center gap-2">
                <MicroParticleBurst active={!prefersReduced} />
                <Check className="w-5 h-5 stroke-[3]" />
                <span>Account Ready</span>
              </span>
            ) : loading ? (
              <span className="inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {mode === 'google' ? 'Finishing Setup...' : 'Creating Account...'} {submitProgress}%
                </span>
              </span>
            ) : safeStep === 1 ? (
              <>
                <span>
                  {selectedRole === 'agent'
                    ? 'Continue as Beauty Agent'
                    : selectedRole === 'customer'
                      ? 'Continue as Customer'
                      : 'Choose an Account Type'}
                </span>
                {selectedRole && <ArrowRight className="w-4 h-4" />}
              </>
            ) : !isFinalStep ? (
              <>
                <span>
                  {isAgent && safeStep === 3 && !values.avatarFile && !values.bannerFile
                    ? 'Skip for Now'
                    : 'Continue'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>
                  {mode === 'google'
                    ? isAgent
                      ? 'Finish Beauty Agent Setup'
                      : 'Finish Customer Setup'
                    : isAgent
                      ? 'Create Beauty Agent Account'
                      : 'Create Customer Account'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </motion.button>
        </div>

        {/* Continue with Google cleanly placed UNDER the name field & Continue button on Step 2 (once role is explicitly confirmed) */}
        {safeStep === 2 && mode === 'email' && onGoogleClick && selectedRole && (
          <div className="space-y-3 pt-1">
            <div className="relative py-1">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-black/[0.07] dark:border-white/[0.08]" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-brand-background dark:bg-[#0D0D0D] px-3 text-xs font-medium text-[#7D758C] dark:text-[#8E889B]">
                  or
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={onGoogleClick}
              disabled={googleLoading || loading}
              className="w-full min-h-[50px] py-3 px-4 rounded-full bg-white dark:bg-[#18171F] border border-[#E4DDF0] dark:border-white/[0.12] hover:border-brand-interactive/50 text-[#191521] dark:text-white font-bold text-xs sm:text-sm flex items-center justify-center gap-2.5 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60 shadow-sm"
            >
              {googleLoading ? (
                <Loader2 className="w-4 h-4 animate-spin text-brand-interactive" />
              ) : (
                <>
                  <GoogleGlyph />
                  <span>
                    {isAgent ? 'Continue as Beauty Agent with Google' : 'Continue as Customer with Google'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default GuidedSignupOnboarding;
