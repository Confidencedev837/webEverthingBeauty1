import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const GEMINI_MODEL = "gemini-2.5-flash";
const MAX_BASE64_CHARS = 2_400_000; // ~1.8 MB decoded JPEG/PNG max per image
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_CALLS = 18;
const ALLOWED_MIMES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

const ID_TYPE_LABELS: Record<string, string> = {
  nin_slip: "Nigerian NIN Slip / NIMC National Identity Card (including Improved NIN Slip or Digital NIN Slip)",
  drivers_license: "Nigerian FRSC Driver's License",
  voters_card: "Nigerian INEC Permanent Voter's Card (PVC)",
  intl_passport: "Nigerian International Passport bio-data page",
};

const userRateHits = new Map<string, number[]>();

function isRateLimited(userId: string): boolean {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const recent = (userRateHits.get(userId) || []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX_CALLS) {
    userRateHits.set(userId, recent);
    return true;
  }
  recent.push(now);
  userRateHits.set(userId, recent);
  return false;
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

interface VerifyPayload {
  kind: "id_document" | "live_selfie";
  idType?: string;
  imageBase64: string;
  mimeType?: string;
  referenceIdBase64?: string;
  referenceIdMimeType?: string;
}

interface GeminiDecision {
  approved?: boolean;
  detectedSubject?: string;
  matchedIdType?: string | null;
  faceMatch?: "match" | "mismatch" | "not_applicable" | "unclear";
  reason?: string;
  badgeLabel?: string;
}

function buildIdPrompt(selectedIdType: string): string {
  const expectedLabel = ID_TYPE_LABELS[selectedIdType] || "a valid Nigerian Government ID";
  return `You are a strict identity document screener for Everything Beauty Nigeria.
The user claims this photo is their Government ID: ${expectedLabel} (selected idType: "${selectedIdType}").

Inspect the attached photo carefully and answer ONLY with a valid JSON object matching this exact schema:
{
  "approved": boolean,
  "detectedSubject": string,
  "matchedIdType": "nin_slip" | "drivers_license" | "voters_card" | "intl_passport" | null,
  "reason": string,
  "badgeLabel": string
}

Rules:
1. "detectedSubject": plainly describe what is ACTUALLY in the photo in 2 to 6 simple words (examples: "a hotel room", "a dog", "a regular selfie", "a Nigerian NIN slip", "a FRSC Driver's License", "a blank wall", "a laptop screen", "food on a plate").
2. Set "approved": false IMMEDIATELY if:
   - The photo is NOT an official government-issued identity card, slip, or passport (for example: a hotel room, a bedroom, a dog/pet, a car, a random selfie of a person not showing an ID card, a business card, a school ID, an ATM card, a receipt, or a scenery photo).
   - The ID is hopelessly blurry, pitch dark, or heavily cut off so neither the name nor the ID photo can be seen.
   - It is an obvious cartoon, blank template, or fake placeholder graphic.
3. If the photo IS a real, readable Nigerian Government ID, check if it matches "${selectedIdType}":
   - If it matches "${selectedIdType}" (be generous with valid Nigerian NIN slip formats: long paper slip, plastic NIMC card, green/improved NIN slip, or NIMC mobile slip printout), set "approved": true, "matchedIdType": "${selectedIdType}", "badgeLabel": "Government ID approved", "reason": "Clear Government ID detected and ready for review."
   - If it is clearly a DIFFERENT valid Nigerian Government ID (for example they selected "drivers_license" but uploaded a clear Nigerian NIN slip), set "approved": false, set "matchedIdType" to the actual ID type, and write a helpful "reason" telling them: "This looks like a [actual ID], not a [selected ID]. Switch your ID type above or upload the matching ID."
4. Whenever "approved" is false, write a direct, calm, plain-English "reason" (1-2 sentences, zero emojis, zero tech jargon) stating clearly what the photo actually looks like so they cannot cheat — e.g. "This looks like a photo of a hotel room, not a Government ID. Please upload a clear photo of your NIN slip/card, Driver's License, Voter's Card, or International Passport."
   If they uploaded a selfie into the Government ID box, say: "This looks like a selfie, not a Government ID. Upload your Government ID here — your live selfie goes in the box below."
5. Keep "badgeLabel" short (2-4 words, e.g. "Government ID approved" or "Not a Government ID").`;
}

function buildSelfiePrompt(hasReferenceId: boolean): string {
  return `You are a strict live-selfie screener for Everything Beauty Nigeria.
${
  hasReferenceId
    ? "You are given TWO images: Image 1 is the candidate's LIVE SELFIE to verify. Image 2 is their previously approved GOVERNMENT ID for quick face comparison."
    : "You are given ONE image: the candidate's LIVE SELFIE to verify."
}

Inspect Image 1 (the selfie) carefully and answer ONLY with a valid JSON object matching this exact schema:
{
  "approved": boolean,
  "detectedSubject": string,
  "faceMatch": "match" | "mismatch" | "not_applicable" | "unclear",
  "reason": string,
  "badgeLabel": string
}

Rules:
1. "detectedSubject": plainly describe what is ACTUALLY in Image 1 in 2 to 6 simple words (examples: "a clear live selfie", "a hotel room", "a dog", "a Government ID card", "two people in a group", "a cartoon avatar", "a dark blurry image").
2. Set "approved": false IMMEDIATELY if Image 1:
   - Does NOT contain a real human face (e.g., hotel room, dog, car, furniture, food, text screenshot, blank wall, or a photo of an ID card instead of a person's face).
   - Has more than one person prominently in frame so we cannot tell who the beauty agent is.
   - Has the person's face blocked by dark sunglasses, a face mask, hands, or extreme darkness/blur.
   - Is clearly a cartoon, AI anime avatar, drawing, or a photograph of another phone/computer screen.
3. ${
    hasReferenceId
      ? 'Compare the face in Image 1 (selfie) with the ID portrait in Image 2 (Government ID). Allow normal differences in hairstyle, wig, makeup, glasses, lighting, or age (a few years). Set "faceMatch": "mismatch" and "approved": false ONLY if Image 1 is clearly a completely different person (e.g., clearly different gender or unmistakably different facial identity). Otherwise set "faceMatch": "match" (or "unclear" if the ID print portrait is tiny/low-contrast, in which case still approve a clear real selfie so our human team does the final match).'
      : 'Set "faceMatch": "not_applicable".'
  }
4. Whenever "approved" is false, write a direct, calm, plain-English "reason" (1-2 sentences, zero emojis, zero tech jargon) stating plainly what was seen — e.g. "This looks like a photo of a dog, not a live selfie of your face. Please take a clear, well-lit photo of your own face looking at the camera." or "This looks like a photo of an ID card rather than a live selfie. Please take a real photo of your own face."
5. If Image 1 is a clear, real, unobstructed live selfie of one adult face (and not a clear mismatch with Image 2), set "approved": true, "badgeLabel": "Live selfie approved", and "reason": "Clear live selfie verified and ready for review."`;
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ approved: false, status: "method_not_allowed", reason: "Method not allowed." }, 405);
  }

  // 1. Verify authenticated Supabase user JWT
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const authHeader = req.headers.get("Authorization") || "";

  if (!supabaseUrl || !supabaseAnonKey || !authHeader.startsWith("Bearer ")) {
    return jsonResponse(
      { approved: false, status: "unauthorized", reason: "Please sign in again before uploading verification photos." },
      401
    );
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData?.user?.id) {
    return jsonResponse(
      { approved: false, status: "unauthorized", reason: "Your session expired. Please sign in again to continue." },
      401
    );
  }

  const userId = userData.user.id;
  if (isRateLimited(userId)) {
    return jsonResponse(
      {
        approved: false,
        status: "rate_limited",
        reason: "Too many photo checks in a short time. Please wait a couple of minutes and try again.",
      },
      429
    );
  }

  // 2. Parse and validate payload strictly
  let payload: VerifyPayload;
  try {
    payload = (await req.json()) as VerifyPayload;
  } catch {
    return jsonResponse({ approved: false, status: "bad_request", reason: "Could not read photo data. Please retry." }, 400);
  }

  const kind = payload.kind;
  if (kind !== "id_document" && kind !== "live_selfie") {
    return jsonResponse({ approved: false, status: "bad_request", reason: "Unsupported verification photo type." }, 400);
  }

  const rawBase64 = typeof payload.imageBase64 === "string" ? payload.imageBase64.trim() : "";
  const mimeType = typeof payload.mimeType === "string" ? payload.mimeType.toLowerCase().trim() : "image/jpeg";
  const normalizedMime = mimeType === "image/jpg" ? "image/jpeg" : mimeType;

  if (!rawBase64 || rawBase64.length < 100 || rawBase64.length > MAX_BASE64_CHARS) {
    return jsonResponse(
      { approved: false, status: "bad_request", reason: "Please pick a clear JPG, PNG, or WebP photo under 8 MB." },
      400
    );
  }
  if (!ALLOWED_MIMES.has(normalizedMime)) {
    return jsonResponse(
      { approved: false, status: "bad_request", reason: "Only real JPG, PNG, or WebP photos are supported." },
      400
    );
  }

  const geminiApiKey = (Deno.env.get("GEMINI_API_KEY") || "").trim();
  if (!geminiApiKey || !geminiApiKey.startsWith("AIza")) {
    console.warn("verify-kyc-photo: GEMINI_API_KEY secret is not configured yet.");
    return jsonResponse({
      approved: false,
      status: "not_configured",
      reason:
        "Automatic ID & selfie screening is not turned on yet on the server. Add your free GEMINI_API_KEY secret to activate instant photo verification.",
    });
  }

  // 3. Build Gemini Vision multimodal request (never logs image data)
  const hasRefId =
    kind === "live_selfie" &&
    typeof payload.referenceIdBase64 === "string" &&
    payload.referenceIdBase64.length >= 100 &&
    payload.referenceIdBase64.length <= MAX_BASE64_CHARS;

  const parts: Array<Record<string, unknown>> = [
    {
      text:
        kind === "id_document"
          ? buildIdPrompt(payload.idType || "nin_slip")
          : buildSelfiePrompt(hasRefId),
    },
    {
      inline_data: {
        mime_type: normalizedMime,
        data: rawBase64,
      },
    },
  ];

  if (hasRefId) {
    const refMimeRaw = (payload.referenceIdMimeType || "image/jpeg").toLowerCase().trim();
    const refMime = refMimeRaw === "image/jpg" ? "image/jpeg" : ALLOWED_MIMES.has(refMimeRaw) ? refMimeRaw : "image/jpeg";
    parts.push({
      inline_data: {
        mime_type: refMime,
        data: payload.referenceIdBase64,
      },
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14_000);

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(geminiApiKey)}`,
      {
        method: "POST",
        signal: controller.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts }],
          generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 320,
            responseMimeType: "application/json",
          },
        }),
      }
    );

    clearTimeout(timeout);

    if (res.status === 429) {
      return jsonResponse({
        approved: false,
        status: "busy",
        reason: "Photo verification is momentarily busy. Please wait a few seconds and try again.",
      });
    }

    if (!res.ok) {
      console.error("verify-kyc-photo: Gemini HTTP", res.status);
      return jsonResponse({
        approved: false,
        status: "provider_error",
        reason: "Could not verify that photo right now. Please try again in a moment.",
      });
    }

    const geminiJson = await res.json();
    const rawText: string | undefined = geminiJson?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) {
      return jsonResponse({
        approved: false,
        status: "provider_error",
        reason: "We could not inspect that photo clearly. Please try another well-lit photo.",
      });
    }

    const cleaned = rawText.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
    let parsed: GeminiDecision;
    try {
      parsed = JSON.parse(cleaned) as GeminiDecision;
    } catch {
      return jsonResponse({
        approved: false,
        status: "parse_error",
        reason: "We could not confirm that photo clearly. Please retake it in good light and try again.",
      });
    }

    const approved = parsed.approved === true;
    const detectedSubject =
      typeof parsed.detectedSubject === "string" && parsed.detectedSubject.trim()
        ? parsed.detectedSubject.trim().slice(0, 80)
        : approved
          ? kind === "id_document"
            ? "Government ID"
            : "live selfie"
          : "an unrelated photo";

    const fallbackReject =
      kind === "id_document"
        ? `This looks like ${detectedSubject}, not a valid Government ID. Please upload a clear photo of your NIN slip/card, Driver's License, Voter's Card, or International Passport.`
        : `This looks like ${detectedSubject}, not a clear live selfie of your face. Please take a well-lit photo looking directly at the camera.`;

    const reason =
      typeof parsed.reason === "string" && parsed.reason.trim().length > 6
        ? parsed.reason.trim().slice(0, 320)
        : approved
          ? kind === "id_document"
            ? "Clear Government ID detected and approved."
            : "Clear live selfie detected and approved."
          : fallbackReject;

    const badgeLabel =
      typeof parsed.badgeLabel === "string" && parsed.badgeLabel.trim()
        ? parsed.badgeLabel.trim().slice(0, 40)
        : approved
          ? kind === "id_document"
            ? "Government ID approved"
            : "Live selfie approved"
          : kind === "id_document"
            ? "Not a Government ID"
            : "Not a valid live selfie";

    return jsonResponse({
      approved,
      status: approved ? "approved" : "rejected",
      detectedSubject,
      matchedIdType: parsed.matchedIdType ?? null,
      faceMatch: parsed.faceMatch ?? "not_applicable",
      badgeLabel,
      reason,
    });
  } catch (err) {
    clearTimeout(timeout);
    console.error("verify-kyc-photo error:", err instanceof Error ? err.message : "unknown");
    return jsonResponse({
      approved: false,
      status: "timeout",
      reason: "Photo verification timed out. Check your connection and try again.",
    });
  }
});
