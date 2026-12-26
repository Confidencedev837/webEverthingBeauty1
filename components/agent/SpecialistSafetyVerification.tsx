import React, { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ShieldCheck,
  Camera,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  CheckCircle2,
  Loader2,
  Lock,
  Upload,
  AlertCircle,
  Eye,
  Info,
} from 'lucide-react';
import { SpecialistIdType, SpecialistVerificationRecord } from '../../types';
import {
  compressImageForKycCheck,
  getPrivateKycSignedUrl,
  isValidNigerianPhone11,
  saveProfileSafetyInfo,
  submitSpecialistVerification,
  uploadPrivateKycDocument,
  validateAdultDob,
  validateKycImageFile,
  verifyKycPhotoBeforeUpload,
} from '../../services/safetyService';
import DobInput from '../DobInput';
import OriginMorphModal from '../motion/OriginMorphModal';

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

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const ProgressRing: React.FC<{ pct: number }> = ({ pct }) => {
  const r = 13;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;
  const strokeColor = pct >= 100 ? '#10B981' : pct >= 70 ? '#F59E0B' : '#6C35A6';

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
          stroke={strokeColor}
          strokeWidth="3"
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: 'stroke-dashoffset 0.35s ease, stroke 0.35s ease' }}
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
  const bodyScrollRef = useRef<HTMLDivElement | null>(null);
  const localObjectUrlsRef = useRef<{ id?: string; selfie?: string }>({});
  const verifiedIdSampleRef = useRef<{ base64: string; mimeType: string } | null>(null);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [idType, setIdType] = useState<SpecialistIdType>(existingVerification?.idType || 'nin_slip');
  const [idPath, setIdPath] = useState<string>(existingVerification?.idDocumentPath || '');
  const [selfiePath, setSelfiePath] = useState<string>(existingVerification?.liveSelfiePath || '');
  const [idPreviewUrl, setIdPreviewUrl] = useState<string | null>(null);
  const [selfiePreviewUrl, setSelfiePreviewUrl] = useState<string | null>(null);
  const [idSizeBytes, setIdSizeBytes] = useState<number | null>(null);
  const [selfieSizeBytes, setSelfieSizeBytes] = useState<number | null>(null);
  const [idFingerprint, setIdFingerprint] = useState<string | null>(null);
  const [selfieFingerprint, setSelfieFingerprint] = useState<string | null>(null);
  const [idApprovedLabel, setIdApprovedLabel] = useState<string | null>(null);
  const [selfieApprovedLabel, setSelfieApprovedLabel] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'id' | 'selfie' | null>(null);
  const [uploadStage, setUploadStage] = useState<'checking' | 'saving' | null>(null);
  const [inspectPhoto, setInspectPhoto] = useState<{ label: string; url: string; circular?: boolean } | null>(null);

  // Inline feedback directly on the card — never buried behind a modal z-layer
  const [idError, setIdError] = useState<string | null>(null);
  const [selfieError, setSelfieError] = useState<string | null>(null);
  const [step1Error, setStep1Error] = useState<string | null>(null);
  const [step2Error, setStep2Error] = useState<string | null>(null);

  const [emergencyName, setEmergencyName] = useState(existingEmergencyContact?.name || '');
  const [emergencyPhone, setEmergencyPhone] = useState(existingEmergencyContact?.phone || '');
  const [emergencyRelation, setEmergencyRelation] = useState(existingEmergencyContact?.relationship || '');

  const [guarantorName, setGuarantorName] = useState(existingVerification?.guarantorName || '');
  const [guarantorPhone, setGuarantorPhone] = useState(existingVerification?.guarantorPhone || '');
  const [guarantorRelation, setGuarantorRelation] = useState(existingVerification?.guarantorRelationship || '');
  const [guarantorAddress, setGuarantorAddress] = useState(existingVerification?.guarantorAddress || '');
  const [dob, setDob] = useState(existingDob || '');
  const [submitting, setSubmitting] = useState(false);

  const revokeLocalUrl = (kind: 'id' | 'selfie') => {
    const existing = localObjectUrlsRef.current[kind];
    if (existing) {
      URL.revokeObjectURL(existing);
      delete localObjectUrlsRef.current[kind];
    }
  };

  useEffect(() => {
    return () => {
      revokeLocalUrl('id');
      revokeLocalUrl('selfie');
    };
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    setStep(1);
    setIdType(existingVerification?.idType || 'nin_slip');
    setIdPath(existingVerification?.idDocumentPath || '');
    setSelfiePath(existingVerification?.liveSelfiePath || '');
    setIdSizeBytes(null);
    setSelfieSizeBytes(null);
    setIdFingerprint(null);
    setSelfieFingerprint(null);
    setIdApprovedLabel(null);
    setSelfieApprovedLabel(null);
    setUploadStage(null);
    verifiedIdSampleRef.current = null;
    setIdError(null);
    setSelfieError(null);
    setStep1Error(null);
    setStep2Error(null);
    setInspectPhoto(null);

    revokeLocalUrl('id');
    revokeLocalUrl('selfie');
    setIdPreviewUrl(null);
    setSelfiePreviewUrl(null);

    setEmergencyName(existingEmergencyContact?.name || '');
    setEmergencyPhone(existingEmergencyContact?.phone || '');
    setEmergencyRelation(existingEmergencyContact?.relationship || '');
    setGuarantorName(existingVerification?.guarantorName || '');
    setGuarantorPhone(existingVerification?.guarantorPhone || '');
    setGuarantorRelation(existingVerification?.guarantorRelationship || '');
    setGuarantorAddress(existingVerification?.guarantorAddress || '');
    setDob(existingDob || '');

    // Load temporary signed previews if this specialist already uploaded files earlier
    const loadExistingPreviews = async () => {
      const [signedId, signedSelfie] = await Promise.all([
        existingVerification?.idDocumentPath
          ? getPrivateKycSignedUrl(existingVerification.idDocumentPath)
          : Promise.resolve(null),
        existingVerification?.liveSelfiePath
          ? getPrivateKycSignedUrl(existingVerification.liveSelfiePath)
          : Promise.resolve(null),
      ]);
      if (cancelled) return;
      if (signedId) setIdPreviewUrl(signedId);
      if (signedSelfie) setSelfiePreviewUrl(signedSelfie);
    };

    if (existingVerification?.idDocumentPath || existingVerification?.liveSelfiePath) {
      void loadExistingPreviews();
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, existingVerification, existingEmergencyContact, existingDob]);

  useEffect(() => {
    bodyScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [step]);

  const handleUploadFile = async (kind: 'id' | 'selfie', file?: File | null) => {
    if (!file) return;

    // Clear previous errors for this row right away
    setStep1Error(null);
    if (kind === 'id') {
      setIdError(null);
    } else {
      setSelfieError(null);
    }

    // 1. Validate real image magic bytes, file size, resolution, and content fingerprint
    const validation = await validateKycImageFile(file);
    if (!validation.valid) {
      const msg = validation.error || 'Please pick a clear JPG or PNG photo under 8 MB.';
      if (kind === 'id') setIdError(msg);
      else setSelfieError(msg);
      return;
    }

    // 2. Block uploading the exact same image for both Government ID and Live Selfie
    if (kind === 'id' && selfieFingerprint && validation.fingerprint === selfieFingerprint) {
      setIdError('That is the same photo as your selfie. Please upload a separate photo of your Government ID.');
      return;
    }
    if (kind === 'selfie' && idFingerprint && validation.fingerprint === idFingerprint) {
      setSelfieError('That is the same photo as your ID. Please take a separate live selfie of your face.');
      return;
    }

    // 3. Run real AI vision screening BEFORE uploading a single byte to Supabase Storage
    setUploadingKind(kind);
    setUploadStage('checking');

    const compressed = await compressImageForKycCheck(file);
    if (!compressed) {
      setUploadingKind(null);
      setUploadStage(null);
      const errMsg = 'Could not read that photo. Please pick a clearer JPG or PNG image.';
      if (kind === 'id') setIdError(errMsg);
      else setSelfieError(errMsg);
      return;
    }

    const aiCheck = await verifyKycPhotoBeforeUpload({
      kind: kind === 'id' ? 'id_document' : 'live_selfie',
      ...(kind === 'id' ? { idType } : {}),
      imageBase64: compressed.base64,
      mimeType: compressed.mimeType,
      ...(kind === 'selfie' && verifiedIdSampleRef.current
        ? {
          referenceIdBase64: verifiedIdSampleRef.current.base64,
          referenceIdMimeType: verifiedIdSampleRef.current.mimeType,
        }
        : {}),
    });

    // Hard gate: if the photo is NOT a valid Government ID or NOT a real live selfie,
    // stop immediately so 0 bytes touch Supabase Storage!
    if (!aiCheck.approved) {
      setUploadingKind(null);
      setUploadStage(null);
      if (kind === 'id') {
        setIdError(aiCheck.reason);
      } else {
        setSelfieError(aiCheck.reason);
      }
      return;
    }

    // 4. Approved! Now upload privately and clean up any previous replaced file
    setUploadStage('saving');
    const objectUrl = URL.createObjectURL(file);
    const previousUrl = kind === 'id' ? idPreviewUrl : selfiePreviewUrl;
    const previousPath = kind === 'id' ? idPath : selfiePath;

    const res = await uploadPrivateKycDocument(
      userId,
      file,
      kind === 'id' ? 'id_document' : 'live_selfie',
      previousPath
    );
    setUploadingKind(null);
    setUploadStage(null);

    if (!res.path) {
      URL.revokeObjectURL(objectUrl);
      const errMsg = res.error || 'Could not save that photo right now. Please try again.';
      if (kind === 'id') {
        setIdError(errMsg);
        setIdPreviewUrl(previousUrl);
      } else {
        setSelfieError(errMsg);
        setSelfiePreviewUrl(previousUrl);
      }
      return;
    }

    revokeLocalUrl(kind);
    localObjectUrlsRef.current[kind] = objectUrl;

    if (kind === 'id') {
      verifiedIdSampleRef.current = compressed;
      setIdPath(res.path);
      setIdPreviewUrl(objectUrl);
      setIdSizeBytes(validation.sizeBytes ?? file.size);
      setIdFingerprint(validation.fingerprint ?? null);
      setIdApprovedLabel(aiCheck.badgeLabel || 'Government ID approved');
      setIdError(null);
    } else {
      setSelfiePath(res.path);
      setSelfiePreviewUrl(objectUrl);
      setSelfieSizeBytes(validation.sizeBytes ?? file.size);
      setSelfieFingerprint(validation.fingerprint ?? null);
      setSelfieApprovedLabel(aiCheck.badgeLabel || 'Live selfie approved');
      setSelfieError(null);
    }
  };

  const handleContinueToStep2 = () => {
    setStep1Error(null);
    let blocked = false;
    if (!idPath) {
      setIdError('Upload a clear photo of your Government ID to continue.');
      blocked = true;
    }
    if (!selfiePath) {
      setSelfieError('Take or upload a clear live selfie so our team can match your face to your ID.');
      blocked = true;
    }
    if (blocked) {
      setStep1Error('Please upload both your Government ID and a live selfie before continuing.');
      return;
    }
    setStep(2);
  };

  const handleSubmitAll = async (e: React.FormEvent) => {
    e.preventDefault();
    setStep2Error(null);

    const cleanEmerg = emergencyPhone.replace(/\D/g, '').slice(0, 11);
    const cleanGuar = guarantorPhone.replace(/\D/g, '').slice(0, 11);
    const cleanOwn = (specialistPhone || '').replace(/\D/g, '').slice(-10);

    if (!emergencyName.trim() || !isValidNigerianPhone11(cleanEmerg)) {
      setStep2Error('Enter your emergency contact full name and a valid 11-digit Nigerian phone number (starting with 0).');
      return;
    }
    if (!guarantorName.trim() || !isValidNigerianPhone11(cleanGuar)) {
      setStep2Error('Enter your guarantor full name and a valid 11-digit Nigerian phone number (starting with 0).');
      return;
    }
    if (cleanOwn && cleanGuar.endsWith(cleanOwn)) {
      setStep2Error('Your guarantor phone number must belong to someone else, not your own number.');
      return;
    }
    if (guarantorAddress.trim().length < 6) {
      setStep2Error('Enter your guarantor street and area in Lagos or Ibadan.');
      return;
    }

    if (!existingDob) {
      const dobCheck = validateAdultDob(dob);
      if (!dobCheck.valid) {
        setStep2Error(dobCheck.error || 'Confirm your date of birth (18+) to complete verification.');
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
      setStep2Error(profileRes.error || 'Could not save your emergency contact right now. Please try again.');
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
      setStep2Error(kycRes.error || 'Could not submit your verification details right now. Please retry.');
      return;
    }

    setStep(3);
    await onSubmitted();
  };

  // Endowed progress starting at 35%, smoothly moving to 50% / 65% as each photo uploads
  const progressPct =
    step === 3
      ? 100
      : step === 2
        ? 80
        : 35 + (idPath ? 15 : 0) + (selfiePath ? 15 : 0);

  const wasPreviouslyRejected =
    existingVerification?.status === 'rejected' && Boolean(existingVerification?.adminNotes);

  return (
    <OriginMorphModal
      isOpen={isOpen}
      onClose={() => {
        if (!submitting && uploadingKind === null) onClose();
      }}
      placement="bottom-sheet"
      estimatedWidth={512}
      estimatedHeight={620}
      targetRadius={32}
      zIndexClass="z-[130]"
      disableBackdropClose={submitting || uploadingKind !== null}
      ariaLabelledBy="specialist-kyc-heading"
      surfaceClassName="w-full sm:max-w-lg bg-white dark:bg-[#141418] rounded-t-[2rem] sm:rounded-[2rem] border border-black/[0.08] dark:border-white/[0.1] shadow-2xl overflow-hidden max-h-[92%] flex flex-col"
    >
      {/* Mobile grabber bar */}
      <div className="sm:hidden pt-2.5 flex justify-center shrink-0">
        <span className="w-10 h-1 rounded-full bg-black/15 dark:bg-white/20" />
      </div>

      {/* Header */}
      <div className="shrink-0 px-6 pt-4 sm:pt-5 pb-4 flex items-center justify-between gap-3 border-b border-black/[0.06] dark:border-white/[0.08]">
        <div className="min-w-0">
          <h3
            id="specialist-kyc-heading"
            className="text-lg font-bold text-[#191817] dark:text-white leading-tight"
          >
            Beauty Agent Safety Verification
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
            onClick={() => !submitting && uploadingKind === null && onClose()}
            aria-label="Close Safety Verification"
            className="w-9 h-9 rounded-full bg-black/[0.05] dark:bg-white/[0.08] text-[#6E6C68] dark:text-[#A09EAE] hover:text-[#191817] dark:hover:text-white flex items-center justify-center active:scale-95 transition-all cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Scrollable Body (iOS Safari touch-scroll safe: flex-1 min-h-0 overscroll-contain touch-pan-y) */}
      <div
        ref={bodyScrollRef}
        data-lenis-prevent
        style={{ WebkitOverflowScrolling: 'touch' }}
        className="flex-1 min-h-0 px-6 py-5 overflow-y-auto overscroll-contain touch-pan-y"
      >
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
              {/* Show exact reason if admin previously declined their verification */}
              {wasPreviouslyRejected && (
                <div className="border-l-2 border-amber-500 pl-3.5 py-0.5 space-y-0.5">
                  <p className="text-xs font-bold text-amber-700 dark:text-amber-300">
                    What to update from our team
                  </p>
                  <p className="text-xs text-[#4A4640] dark:text-[#C8C4D4] leading-relaxed">
                    {existingVerification?.adminNotes}
                  </p>
                </div>
              )}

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
                        className={`relative p-3 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer border ${active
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

              {/* Two clean upload rows with live photo previews & inline error/upload states */}
              <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08] border-y border-black/[0.06] dark:border-white/[0.08]">
                {/* Row 1: Government ID */}
                <div className="py-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {idPath && idPreviewUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setInspectPhoto({ label: 'Your uploaded Government ID', url: idPreviewUrl })
                          }
                          aria-label="Preview uploaded Government ID"
                          className="relative w-14 h-11 rounded-xl overflow-hidden shrink-0 border border-emerald-500/50 bg-black/5 cursor-pointer group"
                        >
                          <img
                            src={idPreviewUrl}
                            alt="Uploaded Government ID preview"
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <Eye className="w-3.5 h-3.5" />
                          </span>
                          <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#141418]">
                            <Check className="w-2.5 h-2.5 stroke-[3]" />
                          </span>
                        </button>
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${idPath
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : idError
                                ? 'bg-rose-500/12 text-rose-500'
                                : 'bg-brand-interactive/12 text-brand-interactive'
                            }`}
                        >
                          {uploadingKind === 'id' ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                          ) : idPath ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Upload className="w-5 h-5" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#191817] dark:text-white">
                          Clear photo of your ID
                        </p>
                        {uploadingKind === 'id' ? (
                          <p className="text-xs font-medium text-brand-interactive">
                            {uploadStage === 'checking'
                              ? 'Checking if this is a real Government ID...'
                              : 'ID approved · Saving privately...'}
                          </p>
                        ) : idPath ? (
                          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                            <span>
                              {idApprovedLabel || 'Government ID uploaded'}
                              {idSizeBytes ? ` · ${formatFileSize(idSizeBytes)}` : ' · Ready for review'}
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-[#6E6C68] dark:text-[#9694A2]">
                            Full card visible, name & photo sharp
                          </p>
                        )}
                      </div>
                    </div>

                    <label className="shrink-0 min-h-[40px] px-4 py-2 rounded-full bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all">
                      {uploadingKind === 'id' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>{idPath ? 'Replace' : 'Upload ID'}</span>
                      )}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={uploadingKind !== null}
                        onChange={(e) => {
                          const picked = e.target.files?.[0];
                          e.target.value = '';
                          void handleUploadFile('id', picked);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {idError && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-start gap-1.5 leading-snug"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{idError}</span>
                    </p>
                  )}
                </div>

                {/* Row 2: Live Selfie */}
                <div className="py-4 space-y-2">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {selfiePath && selfiePreviewUrl ? (
                        <button
                          type="button"
                          onClick={() =>
                            setInspectPhoto({
                              label: 'Your live verification selfie',
                              url: selfiePreviewUrl,
                              circular: true,
                            })
                          }
                          aria-label="Preview uploaded live selfie"
                          className="relative w-12 h-12 rounded-full aspect-square overflow-hidden shrink-0 border-2 border-emerald-500/60 bg-black/5 cursor-pointer group"
                        >
                          <img
                            src={selfiePreviewUrl}
                            alt="Uploaded live selfie preview"
                            className="w-full h-full rounded-full aspect-square object-cover"
                          />
                          <span className="absolute inset-0 rounded-full bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                            <Eye className="w-3.5 h-3.5" />
                          </span>
                        </button>
                      ) : (
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 ${selfiePath
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                              : selfieError
                                ? 'bg-rose-500/12 text-rose-500'
                                : 'bg-brand-interactive/12 text-brand-interactive'
                            }`}
                        >
                          {uploadingKind === 'selfie' ? (
                            <Loader2 className="w-5 h-5 animate-spin" />
                          ) : selfiePath ? (
                            <CheckCircle2 className="w-5 h-5" />
                          ) : (
                            <Camera className="w-5 h-5" />
                          )}
                        </div>
                      )}

                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#191817] dark:text-white">
                          Live selfie (real photo)
                        </p>
                        {uploadingKind === 'selfie' ? (
                          <p className="text-xs font-medium text-brand-interactive">
                            {uploadStage === 'checking'
                              ? 'Checking live face photo...'
                              : 'Selfie approved · Saving privately...'}
                          </p>
                        ) : selfiePath ? (
                          <p className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1">
                            <Check className="w-3.5 h-3.5 stroke-[2.75]" />
                            <span>
                              {selfieApprovedLabel || 'Live selfie uploaded'}
                              {selfieSizeBytes ? ` · ${formatFileSize(selfieSizeBytes)}` : ' · Ready for review'}
                            </span>
                          </p>
                        ) : (
                          <p className="text-xs text-[#6E6C68] dark:text-[#9694A2]">
                            Clear face in good light, no filters
                          </p>
                        )}
                      </div>
                    </div>

                    <label className="shrink-0 min-h-[40px] px-4 py-2 rounded-full bg-brand-interactive text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-all">
                      {uploadingKind === 'selfie' ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <span>{selfiePath ? 'Retake' : 'Take Selfie'}</span>
                      )}
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="user"
                        disabled={uploadingKind !== null}
                        onChange={(e) => {
                          const picked = e.target.files?.[0];
                          e.target.value = '';
                          void handleUploadFile('selfie', picked);
                        }}
                        className="hidden"
                      />
                    </label>
                  </div>

                  {selfieError && (
                    <p
                      role="alert"
                      className="text-xs font-medium text-rose-600 dark:text-rose-400 flex items-start gap-1.5 leading-snug"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{selfieError}</span>
                    </p>
                  )}
                </div>
              </div>

              {/* Inline expanded photo check when tapping either thumbnail */}
              <AnimatePresence>
                {inspectPhoto && (
                  <motion.div
                    initial={{ opacity: 0, height: 0 }}
                    animate={{ opacity: 1, height: 'auto' }}
                    exit={{ opacity: 0, height: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="pt-1 pb-2 space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2]">
                          {inspectPhoto.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInspectPhoto(null)}
                          className="text-xs font-bold text-brand-interactive hover:underline cursor-pointer"
                        >
                          Hide Preview
                        </button>
                      </div>
                      <img
                        src={inspectPhoto.url}
                        alt={inspectPhoto.label}
                        className="w-full max-h-56 object-contain rounded-2xl bg-black/[0.04] dark:bg-white/[0.04]"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Calm privacy & human review assurance (unboxed) */}
              <div className="space-y-2.5 text-xs text-[#6E6C68] dark:text-[#9694A2] leading-relaxed">
                <div className="flex items-start gap-2.5">
                  <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    Stored privately for safety review only. Customers never see your ID — only our internal team checks it before approving your studio.
                  </span>
                </div>
                <div className="flex items-start gap-2.5 border-l-2 border-amber-400 pl-3 py-0.5">
                  <Info className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                  <span>
                    We compare your ID photo and live selfie side-by-side. Blurry photos, selfies uploaded as IDs, or unrelated pictures will be declined.
                  </span>
                </div>
              </div>
            </motion.div>
          )}

          {step === 2 && (
            <motion.form
              id="kyc-step-2-form"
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
                  placeholder="Full name"
                  value={emergencyName}
                  onChange={(e) => {
                    setStep2Error(null);
                    setEmergencyName(e.target.value);
                  }}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={11}
                    placeholder="11-digit number"
                    value={emergencyPhone}
                    onChange={(e) => {
                      setStep2Error(null);
                      setEmergencyPhone(e.target.value.replace(/\D/g, '').slice(0, 11));
                    }}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive tabular-nums"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Relationship"
                    value={emergencyRelation}
                    onChange={(e) => {
                      setStep2Error(null);
                      setEmergencyRelation(e.target.value);
                    }}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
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
                  onChange={(e) => {
                    setStep2Error(null);
                    setGuarantorName(e.target.value);
                  }}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="tel"
                    inputMode="numeric"
                    required
                    maxLength={11}
                    placeholder="11-digit number"
                    value={guarantorPhone}
                    onChange={(e) => {
                      setStep2Error(null);
                      setGuarantorPhone(e.target.value.replace(/\D/g, '').slice(0, 11));
                    }}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive tabular-nums"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Relationship"
                    value={guarantorRelation}
                    onChange={(e) => {
                      setStep2Error(null);
                      setGuarantorRelation(e.target.value);
                    }}
                    className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Street and area in Lagos or Ibadan"
                  value={guarantorAddress}
                  onChange={(e) => {
                    setStep2Error(null);
                    setGuarantorAddress(e.target.value);
                  }}
                  className="w-full px-3.5 py-3 rounded-xl bg-[#F4F4F0] dark:bg-[#1E1E26] text-base sm:text-sm text-[#191817] dark:text-white outline-none focus:ring-2 focus:ring-brand-interactive"
                />
              </div>

              {!existingDob && (
                <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-4">
                  <DobInput
                    compact
                    value={dob}
                    onChange={(val) => {
                      setStep2Error(null);
                      setDob(val);
                    }}
                    label="Your date of birth (18+ required)"
                    helperText="Confirmed once for your verification record."
                  />
                </div>
              )}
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
                  Our team will check your ID, live selfie, and guarantor details shortly and email you as soon as your profile is approved. Your emergency contact is already active for 1-tap visit sharing.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Pinned Safe-Area Action Footer — Always visible above iPhone home indicator on Safari */}
      <div className="shrink-0 px-6 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] bg-white dark:bg-[#141418] space-y-2.5">
        {step === 1 && step1Error && (
          <p
            role="alert"
            className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-1.5 leading-snug"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{step1Error}</span>
          </p>
        )}

        {step === 2 && step2Error && (
          <p
            role="alert"
            className="text-xs font-semibold text-rose-600 dark:text-rose-400 flex items-start gap-1.5 leading-snug"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{step2Error}</span>
          </p>
        )}

        {step === 1 && (
          <button
            type="button"
            onClick={handleContinueToStep2}
            disabled={uploadingKind !== null}
            className="w-full min-h-[48px] py-3 px-6 rounded-full bg-brand-interactive text-white font-bold text-sm inline-flex items-center justify-center gap-2 hover:bg-[#5B2A90] active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50"
          >
            <span>Continue to Safety Contacts</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        )}

        {step === 2 && (
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setStep2Error(null);
                setStep(1);
              }}
              className="px-5 min-h-[48px] rounded-full bg-[#F4F4F0] dark:bg-[#22222A] text-sm font-bold text-[#191817] dark:text-white inline-flex items-center gap-1.5 active:scale-95 transition-all cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
            <button
              type="submit"
              form="kyc-step-2-form"
              disabled={submitting}
              className="flex-1 min-h-[48px] py-3 px-6 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white font-bold text-sm inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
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
        )}

        {step === 3 && (
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[48px] py-3 px-6 rounded-full bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm active:scale-[0.98] transition-all cursor-pointer"
          >
            Done
          </button>
        )}
      </div>
    </OriginMorphModal>
  );
};

export default SpecialistSafetyVerification;
