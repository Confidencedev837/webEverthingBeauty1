/**
 * Human-friendly date and time formatters with relative day awareness
 * (Today, Tomorrow, Yesterday, weekday context, and 12-hour clock).
 */

function parseCalendarDate(dateStr?: string): Date | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]) - 1;
    const day = Number(isoMatch[3]);
    const d = new Date(year, month, day);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
}

/** Formats "11:00:00", "14:30", or "2:30 PM" into clean "11:00 AM" / "2:30 PM". */
export function formatHumanTime(timeStr?: string): string {
  if (!timeStr) return '';
  const trimmed = timeStr.trim();
  const match = trimmed.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM)?$/i);
  if (!match) return trimmed;

  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const explicitMeridiem = match[3]?.toUpperCase();

  if (Number.isNaN(hour) || Number.isNaN(minute)) return trimmed;

  if (explicitMeridiem) {
    const displayHour = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
    return `${displayHour}:${String(minute).padStart(2, '0')} ${explicitMeridiem}`;
  }

  const meridiem = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 === 0 ? 12 : hour % 12;
  return `${displayHour}:${String(minute).padStart(2, '0')} ${meridiem}`;
}

/** Formats a YYYY-MM-DD or ISO date string relative to today ("Today", "Tomorrow", "Yesterday", "Fri, Dec 18", "Dec 3"). */
export function formatHumanDate(dateStr?: string, includeTodayYear = false): string {
  const target = parseCalendarDate(dateStr);
  if (!target) return dateStr || 'Date to be confirmed';

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diffDays = Math.round((target.getTime() - today.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Tomorrow';
  if (diffDays === -1) return 'Yesterday';

  if (diffDays > 1 && diffDays <= 6) {
    return target.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }

  if (target.getFullYear() === today.getFullYear() && !includeTodayYear) {
    return target.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  }

  return target.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

/** Combines human relative date and 12-hour time cleanly, e.g. "Tomorrow at 11:00 AM" or "Dec 3 · 11:00 AM". */
export function formatHumanDateTime(dateStr?: string, timeStr?: string): string {
  const humanDate = dateStr ? formatHumanDate(dateStr) : '';
  const humanTime = timeStr ? formatHumanTime(timeStr) : '';
  if (humanDate && humanTime) {
    if (humanDate === 'Today' || humanDate === 'Tomorrow' || humanDate === 'Yesterday') {
      return `${humanDate} at ${humanTime}`;
    }
    return `${humanDate} · ${humanTime}`;
  }
  return humanDate || humanTime || 'Schedule to be confirmed';
}

/** Formats an ISO timestamp for WhatsApp-style inbox rows ("2:15 PM", "Yesterday", "Dec 3"). */
export function formatChatListTimestamp(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - msgDay.getTime()) / 86_400_000);

  if (diffDays === 0) {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString('en-US', { weekday: 'short' });
  }
  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** Formats an ISO timestamp for WhatsApp-style day divider pills ("Today", "Yesterday", "Thu, Dec 3"). */
export function formatChatDayDivider(isoStr: string): string {
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const msgDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - msgDay.getTime()) / 86_400_000);

  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  if (diffDays > 1 && diffDays < 7) {
    return d.toLocaleDateString('en-US', { weekday: 'long' });
  }
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/**
 * Frontend Instagram-style humanized relative timestamp for service posts:
 * "Just now", "5 mins ago", "3 hours ago", "Yesterday", "4 days ago",
 * "2 weeks ago", "1 month ago", "2 months ago", or "A long time ago" (3+ months).
 */
export function formatInstagramPostTime(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  if (diffMs < 0) return 'Just now';

  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? 'min' : 'mins'} ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const postDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - postDay.getTime()) / 86_400_000);

  if (diffDays <= 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;

  if (diffDays < 30) {
    const weeks = Math.floor(diffDays / 7);
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }

  if (diffDays < 90) {
    const months = Math.floor(diffDays / 30);
    return `${months} ${months === 1 ? 'month' : 'months'} ago`;
  }

  return 'A long time ago';
}

/**
 * Admin / back-office relative timestamp that keeps exact calendar dates
 * ("Dec 14", "Nov 18, 2025") for older records instead of "A long time ago".
 */
