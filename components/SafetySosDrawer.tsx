import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldAlert,
  PhoneCall,
  Share2,
  X,
  CheckCircle2,
  UserPlus,
  Loader2,
  AlertTriangle,
  ShieldCheck,
} from 'lucide-react';
import { Booking } from '../types';
import {
  buildEmergencyContactShareUrl,
  dispatchSafetySos,
  formatVenueTypeLabel,
  isValidNigerianPhone11,
  saveProfileSafetyInfo,
} from '../services/safetyService';
import { useSnackbar } from './Snackbar';

interface SafetySosDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  booking: Booking | null;
  userId: string;
  viewerRole: 'customer' | 'agent';
  trustedContact?: {
    name?: string;
    phone?: string;
    relationship?: string;
  };
  onTrustedContactSaved?: () => Promise<void> | void;
  onSosDispatched?: () => void;
}

const IOS_SPRING = { type: 'spring' as const, stiffness: 380, damping: 32, mass: 0.85 };

function getQuickCoords(timeoutMs = 2800): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({
            lat: Number(pos.coords.latitude.toFixed(6)),
            lng: Number(pos.coords.longitude.toFixed(6)),
          });
        }
      },
      () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(null);
        }
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: timeoutMs }
    );
  });
}

const SafetySosDrawer: React.FC<SafetySosDrawerProps> = ({
  isOpen,
  onClose,
  booking,
  userId,
  viewerRole,
  trustedContact,
  onTrustedContactSaved,
  onSosDispatched,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { showSnackbar } = useSnackbar();

  const [confirmStep, setConfirmStep] = useState<'idle' | 'confirm' | 'sent'>('idle');
  const [sosNote, setSosNote] = useState('');
  const [sendingSos, setSendingSos] = useState(false);
  const [lastCoords, setLastCoords] = useState<{ lat: number; lng: number } | null>(null);

  // Quick inline Trusted Contact form (for users who haven't added one yet)
  const [showAddContact, setShowAddContact] = useState(false);
  const [contactName, setContactName] = useState(trustedContact?.name || '');
  const [contactPhone, setContactPhone] = useState(trustedContact?.phone || '');
  const [contactRelation, setContactRelation] = useState(trustedContact?.relationship || '');
  const [savingContact, setSavingContact] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setConfirmStep('idle');
      setSosNote('');
      setContactName(trustedContact?.name || '');
      setContactPhone(trustedContact?.phone || '');
      setContactRelation(trustedContact?.relationship || '');
      setShowAddContact(false);
    }
  }, [isOpen, trustedContact?.name, trustedContact?.phone, trustedContact?.relationship]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sendingSos) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, sendingSos, onClose]);

  if (!booking) return null;

  const hasTrustedContact = Boolean(trustedContact?.phone && trustedContact.phone.trim().length >= 10);
  const otherPartyName = viewerRole === 'agent' ? booking.customerName : booking.agentName;
  const venueLabel = formatVenueTypeLabel(booking.addressType);

  const handleConfirmSos = async () => {
    setSendingSos(true);
    const coords = await getQuickCoords(2800);
    if (coords) setLastCoords(coords);

    const res = await dispatchSafetySos({
      bookingId: booking.id,
      mode: 'sos_emergency',
      lat: coords?.lat,
      lng: coords?.lng,
      notes: sosNote.trim() || `${viewerRole === 'agent' ? 'Specialist' : 'Client'} triggered Emergency SOS during active visit.`,
    });

    setSendingSos(false);
    if (!res.success) {
      showSnackbar(res.error || 'Could not reach our safety team — please call 112 immediately.', 'error', {
        persistent: true,
      });
      return;
    }

    setConfirmStep('sent');
    showSnackbar('Emergency SOS sent to Everything Beauty Safety Team.', 'success');
    onSosDispatched?.();
  };

  const handleSaveTrustedContact = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPhone = contactPhone.replace(/\D/g, '').slice(0, 11);
    if (!contactName.trim() || !isValidNigerianPhone11(cleanPhone)) {
      showSnackbar('Enter your trusted contact name and a valid 11-digit Nigerian phone number.', 'error');
      return;
    }
    setSavingContact(true);
    const res = await saveProfileSafetyInfo(userId, {
      emergencyContactName: contactName.trim(),
      emergencyContactPhone: cleanPhone,
      emergencyContactRelationship: contactRelation.trim() || 'Trusted Contact',
    });
    setSavingContact(false);
    if (!res.success) {
      showSnackbar(res.error || 'Could not save your trusted contact right now.', 'error');
      return;
    }
    showSnackbar('Trusted contact saved for quick safety sharing.', 'success');
    setShowAddContact(false);
    await onTrustedContactSaved?.();
  };

  const openTrustedContactShare = (urgent: boolean) => {
    const phone = trustedContact?.phone || contactPhone;
    if (!phone) return;
    const shareLat = lastCoords?.lat ?? booking.bookingLat;
    const shareLng = lastCoords?.lng ?? booking.bookingLng;
    const url = buildEmergencyContactShareUrl({
      emergencyPhone: phone,
      isUrgentSos: urgent,
      serviceName: booking.serviceName,
      otherPartyName,
      venueLabel,
      address: booking.address || booking.bookingCity || 'Lagos / Ibadan',
      bookingRef: `EB-${booking.id.slice(0, 8).toUpperCase()}`,
      mapsUrl:
        typeof shareLat === 'number' && typeof shareLng === 'number'
          ? `https://maps.google.com/?q=${shareLat},${shareLng}`
          : undefined,
    });
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="safety-shield-heading"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => !sendingSos && onClose()}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.98 }}
            transition={IOS_SPRING}
            className="relative w-full sm:max-w-md bg-white dark:bg-[#141418] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            {/* Mobile grab bar */}
            <div className="sm:hidden flex justify-center pt-3 pb-1">
              <div className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/15" />
            </div>

            {/* Header */}
            <div className="px-6 pt-4 pb-4 flex items-start justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id="safety-shield-heading"
                    className="text-lg font-bold text-[#191817] dark:text-white leading-tight"
                  >
                    Safety Shield
                  </h3>
                  <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] mt-0.5 truncate">
                    {booking.serviceName} · {otherPartyName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => !sendingSos && onClose()}
                aria-label="Close Safety Shield"
                className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6C68] dark:text-[#A09EAE] hover:text-[#191817] dark:hover:text-white flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="px-6 py-5 overflow-y-auto divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              {/* Section 1: 2-Step Emergency SOS */}
              <div className="pb-5 space-y-3">
                <AnimatePresence mode="wait">
                  {confirmStep === 'idle' && (
                    <motion.div
                      key="sos-idle"
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -6 }}
                      transition={{ duration: 0.18 }}
                      className="space-y-3"
                    >
                      <p className="text-sm text-[#4F4A59] dark:text-[#C5C0D2] leading-relaxed">
                        Feeling unsafe or facing an emergency? Alert our safety team immediately with your live GPS and full booking record.
                      </p>
                      <input
                        type="text"
                        value={sosNote}
                        onChange={(e) => setSosNote(e.target.value)}
                        placeholder="Optional short note (e.g. Need immediate help at gate)"
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white placeholder:text-[#8E8C99] outline-none focus:ring-2 focus:ring-rose-500/60"
                      />
                      <button
                        type="button"
                        onClick={() => setConfirmStep('confirm')}
                        className="w-full min-h-[48px] py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer shadow-lg shadow-rose-600/20"
                      >
                        <AlertTriangle className="w-4 h-4 shrink-0" />
                        <span>Trigger Emergency SOS</span>
                      </button>
                    </motion.div>
                  )}

                  {confirmStep === 'confirm' && (
                    <motion.div
                      key="sos-confirm"
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.97 }}
                      transition={IOS_SPRING}
                      className="p-4 rounded-2xl bg-rose-500/10 border border-rose-500/25 space-y-3"
                    >
                      <p className="text-sm font-bold text-[#191817] dark:text-white">
                        Are you sure you want to send an Emergency SOS?
                      </p>
                      <p className="text-xs text-[#5E566B] dark:text-[#C5C0D2] leading-relaxed">
                        We will immediately log your GPS coordinates, freeze this visit, and send a priority dossier to our safety response team.
                      </p>
                      <div className="flex items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          disabled={sendingSos}
                          onClick={() => setConfirmStep('idle')}
                          className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-white dark:bg-[#22222A] border border-black/10 dark:border-white/10 text-xs font-bold text-[#191817] dark:text-white active:scale-95 transition-all cursor-pointer"
                        >
                          Go Back
                        </button>
                        <button
                          type="button"
                          disabled={sendingSos}
                          onClick={() => void handleConfirmSos()}
                          className="flex-1 min-h-[44px] py-2.5 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all cursor-pointer disabled:opacity-60"
                        >
                          {sendingSos ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>Sending...</span>
                            </>
                          ) : (
                            <span>Yes, Send SOS</span>
                          )}
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {confirmStep === 'sent' && (
                    <motion.div
                      key="sos-sent"
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={IOS_SPRING}
                      className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/25 space-y-2.5"
                    >
                      <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 font-bold text-sm">
                        <CheckCircle2 className="w-5 h-5 shrink-0" />
                        <span>Safety Team Alerted</span>
                      </div>
                      <p className="text-xs text-[#4F4A59] dark:text-[#C5C0D2] leading-relaxed">
                        Your live location and full booking dossier have been logged and emailed to our emergency desk. If you are in immediate physical danger, call 112 now.
                      </p>
                      {hasTrustedContact && (
                        <button
                          type="button"
                          onClick={() => openTrustedContactShare(true)}
                          className="w-full min-h-[44px] py-2.5 px-3.5 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-95 transition-all cursor-pointer"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          <span>Alert {trustedContact?.name || 'Trusted Contact'} on WhatsApp</span>
                        </button>
                      )}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Section 2: Direct Emergency Hotlines (Max 2 buttons per row) */}
              <div className="py-4 space-y-2.5">
                <p className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2]">
                  Direct emergency response
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  <a
                    href="tel:112"
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] hover:bg-[#EAEAE4] dark:hover:bg-[#262630] text-[#191817] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Call 112 (NG)</span>
                  </a>
                  <a
                    href="tel:767"
                    className="min-h-[44px] py-2.5 px-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] hover:bg-[#EAEAE4] dark:hover:bg-[#262630] text-[#191817] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-all"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
                    <span>Call 767 (Lagos)</span>
                  </a>
                </div>
              </div>

              {/* Section 3: Trusted Contact Sharing (Uber-style) */}
              <div className="pt-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <ShieldCheck className="w-4 h-4 text-brand-interactive shrink-0" />
                    <span className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2]">
                      Trusted contact
                    </span>
                  </div>
                  {hasTrustedContact && !showAddContact && (
                    <button
                      type="button"
                      onClick={() => setShowAddContact(true)}
                      className="text-xs font-semibold text-brand-interactive hover:underline cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>

                {hasTrustedContact && !showAddContact ? (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#4F4A59] dark:text-[#B5B0C4]">
                      Share this visit&apos;s address, venue ({venueLabel}), and live map pin with{' '}
                      <strong className="text-[#191817] dark:text-white">
                        {trustedContact?.name || 'your trusted contact'}
                      </strong>{' '}
                      in one tap.
                    </p>
                    <button
                      type="button"
                      onClick={() => openTrustedContactShare(false)}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-brand-interactive/12 hover:bg-brand-interactive hover:text-white text-brand-interactive text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Share Live Visit on WhatsApp</span>
                    </button>
                  </div>
                ) : !showAddContact ? (
                  <div className="space-y-2.5">
                    <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] leading-relaxed">
                      Add one trusted friend or family member so you can share your live appointment status in a single tap.
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowAddContact(true)}
                      className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-[#191817] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5 text-brand-interactive" />
                      <span>Add Trusted Contact</span>
                    </button>
                  </div>
                ) : (
                  <form onSubmit={(e) => void handleSaveTrustedContact(e)} className="space-y-2.5">
                    <input
                      type="text"
                      required
                      placeholder="Full name (e.g. Tunde Okafor)"
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-xs sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="tel"
                        inputMode="numeric"
                        required
                        maxLength={11}
                        placeholder="08012345678"
                        value={contactPhone}
                        onChange={(e) => setContactPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-xs sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive tabular-nums"
                      />
                      <input
                        type="text"
                        placeholder="Relationship (e.g. Sister)"
                        value={contactRelation}
                        onChange={(e) => setContactRelation(e.target.value)}
                        className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-xs sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddContact(false)}
                        className="flex-1 py-2.5 rounded-xl bg-[#F4F4F0] dark:bg-[#22222A] text-xs font-bold text-[#6E6C68] dark:text-[#A09EAE] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={savingContact}
                        className="flex-1 py-2.5 rounded-xl bg-brand-interactive text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {savingContact ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <span>Save Contact</span>}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default SafetySosDrawer;
