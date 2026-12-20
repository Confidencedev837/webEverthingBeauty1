import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Camera,
  FileCheck2,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  UserCheck,
  Upload,
} from 'lucide-react';
import { SpecialistIdType, SpecialistVerificationRecord } from '../../types';
import {
  isValidNigerianPhone11,
  saveProfileSafetyInfo,
  submitSpecialistVerification,
  uploadPrivateKycDocument,
  validateAdultDob,
} from '../../services/safetyService';
import DobInput from '../DobInput';
import { useSnackbar } from '../Snackbar';

interface SpecialistSafetyVerificationProps {
  isOpen: boolean;
  onClose: () => void;
  userId: string;
  specialistPhone?: string;
  existingDob?: string;
  existingEmergencyContact?: {
    name?: string;
    phone?: string;
    relationship?: string;
  };
  existingVerification?: SpecialistVerificationRecord | null;
  onSubmitted: () => Promise<void> | void;
}

const IOS_SPRING = { type: 'spring' as const, stiffness: 360, damping: 30, mass: 0.85 };

const ID_OPTIONS: Array<{ id: SpecialistIdType; label: string; note: string }> = [
  { id: 'nin_slip', label: 'NIN Slip / Card', note: 'National Identity Number' },
  { id: 'drivers_license', label: "Driver's License", note: 'Valid FRSC card' },
  { id: 'voters_card', label: "Voter's Card", note: 'Permanent Voter Card' },
  { id: 'intl_passport', label: 'Intl Passport', note: 'Nigerian passport bio page' },
];

const ProgressRing: React.FC<{ pct: number }> = ({ pct }) => {
  const r = 13;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  return (
    <div className="inline-flex items-center gap-2">
      <svg className="w-7 h-7 -rotate-90" viewBox="0 0 32 32" aria-hidden="true">
        <circle
          cx="16"
          cy="16"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          className="text-black/10 dark:text-white/10"
        />
        <circle
          cx="16"
          cy="16"
          r={r}
          fill="none"
          stroke="#6C35A6"
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.35s ease' }}
        />
      </svg>
      <span className="text-xs font-bold text-[#191817] dark:text-white tabular-nums">{pct}%</span>
    </div>
  );
};

