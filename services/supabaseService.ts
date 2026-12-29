import { supabase } from '../lib/supabase';
import { getOptimizedImageUrl } from './imageOptimizer';
import { consumeClientRateLimit } from './rateLimitService';
import {
  Service,
  Agent,
  Booking,
  Review,
  BookingStatus,
  BookingPaymentStatus,
  BookingPayoutStatus,
  BookingAddressType,
  VerificationStatus,
  ServiceGalleryItem,
  AgentAvailability,
  AgentBankDetails,
  BookingMessage,
  ChatThreadSummary,
  PayoutWithdrawalRecord,
  PaymentTransactionRecord
} from '../types';

export function isVideoUrl(url: string | null | undefined): boolean {
  if (!url) return false;
  const clean = url.toLowerCase().split('?')[0];
  return clean.endsWith('.mp4') || clean.endsWith('.webm') || clean.endsWith('.mov') || clean.endsWith('.ogg') || url.includes('/video/') || url.includes('video');
}

export function mapBookingStatus(status: string | null | undefined): BookingStatus {
  switch (status?.toLowerCase()) {
    case 'confirmed':
      return BookingStatus.CONFIRMED;
    case 'completed':
      return BookingStatus.COMPLETED;
    case 'cancelled':
      return BookingStatus.CANCELLED;
    case 'pending':
    default:
      return BookingStatus.PENDING;
  }
}

export function mapPaymentStatus(
  status: string | null | undefined,
  paymentReference?: string | null
): BookingPaymentStatus {
  switch (status?.toLowerCase()) {
    case 'paid':
    case 'success':
      return 'paid';
    case 'refund_pending':
      return 'refund_pending';
    case 'refunded':
      return 'refunded';
    case 'failed':
      return 'failed';
    case 'pending':
      return paymentReference ? 'pending' : 'unpaid';
    case 'unpaid':
    default:
      return 'unpaid';
  }
}

export function mapPayoutStatus(status: string | null | undefined): BookingPayoutStatus {
  switch (status?.toLowerCase()) {
    case 'paid':
      return 'paid';
    case 'processing':
      return 'processing';
    case 'unpaid':
    default:
      return 'unpaid';
  }
}

export function mapVerificationStatus(status: string | null | undefined): VerificationStatus {
  switch (status?.toLowerCase()) {
    case 'verified':
      return VerificationStatus.VERIFIED;
    case 'rejected':
      return VerificationStatus.REJECTED;
    case 'pending':
    default:
      return VerificationStatus.PENDING;
  }
}

interface CacheEntry<T> {
  data: T;
  timestamp: number;
  ttl: number;
}

const STORAGE_PREFIX = 'eb_cache_';
const memoryCache = new Map<string, CacheEntry<any>>();
const inFlightRequests = new Map<string, Promise<any>>();

function getStorageCache<T>(key: string): CacheEntry<T> | null {
  try {
    if (typeof window === 'undefined') return null;
    const isCatalog = key.startsWith('services:') || key.startsWith('agents:') || key.startsWith('agent:');
    const primaryStorage = isCatalog ? window.localStorage : window.sessionStorage;
    const secondaryStorage = isCatalog ? window.sessionStorage : window.localStorage;

    const raw = primaryStorage?.getItem(STORAGE_PREFIX + key) || secondaryStorage?.getItem(STORAGE_PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as CacheEntry<T>;
  } catch {
    return null;
  }
}

function setStorageCache<T>(key: string, entry: CacheEntry<T>): void {
  try {
    if (typeof window === 'undefined') return;
    const serialized = JSON.stringify(entry);
    const isCatalog = key.startsWith('services:') || key.startsWith('agents:') || key.startsWith('agent:');

    if (isCatalog && window.localStorage) {
      window.localStorage.setItem(STORAGE_PREFIX + key, serialized);
    }
    if (window.sessionStorage) {
      window.sessionStorage.setItem(STORAGE_PREFIX + key, serialized);
    }
  } catch {
    // Quota safety or private browsing
  }
}

function broadcastCacheUpdate<T>(key: string, data: T) {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('eb:cache-updated', { detail: { key, data } }));
  }
}

export function isCacheFresh(key: string): boolean {
  const entry = memoryCache.get(key) || getStorageCache(key);
  if (!entry) return false;
  return (Date.now() - entry.timestamp) <= entry.ttl;
}

export function getCached<T>(key: string): T | null {
  let entry = memoryCache.get(key);
  if (!entry) {
    const fromStorage = getStorageCache<T>(key);
    if (fromStorage) {
      entry = fromStorage;
      memoryCache.set(key, fromStorage);
    }
  }
  if (!entry) return null;
  return entry.data as T;
}

export function setCached<T>(key: string, data: T, ttlMs: number = 60000): void {
  const entry: CacheEntry<T> = {
    data,
    timestamp: Date.now(),
    ttl: ttlMs
  };
  memoryCache.set(key, entry);
  setStorageCache(key, entry);
  broadcastCacheUpdate(key, data);
}

export function invalidateCache(prefix?: string): void {
  if (!prefix) {
    memoryCache.clear();
    try {
      if (typeof window !== 'undefined') {
        [window.sessionStorage, window.localStorage].forEach(storage => {
          if (!storage) return;
          const toDelete: string[] = [];
          for (let i = 0; i < storage.length; i++) {
            const k = storage.key(i);
            if (k && k.startsWith(STORAGE_PREFIX)) toDelete.push(k);
          }
          toDelete.forEach(k => storage.removeItem(k));
        });
      }
    } catch { }
    return;
  }
  for (const key of Array.from(memoryCache.keys())) {
    if (key.startsWith(prefix)) {
      memoryCache.delete(key);
    }
  }
  try {
    if (typeof window !== 'undefined') {
      const targetPrefix = STORAGE_PREFIX + prefix;
      [window.sessionStorage, window.localStorage].forEach(storage => {
        if (!storage) return;
        const toDelete: string[] = [];
        for (let i = 0; i < storage.length; i++) {
          const k = storage.key(i);
          if (k && k.startsWith(targetPrefix)) toDelete.push(k);
        }
        toDelete.forEach(k => storage.removeItem(k));
      });
    }
  } catch { }
}

async function withInFlight<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = fetcher().finally(() => {
    inFlightRequests.delete(key);
  });
  inFlightRequests.set(key, promise);
  return promise;
}

export async function getServices(forceRefresh = false): Promise<{ data: Service[]; error?: string }> {
  const CACHE_KEY = 'services:all';
  if (!forceRefresh) {
    const cached = getCached<Service[]>(CACHE_KEY);
    if (cached) {
      if (isCacheFresh(CACHE_KEY)) {
        return { data: cached };
      }
      void withInFlight(CACHE_KEY, async () => {
        await executeFetchServices(CACHE_KEY);
      });
      return { data: cached };
    }
  }

  return withInFlight(CACHE_KEY, () => executeFetchServices(CACHE_KEY));
}

async function executeFetchServices(CACHE_KEY: string): Promise<{ data: Service[]; error?: string }> {
  try {
    const [servicesRes, reviewsRes] = await Promise.all([
      supabase
        .from('services')
        .select(`
          id,
          slug,
          agent_id,
          name,
          description,
          price,
          category,
          image_url,
          duration_mins,
          features,
          views_count,
          created_at,
          profiles:agent_id (
            id,
            slug,
            full_name,
            avatar_url,
            specialization,
            location,
            verification_status
          )
        `)
        .is('archived_at', null)
        .order('created_at', { ascending: false }),
      supabase
        .from('reviews')
        .select('service_id, rating')
        .limit(300)
    ]);

    if (servicesRes.error) {
      console.error('Database query error [services]:', servicesRes.error.message);
      return { data: [], error: servicesRes.error.message };
    }

    const dbServices = servicesRes.data || [];
    if (dbServices.length === 0) {
      setCached(CACHE_KEY, [], 30000);
      return { data: [] };
    }

    const reviews = reviewsRes.data || [];
    const ratingsMap: Record<string, { total: number; count: number }> = {};
    if (reviews) {
      for (const r of reviews) {
        if (r.service_id) {
          if (!ratingsMap[r.service_id]) ratingsMap[r.service_id] = { total: 0, count: 0 };
          ratingsMap[r.service_id].total += Number(r.rating || 5);
          ratingsMap[r.service_id].count += 1;
        }
      }
    }

    const formattedServices: Service[] = dbServices.map((s: any) => {
      const agentProfile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
      const rawImages: string[] = Array.isArray(s.image_url)
        ? s.image_url.filter(Boolean)
        : (typeof s.image_url === 'string' && s.image_url.trim() ? [s.image_url] : []);

      const images: string[] = rawImages.map(img => getOptimizedImageUrl(img, { width: 600, quality: 75 }));

      const gallery: ServiceGalleryItem[] = images.map((imgUrl) => ({
        type: isVideoUrl(imgUrl) ? 'video' : 'image',
        url: imgUrl,
        thumbnail: isVideoUrl(imgUrl) ? '' : imgUrl
      }));

      const rawPrimary = images.find(img => !isVideoUrl(img)) || images[0] || '';
      const primaryImage = getOptimizedImageUrl(rawPrimary, { width: 600, quality: 75 });

      const revInfo = ratingsMap[s.id];
      const rating = revInfo && revInfo.count > 0 ? Number((revInfo.total / revInfo.count).toFixed(1)) : 0;
      const reviewCount = revInfo ? revInfo.count : 0;

      return {
        id: s.id,
        slug: s.slug || undefined,
        name: s.name || 'Untitled Service',
        category: s.category || 'General',
        price: Number(s.price) || 0,
        rating,
        reviewCount,
        description: s.description || '',
        image: primaryImage,
        durationMins: s.duration_mins || 0,
        features: Array.isArray(s.features) ? s.features : [],
        agentId: s.agent_id || agentProfile?.id || '',
        agentSlug: agentProfile?.slug || undefined,
        agentName: agentProfile?.full_name || 'Beauty Agent',
        agentImage: getOptimizedImageUrl(agentProfile?.avatar_url, { width: 160, height: 160, quality: 80 }),
        agentSpecialty: agentProfile?.specialization || s.category || 'Beauty Agent',
        agentLocation: agentProfile?.location || 'Nigeria',
        viewsCount: Math.max(0, Number(s.views_count || 0)),
        createdAt: s.created_at || undefined,
        gallery
      };
    });

    setCached(CACHE_KEY, formattedServices, 120000);
    return { data: formattedServices };
  } catch (err: any) {
    console.error('getServices exception:', err);
    return { data: [], error: err?.message || 'Failed to load services' };
  }
}

export async function getServiceById(id: string, forceRefresh = false): Promise<{ data: Service | null; error?: string }> {
  const CACHE_KEY = `service:${id}`;
  if (!forceRefresh) {
    const cached = getCached<Service>(CACHE_KEY);
    if (cached) {
      if (isCacheFresh(CACHE_KEY)) {
        return { data: cached };
      }
      // SWR: Return instant cached service for 0ms load, revalidate silently in background!
      void withInFlight(CACHE_KEY, async () => {
        await executeFetchServiceById(id, CACHE_KEY);
      });
      return { data: cached };
    }
  }

  return withInFlight(CACHE_KEY, () => executeFetchServiceById(id, CACHE_KEY));
}

async function executeFetchServiceById(idOrSlug: string, CACHE_KEY: string): Promise<{ data: Service | null; error?: string }> {
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const serviceQuery = supabase
      .from('services')
      .select(`
        id,
        slug,
        agent_id,
        name,
        description,
        price,
        category,
        image_url,
        duration_mins,
        features,
        created_at,
        profiles:agent_id (
          id,
          slug,
          full_name,
          avatar_url,
          specialization,
          location,
          bio,
          verification_status
        )
      `)
      .is('archived_at', null);

    const serviceRes = await (isUuid
      ? serviceQuery.eq('id', idOrSlug).maybeSingle()
      : serviceQuery.eq('slug', idOrSlug.toLowerCase()).maybeSingle());

    if (serviceRes.error) {
      console.error('Database query error [service by id/slug]:', serviceRes.error.message);
      return { data: null, error: serviceRes.error.message };
    }

    const s = serviceRes.data;
    if (!s) {
      return { data: null };
    }

    const reviewsRes = await supabase
      .from('reviews')
      .select('rating')
      .eq('service_id', s.id);

    const reviews = reviewsRes.data;
    let rating = 0;
    let reviewCount = 0;
    if (reviews && reviews.length > 0) {
      reviewCount = reviews.length;
      const sum = revsReduceRating(reviews);
      rating = Number((sum / reviewCount).toFixed(1));
    }

    const agentProfile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
    const rawImages: string[] = Array.isArray(s.image_url)
      ? s.image_url.filter(Boolean)
      : (typeof s.image_url === 'string' && s.image_url.trim() ? [s.image_url] : []);

    const images: string[] = rawImages.map(img => getOptimizedImageUrl(img, { width: 800, quality: 75 }));

    const gallery: ServiceGalleryItem[] = images.map((imgUrl) => ({
      type: isVideoUrl(imgUrl) ? 'video' : 'image',
      url: imgUrl,
      thumbnail: isVideoUrl(imgUrl) ? '' : imgUrl
    }));

    const rawPrimary = images.find(img => !isVideoUrl(img)) || images[0] || '';
    const primaryImage = getOptimizedImageUrl(rawPrimary, { width: 800, quality: 75 });

    const serviceObj: Service = {
      id: s.id,
      slug: s.slug || undefined,
      name: s.name || 'Untitled Service',
      category: s.category || 'General',
      price: Number(s.price) || 0,
      rating,
      reviewCount,
      description: s.description || '',
      image: primaryImage,
      durationMins: s.duration_mins || 0,
      features: Array.isArray(s.features) ? s.features : [],
      agentId: s.agent_id || agentProfile?.id || '',
      agentSlug: agentProfile?.slug || undefined,
      agentName: agentProfile?.full_name || 'Beauty Agent',
      agentImage: getOptimizedImageUrl(agentProfile?.avatar_url, { width: 160, height: 160, quality: 80 }),
      agentSpecialty: agentProfile?.specialization || s.category || 'Beauty Agent',
      agentLocation: agentProfile?.location || 'Nigeria',
      createdAt: s.created_at || undefined,
      gallery
    };

    setCached(CACHE_KEY, serviceObj, 120000);
    return { data: serviceObj };
  } catch (err: any) {
    console.error('getServiceById exception:', err);
    return { data: null, error: err?.message || 'Failed to retrieve service' };
  }
}

