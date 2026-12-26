import { Service, Agent } from '../types';
import { CANONICAL_SERVICE_CATEGORIES, canonicalizeCategory } from '../constants';

export type CanonicalCategory = (typeof CANONICAL_SERVICE_CATEGORIES)[number];

export interface BeautyDomainConfig {
  category: CanonicalCategory;
  keywords: string[];
  phrases: string[];
  suggestions: string[];
}

export const BEAUTY_DOMAINS: Record<string, BeautyDomainConfig> = {
  makeup: {
    category: 'Makeup',
    keywords: [
      'makeup', 'makup', 'mkeup', 'make-up', 'mua', 'glam', 'glamm', 'bridal', 'bride',
      'wedding', 'owambe', 'owambee', 'party', 'birthday', 'photoshoot', 'shoot', 'editorial',
      'gele', 'geele', 'lashes', 'lash', 'eyelashes', 'eyelash', 'brows', 'eyebrow', 'eyebrows',
      'microblading', 'microshading', 'lamination', 'tinting', 'contour', 'foundation', 'eyeshadow',
      'lipgloss', 'skincare', 'facial', 'facials', 'glow', 'trad', 'traditional', 'asoebi',
    ],
    phrases: [
      'face beat', 'beat my face', 'soft glam', 'full glam', 'studio glam', 'nude glam',
      'natural glam', 'bridal glam', 'bridal makeup', 'owambe makeup', 'party makeup',
      'birthday glam', 'traditional wedding', 'white wedding', 'tie gele', 'auto gele',
      'lash extensions', 'classic lashes', 'hybrid lashes', 'volume lashes', 'mega volume',
      'brow tint', 'brow shaping', 'brow lamination', 'aso ebi', 'subtle glam',
    ],
    suggestions: ['Soft Glam', 'Bridal Makeup & Gele', 'Owambe Full Glam', 'Lash Extensions', 'Brow Microblading'],
  },
  hair: {
    category: 'Hair Styling & Braids',
    keywords: [
      'hair', 'hairdo', 'hairstyle', 'hairstyles', 'hairstyling', 'stylist', 'braid', 'braids',
      'braiding', 'braider', 'knotless', 'knotles', 'plait', 'plaiting', 'plat', 'cornrow',
      'cornrows', 'shuku', 'didi', 'weaving', 'weave', 'locs', 'lock', 'locks', 'dreadlocks',
      'dreads', 'retwist', 'twists', 'twist', 'senegalese', 'marley', 'kinky', 'boho', 'bohemian',
      'goddess', 'fulani', 'lemonade', 'tribal', 'crochet', 'ponytail', 'silkpress', 'relaxer',
      'wash', 'blowdry', 'steaming', 'treatment', 'natural', 'afro', 'bantu', 'stitch',
    ],
    phrases: [
      'make my hair', 'plait my hair', 'plait hair', 'weave my hair', 'knotless braids',
      'box braids', 'goddess braids', 'boho braids', 'fulani braids', 'lemonade braids',
      'tribal braids', 'stitch braids', 'feed-in braids', 'feed in braids', 'ghana weaving',
      'all back', 'all-back', 'passion twist', 'spring twist', 'island twist', 'marley twist',
      'butterfly locs', 'soft locs', 'faux locs', 'invisible locs', 'dreadlocks retwist',
      'silk press', 'natural hair', 'hair wash', 'hair treatment', 'sleek ponytail',
    ],
    suggestions: ['Medium Knotless Braids', 'Goddess Boho Braids', 'Ghana Weaving', 'All-Back Cornrows', 'Butterfly Locs'],
  },
  wigs: {
    category: 'Wig Installation & Styling',
    keywords: [
      'wig', 'wigs', 'frontal', 'frontals', 'closure', 'closures', 'lace', 'glueless',
      'revamp', 'revamping', 'install', 'installation', 'laying', 'lay', 'melt', 'melting',
      'sewin', 'ventilating', 'ventilation', 'plucking', 'knots', 'curls', 'curly', 'straight',
      'bob', 'bundle', 'bundles', 'weaveon', 'humanhair', 'tinting',
    ],
    phrases: [
      'wig install', 'wig installation', 'lay my wig', 'lay wig', 'fix my wig', 'fix wig',
      'do my wig', 'frontal install', 'frontal wig', 'closure install', 'closure wig',
      'glueless wig', 'glueless install', 'hd lace', 'lace melt', 'wig revamp', 'wig wash',
      'wig styling', 'wig curls', 'bone straight', 'bouncy curls', 'bob wig', 'sew in',
      'sew-in', 'closure sew-in', 'bleaching knots', 'bridal hair', 'human hair',
    ],
    suggestions: ['Frontal Wig Install', 'Glueless Closure Install', 'Wig Revamp & Wash', 'Bone Straight Lay', 'Bouncy Curls Styling'],
  },
  nails: {
    category: 'Nails & Pedicure',
    keywords: [
      'nail', 'nails', 'nailtech', 'acrylic', 'acrylics', 'acrylik', 'biab', 'polygel',
      'gel', 'gelx', 'pedicure', 'pedicur', 'pedi', 'manicure', 'manicur', 'mani',
      'toes', 'toe', 'feet', 'foot', 'cuticle', 'cuticles', 'overlays', 'overlay',
      'ombre', 'chrome', 'french', 'tips', 'tip', 'presson', 'press-on', 'extensions',
      'polish', 'soakoff', 'refill', 'infill', 'wax', 'waxing', 'massage', 'spa',
    ],
    phrases: [
      'fix nails', 'fix my nails', 'do my nails', 'nail tech', 'acrylic set', 'acrylic full set',
      'acrylic nails', 'gel polish', 'builder gel', 'french tips', 'french tip', 'nail art',
      'press on', 'press-on nails', 'gel pedicure', 'jelly pedicure', 'luxury pedicure',
      'russian manicure', 'foot spa', 'soak off', 'nail refill', 'ombre nails', 'gel x',
    ],
    suggestions: ['Acrylic Full Set', 'BIAB Builder Gel', 'French Tips', 'Luxury Gel Pedicure', 'Nail Art & Overlays'],
  },
  barber: {
    category: 'Barbing & Haircuts',
    keywords: [
      'barber', 'barbr', 'barb', 'barbing', 'barbering', 'haircut', 'haircuts', 'cut', 'cuts',
      'fade', 'fades', 'taper', 'beard', 'beards', 'shave', 'shaving', 'trim', 'trimming',
      'lineup', 'shapeup', 'edgeup', 'buzz', 'clipper', 'grooming', 'waves', 'dye', 'puncture',
      'lowcut', 'galas', 'men', 'mens', 'guy', 'guys', 'male',
    ],
    phrases: [
      'barb my hair', 'cut my hair', 'skin fade', 'low taper', 'taper fade', 'mid fade',
      'high fade', 'drop fade', 'burst fade', 'afro fade', 'low cut', 'buzz cut', 'shape up',
      'shape-up', 'edge up', 'edge-up', 'line up', 'line-up', 'beard trim', 'beard sculpt',
      'beard dye', 'hot towel', 'razor shave', 'men grooming', 'home barber', 'executive haircut',
    ],
    suggestions: ['Clean Skin Fade', 'Low Taper Fade', 'Beard Sculpt & Shave', 'Executive Home Haircut'],
  },
};

