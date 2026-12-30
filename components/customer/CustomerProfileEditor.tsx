import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  motion,
  AnimatePresence,
  LayoutGroup,
  useReducedMotion,
  type Transition,
} from 'framer-motion';
import {
  Camera,
  User,
  Phone,
  Check,
  LocateFixed,
  Search,
  MapPin,
  ArrowUpRight,
  ExternalLink,
  X,
  Home,
  Store,
  LogOut,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useSnackbar } from '../Snackbar';
import { updateAgentProfile, uploadMedia } from '../../services/supabaseService';
import { saveProfileSafetyInfo, isValidNigerianPhone11 } from '../../services/safetyService';
import { compressImageForUpload } from '../../services/imageOptimizer';
import { validateMediaSignature } from '../../services/mediaCompressor';

const IOS_SPRING: Transition = {
  type: 'spring',
  stiffness: 430,
  damping: 34,
  mass: 0.78,
};

import { isWithinLaunchCities, OUTSIDE_LAUNCH_AREA_MESSAGE } from '../../services/launchLocations';

interface LaunchCityOption {
  id: string;
  label: string;
  searchContext: string;
  centerLat: number;
  centerLng: number;
  viewbox: string;
}

const LAUNCH_CITIES: readonly LaunchCityOption[] = [
  { id: 'Lagos', label: 'Lagos', searchContext: 'Lagos', centerLat: 6.5244, centerLng: 3.3792, viewbox: '2.70,6.72,4.38,6.35' },
  { id: 'Ibadan', label: 'Ibadan', searchContext: 'Ibadan, Oyo', centerLat: 7.3775, centerLng: 3.947, viewbox: '3.72,7.58,4.12,7.18' },
];

type VisitPreference = 'home' | 'studio' | 'both';

const VISIT_PREFERENCES: ReadonlyArray<{
  id: VisitPreference;
  label: string;
  icon: React.ReactNode;
}> = [
  { id: 'home', label: 'Home visit', icon: <Home className="w-3.5 h-3.5" /> },
  { id: 'studio', label: 'In-studio', icon: <Store className="w-3.5 h-3.5" /> },
  { id: 'both', label: 'Either works', icon: <Check className="w-3.5 h-3.5" /> },
];

interface PlaceSuggestion {
  id: string;
  label: string;
  lat: number;
  lng: number;
}

const MAX_AVATAR_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const BIO_MAX_LENGTH = 240;

function isWithinLaunchNigeria(lat: number, lng: number): boolean {
  return isWithinLaunchCities(lat, lng);
}

function sampleHighPrecisionGps(timeoutMs = 10000): Promise<GeolocationPosition> {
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
      window.clearTimeout(sampleTimer);
      window.clearTimeout(hardTimer);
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
      window.clearTimeout(sampleTimer);
      window.clearTimeout(hardTimer);
      reject(err);
    };

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        if (!bestPos || pos.coords.accuracy < bestPos.coords.accuracy) {
          bestPos = pos;
        }
        if (pos.coords.accuracy <= 20) {
          finish(pos);
        }
      },
      (err) => fail(err),
      { enableHighAccuracy: true, maximumAge: 0, timeout: timeoutMs }
    );

    const sampleTimer = window.setTimeout(() => {
      if (bestPos) finish(bestPos);
    }, 2400);

    const hardTimer = window.setTimeout(() => {
      if (bestPos) finish(bestPos);
      else fail(new Error('Location timed out'));
    }, timeoutMs);
  });
}

export function sanitizeCustomerPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('234') && digits.length > 11) {
    digits = `0${digits.slice(3)}`;
  }
  return digits.slice(0, 11);
}

export function isValidCustomerPhone(phone: string): boolean {
  return /^0[789][01]\d{8}$/.test(phone);
}

function normalizeVisitPref(raw?: string): VisitPreference {
  const val = (raw || '').toLowerCase();
  if (val === 'studio' || val === 'shop' || val === 'in-shop') return 'studio';
  if (val === 'both' || val === 'hybrid') return 'both';
  return 'home';
}

function mapVisitPrefToDb(pref: VisitPreference): 'mobile' | 'studio' | 'hybrid' {
  if (pref === 'studio') return 'studio';
  if (pref === 'both') return 'hybrid';
  return 'mobile';
}

export interface CustomerProfileEditorProps {
  /** Automatically opens the Google Maps location finder panel on mount when true. */
  defaultOpenLocationFinder?: boolean;
  onRequestSignOut?: () => void;
  onSaved?: () => void;
}

