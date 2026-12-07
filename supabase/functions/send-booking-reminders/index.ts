import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ success: false, error: "Missing Supabase service credentials" }), {
        status: 500,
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
        reminder_24h_sent_at,
        reminder_2h_sent_at,
        services:service_id ( name ),
        customer:customer_id ( full_name, email ),
        agent:agent_id ( full_name )
      `)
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
      const serviceName = (Array.isArray(b.services) ? b.services[0]?.name : b.services?.name) || "Beauty Service";
      const customerName = (Array.isArray(b.customer) ? b.customer[0]?.full_name : b.customer?.full_name) || "Client";
      const agentName = (Array.isArray(b.agent) ? b.agent[0]?.full_name : b.agent?.full_name) || "Specialist";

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
              customerName,
              agentName,
              serviceName,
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
              customerName,
              agentName,
              serviceName,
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
