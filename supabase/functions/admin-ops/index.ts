import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { buildInternalFunctionHeaders, enforceRateLimit } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_BOOKING_STATUSES = new Set(["pending", "confirmed", "completed", "cancelled"]);
const VALID_VERIFICATION_STATUSES = new Set(["verified", "pending", "rejected"]);

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function isValidUuid(val: unknown): val is string {
  return typeof val === "string" && UUID_RE.test(val.trim());
}

/** Removes public Supabase Storage files (media / service_media buckets) cleanly. */
async function purgeStorageUrls(admin: SupabaseClient, urls: string[]): Promise<number> {
  const byBucket = new Map<string, string[]>();

  for (const rawUrl of urls) {
    if (!rawUrl || typeof rawUrl !== "string") continue;
    const cleaned = rawUrl.split("?")[0].trim();
    const match = cleaned.match(/\/storage\/v1\/object\/public\/([^/]+)\/(.+)$/i);
    if (!match) continue;
    const bucket = match[1];
    if (bucket !== "media" && bucket !== "service_media") continue;
    let objectPath = match[2];
    try {
      objectPath = decodeURIComponent(objectPath);
    } catch {
      // Keep original path if malformed percent-encoding
    }
    if (!objectPath) continue;
    const list = byBucket.get(bucket) || [];
    if (!list.includes(objectPath)) {
      list.push(objectPath);
      byBucket.set(bucket, list);
    }
  }

  let removed = 0;
  for (const [bucket, paths] of byBucket.entries()) {
    if (paths.length === 0) continue;
    try {
      const { data, error } = await admin.storage.from(bucket).remove(paths);
      if (!error) {
        removed += Array.isArray(data) ? data.length : paths.length;
      }
    } catch {
      // Non-fatal storage cleanup error
    }
  }
  return removed;
}

async function sendInternalEmail(
  supabaseUrl: string,
  serviceRoleKey: string,
  payload: Record<string, unknown>
): Promise<void> {
  try {
    await fetch(`${supabaseUrl}/functions/v1/send-email`, {
      method: "POST",
      headers: buildInternalFunctionHeaders(serviceRoleKey),
      body: JSON.stringify(payload),
    });
  } catch {
    // Email notification failure should not revert an already-committed admin operation
  }
}

