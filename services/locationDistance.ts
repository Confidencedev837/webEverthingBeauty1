/**
 * Pure-TypeScript Nigerian launch area coordinates & Haversine distance helpers.
 * Used only when a customer explicitly taps "Near Me" (never auto-prompted on load).
 */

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
  { keywords: ['lekki phase 1', 'lekki'], coords: { lat: 6.4474, lng: 3.4737 } },
  { keywords: ['victoria island', 'vi', 'v.i'], coords: { lat: 6.4281, lng: 3.4219 } },
  { keywords: ['ikoyi'], coords: { lat: 6.4549, lng: 3.4346 } },
  { keywords: ['ajah', 'sangotedo', 'chevron'], coords: { lat: 6.4698, lng: 3.5852 } },
  { keywords: ['lagos island', 'marina', 'cms'], coords: { lat: 6.4541, lng: 3.3947 } },
  // Lagos Mainland
  { keywords: ['ikeja', 'allen', 'opebi', 'alausa'], coords: { lat: 6.6018, lng: 3.3515 } },
  { keywords: ['yaba', 'akoka', 'ebute metta'], coords: { lat: 6.5095, lng: 3.3711 } },
  { keywords: ['surulere', 'bode thomas', 'adeniran'], coords: { lat: 6.4969, lng: 3.3489 } },
  { keywords: ['gbagada', 'anthony', 'maryland'], coords: { lat: 6.5568, lng: 3.3869 } },
  { keywords: ['magodo', 'omole', 'ojodu', 'berger'], coords: { lat: 6.6215, lng: 3.3792 } },
  { keywords: ['ogba', 'agege', 'abule egba'], coords: { lat: 6.6342, lng: 3.3292 } },
  { keywords: ['festac', 'amuwo', 'mile 2', 'isolo', 'okota'], coords: { lat: 6.4664, lng: 3.2835 } },
  { keywords: ['oshodi', 'mushin', 'ilupeju'], coords: { lat: 6.5553, lng: 3.3436 } },
  { keywords: ['ikorodu'], coords: { lat: 6.6194, lng: 3.5105 } },
  { keywords: ['badagry'], coords: { lat: 6.4316, lng: 2.8876 } },
  { keywords: ['epe'], coords: { lat: 6.5841, lng: 3.9834 } },

  // FCT Abuja
  { keywords: ['wuse', 'wuse 2', 'wuse ii'], coords: { lat: 9.0747, lng: 7.476 } },
  { keywords: ['maitama'], coords: { lat: 9.0882, lng: 7.4934 } },
  { keywords: ['garki'], coords: { lat: 9.0319, lng: 7.4828 } },
  { keywords: ['asokoro'], coords: { lat: 9.0479, lng: 7.5155 } },
  { keywords: ['jabi', 'utako', 'life camp'], coords: { lat: 9.0643, lng: 7.4244 } },
  { keywords: ['gwarinpa'], coords: { lat: 9.1099, lng: 7.4042 } },
  { keywords: ['kubwa'], coords: { lat: 9.1538, lng: 7.322 } },
  { keywords: ['lugbe'], coords: { lat: 8.9868, lng: 7.3728 } },

  // Rivers / Port Harcourt (specific districts first; plain 'gra' moved below city entries)
  { keywords: ['new gra', 'port harcourt', 'phc'], coords: { lat: 4.8242, lng: 7.003 } },
  { keywords: ['trans amadi', 'trans-amadi', 'rumuola', 'rumuokoro', 'choba'], coords: { lat: 4.8472, lng: 7.0186 } },

  // South-West States
  { keywords: ['bodija', 'ring road', 'ibadan', 'oyo'], coords: { lat: 7.3775, lng: 3.947 } },
  { keywords: ['abeokuta', 'mowe', 'ibafo', 'sagamu', 'ota', 'ogun'], coords: { lat: 7.1475, lng: 3.3619 } },
  { keywords: ['osogbo', 'ife', 'ile-ife', 'osun'], coords: { lat: 7.7827, lng: 4.5418 } },
  { keywords: ['akure', 'ondo'], coords: { lat: 7.2571, lng: 5.2058 } },
  { keywords: ['ado ekiti', 'ado-ekiti', 'ekiti'], coords: { lat: 7.6211, lng: 5.2215 } },

  // Additional States present in Specialist Profile dropdown & live profiles
  { keywords: ['enugu', 'nsukka'], coords: { lat: 6.4584, lng: 7.5464 } },
  { keywords: ['asaba', 'warri', 'delta'], coords: { lat: 6.1982, lng: 6.7318 } },
  { keywords: ['awka', 'onitsha', 'nnewi', 'anambra'], coords: { lat: 6.2105, lng: 7.072 } },
  { keywords: ['benin city', 'benin', 'edo'], coords: { lat: 6.335, lng: 5.6037 } },
  { keywords: ['kaduna', 'zaria'], coords: { lat: 10.5105, lng: 7.4165 } },
  { keywords: ['kano'], coords: { lat: 12.0022, lng: 8.592 } },
  { keywords: ['calabar', 'cross river'], coords: { lat: 4.9757, lng: 8.3417 } },
  { keywords: ['uyo', 'akwa ibom'], coords: { lat: 5.0377, lng: 7.9128 } },
  { keywords: ['bauchi'], coords: { lat: 10.3158, lng: 9.8442 } },

  // Broad state/axis fallbacks matched only after specific cities/neighborhoods
  { keywords: ['lagos'], coords: { lat: 6.5244, lng: 3.3792 } },
  { keywords: ['abuja', 'fct'], coords: { lat: 9.0765, lng: 7.3986 } },
  { keywords: ['rivers', 'gra'], coords: { lat: 4.8242, lng: 7.003 } },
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
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Location access was turned off. Allow location in your browser settings to see specialists near you.'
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
