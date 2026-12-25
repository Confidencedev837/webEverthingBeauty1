/**
 * Pure-TypeScript Lagos & Ibadan launch area coordinates & Haversine distance helpers.
 * Used only when a customer explicitly taps "Near Me" (never auto-prompted on load).
 */
import { isWithinLaunchCities, OUTSIDE_LAUNCH_AREA_MESSAGE } from './launchLocations';

export interface Coordinates {
  lat: number;
  lng: number;
}

export const NEAR_ME_MIN_KM = 10;
export const NEAR_ME_MAX_KM = 40;
export const NEAR_ME_RADIUS_OPTIONS = [10, 20, 30, 40] as const;
export const NEAR_ME_DEFAULT_KM = 20;

const AREA_COORDINATES: ReadonlyArray<{ keywords: string[]; coords: Coordinates }> = [
  // Lagos Island & Lekki Axis
  { keywords: ['lekki phase 1', 'lekki', 'ikate', 'osapa', 'agungi', 'jakande', 'ologolo'], coords: { lat: 6.4474, lng: 3.4737 } },
  { keywords: ['victoria island', 'vi', 'v.i', 'oniru'], coords: { lat: 6.4281, lng: 3.4219 } },
  { keywords: ['ikoyi', 'banana island'], coords: { lat: 6.4549, lng: 3.4346 } },
  { keywords: ['ajah', 'sangotedo', 'chevron', 'vgc', 'orchid'], coords: { lat: 6.4698, lng: 3.5852 } },
  { keywords: ['lagos island', 'marina', 'cms'], coords: { lat: 6.4541, lng: 3.3947 } },
  // Lagos Mainland
  { keywords: ['ikeja', 'allen', 'opebi', 'alausa', 'ikeja gra'], coords: { lat: 6.6018, lng: 3.3515 } },
  { keywords: ['yaba', 'akoka', 'ebute metta', 'sabo'], coords: { lat: 6.5095, lng: 3.3711 } },
  { keywords: ['surulere', 'bode thomas', 'adeniran'], coords: { lat: 6.4969, lng: 3.3489 } },
  { keywords: ['gbagada', 'anthony', 'maryland'], coords: { lat: 6.5568, lng: 3.3869 } },
  { keywords: ['magodo', 'omole', 'ojodu', 'berger'], coords: { lat: 6.6215, lng: 3.3792 } },
  { keywords: ['ogba', 'agege', 'abule egba', 'iyana ipaja'], coords: { lat: 6.6342, lng: 3.3292 } },
  { keywords: ['festac', 'amuwo', 'mile 2', 'isolo', 'okota'], coords: { lat: 6.4664, lng: 3.2835 } },
  { keywords: ['oshodi', 'mushin', 'ilupeju', 'shomolu', 'bariga', 'ketu'], coords: { lat: 6.5553, lng: 3.3436 } },
  { keywords: ['ikorodu'], coords: { lat: 6.6194, lng: 3.5105 } },
  { keywords: ['badagry'], coords: { lat: 6.4316, lng: 2.8876 } },
  { keywords: ['epe'], coords: { lat: 6.5841, lng: 3.9834 } },

  // Ibadan Districts
  { keywords: ['bodija', 'old bodija', 'new bodija', 'ashi', 'ui', 'university of ibadan', 'samonda', 'sango'], coords: { lat: 7.4258, lng: 3.9082 } },
  { keywords: ['akobo', 'general gas', 'kolapo ishola', 'basorun', 'bashorun'], coords: { lat: 7.4281, lng: 3.9498 } },
  { keywords: ['jericho', 'iyaganku', 'agodi', 'mokola', 'idi ishin', 'nihort'], coords: { lat: 7.3921, lng: 3.8768 } },
  { keywords: ['ring road', 'oluyole', 'challenge', 'felele', 'molete', 'oke ado', 'new garage'], coords: { lat: 7.3563, lng: 3.8669 } },
  { keywords: ['dugbe', 'oke bola', 'apata'], coords: { lat: 7.3864, lng: 3.8809 } },
  { keywords: ['iwo road', 'alakia', 'moniya', 'ojoo'], coords: { lat: 7.4021, lng: 3.9389 } },

  // Broad launch city fallbacks matched after specific neighborhoods
  { keywords: ['lagos'], coords: { lat: 6.5244, lng: 3.3792 } },
  { keywords: ['ibadan', 'oyo'], coords: { lat: 7.3775, lng: 3.947 } },
];

/** Validates latitude/longitude pairs to avoid NaN or out-of-range distance crashes. */
export function isValidCoords(coords?: Coordinates | null): coords is Coordinates {
  if (!coords) return false;
  return (
    Number.isFinite(coords.lat) &&
    Number.isFinite(coords.lng) &&
    Math.abs(coords.lat) <= 90 &&
    Math.abs(coords.lng) <= 180
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesAreaKeyword(normalizedLocation: string, keyword: string): boolean {
  const escaped = escapeRegExp(keyword.trim());
  const pattern = new RegExp(`(?:^|[^a-z0-9])${escaped}(?:$|[^a-z0-9])`);
  return pattern.test(normalizedLocation);
}

/** Resolves a Nigerian city or neighborhood label to approximate coordinates. */
export function resolveAreaCoordinates(locationText?: string): Coordinates | null {
  if (!locationText) return null;
  const normalized = locationText.toLowerCase().trim();
  if (!normalized) return null;

  for (const entry of AREA_COORDINATES) {
    if (entry.keywords.some((kw) => matchesAreaKeyword(normalized, kw))) {
      return entry.coords;
    }
  }
  return null;
}

/** Haversine distance in kilometers between two lat/lng points. */
export function getDistanceKm(a: Coordinates, b: Coordinates): number {
  if (!isValidCoords(a) || !isValidCoords(b)) return Number.NaN;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(Math.max(0, h))));
}