function revsReduceRating(reviews: any[]): number {
  return reviews.reduce((acc, curr) => acc + (Number(curr.rating) || 5), 0);
}

// ==========================================
// AGENTS API (STRICT PRODUCTION)
// ==========================================

export async function getAgents(forceRefresh = false): Promise<{ data: Agent[]; error?: string }> {
  const CACHE_KEY = 'agents:all';
  if (!forceRefresh) {
    const cached = getCached<Agent[]>(CACHE_KEY);
    if (cached) {
      if (isCacheFresh(CACHE_KEY)) {
        return { data: cached };
      }
      // SWR: Return instant cached agents for 0ms page load, revalidate silently in background!
      void withInFlight(CACHE_KEY, async () => {
        await executeFetchAgents(CACHE_KEY);
      });
      return { data: cached };
    }
  }

  return withInFlight(CACHE_KEY, () => executeFetchAgents(CACHE_KEY));
}

async function executeFetchAgents(CACHE_KEY: string): Promise<{ data: Agent[]; error?: string }> {
  try {
    // Parallelize: profiles, services map, and reviews are fetched simultaneously
    const [agentsRes, servicesRes, reviewsRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, slug, full_name, specialization, years_exp, avatar_url, banner_url, bio, location, phone, service_type, gallery, verification_status, is_banned')
        .eq('user_type', 'agent')
        .is('archived_at', null)
        .or('is_banned.is.null,is_banned.eq.false'),
      supabase
        .from('services')
        .select('id, agent_id')
        .is('archived_at', null),
      supabase
        .from('reviews')
        .select('service_id, rating')
        .limit(300)
    ]);

    if (agentsRes.error) {
      console.error('Database query error [agents]:', agentsRes.error.message);
      return { data: [], error: agentsRes.error.message };
    }

    const dbAgents = agentsRes.data || [];
    if (dbAgents.length === 0) {
      setCached(CACHE_KEY, [], 30000);
      return { data: [] };
    }

    const services = servicesRes.data || [];
    const allReviews = reviewsRes.data || [];

    const agentRatings: Record<string, { total: number; count: number }> = {};
    if (services.length > 0 && allReviews.length > 0) {
      const serviceToAgentMap: Record<string, string> = {};
      services.forEach(s => {
        if (s.agent_id) serviceToAgentMap[s.id] = s.agent_id;
      });

      allReviews.forEach(r => {
        const agentId = serviceToAgentMap[r.service_id];
        if (agentId) {
          if (!agentRatings[agentId]) agentRatings[agentId] = { total: 0, count: 0 };
          agentRatings[agentId].total += Number(r.rating || 5);
          agentRatings[agentId].count += 1;
        }
      });
    }

    const agents: Agent[] = dbAgents.map((a: any) => {
      const agentServiceIds = services
        .filter(s => s.agent_id === a.id)
        .map(s => s.id);

      const rawGallery = Array.isArray(a.gallery) ? a.gallery : [];
      const gallery = rawGallery.map((g: any) => ({
        type: (g?.type === 'video' || isVideoUrl(g?.url) ? 'video' : 'image') as 'image' | 'video',
        url: g?.url || '',
        thumbnail: g?.thumbnail || g?.url || ''
      }));

      const rInfo = agentRatings[a.id];
      const rating = rInfo && rInfo.count > 0 ? Number((rInfo.total / rInfo.count).toFixed(1)) : 0;
      const reviewCount = rInfo ? rInfo.count : 0;

      return {
        id: a.id,
        slug: a.slug || undefined,
        name: a.full_name || 'Beauty Agent',
        specialty: a.specialization || 'Beauty Agent',
        rating,
        reviews: reviewCount,
        experience: a.years_exp || 0,
        image: getOptimizedImageUrl(a.avatar_url, { width: 200, height: 200, quality: 80 }) || '',
        banner: getOptimizedImageUrl(a.banner_url, { width: 800, quality: 75 }) || '',
        bio: a.bio || '',
        location: a.location || 'Nigeria',
        phone: a.phone || '',
        serviceType: a.service_type || 'hybrid',
        services: agentServiceIds,
        gallery,
        verificationStatus: mapVerificationStatus(a.verification_status)
      };
    });

    setCached(CACHE_KEY, agents, 120000); // 2 minute cache
    return { data: agents };
  } catch (err: any) {
    console.error('getAgents exception:', err);
    return { data: [], error: err?.message || 'Failed to retrieve agents' };
  }
}

export async function getAgentById(id: string, forceRefresh = false): Promise<{ data: Agent | null; error?: string }> {
  const CACHE_KEY = `agent:${id}`;
  if (!forceRefresh) {
    const cached = getCached<Agent>(CACHE_KEY);
    if (cached) {
      if (isCacheFresh(CACHE_KEY)) {
        return { data: cached };
      }
      // SWR: Return instant cached copy for 0ms load, revalidate silently in background!
      void withInFlight(CACHE_KEY, async () => {
        await executeFetchAgentById(id, CACHE_KEY);
      });
      return { data: cached };
    }
  }

  return withInFlight(CACHE_KEY, () => executeFetchAgentById(id, CACHE_KEY));
}

async function executeFetchAgentById(idOrSlug: string, CACHE_KEY: string): Promise<{ data: Agent | null; error?: string }> {
  try {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idOrSlug);
    const cleanedSlug = idOrSlug.trim().toLowerCase();

    let a: any = null;
    let services: any[] = [];
    let completedCount = 0;

    if (isUuid) {
      const [profileRes, servicesRes, completedRes] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', idOrSlug).is('archived_at', null).maybeSingle(),
        supabase.from('services').select('id').eq('agent_id', idOrSlug).is('archived_at', null),
        supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('agent_id', idOrSlug).eq('status', 'completed').is('archived_at', null)
      ]);

      if (!profileRes.error && profileRes.data) a = profileRes.data;
      services = servicesRes.data || [];
      completedCount = completedRes.count || 0;
    } else if (/^[a-z0-9][a-z0-9-]{0,60}$/i.test(cleanedSlug)) {
      const { data: slugProfile, error: slugErr } = await supabase
        .from('profiles')
        .select('*')
        .eq('slug', cleanedSlug)
        .eq('user_type', 'agent')
        .is('archived_at', null)
        .maybeSingle();

      if (!slugErr && slugProfile) {
        a = slugProfile;
        const [servicesRes, completedRes] = await Promise.all([
          supabase.from('services').select('id').eq('agent_id', a.id).is('archived_at', null),
          supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('agent_id', a.id).eq('status', 'completed').is('archived_at', null)
        ]);
        services = servicesRes.data || [];
        completedCount = completedRes.count || 0;
      }
    }

    if (!a) {
      return { data: null, error: 'We could not find this beauty agent profile.' };
    }

    const serviceIds = services.map((s: any) => s.id);

    // Compute live rating and reviews count
    let rating = 0;
    let reviewCount = 0;
    if (serviceIds.length > 0) {
      const { data: revs } = await supabase
        .from('reviews')
        .select('rating')
        .in('service_id', serviceIds);

      if (revs && revs.length > 0) {
        reviewCount = revs.length;
        const sum = revs.reduce((acc, curr) => acc + (Number(curr.rating) || 5), 0);
        rating = Number((sum / reviewCount).toFixed(1));
      }
    }

    const rawGallery = Array.isArray(a.gallery) ? a.gallery : [];
    const gallery = rawGallery.map((g: any) => ({
      type: (g?.type === 'video' || isVideoUrl(g?.url) ? 'video' : 'image') as 'image' | 'video',
      url: g?.url || '',
      thumbnail: g?.thumbnail || g?.url || ''
    }));

    const agentObj: Agent = {
      id: a.id,
      slug: a.slug || undefined,
      name: a.full_name || 'Beauty Agent',
      specialty: a.specialization || 'Beauty Agent',
      rating,
      reviews: reviewCount,
      experience: a.years_exp || 0,
      image: a.avatar_url || '',
      banner: a.banner_url || '',
      bio: a.bio || '',
      location: a.location || 'Nigeria',
      phone: a.phone || '',
      serviceType: a.service_type || 'hybrid',
      services: serviceIds,
      gallery,
      verificationStatus: mapVerificationStatus(a.verification_status),
      completedBookings: completedCount
    };

    setCached(CACHE_KEY, agentObj, 120000);
    setCached(`agent:${a.id}`, agentObj, 120000);
    return { data: agentObj };
  } catch (err: any) {
    console.error('getAgentById exception:', err);
    return { data: null, error: err?.message || 'Failed to retrieve agent' };
  }
}

export async function getServicesByAgentId(agentId: string, forceRefresh = false): Promise<{ data: Service[]; error?: string }> {
  const CACHE_KEY = `services:agent:${agentId}`;
  if (!forceRefresh) {
    const cached = getCached<Service[]>(CACHE_KEY);
    if (cached) {
      if (isCacheFresh(CACHE_KEY)) {
        return { data: cached };
      }
      // SWR: Return instant cached services for 0ms load, revalidate silently in background!
      void withInFlight(CACHE_KEY, async () => {
        await executeFetchServicesByAgentId(agentId, CACHE_KEY);
      });
      return { data: cached };
    }
  }

  return withInFlight(CACHE_KEY, () => executeFetchServicesByAgentId(agentId, CACHE_KEY));
}

async function executeFetchServicesByAgentId(agentId: string, CACHE_KEY: string): Promise<{ data: Service[]; error?: string }> {
  try {
    const { data: dbServices, error } = await supabase
      .from('services')
      .select(`
        id,
        slug,
        agent_id,
        name,
        description,
        price,
        category,
        image_url,
        duration_mins,
        features,
        views_count,
        created_at,
        profiles:agent_id (
          id,
          slug,
          full_name,
          avatar_url,
          specialization,
          location,
          verification_status
        )
      `)
      .eq('agent_id', agentId)
      .is('archived_at', null)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('getServicesByAgentId query error:', error.message);
      return { data: [], error: error.message };
    }

    if (!dbServices || dbServices.length === 0) {
      setCached(CACHE_KEY, [], 30000);
      return { data: [] };
    }

    const serviceIds = dbServices.map((s: any) => s.id);
    const { data: reviews } = await supabase
      .from('reviews')
      .select('service_id, rating')
      .in('service_id', serviceIds);

    const ratingsMap: Record<string, { total: number; count: number }> = {};
    if (reviews) {
      for (const r of reviews) {
        if (r.service_id) {
          if (!ratingsMap[r.service_id]) ratingsMap[r.service_id] = { total: 0, count: 0 };
          ratingsMap[r.service_id].total += Number(r.rating || 5);
          ratingsMap[r.service_id].count += 1;
        }
      }
    }

    const formatted: Service[] = dbServices.map((s: any) => {
      const agentProfile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
      const images: string[] = Array.isArray(s.image_url)
        ? s.image_url.filter(Boolean)
        : (typeof s.image_url === 'string' && s.image_url.trim() ? [s.image_url] : []);

      const gallery: ServiceGalleryItem[] = images.map((imgUrl) => ({
        type: isVideoUrl(imgUrl) ? 'video' : 'image',
        url: imgUrl,
        thumbnail: isVideoUrl(imgUrl) ? '' : imgUrl
      }));

      const primaryImage = images.find(img => !isVideoUrl(img)) || images[0] || '';
      const revInfo = ratingsMap[s.id];
      const rating = revInfo && revInfo.count > 0 ? Number((revInfo.total / revInfo.count).toFixed(1)) : 0;
      const reviewCount = revInfo ? revInfo.count : 0;

      return {
        id: s.id,
        slug: s.slug || undefined,
        name: s.name || 'Untitled Service',
        category: s.category || 'General',
        price: Number(s.price) || 0,
        rating,
        reviewCount,
        description: s.description || '',
        image: primaryImage,
        durationMins: s.duration_mins || 0,
        features: Array.isArray(s.features) ? s.features : [],
        agentId: s.agent_id || agentProfile?.id || '',
        agentSlug: agentProfile?.slug || undefined,
        agentName: agentProfile?.full_name || 'Beauty Agent',
        agentImage: agentProfile?.avatar_url || '',
        agentSpecialty: agentProfile?.specialization || s.category || 'Beauty Agent',
        agentLocation: agentProfile?.location || 'Nigeria',
        viewsCount: Math.max(0, Number(s.views_count || 0)),
        createdAt: s.created_at || undefined,
        gallery
      };
    });

    setCached(CACHE_KEY, formatted, 120000);
    return { data: formatted };
  } catch (err: any) {
    console.error('getServicesByAgentId exception:', err);
    return { data: [], error: err?.message || 'Failed to retrieve agent services' };
  }
}

