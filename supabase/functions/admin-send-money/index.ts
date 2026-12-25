import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const NIGERIAN_BANK_CODES: Record<string, string> = {
  "Access Bank": "044",
  "Access Bank (Diamond)": "063",
  "Ecobank Nigeria": "050",
  "Fidelity Bank": "070",
  "First Bank of Nigeria": "011",
  "First City Monument Bank (FCMB)": "214",
  "Globus Bank": "00103",
  "Guaranty Trust Bank (GTBank)": "058",
  "Jaiz Bank": "301",
  "Keystone Bank": "082",
  "Kuda Bank": "50211",
  "Moniepoint MFB": "50515",
  "OPay Digital Services": "999992",
  "PalmPay": "999991",
  "Polaris Bank": "076",
  "Providus Bank": "101",
  "Stanbic IBTC Bank": "221",
  "Sterling Bank": "232",
  "SunTrust Bank": "100",
  "Titan Trust Bank": "102",
  "Union Bank of Nigeria": "032",
  "United Bank for Africa (UBA)": "033",
  "Unity Bank": "215",
  "Wema Bank": "035",
  "Zenith Bank": "057",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface AdminSendMoneyPayload {
  mode?: "resolve" | "transfer";
  recipientUserId?: string;
  transferType?: "refund" | "payout" | "goodwill";
  amountNgn?: number;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  reason?: string;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed" }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration missing." }, 503);
  }
  if (!paystackSecretKey) {
    return jsonResponse({ success: false, error: "Paystack secret key is not configured." }, 503);
  }

  const authHeader = req.headers.get("Authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return jsonResponse({ success: false, error: "Authentication required." }, 401);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: authData, error: authErr } = await userClient.auth.getUser();
  const caller = authData?.user;
  if (authErr || !caller?.id) {
    return jsonResponse({ success: false, error: "Session expired. Please sign in again." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Strict server-side Admin verification
  const { data: callerProfile } = await admin
    .from("profiles")
    .select("id, user_type")
    .eq("id", caller.id)
    .maybeSingle();

  if (String(callerProfile?.user_type || "").toLowerCase() !== "admin") {
    return jsonResponse({ success: false, error: "Admin permission required." }, 403);
  }

  let body: AdminSendMoneyPayload;
  try {
    body = (await req.json()) as AdminSendMoneyPayload;
  } catch {
    return jsonResponse({ success: false, error: "Invalid request body." }, 400);
  }

  const mode = body.mode || "transfer";
  const bankName = typeof body.bankName === "string" ? body.bankName.trim() : "";
  const bankCode = NIGERIAN_BANK_CODES[bankName] || "";
  const accountNumber = typeof body.accountNumber === "string" ? body.accountNumber.replace(/\D/g, "") : "";

  if (!bankCode || accountNumber.length !== 10) {
    return jsonResponse(
      { success: false, error: "Select a supported Nigerian bank (or OPay/PalmPay) and enter a 10-digit account number." },
      400
    );
  }

  // MODE 1: Live Paystack NUBAN Account Name Verification before money leaves
  if (mode === "resolve") {
    const resolveRes = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(accountNumber)}&bank_code=${encodeURIComponent(bankCode)}`,
      {
        headers: {
          Authorization: `Bearer ${paystackSecretKey}`,
          "Content-Type": "application/json",
        },
      }
    );
    const resolveJson = await resolveRes.json().catch(() => null);
    if (!resolveRes.ok || !resolveJson?.status || !resolveJson?.data?.account_name) {
      return jsonResponse(
        {
          success: false,
          error: resolveJson?.message || "Could not verify that bank account number. Double-check the bank and 10 digits.",
        },
        400
      );
    }

    return jsonResponse({
      success: true,
      accountName: String(resolveJson.data.account_name),
      accountNumber,
      bankName,
    });
  }

  // MODE 2: Execute Paystack Transfer + Immutable Audit Ledger + Notifications
  const recipientUserId = typeof body.recipientUserId === "string" ? body.recipientUserId.trim() : "";
  const transferType = body.transferType === "payout" || body.transferType === "goodwill" ? body.transferType : "refund";
  const amountNgn = Math.round(Number(body.amountNgn || 0));
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 300) : "";

  if (!/^[0-9a-f-]{32,40}$/i.test(recipientUserId)) {
    return jsonResponse({ success: false, error: "Valid recipient account required." }, 400);
  }
  if (!Number.isInteger(amountNgn) || amountNgn < 100 || amountNgn > 2_000_000) {
    return jsonResponse({ success: false, error: "Enter a transfer amount between ₦100 and ₦2,000,000." }, 400);
  }
  if (reason.length < 6) {
    return jsonResponse({ success: false, error: "Enter a clear compliance reason for this transfer." }, 400);
  }

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, email, user_type")
    .eq("id", recipientUserId)
    .maybeSingle();

  if (!targetProfile) {
    return jsonResponse({ success: false, error: "Recipient user not found." }, 404);
  }

  const accountName =
    typeof body.accountName === "string" && body.accountName.trim().length >= 2
      ? body.accountName.trim()
      : targetProfile.full_name || "Account Holder";

  const amountKobo = amountNgn * 100;
  const maskedAccount = `******${accountNumber.slice(-4)}`;
  const shortUser = recipientUserId.replace(/-/g, "").slice(0, 8).toUpperCase();
  const reference = `EB_ADM_${shortUser}_${Date.now()}`;

  // 1. Create Paystack NUBAN Transfer Recipient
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
    return jsonResponse(
      {
        success: false,
        error: recipientJson?.message || "Paystack could not verify that bank account. Check the account details.",
      },
      400
    );
  }

  // 2. Initiate NIBSS Transfer via Paystack
  const transferRes = await fetch("https://api.paystack.co/transfer", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${paystackSecretKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      source: "balance",
      amount: amountKobo,
      recipient: recipientCode,
      reference,
      reason: `Everything Beauty ${transferType}: ${reason}`.slice(0, 100),
      currency: "NGN",
    }),
  });
  const transferJson = await transferRes.json().catch(() => null);

  if (!transferRes.ok || !transferJson?.status) {
    return jsonResponse(
      {
        success: false,
        error:
          transferJson?.message ||
          "Paystack could not send this transfer right now (check your Paystack transfer balance and OTP settings).",
      },
      502
    );
  }

  const transferStatus = String(transferJson?.data?.status || "initiated");

  // 3. Record permanent audit entry + alert + emails
  await admin.from("admin_manual_transfers").insert({
    admin_id: caller.id,
    recipient_user_id: recipientUserId,
    recipient_name: targetProfile.full_name || accountName,
    recipient_role: String(targetProfile.user_type || "customer"),
    transfer_type: transferType,
    amount_ngn: amountNgn,
    bank_name: bankName,
    account_number_masked: maskedAccount,
    account_name: accountName,
    reason,
    paystack_reference: reference,
    status: transferStatus,
  });

  await admin.from("admin_alerts").insert({
    category: "admin_transfer",
    severity: "info",
    title: `Admin sent ₦${amountNgn.toLocaleString("en-NG")} to ${targetProfile.full_name || accountName}`,
    message: `${transferType.toUpperCase()} transfer of ₦${amountNgn.toLocaleString("en-NG")} to ${bankName} (${maskedAccount}). Reason: ${reason} · Ref: ${reference}`,
    metadata: { recipientUserId, amountNgn, bankName, maskedAccount, reference, transferType },
  });

  const emailEndpoint = `${supabaseUrl}/functions/v1/send-email`;
  const emailHeaders = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${serviceRoleKey}`,
    apikey: serviceRoleKey,
  };

  await Promise.allSettled([
    fetch(emailEndpoint, {
      method: "POST",
      headers: emailHeaders,
      body: JSON.stringify({
        recipientUserId,
        to: targetProfile.email || undefined,
        replyTo: "ebeautyuniversal@gmail.com",
        template: "ADMIN_TRANSFER_SENT",
        data: {
          name: targetProfile.full_name || "there",
          amountNgn,
          bankName,
          maskedAccount,
          transferType,
          reason,
          reference,
        },
      }),
    }),
    fetch(emailEndpoint, {
      method: "POST",
      headers: emailHeaders,
      body: JSON.stringify({
        to: "ebeautyuniversal@gmail.com",
        template: "ADMIN_ALERT",
        data: {
          severity: "info",
          categoryLabel: `Manual ${transferType} transfer`,
          title: `Admin transferred ₦${amountNgn.toLocaleString("en-NG")} to ${targetProfile.full_name || accountName}`,
          message: `Transfer of ₦${amountNgn.toLocaleString("en-NG")} initiated to ${accountName} · ${bankName} (${maskedAccount}). Reason: ${reason}. Reference: ${reference}.`,
          amountNgn,
        },
      }),
    }),
  ]);

  return jsonResponse({
    success: true,
    reference,
    status: transferStatus,
    amountNgn,
    bankName,
    maskedAccount,
    accountName,
  });
});
