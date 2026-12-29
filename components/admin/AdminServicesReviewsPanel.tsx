import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Search,
  X,
  Pencil,
  Trash2,
  ExternalLink,
  Star,
  Eye,
  Clock,
  Loader2,
  Play,
  Briefcase,
} from 'lucide-react';
import {
  AdminServiceRecord,
  AdminReviewRecord,
  adminUpdateService,
  adminDeleteService,
  adminDeleteReview,
} from '../../services/adminOpsService';
import { isVideoUrl } from '../../services/supabaseService';
import { CANONICAL_SERVICE_CATEGORIES } from '../../constants';
import { formatInstagramPostTime, formatExactPostTooltip } from '../../services/dateFormatter';
import ServiceCaptionText from '../ServiceCaptionText';
import OriginMorphModal from '../motion/OriginMorphModal';
import { useSnackbar } from '../Snackbar';

type CatalogSubTab = 'services' | 'reviews';

interface AdminServicesReviewsPanelProps {
  services: AdminServiceRecord[];
  reviews: AdminReviewRecord[];
  onRefresh: () => void;
}

const DELETE_SERVICE_REASONS = [
  'Test or placeholder listing cleaned up before launch.',
  'Listing photos appear to be stock or non-original work. Please repost using real photos of your own work.',
  'Price, title, or description violated marketplace guidelines.',
] as const;

const DELETE_REVIEW_REASONS = [
  'Spam, duplicate, or test review removed during moderation.',
  'Contains abusive language or violates community standards.',
] as const;