/**
 * Fetch a batch of live services by UUID (used for "Recently viewed" rails),
 * preserving the caller's exact order and filtering out banned Beauty Agents.
 */
export async function getServicesByIds(ids: string[]): Promise<{ data: Service[]; error?: string }> {
  const cleanIds = Array.from(
    new Set(
      ids
        .map((raw) => raw.trim())
        .filter((val) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val))
    )
  ).slice(0, 14);

  if (cleanIds.length === 0) {
    return { data: [] };
  }

  const CACHE_KEY = `services_by_ids:${cleanIds.join(',')}`;
  const cached = getCached<Service[]>(CACHE_KEY);
  if (cached && isCacheFresh(CACHE_KEY)) {
    return { data: cached };
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const selectWithBan = `
        id,
        slug,
        agent_id,
        name,
        category,
        price,
        description,
        image_url,
        duration_mins,
        features,
        views_count,
        created_at,
        profiles:agent_id (
          id,
          slug,
          full_name,
          avatar_url,
          specialization,
          location,
          verification_status,
          is_banned
        )
      `;
      const selectFallback = `
        id,
        slug,
        agent_id,
        name,
        category,
        price,
        description,
        image_url,
        duration_mins,
        features,
        views_count,
        created_at,
        profiles:agent_id (
          id,
          slug,
          full_name,
          avatar_url,
          specialization,
          location,
          verification_status
        )
      `;

      let { data: dbServices, error } = await supabase
        .from('services')
        .select(selectWithBan)
        .in('id', cleanIds)
        .is('archived_at', null);

      if (error && /is_banned/i.test(error.message)) {
        const retry = await supabase
          .from('services')
          .select(selectFallback)
          .in('id', cleanIds)
          .is('archived_at', null);
        dbServices = retry.data as typeof dbServices;
        error = retry.error;
      }

      if (error) {
        console.error('getServicesByIds query error:', error.message);
        return { data: [], error: error.message };
      }

      if (!dbServices || dbServices.length === 0) {
        setCached(CACHE_KEY, [], 30000);
        return { data: [] };
      }

      const visibleRows = dbServices.filter((s: any) => {
        const agentProfile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
        return !agentProfile?.is_banned;
      });

      if (visibleRows.length === 0) {
        setCached(CACHE_KEY, [], 30000);
        return { data: [] };
      }

      const visibleIds = visibleRows.map((s: any) => s.id);
      const { data: reviews } = await supabase
        .from('reviews')
        .select('service_id, rating')
        .in('service_id', visibleIds);

      const ratingsMap: Record<string, { total: number; count: number }> = {};
      if (reviews) {
        for (const r of reviews) {
          if (r.service_id) {
            if (!ratingsMap[r.service_id]) ratingsMap[r.service_id] = { total: 0, count: 0 };
            ratingsMap[r.service_id].total += Number(r.rating || 5);
            ratingsMap[r.service_id].count += 1;
          }
        }
      }

      const byId = new Map<string, Service>();
      for (const s of visibleRows as any[]) {
        const agentProfile = Array.isArray(s.profiles) ? s.profiles[0] : s.profiles;
        const images: string[] = Array.isArray(s.image_url)
          ? s.image_url.filter(Boolean)
          : (typeof s.image_url === 'string' && s.image_url.trim() ? [s.image_url] : []);

        const gallery: ServiceGalleryItem[] = images.map((imgUrl) => ({
          type: isVideoUrl(imgUrl) ? 'video' : 'image',
          url: imgUrl,
          thumbnail: isVideoUrl(imgUrl) ? '' : imgUrl
        }));

        const primaryImage = images.find((img) => !isVideoUrl(img)) || images[0] || '';
        const revInfo = ratingsMap[s.id];
        const rating = revInfo && revInfo.count > 0 ? Number((revInfo.total / revInfo.count).toFixed(1)) : 0;
        const reviewCount = revInfo ? revInfo.count : 0;

        byId.set(s.id, {
          id: s.id,
          slug: s.slug || undefined,
          name: s.name || 'Untitled Service',
          category: s.category || 'General',
          price: Number(s.price) || 0,
          rating,
          reviewCount,
          description: s.description || '',
          image: primaryImage,
          durationMins: s.duration_mins || 0,
          features: Array.isArray(s.features) ? s.features : [],
          agentId: s.agent_id || agentProfile?.id || '',
          agentSlug: agentProfile?.slug || undefined,
          agentName: agentProfile?.full_name || 'Beauty Agent',
          agentImage: agentProfile?.avatar_url || '',
          agentSpecialty: agentProfile?.specialization || s.category || 'Beauty Agent',
          agentLocation: agentProfile?.location || 'Nigeria',
          viewsCount: Math.max(0, Number(s.views_count || 0)),
          createdAt: s.created_at || undefined,
          gallery
        });
      }

      const ordered = cleanIds
        .map((serviceId) => byId.get(serviceId))
        .filter((item): item is Service => Boolean(item));

      setCached(CACHE_KEY, ordered, 60000);
      return { data: ordered };
    } catch (err: any) {
      console.error('getServicesByIds exception:', err);
      return { data: [], error: err?.message || 'Failed to retrieve services' };
    }
  });
}

// ==========================================
// BOOKINGS API (STRICT PRODUCTION)
// ==========================================

export async function getBookingsForUser(userId: string, role: 'customer' | 'agent' | 'admin', forceRefresh = false): Promise<{ data: Booking[]; error?: string }> {
  try {
    if (!userId) {
      return { data: [] };
    }

    const CACHE_KEY = `bookings:${userId}:${role}`;
    if (!forceRefresh) {
      const cached = getCached<Booking[]>(CACHE_KEY);
      if (cached) return { data: cached };
    }

    return await withInFlight(CACHE_KEY, async () => {
      const buildBookingsQuery = (includeExtendedPaymentCols: boolean) => {
        const paymentCols = includeExtendedPaymentCols
          ? `payment_status, payment_reference, amount_paid_kobo, paid_at, completed_at, payout_status, payout_reference, refund_reference,
            service_price_ngn, platform_fee_ngn,
            booking_city, booking_lat, booking_lng, gps_verified, gps_accuracy_m, address_type,
            accepted_at, arrived_at, service_started_at, expected_end_at, arrived_lat, arrived_lng, pin_requested_at, unsafe_flagged_at,`
          : 'payment_status,';
        let q = supabase
          .from('bookings')
          .select(`
            id,
            customer_id,
            service_id,
            agent_id,
            date,
            time,
            status,
            ${paymentCols}
            address,
            total_amount,
            customer_notes,
            created_at,
            services:service_id (
              id,
              name,
              price,
              duration_mins,
              image_url
            ),
            customer:customer_id (
              id,
              full_name,
              avatar_url,
              phone
            ),
            agent:agent_id (
              id,
              full_name,
              avatar_url,
              phone
            )
          `)
          .is('archived_at', null)
          .order('created_at', { ascending: false });

        if (role === 'customer') {
          q = q.eq('customer_id', userId);
        } else if (role === 'agent') {
          q = q.eq('agent_id', userId);
        }
        return q;
      };

      let { data, error } = await buildBookingsQuery(true);
      if (error && /payment_reference|amount_paid_kobo|paid_at|completed_at|payout_status|column/i.test(error.message)) {
        const retry = await buildBookingsQuery(false);
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        console.error('Database query error [bookings]:', error.message);
        return { data: [], error: error.message };
      }

      if (!data || data.length === 0) {
        setCached(CACHE_KEY, [], 15000);
        return { data: [] };
      }

      const mappedBookings: Booking[] = data.map((b: any) => {
        const s = Array.isArray(b.services) ? b.services[0] : b.services;
        const c = Array.isArray(b.customer) ? b.customer[0] : b.customer;
        const a = Array.isArray(b.agent) ? b.agent[0] : b.agent;

        const serviceImages = Array.isArray(s?.image_url) ? s.image_url : (typeof s?.image_url === 'string' ? [s.image_url] : []);
        const primaryServiceImg = serviceImages.find((img: string) => !isVideoUrl(img)) || serviceImages[0] || '';

        return {
          id: b.id,
          serviceId: b.service_id,
          serviceName: s?.name || 'Beauty Service',
          serviceImage: primaryServiceImg,
          customerId: b.customer_id,
          customerName: c?.full_name || 'Customer',
          customerAvatar: c?.avatar_url || '',
          customerPhone: c?.phone || '',
          agentId: b.agent_id || '',
          agentName: a?.full_name || 'Agent',
          agentAvatar: a?.avatar_url || '',
          date: b.date || '',
          time: b.time || '',
          price: Number(b.total_amount || s?.price || 0),
          status: mapBookingStatus(b.status),
          paymentStatus: mapPaymentStatus(b.payment_status, b.payment_reference),
          paymentReference: b.payment_reference || undefined,
          amountPaidKobo: typeof b.amount_paid_kobo === 'number' ? b.amount_paid_kobo : undefined,
          paidAt: b.paid_at || undefined,
          completedAt: b.completed_at || undefined,
          payoutStatus: mapPayoutStatus(b.payout_status),
          payoutReference: b.payout_reference || undefined,
          refundReference: b.refund_reference || undefined,
          servicePriceNgn: typeof b.service_price_ngn === 'number' ? b.service_price_ngn : undefined,
          platformFeeNgn: typeof b.platform_fee_ngn === 'number' ? b.platform_fee_ngn : undefined,
          address: b.address || '',
          addressType: (b.address_type as BookingAddressType) || undefined,
          bookingCity: b.booking_city || undefined,
          bookingLat: typeof b.booking_lat === 'number' ? b.booking_lat : undefined,
          bookingLng: typeof b.booking_lng === 'number' ? b.booking_lng : undefined,
          gpsVerified: typeof b.gps_verified === 'boolean' ? b.gps_verified : undefined,
          acceptedAt: b.accepted_at || undefined,
          arrivedAt: b.arrived_at || undefined,
          serviceStartedAt: b.service_started_at || undefined,
          expectedEndAt: b.expected_end_at || undefined,
          pinRequestedAt: b.pin_requested_at || undefined,
          unsafeFlaggedAt: b.unsafe_flagged_at || undefined,
          notes: b.customer_notes || '',
          createdAt: b.created_at
        };
      });

      setCached(CACHE_KEY, mappedBookings, 30000); // 30s cache for active user bookings
      return { data: mappedBookings };
    });
  } catch (err: any) {
    console.error('getBookingsForUser exception:', err);
    return { data: [], error: err?.message || 'Failed to retrieve bookings' };
  }
}

export async function createBooking(payload: {
  customerId: string;
  agentId: string;
  serviceId: string;
  date: string;
  time: string;
  address: string;
  addressType: BookingAddressType;
  bookingCity: string;
  bookingLat: number;
  bookingLng: number;
  gpsVerified: boolean;
  gpsAccuracyM?: number;
  servicePriceNgn?: number;
  platformFeeNgn?: number;
  customerNotes?: string;
  totalAmount: number;
}): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const rateCheck = consumeClientRateLimit({
      bucket: `booking:create:${payload.customerId}`,
      maxHits: 8,
      windowSeconds: 3600,
      actionLabel: 'create bookings',
    });
    if (!rateCheck.allowed) {
      return { success: false, error: rateCheck.error };
    }

    if (payload.agentId && payload.date && payload.time) {
      const takenSlots = await getBookedSlots(payload.agentId, payload.date);
      if (takenSlots.includes(payload.time)) {
        return {
          success: false,
          error: 'That arrival slot was just reserved. Please pick another open time.'
        };
      }
    }

    const insertRow: Record<string, unknown> = {
      customer_id: payload.customerId,
      agent_id: payload.agentId,
      service_id: payload.serviceId,
      date: payload.date,
      time: payload.time,
      address: payload.address,
      address_type: payload.addressType,
      booking_city: payload.bookingCity,
      booking_lat: payload.bookingLat,
      booking_lng: payload.bookingLng,
      gps_verified: payload.gpsVerified,
      gps_accuracy_m: typeof payload.gpsAccuracyM === 'number' ? Math.round(payload.gpsAccuracyM) : null,
      service_price_ngn: typeof payload.servicePriceNgn === 'number' ? Math.round(payload.servicePriceNgn) : null,
      platform_fee_ngn: typeof payload.platformFeeNgn === 'number' ? Math.round(payload.platformFeeNgn) : null,
      customer_notes: payload.customerNotes || '',
      total_amount: Math.round(Number(payload.totalAmount) || 0),
      status: 'pending',
      payment_status: 'unpaid',
      currency: 'NGN'
    };

    const { data, error } = await supabase
      .from('bookings')
      .insert(insertRow)
      .select()
      .single();

    if (error) {
      console.error('createBooking error:', error.message);
      return { success: false, error: error.message };
    }

    // Link booking into the permanent unified Customer <-> Specialist chat thread
    if (data?.id && payload.customerId && payload.agentId && payload.customerId !== payload.agentId) {
      void ensureChatThread({
        customerId: payload.customerId,
        agentId: payload.agentId,
        serviceId: payload.serviceId,
        bookingId: data.id
      });
    }

    // Invalidate bookings & metrics caches
    invalidateCache('bookings:');
    invalidateCache('metrics:platform');

    return { success: true, data };
  } catch (err: any) {
    console.error('createBooking exception:', err);
    return { success: false, error: err?.message || 'Failed to create booking' };
  }
}

