import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { consumeRateLimit, hashIdentifier } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_EVENTS = new Set(["view", "like", "save"]);
const DEDUPE_WINDOW_MS = 30 * 60 * 1000; // 30 minutes per anonymized viewer + service + event

interface ActivityPayload {
  serviceId?: string;
  eventType?: "view" | "like" | "save";
  viewerUserId?: string;
  viewerAreaHint?: string;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get("cf-connecting-ip");
  if (cf && cf.trim()) return cf.trim();
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const first = xff.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip");
  if (realIp && realIp.trim()) return realIp.trim();
  return "";
}

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === "::1" || ip === "127.0.0.1" || ip.startsWith("10.") || ip.startsWith("192.168.")) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

/** Strips house numbers & street names from a saved address so ONLY broad neighborhood + city remain. */
function extractBroadAreaFromHint(rawHint?: string | null): { area: string; city: string } | null {
  if (!rawHint || typeof rawHint !== "string") return null;
  const cleaned = rawHint
    .replace(/,\s*Nigeria$/i, "")
    .replace(/^\d+[A-Za-z]?\s+/, "")
    .trim();
  if (!cleaned || cleaned.length < 3) return null;

  const parts = cleaned
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !/^\d/.test(p) && !/^plot\b|^house\b|^flat\b|^block\b|^no\.?\s*\d/i.test(p));

  if (parts.length === 0) return null;
  const tail = parts.slice(-2);
  const city = tail[tail.length - 1] || "";
  const area = tail.join(", ");
  if (area.length < 3 || area.length > 64) return null;
  return { area, city };
}

async function resolveLocationFromRequest(
  req: Request,
  viewerAreaHint?: string
): Promise<{ area: string | null; city: string | null }> {
  // 1. Prefer broad neighborhood from viewer's saved Lagos/Ibadan area (never street/house number)
  const hint = extractBroadAreaFromHint(viewerAreaHint);
  if (hint) {
    return { area: hint.area, city: hint.city };
  }

  // 2. Check zero-latency proxy geo headers (automatically provided by Vercel / Cloudflare via /api/eb)
  const vercelCity = decodeURIComponent(req.headers.get("x-vercel-ip-city") || "").trim();
  const vercelRegion = decodeURIComponent(req.headers.get("x-vercel-ip-country-region") || "").trim();
  const cfCity = (req.headers.get("cf-ipcity") || "").trim();

  const headerCity = vercelCity || cfCity;
  if (headerCity) {
    const regionMap: Record<string, string> = { LA: "Lagos", OY: "Ibadan", OG: "Ogun", FC: "Abuja" };
    const regionLabel = regionMap[vercelRegion.toUpperCase()] || "";
    const area =
      regionLabel && !headerCity.toLowerCase().includes(regionLabel.toLowerCase())
        ? `${headerCity}, ${regionLabel}`
        : headerCity;
    return { area, city: headerCity };
  }

  // 3. Free server-side IP geolocation lookup (transient in memory — raw IP is NEVER stored)
  const ip = extractClientIp(req);
  if (!isPrivateOrLoopbackIp(ip)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1800);
    try {
      const res = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region,country`, {
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        const geo = (await res.json()) as {
          success?: boolean;
          city?: string;
          region?: string;
          country?: string;
        };
        if (geo?.success && geo.city) {
          const city = geo.city.trim();
          const region = (geo.region || "").replace(/\s+State$/i, "").trim();
          const area =
            region && region.toLowerCase() !== city.toLowerCase()
              ? `${city}, ${region}`
              : city;
          return { area, city };
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return { area: null, city: null };
}

/** One-way daily salted hash so we can dedupe views without ever saving a raw IP address. */
async function buildDailyFingerprint(seed: string): Promise<string> {
  const daySalt = new Date().toISOString().slice(0, 10);
  const bytes = new TextEncoder().encode(`eb_eng:${daySalt}:${seed}`);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest))
    .slice(0, 16)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ recorded: false, error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ recorded: false, error: "Service unavailable" }, 503);
  }

  let body: ActivityPayload;
  try {
    body = (await req.json()) as ActivityPayload;
  } catch {
    return jsonResponse({ recorded: false, error: "Invalid JSON" }, 400);
  }

  const serviceId = typeof body.serviceId === "string" ? body.serviceId.trim() : "";
  const eventType = typeof body.eventType === "string" ? body.eventType.trim() : "";

  if (!/^[0-9a-f-]{32,40}$/i.test(serviceId) || !VALID_EVENTS.has(eventType)) {
    return jsonResponse({ recorded: false, error: "Invalid serviceId or eventType" }, 400);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const ipRaw = extractClientIp(req);
  const ipHash = await hashIdentifier(`activity:${ipRaw || "anon"}`);
  const activityLimit = await consumeRateLimit({
    bucket: "activity:ip:5m",
    identifier: ipHash,
    maxHits: 60,
    windowSeconds: 300,
    adminClient: admin,
  });
  if (!activityLimit.allowed) {
    return jsonResponse({ recorded: false, reason: "rate_limited" }, 429);
  }

  // Always resolve the true owning agent_id from the database (never trust client input)
  const { data: svc } = await admin
    .from("services")
    .select("id, agent_id")
    .eq("id", serviceId)
    .maybeSingle();

  if (!svc?.agent_id) {
    return jsonResponse({ recorded: false, reason: "service_not_found" }, 404);
  }

  // Ignore owners viewing/liking their own service
  const viewerUserId = typeof body.viewerUserId === "string" ? body.viewerUserId.trim() : "";
  if (viewerUserId && viewerUserId === svc.agent_id) {
    return jsonResponse({ recorded: false, reason: "self_activity" });
  }

  const ip = extractClientIp(req);
  const fingerprintSeed = viewerUserId || ip || req.headers.get("user-agent") || "anon";
  const viewerFingerprint = await buildDailyFingerprint(fingerprintSeed);

  // Dedupe repeated page refreshes within 30 minutes
  const dedupeCutoff = new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString();
  const { data: recentDup } = await admin
    .from("service_engagement_events")
    .select("id")
    .eq("viewer_fingerprint", viewerFingerprint)
    .eq("service_id", serviceId)
    .eq("event_type", eventType)
    .gte("created_at", dedupeCutoff)
    .limit(1)
    .maybeSingle();

  if (recentDup?.id) {
    return jsonResponse({ recorded: false, reason: "deduped" });
  }

  const loc = await resolveLocationFromRequest(req, body.viewerAreaHint);

  const { error: insertErr } = await admin.from("service_engagement_events").insert({
    service_id: serviceId,
    agent_id: svc.agent_id,
    event_type: eventType,
    viewer_area: loc.area,
    viewer_city: loc.city,
    viewer_fingerprint: viewerFingerprint,
  });

  if (insertErr) {
    console.error("record-service-activity insert error:", insertErr.message);
    return jsonResponse({ recorded: false, error: "Could not log activity" }, 500);
  }

  return jsonResponse({ recorded: true, viewerArea: loc.area });
});