const LAGOS_AREAS = [
  'lekki phase 1', 'lekki phase 2', 'victoria island', 'ikeja gra', 'banana island',
  'amuwo odofin', 'lekki', 'ikoyi', 'oniru', 'ikate', 'osapa', 'agungi', 'chevron',
  'vgc', 'sangotedo', 'ajah', 'vi', 'ikeja', 'yaba', 'surulere', 'gbagada', 'maryland',
  'magodo', 'ogba', 'festac', 'isolo', 'oshodi', 'ikorodu', 'alimosho', 'agege', 'ojodu',
  'berger', 'anthony', 'ilupeju', 'ogudu', 'ketu', 'mile 12', 'apapa', 'lagos',
] as const;

const IBADAN_AREAS = [
  'ring road', 'new bodija', 'old bodija', 'bodija', 'akobo', 'jericho', 'oluyole',
  'dugbe', 'challenge', 'mokola', 'agodi', 'iyaganku', 'apata', 'moniya', 'iwo road',
  'sango', 'ui', 'ibadan',
] as const;

const ISLAND_AREAS = [
  'lekki', 'lekki phase 1', 'lekki phase 2', 'vi', 'victoria island', 'ikoyi', 'ajah',
  'oniru', 'ikate', 'osapa', 'agungi', 'chevron', 'vgc', 'sangotedo', 'banana island', 'island',
];

const MAINLAND_AREAS = [
  'ikeja', 'ikeja gra', 'yaba', 'surulere', 'gbagada', 'maryland', 'magodo', 'ogba',
  'festac', 'amuwo odofin', 'isolo', 'oshodi', 'ikorodu', 'alimosho', 'agege', 'ojodu',
  'berger', 'anthony', 'ilupeju', 'ogudu', 'mainland',
];

export const NIGERIAN_LOCATIONS: string[] = [
  ...LAGOS_AREAS,
  ...IBADAN_AREAS,
  'island',
  'mainland',
];

// Longest-first for reliable multi-word location detection (e.g. "lekki phase 1" before "lekki")
const SORTED_LOCATION_PHRASES = [...NIGERIAN_LOCATIONS].sort((a, b) => b.length - a.length);

const LOCATION_DISPLAY_MAP: Record<string, string> = {
  vi: 'Victoria Island',
  'victoria island': 'Victoria Island',
  'lekki phase 1': 'Lekki Phase 1',
  'lekki phase 2': 'Lekki Phase 2',
  'ikeja gra': 'Ikeja GRA',
  'banana island': 'Banana Island',
  'amuwo odofin': 'Amuwo Odofin',
  'ring road': 'Ring Road',
  'new bodija': 'New Bodija',
  'old bodija': 'Old Bodija',
  'iwo road': 'Iwo Road',
  vgc: 'VGC',
  ui: 'UI, Ibadan',
  island: 'Lagos Island',
  mainland: 'Lagos Mainland',
};

const LOCATION_MATCH_EXPANSIONS: Record<string, string[]> = {
  vi: ['vi', 'victoria island'],
  'victoria island': ['victoria island', 'vi'],
  island: ISLAND_AREAS,
  mainland: MAINLAND_AREAS,
  lagos: [...LAGOS_AREAS],
  ibadan: [...IBADAN_AREAS],
};

export function formatLocationLabel(loc: string): string {
  const key = loc.trim().toLowerCase();
  if (LOCATION_DISPLAY_MAP[key]) return LOCATION_DISPLAY_MAP[key];
  return key
    .split(/\s+/)
    .map((part) => (part ? part.charAt(0).toUpperCase() + part.slice(1) : ''))
    .join(' ');
}

export const TRENDING_SEARCH_TAGS = [
  'Knotless Braids',
  'Soft Glam',
  'Frontal Wig Install',
  'Clean Skin Fade',
  'Acrylic Full Set',
  'Bridal Makeup & Gele',
  'Under 20k',
  'Lekki',
];

export const BEAUTY_SEMANTIC_MAP: Record<string, { category: string; suggestions: string[] }> = {};
Object.values(BEAUTY_DOMAINS).forEach((domain) => {
  [...domain.keywords, ...domain.phrases].forEach((kw) => {
    BEAUTY_SEMANTIC_MAP[kw] = {
      category: domain.category,
      suggestions: domain.suggestions,
    };
  });
});

