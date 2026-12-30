import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X,
  Clock,
  CheckCircle,
  AlertCircle,
  Trash2,
  Upload,
  Play,
  Star,
  Hash,
} from 'lucide-react';
import { Service } from '../../types';
import {
  updateService,
  deleteService,
  uploadMedia,
  deleteMediaFromStorage,
  isVideoUrl,
} from '../../services/supabaseService';
import { prepareMediaForUpload, formatCompressionSummary } from '../../services/mediaCompressor';
import { CANONICAL_SERVICE_CATEGORIES } from '../../constants';
import { useAuth } from '../../context/AuthContext';
import { useSnackbar } from '../Snackbar';
import ConfirmActionModal from '../ConfirmActionModal';
import AuthenticWorkNotice from './AuthenticWorkNotice';

interface EditServiceModalProps {
  service: Service | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdated: () => void;
}

const HASHTAG_SUGGESTIONS: Record<string, string[]> = {
  Makeup: ['#SoftGlam', '#BridalMakeup', '#LagosMakeup', '#HomeService'],
  'Hair Styling & Braids': ['#KnotlessBraids', '#Cornrows', '#NaturalHair', '#HomeService'],
  'Nails & Pedicure': ['#AcrylicNails', '#GelManicure', '#Pedicure', '#HomeService'],
  'Barbing & Haircuts': ['#CleanFade', '#BeardTrim', '#HomeBarber', '#FreshCut'],
  'Wig Installation & Styling': ['#FrontalInstall', '#WigRevamp', '#ClosureWig', '#HomeService'],
};

function extractInitialMediaUrls(service: Service): string[] {
  const urls: string[] = [];
  const pushUnique = (raw?: string | null) => {
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    if (trimmed && !urls.includes(trimmed)) urls.push(trimmed);
  };

  pushUnique(service.image);
  if (Array.isArray(service.gallery)) {
    for (const item of service.gallery) {
      pushUnique(item?.url);
    }
  }
  return urls;
}