/** Computes approximate distance (km) from user coordinates to a specialist/service location string. */
export function getDistanceKmToLocation(
  userCoords: Coordinates | null,
  targetLocation?: string
): number | null {
  if (!isValidCoords(userCoords) || !targetLocation) return null;
  const targetCoords = resolveAreaCoordinates(targetLocation);
  if (!targetCoords) return null;
  const dist = getDistanceKm(userCoords, targetCoords);
  return Number.isFinite(dist) ? dist : null;
}

/** Formats distance cleanly for UI badges/subtitles. */
export function formatDistanceAway(km: number): string {
  if (!Number.isFinite(km) || km < 0) return 'Nearby';
  if (km < 2) return 'Nearby';
  return `~${Math.round(km)} km away`;
}

/** Formats "< X km · humanized travel time" from customer coordinates to specialist area. */
export function formatDistanceAndEta(km: number): string {
  if (!Number.isFinite(km) || km < 0) return 'Nearby';
  const upperKm = Math.max(1, Math.ceil(km));
  // Average urban speed (~25 km/h) for a realistic, grounded ETA
  const rawMins = Math.max(3, Math.round((km / 25) * 60));

  let etaText: string;
  if (rawMins < 5) {
    etaText = 'a few mins away';
  } else if (rawMins <= 55) {
    etaText = `about ${rawMins} mins away`;
  } else if (rawMins <= 74) {
    etaText = 'about 1 hr away';
  } else {
    let hrs = Math.floor(rawMins / 60);
    let remMins = Math.round((rawMins % 60) / 5) * 5;
    if (remMins === 60) {
      hrs += 1;
      remMins = 0;
    }
    etaText =
      remMins > 0
        ? `about ${hrs} hr ${remMins} mins away`
        : `about ${hrs} hrs away`;
  }

  return `< ${upperKm} km · ${etaText}`;
}

interface NominatimAddress {
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
  quarter?: string;
  village?: string;
  town?: string;
  city?: string;
  county?: string;
  state?: string;
}

interface NominatimReverseResponse {
  address?: NominatimAddress;
}

const AREA_LABEL_CACHE_PREFIX = 'eb_area_label_';

/**
 * Turns coordinates into a short human place name such as "Lekki, Lagos".
 * Uses OpenStreetMap Nominatim (no key, no extra package). Returns null on any failure
 * so the UI can fall back to a neutral label instead of showing an error.
 */
export async function reverseGeocodeAreaLabel(
  coords: Coordinates,
  signal?: AbortSignal
): Promise<string | null> {
  if (!isValidCoords(coords)) return null;
  let cacheKey = '';
  try {
    cacheKey = `${AREA_LABEL_CACHE_PREFIX}${coords.lat.toFixed(3)}_${coords.lng.toFixed(3)}`;
    const cached = sessionStorage.getItem(cacheKey);
    if (cached) return cached;
  } catch {
    // Session storage can be blocked in private mode; continue without cache.
  }

  try {
    const url =
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&addressdetails=1` +
      `&accept-language=en&lat=${coords.lat}&lon=${coords.lng}`;
    const res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
    if (!res.ok) return null;

    const body = (await res.json()) as NominatimReverseResponse;
    const a = body.address;
    if (!a) return null;

    const local = a.suburb || a.neighbourhood || a.quarter || a.city_district || a.village;
    const city = a.city || a.town || a.county;
    const state = a.state ? a.state.replace(/\s+State$/i, '') : '';

    const parts = [local, city && city !== local ? city : state].filter(
      (p): p is string => Boolean(p && p.trim())
    );
    const label = parts.length > 0 ? parts.join(', ') : state || null;

    if (label) {
      try {
        sessionStorage.setItem(cacheKey, label);
      } catch {
        // Ignore cache write failures.
      }
    }
    return label;
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') return null;
    return null;
  }
}

/** Opt-in browser geolocation request triggered ONLY by an explicit user tap. */
export function requestOptInUserCoordinates(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Location detection is not supported on this browser.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        if (!isWithinLaunchCities(coords.lat, coords.lng)) {
          reject(new Error(OUTSIDE_LAUNCH_AREA_MESSAGE));
          return;
        }
        resolve(coords);
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location access was turned off. Allow location in your browser settings to see beauty agents near you.'
            )
          );
          return;
        }
        reject(new Error('We could not pinpoint your location right now. Please try again.'));
      },
      {
        enableHighAccuracy: true,
        timeout: 9000,
        maximumAge: 180_000,
      }
    );
  });
}
