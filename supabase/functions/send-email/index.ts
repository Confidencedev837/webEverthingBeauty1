import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const APP_URL = "https://www.everythingbeauty.app";
const DEFAULT_FROM = "Everything Beauty <hello@everythingbeauty.app>";

export type EmailTemplateType =
  | "BOOKING_CREATED_CLIENT"
  | "BOOKING_CREATED_AGENT"
  | "BOOKING_STATUS_UPDATE"
  | "BOOKING_REMINDER"
  | "AGENT_VERIFIED"
  | "AGENT_REJECTED"
  | "WELCOME_CLIENT"
  | "WELCOME_AGENT"
  | "COMPLETE_PROFILE_NUDGE"
  | "SOCIAL_PROFILE_VIEW"
  | "SOCIAL_SERVICE_LIKE"
  | "SOCIAL_SERVICE_MILESTONE"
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
  return `NGN ${num.toLocaleString("en-NG")}`;
}

function renderDetailTable(rows: Array<{ label: string; value?: unknown }>): string {
  const validRows = rows.filter(
    (r) => r.value !== null && r.value !== undefined && String(r.value).trim() !== ""
  );
  if (validRows.length === 0) return "";

  const rowHtml = validRows
    .map((r, idx) => {
      const borderRule = idx < validRows.length - 1 ? "border-bottom:1px solid #EFEAF6;" : "";
      return `
        <tr>
          <td style="padding:11px 0;${borderRule}font-size:13px;line-height:1.45;color:#6E657A;font-weight:500;vertical-align:top;width:36%;">
            ${escapeHtml(r.label)}
          </td>
          <td style="padding:11px 0;${borderRule}font-size:14px;line-height:1.45;color:#191421;font-weight:600;text-align:right;vertical-align:top;">
            ${escapeHtml(r.value)}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 8px;background:#FAF8FC;border:1px solid #EFEAF6;border-radius:14px;">
      <tr>
        <td style="padding:4px 20px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
            ${rowHtml}
          </table>
        </td>
      </tr>
    </table>
  `;
}

function sanitizeHttpUrl(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return "";
  return trimmed;
}

/**
 * Compact, utility-first notification layout (Snapchat-direct + Google-clean):
 * Shows the service media front and center with crisp appointment facts and a single action,
 * avoiding mini-landing-page banners or marketing filler.
 */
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
  const timeframeLabel = opts.timeframe ? `In ${opts.timeframe}` : "Coming up";
  const headline = opts.timeframe
    ? `Your appointment is in ${opts.timeframe}`
    : "Your appointment is coming up";
  const preheader = `${opts.serviceName} with ${opts.agentName}${opts.date ? ` on ${opts.date}` : ""}${opts.time ? ` at ${opts.time}` : ""}.`;

  const mediaCardHtml = safeImage
    ? `
      <tr>
        <td style="padding:0 24px 18px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E5E7EB;border-radius:14px;overflow:hidden;background:#FFFFFF;">
            <tr>
              <td style="padding:0;line-height:0;background:#F3F4F6;">
                <img src="${escapeHtml(safeImage)}"
                     alt="${escapeHtml(opts.serviceName)}"
                     width="472"
                     style="display:block;width:100%;max-height:240px;object-fit:cover;border:0;" />
              </td>
            </tr>
            <tr>
              <td style="padding:14px 16px;border-top:1px solid #F0F1F4;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                  <tr>
                    <td style="vertical-align:middle;">
                      <div style="font-size:15px;font-weight:700;color:#111827;line-height:1.3;">
                        ${escapeHtml(opts.serviceName)}
                      </div>
                      <div style="font-size:13px;font-weight:500;color:#6B7280;line-height:1.4;margin-top:2px;">
                        with ${escapeHtml(opts.agentName)}${opts.serviceCategory ? ` · ${escapeHtml(opts.serviceCategory)}` : ""}
                      </div>
                    </td>
                    ${
                      safeAvatar
                        ? `
                          <td align="right" style="vertical-align:middle;width:40px;padding-left:12px;">
                            <img src="${escapeHtml(safeAvatar)}"
                                 alt="${escapeHtml(opts.agentName)}"
                                 width="34"
                                 height="34"
                                 style="display:block;width:34px;height:34px;border-radius:9999px;object-fit:cover;border:1px solid #E5E7EB;" />
                          </td>
                        `
                        : ""
                    }
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    `
    : "";

  const factRows = [
    { label: "Service", value: safeImage ? "" : opts.serviceName },
    { label: "Date", value: opts.date },
    { label: "Time", value: opts.time },
    { label: "Specialist", value: opts.agentName },
    { label: "Address", value: opts.address },
    { label: "Reference", value: opts.refCode },
  ].filter((r) => r.value && String(r.value).trim() !== "");

  const factRowsHtml = factRows
    .map((r, idx) => {
      const border = idx < factRows.length - 1 ? "border-bottom:1px solid #F0F1F4;" : "";
      return `
        <tr>
          <td style="padding:10px 0;${border}font-size:13px;line-height:1.4;color:#6B7280;font-weight:500;width:32%;vertical-align:top;">
            ${escapeHtml(r.label)}
          </td>
          <td style="padding:10px 0;${border}font-size:13.5px;line-height:1.4;color:#111827;font-weight:600;text-align:right;vertical-align:top;">
            ${escapeHtml(r.value)}
          </td>
        </tr>
      `;
    })
    .join("");

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(headline)}</title>
</head>
<body style="margin:0;padding:0;background:#F6F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeHtml(preheader)}
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F7F9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
          <!-- Compact brand bar -->
          <tr>
            <td style="padding:18px 24px 16px;border-bottom:1px solid #F0F1F4;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:15px;font-weight:700;color:#32104D;letter-spacing:-0.02em;vertical-align:middle;">
                    Everything Beauty
                  </td>
                  <td align="right" style="font-size:12px;font-weight:600;color:#6C35A6;vertical-align:middle;">
                    ${escapeHtml(timeframeLabel)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Direct headline -->
          <tr>
            <td style="padding:22px 24px 16px;">
              <h1 style="margin:0 0 6px;font-size:20px;line-height:1.3;font-weight:700;color:#111827;letter-spacing:-0.02em;">
                ${escapeHtml(headline)}
              </h1>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#4B5563;">
                Hi ${escapeHtml(opts.customerName)}, your session with ${escapeHtml(opts.agentName)} is scheduled soon.
              </p>
            </td>
          </tr>

          <!-- Service media preview -->
          ${mediaCardHtml}

          <!-- Scannable appointment facts -->
          ${
            factRowsHtml
              ? `
                <tr>
                  <td style="padding:0 24px 20px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                      ${factRowsHtml}
                    </table>
                  </td>
                </tr>
              `
              : ""
          }

          <!-- Single utility CTA -->
          <tr>
            <td style="padding:2px 24px 24px;">
              <a href="${escapeHtml(opts.ctaUrl)}"
                 style="display:inline-block;background:#6C35A6;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;line-height:1;padding:13px 22px;border-radius:10px;">
                View Appointment
              </a>
            </td>
          </tr>

          <!-- Quiet 1-line utility footer -->
          <tr>
            <td style="padding:14px 24px;background:#FAFAFB;border-top:1px solid #F0F1F4;font-size:12px;line-height:1.5;color:#6B7280;">
              Need to reschedule or message your specialist? Open your dashboard in Everything Beauty.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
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
  const tagLabel = opts.isPreBooking ? "New inquiry" : "Booking message";
  const headline = `New message from ${opts.senderName}`;
  const preheader = `${opts.senderName}: "${opts.messagePreview}"`;

  return `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(headline)}</title>
</head>
<body style="margin:0;padding:0;background:#F6F7F9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif;color:#111827;-webkit-font-smoothing:antialiased;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
    ${escapeHtml(preheader)}
  </div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F7F9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#FFFFFF;border:1px solid #E5E7EB;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:18px 24px 16px;border-bottom:1px solid #F0F1F4;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-size:15px;font-weight:700;color:#32104D;letter-spacing:-0.02em;">
                    Everything Beauty
                  </td>
                  <td align="right" style="font-size:12px;font-weight:600;color:#6C35A6;">
                    ${escapeHtml(tagLabel)}
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:22px 24px 14px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  ${
                    safeAvatar
                      ? `<td style="width:48px;vertical-align:top;padding-right:12px;">
                           <img src="${escapeHtml(safeAvatar)}" alt="${escapeHtml(opts.senderName)}" width="40" height="40" style="display:block;width:40px;height:40px;border-radius:9999px;object-fit:cover;border:1px solid #E5E7EB;" />
                         </td>`
                      : ""
                  }
                  <td style="vertical-align:middle;">
                    <h1 style="margin:0;font-size:18px;line-height:1.3;font-weight:700;color:#111827;">
                      ${escapeHtml(headline)}
                    </h1>
                    <p style="margin:2px 0 0;font-size:13px;color:#6B7280;">
                      Hi ${escapeHtml(opts.recipientName)}${opts.serviceName ? ` · Regarding ${escapeHtml(opts.serviceName)}` : ""}
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr>
            <td style="padding:4px 24px 18px;">
              <div style="background:#F8F6FC;border:1px solid #E8E0F5;border-radius:14px;padding:14px 16px;font-size:14px;line-height:1.55;color:#1F2937;">
                &ldquo;${escapeHtml(opts.messagePreview)}&rdquo;
              </div>
            </td>
          </tr>

          ${
            safeServiceImg && opts.serviceName
              ? `<tr>
                   <td style="padding:0 24px 18px;">
                     <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #E5E7EB;border-radius:12px;overflow:hidden;">
                       <tr>
                         <td style="width:64px;padding:0;line-height:0;background:#F3F4F6;">
                           <img src="${escapeHtml(safeServiceImg)}" alt="${escapeHtml(opts.serviceName)}" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:cover;border:0;" />
                         </td>
                         <td style="padding:10px 14px;vertical-align:middle;">
                           <div style="font-size:13px;font-weight:700;color:#111827;">${escapeHtml(opts.serviceName)}</div>
                           <div style="font-size:12px;color:#6B7280;margin-top:2px;">${opts.isPreBooking ? "Client inquiry before booking" : "Active booking thread"}</div>
                         </td>
                       </tr>
                     </table>
                   </td>
                 </tr>`
              : ""
          }

          <tr>
            <td style="padding:2px 24px 24px;">
              <a href="${escapeHtml(opts.ctaUrl)}"
                 style="display:inline-block;background:#6C35A6;color:#FFFFFF;text-decoration:none;font-size:14px;font-weight:600;line-height:1;padding:13px 22px;border-radius:10px;">
                Open Chat &amp; Reply
              </a>
            </td>
          </tr>

          <tr>
            <td style="padding:14px 24px;background:#FAFAFB;border-top:1px solid #F0F1F4;font-size:12px;line-height:1.5;color:#6B7280;">
              Keep all replies and payments inside Everything Beauty so your conversation and escrow protection stay active.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

function renderLayout(opts: {
  preheader: string;
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}): string {
  const ctaBlock = opts.ctaLabel && opts.ctaUrl
    ? `
      <tr>
        <td style="padding: 12px 36px 34px;">
          <a href="${escapeHtml(opts.ctaUrl)}"
             style="display:inline-block;background:#32104D;color:#FFFFFF;text-decoration:none;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-weight:600;font-size:14px;line-height:1;padding:15px 26px;border-radius:12px;">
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
    @import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap');
  </style>
</head>
<body style="margin:0;padding:0;background:#F6F3FA;font-family:'Plus Jakarta Sans',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#191421;-webkit-font-smoothing:antialiased;">
  <span style="display:none!important;visibility:hidden;opacity:0;color:transparent;height:0;width:0;max-height:0;max-width:0;overflow:hidden;">
    ${escapeHtml(opts.preheader)}
  </span>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F6F3FA;padding:36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#FFFFFF;border-radius:18px;overflow:hidden;border:1px solid #EAE3F2;">
          <tr>
            <td style="padding:24px 36px 20px;border-bottom:1px solid #F1ECF8;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-size:22px;font-weight:500;letter-spacing:-0.015em;color:#32104D;line-height:1.1;">
                    Everything Beauty
                  </td>
                  <td align="right" style="font-size:12px;font-weight:500;color:#7B728A;letter-spacing:0;">
                    verified beauty · Nigeria
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 36px 10px;">
              <div style="font-size:13px;font-weight:500;letter-spacing:0;color:#9E7614;margin-bottom:8px;">
                ${escapeHtml(opts.eyebrow)}
              </div>
              <h1 style="margin:0;font-family:'Cormorant Garamond',Georgia,'Times New Roman',serif;font-size:29px;line-height:1.18;font-weight:500;font-style:normal;letter-spacing:-0.015em;color:#191421;">
                ${escapeHtml(opts.heading)}
              </h1>
              <div style="width:36px;height:1.5px;background:#C89B2B;margin-top:14px;"></div>
            </td>
          </tr>
          <tr>
            <td style="padding:10px 36px 20px;font-size:15px;line-height:1.7;color:#3E3749;">
              ${opts.bodyHtml}
            </td>
          </tr>
          ${ctaBlock}
          <tr>
            <td style="padding:20px 36px 24px;background:#FAF8FC;border-top:1px solid #F1ECF8;font-size:12px;line-height:1.65;color:#756C82;">
              <div>${escapeHtml(opts.footerNote || "Sent by Everything Beauty — trusted doorstep beauty across Nigeria.")}</div>
              <div style="margin-top:6px;">
                <a href="${APP_URL}" style="color:#32104D;text-decoration:none;font-weight:600;">everythingbeauty.app</a>
                <span style="color:#C8BFD6;padding:0 8px;">·</span>
                <a href="${APP_URL}/#/contact" style="color:#6E657A;text-decoration:none;font-weight:500;">Contact support</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderTemplate(template: EmailTemplateType, data: Record<string, any> = {}): { subject: string; html: string } {
  const ref = data.bookingId ? `#${String(data.bookingId).slice(0, 8).toUpperCase()}` : "";
  const priceText = formatNaira(data.totalAmount);

  switch (template) {
    case "BOOKING_CREATED_CLIENT":
      return {
        subject: `Booking request received ${ref} — ${data.serviceName || "Everything Beauty"}`,
        html: renderLayout({
          preheader: `Your appointment request with ${data.agentName || "your specialist"} is pending confirmation.`,
          eyebrow: ref ? `booking reference ${ref}` : "new booking request",
          heading: "Your beauty appointment request is in",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0 0 6px;">We have sent your doorstep appointment request to <strong>${escapeHtml(data.agentName || "your specialist")}</strong>. You will receive an update as soon as your slot is confirmed.</p>
            ${renderDetailTable([
            { label: "Service", value: data.serviceName },
            { label: "Date & time", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
            { label: "Address", value: data.address },
            { label: "Total", value: priceText },
          ])}
          `,
          ctaLabel: "Track Booking in Dashboard",
          ctaUrl: `${APP_URL}/#/customer/dashboard`,
        }),
      };

    case "BOOKING_CREATED_AGENT":
      return {
        subject: `New doorstep booking ${ref} — ${data.serviceName || "Action needed"}`,
        html: renderLayout({
          preheader: `${data.customerName || "A client"} requested ${data.serviceName || "your service"}.`,
          eyebrow: ref ? `new dispatch request ${ref}` : "new dispatch request",
          heading: "You have a new client booking",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.agentName || "Specialist")},</p>
            <p style="margin:0 0 6px;"><strong>${escapeHtml(data.customerName || "A client")}</strong> just requested <strong>${escapeHtml(data.serviceName)}</strong>. Confirm promptly to lock in the appointment.</p>
            ${renderDetailTable([
            { label: "Scheduled", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
            { label: "Address", value: data.address },
            { label: "Booking value", value: priceText },
          ])}
          `,
          ctaLabel: "Review & Confirm Booking",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };

    case "BOOKING_STATUS_UPDATE": {
      const statusUpper = String(data.status || "CONFIRMED").toUpperCase();
      const statusLower = statusUpper.toLowerCase();
      const statusCopy =
        statusUpper === "COMPLETED"
          ? `Your session for ${data.serviceName || "your service"} is complete. Tap below to share a quick rating for ${data.agentName || "your specialist"}.`
          : statusUpper === "CANCELLED"
            ? `Your appointment for ${data.serviceName || "your service"} on ${data.date || ""} was cancelled. You can book another verified specialist anytime.`
            : `Good news — ${data.agentName || "your specialist"} has confirmed your ${data.serviceName || "beauty"} appointment for ${data.date || ""} at ${data.time || ""}.`;

      return {
        subject: `Appointment ${statusLower} ${ref} — Everything Beauty`,
        html: renderLayout({
          preheader: statusCopy,
          eyebrow: `status update · ${statusLower}`,
          heading:
            statusUpper === "COMPLETED"
              ? "How did your session go?"
              : statusUpper === "CANCELLED"
                ? "Appointment cancelled"
                : "Your appointment is confirmed",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.customerName || "there")},</p>
            <p style="margin:0 0 6px;">${escapeHtml(statusCopy)}</p>
            ${renderDetailTable([
            { label: "Service", value: data.serviceName },
            { label: "Specialist", value: data.agentName },
            { label: "Date & time", value: data.date && data.time ? `${data.date} at ${data.time}` : data.date || data.time },
          ])}
          `,
          ctaLabel: statusUpper === "CANCELLED" ? "Browse Verified Specialists" : "Open Your Dashboard",
          ctaUrl: statusUpper === "CANCELLED" ? `${APP_URL}/#/agents` : `${APP_URL}/#/customer/dashboard`,
        }),
      };
    }

    case "BOOKING_REMINDER":
      return {
        subject: `Reminder: ${data.serviceName || "Beauty appointment"} ${data.timeframe ? `in ${data.timeframe}` : "coming up"}`,
        html: renderBookingReminderEmail({
          customerName: String(data.customerName || "there"),
          agentName: String(data.agentName || "your specialist"),
          agentAvatar: typeof data.agentAvatar === "string" ? data.agentAvatar : undefined,
          serviceName: String(data.serviceName || "Beauty appointment"),
          serviceCategory: typeof data.serviceCategory === "string" ? data.serviceCategory : undefined,
          serviceImage: typeof data.serviceImage === "string" ? data.serviceImage : undefined,
          date: typeof data.date === "string" ? data.date : undefined,
          time: typeof data.time === "string" ? data.time : undefined,
          address: typeof data.address === "string" ? data.address : undefined,
          timeframe: typeof data.timeframe === "string" ? data.timeframe : undefined,
          refCode: ref || undefined,
          ctaUrl: `${APP_URL}/#/customer/dashboard`,
        }),
      };

    case "AGENT_VERIFIED":
      return {
        subject: "You are verified and live on Everything Beauty",
        html: renderLayout({
          preheader: "Your specialist profile is approved and visible to clients across Nigeria.",
          eyebrow: "verification approved",
          heading: "Welcome to the verified roster",
          bodyHtml: `
            <p style="margin:0 0 14px;">Congratulations ${escapeHtml(data.agentName || "Specialist")},</p>
            <p style="margin:0 0 14px;">Your Everything Beauty specialist account has been verified. Clients can now discover your profile, browse your services, and book you directly to their doorstep.</p>
            <p style="margin:0;color:#5C5369;">Specialists with at least three crisp portfolio photos and clear weekly availability get booked significantly faster.</p>
          `,
          ctaLabel: "Open Specialist Dashboard",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };

    case "AGENT_REJECTED":
      return {
        subject: "Update on your Everything Beauty specialist application",
        html: renderLayout({
          preheader: "Please review your specialist profile details and resubmit for verification.",
          eyebrow: "verification update",
          heading: "Action needed on your specialist profile",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.agentName || "there")},</p>
            <p style="margin:0 0 14px;">We reviewed your specialist application and could not verify it yet. Please check that your full name, bio, location, and portfolio photos clearly reflect your beauty specialty, then update your profile.</p>
            <p style="margin:0;">Reply directly to this email if you need any help getting verified.</p>
          `,
          ctaLabel: "Update Specialist Profile",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };

    case "WELCOME_AGENT":
      return {
        subject: "Welcome to Everything Beauty — set up your studio",
        html: renderLayout({
          preheader: "Complete your specialist profile and publish your first doorstep beauty service.",
          eyebrow: "welcome specialist",
          heading: "Your beauty business, on demand",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.name || "Specialist")},</p>
            <p style="margin:0;">Welcome to Everything Beauty. Publish your signature services, upload crisp photos of your real work, and set your weekly hours so our team can verify your account swiftly.</p>
          `,
          ctaLabel: "Complete Studio Setup",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };

    case "WELCOME_CLIENT":
      return {
        subject: "Welcome to Everything Beauty — doorstep beauty across Nigeria",
        html: renderLayout({
          preheader: "Discover vetted hairstylists, makeup artists, nail techs, and barbers near you.",
          eyebrow: "welcome",
          heading: "Doorstep beauty starts here",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">Your Everything Beauty account is ready. Browse verified specialists across Nigeria, review real portfolios, and book trusted professionals directly to your home or event.</p>
          `,
          ctaLabel: "Explore Verified Specialists",
          ctaUrl: `${APP_URL}/#/agents`,
        }),
      };

    case "COMPLETE_PROFILE_NUDGE": {
      const isAgent = data.role === "agent";
      return {
        subject: isAgent
          ? "Finish your Everything Beauty specialist profile to get verified"
          : "Complete your Everything Beauty profile for faster bookings",
        html: renderLayout({
          preheader: isAgent
            ? "Add your specialty, location, and portfolio photos so clients can book you."
            : "Save your location and WhatsApp number so specialists can reach you smoothly.",
          eyebrow: "complete your profile",
          heading: isAgent ? "Your studio is one step from going live" : "Finish setting up your profile",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">${isAgent
              ? "You started setting up your Everything Beauty specialist account, but your profile is still incomplete. Add your specialty, service area, and portfolio photos so our team can verify your account."
              : "Add your preferred location and WhatsApp number so you can book verified makeup artists, hairstylists, nail technicians, and barbers cleanly without re-entering details."
            }</p>
          `,
          ctaLabel: isAgent ? "Complete Specialist Profile" : "Finish Your Profile",
          ctaUrl: isAgent ? `${APP_URL}/#/agent/dashboard` : `${APP_URL}/#/auth`,
        }),
      };
    }

    case "SOCIAL_PROFILE_VIEW": {
      const viewerLabel = data.viewerLocation
        ? `Someone in ${data.viewerLocation}`
        : "A potential client";
      return {
        subject: `${viewerLabel} checked out your studio profile`,
        html: renderLayout({
          preheader: "Your profile is getting attention on Everything Beauty.",
          eyebrow: "profile activity",
          heading: "Someone just viewed your profile",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.agentName || "Specialist")},</p>
            <p style="margin:0 0 14px;"><strong>${escapeHtml(viewerLabel)}</strong> recently visited your Everything Beauty studio profile${data.serviceName ? ` while browsing <strong>${escapeHtml(data.serviceName)}</strong>` : ""}.</p>
            <p style="margin:0;">Keeping your gallery fresh and your weekly booking slots current helps turn profile visits into confirmed appointments.</p>
          `,
          ctaLabel: "Open Studio Dashboard",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };
    }

    case "SOCIAL_SERVICE_LIKE": {
      const locationText = String(data.viewerLocation || data.serviceLocation || "").trim() || "your area";
      const serviceTitle = String(data.serviceName || "").trim();
      return {
        subject: serviceTitle
          ? `Someone liked "${serviceTitle}" in ${locationText}`
          : `Someone liked your service in ${locationText}`,
        html: renderLayout({
          preheader: `Check to see who likes your services in ${locationText}.`,
          eyebrow: "service activity",
          heading: "Someone liked your service",
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.agentName || "Specialist")},</p>
            <p style="margin:0 0 14px;">Someone just liked ${serviceTitle ? `your service <strong>${escapeHtml(serviceTitle)}</strong>` : "your service"}.</p>
            <p style="margin:0;">Check to see who likes your services in <strong>${escapeHtml(locationText)}</strong> and keep your booking availability up to date.</p>
          `,
          ctaLabel: "Check Your Services",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };
    }

    case "CHAT_UNREAD_ALERT": {
      const recipientRole = String(data.recipientRole || "AGENT").toUpperCase();
      const senderName = String(data.senderName || "Someone");
      const serviceName = typeof data.serviceName === "string" ? data.serviceName : undefined;
      const ctaUrl =
        recipientRole === "AGENT"
          ? `${APP_URL}/#/agent/dashboard?tab=messages`
          : `${APP_URL}/#/customer/dashboard?tab=messages`;

      return {
        subject: serviceName
          ? `New message from ${senderName} about ${serviceName}`
          : `New message from ${senderName} on Everything Beauty`,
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

    case "SOCIAL_SERVICE_MILESTONE": {
      const count = Number(data.count || 1);
      const metric = data.metric === "likes" ? "likes" : "views";
      return {
        subject: `Your service reached ${count} ${metric} on Everything Beauty`,
        html: renderLayout({
          preheader: `Clients are noticing ${data.serviceName || "your service"}.`,
          eyebrow: "service milestone",
          heading: `${count} clients ${metric === "likes" ? "appreciated" : "viewed"} your work`,
          bodyHtml: `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.agentName || "Specialist")},</p>
            <p style="margin:0 0 14px;">Your listing <strong>${escapeHtml(data.serviceName || "service")}</strong> just reached <strong>${count} ${metric}</strong> on Everything Beauty.</p>
            <p style="margin:0;">Ensure your pricing, description, and weekly slots remain current so interested clients can book seamlessly.</p>
          `,
          ctaLabel: "View Service Stats",
          ctaUrl: `${APP_URL}/#/agent/dashboard`,
        }),
      };
    }

    case "CONTACT_MESSAGE":
      return {
        subject: `Contact message: ${data.subject || "General inquiry"} — ${data.name || "Visitor"}`,
        html: renderLayout({
          preheader: `New message from ${data.name || "a visitor"} via Everything Beauty.`,
          eyebrow: `contact inquiry · ${String(data.subject || "general inquiry").toLowerCase()}`,
          heading: `Message from ${data.name || "a visitor"}`,
          bodyHtml: `
            ${renderDetailTable([
            { label: "Sender", value: data.name },
            { label: "Email", value: data.email },
            { label: "Topic", value: data.subject },
          ])}
            <p style="margin:18px 0 0;white-space:pre-line;color:#191421;">${escapeHtml(data.message)}</p>
          `,
          footerNote: "Reply directly to this email to respond to the sender.",
        }),
      };

    case "PROMO_CAMPAIGN":
    default:
      return {
        subject: data.subject || "Curated beauty picks this week — Everything Beauty",
        html: renderLayout({
          preheader: data.preheader || "Discover top-rated verified specialists ready to come to you.",
          eyebrow: data.eyebrow || "curated spotlight",
          heading: data.heading || "Book your next session at home",
          bodyHtml: data.bodyHtml || `
            <p style="margin:0 0 14px;">Hi ${escapeHtml(data.name || "there")},</p>
            <p style="margin:0;">${escapeHtml(data.message || "Verified makeup artists, hairstylists, nail technicians, and barbers have open slots near you this week.")}</p>
          `,
          ctaLabel: data.ctaLabel || "Browse Services",
          ctaUrl: data.ctaUrl || `${APP_URL}/#/services`,
        }),
      };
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
