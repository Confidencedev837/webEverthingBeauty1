import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { enforceRateLimit } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const DEFAULT_BOOKING_FEE_NGN = 2500;
const DEFAULT_APP_ORIGIN = "https://www.everythingbeauty.app";

interface InitializePayload {
  bookingId?: string;
  callbackUrl?: string;
}

function sanitizeCallbackUrl(raw: unknown, bookingId: string, serviceId: string): string {
  if (typeof raw === "string" && /^https?:\/\//i.test(raw.trim())) {
    const trimmed = raw.trim();
    if (
      trimmed.startsWith("https://everythingbeauty.app") ||
      trimmed.startsWith("https://www.everythingbeauty.app") ||
      trimmed.startsWith("http://localhost:") ||
      trimmed.startsWith("http://127.0.0.1:") ||
      /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(trimmed)
    ) {
      return trimmed;
    }
  }
  return `${DEFAULT_APP_ORIGIN}/book/${serviceId}?bookingId=${bookingId}`;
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
    const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

    if (!supabaseUrl || !serviceRoleKey || !supabaseAnonKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Online payment is temporarily unavailable. Please try again shortly." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!paystackSecretKey) {
      return new Response(
        JSON.stringify({
          success: false,
          code: "PAYSTACK_NOT_CONFIGURED",
          error: "Online payment is temporarily unavailable. Please try again shortly.",
        }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Please sign in to pay for your booking." }),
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

    const body = (await req.json().catch(() => ({}))) as InitializePayload;
    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Valid booking ID is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const limitedUser = await enforceRateLimit({
      bucket: "paystack:init:user:10m",
      identifier: caller.id,
      maxHits: 8,
      windowSeconds: 600,
      message: "Too many payment attempts in a short time. Please wait a couple of minutes and try again.",
      corsHeaders,
      adminClient: admin,
    });
    if (limitedUser) return limitedUser;

    const limitedBooking = await enforceRateLimit({
      bucket: "paystack:init:booking:10m",
      identifier: bookingId,
      maxHits: 4,
      windowSeconds: 600,
      message: "Payment for this booking was initialized several times already. Please wait a moment before retrying.",
      corsHeaders,
      adminClient: admin,
    });
    if (limitedBooking) return limitedBooking;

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
        total_amount,
        payment_status,
        payment_reference,
        booking_city,
        booking_lat,
        booking_lng,
        gps_verified,
        services:service_id ( id, name, price ),
        customer:customer_id ( full_name, email, phone )
      `)
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error: "We could not find that booking. Please refresh and try again." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (booking.customer_id !== caller.id) {
      return new Response(
        JSON.stringify({ success: false, error: "You are not authorized to pay for this booking." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (String(booking.status || "").toLowerCase() === "cancelled") {
      return new Response(
        JSON.stringify({ success: false, error: "This booking has been cancelled and cannot be paid." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (String(booking.payment_status || "").toLowerCase() === "paid") {
      return new Response(
        JSON.stringify({
          success: true,
          alreadyPaid: true,
          reference: booking.payment_reference,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serviceRow = Array.isArray(booking.services) ? booking.services[0] : booking.services;
    const customerRow = Array.isArray(booking.customer) ? booking.customer[0] : booking.customer;

    // Read live admin-configured dynamic fee percentage + min/max caps from platform_settings
    let feePercent = 25.73;
    let minFeeNgn = 1273;
    let maxFeeNgn = 12573;
    try {
      const { data: feeSetting } = await admin
        .from("platform_settings")
        .select("value_json")
        .eq("key", "booking_fee")
        .maybeSingle();
      const rawJson = (feeSetting?.value_json || {}) as Record<string, unknown>;
      const rawPct = Number(rawJson.fee_percent);
      const rawMin = Number(rawJson.min_fee_ngn);
      const rawMax = Number(rawJson.max_fee_ngn);
      if (Number.isFinite(rawPct) && rawPct >= 0 && rawPct <= 60) {
        feePercent = Number(rawPct.toFixed(2));
      }
      if (Number.isFinite(rawMin) && rawMin >= 0 && rawMin <= 50000) {
        minFeeNgn = Math.round(rawMin);
      }
      if (Number.isFinite(rawMax) && rawMax >= minFeeNgn && rawMax <= 100000) {
        maxFeeNgn = Math.round(rawMax);
      }
    } catch {
      // Keep calibrated defaults (25.73%, ₦1,273–₦12,573)
    }

    // Server-authoritative integer NGN -> integer kobo calculation (never trust client price)
    const dbServicePriceNgn = Math.round(Number(serviceRow?.price || 0));
    const rawDynamicFee = Math.round((dbServicePriceNgn * feePercent) / 100);
    const bookingFeeNgn =
      dbServicePriceNgn > 0 && feePercent > 0
        ? Math.min(maxFeeNgn, Math.max(minFeeNgn, rawDynamicFee))
        : 0;
    const authoritativeNgn =
      dbServicePriceNgn > 0
        ? dbServicePriceNgn + bookingFeeNgn
        : Math.round(Number(booking.total_amount || 0));

    const amountKobo = authoritativeNgn * 100;
    if (!Number.isInteger(amountKobo) || amountKobo < 10000) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid service amount configured for payment." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Server-side Lagos & Ibadan launch geofence guard on verified coordinates
    if (typeof booking.booking_lat === "number" && typeof booking.booking_lng === "number") {
      const inLagos =
        booking.booking_lat >= 6.35 &&
        booking.booking_lat <= 6.72 &&
        booking.booking_lng >= 2.7 &&
        booking.booking_lng <= 4.38;
      const inIbadan =
        booking.booking_lat >= 7.18 &&
        booking.booking_lat <= 7.58 &&
        booking.booking_lng >= 3.72 &&
        booking.booking_lng <= 4.12;
      if (!inLagos && !inIbadan) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "We are currently live in Lagos and Ibadan only — bookings in your area are coming soon.",
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Keep bookings.total_amount + permanent commission record synced server-side
    await admin
      .from("bookings")
      .update({
        total_amount: authoritativeNgn,
        service_price_ngn: dbServicePriceNgn > 0 ? dbServicePriceNgn : authoritativeNgn,
        platform_fee_ngn: dbServicePriceNgn > 0 ? bookingFeeNgn : 0,
      })
      .eq("id", booking.id);

    const customerEmail =
      (typeof customerRow?.email === "string" && customerRow.email.includes("@")
        ? customerRow.email.trim()
        : caller.email) || `${caller.id.slice(0, 8)}@customers.everythingbeauty.app`;

    const shortBooking = booking.id.replace(/-/g, "").slice(0, 10).toUpperCase();
    const randSuffix = crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
    const reference = `EB_${shortBooking}_${Date.now()}_${randSuffix}`;
    const callbackUrl = sanitizeCallbackUrl(body.callbackUrl, booking.id, booking.service_id);

    // Record transaction before calling Paystack so webhook & verify always have a matching ledger entry
    const { error: txInsertErr } = await admin.from("payment_transactions").insert({
      booking_id: booking.id,
      customer_id: booking.customer_id,
      agent_id: booking.agent_id,
      reference,
      amount_kobo: amountKobo,
      currency: "NGN",
      status: "initialized",
    });

    if (txInsertErr) {
      console.error("payment_transactions insert warning:", txInsertErr.message);
    }

    const paystackRes = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email: customerEmail,
        amount: amountKobo,
        currency: "NGN",
        reference,
        callback_url: callbackUrl,
        channels: ["card", "bank", "ussd", "qr", "mobile_money", "bank_transfer"],
        metadata: {
          booking_id: booking.id,
          customer_id: booking.customer_id,
          agent_id: booking.agent_id,
          service_id: booking.service_id,
          expected_amount_kobo: amountKobo,
          custom_fields: [
            {
              display_name: "Service",
              variable_name: "service_name",
              value: serviceRow?.name || "Beauty Appointment",
            },
            {
              display_name: "Booking Reference",
              variable_name: "booking_ref",
              value: `#${booking.id.slice(0, 8).toUpperCase()}`,
            },
            {
              display_name: "Customer",
              variable_name: "client_name",
              value: customerRow?.full_name || "Valued Customer",
            },
          ],
        },
      }),
    });

    const paystackJson = await paystackRes.json().catch(() => null);
    if (!paystackRes.ok || !paystackJson?.status || !paystackJson?.data?.access_code) {
      await admin
        .from("payment_transactions")
        .update({
          status: "failed",
          gateway_response: paystackJson?.message || "Paystack initialize failed",
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference);

      return new Response(
        JSON.stringify({
          success: false,
          error: "We could not open Paystack checkout right now. Please try again in a moment.",
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await admin
      .from("bookings")
      .update({
        payment_reference: reference,
        payment_status: "pending",
        total_amount: authoritativeNgn,
      })
      .eq("id", booking.id)
      .neq("payment_status", "paid");

    return new Response(
      JSON.stringify({
        success: true,
        reference,
        accessCode: paystackJson.data.access_code,
        authorizationUrl: paystackJson.data.authorization_url,
        amountKobo,
        amountNgn: authoritativeNgn,
        currency: "NGN",
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected payment initialization error";
    console.error("paystack-initialize error:", msg);
    return new Response(
      JSON.stringify({ success: false, error: "We could not start payment right now. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
