import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TRAVEL_FEE_NGN = 2500;

interface VerifyPayload {
  reference?: string;
  bookingId?: string;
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

    if (!supabaseUrl || !serviceRoleKey || !supabaseAnonKey || !paystackSecretKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Payment verification service is not configured." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Authentication required." }),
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

    const body = (await req.json().catch(() => ({}))) as VerifyPayload;
    const reference = typeof body.reference === "string" ? body.reference.trim() : "";
    if (!/^[A-Za-z0-9_-]{6,100}$/.test(reference)) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid payment reference." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Resolve booking via payment_transactions first, falling back to bookings.payment_reference or body.bookingId
    const { data: txRow } = await admin
      .from("payment_transactions")
      .select("id, booking_id, customer_id, agent_id, amount_kobo, status, paid_at")
      .eq("reference", reference)
      .maybeSingle();

    const targetBookingId = txRow?.booking_id || (typeof body.bookingId === "string" ? body.bookingId.trim() : "");
    if (!targetBookingId) {
      return new Response(
        JSON.stringify({ success: false, error: "Matching booking transaction not found." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data: booking, error: bookingErr } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        total_amount,
        payment_status,
        payment_reference,
        paid_at,
        services:service_id ( price, name )
      `)
      .eq("id", targetBookingId)
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error: "Booking record not found." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (booking.customer_id !== caller.id) {
      const { data: callerProfile } = await admin
        .from("profiles")
        .select("user_type")
        .eq("id", caller.id)
        .maybeSingle();
      if (String(callerProfile?.user_type || "").toLowerCase() !== "admin") {
        return new Response(
          JSON.stringify({ success: false, error: "Not authorized to verify this transaction." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    if (String(booking.payment_status || "").toLowerCase() === "paid") {
      return new Response(
        JSON.stringify({
          success: true,
          status: "paid",
          alreadyVerified: true,
          bookingId: booking.id,
          reference: booking.payment_reference || reference,
          paidAt: booking.paid_at,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const verifyRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
      }
    );

    const verifyJson = await verifyRes.json().catch(() => null);
    const psData = verifyJson?.data;

    if (!verifyRes.ok || !verifyJson?.status || !psData) {
      return new Response(
        JSON.stringify({
          success: false,
          error: verifyJson?.message || "Could not verify payment with Paystack right now.",
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serviceRow = Array.isArray(booking.services) ? booking.services[0] : booking.services;
    const dbServicePriceNgn = Math.round(Number(serviceRow?.price || 0));
    const expectedAmountKobo =
      txRow?.amount_kobo ||
      (dbServicePriceNgn > 0
        ? (dbServicePriceNgn + TRAVEL_FEE_NGN) * 100
        : Math.round(Number(booking.total_amount || 0)) * 100);

    const paidStatus = String(psData.status || "").toLowerCase();
    const paidCurrency = String(psData.currency || "").toUpperCase();
    const paidAmountKobo = Number(psData.amount || 0);
    const metadataBookingId = psData.metadata?.booking_id;

    if (metadataBookingId && metadataBookingId !== booking.id) {
      return new Response(
        JSON.stringify({ success: false, error: "Payment reference does not match this booking." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (paidStatus !== "success") {
      await admin
        .from("payment_transactions")
        .update({
          status: paidStatus === "abandoned" ? "abandoned" : "failed",
          channel: psData.channel || null,
          gateway_response: psData.gateway_response || paidStatus,
          paystack_transaction_id: psData.id || null,
          raw_payload: psData,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference);

      return new Response(
        JSON.stringify({
          success: false,
          status: paidStatus,
          error: psData.gateway_response || `Payment status is ${paidStatus}. No charge was completed.`,
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (paidCurrency !== "NGN" || paidAmountKobo < expectedAmountKobo) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Paid amount or currency did not match booking total. Contact support with your reference.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const paidAtIso = psData.paid_at || new Date().toISOString();

    await admin
      .from("payment_transactions")
      .upsert(
        {
          booking_id: booking.id,
          customer_id: booking.customer_id,
          agent_id: booking.agent_id,
          reference,
          amount_kobo: paidAmountKobo,
          currency: "NGN",
          status: "success",
          channel: psData.channel || null,
          gateway_response: psData.gateway_response || "Approved",
          paystack_transaction_id: psData.id || null,
          paid_at: paidAtIso,
          raw_payload: psData,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "reference" }
      );

    await admin
      .from("bookings")
      .update({
        payment_status: "paid",
        payment_reference: reference,
        amount_paid_kobo: paidAmountKobo,
        paid_at: paidAtIso,
      })
      .eq("id", booking.id);

    // Append immutable payment audit entry into unified permanent chat thread
    if (booking.customer_id && booking.agent_id && booking.customer_id !== booking.agent_id) {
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
        const formattedNgn = Math.round(paidAmountKobo / 100).toLocaleString("en-NG");
        await admin.from("chat_messages").upsert(
          {
            thread_id: threadRow.id,
            booking_id: booking.id,
            service_id: booking.service_id,
            sender_id: booking.customer_id,
            sender_role: "CUSTOMER",
            sender_name: "Everything Beauty Escrow",
            message_type: "system",
            message: `Escrow payment of NGN ${formattedNgn} verified via Paystack (Ref: ${reference}). Funds remain protected until appointment completion.`,
            client_message_id: `paystack_paid_${reference}`,
          },
          { onConflict: "sender_id,client_message_id", ignoreDuplicates: true }
        );
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        status: "paid",
        bookingId: booking.id,
        reference,
        amountKobo: paidAmountKobo,
        paidAt: paidAtIso,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Unexpected verification error";
    console.error("paystack-verify error:", msg);
    return new Response(
      JSON.stringify({ success: false, error: "Could not verify payment right now. Please retry." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