const EditServiceModal: React.FC<EditServiceModalProps> = ({
  service,
  isOpen,
  onClose,
  onUpdated,
}) => {
  const { user } = useAuth();
  const { showSnackbar } = useSnackbar();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(CANONICAL_SERVICE_CATEGORIES[0]);
  const [price, setPrice] = useState('');
  const [durationMins, setDurationMins] = useState('60');
  const [description, setDescription] = useState('');
  const [mediaUrls, setMediaUrls] = useState<string[]>([]);
  const [removedOriginalUrls, setRemovedOriginalUrls] = useState<string[]>([]);
  const [uploadedSessionUrls, setUploadedSessionUrls] = useState<string[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [uploadStatusLabel, setUploadStatusLabel] = useState<string>('');

  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (service && isOpen) {
      setName(service.name || '');
      setCategory(service.category || CANONICAL_SERVICE_CATEGORIES[0]);
      setPrice(service.price ? service.price.toString() : '');
      setDurationMins(service.durationMins ? service.durationMins.toString() : '60');
      setDescription(service.description || '');
      setMediaUrls(extractInitialMediaUrls(service));
      setRemovedOriginalUrls([]);
      setUploadedSessionUrls([]);
      setShowDeleteConfirm(false);
      setError(null);
    }
  }, [service, isOpen]);

  if (!isOpen || !service) return null;

  const handleCloseClean = () => {
    // Discard any brand-new files uploaded during this cancelled edit so storage stays clean
    if (uploadedSessionUrls.length > 0) {
      void deleteMediaFromStorage(uploadedSessionUrls);
    }
    onClose();
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    const ownerId = user?.id || service.agentId;
    if (!files || files.length === 0 || !ownerId) return;

    const remainingSlots = Math.max(0, 6 - mediaUrls.length);
    if (remainingSlots === 0) {
      showSnackbar('You can keep up to 6 photos or videos on one service.', 'info');
      e.target.value = '';
      return;
    }

    setUploadingMedia(true);
    setUploadStatusLabel('Preparing media...');
    setError(null);
    const chosen = Array.from(files).slice(0, remainingSlots);
    const addedUrls: string[] = [];
    let totalOrigBytes = 0;
    let totalCompressedBytes = 0;

    for (let i = 0; i < chosen.length; i += 1) {
      const file = chosen[i];
      const prefix = chosen.length > 1 ? `(${i + 1}/${chosen.length}) ` : '';
      try {
        const prepared = await prepareMediaForUpload(file, {
          imagePreset: 'service',
          videoOptions: {
            onProgress: (pct, stage) => {
              setUploadStatusLabel(`${prefix}${stage || `Optimizing... ${pct}%`}`);
            },
          },
        });
        totalOrigBytes += prepared.originalBytes;
        totalCompressedBytes += prepared.compressedBytes;

        setUploadStatusLabel(`${prefix}Uploading...`);
        const res = await uploadMedia(ownerId, prepared.file, 'gallery');
        if (res.url) {
          addedUrls.push(res.url);
        } else if (res.error) {
          showSnackbar(res.error || 'One file could not be uploaded. Please try again.', 'error');
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : 'One file could not be processed.';
        showSnackbar(msg, 'error');
      }
    }

    if (addedUrls.length > 0) {
      setMediaUrls((prev) => [...prev, ...addedUrls]);
      setUploadedSessionUrls((prev) => [...prev, ...addedUrls]);
      const savingsNote =
        totalOrigBytes > totalCompressedBytes && totalOrigBytes - totalCompressedBytes >= 40 * 1024
          ? ` (${formatCompressionSummary(totalOrigBytes, totalCompressedBytes)})`
          : '';
      showSnackbar(
        `${addedUrls.length} ${addedUrls.length === 1 ? 'file' : 'files'} added${savingsNote}. Tap Save Changes to keep.`,
        'success'
      );
    }

    setUploadingMedia(false);
    setUploadStatusLabel('');
    e.target.value = '';
  };

  const handleRemoveMedia = (urlToRemove: string) => {
    setMediaUrls((prev) => prev.filter((u) => u !== urlToRemove));
    if (uploadedSessionUrls.includes(urlToRemove)) {
      // Newly uploaded in this session and removed before saving -> purge right away
      setUploadedSessionUrls((prev) => prev.filter((u) => u !== urlToRemove));
      void deleteMediaFromStorage([urlToRemove]);
    } else {
      setRemovedOriginalUrls((prev) =>
        prev.includes(urlToRemove) ? prev : [...prev, urlToRemove]
      );
    }
  };

  const handleMakeCover = (url: string) => {
    setMediaUrls((prev) => [url, ...prev.filter((u) => u !== url)]);
  };

  const handleAppendHashtag = (tag: string) => {
    setDescription((prev) => {
      if (prev.toLowerCase().includes(tag.toLowerCase())) return prev;
      const spacer = prev.trim().length > 0 ? ' ' : '';
      return `${prev.trimEnd()}${spacer}${tag}`;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter a service name.');
      return;
    }

    const priceNum = parseFloat(price);
    if (!price || Number.isNaN(priceNum) || priceNum <= 0) {
      setError('Please enter a valid price in Naira.');
      return;
    }

    if (mediaUrls.length === 0) {
      setError('Keep at least one real photo or video of your work.');
      return;
    }

    setSaving(true);
    setError(null);

    const res = await updateService(service.id, {
      name: name.trim(),
      category,
      price: priceNum,
      durationMins: parseInt(durationMins, 10) || 60,
      description: description.trim(),
      imageUrl: mediaUrls,
    });

    setSaving(false);
    if (res.success) {
      // Permanently delete replaced/removed files from Supabase Storage after DB save succeeds
      if (removedOriginalUrls.length > 0) {
        void deleteMediaFromStorage(removedOriginalUrls);
      }
      setUploadedSessionUrls([]);
      setRemovedOriginalUrls([]);
      showSnackbar('Service updated.', 'success');
      onUpdated();
      onClose();
    } else {
      setError('Could not save your changes right now. Please try again.');
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);

    // Also remove any unsaved uploads from this session
    const unsavedToPurge = [...uploadedSessionUrls];
    const res = await deleteService(service.id);
    setDeleting(false);
    setShowDeleteConfirm(false);

    if (res.success) {
      if (unsavedToPurge.length > 0) {
        void deleteMediaFromStorage(unsavedToPurge);
      }
      showSnackbar('Service deleted and media cleaned up.', 'info');
      onUpdated();
      onClose();
    } else {
      setError('We could not delete this service right now. Please try again.');
    }
  };

  const suggestedTags =
    HASHTAG_SUGGESTIONS[category] || ['#LagosBeauty', '#HomeService', '#SoftGlam', '#EverythingBeauty'];

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleCloseClean}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm"
        />

        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 16 }}
          transition={{ type: 'spring', stiffness: 400, damping: 28 }}
          data-lenis-prevent
          className="relative w-full max-w-xl bg-brand-background dark:bg-[#161616] rounded-3xl border border-[#E9ECEF] dark:border-[#2D2D2D] shadow-2xl p-6 sm:p-8 z-10 max-h-[90vh] overflow-y-auto overscroll-contain"
        >
          <div className="flex justify-between items-start gap-3 mb-6">
            <div>
              <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-[#191521] dark:text-white">
                Edit Service
              </h3>
              <p className="text-xs sm:text-sm text-[#6E657A] dark:text-[#9892A8] mt-0.5">
                Update your photos, videos, price, and description
              </p>
            </div>
            <button
              type="button"
              onClick={handleCloseClean}
              aria-label="Close modal"
              className="w-10 h-10 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#6E657A] hover:text-[#191521] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-2xl bg-rose-500/10 text-rose-600 dark:text-rose-400 text-xs font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            {/* Photos & Videos Editor */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <label className="text-xs font-bold text-[#191521] dark:text-white">
                  Photos &amp; Videos ({mediaUrls.length}/6) *
                </label>
                <button
                  type="button"
                  disabled={uploadingMedia || mediaUrls.length >= 6}
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[36px] px-3.5 rounded-full bg-brand-surface dark:bg-white/[0.08] hover:bg-brand-interactive/15 text-brand-primary dark:text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45 transition-colors cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5 text-brand-interactive" />
                  <span>{uploadingMedia ? (uploadStatusLabel || 'Optimizing...') : 'Add Photo or Video'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  onChange={handleMediaUpload}
                  className="hidden"
                />
              </div>

              <AuthenticWorkNotice compact className="mb-3" />

              {mediaUrls.length > 0 ? (
                <div className="grid grid-cols-3 gap-2.5">
                  {mediaUrls.map((url, idx) => {
                    const isVid = isVideoUrl(url);
                    const isCover = idx === 0;
                    return (
                      <div
                        key={url}
                        className="relative aspect-square rounded-2xl overflow-hidden bg-black/10 dark:bg-white/5 group"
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
                            alt={`Service media ${idx + 1}`}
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
                          aria-label="Remove media"
                          className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 hover:bg-rose-600 text-white flex items-center justify-center transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-8 rounded-2xl border border-dashed border-[#D8CCE8] dark:border-white/15 text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] hover:border-brand-interactive transition-colors cursor-pointer"
                >
                  Tap to add at least one real photo or video
                </button>
              )}
              <p className="text-[11px] text-[#7A7288] dark:text-[#8E89A0] mt-1.5">
                Removed photos or videos are permanently cleared when you save.
              </p>
            </div>

            {/* Service Name */}
            <div>
              <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                Service Name *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
                className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#121212] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                placeholder="e.g. Soft Glam Bridal Makeup"
              />
            </div>

            {/* Category & Duration */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#121212] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                >
                  {CANONICAL_SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {!CANONICAL_SERVICE_CATEGORIES.includes(category as any) && (
                    <option value={category}>{category}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                  Price (₦) *
                </label>
                <input
                  type="number"
                  min="500"
                  step="100"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  required
                  className="w-full min-h-[46px] px-4 py-3 bg-white dark:bg-[#121212] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                  placeholder="25000"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                How Long It Takes (minutes)
              </label>
              <div className="relative">
                <Clock className="w-4 h-4 text-brand-interactive absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="number"
                  min="15"
                  max="600"
                  step="15"
                  value={durationMins}
                  onChange={(e) => setDurationMins(e.target.value)}
                  className="w-full min-h-[46px] pl-11 pr-4 py-3 bg-white dark:bg-[#121212] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm font-semibold tabular-nums text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors"
                />
              </div>
            </div>

            {/* Description + Warm Yellow Hashtag Tip */}
            <div>
              <label className="block text-xs font-semibold text-[#6E657A] dark:text-[#9892A8] mb-1.5">
                Description &amp; Hashtags
              </label>
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full p-4 bg-white dark:bg-[#121212] border border-[#E5DCF2] dark:border-white/10 rounded-2xl text-sm text-[#191521] dark:text-white outline-none focus:border-brand-interactive transition-colors resize-none"
                placeholder="Tell customers what they get, plus a few hashtags like #KnotlessBraids #LagosHair"
              />
              <div className="mt-2.5 border-l-2 border-amber-400 pl-3 py-0.5 space-y-2">
                <p className="text-xs text-[#5E586B] dark:text-[#B8B2C6] leading-relaxed">
                  Add 3 to 5 hashtags so customers searching nearby find your post faster.
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {suggestedTags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleAppendHashtag(tag)}
                      className="min-h-[30px] px-2.5 rounded-full bg-amber-400/15 hover:bg-amber-400/30 text-amber-800 dark:text-amber-300 text-[11px] font-bold inline-flex items-center gap-0.5 transition-colors cursor-pointer"
                    >
                      <Hash className="w-3 h-3" />
                      <span>{tag.replace(/^#/, '')}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer: Max 2 buttons per row; Delete cleanly separated below */}
            <div className="pt-4 border-t border-[#EFEAF6] dark:border-white/[0.08] space-y-3">
              <div className="flex items-center gap-2.5">
                <motion.button
                  type="submit"
                  disabled={saving || uploadingMedia}
                  whileTap={{ scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 520, damping: 24 }}
                  className="flex-1 min-h-[46px] px-6 bg-brand-interactive hover:bg-brand-interactive/90 text-white rounded-full text-sm font-bold disabled:opacity-50 inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  {saving ? (
                    <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  ) : (
                    <>
                      <CheckCircle className="w-4 h-4" />
                      <span>Save Changes</span>
                    </>
                  )}
                </motion.button>

                <button
                  type="button"
                  onClick={handleCloseClean}
                  className="min-h-[46px] px-5 rounded-full bg-brand-surface dark:bg-white/[0.08] text-[#191521] dark:text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  Cancel
                </button>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setShowDeleteConfirm(true)}
                  className="min-h-[36px] text-xs font-semibold text-[#7A7288] dark:text-[#9892A8] hover:text-rose-600 dark:hover:text-rose-400 inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Service</span>
                </button>
              </div>
            </div>
          </form>
        </motion.div>
      </div>

      <ConfirmActionModal
        isOpen={showDeleteConfirm}
        question="Are you sure you want to delete this service?"
        description="This removes the listing and permanently clears its photos and videos."
        cancelLabel="Go Back"
        confirmLabel="Yes, Delete"
        tone="danger"
        isLoading={deleting}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={() => void handleDelete()}
      />
    </AnimatePresence>
  );
};

export default EditServiceModal;
