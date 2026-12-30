/**
 * Converts any raw database, network, payment gateway, or runtime error into
 * calm, everyday human language — never leaking developer or infrastructure terms.
 */
export function humanizeError(
    rawError: unknown,
    fallbackMessage = 'Something went wrong on our end. Please try again in a moment.'
): string {
    if (!rawError) return fallbackMessage;

    const message =
        typeof rawError === 'string'
            ? rawError.trim()
            : (rawError as { message?: string; error_description?: string })?.message ||
            (rawError as { error_description?: string })?.error_description ||
            String(rawError);

    if (!message) return fallbackMessage;

    const lower = message.toLowerCase();

    // Log technical detail for engineers only when it actually looks like an error object or technical string
    if (typeof rawError !== 'string' || /error|exception|failed|pgrst|http|sql|jwt|bucket|storage|not found/i.test(message)) {
        console.error('[Everything Beauty Error]:', rawError);
    }

    // Auth & account errors
    if (lower.includes('invalid login credentials') || lower.includes('invalid_grant')) {
        return 'Incorrect email or password. Please check your details and try again.';
    }
    if (lower.includes('email not confirmed')) {
        return 'Please check your email inbox to verify your account before signing in.';
    }
    if (lower.includes('password should be at least') || lower.includes('password is too short')) {
        return 'Your password needs to be at least 6 characters long.';
    }
    if (
        lower.includes('jwt expired') ||
        lower.includes('token is expired') ||
        lower.includes('session_not_found') ||
        lower.includes('refresh_token_not_found') ||
        lower.includes('session expired')
    ) {
        return 'Please sign in again to continue.';
    }
    if (
        lower.includes('duplicate key') ||
        lower.includes('unique constraint') ||
        lower.includes('already registered') ||
        lower.includes('user already exists')
    ) {
        return 'An account with this email or phone number already exists. Please sign in instead.';
    }

    // Validation & permission errors
    if (
        lower.includes('check constraint') ||
        lower.includes('violates check') ||
        lower.includes('service_type_check')
    ) {
        return 'Some of your details could not be saved. Please review them and try again.';
    }
    if (lower.includes('foreign key') || lower.includes('violates foreign key')) {
        return 'That item is no longer available. Please refresh and try again.';
    }
    if (
        lower.includes('row-level security') ||
        lower.includes('permission denied') ||
        lower.includes('new row violates') ||
        lower.includes('protected booking financial')
    ) {
        return 'You do not have permission to make that change.';
    }

    // Media & upload errors
    if (
        lower.includes('bucket not found') ||
        lower.includes('storage') ||
        lower.includes('bucket') ||
        lower.includes('object not found') ||
        lower.includes('mime type') ||
        lower.includes('unsupported media')
    ) {
        return 'We could not save your photo or video right now. Please try again in a moment.';
    }
    if (lower.includes('payload too large') || lower.includes('exceeded the maximum allowed size')) {
        return 'That file is too large. Please pick a smaller photo or a shorter video.';
    }

    // Payment & network errors
    if (lower.includes('invalid key') || lower.includes('not configured')) {
        return 'Online payment is temporarily unavailable. You can reserve now and pay later from your dashboard.';
    }
    if (
        lower.includes('failed to fetch') ||
        lower.includes('networkerror') ||
        lower.includes('network request failed') ||
        lower.includes('load failed') ||
        lower.includes('offline')
    ) {
        return 'Your internet connection looks weak or offline. Please check your network and try again.';
    }
    if (/^rate limit exceeded:\s*/i.test(message)) {
        return message.replace(/^rate limit exceeded:\s*/i, '').trim();
    }
    if (lower.includes('too many attempts') && message.length <= 180) {
        return message;
    }
    if (
        lower.includes('rate limit') ||
        lower.includes('too many requests') ||
        lower.includes('over_email_send_rate_limit') ||
        lower.includes('over_request_rate_limit')
    ) {
        return 'Too many tries at once. Please wait a minute and try again.';
    }
    if (lower.includes('edge function') || lower.includes('non-2xx')) {
        return fallbackMessage;
    }

    // Scrub any remaining developer or infrastructure jargon before showing to users
    // Keep patterns strictly technical so normal English phrases like "Privacy Policy" or "not found" are never censored
    const looksLikeDevError =
        /(cannot read propert(?:y|ies)|cannot destructure|undefined is not an object|null is not an object|\(reading\s+['"]|\bof undefined\b|\bof null\b|\bis undefined\b|\bis null\b|\bis not a function\b|\bis not defined\b|\bis not iterable\b|\bunexpected token\b|\bunexpected end of\b|\bjson\.parse\b|\bdynamically imported module\b|\bmaximum call stack\b|\bscript error\b|\b(?:type|reference|syntax|range|uri|eval|chunkload)error\b|\b(?:relation\s+"|column\s+"|syntax error|null value in column|pgrst\d*|postgrest|supabase|invalid input syntax|schema\s+"|migration|database error|webhook|jwt|stack trace|cors|econnrefused|enotfound|etimedout|rpc|violates .* constraint|violates row-level security|rls policy|security policy|http [45]\d{2}|status code [45]\d{2}|nuban|nibss|nip|tls|server configuration|method not allowed|storage bucket|storage api|internal server error|gateway timeout|statement timeout|edge function|non-2xx)\b)/i.test(
            message
        );

    if (!looksLikeDevError && message.length <= 160) {
        return message;
    }

    return fallbackMessage;
}