export const CATEGORY_TOP_SUGGESTIONS: Record<string, string[]> = {
  Makeup: BEAUTY_DOMAINS.makeup.suggestions,
  'Hair Styling & Braids': BEAUTY_DOMAINS.hair.suggestions,
  'Wig Installation & Styling': BEAUTY_DOMAINS.wigs.suggestions,
  'Nails & Pedicure': BEAUTY_DOMAINS.nails.suggestions,
  'Barbing & Haircuts': BEAUTY_DOMAINS.barber.suggestions,
};

// Conversational English + polite Nigerian filler stripped before scoring
const STOP_WORDS = new Set([
  'i', 'me', 'my', 'mine', 'we', 'our', 'you', 'your', 'someone', 'somebody', 'person',
  'people', 'anyone', 'need', 'want', 'wanna', 'looking', 'look', 'find', 'get', 'book',
  'booking', 'hire', 'who', 'can', 'could', 'will', 'would', 'should', 'help', 'do', 'does',
  'make', 'making', 'have', 'has', 'please', 'pls', 'plz', 'abeg', 'kindly', 'just', 'very',
  'really', 'so', 'too', 'super', 'best', 'good', 'great', 'nice', 'clean', 'top', 'real',
  'sharp', 'neat', 'fresh', 'fine', 'decent', 'trusted', 'reliable', 'solid',
  'near', 'around', 'in', 'at', 'on', 'for', 'with', 'without', 'and', 'or', 'the', 'a', 'an',
  'to', 'of', 'from', 'by', 'that', 'this', 'these', 'is', 'are', 'be', 'am', 'here', 'there',
  'today', 'tomorrow', 'tonight', 'weekend', 'saturday', 'sunday', 'friday', 'morning',
  'afternoon', 'home', 'service', 'doorstep', 'mobile', 'session', 'appointment', 'available',
  'price', 'cost', 'rate', 'budget', 'naira', 'ngn', 'only', 'strictly', 'around',
]);

// High-signal synonym bridge so Nigerian slang matches real service titles & descriptions
const TERM_SYNONYM_MAP: Record<string, string[]> = {
  barb: ['barbing', 'barber', 'haircut', 'fade', 'trim'],
  barbing: ['barber', 'haircut', 'fade', 'clipper'],
  lowcut: ['low cut', 'fade', 'haircut', 'buzz'],
  plait: ['braids', 'cornrows', 'weaving', 'knotless'],
  shuku: ['cornrows', 'weaving', 'braids', 'ghana weaving'],
  didi: ['cornrows', 'weaving', 'braids'],
  weaving: ['ghana weaving', 'cornrows', 'braids'],
  knotles: ['knotless', 'braids'],
  mkeup: ['makeup', 'glam'],
  makup: ['makeup', 'glam'],
  mua: ['makeup', 'glam', 'bridal'],
  owambe: ['makeup', 'glam', 'gele', 'bridal', 'party'],
  trad: ['traditional', 'bridal', 'gele', 'makeup'],
  asoebi: ['owambe', 'glam', 'gele', 'makeup'],
  pedi: ['pedicure', 'feet', 'toes', 'nails'],
  mani: ['manicure', 'nails', 'gel'],
  biab: ['builder gel', 'nails', 'overlay'],
  frontal: ['wig', 'lace', 'install', 'melt'],
  closure: ['wig', 'lace', 'install', 'glueless'],
  revamp: ['wig', 'wash', 'curls', 'styling'],
  glueless: ['wig', 'closure', 'install'],
  dreads: ['dreadlocks', 'locs', 'retwist'],
  boho: ['goddess', 'knotless', 'braids'],
  goddess: ['boho', 'knotless', 'braids'],
  lashes: ['lash', 'extensions', 'makeup'],
  brows: ['eyebrows', 'microblading', 'tint', 'makeup'],
};

/** Splits camelCase/PascalCase hashtags (#KnotlessBraids -> "knotless braids") and cleans punctuation. */
export function expandSearchableText(text: string): string {
  if (!text) return '';
  return text
    .replace(/#([A-Za-z0-9_]+)/g, (_, tag: string) => {
      const splitCamel = tag
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
        .replace(/_/g, ' ');
      return ` ${tag} ${splitCamel} `;
    })
    .replace(/[₦,]/g, ' ')
    .replace(/[^\w\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

export function normalizeStem(word: string): string {
  const w = word.toLowerCase().trim();
  if (w.endsWith('ing') && w.length > 5) return w.slice(0, -3);
  if (w.endsWith('ies') && w.length > 4) return w.slice(0, -3) + 'y';
  if (w.endsWith('es') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('ed') && w.length > 4) return w.slice(0, -2);
  if (w.endsWith('s') && w.length > 3) return w.slice(0, -1);
  return w;
}

export function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        curr[j] = prev[j - 1];
      } else {
        curr[j] = 1 + Math.min(prev[j - 1], curr[j - 1], prev[j]);
      }
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }

  return prev[n];
}

export function isFuzzyMatch(word: string, target: string, maxDist = 2): boolean {
  if (word.length < 5 || target.length < 5) return word === target;
  if (Math.abs(word.length - target.length) > maxDist) return false;
  return levenshteinDistance(word, target) <= maxDist;
}