const CustomerProfileEditor: React.FC<CustomerProfileEditorProps> = ({
  defaultOpenLocationFinder = false,
  onRequestSignOut,
  onSaved,
}) => {
  const { user, currentUser, refreshProfile } = useAuth();
  const { showSnackbar } = useSnackbar();
  const prefersReducedMotion = useReducedMotion();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [avatarUrl, setAvatarUrl] = useState<string>(currentUser?.avatar || '');
  const [avatarBroken, setAvatarBroken] = useState<boolean>(false);
  const [uploadingAvatar, setUploadingAvatar] = useState<boolean>(false);

  const [fullName, setFullName] = useState<string>(currentUser?.name || '');
  const [bio, setBio] = useState<string>(currentUser?.bio || '');
  const [visitPref, setVisitPref] = useState<VisitPreference>(() =>
    normalizeVisitPref(currentUser?.serviceType)
  );
  const [phone, setPhone] = useState<string>(
    currentUser?.phone ? sanitizeCustomerPhone(currentUser.phone) : ''
  );
  const [editableAddress, setEditableAddress] = useState<string>(
    currentUser?.address || ''
  );
  const [trustedName, setTrustedName] = useState<string>(
    currentUser?.emergencyContactName || ''
  );
  const [trustedPhone, setTrustedPhone] = useState<string>(
    currentUser?.emergencyContactPhone ? sanitizeCustomerPhone(currentUser.emergencyContactPhone) : ''
  );
  const [trustedRelation, setTrustedRelation] = useState<string>(
    currentUser?.emergencyContactRelationship || ''
  );
  const [savingProfile, setSavingProfile] = useState<boolean>(false);

  const [isLocationFinderOpen, setIsLocationFinderOpen] = useState<boolean>(
    defaultOpenLocationFinder
  );
  const [selectedCityId, setSelectedCityId] = useState<string>('Lagos');
  const [locatingGps, setLocatingGps] = useState<boolean>(false);
  const [locationNotice, setLocationNotice] = useState<string>('');
  const [streetSearchQuery, setStreetSearchQuery] = useState<string>('');
  const [placeSuggestions, setPlaceSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState<boolean>(false);
  const [googleMapEmbedTarget, setGoogleMapEmbedTarget] = useState<string>(
    currentUser?.address ? `${currentUser.address}, Nigeria` : ''
  );
  const [detectedAccuracyMeters, setDetectedAccuracyMeters] = useState<number | null>(null);

  useEffect(() => {
    if (defaultOpenLocationFinder) {
      setIsLocationFinderOpen(true);
    }
  }, [defaultOpenLocationFinder]);

  useEffect(() => {
    if (!currentUser) return;
    setAvatarUrl(currentUser.avatar || '');
    setAvatarBroken(false);
    setFullName(currentUser.name || '');
    setBio(currentUser.bio || '');
    setVisitPref(normalizeVisitPref(currentUser.serviceType));
    setPhone(currentUser.phone ? sanitizeCustomerPhone(currentUser.phone) : '');
    setEditableAddress(currentUser.address || '');
    setTrustedName(currentUser.emergencyContactName || '');
    setTrustedPhone(
      currentUser.emergencyContactPhone ? sanitizeCustomerPhone(currentUser.emergencyContactPhone) : ''
    );
    setTrustedRelation(currentUser.emergencyContactRelationship || '');
    if (currentUser.address && !googleMapEmbedTarget) {
      setGoogleMapEmbedTarget(`${currentUser.address}, Nigeria`);
    }
  }, [
    currentUser?.id,
    currentUser?.avatar,
    currentUser?.name,
    currentUser?.bio,
    currentUser?.serviceType,
    currentUser?.phone,
    currentUser?.address,
    currentUser?.emergencyContactName,
    currentUser?.emergencyContactPhone,
    currentUser?.emergencyContactRelationship,
  ]);

  const activeCity = useMemo(
    () => LAUNCH_CITIES.find((c) => c.id === selectedCityId) || LAUNCH_CITIES[0],
    [selectedCityId]
  );

  // Live street & estate search biased to the selected Nigerian launch city
  useEffect(() => {
    const q = streetSearchQuery.trim();
    if (!isLocationFinderOpen || q.length < 2) {
      setPlaceSuggestions([]);
      setSearchingPlaces(false);
      return;
    }

    const controller = new AbortController();
    setSearchingPlaces(true);

    const timer = window.setTimeout(async () => {
      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          `${q} ${activeCity.searchContext}`
        )}&lat=${activeCity.centerLat}&lon=${activeCity.centerLng}&limit=7&lang=en`;

        const nominatimUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=ng&viewbox=${activeCity.viewbox}&bounded=1&addressdetails=1&limit=5&q=${encodeURIComponent(
          q
        )}`;

        const [photonRes, nomRes] = await Promise.allSettled([
          fetch(photonUrl, { signal: controller.signal }),
          fetch(nominatimUrl, { signal: controller.signal }),
        ]);

        const hits: PlaceSuggestion[] = [];
        const seenLabels = new Set<string>();

        if (photonRes.status === 'fulfilled' && photonRes.value.ok) {
          const data = (await photonRes.value.json()) as {
            features?: Array<{
              geometry?: { coordinates?: [number, number] };
              properties?: Record<string, string | undefined>;
            }>;
          };
          for (const feat of data.features || []) {
            const coords = feat.geometry?.coordinates;
            const props = feat.properties || {};
            if (!coords || String(props.countrycode || '').toUpperCase() !== 'NG') continue;
            const [lng, lat] = coords;
            if (!isWithinLaunchNigeria(lat, lng)) continue;

            const parts = [
              props.name,
              props.street,
              props.district || props.locality || props.city,
              props.state || activeCity.label,
            ].filter((p): p is string => Boolean(p && p.trim()));

            const dedupedParts = Array.from(new Set(parts));
            const label = dedupedParts.join(', ');
            const key = label.toLowerCase();
            if (!label || seenLabels.has(key)) continue;
            seenLabels.add(key);

            hits.push({
              id: `ph-${lat.toFixed(5)}-${lng.toFixed(5)}`,
              label,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            });
          }
        }

        if (nomRes.status === 'fulfilled' && nomRes.value.ok) {
          const rows = (await nomRes.value.json()) as Array<{
            place_id: number | string;
            display_name?: string;
            lat?: string;
            lon?: string;
          }>;
          for (const row of rows || []) {
            const lat = Number(row.lat);
            const lng = Number(row.lon);
            if (!isWithinLaunchNigeria(lat, lng)) continue;
            const label = (row.display_name || '')
              .replace(/,\s*Nigeria$/i, '')
              .split(',')
              .slice(0, 4)
              .map((s) => s.trim())
              .filter(Boolean)
              .join(', ');
            const key = label.toLowerCase();
            if (!label || seenLabels.has(key)) continue;
            seenLabels.add(key);

            hits.push({
              id: `nm-${row.place_id}`,
              label,
              lat: Number(lat.toFixed(6)),
              lng: Number(lng.toFixed(6)),
            });
          }
        }

        setPlaceSuggestions(hits.slice(0, 5));
      } catch {
        // Request cancelled or offline
      } finally {
        setSearchingPlaces(false);
      }
    }, 260);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [streetSearchQuery, activeCity, isLocationFinderOpen]);

  const handleAvatarFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !user) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      showSnackbar('Please choose a JPG, PNG, or WebP photo.', 'error');
      return;
    }

    if (file.size > MAX_AVATAR_BYTES) {
      showSnackbar('Please choose an image smaller than 8 MB.', 'error');
      return;
    }

    setUploadingAvatar(true);
    try {
      const sig = await validateMediaSignature(file);
      if (!sig.valid || sig.kind !== 'image') {
        showSnackbar(sig.error || 'Please choose a real JPG, PNG, or WebP photo.', 'error');
        return;
      }
      const optimized = await compressImageForUpload(file, 480, 0.84, 'avatar');
      const uploaded = await uploadMedia(user.id, optimized, 'avatars');
      if (uploaded.error || !uploaded.url) {
        showSnackbar(uploaded.error || 'Could not upload your photo right now.', 'error');
        return;
      }

      const saveRes = await updateAgentProfile(user.id, { avatarUrl: uploaded.url });
      if (!saveRes.success) {
        showSnackbar(saveRes.error || 'Could not attach your new profile photo.', 'error');
        return;
      }

      setAvatarUrl(uploaded.url);
      setAvatarBroken(false);
      await refreshProfile();
      showSnackbar('Your profile photo looks great — saved!', 'success');
    } catch {
      showSnackbar('Something went wrong while uploading your photo.', 'error');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleFindExactGpsOnGoogle = async () => {
    setIsLocationFinderOpen(true);
    setLocationNotice('');
    setDetectedAccuracyMeters(null);

    if (!navigator.geolocation) {
      setLocationNotice(
        'Automatic location is not available on this device. Just type your street or estate below to pin it on the map.'
      );
      return;
    }

    setLocatingGps(true);
    try {
      const pos = await sampleHighPrecisionGps(10000);
      const lat = Number(pos.coords.latitude.toFixed(6));
      const lng = Number(pos.coords.longitude.toFixed(6));
      const acc = Math.round(pos.coords.accuracy);

      if (!isWithinLaunchNigeria(lat, lng)) {
        setLocationNotice(OUTSIDE_LAUNCH_AREA_MESSAGE);
        return;
      }

      setDetectedAccuracyMeters(acc);
      setGoogleMapEmbedTarget(`${lat},${lng}`);

      let resolvedText = `${lat}, ${lng}`;
      try {
        const controller = new AbortController();
        const timeout = window.setTimeout(() => controller.abort(), 5500);
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=18&addressdetails=1`,
          { signal: controller.signal }
        );
        window.clearTimeout(timeout);

        if (res.ok) {
          const data = (await res.json()) as {
            display_name?: string;
            address?: Record<string, string | undefined>;
          };
          const addr = data.address || {};
          const parts = [
            addr.house_number && addr.road
              ? `${addr.house_number} ${addr.road}`
              : addr.road || addr.pedestrian,
            addr.suburb || addr.neighbourhood || addr.quarter || addr.city_district,
            addr.city || addr.town || addr.state,
          ].filter(Boolean);

          if (parts.length > 0) {
            resolvedText = parts.join(', ');
          } else if (data.display_name) {
            resolvedText = data.display_name
              .replace(/,\s*Nigeria$/i, '')
              .split(',')
              .slice(0, 4)
              .map((s) => s.trim())
              .join(', ');
          }
        }
      } catch {
        // Keep coordinate pin if reverse lookup is slow
      }

      setEditableAddress(resolvedText);
      showSnackbar(
        'Location pinned! Add your house number or gate detail below and save.',
        'success'
      );
    } catch {
      setLocationNotice(
        'Location access was turned off or timed out. No worries — type your street or estate below to pin it on the map.'
      );
    } finally {
      setLocatingGps(false);
    }
  };

  const handlePickSuggestion = (hit: PlaceSuggestion) => {
    setGoogleMapEmbedTarget(`${hit.lat},${hit.lng}`);
    setEditableAddress(hit.label);
    setStreetSearchQuery('');
    setPlaceSuggestions([]);
    setLocationNotice('');
    setDetectedAccuracyMeters(null);
  };

  const handlePinTypedStreetOnGoogle = () => {
    const clean = streetSearchQuery.trim();
    if (clean.length < 3) return;
    const combined = `${clean}, ${activeCity.searchContext}, Nigeria`;
    setGoogleMapEmbedTarget(combined);
    setEditableAddress(`${clean}, ${activeCity.label}`);
    setStreetSearchQuery('');
    setPlaceSuggestions([]);
    setLocationNotice('');
    setDetectedAccuracyMeters(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;

    const trimmedName = fullName.trim();
    const cleanedPhone = sanitizeCustomerPhone(phone);
    const trimmedLocation = editableAddress.trim();
    const trimmedBio = bio.trim().slice(0, BIO_MAX_LENGTH);

    if (trimmedName.length < 2) {
      showSnackbar('Please enter your name so your beauty agent knows who to ask for.', 'error');
      return;
    }

    if (cleanedPhone.length > 0 && !isValidCustomerPhone(cleanedPhone)) {
      showSnackbar(
        'Please enter a valid 11-digit Nigerian phone number starting with 0 (e.g. 08012345678).',
        'error'
      );
      return;
    }

    const cleanedTrustedPhone = sanitizeCustomerPhone(trustedPhone);
    if (cleanedTrustedPhone.length > 0 && !isValidNigerianPhone11(cleanedTrustedPhone)) {
      showSnackbar(
        'Enter a valid 11-digit Nigerian phone number for your trusted contact (e.g. 08012345678).',
        'error'
      );
      return;
    }

    setSavingProfile(true);
    const res = await updateAgentProfile(user.id, {
      fullName: trimmedName,
      phone: cleanedPhone,
      location: trimmedLocation,
      bio: trimmedBio,
      serviceType: mapVisitPrefToDb(visitPref),
    });

    if (res.success && (trustedName.trim() || cleanedTrustedPhone || currentUser?.emergencyContactPhone)) {
      const safetyRes = await saveProfileSafetyInfo(user.id, {
        emergencyContactName: trustedName.trim(),
        emergencyContactPhone: cleanedTrustedPhone,
        emergencyContactRelationship: trustedRelation.trim(),
      });
      if (!safetyRes.success) {
        setSavingProfile(false);
        showSnackbar(safetyRes.error || 'Could not save your trusted contact right now.', 'error');
        return;
      }
    }
    setSavingProfile(false);

    if (!res.success) {
      showSnackbar(res.error || 'Could not save your profile right now.', 'error');
      return;
    }

    await refreshProfile();
    setIsLocationFinderOpen(false);
    showSnackbar('All saved! Your profile and doorstep details are up to date.', 'success');
    onSaved?.();
  };

  const isDirty = useMemo(() => {
    const origName = (currentUser?.name || '').trim();
    const origBio = (currentUser?.bio || '').trim();
    const origPref = normalizeVisitPref(currentUser?.serviceType);
    const origPhone = sanitizeCustomerPhone(currentUser?.phone || '');
    const origLoc = (currentUser?.address || '').trim();
    const origTrustedName = (currentUser?.emergencyContactName || '').trim();
    const origTrustedPhone = sanitizeCustomerPhone(currentUser?.emergencyContactPhone || '');
    const origTrustedRel = (currentUser?.emergencyContactRelationship || '').trim();

    return (
      fullName.trim() !== origName ||
      bio.trim() !== origBio ||
      visitPref !== origPref ||
      sanitizeCustomerPhone(phone) !== origPhone ||
      editableAddress.trim() !== origLoc ||
      trustedName.trim() !== origTrustedName ||
      sanitizeCustomerPhone(trustedPhone) !== origTrustedPhone ||
      trustedRelation.trim() !== origTrustedRel
    );
  }, [fullName, bio, visitPref, phone, editableAddress, trustedName, trustedPhone, trustedRelation, currentUser]);

  const googleMapsExternalUrl = useMemo(() => {
    const target = googleMapEmbedTarget || editableAddress.trim();
    if (!target) return '';
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(target)}`;
  }, [googleMapEmbedTarget, editableAddress]);

  const firstInitial = (fullName || currentUser?.name || 'U')
    .trim()
    .slice(0, 1)
    .toUpperCase();

  return (
    <LayoutGroup id="customer-profile-editor">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
        {/* Left Column: Strictly Circular Profile Photo Ring + Friendly Reassurance */}
        <div className="lg:col-span-4 space-y-5">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              {/* 100% Circular Profile Picture Ring (Never squircle) */}
              <div className="w-20 h-20 sm:w-24 sm:h-24 aspect-square rounded-full p-[3px] bg-gradient-to-tr from-[#32104D] via-[#6C35A6] to-[#F43F5E] shadow-[0_10px_26px_-6px_rgba(108,53,166,0.45)]">
                <div className="w-full h-full aspect-square rounded-full bg-white dark:bg-[#14121C] p-[2px]">
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    aria-label="Change profile picture"
                    className="relative w-full h-full aspect-square rounded-full overflow-hidden bg-brand-surface dark:bg-[#211C2E] flex items-center justify-center group cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                  >
                    {avatarUrl && !avatarBroken ? (
                      <img
                        src={avatarUrl}
                        alt={fullName || 'Your profile picture'}
                        onError={() => setAvatarBroken(true)}
                        className="w-full h-full aspect-square rounded-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                    ) : (
                      <span className="text-2xl font-bold text-brand-interactive dark:text-brand-accent">
                        {firstInitial}
                      </span>
                    )}

                    <span className="absolute inset-0 rounded-full bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                      <Camera className="w-5 h-5" />
                    </span>
                  </button>
                </div>
              </div>

              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                title="Upload profile picture"
                aria-label="Upload profile picture"
                className="absolute -bottom-0.5 -right-0.5 w-8 h-8 aspect-square rounded-full bg-brand-interactive hover:bg-[#5B2B8E] text-white border-2 border-white dark:border-[#14121C] shadow-md flex items-center justify-center transition-transform active:scale-90 cursor-pointer disabled:opacity-60"
              >
                <Camera className="w-3.5 h-3.5" />
              </button>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleAvatarFileChange}
                className="hidden"
              />
            </div>

            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-[#191521] dark:text-white truncate">
                {fullName.trim() || currentUser?.name || 'Your Profile'}
              </h2>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] truncate mt-0.5">
                {currentUser?.email}
              </p>
              <button
                type="button"
                disabled={uploadingAvatar}
                onClick={() => fileInputRef.current?.click()}
                className="mt-2 text-xs font-semibold text-brand-interactive dark:text-brand-accent hover:underline cursor-pointer disabled:opacity-50"
              >
                {uploadingAvatar ? 'Uploading photo...' : 'Change profile photo'}
              </button>
            </div>
          </div>

          <p className="text-sm text-[#5E586B] dark:text-[#A8A3B5] leading-relaxed">
            Adding a clear photo and a friendly note about yourself helps verified beauty agents recognize you and prepare well for your visit. Your phone number and exact home address stay private until a booking is confirmed.
          </p>
        </div>

        {/* Right Column: Open Hairline Profile & Google Location Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-8 divide-y divide-[#E3D9F0] dark:divide-[#231F2D] border-t border-[#E3D9F0] dark:border-[#231F2D]"
        >
          {/* 1. Full Name */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 sm:items-center">
            <label
              htmlFor="cust-profile-name"
              className="text-sm font-semibold text-[#191521] dark:text-white"
            >
              Your name <span className="text-rose-500">*</span>
            </label>
            <div className="sm:col-span-2 relative">
              <User className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="cust-profile-name"
                type="text"
                required
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="What should your beauty agent call you?"
                className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
              />
            </div>
          </div>

          {/* 2. Short Bio & Styling / Home-Visit Preferences */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 sm:items-start">
            <div className="sm:pt-2">
              <label
                htmlFor="cust-profile-bio"
                className="text-sm font-semibold text-[#191521] dark:text-white block"
              >
                Short bio & preferences
              </label>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 leading-relaxed">
                Helps beauty agents tailor your session smoothly.
              </p>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <textarea
                id="cust-profile-bio"
                rows={3}
                maxLength={BIO_MAX_LENGTH}
                value={bio}
                onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX_LENGTH))}
                placeholder="Tell beauty agents a little about yourself, your go-to styles, or home-visit setup (e.g. 'Love knotless braids & soft glam, gated estate with visitor parking, prefer morning sessions')."
                className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] leading-relaxed resize-y focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
              />
              <div className="flex items-center justify-between gap-2 text-xs text-[#5E586B] dark:text-[#A09BAE]">
                <span>Visible to beauty agents when you book so they know how best to serve you.</span>
                <span className="tabular-nums shrink-0">
                  {bio.length}/{BIO_MAX_LENGTH}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Preferred Visit Style (Morphing iOS Segment) */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 sm:items-center">
            <span className="text-sm font-semibold text-[#191521] dark:text-white">
              How you prefer visits
            </span>
            <div className="sm:col-span-2">
              <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-brand-interactive/[0.07] dark:bg-white/[0.06]">
                {VISIT_PREFERENCES.map((opt) => {
                  const selected = visitPref === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setVisitPref(opt.id)}
                      className={`relative min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                        selected
                          ? 'text-white'
                          : 'text-[#5E586B] dark:text-[#A8A3B5] hover:text-[#191521] dark:hover:text-white'
                      }`}
                    >
                      {selected && (
                        <motion.span
                          layoutId="cust-visit-pref-indicator"
                          transition={IOS_SPRING}
                          className="absolute inset-0 rounded-lg bg-gradient-to-r from-[#6C35A6] to-[#562688] shadow-sm"
                          aria-hidden="true"
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        {opt.icon}
                        <span>{opt.label}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 4. Nigerian Phone Number */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 sm:items-start">
            <label
              htmlFor="cust-profile-phone"
              className="text-sm font-semibold text-[#191521] dark:text-white sm:pt-3"
            >
              Phone number
            </label>
            <div className="sm:col-span-2 space-y-1.5">
              <div className="relative">
                <Phone className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="cust-profile-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  maxLength={11}
                  value={phone}
                  onChange={(e) => setPhone(sanitizeCustomerPhone(e.target.value))}
                  placeholder="08012345678"
                  className="w-full min-h-[46px] pl-10 pr-10 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium tabular-nums text-[#191521] dark:text-white placeholder:text-[#968FA6] focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
                />
                {isValidCustomerPhone(phone) && (
                  <Check className="w-4 h-4 text-emerald-500 absolute right-3.5 top-1/2 -translate-y-1/2 stroke-[2.6]" />
                )}
              </div>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                Enter the 11-digit Nigerian number you're easiest to reach on (e.g. 08012345678) so your beauty agent can call when arriving.
              </p>
            </div>
          </div>

          {/* 5. Idiot-Proof Google Location Finder + Editable Doorstep Address */}
          <div className="py-6 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 sm:items-start">
            <div className="sm:pt-1">
              <label
                htmlFor="cust-profile-address"
                className="text-sm font-semibold text-[#191521] dark:text-white block"
              >
                Doorstep location
              </label>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] mt-1 leading-relaxed">
                Pin your live spot first, then add your house or gate details below.
              </p>
            </div>

            <div className="sm:col-span-2 space-y-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.96 }}
                  onClick={() => void handleFindExactGpsOnGoogle()}
                  disabled={locatingGps}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shadow-[0_6px_18px_-4px_rgba(108,53,166,0.45)] cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
                >
                  <LocateFixed
                    className={`w-4 h-4 shrink-0 ${locatingGps ? 'animate-spin' : ''}`}
                  />
                  <span>
                    {locatingGps
                      ? 'Finding your exact spot...'
                      : 'Pin My Live Location'}
                  </span>
                </motion.button>

                <button
                  type="button"
                  onClick={() => setIsLocationFinderOpen((open) => !open)}
                  aria-expanded={isLocationFinderOpen}
                  className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] hover:border-brand-interactive text-xs sm:text-sm font-semibold text-[#191521] dark:text-white inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Search className="w-3.5 h-3.5 text-brand-interactive" />
                  <span>
                    {isLocationFinderOpen ? 'Hide Street Search' : 'Search Street & Area'}
                  </span>
                </button>
              </div>

              <AnimatePresence initial={false}>
                {(isLocationFinderOpen || googleMapEmbedTarget) && (
                  <motion.div
                    key="google-location-drawer"
                    layout
                    initial={
                      prefersReducedMotion
                        ? false
                        : { opacity: 0, height: 0, scale: 0.98 }
                    }
                    animate={{ opacity: 1, height: 'auto', scale: 1 }}
                    exit={{ opacity: 0, height: 0, scale: 0.98 }}
                    transition={IOS_SPRING}
                    style={{ originY: 0 }}
                    className="overflow-hidden"
                  >
                    <div className="p-4 rounded-2xl bg-white dark:bg-[#15131D] border border-[#DFD2F2] dark:border-[#2C253A] space-y-3.5 shadow-[0_8px_24px_-8px_rgba(108,53,166,0.12)]">
                      {isLocationFinderOpen && (
                        <div className="space-y-3">
                          <div className="flex flex-col sm:flex-row gap-2.5">
                            <select
                              value={selectedCityId}
                              onChange={(e) => setSelectedCityId(e.target.value)}
                              aria-label="Select your city"
                              className="min-h-[42px] px-3 py-2 rounded-xl bg-[#F7F3FC] dark:bg-[#1E1A29] border border-[#DDD1EE] dark:border-[#322B42] text-xs sm:text-sm font-semibold text-[#191521] dark:text-white focus:outline-none focus:ring-2 focus:ring-brand-interactive sm:w-44 shrink-0"
                            >
                              {LAUNCH_CITIES.map((city) => (
                                <option key={city.id} value={city.id}>
                                  {city.label}
                                </option>
                              ))}
                            </select>

                            <div className="relative flex-1">
                              <Search className="w-4 h-4 text-[#8C859B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                              <input
                                type="text"
                                value={streetSearchQuery}
                                onChange={(e) => setStreetSearchQuery(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handlePinTypedStreetOnGoogle();
                                  }
                                }}
                                placeholder={`Type your street, estate, or bus stop in ${activeCity.label}...`}
                                className="w-full min-h-[42px] pl-9 pr-9 py-2 rounded-xl bg-[#F7F3FC] dark:bg-[#1E1A29] border border-[#DDD1EE] dark:border-[#322B42] text-xs sm:text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#8C859B] focus:outline-none focus:ring-2 focus:ring-brand-interactive"
                              />
                              {streetSearchQuery && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStreetSearchQuery('');
                                    setPlaceSuggestions([]);
                                  }}
                                  aria-label="Clear street search"
                                  className="absolute right-3 top-1/2 -translate-y-1/2 text-[#8C859B] hover:text-[#191521] dark:hover:text-white cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </div>

                          {(searchingPlaces ||
                            placeSuggestions.length > 0 ||
                            streetSearchQuery.trim().length >= 3) && (
                            <div className="rounded-xl border border-[#E5DAF3] dark:border-[#2E273D] divide-y divide-[#EDE5F7] dark:divide-[#262033] overflow-hidden bg-[#FCFAFF] dark:bg-[#1A1624]">
                              {searchingPlaces && (
                                <div className="px-3.5 py-2.5 text-xs text-[#5E586B] dark:text-[#A09BAE]">
                                  Looking up streets in {activeCity.label}...
                                </div>
                              )}

                              {placeSuggestions.map((hit) => (
                                <button
                                  key={hit.id}
                                  type="button"
                                  onClick={() => handlePickSuggestion(hit)}
                                  className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm text-[#191521] dark:text-white hover:bg-brand-interactive/10 flex items-center gap-2.5 transition-colors cursor-pointer"
                                >
                                  <MapPin className="w-3.5 h-3.5 text-brand-interactive shrink-0" />
                                  <span className="truncate">{hit.label}</span>
                                </button>
                              ))}

                              {streetSearchQuery.trim().length >= 3 && (
                                <button
                                  type="button"
                                  onClick={handlePinTypedStreetOnGoogle}
                                  className="w-full px-3.5 py-2.5 text-left text-xs sm:text-sm font-semibold text-brand-interactive hover:bg-brand-interactive/10 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                                >
                                  <span>
                                    Pin &ldquo;{streetSearchQuery.trim()}&rdquo; in{' '}
                                    {activeCity.label} directly on Google Maps
                                  </span>
                                  <ArrowUpRight className="w-4 h-4 shrink-0" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {locationNotice && (
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 px-3 py-2.5 rounded-xl leading-relaxed">
                          {locationNotice}
                        </p>
                      )}

                      {detectedAccuracyMeters !== null && detectedAccuracyMeters > 800 && (
                        <p className="text-xs font-medium text-amber-700 dark:text-amber-300 bg-amber-500/10 px-3 py-2.5 rounded-xl leading-relaxed">
                          Your indoor/Wi-Fi GPS signal is a little wide (~
                          {Math.round(detectedAccuracyMeters / 100) * 100}m). Double-check the map
                          below and type your exact street and house number so your beauty agent arrives
                          at the right gate.
                        </p>
                      )}

                      {googleMapEmbedTarget && (
                        <div className="space-y-2">
                          <div className="relative w-full h-48 rounded-xl overflow-hidden border border-[#E3D9F0] dark:border-[#2D253C] bg-[#EFEAF7] dark:bg-[#1C1826]">
                            <iframe
                              title="Your pinned Google Maps location"
                              src={`https://maps.google.com/maps?q=${encodeURIComponent(
                                googleMapEmbedTarget
                              )}&z=16&output=embed`}
                              loading="lazy"
                              referrerPolicy="no-referrer-when-downgrade"
                              className="w-full h-full border-0"
                            />
                          </div>
                          {googleMapsExternalUrl && (
                            <div className="flex items-center justify-between gap-2 text-xs text-[#5E586B] dark:text-[#A09BAE]">
                              <span>Pinned on Google Maps</span>
                              <a
                                href={googleMapsExternalUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-brand-interactive hover:underline inline-flex items-center gap-1"
                              >
                                <span>Open in Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Editable Full Street Address, House Number & Landmark Field */}
              <div className="space-y-2">
                <label
                  htmlFor="cust-profile-address"
                  className="text-xs font-semibold text-[#463F54] dark:text-[#C5C0D2] block"
                >
                  Add or edit your exact street, house number & landmark
                </label>
                <textarea
                  id="cust-profile-address"
                  rows={3}
                  value={editableAddress}
                  onChange={(e) => setEditableAddress(e.target.value)}
                  placeholder="e.g. Plot 14B Admiralty Way, Lekki Phase 1, Lagos — black gate beside Fidelity Bank"
                  className="w-full px-4 py-3 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] leading-relaxed resize-y focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
                />
                <p className="text-xs text-[#5E586B] dark:text-[#A8A3B5] leading-relaxed">
                  Feel free to edit what Google found or add your house number, estate name, gate color, or a nearby landmark. Clear details help your Beauty Agent find your doorstep easily and get to you right on time.
                </p>
              </div>
            </div>
          </div>

          {/* 6. Optional Trusted Contact (Uber-style safety sharing) */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-3 sm:gap-6 items-start">
            <div className="space-y-1">
              <span className="text-sm font-semibold text-[#191521] dark:text-white inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-brand-interactive shrink-0" />
                <span>Trusted contact</span>
              </span>
              <p className="text-xs text-[#5E586B] dark:text-[#A09BAE] leading-relaxed">
                Optional. Lets you share your live visit details on WhatsApp in one tap.
              </p>
            </div>
            <div className="sm:col-span-2 space-y-2.5">
              <input
                type="text"
                value={trustedName}
                onChange={(e) => setTrustedName(e.target.value)}
                placeholder="Trusted friend or family member name"
                className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  value={trustedPhone}
                  onChange={(e) => setTrustedPhone(sanitizeCustomerPhone(e.target.value))}
                  placeholder="08012345678"
                  className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] tabular-nums focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
                />
                <input
                  type="text"
                  value={trustedRelation}
                  onChange={(e) => setTrustedRelation(e.target.value)}
                  placeholder="Relationship (e.g. Sister, Partner)"
                  className="w-full px-4 py-2.5 rounded-xl bg-white dark:bg-[#15131D] border border-[#DDD1EE] dark:border-[#2C2638] text-sm font-medium text-[#191521] dark:text-white placeholder:text-[#968FA6] focus:outline-none focus:border-brand-interactive focus:ring-2 focus:ring-brand-interactive/20"
                />
              </div>
            </div>
          </div>

          {/* 7. Read-only Account Email */}
          <div className="py-5 grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-6 sm:items-center">
            <span className="text-sm font-semibold text-[#191521] dark:text-white">
              Account email
            </span>
            <div className="sm:col-span-2 text-sm text-[#5E586B] dark:text-[#A09BAE] truncate">
              {currentUser?.email}
            </div>
          </div>

          {/* Submit & Optional Sign Out */}
          <div className="pt-6 flex flex-wrap items-center justify-between gap-4">
            <motion.button
              type="submit"
              whileTap={
                prefersReducedMotion || savingProfile || !isDirty
                  ? undefined
                  : { scale: 0.97 }
              }
              disabled={savingProfile || !isDirty}
              className="min-h-[46px] px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#6C35A6] to-[#562688] hover:from-[#773CB5] hover:to-[#5F2B96] text-white text-sm font-semibold inline-flex items-center gap-2 shadow-[0_8px_22px_-4px_rgba(108,53,166,0.42)] transition-all disabled:opacity-45 disabled:shadow-none disabled:cursor-not-allowed cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-interactive"
            >
              <Check className="w-4 h-4" />
              <span>{savingProfile ? 'Saving changes...' : 'Save Profile'}</span>
            </motion.button>

            {onRequestSignOut && (
              <button
                type="button"
                onClick={onRequestSignOut}
                className="min-h-[44px] px-4 py-2.5 rounded-xl text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </LayoutGroup>
  );
};

export default CustomerProfileEditor;
