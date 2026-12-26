import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { enforceRateLimit } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const RESEND_COOLDOWN_MS = 60 * 1000;
const CODE_TTL_MS = 2 * 60 * 60 * 1000;

function generateFourDigitCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const num = 1000 + (bytes[0] % 9000);
  return String(num);
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ success: false, error: "Method not allowed" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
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

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Please sign in again to continue." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const userClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: authData, error: authErr } = await userClient.auth.getUser();
    const caller = authData?.user;
    if (authErr || !caller) {
      return new Response(
        JSON.stringify({ success: false, error: "Your session expired. Please sign in again." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = (await req.json().catch(() => ({}))) as { bookingId?: string };
    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Please select a valid booking." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const limitedPin = await enforceRateLimit({
      bucket: "completion_code:agent:10m",
      identifier: caller.id,
      maxHits: 10,
      windowSeconds: 600,
      message: "Too many completion code requests in a short time. Please wait a couple of minutes.",
      corsHeaders,
      adminClient: admin,
    });
    if (limitedPin) return limitedPin;

    const { data: booking, error: bookingErr } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        date,
        time,
        status,
        payment_status,
        total_amount,
        amount_paid_kobo,
        service:service_id ( name, image_url ),
        customer:customer_id ( full_name, email ),
        agent:agent_id ( full_name )
      `)
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error: "We could not find that booking." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (booking.agent_id !== caller.id) {
      return new Response(
        JSON.stringify({ success: false, error: "Only the assigned beauty agent can request a completion code." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const statusLower = String(booking.status || "").toLowerCase();
    if (statusLower === "completed") {
      return new Response(
        JSON.stringify({
          success: false,
          alreadyCompleted: true,
          error: "This appointment is already marked as completed.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (statusLower !== "confirmed") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Accept this booking before requesting a completion code.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (String(booking.payment_status || "").toLowerCase() !== "paid") {
      return new Response(
        JSON.stringify({
          success: false,
          error: "This booking has not been paid yet.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Enforce 60s resend cooldown so clients are never spammed
    const { data: existingPin } = await admin
      .from("booking_completion_codes")
      .select("requested_at, expires_at, used_at")
      .eq("booking_id", booking.id)
      .maybeSingle();

    const nowMs = Date.now();
    if (existingPin?.requested_at && !existingPin.used_at) {
      const elapsedMs = nowMs - new Date(existingPin.requested_at).getTime();
      if (elapsedMs >= 0 && elapsedMs < RESEND_COOLDOWN_MS) {
        const waitSec = Math.ceil((RESEND_COOLDOWN_MS - elapsedMs) / 1000);
        return new Response(
          JSON.stringify({
            success: true,
            alreadySentRecently: true,
            cooldownSeconds: waitSec,
            expiresAt: existingPin.expires_at,
            message: `Your customer already has an active code. You can send a new one in ${waitSec}s.`,
          }),
          { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    const code = generateFourDigitCode();
    const nowIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(nowMs + CODE_TTL_MS).toISOString();

    const { error: upsertErr } = await admin
      .from("booking_completion_codes")
      .upsert(
        {
          booking_id: booking.id,
          customer_id: booking.customer_id,
          agent_id: booking.agent_id,
          code,
          attempts: 0,
          max_attempts: 5,
          requested_at: nowIso,
          expires_at: expiresAtIso,
          used_at: null,
          updated_at: nowIso,
        },
        { onConflict: "booking_id" }
      );

    if (upsertErr) {
      console.error("Failed to save completion code:", upsertErr);
      return new Response(
        JSON.stringify({ success: false, error: "Could not create a completion code right now. Please try again." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Record exact timestamp on booking + append immutable lifecycle audit event
    await admin
      .from("bookings")
      .update({ pin_requested_at: nowIso })
      .eq("id", booking.id);

    await admin.from("booking_lifecycle_events").insert({
      booking_id: booking.id,
      event_type: "completion_code_requested",
      actor_id: caller.id,
      actor_role: "AGENT",
      details: { requested_at: nowIso, expires_at: expiresAtIso },
    });

    const serviceObj = Array.isArray(booking.service) ? booking.service[0] : booking.service;
    const customerObj = Array.isArray(booking.customer) ? booking.customer[0] : booking.customer;
    const agentObj = Array.isArray(booking.agent) ? booking.agent[0] : booking.agent;

    const serviceName = String(serviceObj?.name || "your beauty service");
    const serviceImage = typeof serviceObj?.image_url === "string" ? serviceObj.image_url : undefined;
    const customerName = String(customerObj?.full_name || "there");
    const agentName = String(agentObj?.full_name || "your beauty agent");
    const amountNgn = Math.round(
      (typeof booking.amount_paid_kobo === "number" && booking.amount_paid_kobo > 0
        ? booking.amount_paid_kobo
        : Number(booking.total_amount || 0) * 100) / 100
    );

    // Resolve customer email cleanly (profiles -> auth.users fallback)
    let customerEmail: string | null =
      typeof customerObj?.email === "string" && customerObj.email.includes("@")
        ? customerObj.email.trim()
        : null;

    if (!customerEmail && booking.customer_id) {
      const { data: authUser } = await admin.auth.admin.getUserById(booking.customer_id);
      if (authUser?.user?.email) {
        customerEmail = authUser.user.email.trim();
      }
    }

    // Dispatch email with the 4-digit PIN directly to the customer (never returned to the specialist)
    let emailSent = false;
    if (customerEmail || booking.customer_id) {
      try {
        const emailRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${serviceRoleKey}`,
            apikey: supabaseAnonKey,
          },
          body: JSON.stringify({
            ...(customerEmail ? { to: customerEmail } : {}),
            recipientUserId: booking.customer_id,
            template: "BOOKING_COMPLETION_CODE",
            data: {
              bookingId: booking.id,
              code,
              customerName,
              agentName,
              serviceName,
              serviceImage,
              totalAmount: amountNgn,
              date: booking.date,
              time: booking.time,
            },
          }),
        });
        const emailJson = await emailRes.json().catch(() => null);
        emailSent = Boolean(emailRes.ok && emailJson?.success);
      } catch (emailErr) {
        console.warn("Completion code email dispatch warning:", emailErr);
      }
    }

    // Leave a calm system note in the chat thread (WITHOUT the 4-digit PIN!)
    if (booking.customer_id && booking.agent_id && booking.customer_id !== booking.agent_id) {
      try {
        const { data: threadRow } = await admin
          .from("chat_threads")
          .upsert(
            {
              customer_id: booking.customer_id,
              agent_id: booking.agent_id,
              last_service_id: booking.service_id,
              last_booking_id: booking.id,
            },
            { onConflict: "customer_id,agent_id" }
          )
          .select("id")
          .maybeSingle();

        if (threadRow?.id) {
          await admin.from("chat_messages").insert({
            thread_id: threadRow.id,
            booking_id: booking.id,
            service_id: booking.service_id,
            sender_id: booking.agent_id,
            sender_role: "AGENT",
            sender_name: "Everything Beauty",
            message_type: "system",
            message: `${agentName} marked your session finished and requested your 4-digit completion code. Check your dashboard or email and share it only once you are completely happy with your service.`,
            client_message_id: `pin_req_${booking.id}_${Math.floor(nowMs / 60000)}`,
          });
        }
      } catch (chatErr) {
        console.warn("Completion code chat note skipped:", chatErr);
      }
    }

    // IMPORTANT: Never return the raw 4-digit code to the specialist browser!
    return new Response(
      JSON.stringify({
        success: true,
        expiresAt: expiresAtIso,
        cooldownSeconds: 60,
        emailSent,
        message: "We sent a 4-digit completion code to your customer's email and dashboard.",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("completion-code exception:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Could not request a completion code right now. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
