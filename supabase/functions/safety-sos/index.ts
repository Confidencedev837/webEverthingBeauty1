import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { enforceRateLimit } from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const ADMIN_EMAIL = "ebeautyuniversal@gmail.com";

type SafetyActionMode =
  | "sos_emergency"
  | "unsafe_arrival"
  | "unsafe_decline"
  | "verification_submitted";

interface SafetyPayload {
  mode?: SafetyActionMode;
  bookingId?: string;
  lat?: number | null;
  lng?: number | null;
  notes?: string;
}

const VENUE_LABELS: Record<string, string> = {
  private_home: "Private Home",
  residential_estate: "Residential Estate",
  hotel_shortlet: "Hotel or Shortlet",
  public_space: "Public / Open Space",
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

    if (!supabaseUrl || !supabaseAnonKey || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Server configuration incomplete." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const authHeader = req.headers.get("Authorization") || "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(
        JSON.stringify({ success: false, error: "Please sign in to continue." }),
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

    const body = (await req.json().catch(() => ({}))) as SafetyPayload;
    const mode: SafetyActionMode = body.mode || "sos_emergency";
    const lat = typeof body.lat === "number" && Number.isFinite(body.lat) ? body.lat : null;
    const lng = typeof body.lng === "number" && Number.isFinite(body.lng) ? body.lng : null;
    const notes = typeof body.notes === "string" ? body.notes.trim().slice(0, 600) : "";

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const limitedSafety = await enforceRateLimit({
      bucket: `safety:${mode}:user:10m`,
      identifier: caller.id,
      maxHits: 6,
      windowSeconds: 600,
      message: "Your safety alert has already been sent. Our team is reviewing it — if you are in immediate danger, call 112 or 767.",
      corsHeaders,
      adminClient: admin,
    });
    if (limitedSafety) return limitedSafety;

    // MODE A: Specialist submitted private ID + selfie + guarantor for Admin Verification
    if (mode === "verification_submitted") {
      const { data: prof } = await admin
        .from("profiles")
        .select("full_name, phone, location, emergency_contact_name, emergency_contact_phone")
        .eq("id", caller.id)
        .maybeSingle();

      const { data: ver } = await admin
        .from("specialist_verifications")
        .select("id_type, guarantor_name, guarantor_phone, guarantor_relationship, submitted_at")
        .eq("agent_id", caller.id)
        .maybeSingle();

      const name = String(prof?.full_name || "A beauty agent");
      const title = `Identity & guarantor submitted — ${name}`;
      const message = `${name} submitted their government ID (${ver?.id_type || "ID"}), live selfie, emergency contact, and guarantor (${ver?.guarantor_name || "provided"}) for review.`;

      await admin.from("admin_alerts").insert({
        category: "verification_submitted",
        severity: "info",
        title,
        message,
        agent_id: caller.id,
        metadata: {
          specialistName: name,
          guarantorName: ver?.guarantor_name || null,
          guarantorPhone: ver?.guarantor_phone || null,
        },
      });

      await fetch(`${supabaseUrl}/functions/v1/send-email`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${serviceRoleKey}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          to: ADMIN_EMAIL,
          template: "ADMIN_ALERT",
          data: {
            category: "verification_submitted",
            categoryLabel: "Beauty Agent safety verification",
            severity: "info",
            title,
            message,
            agentName: name,
            extraNote: `Guarantor: ${ver?.guarantor_name || "—"} (${ver?.guarantor_phone || "—"}) · Review ID & selfie in Verification tab`,
          },
        }),
      }).catch(() => {});

      return new Response(JSON.stringify({ success: true }), {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // MODES B, C, D: Booking-scoped SOS / Unsafe Arrival / Unsafe Decline
    const bookingId = typeof body.bookingId === "string" ? body.bookingId.trim() : "";
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(bookingId)) {
      return new Response(
        JSON.stringify({ success: false, error: "Valid booking ID is required." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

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
        address,
        address_type,
        booking_city,
        booking_lat,
        booking_lng,
        total_amount,
        amount_paid_kobo,
        payment_status,
        payment_reference,
        arrived_at,
        service:service_id ( name ),
        customer:customer_id ( full_name, phone, email, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship ),
        agent:agent_id ( full_name, phone, email, emergency_contact_name, emergency_contact_phone, emergency_contact_relationship )
      `)
      .eq("id", bookingId)
      .maybeSingle();

    if (bookingErr || !booking) {
      return new Response(
        JSON.stringify({ success: false, error: "Booking not found." }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const isAgent = caller.id === booking.agent_id;
    const isCustomer = caller.id === booking.customer_id;
    if (!isAgent && !isCustomer) {
      return new Response(
        JSON.stringify({ success: false, error: "Not authorized for this booking." }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const serviceObj = Array.isArray(booking.service) ? booking.service[0] : booking.service;
    const customerObj = Array.isArray(booking.customer) ? booking.customer[0] : booking.customer;
    const agentObj = Array.isArray(booking.agent) ? booking.agent[0] : booking.agent;

    const { data: guarantorRow } = await admin
      .from("specialist_verifications")
      .select("guarantor_name, guarantor_phone, guarantor_relationship, guarantor_address")
      .eq("agent_id", booking.agent_id)
      .maybeSingle();

    const reporterRole = isAgent ? "AGENT" : "CUSTOMER";
    const reporterName = isAgent
      ? String(agentObj?.full_name || "Beauty Agent")
      : String(customerObj?.full_name || "Customer");
    const reporterPhone = isAgent
      ? String(agentObj?.phone || "Not on file")
      : String(customerObj?.phone || "Not on file");
    const reporterEmergency = isAgent
      ? `${agentObj?.emergency_contact_name || "None"} (${agentObj?.emergency_contact_phone || "—"})`
      : `${customerObj?.emergency_contact_name || "None"} (${customerObj?.emergency_contact_phone || "—"})`;

    const otherName = isAgent
      ? String(customerObj?.full_name || "Customer")
      : String(agentObj?.full_name || "Beauty Agent");
    const otherPhone = isAgent
      ? String(customerObj?.phone || "Not on file")
      : String(agentObj?.phone || "Not on file");

    const shortCode = `EB-${booking.id.slice(0, 8).toUpperCase()}`;
    const resolvedLat = lat ?? (typeof booking.booking_lat === "number" ? booking.booking_lat : null);
    const resolvedLng = lng ?? (typeof booking.booking_lng === "number" ? booking.booking_lng : null);
    const mapsUrl =
      resolvedLat !== null && resolvedLng !== null
        ? `https://www.google.com/maps?q=${resolvedLat},${resolvedLng}`
        : booking.address
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(booking.address)}`
          : "";

    const venueLabel = VENUE_LABELS[String(booking.address_type || "private_home")] || "Private Home";
    const serviceName = String(serviceObj?.name || "Beauty Service");
    const amountNgn = Math.round(
      (typeof booking.amount_paid_kobo === "number" && booking.amount_paid_kobo > 0
        ? booking.amount_paid_kobo
        : Number(booking.total_amount || 0) * 100) / 100
    );

    const dossier = {
      shortCode,
      mode,
      reporterRole,
      reporterName,
      reporterPhone,
      reporterEmergency,
      otherName,
      otherPhone,
      serviceName,
      address: booking.address || "Not provided",
      venueLabel,
      bookingCity: booking.booking_city || "Lagos/Ibadan",
      mapsUrl,
      lat: resolvedLat,
      lng: resolvedLng,
      paymentReference: booking.payment_reference || null,
      amountNgn,
      specialistGuarantor: guarantorRow
        ? `${guarantorRow.guarantor_name} (${guarantorRow.guarantor_relationship}) · ${guarantorRow.guarantor_phone}`
        : "Not submitted yet",
      notes: notes || null,
      triggeredAt: new Date().toISOString(),
    };

    const { data: incidentRow } = await admin
      .from("safety_incidents")
      .insert({
        booking_id: booking.id,
        reporter_id: caller.id,
        reporter_role: reporterRole,
        incident_type: mode,
        lat: resolvedLat,
        lng: resolvedLng,
        notes: notes || null,
        dossier,
      })
      .select("id")
      .maybeSingle();

    await admin.from("booking_lifecycle_events").insert({
      booking_id: booking.id,
      event_type:
        mode === "sos_emergency"
          ? "sos_triggered"
          : mode === "unsafe_arrival"
            ? "unsafe_arrival_flagged"
            : "unsafe_decline_flagged",
      actor_id: caller.id,
      actor_role: reporterRole,
      lat: resolvedLat,
      lng: resolvedLng,
      details: { notes: notes || null, incidentId: incidentRow?.id || null, mapsUrl },
    });

    // If specialist reported unsafe arrival, cancel safely with zero penalty & unlock client's refund
    if (mode === "unsafe_arrival" && isAgent) {
      const updatePayload: Record<string, unknown> = {
        unsafe_flagged_at: new Date().toISOString(),
        status: "cancelled",
      };
      if (String(booking.payment_status || "").toLowerCase() === "paid") {
        updatePayload.payment_status = "refund_pending";
      }
      await admin.from("bookings").update(updatePayload).eq("id", booking.id);
    }

    const severity = mode === "unsafe_decline" ? "warning" : "urgent";
    const alertCategory = mode === "unsafe_decline" ? "unsafe_decline" : "safety_sos";
    const alertTitle =
      mode === "sos_emergency"
        ? `URGENT SOS — ${reporterName} (${reporterRole === "AGENT" ? "Beauty Agent" : "Customer"}) · ${shortCode}`
        : mode === "unsafe_arrival"
          ? `URGENT Unsafe Arrival — ${reporterName} left ${shortCode}`
          : `Safety Decline Flagged — ${reporterName} (${shortCode})`;

    const alertMessage =
      mode === "sos_emergency"
        ? `${reporterName} (${reporterPhone}) triggered Emergency SOS during ${serviceName} with ${otherName} (${otherPhone}) at ${booking.address} [${venueLabel}].${notes ? ` Note: "${notes}"` : ""}`
        : mode === "unsafe_arrival"
          ? `${reporterName} reported an unsafe arrival at ${booking.address} [${venueLabel}] for ${serviceName} and left immediately (zero penalty; customer refund unlocked).${notes ? ` Note: "${notes}"` : ""}`
          : `${reporterName} declined ${shortCode} citing safety concerns (${venueLabel} · ${booking.address}).${notes ? ` Note: "${notes}"` : ""}`;

    await admin.from("admin_alerts").insert({
      category: alertCategory,
      severity,
      title: alertTitle,
      message: alertMessage,
      booking_id: booking.id,
      agent_id: booking.agent_id,
      customer_id: booking.customer_id,
      amount_ngn: amountNgn,
      metadata: dossier,
    });

    await fetch(`${supabaseUrl}/functions/v1/send-email`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${serviceRoleKey}`,
        apikey: supabaseAnonKey,
      },
      body: JSON.stringify({
        to: ADMIN_EMAIL,
        template: "SAFETY_SOS",
        data: {
          bookingId: booking.id,
          shortCode,
          severity,
          title: alertTitle,
          message: alertMessage,
          reporterName,
          reporterRole: reporterRole === "AGENT" ? "Beauty Agent" : "Customer",
          reporterPhone,
          reporterEmergency,
          otherName,
          otherPhone,
          serviceName,
          address: booking.address,
          venueLabel,
          mapsUrl,
          paymentReference: booking.payment_reference || "—",
          specialistGuarantor: dossier.specialistGuarantor,
          notes,
        },
      }),
    }).catch(() => {});

    return new Response(
      JSON.stringify({
        success: true,
        incidentId: incidentRow?.id || null,
        mapsUrl,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err: unknown) {
    console.error("safety-sos exception:", err);
    return new Response(
      JSON.stringify({ success: false, error: "Could not send safety alert right now. Call 112 or 767 immediately if in danger." }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
