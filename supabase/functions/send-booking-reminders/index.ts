import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function parseLagosDateTime(dateStr?: string | null, timeStr?: string | null): Date | null {
  if (!dateStr || !timeStr) return null;
  const dateMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!dateMatch) return null;

  const timeMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  let hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const meridiem = timeMatch[3]?.toUpperCase();

  if (meridiem === "PM" && hour < 12) hour += 12;
  if (meridiem === "AM" && hour === 12) hour = 0;

  // Africa/Lagos is UTC+1 year-round (no DST)
  const utcMs = Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
  const parsed = new Date(utcMs);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i;

/** Extracts the first safe static image URL from services.image_url (string or string[]), skipping video URLs. */
function pickStaticServiceImage(raw: unknown): string | undefined {
  const candidates: string[] = Array.isArray(raw)
    ? raw.filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    : typeof raw === "string" && raw.trim().length > 0
      ? [raw.trim()]
      : [];

  for (const url of candidates) {
    const clean = url.trim();
    if (/^https?:\/\//i.test(clean) && !VIDEO_EXT_RE.test(clean)) {
      return clean;
    }
  }
  return undefined;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const cronSecret = (Deno.env.get("MONITOR_CRON_SECRET") || "").trim();
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ success: false, error: "Missing Supabase service credentials" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const reqSecret = (req.headers.get("x-monitor-secret") || "").trim();
    const authHeader = (req.headers.get("Authorization") || "").trim();
    const isAuthorized =
      (cronSecret && reqSecret === cronSecret) ||
      authHeader === `Bearer ${serviceRoleKey}`;

    if (!isAuthorized) {
      return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: bookings, error } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        date,
        time,
        address,
        status,
        payment_status,
        reminder_24h_sent_at,
        reminder_2h_sent_at,
        services:service_id ( name, image_url, category ),
        customer:customer_id ( full_name, email ),
        agent:agent_id ( full_name, avatar_url )
      `)
      .eq("payment_status", "paid")
      .in("status", ["confirmed", "pending"]);

    if (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const nowMs = Date.now();
    const sendEmailUrl = `${supabaseUrl}/functions/v1/send-email`;
    let sent24h = 0;
    let sent2h = 0;

    for (const b of bookings || []) {
      const scheduled = parseLagosDateTime(b.date, b.time);
      if (!scheduled) continue;

      const diffHours = (scheduled.getTime() - nowMs) / (1000 * 60 * 60);
      const serviceRow = Array.isArray(b.services) ? b.services[0] : b.services;
      const customerRow = Array.isArray(b.customer) ? b.customer[0] : b.customer;
      const agentRow = Array.isArray(b.agent) ? b.agent[0] : b.agent;

      const serviceName = serviceRow?.name || "Beauty Service";
      const serviceCategory = serviceRow?.category || undefined;
      const serviceImage = pickStaticServiceImage(serviceRow?.image_url);
      const customerName = customerRow?.full_name || "Customer";
      const agentName = agentRow?.full_name || "Beauty Agent";
      const agentAvatar =
        typeof agentRow?.avatar_url === "string" && /^https?:\/\//i.test(agentRow.avatar_url.trim())
          ? agentRow.avatar_url.trim()
          : undefined;

      if (!b.reminder_24h_sent_at && diffHours >= 22 && diffHours <= 26) {
        const res = await fetch(sendEmailUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipientUserId: b.customer_id,
            template: "BOOKING_REMINDER",
            data: {
              bookingId: b.id,
              customerName,
              agentName,
              agentAvatar,
              serviceName,
              serviceCategory,
              serviceImage,
              date: b.date,
              time: b.time,
              address: b.address,
              timeframe: "24 hours",
            },
          }),
        });
        if (res.ok) {
          await admin
            .from("bookings")
            .update({ reminder_24h_sent_at: new Date().toISOString() })
            .eq("id", b.id);
          sent24h++;
        }
      }

      if (!b.reminder_2h_sent_at && diffHours >= 1 && diffHours <= 3) {
        const res = await fetch(sendEmailUrl, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${serviceRoleKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            recipientUserId: b.customer_id,
            template: "BOOKING_REMINDER",
            data: {
              bookingId: b.id,
              customerName,
              agentName,
              agentAvatar,
              serviceName,
              serviceCategory,
              serviceImage,
              date: b.date,
              time: b.time,
              address: b.address,
              timeframe: "2 hours",
            },
          }),
        });
        if (res.ok) {
          await admin
            .from("bookings")
            .update({ reminder_2h_sent_at: new Date().toISOString() })
            .eq("id", b.id);
          sent2h++;
        }
      }
    }

    return new Response(JSON.stringify({ success: true, sent24h, sent2h }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    return new Response(JSON.stringify({ success: false, error: err?.message || "Reminder job failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
