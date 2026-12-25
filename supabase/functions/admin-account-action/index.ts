import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface AdminAccountPayload {
  action?: "ban" | "unban";
  targetUserId?: string;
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

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration missing." }, 503);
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
    return jsonResponse({ success: false, error: "Session expired. Sign in again." }, 401);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Strict server-side Admin check
  const { data: callerProfile } = await admin
    .from("profiles")
    .select("id, user_type, full_name")
    .eq("id", caller.id)
    .maybeSingle();

  if (String(callerProfile?.user_type || "").toLowerCase() !== "admin") {
    return jsonResponse({ success: false, error: "Admin permission required." }, 403);
  }

  let body: AdminAccountPayload;
  try {
    body = (await req.json()) as AdminAccountPayload;
  } catch {
    return jsonResponse({ success: false, error: "Invalid request payload." }, 400);
  }

  const action = body.action;
  const targetUserId = typeof body.targetUserId === "string" ? body.targetUserId.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";

  if ((action !== "ban" && action !== "unban") || !/^[0-9a-f-]{32,40}$/i.test(targetUserId)) {
    return jsonResponse({ success: false, error: "Valid action and user ID required." }, 400);
  }

  if (targetUserId === caller.id) {
    return jsonResponse({ success: false, error: "You cannot ban your own admin account." }, 400);
  }

  const { data: targetProfile } = await admin
    .from("profiles")
    .select("id, full_name, email, user_type, is_banned")
    .eq("id", targetUserId)
    .maybeSingle();

  if (!targetProfile) {
    return jsonResponse({ success: false, error: "User account not found." }, 404);
  }

  if (String(targetProfile.user_type || "").toLowerCase() === "admin") {
    return jsonResponse({ success: false, error: "Admin accounts cannot be banned from this dashboard." }, 400);
  }

  if (action === "ban" && reason.length < 8) {
    return jsonResponse(
      { success: false, error: "Please provide a clear reason for banning this account (at least 8 characters)." },
      400
    );
  }

  const nowIso = new Date().toISOString();

  if (action === "ban") {
    const { error: profErr } = await admin
      .from("profiles")
      .update({
        is_banned: true,
        banned_at: nowIso,
        banned_reason: reason,
        banned_by: caller.id,
      })
      .eq("id", targetUserId);

    if (profErr) {
      return jsonResponse({ success: false, error: "Could not update account ban status." }, 500);
    }

    // Also enforce auth-level ban so existing sessions cannot refresh and password login is rejected
    await admin.auth.admin.updateUserById(targetUserId, { ban_duration: "876000h" }).catch(() => {});

    // Log permanent compliance alert in Admin Alerts
    await admin.from("admin_alerts").insert({
      category: "account_banned",
      severity: "urgent",
      title: `Account banned: ${targetProfile.full_name || "User"}`,
      message: `${targetProfile.full_name || "User"} (${String(targetProfile.user_type || "customer")}) was banned by Admin. Reason: ${reason}`,
      metadata: {
        targetUserId,
        targetRole: targetProfile.user_type,
        bannedBy: caller.id,
        reason,
      },
    });

    // Notify the banned user via email with clear Customer Service appeal path
    await fetch(`${supabaseUrl}/functions/v1/send-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: serviceRoleKey,
      },
      body: JSON.stringify({
        recipientUserId: targetUserId,
        to: targetProfile.email || undefined,
        replyTo: "ebeautyuniversal@gmail.com",
        template: "ACCOUNT_BANNED",
        data: {
          name: targetProfile.full_name || "there",
          reason,
        },
      }),
    }).catch(() => {});

    return jsonResponse({
      success: true,
      isBanned: true,
      bannedAt: nowIso,
      bannedReason: reason,
    });
  }

  // action === "unban"
  const { error: unbanErr } = await admin
    .from("profiles")
    .update({
      is_banned: false,
      banned_at: null,
      banned_reason: null,
      banned_by: null,
    })
    .eq("id", targetUserId);

  if (unbanErr) {
    return jsonResponse({ success: false, error: "Could not restore this account right now." }, 500);
  }

  await admin.auth.admin.updateUserById(targetUserId, { ban_duration: "none" }).catch(() => {});

  await admin.from("admin_alerts").insert({
    category: "account_restored",
    severity: "info",
    title: `Account restored: ${targetProfile.full_name || "User"}`,
    message: `${targetProfile.full_name || "User"} (${String(targetProfile.user_type || "customer")}) was unbanned by Admin.${reason ? ` Note: ${reason}` : ""}`,
    metadata: { targetUserId, restoredBy: caller.id, note: reason || null },
  });

  await fetch(`${supabaseUrl}/functions/v1/send-email`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
    },
    body: JSON.stringify({
      recipientUserId: targetUserId,
      to: targetProfile.email || undefined,
      replyTo: "ebeautyuniversal@gmail.com",
      template: "ACCOUNT_RESTORED",
      data: {
        name: targetProfile.full_name || "there",
        note: reason || undefined,
      },
    }),
  }).catch(() => {});

  return jsonResponse({ success: true, isBanned: false });
});
