import React, { useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  User as UserIcon,
  Briefcase,
  Phone,
  MapPin,
  Scissors,
  Calendar,
  Store,
  FileText,
  ArrowRight,
  ArrowLeft,
  Check,
  ShieldCheck,
  AlertCircle,
  Loader2,
  Lightbulb,
} from 'lucide-react';
import DobInput from '../DobInput';
import { validateAdultDob } from '../../services/safetyService';
import { useSnackbar } from '../Snackbar';

export const LAUNCH_CITIES = ['Lagos', 'Ibadan'] as const;

const POPULAR_SPECIALTIES = [
  'Bridal Makeup',
  'Knotless Braids',
  'Wig Styling',
  'Soft Glam',
  'Nails & Pedicure',
  'Barbing & Fades',
  'Lash Extensions',
  'Skincare & Facials',
] as const;

const PHONE_REGEX = /^0\d{10}$/;

const SPRING_SOFT = { type: 'spring' as const, stiffness: 360, damping: 32, mass: 0.85 };
const SPRING_TAB = { type: 'spring' as const, stiffness: 460, damping: 34, mass: 0.7 };

const triggerHaptic = (ms = 10): void => {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Optional haptic feedback unavailable
    }
  }
};

export interface GoogleOnboardingValues {
  userType: 'customer' | 'agent';
  fullName: string;
  brandName: string;
  phone: string;
  location: string;
  specificArea: string;
  specialization: string;
  yearsExp: string;
  serviceDelivery: 'doorstep' | 'in_shop';
  bio: string;
  dateOfBirth: string;
  acceptedTerms: boolean;
}

interface GoogleOnboardingFlowProps {
  values: GoogleOnboardingValues;
  onChange: (patch: Partial<GoogleOnboardingValues>) => void;
  onSubmit: () => Promise<void>;
  loading: boolean;
  submitProgress: number;
  submitSuccess: boolean;
  errorMsg: string | null;
  onClearError: () => void;
  termsErrorFlash: boolean;
  previewMode?: boolean;
  onPreviewExit?: () => void;
}

const ProgressRing: React.FC<{ percent: number; reduced: boolean }> = ({ percent, reduced }) => {
  const size = 44;
  const stroke = 3.5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, percent));
  const offset = circumference - (clamped / 100) * circumference;
  const ringColor = clamped >= 100 ? '#10B981' : clamped >= 65 ? '#F59E0B' : '#6C35A6';

  return (
    <div
      className="relative shrink-0 flex items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Setup progress ${Math.round(clamped)} percent`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          className="text-black/[0.08] dark:text-white/[0.1]"
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={false}
          animate={{ strokeDashoffset: offset, stroke: ringColor }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 200, damping: 26 }}
        />
      </svg>
      <span className="absolute text-[11px] font-bold tabular-nums text-[#1A1A1A] dark:text-white">
        {Math.round(clamped)}%
      </span>
    </div>
  );
};

