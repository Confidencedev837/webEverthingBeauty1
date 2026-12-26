import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  Calendar as CalendarIcon,
  MapPin,
  MessageSquare,
  CheckCircle,
  AlertCircle,
  Ban,
  ArrowLeft,
  ShieldCheck,
  Check,
  Phone,
  LocateFixed,
  ChevronRight,
  ChevronDown,
  Maximize2,
  X,
  Star,
  Clock,
  Play,
  RefreshCw,
  Edit3,
  Search,
  CreditCard,
  Lock,
  Home,
  Building2,
  Building,
  Users
} from 'lucide-react';
import { Service, AgentAvailability, ServiceGalleryItem, UserRole, ChatContextTarget, BookingAddressType } from '../types';
import { useAuth } from '../context/AuthContext';
import { useSnackbar } from '../components/Snackbar';
import LoadingState from '../components/LoadingState';
import BookingChatDrawer from '../components/BookingChatDrawer';
import DobInput from '../components/DobInput';
import {
  VENUE_TYPE_OPTIONS,
  formatVenueTypeLabel,
  validateAdultDob,
  saveProfileSafetyInfo
} from '../services/safetyService';
import {
  getServiceById,
  createBooking,
  getAgentAvailability,
  getBookedSlots,
  isVideoUrl
} from '../services/supabaseService';
import {
  launchBookingPaystackCheckout,
  verifyBookingPaystack,
  loadPaystackInlineScript
} from '../services/paymentService';
import {
  DEFAULT_BOOKING_FEE,
  getBookingFeeSettings,
  calculateDynamicBookingFee,
  BookingFeeSettings
} from '../services/platformSettingsService';
import {
  isWithinLaunchCities,
  detectLaunchCityFromCoords,
  OUTSIDE_LAUNCH_AREA_MESSAGE
} from '../services/launchLocations';
import { dispatchBookingCreatedAlert } from '../services/whatsappService';
import { humanizeError } from '../services/errorFormatter';
import {
  prepareAuthRedirect,
  setLastServiceId,
  setActiveBookingServiceId,
  clearActiveBookingServiceId,
  getBookingDraft,
  saveBookingDraft,
  clearBookingDraft,
  BookingLocationMode
} from '../services/navigationState';

const ALL_TIME_SLOTS = [
  '08:00 AM', '09:00 AM', '10:00 AM', '11:00 AM',
  '12:00 PM', '01:00 PM', '02:00 PM', '03:00 PM',
  '04:00 PM', '05:00 PM'
];

const SLOT_MINUTES = 60;
const SAME_DAY_LEAD_MINUTES = 60;
const LAST_END_MINUTES = 18 * 60;
const MAX_DAYS_AHEAD = 90;

const CANCELLATION_POLICY = 'Free cancellation or rescheduling up to 4 hours before your appointment.';
const PAYMENT_NOTE = 'Protected in escrow and released to your beauty agent after completion.';

interface LaunchRegionConfig {
  id: string;
  shortLabel: string;
  fullLabel: string;
  searchContext: string;
  centerLat: number;
  centerLng: number;
  viewbox: string; // minLon,maxLat,maxLon,minLat
}

// Active launch cities: strictly Lagos and Ibadan only
const LAUNCH_REGIONS: LaunchRegionConfig[] = [
  { id: 'Lagos', shortLabel: 'Lagos', fullLabel: 'Lagos', searchContext: 'Lagos', centerLat: 6.5244, centerLng: 3.3792, viewbox: '2.70,6.72,4.38,6.35' },
  { id: 'Ibadan', shortLabel: 'Ibadan', fullLabel: 'Ibadan', searchContext: 'Ibadan, Oyo', centerLat: 7.3775, centerLng: 3.9470, viewbox: '3.72,7.58,4.12,7.18' }
];

const NG_STATES = LAUNCH_REGIONS.map((r) => r.id);

const VAGUE_TERMS = [
  'lagos', 'ibadan', 'nigeria',
  'home', 'my home', 'my house', 'house', 'office', 'my office', 'location', 'customer location',
  'around', 'nearby', 'anywhere', 'call me', 'gate', 'somewhere', 'na', 'nil', 'none'
];

type BookingStep = 1 | 2 | 3 | 4;
type SlotState = 'open' | 'booked' | 'overlap' | 'past' | 'late';

const STEP_META: Record<BookingStep, { title: string; splitMuted: string; sub: string }> = {
  1: { title: 'Pick', splitMuted: 'a time', sub: 'Choose a day and open arrival slot.' },
  2: { title: 'Your', splitMuted: 'doorstep', sub: 'Available in Lagos and Ibadan. Pin your spot on Google Maps or type your address.' },
  3: { title: 'Review', splitMuted: 'details', sub: 'Check your appointment schedule, location, and notes.' },
  4: { title: 'Secure', splitMuted: 'payment', sub: 'Pay securely into Everything Beauty Escrow — full instant refund if your beauty agent declines.' }
};

const SLOT_LABEL: Record<SlotState, string> = {
  open: 'available',
  booked: 'reserved',
  overlap: 'unavailable',
  past: 'passed',
  late: 'ends late'
};

const IOS_SPRING = { type: 'spring' as const, stiffness: 320, damping: 28, mass: 0.8 };

const getLagosNow = () => {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Lagos',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    dateISO: `${get('year')}-${get('month')}-${get('day')}`,
    minutes: Number(get('hour')) * 60 + Number(get('minute'))
  };
};

const addDays = (iso: string, n: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
};

const slotToMinutes = (slot: string): number => {
  const [t, period] = slot.split(' ');
  const [hRaw, m] = t.split(':').map(Number);
  let h = hRaw;
  if (period === 'PM' && h !== 12) h += 12;
  if (period === 'AM' && h === 12) h = 0;
  return h * 60 + m;
};

const formatLongDate = (iso: string): string =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC'
  });

const formatPillParts = (iso: string, todayISO: string) => {
  const dt = new Date(iso + 'T00:00:00Z');
  const dayShort = iso === todayISO
    ? 'Today'
    : dt.toLocaleDateString('en-US', { weekday: 'short', timeZone: 'UTC' });
  const dateNum = dt.toLocaleDateString('en-US', { day: 'numeric', timeZone: 'UTC' });
  const monthShort = dt.toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' });
  return { dayShort, dateNum, monthShort };
};

const weekdayName = (iso: string): string =>
  new Date(iso + 'T00:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });

const normalizeNgPhone = (raw: string): string | null => {
  let d = raw.replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('234')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  return /^[789][01]\d{8}$/.test(d) ? `+234${d}` : null;
};

const PHONE_ERROR = 'Enter a valid 11-digit phone number starting with 0 (e.g. 08012345678).';

/** Keeps digits only, converts a pasted +234 / 234 number to the local 0XXXXXXXXXX form, caps at 11 digits. */
const sanitizePhoneInput = (raw: string): string => {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length > 11) {
    digits = `0${digits.slice(3)}`;
  }
  return digits.slice(0, 11);
};

/** Exactly 11 digits in Nigerian mobile format: 0 + (7|8|9) + (0|1) + 8 digits, e.g. 08012345678. */
const isValidNgPhone11 = (value: string): boolean => /^0[789][01]\d{8}$/.test(value);

const INPUT_BASE =
  'w-full p-3.5 bg-[#EFEFEA] dark:bg-[#202028] rounded-2xl text-sm font-medium outline-none text-[#191817] dark:text-white placeholder:text-[#9A9790] dark:placeholder:text-[#5F5D6B]';

const inputClass = (invalid: boolean, extra = ''): string =>
  `${INPUT_BASE} ${invalid ? 'ring-2 ring-red-500/80' : 'focus:ring-2 focus:ring-brand-interactive'} ${extra}`.trim();

const RequiredMark: React.FC = () => (
  <span className="text-red-500 ml-0.5" aria-hidden="true">*</span>
);

const FieldError: React.FC<{ message?: string }> = ({ message }) =>
  message ? (
    <p role="alert" className="text-[11px] leading-snug font-semibold text-red-600 dark:text-red-400">
      {message}
    </p>
  ) : null;

interface PhoneFieldProps {
  value: string;
  invalid: boolean;
  onChange: (digits: string) => void;
}

const PhoneField: React.FC<PhoneFieldProps> = ({ value, invalid, onChange }) => {
  const complete = isValidNgPhone11(value);
  return (
    <div className="space-y-1.5">
      <label
        htmlFor="booking-phone"
        className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
      >
        Phone number for arrival
        <RequiredMark />
      </label>
      <div className="relative">
        <Phone className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[#8E8C99] pointer-events-none" />
        <input
          id="booking-phone"
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          maxLength={11}
          placeholder="08012345678"
          value={value}
          onChange={(e) => onChange(sanitizePhoneInput(e.target.value))}
          aria-invalid={invalid}
          aria-describedby="booking-phone-help"
          required
          className={inputClass(invalid, 'pl-10 pr-10 tabular-nums')}
        />
        {complete && (
          <Check className="w-4 h-4 absolute right-3.5 top-1/2 -translate-y-1/2 text-emerald-500 stroke-[2.8]" />
        )}
      </div>
      <p
        id="booking-phone-help"
        className={`text-[11px] leading-snug ${invalid ? 'text-red-600 dark:text-red-400 font-semibold' : 'text-[#6E6C68] dark:text-[#9694A2]'
          }`}
      >
        {invalid
          ? PHONE_ERROR
          : 'Use the 11-digit number you can be reached on (e.g. 08012345678). This number will be verified, so please make sure it is correct.'}
      </p>
    </div>
  );
};

const stateLabel = (s: string) => {
  const found = LAUNCH_REGIONS.find((r) => r.id === s);
  return found ? found.fullLabel : s;
};

const matchNgState = (rawState?: string): string | null => {
  if (!rawState) return null;
  const normalized = rawState.toLowerCase().replace(/\s+state$/i, '').trim();
  if (normalized.includes('lagos')) return 'Lagos';
  if (normalized.includes('ibadan') || normalized === 'oyo') return 'Ibadan';
  return NG_STATES.find((s) => s.toLowerCase() === normalized) || null;
};

const getSlotState = (
  slot: string,
  booked: string[],
  isToday: boolean,
  nowMinutes: number,
  durationMins: number
): SlotState => {
  const start = slotToMinutes(slot);
  const end = start + durationMins;
  if (isToday && start < nowMinutes + SAME_DAY_LEAD_MINUTES) return 'past';
  if (end > LAST_END_MINUTES) return 'late';
  if (booked.includes(slot)) return 'booked';
  const starts = booked.map(slotToMinutes).filter(Number.isFinite);
  if (starts.some((b) => b < end && b + SLOT_MINUTES > start)) return 'overlap';
  return 'open';
};

type Coords = { lat: number; lng: number; accuracy: number };

interface NigerianPlaceHit {
  placeId: string;
  displayLabel: string;
  road: string;
  area: string;
  state: string | null;
  lat: number;
  lng: number;
}

/** Strict geofence covering ONLY our active launch cities: Lagos and Ibadan. */
function isWithinNigeria(lat: number, lng: number): boolean {
  return isWithinLaunchCities(lat, lng);
}

function sampleHighPrecisionPosition(timeoutMs = 10000): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation unsupported'));
      return;
    }

    let bestPos: GeolocationPosition | null = null;
    let settled = false;

    const finish = (pos: GeolocationPosition) => {
      if (settled) return;
      settled = true;
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(sampleWindowTimer);
      clearTimeout(hardTimeoutTimer);
      resolve(pos);
    };

    const fail = (err: GeolocationPositionError | Error) => {
      if (settled) return;
      if (bestPos) {
        finish(bestPos);
        return;
      }
      settled = true;
      navigator.geolocation.clearWatch(watchId);
      clearTimeout(sampleWindowTimer);
      clearTimeout(hardTimeoutTimer);
      reject(err);
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) {
          bestPos = pos;
        }
        if (pos.coords.accuracy <= 18) {
          finish(pos);
        }
      },
      (err) => fail(err),
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs }
    );

    const sampleWindowTimer = setTimeout(() => {
      if (bestPos) finish(bestPos);
    }, 2400);

    const hardTimeoutTimer = setTimeout(() => {
      if (bestPos) finish(bestPos);
      else fail(new Error('Location timed out'));
    }, timeoutMs);
  });
}

