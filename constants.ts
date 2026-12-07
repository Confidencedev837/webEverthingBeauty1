
export const APP_CONFIG = {
  name: 'Everything Beauty',
  tagline: 'Professional On-Demand Beauty Services',
  supportEmail: 'Ebeautyuniversal@gmail.com',
  supportPhone: '+2349160331836',
  currency: 'NGN',
  currencySymbol: '₦',
  defaultLocation: 'Lagos, Nigeria'
};

export const PUBLIC_APP_URL = 'https://www.everythingbeauty.app';

export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_URL;
  const host = window.location.hostname.toLowerCase();
  if (host === 'everythingbeauty.app' || host === 'www.everythingbeauty.app') {
    return window.location.origin;
  }
  return PUBLIC_APP_URL;
}

export function buildPublicShareUrl(hashPath: string): string {
  const normalized = hashPath.startsWith('/') ? hashPath : `/${hashPath}`;
  return `${getPublicAppOrigin()}/#${normalized}`;
}

export const CANONICAL_SERVICE_CATEGORIES = [
  'Makeup',
  'Hair Styling & Braids',
  'Nails & Pedicure',
  'Barbing & Haircuts',
  'Wig Installation & Styling'
] as const;

export type CanonicalServiceCategory = typeof CANONICAL_SERVICE_CATEGORIES[number];

export function canonicalizeCategory(raw: string | null | undefined): CanonicalServiceCategory | null {
  if (!raw || typeof raw !== 'string') return null;
  const s = raw.trim().toLowerCase();

  if (s === 'makeup' || s.includes('makeup') || s.includes('make-up') || s.includes('gele') || s.includes('bridal glam')) {
    return 'Makeup';
  }

  if (s.includes('wig') || s.includes('frontal') || s.includes('closure') || s.includes('revamp')) {
    return 'Wig Installation & Styling';
  }

  if (s.includes('barb') || s.includes('fade') || s.includes('haircut') || s.includes('groom') || s.includes('shave')) {
    return 'Barbing & Haircuts';
  }

  if (s.includes('nail') || s.includes('pedi') || s.includes('mani') || s.includes('acrylic') || s.includes('gel')) {
    return 'Nails & Pedicure';
  }

  if (s.includes('braid') || s.includes('hair') || s.includes('locs') || s.includes('twist') || s.includes('cornrow') || s.includes('weaving') || s.includes('natural hair')) {
    return 'Hair Styling & Braids';
  }

  return null;
}
