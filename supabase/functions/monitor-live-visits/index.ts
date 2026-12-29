import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  ADMIN_NOTIFICATION_EMAILS,
  buildInternalFunctionHeaders,
} from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-secret",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
};

const ADMIN_EMAILS = [...ADMIN_NOTIFICATION_EMAILS];

/** Parses booking date (YYYY-MM-DD) + 12h/24h time string in Africa/Lagos (UTC+1) into epoch ms. */
function parseLagosAppointmentMs(dateStr?: string | null, timeStr?: string | null): number | null {
  if (!dateStr || !timeStr) return null;
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const ampm = (timeMatch[3] || "").toUpperCase();

  if (ampm === "PM" && hour < 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;

  // Lagos WAT is fixed UTC+1 year-round (no DST)
  return Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
}

async function dispatchEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  _supabaseAnonKey: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
      method: "POST",
      headers: buildInternalFunctionHeaders(serviceRoleKey),
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || json?.success === false) {
      const errMsg =
        typeof json?.error === "string"
          ? json.error
          : JSON.stringify(json?.error || json || `HTTP ${res.status}`).slice(0, 220);
      console.error("monitor-live-visits send-email failure:", res.status, errMsg);
      return { ok: false, error: errMsg };
    }
    return { ok: true };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    console.error("monitor-live-visits send-email exception:", msg);
    return { ok: false, error: msg };
  }
}

