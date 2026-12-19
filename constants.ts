
export const APP_CONFIG = {
  name: 'Everything Beauty',
  tagline: 'Professional On-Demand Beauty Services',
  supportEmail: 'Ebeautyuniversal@gmail.com',
  supportPhone: '+2349160331836',
  currency: 'NGN',
  currencySymbol: '₦',
  defaultLocation: 'Lagos, Nigeria'
};

export const CURRENT_TERMS_VERSION = '2026-12-19';
export const BANK_UPDATE_COOLDOWN_DAYS = 14;

export const PUBLIC_APP_URL = 'https://www.everythingbeauty.app';

export function getPublicAppOrigin(): string {
  if (typeof window === 'undefined') return PUBLIC_APP_URL;
  const host = window.location.hostname.toLowerCase();
  if (host === 'everythingbeauty.app' || host === 'www.everythingbeauty.app') {
    return window.location.origin;
  }
  return PUBLIC_APP_URL;
}

export function getServicePath(service: { id?: string; slug?: string } | string | null | undefined): string {
  if (!service) return '/services';
  if (typeof service === 'string') return `/services/${service}`;
  const key = (service.slug || service.id || '').trim();
  return key ? `/services/${key}` : '/services';
}

export function getAgentPath(agent: { id?: string; slug?: string } | string | null | undefined): string {
  if (!agent) return '/agents';
  if (typeof agent === 'string') return `/${agent}`;
  const key = (agent.slug || agent.id || '').trim();
  return key ? `/${key}` : '/agents';
}

export function buildPublicShareUrl(path: string): string {
  const normalized = path.startsWith('/') ? path : `/${path}`;
  const origin = getPublicAppOrigin();
  const serviceMatch = normalized.match(/^\/services\/([^/?#]+)/i);
  if (serviceMatch) {
    return `${origin}/services/${serviceMatch[1]}`;
  }
  const agentMatch = normalized.match(/^\/agents?\/([^/?#]+)/i);
  if (agentMatch) {
    return `${origin}/${agentMatch[1]}`;
  }
  return `${origin}${normalized}`;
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