const StepRingIndicator: React.FC<{ step: BookingStep }> = ({ step }) => {
  const pct = (step / 4) * 100;
  const r = 13;
  const circ = 2 * Math.PI * r;
  const offset = circ - (pct / 100) * circ;

  return (
    <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-full bg-[#EFEFEA] dark:bg-[#17171C]">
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
      <span className="text-xs font-bold text-[#191817] dark:text-white tabular-nums">
        Step {step} of 4
      </span>
    </div>
  );
};

const Booking: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const { user, currentUser, role, loading: authLoading, signOut, refreshProfile } = useAuth();
  const { showSnackbar, dismissSnackbar } = useSnackbar();

  const lagosNow = useMemo(() => getLagosNow(), []);
  const minDate = lagosNow.dateISO;
  const maxDate = useMemo(() => addDays(minDate, MAX_DAYS_AHEAD), [minDate]);

  const upcomingDays = useMemo(
    () => Array.from({ length: 14 }, (_, i) => addDays(minDate, i)),
    [minDate]
  );

  // Hydrate saved draft synchronously (purging any foreign ISP/VPN coordinates outside Nigeria)
  const initialDraft = useMemo(() => {
    const raw = getBookingDraft(id);
    if (!raw) return null;
    if (raw.coords && !isWithinNigeria(raw.coords.lat, raw.coords.lng)) {
      return {
        ...raw,
        coords: null,
        detectedAddressLabel: '',
        locationMode: 'choose' as BookingLocationMode
      };
    }
    return raw;
  }, [id]);

  const [service, setService] = useState<Service | null>(null);
  const [loadingService, setLoadingService] = useState(true);
  const [bookingFeeConfig, setBookingFeeConfig] = useState<BookingFeeSettings>(DEFAULT_BOOKING_FEE);

  useEffect(() => {
    void getBookingFeeSettings().then(setBookingFeeConfig);
  }, []);

  // Smart browser tab title matching the live booking service
  useEffect(() => {
    document.title = service?.name
      ? `Book ${service.name} — Everything Beauty`
      : 'Book an Appointment — Everything Beauty';
  }, [service?.name]);

  const [currentStep, setCurrentStep] = useState<BookingStep>(
    initialDraft?.currentStep ?? 1
  );
  const [locationMode, setLocationMode] = useState<BookingLocationMode>(
    initialDraft?.locationMode ?? 'choose'
  );

  // Form state (restored from draft when available)
  const [date, setDate] = useState(
    initialDraft?.date && initialDraft.date >= minDate ? initialDraft.date : minDate
  );
  const [hasManuallyPickedDate, setHasManuallyPickedDate] = useState(
    initialDraft?.hasManuallyPickedDate ?? false
  );
  const [time, setTime] = useState(initialDraft?.time || '11:00 AM');
  const [streetLine, setStreetLine] = useState(initialDraft?.streetLine || '');
  const [area, setArea] = useState(initialDraft?.area || '');
  const [stateName, setStateName] = useState(
    initialDraft?.stateName && NG_STATES.includes(initialDraft.stateName)
      ? initialDraft.stateName
      : 'Lagos'
  );
  const [landmark, setLandmark] = useState(initialDraft?.landmark || '');
  const [gateNote, setGateNote] = useState(initialDraft?.gateNote || '');
  const [phone, setPhone] = useState(sanitizePhoneInput(initialDraft?.phone || ''));
  const [notes, setNotes] = useState(initialDraft?.notes || '');
  const [detectedAddressLabel, setDetectedAddressLabel] = useState(
    initialDraft?.detectedAddressLabel || ''
  );
  const [coords, setCoords] = useState<Coords | null>(initialDraft?.coords ?? null);
  const [liveVerifiedGps, setLiveVerifiedGps] = useState<{
    lat: number;
    lng: number;
    accuracy: number;
    city: 'Lagos' | 'Ibadan';
  } | null>(null);
  const [addressType, setAddressType] = useState<BookingAddressType | ''>('');
  const [legacyDob, setLegacyDob] = useState('');
  const [savingLegacyDob, setSavingLegacyDob] = useState(false);
  const [locating, setLocating] = useState(false);
  const [placeQuery, setPlaceQuery] = useState('');
  const [placeResults, setPlaceResults] = useState<NigerianPlaceHit[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const [googleMapQueryPin, setGoogleMapQueryPin] = useState<string>('');

  // Availability state
  const [availability, setAvailability] = useState<AgentAvailability | null>(null);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [dayOffWarning, setDayOffWarning] = useState<string | null>(null);

  // Submission & overlay state
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isServicePreviewOpen, setIsServicePreviewOpen] = useState(false);
  const [previewMediaIndex, setPreviewMediaIndex] = useState(0);
  const [errorMessage, setErrorMessageState] = useState('');
  const [errorTick, setErrorTick] = useState(0);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const lastSeenErrorTickRef = useRef(0);

  // Every raise bumps the tick so the same message can be re-shown after the customer closed it
  const setErrorMessage = useCallback((msg: string) => {
    setErrorMessageState(msg);
    if (msg) setErrorTick((t) => t + 1);
  }, []);

  // All booking errors surface as a snackbar that stays until the problem is fixed or the customer closes it
  useEffect(() => {
    if (errorMessage) {
      showSnackbar(errorMessage, 'error', { persistent: true, key: 'booking-error' });
    } else {
      dismissSnackbar('booking-error');
    }
  }, [errorMessage, errorTick, showSnackbar, dismissSnackbar]);

  useEffect(() => () => dismissSnackbar('booking-error'), [dismissSnackbar]);

  // Clear a stale error when moving between steps, unless a fresh error was raised in the same update
  // (this effect must stay declared before the tick-sync effect below)
  useEffect(() => {
    if (errorTick === lastSeenErrorTickRef.current) {
      setErrorMessage('');
      setShowFieldErrors(false);
    }
  }, [currentStep]);

  useEffect(() => {
    lastSeenErrorTickRef.current = errorTick;
  }, [errorTick]);
  const [confirmedBookingId, setConfirmedBookingId] = useState('');
  const [pendingBookingId, setPendingBookingId] = useState<string>(
    initialDraft?.pendingBookingId || ''
  );
  const [pendingBookingData, setPendingBookingData] = useState<any>(null);
  const [paymentActionLoading, setPaymentActionLoading] = useState<'paystack' | 'later' | null>(null);
  const [verifiedPaymentRef, setVerifiedPaymentRef] = useState<string>('');
  const [chatTarget, setChatTarget] = useState<ChatContextTarget | null>(null);

  // Preload Paystack script when user reaches Step 3 or 4 so checkout popup opens instantaneously
  useEffect(() => {
    if (currentStep >= 3) {
      void loadPaystackInlineScript();
    }
  }, [currentStep]);

  // Verify Paystack redirect callback (?reference=... or ?trxref=...) automatically on return
  useEffect(() => {
    const hashRef = searchParams.get('reference') || searchParams.get('trxref');
    const windowQuery = new URLSearchParams(window.location.search);
    const rootRef = windowQuery.get('reference') || windowQuery.get('trxref');
    const returnedRef = (hashRef || rootRef || '').trim();
    const returnedBookingId =
      searchParams.get('bookingId') || windowQuery.get('bookingId') || pendingBookingId;

    if (!returnedRef || authLoading || !user || verifiedPaymentRef === returnedRef) return;

    let active = true;
    setPaymentActionLoading('paystack');
    void verifyBookingPaystack({
      reference: returnedRef,
      bookingId: returnedBookingId || undefined,
    }).then((verifyRes) => {
      if (!active) return;
      setPaymentActionLoading(null);
      if (verifyRes.success) {
        if (id) clearBookingDraft(id);
        clearActiveBookingServiceId();
        setVerifiedPaymentRef(returnedRef);
        const finalBid = verifyRes.bookingId || returnedBookingId || '';
        if (finalBid) {
          setPendingBookingId(finalBid);
          setConfirmedBookingId(finalBid.slice(0, 8).toUpperCase());
        } else {
          setConfirmedBookingId(returnedRef.slice(0, 10).toUpperCase());
        }
        // Post-payment specialist & client emails are dispatched automatically on the server
        // inside paystack-verify / paystack-webhook (idempotent, zero duplicates).
        setIsSuccess(true);
        showSnackbar('Payment secured in escrow! Your beauty agent has been emailed to confirm your slot.', 'success');
      } else if (verifyRes.error) {
        setCurrentStep(4);
        setErrorMessage(verifyRes.error);
      }
    });

    return () => {
      active = false;
    };
  }, [searchParams, authLoading, user, pendingBookingId, id, verifiedPaymentRef, showSnackbar, setErrorMessage]);

  // Mark this service as the active in-progress booking so clicking Services in Navbar resumes here
  useEffect(() => {
    if (id && !isSuccess) {
      setLastServiceId(id);
      setActiveBookingServiceId(id);
    }
  }, [id, isSuccess]);

  // Continuously persist progress into sessionStorage so leaving and returning restores everything
  useEffect(() => {
    if (!id || isSuccess) return;
    saveBookingDraft(id, {
      currentStep,
      locationMode,
      date,
      hasManuallyPickedDate,
      time,
      streetLine,
      area,
      stateName,
      landmark,
      gateNote,
      phone,
      notes,
      detectedAddressLabel,
      coords,
      pendingBookingId: pendingBookingId || undefined,
      updatedAt: Date.now()
    });
  }, [
    id,
    isSuccess,
    currentStep,
    locationMode,
    date,
    hasManuallyPickedDate,
    time,
    streetLine,
    area,
    stateName,
    landmark,
    gateNote,
    phone,
    notes,
    detectedAddressLabel,
    coords,
    pendingBookingId
  ]);

  // Fetch service on load
  useEffect(() => {
    let isMounted = true;
    const loadService = async () => {
      if (!id) {
        setLoadingService(false);
        return;
      }
      setLoadingService(true);
      const res = await getServiceById(id);
      if (isMounted) {
        if (res.data) {
          setService(res.data);
        }
        setLoadingService(false);
      }
    };

    loadService();
    return () => {
      isMounted = false;
    };
  }, [id]);

  useEffect(() => {
    if (!isServicePreviewOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsServicePreviewOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isServicePreviewOpen]);

  const hasRedirectedToAuthRef = useRef(false);

  // Redirect unauthenticated users straight to Auth while preserving this booking action
  useEffect(() => {
    if (!authLoading && !user && id && !hasRedirectedToAuthRef.current) {
      hasRedirectedToAuthRef.current = true;
      showSnackbar('Please sign in or register to continue your booking.', 'info');
      navigate(prepareAuthRedirect(`/book/${id}`), { replace: true });
    }
  }, [authLoading, user, id, navigate, showSnackbar]);

  // Pre-populate phone from account if draft did not already have one
  useEffect(() => {
    if (currentUser?.phone && !phone) {
      const prefilledPhone = sanitizePhoneInput(currentUser.phone);
      if (prefilledPhone) setPhone(prefilledPhone);
    }
  }, [currentUser?.phone]);

  // Auto-skip specialist off-days or passed same-day windows cleanly (unless draft already picked a date)
  useEffect(() => {
    if (!service?.agentId) return;
    getAgentAvailability(service.agentId).then((avail) => {
      setAvailability(avail);
      if (!hasManuallyPickedDate && avail?.days && avail.days.length > 0) {
        const currentDayName = weekdayName(date);
        const isCurrentToday = date === minDate;
        const todayHasOpenSlots =
          !isCurrentToday ||
          ALL_TIME_SLOTS.some(
            (slot) => getSlotState(slot, [], true, lagosNow.minutes, service.durationMins || 60) === 'open'
          );

        if (!avail.days.includes(currentDayName) || !todayHasOpenSlots) {
          const nextWorking = upcomingDays.find((d) => {
            if (!avail.days.includes(weekdayName(d))) return false;
            if (d === minDate) {
              return ALL_TIME_SLOTS.some(
                (slot) => getSlotState(slot, [], true, lagosNow.minutes, service.durationMins || 60) === 'open'
              );
            }
            return true;
          });
          if (nextWorking) {
            setDate(nextWorking);
          }
        }
      }
    });
  }, [service?.agentId]);

  const durationMins = service?.durationMins || 60;
  const feeBreakdown = useMemo(
    () => calculateDynamicBookingFee(service?.price || 0, bookingFeeConfig),
    [service?.price, bookingFeeConfig]
  );
  const bookingFeeNgn = feeBreakdown.totalFeeNgn;
  const totalAmount = feeBreakdown.grandTotalNgn;
  const [isOverviewFeeExpanded, setIsOverviewFeeExpanded] = useState(false);
  const [isCheckoutFeeExpanded, setIsCheckoutFeeExpanded] = useState(false);
  const isToday = date === lagosNow.dateISO;

  // Conflict and day-off check
  useEffect(() => {
    if (!date || !service?.agentId) return;

    const dayName = weekdayName(date);
    if (availability && availability.days.length > 0 && !availability.days.includes(dayName)) {
      setDayOffWarning(
        `${service.agentName || 'This beauty agent'} is off on ${dayName}s. Pick one of their open days: ${availability.days.join(', ')}.`
      );
    } else {
      setDayOffWarning(null);
    }

    const checkConflicts = async () => {
      const booked = await getBookedSlots(service.agentId, date);
      setBookedSlots(booked);

      const currentState = getSlotState(time, booked, date === lagosNow.dateISO, lagosNow.minutes, durationMins);
      if (currentState !== 'open') {
        const firstOpen = ALL_TIME_SLOTS.find(
          (slot) => getSlotState(slot, booked, date === lagosNow.dateISO, lagosNow.minutes, durationMins) === 'open'
        );
        if (firstOpen) setTime(firstOpen);
      }
    };

    checkConflicts();
  }, [date, service?.agentId, service?.agentName, availability, durationMins, lagosNow.dateISO, lagosNow.minutes]);

  const hasOpenSlotsSelectedDate = useMemo(
    () =>
      ALL_TIME_SLOTS.some(
        (slot) => getSlotState(slot, bookedSlots, isToday, lagosNow.minutes, durationMins) === 'open'
      ),
    [bookedSlots, isToday, lagosNow.minutes, durationMins]
  );

  // Manual address validation (field by field, in the order the fields appear on screen)
  const manualAddressValidation = useMemo(() => {
    const cleanStreet = streetLine.trim();
    const cleanArea = area.trim();
    const fieldErrors: { area?: string; street?: string; phone?: string } = {};

    if (cleanArea.length < 3 || VAGUE_TERMS.includes(cleanArea.toLowerCase())) {
      fieldErrors.area = 'Enter your specific neighborhood or area (e.g. "Lekki Phase 1", "Bodija").';
    }

    if (!cleanStreet) {
      fieldErrors.street = 'Enter your street address and house or flat number.';
    } else if (!/\d/.test(cleanStreet)) {
      fieldErrors.street = 'Include your building, plot, or flat number (e.g. "Plot 14", "Flat 2B").';
    } else if (cleanStreet.length < 8 || VAGUE_TERMS.includes(cleanStreet.toLowerCase())) {
      fieldErrors.street = 'Please enter a complete street address rather than a vague location.';
    }

    if (!isValidNgPhone11(phone)) {
      fieldErrors.phone = PHONE_ERROR;
    }

    const issues: Array<{ label: string; message: string }> = [];
    if (fieldErrors.area) issues.push({ label: 'area', message: fieldErrors.area });
    if (fieldErrors.street) issues.push({ label: 'street address', message: fieldErrors.street });
    if (fieldErrors.phone) issues.push({ label: 'phone number', message: fieldErrors.phone });

    const error =
      issues.length === 0
        ? null
        : issues.length === 1
          ? issues[0].message
          : `Please complete the highlighted fields: ${issues.map((i) => i.label).join(', ')}.`;

    return { isValid: issues.length === 0, fieldErrors, error };
  }, [streetLine, area, phone]);

  // Pinned-location mode only needs a gate note and a valid phone
  const gpsFieldErrors = useMemo(() => {
    const errors: { gate?: string; phone?: string } = {};
    if (gateNote.trim().length < 3) {
      errors.gate = 'Add your house or flat number and a short gate note (e.g. Flat 3B, black gate).';
    }
    if (!isValidNgPhone11(phone)) {
      errors.phone = PHONE_ERROR;
    }
    return errors;
  }, [gateNote, phone]);

  const gpsFormValid = Boolean(coords || googleMapQueryPin) && !gpsFieldErrors.gate && !gpsFieldErrors.phone;

  // The moment the visible form becomes valid, the error snackbar clears itself
  useEffect(() => {
    if (currentStep !== 2 || !errorMessage) return;
    const pinnedMode = locationMode === 'gps_confirm' && Boolean(coords || googleMapQueryPin);
    const ready = pinnedMode ? gpsFormValid : manualAddressValidation.isValid;
    if (ready) {
      setErrorMessage('');
      setShowFieldErrors(false);
    }
  }, [currentStep, errorMessage, locationMode, coords, googleMapQueryPin, gpsFormValid, manualAddressValidation.isValid, setErrorMessage]);

  const activeRegion = useMemo(
    () => LAUNCH_REGIONS.find((r) => r.id === stateName) || LAUNCH_REGIONS[0],
    [stateName]
  );

  // Typo-tolerant autocomplete biased to the selected Launch City (Lagos or Ibadan only)
  useEffect(() => {
    const q = placeQuery.trim();
    if (q.length < 2) {
      setPlaceResults([]);
      setSearchingPlaces(false);
      return;
    }

    const controller = new AbortController();
    setSearchingPlaces(true);

    const timer = setTimeout(async () => {
      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          `${q} ${activeRegion.searchContext}`
        )}&lat=${activeRegion.centerLat}&lon=${activeRegion.centerLng}&limit=10&lang=en`;

        const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&viewbox=${activeRegion.viewbox}&bounded=1&addressdetails=1&limit=6&q=${encodeURIComponent(q)}`;

        const [photonRes, nomRes] = await Promise.allSettled([
          fetch(photonUrl, { signal: controller.signal }),
          fetch(nominatimUrl, { signal: controller.signal })
        ]);

        const seen = new Set<string>();
        const combined: NigerianPlaceHit[] = [];

        if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
          const pJson = await photonRes.value.json();
          const features = Array.isArray(pJson?.features) ? pJson.features : [];
          for (const f of features) {
            const coordsArr = f?.geometry?.coordinates;
            const lng = Number(coordsArr?.[0]);
            const lat = Number(coordsArr?.[1]);
            const props = (f?.properties || {}) as Record<string, string>;
            if (props.countrycode && props.countrycode.toUpperCase() !== 'NG') continue;
            if (!isWithinNigeria(lat, lng)) continue;

            const matchedState = matchNgState(props.state || props.county || props.city) || activeRegion.id;
            const road = [props.housenumber, props.street || props.name].filter(Boolean).join(' ').trim();
            const hitArea = props.district || props.locality || props.city || '';
            const displayLabel = [road, hitArea, stateLabel(matchedState)].filter(Boolean).join(', ');
            if (!displayLabel || seen.has(displayLabel.toLowerCase())) continue;
            seen.add(displayLabel.toLowerCase());

            combined.push({
              placeId: `ph-${lat.toFixed(5)}-${lng.toFixed(5)}`,
              displayLabel,
              road: road || hitArea,
              area: hitArea || activeRegion.shortLabel,
              state: matchedState,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6))
            });
          }
        }

        if (nomRes.status === 'fulfilled' && nomRes.value.ok) {
          const rows = await nomRes.value.json();
          for (const r of Array.isArray(rows) ? rows : []) {
            const lat = Number(r.lat);
            const lng = Number(r.lon);
            if (!isWithinNigeria(lat, lng)) continue;
            const addr = (r.address || {}) as Record<string, string>;
            const matchedState = matchNgState(addr.state || addr.region) || activeRegion.id;
            const hitArea =
              addr.suburb ||
              addr.neighbourhood ||
              addr.city_district ||
              addr.quarter ||
              addr.town ||
              addr.city ||
              '';
            const road =
              [addr.house_number, addr.road || addr.amenity || addr.building]
                .filter(Boolean)
                .join(' ')
                .trim() || String(r.name || '');
            const displayLabel =
              [road, hitArea, stateLabel(matchedState)].filter(Boolean).join(', ') ||
              String(r.display_name || '');
            if (!displayLabel || seen.has(displayLabel.toLowerCase())) continue;
            seen.add(displayLabel.toLowerCase());

            combined.push({
              placeId: String(r.place_id || `${lat}-${lng}`),
              displayLabel,
              road,
              area: hitArea || activeRegion.shortLabel,
              state: matchedState,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6))
            });
          }
        }

        setPlaceResults(combined.slice(0, 6));
      } catch {
        // Aborted or network issue
      } finally {
        setSearchingPlaces(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [placeQuery, activeRegion]);

  const handleSelectNigerianPlace = (hit: NigerianPlaceHit) => {
    setGoogleMapQueryPin('');
    setCoords({ lat: hit.lat, lng: hit.lng, accuracy: 20 });
    if (hit.state) setStateName(hit.state);
    if (hit.area) setArea(hit.area);
    if (hit.road) setStreetLine(hit.road);
    setDetectedAddressLabel(hit.displayLabel);
    setPlaceQuery('');
    setPlaceResults([]);
    setErrorMessage('');
    setLocationMode('gps_confirm');
  };

  // Pin ANY typed street, estate, or landmark directly using Google Maps' own Nigerian place resolver
  const handlePinQueryOnGoogleMaps = (rawQuery?: string) => {
    const cleanQ = (rawQuery ?? placeQuery).trim();
    if (cleanQ.length < 3) return;
    const fullGoogleQuery = `${cleanQ}, ${activeRegion.searchContext}, Nigeria`;
    setCoords(null);
    setGoogleMapQueryPin(fullGoogleQuery);
    setStreetLine(cleanQ);
    setArea(activeRegion.shortLabel);
    setDetectedAddressLabel(`${cleanQ}, ${activeRegion.fullLabel}`);
    setPlaceQuery('');
    setPlaceResults([]);
    setErrorMessage('');
    setLocationMode('gps_confirm');
  };

  // Path A: Detect high-precision GPS & verify it is genuinely inside Nigeria
  const handleDetectOnGoogleMaps = async () => {
    if (!navigator.geolocation) {
      showSnackbar('Location detection is not supported on this device. Search your Nigerian street below.', 'error');
      setLocationMode('manual');
      return;
    }

    setErrorMessage('');
    setLocating(true);

    try {
      const pos = await sampleHighPrecisionPosition(10000);
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy = Math.round(pos.coords.accuracy);

      // Guard 1: Strictly allow booking only inside Lagos and Ibadan
      const detectedLaunchCity = detectLaunchCityFromCoords(lat, lng);
      if (!detectedLaunchCity) {
        setCoords(null);
        setGoogleMapQueryPin('');
        setDetectedAddressLabel('');
        setLocationMode('choose');
        setErrorMessage(OUTSIDE_LAUNCH_AREA_MESSAGE);
        return;
      }
      setStateName(detectedLaunchCity);

      let verifiedInNigeria = true;
      let labelBuilt = '';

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
          const addr = payload?.address || {};
          if (addr.country_code && String(addr.country_code).toLowerCase() !== 'ng') {
            verifiedInNigeria = false;
          } else {
            const matchedState = matchNgState(addr.state || addr.region);
            if (matchedState) setStateName(matchedState);

            const detectedArea =
              addr.suburb ||
              addr.neighbourhood ||
              addr.city_district ||
              addr.quarter ||
              addr.town ||
              addr.city ||
              '';
            if (detectedArea) setArea(String(detectedArea));

            const detectedRoad = [addr.house_number, addr.road].filter(Boolean).join(' ').trim();
            if (detectedRoad) setStreetLine(detectedRoad);

            const readableParts = [
              detectedRoad,
              detectedArea,
              matchedState ? stateLabel(matchedState) : addr.state
            ].filter(Boolean);
            labelBuilt = readableParts.join(', ');
          }
        }
      } catch {
        // Coordinates already verified within Nigeria bounding box
      }

      if (!verifiedInNigeria) {
        setCoords(null);
        setGoogleMapQueryPin('');
        setDetectedAddressLabel('');
        setLocationMode('manual');
        setErrorMessage(
          'Your device location looks outside our current launch cities. Pick your city and search your street above.'
        );
        return;
      }

      setGoogleMapQueryPin('');
      setCoords({ lat, lng, accuracy });
      setLiveVerifiedGps({ lat, lng, accuracy, city: detectedLaunchCity as 'Lagos' | 'Ibadan' });
      setDetectedAddressLabel(labelBuilt);
      setLocationMode('gps_confirm');
    } catch {
      showSnackbar('We could not verify your live GPS spot. Turn on Location Services (or switch off VPN) and tap again.', 'info');
    } finally {
      setLocating(false);
    }
  };

  // Dedicated 1-tap live GPS check for customers who typed or searched their address
  const handleVerifyLiveDeviceGps = async () => {
    if (!navigator.geolocation) {
      setErrorMessage('Location verification is not available on this browser. Please open Everything Beauty on your phone to book.');
      return;
    }
    setErrorMessage('');
    setLocating(true);
    try {
      const pos = await sampleHighPrecisionPosition(10000);
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const accuracy = Math.round(pos.coords.accuracy);
      const detectedCity = detectLaunchCityFromCoords(lat, lng);
      if (!detectedCity) {
        setLiveVerifiedGps(null);
        setErrorMessage(OUTSIDE_LAUNCH_AREA_MESSAGE);
        return;
      }
      setLiveVerifiedGps({ lat, lng, accuracy, city: detectedCity as 'Lagos' | 'Ibadan' });
      setStateName(detectedCity);
      if (!coords) {
        setCoords({ lat, lng, accuracy });
      }
      showSnackbar(`Live ${detectedCity} location verified for beauty agent safety.`, 'success');
    } catch {
      setErrorMessage(
        'Could not confirm your live GPS. Enable Location access (and disable any VPN) or book from your phone.'
      );
    } finally {
      setLocating(false);
    }
  };

  const handleConfirmGpsLocation = () => {
    if (!coords && !googleMapQueryPin) {
      setErrorMessage('Pick your location first: tap Use My Current Location or search your street.');
      return;
    }
    if (!liveVerifiedGps) {
      setErrorMessage('For beauty agent safety, tap Verify Live Location so we can confirm you are currently in Lagos or Ibadan.');
      return;
    }
    if (!addressType) {
      setShowFieldErrors(true);
      setErrorMessage('Please select where the visit will take place (Home, Estate, Hotel, or Public Space).');
      return;
    }
    if (!gpsFormValid) {
      setShowFieldErrors(true);
      const missing: string[] = [];
      if (gpsFieldErrors.gate) missing.push('house or flat number');
      if (gpsFieldErrors.phone) missing.push('phone number');
      setErrorMessage(
        missing.length > 1
          ? `Please complete your ${missing.join(' and ')} to continue.`
          : gpsFieldErrors.gate || gpsFieldErrors.phone || 'Please complete the required fields.'
      );
      return;
    }

    const baseStreet = streetLine.trim();
    const cleanGate = gateNote.trim();
    if (!baseStreet) {
      setStreetLine(cleanGate);
    } else if (!baseStreet.toLowerCase().includes(cleanGate.toLowerCase())) {
      setLandmark(cleanGate);
    }
    if (!area.trim()) {
      setArea(detectedAddressLabel.split(',')[0]?.trim() || activeRegion.shortLabel);
    }

    setErrorMessage('');
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleConfirmManualAddress = () => {
    if (!addressType) {
      setShowFieldErrors(true);
      setErrorMessage('Please select where the visit will take place (Home, Estate, Hotel, or Public Space).');
      return;
    }
    if (!liveVerifiedGps) {
      setShowFieldErrors(true);
      setErrorMessage('For beauty agent safety, tap Verify Live Location to confirm your device is currently in Lagos or Ibadan.');
      return;
    }
    if (!manualAddressValidation.isValid) {
      setShowFieldErrors(true);
      setErrorMessage(manualAddressValidation.error || 'Please complete your doorstep address details.');
      return;
    }

    // Keep verified live city coords attached so server-side geofence passes cleanly
    if (!coords) {
      setCoords({
        lat: liveVerifiedGps.lat,
        lng: liveVerifiedGps.lng,
        accuracy: liveVerifiedGps.accuracy
      });
    }

    setErrorMessage('');
    setCurrentStep(3);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleProceedToStep2 = () => {
    if (availability?.isEmergencyOff) {
      setErrorMessage('Beauty Agent is temporarily unavailable right now.');
      return;
    }
    if (dayOffWarning) {
      setErrorMessage(dayOffWarning);
      return;
    }
    const currentSlotState = getSlotState(time, bookedSlots, isToday, lagosNow.minutes, durationMins);
    if (currentSlotState !== 'open') {
      setErrorMessage(`The ${time} slot is ${SLOT_LABEL[currentSlotState]}. Please pick an available time.`);
      return;
    }
    setErrorMessage('');
    setCurrentStep(2);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const resolvedAddressSummary = useMemo(() => {
    if (locationMode === 'gps_confirm' && (coords || googleMapQueryPin)) {
      const parts = [
        gateNote.trim(),
        detectedAddressLabel || [streetLine.trim(), area.trim(), stateLabel(stateName)].filter(Boolean).join(', ')
      ].filter(Boolean);
      return parts.join(' — ');
    }
    if (streetLine.trim() && area.trim()) {
      return `${streetLine.trim()}, ${area.trim()}, ${stateLabel(stateName)}`;
    }
    return '';
  }, [locationMode, coords, googleMapQueryPin, gateNote, detectedAddressLabel, streetLine, area, stateName]);

  const validateStep3BeforePayment = (): boolean => {
    if (!service) return false;

    if (availability?.isEmergencyOff || dayOffWarning) {
      setErrorMessage('Beauty Agent is unavailable for the selected schedule. Please choose another day.');
      return false;
    }

    const isGpsValid =
      locationMode === 'gps_confirm' &&
      Boolean(coords || googleMapQueryPin) &&
      gateNote.trim().length >= 3 &&
      isValidNgPhone11(phone);

    if (!isGpsValid && !manualAddressValidation.isValid) {
      setErrorMessage('Please confirm your doorstep location in Step 2 before proceeding to payment.');
      setCurrentStep(2);
      return false;
    }

    if (!liveVerifiedGps) {
      setErrorMessage('Please verify your live Lagos or Ibadan location in Step 2 before proceeding.');
      setCurrentStep(2);
      return false;
    }

    if (!addressType) {
      setErrorMessage('Please choose where the visit will take place in Step 2 before proceeding.');
      setCurrentStep(2);
      return false;
    }

    if (!user) {
      showSnackbar('Please sign in or create a customer account to finalize your booking.', 'info');
      navigate(prepareAuthRedirect(`/book/${service.id}`));
      return false;
    }

    if (role === UserRole.AGENT) {
      setErrorMessage('Beauty Agent accounts cannot book appointments. Please sign in with a customer account.');
      return false;
    }

    return true;
  };

  const handleContinueToPaymentStep = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep3BeforePayment()) return;

    // For older accounts created before DOB verification, confirm 18+ once before payment
    if (!currentUser?.dateOfBirth && user) {
      const dobCheck = validateAdultDob(legacyDob);
      if (!dobCheck.valid) {
        setErrorMessage(dobCheck.error || 'Please confirm your date of birth (18+) before continuing.');
        return;
      }
      setSavingLegacyDob(true);
      const saveRes = await saveProfileSafetyInfo(user.id, { dateOfBirth: legacyDob });
      setSavingLegacyDob(false);
      if (!saveRes.success) {
        setErrorMessage(saveRes.error || 'Could not verify your date of birth right now.');
        return;
      }
      await refreshProfile();
    }

    setErrorMessage('');
    setCurrentStep(4);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** Creates the booking record once (idempotent across Paystack popup retries in Step 4). */
  const ensureReservationCreated = async (): Promise<{ bookingId: string; bookingRow: any; fullAddress: string } | null> => {
    if (!service || !user) return null;

    const fullAddress =
      resolvedAddressSummary || `${streetLine.trim()}, ${area.trim()}, ${stateLabel(stateName)}`;

    if (pendingBookingId) {
      return {
        bookingId: pendingBookingId,
        bookingRow: pendingBookingData || { id: pendingBookingId },
        fullAddress,
      };
    }

    const noteParts: string[] = [];
    const effectiveLandmark = locationMode === 'gps_confirm' ? gateNote.trim() : landmark.trim();
    if (effectiveLandmark) noteParts.push(`Gate / Landmark: ${effectiveLandmark}`);
    if (phone.trim()) noteParts.push(`Phone: ${normalizeNgPhone(phone) || phone.trim()}`);
    if (coords) noteParts.push(`GPS Pin: (${coords.lat}, ${coords.lng} ±${coords.accuracy}m)`);
    if (notes.trim()) noteParts.push(`Customer Notes: ${notes.trim()}`);
    const customerNotesCompiled = noteParts.join(' | ');

    const effectiveCoords =
      coords && detectLaunchCityFromCoords(coords.lat, coords.lng) === liveVerifiedGps?.city
        ? coords
        : liveVerifiedGps;

    if (!effectiveCoords || !liveVerifiedGps || !addressType) {
      setErrorMessage('Please verify your live Lagos or Ibadan location and venue type in Step 2.');
      setCurrentStep(2);
      return null;
    }

    const result = await createBooking({
      customerId: user.id,
      agentId: service.agentId,
      serviceId: service.id,
      date,
      time,
      address: fullAddress,
      addressType,
      bookingCity: liveVerifiedGps.city,
      bookingLat: effectiveCoords.lat,
      bookingLng: effectiveCoords.lng,
      gpsVerified: true,
      gpsAccuracyM: liveVerifiedGps.accuracy,
      servicePriceNgn: Math.round(Number(service.price || 0)),
      platformFeeNgn: Math.round(Number(bookingFeeNgn || 0)),
      customerNotes: customerNotesCompiled,
      totalAmount,
    });

    if (!result.success || !result.data?.id) {
      setErrorMessage(
        humanizeError(result.error, 'Failed to reserve appointment slot. Please retry.')
      );
      return null;
    }

    setPendingBookingId(result.data.id);
    setPendingBookingData(result.data);
    return {
      bookingId: result.data.id,
      bookingRow: result.data,
      fullAddress,
    };
  };

  const finalizeBookingNotificationsAndSuccess = async (
    bookingId: string,
    bookingRow: any,
    fullAddress: string,
    paymentRef?: string
  ) => {
    if (!service || !user) return;

    clearBookingDraft(service.id);
    clearActiveBookingServiceId();

    const refId = bookingId ? bookingId.slice(0, 8).toUpperCase() : 'EB-NEW';
    setConfirmedBookingId(refId);
    if (paymentRef) setVerifiedPaymentRef(paymentRef);

    void dispatchBookingCreatedAlert({
      booking: bookingRow,
      serviceName: service.name,
      agentName: service.agentName || 'Beauty Agent',
      agentPhone: (service as { agentPhone?: string }).agentPhone,
      customerName: currentUser?.name || 'Valued Customer',
      customerPhone: phone.trim() || currentUser?.phone,
      date,
      time,
      address: fullAddress,
      totalAmount,
    });

    // Post-payment specialist & client emails are already dispatched server-side inside
    // paystack-verify / paystack-webhook so they never double-send or get missed on tab close.
    setIsSuccess(true);
    showSnackbar(
      'Payment secured in escrow! Your beauty agent has been emailed to confirm your slot.',
      'success'
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePayNowWithPaystack = async () => {
    if (!validateStep3BeforePayment() || !service) return;

    setPaymentActionLoading('paystack');
    setIsLoading(true);
    setErrorMessage('');

    const reserved = await ensureReservationCreated();
    if (!reserved) {
      setPaymentActionLoading(null);
      setIsLoading(false);
      return;
    }

    const callbackUrl = `${window.location.origin}/book/${service.id}?bookingId=${reserved.bookingId}`;
    const outcome = await launchBookingPaystackCheckout({
      bookingId: reserved.bookingId,
      callbackUrl,
    });

    if (outcome.outcome === 'paid') {
      await finalizeBookingNotificationsAndSuccess(
        reserved.bookingId,
        reserved.bookingRow,
        reserved.fullAddress,
        outcome.reference
      );
      setPaymentActionLoading(null);
      setIsLoading(false);
      return;
    }

    if (outcome.outcome === 'redirecting') {
      // Browser is navigating to Paystack hosted checkout; keep spinner active
      return;
    }

    setPaymentActionLoading(null);
    setIsLoading(false);

    if (outcome.outcome === 'cancelled') {
      showSnackbar(
        'Checkout closed before payment completed. Tap Pay & Book whenever you are ready.',
        'info'
      );
      return;
    }

    setErrorMessage(outcome.message);
  };

  // Specialist Restriction Screen
  if (user && role === UserRole.AGENT) {
    return (
      <div className="min-h-screen pt-28 pb-20 px-4 bg-[#F4F4F0] dark:bg-[#0B0B0E] flex items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-[#141418] p-8 rounded-[2rem] border border-black/5 dark:border-white/10 shadow-xl text-center space-y-5">
          <div className="w-16 h-16 mx-auto rounded-3xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h2 className="text-2xl font-serif font-bold text-[#191817] dark:text-white">
            Customer Account Required
          </h2>
          <p className="text-sm text-[#6E6C68] dark:text-[#9E9CA8] leading-relaxed">
            You are currently signed in with a Beauty Agent profile. Switch to a customer account to book this appointment.
          </p>
          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              onClick={() => navigate('/services?all=true')}
              className="flex-1 py-3.5 px-4 bg-[#EFEFEA] dark:bg-[#1C1C22] text-[#191817] dark:text-white rounded-2xl text-xs font-bold hover:opacity-90 transition-all cursor-pointer"
            >
              Browse Services
            </button>
            <button
              onClick={async () => {
                const nextPath = prepareAuthRedirect(`/book/${id || service?.id || ''}`);
                await signOut();
                navigate(nextPath);
              }}
              className="flex-1 py-3.5 px-4 bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] rounded-2xl text-xs font-bold hover:opacity-90 transition-all cursor-pointer"
            >
              Switch Account
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (authLoading || !user) {
    return (
      <div className="min-h-screen pt-24 pb-16 flex items-center justify-center bg-[#F4F4F0] dark:bg-[#0B0B0E]">
        <LoadingState message="Checking your session..." />
      </div>
    );
  }

  if (loadingService) {
    return (
      <div className="min-h-screen pt-24 pb-16 flex items-center justify-center bg-[#F4F4F0] dark:bg-[#0B0B0E]">
        <LoadingState message="Preparing booking..." />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="min-h-screen pt-28 pb-16 px-4 max-w-lg mx-auto text-center flex flex-col items-center justify-center bg-[#F4F4F0] dark:bg-[#0B0B0E]">
        <AlertCircle className="w-12 h-12 text-amber-500 mb-4" />
        <h2 className="text-2xl font-serif font-bold text-[#191817] dark:text-white mb-2">Service Not Found</h2>
        <p className="text-sm text-[#6E6C68] dark:text-[#9E9CA8] mb-6">
          The requested service could not be retrieved or is no longer available.
        </p>
        <Link
          to="/services?all=true"
          onClick={() => clearActiveBookingServiceId()}
          className="py-3 px-6 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm"
        >
          Browse All Services
        </Link>
      </div>
    );
  }

  const meta = STEP_META[currentStep];

  const renderVenueAndLiveGpsBlock = () => {
    const venueIcon = (id: BookingAddressType) => {
      switch (id) {
        case 'private_home':
          return <Home className="w-4 h-4 shrink-0" />;
        case 'residential_estate':
          return <Building2 className="w-4 h-4 shrink-0" />;
        case 'hotel_shortlet':
          return <Building className="w-4 h-4 shrink-0" />;
        case 'public_space':
          return <Users className="w-4 h-4 shrink-0" />;
      }
    };

    return (
      <div className="space-y-4 pt-1">
        {/* Mandatory 4-Option Venue / Address Type Selector */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2]">
              Where is this visit taking place?<RequiredMark />
            </span>
            {addressType && (
              <span className="text-[11px] font-semibold text-brand-interactive">
                {formatVenueTypeLabel(addressType)}
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {VENUE_TYPE_OPTIONS.map((opt) => {
              const selected = addressType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setAddressType(opt.id);
                    if (errorMessage) setErrorMessage('');
                  }}
                  className={`relative p-3 rounded-2xl text-left transition-all active:scale-[0.98] cursor-pointer border ${selected
                    ? opt.isCaution
                      ? 'border-amber-500/70 bg-amber-500/10 dark:bg-amber-500/15'
                      : 'border-brand-interactive bg-brand-interactive/10 dark:bg-brand-interactive/20'
                    : showFieldErrors && !addressType
                      ? 'border-rose-500/60 bg-[#EFEFEA] dark:bg-[#202028]'
                      : 'border-transparent bg-[#EFEFEA] dark:bg-[#202028] hover:border-black/10 dark:hover:border-white/15'
                    }`}
                >
                  {selected && (
                    <motion.span
                      layoutId="booking-venue-active"
                      transition={IOS_SPRING}
                      className={`absolute top-2.5 right-2.5 w-4 h-4 rounded-full flex items-center justify-center ${opt.isCaution ? 'bg-amber-500 text-white' : 'bg-brand-interactive text-white'
                        }`}
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </motion.span>
                  )}
                  <div
                    className={`mb-1.5 ${selected
                      ? opt.isCaution
                        ? 'text-amber-700 dark:text-amber-300'
                        : 'text-brand-interactive'
                      : 'text-[#6E6C68] dark:text-[#9694A2]'
                      }`}
                  >
                    {venueIcon(opt.id)}
                  </div>
                  <p className="text-xs sm:text-sm font-bold text-[#191817] dark:text-white leading-tight pr-4">
                    {opt.label}
                  </p>
                  <p className="text-[11px] text-[#6E6C68] dark:text-[#8E8C99] mt-0.5 leading-snug">
                    {opt.shortDesc}
                  </p>
                </button>
              );
            })}
          </div>
          {addressType === 'hotel_shortlet' && (
            <p className="text-[11px] text-amber-700 dark:text-amber-300 border-l-2 border-amber-500 pl-2.5 py-0.5 leading-relaxed">
              Beauty Agents see the venue type before accepting. Standard daylight check-in and safety monitoring apply.
            </p>
          )}
        </div>

        {/* Live Lagos / Ibadan GPS Safety Check */}
        <div className="pt-1">
          {liveVerifiedGps ? (
            <div className="flex items-center justify-between gap-3 py-2.5 px-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/20">
              <div className="flex items-center gap-2.5 min-w-0">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 truncate">
                  Live {liveVerifiedGps.city} location verified
                </span>
              </div>
              <button
                type="button"
                onClick={handleVerifyLiveDeviceGps}
                disabled={locating}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300 hover:underline shrink-0 cursor-pointer"
              >
                {locating ? 'Checking...' : 'Refresh'}
              </button>
            </div>
          ) : (
            <div className="p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-2.5">
              <div className="flex items-start gap-2.5">
                <LocateFixed className="w-4 h-4 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                <div className="text-xs text-[#4F4A59] dark:text-[#D5D1E0] leading-relaxed">
                  <span className="font-bold text-[#191817] dark:text-white block">
                    Confirm you are in Lagos or Ibadan
                  </span>
                  For beauty agent safety, we verify your device GPS before booking. If you are on a laptop or VPN, switch off VPN or open on your phone.
                </div>
              </div>
              <button
                type="button"
                onClick={handleVerifyLiveDeviceGps}
                disabled={locating}
                className="w-full py-2.5 px-4 rounded-xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] text-xs font-bold inline-flex items-center justify-center gap-2 hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
              >
                {locating ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Verifying Live GPS...</span>
                  </>
                ) : (
                  <>
                    <LocateFixed className="w-3.5 h-3.5" />
                    <span>Verify Live Location</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F4F0] dark:bg-[#0B0B0E] text-[#191817] dark:text-white pb-24 pt-16 sm:pt-20 transition-colors">
      {/* Minimal Bento Top Header */}
      <div className="sticky top-16 z-20 w-full bg-[#F4F4F0]/90 dark:bg-[#0B0B0E]/90 backdrop-blur-xl border-b border-black/[0.06] dark:border-white/[0.07]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (currentStep > 1 && !isSuccess) {
                setErrorMessage('');
                setCurrentStep((prev) => (prev - 1) as BookingStep);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                // Deliberately stepping back out of Booking clears auto-redirect, while keeping saved draft fields intact
                clearActiveBookingServiceId();
                navigate(-1);
              }
            }}
            aria-label="Go back"
            className="w-10 h-10 rounded-full bg-white dark:bg-[#16161B] border border-black/[0.06] dark:border-white/[0.08] flex items-center justify-center text-[#191817] dark:text-white hover:border-brand-interactive/50 active:scale-95 transition-all cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="text-center min-w-0">
            <p className="text-sm font-bold text-[#191817] dark:text-white truncate">
              {service.name}
            </p>
            <p className="text-xs text-[#6E6C68] dark:text-[#8E8C99] truncate">
              {service.agentName}
            </p>
          </div>

          {!isSuccess ? <StepRingIndicator step={currentStep} /> : <div className="w-10 shrink-0" />}
        </div>
      </div>

      {/* Main Container */}
      <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        {!isSuccess ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-start">
            {/* LEFT / TOP: Split-weight Greeting & Bento Overview Tiles */}
            <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-36">
              <div className="px-1 pt-1">
                <h1 className="text-3xl sm:text-4xl font-bold tracking-tight leading-tight">
                  <span className="text-[#191817] dark:text-white">{meta.title} </span>
                  <span className="text-[#9E9B95] dark:text-[#6E6C7A] font-medium">{meta.splitMuted}</span>
                </h1>
                <p className="text-sm text-[#6E6C68] dark:text-[#9694A2] mt-1">
                  {meta.sub}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3.5">
                {/* Vivid Royal Violet Tile: Total & Tappable Service Media Preview */}
                <div className="col-span-2 p-5 sm:p-6 rounded-[1.75rem] bg-brand-interactive text-white shadow-[0_14px_34px_rgba(108,53,166,0.28)] relative overflow-hidden">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-white/80 mb-2">
                        {service.category || 'Doorstep session'}
                      </span>
                      <div className="text-3xl sm:text-4xl font-bold tracking-tight tabular-nums">
                        ₦{totalAmount.toLocaleString()}
                      </div>
                      {bookingFeeNgn > 0 ? (
                        <button
                          type="button"
                          aria-expanded={isOverviewFeeExpanded}
                          onClick={() => setIsOverviewFeeExpanded((prev) => !prev)}
                          className="mt-1.5 inline-flex items-center gap-1.5 text-xs sm:text-[13px] font-medium text-white/90 hover:text-white cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded"
                        >
                          <span className="underline underline-offset-4 decoration-white/50 group-hover:decoration-white transition-colors">
                            Includes ₦{bookingFeeNgn.toLocaleString()} service fee
                          </span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 shrink-0 transition-transform duration-200 ${
                              isOverviewFeeExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>
                      ) : (
                        <p className="text-xs text-white/75 mt-1 leading-relaxed">
                          Service fee &amp; escrow cover included
                        </p>
                      )}
                      <div className="mt-3">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewMediaIndex(0);
                            setIsServicePreviewOpen(true);
                          }}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-white/85 hover:text-white underline-offset-4 hover:underline cursor-pointer"
                        >
                          <span>View service details</span>
                          <Maximize2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>

                    {(() => {
                      const firstGallery = service.gallery?.[0];
                      const previewUrl =
                        (service.image && !isVideoUrl(service.image) ? service.image : firstGallery?.thumbnail || firstGallery?.url || service.image) || '';
                      const isVid = isVideoUrl(service.image || firstGallery?.url || '');
                      return (
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewMediaIndex(0);
                            setIsServicePreviewOpen(true);
                          }}
                          aria-label={`Preview ${service.name} details`}
                          className="group relative w-24 h-24 sm:w-28 sm:h-28 rounded-2xl overflow-hidden border-2 border-white/30 bg-black/25 shrink-0 shadow-lg hover:scale-[1.03] active:scale-95 transition-all cursor-pointer"
                        >
                          {previewUrl && !isVideoUrl(previewUrl) ? (
                            <img
                              src={previewUrl}
                              alt={service.name}
                              onError={(e) => {
                                (e.target as HTMLImageElement).src =
                                  'https://images.unsplash.com/photo-1560066984-138dadb4c035?auto=format&fit=crop&w=400&q=80';
                              }}
                              className="w-full h-full object-cover"
                            />
                          ) : isVid && (firstGallery?.url || service.image) ? (
                            <video
                              src={firstGallery?.url || service.image}
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center bg-white/10">
                              <CalendarIcon className="w-7 h-7 text-white/85" />
                            </div>
                          )}

                          <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-lg bg-black/55 backdrop-blur-md text-white flex items-center justify-center border border-white/20">
                            {isVid ? <Play className="w-3 h-3 fill-current" /> : <Maximize2 className="w-3 h-3" />}
                          </span>
                        </button>
                      );
                    })()}
                  </div>

                  {/* Smooth Expandable Full Service Fee Breakdown inside Overview Card */}
                  <AnimatePresence initial={false}>
                    {isOverviewFeeExpanded && bookingFeeNgn > 0 && (
                      <motion.div
                        key="overview-fee-breakdown"
                        initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        animate={prefersReducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                        exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                        transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                        className="overflow-hidden"
                      >
                        <div className="mt-4 pt-3.5 border-t border-white/15 space-y-2 text-xs sm:text-[13px]">
                          <div className="flex items-center justify-between text-white/95">
                            <span className="font-medium truncate pr-3">{service.name}</span>
                            <span className="font-semibold tabular-nums shrink-0">
                              ₦{service.price.toLocaleString()}
                            </span>
                          </div>

                          <div className="pl-3 border-l-2 border-white/25 space-y-1.5 text-white/85">
                            <div className="flex items-center justify-between">
                              <span>Travel &amp; Logistics</span>
                              <span className="font-semibold text-white tabular-nums">
                                ₦{feeBreakdown.travelFeeNgn.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Hygiene &amp; Sanitation</span>
                              <span className="font-semibold text-white tabular-nums">
                                ₦{feeBreakdown.sanitationFeeNgn.toLocaleString()}
                              </span>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Service &amp; Escrow Protection</span>
                              <span className="font-semibold text-white tabular-nums">
                                ₦{feeBreakdown.serviceFeeNgn.toLocaleString()}
                              </span>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-white/15 flex items-center justify-between text-white font-bold">
                            <span>Service fee total</span>
                            <span className="tabular-nums">
                              ₦{bookingFeeNgn.toLocaleString()}
                            </span>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>

                {/* Square Tile 1: Date & Time */}
                <button
                  type="button"
                  onClick={() => setCurrentStep(1)}
                  className="p-4 rounded-[1.5rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] text-left transition-all hover:border-brand-interactive/40 cursor-pointer active:scale-[0.98]"
                >
                  <span className="text-xs text-[#7D7A74] dark:text-[#8E8C99] block mb-2">
                    When
                  </span>
                  <div className="text-base sm:text-lg font-bold text-[#191817] dark:text-white leading-snug">
                    {formatLongDate(date)}
                  </div>
                  <div className="text-xs font-semibold text-brand-interactive mt-1 tabular-nums">
                    {time} &middot; {durationMins}m
                  </div>
                </button>

                {/* Square Tile 2: Protection / Status */}
                <div className="p-4 rounded-[1.5rem] bg-[#EAEAE4] dark:bg-[#1B1B22] flex flex-col justify-between">
                  <span className="text-xs text-[#6E6C68] dark:text-[#8E8C99] block">
                    Protection
                  </span>
                  <div className="mt-2">
                    <div className="inline-flex items-center gap-1.5 text-sm font-bold text-[#191817] dark:text-white">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      <span>Escrow Safe</span>
                    </div>
                    <p className="text-[11px] text-[#6E6C68] dark:text-[#8E8C99] mt-0.5 leading-tight">
                      Free reschedule 4h prior
                    </p>
                  </div>
                </div>
              </div>

              {/* Clean Live Location Pill (Once entered or pinned) */}
              {resolvedAddressSummary && (
                <button
                  type="button"
                  onClick={() => setCurrentStep(2)}
                  className="w-full p-4 rounded-[1.5rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] flex items-center justify-between gap-3 text-left hover:border-brand-interactive/40 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] flex items-center justify-center shrink-0">
                      <MapPin className="w-4 h-4 text-brand-interactive" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-[#7D7A74] dark:text-[#8E8C99]">Doorstep</p>
                      <p className="text-sm font-bold text-[#191817] dark:text-white truncate">
                        {resolvedAddressSummary}
                      </p>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-[#8E8C99] shrink-0" />
                </button>
              )}
            </div>

            {/* RIGHT: Active Step Clean White / Obsidian Bento Sheet */}
            <div className="lg:col-span-7 space-y-4">
              {availability?.isEmergencyOff && (
                <div className="p-4 rounded-[1.5rem] bg-red-500/10 border border-red-500/20 text-red-600 dark:text-red-400 text-xs sm:text-sm flex items-start gap-3">
                  <Ban className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-bold block">Beauty Agent unavailable</strong>
                    This beauty agent is not taking bookings right now. Please try another day.
                  </div>
                </div>
              )}

              {dayOffWarning && (
                <div className="p-4 rounded-[1.5rem] bg-amber-500/10 border border-amber-500/25 text-amber-800 dark:text-amber-300 text-xs sm:text-sm flex items-start gap-3">
                  <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                  <div>{dayOffWarning}</div>
                </div>
              )}

              <AnimatePresence mode="wait">
                {/* STEP 1: SCHEDULE */}
                {currentStep === 1 && (
                  <motion.section
                    key="step-1"
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={IOS_SPRING}
                    className="p-5 sm:p-7 rounded-[2rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] space-y-6"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-[#191817] dark:text-white">
                          Day
                        </span>
                        <input
                          id="booking-date-input"
                          type="date"
                          required
                          min={minDate}
                          max={maxDate}
                          value={date}
                          onChange={(e) => {
                            if (e.target.value) {
                              setHasManuallyPickedDate(true);
                              setDate(e.target.value);
                              if (errorMessage) setErrorMessage('');
                            }
                          }}
                          className="px-3 py-1.5 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] text-xs font-bold text-[#191817] dark:text-white border-0 outline-none cursor-pointer"
                        />
                      </div>

                      <div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hide">
                        {upcomingDays.map((iso) => {
                          const { dayShort, dateNum, monthShort } = formatPillParts(iso, minDate);
                          const isOffDay =
                            Boolean(availability?.days?.length) &&
                            !availability!.days.includes(weekdayName(iso));
                          const isSelected = date === iso;

                          return (
                            <button
                              key={iso}
                              type="button"
                              onClick={() => {
                                setHasManuallyPickedDate(true);
                                setDate(iso);
                                if (errorMessage) setErrorMessage('');
                              }}
                              className={`shrink-0 min-w-[66px] px-3 py-2.5 rounded-2xl text-center transition-all active:scale-95 cursor-pointer ${isSelected
                                ? 'bg-[#191817] text-white dark:bg-white dark:text-[#0B0B0E] shadow-md'
                                : isOffDay
                                  ? 'bg-[#F4F4F0] dark:bg-[#1B1B22] text-[#A5A39D] dark:text-[#55545E] opacity-55 hover:opacity-85'
                                  : 'bg-[#EFEFEA] dark:bg-[#202028] text-[#191817] dark:text-white hover:bg-[#E4E4DC] dark:hover:bg-[#282832]'
                                }`}
                            >
                              <span className="block text-[11px] font-medium opacity-75">
                                {dayShort}
                              </span>
                              <span className="block text-base font-bold leading-tight my-0.5 tabular-nums">
                                {dateNum}
                              </span>
                              <span className="block text-[10px] font-medium opacity-70">
                                {isOffDay ? 'Off' : monthShort}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold text-[#191817] dark:text-white">
                          Arrival time
                        </span>
                        <span className="text-xs text-[#6E6C68] dark:text-[#8E8C99]">
                          8:00 AM – 6:00 PM visits
                        </span>
                      </div>

                      <div className="border-l-2 border-brand-interactive/50 pl-3 py-0.5 text-xs text-[#6E6C68] dark:text-[#9694A2] leading-relaxed">
                        For everyone&apos;s safety, doorstep visits run during daylight hours (8:00 AM – 6:00 PM).
                      </div>

                      {!hasOpenSlotsSelectedDate && !dayOffWarning && (
                        <div className="p-3.5 rounded-2xl bg-[#EFEFEA] dark:bg-[#1F1F27] text-xs sm:text-sm text-[#5E5C58] dark:text-[#A5A3B2]">
                          No slots left for this day — pick another highlighted day above.
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-2.5">
                        {ALL_TIME_SLOTS.map((slot) => {
                          const slotState = getSlotState(
                            slot,
                            bookedSlots,
                            isToday,
                            lagosNow.minutes,
                            durationMins
                          );
                          const isOpen = slotState === 'open';
                          const isSelected = time === slot;

                          return (
                            <button
                              key={slot}
                              type="button"
                              disabled={!isOpen}
                              onClick={() => {
                                setTime(slot);
                                if (errorMessage) setErrorMessage('');
                              }}
                              className={`h-12 sm:h-13 rounded-2xl text-sm font-bold tabular-nums transition-all flex items-center justify-center active:scale-95 ${!isOpen
                                ? 'bg-[#F4F4F0] dark:bg-[#1A1A20] text-[#B0AEA8] dark:text-[#4D4C57] cursor-not-allowed line-through opacity-55'
                                : isSelected
                                  ? 'bg-brand-interactive text-white shadow-md shadow-brand-interactive/25 cursor-pointer'
                                  : 'bg-[#EFEFEA] dark:bg-[#202028] text-[#191817] dark:text-white hover:bg-[#E4E4DC] dark:hover:bg-[#2A2A34] cursor-pointer'
                                }`}
                            >
                              {slot}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleProceedToStep2}
                      disabled={!!dayOffWarning || !!availability?.isEmergencyOff || !hasOpenSlotsSelectedDate}
                      className="w-full py-4 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
                    >
                      Continue to Location
                    </button>
                  </motion.section>
                )}

                {/* STEP 2: TWO-MODE GOOGLE MAP LOCATION CONFIRMATION OR MANUAL FORM */}
                {currentStep === 2 && (
                  <motion.section
                    key={`step-2-${locationMode}`}
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={IOS_SPRING}
                    className="p-5 sm:p-7 rounded-[2rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] space-y-5"
                  >
                    {/* Launch Region Selector Pills + Direct Google Maps Street Search */}
                    <div className="space-y-3">
                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-hide">
                        {LAUNCH_REGIONS.map((reg) => {
                          const active = stateName === reg.id;
                          return (
                            <button
                              key={reg.id}
                              type="button"
                              onClick={() => setStateName(reg.id)}
                              className={`shrink-0 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${active
                                ? 'bg-[#191817] text-white dark:bg-white dark:text-[#0B0B0E]'
                                : 'bg-[#EFEFEA] dark:bg-[#202028] text-[#6E6C68] dark:text-[#9694A2] hover:text-[#191817] dark:hover:text-white'
                                }`}
                            >
                              {reg.shortLabel}
                            </button>
                          );
                        })}
                      </div>

                      <div className="relative">
                        <div className="relative flex items-center">
                          <Search className="w-4 h-4 absolute left-3.5 text-[#8E8C99] pointer-events-none" />
                          <input
                            type="text"
                            value={placeQuery}
                            onChange={(e) => setPlaceQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' && placeQuery.trim().length >= 3) {
                                e.preventDefault();
                                handlePinQueryOnGoogleMaps();
                              }
                            }}
                            placeholder={`Search street, estate, or landmark in ${activeRegion.shortLabel}...`}
                            className="w-full pl-10 pr-24 py-3.5 bg-[#EFEFEA] dark:bg-[#202028] rounded-2xl text-sm font-medium outline-none focus:ring-2 focus:ring-brand-interactive text-[#191817] dark:text-white placeholder:text-[#8E8A82] dark:placeholder:text-[#666473]"
                          />
                          {placeQuery.trim().length >= 3 && (
                            <button
                              type="button"
                              onClick={() => handlePinQueryOnGoogleMaps()}
                              className="absolute right-2 px-3 py-1.5 rounded-xl bg-brand-interactive text-white text-xs font-bold hover:opacity-90 active:scale-95 transition-all cursor-pointer"
                            >
                              Pin Map
                            </button>
                          )}
                        </div>

                        {(searchingPlaces || placeResults.length > 0 || placeQuery.trim().length >= 3) && (
                          <div className="mt-2 rounded-2xl bg-white dark:bg-[#1E1E26] border border-black/[0.08] dark:border-white/[0.1] shadow-xl overflow-hidden divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                            <button
                              type="button"
                              onClick={() => handlePinQueryOnGoogleMaps()}
                              className="w-full px-4 py-3 text-left bg-brand-interactive/[0.06] dark:bg-brand-interactive/15 hover:bg-brand-interactive/15 transition-colors flex items-center justify-between gap-2.5 cursor-pointer"
                            >
                              <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-brand-interactive">
                                <MapPin className="w-4 h-4 shrink-0" />
                                <span>
                                  Pin &ldquo;{placeQuery.trim()}&rdquo; in {activeRegion.shortLabel} on Google Maps
                                </span>
                              </span>
                              <ChevronRight className="w-4 h-4 text-brand-interactive shrink-0" />
                            </button>

                            {searchingPlaces && placeResults.length === 0 ? (
                              <div className="px-4 py-3 text-xs text-[#6E6C68] dark:text-[#9694A2]">
                                Finding streets in {activeRegion.shortLabel}...
                              </div>
                            ) : (
                              placeResults.map((hit) => (
                                <button
                                  key={hit.placeId}
                                  type="button"
                                  onClick={() => handleSelectNigerianPlace(hit)}
                                  className="w-full px-4 py-3 text-left hover:bg-[#F4F4F0] dark:hover:bg-[#282833] transition-colors flex items-start gap-2.5 cursor-pointer"
                                >
                                  <MapPin className="w-4 h-4 text-[#8E8C99] shrink-0 mt-0.5" />
                                  <span className="text-xs sm:text-sm font-medium text-[#191817] dark:text-white leading-snug">
                                    {hit.displayLabel}
                                  </span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* MODE 1: CHOOSE HOW TO SHARE LOCATION */}
                    {locationMode === 'choose' && (
                      <div className="space-y-4">
                        <button
                          type="button"
                          onClick={handleDetectOnGoogleMaps}
                          disabled={locating}
                          className="w-full p-5 sm:p-6 rounded-[1.5rem] bg-brand-interactive text-white text-left shadow-[0_14px_32px_rgba(108,53,166,0.28)] hover:opacity-95 active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
                              {locating ? (
                                <RefreshCw className="w-5 h-5 text-white animate-spin" />
                              ) : (
                                <LocateFixed className="w-5 h-5 text-white" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/15 text-[11px] font-semibold mb-1.5">
                                Fastest &middot; Google Maps
                              </span>
                              <h3 className="text-lg font-bold leading-snug">
                                {locating ? 'Locking your exact spot...' : 'Use My Current Location'}
                              </h3>
                              <p className="text-xs sm:text-sm text-white/80 mt-1 leading-relaxed">
                                {locating
                                  ? 'Getting the sharpest GPS signal on Google Maps...'
                                  : 'Finds your exact spot on Google Maps for you to preview and confirm.'}
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-white/80 shrink-0" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setErrorMessage('');
                            setLocationMode('manual');
                          }}
                          disabled={locating}
                          className="w-full p-5 rounded-[1.5rem] bg-[#EFEFEA] dark:bg-[#202028] text-left hover:bg-[#E5E5DF] dark:hover:bg-[#282833] active:scale-[0.99] transition-all cursor-pointer flex items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4 min-w-0">
                            <div className="w-12 h-12 rounded-2xl bg-white dark:bg-[#16161B] flex items-center justify-center shrink-0 text-[#191817] dark:text-white">
                              <Edit3 className="w-5 h-5" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-base sm:text-lg font-bold text-[#191817] dark:text-white leading-snug">
                                Type Address Manually
                              </h3>
                              <p className="text-xs sm:text-sm text-[#6E6C68] dark:text-[#9694A2] mt-1 leading-relaxed">
                                Booking for a hotel, event venue, or another address across town.
                              </p>
                            </div>
                          </div>
                          <ChevronRight className="w-5 h-5 text-[#8E8C99] shrink-0" />
                        </button>

                        <div className="flex items-center gap-2 text-xs text-[#6E6C68] dark:text-[#9694A2] pt-1">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Your exact location stays hidden until {service.agentName} accepts your booking.</span>
                        </div>
                      </div>
                    )}

                    {/* MODE 2: LIVE GOOGLE MAP VISUAL CONFIRMATION */}
                    {locationMode === 'gps_confirm' && (coords || googleMapQueryPin) && (
                      <div className="space-y-5">
                        {/* Live Embedded Google Map Preview */}
                        <div className="relative rounded-2xl overflow-hidden border border-black/[0.08] dark:border-white/[0.1] bg-[#EFEFEA] dark:bg-[#1E1E26] h-56 sm:h-64">
                          <iframe
                            title="Detected doorstep location on Google Maps"
                            src={
                              coords
                                ? `https://maps.google.com/maps?q=${coords.lat},${coords.lng}&z=18&output=embed`
                                : `https://maps.google.com/maps?q=${encodeURIComponent(googleMapQueryPin)}&z=17&output=embed`
                            }
                            className="w-full h-full border-0"
                            loading="lazy"
                            referrerPolicy="no-referrer-when-downgrade"
                          />
                          <button
                            type="button"
                            onClick={handleDetectOnGoogleMaps}
                            disabled={locating}
                            className="absolute top-3 right-3 px-3 py-1.5 rounded-full bg-white/95 dark:bg-[#16161B]/95 backdrop-blur-md text-xs font-bold text-[#191817] dark:text-white shadow-md border border-black/10 dark:border-white/10 inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${locating ? 'animate-spin' : ''}`} />
                            <span>{locating ? 'Updating...' : 'Use Phone GPS'}</span>
                          </button>
                        </div>

                        {/* Human-Readable Detected Street Card (Zero Raw Coordinates) */}
                        <div className="p-4 rounded-2xl bg-[#F4F4F0] dark:bg-[#202028] flex items-start gap-3">
                          <div
                            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${coords && coords.accuracy > 800
                              ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                              : 'bg-emerald-500 text-white'
                              }`}
                          >
                            {coords && coords.accuracy > 800 ? (
                              <AlertCircle className="w-4 h-4" />
                            ) : (
                              <Check className="w-4 h-4 stroke-[2.8]" />
                            )}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p
                              className={`text-xs font-semibold ${coords && coords.accuracy > 800
                                ? 'text-amber-700 dark:text-amber-400'
                                : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                            >
                              {coords && coords.accuracy > 800
                                ? 'Approximate Wi-Fi / network location — search your street above if off'
                                : 'Pinned on Google Maps'}
                            </p>
                            <p className="text-sm sm:text-base font-bold text-[#191817] dark:text-white leading-snug mt-0.5">
                              {detectedAddressLabel || `${area || stateLabel(stateName)} (Map pin ready)`}
                            </p>
                          </div>
                        </div>

                        {/* Two finishing fields, both required */}
                        <p className="text-[11px] text-[#6E6C68] dark:text-[#9694A2]">
                          <span className="text-red-500 font-bold">*</span> Required. Complete both fields to continue.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className="space-y-1.5 sm:col-span-2">
                            <label
                              htmlFor="booking-gate-note"
                              className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
                            >
                              House / flat number &amp; gate note
                              <RequiredMark />
                            </label>
                            <input
                              id="booking-gate-note"
                              type="text"
                              required
                              aria-invalid={showFieldErrors && Boolean(gpsFieldErrors.gate)}
                              placeholder="e.g. Flat 3B, black gate opposite Zenith Bank"
                              value={gateNote}
                              onChange={(e) => setGateNote(e.target.value)}
                              className={inputClass(showFieldErrors && Boolean(gpsFieldErrors.gate))}
                            />
                            <FieldError message={showFieldErrors ? gpsFieldErrors.gate : undefined} />
                          </div>

                          <div className="sm:col-span-2">
                            <PhoneField
                              value={phone}
                              invalid={showFieldErrors && Boolean(gpsFieldErrors.phone)}
                              onChange={setPhone}
                            />
                          </div>
                        </div>

                        {renderVenueAndLiveGpsBlock()}

                        <div className="space-y-2.5 pt-1">
                          <button
                            type="button"
                            onClick={handleConfirmGpsLocation}
                            className="w-full py-4 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
                          >
                            Confirm Location &amp; Continue
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setErrorMessage('');
                              setLocationMode('manual');
                            }}
                            className="w-full py-3 rounded-2xl text-xs font-bold text-[#6E6C68] dark:text-[#9694A2] hover:text-[#191817] dark:hover:text-white transition-colors cursor-pointer"
                          >
                            Not the right spot? Type address manually instead
                          </button>
                        </div>
                      </div>
                    )}

                    {/* MODE 3: CLEAN MANUAL FORM */}
                    {(locationMode === 'manual' || (locationMode === 'gps_confirm' && !coords && !googleMapQueryPin)) && (
                      <div className="space-y-5">
                        <div className="flex items-center justify-between gap-2 pb-1">
                          <span className="text-sm font-bold text-[#191817] dark:text-white">
                            Enter doorstep address
                          </span>
                          <button
                            type="button"
                            onClick={handleDetectOnGoogleMaps}
                            disabled={locating}
                            className="px-3 py-1.5 rounded-full bg-brand-interactive/12 text-brand-interactive text-xs font-bold inline-flex items-center gap-1.5 hover:bg-brand-interactive hover:text-white transition-all cursor-pointer"
                          >
                            <LocateFixed className="w-3.5 h-3.5" />
                            <span>{locating ? 'Locating...' : 'Use Current Location'}</span>
                          </button>
                        </div>

                        <p className="text-[11px] text-[#6E6C68] dark:text-[#9694A2]">
                          <span className="text-red-500 font-bold">*</span> Required. Optional fields are labelled.
                        </p>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="booking-state"
                              className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
                            >
                              State
                              <RequiredMark />
                            </label>
                            <select
                              id="booking-state"
                              value={stateName}
                              onChange={(e) => setStateName(e.target.value)}
                              className="w-full p-3.5 bg-[#EFEFEA] dark:bg-[#202028] rounded-2xl text-sm font-medium outline-none focus:ring-2 focus:ring-brand-interactive text-[#191817] dark:text-white border-0"
                            >
                              {NG_STATES.map((s) => (
                                <option key={s} value={s}>
                                  {stateLabel(s)}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1.5">
                            <label
                              htmlFor="booking-area"
                              className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
                            >
                              Area / neighborhood
                              <RequiredMark />
                            </label>
                            <input
                              id="booking-area"
                              type="text"
                              required
                              aria-invalid={showFieldErrors && Boolean(manualAddressValidation.fieldErrors.area)}
                              placeholder="e.g. Lekki Phase 1, Bodija"
                              value={area}
                              onChange={(e) => setArea(e.target.value)}
                              className={inputClass(showFieldErrors && Boolean(manualAddressValidation.fieldErrors.area))}
                            />
                            <FieldError message={showFieldErrors ? manualAddressValidation.fieldErrors.area : undefined} />
                          </div>
                        </div>

                        <div className="space-y-1.5">
                          <label
                            htmlFor="booking-street"
                            className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
                          >
                            Street address &amp; house / flat number
                            <RequiredMark />
                          </label>
                          <input
                            id="booking-street"
                            type="text"
                            required
                            aria-invalid={showFieldErrors && Boolean(manualAddressValidation.fieldErrors.street)}
                            placeholder="e.g. Flat 3B, Plot 14 Admiralty Way"
                            value={streetLine}
                            onChange={(e) => setStreetLine(e.target.value)}
                            className={inputClass(showFieldErrors && Boolean(manualAddressValidation.fieldErrors.street))}
                          />
                          <FieldError message={showFieldErrors ? manualAddressValidation.fieldErrors.street : undefined} />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div className="space-y-1.5">
                            <label
                              htmlFor="booking-landmark"
                              className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block"
                            >
                              Landmark or gate note <span className="font-medium opacity-75">(optional)</span>
                            </label>
                            <input
                              id="booking-landmark"
                              type="text"
                              placeholder="e.g. Beside Zenith Bank"
                              value={landmark}
                              onChange={(e) => setLandmark(e.target.value)}
                              className={inputClass(false)}
                            />
                          </div>

                          <PhoneField
                            value={phone}
                            invalid={showFieldErrors && Boolean(manualAddressValidation.fieldErrors.phone)}
                            onChange={setPhone}
                          />
                        </div>

                        {renderVenueAndLiveGpsBlock()}

                        <div className="flex items-center gap-2 text-xs text-[#6E6C68] dark:text-[#9694A2]">
                          <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          <span>Your exact address and phone stay hidden until confirmation.</span>
                        </div>

                        <button
                          type="button"
                          onClick={handleConfirmManualAddress}
                          className="w-full py-4 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
                        >
                          Confirm Address &amp; Continue
                        </button>
                      </div>
                    )}
                  </motion.section>
                )}

                {/* STEP 3: REVIEW & CONFIRM */}
                {currentStep === 3 && (
                  <motion.section
                    key="step-3"
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={IOS_SPRING}
                    className="p-5 sm:p-7 rounded-[2rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] space-y-5"
                  >
                    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.07]">
                      <div className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] flex items-center justify-center shrink-0">
                            <CalendarIcon className="w-4 h-4 text-brand-interactive" />
                          </div>
                          <div>
                            <p className="text-sm font-bold text-[#191817] dark:text-white">
                              {formatLongDate(date)} at {time}
                            </p>
                            <p className="text-xs text-[#6E6C68] dark:text-[#8E8C99]">
                              ~{durationMins} min appointment
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(1)}
                          className="px-3 py-1.5 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] text-xs font-bold text-[#191817] dark:text-white hover:opacity-80 cursor-pointer"
                        >
                          Change
                        </button>
                      </div>

                      <div className="py-3 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4 text-brand-interactive" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#191817] dark:text-white truncate">
                              {resolvedAddressSummary || `${streetLine}, ${area}`}
                            </p>
                            <p className="text-xs text-[#6E6C68] dark:text-[#8E8C99] truncate">
                              {formatVenueTypeLabel(addressType || 'private_home')} · {liveVerifiedGps ? `${liveVerifiedGps.city} GPS verified` : stateLabel(stateName)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setCurrentStep(2)}
                          className="px-3 py-1.5 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] text-xs font-bold text-[#191817] dark:text-white hover:opacity-80 cursor-pointer shrink-0"
                        >
                          Change
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-[#6E6C68] dark:text-[#9694A2] block">
                        Notes for {service.agentName} (optional)
                      </label>
                      <textarea
                        placeholder="Hair texture, skin sensitivities, seating preferences..."
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        className="w-full p-3.5 bg-[#EFEFEA] dark:bg-[#202028] rounded-2xl text-sm h-24 resize-none outline-none focus:ring-2 focus:ring-brand-interactive text-[#191817] dark:text-white placeholder:text-[#9A9790] dark:placeholder:text-[#5F5D6B]"
                      />
                    </div>

                    {!currentUser?.dateOfBirth && (
                      <div className="p-4 rounded-2xl bg-[#F6F5F1] dark:bg-[#1E1E26] border border-black/[0.06] dark:border-white/[0.08]">
                        <DobInput
                          compact
                          value={legacyDob}
                          onChange={setLegacyDob}
                          label="Quick 18+ confirmation (one-time)"
                          helperText="Saved once on your account so you never have to enter it again."
                        />
                      </div>
                    )}

                    <div className="space-y-1 text-xs text-[#6E6C68] dark:text-[#8E8C99]">
                      <p>{CANCELLATION_POLICY}</p>
                      <p>{PAYMENT_NOTE}</p>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => void handleContinueToPaymentStep(e)}
                      disabled={isLoading || savingLegacyDob}
                      className="w-full py-4 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-40 flex items-center justify-center gap-2 shadow-lg"
                    >
                      <span>
                        {savingLegacyDob ? 'Saving Age Check...' : `Continue to Payment · ₦${totalAmount.toLocaleString()}`}
                      </span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </motion.section>
                )}

                {/* STEP 4: PAYSTACK ESCROW PAYMENT OR PAY LATER */}
                {currentStep === 4 && (
                  <motion.section
                    key="step-4"
                    initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={IOS_SPRING}
                    className="p-5 sm:p-7 rounded-[2rem] bg-white dark:bg-[#16161B] border border-black/[0.04] dark:border-white/[0.06] space-y-5"
                  >
                    {/* Line-item summary: single collapsible Service fee row that expands to full 3-part breakdown */}
                    <div className="p-4 sm:p-5 rounded-2xl bg-[#F6F5F1] dark:bg-[#1E1E26] space-y-2.5 text-sm">
                      <div className="flex items-center justify-between gap-3 text-[#191817] dark:text-white">
                        <span className="font-medium truncate">{service.name}</span>
                        <span className="font-semibold tabular-nums shrink-0">
                          ₦{service.price.toLocaleString()}
                        </span>
                      </div>

                      {bookingFeeNgn > 0 && (
                        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.07]">
                          <button
                            type="button"
                            aria-expanded={isCheckoutFeeExpanded}
                            onClick={() => setIsCheckoutFeeExpanded((prev) => !prev)}
                            className="w-full py-1 flex items-center justify-between gap-3 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive rounded-lg"
                          >
                            <span className="inline-flex items-center gap-1.5 min-w-0">
                              <span className="font-medium text-[#191817] dark:text-white group-hover:text-brand-interactive dark:group-hover:text-brand-accent transition-colors">
                                Service fee
                              </span>
                              <span className="text-xs font-semibold text-brand-interactive dark:text-brand-accent underline underline-offset-4 decoration-brand-interactive/45 dark:decoration-brand-accent/45 group-hover:decoration-brand-interactive inline-flex items-center gap-0.5 shrink-0">
                                <span>{isCheckoutFeeExpanded ? 'Hide breakdown' : 'View breakdown'}</span>
                                <ChevronDown
                                  className={`w-3.5 h-3.5 transition-transform duration-200 ${
                                    isCheckoutFeeExpanded ? 'rotate-180' : ''
                                  }`}
                                />
                              </span>
                            </span>
                            <span className="font-semibold text-[#191817] dark:text-white tabular-nums shrink-0">
                              ₦{bookingFeeNgn.toLocaleString()}
                            </span>
                          </button>

                          <AnimatePresence initial={false}>
                            {isCheckoutFeeExpanded && (
                              <motion.div
                                key="checkout-fee-breakdown"
                                initial={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                                animate={prefersReducedMotion ? { opacity: 1 } : { height: 'auto', opacity: 1 }}
                                exit={prefersReducedMotion ? { opacity: 0 } : { height: 0, opacity: 0 }}
                                transition={{ duration: prefersReducedMotion ? 0 : 0.22, ease: [0.22, 1, 0.36, 1] }}
                                className="overflow-hidden"
                              >
                                <div className="mt-2.5 ml-1 pl-3 border-l-2 border-brand-interactive/25 dark:border-brand-accent/30 space-y-1.5 text-xs sm:text-[13px]">
                                  <div className="flex items-center justify-between text-[#5E5C58] dark:text-[#A09EAE]">
                                    <span>Travel &amp; Logistics</span>
                                    <span className="font-semibold text-[#191817] dark:text-white tabular-nums">
                                      ₦{feeBreakdown.travelFeeNgn.toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[#5E5C58] dark:text-[#A09EAE]">
                                    <span>Hygiene &amp; Sanitation</span>
                                    <span className="font-semibold text-[#191817] dark:text-white tabular-nums">
                                      ₦{feeBreakdown.sanitationFeeNgn.toLocaleString()}
                                    </span>
                                  </div>
                                  <div className="flex items-center justify-between text-[#5E5C58] dark:text-[#A09EAE]">
                                    <span>Service &amp; Escrow Protection</span>
                                    <span className="font-semibold text-[#191817] dark:text-white tabular-nums">
                                      ₦{feeBreakdown.serviceFeeNgn.toLocaleString()}
                                    </span>
                                  </div>
                                  <p className="pt-1 text-[11.5px] text-[#7A7684] dark:text-[#8E8A9B] leading-snug">
                                    All three sum up to your ₦{bookingFeeNgn.toLocaleString()} service fee.
                                  </p>
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      )}

                      <div className="pt-2.5 border-t border-black/[0.07] dark:border-white/[0.08] flex items-center justify-between font-bold text-base text-[#191817] dark:text-white">
                        <span>Total due (NGN)</span>
                        <span className="text-lg text-brand-interactive dark:text-brand-accent tabular-nums">
                          ₦{totalAmount.toLocaleString()}
                        </span>
                      </div>
                    </div>

                    {/* Escrow reassurance */}
                    <div className="border-l-2 border-emerald-500 pl-3.5 py-0.5 flex items-start gap-2.5">
                      <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="text-xs leading-relaxed text-[#4F4A59] dark:text-[#C5C0D2]">
                        <span className="font-bold block text-[#191817] dark:text-white">
                          Protected by Everything Beauty Escrow
                        </span>
                        Pay securely with Card, Bank Transfer, USSD, or OPay. Your money stays held in escrow until your session is finished and you share your 4-digit completion code. Full instant refund if your beauty agent declines.
                      </div>
                    </div>

                    {/* Single clear upfront escrow checkout CTA with price inside the button */}
                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => void handlePayNowWithPaystack()}
                        disabled={isLoading}
                        className="w-full min-h-[54px] py-4 px-5 rounded-full bg-brand-interactive hover:bg-[#5B2A90] text-white font-bold text-sm active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2.5 shadow-[0_12px_28px_-8px_rgba(108,53,166,0.45)]"
                      >
                        {paymentActionLoading === 'paystack' ? (
                          <>
                            <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                            <span>Opening Secure Checkout...</span>
                          </>
                        ) : (
                          <>
                            <CreditCard className="w-4 h-4 shrink-0" />
                            <span>Pay &amp; Book · ₦{totalAmount.toLocaleString()}</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 text-[11px] text-[#6E6C68] dark:text-[#8E8C99]">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                        <span>Securely protected by Paystack</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => setCurrentStep(3)}
                        disabled={isLoading}
                        className="font-semibold text-brand-interactive hover:underline cursor-pointer"
                      >
                        Review Details
                      </button>
                    </div>
                  </motion.section>
                )}
              </AnimatePresence>
            </div>
          </div>
        ) : (
          /* SUCCESS SCREEN */
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={IOS_SPRING}
            className="py-12 sm:py-20 flex flex-col items-center text-center max-w-md mx-auto"
          >
            <motion.div
              initial={prefersReducedMotion ? { scale: 1 } : { scale: 0.7 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 420, damping: 22 }}
              className="w-20 h-20 bg-emerald-500 rounded-[1.75rem] flex items-center justify-center text-white mb-6 shadow-[0_14px_34px_rgba(16,185,129,0.3)]"
            >
              <CheckCircle className="w-10 h-10" />
            </motion.div>

            <div className="flex flex-wrap items-center justify-center gap-2 mb-3">
              <span className="px-3 py-1 rounded-full bg-[#EFEFEA] dark:bg-[#1B1B22] text-xs font-bold text-[#6E6C68] dark:text-[#A09EAE]">
                Reference #{confirmedBookingId}
              </span>
              {verifiedPaymentRef ? (
                <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-xs font-bold text-emerald-700 dark:text-emerald-300">
                  Paid in Escrow
                </span>
              ) : (
                <span className="px-3 py-1 rounded-full bg-amber-500/15 text-xs font-bold text-amber-800 dark:text-amber-300">
                  Pay Later in Dashboard
                </span>
              )}
            </div>

            <h2 className="text-3xl font-bold mb-2 text-[#191817] dark:text-white">
              Appointment <span className="text-[#9E9B95] font-medium">{verifiedPaymentRef ? 'paid & booked' : 'reserved'}</span>
            </h2>

            <p className="text-sm text-[#6E6C68] dark:text-[#9694A2] leading-relaxed mb-8">
              Your session with <strong className="text-[#191817] dark:text-white">{service.agentName}</strong> is scheduled for{' '}
              <strong className="text-[#191817] dark:text-white">{formatLongDate(date)} at {time}</strong>.
              {!verifiedPaymentRef && ' Once your beauty agent confirms availability, complete Paystack payment from your dashboard.'}
            </p>

            <div className="w-full space-y-3">
              {user && service.agentId && user.id !== service.agentId && (
                <button
                  type="button"
                  onClick={() =>
                    setChatTarget({
                      agentId: service.agentId,
                      agentName: service.agentName || 'Beauty Agent',
                      agentAvatar: service.agentImage,
                      serviceId: service.id,
                      serviceName: service.name,
                      servicePrice: totalAmount,
                      customerId: user.id,
                      customerName: currentUser?.name || 'Customer',
                      customerAvatar: currentUser?.avatar,
                      booking: pendingBookingId
                        ? {
                          id: pendingBookingId,
                          serviceId: service.id,
                          serviceName: service.name,
                          serviceImage: service.image,
                          customerId: user.id,
                          customerName: currentUser?.name || 'Customer',
                          agentId: service.agentId,
                          agentName: service.agentName || 'Beauty Agent',
                          agentAvatar: service.agentImage,
                          date,
                          time,
                          price: totalAmount,
                          status: 'PENDING' as any,
                          paymentStatus: verifiedPaymentRef ? 'paid' : 'unpaid',
                          address: resolvedAddressSummary || `${streetLine}, ${area}`,
                        }
                        : undefined,
                    })
                  }
                  className="w-full py-4 px-5 bg-brand-interactive hover:bg-[#5B2B8E] text-white rounded-full font-bold text-sm active:scale-[0.98] transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Message {service.agentName}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => navigate('/dashboard')}
                className="w-full py-4 px-5 bg-white dark:bg-[#16161B] text-[#191817] dark:text-white border border-black/[0.06] dark:border-white/[0.08] rounded-full font-bold text-sm hover:opacity-90 active:scale-[0.98] transition-all cursor-pointer"
              >
                View in Dashboard
              </button>
            </div>
          </motion.div>
        )}
      </main>

      {/* Conversion-Safe In-Flow Service Quick Preview Overlay */}
      <AnimatePresence>
        {isServicePreviewOpen && service && (() => {
          const galleryItems: ServiceGalleryItem[] =
            service.gallery && service.gallery.length > 0
              ? service.gallery
              : service.image
                ? [{ type: isVideoUrl(service.image) ? 'video' : 'image', url: service.image }]
                : [];
          const activeMedia = galleryItems[previewMediaIndex] || galleryItems[0];

          return (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsServicePreviewOpen(false)}
              className="fixed inset-0 z-50 bg-black/65 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-4"
              role="dialog"
              aria-modal="true"
              aria-label={`${service.name} quick preview`}
            >
              <motion.div
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 28, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
                transition={IOS_SPRING}
                onClick={(e) => e.stopPropagation()}
                className="w-full sm:max-w-lg bg-white dark:bg-[#16161B] rounded-t-[2rem] sm:rounded-[2rem] overflow-hidden border border-black/[0.06] dark:border-white/[0.08] shadow-2xl max-h-[88vh] flex flex-col"
              >
                <div className="relative h-64 sm:h-72 bg-black overflow-hidden shrink-0 select-none">
                  <motion.div
                    key={previewMediaIndex}
                    drag={galleryItems.length > 1 ? 'x' : false}
                    dragConstraints={{ left: 0, right: 0 }}
                    dragElastic={0.25}
                    onDragEnd={(_, info) => {
                      if (galleryItems.length <= 1) return;
                      if (info.offset.x < -36 || info.velocity.x < -280) {
                        setPreviewMediaIndex((prev) => (prev < galleryItems.length - 1 ? prev + 1 : 0));
                      } else if (info.offset.x > 36 || info.velocity.x > 280) {
                        setPreviewMediaIndex((prev) => (prev > 0 ? prev - 1 : galleryItems.length - 1));
                      }
                    }}
                    className="w-full h-full cursor-grab active:cursor-grabbing"
                  >
                    {activeMedia?.type === 'video' ? (
                      <video
                        src={activeMedia.url}
                        poster={activeMedia.thumbnail || undefined}
                        controls
                        playsInline
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : activeMedia?.url ? (
                      <img
                        src={activeMedia.url}
                        alt={service.name}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center bg-brand-interactive/20 text-white font-bold">
                        {service.name}
                      </div>
                    )}
                  </motion.div>

                  <button
                    type="button"
                    onClick={() => setIsServicePreviewOpen(false)}
                    aria-label="Close service preview"
                    className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center cursor-pointer active:scale-95 transition-all z-10"
                  >
                    <X className="w-4 h-4" />
                  </button>

                  {galleryItems.length > 1 && (
                    <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/45 backdrop-blur-md">
                      {galleryItems.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPreviewMediaIndex(idx)}
                          aria-label={`View media ${idx + 1}`}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${idx === previewMediaIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/45'
                            }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-5 sm:p-6 space-y-4 overflow-y-auto">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <span className="inline-block px-2.5 py-1 rounded-full bg-[#EFEFEA] dark:bg-[#22222A] text-[11px] font-semibold text-[#5E5C58] dark:text-[#A8A6B4] mb-2">
                        {service.category || 'Doorstep beauty'}
                      </span>
                      <h3 className="text-xl font-bold text-[#191817] dark:text-white leading-snug">
                        {service.name}
                      </h3>
                      <p className="text-xs text-[#6E6C68] dark:text-[#9694A2] mt-0.5">
                        with <span className="font-semibold text-[#191817] dark:text-white">{service.agentName}</span>
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <span className="text-lg font-bold text-brand-interactive tabular-nums block">
                        ₦{service.price.toLocaleString()}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs text-[#6E6C68] dark:text-[#9694A2]">
                        <Clock className="w-3 h-3" />
                        <span>~{durationMins}m</span>
                      </span>
                    </div>
                  </div>

                  {service.rating > 0 && (
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                      <Star className="w-3.5 h-3.5 fill-current" />
                      <span>{service.rating.toFixed(1)}</span>
                      {service.reviewCount > 0 && (
                        <span className="opacity-75">({service.reviewCount} reviews)</span>
                      )}
                    </div>
                  )}

                  {service.description && (
                    <p className="text-sm text-[#5E5C58] dark:text-[#A5A3B2] leading-relaxed">
                      {service.description}
                    </p>
                  )}

                  {service.features && service.features.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-xs font-bold text-[#191817] dark:text-white">
                        Included in this session
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {service.features.slice(0, 6).map((feat, i) => (
                          <span
                            key={i}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#EFEFEA] dark:bg-[#22222A] text-xs font-medium text-[#191817] dark:text-white"
                          >
                            <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                            <span>{feat}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="p-4 sm:px-6 border-t border-black/[0.06] dark:border-white/[0.07] bg-white dark:bg-[#16161B]">
                  <button
                    type="button"
                    onClick={() => setIsServicePreviewOpen(false)}
                    className="w-full py-3.5 rounded-2xl bg-[#191817] dark:bg-white text-white dark:text-[#0B0B0E] font-bold text-sm hover:opacity-90 active:scale-[0.99] transition-all cursor-pointer"
                  >
                    Continue Booking
                  </button>
                </div>
              </motion.div>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Unified Permanent Chat Drawer (usable immediately after booking) */}
      <BookingChatDrawer
        target={chatTarget}
        isOpen={Boolean(chatTarget)}
        onClose={() => setChatTarget(null)}
        currentUserId={user?.id || currentUser?.id || ''}
        currentUserName={currentUser?.name || 'Customer'}
        currentUserRole="CUSTOMER"
      />
    </div>
  );
};

export default Booking;
