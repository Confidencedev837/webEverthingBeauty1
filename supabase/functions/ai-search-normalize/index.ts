import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const CANONICAL_CATEGORIES = [
  "Makeup",
  "Hair Styling & Braids",
  "Nails & Pedicure",
  "Barbing & Haircuts",
  "Wig Installation & Styling",
] as const;

type CanonicalCategory = (typeof CANONICAL_CATEGORIES)[number];

interface NormalizedResult {
  categories: CanonicalCategory[];
  keywords: string[];
  location: string | null;
  minPrice: number | null;
  maxPrice: number | null;
  maxDurationMins: number | null;
  isLuxury: boolean;
  summary: string | null;
}

// Per-IP sliding window rate limiter (protects free Gemini quota from abuse)
const RATE_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_REQ_PER_WINDOW = 20;
const ipHits = new Map<string, number[]>();

// In-memory normalized query cache (30-minute TTL, capped at 250 entries)
const CACHE_TTL_MS = 30 * 60 * 1000;
const MAX_CACHE_SIZE = 250;
const queryCache = new Map<string, { expiresAt: number; data: NormalizedResult }>();

function getClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) return xff.split(",")[0].trim();
  return "unknown";
}

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const prev = (ipHits.get(ip) || []).filter((ts) => now - ts < RATE_WINDOW_MS);
  if (prev.length >= MAX_REQ_PER_WINDOW) {
    ipHits.set(ip, prev);
    return true;
  }
  prev.push(now);
  ipHits.set(ip, prev);
  if (ipHits.size > 1000) {
    const firstKey = ipHits.keys().next().value;
    if (firstKey) ipHits.delete(firstKey);
  }
  return false;
}

function sanitizeNormalized(raw: unknown): NormalizedResult | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const categories = Array.isArray(obj.categories)
    ? obj.categories
        .filter((c): c is CanonicalCategory =>
          typeof c === "string" && (CANONICAL_CATEGORIES as readonly string[]).includes(c)
        )
        .slice(0, 3)
    : [];

  const keywords = Array.isArray(obj.keywords)
    ? obj.keywords
        .filter((k): k is string => typeof k === "string")
        .map((k) => k.replace(/[^a-zA-Z0-9\s-]/g, " ").replace(/\s+/g, " ").trim().toLowerCase())
        .filter((k) => k.length >= 2 && k.length <= 36)
        .slice(0, 10)
    : [];

  const location =
    typeof obj.location === "string" && obj.location.trim().length >= 2
      ? obj.location.replace(/[^a-zA-Z0-9\s-]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40)
      : null;

  const parseNum = (val: unknown, min: number, max: number): number | null => {
    if (typeof val !== "number" || !Number.isFinite(val)) return null;
    const rounded = Math.round(val);
    if (rounded < min || rounded > max) return null;
    return rounded;
  };

  const minPrice = parseNum(obj.minPrice, 500, 2_000_000);
  const maxPrice = parseNum(obj.maxPrice, 500, 2_000_000);
  const maxDurationMins = parseNum(obj.maxDurationMins, 15, 480);
  const isLuxury = Boolean(obj.isLuxury);

  const summary =
    typeof obj.summary === "string" && obj.summary.trim().length > 0
      ? obj.summary.replace(/[<>]/g, "").trim().slice(0, 90)
      : null;

  if (
    categories.length === 0 &&
    keywords.length === 0 &&
    !location &&
    minPrice === null &&
    maxPrice === null &&
    maxDurationMins === null
  ) {
    return null;
  }

  return {
    categories,
    keywords,
    location,
    minPrice,
    maxPrice,
    maxDurationMins,
    isLuxury,
    summary,
  };
}

const SYSTEM_INSTRUCTION = `You normalize customer beauty search queries for Everything Beauty, a doorstep beauty marketplace in Lagos and Ibadan, Nigeria.
Translate natural English, typos, and Nigerian beauty slang (e.g. barb, plait, shuku, didi, all back, owambe, face beat, gele, lace melt, frontal, revamp, fix nails, biab, pedi) into a strict JSON object with these exact keys:
- "categories": array chosen ONLY from ["Makeup", "Hair Styling & Braids", "Nails & Pedicure", "Barbing & Haircuts", "Wig Installation & Styling"]
- "keywords": array of 2 to 8 short lowercase search keywords/phrases that match real service titles (e.g. "knotless braids", "soft glam", "skin fade", "frontal install", "acrylic nails")
- "location": string neighborhood or city in Lagos or Ibadan if mentioned (e.g. "Lekki", "Victoria Island", "Ikeja", "Bodija", "Akobo", "Lagos", "Ibadan"), or null
- "minPrice": integer in NGN if a minimum budget is mentioned, or null
- "maxPrice": integer in NGN if a maximum budget is mentioned (e.g. "15k" = 15000), or null
- "maxDurationMins": integer in minutes if speed/time limit is mentioned (e.g. "quick" = 60, "under 2hrs" = 120), or null
- "isLuxury": boolean (true only if user asks for luxury/VIP/bridal premium)
- "summary": concise plain-English phrase summarizing what was understood (max 70 chars, sentence case, no emojis), or null

Never invent business names or prices not implied by the user. Respond ONLY with valid JSON.`;

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ ok: false, reason: "method_not_allowed", normalized: null }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as { query?: unknown };
    const rawQuery = typeof body.query === "string" ? body.query.replace(/[\u0000-\u001F\u007F]/g, " ").trim() : "";

    if (rawQuery.length < 4 || rawQuery.length > 220) {
      return new Response(JSON.stringify({ ok: false, reason: "invalid_length", normalized: null }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cacheKey = rawQuery.toLowerCase().replace(/\s+/g, " ");
    const cached = queryCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return new Response(
        JSON.stringify({ ok: true, cached: true, normalized: cached.data }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKey = Deno.env.get("GEMINI_API_KEY");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, reason: "not_configured", normalized: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const clientIp = getClientIp(req);
    if (isRateLimited(clientIp)) {
      return new Response(
        JSON.stringify({ ok: false, reason: "rate_limited", normalized: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const geminiUrl =
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;

    const geminiRes = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_INSTRUCTION }] },
        contents: [{ role: "user", parts: [{ text: `User search query: ${rawQuery}` }] }],
        generationConfig: {
          temperature: 0.1,
          maxOutputTokens: 256,
          responseMimeType: "application/json",
        },
      }),
    });

    if (!geminiRes.ok) {
      return new Response(
        JSON.stringify({ ok: false, reason: "provider_unavailable", normalized: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const payload = (await geminiRes.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text || "";
    const parsedJson = JSON.parse(rawText);
    const normalized = sanitizeNormalized(parsedJson);

    if (!normalized) {
      return new Response(
        JSON.stringify({ ok: false, reason: "empty_parse", normalized: null }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (queryCache.size >= MAX_CACHE_SIZE) {
      const oldestKey = queryCache.keys().next().value;
      if (oldestKey) queryCache.delete(oldestKey);
    }
    queryCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: normalized });

    return new Response(
      JSON.stringify({ ok: true, cached: false, normalized }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch {
    return new Response(
      JSON.stringify({ ok: false, reason: "fallback", normalized: null }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
