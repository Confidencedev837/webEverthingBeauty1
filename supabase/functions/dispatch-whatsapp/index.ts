// Supabase Edge Function: dispatch-whatsapp
// Dispatches automated WhatsApp messages via Meta WhatsApp Cloud API (v21.0)
// Free tier: 1,000 service conversations per month

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import {
  enforceRateLimit,
  hashIdentifier,
  isServiceRoleBearer,
} from "../_shared/rateLimit.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface DispatchPayload {
  recipientPhone: string;
  message: string;
  templateName?: string;
  templateLanguage?: string;
  templateComponents?: any[];
}

function normalizePhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  if (digits.startsWith("0") && digits.length === 11) {
    return "234" + digits.slice(1);
  }
  if (digits.startsWith("234")) {
    return digits;
  }
  return digits;
}

serve(async (req: Request) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const isInternalService = isServiceRoleBearer(req, serviceRoleKey);

    let callerUserId: string | null = null;
    if (!isInternalService) {
      const authHeader = req.headers.get("Authorization") || "";
      if (!supabaseUrl || !supabaseAnonKey || !authHeader.startsWith("Bearer ")) {
        return new Response(JSON.stringify({ success: false, error: "Authentication required." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const userClient = createClient(supabaseUrl, supabaseAnonKey, {
        global: { headers: { Authorization: authHeader } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: authData, error: authErr } = await userClient.auth.getUser();
      if (authErr || !authData?.user?.id) {
        return new Response(JSON.stringify({ success: false, error: "Session expired. Please sign in again." }), {
          status: 401,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      callerUserId = authData.user.id;
    }

    const { recipientPhone, message, templateName, templateLanguage = "en", templateComponents } = (await req.json()) as DispatchPayload;

    if (!recipientPhone) {
      return new Response(JSON.stringify({ error: "Missing recipientPhone" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const cleanPhone = normalizePhone(recipientPhone);

    if (!isInternalService && callerUserId) {
      const limitedSender = await enforceRateLimit({
        bucket: "whatsapp:sender:10m",
        identifier: callerUserId,
        maxHits: 12,
        windowSeconds: 600,
        message: "Too many WhatsApp notifications sent in a short time. Please wait a few minutes.",
        corsHeaders,
      });
      if (limitedSender) return limitedSender;

      const phoneHash = await hashIdentifier(`wa:${cleanPhone}`);
      const limitedPhone = await enforceRateLimit({
        bucket: "whatsapp:recipient:10m",
        identifier: phoneHash,
        maxHits: 5,
        windowSeconds: 600,
        message: "Too many WhatsApp alerts sent to this number recently. Please wait a moment.",
        corsHeaders,
      });
      if (limitedPhone) return limitedPhone;
    }
    const metaToken = Deno.env.get("META_WHATSAPP_TOKEN");
    const phoneNumberId = Deno.env.get("META_PHONE_NUMBER_ID");

    if (!metaToken || !phoneNumberId) {
      console.warn("META_WHATSAPP_TOKEN or META_PHONE_NUMBER_ID not set in Edge Function secrets.");
      return new Response(
        JSON.stringify({
          success: false,
          warning: "Meta WhatsApp credentials not yet configured in Supabase environment secrets.",
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build Meta Cloud API request body
    // If an approved template is specified, send template message; otherwise send text
    let bodyData: any;

    if (templateName) {
      bodyData = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanPhone,
        type: "template",
        template: {
          name: templateName,
          language: { code: templateLanguage },
          components: templateComponents || [],
        },
      };
    } else {
      bodyData = {
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: cleanPhone,
        type: "text",
        text: {
          preview_url: true,
          body: message,
        },
      };
    }

    const metaRes = await fetch(`https://graph.facebook.com/v21.0/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${metaToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(bodyData),
    });

    const metaData = await metaRes.json();

    if (!metaRes.ok) {
      console.error("Meta WhatsApp Cloud API error:", metaData);
      return new Response(JSON.stringify({ success: false, error: metaData }), {
        status: metaRes.status,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ success: true, data: metaData }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err: any) {
    console.error("dispatch-whatsapp error:", err);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
