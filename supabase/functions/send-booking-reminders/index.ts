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
const VIDEO_EXT_RE = /\.(mp4|mov|webm|m4v|ogg)(\?|#|$)/i;

/** Parses YYYY-MM-DD + HH:MM(:SS)? (AM|PM)? in Africa/Lagos (UTC+1 fixed year-round). */
function parseLagosDateTime(dateStr?: string | null, timeStr?: string | null): Date | null {
  if (!dateStr) return null;
  const dateMatch = dateStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!dateMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);

  let hour = 23;
  let minute = 59;
  if (timeStr && timeStr.trim()) {
    const timeMatch = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
    if (!timeMatch) return null;
    hour = Number(timeMatch[1]);
    minute = Number(timeMatch[2]);
    const meridiem = timeMatch[3]?.toUpperCase();
    if (meridiem === "PM" && hour < 12) hour += 12;
    if (meridiem === "AM" && hour === 12) hour = 0;
  }

  // Africa/Lagos is UTC+1 year-round (no DST)
  const utcMs = Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
  const parsed = new Date(utcMs);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** Formats YYYY-MM-DD into a warm human calendar date like "Thu, Dec 31". */
function formatHumanDateLagos(dateStr?: string | null): string {
  const dt = parseLagosDateTime(dateStr, "12:00");
  if (!dt) return dateStr || "Upcoming date";
  return dt.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "Africa/Lagos",
  });
}

/** Formats "08:00:00", "14:30", or "2:30 PM" cleanly into "8:00 AM" / "2:30 PM". */
function formatHumanTime(timeStr?: string | null): string {
  if (!timeStr) return "Time confirmed";
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return timeStr.trim();
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const meridiem = match[3]?.toUpperCase();
  if (meridiem) {
    const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return `${h12}:${String(minute).padStart(2, "0")} ${meridiem}`;
  }
  const suffix = hour >= 12 ? "PM" : "AM";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

/** Masks street number/house details for unconfirmed agent emails while keeping neighborhood/city clear. */
function maskAddressForUnconfirmed(address?: string | null): string {
  if (!address) return "Area shared after confirmation";
  const parts = address
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) return "Shared in full once confirmed";
  return parts.slice(-2).join(", ");
}

function escapeHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHttpUrl(url: unknown): string | undefined {
  if (typeof url !== "string") return undefined;
  const trimmed = url.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  return trimmed;
}

/** Extracts the first safe static image URL from services.image_url (string or string[]), skipping video URLs. */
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