const SpecialistSafetyVerification: React.FC<SpecialistSafetyVerificationProps> = ({
  isOpen,
  onClose,
  userId,
  specialistPhone,
  existingDob,
  existingEmergencyContact,
  existingVerification,
  onSubmitted,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const { showSnackbar } = useSnackbar();

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [idType, setIdType] = useState<SpecialistIdType>(existingVerification?.idType || 'nin_slip');
  const [idPath, setIdPath] = useState<string>(existingVerification?.idDocumentPath || '');
  const [selfiePath, setSelfiePath] = useState<string>(existingVerification?.liveSelfiePath || '');
  const [idFileName, setIdFileName] = useState<string>(existingVerification?.idDocumentPath ? 'Government ID uploaded' : '');
  const [selfieFileName, setSelfieFileName] = useState<string>(existingVerification?.liveSelfiePath ? 'Live selfie uploaded' : '');
  const [uploadingKind, setUploadingKind] = useState<'id' | 'selfie' | null>(null);

  const [emergencyName, setEmergencyName] = useState(existingEmergencyContact?.name || '');
  const [emergencyPhone, setEmergencyPhone] = useState(existingEmergencyContact?.phone || '');
  const [emergencyRelation, setEmergencyRelation] = useState(existingEmergencyContact?.relationship || '');

  const [guarantorName, setGuarantorName] = useState(existingVerification?.guarantorName || '');
  const [guarantorPhone, setGuarantorPhone] = useState(existingVerification?.guarantorPhone || '');
  const [guarantorRelation, setGuarantorRelation] = useState(existingVerification?.guarantorRelationship || '');
  const [guarantorAddress, setGuarantorAddress] = useState(existingVerification?.guarantorAddress || '');
  const [dob, setDob] = useState(existingDob || '');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setStep(1);
      setIdType(existingVerification?.idType || 'nin_slip');
      setIdPath(existingVerification?.idDocumentPath || '');
      setSelfiePath(existingVerification?.liveSelfiePath || '');
      setIdFileName(existingVerification?.idDocumentPath ? 'Government ID on file' : '');
      setSelfieFileName(existingVerification?.liveSelfiePath ? 'Live selfie on file' : '');
      setEmergencyName(existingEmergencyContact?.name || '');
      setEmergencyPhone(existingEmergencyContact?.phone || '');
      setEmergencyRelation(existingEmergencyContact?.relationship || '');
      setGuarantorName(existingVerification?.guarantorName || '');
      setGuarantorPhone(existingVerification?.guarantorPhone || '');
      setGuarantorRelation(existingVerification?.guarantorRelationship || '');
      setGuarantorAddress(existingVerification?.guarantorAddress || '');
      setDob(existingDob || '');
    }
  }, [isOpen, existingVerification, existingEmergencyContact, existingDob]);

  const handleUploadFile = async (kind: 'id' | 'selfie', file?: File | null) => {
    if (!file) return;
    setUploadingKind(kind);
    const res = await uploadPrivateKycDocument(
      userId,
      file,
      kind === 'id' ? 'id_document' : 'live_selfie'
    );
    setUploadingKind(null);
    if (!res.path) {
      showSnackbar(res.error || 'Could not upload that photo. Please try a clearer JPG or PNG under 8 MB.', 'error');
      return;
    }
    if (kind === 'id') {
      setIdPath(res.path);
      setIdFileName(file.name);
      showSnackbar('Government ID uploaded privately.', 'success');
    } else {
      setSelfiePath(res.path);
      setSelfieFileName(file.name);
      showSnackbar('Live selfie uploaded privately.', 'success');
    }
  };

  const handleContinueToStep2 = () => {
    if (!idPath) {
      showSnackbar('Upload a clear photo of your Government ID to continue.', 'error');
      return;
    }
    if (!selfiePath) {
      showSnackbar('Take or upload a clear live selfie so our team can match your face to your ID.', 'error');
      return;
    }
    setStep(2);
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmerg = emergencyPhone.replace(/\D/g, '').slice(0, 11);
    const cleanGuar = guarantorPhone.replace(/\D/g, '').slice(0, 11);
    const cleanOwn = (specialistPhone || '').replace(/\D/g, '').slice(-10);

    if (!emergencyName.trim() || !isValidNigerianPhone11(cleanEmerg)) {
      showSnackbar('Enter your emergency contact name and a valid 11-digit Nigerian phone number.', 'error');
      return;
    }
    if (!guarantorName.trim() || !isValidNigerianPhone11(cleanGuar)) {
      showSnackbar('Enter your guarantor full name and a valid 11-digit Nigerian phone number.', 'error');
      return;
    }
    if (cleanOwn && cleanGuar.endsWith(cleanOwn)) {
      showSnackbar('Your guarantor phone number must belong to someone else, not your own number.', 'error');
      return;
    }
    if (guarantorAddress.trim().length < 6) {
      showSnackbar('Enter your guarantor area and street address in Lagos or Ibadan.', 'error');
      return;
    }

    if (!existingDob) {
      const dobCheck = validateAdultDob(dob);
      if (!dobCheck.valid) {
        showSnackbar(dobCheck.error || 'Confirm your date of birth (18+) to complete verification.', 'error');
        return;
      }
    }

    setSubmitting(true);

    // 1. Save Emergency Contact (+ DOB if not yet saved) on profile
    const profileRes = await saveProfileSafetyInfo(userId, {
      ...(existingDob ? {} : { dateOfBirth: dob }),
      emergencyContactName: emergencyName.trim(),
      emergencyContactPhone: cleanEmerg,
      emergencyContactRelationship: emergencyRelation.trim() || 'Emergency Contact',
    });

    if (!profileRes.success) {
      setSubmitting(false);
      showSnackbar(profileRes.error || 'Could not save your emergency contact right now.', 'error');
      return;
    }

    // 2. Submit private KYC + Guarantor record (automatically alerts Admin Dashboard & company email)
    const kycRes = await submitSpecialistVerification({
      agentId: userId,
      idType,
      idDocumentPath: idPath,
      liveSelfiePath: selfiePath,
      guarantorName: guarantorName.trim(),
      guarantorPhone: cleanGuar,
      guarantorRelationship: guarantorRelation.trim() || 'Guarantor',
      guarantorAddress: guarantorAddress.trim(),
    });

    setSubmitting(false);
    if (!kycRes.success) {
      showSnackbar(kycRes.error || 'Could not submit your verification details. Please retry.', 'error');
      return;
    }

    setStep(3);
    showSnackbar('Safety verification submitted for review.', 'success');
    await onSubmitted();
  };

  const progressPct = step === 1 ? 35 : step === 2 ? 75 : 100;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="specialist-kyc-heading"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !submitting && onClose()}
            className="absolute inset-0 bg-black/65 backdrop-blur-sm"
          />

          <motion.div
            initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 36, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 30, scale: 0.98 }}
            transition={IOS_SPRING}
            className="relative w-full sm:max-w-lg bg-white dark:bg-[#141418] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[92vh] flex flex-col"
          >
            {/* Header */}
            <div className="px-6 pt-5 pb-4 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08]">
              <div className="min-w-0">
                <h3
                  id="specialist-kyc-heading"
                  className="text-lg font-bold text-[#191817] dark:text-white leading-tight"
                >
                  Specialist Safety Verification
                </h3>
                <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] mt-0.5">
                  {step === 1
                    ? 'Private ID & live face match'
                    : step === 2
                      ? 'Emergency contact & guarantor'
                      : 'Submitted for review'}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <ProgressRing pct={progressPct} />
                <button
                  type="button"
                  onClick={() => !submitting && onClose()}
                  aria-label="Close Safety Verification"
                  className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6C68] dark:text-[#A09EAE] hover:text-[#191817] dark:hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Body */}
            <div className="px-6 py-5 overflow-y-auto">
              <AnimatePresence mode="wait">
                {step === 1 && (
                  <motion.div
                    key="kyc-step-1"
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: -12 }}
                    transition={IOS_SPRING}
                    className="space-y-5"
                  >
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block">
                        Select your government ID<span className="text-rose-500 ml-0.5">*</span>
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        {ID_OPTIONS.map((opt) => {
                          const active = idType === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => setIdType(opt.id)}
                              className={`relative p-3 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer border ${
                                active
                                  ? 'border-brand-interactive bg-brand-interactive/10 dark:bg-brand-interactive/20'
                                  : 'border-transparent bg-[#F4F4F0] dark:bg-[#1E1E26] hover:border-black/10 dark:hover:border-white/15'
                              }`}
                            >
                              {active && (
                                <motion.span
                                  layoutId="kyc-id-selected"
                                  transition={IOS_SPRING}
                                  className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-brand-interactive text-white flex items-center justify-center"
                                >
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </motion.span>
                              )}
                              <p className="text-xs sm:text-sm font-bold text-[#191817] dark:text-white pr-4">
                                {opt.label}
                              </p>
                              <p className="text-[11px] text-[#6E6C68] dark:text-[#8E8C99] mt-0.5">
                                {opt.note}
                              </p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Two clean upload rows separated by hairline */}
                    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border-y border-black/[0.06] dark:border-white/[0.08]">
                      <div className="py-4 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                              idPath
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-brand-interactive/12 text-brand-interactive'
                            }`}
                          >
                            {idPath ? <FileCheck2 className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#191817] dark:text-white">
                              Clear photo of your ID
                            </p>
                            <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] truncate">
                              {idFileName || 'Make sure your name and photo are sharp'}
                            </p>
                          </div>
                        </div>
                        <label className="shrink-0 px-3.5 py-2 rounded-xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all">
                          {uploadingKind === 'id' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>{idPath ? 'Replace' : 'Upload ID'}</span>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            disabled={uploadingKind !== null}
                            onChange={(e) => void handleUploadFile('id', e.target.files?.[0])}
                            className="hidden"
                          />
                        </label>
                      </div>

                      <div className="py-4 flex items-center justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div
                            className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                              selfiePath
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-brand-interactive/12 text-brand-interactive'
                            }`}
                          >
                            {selfiePath ? <UserCheck className="w-5 h-5" /> : <Camera className="w-5 h-5" />}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#191817] dark:text-white">
                              Live selfie (real photo)
                            </p>
                            <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] truncate">
                              {selfieFileName || 'Good lighting, no sunglasses or AI filters'}
                            </p>
                          </div>
                        </div>
                        <label className="shrink-0 px-3.5 py-2 rounded-xl bg-brand-interactive text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all">
                          {uploadingKind === 'selfie' ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <span>{selfiePath ? 'Retake' : 'Take Selfie'}</span>
                          )}
                          <input
                            type="file"
                            accept="image/*"
                            capture="user"
                            disabled={uploadingKind !== null}
                            onChange={(e) => void handleUploadFile('selfie', e.target.files?.[0])}
                            className="hidden"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex items-start gap-2.5 text-xs text-[#6E6C68] dark:text-[#9694A2] leading-relaxed">
                      <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <span>
                        Stored in a private encrypted vault. Clients never see your ID — only our internal verification team reviews it once.
                      </span>
                    </div>

                    <button
                      type="button"
                      onClick={handleContinueToStep2}
                      disabled={uploadingKind !== null}
                      className="w-full min-h-[48px] py-3.5 rounded-2xl bg-brand-interactive text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#5B2A90] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
                    >
                      <span>Continue to Safety Contacts</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  </motion.div>
                )}

                {step === 2 && (
                  <motion.form
                    key="kyc-step-2"
                    onSubmit={(e) => void handleSubmitAll(e)}
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, x: 12 }}
                    transition={IOS_SPRING}
                    className="space-y-5"
                  >
                    {/* Emergency Contact */}
                    <div className="space-y-3">
                      <div>
                        <p className="text-sm font-bold text-[#191817] dark:text-white">
                          Your emergency contact<span className="text-rose-500 ml-0.5">*</span>
                        </p>
                        <p className="text-xs text-[#6E6C68] dark:text-[#9694A2]">
                          The trusted person you can share live visit check-ins with in one tap.
                        </p>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Full name (e.g. Chidinma Okafor)"
                        value={emergencyName}
                        onChange={(e) => setEmergencyName(e.target.value)}
                        className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                      />
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={11}
                          placeholder="08012345678"
                          value={emergencyPhone}
                          onChange={(e) => setEmergencyPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                          className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive tabular-nums"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Relationship (e.g. Sister)"
                          value={emergencyRelation}
                          onChange={(e) => setEmergencyRelation(e.target.value)}
                          className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                        />
                      </div>
                    </div>

                    <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-4 space-y-3">
                      <div>
                        <p className="text-sm font-bold text-[#191817] dark:text-white">
                          Your guarantor<span className="text-rose-500 ml-0.5">*</span>
                        </p>
                        <p className="text-xs text-[#6E6C68] dark:text-[#9694A2]">
                          Someone in Lagos or Ibadan who can vouch for you. Our team may place a short confirmation call.
                        </p>
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Guarantor full name"
                        value={guarantorName}
                        onChange={(e) => setGuarantorName(e.target.value)}
                        className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                      />
                      <div className="grid grid-cols-2 gap-2.5">
                        <input
                          type="tel"
                          inputMode="numeric"
                          required
                          maxLength={11}
                          placeholder="08012345678"
                          value={guarantorPhone}
                          onChange={(e) => setGuarantorPhone(e.target.value.replace(/\D/g, '').slice(0, 11))}
                          className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive tabular-nums"
                        />
                        <input
                          type="text"
                          required
                          placeholder="Relationship (e.g. Uncle)"
                          value={guarantorRelation}
                          onChange={(e) => setGuarantorRelation(e.target.value)}
                          className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                        />
                      </div>
                      <input
                        type="text"
                        required
                        placeholder="Guarantor street & area (e.g. 12 Allen Ave, Ikeja, Lagos)"
                        value={guarantorAddress}
                        onChange={(e) => setGuarantorAddress(e.target.value)}
                        className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                      />
                    </div>

                    {!existingDob && (
                      <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-4">
                        <DobInput
                          compact
                          value={dob}
                          onChange={setDob}
                          label="Your date of birth (18+ required)"
                          helperText="Confirmed once for your verification record."
                        />
                      </div>
                    )}

                    {/* Max 2 buttons on row */}
                    <div className="flex items-center gap-2.5 pt-2">
                      <button
                        type="button"
                        disabled={submitting}
                        onClick={() => setStep(1)}
                        className="px-4 min-h-[48px] rounded-2xl bg-[#F4F4F0] dark:bg-[#22222A] text-sm font-bold text-[#191817] dark:text-white inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4" />
                        <span>Back</span>
                      </button>
                      <button
                        type="submit"
                        disabled={submitting}
                        className="flex-1 min-h-[48px] py-3.5 px-4 rounded-2xl bg-brand-interactive hover:bg-[#5B2A90] text-white font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                      >
                        {submitting ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Submitting...</span>
                          </>
                        ) : (
                          <>
                            <ShieldCheck className="w-4 h-4" />
                            <span>Submit Verification</span>
                          </>
                        )}
                      </button>
                    </div>
                  </motion.form>
                )}

                {step === 3 && (
                  <motion.div
                    key="kyc-step-3"
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, scale: 0.96 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={IOS_SPRING}
                    className="py-6 text-center space-y-4"
                  >
                    <div className="w-16 h-16 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 mx-auto flex items-center justify-center">
                      <CheckCircle2 className="w-8 h-8" />
                    </div>
                    <div className="space-y-1.5">
                      <h4 className="text-xl font-bold text-[#191817] dark:text-white">
                        Safety Verification Received
                      </h4>
                      <p className="text-sm text-[#6E6C68] dark:text-[#9694A2] max-w-sm mx-auto leading-relaxed">
                        Our team will review your ID, selfie, and guarantor details shortly. Your emergency contact is already active for 1-tap visit sharing.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onClose}
                      className="w-full min-h-[48px] py-3.5 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm active:scale-[0.98] transition-all cursor-pointer"
                    >
                      Done
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};

export default SpecialistSafetyVerification;
