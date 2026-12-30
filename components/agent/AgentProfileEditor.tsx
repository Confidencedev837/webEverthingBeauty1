import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, LayoutGroup } from 'framer-motion';
import {
  Pencil,
  Camera,
  ShieldCheck,
  Star,
  Users,
  Calendar,
  Grid,
  Award,
  Phone,
  MapPin,
  Check,
  X,
  Trash2,
  Plus,
  Play,
  Upload,
  Save,
  Briefcase,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  Circle,
} from 'lucide-react';
import { Agent, Service, VerificationStatus } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useSnackbar } from '../Snackbar';
import ConfirmActionModal from '../ConfirmActionModal';
import AuthenticWorkNotice from './AuthenticWorkNotice';
import { updateAgentProfile, isVideoUrl, uploadMedia, deleteMediaFromStorage } from '../../services/supabaseService';
import { prepareMediaForUpload, formatCompressionSummary } from '../../services/mediaCompressor';
import { isValidNigerianPhone11 } from '../../services/safetyService';

export function getInitialsSvg(name: string) {
  const initials = name ? name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'A';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

interface AgentProfileEditorProps {
  services: Service[];
  onOpenCreateService: () => void;
  onOpenVerification?: () => void;
  isVerificationSubmitted?: boolean;
  highlightCompletion?: boolean;
  onProfileUpdated?: () => void;
}

const POPULAR_AGENT_SPECIALTIES = [
  'Barbering & Grooming',
  'Hair Styling & Braids',
  'Wig Installation & Styling',
  'Makeup Artistry',
  'Nail Care & Art',
  'Lashes & Brows',
  'Skincare & Facials',
  'Spa & Massage',
  'Waxing & Threading',
  "Men's Grooming",
  'Bridal Glam',
];

function normalizeAgentServiceType(raw?: string | null): 'mobile' | 'studio' | 'hybrid' {
  const val = (raw || '').toLowerCase();
  if (val === 'studio' || val === 'salon') return 'studio';
  if (val === 'mobile' || val === 'home') return 'mobile';
  return 'hybrid';
}

function sanitizeNgPhone11(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length >= 13) {
    digits = `0${digits.slice(3)}`;
  }
  return digits.slice(0, 11);
}