export async function updateBookingStatus(bookingId: string, status: BookingStatus): Promise<boolean> {
  try {
    const dbStatus = status.toLowerCase();
    const nowIso = new Date().toISOString();
    const updatePayload: Record<string, any> = {
      status: dbStatus,
      updated_at: nowIso
    };
    if (status === BookingStatus.COMPLETED) {
      updatePayload.completed_at = nowIso;
    }

    let { error } = await supabase
      .from('bookings')
      .update(updatePayload)
      .eq('id', bookingId);

    if (error && status === BookingStatus.COMPLETED && /completed_at|column/i.test(error.message)) {
      const retry = await supabase
        .from('bookings')
        .update({ status: dbStatus, updated_at: nowIso })
        .eq('id', bookingId);
      error = retry.error;
    }

    if (error) {
      console.error('updateBookingStatus error:', error.message);
      return false;
    }

    invalidateCache('bookings:');
    invalidateCache('metrics:platform');
    invalidateCache('agent:');
    return true;
  } catch (err) {
    console.error('updateBookingStatus exception:', err);
    return false;
  }
}

export async function getAgentWithdrawals(agentId: string): Promise<PayoutWithdrawalRecord[]> {
  if (!agentId) return [];
  try {
    const { data, error } = await supabase
      .from('payout_withdrawals')
      .select(`
        id,
        reference,
        amount_kobo,
        bank_name,
        account_number_masked,
        account_name,
        booking_ids,
        status,
        failure_reason,
        created_at
      `)
      .eq('agent_id', agentId)
      .order('created_at', { ascending: false })
      .limit(25);

    if (error || !data) return [];

    return data.map((row: any) => ({
      id: row.id,
      reference: row.reference,
      amountKobo: Number(row.amount_kobo || 0),
      bankName: row.bank_name || '',
      accountNumberMasked: row.account_number_masked || '',
      accountName: row.account_name || '',
      bookingCount: Array.isArray(row.booking_ids) ? row.booking_ids.length : 0,
      status:
        row.status === 'success' || row.status === 'failed' || row.status === 'reversed'
          ? row.status
          : 'processing',
      failureReason: row.failure_reason || undefined,
      createdAt: row.created_at
    }));
  } catch {
    return [];
  }
}

/**
 * Reschedules an active booking's date and time ONLY.
 * The booked address is never modified here to protect specialist physical safety.
 * Resets status to `pending` so the specialist explicitly re-confirms the new slot.
 */
export async function rescheduleBooking(params: {
  bookingId: string;
  customerId: string;
  agentId: string;
  newDate: string;
  newTime: string;
}): Promise<{ success: boolean; error?: string }> {
  try {
    const bookedSlots = await getBookedSlots(params.agentId, params.newDate);
    if (bookedSlots.includes(params.newTime)) {
      return {
        success: false,
        error: 'That time slot was just taken. Please pick another open time.',
      };
    }

    const { error } = await supabase
      .from('bookings')
      .update({
        date: params.newDate,
        time: params.newTime,
        status: 'pending',
        updated_at: new Date().toISOString(),
      })
      .eq('id', params.bookingId)
      .eq('customer_id', params.customerId);

    if (error) {
      console.error('rescheduleBooking error:', error.message);
      return { success: false, error: 'Could not reschedule right now. Please try again.' };
    }

    invalidateCache('bookings:');
    invalidateCache('agent:');
    return { success: true };
  } catch (err: unknown) {
    console.error('rescheduleBooking exception:', err);
    return { success: false, error: 'Could not reschedule right now. Please try again.' };
  }
}

// ==========================================
// REVIEWS API (STRICT PRODUCTION)
// ==========================================

export async function getReviewsForService(serviceId: string, forceRefresh = false): Promise<{ data: Review[]; error?: string }> {
  const CACHE_KEY = `reviews:service:${serviceId}`;
  if (!forceRefresh) {
    const cached = getCached<Review[]>(CACHE_KEY);
    if (cached) return { data: cached };
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data, error } = await supabase
        .from('reviews')
        .select(`
          id,
          customer_id,
          service_id,
          rating,
          comment,
          created_at,
          customer:customer_id (
            full_name,
            avatar_url
          )
        `)
        .eq('service_id', serviceId)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Database query error [reviews]:', error.message);
        return { data: [], error: error.message };
      }

      if (!data || data.length === 0) {
        setCached(CACHE_KEY, [], 30000);
        return { data: [] };
      }

      const reviews: Review[] = data.map((r: any) => {
        const c = Array.isArray(r.customer) ? r.customer[0] : r.customer;
        return {
          id: r.id,
          userName: c?.full_name || 'Customer',
          userAvatar: c?.avatar_url || '',
          date: new Date(r.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
          rating: Number(r.rating) || 5,
          text: r.comment || '',
          serviceName: 'Beauty Service',
          serviceId: r.service_id,
          customerId: r.customer_id
        };
      });

      setCached(CACHE_KEY, reviews, 60000);
      return { data: reviews };
    } catch (err: any) {
      console.error('getReviewsForService exception:', err);
      return { data: [], error: err?.message || 'Failed to retrieve reviews' };
    }
  });
}

export async function createReview(payload: {
  customerId: string;
  serviceId: string;
  rating: number;
  comment: string;
  bookingId?: string;
}): Promise<boolean> {
  try {
    const rateCheck = consumeClientRateLimit({
      bucket: `review:create:${payload.customerId}`,
      maxHits: 5,
      windowSeconds: 3600,
      actionLabel: 'post reviews',
    });
    if (!rateCheck.allowed) {
      return false;
    }

    const { error } = await supabase.from('reviews').insert({
      customer_id: payload.customerId,
      service_id: payload.serviceId,
      rating: payload.rating,
      comment: payload.comment,
      booking_id: payload.bookingId || null
    });

    if (error) {
      console.error('createReview error:', error.message);
      return false;
    }

    invalidateCache('reviews:');
    invalidateCache('services:');
    invalidateCache('agents:');
    invalidateCache('agent:');
    invalidateCache('metrics:platform');
    return true;
  } catch (err) {
    console.error('createReview exception:', err);
    return false;
  }
}

// ==========================================
// AGENT / ADMIN ACTIONS (STRICT PRODUCTION)
// ==========================================

export async function createService(payload: {
  agentId: string;
  name: string;
  description: string;
  price: number;
  category: string;
  durationMins?: number;
  imageUrl?: string[];
  features?: string[];
}): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const rateCheck = consumeClientRateLimit({
      bucket: `service:create:${payload.agentId}`,
      maxHits: 10,
      windowSeconds: 3600,
      actionLabel: 'create services',
    });
    if (!rateCheck.allowed) {
      return { success: false, error: rateCheck.error };
    }

    const { data, error } = await supabase
      .from('services')
      .insert({
        agent_id: payload.agentId,
        name: payload.name,
        description: payload.description,
        price: payload.price,
        category: payload.category,
        duration_mins: payload.durationMins || 60,
        image_url: payload.imageUrl || [],
        features: payload.features || []
      })
      .select()
      .single();

    if (error) {
      console.error('createService error:', error.message);
      return { success: false, error: error.message };
    }

    invalidateCache('services:');
    invalidateCache('agents:');
    invalidateCache('agent:');
    invalidateCache('metrics:platform');

    return { success: true, data };
  } catch (err: any) {
    console.error('createService exception:', err);
    return { success: false, error: err?.message || 'Failed to create service' };
  }
}

export async function updateAgentProfile(
  userId: string,
  updates: {
    fullName?: string;
    avatarUrl?: string;
    bannerUrl?: string;
    specialization?: string;
    location?: string;
    yearsExp?: number;
    serviceType?: string;
    bio?: string;
    phone?: string;
    gallery?: Array<{ type: 'image' | 'video'; url: string; thumbnail?: string }>;
  }
): Promise<{ success: boolean; data?: any; error?: string }> {
  try {
    const dbUpdates: Record<string, any> = {
      updated_at: new Date().toISOString()
    };
    if (updates.fullName !== undefined) dbUpdates.full_name = updates.fullName;
    if (updates.avatarUrl !== undefined) dbUpdates.avatar_url = updates.avatarUrl;
    if (updates.bannerUrl !== undefined) dbUpdates.banner_url = updates.bannerUrl;
    if (updates.specialization !== undefined) dbUpdates.specialization = updates.specialization;
    if (updates.location !== undefined) dbUpdates.location = updates.location;
    if (updates.yearsExp !== undefined) dbUpdates.years_exp = updates.yearsExp;
    if (updates.serviceType !== undefined) dbUpdates.service_type = updates.serviceType;
    if (updates.bio !== undefined) dbUpdates.bio = updates.bio;
    if (updates.phone !== undefined) dbUpdates.phone = updates.phone;
    if (updates.gallery !== undefined) dbUpdates.gallery = updates.gallery;

    const { data, error } = await supabase
      .from('profiles')
      .update(dbUpdates)
      .eq('id', userId)
      .select()
      .single();

    if (error) {
      console.error('updateAgentProfile error:', error.message);
      return { success: false, error: error.message };
    }

    invalidateCache('agents:');
    invalidateCache(`agent:${userId}`);

    return { success: true, data };
  } catch (err: any) {
    console.error('updateAgentProfile exception:', err);
    return { success: false, error: err?.message || 'Failed to update profile' };
  }
}