function parseNairaNumber(raw: string): number | null {
  const cleaned = raw.toLowerCase().replace(/[₦,\s]/g, '');
  const match = /^(\d+(?:\.\d+)?)(k)?$/.exec(cleaned);
  if (!match) return null;
  const num = parseFloat(match[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const val = match[2] === 'k' ? Math.round(num * 1000) : Math.round(num);
  // Guard against tiny numbers like "under 2" (which might be duration, not ₦2)
  if (val < 500) return null;
  return val;
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface AiNormalizedQuery {
  categories: CanonicalCategory[];
  keywords: string[];
  location: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  maxDurationMins: number | null;
  isLuxury: boolean;
  summary: string | null;
}

export interface SearchIntent {
  rawQuery: string;
  cleanedTerms: string[];
  expandedTerms: string[];
  detectedLocation: string | null;
  detectedLocationLabel: string | null;
  detectedMinPrice: number | null;
  detectedMaxPrice: number | null;
  detectedMaxDurationMins: number | null;
  isLuxuryIntent: boolean;
  matchedDomains: string[];
  matchedCategories: CanonicalCategory[];
  isPureFilterQuery: boolean;
  usedAiNormalization?: boolean;
  aiSummary?: string | null;
}

export function parseSearchIntent(
  rawQuery: string,
  aiOverride?: AiNormalizedQuery | null
): SearchIntent {
  let working = rawQuery
    .replace(/#([A-Za-z0-9_]+)/g, (_, tag: string) =>
      ` ${tag.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2').replace(/_/g, ' ')} `
    )
    .toLowerCase()
    .replace(/[?!.,;:'"()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  let detectedLocation: string | null = null;
  let detectedMinPrice: number | null = null;
  let detectedMaxPrice: number | null = null;
  let detectedMaxDurationMins: number | null = null;
  let isLuxuryIntent = false;

  // 1. Extract price ranges first: "10k to 25k", "10k-25k", "between 10000 and 25000"
  const rangeMatch = working.match(
    /(?:between\s+)?₦?\s*(\d+(?:\.\d+)?\s*k|\d[\d,]{2,})\s*(?:-|to|and)\s*₦?\s*(\d+(?:\.\d+)?\s*k|\d[\d,]{2,})/i
  );
  if (rangeMatch) {
    const low = parseNairaNumber(rangeMatch[1]);
    const high = parseNairaNumber(rangeMatch[2]);
    if (low && high) {
      detectedMinPrice = Math.min(low, high);
      detectedMaxPrice = Math.max(low, high);
      working = working.replace(rangeMatch[0], ' ');
    }
  }

  // 2. Extract max price phrases: "under 20k", "below 15,000", "less than 25k", "<= 20k", "max 15k", "15k max", "budget 15k"
  if (detectedMaxPrice === null) {
    const maxMatch = working.match(
      /(?:under|below|less than|not more than|within|max|maximum|budget|up to|<=)\s*₦?\s*(\d+(?:\.\d+)?\s*k|\d[\d,]{2,})/i
    ) || working.match(/₦?\s*(\d+(?:\.\d+)?\s*k|\d[\d,]{3,})\s*(?:max|or less|below|budget)/i);
    if (maxMatch) {
      const parsed = parseNairaNumber(maxMatch[1]);
      if (parsed) {
        detectedMaxPrice = parsed;
        working = working.replace(maxMatch[0], ' ');
      }
    }
  }

  // 3. Extract standalone explicit Naira amount like "₦15k" or "20k"
  if (detectedMaxPrice === null) {
    const standaloneK = working.match(/(?:₦\s*(\d[\d,]{2,}(?:\s*k)?)|\b(\d+(?:\.\d+)?k)\b)/i);
    if (standaloneK) {
      const parsed = parseNairaNumber(standaloneK[1] || standaloneK[2]);
      if (parsed) {
        detectedMaxPrice = parsed;
        working = working.replace(standaloneK[0], ' ');
      }
    }
  }

  // 4. Extract duration intents: "under 1hr", "1 hour", "45 mins", "quick", "fast", "express"
  const durHourMatch = working.match(/(?:under|within|less than|max)?\s*(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\b/i);
  if (durHourMatch) {
    const hrs = parseFloat(durHourMatch[1]);
    if (Number.isFinite(hrs) && hrs > 0 && hrs <= 8) {
      detectedMaxDurationMins = Math.round(hrs * 60);
      working = working.replace(durHourMatch[0], ' ');
    }
  } else {
    const durMinMatch = working.match(/(?:under|within|less than|max)?\s*(\d{2,3})\s*(?:mins?|minutes?)\b/i);
    if (durMinMatch) {
      const mins = parseInt(durMinMatch[1], 10);
      if (Number.isFinite(mins) && mins >= 15 && mins <= 360) {
        detectedMaxDurationMins = mins;
        working = working.replace(durMinMatch[0], ' ');
      }
    }
  }

  if (/\b(quick|fast|express|urgent)\b/i.test(working)) {
    if (detectedMaxDurationMins === null) detectedMaxDurationMins = 60;
    working = working.replace(/\b(quick|fast|express|urgent)\b/gi, ' ');
  }

  // 5. Extract budget/tier adjectives
  if (/\b(cheap|cheapest|budget-friendly)\b/i.test(working)) {
    if (detectedMaxPrice === null) detectedMaxPrice = 20000;
    working = working.replace(/\b(cheap|cheapest|budget-friendly)\b/gi, ' ');
  }
  if (/\b(affordable|pocket-friendly|inexpensive)\b/i.test(working)) {
    if (detectedMaxPrice === null) detectedMaxPrice = 25000;
    working = working.replace(/\b(affordable|pocket-friendly|inexpensive)\b/gi, ' ');
  }
  if (/\b(luxury|premium|vip|executive|celebrity|high-end)\b/i.test(working)) {
    isLuxuryIntent = true;
    working = working.replace(/\b(luxury|premium|vip|executive|celebrity|high-end)\b/gi, ' ');
  }

  // 6. Extract multi-word & single-word Lagos/Ibadan locations (longest-first)
  for (const locPhrase of SORTED_LOCATION_PHRASES) {
    const pattern = new RegExp(`\\b${escapeRegExp(locPhrase)}\\b`, 'i');
    if (pattern.test(working)) {
      detectedLocation = locPhrase;
      working = working.replace(pattern, ' ');
      break;
    }
  }

  working = working.replace(/\s+/g, ' ').trim();

  // 7. Match multi-word beauty phrases BEFORE splitting tokens
  const matchedDomainsSet = new Set<string>();
  const matchedPhrases: string[] = [];

  for (const [domainKey, domain] of Object.entries(BEAUTY_DOMAINS)) {
    for (const phrase of domain.phrases) {
      const re = new RegExp(`\\b${escapeRegExp(phrase)}\\b`, 'i');
      if (re.test(working)) {
        matchedDomainsSet.add(domainKey);
        matchedPhrases.push(phrase);
      }
    }
  }

  // 8. Tokenize & strip filler words
  const rawRemaining = working.split(/\s+/).filter(Boolean);
  const cleanedTerms = rawRemaining.filter((t) => !STOP_WORDS.has(t) && t.length > 1);

  // 9. Match single-word keywords (exact, stem, and typo-resilient fuzzy on 5+ char words)
  const stemmedTerms = cleanedTerms.map(normalizeStem);
  for (const [domainKey, domain] of Object.entries(BEAUTY_DOMAINS)) {
    const hit = domain.keywords.some((kw) => {
      const stemKw = normalizeStem(kw);
      return cleanedTerms.some(
        (t, idx) =>
          t === kw ||
          stemmedTerms[idx] === stemKw ||
          (t.length >= 5 && isFuzzyMatch(t, kw, t.length >= 7 ? 2 : 1))
      );
    });
    if (hit) matchedDomainsSet.add(domainKey);
  }

  // 10. Expand synonyms for high-recall scoring
  const expandedSet = new Set<string>([...cleanedTerms, ...matchedPhrases]);
  for (const term of cleanedTerms) {
    const directSyns = TERM_SYNONYM_MAP[term] || TERM_SYNONYM_MAP[normalizeStem(term)];
    if (directSyns) {
      directSyns.forEach((syn) => expandedSet.add(syn));
    }
  }

  // 11. Merge optional Layer 2 AI Normalization (strictly validated)
  let usedAiNormalization = false;
  let aiSummary: string | null = null;
  const matchedCategoriesSet = new Set<CanonicalCategory>(
    Array.from(matchedDomainsSet)
      .map((dk) => BEAUTY_DOMAINS[dk]?.category)
      .filter((c): c is CanonicalCategory => Boolean(c))
  );

  if (aiOverride) {
    usedAiNormalization = true;
    aiSummary = aiOverride.summary || null;
    if (aiOverride.categories?.length) {
      aiOverride.categories.forEach((cat) => {
        matchedCategoriesSet.add(cat);
        for (const [dk, dom] of Object.entries(BEAUTY_DOMAINS)) {
          if (dom.category === cat) matchedDomainsSet.add(dk);
        }
      });
    }
    if (aiOverride.keywords?.length) {
      aiOverride.keywords.forEach((kw) => {
        const cleanKw = kw.toLowerCase().trim();
        if (cleanKw) expandedSet.add(cleanKw);
      });
    }
    if (!detectedLocation && aiOverride.location) {
      detectedLocation = aiOverride.location.toLowerCase().trim();
    }
    if (detectedMinPrice === null && aiOverride.minPrice) {
      detectedMinPrice = aiOverride.minPrice;
    }
    if (detectedMaxPrice === null && aiOverride.maxPrice) {
      detectedMaxPrice = aiOverride.maxPrice;
    }
    if (detectedMaxDurationMins === null && aiOverride.maxDurationMins) {
      detectedMaxDurationMins = aiOverride.maxDurationMins;
    }
    if (aiOverride.isLuxury) {
      isLuxuryIntent = true;
    }
  }

  const hasStructuredConstraint = Boolean(
    detectedLocation ||
      detectedMinPrice !== null ||
      detectedMaxPrice !== null ||
      detectedMaxDurationMins !== null ||
      isLuxuryIntent ||
      matchedCategoriesSet.size > 0
  );

  const isPureFilterQuery = cleanedTerms.length === 0 && hasStructuredConstraint;

  return {
    rawQuery,
    cleanedTerms,
    expandedTerms: Array.from(expandedSet),
    detectedLocation,
    detectedLocationLabel: detectedLocation ? formatLocationLabel(detectedLocation) : null,
    detectedMinPrice,
    detectedMaxPrice,
    detectedMaxDurationMins,
    isLuxuryIntent,
    matchedDomains: Array.from(matchedDomainsSet),
    matchedCategories: Array.from(matchedCategoriesSet),
    isPureFilterQuery,
    usedAiNormalization,
    aiSummary,
  };
}

function matchesLocationText(locationText: string, detectedLocation: string): boolean {
  const loc = (locationText || '').toLowerCase();
  if (!loc) return false;
  const targets = LOCATION_MATCH_EXPANSIONS[detectedLocation] || [detectedLocation];
  return targets.some((t) => loc.includes(t));
}

export interface IntelligentSearchResult<T> {
  matches: T[];
  isFallback: boolean;
  detectedCategory: string | null;
  suggestedQueries: string[];
  message: string | null;
  intent?: SearchIntent;
  confidence?: 'high' | 'medium' | 'low';
}

export function searchServicesIntelligently(
  services: Service[],
  rawQuery: string,
  priceRange: number = Infinity,
  aiOverride?: AiNormalizedQuery | null
): IntelligentSearchResult<Service> {
  const query = rawQuery.trim();
  const safeServices = (services || []).filter(Boolean);

  if (!query) {
    const valid = safeServices.filter((s) => (s.price ?? 0) <= priceRange);
    return {
      matches: valid,
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [],
      message: null,
      confidence: 'high',
    };
  }

  const intent = parseSearchIntent(query, aiOverride);
  const effectiveMaxPrice =
    intent.detectedMaxPrice !== null
      ? Math.min(priceRange, intent.detectedMaxPrice)
      : priceRange;
  const effectiveMinPrice = intent.detectedMinPrice ?? 0;

  const baseTerms = intent.cleanedTerms;
  const allTerms = intent.expandedTerms;
  const stemmedAll = allTerms.map(normalizeStem);

  const scored = safeServices.map((service) => {
    let score = 0;
    const sName = expandSearchableText(service.name || '');
    const sRawCat = (service.category || '').toLowerCase();
    const sCanonCat = canonicalizeCategory(service.category);
    const sDesc = expandSearchableText(service.description || '');
    const sFeatures = expandSearchableText((service.features || []).join(' '));
    const sAgent = expandSearchableText(service.agentName || '');
    const sSpec = expandSearchableText(service.agentSpecialty || '');
    const sLocation = (service.agentLocation || '').toLowerCase();

    const price = service.price ?? 0;
    const duration = service.durationMins ?? 60;

    // Hard price & duration checks
    const withinPrice = price >= effectiveMinPrice && price <= effectiveMaxPrice;
    const withinDuration =
      intent.detectedMaxDurationMins === null || duration <= intent.detectedMaxDurationMins;

    if (!withinPrice || !withinDuration) {
      return { service, score: 0, locationMatched: false, textMatched: false };
    }

    const locationMatched = intent.detectedLocation
      ? matchesLocationText(sLocation, intent.detectedLocation)
      : false;

    // Pure-filter query (e.g. "under 20k", "in lekki", "quick", "affordable in bodija")
    if (intent.isPureFilterQuery && !intent.usedAiNormalization) {
      let filterScore = 30;
      if (intent.detectedLocation) {
        if (!locationMatched) {
          return { service, score: 0, locationMatched: false, textMatched: false };
        }
        filterScore += 40;
      }
      if (intent.matchedCategories.length > 0) {
        if (sCanonCat && intent.matchedCategories.includes(sCanonCat)) {
          filterScore += 45;
        } else {
          return { service, score: 0, locationMatched, textMatched: false };
        }
      }
      if (intent.isLuxuryIntent) {
        filterScore += (service.rating ?? 0) * 6 + Math.min(price / 2000, 25);
      } else {
        filterScore += (service.rating ?? 0) * 4 + Math.min(service.reviewCount ?? 0, 15);
      }
      return { service, score: filterScore, locationMatched, textMatched: true };
    }

    // A. Full cleaned phrase bonus
    const cleanedPhrase = baseTerms.join(' ');
    if (cleanedPhrase.length >= 3) {
      if (sName.includes(cleanedPhrase)) score += 90;
      else if (sDesc.includes(cleanedPhrase)) score += 45;
    }

    // B. Canonical Category & Domain Match
    let domainHit = false;
    if (sCanonCat && intent.matchedCategories.includes(sCanonCat)) {
      score += 42;
      domainHit = true;
    }

    // C. Term-by-term & Synonym Scoring across Name, Category, Description (#hashtags), Features, Specialist
    let directHits = 0;
    let synonymHits = 0;

    for (let i = 0; i < allTerms.length; i++) {
      const term = allTerms[i];
      const stem = stemmedAll[i];
      if (!term || term.length < 2) continue;

      const isPrimary = baseTerms.includes(term);
      const weightScale = isPrimary ? 1 : 0.65;
      let hit = false;

      if (sName.includes(term)) {
        score += Math.round(38 * weightScale);
        hit = true;
      } else if (stem.length >= 3 && sName.includes(stem)) {
        score += Math.round(28 * weightScale);
        hit = true;
      }

      if (sRawCat.includes(term) || (sCanonCat ? sCanonCat.toLowerCase().includes(term) : false)) {
        score += Math.round(26 * weightScale);
        hit = true;
      }

      if (sDesc.includes(term) || (stem.length >= 3 && sDesc.includes(stem))) {
        score += Math.round(16 * weightScale);
        hit = true;
      }

      if (sFeatures.includes(term) || (stem.length >= 3 && sFeatures.includes(stem))) {
        score += Math.round(14 * weightScale);
        hit = true;
      }

      if (sAgent.includes(term) || sSpec.includes(term)) {
        score += Math.round(22 * weightScale);
        hit = true;
      }

      if (hit) {
        if (isPrimary) directHits++;
        else synonymHits++;
      }
    }

    // Compound match bonus when all meaningful words in user query hit
    if (baseTerms.length > 1 && directHits === baseTerms.length) {
      score += 45;
    }

    // D. Typo-Resilient Fuzzy Match (runs whenever direct term matches are sparse)
    if (directHits === 0 && baseTerms.length > 0) {
      const candidateWords = `${sName} ${sRawCat} ${sAgent} ${sSpec}`.split(/\s+/).filter((w) => w.length >= 4);
      for (const term of baseTerms) {
        if (term.length < 4) continue;
        for (const word of candidateWords) {
          if (isFuzzyMatch(term, word, 1)) {
            score += 24;
            directHits++;
            break;
          } else if (term.length >= 6 && isFuzzyMatch(term, word, 2)) {
            score += 14;
            directHits++;
            break;
          }
        }
      }
    }

    // E. Location Boost
    if (intent.detectedLocation && locationMatched) {
      score += 36;
    }

    // F. Quality & Trust Signals (only boost actual matches)
    if (score > 0) {
      const rating = service.rating ?? 0;
      const reviews = service.reviewCount ?? 0;
      score += Math.round(rating * 3.5);
      score += Math.min(reviews, 15);
      if (intent.isLuxuryIntent && (rating >= 4.7 || price >= 35000)) {
        score += 22;
      }
    }

    return {
      service,
      score,
      locationMatched,
      textMatched: directHits > 0 || synonymHits > 0 || domainHit,
    };
  });

  // Keep only real matches
  let positive = scored.filter((item) => item.score > 0 && item.textMatched);

  // Strict location focus when location matches exist (so "braids in Lekki" doesn't leak Ibadan)
  let locationWidened = false;
  if (intent.detectedLocation && positive.length > 0) {
    const exactLocMatches = positive.filter((item) => item.locationMatched);
    if (exactLocMatches.length > 0) {
      positive = exactLocMatches;
    } else {
      locationWidened = true;
    }
  }

  positive.sort(
    (a, b) =>
      b.score - a.score ||
      (b.service.rating ?? 0) - (a.service.rating ?? 0) ||
      (b.service.reviewCount ?? 0) - (a.service.reviewCount ?? 0)
  );

  if (positive.length > 0) {
    const topScore = positive[0].score;
    const confidence: 'high' | 'medium' | 'low' =
      topScore >= 65 ? 'high' : topScore >= 35 ? 'medium' : 'low';

    const primaryCategory = intent.matchedCategories[0] || null;
    const message = locationWidened && intent.detectedLocationLabel
      ? `No exact listings in ${intent.detectedLocationLabel} yet — showing matching beauty agents nearby across Lagos & Ibadan.`
      : null;

    return {
      matches: positive.map((item) => item.service),
      isFallback: false,
      detectedCategory: primaryCategory,
      suggestedQueries: primaryCategory ? (CATEGORY_TOP_SUGGESTIONS[primaryCategory] || []).slice(0, 4) : [],
      message,
      intent,
      confidence,
    };
  }

  // 2. ZERO EXACT MATCHES -> SMART RESILIENT FALLBACK (never dead-end)
  let detectedCategory: CanonicalCategory | null = intent.matchedCategories[0] || null;
  let suggestedQueries: string[] = [];

  if (detectedCategory) {
    suggestedQueries = CATEGORY_TOP_SUGGESTIONS[detectedCategory] || [];
  } else {
    for (const domain of Object.values(BEAUTY_DOMAINS)) {
      const fuzzyDomainHit = domain.keywords.some((kw) =>
        baseTerms.some((t) => t.length >= 4 && isFuzzyMatch(t, kw, 2))
      );
      if (fuzzyDomainHit) {
        detectedCategory = domain.category;
        suggestedQueries = domain.suggestions;
        break;
      }
    }
  }

  if (!detectedCategory) {
    detectedCategory = 'Hair Styling & Braids';
    suggestedQueries = CATEGORY_TOP_SUGGESTIONS['Hair Styling & Braids'] || [];
  }

  const categoryFallback = safeServices
    .filter(
      (s) =>
        canonicalizeCategory(s.category) === detectedCategory &&
        (s.price ?? 0) <= priceRange
    )
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviewCount ?? 0) - (a.reviewCount ?? 0))
    .slice(0, 6);

  const fallbackItems =
    categoryFallback.length > 0
      ? categoryFallback
      : safeServices
          .filter((s) => (s.price ?? 0) <= priceRange)
          .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0))
          .slice(0, 6);

  return {
    matches: fallbackItems,
    isFallback: true,
    detectedCategory,
    suggestedQueries: suggestedQueries.slice(0, 4),
    message: `No exact match for "${query}" — here are top-rated options in ${detectedCategory}:`,
    intent,
    confidence: 'low',
  };
}

/**
 * Intelligent Agent Search Engine
 */
export function searchAgentsIntelligently(
  agents: Agent[],
  rawQuery: string,
  aiOverride?: AiNormalizedQuery | null
): IntelligentSearchResult<Agent> {
  const query = rawQuery.trim();
  const safeAgents = (agents || []).filter(Boolean);

  if (!query) {
    return {
      matches: safeAgents,
      isFallback: false,
      detectedCategory: null,
      suggestedQueries: [],
      message: null,
      confidence: 'high',
    };
  }

  const intent = parseSearchIntent(query, aiOverride);
  const baseTerms = intent.cleanedTerms;
  const allTerms = intent.expandedTerms;
  const stemmedAll = allTerms.map(normalizeStem);

  const scored = safeAgents.map((agent) => {
    let score = 0;
    const aName = expandSearchableText(agent.name || '');
    const aSpec = expandSearchableText(agent.specialty || '');
    const aCanonSpec = canonicalizeCategory(agent.specialty);
    const aBio = expandSearchableText(agent.bio || '');
    const aLoc = (agent.location || '').toLowerCase();

    const locationMatched = intent.detectedLocation
      ? matchesLocationText(aLoc, intent.detectedLocation)
      : false;

    if (intent.isPureFilterQuery && intent.detectedLocation) {
      if (!locationMatched) return { agent, score: 0, locationMatched: false };
      return {
        agent,
        score: 50 + (agent.rating ?? 0) * 4,
        locationMatched: true,
      };
    }

    const cleanedPhrase = baseTerms.join(' ');
    if (cleanedPhrase.length >= 3) {
      if (aName.includes(cleanedPhrase)) score += 70;
      if (aSpec.includes(cleanedPhrase)) score += 55;
    }

    if (aCanonSpec && intent.matchedCategories.includes(aCanonSpec)) {
      score += 38;
    }

    for (let i = 0; i < allTerms.length; i++) {
      const term = allTerms[i];
      const stem = stemmedAll[i];
      if (!term || term.length < 2) continue;
      const weight = baseTerms.includes(term) ? 1 : 0.65;

      if (aName.includes(term)) score += Math.round(32 * weight);
      if (aSpec.includes(term)) score += Math.round(28 * weight);
      else if (stem.length >= 3 && aSpec.includes(stem)) score += Math.round(20 * weight);
      if (aLoc.includes(term)) score += Math.round(20 * weight);
      if (aBio.includes(term) || (stem.length >= 3 && aBio.includes(stem))) {
        score += Math.round(14 * weight);
      }
    }

    if (locationMatched) {
      score += 36;
    }

    if (score === 0 && baseTerms.length > 0) {
      const words = `${aName} ${aSpec} ${aLoc}`.split(/\s+/).filter((w) => w.length >= 4);
      for (const term of baseTerms) {
        if (term.length < 4) continue;
        for (const word of words) {
          if (isFuzzyMatch(term, word, 1)) {
            score += 18;
            break;
          } else if (term.length >= 6 && isFuzzyMatch(term, word, 2)) {
            score += 10;
            break;
          }
        }
      }
    }

    if (score > 0) {
      score += Math.round((agent.rating ?? 0) * 3);
      score += Math.min(agent.reviews ?? 0, 10);
    }

    return { agent, score, locationMatched };
  });

  let positive = scored.filter((item) => item.score > 0);
  if (intent.detectedLocation && positive.length > 0) {
    const exactLoc = positive.filter((item) => item.locationMatched);
    if (exactLoc.length > 0) positive = exactLoc;
  }

  positive.sort(
    (a, b) => b.score - a.score || (b.agent.rating ?? 0) - (a.agent.rating ?? 0)
  );

  if (positive.length > 0) {
    const topScore = positive[0].score;
    return {
      matches: positive.map((item) => item.agent),
      isFallback: false,
      detectedCategory: intent.matchedCategories[0] || null,
      suggestedQueries: [],
      message: null,
      intent,
      confidence: topScore >= 55 ? 'high' : topScore >= 30 ? 'medium' : 'low',
    };
  }

  const detectedCategory: CanonicalCategory =
    intent.matchedCategories[0] || 'Hair Styling & Braids';
  const suggestedQueries = CATEGORY_TOP_SUGGESTIONS[detectedCategory] || [
    'Knotless Braids',
    'Bridal Makeup & Gele',
    'Clean Skin Fade',
  ];

  const categoryAgents = safeAgents
    .filter((a) => canonicalizeCategory(a.specialty) === detectedCategory)
    .sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0) || (b.reviews || 0) - (a.reviews || 0))
    .slice(0, 6);

  const fallbackAgents =
    categoryAgents.length > 0
      ? categoryAgents
      : safeAgents.slice().sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0)).slice(0, 6);

  return {
    matches: fallbackAgents,
    isFallback: true,
    detectedCategory,
    suggestedQueries: suggestedQueries.slice(0, 4),
    message: `No exact beauty agent match for "${query}" — here are top-rated beauty agents in ${detectedCategory}:`,
    intent,
    confidence: 'low',
  };
}