const slideVariants = {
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

const GoogleOnboardingFlow: React.FC<GoogleOnboardingFlowProps> = ({
  values,
  onChange,
  onSubmit,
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
  const { showSnackbar } = useSnackbar();
  const topRef = useRef<HTMLDivElement | null>(null);

  const isAgent = values.userType === 'agent';
  const totalSteps = isAgent ? 4 : 3;

  const [step, setStep] = useState(1);
  const [direction, setDirection] = useState(1);
  const [inlineError, setInlineError] = useState<string | null>(null);

  const safeStep = Math.min(step, totalSteps);
  const isFinalStep = safeStep === totalSteps;
  const isCraftStep = isAgent && safeStep === 3;

  // Endowed progress: starts at 30% on Step 1 so the user already feels momentum.
  const progressPercent = useMemo(() => {
    if (submitSuccess) return 100;
    return 30 + ((safeStep - 1) / (totalSteps - 1)) * 70;
  }, [safeStep, totalSteps, submitSuccess]);

  const firstName = values.fullName.trim().split(' ')[0] || '';

  const stepMeta = useMemo(() => {
    if (safeStep === 1) {
      return {
        title: firstName ? `Welcome, ${firstName}` : 'Welcome to Everything Beauty',
        subtitle: 'Tell us how you plan to use the app so we set things up right.',
      };
    }
    if (safeStep === 2) {
      return {
        title: 'A few quick details',
        subtitle: 'Helps keep bookings smooth and our community safe in Lagos and Ibadan.',
      };
    }
    if (isCraftStep) {
      return {
        title: 'Your craft & style',
        subtitle: 'Let clients know what you do best and how you work.',
      };
    }
    return {
      title: 'Almost in',
      subtitle: 'Review your details and agree to our terms to finish up.',
    };
  }, [safeStep, isCraftStep, firstName]);

  const scrollToTop = (): void => {
    topRef.current?.scrollIntoView({ behavior: prefersReduced ? 'auto' : 'smooth', block: 'start' });
  };

  const reportError = (message: string, key = 'onboarding-validation'): void => {
    setInlineError(message);
    showSnackbar(message, 'error', { key });
  };

  const validateCurrentStep = (): boolean => {
    setInlineError(null);
    onClearError();

    if (safeStep === 1) {
      if (!values.fullName.trim()) {
        reportError('Please enter your full name to continue.', 'onboarding-name');
        return false;
      }
      if (values.fullName.trim().length < 2) {
        reportError('Please enter at least your first and last name.', 'onboarding-name-len');
        return false;
      }
      return true;
    }

    if (safeStep === 2) {
      const cleanedPhone = values.phone.replace(/\s+/g, '');
      if (!PHONE_REGEX.test(cleanedPhone)) {
        reportError('Please enter an 11-digit Nigerian number starting with 0 (for example, 08012345678).', 'onboarding-phone');
        return false;
      }
      const dobCheck = validateAdultDob(values.dateOfBirth);
      if (!dobCheck.valid) {
        reportError(dobCheck.error || 'You must be at least 18 years old to join Everything Beauty.', 'onboarding-dob');
        return false;
      }
      if (!LAUNCH_CITIES.includes(values.location as (typeof LAUNCH_CITIES)[number])) {
        reportError('We are currently live in Lagos and Ibadan only.', 'onboarding-city');
        return false;
      }
      return true;
    }

    if (isCraftStep) {
      if (!values.specialization.trim()) {
        reportError('Pick or type your main beauty specialty so clients can find you.', 'onboarding-spec');
        return false;
      }
      return true;
    }

    if (!values.acceptedTerms) {
      reportError('Please agree to the Terms of Service and Privacy Policy to continue.', 'onboarding-terms');
      return false;
    }

    return true;
  };

  const goNext = (): void => {
    if (!validateCurrentStep()) return;
    triggerHaptic(10);
    setDirection(1);
    setStep((prev) => Math.min(prev + 1, totalSteps));
    scrollToTop();
  };

  const goBack = (): void => {
    if (safeStep <= 1) return;
    triggerHaptic(8);
    setInlineError(null);
    onClearError();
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
    if (!validateCurrentStep()) return;
    if (previewMode) {
      showSnackbar('Preview mode — sign in with Google to save your real profile.', 'info', { key: 'onboarding-preview' });
      return;
    }
    triggerHaptic(14);
    await onSubmit();
  };

  const displayError = inlineError || errorMsg;

  return (
    <div ref={topRef} className="space-y-6">
      {/* Sticky Header: Natural Sentence Case + Endowed 30% Progress Ring */}
      <div className="flex items-start justify-between gap-4 pb-5 border-b border-[#E9ECEF] dark:border-[#262626]">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold text-brand-interactive">
            <span>Step {safeStep} of {totalSteps}</span>
            {previewMode && (
              <span className="text-amber-600 dark:text-amber-400">Preview</span>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-sans font-extrabold tracking-tight text-[#1A1A1A] dark:text-white leading-tight">
            {stepMeta.title}
          </h2>
          <p className="text-sm text-[#6C757D] dark:text-[#A0A0A0] leading-relaxed">
            {stepMeta.subtitle}
          </p>
        </div>

        <ProgressRing percent={progressPercent} reduced={prefersReduced} />
      </div>

      {/* Inline Feedback (Subtle Nudge, Never Harsh Alert) */}
      <AnimatePresence initial={false}>
        {displayError && (
          <motion.div
            key="onboarding-error"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6, x: -4 }}
            animate={prefersReduced ? { opacity: 1 } : { opacity: 1, y: 0, x: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={SPRING_SOFT}
            role="alert"
            className="flex items-start gap-2.5 border-l-2 border-red-500 pl-3.5 py-1 text-sm text-red-600 dark:text-red-400"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{displayError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Directional Spring-Morphed Step Body */}
      <form onSubmit={handleFormSubmit} className="space-y-6" noValidate>
        <div className="overflow-x-clip">
          <AnimatePresence mode="wait" custom={direction} initial={false}>
            <motion.div
              key={`${values.userType}-step-${safeStep}`}
              custom={direction}
              variants={prefersReduced ? undefined : slideVariants}
              initial={prefersReduced ? { opacity: 0 } : 'enter'}
              animate={prefersReduced ? { opacity: 1 } : 'center'}
              exit={prefersReduced ? { opacity: 0 } : 'exit'}
              transition={prefersReduced ? { duration: 0.15 } : SPRING_SOFT}
              className="space-y-5"
            >
              {/* STEP 1: Account Role & Name */}
              {safeStep === 1 && (
                <>
                  <div className="space-y-2.5">
                    <label className="text-sm font-semibold text-[#1A1A1A] dark:text-white block">
                      How are you joining?
                    </label>
                    <div
                      className="relative grid grid-cols-2 p-1.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]"
                      role="radiogroup"
                      aria-label="Account type"
                    >
                      {(
                        [
                          { id: 'customer', label: 'Client', sub: 'Book beauty visits', icon: UserIcon },
                          { id: 'agent', label: 'Specialist', sub: 'Offer your craft', icon: Briefcase },
                        ] as const
                      ).map((option) => {
                        const active = values.userType === option.id;
                        const Icon = option.icon;
                        return (
                          <motion.button
                            key={option.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                            onClick={() => {
                              triggerHaptic(8);
                              onChange({ userType: option.id });
                            }}
                            className={`relative z-10 flex items-center gap-2.5 px-3.5 py-3 rounded-xl text-left transition-colors cursor-pointer min-h-[56px] ${
                              active
                                ? 'text-[#1A1A1A] dark:text-white'
                                : 'text-[#6C757D] dark:text-[#A0A0A0] hover:text-[#1A1A1A] dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.div
                                layoutId="onboarding-role-thumb"
                                transition={SPRING_TAB}
                                className="absolute inset-0 -z-10 rounded-xl bg-white dark:bg-[#222222] shadow-sm"
                              />
                            )}
                            <Icon
                              className={`w-4 h-4 shrink-0 ${
                                active ? 'text-brand-interactive' : 'text-[#6C757D] dark:text-[#8E8E8E]'
                              }`}
                            />
                            <div className="min-w-0">
                              <span className="block text-sm font-bold leading-tight truncate">
                                {option.label}
                              </span>
                              <span className="block text-xs text-[#6C757D] dark:text-[#9A9A9A] truncate">
                                {option.sub}
                              </span>
                            </div>
                          </motion.button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="onboarding-full-name"
                      className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1"
                    >
                      <span>Full name</span>
                      <span className="text-amber-500">*</span>
                    </label>
                    <input
                      id="onboarding-full-name"
                      type="text"
                      autoComplete="name"
                      value={values.fullName}
                      onChange={(e) => {
                        setInlineError(null);
                        onChange({ fullName: e.target.value });
                      }}
                      placeholder="e.g. Amaka Okafor"
                      className="w-full px-4 py-3.5 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] transition-all"
                    />
                  </div>

                  <AnimatePresence initial={false}>
                    {isAgent && (
                      <motion.div
                        key="brand-name-field"
                        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, height: 'auto' }}
                        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
                        transition={SPRING_SOFT}
                        className="overflow-hidden"
                      >
                        <div className="space-y-2 pt-1">
                          <label
                            htmlFor="onboarding-brand-name"
                            className="text-sm font-semibold text-[#1A1A1A] dark:text-white block"
                          >
                            Studio or brand name <span className="text-[#6C757D] dark:text-[#888] font-normal">(optional)</span>
                          </label>
                          <input
                            id="onboarding-brand-name"
                            type="text"
                            value={values.brandName}
                            onChange={(e) => onChange({ brandName: e.target.value })}
                            placeholder="e.g. Studio Amaka"
                            className="w-full px-4 py-3.5 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] transition-all"
                          />
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </>
              )}

              {/* STEP 2: Phone, 18+ DOB & Launch City */}
              {safeStep === 2 && (
                <>
                  <div className="space-y-2">
                    <label
                      htmlFor="onboarding-phone"
                      className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1"
                    >
                      <Phone className="w-4 h-4 text-brand-interactive mr-1" />
                      <span>WhatsApp phone number</span>
                      <span className="text-amber-500">*</span>
                    </label>
                    <input
                      id="onboarding-phone"
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={11}
                      value={values.phone}
                      onChange={(e) => {
                        const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 11);
                        setInlineError(null);
                        onChange({ phone: digitsOnly });
                      }}
                      placeholder="08012345678"
                      className="w-full px-4 py-3.5 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium tabular-nums tracking-wide text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] transition-all"
                    />
                    <p className="text-xs text-[#6C757D] dark:text-[#9A9A9A]">
                      Use 11 digits starting with 0. Double-check it so booking updates reach you on time.
                    </p>
                  </div>

                  <DobInput
                    value={values.dateOfBirth}
                    onChange={(iso) => {
                      setInlineError(null);
                      onChange({ dateOfBirth: iso });
                    }}
                  />

                  <div className="space-y-3 pt-1">
                    <label className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1.5">
                      <MapPin className="w-4 h-4 text-brand-interactive" />
                      <span>Your city</span>
                      <span className="text-amber-500">*</span>
                    </label>
                    <div
                      className="relative grid grid-cols-2 p-1 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]"
                      role="radiogroup"
                      aria-label="City"
                    >
                      {LAUNCH_CITIES.map((city) => {
                        const active = values.location === city;
                        return (
                          <motion.button
                            key={city}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            whileTap={prefersReduced ? undefined : { scale: 0.97 }}
                            onClick={() => {
                              triggerHaptic(8);
                              onChange({ location: city });
                            }}
                            className={`relative z-10 py-2.5 rounded-xl text-sm font-bold transition-colors cursor-pointer min-h-[44px] ${
                              active
                                ? 'text-[#1A1A1A] dark:text-white'
                                : 'text-[#6C757D] dark:text-[#9A9A9A] hover:text-[#1A1A1A] dark:hover:text-white'
                            }`}
                          >
                            {active && (
                              <motion.div
                                layoutId="onboarding-city-thumb"
                                transition={SPRING_TAB}
                                className="absolute inset-0 -z-10 rounded-xl bg-white dark:bg-[#222222] shadow-sm"
                              />
                            )}
                            {city}
                          </motion.button>
                        );
                      })}
                    </div>

                    <div className="space-y-1.5">
                      <label
                        htmlFor="onboarding-area"
                        className="text-xs font-medium text-[#6C757D] dark:text-[#A0A0A0] block"
                      >
                        Neighbourhood or area (optional)
                      </label>
                      <input
                        id="onboarding-area"
                        type="text"
                        value={values.specificArea}
                        onChange={(e) => onChange({ specificArea: e.target.value })}
                        placeholder={values.location === 'Ibadan' ? 'e.g. Bodija, Ring Road' : 'e.g. Lekki Phase 1, Yaba'}
                        className="w-full px-4 py-3 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] transition-all"
                      />
                    </div>
                  </div>
                </>
              )}

              {/* STEP 3 (Specialists only): Craft, Experience & Delivery */}
              {isCraftStep && (
                <>
                  <div className="space-y-2.5">
                    <label
                      htmlFor="onboarding-specialty"
                      className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1.5"
                    >
                      <Scissors className="w-4 h-4 text-brand-interactive" />
                      <span>Main specialty</span>
                      <span className="text-amber-500">*</span>
                    </label>
                    <input
                      id="onboarding-specialty"
                      type="text"
                      value={values.specialization}
                      onChange={(e) => {
                        setInlineError(null);
                        onChange({ specialization: e.target.value });
                      }}
                      placeholder="e.g. Bridal Makeup, Knotless Braids"
                      className="w-full px-4 py-3.5 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] transition-all"
                    />
                    <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                      {POPULAR_SPECIALTIES.map((spec) => {
                        const selected = values.specialization === spec;
                        return (
                          <button
                            key={spec}
                            type="button"
                            onClick={() => {
                              triggerHaptic(6);
                              setInlineError(null);
                              onChange({ specialization: spec });
                            }}
                            className={`text-xs font-semibold pb-0.5 border-b-2 transition-colors cursor-pointer ${
                              selected
                                ? 'text-brand-interactive border-brand-interactive'
                                : 'text-[#6C757D] dark:text-[#9A9A9A] border-transparent hover:text-[#1A1A1A] dark:hover:text-white'
                            }`}
                          >
                            {spec}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label
                        htmlFor="onboarding-exp"
                        className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1.5"
                      >
                        <Calendar className="w-4 h-4 text-brand-interactive" />
                        <span>Experience</span>
                      </label>
                      <select
                        id="onboarding-exp"
                        value={values.yearsExp}
                        onChange={(e) => onChange({ yearsExp: e.target.value })}
                        className="w-full px-4 py-3.5 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive outline-none text-sm font-medium text-[#1A1A1A] dark:text-white"
                      >
                        <option value="1">1 year</option>
                        <option value="2">2 years</option>
                        <option value="3">3 years</option>
                        <option value="5">5+ years</option>
                        <option value="8">8+ years</option>
                        <option value="10">10+ years</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1.5">
                        <Store className="w-4 h-4 text-brand-interactive" />
                        <span>How you serve</span>
                      </label>
                      <div className="relative grid grid-cols-2 p-1 rounded-2xl bg-black/[0.04] dark:bg-white/[0.05]">
                        {(
                          [
                            { id: 'doorstep', label: 'Doorstep' },
                            { id: 'in_shop', label: 'Studio' },
                          ] as const
                        ).map((mode) => {
                          const active = values.serviceDelivery === mode.id;
                          return (
                            <button
                              key={mode.id}
                              type="button"
                              onClick={() => {
                                triggerHaptic(6);
                                onChange({ serviceDelivery: mode.id });
                              }}
                              className={`relative z-10 py-2.5 rounded-xl text-xs font-bold transition-colors cursor-pointer min-h-[40px] ${
                                active
                                  ? 'text-[#1A1A1A] dark:text-white'
                                  : 'text-[#6C757D] dark:text-[#9A9A9A]'
                              }`}
                            >
                              {active && (
                                <motion.div
                                  layoutId="onboarding-delivery-thumb"
                                  transition={SPRING_TAB}
                                  className="absolute inset-0 -z-10 rounded-xl bg-white dark:bg-[#222222] shadow-sm"
                                />
                              )}
                              {mode.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <label
                      htmlFor="onboarding-bio"
                      className="text-sm font-semibold text-[#1A1A1A] dark:text-white flex items-center gap-1.5"
                    >
                      <FileText className="w-4 h-4 text-brand-interactive" />
                      <span>Short intro <span className="text-[#6C757D] dark:text-[#888] font-normal">(optional)</span></span>
                    </label>
                    <textarea
                      id="onboarding-bio"
                      rows={2}
                      value={values.bio}
                      onChange={(e) => onChange({ bio: e.target.value })}
                      placeholder="Share a quick line about your style and hygiene standards..."
                      className="w-full px-4 py-3 rounded-2xl bg-brand-surface/70 dark:bg-[#1A1A1A] border border-transparent focus:border-brand-interactive focus:bg-white dark:focus:bg-[#161616] outline-none text-sm font-medium text-[#1A1A1A] dark:text-white placeholder:text-[#8A8A8A] resize-none transition-all"
                    />
                  </div>

                  <div className="flex items-start gap-2.5 border-l-2 border-amber-400 pl-3.5 py-0.5 text-xs text-[#5E566B] dark:text-[#B5B0C2] leading-relaxed">
                    <Lightbulb className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <span>
                      You can explore your dashboard right away. Before your profile goes live, you will complete a quick ID and guarantor check inside your dashboard.
                    </span>
                  </div>
                </>
              )}

              {/* FINAL STEP: Calm Summary, Optional Safety Note & Terms Consent */}
              {isFinalStep && (
                <>
                  <div className="divide-y divide-[#E9ECEF] dark:divide-[#262626] text-sm">
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-[#6C757D] dark:text-[#9A9A9A]">Account</span>
                      <span className="font-semibold text-[#1A1A1A] dark:text-white">
                        {isAgent ? 'Beauty Specialist' : 'Client'}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-[#6C757D] dark:text-[#9A9A9A]">Name</span>
                      <span className="font-semibold text-[#1A1A1A] dark:text-white truncate">
                        {values.brandName.trim()
                          ? `${values.fullName.trim()} (${values.brandName.trim()})`
                          : values.fullName.trim() || 'Not set'}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-[#6C757D] dark:text-[#9A9A9A]">Phone</span>
                      <span className="font-semibold tabular-nums text-[#1A1A1A] dark:text-white">
                        {values.phone || 'Not set'}
                      </span>
                    </div>
                    <div className="py-3 flex items-center justify-between gap-4">
                      <span className="text-[#6C757D] dark:text-[#9A9A9A]">City</span>
                      <span className="font-semibold text-[#1A1A1A] dark:text-white truncate">
                        {values.specificArea.trim()
                          ? `${values.specificArea.trim()}, ${values.location}`
                          : values.location}
                      </span>
                    </div>
                    {isAgent && (
                      <div className="py-3 flex items-center justify-between gap-4">
                        <span className="text-[#6C757D] dark:text-[#9A9A9A]">Specialty</span>
                        <span className="font-semibold text-[#1A1A1A] dark:text-white truncate">
                          {values.specialization}
                        </span>
                      </div>
                    )}
                  </div>

                  {/* Calm Optional Safety Note (Emergency Contact NOT required now) */}
                  <div className="flex items-start gap-2.5 border-l-2 border-brand-interactive/60 pl-3.5 py-0.5 text-xs text-[#5E566B] dark:text-[#B5B0C2] leading-relaxed">
                    <ShieldCheck className="w-4 h-4 text-brand-interactive shrink-0 mt-0.5" />
                    <span>
                      You can add a trusted emergency contact later from your dashboard whenever you are ready — it is not required right now.
                    </span>
                  </div>

                  {/* Terms Consent */}
                  <label
                    className={`flex items-start gap-3 py-2.5 px-2 -mx-2 rounded-xl cursor-pointer select-none transition-colors ${
                      termsErrorFlash && !values.acceptedTerms
                        ? 'bg-amber-500/10 ring-1 ring-amber-500/60'
                        : 'hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={values.acceptedTerms}
                      onChange={(e) => {
                        setInlineError(null);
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
                        className="font-semibold text-brand-interactive hover:underline"
                      >
                        Terms of Service
                      </a>{' '}
                      and{' '}
                      <a
                        href="/privacy"
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="font-semibold text-brand-interactive hover:underline"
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
                            className="font-semibold text-brand-interactive hover:underline"
                          >
                            Partner Agreement
                          </a>
                        </>
                      )}
                      .
                    </span>
                  </label>
                </>
              )}
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Navigation Row — Strictly Max 2 Buttons */}
        <div className="flex items-center gap-3 pt-2">
          {safeStep > 1 && (
            <motion.button
              type="button"
              whileTap={prefersReduced ? undefined : { scale: 0.96 }}
              onClick={goBack}
              disabled={loading}
              className="px-5 py-3.5 rounded-2xl border border-[#E9ECEF] dark:border-[#2D2D2D] text-sm font-semibold text-[#1A1A1A] dark:text-white hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors cursor-pointer flex items-center gap-1.5 min-h-[48px] shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Go Back</span>
            </motion.button>
          )}

          <motion.button
            type="submit"
            whileTap={prefersReduced ? undefined : { scale: 0.97 }}
            disabled={loading}
            className={`relative overflow-hidden flex-1 py-3.5 px-6 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 cursor-pointer disabled:opacity-90 transition-colors min-h-[48px] ${
              submitSuccess
                ? 'bg-emerald-600 text-white shadow-lg shadow-emerald-600/25'
                : 'bg-brand-interactive text-white shadow-lg shadow-brand-interactive/25 hover:bg-brand-interactive/90'
            }`}
          >
            {loading && !submitSuccess && (
              <motion.div
                className="absolute bottom-0 left-0 h-1 bg-white/75"
                initial={{ width: 0 }}
                animate={{ width: `${submitProgress}%` }}
                transition={{ duration: 0.2 }}
              />
            )}

            {submitSuccess ? (
              <motion.span
                initial={prefersReduced ? { opacity: 0 } : { scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: 'spring', stiffness: 460, damping: 22 }}
                className="flex items-center gap-2"
              >
                <Check className="w-5 h-5 stroke-[3]" />
                <span>You Are All Set</span>
              </motion.span>
            ) : loading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Setting Up Your Account... {submitProgress}%</span>
              </span>
            ) : isFinalStep ? (
              <>
                <span>Complete Setup</span>
                <ArrowRight className="w-4 h-4" />
              </>
            ) : (
              <>
                <span>Continue</span>
                <ArrowRight className="w-4 h-4" />
              </>
            )}
          </motion.button>
        </div>

        {previewMode && onPreviewExit && (
          <div className="text-center pt-1">
            <button
              type="button"
              onClick={onPreviewExit}
              className="text-xs font-medium text-[#6C757D] dark:text-[#9A9A9A] hover:text-brand-interactive transition-colors cursor-pointer"
            >
              Back to Sign In
            </button>
          </div>
        )}
      </form>
    </div>
  );
};

export default GoogleOnboardingFlow;