// Uploads a file to the public `service_media` storage bucket and returns its public URL.
// Storing base64 data URLs in the profiles row is what broke banner/avatar loading.
export async function uploadMedia(
  userId: string,
  file: File,
  folder: 'avatars' | 'banners' | 'gallery'
): Promise<{ url?: string; error?: string }> {
  try {
    const rateCheck = consumeClientRateLimit({
      bucket: `media:upload:${userId}`,
      maxHits: 25,
      windowSeconds: 600,
      actionLabel: 'upload photos or videos',
    });
    if (!rateCheck.allowed) {
      return { error: rateCheck.error };
    }

    const ext = (file.name.split('.').pop() || 'bin').toLowerCase();
    const path = `${userId}/${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const { error } = await supabase.storage.from('service_media').upload(path, file, {
      cacheControl: '3600',
      upsert: false,
      contentType: file.type || undefined
    });
    if (error) return { error: error.message };
    const { data } = supabase.storage.from('service_media').getPublicUrl(path);
    const directOrigin = (import.meta.env.VITE_SUPABASE_URL || 'https://oldcuvmiwnvrtypnxwou.supabase.co').replace(/\/+$/, '');
    const rawPublicUrl = data.publicUrl || '';
    const proxyIdx = rawPublicUrl.indexOf('/api/eb/');
    const normalizedUrl = proxyIdx !== -1
      ? `${directOrigin}/${rawPublicUrl.slice(proxyIdx + '/api/eb/'.length)}`
      : rawPublicUrl;
    return { url: normalizedUrl };
  } catch (err: any) {
    return { error: err?.message || 'Upload failed' };
  }
}

/**
 * Extracts bucket + object path from a Supabase Storage public or proxied URL
 * and permanently removes the files so replaced/deleted media never piles up.
 */
export async function deleteMediaFromStorage(urls: string[]): Promise<{ removed: number }> {
  const byBucket = new Map<string, string[]>();

  for (const rawUrl of urls) {
    if (!rawUrl || typeof rawUrl !== 'string') continue;
    const cleaned = rawUrl.split('?')[0].trim();
    const match = cleaned.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/i);
    if (!match) continue;
    const bucket = match[1];
    if (bucket !== 'media' && bucket !== 'service_media') continue;
    let objectPath = match[2];
    try {
      objectPath = decodeURIComponent(objectPath);
    } catch {
      // Keep original path if malformed percent-encoding
    }
    if (!objectPath) continue;
    const existing = byBucket.get(bucket) || [];
    if (!existing.includes(objectPath)) {
      existing.push(objectPath);
      byBucket.set(bucket, existing);
    }
  }

  let removed = 0;
  for (const [bucket, paths] of byBucket.entries()) {
    if (paths.length === 0) continue;
    try {
      const { data, error } = await supabase.storage.from(bucket).remove(paths);
      if (error) {
        console.warn(`deleteMediaFromStorage (${bucket}) warning:`, error.message);
      } else {
        removed += Array.isArray(data) ? data.length : paths.length;
      }
    } catch (err) {
      console.warn(`deleteMediaFromStorage (${bucket}) exception:`, err);
    }
  }

  return { removed };
}

export interface ServiceAnalyticsRecord {
  serviceId: string;
  views: number;
  likes: number;
  saves: number;
}

/**
 * Increments a service's real view count once per browser session per service.
 * Returns the updated view count (or null if skipped/unavailable).
 */
export async function incrementServiceView(serviceId: string): Promise<number | null> {
  if (!serviceId) return null;
  const sessionKey = `eb_viewed_svc_${serviceId}`;
  try {
    if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(sessionKey)) {
      return null;
    }
  } catch {
    // Continue if storage is restricted
  }

  try {
    const { data, error } = await supabase.rpc('increment_service_view', {
      p_service_id: serviceId,
    });
    if (error) return null;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(sessionKey, '1');
      }
    } catch {
      // Ignore storage write failure
    }
    return typeof data === 'number' ? data : Number(data || 0);
  } catch {
    return null;
  }
}

/**
 * Loads real per-service performance counters (views, likes, saves) for a Beauty Agent's listings.
 * Combines `services.views_count` with `service_engagement_events` (taking the higher real count)
 * alongside live `service_likes` and `favorites` rows.
 */
export async function getAgentServicesAnalytics(
  serviceIds: string[]
): Promise<Record<string, ServiceAnalyticsRecord>> {
  const result: Record<string, ServiceAnalyticsRecord> = {};
  const uniqueIds = Array.from(new Set(serviceIds.filter(Boolean)));
  for (const id of uniqueIds) {
    result[id] = { serviceId: id, views: 0, likes: 0, saves: 0 };
  }
  if (uniqueIds.length === 0) return result;

  try {
    const [viewsRes, likesRes, savesRes, eventsRes] = await Promise.all([
      supabase.from('services').select('id, views_count').in('id', uniqueIds),
      supabase.from('service_likes').select('service_id').in('service_id', uniqueIds),
      supabase.from('favorites').select('service_id').in('service_id', uniqueIds),
      supabase
        .from('service_engagement_events')
        .select('service_id, event_type')
        .in('service_id', uniqueIds)
        .eq('event_type', 'view')
        .limit(2000),
    ]);

    if (Array.isArray(viewsRes.data)) {
      for (const row of viewsRes.data as Array<{ id: string; views_count?: number | null }>) {
        if (result[row.id]) {
          result[row.id].views = Math.max(0, Number(row.views_count || 0));
        }
      }
    }

    if (Array.isArray(eventsRes.data)) {
      const eventViewsByService = new Map<string, number>();
      for (const row of eventsRes.data as Array<{ service_id?: string }>) {
        if (row.service_id) {
          eventViewsByService.set(row.service_id, (eventViewsByService.get(row.service_id) || 0) + 1);
        }
      }
      for (const [sid, evCount] of eventViewsByService.entries()) {
        if (result[sid]) {
          result[sid].views = Math.max(result[sid].views, evCount);
        }
      }
    }

    if (Array.isArray(likesRes.data)) {
      for (const row of likesRes.data as Array<{ service_id: string }>) {
        if (result[row.service_id]) {
          result[row.service_id].likes += 1;
        }
      }
    }

    if (Array.isArray(savesRes.data)) {
      for (const row of savesRes.data as Array<{ service_id: string }>) {
        if (result[row.service_id]) {
          result[row.service_id].saves += 1;
        }
      }
    }
  } catch (err) {
    console.warn('getAgentServicesAnalytics warning:', err);
  }

  return result;
}

export async function updateAgentVerification(agentId: string, status: 'verified' | 'rejected'): Promise<boolean> {
  try {
    const { error } = await supabase
      .from('profiles')
      .update({ verification_status: status, updated_at: new Date().toISOString() })
      .eq('id', agentId);

    if (error) {
      console.error('updateAgentVerification error:', error.message);
      return false;
    }

    invalidateCache('agents:');
    invalidateCache(`agent:${agentId}`);
    return true;
  } catch (err) {
    console.error('updateAgentVerification exception:', err);
    return false;
  }
}

// ==========================================
// PLATFORM METRICS API (FOR PRODUCTION HOME / DASHBOARD)
// ==========================================

export interface PlatformMetrics {
  totalAgents: number;
  totalServices: number;
  totalBookings: number;
  completedBookings: number;
  averageRating: number;
}

export async function getPlatformMetrics(forceRefresh = false): Promise<PlatformMetrics> {
  const CACHE_KEY = 'metrics:platform';
  if (!forceRefresh) {
    const cached = getCached<PlatformMetrics>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const [agentsRes, servicesRes, bookingsRes, reviewsRes] = await Promise.all([
        supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('user_type', 'agent').is('archived_at', null),
        supabase.from('services').select('id', { count: 'exact', head: true }).is('archived_at', null),
        supabase.from('bookings').select('id, status').is('archived_at', null),
        supabase.from('reviews').select('rating')
      ]);

      const totalAgents = agentsRes.count || 0;
      const totalServices = servicesRes.count || 0;
      const bookingsData = bookingsRes.data || [];
      const totalBookings = bookingsData.length;
      const completedBookings = bookingsData.filter(b => b.status === 'completed').length;

      const reviewsData = reviewsRes.data || [];
      let averageRating = 0;
      if (reviewsData.length > 0) {
        const sum = reviewsData.reduce((acc, r) => acc + (Number(r.rating) || 5), 0);
        averageRating = Number((sum / reviewsData.length).toFixed(1));
      }

      const metrics: PlatformMetrics = {
        totalAgents,
        totalServices,
        totalBookings,
        completedBookings,
        averageRating
      };

      setCached(CACHE_KEY, metrics, 60000);
      return metrics;
    } catch (err) {
      console.error('getPlatformMetrics exception:', err);
      return {
        totalAgents: 0,
        totalServices: 0,
        totalBookings: 0,
        completedBookings: 0,
        averageRating: 0
      };
    }
  });
}

// ==========================================
// SOCIAL API (FOLLOWS & LIKES)
// Uses existing tables: follows(follower_id, following_id) and favorites(customer_id, service_id)
// ==========================================

export interface SocialUser {
  id: string;
  name: string;
  handle: string;
  bio: string;
  avatar: string;
  userType: string;
}

function toSocialUser(p: any): SocialUser {
  const name = p?.full_name || 'Member';
  return {
    id: p?.id,
    name,
    handle: '@' + name.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 18),
    bio: p?.bio || p?.specialization || '',
    avatar: p?.avatar_url || '',
    userType: p?.user_type || 'customer'
  };
}

export async function getFollowCounts(agentId: string, forceRefresh = false): Promise<{ followers: number; following: number }> {
  const CACHE_KEY = `social:counts:${agentId}`;
  if (!forceRefresh) {
    const cached = getCached<{ followers: number; following: number }>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const [f1, f2] = await Promise.all([
        supabase.from('follows').select('id', { count: 'exact', head: true }).eq('following_id', agentId),
        supabase.from('follows').select('id', { count: 'exact', head: true }).eq('follower_id', agentId)
      ]);
      const res = { followers: f1.count || 0, following: f2.count || 0 };
      setCached(CACHE_KEY, res, 45000);
      return res;
    } catch {
      return { followers: 0, following: 0 };
    }
  });
}

export async function getFollowers(agentId: string, forceRefresh = false): Promise<SocialUser[]> {
  const CACHE_KEY = `social:followers:${agentId}`;
  if (!forceRefresh) {
    const cached = getCached<SocialUser[]>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data: rows } = await supabase.from('follows').select('follower_id').eq('following_id', agentId);
      const ids = (rows || []).map((r: any) => r.follower_id);
      if (ids.length === 0) {
        setCached(CACHE_KEY, [], 30000);
        return [];
      }
      const { data } = await supabase.from('profiles').select('id, full_name, bio, specialization, avatar_url, user_type').in('id', ids);
      const res = (data || []).map(toSocialUser);
      setCached(CACHE_KEY, res, 45000);
      return res;
    } catch {
      return [];
    }
  });
}

export async function getFollowing(userId: string, forceRefresh = false): Promise<SocialUser[]> {
  const CACHE_KEY = `social:following:${userId}`;
  if (!forceRefresh) {
    const cached = getCached<SocialUser[]>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data: rows } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
      const ids = (rows || []).map((r: any) => r.following_id);
      if (ids.length === 0) {
        setCached(CACHE_KEY, [], 30000);
        return [];
      }
      const { data } = await supabase.from('profiles').select('id, full_name, bio, specialization, avatar_url, user_type').in('id', ids);
      const res = (data || []).map(toSocialUser);
      setCached(CACHE_KEY, res, 45000);
      return res;
    } catch {
      return [];
    }
  });
}

export async function getMyFollowingIds(userId: string, forceRefresh = false): Promise<string[]> {
  const CACHE_KEY = `social:my_following:${userId}`;
  if (!forceRefresh) {
    const cached = getCached<string[]>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data } = await supabase.from('follows').select('following_id').eq('follower_id', userId);
      const res = (data || []).map((r: any) => r.following_id);
      setCached(CACHE_KEY, res, 45000);
      return res;
    } catch {
      return [];
    }
  });
}

export async function setFollow(followerId: string, agentId: string, follow: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    const { error } = follow
      ? await supabase.from('follows').insert({ follower_id: followerId, following_id: agentId })
      : await supabase.from('follows').delete().eq('follower_id', followerId).eq('following_id', agentId);
    if (error) return { success: false, error: error.message };

    invalidateCache('social:');
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Follow action failed' };
  }
}

function getLocalSet(key: string): string[] {
  try {
    const raw = typeof window !== 'undefined' ? localStorage.getItem(key) : null;
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function updateLocalSet(key: string, id: string, add: boolean): string[] {
  try {
    if (typeof window === 'undefined') return [];
    const set = new Set(getLocalSet(key));
    if (add) {
      set.add(id);
    } else {
      set.delete(id);
    }
    const arr = Array.from(set);
    localStorage.setItem(key, JSON.stringify(arr));
    return arr;
  } catch {
    return [];
  }
}

// ==========================================
// SOCIAL API: LIKES (service_likes table)
// ==========================================

export async function getLikedServiceIds(userId: string, forceRefresh = false): Promise<string[]> {
  const CACHE_KEY = `likes:${userId}`;
  if (!forceRefresh) {
    const cached = getCached<string[]>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data, error } = await supabase.from('service_likes').select('service_id').eq('user_id', userId);
      const res = (!error && data) ? (data || []).map((r: any) => r.service_id) : [];
      const local = getLocalSet(`eb_likes_${userId}`);
      const combined = Array.from(new Set([...res, ...local]));
      setCached(CACHE_KEY, combined, 45000);
      return combined;
    } catch {
      return getLocalSet(`eb_likes_${userId}`);
    }
  });
}

export async function setServiceLike(userId: string, serviceId: string, like: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    updateLocalSet(`eb_likes_${userId}`, serviceId, like);
    updateLocalSet('eb_likes_all', serviceId, like);
    invalidateCache(`likes:${userId}`);
    invalidateCache(`service_likes_count:${serviceId}`);

    if (like) {
      const { error } = await supabase.from('service_likes').insert({ user_id: userId, service_id: serviceId });
      if (error) console.warn('service_likes insert fallback to local:', error.message);
    } else {
      const { error } = await supabase.from('service_likes').delete().eq('user_id', userId).eq('service_id', serviceId);
      if (error) console.warn('service_likes delete fallback to local:', error.message);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('eb:likes-updated', { detail: { userId, serviceId, like } }));
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Like action failed' };
  }
}

export async function getServiceLikeCount(serviceId: string, forceRefresh = false): Promise<number> {
  const CACHE_KEY = `service_likes_count:${serviceId}`;
  if (!forceRefresh) {
    const cached = getCached<number>(CACHE_KEY);
    if (typeof cached === 'number') return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { count, error } = await supabase.from('service_likes').select('id', { count: 'exact', head: true }).eq('service_id', serviceId);
      let total = (!error && typeof count === 'number') ? count : 0;
      const allLocalLikes = getLocalSet('eb_likes_all');
      if (allLocalLikes.includes(serviceId) && total === 0) {
        total = 1;
      }
      setCached(CACHE_KEY, total, 30000);
      return total;
    } catch {
      return 0;
    }
  });
}

export async function migrateGuestFavoritesAndLikes(userId: string): Promise<void> {
  if (!userId || userId === 'guest_user' || typeof window === 'undefined') return;
  try {
    const guestFavs = getLocalSet('eb_favorites_guest_user');
    const guestLikes = getLocalSet('eb_likes_guest_user');

    if (guestFavs.length > 0) {
      for (const serviceId of guestFavs) {
        updateLocalSet(`eb_favorites_${userId}`, serviceId, true);
        void supabase
          .from('favorites')
          .upsert({ customer_id: userId, service_id: serviceId }, { onConflict: 'customer_id,service_id', ignoreDuplicates: true });
      }
      localStorage.removeItem('eb_favorites_guest_user');
      invalidateCache(`favorites:${userId}`);
    }

    if (guestLikes.length > 0) {
      for (const serviceId of guestLikes) {
        updateLocalSet(`eb_likes_${userId}`, serviceId, true);
        void supabase
          .from('service_likes')
          .upsert({ user_id: userId, service_id: serviceId }, { onConflict: 'user_id,service_id', ignoreDuplicates: true });
      }
      localStorage.removeItem('eb_likes_guest_user');
      invalidateCache(`likes:${userId}`);
    }
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

export async function getLikedServices(userId: string): Promise<Service[]> {
  const likedIds = await getLikedServiceIds(userId);
  if (!likedIds || likedIds.length === 0) return [];
  let all = (await getServices()).data || [];
  const missingAny = likedIds.some((id) => !all.some((s) => s.id === id));
  if (missingAny) {
    all = (await getServices(true)).data || all;
  }
  return all.filter((s) => likedIds.includes(s.id));
}

// ==========================================
// SOCIAL API: FAVORITES (favorites table)
// ==========================================

export async function getFavoriteServiceIds(userId: string, forceRefresh = false): Promise<string[]> {
  const CACHE_KEY = `favorites:${userId}`;
  if (!forceRefresh) {
    const cached = getCached<string[]>(CACHE_KEY);
    if (cached) return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { data, error } = await supabase.from('favorites').select('service_id').eq('customer_id', userId);
      const res = (!error && data) ? (data || []).map((r: any) => r.service_id) : [];
      const local = getLocalSet(`eb_favorites_${userId}`);
      const combined = Array.from(new Set([...res, ...local]));
      setCached(CACHE_KEY, combined, 45000);
      return combined;
    } catch {
      return getLocalSet(`eb_favorites_${userId}`);
    }
  });
}

export async function setServiceFavorite(userId: string, serviceId: string, favorite: boolean): Promise<{ success: boolean; error?: string }> {
  try {
    updateLocalSet(`eb_favorites_${userId}`, serviceId, favorite);
    updateLocalSet('eb_favorites_all', serviceId, favorite);
    invalidateCache(`favorites:${userId}`);
    invalidateCache(`service_favorites_count:${serviceId}`);

    if (favorite) {
      const { error } = await supabase.from('favorites').insert({ customer_id: userId, service_id: serviceId });
      if (error) console.warn('favorites insert fallback to local:', error.message);
    } else {
      const { error } = await supabase.from('favorites').delete().eq('customer_id', userId).eq('service_id', serviceId);
      if (error) console.warn('favorites delete fallback to local:', error.message);
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('eb:favorites-updated', { detail: { userId, serviceId, favorite } }));
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Favorite action failed' };
  }
}

export async function getServiceFavoriteCount(serviceId: string, forceRefresh = false): Promise<number> {
  const CACHE_KEY = `service_favorites_count:${serviceId}`;
  if (!forceRefresh) {
    const cached = getCached<number>(CACHE_KEY);
    if (typeof cached === 'number') return cached;
  }

  return withInFlight(CACHE_KEY, async () => {
    try {
      const { count, error } = await supabase.from('favorites').select('service_id', { count: 'exact', head: true }).eq('service_id', serviceId);
      let total = (!error && typeof count === 'number') ? count : 0;
      const allLocalFavorites = getLocalSet('eb_favorites_all');
      if (allLocalFavorites.includes(serviceId) && total === 0) {
        total = 1;
      }
      setCached(CACHE_KEY, total, 30000);
      return total;
    } catch {
      return 0;
    }
  });
}

export async function getFavoriteServices(userId: string): Promise<Service[]> {
  const favIds = await getFavoriteServiceIds(userId);
  if (!favIds || favIds.length === 0) return [];
  let all = (await getServices()).data || [];
  const missingAny = favIds.some((id) => !all.some((s) => s.id === id));
  if (missingAny) {
    all = (await getServices(true)).data || all;
  }
  return all.filter((s) => favIds.includes(s.id));
}

// ==========================================
// AGENT AVAILABILITY & CONFLICT PREVENTION API
// ==========================================

const DEFAULT_AVAILABILITY: AgentAvailability = {
  days: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  startTime: '08:00 AM',
  endTime: '07:00 PM',
  bufferMinutes: 30,
  isEmergencyOff: false
};

export async function getAgentAvailability(agentId: string): Promise<AgentAvailability> {
  try {
    if (!agentId) return DEFAULT_AVAILABILITY;

    // Check localStorage cache first
    const local = localStorage.getItem(`eb_agent_avail_${agentId}`);
    if (local) {
      try {
        return { ...DEFAULT_AVAILABILITY, ...JSON.parse(local) };
      } catch (e) {
        // fallback to remote
      }
    }

    // Query Supabase profiles push_token (which stores settings JSON)
    const { data } = await supabase
      .from('profiles')
      .select('push_token')
      .eq('id', agentId)
      .maybeSingle();

    if (data?.push_token) {
      try {
        const parsed = JSON.parse(data.push_token);
        if (parsed.availability) {
          localStorage.setItem(`eb_agent_avail_${agentId}`, JSON.stringify(parsed.availability));
          return { ...DEFAULT_AVAILABILITY, ...parsed.availability };
        }
      } catch (e) {
        // push_token is not JSON, use default
      }
    }

    return DEFAULT_AVAILABILITY;
  } catch (err) {
    console.error('getAgentAvailability exception:', err);
    return DEFAULT_AVAILABILITY;
  }
}

export async function updateAgentAvailability(agentId: string, availability: AgentAvailability): Promise<boolean> {
  try {
    if (!agentId) return false;

    // Save to local cache immediately
    localStorage.setItem(`eb_agent_avail_${agentId}`, JSON.stringify(availability));

    // Read current push_token from DB to merge
    const { data } = await supabase
      .from('profiles')
      .select('push_token')
      .eq('id', agentId)
      .maybeSingle();

    let meta: Record<string, any> = {};
    if (data?.push_token) {
      try {
        meta = JSON.parse(data.push_token);
      } catch {
        meta = {};
      }
    }

    meta.availability = availability;
    meta.updatedAt = new Date().toISOString();

    const { error } = await supabase
      .from('profiles')
      .update({
        push_token: JSON.stringify(meta),
        updated_at: new Date().toISOString()
      })
      .eq('id', agentId);

    if (error) {
      console.warn('updateAgentAvailability DB update warning:', error.message);
    }

    invalidateCache(`agent:${agentId}`);
    return true;
  } catch (err) {
    console.error('updateAgentAvailability exception:', err);
    return false;
  }
}

// Live query for booked slots to prevent appointment overlaps
export async function getBookedSlots(agentId: string, date: string): Promise<string[]> {
  try {
    if (!agentId || !date) return [];

    const { data, error } = await supabase
      .from('bookings')
      .select('time, status')
      .eq('agent_id', agentId)
      .eq('date', date)
      .in('status', ['pending', 'confirmed']);

    if (error) {
      console.error('getBookedSlots query error:', error.message);
      return [];
    }

    return (data || []).map(b => b.time).filter(Boolean);
  } catch (err) {
    console.error('getBookedSlots exception:', err);
    return [];
  }
}

// ==========================================
// BANK DETAILS SECURITY: 20-DAY NEW ACCOUNT HOLD + 14-DAY UPDATE COOLDOWN
// ==========================================

export const BANK_UPDATE_COOLDOWN_DAYS = 14;

export interface AgentBankSecurityStatus {
  details: AgentBankDetails | null;
  isLocked: boolean;
  daysRemaining: number;
  daysElapsed: number;
  createdAt: string;
  unlockDate: string;
  isUpdateCooldownActive: boolean;
  cooldownDaysRemaining: number;
  lastBankUpdateAt: string | null;
  nextUpdateDate: string | null;
  canEditBankDetails: boolean;
}

export async function getAgentBankDetails(agentId: string, authCreatedAt?: string): Promise<AgentBankSecurityStatus> {
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('updated_at, push_token, bank_details_updated_at')
      .eq('id', agentId)
      .maybeSingle();

    // Prefer auth user creation date, fallback to profile updated_at or 1st of current month
    const regDateStr = authCreatedAt || profile?.updated_at || new Date(Date.now() - 3 * 86400000).toISOString();
    const regDate = new Date(regDateStr);
    const now = new Date();
    const diffMs = now.getTime() - regDate.getTime();
    const daysElapsed = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    const daysRemaining = Math.max(0, 20 - daysElapsed);
    const isLocked = daysRemaining > 0;

    // Calculate unlock target date (regDate + 20 days)
    const unlockTimestamp = new Date(regDate.getTime() + 20 * 24 * 60 * 60 * 1000);
    const unlockDate = unlockTimestamp.toLocaleDateString('en-NG', {
      month: 'long',
      day: 'numeric',
      year: 'numeric'
    });

    let details: AgentBankDetails | null = null;
    let metaBankUpdatedAt: string | null = null;

    // Check profile push_token metadata first (server source of truth)
    if (profile?.push_token) {
      try {
        const meta = JSON.parse(profile.push_token);
        if (meta.bankDetails) {
          details = meta.bankDetails;
          localStorage.setItem(`eb_agent_bank_${agentId}`, JSON.stringify(details));
        }
        if (typeof meta.bankUpdatedAt === 'string') {
          metaBankUpdatedAt = meta.bankUpdatedAt;
        }
      } catch {
        // Ignore non-JSON push tokens
      }
    }

    // Fallback to localStorage cache only when DB doesn't have bankDetails yet
    if (!details) {
      const local = localStorage.getItem(`eb_agent_bank_${agentId}`);
      if (local) {
        try {
          details = JSON.parse(local);
        } catch {
          // Ignore malformed local cache
        }
      }
    }

    // Universal 14-day cooldown between bank account updates
    const lastBankUpdateAt = (profile as { bank_details_updated_at?: string | null } | null)?.bank_details_updated_at || metaBankUpdatedAt || null;
    let isUpdateCooldownActive = false;
    let cooldownDaysRemaining = 0;
    let nextUpdateDate: string | null = null;

    if (lastBankUpdateAt) {
      const lastMs = new Date(lastBankUpdateAt).getTime();
      if (Number.isFinite(lastMs)) {
        const cooldownMs = BANK_UPDATE_COOLDOWN_DAYS * 24 * 60 * 60 * 1000;
        const nextMs = lastMs + cooldownMs;
        if (now.getTime() < nextMs) {
          isUpdateCooldownActive = true;
          cooldownDaysRemaining = Math.max(1, Math.ceil((nextMs - now.getTime()) / (24 * 60 * 60 * 1000)));
          nextUpdateDate = new Date(nextMs).toLocaleDateString('en-NG', {
            month: 'long',
            day: 'numeric',
            year: 'numeric'
          });
        }
      }
    }

    return {
      details,
      isLocked,
      daysRemaining,
      daysElapsed,
      createdAt: regDateStr,
      unlockDate,
      isUpdateCooldownActive,
      cooldownDaysRemaining,
      lastBankUpdateAt,
      nextUpdateDate,
      canEditBankDetails: !isLocked && !isUpdateCooldownActive
    };
  } catch (err) {
    console.error('getAgentBankDetails exception:', err);
    return {
      details: null,
      isLocked: true,
      daysRemaining: 20,
      daysElapsed: 0,
      createdAt: new Date().toISOString(),
      unlockDate: '20 days after signup',
      isUpdateCooldownActive: false,
      cooldownDaysRemaining: 0,
      lastBankUpdateAt: null,
      nextUpdateDate: null,
      canEditBankDetails: false
    };
  }
}

export async function updateAgentBankDetails(
  agentId: string,
  bankDetails: AgentBankDetails,
  authCreatedAt?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const status = await getAgentBankDetails(agentId, authCreatedAt);
    if (status.isLocked) {
      return {
        success: false,
        error: `New accounts wait 20 days before adding payout bank details (${status.daysRemaining} day${status.daysRemaining === 1 ? '' : 's'} remaining).`
      };
    }

    if (status.isUpdateCooldownActive) {
      return {
        success: false,
        error: `For your security, payout bank details can only be updated once every ${BANK_UPDATE_COOLDOWN_DAYS} days. You can update them again on ${status.nextUpdateDate}.`
      };
    }

    if (!bankDetails.accountNumber || bankDetails.accountNumber.trim().length !== 10) {
      return { success: false, error: 'Please enter a valid 10-digit bank account number.' };
    }

    if (!bankDetails.accountName || bankDetails.accountName.trim().length < 3) {
      return { success: false, error: 'Please enter the exact name on your bank account.' };
    }

    const nowIso = new Date().toISOString();
    const payload: AgentBankDetails = {
      ...bankDetails,
      accountNumber: bankDetails.accountNumber.replace(/\D/g, ''),
      accountName: bankDetails.accountName.trim(),
      isVerified: true,
      updatedAt: nowIso
    };

    // Save into Supabase FIRST so the server-side 14-day cooldown trigger is always enforced
    const { data } = await supabase
      .from('profiles')
      .select('push_token')
      .eq('id', agentId)
      .maybeSingle();

    let meta: Record<string, any> = {};
    if (data?.push_token) {
      try {
        meta = JSON.parse(data.push_token);
      } catch {
        meta = {};
      }
    }

    meta.bankDetails = payload;
    meta.bankUpdatedAt = nowIso;

    const { error } = await supabase
      .from('profiles')
      .update({
        push_token: JSON.stringify(meta),
        bank_details_updated_at: nowIso,
        updated_at: nowIso
      })
      .eq('id', agentId);

    if (error) {
      console.warn('updateAgentBankDetails DB error:', error.message);
      return {
        success: false,
        error: error.message.includes('14 days')
          ? error.message
          : 'Could not save your bank details right now. Please try again in a moment.'
      };
    }

    // Update local cache only after Supabase confirms success
    localStorage.setItem(`eb_agent_bank_${agentId}`, JSON.stringify(payload));
    invalidateCache(`agent:${agentId}`);
    return { success: true };
  } catch (err: any) {
    console.error('updateAgentBankDetails exception:', err);
    return { success: false, error: 'Could not save your bank details right now. Please try again.' };
  }
}

// ==========================================
// SERVICE MANAGEMENT (UPDATE & DELETE)
// ==========================================

export async function updateService(
  serviceId: string,
  updates: {
    name?: string;
    description?: string;
    price?: number;
    category?: string;
    durationMins?: number;
    imageUrl?: string[];
    features?: string[];
  }
): Promise<{ success: boolean; error?: string }> {
  try {
    const dbUpdates: Record<string, any> = {};
    if (updates.name !== undefined) dbUpdates.name = updates.name;
    if (updates.description !== undefined) dbUpdates.description = updates.description;
    if (updates.price !== undefined) dbUpdates.price = updates.price;
    if (updates.category !== undefined) dbUpdates.category = updates.category;
    if (updates.durationMins !== undefined) dbUpdates.duration_mins = updates.durationMins;
    if (updates.imageUrl !== undefined) dbUpdates.image_url = updates.imageUrl;
    if (updates.features !== undefined) dbUpdates.features = updates.features;

    const { error } = await supabase
      .from('services')
      .update(dbUpdates)
      .eq('id', serviceId);

    if (error) {
      console.error('updateService error:', error.message);
      return { success: false, error: error.message };
    }

    invalidateCache('services:');
    invalidateCache('agents:');
    invalidateCache('agent:');
    return { success: true };
  } catch (err: any) {
    console.error('updateService exception:', err);
    return { success: false, error: err?.message || 'Failed to update service' };
  }
}

export async function deleteService(serviceId: string): Promise<{ success: boolean; error?: string }> {
  try {
    // Capture media URLs first so we can remove them from Supabase Storage after row deletion
    let urlsToClean: string[] = [];
    try {
      const { data: existingRow } = await supabase
        .from('services')
        .select('image_url')
        .eq('id', serviceId)
        .maybeSingle();
      const rawMedia = existingRow?.image_url;
      if (Array.isArray(rawMedia)) {
        urlsToClean = rawMedia.filter((u): u is string => typeof u === 'string' && u.length > 0);
      } else if (typeof rawMedia === 'string' && rawMedia.trim()) {
        urlsToClean = [rawMedia.trim()];
      }
    } catch {
      // Non-fatal: still proceed with deleting the service row
    }

    const { error } = await supabase
      .from('services')
      .delete()
      .eq('id', serviceId);

    if (error) {
      console.error('deleteService error:', error.message);
      return { success: false, error: error.message };
    }

    if (urlsToClean.length > 0) {
      void deleteMediaFromStorage(urlsToClean);
    }

    invalidateCache('services:');
    invalidateCache('agents:');
    invalidateCache('agent:');
    return { success: true };
  } catch (err: any) {
    console.error('deleteService exception:', err);
    return { success: false, error: err?.message || 'Failed to delete service' };
  }
}

// ==========================================
// PERMANENT UNIFIED CHAT & EVIDENCE LEDGER
// (Pre-Booking Inquiry + Post-Booking Chat in public.chat_threads & public.chat_messages)
// ==========================================

const CHAT_PREFIX = '<!--EB_CHAT:';
const CHAT_SUFFIX = ':EB_CHAT-->';

function isMissingRelationError(message?: string): boolean {
  if (!message) return false;
  return /relation .* does not exist|could not find the table|schema cache/i.test(message);
}

function mapChatMessageRow(row: any): BookingMessage {
  return {
    id: String(row.id),
    threadId: row.thread_id || undefined,
    bookingId: row.booking_id || undefined,
    serviceId: row.service_id || undefined,
    senderId: String(row.sender_id),
    senderName: row.sender_name || undefined,
    senderRole:
      row.sender_role === 'AGENT' || row.sender_role === 'ADMIN' ? row.sender_role : 'CUSTOMER',
    messageType: row.message_type === 'system' ? 'system' : 'user',
    message: String(row.message || ''),
    clientMessageId: row.client_message_id || undefined,
    readAt: row.read_at || null,
    createdAt: row.created_at || new Date().toISOString(),
    deliveryState: 'sent'
  };
}

export function parseBookingChat(notes?: string | null): { userNotes: string; messages: BookingMessage[] } {
  if (!notes) return { userNotes: '', messages: [] };

  const startIdx = notes.indexOf(CHAT_PREFIX);
  const endIdx = notes.indexOf(CHAT_SUFFIX);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return { userNotes: notes, messages: [] };
  }

  const userNotes = notes.slice(0, startIdx).trim();
  const rawJson = notes.slice(startIdx + CHAT_PREFIX.length, endIdx);

  try {
    const messages = JSON.parse(rawJson);
    return { userNotes, messages: Array.isArray(messages) ? messages : [] };
  } catch {
    return { userNotes: notes, messages: [] };
  }
}

/**
 * Resolves or creates the single lifetime permanent thread between a customer and a specialist.
 * Links the latest serviceId / bookingId context without losing prior pre-booking inquiry history.
 */
export async function ensureChatThread(params: {
  customerId: string;
  agentId: string;
  serviceId?: string;
  bookingId?: string;
}): Promise<{ threadId: string | null; tableAvailable: boolean; error?: string }> {
  const { customerId, agentId, serviceId, bookingId } = params;
  if (!customerId || !agentId || customerId === agentId) {
    return { threadId: null, tableAvailable: true, error: 'Distinct customer and beauty agent required.' };
  }

  try {
    const { data: existing, error: selectErr } = await supabase
      .from('chat_threads')
      .select('id, last_service_id, last_booking_id')
      .eq('customer_id', customerId)
      .eq('agent_id', agentId)
      .maybeSingle();

    if (selectErr) {
      if (isMissingRelationError(selectErr.message)) {
        return { threadId: null, tableAvailable: false };
      }
      return { threadId: null, tableAvailable: true, error: selectErr.message };
    }

    if (existing?.id) {
      const contextUpdates: Record<string, string> = {};
      if (serviceId && serviceId !== existing.last_service_id) {
        contextUpdates.last_service_id = serviceId;
      }
      if (bookingId && bookingId !== existing.last_booking_id) {
        contextUpdates.last_booking_id = bookingId;
      }
      if (Object.keys(contextUpdates).length > 0) {
        await supabase
          .from('chat_threads')
          .update({ ...contextUpdates, updated_at: new Date().toISOString() })
          .eq('id', existing.id);
      }
      return { threadId: existing.id, tableAvailable: true };
    }

    const { data: inserted, error: insertErr } = await supabase
      .from('chat_threads')
      .insert({
        customer_id: customerId,
        agent_id: agentId,
        last_service_id: serviceId || null,
        last_booking_id: bookingId || null
      })
      .select('id')
      .single();

    if (insertErr) {
      if (isMissingRelationError(insertErr.message)) {
        return { threadId: null, tableAvailable: false };
      }
      // Handle race condition where both tabs created the thread simultaneously
      const { data: retryRow } = await supabase
        .from('chat_threads')
        .select('id')
        .eq('customer_id', customerId)
        .eq('agent_id', agentId)
        .maybeSingle();
      if (retryRow?.id) {
        return { threadId: retryRow.id, tableAvailable: true };
      }
      return { threadId: null, tableAvailable: true, error: insertErr.message };
    }

    return { threadId: inserted?.id || null, tableAvailable: true };
  } catch (err: unknown) {
    return {
      threadId: null,
      tableAvailable: true,
      error: err instanceof Error ? err.message : 'Could not open chat thread.'
    };
  }
}

export async function markChatThreadRead(threadId: string): Promise<void> {
  if (!threadId) return;
  try {
    await supabase.rpc('mark_chat_thread_read', { p_thread_id: threadId });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('eb:chat-updated', { detail: { threadId } }));
    }
  } catch {
    // Non-fatal if RPC is not yet deployed
  }
}

/**
 * Loads the complete permanent conversation for a thread (pre-booking + all booking messages),
 * transparently merging any legacy notes-embedded messages so zero prior evidence is ever invisible.
 */
export async function getUnifiedChatMessages(params: {
  threadId?: string;
  bookingId?: string;
  customerId?: string;
  agentId?: string;
  serviceId?: string;
}): Promise<{ threadId: string | null; messages: BookingMessage[]; persistedInTable: boolean }> {
  let resolvedThreadId = params.threadId || null;
  let customerId = params.customerId || '';
  let agentId = params.agentId || '';
  let legacyMessages: BookingMessage[] = [];

  if (params.bookingId) {
    const { data: bRow } = await supabase
      .from('bookings')
      .select('customer_id, agent_id, service_id, customer_notes')
      .eq('id', params.bookingId)
      .maybeSingle();

    if (bRow) {
      customerId = customerId || bRow.customer_id || '';
      agentId = agentId || bRow.agent_id || '';
      legacyMessages = parseBookingChat(bRow.customer_notes).messages;
    }
  }

  let tableAvailable = true;
  if (!resolvedThreadId && customerId && agentId && customerId !== agentId) {
    const ensured = await ensureChatThread({
      customerId,
      agentId,
      serviceId: params.serviceId,
      bookingId: params.bookingId
    });
    resolvedThreadId = ensured.threadId;
    tableAvailable = ensured.tableAvailable;
  }

  if (!tableAvailable || !resolvedThreadId) {
    return {
      threadId: null,
      messages: legacyMessages,
      persistedInTable: false
    };
  }

  const { data: rows, error } = await supabase
    .from('chat_messages')
    .select(`
      id,
      thread_id,
      booking_id,
      service_id,
      sender_id,
      sender_role,
      sender_name,
      message_type,
      message,
      client_message_id,
      read_at,
      created_at
    `)
    .eq('thread_id', resolvedThreadId)
    .order('created_at', { ascending: true });

  if (error) {
    if (isMissingRelationError(error.message)) {
      return { threadId: null, messages: legacyMessages, persistedInTable: false };
    }
    console.error('getUnifiedChatMessages error:', error.message);
    return { threadId: resolvedThreadId, messages: legacyMessages, persistedInTable: true };
  }

  const tableMessages = (rows || []).map(mapChatMessageRow);
  if (legacyMessages.length === 0) {
    return { threadId: resolvedThreadId, messages: tableMessages, persistedInTable: true };
  }

  // Deduplicate any legacy notes messages that were already backfilled into chat_messages
  const backfilledIds = new Set(
    tableMessages
      .map((m) => m.clientMessageId)
      .filter((v): v is string => Boolean(v))
  );
  const unmigratedLegacy = legacyMessages.filter((lm) => !backfilledIds.has(`legacy_${lm.id}`));
  const combined = [...unmigratedLegacy, ...tableMessages].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
  );

  return { threadId: resolvedThreadId, messages: combined, persistedInTable: true };
}

/**
 * Appends an immutable message to `public.chat_messages` with idempotency (`clientMessageId`).
 * Falls back to legacy booking notes ONLY if the SQL migration has not been executed yet AND a bookingId exists.
 */
export async function sendUnifiedChatMessage(params: {
  threadId?: string | null;
  bookingId?: string;
  serviceId?: string;
  customerId: string;
  agentId: string;
  senderId: string;
  senderName: string;
  senderRole: 'CUSTOMER' | 'AGENT' | 'ADMIN';
  text: string;
  clientMessageId?: string;
}): Promise<{
  success: boolean;
  threadId: string | null;
  message?: BookingMessage;
  messages?: BookingMessage[];
  error?: string;
}> {
  const cleanText = params.text.trim();
  if (!cleanText) {
    return { success: false, threadId: params.threadId || null, error: 'Message cannot be empty.' };
  }
  if (cleanText.length > 2000) {
    return {
      success: false,
      threadId: params.threadId || null,
      error: 'Message is too long (maximum 2,000 characters).'
    };
  }

  const chatLimit = consumeClientRateLimit({
    bucket: `chat:send:${params.senderId}`,
    maxHits: 25,
    windowSeconds: 60,
    actionLabel: 'send messages',
  });
  if (!chatLimit.allowed) {
    return {
      success: false,
      threadId: params.threadId || null,
      error: chatLimit.error || 'You are sending messages too quickly. Please wait a moment.'
    };
  }

  const clientMsgId =
    params.clientMessageId || `cmsg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  let resolvedThreadId = params.threadId || null;
  let tableAvailable = true;

  if (!resolvedThreadId) {
    const ensured = await ensureChatThread({
      customerId: params.customerId,
      agentId: params.agentId,
      serviceId: params.serviceId,
      bookingId: params.bookingId
    });
    resolvedThreadId = ensured.threadId;
    tableAvailable = ensured.tableAvailable;
    if (ensured.error && tableAvailable) {
      return { success: false, threadId: null, error: ensured.error };
    }
  }

  if (tableAvailable && resolvedThreadId) {
    const { data: inserted, error: insertErr } = await supabase
      .from('chat_messages')
      .insert({
        thread_id: resolvedThreadId,
        booking_id: params.bookingId || null,
        service_id: params.serviceId || null,
        sender_id: params.senderId,
        sender_role: params.senderRole,
        sender_name: params.senderName || (params.senderRole === 'AGENT' ? 'Beauty Agent' : 'Customer'),
        message_type: 'user',
        message: cleanText,
        client_message_id: clientMsgId
      })
      .select('*')
      .maybeSingle();

    if (insertErr) {
      if (isMissingRelationError(insertErr.message)) {
        tableAvailable = false;
      } else if (/duplicate key|unique/i.test(insertErr.message)) {
        // Idempotent retry hit an already-stored message — fetch and return success!
        const { data: existing } = await supabase
          .from('chat_messages')
          .select('*')
          .eq('sender_id', params.senderId)
          .eq('client_message_id', clientMsgId)
          .maybeSingle();

        if (existing) {
          return {
            success: true,
            threadId: resolvedThreadId,
            message: mapChatMessageRow(existing)
          };
        }
      } else {
        return {
          success: false,
          threadId: resolvedThreadId,
          error: insertErr.message
        };
      }
    } else if (inserted) {
      // Fire-and-forget 12-second server-side unread check: emails recipient immediately if not read within 12s
      if (inserted.id) {
        void supabase.functions
          .invoke('notify-unread-chat', { body: { messageId: inserted.id } })
          .catch(() => { });
      }

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eb:chat-updated', { detail: { threadId: resolvedThreadId } }));
      }
      return {
        success: true,
        threadId: resolvedThreadId,
        message: mapChatMessageRow(inserted)
      };
    }
  }

  // Graceful fallback for un-migrated DB when chatting on an existing booking
  if (!tableAvailable && params.bookingId) {
    const fallback = await sendLegacyBookingNoteMessage(
      params.bookingId,
      params.senderId,
      params.senderName,
      params.senderRole,
      cleanText
    );
    return {
      success: fallback.success,
      threadId: null,
      messages: fallback.messages,
      error: fallback.error
    };
  }

  return {
    success: false,
    threadId: null,
    error: 'Messaging is temporarily unavailable. Please try again in a moment.'
  };
}

