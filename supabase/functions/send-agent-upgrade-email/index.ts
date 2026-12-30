import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  buildInternalFunctionHeaders,
  isServiceRoleBearer,
} from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const APP_URL = "https://www.everythingbeauty.app";
const LOGO_URL = `${APP_URL}/logo.jpg`;
const SUPPORT_REPLY_TO = "ebeautyuniversal@gmail.com";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function extractFriendlyArea(rawLocation?: string | null): string {
  if (!rawLocation || !rawLocation.trim()) return "Lagos";
  const cleaned = rawLocation.replace(/,\s*Nigeria$/i, "").trim();
  const parts = cleaned
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !/^no\.?\s*\d/i.test(p) && !/^\d/.test(p));
  if (parts.length === 0) return "Lagos";
  const rawTail = parts.slice(-2).join(", ");
  const chosen = rawTail.length <= 42 ? rawTail : parts[parts.length - 1] || "Lagos";
  return chosen.replace(/\b([a-z])([a-z]*)/g, (_m, first: string, rest: string) => `${first.toUpperCase()}${rest}`);
}

function formatNaturalList(items: string[]): string {
  if (items.length === 0) return "your profile details";
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

function renderUpgradeEmailHtml(opts: {
  displayName: string;
  areaLabel: string;
  alreadySaved: string;
  missingItems: Array<{ title: string; detail: string }>;
  authMethod: "google" | "email";
  userEmail: string;
  ctaUrl: string;
}): string {
  const heading = "Your Beauty Agent account is now active";
  const preheader = `Your Beauty Agent studio is now active — finish a few quick details so customers in ${opts.areaLabel} can find and book you.`;

  const checklistHtml = opts.missingItems
    .map((item, idx) => {
      const borderRule = idx < opts.missingItems.length - 1 ? "border-bottom:1px solid #EFEAF6;" : "";
      return `
        <tr>
          <td style="padding:12px 0;${borderRule}vertical-align:top;">
            <div style="font-size:14px;font-weight:700;color:#191421;line-height:1.4;">
              ${escapeHtml(item.title)}
            </div>
            <div style="font-size:13px;color:#5E586B;line-height:1.55;margin-top:3px;">
              ${escapeHtml(item.detail)}
            </div>
          </td>
        </tr>
      `;
    })
    .join("");

  const signInGuide =
    opts.authMethod === "google"
      ? `When you tap the button below, tick the agreement box and tap <strong>Sign in with Google</strong> using <strong>${escapeHtml(opts.userEmail)}</strong>. The link remembers your destination and will take you straight to your Beauty Agent profile editor.`
      : `When you tap the button below, your email (<strong>${escapeHtml(opts.userEmail)}</strong>) will already be filled in — just enter your password (or tap Forgot password if needed) and it will take you straight to your Beauty Agent profile editor.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(heading)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
  </style>
</head>
<body style="margin:0;padding:0;background:#FFFFFF;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#191421;-webkit-font-smoothing:antialiased;">
  <span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;">
    ${escapeHtml(preheader)}
  </span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFFFFF;">
    <tr>
      <td align="center" style="padding:32px 20px 44px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;">
          <tr>
            <td style="padding:0 0 24px;border-bottom:1px solid #EFEAF6;">
              <a href="${APP_URL}" style="text-decoration:none;display:inline-block;">
                <table role="presentation" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="vertical-align:middle;padding-right:12px;">
                      <img src="${LOGO_URL}"
                           alt="Everything Beauty"
                           width="36"
                           height="36"
                           style="display:block;width:36px;height:36px;border-radius:9999px;object-fit:cover;border:1px solid #EAE3F2;" />
                    </td>
                    <td style="vertical-align:middle;">
                      <span style="font-size:18px;font-weight:700;letter-spacing:-0.02em;color:#32104D;line-height:1.1;">
                        Everything Beauty
                      </span>
                    </td>
                  </tr>
                </table>
              </a>
            </td>
          </tr>

          <tr>
            <td style="padding:28px 0 12px;">
              <h1 style="margin:0;font-size:26px;line-height:1.25;font-weight:700;letter-spacing:-0.025em;color:#191421;">
                ${escapeHtml(heading)}
              </h1>
            </td>
          </tr>

          <tr>
            <td style="padding:4px 0 6px;font-size:15px;line-height:1.68;color:#3E3749;">
              <p style="margin:0 0 14px;">Hi ${escapeHtml(opts.displayName)},</p>
              <p style="margin:0 0 14px;">Thank you for joining Everything Beauty. We noticed your account was created under our customer signup option — our previous signup screen made the Beauty Agent option easy to miss, so our team has already switched your account to a <strong>Beauty Agent</strong> profile for you.</p>
              <p style="margin:0 0 16px;">Everything you already added (${escapeHtml(opts.alreadySaved)}) is safely saved, so you do not need to start over.</p>
              <div style="border-left:3px solid #6C35A6;padding:6px 0 6px 16px;margin:16px 0 18px;font-size:14px;line-height:1.6;color:#191421;">
                Complete Beauty Agent profiles with clear pricing and real photos of your work naturally stand out and attract more bookings from customers looking around <strong>${escapeHtml(opts.areaLabel)}</strong>.
              </div>
              <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#191421;">Just a few quick fields left to finish:</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 18px;border-top:1px solid #EFEAF6;border-bottom:1px solid #EFEAF6;">
                ${checklistHtml}
              </table>
              <p style="margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#5E586B;">${signInGuide}</p>
              <p style="margin:0;font-size:14px;line-height:1.6;color:#3E3749;">Warm regards,<br /><strong style="color:#191421;">Confidence &amp; the Everything Beauty Team</strong></p>
            </td>
          </tr>

          <tr>
            <td style="padding:24px 0 8px;">
              <a href="${escapeHtml(opts.ctaUrl)}"
                 style="display:inline-block;background:#6C35A6;color:#FFFFFF;text-decoration:none;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-weight:600;font-size:14px;line-height:1;padding:15px 30px;border-radius:9999px;">
                Complete Your Beauty Agent Profile
              </a>
            </td>
          </tr>

          <tr>
            <td style="padding:32px 0 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #EFEAF6;">
                <tr>
                  <td style="padding:20px 0 0;font-size:12.5px;line-height:1.65;color:#756C82;">
                    <div>Need help setting up your services, photos, or pricing? Simply reply to this email and our team will assist you directly.</div>
                    <div style="margin-top:8px;">
                      <a href="${APP_URL}" style="color:#32104D;text-decoration:none;font-weight:600;">everythingbeauty.app</a>
                      <span style="color:#C8BFD6;padding:0 8px;">·</span>
                      <a href="${APP_URL}/contact" style="color:#6E657A;text-decoration:none;font-weight:500;">Contact Support</a>
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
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
  const cronSecret = (Deno.env.get("MONITOR_CRON_SECRET") || "").trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration missing" }, 503);
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Strictly authorize via internal secret, service role, or verified Admin JWT
  const reqSecret = (req.headers.get("x-monitor-secret") || "").trim();
  let authorized =
    (cronSecret.length > 0 && reqSecret === cronSecret) ||
    isServiceRoleBearer(req, serviceRoleKey);

  if (!authorized && supabaseAnonKey) {
    const authHeader = req.headers.get("Authorization") || "";
    if (authHeader.startsWith("Bearer ")) {
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      if (userData?.user?.id) {
        const { data: callerProfile } = await admin
          .from("profiles")
          .select("user_type")
          .eq("id", userData.user.id)
          .maybeSingle();
        if (callerProfile?.user_type === "admin") {
          authorized = true;
        }
      }
    }
  }

  if (!authorized) {
    return jsonResponse({ success: false, error: "Unauthorized" }, 401);
  }

  try {
    const body = (await req.json()) as { userId?: string; dryRun?: boolean };
    const userId = String(body.userId || "").trim();
    if (!UUID_RE.test(userId)) {
      return jsonResponse({ success: false, error: "Valid userId UUID is required" }, 400);
    }

    const { data: profile, error: profileErr } = await admin
      .from("profiles")
      .select(
        "id, email, full_name, user_type, phone, location, specialization, years_exp, service_type, bio, avatar_url, banner_url, verification_status, slug"
      )
      .eq("id", userId)
      .maybeSingle();

    if (profileErr || !profile) {
      return jsonResponse({ success: false, error: "Profile not found" }, 404);
    }
    if (profile.user_type !== "agent") {
      return jsonResponse(
        { success: false, error: "Convert the account to user_type = 'agent' before sending this email" },
        409
      );
    }

    const { data: authLookup } = await admin.auth.admin.getUserById(userId);
    const authUser = authLookup?.user;
    const recipientEmail = (profile.email || authUser?.email || "").trim();
    if (!recipientEmail || !recipientEmail.includes("@")) {
      return jsonResponse({ success: false, error: "No valid email found for user" }, 400);
    }

    const provider = String(authUser?.app_metadata?.provider || "email").toLowerCase();
    const authMethod: "google" | "email" = provider === "google" ? "google" : "email";

    const { count: activeServicesCount } = await admin
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("agent_id", userId)
      .is("archived_at", null);

    const displayName = (profile.full_name || "there").trim();
    const areaLabel = extractFriendlyArea(profile.location);

    const savedParts: string[] = [];
    if (profile.full_name && profile.full_name.trim()) savedParts.push("your name");
    if (profile.phone && profile.phone.trim()) savedParts.push("phone number");
    if (profile.location && profile.location.trim()) savedParts.push("area");
    if (profile.avatar_url && profile.avatar_url.trim()) savedParts.push("profile photo");
    if (profile.banner_url && profile.banner_url.trim()) savedParts.push("studio cover photo");
    if (profile.bio && profile.bio.trim().length >= 10) savedParts.push("bio");
    const alreadySaved = formatNaturalList(savedParts);

    const missingItems: Array<{ title: string; detail: string }> = [];
    if (!profile.specialization?.trim() || Number(profile.years_exp || 0) <= 0) {
      missingItems.push({
        title: "Primary beauty category & years of experience",
        detail: `Helps customers searching for your exact craft around ${areaLabel} find you first.`,
      });
    }
    if (!profile.service_type?.trim()) {
      missingItems.push({
        title: "Where you work (Doorstep, Studio, or Both)",
        detail: "Lets customers know right away whether you travel to them, host at your studio, or both.",
      });
    }
    if (!profile.bio?.trim() || profile.bio.trim().length < 12) {
      missingItems.push({
        title: "Short studio bio",
        detail: "Introduces your style, hygiene standards, and what customers can expect when they book you.",
      });
    }
    if (!profile.banner_url?.trim()) {
      missingItems.push({
        title: "Studio cover photo (optional)",
        detail: "Gives your Beauty Agent page a clean, standout header when customers open your profile.",
      });
    }
    if ((activeServicesCount || 0) === 0) {
      missingItems.push({
        title: "Your services & clear pricing",
        detail: "Customers book much faster when they can see your prices alongside real photos of your work.",
      });
    }
    if (profile.verification_status !== "verified") {
      missingItems.push({
        title: "Quick ID verification",
        detail: "Unlocks your verified badge so customers across Lagos feel confident booking you.",
      });
    }

    const redirectTarget = "/agent/dashboard?tab=profile&complete=1";
    const ctaUrl =
      authMethod === "google"
        ? `${APP_URL}/auth?redirect=${encodeURIComponent(redirectTarget)}&hint=google`
        : `${APP_URL}/auth?redirect=${encodeURIComponent(redirectTarget)}&email=${encodeURIComponent(recipientEmail)}&hint=email`;

    const subject = "We switched your Everything Beauty account to a Beauty Agent profile";
    const html = renderUpgradeEmailHtml({
      displayName,
      areaLabel,
      alreadySaved,
      missingItems,
      authMethod,
      userEmail: recipientEmail,
      ctaUrl,
    });

    if (body.dryRun) {
      return jsonResponse({
        success: true,
        dryRun: true,
        recipientEmail,
        authMethod,
        areaLabel,
        alreadySaved,
        missingItems,
        ctaUrl,
        subject,
      });
    }

    const sendRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
      method: "POST",
      headers: buildInternalFunctionHeaders(serviceRoleKey),
      body: JSON.stringify({
        to: recipientEmail,
        subject,
        html,
        replyTo: SUPPORT_REPLY_TO,
      }),
    });

    const sendJson = (await sendRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!sendRes.ok || sendJson.success === false) {
      return jsonResponse(
        { success: false, error: "Email dispatch failed", detail: sendJson },
        sendRes.status >= 400 ? sendRes.status : 502
      );
    }

    await admin.from("admin_alerts").insert({
      category: "account_role_upgrade",
      severity: "info",
      title: `Beauty Agent upgrade email sent to ${displayName}`,
      message: `Switched ${displayName} (${recipientEmail}) from Customer to Beauty Agent and emailed their personalized ${authMethod === "google" ? "Google Sign-In" : "Email Sign-In"} completion link.`,
      metadata: {
        user_id: userId,
        recipient_email: recipientEmail,
        auth_method: authMethod,
        cta_url: ctaUrl,
        resend_response: sendJson.data || null,
      },
    });

    return jsonResponse({
      success: true,
      recipientEmail,
      displayName,
      authMethod,
      areaLabel,
      alreadySaved,
      missingCount: missingItems.length,
      ctaUrl,
      resend: sendJson.data || null,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to dispatch upgrade email";
    return jsonResponse({ success: false, error: message }, 500);
  }
});