const AgentProfileEditor: React.FC<AgentProfileEditorProps> = ({
  services,
  onOpenCreateService,
  onOpenVerification,
  isVerificationSubmitted = false,
  highlightCompletion = false,
  onProfileUpdated
}) => {
  const { user, currentUser, profile, refreshProfile } = useAuth();
  const { showSnackbar } = useSnackbar();

  const normalizeAddress = (rawAddress?: string | null) => {
    const raw = (rawAddress || '').trim();
    if (!raw || raw.toLowerCase() === 'nigeria') {
      return 'Lagos';
    }
    return raw;
  };

  // Profile Form States (no fabricated defaults)
  const [fullName, setFullName] = useState(profile?.full_name || currentUser?.name || '');
  const [specialization, setSpecialization] = useState(profile?.specialization || '');
  const [location, setLocation] = useState(() => normalizeAddress(profile?.location));
  const [yearsExp, setYearsExp] = useState(
    profile?.years_exp !== undefined && profile?.years_exp !== null ? String(profile.years_exp) : ''
  );
  const [serviceType, setServiceType] = useState<'mobile' | 'studio' | 'hybrid'>(() =>
    normalizeAgentServiceType(profile?.service_type)
  );
  const [bio, setBio] = useState(profile?.bio || '');
  const [phone, setPhone] = useState(profile?.phone ? sanitizeNgPhone11(profile.phone) : '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || currentUser?.avatar || '');
  const [bannerUrl, setBannerUrl] = useState(profile?.banner_url || '');
  const [gallery, setGallery] = useState<Array<{ type: 'image' | 'video'; url: string; thumbnail?: string }>>(
    Array.isArray(profile?.gallery) ? profile.gallery : []
  );
  const [galleryIndexPendingDelete, setGalleryIndexPendingDelete] = useState<number | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  // Keep form synced when profile refreshes from Supabase
  useEffect(() => {
    if (!profile) return;
    setFullName(profile.full_name || currentUser?.name || '');
    setSpecialization(profile.specialization || '');
    setLocation(normalizeAddress(profile.location));
    setYearsExp(
      profile.years_exp !== undefined && profile.years_exp !== null ? String(profile.years_exp) : ''
    );
    setServiceType(normalizeAgentServiceType(profile.service_type));
    setBio(profile.bio || '');
    setPhone(profile.phone ? sanitizeNgPhone11(profile.phone) : '');
    setAvatarUrl(profile.avatar_url || currentUser?.avatar || '');
    setBannerUrl(profile.banner_url || '');
    setGallery(Array.isArray(profile.gallery) ? profile.gallery : []);
  }, [profile, currentUser?.name, currentUser?.avatar]);

  const verificationStatus = currentUser?.verificationStatus;
  const isVerified =
    verificationStatus === VerificationStatus.VERIFIED || profile?.verification_status === 'verified';
  const isRejected =
    verificationStatus === VerificationStatus.REJECTED || profile?.verification_status === 'rejected';

  // Modal / Inline Edit Dialog State
  const [activeEditModal, setActiveEditModal] = useState<
    'avatar' | 'banner' | 'basicInfo' | 'bio' | 'galleryAdd' | null
  >(null);
  const [uploadingTarget, setUploadingTarget] = useState<'avatar' | 'banner' | 'gallery' | null>(null);
  const [uploadStatusText, setUploadStatusText] = useState<string>('');
  const [isSaving, setIsSaving] = useState(false);

  // Upload helper: validate magic bytes, compress images & videos fast, upload, and delete replaced files
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'banner' | 'gallery') => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user?.id) return;

    setUploadingTarget(target);
    setUploadStatusText('Optimizing...');
    try {
      const imagePreset = target === 'avatar' ? 'avatar' : target === 'banner' ? 'banner' : 'service';
      const prepared = await prepareMediaForUpload(file, {
        imagePreset,
        videoOptions: {
          onProgress: (_pct, stage) => {
            setUploadStatusText(stage || 'Optimizing video...');
          },
        },
      });
      const isVideo = prepared.file.type.startsWith('video/');
      const folder = target === 'avatar' ? 'avatars' : target === 'banner' ? 'banners' : 'gallery';

      setUploadStatusText('Uploading...');
      const res = await uploadMedia(user.id, prepared.file, folder);
      if (!res.url) {
        showSnackbar(res.error || 'Could not upload that file right now. Please try again.', 'error');
        return;
      }

      let nextAvatar = avatarUrl;
      let nextBanner = bannerUrl;
      let nextGallery = gallery;

      if (target === 'avatar') {
        const previous = avatarUrl;
        nextAvatar = res.url;
        setAvatarUrl(res.url);
        setActiveEditModal(null);
        if (previous && previous !== res.url) {
          void deleteMediaFromStorage([previous]);
        }
      } else if (target === 'banner') {
        const previous = bannerUrl;
        nextBanner = res.url;
        setBannerUrl(res.url);
        setBannerFailed(false);
        setActiveEditModal(null);
        if (previous && previous !== res.url) {
          void deleteMediaFromStorage([previous]);
        }
      } else if (target === 'gallery') {
        nextGallery = [...gallery, { type: isVideo ? 'video' : 'image', url: res.url! }];
        setGallery(nextGallery);
        setActiveEditModal(null);
      }

      const saved = await persistProfileUpdate({
        avatarUrl: nextAvatar,
        bannerUrl: nextBanner,
        gallery: nextGallery,
      });
      if (saved) {
        const note =
          prepared.savedPercent >= 15
            ? ` (${formatCompressionSummary(prepared.originalBytes, prepared.compressedBytes)})`
            : '';
        showSnackbar(`Uploaded and saved to your profile${note}.`, 'success');
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Could not optimize or upload that file.';
      showSnackbar(msg, 'error');
    } finally {
      setUploadingTarget(null);
      setUploadStatusText('');
    }
  };

  // Save all profile changes to Supabase (shared by main Save button + modal saves so mobile edits never get lost)
  const persistProfileUpdate = async (overrides?: {
    avatarUrl?: string;
    bannerUrl?: string;
    gallery?: Array<{ type: 'image' | 'video'; url: string; thumbnail?: string }>;
  }): Promise<boolean> => {
    if (!user?.id) return false;
    const trimmedName = fullName.trim();
    if (trimmedName.length < 2) {
      showSnackbar('Please enter your full name before saving.', 'error');
      return false;
    }

    const cleanedPhone = sanitizeNgPhone11(phone);
    if (cleanedPhone.length > 0 && !isValidNigerianPhone11(cleanedPhone)) {
      showSnackbar('Enter a valid 11-digit Nigerian phone number starting with 0 (e.g. 08012345678).', 'error');
      return false;
    }

    setIsSaving(true);

    try {
      const parsedYears = yearsExp.trim() === '' ? 0 : Math.max(0, Math.min(60, parseInt(yearsExp, 10) || 0));
      const res = await updateAgentProfile(user.id, {
        fullName: trimmedName,
        avatarUrl: overrides?.avatarUrl ?? avatarUrl,
        bannerUrl: overrides?.bannerUrl ?? bannerUrl,
        specialization: specialization.trim(),
        location: location.trim() || 'Lagos',
        yearsExp: parsedYears,
        serviceType,
        bio: bio.trim(),
        phone: cleanedPhone,
        gallery: overrides?.gallery ?? gallery
      });

      if (res.success) {
        if (refreshProfile) await refreshProfile();
        if (onProfileUpdated) onProfileUpdated();
        return true;
      } else {
        showSnackbar(res.error || 'Could not update your profile right now.', 'error');
        return false;
      }
    } catch {
      showSnackbar('Something went wrong while saving your profile. Please try again.', 'error');
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveProfile = async () => {
    const ok = await persistProfileUpdate();
    if (ok) {
      showSnackbar('Profile updated successfully.', 'success');
    }
  };

  const completionSteps = [
    {
      id: 'specialty',
      label: 'Primary beauty category & experience',
      done: specialization.trim().length >= 2 && Number(yearsExp) > 0,
      actionLabel: specialization.trim() ? 'Add Experience' : 'Choose Category',
      onClick: () => setActiveEditModal('basicInfo'),
    },
    {
      id: 'bio',
      label: 'Short bio describing your work',
      done: bio.trim().length >= 12,
      actionLabel: 'Write Bio',
      onClick: () => setActiveEditModal('bio'),
    },
    {
      id: 'banner',
      label: 'Studio cover photo',
      done: Boolean(bannerUrl && bannerUrl.trim() && !bannerFailed),
      actionLabel: 'Add Cover',
      onClick: () => {
        setBannerFailed(false);
        setActiveEditModal('banner');
      },
    },
    {
      id: 'service',
      label: 'At least one listed service with pricing',
      done: services.length > 0,
      actionLabel: 'Add Service',
      onClick: onOpenCreateService,
    },
    ...(onOpenVerification
      ? [
          {
            id: 'kyc',
            label: 'Identity verification (needed to go live)',
            done: isVerified || isVerificationSubmitted,
            actionLabel: 'Verify ID',
            onClick: onOpenVerification,
          },
        ]
      : []),
  ];
  const completedStepCount = completionSteps.filter((step) => step.done).length;
  const hasIncompleteSteps = completedStepCount < completionSteps.length;
  const completionPct = Math.round((completedStepCount / Math.max(1, completionSteps.length)) * 100);

  const handleRemoveGalleryItem = (indexToRemove: number) => {
    const removed = gallery[indexToRemove];
    setGallery(prev => prev.filter((_, idx) => idx !== indexToRemove));
    if (removed?.url) {
      void deleteMediaFromStorage([removed.url]);
    }
  };

  return (
    <div className="relative space-y-6">
      {(hasIncompleteSteps || highlightCompletion) && hasIncompleteSteps && (
        <section className="pl-4 border-l-2 border-brand-interactive pb-5 border-b border-[#EFEAF6] dark:border-white/[0.08]">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white tracking-tight">
                Finish your Beauty Agent profile
              </h2>
              <p className="text-xs sm:text-[13px] text-[#5E586B] dark:text-[#A09BAE] mt-0.5 leading-relaxed max-w-2xl">
                Customers check your category, experience, bio, and service list before booking. Tap any remaining item below to complete it in under two minutes.
              </p>
            </div>
            <span className="text-xs font-bold tabular-nums text-brand-interactive shrink-0">
              {completedStepCount} of {completionSteps.length} complete
            </span>
          </div>

          <div className="mt-3 h-1.5 w-full rounded-full bg-brand-surface dark:bg-white/[0.08] overflow-hidden">
            <motion.div
              initial={false}
              animate={{ width: `${Math.max(12, completionPct)}%` }}
              transition={{ type: 'spring', stiffness: 320, damping: 30 }}
              className="h-full rounded-full bg-brand-interactive"
            />
          </div>

          <div className="mt-3.5 divide-y divide-[#EFEAF6] dark:divide-white/[0.06]">
            {completionSteps.map((step) => (
              <div
                key={step.id}
                className="py-2.5 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {step.done ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#A9A2B8] dark:text-[#5E586B] shrink-0" />
                  )}
                  <span
                    className={`text-xs sm:text-[13px] leading-snug ${
                      step.done
                        ? 'text-[#7A7288] dark:text-[#8E89A0] line-through'
                        : 'font-semibold text-[#191521] dark:text-white'
                    }`}
                  >
                    {step.label}
                  </span>
                </div>
                {!step.done && (
                  <button
                    type="button"
                    onClick={step.onClick}
                    className="shrink-0 min-h-[36px] px-3.5 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs font-bold inline-flex items-center gap-1 transition-colors cursor-pointer active:scale-95"
                  >
                    <span>{step.actionLabel}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Top Cover Banner */}
      <div className="relative h-48 sm:h-64 md:h-80 overflow-hidden rounded-3xl bg-gradient-to-r from-[#32104D] via-[#6C35A6] to-[#A78BCE] group">
        {bannerUrl && bannerUrl.trim() !== '' && !bannerFailed ? (
          <img
            src={bannerUrl}
            onError={() => setBannerFailed(true)}
            className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            alt="Cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-white/60">
            <span className="font-semibold text-sm">Add a cover photo</span>
          </div>
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-black/20 to-transparent" />

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
          onClick={() => {
            setBannerFailed(false);
            setActiveEditModal('banner');
          }}
          className="absolute top-4 right-4 min-h-[40px] px-4 py-2 bg-black/65 hover:bg-brand-interactive text-white rounded-full text-xs font-bold backdrop-blur-md flex items-center gap-1.5 border border-white/20 transition-colors cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5" />
          <span>Edit Cover</span>
        </motion.button>
      </div>

      {/* Main Profile Content — clean card-free editorial layout */}
      <LayoutGroup id="agent-profile-editor">
        <div className="relative -mt-14 sm:-mt-16 z-10 px-1 sm:px-2">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-12">
            {/* LEFT COLUMN: Identity, Delivery Mode, Save */}
            <div className="lg:col-span-1 space-y-6">
              <div className="flex flex-col items-start">
                {/* Strictly Circular Avatar (rounded-full aspect-square) */}
                <div className="relative mb-4">
                  <img
                    src={avatarUrl && avatarUrl.trim() !== '' ? avatarUrl : getInitialsSvg(fullName)}
                    onError={(e) => {
                      e.currentTarget.src = getInitialsSvg(fullName);
                    }}
                    className="w-28 h-28 sm:w-32 sm:h-32 rounded-full aspect-square object-cover ring-4 ring-brand-background dark:ring-[#0D0D0D] shadow-lg bg-brand-surface dark:bg-white/10"
                    alt={fullName || 'Your photo'}
                  />

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.9 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => {
                      setActiveEditModal('avatar');
                    }}
                    title="Change profile photo"
                    aria-label="Change profile photo"
                    className="absolute bottom-0 right-0 w-9 h-9 bg-brand-interactive text-white rounded-full flex items-center justify-center ring-2 ring-brand-background dark:ring-[#0D0D0D] shadow-md cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </motion.button>
                </div>

                {/* Name & Specialty */}
                <div className="flex items-center gap-2">
                  <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                    {fullName || 'Your Name'}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveEditModal('basicInfo')}
                    className="p-1.5 rounded-full hover:bg-brand-interactive/10 text-[#6E657A] hover:text-brand-interactive transition-colors cursor-pointer"
                    aria-label="Edit name and details"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-sm font-semibold text-brand-interactive mt-0.5">
                  {specialization || 'Add your specialty'}
                </p>

                <div
                  className={`mt-2 inline-flex items-center gap-1.5 text-xs font-semibold ${
                    isVerified
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isRejected
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {isVerified ? (
                    <ShieldCheck className="w-4 h-4" />
                  ) : (
                    <AlertCircle className="w-4 h-4" />
                  )}
                  <span>
                    {isVerified
                      ? 'Verified Beauty Agent'
                      : isRejected
                        ? 'Verification Declined'
                        : 'Pending Verification'}
                  </span>
                </div>

                {/* Open Hairline Summary Stats */}
                <div className="w-full grid grid-cols-3 gap-3 py-4 my-5 border-y border-[#EFEAF6] dark:border-white/[0.08]">
                  <div>
                    <div className="text-lg font-bold tabular-nums text-[#191521] dark:text-white">
                      {yearsExp !== '' ? `${yearsExp} yrs` : 'Add'}
                    </div>
                    <div className="text-[11px] text-[#6E657A] dark:text-[#9892A8]">Experience</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold tabular-nums text-[#191521] dark:text-white">
                      {services.length}
                    </div>
                    <div className="text-[11px] text-[#6E657A] dark:text-[#9892A8]">Services</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveEditModal('basicInfo')}
                    className="text-left group cursor-pointer"
                  >
                    <div className="text-sm font-bold text-[#191521] dark:text-white truncate flex items-center gap-1 group-hover:text-brand-interactive transition-colors">
                      <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                      <span className="truncate">{location}</span>
                    </div>
                    <div className="text-[11px] text-[#6E657A] dark:text-[#9892A8]">Area</div>
                  </button>
                </div>

                {/* Where You Work — iOS morphing segmented control */}
                <div className="w-full mb-6">
                  <p className="text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-2">
                    Where You Work
                  </p>
                  <div className="grid grid-cols-3 gap-1 p-1 bg-brand-surface dark:bg-white/[0.06] rounded-full">
                    {(
                      [
                        { id: 'mobile', label: 'Doorstep' },
                        { id: 'studio', label: 'Studio' },
                        { id: 'hybrid', label: 'Both' },
                      ] as const
                    ).map(opt => {
                      const active = serviceType === opt.id;
                      return (
                        <motion.button
                          key={opt.id}
                          type="button"
                          whileTap={{ scale: 0.94 }}
                          transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                          onClick={() => setServiceType(opt.id)}
                          className={`relative min-h-[38px] rounded-full text-xs font-bold transition-colors cursor-pointer ${active
                              ? 'text-white'
                              : 'text-[#5E586B] dark:text-[#A09BAE] hover:text-[#191521] dark:hover:text-white'
                            }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="agent-delivery-mode-pill"
                              transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.75 }}
                              className="absolute inset-0 rounded-full bg-brand-interactive shadow-sm"
                            />
                          )}
                          <span className="relative z-10">{opt.label}</span>
                        </motion.button>
                      );
                    })}
                  </div>
                </div>

                {/* Save Button */}
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.94 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                  onClick={handleSaveProfile}
                  disabled={isSaving}
                  className="w-full min-h-[46px] bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full font-bold text-sm disabled:opacity-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  {isSaving ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Save Changes</span>
                    </>
                  )}
                </motion.button>
              </div>
            </div>

            {/* RIGHT COLUMN: About You, Services, Photos & Videos */}
            <div className="lg:col-span-2 divide-y divide-[#EFEAF6] dark:divide-white/[0.08] pb-12">
              {/* Bio Section */}
              <section className="pb-8 pt-2">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-lg sm:text-xl font-bold text-[#191521] dark:text-white">
                    About You
                  </h3>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => setActiveEditModal('bio')}
                    className="min-h-[38px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] text-xs font-bold text-brand-primary dark:text-white hover:bg-brand-interactive/15 transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5 text-brand-interactive" />
                    <span>Edit Bio</span>
                  </motion.button>
                </div>

                <p className="text-sm sm:text-base leading-relaxed text-[#4B4457] dark:text-[#CFC9DB]">
                  {bio || 'Tell customers a bit about your craft and experience.'}
                </p>
              </section>

              {/* Services Section */}
              <section className="py-8">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold text-[#191521] dark:text-white">
                      Your Services ({services.length})
                    </h3>
                    <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                      What customers can browse and book from you
                    </p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={onOpenCreateService}
                    className="min-h-[40px] px-4 rounded-full bg-brand-interactive hover:bg-brand-interactive/90 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Add Service</span>
                  </motion.button>
                </div>

                {services.length > 0 ? (
                  <div className="divide-y divide-[#EFEAF6] dark:divide-white/[0.08]">
                    {services.map(service => (
                      <div key={service.id} className="py-3.5 flex items-center gap-3.5">
                        {service.image ? (
                          <img
                            src={service.image}
                            alt={service.name}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                            className="w-16 h-14 rounded-2xl object-cover shrink-0 bg-brand-surface dark:bg-white/10"
                          />
                        ) : (
                          <div className="w-16 h-14 rounded-2xl bg-brand-surface dark:bg-white/10 text-brand-interactive flex items-center justify-center font-bold text-xs shrink-0">
                            {service.category.slice(0, 2)}
                          </div>
                        )}
                        <div className="flex-1 min-w-0">
                          <h4 className="font-bold text-sm text-[#191521] dark:text-white truncate">
                            {service.name}
                          </h4>
                          <p className="text-xs text-[#6E657A] dark:text-[#9892A8]">
                            {service.category}
                          </p>
                        </div>
                        <div className="text-sm font-bold tabular-nums text-[#191521] dark:text-white shrink-0">
                          ₦{service.price.toLocaleString()}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-6">
                    <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mb-3">
                      No services added yet.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenCreateService}
                      className="min-h-[42px] px-5 bg-brand-interactive text-white rounded-full text-xs font-bold cursor-pointer"
                    >
                      Add Your First Service
                    </button>
                  </div>
                )}
              </section>

              {/* Portfolio Photos & Videos */}
              <section className="pt-8">
                <div className="flex items-center justify-between gap-3 mb-5">
                  <div>
                    <h3 className="text-lg sm:text-xl font-bold text-[#191521] dark:text-white">
                      Photos &amp; Videos ({gallery.length})
                    </h3>
                    <p className="text-xs text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                      Real photos and clips of your work
                    </p>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                    onClick={() => {
                      setActiveEditModal('galleryAdd');
                    }}
                    className="min-h-[40px] px-4 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4 text-brand-interactive" />
                    <span>Add Media</span>
                  </motion.button>
                </div>

                <AuthenticWorkNotice className="mb-4" />

                {gallery.length > 0 ? (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {gallery.map((item, idx) => (
                      <div
                        key={idx}
                        className="relative aspect-[3/4] rounded-2xl overflow-hidden bg-black group"
                      >
                        {item.type === 'video' || isVideoUrl(item.url) ? (
                          <div className="relative w-full h-full">
                            <video
                              src={item.url}
                              className="w-full h-full object-cover"
                              muted
                              playsInline
                            />
                            <div className="absolute inset-0 flex items-center justify-center bg-black/30 pointer-events-none">
                              <Play className="w-7 h-7 text-white/80" />
                            </div>
                          </div>
                        ) : (
                          <img
                            src={item.url}
                            alt=""
                            onError={(e) => {
                              e.currentTarget.style.opacity = '0.25';
                            }}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        )}

                        <button
                          type="button"
                          onClick={() => setGalleryIndexPendingDelete(idx)}
                          className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-all active:scale-90 cursor-pointer"
                          aria-label="Remove media item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="py-8 text-center">
                    <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mb-3">
                      No photos or videos added yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => setActiveEditModal('galleryAdd')}
                      className="min-h-[42px] px-5 bg-brand-interactive text-white rounded-full text-xs font-bold cursor-pointer"
                    >
                      Add Photos or Videos
                    </button>
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      </LayoutGroup>

      {/* --- EDIT MODALS --- */}

      {/* 1. Avatar Edit Modal */}
      <AnimatePresence>
        {activeEditModal === 'avatar' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-[#1A1A1A] rounded-3xl p-6 shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Change Profile Photo</h3>
                <button onClick={() => setActiveEditModal(null)}><X className="w-5 h-5 text-[#6C757D]" /></button>
              </div>

              <div className="space-y-4">
                <label className="block p-5 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive block">
                    {uploadingTarget === 'avatar' ? 'Uploading photo...' : 'Upload Photo from Your Device'}
                  </span>
                  <span className="text-[11px] text-[#6E657A] dark:text-[#9892A8] mt-1 block">
                    Clear, real headshot — JPG, PNG, or WebP
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingTarget === 'avatar'}
                    onChange={e => void handleFileUpload(e, 'avatar')}
                    className="hidden"
                  />
                </label>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveEditModal(null)}
                    className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 2. Banner Edit Modal */}
      <AnimatePresence>
        {activeEditModal === 'banner' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-[#1A1A1A] rounded-3xl p-6 shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Change Cover Banner</h3>
                <button onClick={() => setActiveEditModal(null)}><X className="w-5 h-5 text-[#6C757D]" /></button>
              </div>

              <div className="space-y-4">
                <AuthenticWorkNotice compact />

                <label className="block p-5 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive block">
                    {uploadingTarget === 'banner' ? 'Uploading cover photo...' : 'Upload Banner from Your Device'}
                  </span>
                  <span className="text-[11px] text-[#6E657A] dark:text-[#9892A8] mt-1 block">
                    Wide photo of your work or setup — JPG, PNG, or WebP
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingTarget === 'banner'}
                    onChange={e => void handleFileUpload(e, 'banner')}
                    className="hidden"
                  />
                </label>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveEditModal(null)}
                    className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 3. Basic Info Edit Modal */}
      <AnimatePresence>
        {activeEditModal === 'basicInfo' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg max-h-[90%] flex flex-col bg-white dark:bg-[#1A1A1A] rounded-3xl shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D] overflow-hidden"
            >
              <div className="flex justify-between items-center px-6 pt-5 pb-3 border-b border-[#EFEAF6] dark:border-white/[0.08]">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Edit Profile Details</h3>
                <button
                  type="button"
                  onClick={() => setActiveEditModal(null)}
                  className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Close details dialog"
                >
                  <X className="w-5 h-5 text-[#6C757D]" />
                </button>
              </div>

              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-4 space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1.5">Business or Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    placeholder="Your business or full name"
                    className="w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1.5">Primary Beauty Category</label>
                  <select
                    value={POPULAR_AGENT_SPECIALTIES.includes(specialization) ? specialization : ''}
                    onChange={e => {
                      if (e.target.value) setSpecialization(e.target.value);
                    }}
                    className="w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white cursor-pointer"
                  >
                    <option value="">Select your main category</option>
                    {POPULAR_AGENT_SPECIALTIES.map((cat) => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={specialization}
                    onChange={e => setSpecialization(e.target.value)}
                    placeholder="Or type your exact craft (e.g. Precision Haircuts & Beard Grooming)"
                    className="mt-2 w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1.5">Address / Area (Lagos or Ibadan)</label>
                    <input
                      type="text"
                      value={location}
                      onChange={e => setLocation(e.target.value)}
                      placeholder="Street, estate, or area in Lagos or Ibadan"
                      className="w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1.5">Years Experience</label>
                    <input
                      type="number"
                      inputMode="numeric"
                      value={yearsExp}
                      onChange={e => setYearsExp(e.target.value)}
                      min="0"
                      max="60"
                      placeholder="e.g. 3"
                      className="w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1.5">Phone Number (11 digits)</label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={11}
                    value={phone}
                    onChange={e => setPhone(sanitizeNgPhone11(e.target.value))}
                    placeholder="08012345678"
                    className="w-full min-h-[44px] px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm tabular-nums border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>
              </div>

              <div className="px-6 py-4 border-t border-[#EFEAF6] dark:border-white/[0.08] flex items-center justify-end gap-2.5 bg-white dark:bg-[#1A1A1A]">
                <button
                  type="button"
                  onClick={() => setActiveEditModal(null)}
                  className="min-h-[44px] px-5 rounded-full text-xs sm:text-sm font-bold text-[#6C757D] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={async () => {
                    const ok = await persistProfileUpdate();
                    if (ok) {
                      showSnackbar('Profile details saved.', 'success');
                      setActiveEditModal(null);
                    }
                  }}
                  className="min-h-[44px] px-6 bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-60 text-white rounded-full text-xs sm:text-sm font-bold shadow-md cursor-pointer active:scale-95 transition-all"
                >
                  {isSaving ? 'Saving...' : 'Save Details'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 4. Bio Edit Modal */}
      <AnimatePresence>
        {activeEditModal === 'bio' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-lg bg-white dark:bg-[#1A1A1A] rounded-3xl p-6 shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Edit Beauty Agent Bio</h3>
                <button
                  type="button"
                  onClick={() => setActiveEditModal(null)}
                  className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  aria-label="Close bio dialog"
                >
                  <X className="w-5 h-5 text-[#6C757D]" />
                </button>
              </div>

              <div className="space-y-4">
                <textarea
                  rows={5}
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full p-4 bg-brand-surface dark:bg-[#121212] rounded-2xl text-base sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] focus:border-brand-interactive outline-none text-[#1A1A1A] dark:text-white resize-none"
                  placeholder="Tell customers about your craft, favorite styles, hygiene standards, and what they can expect when they book you."
                />

                <div className="flex justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={() => setActiveEditModal(null)}
                    className="min-h-[44px] px-5 rounded-full text-xs sm:text-sm font-bold text-[#6C757D] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={async () => {
                      const ok = await persistProfileUpdate();
                      if (ok) {
                        showSnackbar('Studio bio saved.', 'success');
                        setActiveEditModal(null);
                      }
                    }}
                    className="min-h-[44px] px-6 bg-brand-interactive hover:bg-brand-interactive/90 disabled:opacity-60 text-white rounded-full text-xs sm:text-sm font-bold shadow-md cursor-pointer active:scale-95 transition-all"
                  >
                    {isSaving ? 'Saving...' : 'Save Bio'}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* 5. Add Media to Portfolio Modal (Photos & Videos) */}
      <AnimatePresence>
        {activeEditModal === 'galleryAdd' && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-md bg-white dark:bg-[#1A1A1A] rounded-3xl p-6 shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Add Portfolio Media</h3>
                <button onClick={() => setActiveEditModal(null)}><X className="w-5 h-5 text-[#6C757D]" /></button>
              </div>

              <div className="space-y-4">
                <AuthenticWorkNotice compact />

                {/* Upload File Only (No external URL pasting for security) */}
                <label className="block p-5 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive block">
                    {uploadingTarget === 'gallery' ? (uploadStatusText || 'Optimizing media...') : 'Upload Photo or Video from Device'}
                  </span>
                  <span className="text-[11px] text-[#6E657A] dark:text-[#9892A8] mt-1 block">
                    Real photos or short clips of your own work
                  </span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    disabled={uploadingTarget === 'gallery'}
                    onChange={e => void handleFileUpload(e, 'gallery')}
                    className="hidden"
                  />
                </label>

                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveEditModal(null)}
                    className="min-h-[40px] px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D] cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Custom Confirmation Modal: Remove Portfolio Item */}
      <ConfirmActionModal
        isOpen={galleryIndexPendingDelete !== null}
        question="Are you sure you want to remove this from your portfolio?"
        cancelLabel="Go Back"
        confirmLabel="Yes, Remove"
        tone="danger"
        onClose={() => setGalleryIndexPendingDelete(null)}
        onConfirm={() => {
          if (galleryIndexPendingDelete !== null) {
            handleRemoveGalleryItem(galleryIndexPendingDelete);
          }
          setGalleryIndexPendingDelete(null);
        }}
      />

    </div>
  );
};

export default AgentProfileEditor;