function renderReminderHtml(opts: {
  recipientRole: "CUSTOMER" | "AGENT";
  recipientName: string;
  otherPartyName: string;
  otherPartyAvatar?: string;
  serviceName: string;
  serviceCategory?: string;
  serviceImage?: string;
  humanDate: string;
  humanTime: string;
  addressLabel?: string;
  priceNgn?: number;
  refCode: string;
  windowKey: "24h" | "2h" | "30m";
  isPendingConfirmation: boolean;
  ctaUrl: string;
}): { subject: string; html: string } {
  const safeImage = sanitizeHttpUrl(opts.serviceImage);
  const safeAvatar = sanitizeHttpUrl(opts.otherPartyAvatar);
  const isAgent = opts.recipientRole === "AGENT";

  let subject = "";
  let heading = "";
  let leadCopy = "";
  let tipCopy = "";
  let ctaLabel = isAgent ? "Open Your Schedule" : "View Appointment";

  if (opts.windowKey === "24h") {
    if (isAgent) {
      subject = `Tomorrow: ${opts.serviceName} for ${opts.otherPartyName} at ${opts.humanTime}`;
      heading = `Your appointment with ${opts.otherPartyName} is tomorrow`;
      leadCopy = opts.isPendingConfirmation
        ? `${opts.otherPartyName} already paid for this session. Please review and accept it in your dashboard so your schedule stays locked in.`
        : `Just a 24-hour heads-up so you have your kit prepped and your route planned for tomorrow's doorstep visit.`;
      tipCopy = "Double-check your tools, products, and travel time tonight so tomorrow runs smoothly.";
    } else {
      subject = `Tomorrow: ${opts.serviceName} with ${opts.otherPartyName} at ${opts.humanTime}`;
      heading = `Your session with ${opts.otherPartyName} is tomorrow`;
      leadCopy = `Just a friendly 24-hour reminder that your doorstep beauty appointment is almost here.`;
      tipCopy = "Need to share gate instructions or ask a quick prep question? Message your beauty agent inside Everything Beauty anytime.";
    }
  } else if (opts.windowKey === "2h") {
    if (isAgent) {
      subject = `In 2 hours: Time to head out for ${opts.otherPartyName} (${opts.humanTime})`;
      heading = `2 hours until ${opts.otherPartyName}'s appointment`;
      leadCopy = opts.isPendingConfirmation
        ? `This paid appointment starts in 2 hours and is still awaiting your confirmation. Please open your dashboard right away.`
        : `It is almost time to head out. Confirm your route and keep chat open for any doorstep updates.`;
      tipCopy = "Tap \"I Have Arrived & Started\" in your dashboard as soon as you reach the location to activate safety tracking.";
      ctaLabel = "Open Booking & Directions";
    } else {
      subject = `In 2 hours: ${opts.serviceName} with ${opts.otherPartyName} at ${opts.humanTime}`;
      heading = `Your beauty agent arrives in 2 hours`;
      leadCopy = `Your session with <strong>${escapeHtml(opts.otherPartyName)}</strong> starts at <strong>${escapeHtml(opts.humanTime)}</strong>. Stay reachable in chat in case they need gate or estate directions.`;
      tipCopy = "Your payment stays protected in escrow. Only share your 4-digit completion code once your session is completely finished.";
    }
  } else {
    // 30 minutes before
    if (isAgent) {
      subject = `Starting in 30 mins: ${opts.serviceName} for ${opts.otherPartyName}`;
      heading = `30 minutes until your visit with ${opts.otherPartyName}`;
      leadCopy = `Your doorstep session starts at <strong>${escapeHtml(opts.humanTime)}</strong>. Check in from your dashboard as soon as you arrive.`;
      tipCopy = "If traffic is holding you up, drop a quick message in chat so your customer knows right away.";
      ctaLabel = "Check In on Arrival";
    } else {
      subject = `Starting in 30 mins: ${opts.serviceName} with ${opts.otherPartyName}`;
      heading = `${opts.otherPartyName} is almost there`;
      leadCopy = `Your session starts in 30 minutes at <strong>${escapeHtml(opts.humanTime)}</strong>. Keep an eye on your messages in case your beauty agent checks in at the gate.`;
      tipCopy = "Enjoy your session, and remember to keep your 4-digit completion code private until the work is done.";
      ctaLabel = "Open Appointment";
    }
  }

  const preheader = `${opts.humanDate} at ${opts.humanTime} · ${opts.serviceName} ${isAgent ? `for ${opts.otherPartyName}` : `with ${opts.otherPartyName}`}.`;

  const mediaHtml = safeImage
    ? `
      <tr>
        <td style="padding:6px 0 18px;">
          <img src="${escapeHtml(safeImage)}"
               alt="${escapeHtml(opts.serviceName)}"
               width="560"
               style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:16px;border:0;" />
        </td>
      </tr>
    `
    : "";

  const detailRows: Array<{ label: string; value?: string }> = [
    { label: "Service", value: opts.serviceName },
    { label: isAgent ? "Customer" : "Beauty Agent", value: opts.otherPartyName },
    { label: "Address", value: opts.addressLabel },
    ...(isAgent && opts.priceNgn && opts.priceNgn > 0
      ? [{ label: "Your earnings", value: `₦${Math.round(opts.priceNgn).toLocaleString("en-NG")}` }]
      : []),
    { label: "Reference", value: opts.refCode },
  ].filter((r) => Boolean(r.value));

  const rowsHtml = detailRows
    .map(
      (r) => `
      <tr>
        <td style="padding:10px 0;border-bottom:1px solid #EFEAF6;font-size:13px;color:#6E657A;width:36%;vertical-align:top;">
          ${escapeHtml(r.label)}
        </td>
        <td style="padding:10px 0;border-bottom:1px solid #EFEAF6;font-size:14px;font-weight:600;color:#191521;text-align:right;vertical-align:top;">
          ${escapeHtml(r.value)}
        </td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#FAF8FD;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#191521;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(preheader)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FAF8FD;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#FFFFFF;border-radius:24px;border:1px solid #EAE2F4;overflow:hidden;">
          <tr>
            <td style="padding:26px 28px 18px;border-bottom:1px solid #F2ECF9;">
              <div style="font-size:18px;font-weight:800;letter-spacing:-0.02em;color:#32104D;">
                Everything <span style="color:#6C35A6;">Beauty</span>
              </div>
              <div style="font-size:12px;color:#7A7188;margin-top:2px;">Where beauty comes to you</div>
            </td>
          </tr>

          <tr>
            <td style="padding:26px 28px 8px;">
              <h1 style="margin:0 0 14px;font-family:Georgia,'Times New Roman',serif;font-size:26px;line-height:1.22;font-weight:700;color:#191521;">
                ${escapeHtml(heading)}
              </h1>

              <!-- High-Prominence Schedule Strip (Date & Time equal visual priority) -->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 18px;border-top:2px solid #6C35A6;border-bottom:1px solid #EAE2F4;background:#FAF7FD;">
                <tr>
                  <td style="padding:14px 16px;">
                    <div style="font-size:12px;font-weight:600;color:#6C35A6;margin-bottom:4px;">
                      Scheduled date &amp; time (WAT)
                    </div>
                    <div style="font-size:20px;font-weight:800;color:#191521;letter-spacing:-0.01em;">
                      ${escapeHtml(opts.humanDate)} &middot; <span style="color:#6C35A6;">${escapeHtml(opts.humanTime)}</span>
                    </div>
                  </td>
                  ${safeAvatar
      ? `<td align="right" style="padding:14px 16px 14px 0;width:48px;vertical-align:middle;">
                           <img src="${escapeHtml(safeAvatar)}" alt="${escapeHtml(opts.otherPartyName)}" width="42" height="42" style="display:block;width:42px;height:42px;border-radius:9999px;object-fit:cover;border:1px solid #E5DBF2;" />
                         </td>`
      : ""
    }
                </tr>
              </table>

              <p style="margin:0 0 12px;font-size:15px;line-height:1.6;color:#2E283A;">
                Hi ${escapeHtml(opts.recipientName)},
              </p>
              <p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#2E283A;">
                ${leadCopy}
              </p>
            </td>
          </tr>

          ${mediaHtml
      ? `<tr><td style="padding:0 28px;">
                   <table role="presentation" width="100%" cellspacing="0" cellpadding="0">${mediaHtml}</table>
                 </td></tr>`
      : ""
    }

          <tr>
            <td style="padding:0 28px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #EFEAF6;">
                ${rowsHtml}
              </table>

              <div style="margin:18px 0 22px;padding:12px 16px;border-left:3px solid #6C35A6;background:#FAF7FD;font-size:13.5px;line-height:1.6;color:#463E54;">
                ${escapeHtml(tipCopy)}
              </div>

              <div style="text-align:left;padding-bottom:8px;">
                <a href="${escapeHtml(opts.ctaUrl)}"
                   style="display:inline-block;padding:13px 26px;border-radius:9999px;background:#6C35A6;color:#FFFFFF;font-size:14px;font-weight:700;text-decoration:none;">
                  ${escapeHtml(ctaLabel)}
                </a>
              </div>
            </td>
          </tr>

          <tr>
            <td style="padding:18px 28px 24px;border-top:1px solid #F2ECF9;font-size:12px;line-height:1.6;color:#7A7188;">
              Sent automatically by Everything Beauty. Keep your messages and payments inside the app so escrow protection stays active.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject, html };
}

async function dispatchInternalEmail(
  sendEmailUrl: string,
  serviceRoleKey: string,
  recipientUserId: string,
  subject: string,
  html: string
): Promise<boolean> {
  try {
    const res = await fetch(sendEmailUrl, {
      method: "POST",
      headers: buildInternalFunctionHeaders(serviceRoleKey),
      body: JSON.stringify({
        recipientUserId,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => "");
      console.error("send-booking-reminders email dispatch failed:", res.status, txt.slice(0, 200));
      return false;
    }
    return true;
  } catch (err) {
    console.error("send-booking-reminders email dispatch error:", err);
    return false;
  }
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const cronSecret = (Deno.env.get("MONITOR_CRON_SECRET") || "").trim();
    if (!supabaseUrl || !serviceRoleKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing Supabase service credentials" }),
        {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        }
      );
    }

    const reqSecret = (req.headers.get("x-monitor-secret") || "").trim();
    const isAuthorized =
      (cronSecret && reqSecret === cronSecret) || isServiceRoleBearer(req, serviceRoleKey);

    if (!isAuthorized) {
      return new Response(JSON.stringify({ success: false, error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    // -----------------------------------------------------------------------
    // 1. AUTO-EXPIRE PAST-DATE UNPAID BOOKINGS (> 30m past Lagos start time)
    // -----------------------------------------------------------------------
    let expiredUnpaid = 0;
    const { data: unpaidActive, error: unpaidErr } = await admin
      .from("bookings")
      .select("id, date, time, status, payment_status")
      .is("archived_at", null)
      .in("status", ["pending", "confirmed"])
      .neq("payment_status", "paid");

    if (!unpaidErr && unpaidActive && unpaidActive.length > 0) {
      const expiredIds: string[] = [];
      for (const row of unpaidActive) {
        const scheduled = parseLagosDateTime(row.date, row.time);
        if (scheduled && nowMs > scheduled.getTime() + 30 * 60_000) {
          expiredIds.push(row.id);
        }
      }
      if (expiredIds.length > 0) {
        const { error: expireErr } = await admin
          .from("bookings")
          .update({
            status: "cancelled",
            cancelled_at: nowIso,
            cancellation_reason: "Expired automatically after scheduled date passed without payment",
            updated_at: nowIso,
          })
          .in("id", expiredIds);
        if (!expireErr) {
          expiredUnpaid = expiredIds.length;
        } else {
          console.error("Failed to auto-expire unpaid bookings:", expireErr.message);
        }
      }
    }

    // -----------------------------------------------------------------------
    // 2. DUAL-PARTY STRATEGIC REMINDERS (24h, 2h, 30m) FOR PAID ACTIVE VISITS
    // -----------------------------------------------------------------------
    const { data: bookings, error } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        date,
        time,
        address,
        status,
        payment_status,
        total_amount,
        service_price_ngn,
        reminder_24h_sent_at,
        reminder_2h_sent_at,
        reminder_30m_sent_at,
        agent_reminder_24h_sent_at,
        agent_reminder_2h_sent_at,
        agent_reminder_30m_sent_at,
        services:service_id ( name, image_url, category, price ),
        customer:customer_id ( full_name, email, avatar_url ),
        agent:agent_id ( full_name, email, avatar_url )
      `)
      .is("archived_at", null)
      .eq("payment_status", "paid")
      .in("status", ["confirmed", "pending"]);

    if (error) {
      return new Response(JSON.stringify({ success: false, error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sendEmailUrl = `${supabaseUrl}/functions/v1/send-email`;
    const customerSent = { h24: 0, h2: 0, m30: 0 };
    const agentSent = { h24: 0, h2: 0, m30: 0 };

    const milestones: Array<{
      windowKey: "24h" | "2h" | "30m";
      minMins: number;
      maxMins: number;
      customerCol: "reminder_24h_sent_at" | "reminder_2h_sent_at" | "reminder_30m_sent_at";
      agentCol: "agent_reminder_24h_sent_at" | "agent_reminder_2h_sent_at" | "agent_reminder_30m_sent_at";
      counterKey: "h24" | "h2" | "m30";
    }> = [
      {
        windowKey: "24h",
        minMins: 22 * 60,
        maxMins: 26 * 60,
        customerCol: "reminder_24h_sent_at",
        agentCol: "agent_reminder_24h_sent_at",
        counterKey: "h24",
      },
      {
        windowKey: "2h",
        minMins: 90,
        maxMins: 180,
        customerCol: "reminder_2h_sent_at",
        agentCol: "agent_reminder_2h_sent_at",
        counterKey: "h2",
      },
      {
        windowKey: "30m",
        minMins: 15,
        maxMins: 50,
        customerCol: "reminder_30m_sent_at",
        agentCol: "agent_reminder_30m_sent_at",
        counterKey: "m30",
      },
    ];

    for (const b of bookings || []) {
      const scheduled = parseLagosDateTime(b.date, b.time);
      if (!scheduled) continue;

      const diffMins = (scheduled.getTime() - nowMs) / 60_000;
      if (diffMins < 15 || diffMins > 26 * 60) continue;

      const serviceRow = Array.isArray(b.services) ? b.services[0] : b.services;
      const customerRow = Array.isArray(b.customer) ? b.customer[0] : b.customer;
      const agentRow = Array.isArray(b.agent) ? b.agent[0] : b.agent;

      const serviceName = serviceRow?.name || "Beauty Service";
      const serviceCategory = serviceRow?.category || undefined;
      const serviceImage = pickStaticServiceImage(serviceRow?.image_url);
      const customerName = customerRow?.full_name || "Customer";
      const customerAvatar = sanitizeHttpUrl(customerRow?.avatar_url);
      const agentName = agentRow?.full_name || "Beauty Agent";
      const agentAvatar = sanitizeHttpUrl(agentRow?.avatar_url);
      const humanDate = formatHumanDateLagos(b.date);
      const humanTime = formatHumanTime(b.time);
      const refCode = `#${String(b.id).slice(0, 8).toUpperCase()}`;
      const isPendingConfirmation = String(b.status || "").toLowerCase() === "pending";
      const agentEarningsNgn =
        Number(b.service_price_ngn || 0) > 0
          ? Number(b.service_price_ngn)
          : Number(serviceRow?.price || b.total_amount || 0);

      for (const m of milestones) {
        if (diffMins < m.minMins || diffMins > m.maxMins) continue;

        // 1. Customer Reminder
        if (b.customer_id && !b[m.customerCol]) {
          const customerMsg = renderReminderHtml({
            recipientRole: "CUSTOMER",
            recipientName: customerName,
            otherPartyName: agentName,
            otherPartyAvatar: agentAvatar,
            serviceName,
            serviceCategory,
            serviceImage,
            humanDate,
            humanTime,
            addressLabel: b.address || undefined,
            refCode,
            windowKey: m.windowKey,
            isPendingConfirmation,
            ctaUrl: `${APP_URL}/dashboard`,
          });

          const ok = await dispatchInternalEmail(
            sendEmailUrl,
            serviceRoleKey,
            b.customer_id,
            customerMsg.subject,
            customerMsg.html
          );
          if (ok) {
            await admin
              .from("bookings")
              .update({ [m.customerCol]: new Date().toISOString() })
              .eq("id", b.id);
            customerSent[m.counterKey] += 1;
          }
        }

        // 2. Beauty Agent Reminder
        if (b.agent_id && !b[m.agentCol]) {
          const agentAddress = isPendingConfirmation
            ? maskAddressForUnconfirmed(b.address)
            : b.address || undefined;

          const agentMsg = renderReminderHtml({
            recipientRole: "AGENT",
            recipientName: agentName,
            otherPartyName: customerName,
            otherPartyAvatar: customerAvatar,
            serviceName,
            serviceCategory,
            serviceImage,
            humanDate,
            humanTime,
            addressLabel: agentAddress,
            priceNgn: agentEarningsNgn,
            refCode,
            windowKey: m.windowKey,
            isPendingConfirmation,
            ctaUrl:
              m.windowKey === "24h"
                ? `${APP_URL}/agent/dashboard?tab=bookings`
                : `${APP_URL}/agent/dashboard?tab=bookings&checkin=${encodeURIComponent(b.id)}`,
          });

          const ok = await dispatchInternalEmail(
            sendEmailUrl,
            serviceRoleKey,
            b.agent_id,
            agentMsg.subject,
            agentMsg.html
          );
          if (ok) {
            await admin
              .from("bookings")
              .update({ [m.agentCol]: new Date().toISOString() })
              .eq("id", b.id);
            agentSent[m.counterKey] += 1;
          }
        }
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        expiredUnpaid,
        customerSent,
        agentSent,
        sent24h: customerSent.h24 + agentSent.h24,
        sent2h: customerSent.h2 + agentSent.h2,
        sent30m: customerSent.m30 + agentSent.m30,
      }),
      {
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Reminder job failed";
    return new Response(JSON.stringify({ success: false, error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