type AdminOpsPayload =
  | {
      action: "update_service";
      serviceId: string;
      name: string;
      category: string;
      price: number;
      durationMins: number;
      description: string;
      features?: string[];
    }
  | {
      action: "delete_service";
      serviceId: string;
      reason?: string;
      notifyAgent?: boolean;
    }
  | {
      action: "update_booking_status";
      bookingId: string;
      nextStatus: "pending" | "confirmed" | "completed" | "cancelled";
      reason: string;
      unlockRefund?: boolean;
      notifyParties?: boolean;
    }
  | {
      action: "delete_review";
      reviewId: string;
      reason: string;
    }
  | {
      action: "update_user_profile";
      targetUserId: string;
      fullName: string;
      userType?: "customer" | "agent";
      location?: string;
      specialty?: string;
      phone?: string;
      bio?: string;
      yearsExp?: number;
      verificationStatus?: "verified" | "pending" | "rejected";
      notifyVerificationChange?: boolean;
    }
  | {
      action: "delete_user";
      targetUserId: string;
      reason: string;
    }
  | {
      action: "set_archive_state";
      entity: "service" | "profile" | "booking";
      id: string;
      archived: boolean;
      reason?: string;
    }
  | {
      action: "set_agent_verification";
      agentId: string;
      status: "verified" | "rejected";
      reason?: string;
    }
  | {
      action: "bulk_restore_archive";
      entity: "service" | "profile" | "booking";
    };

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ success: false, error: "Method not allowed." }, 405);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
    return jsonResponse({ success: false, error: "Server configuration incomplete." }, 503);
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
    .select("id, user_type, full_name")
    .eq("id", caller.id)
    .maybeSingle();

  if (String(callerProfile?.user_type || "").toLowerCase() !== "admin") {
    return jsonResponse({ success: false, error: "Admin permission required." }, 403);
  }

  // Operational rate limit ceiling per admin account
  const rlBlock = await enforceRateLimit({
    bucket: "admin_ops",
    identifier: caller.id,
    maxHits: 120,
    windowSeconds: 600,
    corsHeaders,
    adminClient: admin,
    message: "Too many admin changes in a short window. Pause briefly and try again.",
  });
  if (rlBlock) return rlBlock;

  let body: AdminOpsPayload;
  try {
    body = (await req.json()) as AdminOpsPayload;
  } catch {
    return jsonResponse({ success: false, error: "Invalid request payload." }, 400);
  }

  const nowIso = new Date().toISOString();

  // =========================================================================
  // 1. UPDATE SERVICE
  // =========================================================================
  if (body.action === "update_service") {
    if (!isValidUuid(body.serviceId)) {
      return jsonResponse({ success: false, error: "Valid service ID required." }, 400);
    }

    const name = typeof body.name === "string" ? body.name.trim().slice(0, 120) : "";
    const category = typeof body.category === "string" ? body.category.trim().slice(0, 80) : "";
    const description = typeof body.description === "string" ? body.description.trim().slice(0, 2000) : "";
    const price = Math.round(Number(body.price));
    const durationMins = Math.round(Number(body.durationMins));

    if (name.length < 3) {
      return jsonResponse({ success: false, error: "Service name must be at least 3 characters." }, 400);
    }
    if (!category) {
      return jsonResponse({ success: false, error: "Category is required." }, 400);
    }
    if (!Number.isFinite(price) || price < 500 || price > 5_000_000) {
      return jsonResponse({ success: false, error: "Price must be between ₦500 and ₦5,000,000." }, 400);
    }
    if (!Number.isFinite(durationMins) || durationMins < 15 || durationMins > 600) {
      return jsonResponse({ success: false, error: "Duration must be between 15 and 600 minutes." }, 400);
    }

    const updatePayload: Record<string, unknown> = {
      name,
      category,
      price,
      duration_mins: durationMins,
      description,
    };

    if (Array.isArray(body.features)) {
      updatePayload.features = body.features
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .map((f) => f.trim().slice(0, 100))
        .slice(0, 12);
    }

    const { data: updated, error: updateErr } = await admin
      .from("services")
      .update(updatePayload)
      .eq("id", body.serviceId)
      .select("id, agent_id, name, price")
      .maybeSingle();

    if (updateErr || !updated) {
      return jsonResponse(
        { success: false, error: updateErr?.message || "Could not update that service." },
        500
      );
    }

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "info",
      title: `Service edited by Admin: ${updated.name}`,
      message: `Updated "${updated.name}" to ₦${price.toLocaleString()} (${durationMins} mins · ${category}).`,
      agent_id: updated.agent_id || null,
      amount_ngn: price,
      metadata: {
        action: "update_service",
        serviceId: updated.id,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, serviceId: updated.id });
  }

  // =========================================================================
  // 2. DELETE SERVICE (+ STORAGE CLEANUP + OPTIONAL AGENT NOTIFICATION)
  // =========================================================================
  if (body.action === "delete_service") {
    if (!isValidUuid(body.serviceId)) {
      return jsonResponse({ success: false, error: "Valid service ID required." }, 400);
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";

    const { data: svc, error: fetchErr } = await admin
      .from("services")
      .select("id, name, agent_id, image_url, price")
      .eq("id", body.serviceId)
      .maybeSingle();

    if (fetchErr || !svc) {
      return jsonResponse({ success: false, error: "Service not found." }, 404);
    }

    const mediaUrls: string[] = Array.isArray(svc.image_url)
      ? svc.image_url.filter((u: unknown): u is string => typeof u === "string" && u.length > 0)
      : typeof svc.image_url === "string" && svc.image_url.trim()
        ? [svc.image_url.trim()]
        : [];

    const { error: delErr } = await admin.from("services").delete().eq("id", body.serviceId);
    if (delErr) {
      return jsonResponse({ success: false, error: "Could not delete this service right now." }, 500);
    }

    const cleanedFiles = mediaUrls.length > 0 ? await purgeStorageUrls(admin, mediaUrls) : 0;

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "warning",
      title: `Service removed: ${svc.name || "Untitled Service"}`,
      message: reason
        ? `Removed "${svc.name}" from the catalog. Reason: ${reason}`
        : `Removed "${svc.name}" from the catalog (${cleanedFiles} media file${cleanedFiles === 1 ? "" : "s"} cleaned).`,
      agent_id: svc.agent_id || null,
      amount_ngn: Number(svc.price || 0) || null,
      metadata: {
        action: "delete_service",
        serviceId: svc.id,
        cleanedFiles,
        reason: reason || null,
        adminId: caller.id,
      },
    });

    if (body.notifyAgent && svc.agent_id) {
      const { data: agentProf } = await admin
        .from("profiles")
        .select("full_name, email")
        .eq("id", svc.agent_id)
        .maybeSingle();

      if (agentProf?.email) {
        await sendInternalEmail(supabaseUrl, serviceRoleKey, {
          recipientUserId: svc.agent_id,
          to: agentProf.email,
          replyTo: "ebeautyuniversal@gmail.com",
          template: "ADMIN_DIRECT_NOTE",
          data: {
            agentName: agentProf.full_name || "Beauty Agent",
            subject: `Your service "${svc.name}" was removed`,
            message:
              reason ||
              `Your listing "${svc.name}" was removed by our moderation team. Please reply to this email if you have questions or would like to repost an updated version.`,
          },
        });
      }
    }

    return jsonResponse({ success: true, cleanedFiles });
  }

  // =========================================================================
  // 3. OVERRIDE BOOKING STATUS (+ OPTIONAL REFUND UNLOCK & AUDIT TIMELINE)
  // =========================================================================
  if (body.action === "update_booking_status") {
    if (!isValidUuid(body.bookingId)) {
      return jsonResponse({ success: false, error: "Valid booking ID required." }, 400);
    }

    const nextStatus = String(body.nextStatus || "").toLowerCase();
    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";

    if (!VALID_BOOKING_STATUSES.has(nextStatus)) {
      return jsonResponse({ success: false, error: "Invalid booking status." }, 400);
    }
    if (reason.length < 6) {
      return jsonResponse(
        { success: false, error: "Provide a brief reason for changing this booking (at least 6 characters)." },
        400
      );
    }

    const { data: booking, error: bkErr } = await admin
      .from("bookings")
      .select(`
        id,
        status,
        payment_status,
        customer_id,
        agent_id,
        total_amount,
        amount_paid_kobo,
        accepted_at,
        completed_at,
        service:service_id ( name ),
        customer:customer_id ( full_name, email ),
        agent:agent_id ( full_name, email )
      `)
      .eq("id", body.bookingId)
      .maybeSingle();

    if (bkErr || !booking) {
      return jsonResponse({ success: false, error: "Booking not found." }, 404);
    }

    const prevStatus = String(booking.status || "pending").toLowerCase();
    const prevPayment = String(booking.payment_status || "unpaid").toLowerCase();
    const shouldUnlockRefund =
      nextStatus === "cancelled" && Boolean(body.unlockRefund) && prevPayment === "paid";

    const patch: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === "confirmed" && !booking.accepted_at) {
      patch.accepted_at = nowIso;
    }
    if (nextStatus === "completed") {
      patch.completed_at = nowIso;
    }
    if (shouldUnlockRefund) {
      patch.payment_status = "refund_pending";
    }

    const { error: updateErr } = await admin
      .from("bookings")
      .update(patch)
      .eq("id", booking.id);

    if (updateErr) {
      return jsonResponse({ success: false, error: "Could not update booking status right now." }, 500);
    }

    const shortCode = `EB-${String(booking.id).slice(0, 8).toUpperCase()}`;
    const serviceObj = Array.isArray(booking.service) ? booking.service[0] : booking.service;
    const customerObj = Array.isArray(booking.customer) ? booking.customer[0] : booking.customer;
    const agentObj = Array.isArray(booking.agent) ? booking.agent[0] : booking.agent;
    const amountNgn =
      typeof booking.amount_paid_kobo === "number" && booking.amount_paid_kobo > 0
        ? Math.round(booking.amount_paid_kobo / 100)
        : Math.round(Number(booking.total_amount || 0));

    await admin.from("booking_lifecycle_events").insert({
      booking_id: booking.id,
      event_type: shouldUnlockRefund ? "admin_cancelled_refund_unlocked" : "admin_status_override",
      actor_id: caller.id,
      actor_role: "ADMIN",
      details: {
        previous_status: prevStatus,
        next_status: nextStatus,
        unlock_refund: shouldUnlockRefund,
        reason,
      },
    });

    await admin.from("admin_alerts").insert({
      category: shouldUnlockRefund ? "refund_unlocked" : "dispute",
      severity: nextStatus === "cancelled" ? "warning" : "info",
      title: `Booking ${shortCode} marked ${nextStatus} by Admin`,
      message: `${serviceObj?.name || "Service"} (${customerObj?.full_name || "Customer"} with ${agentObj?.full_name || "Beauty Agent"}) changed from ${prevStatus} to ${nextStatus}.${shouldUnlockRefund ? " Customer refund unlocked." : ""} Reason: ${reason}`,
      booking_id: booking.id,
      agent_id: booking.agent_id || null,
      customer_id: booking.customer_id || null,
      amount_ngn: amountNgn || null,
      metadata: {
        action: "update_booking_status",
        shortCode,
        previousStatus: prevStatus,
        nextStatus,
        unlockRefund: shouldUnlockRefund,
        reason,
        adminId: caller.id,
      },
    });

    if (body.notifyParties !== false) {
      const statusLabel = nextStatus.charAt(0).toUpperCase() + nextStatus.slice(1);
      if (customerObj?.email) {
        await sendInternalEmail(supabaseUrl, serviceRoleKey, {
          recipientUserId: booking.customer_id,
          to: customerObj.email,
          replyTo: "ebeautyuniversal@gmail.com",
          template: "ADMIN_DIRECT_NOTE",
          data: {
            agentName: customerObj.full_name || "there",
            subject: `Update on booking ${shortCode} (${statusLabel})`,
            message: `Our team updated your booking ${shortCode} for ${serviceObj?.name || "your beauty service"} to ${statusLabel}. Note: ${reason}${shouldUnlockRefund ? " Your refund has been unlocked — open your dashboard to claim it anytime." : ""}`,
          },
        });
      }
      if (agentObj?.email) {
        await sendInternalEmail(supabaseUrl, serviceRoleKey, {
          recipientUserId: booking.agent_id,
          to: agentObj.email,
          replyTo: "ebeautyuniversal@gmail.com",
          template: "ADMIN_DIRECT_NOTE",
          data: {
            agentName: agentObj.full_name || "Beauty Agent",
            subject: `Update on booking ${shortCode} (${statusLabel})`,
            message: `Our team updated booking ${shortCode} for ${serviceObj?.name || "your service"} to ${statusLabel}. Note: ${reason}`,
          },
        });
      }
    }

    return jsonResponse({
      success: true,
      bookingId: booking.id,
      status: nextStatus,
      paymentStatus: shouldUnlockRefund ? "refund_pending" : prevPayment,
    });
  }

  // =========================================================================
  // 4. DELETE REVIEW (SPAM / ABUSE MODERATION)
  // =========================================================================
  if (body.action === "delete_review") {
    if (!isValidUuid(body.reviewId)) {
      return jsonResponse({ success: false, error: "Valid review ID required." }, 400);
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
    if (reason.length < 6) {
      return jsonResponse(
        { success: false, error: "Provide a short reason for removing this review." },
        400
      );
    }

    const { data: rev, error: revErr } = await admin
      .from("reviews")
      .select("id, service_id, customer_id, rating, comment")
      .eq("id", body.reviewId)
      .maybeSingle();

    if (revErr || !rev) {
      return jsonResponse({ success: false, error: "Review not found." }, 404);
    }

    const { error: delErr } = await admin.from("reviews").delete().eq("id", rev.id);
    if (delErr) {
      return jsonResponse({ success: false, error: "Could not delete this review right now." }, 500);
    }

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "warning",
      title: `Review removed (${rev.rating}-star)`,
      message: `Deleted review "${String(rev.comment || "").slice(0, 140)}". Reason: ${reason}`,
      customer_id: rev.customer_id || null,
      metadata: {
        action: "delete_review",
        reviewId: rev.id,
        serviceId: rev.service_id,
        rating: rev.rating,
        reason,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, reviewId: rev.id });
  }

  // =========================================================================
  // 5. UPDATE USER / BEAUTY AGENT PROFILE & VERIFICATION STATUS
  // =========================================================================
  if (body.action === "update_user_profile") {
    if (!isValidUuid(body.targetUserId)) {
      return jsonResponse({ success: false, error: "Valid user ID required." }, 400);
    }

    const { data: target, error: targetErr } = await admin
      .from("profiles")
      .select("id, full_name, email, user_type, verification_status")
      .eq("id", body.targetUserId)
      .maybeSingle();

    if (targetErr || !target) {
      return jsonResponse({ success: false, error: "User profile not found." }, 404);
    }

    if (String(target.user_type || "").toLowerCase() === "admin") {
      return jsonResponse({ success: false, error: "Admin accounts cannot be edited here." }, 400);
    }

    const fullName = typeof body.fullName === "string" ? body.fullName.trim().slice(0, 100) : "";
    if (fullName.length < 2) {
      return jsonResponse({ success: false, error: "Full name must be at least 2 characters." }, 400);
    }

    const patch: Record<string, unknown> = { full_name: fullName };
    if (typeof body.location === "string") patch.location = body.location.trim().slice(0, 160);
    if (typeof body.phone === "string") patch.phone = body.phone.trim().slice(0, 25);
    if (typeof body.bio === "string") patch.bio = body.bio.trim().slice(0, 600);
    if (typeof body.specialty === "string") patch.specialization = body.specialty.trim().slice(0, 100);
    if (typeof body.yearsExp === "number" && Number.isFinite(body.yearsExp)) {
      patch.years_exp = Math.max(0, Math.min(60, Math.round(body.yearsExp)));
    }

    const prevRole = String(target.user_type || "customer").toLowerCase();
    const requestedRole =
      body.userType === "agent" || body.userType === "customer" ? body.userType : undefined;
    const effectiveRole = requestedRole || prevRole;
    const isAgent = effectiveRole === "agent";

    if (requestedRole && requestedRole !== prevRole) {
      patch.user_type = requestedRole;
    }

    const nextVerification =
      isAgent && typeof body.verificationStatus === "string" && VALID_VERIFICATION_STATUSES.has(body.verificationStatus)
        ? body.verificationStatus
        : requestedRole === "agent" && prevRole !== "agent"
          ? "pending"
          : undefined;

    if (nextVerification) {
      patch.verification_status = nextVerification;
    } else if (requestedRole === "customer" && prevRole === "agent") {
      patch.verification_status = "verified";
    }

    const { error: updErr } = await admin
      .from("profiles")
      .update(patch)
      .eq("id", target.id);

    if (updErr) {
      return jsonResponse({ success: false, error: "Could not save profile changes right now." }, 500);
    }

    const prevVerification = String(target.verification_status || "pending").toLowerCase();
    if (nextVerification && nextVerification !== prevVerification) {
      if (nextVerification === "verified" || nextVerification === "rejected") {
        await admin
          .from("specialist_verifications")
          .update({
            status: nextVerification === "verified" ? "approved" : "rejected",
            reviewed_at: nowIso,
            reviewed_by: caller.id,
          })
          .eq("agent_id", target.id);

        if (body.notifyVerificationChange !== false && target.email) {
          await sendInternalEmail(supabaseUrl, serviceRoleKey, {
            recipientUserId: target.id,
            to: target.email,
            template: nextVerification === "verified" ? "AGENT_VERIFIED" : "AGENT_REJECTED",
            data: {
              agentName: fullName,
              reason:
                nextVerification === "rejected"
                  ? "Your verification status was updated by our team. Check your studio dashboard for details."
                  : undefined,
            },
          });
        }
      }
    }

    const roleChangeNote =
      requestedRole && requestedRole !== prevRole
        ? ` (role switched: ${prevRole} -> ${requestedRole})`
        : "";

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "info",
      title: `Profile updated by Admin: ${fullName}`,
      message: `Updated ${isAgent ? "Beauty Agent" : "Customer"} profile details${roleChangeNote}${nextVerification && nextVerification !== prevVerification ? ` (verification: ${prevVerification} -> ${nextVerification})` : ""}.`,
      agent_id: isAgent ? target.id : null,
      customer_id: !isAgent ? target.id : null,
      metadata: {
        action: "update_user_profile",
        targetUserId: target.id,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, targetUserId: target.id });
  }

  // =========================================================================
  // 6. DELETE ACCOUNT (SAFE TEST / SPAM CLEANUP WITH ACTIVE ESCROW LOCK)
  // =========================================================================
  if (body.action === "delete_user") {
    if (!isValidUuid(body.targetUserId)) {
      return jsonResponse({ success: false, error: "Valid user ID required." }, 400);
    }

    if (body.targetUserId === caller.id) {
      return jsonResponse({ success: false, error: "You cannot delete your own admin account." }, 400);
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 400) : "";
    if (reason.length < 6) {
      return jsonResponse(
        { success: false, error: "Provide a clear reason for deleting this account (at least 6 characters)." },
        400
      );
    }

    const { data: target, error: targetErr } = await admin
      .from("profiles")
      .select("id, full_name, email, user_type, avatar_url, banner_url")
      .eq("id", body.targetUserId)
      .maybeSingle();

    if (targetErr || !target) {
      return jsonResponse({ success: false, error: "Account not found." }, 404);
    }

    if (String(target.user_type || "").toLowerCase() === "admin") {
      return jsonResponse({ success: false, error: "Admin accounts cannot be deleted from here." }, 400);
    }

    // Financial safety check: block deleting anyone with active paid bookings in escrow
    const { data: activePaid } = await admin
      .from("bookings")
      .select("id")
      .or(`customer_id.eq.${target.id},agent_id.eq.${target.id}`)
      .eq("payment_status", "paid")
      .in("status", ["pending", "confirmed"])
      .limit(1);

    if (activePaid && activePaid.length > 0) {
      return jsonResponse(
        {
          success: false,
          error:
            "This account has active paid bookings in escrow. Complete or refund those bookings before deleting the account.",
        },
        400
      );
    }

    // Collect media URLs from services + profile to clean storage
    const mediaUrls: string[] = [];
    if (typeof target.avatar_url === "string" && target.avatar_url) mediaUrls.push(target.avatar_url);
    if (typeof target.banner_url === "string" && target.banner_url) mediaUrls.push(target.banner_url);

    const { data: agentServices } = await admin
      .from("services")
      .select("id, image_url")
      .eq("agent_id", target.id);

    for (const s of agentServices || []) {
      if (Array.isArray(s.image_url)) {
        for (const u of s.image_url) {
          if (typeof u === "string" && u) mediaUrls.push(u);
        }
      } else if (typeof s.image_url === "string" && s.image_url) {
        mediaUrls.push(s.image_url);
      }
    }

    await admin.from("services").delete().eq("agent_id", target.id);
    const cleanedFiles = mediaUrls.length > 0 ? await purgeStorageUrls(admin, mediaUrls) : 0;

    // Delete auth user (cascades or paired with profile delete)
    const { error: authDelErr } = await admin.auth.admin.deleteUser(target.id);
    await admin.from("profiles").delete().eq("id", target.id);

    if (authDelErr) {
      console.warn("admin.auth.admin.deleteUser warning:", authDelErr.message);
    }

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "urgent",
      title: `Account deleted by Admin: ${target.full_name || target.email || "User"}`,
      message: `Deleted ${String(target.user_type || "customer")} account (${target.email || target.id}) and cleaned ${cleanedFiles} media files. Reason: ${reason}`,
      metadata: {
        action: "delete_user",
        deletedUserId: target.id,
        deletedEmail: target.email || null,
        deletedRole: target.user_type || null,
        cleanedFiles,
        reason,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, cleanedFiles });
  }

  // =========================================================================
  // 7. REVERSIBLE ARCHIVE / RESTORE (SINGLE SERVICE, ACCOUNT, OR BOOKING)
  // =========================================================================
  if (body.action === "set_archive_state") {
    if (!isValidUuid(body.id)) {
      return jsonResponse({ success: false, error: "Valid record ID required." }, 400);
    }

    const entity = body.entity;
    if (entity !== "service" && entity !== "profile" && entity !== "booking") {
      return jsonResponse({ success: false, error: "Unsupported archive entity." }, 400);
    }

    const nextArchivedAt = body.archived ? nowIso : null;
    const tableName = entity === "service" ? "services" : entity === "profile" ? "profiles" : "bookings";

    if (entity === "profile") {
      if (body.id === caller.id) {
        return jsonResponse({ success: false, error: "You cannot archive your own admin account." }, 400);
      }
      const { data: targetProfile } = await admin
        .from("profiles")
        .select("id, full_name, email, user_type")
        .eq("id", body.id)
        .maybeSingle();

      if (!targetProfile) {
        return jsonResponse({ success: false, error: "Account not found." }, 404);
      }
      if (String(targetProfile.user_type || "").toLowerCase() === "admin") {
        return jsonResponse({ success: false, error: "Admin accounts cannot be archived." }, 400);
      }
    }

    const { error: archErr } = await admin
      .from(tableName)
      .update({ archived_at: nextArchivedAt })
      .eq("id", body.id);

    if (archErr) {
      return jsonResponse(
        { success: false, error: "Could not update archive status right now." },
        500
      );
    }

    const actionWord = body.archived ? "Archived" : "Restored";
    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "info",
      title: `${actionWord} ${entity} (${body.id.slice(0, 8).toUpperCase()})`,
      message: body.reason
        ? `${actionWord} ${entity} record. Note: ${body.reason.trim().slice(0, 200)}`
        : `${actionWord} ${entity} record from Admin Archive Vault.`,
      metadata: {
        action: "set_archive_state",
        entity,
        id: body.id,
        archived: body.archived,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, entity, id: body.id, archived: body.archived });
  }

  // =========================================================================
  // 8. BULK RESTORE ARCHIVED CATEGORY
  // =========================================================================
  if (body.action === "bulk_restore_archive") {
    const entity = body.entity;
    if (entity !== "service" && entity !== "profile" && entity !== "booking") {
      return jsonResponse({ success: false, error: "Unsupported archive entity." }, 400);
    }

    const tableName = entity === "service" ? "services" : entity === "profile" ? "profiles" : "bookings";
    const { data: restoredRows, error: bulkErr } = await admin
      .from(tableName)
      .update({ archived_at: null })
      .not("archived_at", "is", null)
      .select("id");

    if (bulkErr) {
      return jsonResponse({ success: false, error: "Could not restore archived items right now." }, 500);
    }

    const restoredCount = Array.isArray(restoredRows) ? restoredRows.length : 0;

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: "info",
      title: `Restored ${restoredCount} archived ${entity}${restoredCount === 1 ? "" : "s"}`,
      message: `Bulk-restored ${restoredCount} ${entity} record${restoredCount === 1 ? "" : "s"} from Admin Archive Vault.`,
      metadata: {
        action: "bulk_restore_archive",
        entity,
        restoredCount,
        adminId: caller.id,
      },
    });

    return jsonResponse({ success: true, entity, restoredCount });
  }

  // =========================================================================
  // 9. VERIFY / DECLINE BEAUTY AGENT (ATOMIC SERVER-SIDE)
  // =========================================================================
  if (body.action === "set_agent_verification") {
    if (!isValidUuid(body.agentId)) {
      return jsonResponse({ success: false, error: "Valid Beauty Agent ID required." }, 400);
    }
    const nextStatus = body.status === "verified" || body.status === "rejected" ? body.status : null;
    if (!nextStatus) {
      return jsonResponse({ success: false, error: "Verification status must be verified or rejected." }, 400);
    }

    const reason = typeof body.reason === "string" ? body.reason.trim().slice(0, 500) : "";
    if (nextStatus === "rejected" && reason.length < 10) {
      return jsonResponse(
        { success: false, error: "Provide a brief reason (at least 10 characters) when declining verification." },
        400
      );
    }

    const { data: target, error: targetErr } = await admin
      .from("profiles")
      .select("id, full_name, email, user_type, verification_status")
      .eq("id", body.agentId)
      .maybeSingle();

    if (targetErr || !target) {
      return jsonResponse({ success: false, error: "Beauty Agent account not found." }, 404);
    }

    const { data: updatedRows, error: updErr } = await admin
      .from("profiles")
      .update({
        verification_status: nextStatus,
        updated_at: nowIso,
      })
      .eq("id", target.id)
      .select("id, verification_status");

    if (updErr || !Array.isArray(updatedRows) || updatedRows.length === 0 || updatedRows[0]?.verification_status !== nextStatus) {
      return jsonResponse(
        { success: false, error: "Could not save verification status right now. Please try again." },
        500
      );
    }

    // Sync specialist_verifications record if one exists
    await admin
      .from("specialist_verifications")
      .update({
        status: nextStatus === "verified" ? "approved" : "rejected",
        admin_notes: nextStatus === "rejected" ? reason : "Approved via Admin Verification",
        reviewed_at: nowIso,
        reviewed_by: caller.id,
        updated_at: nowIso,
      })
      .eq("agent_id", target.id);

    await admin.from("admin_alerts").insert({
      category: "system",
      severity: nextStatus === "verified" ? "info" : "warning",
      title:
        nextStatus === "verified"
          ? `Beauty Agent verified: ${target.full_name || "Beauty Agent"}`
          : `Verification declined: ${target.full_name || "Beauty Agent"}`,
      message:
        nextStatus === "verified"
          ? `${target.full_name || "Beauty Agent"} was approved and now shows as verified across Everything Beauty.`
          : `${target.full_name || "Beauty Agent"} verification was declined. Reason: ${reason}`,
      agent_id: target.id,
      metadata: {
        action: "set_agent_verification",
        status: nextStatus,
        reason: reason || null,
        adminId: caller.id,
      },
    });

    let emailSent = false;
    try {
      const emailRes = await fetch(`${supabaseUrl}/functions/v1/send-email`, {
        method: "POST",
        headers: buildInternalFunctionHeaders(serviceRoleKey),
        body: JSON.stringify({
          recipientUserId: target.id,
          to: target.email || undefined,
          replyTo: "ebeautyuniversal@gmail.com",
          template: nextStatus === "verified" ? "AGENT_VERIFIED" : "AGENT_REJECTED",
          data: {
            agentName: target.full_name || "Beauty Agent",
            ...(nextStatus === "rejected" ? { reason } : {}),
          },
        }),
      });
      emailSent = emailRes.ok;
    } catch {
      emailSent = false;
    }

    return jsonResponse({
      success: true,
      agentId: target.id,
      verificationStatus: nextStatus,
      emailSent,
    });
  }

  return jsonResponse({ success: false, error: "Unsupported admin action." }, 400);
});