export function formatAdminPostTime(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';

  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  if (diffMs < 0) return 'Just now';

  const diffMins = Math.floor(diffMs / 60_000);
  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins} ${diffMins === 1 ? 'min' : 'mins'} ago`;

  const diffHours = Math.floor(diffMins / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hour' : 'hours'} ago`;

  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const postDay = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const diffDays = Math.round((today.getTime() - postDay.getTime()) / 86_400_000);

  if (diffDays <= 1) return 'Yesterday';
  if (diffDays < 7) return `${diffDays} days ago`;

  if (diffDays < 28) {
    const weeks = Math.floor(diffDays / 7);
    return `${weeks} ${weeks === 1 ? 'week' : 'weeks'} ago`;
  }

  return d.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });
}

/** Full readable date/time for <time title="..."> hover accessibility tooltips. */
export function formatExactPostTooltip(isoStr?: string): string {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

/**
 * Parses a booking date (YYYY-MM-DD) + time (H:MM, HH:MM:SS, or 12-hour AM/PM)
 * in Africa/Lagos (WAT, fixed UTC+1 year-round) and returns UTC epoch milliseconds.
 */
export function parseLagosBookingTimestampMs(dateStr?: string, timeStr?: string): number | null {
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
    if (timeMatch) {
      hour = Number(timeMatch[1]);
      minute = Number(timeMatch[2]);
      const meridiem = timeMatch[3]?.toUpperCase();
      if (meridiem === 'PM' && hour < 12) hour += 12;
      if (meridiem === 'AM' && hour === 12) hour = 0;
    }
  }

  const utcMs = Date.UTC(year, month - 1, day, hour - 1, minute, 0, 0);
  return Number.isNaN(utcMs) ? null : utcMs;
}

/** True when a scheduled Lagos appointment timestamp + grace window has already passed. */
export function isBookingSchedulePast(
  dateStr?: string,
  timeStr?: string,
  graceMinutes = 30
): boolean {
  const scheduledMs = parseLagosBookingTimestampMs(dateStr, timeStr);
  if (scheduledMs === null) return false;
  return Date.now() > scheduledMs + graceMinutes * 60_000;
}

/** True when an unpaid booking is still marked pending/confirmed even though its appointment time has passed. */
export function isUnpaidBookingExpired(booking: {
  status?: string;
  paymentStatus?: string;
  date?: string;
  time?: string;
}): boolean {
  const st = String(booking.status || '').toUpperCase();
  if (st !== 'PENDING' && st !== 'CONFIRMED') return false;
  if (booking.paymentStatus === 'paid') return false;
  return isBookingSchedulePast(booking.date, booking.time, 30);
}

/** True when a paid active booking's appointment time passed by over 1 hour with no arrival check-in. */
export function isPaidBookingOverdue(booking: {
  status?: string;
  paymentStatus?: string;
  date?: string;
  time?: string;
  arrivedAt?: string;
}): boolean {
  const st = String(booking.status || '').toUpperCase();
  if (st !== 'PENDING' && st !== 'CONFIRMED') return false;
  if (booking.paymentStatus !== 'paid' || booking.arrivedAt) return false;
  return isBookingSchedulePast(booking.date, booking.time, 60);
}

/** Human relative countdown for a future Lagos-time appointment (handles HH:MM:SS cleanly). */
export function formatAppointmentCountdown(dateStr?: string, timeStr?: string): string | null {
  const targetMs = parseLagosBookingTimestampMs(dateStr, timeStr);
  if (targetMs === null) return null;

  const diffMs = targetMs - Date.now();
  if (diffMs <= -60 * 60 * 1000) return null;
  if (diffMs <= 0) return 'Starting now';

  const totalMins = Math.round(diffMs / 60_000);
  if (totalMins < 60) return `Starts in ${totalMins}m`;

  const totalHours = Math.floor(totalMins / 60);
  const remMins = totalMins % 60;
  if (totalHours < 24) {
    return remMins > 0 ? `Starts in ${totalHours}h ${remMins}m` : `Starts in ${totalHours}h`;
  }

  const days = Math.floor(totalHours / 24);
  if (days === 1) return 'Tomorrow';
  return `In ${days} days`;
}

/** Strips internal metadata & phone numbers from booking notes so phone numbers never leak in UI. */
export function sanitizeBookingNotesForDisplay(segments: string[]): string {
  return segments
    .map((s) => s.trim())
    .filter(
      (s) =>
        s.length > 0 &&
        !/^GPS Pin:/i.test(s) &&
        !/^Phone:/i.test(s) &&
        !/^Tel:/i.test(s)
    )
    .join(' · ');
}
