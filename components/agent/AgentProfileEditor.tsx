import React, { useState } from 'react';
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
  AlertCircle
} from 'lucide-react';
import { Agent, Service, VerificationStatus } from '../../types';
import { useAuth } from '../../context/AuthContext';
import { useSnackbar } from '../Snackbar';
import ConfirmActionModal from '../ConfirmActionModal';
import AuthenticWorkNotice from './AuthenticWorkNotice';
import { updateAgentProfile, isVideoUrl, uploadMedia } from '../../services/supabaseService';
import { compressImageForUpload } from '../../services/imageOptimizer';

export function getInitialsSvg(name: string) {
  const initials = name ? name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : 'A';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="#6C35A6" /><text x="50%" y="50%" fill="white" font-family="sans-serif" font-size="40" font-weight="bold" text-anchor="middle" dominant-baseline="central">${initials}</text></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

interface AgentProfileEditorProps {
  services: Service[];
  onOpenCreateService: () => void;
  onProfileUpdated?: () => void;
}

const NIGERIAN_STATES = [
  "Lagos", "FCT - Abuja", "Rivers", "Oyo", "Ogun", "Enugu", "Delta", "Anambra", "Edo", "Kaduna", "Kano", "Cross River", "Akwa Ibom"
];

const AgentProfileEditor: React.FC<AgentProfileEditorProps> = ({
  services,
  onOpenCreateService,
  onProfileUpdated
}) => {
  const { user, currentUser, profile, refreshProfile } = useAuth();
  const { showSnackbar } = useSnackbar();

  // Profile Form States
  const [fullName, setFullName] = useState(profile?.full_name || currentUser?.name || '');
  const [specialization, setSpecialization] = useState(profile?.specialization || 'Beauty Specialist');
  const [location, setLocation] = useState(() => {
    const raw = (profile?.location || '').trim();
    if (!raw || raw.toLowerCase() === 'lagos, nigeria' || raw.toLowerCase() === 'nigeria') {
      return 'Lagos';
    }
    return raw;
  });
  const [yearsExp, setYearsExp] = useState(profile?.years_exp?.toString() || '3');
  const [serviceType, setServiceType] = useState(profile?.service_type || 'hybrid');
  const [bio, setBio] = useState(profile?.bio || 'Passionate beauty specialist committed to luxury treatments and flawless aesthetics.');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [avatarUrl, setAvatarUrl] = useState(profile?.avatar_url || currentUser?.avatar || '');
  const [bannerUrl, setBannerUrl] = useState(profile?.banner_url || '');
  const [gallery, setGallery] = useState<Array<{ type: 'image' | 'video'; url: string; thumbnail?: string }>>(
    Array.isArray(profile?.gallery) ? profile.gallery : []
  );
  const [galleryIndexPendingDelete, setGalleryIndexPendingDelete] = useState<number | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  // Modal / Inline Edit Dialog State
  const [activeEditModal, setActiveEditModal] = useState<
    'avatar' | 'banner' | 'basicInfo' | 'bio' | 'galleryAdd' | null
  >(null);
  const [tempUrl, setTempUrl] = useState('');
  const [tempType, setTempType] = useState<'image' | 'video'>('image');
  const [isSaving, setIsSaving] = useState(false);

  // Upload helper: compress images and store in Supabase Storage instead of base64 in DB
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, target: 'avatar' | 'banner' | 'gallery') => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;

    const isVideo = file.type.startsWith('video/');
    const maxWidth = target === 'avatar' ? 512 : 1400;
    const fileToUpload = isVideo ? file : await compressImageForUpload(file, maxWidth, 0.82);
    const folder = target === 'avatar' ? 'avatars' : target === 'banner' ? 'banners' : 'gallery';

    const res = await uploadMedia(user.id, fileToUpload, folder);
    if (!res.url) {
      showSnackbar(res.error || 'Failed to upload media. Please try again.', 'error');
      return;
    }

    if (target === 'avatar') {
      setAvatarUrl(res.url);
      setActiveEditModal(null);
    } else if (target === 'banner') {
      setBannerUrl(res.url);
      setActiveEditModal(null);
    } else if (target === 'gallery') {
      setGallery(prev => [...prev, { type: isVideo ? 'video' : 'image', url: res.url! }]);
      setActiveEditModal(null);
    }
    showSnackbar('Media uploaded successfully!', 'success');
  };

  // Save all profile changes to Supabase
  const handleSaveProfile = async () => {
    if (!user?.id) return;
    setIsSaving(true);

    try {
      const res = await updateAgentProfile(user.id, {
        fullName: fullName.trim(),
        avatarUrl,
        bannerUrl,
        specialization: specialization.trim(),
        location: location.trim(),
        yearsExp: parseInt(yearsExp) || 0,
        serviceType,
        bio: bio.trim(),
        phone: phone.trim(),
        gallery
      });

      if (res.success) {
        showSnackbar('Profile updated successfully!', 'success');
        if (refreshProfile) await refreshProfile();
        if (onProfileUpdated) onProfileUpdated();
      } else {
        showSnackbar(res.error || 'Failed to update profile.', 'error');
      }
    } catch (err: any) {
      showSnackbar(err.message || 'An unexpected error occurred.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRemoveGalleryItem = (indexToRemove: number) => {
    setGallery(prev => prev.filter((_, idx) => idx !== indexToRemove));
  };

  return (
    <div className="relative">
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
            setTempUrl(bannerUrl);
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
                      setTempUrl(avatarUrl);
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
                  {specialization}
                </p>

                <div className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                  <ShieldCheck className="w-4 h-4" />
                  <span>Verified Specialist</span>
                </div>

                {/* Open Hairline Summary Stats */}
                <div className="w-full grid grid-cols-3 gap-3 py-4 my-5 border-y border-[#EFEAF6] dark:border-white/[0.08]">
                  <div>
                    <div className="text-lg font-bold tabular-nums text-[#191521] dark:text-white">
                      {yearsExp} yrs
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
                        { id: 'salon', label: 'Studio' },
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
                          className={`relative min-h-[38px] rounded-full text-xs font-bold transition-colors cursor-pointer ${
                            active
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
                  {bio || 'Tell clients a bit about your craft and experience.'}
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
                      What clients can browse and book from you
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
                      setTempUrl('');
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
                        className="relative aspect-square rounded-2xl overflow-hidden bg-black group"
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
                <label className="block p-4 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive">Upload from Computer / Phone</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'avatar')}
                    className="hidden"
                  />
                </label>

                <div className="relative">
                  <span className="block text-[11px] font-bold text-[#6C757D] uppercase mb-1">Or paste image URL</span>
                  <input
                    type="url"
                    placeholder="https://example.com/photo.jpg"
                    value={tempUrl}
                    onChange={e => setTempUrl(e.target.value)}
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (tempUrl.trim()) setAvatarUrl(tempUrl.trim());
                      setActiveEditModal(null);
                    }}
                    className="px-5 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Set Photo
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

                <label className="block p-4 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive">Upload Banner from Device</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={e => handleFileUpload(e, 'banner')}
                    className="hidden"
                  />
                </label>

                <div>
                  <span className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1">Or paste image link</span>
                  <input
                    type="url"
                    placeholder="https://example.com/banner.jpg"
                    value={tempUrl}
                    onChange={e => setTempUrl(e.target.value)}
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (tempUrl.trim()) setBannerUrl(tempUrl.trim());
                      setActiveEditModal(null);
                    }}
                    className="px-5 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Set Banner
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
              className="relative w-full max-w-lg bg-white dark:bg-[#1A1A1A] rounded-3xl p-6 shadow-2xl border border-[#E9ECEF] dark:border-[#2D2D2D]"
            >
              <div className="flex justify-between items-center mb-4">
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Edit Profile Details</h3>
                <button onClick={() => setActiveEditModal(null)}><X className="w-5 h-5 text-[#6C757D]" /></button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1">Full Name</label>
                  <input
                    type="text"
                    value={fullName}
                    onChange={e => setFullName(e.target.value)}
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1">Specialization</label>
                  <input
                    type="text"
                    value={specialization}
                    onChange={e => setSpecialization(e.target.value)}
                    placeholder="e.g. Bridal Makeup & Hairstyling"
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1">Location / State</label>
                    <select
                      value={location}
                      onChange={e => setLocation(e.target.value)}
                      className="w-full px-3 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white cursor-pointer"
                    >
                      {NIGERIAN_STATES.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1">Years Experience</label>
                    <input
                      type="number"
                      value={yearsExp}
                      onChange={e => setYearsExp(e.target.value)}
                      min="0"
                      className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#1A1A1A] dark:text-white mb-1">WhatsApp / Phone</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="e.g. +234 800 000 0000"
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-5 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Apply Changes
                  </button>
                </div>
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
                <h3 className="font-serif font-bold text-lg text-[#1A1A1A] dark:text-white">Edit Specialist Bio</h3>
                <button onClick={() => setActiveEditModal(null)}><X className="w-5 h-5 text-[#6C757D]" /></button>
              </div>

              <div className="space-y-4">
                <textarea
                  rows={5}
                  value={bio}
                  onChange={e => setBio(e.target.value)}
                  className="w-full p-4 bg-brand-surface dark:bg-[#121212] rounded-2xl text-xs sm:text-sm border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white resize-none"
                  placeholder="Tell clients about your background, training, favorite beauty styles, and passion..."
                />

                <div className="flex justify-end space-x-2">
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-5 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Apply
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

                {/* Upload File */}
                <label className="block p-4 rounded-2xl border-2 border-dashed border-brand-interactive/40 hover:border-brand-interactive bg-brand-interactive/5 text-center cursor-pointer transition-all">
                  <Upload className="w-6 h-6 text-brand-interactive mx-auto mb-2" />
                  <span className="text-xs font-bold text-brand-interactive">Upload Photo or Video</span>
                  <input
                    type="file"
                    accept="image/*,video/*"
                    onChange={e => handleFileUpload(e, 'gallery')}
                    className="hidden"
                  />
                </label>

                {/* Direct URL */}
                <div>
                  <span className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1">Or paste media link</span>
                  <input
                    type="url"
                    placeholder="https://example.com/video.mp4 or photo.jpg"
                    value={tempUrl}
                    onChange={e => setTempUrl(e.target.value)}
                    className="w-full px-4 py-2.5 bg-brand-surface dark:bg-[#121212] rounded-xl text-xs border border-[#E9ECEF] dark:border-[#2D2D2D] outline-none text-[#1A1A1A] dark:text-white"
                  />
                </div>

                <div className="flex justify-end space-x-2 pt-2">
                  <button
                    onClick={() => setActiveEditModal(null)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-[#6C757D]"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={() => {
                      if (tempUrl.trim()) {
                        const isVid = isVideoUrl(tempUrl.trim());
                        setGallery(prev => [...prev, { type: isVid ? 'video' : 'image', url: tempUrl.trim() }]);
                      }
                      setActiveEditModal(null);
                    }}
                    className="px-5 py-2 bg-brand-interactive text-white rounded-xl text-xs font-black shadow-md"
                  >
                    Add to Gallery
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
