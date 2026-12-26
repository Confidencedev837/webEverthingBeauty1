import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  consumeRateLimit,
  extractClientIp,
  hashIdentifier,
  isServiceRoleBearer,
} from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

/** Wait 12 seconds on the server so active live-chat readers aren't spammed, then email immediately if still unread. */
const UNREAD_GRACE_MS = 12_000;
/** Per-thread recipient email cooldown (2 minutes) so 4 quick consecutive messages send 1 crisp alert instead of 4. */
const THREAD_COOLDOWN_MS = 2 * 60 * 1000;
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i;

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
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(JSON.stringify({ success: false, error: "Server credentials missing" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json().catch(() => ({}));
    const messageId = typeof body?.messageId === "string" ? body.messageId.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(messageId)) {
      return new Response(JSON.stringify({ success: false, error: "Valid messageId required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Hold for 12 seconds so if the recipient already has the chat open, read_at gets stamped and no email fires
    await new Promise((resolve) => setTimeout(resolve, UNREAD_GRACE_MS));

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (!isServiceRoleBearer(req, serviceRoleKey)) {
      const ipHash = await hashIdentifier(`chat_notify:${extractClientIp(req)}`);
      const limit = await consumeRateLimit({
        bucket: "chat:notify:ip:5m",
        identifier: ipHash,
        maxHits: 25,
        windowSeconds: 300,
        adminClient: admin,
      });
      if (!limit.allowed) {
        return new Response(JSON.stringify({ success: true, skipped: "rate_limited" }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const { data: msg, error: msgErr } = await admin
      .from("chat_messages")
      .select(`
        id,
        thread_id,
        booking_id,
        service_id,
        sender_id,
        sender_role,
        sender_name,
        message_type,
        message,
        read_at
      `)
      .eq("id", messageId)
      .maybeSingle();

    if (msgErr || !msg || msg.message_type !== "user") {
      return new Response(JSON.stringify({ success: true, skipped: "not_found_or_system" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Recipient already read the message inside those 12 seconds -> skip email!
    if (msg.read_at) {
      return new Response(JSON.stringify({ success: true, skipped: "already_read" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: thread } = await admin
      .from("chat_threads")
      .select(`
        id,
        customer_id,
        agent_id,
        last_service_id,
        last_booking_id,
        last_customer_notified_at,
        last_agent_notified_at,
        customer:customer_id ( full_name, avatar_url ),
        agent:agent_id ( full_name, avatar_url ),
        service:last_service_id ( name, image_url )
      `)
      .eq("id", msg.thread_id)
      .maybeSingle();

    if (!thread) {
      return new Response(JSON.stringify({ success: true, skipped: "thread_not_found" }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const recipientIsAgent = msg.sender_id === thread.customer_id;
    const recipientUserId = recipientIsAgent ? thread.agent_id : thread.customer_id;
    const recipientRole = recipientIsAgent ? "AGENT" : "CUSTOMER";
    const lastNotifiedIso = recipientIsAgent
      ? thread.last_agent_notified_at
      : thread.last_customer_notified_at;

    if (lastNotifiedIso) {
      const elapsed = Date.now() - new Date(lastNotifiedIso).getTime();
      if (Number.isFinite(elapsed) && elapsed < THREAD_COOLDOWN_MS) {
        return new Response(JSON.stringify({ success: true, skipped: "cooldown_active" }), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    const customerProfile = Array.isArray(thread.customer) ? thread.customer[0] : thread.customer;
    const agentProfile = Array.isArray(thread.agent) ? thread.agent[0] : thread.agent;
    const serviceRow = Array.isArray(thread.service) ? thread.service[0] : thread.service;

    const recipientName = recipientIsAgent
      ? agentProfile?.full_name || "Beauty Agent"
      : customerProfile?.full_name || "there";
    const senderName =
      msg.sender_name ||
      (recipientIsAgent ? customerProfile?.full_name || "A customer" : agentProfile?.full_name || "Your beauty agent");
    const senderAvatar = recipientIsAgent
      ? customerProfile?.avatar_url
      : agentProfile?.avatar_url;

    // Stamp cooldown timestamp before sending so concurrent bursts don't double-email
    const nowIso = new Date().toISOString();
    await admin
      .from("chat_threads")
      .update(
        recipientIsAgent
          ? { last_agent_notified_at: nowIso }
          : { last_customer_notified_at: nowIso }
      )
      .eq("id", thread.id);

    const sendEmailUrl = `${supabaseUrl}/functions/v1/send-email`;
    const emailRes = await fetch(sendEmailUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceRoleKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        recipientUserId,
        template: "CHAT_UNREAD_ALERT",
        data: {
          recipientRole,
          recipientName,
          senderName,
          senderAvatar,
          serviceName: serviceRow?.name || undefined,
          serviceImage: pickStaticServiceImage(serviceRow?.image_url),
          isPreBooking: !msg.booking_id && !thread.last_booking_id,
          messagePreview: String(msg.message || "").slice(0, 280),
        },
      }),
    });

    return new Response(
      JSON.stringify({ success: emailRes.ok, notifiedUserId: recipientUserId }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("notify-unread-chat error:", err);
    return new Response(
      JSON.stringify({ success: false, error: err instanceof Error ? err.message : "Failed" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
