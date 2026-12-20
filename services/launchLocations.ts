/**
 * Single source of truth for Everything Beauty's active launch cities: Lagos and Ibadan ONLY.
 * Used across booking, profile editing, GPS pinning, and "Near Me" discovery.
 */

export type LaunchCityId = 'Lagos' | 'Ibadan';

export interface LaunchCityRegion {
  id: LaunchCityId;
  label: string;
  shortLabel: string;
  sampleAreas: string;
  center: { lat: number; lng: number };
  bounds: {
    latMin: number;
    latMax: number;
    lngMin: number;
    lngMax: number;
  };
  /** Photon/Nominatim bbox format: minLon,minLat,maxLon,maxLat */
  bbox: string;
  neighborhoods: readonly string[];
}

export const LAUNCH_CITY_REGIONS: readonly LaunchCityRegion[] = [
  {
    id: 'Lagos',
    label: 'Lagos',
    shortLabel: 'Lagos',
    sampleAreas: 'Lekki, Victoria Island, Ikoyi, Ikeja, Yaba, Surulere, Ajah',
    center: { lat: 6.5244, lng: 3.3792 },
    bounds: { latMin: 6.35, latMax: 6.72, lngMin: 2.7, lngMax: 4.38 },
    bbox: '2.70,6.35,4.38,6.72',
    neighborhoods: [
      'lagos',
      'lekki',
      'victoria island',
      'vi',
      'ikoyi',
      'ikeja',
      'yaba',
      'surulere',
      'ajah',
      'gbagada',
      'maryland',
      'magodo',
      'ogba',
      'festac',
      'amuwo',
      'isolo',
      'oshodi',
      'ikotun',
      'egbeda',
      'alimosho',
      'sangotedo',
      'chevron',
      'vgc',
      'banana island',
      'oniru',
      'anthony',
      'ojodu',
      'berger',
      'ikorodu',
      'apapa',
      'mushin',
      'shomolu',
      'bariga',
      'ketu',
      'mile 12',
      'agege',
      'abule egba',
      'iyana ipaja',
      'badagry',
      'epe',
      'okota',
      'ikate',
      'osapa',
      'agungi',
      'jakande',
      'ologolo',
      'orchid',
    ],
  },
  {
    id: 'Ibadan',
    label: 'Ibadan',
    shortLabel: 'Ibadan',
    sampleAreas: 'Bodija, Ring Road, Akobo, Jericho, Oluyole, Challenge, UI',
    center: { lat: 7.3775, lng: 3.947 },
    bounds: { latMin: 7.18, latMax: 7.58, lngMin: 3.72, lngMax: 4.12 },
    bbox: '3.72,7.18,4.12,7.58',
    neighborhoods: [
      'ibadan',
      'oyo',
      'bodija',
      'ring road',
      'akobo',
      'jericho',
      'oluyole',
      'dugbe',
      'challenge',
      'agodi',
      'iyaganku',
      'mokola',
      'sango',
      'samonda',
      'ui',
      'university of ibadan',
      'alakia',
      'iwo road',
      'apata',
      'bashorun',
      'basorun',
      'ashibodija',
      'ashi',
      'moniya',
      'ojoo',
      'eleiyele',
      'eleyele',
      'nihort',
      'felele',
      'molete',
      'oke ado',
      'oke bola',
      'new garage',
      'akinyemi',
      'idi ishin',
      'kolapo ishola',
      'general gas',
      'olodo',
    ],
  },
] as const;

export const LAUNCH_CITY_NAMES: readonly LaunchCityId[] = ['Lagos', 'Ibadan'];

export const OUTSIDE_LAUNCH_AREA_MESSAGE =
  "We're currently live in Lagos and Ibadan only — bookings in your area are coming soon!";

export const OUTSIDE_LAUNCH_AREA_SHORT =
  'Coming soon to your area — currently live in Lagos and Ibadan only.';

/**
 * Checks whether GPS coordinates fall inside Lagos or Ibadan launch boundaries.
 */
export function detectLaunchCityFromCoords(
  lat: number,
  lng: number
): LaunchCityId | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  for (const region of LAUNCH_CITY_REGIONS) {
    const { latMin, latMax, lngMin, lngMax } = region.bounds;
    if (lat >= latMin && lat <= latMax && lng >= lngMin && lng <= lngMax) {
      return region.id;
    }
  }
  return null;
}

export function isWithinLaunchCities(lat: number, lng: number): boolean {
  return detectLaunchCityFromCoords(lat, lng) !== null;
}

/**
 * Infers `'Lagos' | 'Ibadan' | null` from a freeform city/address string.
 */
export function detectLaunchCityFromText(raw?: string | null): LaunchCityId | null {
  const text = String(raw || '').toLowerCase().trim();
  if (!text) return null;

  for (const region of LAUNCH_CITY_REGIONS) {
    for (const kw of region.neighborhoods) {
      if (kw.length <= 2) {
        if (new RegExp(`\\b${kw}\\b`, 'i').test(text)) return region.id;
      } else if (text.includes(kw)) {
        return region.id;
      }
    }
  }
  return null;
}