/**
 * Unified Search for Autocomplete & Live Morphing Search Panel
 */
export interface UnifiedSearchResults {
  services: Service[];
  agents: Agent[];
  suggestions: string[];
  intent: SearchIntent;
}

export function searchUnifiedIntelligently(
  services: Service[],
  agents: Agent[],
  rawQuery: string,
  aiOverride?: AiNormalizedQuery | null
): UnifiedSearchResults {
  const serviceResult = searchServicesIntelligently(services, rawQuery, Infinity, aiOverride);
  const agentResult = searchAgentsIntelligently(agents, rawQuery, aiOverride);
  const intent = serviceResult.intent || parseSearchIntent(rawQuery, aiOverride);

  const query = rawQuery.toLowerCase().trim();
  const matchedSuggestions = new Set<string>();

  if (query.length > 0) {
    TRENDING_SEARCH_TAGS.forEach((tag) => {
      if (tag.toLowerCase().includes(query)) matchedSuggestions.add(tag);
    });

    // Prioritize suggestions from detected beauty domains
    intent.matchedDomains.forEach((dk) => {
      BEAUTY_DOMAINS[dk]?.suggestions.forEach((sug) => matchedSuggestions.add(sug));
    });

    Object.values(BEAUTY_DOMAINS).forEach((domain) => {
      domain.suggestions.forEach((sug) => {
        if (sug.toLowerCase().includes(query)) matchedSuggestions.add(sug);
      });
      domain.phrases.forEach((ph) => {
        if (ph.startsWith(query) && ph !== query) {
          matchedSuggestions.add(
            ph.replace(/\b\w/g, (ch) => ch.toUpperCase())
          );
        }
      });
    });

    (services || []).forEach((s) => {
      if (s?.name && s.name.toLowerCase().includes(query)) {
        matchedSuggestions.add(s.name);
      }
    });
  }

  return {
    services: serviceResult.matches.slice(0, 4),
    agents: agentResult.matches.slice(0, 3),
    suggestions: Array.from(matchedSuggestions).slice(0, 5),
    intent,
  };
}

/**
 * LocalStorage Recent Searches Management
 */
const RECENT_SEARCHES_KEY = 'everything_beauty_recent_searches';

export function getRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCHES_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveRecentSearch(term: string): void {
  const trimmed = term.trim();
  if (!trimmed || trimmed.length < 2) return;
  try {
    const existing = getRecentSearches().filter((t) => t.toLowerCase() !== trimmed.toLowerCase());
    const updated = [trimmed, ...existing].slice(0, 6);
    localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(updated));
  } catch {
    // Ignore storage quota errors in restricted browsing modes
  }
}

export function clearRecentSearches(): void {
  try {
    localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore storage errors
  }
}
