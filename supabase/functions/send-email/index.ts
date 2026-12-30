import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  ADMIN_NOTIFICATION_EMAILS,
  enforceRateLimit,
  extractClientIp,
  hashIdentifier,
  isServiceRoleBearer,
} from "../_shared/rateLimit.ts";

const PUBLIC_EMAIL_TEMPLATES = new Set<EmailTemplateType>([
  "CONTACT_MESSAGE",
  "WELCOME_CLIENT",
  "WELCOME_AGENT",
]);

const SOCIAL_SIGNAL_TEMPLATES = new Set<EmailTemplateType>([
  "SOCIAL_PROFILE_VIEW",
  "SOCIAL_SERVICE_LIKE",
  "SOCIAL_SERVICE_MILESTONE",
]);

const SUPPORT_INBOX_EMAILS = [...ADMIN_NOTIFICATION_EMAILS];

function isPrivateOrLoopbackIp(ip: string): boolean {
  if (!ip) return true;
  if (ip === "::1" || ip === "127.0.0.1" || ip.startsWith("10.") || ip.startsWith("192.168.")) {
    return true;
  }
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return true;
  return false;
}

/** Strips house numbers & street prefixes so ONLY broad neighborhood + city appear in social emails. */
function extractBroadArea(rawHint?: unknown): string | null {
  if (typeof rawHint !== "string") return null;
  const cleaned = rawHint
    .replace(/,\s*Nigeria$/i, "")
    .replace(/^\d+[A-Za-z]?\s+/, "")
    .trim();
  if (!cleaned || cleaned.length < 3) return null;

  const parts = cleaned
    .split(",")
    .map((p) => p.trim())
    .filter(
      (p) =>
        p.length >= 2 &&
        !/^\d/.test(p) &&
        !/^plot\b|^house\b|^flat\b|^block\b|^no\.?\s*\d/i.test(p)
    );
  if (parts.length === 0) return null;
  const tail = parts.slice(-2);
  const area = tail.join(", ");
  if (area.length < 3 || area.length > 64) return null;
  return area;
}

/**
 * Resolves a broad, privacy-safe visitor area (e.g. "Ikeja, Lagos" or "Ibadan, Oyo")
 * from sanitized saved-area hint, Vercel/Cloudflare proxy geo headers, or transient IP lookup.
 * Raw IP addresses are never persisted or included in emails.
 */
async function resolveViewerAreaForEmail(req: Request, rawHint?: unknown): Promise<string | null> {
  const fromHint = extractBroadArea(rawHint);
  if (fromHint) return fromHint;

  const vercelCity = decodeURIComponent(req.headers.get("x-vercel-ip-city") || "").trim();
  const vercelRegion = decodeURIComponent(req.headers.get("x-vercel-ip-country-region") || "").trim();
  const cfCity = (req.headers.get("cf-ipcity") || "").trim();

  const headerCity = vercelCity || cfCity;
  if (headerCity) {
    const regionMap: Record<string, string> = {
      LA: "Lagos",
      OY: "Oyo",
      OG: "Ogun",
      OS: "Osun",
      ON: "Ondo",
      EK: "Ekiti",
      FC: "Abuja",
      RI: "Rivers",
    };
    const regionLabel = regionMap[vercelRegion.toUpperCase()] || "";
    return regionLabel && !headerCity.toLowerCase().includes(regionLabel.toLowerCase())
      ? `${headerCity}, ${regionLabel}`
      : headerCity;
  }

  const ip = extractClientIp(req);
  if (!isPrivateOrLoopbackIp(ip)) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1600);
    try {
      const res = await fetch(
        `https://ipwho.is/${encodeURIComponent(ip)}?fields=success,city,region,country`,
        { signal: controller.signal }
      );
      clearTimeout(timer);
      if (res.ok) {
        const geo = (await res.json()) as {
          success?: boolean;
          city?: string;
          region?: string;
        };
        if (geo?.success && geo.city) {
          const city = geo.city.trim();
          const region = (geo.region || "").replace(/\s+State$/i, "").trim();
          return region && region.toLowerCase() !== city.toLowerCase()
            ? `${city}, ${region}`
            : city;
        }
      }
    } catch {
      clearTimeout(timer);
    }
  }

  return null;
}

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-monitor-secret",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const APP_URL = "https://www.everythingbeauty.app";
const LOGO_URL = `${APP_URL}/logo.jpg`;
const DEFAULT_FROM = "Everything Beauty <hello@everythingbeauty.app>";

export type EmailTemplateType =
  | "BOOKING_CREATED_CLIENT"
  | "BOOKING_CREATED_AGENT"
  | "BOOKING_STATUS_UPDATE"
  | "BOOKING_REMINDER"
  | "BOOKING_COMPLETION_CODE"
  | "VISIT_START_CHECKIN"
  | "VISIT_LATE_CHECKIN"
  | "VISIT_OVERDUE_CHECK"
  | "VISIT_PIN_NUDGE"
  | "SAFETY_SOS"
  | "ADMIN_DAILY_DIGEST"
  | "ADMIN_ALERT"
  | "ADMIN_DIRECT_NOTE"
  | "ACCOUNT_BANNED"
  | "ACCOUNT_RESTORED"
  | "ADMIN_TRANSFER_SENT"
  | "AGENT_VERIFIED"
  | "AGENT_REJECTED"
  | "AGENT_ACCOUNT_UPGRADED"
  | "WELCOME_CLIENT"
  | "WELCOME_AGENT"
  | "COMPLETE_PROFILE_NUDGE"
  | "SOCIAL_PROFILE_VIEW"
  | "SOCIAL_SERVICE_LIKE"
  | "SOCIAL_SERVICE_MILESTONE"
  | "SOCIAL_ENGAGEMENT_DIGEST"
  | "CHAT_UNREAD_ALERT"
  | "PROMO_CAMPAIGN"
  | "CONTACT_MESSAGE";

interface SendEmailPayload {
  to?: string | string[];
  recipientUserId?: string;
  template?: EmailTemplateType;
  data?: Record<string, any>;
  subject?: string;
  html?: string;
  replyTo?: string;
}

async function resolveEmailByUserId(userId: string): Promise<string | null> {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceRoleKey || !userId) return null;

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: profileRow } = await admin
    .from("profiles")
    .select("email")
    .eq("id", userId)
    .maybeSingle();

  if (profileRow?.email && typeof profileRow.email === "string" && profileRow.email.includes("@")) {
    return profileRow.email.trim();
  }

  // Fallback to auth.users so older accounts with null profiles.email still receive emails
  const { data: authData } = await admin.auth.admin.getUserById(userId);
  const authEmail = authData?.user?.email;
  if (authEmail && authEmail.includes("@")) {
    return authEmail.trim();
  }

  return null;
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

function formatNaira(amount: unknown): string {
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return "";
  return `₦${num.toLocaleString("en-NG")}`;
}

function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return "";
  return trimmed;
}

/**
 * Airy hairline-separated detail rows directly on the page (no boxed card container).
 */
