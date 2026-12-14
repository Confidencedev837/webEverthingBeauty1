import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** Official CBN / Paystack Nigerian NUBAN institution codes (including PalmPay, OPay, Moniepoint, Kuda). */
const NIGERIAN_BANK_CODES: Record<string, string> = {
  "Access Bank": "044",
  "Guaranty Trust Bank (GTBank)": "058",
  "Zenith Bank": "057",
  "First Bank of Nigeria": "011",
  "United Bank for Africa (UBA)": "033",
  "Kuda Bank": "50211",
  "Moniepoint Microfinance Bank": "50515",
  "OPay Digital Services": "999992",
  "PalmPay": "999991",
  "Stanbic IBTC Bank": "221",
  "Fidelity Bank": "070",
  "First City Monument Bank (FCMB)": "214",
  "Sterling Bank": "232",
  "Wema Bank / ALAT": "035",
  "Union Bank of Nigeria": "032",
  "Polaris Bank": "076",
  "Providus Bank": "101",
};

type RefundMode = "unlock_on_decline" | "instant_bank_transfer" | "original_channel";

interface RefundPayload {
  bookingId?: string;
  mode?: RefundMode;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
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

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Server configuration incomplete." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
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
        JSON.stringify({ success: false, error: "Session expired. Please sign in again." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = (await req.json().catch(() => ({}))) as RefundPayload;
    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    const mode: RefundMode = body.mode || "instant_bank_transfer";

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Valid booking ID is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: booking, error: bookingErr } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        status,
        total_amount,
        amount_paid_kobo,
        payment_status,
        payment_reference,
        payout_status,
        refund_reference
      `)
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error: "Booking record not found." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const paymentStatus = String(booking.payment_status || "").toLowerCase();
    if (paymentStatus === "refunded") {
      return new Response(
        JSON.stringify({
          success: true,
          alreadyRefunded: true,
          refundReference: booking.refund_reference,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (paymentStatus !== "paid" && paymentStatus !== "refund_pending") {
      return new Response(
        JSON.stringify({ success: false, error: "This booking does not have a paid escrow balance to refund." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (String(booking.payout_status || "unpaid") !== "unpaid") {
      return new Response(
        JSON.stringify({ success: false, error: "Specialist payout has already been processed for this booking." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // MODE 1: Specialist declines a paid booking -> immediately unlock Instant Bank Refund for the customer
    if (mode === "unlock_on_decline") {
      if (caller.id !== booking.agent_id && caller.id !== booking.customer_id) {
        return new Response(
          JSON.stringify({ success: false, error: "Not authorized to modify this booking." }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await admin
        .from("bookings")
        .update({ payment_status: "refund_pending" })
        .eq("id", booking.id)
        .eq("payment_status", "paid");

      const refundNgn = Math.round(
        (booking.amount_paid_kobo > 0 ? booking.amount_paid_kobo : Number(booking.total_amount || 0) * 100) / 100
      ).toLocaleString("en-NG");

      // Record immutable chat evidence that customer's full escrow refund is unlocked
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
          await admin.from("chat_messages").upsert(
            {
              thread_id: threadRow.id,
              booking_id: booking.id,
              service_id: booking.service_id,
              sender_id: booking.agent_id,
              sender_role: "AGENT",
              sender_name: "Everything Beauty Escrow",
              message_type: "system",
              message: `Booking declined. Full escrow refund of NGN ${refundNgn} is unlocked in the client's dashboard for instant NIBSS bank transfer (including OPay, PalmPay, Kuda, or any Nigerian bank).`,
              client_message_id: `refund_unlocked_${booking.id}`,
            },
            { onConflict: "sender_id,client_message_id", ignoreDuplicates: true }
          );
        }
      }

      return new Response(
        JSON.stringify({ success: true, status: "refund_pending" }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Modes 2 & 3 require customer ownership (or admin) and cancelled/refund_pending booking
    if (caller.id !== booking.customer_id) {
      return new Response(
        JSON.stringify({ success: false, error: "Only the booking customer can claim this refund." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (String(booking.status || "").toLowerCase() !== "cancelled" && paymentStatus !== "refund_pending") {
      return new Response(
        JSON.stringify({ success: false, error: "Booking must be cancelled or declined before refunding." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!paystackSecretKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Paystack refund key is not configured yet." }),
        { status: 503, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const refundKobo =
      typeof booking.amount_paid_kobo === "number" && booking.amount_paid_kobo > 0
        ? booking.amount_paid_kobo
        : Math.round(Number(booking.total_amount || 0)) * 100;

    // MODE 2 (RECOMMENDED FOR NIGERIA): Direct NIBSS NIP Instant Transfer to customer's NUBAN (PalmPay/OPay/Bank)
    // Bypasses slow 3-15 day Visa/Mastercard card-reversal suspense accounts completely!
    if (mode === "instant_bank_transfer") {
      const bankName = typeof body.bankName === "string" ? body.bankName.trim() : "";
      const accountNumber = typeof body.accountNumber === "string"
        ? body.accountNumber.replace(/\D/g, "")
        : "";
      const accountName = typeof body.accountName === "string" ? body.accountName.trim() : "Valued Client";
      const bankCode = NIGERIAN_BANK_CODES[bankName] || "";

      if (!bankCode || accountNumber.length !== 10) {
        return new Response(
          JSON.stringify({
            success: false,
            error: "Select your Nigerian bank (or OPay/PalmPay) and enter a valid 10-digit account number.",
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const refundRef = `EB_RF_${booking.id.replace(/-/g, "").slice(0, 10).toUpperCase()}`;

      const recipientRes = await fetch("https://api.paystack.co/transferrecipient", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          type: "nuban",
          name: accountName,
          account_number: accountNumber,
          bank_code: bankCode,
          currency: "NGN",
        }),
      });

      const recipientJson = await recipientRes.json().catch(() => null);
      const recipientCode = recipientJson?.data?.recipient_code;

      if (!recipientRes.ok || !recipientJson?.status || !recipientCode) {
        return new Response(
          JSON.stringify({
            success: false,
            error:
              recipientJson?.message ||
              "Could not verify that 10-digit account number with your bank. Please double-check it.",
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const transferRes = await fetch("https://api.paystack.co/transfer", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          source: "balance",
          amount: refundKobo,
          currency: "NGN",
          recipient: recipientCode,
          reference: refundRef,
          reason: `Everything Beauty instant escrow refund (#${booking.id.slice(0, 8).toUpperCase()})`,
        }),
      });

      const transferJson = await transferRes.json().catch(() => null);
      if (!transferRes.ok || !transferJson?.status) {
        return new Response(
          JSON.stringify({
            success: false,
            error:
              transferJson?.message ||
              "Direct bank transfer is temporarily unavailable. You can retry or select Original Payment Reversal.",
          }),
          { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      await admin
        .from("bookings")
        .update({
          payment_status: "refunded",
          refund_reference: refundRef,
        })
        .eq("id", booking.id);

      if (booking.payment_reference) {
        await admin
          .from("payment_transactions")
          .update({
            status: "refunded",
            gateway_response: `Instant NIBSS transfer to ${bankName} (******${accountNumber.slice(-4)})`,
            updated_at: new Date().toISOString(),
          })
          .eq("reference", booking.payment_reference);
      }

      return new Response(
        JSON.stringify({
          success: true,
          method: "instant_bank_transfer",
          refundReference: refundRef,
          amountNgn: Math.round(refundKobo / 100),
          bankName,
          maskedAccount: `******${accountNumber.slice(-4)}`,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // MODE 3: Standard Paystack Original-Channel Refund API (3-10 working days on debit cards)
    if (!booking.payment_reference) {
      return new Response(
        JSON.stringify({ success: false, error: "Original Paystack reference missing. Use Instant Bank Transfer instead." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const psRefundRes = await fetch("https://api.paystack.co/refund", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        transaction: booking.payment_reference,
        amount: refundKobo,
        currency: "NGN",
        customer_note: `Everything Beauty refund for booking #${booking.id.slice(0, 8).toUpperCase()}`,
      }),
    });

    const psRefundJson = await psRefundRes.json().catch(() => null);
    if (!psRefundRes.ok || !psRefundJson?.status) {
      return new Response(
        JSON.stringify({
          success: false,
          error: psRefundJson?.message || "Paystack reversal failed. Use Instant Bank Transfer instead.",
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const refundIdStr = String(psRefundJson?.data?.id || `RF_${Date.now()}`);

    await admin
      .from("bookings")
      .update({
        payment_status: "refunded",
        refund_reference: refundIdStr,
      })
      .eq("id", booking.id);

    await admin
      .from("payment_transactions")
      .update({
        status: "refunded",
        gateway_response: "Original payment reversal initiated via Paystack",
        updated_at: new Date().toISOString(),
      })
      .eq("reference", booking.payment_reference);

    return new Response(
      JSON.stringify({
        success: true,
        method: "original_channel",
        refundReference: refundIdStr,
        amountNgn: Math.round(refundKobo / 100),
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("paystack-refund exception:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Could not process refund request. Please try again." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