async function buildAndSendDailyDigest(
  admin: SupabaseClient,
  supabaseUrl: string,
  serviceRoleKey: string,
  supabaseAnonKey: string,
  forceSend: boolean
): Promise<{ sent: boolean; reason?: string; error?: string; recipients?: string[] }> {
  const { data: schedRow } = await admin
    .from("platform_settings")
    .select("value_json")
    .eq("key", "admin_digest_schedule")
    .maybeSingle();

  const sched = (schedRow?.value_json || {}) as Record<string, unknown>;
  const lastSentIso = typeof sched.last_sent_at === "string" ? sched.last_sent_at : null;
  const lastSlot = typeof sched.last_slot === "string" ? sched.last_slot : "";
  const lastUrgentPingIso = typeof sched.last_urgent_ping_at === "string" ? sched.last_urgent_ping_at : null;

  const now = new Date();
  // Lagos WAT is UTC+1 year-round
  const lagosDate = new Date(now.getTime() + 60 * 60 * 1000);
  const lagosDayKey = lagosDate.toISOString().slice(0, 10);
  const lagosHour = lagosDate.getUTCHours();

  // Twice daily automatic summary windows: Morning (>= 9 AM WAT) & Evening (>= 7 PM WAT)
  let currentSlot = "";
  let periodLabel = "Live Operations & Activity Summary";
  if (lagosHour >= 19) {
    currentSlot = `${lagosDayKey}-evening`;
    periodLabel = "Evening Operations & Activity Summary";
  } else if (lagosHour >= 9) {
    currentSlot = `${lagosDayKey}-morning`;
    periodLabel = "Morning Operations & Activity Summary";
  }

  const since24hIso = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString();

  const [
    bookingsRes,
    alertsRes,
    incidentsRes,
    profilesRes,
    recentAlertsRes,
    servicesRes,
    likesRes,
    favoritesRes,
    events24hRes,
    supportRes,
    reviewsRes,
    siteVisits24hRes,
  ] = await Promise.all([
    admin
      .from("bookings")
      .select("id, status, payment_status, payout_status, total_amount, amount_paid_kobo, platform_fee_ngn, arrived_at, unsafe_flagged_at, created_at")
      .is("archived_at", null)
      .limit(500),
    admin
      .from("admin_alerts")
      .select("id, title, severity, category, is_read, created_at")
      .eq("is_read", false)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("safety_incidents")
      .select("id, incident_type, status, notes, created_at")
      .eq("status", "open")
      .limit(30),
    admin
      .from("profiles")
      .select("id, user_type, verification_status, is_banned, created_at")
      .is("archived_at", null)
      .limit(500),
    admin
      .from("admin_alerts")
      .select("title, severity, created_at")
      .order("created_at", { ascending: false })
      .limit(8),
    admin
      .from("services")
      .select("id, name, views_count, created_at")
      .is("archived_at", null)
      .order("views_count", { ascending: false })
      .limit(200),
    admin.from("service_likes").select("service_id").limit(5000),
    admin.from("favorites").select("service_id").limit(5000),
    admin
      .from("service_engagement_events")
      .select("service_id, event_type, viewer_area, viewer_city, created_at")
      .gte("created_at", since24hIso)
      .limit(500),
    admin
      .from("support_threads")
      .select("id, user_name, status, unread_for_admin")
      .limit(100),
    admin.from("reviews").select("id, service_id").limit(500),
    admin
      .from("site_visits")
      .select("id, visitor_hash, city, region, country_name, traffic_source, user_role")
      .eq("is_bot", false)
      .gte("created_at", since24hIso)
      .limit(2000),
  ]);

  const bookings = bookingsRes.data || [];
  const unreadAlerts = alertsRes.data || [];
  const openIncidents = incidentsRes.data || [];
  const profiles = profilesRes.data || [];
  const servicesList = servicesRes.data || [];
  const events24h = events24hRes.data || [];
  const supportThreads = supportRes.data || [];
  const siteVisits24h = (siteVisits24hRes.data || []).filter(
    (v) => String(v.user_role || "").toLowerCase() !== "admin"
  );

  const urgentUnreadAlerts = unreadAlerts.filter(
    (a) => a.severity === "urgent" || a.category === "safety_sos" || a.category === "overdue_visit"
  );

  // Check if an automated run should fire right now (scheduled morning/evening slot OR urgent attention spike)
  let triggerKind: "manual" | "scheduled" | "urgent" | null = forceSend ? "manual" : null;
  if (!triggerKind) {
    if (sched.enabled === false) {
      return { sent: false, reason: "Digest disabled" };
    }
    const hoursSinceLastScheduled = lastSentIso
      ? (now.getTime() - new Date(lastSentIso).getTime()) / (60 * 60 * 1000)
      : 999;

    if (currentSlot && currentSlot !== lastSlot && hoursSinceLastScheduled >= 6) {
      triggerKind = "scheduled";
    } else if (openIncidents.length > 0 || urgentUnreadAlerts.length > 0) {
      const hoursSinceLastUrgent = lastUrgentPingIso
        ? (now.getTime() - new Date(lastUrgentPingIso).getTime()) / (60 * 60 * 1000)
        : 999;
      if (hoursSinceLastUrgent >= 2) {
        triggerKind = "urgent";
        periodLabel = "Urgent Attention & Operations Summary";
      }
    }
  }

  if (!triggerKind) {
    return { sent: false, reason: "Outside scheduled 9 AM / 7 PM WAT digest windows with no new urgent alerts" };
  }

  let bookings24h = 0;
  let grossPaidNgn = 0;
  let activeEscrowNgn = 0;
  let commissionEarnedNgn = 0;
  let payoutsReleasedNgn = 0;
  let refundsTotalNgn = 0;
  let pendingRefundsNgn = 0;
  let activeInProgress = 0;
  let pendingPaidCount = 0;

  for (const b of bookings) {
    if (b.created_at && b.created_at >= since24hIso) bookings24h += 1;
    const payStatus = String(b.payment_status || "").toLowerCase();
    const status = String(b.status || "").toLowerCase();
    const payoutStatus = String(b.payout_status || "").toLowerCase();
    const paidFromKobo =
      typeof b.amount_paid_kobo === "number" && b.amount_paid_kobo > 0
        ? Math.round(b.amount_paid_kobo / 100)
        : 0;
    const effectiveNgn = paidFromKobo > 0 ? paidFromKobo : Math.round(Number(b.total_amount || 0));
    const feeNgn = Math.round(Number(b.platform_fee_ngn || 0));

    if (status === "confirmed" && payStatus === "paid" && b.arrived_at) {
      activeInProgress += 1;
    }
    if (status === "pending" && payStatus === "paid") {
      pendingPaidCount += 1;
    }

    if (payStatus === "paid" && effectiveNgn > 0) {
      grossPaidNgn += effectiveNgn;
      commissionEarnedNgn += feeNgn;
      if (payoutStatus === "paid" || payoutStatus === "released") {
        payoutsReleasedNgn += effectiveNgn;
      } else if (status === "cancelled") {
        pendingRefundsNgn += effectiveNgn;
      } else {
        activeEscrowNgn += effectiveNgn;
      }
    } else if (payStatus === "refund_pending" && effectiveNgn > 0) {
      pendingRefundsNgn += effectiveNgn;
    } else if (payStatus === "refunded" && effectiveNgn > 0) {
      refundsTotalNgn += effectiveNgn;
    }
  }

  let totalCustomers = 0;
  let verifiedAgents = 0;
  let pendingVerificationsCount = 0;
  let newSignups24h = 0;
  for (const p of profiles) {
    if (p.created_at && p.created_at >= since24hIso) newSignups24h += 1;
    const role = String(p.user_type || "").toLowerCase();
    if (role === "agent") {
      const ver = String(p.verification_status || "").toLowerCase();
      if (ver === "verified") verifiedAgents += 1;
      else if (ver === "pending" && !p.is_banned) pendingVerificationsCount += 1;
    } else if (role !== "admin") {
      totalCustomers += 1;
    }
  }

  const activeServiceIds = new Set(servicesList.map((s) => String(s.id)));
  const activeEvents24h = events24h.filter((e) => !e.service_id || activeServiceIds.has(String(e.service_id)));
  const serviceViewsTotal = servicesList.reduce((sum, s) => sum + Math.max(0, Number(s.views_count || 0)), 0);
  const serviceViews24h = activeEvents24h.filter((e) => e.event_type === "view").length;
  const totalViews = Math.max(serviceViewsTotal, siteVisits24h.length);
  const views24h = siteVisits24h.length > 0 ? siteVisits24h.length : serviceViews24h;
  const totalLikes = (likesRes.data || []).filter((r) => r.service_id && activeServiceIds.has(String(r.service_id))).length;
  const totalSaves = (favoritesRes.data || []).filter((r) => r.service_id && activeServiceIds.has(String(r.service_id))).length;
  const totalReviews = (reviewsRes.data || []).filter((r) => !r.service_id || activeServiceIds.has(String(r.service_id))).length;
  const openSupportCount = supportThreads.filter(
    (s) => s.status !== "resolved" || Number(s.unread_for_admin || 0) > 0
  ).length;

  const areaCounts = new Map<string, number>();
  for (const v of siteVisits24h) {
    const loc = [v.city, v.region].filter(Boolean).join(", ") || String(v.country_name || "").trim();
    if (loc) areaCounts.set(loc, (areaCounts.get(loc) || 0) + 1);
  }
  for (const ev of activeEvents24h) {
    const area = String(ev.viewer_area || ev.viewer_city || "").trim();
    if (area) areaCounts.set(area, (areaCounts.get(area) || 0) + 1);
  }
  const activeAreas = Array.from(areaCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([area, cnt]) => `${area} (${cnt})`);

  const topServiceLines = servicesList
    .filter((s) => Number(s.views_count || 0) > 0)
    .slice(0, 5)
    .map((s) => `${s.name} — ${Number(s.views_count || 0)} views`);

  const urgentActionLines: string[] = [];
  if (openIncidents.length > 0) {
    urgentActionLines.push(`${openIncidents.length} open safety ${openIncidents.length === 1 ? "incident" : "incidents"} requiring immediate follow-up.`);
  }
  for (const ua of urgentUnreadAlerts.slice(0, 3)) {
    urgentActionLines.push(String(ua.title || "Urgent platform alert"));
  }
  if (pendingRefundsNgn > 0) {
    urgentActionLines.push(`₦${pendingRefundsNgn.toLocaleString("en-NG")} in pending customer refunds awaiting processing.`);
  }
  if (pendingPaidCount > 0) {
    urgentActionLines.push(`${pendingPaidCount} paid ${pendingPaidCount === 1 ? "booking is" : "bookings are"} still waiting for Beauty Agent confirmation.`);
  }
  if (pendingVerificationsCount > 0) {
    urgentActionLines.push(`${pendingVerificationsCount} Beauty Agent ${pendingVerificationsCount === 1 ? "profile awaits" : "profiles await"} verification review.`);
  }
  if (openSupportCount > 0) {
    urgentActionLines.push(`${openSupportCount} open Support Desk ${openSupportCount === 1 ? "conversation needs" : "conversations need"} a reply.`);
  }

  const recentAlertLines = (recentAlertsRes.data || []).map((a) => String(a.title || ""));

  const dispatchRes = await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
    to: ADMIN_EMAILS,
    template: "ADMIN_DAILY_DIGEST",
    data: {
      periodLabel,
      dateLabel: now.toLocaleDateString("en-NG", {
        weekday: "long",
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Africa/Lagos",
      }),
      bookings24h,
      totalBookings: bookings.length,
      grossPaidNgn,
      activeEscrowNgn,
      commissionEarnedNgn,
      payoutsReleasedNgn,
      refundsTotalNgn,
      pendingRefundsNgn,
      activeInProgress,
      totalViews,
      views24h,
      totalLikes,
      totalSaves,
      totalServices: servicesList.length,
      totalReviews,
      newSignups24h,
      totalCustomers,
      verifiedAgents,
      activeAreas,
      topServiceLines,
      openSupportCount,
      unreadAlertsCount: unreadAlerts.length,
      urgentAlertsCount: urgentUnreadAlerts.length,
      openIncidentsCount: openIncidents.length,
      pendingVerificationsCount,
      urgentActionLines,
      recentAlertLines,
    },
  });

  if (dispatchRes.ok) {
    await admin.from("platform_settings").upsert(
      {
        key: "admin_digest_schedule",
        value_json: {
          ...sched,
          enabled: true,
          recipients: ADMIN_EMAILS,
          last_sent_at: triggerKind === "urgent" ? lastSentIso || now.toISOString() : now.toISOString(),
          last_slot: triggerKind === "scheduled" ? currentSlot : lastSlot,
          last_urgent_ping_at:
            triggerKind === "urgent" ? now.toISOString() : lastUrgentPingIso,
        },
        updated_at: now.toISOString(),
      },
      { onConflict: "key" }
    );
  }

  return {
    sent: dispatchRes.ok,
    error: dispatchRes.error,
    recipients: ADMIN_EMAILS,
  };
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Server configuration incomplete." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const body = (await req.json().catch(() => ({}))) as { mode?: string };

    // Manual admin trigger from AdminDashboard ("Send Summary Email Now")
    if (body.mode === "send_digest_now") {
      const authHeader = req.headers.get("Authorization") || "";
      if (!authHeader.startsWith("Bearer ")) {
        return new Response(JSON.stringify({ success: false, error: "Authentication required." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: authData } = await userClient.auth.getUser();
      const caller = authData?.user;
      if (!caller) {
        return new Response(JSON.stringify({ success: false, error: "Invalid session." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const { data: roleRow } = await admin
        .from("profiles")
        .select("user_type")
        .eq("id", caller.id)
        .maybeSingle();

      if (String(roleRow?.user_type || "").toLowerCase() !== "admin") {
        return new Response(JSON.stringify({ success: false, error: "Admin access required." }), {
          status: 403,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const digestRes = await buildAndSendDailyDigest(
        admin,
        supabaseUrl,
        serviceRoleKey,
        supabaseAnonKey,
        true
      );
      return new Response(JSON.stringify({ success: digestRes.sent, ...digestRes }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Automated Heartbeat Sweep (runs every 5 mins via pg_cron or scheduled trigger)
    const expectedMonitorSecret = Deno.env.get("MONITOR_CRON_SECRET");
    if (expectedMonitorSecret) {
      const providedSecret = req.headers.get("x-monitor-secret") || "";
      const authHeader = req.headers.get("Authorization") || "";
      const isServiceRole = authHeader === `Bearer ${serviceRoleKey}`;
      if (providedSecret !== expectedMonitorSecret && !isServiceRole) {
        return new Response(JSON.stringify({ success: false, error: "Unauthorized monitor call." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const { data: activeBookings } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        date,
        time,
        address,
        address_type,
        booking_lat,
        booking_lng,
        total_amount,
        amount_paid_kobo,
        payment_reference,
        arrived_at,
        service_started_at,
        expected_end_at,
        pin_requested_at,
        start_ping_sent_at,
        late_check_sent_at,
        overdue_check_sent_at,
        pin_nudge_sent_at,
        safety_escalated_at,
        service:service_id ( name, duration_mins ),
        customer:customer_id ( full_name, phone, email ),
        agent:agent_id ( full_name, phone, email, emergency_contact_name, emergency_contact_phone )
      `)
      .eq("status", "confirmed")
      .eq("payment_status", "paid")
      .is("archived_at", null)
      .limit(120);

    const stats = {
      checked: (activeBookings || []).length,
      startPings: 0,
      lateChecks: 0,
      overdueChecks: 0,
      pinNudges: 0,
      escalations: 0,
    };

    for (const b of activeBookings || []) {
      const startMs = parseLagosAppointmentMs(b.date, b.time);
      if (!startMs) continue;

      const serviceObj = Array.isArray(b.service) ? b.service[0] : b.service;
      const customerObj = Array.isArray(b.customer) ? b.customer[0] : b.customer;
      const agentObj = Array.isArray(b.agent) ? b.agent[0] : b.agent;

      const serviceName = String(serviceObj?.name || "your appointment");
      const durationMins = Number(serviceObj?.duration_mins || 60);
      const customerName = String(customerObj?.full_name || "your customer");
      const agentName = String(agentObj?.full_name || "your beauty agent");
      const shortCode = `EB-${b.id.slice(0, 8).toUpperCase()}`;

      // STAGE 1: Start-time check-in ping to Specialist (T - 5m through T + 30m)
      if (
        !b.arrived_at &&
        !b.start_ping_sent_at &&
        nowMs >= startMs - 5 * 60 * 1000 &&
        nowMs <= startMs + 30 * 60 * 1000
      ) {
        await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
          recipientUserId: b.agent_id,
          template: "VISIT_START_CHECKIN",
          data: {
            bookingId: b.id,
            agentName,
            customerName,
            serviceName,
            date: b.date,
            time: b.time,
            address: b.address,
          },
        });
        await admin.from("bookings").update({ start_ping_sent_at: nowIso }).eq("id", b.id);
        await admin.from("booking_lifecycle_events").insert({
          booking_id: b.id,
          event_type: "start_ping_sent",
          actor_role: "SYSTEM",
          details: { sent_at: nowIso },
        });
        stats.startPings += 1;
        continue;
      }

      // STAGE 2: Late / No check-in 35 minutes after scheduled start
      if (
        !b.arrived_at &&
        !b.late_check_sent_at &&
        nowMs >= startMs + 35 * 60 * 1000 &&
        nowMs <= startMs + 6 * 60 * 60 * 1000
      ) {
        await Promise.allSettled([
          dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
            recipientUserId: b.agent_id,
            template: "VISIT_LATE_CHECKIN",
            data: {
              bookingId: b.id,
              recipientRole: "AGENT",
              recipientName: agentName,
              otherName: customerName,
              serviceName,
              time: b.time,
            },
          }),
          dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
            recipientUserId: b.customer_id,
            template: "VISIT_LATE_CHECKIN",
            data: {
              bookingId: b.id,
              recipientRole: "CUSTOMER",
              recipientName: customerName,
              otherName: agentName,
              serviceName,
              time: b.time,
            },
          }),
        ]);

        const title = `Late check-in (${shortCode}) — ${agentName}`;
        const message = `${agentName} has not confirmed arrival 35 minutes after the scheduled ${b.time} start for ${serviceName} with ${customerName}. Check-in emails were sent to both parties.`;
        await admin.from("admin_alerts").insert({
          category: "late_checkin",
          severity: "warning",
          title,
          message,
          booking_id: b.id,
          agent_id: b.agent_id,
          customer_id: b.customer_id,
          metadata: { shortCode, serviceName, agentName, customerName },
        });
        await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
          to: ADMIN_EMAILS,
          template: "ADMIN_ALERT",
          data: {
            bookingId: b.id,
            shortCode,
            category: "late_checkin",
            categoryLabel: "Late arrival check-in",
            severity: "warning",
            title,
            message,
            serviceName,
            customerName,
            agentName,
          },
        });

        await admin.from("bookings").update({ late_check_sent_at: nowIso }).eq("id", b.id);
        await admin.from("booking_lifecycle_events").insert({
          booking_id: b.id,
          event_type: "late_checkin_flagged",
          actor_role: "SYSTEM",
          details: { minutes_past_start: Math.round((nowMs - startMs) / 60000) },
        });
        stats.lateChecks += 1;
        continue;
      }

      // STAGE 3B: Completion PIN requested > 30 mins ago, client hasn't completed confirmation yet
      if (
        b.pin_requested_at &&
        !b.pin_nudge_sent_at &&
        nowMs >= new Date(b.pin_requested_at).getTime() + 30 * 60 * 1000
      ) {
        await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
          recipientUserId: b.customer_id,
          template: "VISIT_PIN_NUDGE",
          data: {
            bookingId: b.id,
            customerName,
            agentName,
            serviceName,
          },
        });
        await admin.from("admin_alerts").insert({
          category: "overdue_visit",
          severity: "info",
          title: `Completion code waiting (${shortCode})`,
          message: `${agentName} requested the 4-digit completion code for ${serviceName} over 30 minutes ago, and ${customerName} has not confirmed yet. A polite nudge was sent.`,
          booking_id: b.id,
          agent_id: b.agent_id,
          customer_id: b.customer_id,
          metadata: { shortCode },
        });
        await admin.from("bookings").update({ pin_nudge_sent_at: nowIso }).eq("id", b.id);
        stats.pinNudges += 1;
      }

      // STAGE 3A: Overdue finish check (expected_end_at + 30 mins, no PIN requested)
      const expectedEndMs = b.expected_end_at
        ? new Date(b.expected_end_at).getTime()
        : b.arrived_at
          ? new Date(b.arrived_at).getTime() + durationMins * 60 * 1000
          : null;

      if (
        expectedEndMs &&
        !b.pin_requested_at &&
        !b.overdue_check_sent_at &&
        nowMs >= expectedEndMs + 30 * 60 * 1000
      ) {
        await Promise.allSettled([
          dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
            recipientUserId: b.agent_id,
            template: "VISIT_OVERDUE_CHECK",
            data: {
              bookingId: b.id,
              recipientRole: "AGENT",
              recipientName: agentName,
              otherName: customerName,
              serviceName,
            },
          }),
          dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
            recipientUserId: b.customer_id,
            template: "VISIT_OVERDUE_CHECK",
            data: {
              bookingId: b.id,
              recipientRole: "CUSTOMER",
              recipientName: customerName,
              otherName: agentName,
              serviceName,
            },
          }),
        ]);

        const title = `Overdue session check (${shortCode}) — ${serviceName}`;
        const message = `${serviceName} with ${agentName} and ${customerName} passed 30 minutes beyond its expected finish time without a completion code request. Friendly check-in emails were sent to both.`;
        await admin.from("admin_alerts").insert({
          category: "overdue_visit",
          severity: "warning",
          title,
          message,
          booking_id: b.id,
          agent_id: b.agent_id,
          customer_id: b.customer_id,
          metadata: { shortCode },
        });
        await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
          to: ADMIN_EMAILS,
          template: "ADMIN_ALERT",
          data: {
            bookingId: b.id,
            shortCode,
            category: "overdue_visit",
            categoryLabel: "Overdue session check",
            severity: "warning",
            title,
            message,
            serviceName,
            customerName,
            agentName,
          },
        });
        await admin.from("bookings").update({ overdue_check_sent_at: nowIso }).eq("id", b.id);
        await admin.from("booking_lifecycle_events").insert({
          booking_id: b.id,
          event_type: "overdue_check_sent",
          actor_role: "SYSTEM",
          details: { sent_at: nowIso },
        });
        stats.overdueChecks += 1;
        continue;
      }

      // STAGE 4: Unanswered safety escalation (+20 mins after overdue check with no completion)
      if (
        b.overdue_check_sent_at &&
        !b.safety_escalated_at &&
        !b.pin_requested_at &&
        nowMs >= new Date(b.overdue_check_sent_at).getTime() + 20 * 60 * 1000
      ) {
        const mapsUrl =
          typeof b.booking_lat === "number" && typeof b.booking_lng === "number"
            ? `https://www.google.com/maps?q=${b.booking_lat},${b.booking_lng}`
            : "";

        const title = `URGENT Unanswered Visit (${shortCode}) — Call ${agentName} & ${customerName}`;
        const message = `Over 50 minutes past expected finish for ${serviceName} at ${b.address} with no completion or response. Please call ${agentName} (${agentObj?.phone || "—"}) and ${customerName} (${customerObj?.phone || "—"}) immediately to confirm everyone is safe.`;

        await admin.from("safety_incidents").insert({
          booking_id: b.id,
          reporter_role: "SYSTEM",
          incident_type: "overdue_escalation",
          lat: typeof b.booking_lat === "number" ? b.booking_lat : null,
          lng: typeof b.booking_lng === "number" ? b.booking_lng : null,
          notes: message,
          dossier: {
            shortCode,
            agentName,
            agentPhone: agentObj?.phone || "—",
            agentEmergency: `${agentObj?.emergency_contact_name || "None"} (${agentObj?.emergency_contact_phone || "—"})`,
            customerName,
            customerPhone: customerObj?.phone || "—",
            address: b.address,
            mapsUrl,
          },
        });

        await admin.from("admin_alerts").insert({
          category: "safety_sos",
          severity: "urgent",
          title,
          message,
          booking_id: b.id,
          agent_id: b.agent_id,
          customer_id: b.customer_id,
          metadata: { shortCode, mapsUrl },
        });

        await dispatchEmail(supabaseUrl, serviceRoleKey, supabaseAnonKey, {
          to: ADMIN_EMAILS,
          template: "SAFETY_SOS",
          data: {
            bookingId: b.id,
            shortCode,
            severity: "urgent",
            title,
            message,
            reporterName: "Live Visit Safety Monitor",
            reporterRole: "Automated Safety Check",
            reporterPhone: agentObj?.phone || "—",
            reporterEmergency: `${agentObj?.emergency_contact_name || "None"} (${agentObj?.emergency_contact_phone || "—"})`,
            otherName: customerName,
            otherPhone: customerObj?.phone || "—",
            serviceName,
            address: b.address,
            venueLabel: b.address_type || "private_home",
            mapsUrl,
            paymentReference: b.payment_reference || "—",
          },
        });

        await admin.from("bookings").update({ safety_escalated_at: nowIso }).eq("id", b.id);
        stats.escalations += 1;
      }
    }

    // Periodic daily summary email to ebeautyuniversal@gmail.com (once every 24h after 7 PM Lagos)
    const digest = await buildAndSendDailyDigest(
      admin,
      supabaseUrl,
      serviceRoleKey,
      supabaseAnonKey,
      false
    );

    return new Response(
      JSON.stringify({ success: true, stats, digest }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("monitor-live-visits exception:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Monitor run failed." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