const AdminServicesReviewsPanel: React.FC<AdminServicesReviewsPanelProps> = ({
  services,
  reviews,
  onRefresh,
}) => {
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion() ?? false;

  const [subTab, setSubTab] = useState<CatalogSubTab>('services');
  const [serviceQuery, setServiceQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [reviewQuery, setReviewQuery] = useState('');
  const [ratingFilter, setRatingFilter] = useState<'all' | 'low' | 'mid' | 'high'>('all');

  // Edit Service Modal
  const [editingService, setEditingService] = useState<AdminServiceRecord | null>(null);
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState<string>(CANONICAL_SERVICE_CATEGORIES[0]);
  const [editPrice, setEditPrice] = useState('');
  const [editDuration, setEditDuration] = useState('60');
  const [editDescription, setEditDescription] = useState('');
  const [savingService, setSavingService] = useState(false);

  // Delete Service Modal
  const [serviceToDelete, setServiceToDelete] = useState<AdminServiceRecord | null>(null);
  const [deleteServiceReason, setDeleteServiceReason] = useState('');
  const [notifyAgentOnDelete, setNotifyAgentOnDelete] = useState(false);
  const [deletingService, setDeletingService] = useState(false);

  // Delete Review Modal
  const [reviewToDelete, setReviewToDelete] = useState<AdminReviewRecord | null>(null);
  const [deleteReviewReason, setDeleteReviewReason] = useState('');
  const [deletingReview, setDeletingReview] = useState(false);

  const filteredServices = useMemo(() => {
    const q = serviceQuery.trim().toLowerCase();
    return services.filter((s) => {
      if (categoryFilter !== 'All' && s.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.agentName.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q) ||
        s.description.toLowerCase().includes(q) ||
        (s.agentLocation || '').toLowerCase().includes(q)
      );
    });
  }, [services, serviceQuery, categoryFilter]);

  const filteredReviews = useMemo(() => {
    const q = reviewQuery.trim().toLowerCase();
    return reviews.filter((r) => {
      if (ratingFilter === 'low' && r.rating > 2) return false;
      if (ratingFilter === 'mid' && r.rating !== 3) return false;
      if (ratingFilter === 'high' && r.rating < 4) return false;
      if (!q) return true;
      return (
        r.comment.toLowerCase().includes(q) ||
        r.customerName.toLowerCase().includes(q) ||
        r.serviceName.toLowerCase().includes(q)
      );
    });
  }, [reviews, reviewQuery, ratingFilter]);

  const openEditService = (svc: AdminServiceRecord) => {
    setEditingService(svc);
    setEditName(svc.name);
    setEditCategory(svc.category || CANONICAL_SERVICE_CATEGORIES[0]);
    setEditPrice(String(svc.price));
    setEditDuration(String(svc.durationMins || 60));
    setEditDescription(svc.description || '');
  };

  const handleSaveServiceEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingService) return;
    const priceNum = Math.round(Number(editPrice));
    const durNum = Math.round(Number(editDuration));
    if (editName.trim().length < 3) {
      showSnackbar('Service title must be at least 3 characters.', 'error', { key: 'admin-svc-error' });
      return;
    }
    if (!Number.isFinite(priceNum) || priceNum < 500) {
      showSnackbar('Enter a valid price of at least ₦500.', 'error', { key: 'admin-svc-error' });
      return;
    }
    if (!Number.isFinite(durNum) || durNum < 15 || durNum > 600) {
      showSnackbar('Duration should be between 15 and 600 minutes.', 'error', { key: 'admin-svc-error' });
      return;
    }

    setSavingService(true);
    const res = await adminUpdateService({
      serviceId: editingService.id,
      name: editName.trim(),
      category: editCategory,
      price: priceNum,
      durationMins: durNum,
      description: editDescription.trim(),
    });
    setSavingService(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not update that service right now.', 'error', {
        key: 'admin-svc-error',
      });
      return;
    }

    const updatedName = editName.trim();
    setEditingService(null);
    showSnackbar(`Saved changes to "${updatedName}".`, 'success');
    onRefresh();
  };

  const handleConfirmDeleteService = async () => {
    if (!serviceToDelete) return;
    setDeletingService(true);
    const res = await adminDeleteService({
      serviceId: serviceToDelete.id,
      reason: deleteServiceReason.trim() || undefined,
      notifyAgent: notifyAgentOnDelete,
    });
    setDeletingService(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not delete that service right now.', 'error', {
        key: 'admin-svc-error',
      });
      return;
    }

    const removedTitle = serviceToDelete.name;
    setServiceToDelete(null);
    setDeleteServiceReason('');
    setNotifyAgentOnDelete(false);
    showSnackbar(
      `Removed "${removedTitle}"${res.cleanedFiles ? ` and cleaned ${res.cleanedFiles} media file${res.cleanedFiles === 1 ? '' : 's'}` : ''}.`,
      'info'
    );
    onRefresh();
  };

  const handleConfirmDeleteReview = async () => {
    if (!reviewToDelete) return;
    const reason = deleteReviewReason.trim();
    if (reason.length < 6) {
      showSnackbar('Pick or write a brief moderation reason before removing this review.', 'error', {
        key: 'admin-rev-error',
      });
      return;
    }

    setDeletingReview(true);
    const res = await adminDeleteReview({
      reviewId: reviewToDelete.id,
      reason,
    });
    setDeletingReview(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not delete that review right now.', 'error', {
        key: 'admin-rev-error',
      });
      return;
    }

    setReviewToDelete(null);
    setDeleteReviewReason('');
    showSnackbar('Review removed from the platform.', 'info');
    onRefresh();
  };

  return (
    <div className="space-y-6 min-w-0 overflow-x-clip">
      {/* Unboxed Animated Underline Sub-Tabs: Services vs Reviews */}
      <div className="flex items-center gap-6 border-b border-black/[0.08] dark:border-white/[0.09]">
        {(
          [
            { id: 'services', label: 'Services Catalog', count: services.length },
            { id: 'reviews', label: 'Customer Reviews', count: reviews.length },
          ] as const
        ).map((tab) => {
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`relative pb-3 text-xs sm:text-sm inline-flex items-baseline gap-1.5 transition-colors cursor-pointer ${
                active
                  ? 'font-bold text-[#191521] dark:text-white'
                  : 'font-medium text-[#6C6578] dark:text-[#9A95A6] hover:text-[#191521] dark:hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="text-[11px] font-semibold tabular-nums opacity-70">
                {tab.count}
              </span>
              {active && (
                <motion.span
                  layoutId="admin-catalog-subtab"
                  transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                  className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* ================= SERVICES SUB-TAB ================= */}
      {subTab === 'services' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={serviceQuery}
                onChange={(e) => setServiceQuery(e.target.value)}
                placeholder="Search title, beauty agent, #hashtag, or area..."
                className="w-full min-h-[44px] pl-10 pr-9 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-sm outline-none focus:border-brand-interactive"
              />
              {serviceQuery && (
                <button
                  type="button"
                  onClick={() => setServiceQuery('')}
                  aria-label="Clear service search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter services by category"
              className="min-h-[44px] px-4 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-sm font-semibold text-[#191521] dark:text-white outline-none focus:border-brand-interactive cursor-pointer"
            >
              <option value="All">All Categories ({services.length})</option>
              {CANONICAL_SERVICE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {filteredServices.length > 0 ? (
              filteredServices.map((svc) => {
                const mediaIsVideo = isVideoUrl(svc.imageUrl);
                return (
                  <div
                    key={svc.id}
                    className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4 min-w-0"
                  >
                    <div className="flex items-start gap-3.5 min-w-0 flex-1">
                      <div className="relative w-16 sm:w-20 aspect-[3/4] rounded-2xl overflow-hidden bg-brand-surface dark:bg-white/[0.06] shrink-0">
                        {svc.imageUrl ? (
                          mediaIsVideo ? (
                            <div className="w-full h-full bg-black flex items-center justify-center text-white">
                              <Play className="w-5 h-5" />
                            </div>
                          ) : (
                            <img
                              src={svc.imageUrl}
                              alt={svc.name}
                              className="w-full h-full object-cover"
                            />
                          )
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#8C859B]">
                            <Briefcase className="w-5 h-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <h3 className="font-bold text-sm sm:text-base text-[#191521] dark:text-white break-words [overflow-wrap:anywhere]">
                            {svc.name}
                          </h3>
                          <span className="text-sm font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                            ₦{svc.price.toLocaleString()}
                          </span>
                        </div>

                        <p className="text-xs font-semibold text-brand-interactive dark:text-brand-accent truncate">
                          {svc.agentName} · {svc.category}
                          {svc.agentLocation ? ` · ${svc.agentLocation}` : ''}
                        </p>

                        {svc.description && (
                          <ServiceCaptionText
                            description={svc.description}
                            maxChars={100}
                            isExpanded={false}
                            className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed break-words [overflow-wrap:anywhere]"
                          />
                        )}

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#7A7485] dark:text-[#8E8999] pt-0.5">
                          <time
                            dateTime={svc.createdAt}
                            title={formatExactPostTooltip(svc.createdAt)}
                          >
                            Posted {formatInstagramPostTime(svc.createdAt)}
                          </time>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3" />
                            <span>{svc.durationMins} mins</span>
                          </span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <Eye className="w-3 h-3" />
                            <span>{svc.viewsCount} views</span>
                          </span>
                          <span>
                            {svc.mediaCount} {svc.mediaCount === 1 ? 'media' : 'media files'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Max 2 buttons on row + quiet view link below */}
                    <div className="flex flex-col sm:items-end gap-1.5 shrink-0">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditService(svc)}
                          className="min-h-[38px] px-4 rounded-full bg-white dark:bg-white/[0.06] border border-[#E5DCF2] dark:border-white/10 hover:border-brand-interactive/50 text-xs font-bold text-[#191521] dark:text-white inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                        >
                          <Pencil className="w-3.5 h-3.5 text-brand-interactive dark:text-brand-accent" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setServiceToDelete(svc);
                            setDeleteServiceReason('');
                            setNotifyAgentOnDelete(false);
                          }}
                          className="min-h-[38px] px-4 rounded-full bg-rose-500/12 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>

                      <Link
                        to={`/services/${svc.slug || svc.id}`}
                        className="text-[11px] font-semibold text-[#5E586B] dark:text-[#A09BAE] hover:text-brand-interactive inline-flex items-center gap-1 transition-colors"
                      >
                        <span>Open Live Listing</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="py-12 text-center text-sm text-[#5E586B] dark:text-[#A09BAE]">
                No services matched your filter.
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================= REVIEWS SUB-TAB ================= */}
      {subTab === 'reviews' && (
        <div className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative flex-1 sm:max-w-md">
              <Search className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={reviewQuery}
                onChange={(e) => setReviewQuery(e.target.value)}
                placeholder="Search customer, service, or review text..."
                className="w-full min-h-[44px] pl-10 pr-9 rounded-full bg-white dark:bg-[#16141F] border border-[#E5DCF2] dark:border-white/10 text-base sm:text-sm outline-none focus:border-brand-interactive"
              />
              {reviewQuery && (
                <button
                  type="button"
                  onClick={() => setReviewQuery('')}
                  aria-label="Clear review search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-4 overflow-x-auto no-scrollbar">
              {(
                [
                  { id: 'all', label: 'All ratings' },
                  { id: 'low', label: '1–2 stars' },
                  { id: 'mid', label: '3 stars' },
                  { id: 'high', label: '4–5 stars' },
                ] as const
              ).map((f) => {
                const active = ratingFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setRatingFilter(f.id)}
                    className={`relative pb-2 text-xs whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'font-bold text-[#191521] dark:text-white'
                        : 'font-medium text-[#6C6578] dark:text-[#9A95A6]'
                    }`}
                  >
                    <span>{f.label}</span>
                    {active && (
                      <motion.span
                        layoutId="admin-review-rating-filter"
                        transition={prefersReducedMotion ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 32 }}
                        className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-brand-interactive dark:bg-brand-accent"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="divide-y divide-[#E5DCF2] dark:divide-white/[0.08] border-y border-[#E5DCF2] dark:border-white/[0.08]">
            {filteredReviews.length > 0 ? (
              filteredReviews.map((rev) => (
                <div
                  key={rev.id}
                  className="py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0"
                >
                  <div className="min-w-0 space-y-1 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-sm text-[#191521] dark:text-white">
                        {rev.customerName}
                      </span>
                      <span className="inline-flex items-center gap-0.5 text-amber-500">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`w-3.5 h-3.5 ${i < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-black/15 dark:text-white/15'}`}
                          />
                        ))}
                      </span>
                      <span className="text-xs font-semibold text-brand-interactive dark:text-brand-accent">
                        · {rev.serviceName}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#4E475B] dark:text-[#C4BFD0] leading-relaxed break-words [overflow-wrap:anywhere]">
                      {rev.comment || 'No written comment.'}
                    </p>
                    <time
                      dateTime={rev.createdAt}
                      title={formatExactPostTooltip(rev.createdAt)}
                      className="block text-[11px] text-[#8C859B]"
                    >
                      {formatInstagramPostTime(rev.createdAt)}
                    </time>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setReviewToDelete(rev);
                      setDeleteReviewReason('');
                    }}
                    className="self-start shrink-0 min-h-[38px] px-4 rounded-full bg-rose-500/12 hover:bg-rose-600 hover:text-white text-rose-600 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
              ))
            ) : (
              <div className="py-12 text-center text-sm text-[#5E586B] dark:text-[#A09BAE]">
                No reviews matched your filter.
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Service Modal (iOS Safari Safe Sheet) */}
      <OriginMorphModal
        isOpen={Boolean(editingService)}
        onClose={() => {
          if (!savingService) setEditingService(null);
        }}
        placement="bottom-sheet"
        estimatedWidth={540}
        estimatedHeight={560}
        targetRadius={28}
        zIndexClass="z-[125]"
        disableBackdropClose={savingService}
        ariaLabelledBy="admin-edit-service-heading"
        surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
      >
        {editingService && (
          <form onSubmit={(e) => void handleSaveServiceEdit(e)} className="flex flex-col flex-1 min-h-0" noValidate>
            <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08] flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="admin-edit-service-heading"
                  className="text-lg font-bold text-[#191521] dark:text-white"
                >
                  Edit Service Listing
                </h3>
                <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-0.5 truncate">
                  Listed by {editingService.agentName}
                </p>
              </div>
              <button
                type="button"
                disabled={savingService}
                onClick={() => setEditingService(null)}
                aria-label="Close edit service dialog"
                className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#5E586B] dark:text-[#A09BAE] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-4"
            >
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Service title <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Enter clear service title"
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Category <span className="text-rose-500">*</span>
                </label>
                <select
                  value={editCategory}
                  onChange={(e) => setEditCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                >
                  {CANONICAL_SERVICE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Price (₦) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={500}
                    max={5000000}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                    Duration (mins) <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={600}
                    value={editDuration}
                    onChange={(e) => setEditDuration(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm font-bold tabular-nums text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#5E586B] dark:text-[#A09BAE] block">
                  Description &amp; #hashtags
                </label>
                <textarea
                  rows={4}
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  placeholder="Describe what customers receive and include relevant #hashtags..."
                  className="w-full px-3.5 py-3 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive resize-none"
                />
              </div>
            </div>

            <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
              <button
                type="button"
                disabled={savingService}
                onClick={() => setEditingService(null)}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-[#191521] dark:text-white text-sm font-bold active:scale-95 transition-all cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="submit"
                disabled={savingService}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                {savingService ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Saving...</span>
                  </>
                ) : (
                  <span>Save Changes</span>
                )}
              </button>
            </div>
          </form>
        )}
      </OriginMorphModal>

      {/* Delete Service Confirmation Modal */}
      <OriginMorphModal
        isOpen={Boolean(serviceToDelete)}
        onClose={() => {
          if (!deletingService) setServiceToDelete(null);
        }}
        placement="bottom-sheet"
        estimatedWidth={500}
        estimatedHeight={420}
        targetRadius={28}
        zIndexClass="z-[125]"
        disableBackdropClose={deletingService}
        ariaLabelledBy="admin-delete-service-heading"
        surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
      >
        {serviceToDelete && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
              <h3
                id="admin-delete-service-heading"
                className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
              >
                Are you sure you want to delete &ldquo;{serviceToDelete.name}&rdquo;?
              </h3>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                This removes the listing permanently and cleans up its uploaded photos and videos from storage.
              </p>
            </div>

            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-4"
            >
              <div className="space-y-1.5">
                {DELETE_SERVICE_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDeleteServiceReason(preset)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer border ${
                      deleteServiceReason.trim() === preset
                        ? 'border-rose-500 bg-rose-500/10 font-semibold text-[#191521] dark:text-white'
                        : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                value={deleteServiceReason}
                onChange={(e) => setDeleteServiceReason(e.target.value)}
                placeholder="Optional note for audit log or beauty agent email..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-rose-500 resize-none"
              />

              <label className="flex items-center gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={notifyAgentOnDelete}
                  onChange={(e) => setNotifyAgentOnDelete(e.target.checked)}
                  className="w-4 h-4 accent-brand-interactive shrink-0"
                />
                <span className="text-xs font-medium text-[#5E586B] dark:text-[#A09BAE]">
                  Email {serviceToDelete.agentName} with this reason
                </span>
              </label>
            </div>

            <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingService}
                onClick={() => setServiceToDelete(null)}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={deletingService}
                onClick={() => void handleConfirmDeleteService()}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                {deletingService ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Yes, Delete Service</span>
                )}
              </button>
            </div>
          </div>
        )}
      </OriginMorphModal>

      {/* Delete Review Confirmation Modal */}
      <OriginMorphModal
        isOpen={Boolean(reviewToDelete)}
        onClose={() => {
          if (!deletingReview) setReviewToDelete(null);
        }}
        placement="bottom-sheet"
        estimatedWidth={500}
        estimatedHeight={380}
        targetRadius={28}
        zIndexClass="z-[125]"
        disableBackdropClose={deletingReview}
        ariaLabelledBy="admin-delete-review-heading"
        surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#16151D] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90%] flex flex-col"
      >
        {reviewToDelete && (
          <div className="flex flex-col flex-1 min-h-0">
            <div className="shrink-0 px-6 pt-5 pb-4 border-b border-black/[0.06] dark:border-white/[0.08]">
              <h3
                id="admin-delete-review-heading"
                className="text-lg font-bold text-[#191521] dark:text-white leading-snug"
              >
                Are you sure you want to delete this review?
              </h3>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1">
                {reviewToDelete.customerName} ({reviewToDelete.rating}-star) on {reviewToDelete.serviceName}
              </p>
            </div>

            <div
              data-lenis-prevent
              style={{ WebkitOverflowScrolling: 'touch' }}
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y px-6 py-5 space-y-3"
            >
              <div className="space-y-1.5">
                {DELETE_REVIEW_REASONS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDeleteReviewReason(preset)}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-xs transition-colors cursor-pointer border ${
                      deleteReviewReason.trim() === preset
                        ? 'border-rose-500 bg-rose-500/10 font-semibold text-[#191521] dark:text-white'
                        : 'border-transparent bg-[#F4F2F8] dark:bg-[#201F2B] text-[#4C4757] dark:text-[#C4BFD0]'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
              <textarea
                rows={2}
                value={deleteReviewReason}
                onChange={(e) => setDeleteReviewReason(e.target.value)}
                placeholder="Reason for removing this review..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F4F2F8] dark:bg-[#201F2B] text-base sm:text-sm text-[#191521] dark:text-white outline-none focus:ring-2 focus:ring-rose-500 resize-none"
              />
            </div>

            <div className="shrink-0 px-6 pt-3.5 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2.5">
              <button
                type="button"
                disabled={deletingReview}
                onClick={() => setReviewToDelete(null)}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-[#F4F2F8] dark:bg-[#252433] text-sm font-bold text-[#191521] dark:text-white active:scale-95 transition-all cursor-pointer"
              >
                Go Back
              </button>
              <button
                type="button"
                disabled={deletingReview}
                onClick={() => void handleConfirmDeleteReview()}
                className="flex-1 min-h-[46px] px-4 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-sm font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
              >
                {deletingReview ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <span>Yes, Delete Review</span>
                )}
              </button>
            </div>
          </div>
        )}
      </OriginMorphModal>
    </div>
  );
};

export default AdminServicesReviewsPanel;