function renderDetailRows(rows: Array<{ label: string; value?: unknown }>): string {
  const validRows = rows.filter(
    (r) => r.value !== null && r.value !== undefined && String(r.value).trim() !== ""
  );
  if (validRows.length === 0) return "";

  const rowHtml = validRows
    .map((r, idx) => {
      const borderRule = idx < validRows.length - 1 ? "border-bottom:1px solid #EFEAF6;" : "";
      return `
        <tr>
          <td style="padding:12px 0;${borderRule}font-size:13px;line-height:1.45;color:#6E657A;font-weight:500;vertical-align:top;width:36%;">
            ${escapeHtml(r.label)}
          </td>
          <td style="padding:12px 0;${borderRule}font-size:14px;line-height:1.45;color:#191421;font-weight:600;text-align:right;vertical-align:top;">
            ${escapeHtml(r.value)}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:22px 0 8px;border-top:1px solid #EFEAF6;border-bottom:1px solid #EFEAF6;">
      ${rowHtml}
    </table>
  `;
}

function renderEmailShell(opts: {
  preheader: string;
  heading: string;
  bodyHtml: string;
  mediaHtml?: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock = opts.ctaLabel && opts.ctaUrl
    ? `
      <tr>
        <td style="padding:24px 0 8px;">
          <a href="${escapeHtml(opts.ctaUrl)}"
             style="display:inline-block;background:#6C35A6;color:#FFFFFF;text-decoration:none;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-weight:600;font-size:14px;line-height:1;padding:15px 30px;border-radius:9999px;">
            ${escapeHtml(opts.ctaLabel)}
          </a>
        </td>
      </tr>
    `
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(opts.heading)}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
  </style>
</head>
<body style="margin:0;padding:0;background:#FFFFFF;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#191421;-webkit-font-smoothing:antialiased;">
  <span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;">
    ${escapeHtml(opts.preheader)}
  </span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#FFFFFF;">
    <tr>
      <td align="center" style="padding:32px 20px 44px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;">
          <!-- Brand Header -->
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

          <!-- Main Headline -->
          <tr>
            <td style="padding:28px 0 12px;">
              <h1 style="margin:0;font-size:26px;line-height:1.25;font-weight:700;letter-spacing:-0.025em;color:#191421;">
                ${escapeHtml(opts.heading)}
              </h1>
            </td>
          </tr>

          ${opts.mediaHtml || ""}

          <!-- Body Copy -->
          <tr>
            <td style="padding:4px 0 6px;font-size:15px;line-height:1.68;color:#3E3749;">
              ${opts.bodyHtml}
            </td>
          </tr>

          ${ctaBlock}

          <!-- Quiet Footer -->
          <tr>
            <td style="padding:32px 0 0;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-top:1px solid #EFEAF6;">
                <tr>
                  <td style="padding:20px 0 0;font-size:12.5px;line-height:1.65;color:#756C82;">
                    <div>${escapeHtml(opts.footerNote || "Everything Beauty — trusted doorstep and studio beauty across Nigeria.")}</div>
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

function renderBookingReminderEmail(opts: {
  customerName: string;
  agentName: string;
  agentAvatar?: string;
  serviceName: string;
  serviceCategory?: string;
  serviceImage?: string;
  date?: string;
  time?: string;
  address?: string;
  timeframe?: string;
  refCode?: string;
  ctaUrl: string;
}): string {
  const safeImage = sanitizeHttpUrl(opts.serviceImage);
  const safeAvatar = sanitizeHttpUrl(opts.agentAvatar);
  const headline = opts.timeframe
    ? `Your appointment is in ${opts.timeframe}`
    : "Your appointment is coming up soon";
  const preheader = `${opts.serviceName} with ${opts.agentName}${opts.date ? ` on ${opts.date}` : ""}${opts.time ? ` at ${opts.time}` : ""}.`;

  const mediaHtml = safeImage
    ? `
      <tr>
        <td style="padding:6px 0 18px;">
          <img src="${escapeHtml(safeImage)}"
               alt="${escapeHtml(opts.serviceName)}"
               width="560"
               style="display:block;width:100%;max-height:260px;object-fit:cover;border-radius:16px;border:0;" />
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin-top:12px;">
            <tr>
              <td style="vertical-align:middle;">
                <div style="font-size:15px;font-weight:700;color:#191421;line-height:1.3;">
                  ${escapeHtml(opts.serviceName)}
                </div>
                <div style="font-size:13.5px;font-weight:500;color:#6E657A;line-height:1.4;margin-top:2px;">
                  with ${escapeHtml(opts.agentName)}${opts.serviceCategory ? ` · ${escapeHtml(opts.serviceCategory)}` : ""}
                </div>
              </td>
              ${safeAvatar
      ? `<td align="right" style="vertical-align:middle;width:44px;padding-left:12px;">
                       <img src="${escapeHtml(safeAvatar)}"
                            alt="${escapeHtml(opts.agentName)}"
                            width="36"
                            height="36"
                            style="display:block;width:36px;height:36px;border-radius:9999px;object-fit:cover;border:1px solid #EAE3F2;" />
                     </td>`
      : ""
    }
            </tr>
          </table>
        </td>
      </tr>
    `
    : "";

  return renderEmailShell({
    preheader,
    heading: headline,
    mediaHtml,
    bodyHtml: `
      <p style="margin:0 0 12px;">Hi ${escapeHtml(opts.customerName)},</p>
      <p style="margin:0;">Just a friendly reminder that your session with <strong>${escapeHtml(opts.agentName)}</strong> is almost here.</p>
      ${renderDetailRows([
      { label: "Service", value: safeImage ? "" : opts.serviceName },
      { label: "Date", value: opts.date },
      { label: "Time", value: opts.time },
      { label: "Beauty Agent", value: opts.agentName },
      { label: "Address", value: opts.address },
      { label: "Reference", value: opts.refCode },
    ])}
    `,
    ctaLabel: "View Appointment",
    ctaUrl: opts.ctaUrl,
    footerNote: "Need to reschedule or message your beauty agent? Open your appointment anytime.",
  });
}

function renderUnreadChatNotificationEmail(opts: {
  recipientName: string;
  senderName: string;
  senderAvatar?: string;
  serviceName?: string;
  serviceImage?: string;
  isPreBooking: boolean;
  messagePreview: string;
  ctaUrl: string;
}): string {
  const safeAvatar = sanitizeHttpUrl(opts.senderAvatar);
  const safeServiceImg = sanitizeHttpUrl(opts.serviceImage);
  const headline = `${opts.senderName} sent you a message`;
  const preheader = `${opts.senderName}: "${opts.messagePreview}"`;

  const senderHeaderHtml = `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
      <tr>
        ${safeAvatar
      ? `<td style="width:48px;vertical-align:middle;padding-right:12px;">
                 <img src="${escapeHtml(safeAvatar)}" alt="${escapeHtml(opts.senderName)}" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:9999px;object-fit:cover;border:1px solid #EAE3F2;" />
               </td>`
      : ""
    }
        <td style="vertical-align:middle;">
          <div style="font-size:14px;font-weight:600;color:#191421;">${escapeHtml(opts.senderName)}</div>
          <div style="font-size:13px;color:#6E657A;">
            ${opts.serviceName ? `About ${escapeHtml(opts.serviceName)}` : opts.isPreBooking ? "New service inquiry" : "Booking conversation"}
          </div>
        </td>
      </tr>
    </table>
  `;

  const mediaHtml = safeServiceImg && opts.serviceName
    ? `
      <tr>
        <td style="padding:4px 0 16px;">
          <img src="${escapeHtml(safeServiceImg)}"
               alt="${escapeHtml(opts.serviceName)}"
               width="560"
               style="display:block;width:100%;max-height:220px;object-fit:cover;border-radius:16px;border:0;" />
        </td>
      </tr>
    `
    : "";

  return renderEmailShell({
    preheader,
    heading: headline,
    mediaHtml,
    bodyHtml: `
      <p style="margin:0 0 16px;">Hi ${escapeHtml(opts.recipientName)},</p>
      ${senderHeaderHtml}
      <div style="border-left:3px solid #6C35A6;padding:4px 0 4px 16px;font-size:15px;line-height:1.65;color:#191421;margin:8px 0 4px;">
        &ldquo;${escapeHtml(opts.messagePreview)}&rdquo;
      </div>
    `,
    ctaLabel: "Reply in Chat",
    ctaUrl: opts.ctaUrl,
    footerNote: "Keep your messages and payments inside Everything Beauty so your booking protection stays active.",
  });
}

function renderTemplate(template: EmailTemplateType, data: Record<string, any> = {}): { subject: string; html: string } {
  const ref = data.bookingId ? `#${String(data.bookingId).slice(0, 8).toUpperCase()}` : "";
  const priceText = formatNaira(data.totalAmount);

  switch (template) {
    case "BOOKING_CREATED_CLIENT": {
      const isPaidClient = data.isPaid !== false && Boolean(priceText);
      const safeClientImg = sanitizeHttpUrl(data.serviceImage);
      const clientMediaHtml = safeClientImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeClientImg)}"
                   alt="${escapeHtml(data.serviceName || "Your service")}"
                   width="560"
                   style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";
      return {
        subject: isPaidClient
          ? `Payment secured (${priceText}) — waiting for ${data.agentName || "your beauty agent"} to confirm`
          : `Booking request sent ${ref} — ${data.serviceName || "Everything Beauty"}`,
        html: renderEmailShell({
          preheader: isPaidClient
            ? `Your ${priceText} payment is safely held in escrow while ${data.agentName || "your beauty agent"} confirms.`
            : `Your request with ${data.agentName || "your beauty agent"} is waiting for confirmation.`,
          heading: isPaidClient ? "Your booking is paid and protected" : "Your booking request is in",
          mediaHtml: clientMediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0 0 14px;">${isPaidClient
              ? `Your payment of <strong>${escapeHtml(priceText)}</strong> is safely held in Everything Beauty Escrow. We've notified <strong>${escapeHtml(data.agentName || "your beauty agent")}</strong> to confirm your time slot.`
              : `We've sent your request to <strong>${escapeHtml(data.agentName || "your beauty agent")}</strong>. We'll let you know the moment they confirm your time slot.`
            }</p>
            ${isPaidClient
              ? `<div style="border-left:3px solid #10B981;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
                     If your beauty agent cannot make it and declines, your full <strong>${escapeHtml(priceText)}</strong> unlocks immediately for a fast bank refund.
                   </div>`
              : ""
            }
            ${renderDetailRows([
              { label: "Service", value: data.serviceName },
              { label: "When", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
              { label: "Address", value: data.address },
              { label: isPaidClient ? "Held in escrow" : "Total", value: priceText },
              { label: "Reference", value: ref },
            ])}
          `,
          ctaLabel: "Track Your Booking",
          ctaUrl: `${APP_URL}/dashboard`,
        }),
      };
    }

    case "BOOKING_CREATED_AGENT": {
      const isPaidBooking = data.isPaid !== false && Boolean(priceText);
      const safeServiceImg = sanitizeHttpUrl(data.serviceImage);
      const mediaHtml = safeServiceImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeServiceImg)}"
                   alt="${escapeHtml(data.serviceName || "Booked service")}"
                   width="560"
                   style="display:block;width:100%;max-height:240px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";

      return {
        subject: isPaidBooking
          ? `New paid booking — ${priceText} is held for you`
          : `New booking request ${ref} — ${data.serviceName || "Action needed"}`,
        html: renderEmailShell({
          preheader: isPaidBooking
            ? `${data.customerName || "A customer"} already paid ${priceText} for ${data.serviceName || "your service"}. Accept to confirm.`
            : `${data.customerName || "A customer"} requested ${data.serviceName || "your service"}.`,
          heading: isPaidBooking
            ? `New paid booking — ${priceText} is held for you`
            : "You have a new booking request",
          mediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;"><strong>${escapeHtml(data.customerName || "A customer")}</strong> booked <strong>${escapeHtml(data.serviceName || "your service")}</strong> and has already paid ${priceText ? `<strong>${escapeHtml(priceText)}</strong>` : "in full"} (safely held for you in Everything Beauty Escrow).</p>
            <div style="border-left:3px solid #F59E0B;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
              <strong>Are you available for this slot?</strong> Tap <strong>Review &amp; Accept</strong> below to confirm this booking and unlock the customer's exact doorstep address. If you cannot make it, decline right away so their payment releases back to them immediately.
            </div>
            ${renderDetailRows([
            { label: "Service", value: data.serviceName },
            { label: "When", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
            { label: "Venue type", value: data.addressTypeLabel },
            { label: "Area", value: data.address },
            { label: "Held for you", value: priceText },
            { label: "Reference", value: ref },
          ])}
          `,
          ctaLabel: "Review & Accept",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=bookings`,
        }),
      };
    }

    case "BOOKING_COMPLETION_CODE": {
      const codeStr = String(data.code || "").replace(/\D/g, "").slice(0, 4);
      const safeServiceImg = sanitizeHttpUrl(data.serviceImage);
      const mediaHtml = safeServiceImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeServiceImg)}"
                   alt="${escapeHtml(data.serviceName || "Your service")}"
                   width="560"
                   style="display:block;width:100%;max-height:220px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";
      return {
        subject: `Your 4-digit completion code (${codeStr}) — ${data.serviceName || "Everything Beauty"}`,
        html: renderEmailShell({
          preheader: `Only share code ${codeStr} with ${data.agentName || "your beauty agent"} once your service is completely finished.`,
          heading: "Your service completion code is ready",
          mediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0 0 18px;"><strong>${escapeHtml(data.agentName || "Your beauty agent")}</strong> let us know your session for <strong>${escapeHtml(data.serviceName || "your service")}</strong> is done. If everything is finished to your satisfaction, share this 4-digit code with them:</p>
            <div style="border-top:1px solid #EAE2F3;border-bottom:1px solid #EAE2F3;padding:22px 0;margin:16px 0 20px;text-align:center;">
              <div style="font-size:13px;color:#6E657A;margin-bottom:8px;">4-digit completion code</div>
              <div style="font-size:38px;line-height:1.1;font-weight:800;letter-spacing:14px;color:#32104D;font-family:'Plus Jakarta Sans',Arial,sans-serif;padding-left:14px;">
                ${escapeHtml(codeStr || "----")}
              </div>
            </div>
            <div style="border-left:3px solid #F59E0B;padding:4px 0 4px 16px;font-size:14px;line-height:1.65;color:#191421;margin:8px 0 10px;">
              <strong>Please protect your payment:</strong> Only share this code after your beauty agent has completely finished your service. Never share it before work starts — confirming this code closes the booking and begins releasing your payment.
            </div>
            ${renderDetailRows([
            { label: "Service", value: data.serviceName },
            { label: "Beauty Agent", value: data.agentName },
            { label: "Paid", value: priceText },
            { label: "Reference", value: ref },
          ])}
          `,
          ctaLabel: "Open Your Dashboard",
          ctaUrl: `${APP_URL}/dashboard`,
          footerNote: "This code expires in 2 hours. If your service has not finished yet, simply keep this code private.",
        }),
      };
    }

    case "VISIT_START_CHECKIN": {
      const bookingIdStr = String(data.bookingId || "");
      return {
        subject: `Have you arrived for ${data.serviceName || "your appointment"}? — Everything Beauty`,
        html: renderEmailShell({
          preheader: `Tap to confirm you have arrived and started with ${data.customerName || "your customer"}.`,
          heading: "Time for your appointment — have you arrived?",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;">Your session for <strong>${escapeHtml(data.serviceName || "your service")}</strong> with <strong>${escapeHtml(data.customerName || "your customer")}</strong> is scheduled to start now. Once you arrive safely and begin, tap the button below so we can keep your safety check-in active.</p>
            <div style="border-left:3px solid #10B981;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
              Confirming arrival records your live safety timestamp, notifies your customer, and unlocks your 1-tap Safety Card to share with your Emergency Contact.
            </div>
            ${renderDetailRows([
            { label: "Service", value: data.serviceName },
            { label: "Customer", value: data.customerName },
            { label: "Scheduled", value: data.time },
            { label: "Address", value: data.address },
            { label: "Reference", value: ref },
          ])}
          `,
          ctaLabel: "Yes, I've Arrived & Started",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=bookings${bookingIdStr ? `&checkin=${encodeURIComponent(bookingIdStr)}` : ""}`,
          footerNote: "If anything feels unsafe on arrival, leave immediately and tap Unsafe Arrival inside your dashboard with zero penalty.",
        }),
      };
    }

    case "VISIT_LATE_CHECKIN": {
      const isAgentRecip = String(data.recipientRole || "AGENT").toUpperCase() === "AGENT";
      const bookingIdStr = String(data.bookingId || "");
      return {
        subject: isAgentRecip
          ? `Quick check-in: did you arrive for ${data.serviceName || "your appointment"}?`
          : `Quick check-in: has ${data.otherName || "your beauty agent"} arrived yet?`,
        html: renderEmailShell({
          preheader: isAgentRecip
            ? `We haven't seen your arrival check-in yet for ${data.time || "today's session"}.`
            : `Checking in on your ${data.time || ""} appointment for ${data.serviceName || "your service"}.`,
          heading: isAgentRecip ? "Just checking in on your arrival" : "Has your beauty agent arrived yet?",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.recipientName || "there")},</p>
            <p style="margin:0 0 14px;">${isAgentRecip
              ? `Your <strong>${escapeHtml(data.time || "")}</strong> appointment for <strong>${escapeHtml(data.serviceName || "your service")}</strong> with <strong>${escapeHtml(data.otherName || "your customer")}</strong> passed 35 minutes without an arrival check-in. If you have arrived, tap below to confirm; if you are delayed or need help, message your customer or Support right away.`
              : `Your <strong>${escapeHtml(data.time || "")}</strong> appointment for <strong>${escapeHtml(data.serviceName || "your service")}</strong> with <strong>${escapeHtml(data.otherName || "your beauty agent")}</strong> hasn't been marked as started yet. Open your dashboard to let us know if they are with you, or tap Support if you need help.`
            }</p>
          `,
          ctaLabel: isAgentRecip ? "Confirm Arrival & Start" : "Open Your Dashboard",
          ctaUrl: isAgentRecip
            ? `${APP_URL}/agent/dashboard?tab=bookings${bookingIdStr ? `&checkin=${encodeURIComponent(bookingIdStr)}` : ""}`
            : `${APP_URL}/dashboard`,
        }),
      };
    }

    case "VISIT_OVERDUE_CHECK": {
      const isAgentRecip = String(data.recipientRole || "AGENT").toUpperCase() === "AGENT";
      return {
        subject: `Have you finished ${data.serviceName || "your session"}? — Everything Beauty`,
        html: renderEmailShell({
          preheader: "Checking in — your session passed its scheduled wrap-up time.",
          heading: "Checking in on your session",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.recipientName || "there")},</p>
            <p style="margin:0 0 14px;">Your session for <strong>${escapeHtml(data.serviceName || "your appointment")}</strong> with <strong>${escapeHtml(data.otherName || "")}</strong> was scheduled to wrap up a little while ago. If everything is finished, ${isAgentRecip
              ? "tap <strong>Service Completed — Request Code</strong> in your dashboard so your 2-hour payout countdown starts right away."
              : "you can share your 4-digit completion code once you are happy with the result."
            }</p>
            <div style="border-left:3px solid #F59E0B;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
              Still working? No rush—just keep your Safety Shield handy, or tap Support anytime if anything feels off.
            </div>
          `,
          ctaLabel: isAgentRecip ? "Open Bookings & Finish" : "Open Your Dashboard",
          ctaUrl: isAgentRecip ? `${APP_URL}/agent/dashboard?tab=bookings` : `${APP_URL}/dashboard`,
        }),
      };
    }

    case "VISIT_PIN_NUDGE":
      return {
        subject: `Reminder: share your 4-digit code if ${data.serviceName || "your session"} is done`,
        html: renderEmailShell({
          preheader: `${data.agentName || "Your beauty agent"} requested your completion code over 30 minutes ago.`,
          heading: "Ready to wrap up your appointment?",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0 0 14px;"><strong>${escapeHtml(data.agentName || "Your beauty agent")}</strong> marked <strong>${escapeHtml(data.serviceName || "your service")}</strong> finished a little while ago and sent your 4-digit completion code.</p>
            <p style="margin:0;">If everything looks great and your service is complete, please share the 4-digit code on your dashboard with them to close out the booking. If something isn't right yet, keep your code private and tap Support in your dashboard.</p>
          `,
          ctaLabel: "View Code on Dashboard",
          ctaUrl: `${APP_URL}/dashboard`,
        }),
      };

    case "SAFETY_SOS": {
      const safeMapsUrl = sanitizeHttpUrl(data.mapsUrl);
      return {
        subject: `URGENT SAFETY ALERT: ${data.title || "Immediate action required"} — Everything Beauty`,
        html: renderEmailShell({
          preheader: data.message || "Immediate safety escalation on Everything Beauty.",
          heading: data.title || "Urgent Safety Alert",
          bodyHtml: `
            <p style="margin:0 0 14px;"><strong>IMMEDIATE ACTION REQUIRED — Everything Beauty Safety Team</strong></p>
            <div style="border-left:4px solid #E11D48;padding:6px 0 6px 16px;font-size:15px;line-height:1.65;color:#191421;margin:8px 0 16px;">
              ${escapeHtml(data.message || "A safety alert was triggered during an active appointment.")}
            </div>
            ${renderDetailRows([
            { label: "Booking ref", value: data.shortCode || ref },
            { label: "Triggered by", value: `${data.reporterName || "—"} (${data.reporterRole || "—"})` },
            { label: "Reporter phone", value: data.reporterPhone },
            { label: "Reporter emergency contact", value: data.reporterEmergency },
            { label: "Other party", value: data.otherName },
            { label: "Other party phone", value: data.otherPhone },
            { label: "Service", value: data.serviceName },
            { label: "Venue type", value: data.venueLabel },
            { label: "Exact address", value: data.address },
            { label: "Beauty Agent guarantor", value: data.specialistGuarantor },
            { label: "Paystack reference", value: data.paymentReference },
            { label: "Live GPS link", value: safeMapsUrl || "Not available" },
            { label: "Additional note", value: data.notes },
          ])}
          `,
          ctaLabel: safeMapsUrl ? "Open Live GPS Location" : "Open Admin Safety Alerts",
          ctaUrl: safeMapsUrl || `${APP_URL}/admin/dashboard?tab=alerts`,
          footerNote: "Nigeria Emergency: 112 · Lagos Emergency: 767. Full immutable chat & payment evidence is preserved on Admin Dashboard.",
        }),
      };
    }

    case "ADMIN_DAILY_DIGEST": {
      const lines = Array.isArray(data.recentAlertLines) ? data.recentAlertLines : [];
      const urgentLines = Array.isArray(data.urgentActionLines) ? data.urgentActionLines : [];
      const topServices = Array.isArray(data.topServiceLines) ? data.topServiceLines : [];
      const activeAreas = Array.isArray(data.activeAreas) ? data.activeAreas : [];
      const periodLabel = String(data.periodLabel || "Operations & Activity Summary");
      const hasUrgent =
        urgentLines.length > 0 ||
        Number(data.openIncidentsCount || 0) > 0 ||
        Number(data.urgentAlertsCount || 0) > 0;

      const urgentHtml = hasUrgent
        ? `<div style="margin:0 0 18px;border-left:4px solid #E11D48;padding:8px 0 8px 16px;">
             <div style="font-size:13px;font-weight:700;color:#BE123C;margin-bottom:6px;">Needs urgent attention</div>
             ${(urgentLines.length > 0 ? urgentLines : ["Open urgent alerts or safety incidents require immediate review on Admin Dashboard."])
               .slice(0, 8)
               .map(
                 (item: string) =>
                   `<div style="font-size:13px;line-height:1.55;color:#191421;margin-bottom:4px;">• ${escapeHtml(String(item))}</div>`
               )
               .join("")}
           </div>`
        : `<div style="margin:0 0 18px;border-left:3px solid #10B981;padding:6px 0 6px 14px;font-size:13px;color:#065F46;">
             No urgent safety incidents or unresolved critical alerts right now.
           </div>`;

      const topServicesHtml =
        topServices.length > 0
          ? `<div style="margin:18px 0 8px;">
               <div style="font-size:13px;font-weight:700;color:#191421;margin-bottom:8px;">Top viewed services</div>
               ${topServices
                 .slice(0, 5)
                 .map(
                   (line: string) =>
                     `<div style="border-left:2px solid #6C35A6;padding:2px 0 2px 12px;margin-bottom:6px;font-size:13px;color:#3F3A4C;">${escapeHtml(String(line))}</div>`
                 )
                 .join("")}
             </div>`
          : "";

      const alertsHtml =
        lines.length > 0
          ? `<div style="margin:18px 0 8px;">
               <div style="font-size:13px;font-weight:700;color:#191421;margin-bottom:8px;">Recent platform alerts</div>
               ${lines
            .slice(0, 6)
            .map(
              (line: string) =>
                `<div style="border-left:2px solid #F59E0B;padding:2px 0 2px 12px;margin-bottom:6px;font-size:13px;color:#3F3A4C;">${escapeHtml(String(line))}</div>`
            )
            .join("")}
             </div>`
          : "";

      return {
        subject: `${hasUrgent ? "[Attention Needed] " : ""}${periodLabel} — ${data.dateLabel || "Everything Beauty"}`,
        html: renderEmailShell({
          preheader: `Live views, bookings, urgent alerts, escrow, and signups for ${data.dateLabel || "today"}.`,
          heading: periodLabel,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi Everything Beauty Team,</p>
            <p style="margin:0 0 14px;">Here is your automated live platform report for <strong>${escapeHtml(data.dateLabel || "today")}</strong>:</p>
            ${urgentHtml}
            <div style="font-size:13px;font-weight:700;color:#191421;margin:14px 0 4px;">Traffic &amp; engagement</div>
            ${renderDetailRows([
            { label: "Total service views (24h / all-time)", value: `${data.views24h ?? 0} today · ${data.totalViews ?? 0} total` },
            { label: "Likes & saves", value: `${data.totalLikes ?? 0} likes · ${data.totalSaves ?? 0} saves` },
            { label: "Active visitor areas", value: activeAreas.length > 0 ? activeAreas.join(", ") : "Tracking live visits" },
            { label: "New signups (24h)", value: `${data.newSignups24h ?? 0} (${data.totalCustomers ?? 0} customers · ${data.verifiedAgents ?? 0} verified beauty agents)` },
            { label: "Live services & reviews", value: `${data.totalServices ?? 0} services · ${data.totalReviews ?? 0} reviews` },
          ])}
            <div style="font-size:13px;font-weight:700;color:#191421;margin:18px 0 4px;">Bookings, escrow &amp; operations</div>
            ${renderDetailRows([
            { label: "New bookings (24h / total)", value: `${data.bookings24h ?? 0} in 24h · ${data.totalBookings ?? 0} total` },
            { label: "Active visits in progress", value: String(data.activeInProgress ?? 0) },
            { label: "Gross paid volume", value: formatNaira(data.grossPaidNgn) || "₦0" },
            { label: "Active in escrow", value: formatNaira(data.activeEscrowNgn) || "₦0" },
            { label: "Booking Protection fees", value: formatNaira(data.commissionEarnedNgn) || "₦0" },
            { label: "Released payouts", value: formatNaira(data.payoutsReleasedNgn) || "₦0" },
            { label: "Refunded / pending refunds", value: `${formatNaira(data.refundsTotalNgn) || "₦0"} / ${formatNaira(data.pendingRefundsNgn) || "₦0"}` },
            { label: "Pending verifications", value: String(data.pendingVerificationsCount ?? 0) },
            { label: "Open support desk chats", value: String(data.openSupportCount ?? 0) },
            { label: "Unread alerts / safety incidents", value: `${data.unreadAlertsCount ?? 0} unread · ${data.openIncidentsCount ?? 0} open incidents` },
          ])}
            ${topServicesHtml}
            ${alertsHtml}
          `,
          ctaLabel: "Open Admin Dashboard",
          ctaUrl: `${APP_URL}/admin/dashboard`,
          footerNote: "Sent automatically to ebeautyuniversal@gmail.com and confidenceorok30@gmail.com by Everything Beauty Operations.",
        }),
      };
    }

    case "ADMIN_ALERT": {
      const severityColor =
        data.severity === "urgent"
          ? "#E11D48"
          : data.severity === "info"
            ? "#10B981"
            : "#F59E0B";
      return {
        subject: `Admin alert: ${data.title || "Refund or booking activity"} — Everything Beauty`,
        html: renderEmailShell({
          preheader: data.message || "A refund or escrow update needs your visibility on the Admin Dashboard.",
          heading: data.title || "Operations alert",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi Everything Beauty Admin,</p>
            <div style="border-left:3px solid ${severityColor};padding:4px 0 4px 16px;font-size:15px;line-height:1.65;color:#191421;margin:8px 0 14px;">
              ${escapeHtml(data.message || "A refund or booking update was logged on the platform.")}
            </div>
            ${renderDetailRows([
            { label: "Alert type", value: data.categoryLabel || data.category },
            { label: "Booking ref", value: data.shortCode || ref },
            { label: "Service", value: data.serviceName },
            { label: "Customer", value: data.customerName },
            { label: "Beauty Agent", value: data.agentName },
            { label: "Amount", value: priceText },
            { label: "Method / Note", value: data.extraNote },
          ])}
          `,
          ctaLabel: "Review on Admin Dashboard",
          ctaUrl: `${APP_URL}/admin/dashboard?tab=alerts`,
          footerNote: "Sent automatically by Everything Beauty Operations to ebeautyuniversal@gmail.com and confidenceorok30@gmail.com.",
        }),
      };
    }

    case "BOOKING_STATUS_UPDATE": {
      const statusUpper = String(data.status || "CONFIRMED").toUpperCase();
      const statusLower = statusUpper.toLowerCase();
      const statusCopy =
        statusUpper === "COMPLETED"
          ? `Your session for ${data.serviceName || "your service"} is complete. If you have a moment, leave a quick rating for ${data.agentName || "your beauty agent"}.`
          : statusUpper === "CANCELLED"
            ? `Your appointment for ${data.serviceName || "your service"} on ${data.date || "that date"} was cancelled. You can pick another verified beauty agent anytime.`
            : `Good news — ${data.agentName || "your beauty agent"} confirmed your ${data.serviceName || "beauty"} appointment for ${data.date || ""} at ${data.time || ""}.`;

      return {
        subject: `Booking ${statusLower} ${ref} — Everything Beauty`,
        html: renderEmailShell({
          preheader: statusCopy,
          heading:
            statusUpper === "COMPLETED"
              ? "How did your session go?"
              : statusUpper === "CANCELLED"
                ? "Your appointment was cancelled"
                : "You're confirmed",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0;">${escapeHtml(statusCopy)}</p>
            ${renderDetailRows([
            { label: "Service", value: data.serviceName },
            { label: "Beauty Agent", value: data.agentName },
            { label: "When", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
          ])}
          `,
          ctaLabel: statusUpper === "CANCELLED" ? "Browse Beauty Agents" : "Open Your Dashboard",
          ctaUrl: statusUpper === "CANCELLED" ? `${APP_URL}/agents` : `${APP_URL}/dashboard`,
        }),
      };
    }

    case "BOOKING_REMINDER":
      return {
        subject: `Reminder: ${data.serviceName || "Your appointment"} ${data.timeframe ? `in ${data.timeframe}` : "is coming up"}`,
        html: renderBookingReminderEmail({
          customerName: String(data.customerName || "there"),
          agentName: String(data.agentName || "your beauty agent"),
          agentAvatar: typeof data.agentAvatar === "string" ? data.agentAvatar : undefined,
          serviceName: String(data.serviceName || "Beauty appointment"),
          serviceCategory: typeof data.serviceCategory === "string" ? data.serviceCategory : undefined,
          serviceImage: typeof data.serviceImage === "string" ? data.serviceImage : undefined,
          date: typeof data.date === "string" ? data.date : undefined,
          time: typeof data.time === "string" ? data.time : undefined,
          address: typeof data.address === "string" ? data.address : undefined,
          timeframe: typeof data.timeframe === "string" ? data.timeframe : undefined,
          refCode: ref || undefined,
          ctaUrl: `${APP_URL}/dashboard`,
        }),
      };

    case "ACCOUNT_BANNED": {
      const banReason =
        typeof data.reason === "string" && data.reason.trim()
          ? data.reason.trim()
          : "Your account did not meet Everything Beauty safety and compliance guidelines.";
      return {
        subject: "Important notice: your Everything Beauty account has been suspended",
        html: renderEmailShell({
          preheader: "Your Everything Beauty account has been suspended. Reply to reach Customer Service.",
          heading: "Your account has been suspended",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0 0 14px;">Your Everything Beauty account has been banned by our safety and compliance team and can no longer be used to sign in or book appointments.</p>
            <div style="margin:14px 0;padding:12px 14px;border-left:3px solid #E11D48;background:#FFF1F2;border-radius:0 12px 12px 0;">
              <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#9F1239;">Reason</p>
              <p style="margin:0;font-size:14px;color:#3B2F4A;white-space:pre-line;">${escapeHtml(banReason)}</p>
            </div>
            <p style="margin:0;">If you believe this was a mistake or would like to appeal, please reply directly to this email or contact our Customer Service team below.</p>
          `,
          ctaLabel: "Contact Customer Service",
          ctaUrl: `${APP_URL}/contact`,
        }),
      };
    }

    case "ACCOUNT_RESTORED":
      return {
        subject: "Your Everything Beauty account has been restored",
        html: renderEmailShell({
          preheader: "You can now sign back into your Everything Beauty account.",
          heading: "Your account is active again",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0 0 12px;">Our compliance team has lifted the suspension on your Everything Beauty account. You can sign back in anytime.</p>
            ${data.note ? `<p style="margin:0;color:#5E586B;">Note from our team: ${escapeHtml(data.note)}</p>` : ""}
          `,
          ctaLabel: "Sign In",
          ctaUrl: `${APP_URL}/auth`,
        }),
      };

    case "ADMIN_TRANSFER_SENT": {
      const amountLabel = formatNaira(data.amountNgn) || "₦0";
      const kindLabel =
        data.transferType === "payout"
          ? "payout"
          : data.transferType === "goodwill"
            ? "credit transfer"
            : "refund transfer";
      return {
        subject: `Transfer of ${amountLabel} sent to your bank — Everything Beauty`,
        html: renderEmailShell({
          preheader: `Everything Beauty sent ${amountLabel} to ${data.bankName || "your bank"}.`,
          heading: `${amountLabel} is on its way to your bank`,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0 0 14px;">Our operations team just sent a ${escapeHtml(kindLabel)} of <strong>${escapeHtml(amountLabel)}</strong> directly to your bank account.</p>
            ${renderDetailRows([
            { label: "Amount", value: amountLabel },
            { label: "Bank", value: data.bankName },
            { label: "Account", value: data.maskedAccount },
            { label: "Note", value: data.reason },
            { label: "Reference", value: data.reference },
          ])}
            <p style="margin:12px 0 0;color:#5E586B;">Nigerian bank transfers typically arrive within minutes. Reply to this email if you need any assistance.</p>
          `,
          ctaLabel: "Open Everything Beauty",
          ctaUrl: `${APP_URL}/dashboard`,
        }),
      };
    }

    case "AGENT_VERIFIED":
      return {
        subject: "You're verified on Everything Beauty",
        html: renderEmailShell({
          preheader: "Your beauty agent profile is now verified and open for bookings.",
          heading: "Welcome — your studio is verified",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 12px;">Your Everything Beauty agent profile has been approved. Customers can now find you, browse your services, and book you directly.</p>
            <p style="margin:0;color:#6E657A;">Tip: Beauty Agents with at least three clear photos of their real work get booked much faster.</p>
          `,
          ctaLabel: "Open Studio Dashboard",
          ctaUrl: `${APP_URL}/agent/dashboard`,
        }),
      };

    case "AGENT_REJECTED": {
      const reasonText = typeof data.reason === "string" ? data.reason.trim() : "";
      const reasonBlock = reasonText
        ? `
          <div style="margin:16px 0;padding:12px 14px;border-left:3px solid #D97706;background:#FFFBEB;border-radius:0 12px 12px 0;">
            <p style="margin:0 0 4px;font-size:13px;font-weight:700;color:#92400E;">What needs to be updated</p>
            <p style="margin:0;font-size:14px;color:#3B2F4A;white-space:pre-line;">${escapeHtml(reasonText)}</p>
          </div>
        `
        : "";

      return {
        subject: "A quick update on your beauty agent verification",
        html: renderEmailShell({
          preheader: reasonText || "Please update a few profile details so we can verify your account.",
          heading: "Your verification needs a quick update",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 12px;">Our team reviewed your beauty agent profile and couldn't approve it just yet.</p>
            ${reasonBlock || `<p style="margin:0 0 12px;">Please make sure your Government ID photo, live selfie, guarantor details, and portfolio photos are clear and accurate, then resubmit from your dashboard.</p>`}
            <p style="margin:0;">Once you update those details, we will re-check your account right away. If anything is unclear, just reply to this email and we'll help.</p>
          `,
          ctaLabel: "Update Verification Details",
          ctaUrl: `${APP_URL}/agent/dashboard`,
        }),
      };
    }

    case "AGENT_ACCOUNT_UPGRADED": {
      const displayName = String(data.agentName || data.name || "there").trim();
      const areaLabel = String(data.areaLabel || "Lagos").trim();
      const alreadySaved = String(data.alreadySaved || "your name, phone number, and profile details").trim();
      const authMethod = String(data.authMethod || "email").toLowerCase() === "google" ? "google" : "email";
      const userEmail = typeof data.userEmail === "string" ? data.userEmail.trim() : "";
      const rawCtaUrl = typeof data.ctaUrl === "string" ? data.ctaUrl.trim() : "";
      const defaultPath = `/auth?redirect=${encodeURIComponent("/agent/dashboard?tab=profile&complete=1")}${
        authMethod === "google"
          ? "&hint=google"
          : `${userEmail ? `&email=${encodeURIComponent(userEmail)}` : ""}&hint=email`
      }`;
      const ctaUrl = sanitizeHttpUrl(rawCtaUrl) || `${APP_URL}${defaultPath}`;

      const rawMissing = Array.isArray(data.missingItems)
        ? (data.missingItems as Array<{ title?: string; detail?: string }>).filter(
            (item) => item && typeof item.title === "string" && item.title.trim().length > 0
          )
        : [
            {
              title: "Primary beauty category & years of experience",
              detail: "Helps customers searching for your exact craft find you right away.",
            },
            {
              title: "Short studio bio",
              detail: "Lets new customers know your style and standards before they book.",
            },
            {
              title: "Services & transparent pricing",
              detail: "Customers book much faster when they can see your prices and real photos of your work.",
            },
            {
              title: "Quick ID verification",
              detail: "Unlocks your verified badge so customers feel confident booking you.",
            },
          ];

      const checklistHtml = rawMissing
        .map((item, idx) => {
          const borderRule = idx < rawMissing.length - 1 ? "border-bottom:1px solid #EFEAF6;" : "";
          return `
            <tr>
              <td style="padding:12px 0;${borderRule}vertical-align:top;">
                <div style="font-size:14px;font-weight:700;color:#191421;line-height:1.4;">
                  ${escapeHtml(item.title || "")}
                </div>
                ${
                  item.detail
                    ? `<div style="font-size:13px;color:#5E586B;line-height:1.55;margin-top:3px;">${escapeHtml(item.detail)}</div>`
                    : ""
                }
              </td>
            </tr>
          `;
        })
        .join("");

      const signInGuide =
        authMethod === "google"
          ? `When you tap the button below, tick the agreement box and tap <strong>Sign in with Google</strong> using ${
              userEmail ? `<strong>${escapeHtml(userEmail)}</strong>` : "this Gmail address"
            }. The link remembers your destination and will take you straight to your Beauty Agent profile editor.`
          : `When you tap the button below, ${
              userEmail ? `your email (<strong>${escapeHtml(userEmail)}</strong>) will already be filled in — ` : ""
            }just sign in with your password (or tap Forgot password if needed) and it will take you straight to your Beauty Agent profile editor.`;

      return {
        subject: "We switched your Everything Beauty account to a Beauty Agent profile",
        html: renderEmailShell({
          preheader: `Your Beauty Agent studio is now active — finish a few quick details so customers in ${areaLabel} can find and book you.`,
          heading: "Your Beauty Agent account is now active",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(displayName)},</p>
            <p style="margin:0 0 14px;">Thank you for joining Everything Beauty. We noticed your account was created under our customer signup option — our previous signup screen made the Beauty Agent option easy to miss, so our team has already switched your account to a <strong>Beauty Agent</strong> profile for you.</p>
            <p style="margin:0 0 16px;">Everything you already added (${escapeHtml(alreadySaved)}) is safely saved, so you do not need to start over.</p>
            <div style="border-left:3px solid #6C35A6;padding:6px 0 6px 16px;margin:16px 0 18px;font-size:14px;line-height:1.6;color:#191421;">
              Complete Beauty Agent profiles with clear pricing and real photos of your work naturally stand out and attract more bookings from customers looking around <strong>${escapeHtml(areaLabel)}</strong>.
            </div>
            <p style="margin:0 0 6px;font-size:14px;font-weight:700;color:#191421;">Just a few quick fields left to finish:</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:6px 0 18px;border-top:1px solid #EFEAF6;border-bottom:1px solid #EFEAF6;">
              ${checklistHtml}
            </table>
            <p style="margin:0 0 14px;font-size:13.5px;line-height:1.6;color:#5E586B;">${signInGuide}</p>
            <p style="margin:0;font-size:14px;line-height:1.6;color:#3E3749;">Warm regards,<br /><strong style="color:#191421;">Confidence &amp; the Everything Beauty Team</strong></p>
          `,
          ctaLabel: "Complete Your Beauty Agent Profile",
          ctaUrl,
          footerNote:
            "Need help adding your services, photos, or pricing? Reply directly to this email and our team will assist you right away.",
        }),
      };
    }

    case "ADMIN_DIRECT_NOTE": {
      const noteSubject =
        typeof data.subject === "string" && data.subject.trim()
          ? data.subject.trim()
          : "A quick message about your beauty agent profile";
      const noteMessage =
        typeof data.message === "string" && data.message.trim()
          ? data.message.trim()
          : "Our team has a quick update regarding your Everything Beauty agent profile. Please open your dashboard to review.";

      return {
        subject: noteSubject,
        html: renderEmailShell({
          preheader: noteMessage.slice(0, 120),
          heading: noteSubject,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 16px;white-space:pre-line;">${escapeHtml(noteMessage)}</p>
            <p style="margin:0;color:#6E657A;">You can reply directly to this email if you have any questions, or open your studio dashboard below.</p>
          `,
          ctaLabel: "Open Studio Dashboard",
          ctaUrl: `${APP_URL}/agent/dashboard`,
        }),
      };
    }

    case "WELCOME_AGENT":
      return {
        subject: "Welcome to Everything Beauty",
        html: renderEmailShell({
          preheader: "Set up your studio profile and publish your first service.",
          heading: "Let's set up your studio",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">Glad to have you with us. Add your services, upload clear photos of your real work, and set your weekly hours so we can verify your profile and start sending customers your way.</p>
          `,
          ctaLabel: "Complete Studio Setup",
          ctaUrl: `${APP_URL}/agent/dashboard`,
        }),
      };

    case "WELCOME_CLIENT":
      return {
        subject: "Welcome to Everything Beauty",
        html: renderEmailShell({
          preheader: "Discover verified hairstylists, makeup artists, nail techs, and barbers near you.",
          heading: "Beauty that comes to you",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">Your account is ready. Browse verified beauty agents near you, look through real portfolios, and book trusted beauty agents straight to your doorstep or at their studio.</p>
          `,
          ctaLabel: "Explore Beauty Agents",
          ctaUrl: `${APP_URL}/agents`,
        }),
      };

    case "COMPLETE_PROFILE_NUDGE": {
      const isAgent = data.role === "agent";
      return {
        subject: isAgent
          ? "Finish your beauty agent profile to start getting booked"
          : "Finish setting up your profile for faster bookings",
        html: renderEmailShell({
          preheader: isAgent
            ? "Add your specialty, area, and photos so customers can book you."
            : "Save your location and phone number so booking takes seconds.",
          heading: isAgent ? "You're one step from getting verified" : "Finish setting up your profile",
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">${isAgent
              ? "You started setting up your studio account, but a few details are still missing. Add your specialty, service area, and real photos so we can verify your profile."
              : "Save your preferred area and phone number once so you never have to re-type them when booking."
            }</p>
          `,
          ctaLabel: isAgent ? "Complete Beauty Agent Profile" : "Finish Your Profile",
          ctaUrl: isAgent ? `${APP_URL}/agent/dashboard` : `${APP_URL}/customer/profile`,
        }),
      };
    }

    case "SOCIAL_PROFILE_VIEW": {
      const cleanArea = extractBroadArea(data.viewerLocation);
      const subject = cleanArea
        ? `Someone in ${cleanArea} just checked out your profile`
        : "Someone just checked out your profile on Everything Beauty";
      const heading = cleanArea
        ? `Eyes on your profile in ${cleanArea}`
        : "Your profile just got a fresh look";
      const preheader = cleanArea
        ? `A potential customer in ${cleanArea} just opened your Everything Beauty page — see your studio activity.`
        : "A potential customer just looked through your Everything Beauty profile.";
      const viewerPhrase = cleanArea
        ? `Someone browsing from <strong>${escapeHtml(cleanArea)}</strong>`
        : "A potential customer";
      const localTip = cleanArea
        ? `Customers in ${escapeHtml(cleanArea)} usually compare two or three Beauty Agents before booking. Keeping your availability open and photos fresh makes it easy for them to pick you.`
        : "Customers usually compare two or three Beauty Agents before booking. Keeping your availability open and photos fresh makes it easy for them to pick you.";

      return {
        subject,
        html: renderEmailShell({
          preheader,
          heading,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;">${viewerPhrase} just checked out your profile${data.serviceName ? ` while looking at <strong>${escapeHtml(data.serviceName)}</strong>` : ""} on Everything Beauty.</p>
            <div style="border-left:3px solid #6C35A6;padding:6px 0 6px 16px;margin:10px 0 14px;font-size:14px;line-height:1.6;color:#191421;">
              ${localTip}
            </div>
            ${renderDetailRows([
            { label: "Visitor area", value: cleanArea || "Nearby" },
            { label: "Viewed", value: data.serviceName || "Your studio profile" },
          ])}
          `,
          ctaLabel: "Check Your Studio Activity",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=insights`,
        }),
      };
    }

    case "SOCIAL_SERVICE_LIKE": {
      const cleanArea = extractBroadArea(data.viewerLocation) || extractBroadArea(data.serviceLocation);
      const locationText = cleanArea || "your area";
      const serviceTitle = String(data.serviceName || "").trim();
      const safeServiceImg = sanitizeHttpUrl(data.serviceImage);
      const likesNum = Number(data.likesCount || 0);
      const savesNum = Number(data.savesCount || 0);
      const mediaHtml = safeServiceImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeServiceImg)}"
                   alt="${escapeHtml(serviceTitle || "Your service")}"
                   width="560"
                   style="display:block;width:100%;max-height:260px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";

      return {
        subject: serviceTitle
          ? cleanArea
            ? `Someone in ${cleanArea} just liked "${serviceTitle}"`
            : `Your post "${serviceTitle}" just got a new like`
          : cleanArea
            ? `Someone in ${cleanArea} just liked your work`
            : "Your work is getting noticed",
        html: renderEmailShell({
          preheader: `Someone in ${locationText} just liked your post — see who is eyeing your work.`,
          heading: cleanArea
            ? `Your work caught eyes in ${cleanArea}`
            : "Your work is getting noticed",
          mediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;">A customer in <strong>${escapeHtml(locationText)}</strong> just liked ${serviceTitle ? `<strong>${escapeHtml(serviceTitle)}</strong>` : "your service"}.</p>
            <div style="border-left:3px solid #F59E0B;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
              You are building real momentum — Beauty Agents who stay active and share their link on WhatsApp status turn likes into paid bookings fastest.
            </div>
            ${renderDetailRows([
            { label: "Service", value: serviceTitle },
            { label: "Viewer area", value: cleanArea || "" },
            { label: "Likes so far", value: likesNum > 0 ? String(likesNum) : "" },
            { label: "Saves so far", value: savesNum > 0 ? String(savesNum) : "" },
          ])}
          `,
          ctaLabel: "View Your Insights",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=insights`,
        }),
      };
    }

    case "CHAT_UNREAD_ALERT": {
      const recipientRole = String(data.recipientRole || "AGENT").toUpperCase();
      const senderName = String(data.senderName || "Someone");
      const serviceName = typeof data.serviceName === "string" ? data.serviceName : undefined;
      const ctaUrl =
        recipientRole === "AGENT"
          ? `${APP_URL}/agent/dashboard?tab=messages`
          : `${APP_URL}/dashboard?tab=messages`;

      return {
        subject: serviceName
          ? `New message from ${senderName} about ${serviceName}`
          : `New message from ${senderName}`,
        html: renderUnreadChatNotificationEmail({
          recipientName: String(data.recipientName || "there"),
          senderName,
          senderAvatar: typeof data.senderAvatar === "string" ? data.senderAvatar : undefined,
          serviceName,
          serviceImage: typeof data.serviceImage === "string" ? data.serviceImage : undefined,
          isPreBooking: Boolean(data.isPreBooking),
          messagePreview: String(data.messagePreview || "Sent you a message."),
          ctaUrl,
        }),
      };
    }

    case "SOCIAL_ENGAGEMENT_DIGEST": {
      const safeImg = sanitizeHttpUrl(data.serviceImage);
      const serviceTitle = String(data.serviceName || "your service");
      const primaryLoc = String(data.primaryLocation || "Lagos").trim();
      const rawLocs = Array.isArray(data.locations)
        ? data.locations.filter((l): l is string => typeof l === "string" && l.trim().length > 0)
        : [primaryLoc];
      const uniqueLocs = Array.from(new Set(rawLocs)).slice(0, 4);
      const viewsN = Number(data.viewsCount || 0);
      const likesN = Number(data.likesCount || 0);
      const savesN = Number(data.savesCount || 0);

      const statParts: string[] = [];
      if (viewsN > 0) statParts.push(`${viewsN} ${viewsN === 1 ? "view" : "views"}`);
      if (likesN > 0) statParts.push(`${likesN} ${likesN === 1 ? "like" : "likes"}`);
      if (savesN > 0) statParts.push(`${savesN} ${savesN === 1 ? "save" : "saves"}`);
      const summaryLine = statParts.length > 0 ? statParts.join(" · ") : "Fresh activity";

      const leadSubject =
        savesN > 0
          ? `${savesN} ${savesN === 1 ? "person" : "people"} in ${primaryLoc} saved your ${serviceTitle}`
          : likesN > 0
            ? `Your ${serviceTitle} got liked in ${primaryLoc}`
            : `People in ${primaryLoc} are checking out your ${serviceTitle}`;

      const mediaHtml = safeImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeImg)}"
                   alt="${escapeHtml(serviceTitle)}"
                   width="560"
                   style="display:block;width:100%;max-height:280px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";

      const otherPosts = Array.isArray(data.otherPosts)
        ? (data.otherPosts as Array<{ name?: string; views?: number; likes?: number; saves?: number }>).filter(
          (p) => p && typeof p.name === "string"
        )
        : [];
      const otherPostsHtml =
        otherPosts.length > 0
          ? `<div style="margin:16px 0 0;padding-top:14px;border-top:1px solid #EAE2F3;">
               <div style="font-size:13px;font-weight:700;color:#191421;margin-bottom:8px;">Also getting attention</div>
               ${otherPosts
            .map((p) => {
              const bits: string[] = [];
              if (p.views) bits.push(`${p.views} views`);
              if (p.likes) bits.push(`${p.likes} likes`);
              if (p.saves) bits.push(`${p.saves} saves`);
              return `<p style="margin:0 0 6px;font-size:13px;color:#5E586B;"><strong style="color:#191421;">${escapeHtml(p.name || "")}</strong> — ${escapeHtml(bits.join(" · ") || "Active")}</p>`;
            })
            .join("")}
             </div>`
          : "";

      return {
        subject: leadSubject,
        html: renderEmailShell({
          preheader: `${summaryLine} from ${uniqueLocs.join(", ")} on Everything Beauty.`,
          heading: `Customers in ${primaryLoc} are eyeing your work`,
          mediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;">Your post <strong>${escapeHtml(serviceTitle)}</strong> picked up fresh interest from customers in <strong>${escapeHtml(uniqueLocs.join(" · "))}</strong>.</p>
            <div style="border-left:3px solid #F59E0B;padding:6px 0 6px 16px;margin:10px 0 16px;">
              <div style="font-size:15px;font-weight:700;color:#191421;">${escapeHtml(summaryLine)}</div>
              <div style="font-size:13px;color:#5E586B;margin-top:2px;">Viewer locations: ${escapeHtml(uniqueLocs.join(", "))}</div>
            </div>
            <p style="margin:0;color:#4C4659;">Saves and views from nearby areas are the strongest sign that customers are comparing options to book. Sharing this link on WhatsApp status or keeping your hours open helps turn these views into paid bookings.</p>
            ${otherPostsHtml}
          `,
          ctaLabel: "View Your Post Insights",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=insights`,
        }),
      };
    }

    case "SOCIAL_SERVICE_MILESTONE": {
      const count = Number(data.count || 1);
      const metric =
        data.metric === "saves"
          ? "saves"
          : data.metric === "likes"
            ? "likes"
            : "views";
      const metricSingular =
        metric === "saves" ? "save" : metric === "likes" ? "like" : "view";
      const metricLabel = count === 1 ? metricSingular : metric;
      const serviceTitle = String(data.serviceName || "your service").trim();
      const cleanArea = extractBroadArea(data.viewerLocation) || extractBroadArea(data.serviceLocation);
      const safeServiceImg = sanitizeHttpUrl(data.serviceImage);
      const mediaHtml = safeServiceImg
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeServiceImg)}"
                   alt="${escapeHtml(serviceTitle)}"
                   width="560"
                   style="display:block;width:100%;max-height:260px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";

      const encouragement =
        metric === "saves"
          ? "People save posts they plan to come back and book — you are moving in the right direction."
          : metric === "likes"
            ? "Customers love your work. Keeping your weekly hours fresh makes it easy for them to book you."
            : "Customers nearby are discovering your work. Sharing your profile link on WhatsApp status helps turn views into bookings.";

      return {
        subject:
          metric === "saves"
            ? cleanArea
              ? `Someone in ${cleanArea} saved "${serviceTitle}" to book later`
              : `Someone saved "${serviceTitle}" to book later`
            : cleanArea
              ? `Your "${serviceTitle}" just hit ${count} ${metricLabel} in ${cleanArea}`
              : `Your service hit ${count} ${metricLabel}`,
        html: renderEmailShell({
          preheader: cleanArea
            ? `${serviceTitle} just reached ${count} ${metricLabel} — fresh interest from ${cleanArea}.`
            : `${serviceTitle} just reached ${count} ${metricLabel} on Everything Beauty.`,
          heading:
            metric === "saves"
              ? cleanArea
                ? `Saved to book later in ${cleanArea}`
                : `${count} ${metricLabel} — customers want to come back`
              : `${count} ${metricLabel} and growing`,
          mediaHtml,
          bodyHtml: `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;"><strong>${escapeHtml(serviceTitle)}</strong> just reached <strong>${count} ${metricLabel}</strong>${cleanArea ? ` with fresh interest from <strong>${escapeHtml(cleanArea)}</strong>` : ""} on Everything Beauty.</p>
            <div style="border-left:3px solid #F59E0B;padding:4px 0 4px 16px;font-size:14px;line-height:1.6;color:#191421;margin:8px 0 6px;">
              ${escapeHtml(encouragement)}
            </div>
            ${renderDetailRows([
            { label: "Service", value: serviceTitle },
            { label: "Viewer area", value: cleanArea || "" },
            { label: "Views", value: Number(data.viewsCount || 0) > 0 ? String(data.viewsCount) : "" },
            { label: "Likes", value: Number(data.likesCount || 0) > 0 ? String(data.likesCount) : "" },
            { label: "Saves", value: Number(data.savesCount || 0) > 0 ? String(data.savesCount) : "" },
          ])}
          `,
          ctaLabel: "View Your Insights",
          ctaUrl: `${APP_URL}/agent/dashboard?tab=insights`,
        }),
      };
    }

    case "CONTACT_MESSAGE":
      return {
        subject: `Contact message: ${data.subject || "General inquiry"} — ${data.name || "Visitor"}`,
        html: renderEmailShell({
          preheader: `New message from ${data.name || "a visitor"} via Everything Beauty.`,
          heading: `Message from ${data.name || "a visitor"}`,
          bodyHtml: `
            ${renderDetailRows([
            { label: "From", value: data.name },
            { label: "Email", value: data.email },
            { label: "Topic", value: data.subject },
          ])}
            <p style="margin:20px 0 0;white-space:pre-line;color:#191421;">${escapeHtml(data.message)}</p>
          `,
          footerNote: "Reply directly to this email to respond to the sender.",
        }),
      };

    case "PROMO_CAMPAIGN":
    default: {
      const safeMedia = sanitizeHttpUrl(data.imageUrl);
      const rawCtaUrl = typeof data.ctaUrl === "string" ? data.ctaUrl.trim() : "";
      const resolvedCtaUrl = rawCtaUrl.startsWith("/")
        ? `${APP_URL}${rawCtaUrl}`
        : sanitizeHttpUrl(rawCtaUrl) || `${APP_URL}/services?all=true`;
      const mediaHtml = safeMedia
        ? `
          <tr>
            <td style="padding:6px 0 18px;">
              <img src="${escapeHtml(safeMedia)}"
                   alt="${escapeHtml(data.heading || "Everything Beauty")}"
                   width="560"
                   style="display:block;width:100%;max-height:260px;object-fit:cover;border-radius:16px;border:0;" />
            </td>
          </tr>
        `
        : "";

      return {
        subject: data.subject || "Fresh beauty picks this week — Everything Beauty",
        html: renderEmailShell({
          preheader: data.preheader || data.message || "Verified beauty agents ready to come to you.",
          heading: data.heading || "Book your next session at home",
          mediaHtml,
          bodyHtml: data.bodyHtml || `
            <p style="margin:0 0 12px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;white-space:pre-line;">${escapeHtml(data.message || "Verified makeup artists, hairstylists, nail technicians, and barbers have open slots near you this week.")}</p>
          `,
          ctaLabel: data.ctaLabel || "Browse Services",
          ctaUrl: resolvedCtaUrl,
        }),
      };
    }
  }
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
    const resendApiKey = Deno.env.get("RESEND_API_KEY");
    const fromEmail = Deno.env.get("RESEND_FROM_EMAIL") || DEFAULT_FROM;

    if (!resendApiKey) {
      console.warn("RESEND_API_KEY is not configured in Supabase Edge Function secrets.");
      return new Response(
        JSON.stringify({
          success: false,
          warning: "RESEND_API_KEY is not configured in Supabase secrets.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const payload = (await req.json()) as SendEmailPayload;
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const monitorCronSecret = (Deno.env.get("MONITOR_CRON_SECRET") || "").trim();
    const reqMonitorSecret = (req.headers.get("x-monitor-secret") || "").trim();
    const isInternalService =
      isServiceRoleBearer(req, serviceRoleKey) ||
      Boolean(monitorCronSecret && reqMonitorSecret === monitorCronSecret);

    let callerUserId: string | null = null;
    if (!isInternalService && supabaseUrl && supabaseAnonKey) {
      const authHeader = req.headers.get("Authorization") || "";
      if (authHeader.startsWith("Bearer ") && authHeader.slice(7).trim() !== supabaseAnonKey) {
        try {
          const userClient = createClient(supabaseUrl, supabaseAnonKey, {
            global: { headers: { Authorization: authHeader } },
            auth: { autoRefreshToken: false, persistSession: false },
          });
          const { data: userData } = await userClient.auth.getUser();
          callerUserId = userData?.user?.id || null;
        } catch {
          callerUserId = null;
        }
      }
    }

    const adminClient =
      supabaseUrl && serviceRoleKey
        ? createClient(supabaseUrl, serviceRoleKey, {
          auth: { autoRefreshToken: false, persistSession: false },
        })
        : null;

    const isSocialSignal = Boolean(payload.template && SOCIAL_SIGNAL_TEMPLATES.has(payload.template));

    if (!isInternalService) {
      const ipHash = await hashIdentifier(`ip:${extractClientIp(req)}`);

      if (isSocialSignal) {
        // Social engagement alerts (profile views, likes, saves) work for both guests and signed-in visitors,
        // but NEVER allow arbitrary client-supplied "to" addresses — recipient MUST resolve from an agent user ID in DB.
        payload.to = undefined;
        if (!payload.recipientUserId || !/^[0-9a-f-]{32,40}$/i.test(payload.recipientUserId)) {
          return new Response(
            JSON.stringify({ success: false, error: "Valid recipientUserId is required." }),
            { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
        if (callerUserId && callerUserId === payload.recipientUserId) {
          return new Response(
            JSON.stringify({ success: true, skipped: "self_activity" }),
            { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        // Only allow social engagement alerts to target real Beauty Agent accounts (never customer inboxes)
        if (adminClient) {
          const { data: targetRow } = await adminClient
            .from("profiles")
            .select("user_type")
            .eq("id", payload.recipientUserId)
            .maybeSingle();
          if (targetRow?.user_type !== "agent") {
            return new Response(
              JSON.stringify({ success: true, skipped: "non_agent_target" }),
              { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
            );
          }
        }

        const limitedSocialIp = await enforceRateLimit({
          bucket: "email:social:ip:10m",
          identifier: ipHash,
          maxHits: 12,
          windowSeconds: 600,
          corsHeaders,
          adminClient,
        });
        if (limitedSocialIp) return limitedSocialIp;

        // Resolve broad visitor neighborhood/city server-side (geo headers -> IP lookup -> sanitized saved area)
        const resolvedArea = await resolveViewerAreaForEmail(req, payload.data?.viewerLocation);
        if (resolvedArea) {
          payload.data = { ...(payload.data || {}), viewerLocation: resolvedArea };
        }
      } else if (!callerUserId) {
        // Unauthenticated callers can only submit contact form messages (strictly to our inbox) or welcome emails
        if (!payload.template || !PUBLIC_EMAIL_TEMPLATES.has(payload.template)) {
          return new Response(
            JSON.stringify({ success: false, error: "Authentication required to send this email." }),
            { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }

        if (payload.template === "CONTACT_MESSAGE") {
          const limited = await enforceRateLimit({
            bucket: "email:contact:ip:1h",
            identifier: ipHash,
            maxHits: 3,
            windowSeconds: 3600,
            message: "Too many messages sent from this device. Please wait a bit before sending another.",
            corsHeaders,
            adminClient,
          });
          if (limited) return limited;
          // Force contact form messages strictly to Everything Beauty's company inboxes
          payload.to = SUPPORT_INBOX_EMAILS;
          payload.recipientUserId = undefined;
        } else {
          // WELCOME_CLIENT / WELCOME_AGENT right after signup
          const limitedIp = await enforceRateLimit({
            bucket: "email:welcome:ip:1h",
            identifier: ipHash,
            maxHits: 4,
            windowSeconds: 3600,
            corsHeaders,
            adminClient,
          });
          if (limitedIp) return limitedIp;
        }
      } else {
        // Authenticated caller rate limit (generous for normal bookings/updates, blocks Resend quota abuse)
        const limitedUser = await enforceRateLimit({
          bucket: "email:user:10m",
          identifier: callerUserId,
          maxHits: 20,
          windowSeconds: 600,
          message: "Too many email notifications triggered in a short time. Please wait a few minutes.",
          corsHeaders,
          adminClient,
        });
        if (limitedUser) return limitedUser;
      }
    }

    let recipients = (Array.isArray(payload.to) ? payload.to : [payload.to])
      .filter((e): e is string => typeof e === "string" && e.includes("@"));

    if (recipients.length === 0 && payload.recipientUserId) {
      const resolved = await resolveEmailByUserId(payload.recipientUserId);
      if (resolved) recipients = [resolved];
    }

    if (recipients.length === 0) {
      return new Response(JSON.stringify({ success: false, error: "Missing recipient email or recipientUserId" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!isInternalService && recipients.length > 5) {
      return new Response(JSON.stringify({ success: false, error: "Too many recipients in a single request." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Per-recipient cap for public/client calls so no single inbox can be spammed
    if (!isInternalService && payload.template !== "CONTACT_MESSAGE") {
      const primaryRecipientHash = await hashIdentifier(`rcpt:${recipients[0]}`);
      if (isSocialSignal) {
        // Allow immediate buzz alerts when visitors check out a Beauty Agent, capped at 4/hr and 8/day per inbox
        const limitedHour = await enforceRateLimit({
          bucket: "email:social_rcpt:1h",
          identifier: primaryRecipientHash,
          maxHits: 4,
          windowSeconds: 3600,
          corsHeaders,
          adminClient,
        });
        if (limitedHour) {
          return new Response(JSON.stringify({ success: true, skipped: "social_hourly_cap" }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const limitedDay = await enforceRateLimit({
          bucket: "email:social_rcpt:24h",
          identifier: primaryRecipientHash,
          maxHits: 8,
          windowSeconds: 86400,
          corsHeaders,
          adminClient,
        });
        if (limitedDay) {
          return new Response(JSON.stringify({ success: true, skipped: "social_daily_cap" }), {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      } else {
        const isWelcome =
          payload.template === "WELCOME_CLIENT" || payload.template === "WELCOME_AGENT";
        const limitedRcpt = await enforceRateLimit({
          bucket: isWelcome ? "email:welcome_rcpt:24h" : "email:rcpt:10m",
          identifier: primaryRecipientHash,
          maxHits: isWelcome ? 2 : 10,
          windowSeconds: isWelcome ? 86400 : 600,
          corsHeaders,
          adminClient,
        });
        if (limitedRcpt) return limitedRcpt;
      }
    }

    let finalSubject = payload.subject || "";
    let finalHtml = payload.html || "";

    if (payload.template) {
      const rendered = renderTemplate(payload.template, payload.data || {});
      finalSubject = rendered.subject;
      finalHtml = rendered.html;
    }

    if (!finalSubject || !finalHtml) {
      return new Response(JSON.stringify({ success: false, error: "Missing subject/html or valid template" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const resendRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromEmail,
        to: recipients,
        subject: finalSubject,
        html: finalHtml,
        ...(payload.replyTo ? { reply_to: payload.replyTo } : {}),
      }),
    });

    const resendData = await resendRes.json();

    if (!resendRes.ok) {
      console.error("Resend API error:", resendData);
      return new Response(JSON.stringify({ success: false, error: resendData }), {
        status: resendRes.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, data: resendData }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("send-email error:", err);
    return new Response(JSON.stringify({ success: false, error: err?.message || "Email dispatch failed" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
