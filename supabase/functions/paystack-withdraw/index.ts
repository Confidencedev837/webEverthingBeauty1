import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { enforceRateLimit } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const TWENTY_DAYS_MS = 20 * 24 * 60 * 60 * 1000;

/** Official CBN / Paystack Nigerian NUBAN institution codes (commercial banks + OPay, PalmPay, Moniepoint, Kuda). */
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

    if (!paystackSecretKey) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Paystack payout key is not configured yet. Your unlocked balance remains safe.",
        }),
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

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const limitedWithdraw = await enforceRateLimit({
      bucket: "paystack:withdraw:agent:30m",
      identifier: caller.id,
      maxHits: 3,
      windowSeconds: 1800,
      message: "Too many withdrawal attempts in a short time. Please wait a bit before trying again.",
      corsHeaders,
      adminClient: admin,
    });
    if (limitedWithdraw) return limitedWithdraw;

    // 1. Verify specialist profile, 20-day security period, and saved NUBAN bank account
    const { data: profile, error: profErr } = await admin
      .from("profiles")
      .select("id, full_name, user_type, push_token, created_at")
      .eq("id", caller.id)
      .maybeSingle();

    if (profErr || !profile || String(profile.user_type || "").toLowerCase() !== "agent") {
      return new Response(
        JSON.stringify({ success: false, error: "Only verified beauty agent accounts can withdraw earnings." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const accountCreatedMs = new Date(profile.created_at || caller.created_at || Date.now()).getTime();
    if (Date.now() - accountCreatedMs < TWENTY_DAYS_MS) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Your 20-day new-account security hold is still active. Earnings stay protected until unlock.",
        }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let meta: Record<string, any> = {};
    if (profile.push_token) {
      try {
        meta = JSON.parse(profile.push_token);
      } catch {
        meta = {};
      }
    }

    const bankDetails = meta?.bankDetails;
    const bankName = typeof bankDetails?.bankName === "string" ? bankDetails.bankName.trim() : "";
    const accountNumber = typeof bankDetails?.accountNumber === "string"
      ? bankDetails.accountNumber.replace(/\D/g, "")
      : "";
    const accountName = typeof bankDetails?.accountName === "string" ? bankDetails.accountName.trim() : "";
    const bankCode = NIGERIAN_BANK_CODES[bankName] || "";

    if (!bankCode || accountNumber.length !== 10 || accountName.length < 3) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "Save a valid 10-digit Nigerian bank account below before requesting a withdrawal.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 2. Fetch completed, paid, un-withdrawn bookings where completed_at is at least 2 hours ago
    const cutoffIso = new Date(Date.now() - TWO_HOURS_MS).toISOString();
    const { data: eligibleBookings, error: eligErr } = await admin
      .from("bookings")
      .select("id, total_amount, service_price_ngn, platform_fee_ngn, amount_paid_kobo, completed_at, payout_status")
      .eq("agent_id", caller.id)
      .eq("status", "completed")
      .eq("payment_status", "paid")
      .eq("payout_status", "unpaid")
      .not("completed_at", "is", null)
      .lte("completed_at", cutoffIso);

    if (eligErr) {
      return new Response(
        JSON.stringify({ success: false, error: "Could not query withdrawable bookings." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!eligibleBookings || eligibleBookings.length === 0) {
      return new Response(
        JSON.stringify({
          success: false,
          error: "No completed bookings have passed the 2-hour post-completion window yet.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const bookingIds = eligibleBookings.map((b: any) => b.id);
    // CRITICAL: Pay Beauty Agents strictly their earned service price — NEVER Everything Beauty's platform/travel/sanitation fee
    const totalKobo = eligibleBookings.reduce((sum: number, b: any) => {
      const explicitServiceNgn = Number(b.service_price_ngn || 0);
      if (Number.isFinite(explicitServiceNgn) && explicitServiceNgn > 0) {
        return sum + Math.round(explicitServiceNgn) * 100;
      }
      const grossKobo =
        typeof b.amount_paid_kobo === "number" && b.amount_paid_kobo > 0
          ? b.amount_paid_kobo
          : Math.round(Number(b.total_amount || 0)) * 100;
      const feeKobo = Math.max(0, Math.round(Number(b.platform_fee_ngn || 0)) * 100);
      return sum + Math.max(0, grossKobo - feeKobo);
    }, 0);

    if (!Number.isInteger(totalKobo) || totalKobo < 10000) {
      return new Response(
        JSON.stringify({ success: false, error: "Withdrawable balance must be at least NGN 100." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const shortAgent = caller.id.replace(/-/g, "").slice(0, 8).toUpperCase();
    const reference = `EB_WD_${shortAgent}_${Date.now()}`;

    // Lock booking rows as 'processing' first to prevent double-withdrawal race conditions
    const { data: lockedRows, error: lockErr } = await admin
      .from("bookings")
      .update({
        payout_status: "processing",
        payout_reference: reference,
      })
      .in("id", bookingIds)
      .eq("payout_status", "unpaid")
      .select("id");

    if (lockErr || !lockedRows || lockedRows.length !== bookingIds.length) {
      // Roll back partial lock if another request raced
      await admin
        .from("bookings")
        .update({ payout_status: "unpaid", payout_reference: null })
        .eq("payout_reference", reference);

      return new Response(
        JSON.stringify({
          success: false,
          error: "A withdrawal is already in progress. Refresh your dashboard in a moment.",
        }),
        { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 3. Create or resolve Paystack NUBAN Transfer Recipient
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
      await admin
        .from("bookings")
        .update({ payout_status: "unpaid", payout_reference: null })
        .eq("payout_reference", reference);

      return new Response(
        JSON.stringify({
          success: false,
          error:
            "Your bank could not verify that account number. Please double-check your bank name and 10-digit account number.",
        }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // 4. Initiate NIBSS NIP Transfer in integer kobo
    const transferRes = await fetch("https://api.paystack.co/transfer", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${paystackSecretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        source: "balance",
        amount: totalKobo,
        currency: "NGN",
        recipient: recipientCode,
        reference,
        reason: `Everything Beauty agent payout (${bookingIds.length} completed ${bookingIds.length === 1 ? "session" : "sessions"
          })`,
      }),
    });

    const transferJson = await transferRes.json().catch(() => null);
    const maskedAccount = `******${accountNumber.slice(-4)}`;

    if (!transferRes.ok || !transferJson?.status) {
      await admin
        .from("bookings")
        .update({ payout_status: "unpaid", payout_reference: null })
        .eq("payout_reference", reference);

      return new Response(
        JSON.stringify({
          success: false,
          error:
            transferJson?.message ||
            "Could not complete bank transfer right now. Your withdrawable balance has not been deducted.",
        }),
        { status: 502, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const psStatus = String(transferJson?.data?.status || "pending").toLowerCase();
    const finalWithdrawalStatus = psStatus === "success" ? "success" : "processing";
    const finalBookingPayoutStatus = psStatus === "success" ? "paid" : "processing";

    await admin.from("payout_withdrawals").insert({
      agent_id: caller.id,
      reference,
      amount_kobo: totalKobo,
      currency: "NGN",
      bank_name: bankName,
      bank_code: bankCode,
      account_number_masked: maskedAccount,
      account_name: accountName,
      booking_ids: bookingIds,
      paystack_recipient_code: recipientCode,
      paystack_transfer_code: transferJson?.data?.transfer_code || null,
      status: finalWithdrawalStatus,
    });

    await admin
      .from("bookings")
      .update({ payout_status: finalBookingPayoutStatus })
      .in("id", bookingIds);

    return new Response(
      JSON.stringify({
        success: true,
        reference,
        amountKobo: totalKobo,
        amountNgn: Math.round(totalKobo / 100),
        bookingCount: bookingIds.length,
        status: finalWithdrawalStatus,
        maskedAccount,
        bankName,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("paystack-withdraw exception:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Withdrawal failed unexpectedly. Your balance is untouched." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