/** Subscribes to real-time INSERT and UPDATE (read receipt) events on `public.chat_messages` for a thread. */
export function subscribeToChatThread(
  threadId: string,
  onMessageEvent: (msg: BookingMessage, eventType: 'INSERT' | 'UPDATE') => void
): () => void {
  if (!threadId) return () => { };

  const channel = supabase
    .channel(`eb_chat_thread_${threadId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'chat_messages',
        filter: `thread_id=eq.${threadId}`
      },
      (payload) => {
        if (payload.new) {
          onMessageEvent(mapChatMessageRow(payload.new), 'INSERT');
        }
      }
    )
    .on(
      'postgres_changes',
      {
        event: 'UPDATE',
        schema: 'public',
        table: 'chat_messages',
        filter: `thread_id=eq.${threadId}`
      },
      (payload) => {
        if (payload.new) {
          onMessageEvent(mapChatMessageRow(payload.new), 'UPDATE');
        }
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

/** Lists all permanent chat threads (both pre-booking inquiries & booking chats) for Customer, Specialist, or Admin audit. */
export async function getChatThreadsForUser(
  userId: string,
  role: 'customer' | 'agent' | 'admin'
): Promise<{ data: ChatThreadSummary[]; tableAvailable: boolean; error?: string }> {
  if (!userId) return { data: [], tableAvailable: true };

  try {
    let query = supabase
      .from('chat_threads')
      .select(`
        id,
        customer_id,
        agent_id,
        last_service_id,
        last_booking_id,
        last_message_preview,
        last_message_sender_id,
        last_message_at,
        created_at,
        customer:customer_id ( id, full_name, avatar_url ),
        agent:agent_id ( id, full_name, avatar_url, specialization ),
        service:last_service_id ( id, name ),
        booking:last_booking_id ( id, status, payment_status, payment_reference )
      `)
      .order('last_message_at', { ascending: false })
      .limit(80);

    if (role === 'customer') {
      query = query.eq('customer_id', userId);
    } else if (role === 'agent') {
      query = query.eq('agent_id', userId);
    }

    const { data: threads, error } = await query;
    if (error) {
      if (isMissingRelationError(error.message)) {
        return { data: [], tableAvailable: false };
      }
      return { data: [], tableAvailable: true, error: error.message };
    }

    if (!threads || threads.length === 0) {
      return { data: [], tableAvailable: true };
    }

    const threadIds = threads.map((t: any) => t.id);
    const unreadCountMap = new Map<string, number>();

    if (role !== 'admin') {
      const { data: unreadRows } = await supabase
        .from('chat_messages')
        .select('thread_id')
        .in('thread_id', threadIds)
        .neq('sender_id', userId)
        .is('read_at', null);

      for (const u of unreadRows || []) {
        const tid = String(u.thread_id);
        unreadCountMap.set(tid, (unreadCountMap.get(tid) || 0) + 1);
      }
    }

    const summaries: ChatThreadSummary[] = threads.map((t: any) => {
      const c = Array.isArray(t.customer) ? t.customer[0] : t.customer;
      const a = Array.isArray(t.agent) ? t.agent[0] : t.agent;
      const s = Array.isArray(t.service) ? t.service[0] : t.service;
      const b = Array.isArray(t.booking) ? t.booking[0] : t.booking;

      return {
        id: t.id,
        customerId: t.customer_id,
        customerName: c?.full_name || 'Customer',
        customerAvatar: c?.avatar_url || '',
        agentId: t.agent_id,
        agentName: a?.full_name || 'Beauty Agent',
        agentAvatar: a?.avatar_url || '',
        agentSpecialty: a?.specialization || undefined,
        lastServiceId: t.last_service_id || undefined,
        lastServiceName: s?.name || undefined,
        lastBookingId: t.last_booking_id || undefined,
        lastBookingStatus: b?.status ? mapBookingStatus(b.status) : undefined,
        lastBookingPaymentStatus: b ? mapPaymentStatus(b.payment_status, b.payment_reference) : undefined,
        lastMessagePreview: t.last_message_preview || 'Conversation started',
        lastMessageSenderId: t.last_message_sender_id || undefined,
        lastMessageAt: t.last_message_at || t.created_at,
        unreadCount: unreadCountMap.get(t.id) || 0
      };
    });

    return { data: summaries, tableAvailable: true };
  } catch (err: unknown) {
    return {
      data: [],
      tableAvailable: true,
      error: err instanceof Error ? err.message : 'Failed to load conversations.'
    };
  }
}

export async function getBookingMessages(bookingId: string): Promise<BookingMessage[]> {
  try {
    const unified = await getUnifiedChatMessages({ bookingId });
    return unified.messages;
  } catch (err) {
    console.error('getBookingMessages exception:', err);
    return [];
  }
}

async function sendLegacyBookingNoteMessage(
  bookingId: string,
  senderId: string,
  senderName: string,
  senderRole: 'CUSTOMER' | 'AGENT' | 'ADMIN',
  text: string
): Promise<{ success: boolean; messages: BookingMessage[]; error?: string }> {
  const { data: booking, error: fetchErr } = await supabase
    .from('bookings')
    .select('customer_notes')
    .eq('id', bookingId)
    .single();

  if (fetchErr || !booking) {
    return { success: false, messages: [], error: 'Booking appointment not found.' };
  }

  const { userNotes, messages: existingMessages } = parseBookingChat(booking.customer_notes);

  const newMessage: BookingMessage = {
    id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    bookingId,
    senderId,
    senderName,
    senderRole,
    message: text.trim(),
    createdAt: new Date().toISOString()
  };

  const updatedMessages = [...existingMessages, newMessage];
  const encodedNotes = `${userNotes ? userNotes + '\n\n' : ''}${CHAT_PREFIX}${JSON.stringify(updatedMessages)}${CHAT_SUFFIX}`;

  const { error: updateErr } = await supabase
    .from('bookings')
    .update({ customer_notes: encodedNotes })
    .eq('id', bookingId);

  if (updateErr) {
    return { success: false, messages: existingMessages, error: updateErr.message };
  }

  invalidateCache('bookings:');
  return { success: true, messages: updatedMessages };
}

export async function sendBookingMessage(
  bookingId: string,
  senderId: string,
  senderName: string,
  senderRole: 'CUSTOMER' | 'AGENT' | 'ADMIN',
  text: string
): Promise<{ success: boolean; messages: BookingMessage[]; error?: string }> {
  try {
    if (!text.trim()) return { success: false, messages: [], error: 'Message cannot be empty.' };

    const { data: bRow } = await supabase
      .from('bookings')
      .select('customer_id, agent_id, service_id')
      .eq('id', bookingId)
      .maybeSingle();

    if (bRow?.customer_id && bRow?.agent_id && bRow.customer_id !== bRow.agent_id) {
      const sent = await sendUnifiedChatMessage({
        bookingId,
        serviceId: bRow.service_id || undefined,
        customerId: bRow.customer_id,
        agentId: bRow.agent_id,
        senderId,
        senderName,
        senderRole,
        text
      });

      if (sent.success) {
        const refreshed = await getUnifiedChatMessages({
          threadId: sent.threadId || undefined,
          bookingId,
          customerId: bRow.customer_id,
          agentId: bRow.agent_id
        });
        return { success: true, messages: refreshed.messages };
      }
      return { success: false, messages: [], error: sent.error };
    }

    return await sendLegacyBookingNoteMessage(bookingId, senderId, senderName, senderRole, text);
  } catch (err: any) {
    console.error('sendBookingMessage exception:', err);
    return { success: false, messages: [], error: err?.message || 'Failed to send message' };
  }
}

// ==========================================
// REVIEWS FOR AGENT EXPLORER API
// ==========================================

export async function getReviewsForAgent(agentId: string): Promise<Review[]> {
  try {
    if (!agentId) return [];

    // 1. Get services for agent
    const { data: services, error: servErr } = await supabase
      .from('services')
      .select('id, name')
      .eq('agent_id', agentId);

    if (servErr || !services || services.length === 0) return [];

    const serviceMap = new Map<string, string>();
    services.forEach(s => serviceMap.set(s.id, s.name));
    const serviceIds = services.map(s => s.id);

    // 2. Fetch all reviews for these service IDs
    const { data: reviews, error: revErr } = await supabase
      .from('reviews')
      .select(`
        id,
        customer_id,
        service_id,
        rating,
        comment,
        created_at,
        customer:customer_id (
          full_name,
          avatar_url
        )
      `)
      .in('service_id', serviceIds)
      .order('created_at', { ascending: false });

    if (revErr || !reviews) return [];

    return reviews.map((r: any) => {
      const c = Array.isArray(r.customer) ? r.customer[0] : r.customer;
      return {
        id: r.id,
        userName: c?.full_name || 'Verified Customer',
        userAvatar: c?.avatar_url || '',
        date: new Date(r.created_at).toLocaleDateString('en-NG', { month: 'short', day: 'numeric', year: 'numeric' }),
        rating: Number(r.rating) || 5,
        text: r.comment || '',
        serviceName: serviceMap.get(r.service_id) || 'Beauty Service',
        serviceId: r.service_id,
        customerId: r.customer_id
      };
    });
  } catch (err) {
    console.error('getReviewsForAgent exception:', err);
    return [];
  }
}

/** Fetches the set of service IDs a customer has already reviewed so completed visits show accurate review state. */
export async function getCustomerReviewedServiceIds(customerId: string): Promise<string[]> {
  if (!customerId) return [];
  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('service_id')
      .eq('customer_id', customerId);

    if (error || !data) return [];
    return Array.from(
      new Set(
        data
          .map((row: { service_id?: string | null }) => row.service_id)
          .filter((id): id is string => Boolean(id))
      )
    );
  } catch {
    return [];
  }
}

/** Fetches a customer's payment & refund receipt ledger from `public.payment_transactions`. */
export async function getCustomerPaymentTransactions(
  customerId: string
): Promise<PaymentTransactionRecord[]> {
  if (!customerId) return [];
  try {
    const { data, error } = await supabase
      .from('payment_transactions')
      .select(`
        id,
        booking_id,
        reference,
        amount_kobo,
        currency,
        status,
        channel,
        gateway_response,
        paid_at,
        created_at
      `)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error || !data) return [];

    return data.map((row: any) => ({
      id: String(row.id),
      bookingId: String(row.booking_id),
      reference: String(row.reference),
      amountKobo: Number(row.amount_kobo || 0),
      currency: String(row.currency || 'NGN'),
      status:
        row.status === 'success' ||
          row.status === 'failed' ||
          row.status === 'abandoned' ||
          row.status === 'refund_pending' ||
          row.status === 'refunded'
          ? row.status
          : 'initialized',
      channel: row.channel || undefined,
      gatewayResponse: row.gateway_response || undefined,
      paidAt: row.paid_at || undefined,
      createdAt: row.created_at
    }));
  } catch {
    return [];
  }
}
