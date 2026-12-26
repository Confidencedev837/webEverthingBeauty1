import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_DIGESTS_PER_24H = 3;
const MIN_HOURS_BETWEEN_DIGESTS = 3.5;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isVideoUrl(url?: string | null): boolean {
  if (!url) return false;
  return /\.(mp4|webm|mov|m4v|ogv)(\?|$)/i.test(url);
}

function pickVisualThumbnail(svc: { image_url?: string | string[] | null }): string | undefined {
  if (Array.isArray(svc.image_url)) {
    const firstImg = svc.image_url.find((u) => typeof u === "string" && u.startsWith("http") && !isVideoUrl(u));
    if (firstImg) return firstImg;
  }
  if (typeof svc.image_url === "string" && svc.image_url.startsWith("http") && !isVideoUrl(svc.image_url)) {
    return svc.image_url;
  }
  return undefined;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const cronSecret = (Deno.env.get("MONITOR_CRON_SECRET") || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration missing" }, 503);
  }

  // Authorize via x-monitor-secret OR service-role Bearer token
  const reqSecret = (req.headers.get("x-monitor-secret") || "").trim();
  const authHeader = (req.headers.get("Authorization") || "").trim();
  const authorized =
    (cronSecret && reqSecret === cronSecret) ||
    authHeader === `Bearer ${serviceRoleKey}`;

  if (!authorized) {
    return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const cutoff36h = new Date(Date.now() - 36 * 60 * 60 * 1000).toISOString();
  const { data: events, error: eventsErr } = await admin
    .from("service_engagement_events")
    .select("id, service_id, agent_id, event_type, viewer_area, viewer_city, created_at")
    .is("digest_sent_at", null)
    .gte("created_at", cutoff36h)
    .order("created_at", { ascending: false })
    .limit(1000);

  if (eventsErr) {
    console.error("send-agent-engagement-digest query error:", eventsErr.message);
    return jsonResponse({ success: false, error: "Could not read engagement events" }, 500);
  }

  if (!events || events.length === 0) {
    return jsonResponse({ success: true, emailsSent: 0, message: "No new engagement to send" });
  }

  // Group events by agent_id
  const byAgent = new Map<string, typeof events>();
  for (const ev of events) {
    const list = byAgent.get(ev.agent_id) || [];
    list.push(ev);
    byAgent.set(ev.agent_id, list);
  }

  const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const emailEndpoint = `${supabaseUrl}/functions/v1/send-email`;
  const emailHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${serviceRoleKey}`,
    apikey: serviceRoleKey,
  };

  let emailsSent = 0;
  let agentsSkippedRateCap = 0;

  for (const [agentId, agentEvents] of byAgent.entries()) {
    // Enforce 1 to 3 digests max per 24h, spaced at least 3.5 hours apart
    const { data: recentLogs } = await admin
      .from("agent_engagement_digest_log")
      .select("sent_at")
      .eq("agent_id", agentId)
      .gte("sent_at", cutoff24h)
      .order("sent_at", { ascending: false });

    if (recentLogs && recentLogs.length >= MAX_DIGESTS_PER_24H) {
      agentsSkippedRateCap++;
      continue;
    }

    if (recentLogs && recentLogs.length > 0) {
      const hoursSinceLast =
        (Date.now() - new Date(recentLogs[0].sent_at).getTime()) / (60 * 60 * 1000);
      if (hoursSinceLast < MIN_HOURS_BETWEEN_DIGESTS) {
        agentsSkippedRateCap++;
        continue;
      }
    }

    // Aggregate per service for this agent
    const serviceBuckets = new Map<
      string,
      { views: number; likes: number; saves: number; areas: Map<string, number> }
    >();
    const allAreas = new Map<string, number>();

    for (const ev of agentEvents) {
      const bucket = serviceBuckets.get(ev.service_id) || {
        views: 0,
        likes: 0,
        saves: 0,
        areas: new Map<string, number>(),
      };
      if (ev.event_type === "view") bucket.views++;
      else if (ev.event_type === "like") bucket.likes++;
      else if (ev.event_type === "save") bucket.saves++;

      const areaLabel = (ev.viewer_area || ev.viewer_city || "").trim();
      if (areaLabel) {
        bucket.areas.set(areaLabel, (bucket.areas.get(areaLabel) || 0) + 1);
        allAreas.set(areaLabel, (allAreas.get(areaLabel) || 0) + 1);
      }
      serviceBuckets.set(ev.service_id, bucket);
    }

    // Rank services by weighted score (saves=4, likes=3, views=1) so the hottest visual leads the email
    const rankedServiceIds = Array.from(serviceBuckets.entries())
      .sort((a, b) => {
        const scoreA = a[1].saves * 4 + a[1].likes * 3 + a[1].views;
        const scoreB = b[1].saves * 4 + b[1].likes * 3 + b[1].views;
        return scoreB - scoreA;
      })
      .map(([sid]) => sid);

    const topServiceId = rankedServiceIds[0];
    const [{ data: agentProfile }, { data: serviceRows, error: serviceRowsErr }] = await Promise.all([
      admin.from("profiles").select("full_name, email, location").eq("id", agentId).maybeSingle(),
      admin
        .from("services")
        .select("id, name, image_url")
        .in("id", rankedServiceIds.slice(0, 4)),
    ]);

    if (serviceRowsErr) {
      console.error("send-agent-engagement-digest services query error:", serviceRowsErr.message);
      continue;
    }

    const serviceById = new Map((serviceRows || []).map((s) => [s.id, s]));
    const topService = serviceById.get(topServiceId);
    const topStats = serviceBuckets.get(topServiceId);
    if (!topService || !topStats) continue;

    // Sort viewer areas by frequency (e.g. ["Apapa, Lagos", "Ikeja, Lagos"])
    const topAreas = Array.from(allAreas.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name]) => name)
      .slice(0, 4);

    // Fallback to the agent's own city only if every viewer had an unresolvable IP
    const fallbackLocation = (agentProfile?.location || "Lagos").trim();
    const primaryLocation = topAreas[0] || fallbackLocation;

    const totalViews = agentEvents.filter((e) => e.event_type === "view").length;
    const totalLikes = agentEvents.filter((e) => e.event_type === "like").length;
    const totalSaves = agentEvents.filter((e) => e.event_type === "save").length;

    const otherPosts = rankedServiceIds.slice(1, 3).map((sid) => {
      const s = serviceById.get(sid);
      const st = serviceBuckets.get(sid);
      return {
        name: s?.name || "Service",
        views: st?.views || 0,
        likes: st?.likes || 0,
        saves: st?.saves || 0,
      };
    });

    const sendRes = await fetch(emailEndpoint, {
      method: "POST",
      headers: emailHeaders,
      body: JSON.stringify({
        recipientUserId: agentId,
        to: agentProfile?.email || undefined,
        template: "SOCIAL_ENGAGEMENT_DIGEST",
        data: {
          agentName: agentProfile?.full_name || "there",
          serviceName: topService.name,
          serviceImage: pickVisualThumbnail(topService),
          primaryLocation,
          locations: topAreas.length > 0 ? topAreas : [fallbackLocation],
          viewsCount: totalViews,
          likesCount: totalLikes,
          savesCount: totalSaves,
          topServiceViews: topStats.views,
          topServiceLikes: topStats.likes,
          topServiceSaves: topStats.saves,
          otherPosts,
        },
      }),
    });

    if (sendRes.ok) {
      const nowIso = new Date().toISOString();
      const eventIds = agentEvents.map((e) => e.id);
      await Promise.all([
        admin
          .from("service_engagement_events")
          .update({ digest_sent_at: nowIso })
          .in("id", eventIds),
        admin.from("agent_engagement_digest_log").insert({
          agent_id: agentId,
          sent_at: nowIso,
          events_count: eventIds.length,
          top_service_id: topServiceId,
          locations: topAreas.length > 0 ? topAreas : [fallbackLocation],
        }),
      ]);
      emailsSent++;
    }
  }

  return jsonResponse({
    success: true,
    emailsSent,
    agentsSkippedRateCap,
    processedEvents: events.length,
  });
});
