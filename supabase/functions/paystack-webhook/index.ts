import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

/** Computes hex HMAC-SHA512 over raw payload bytes and compares in constant time against x-paystack-signature. */
async function verifyPaystackSignature(rawBody: string, signatureHeader: string | null, secret: string): Promise<boolean> {
  if (!signatureHeader || !secret) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"]
  );
  const sigBuffer = await crypto.subtle.sign("HMAC", key, encoder.encode(rawBody));
  const computedHex = Array.from(new Uint8Array(sigBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");

  const received = signatureHeader.trim().toLowerCase();
  if (computedHex.length !== received.length) return false;

  let diff = 0;
  for (let i = 0; i < computedHex.length; i++) {
    diff |= computedHex.charCodeAt(i) ^ received.charCodeAt(i);
  }
  return diff === 0;
}

serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const paystackSecretKey = Deno.env.get("PAYSTACK_SECRET_KEY");

  if (!supabaseUrl || !serviceRoleKey || !paystackSecretKey) {
    return new Response("Webhook not configured", { status: 500 });
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");
  const isAuthentic = await verifyPaystackSignature(rawBody, signature, paystackSecretKey);

  if (!isAuthentic) {
    return new Response("Invalid signature", { status: 401 });
  }

  try {
    const eventPayload = JSON.parse(rawBody);
    const eventType = String(eventPayload?.event || "");
    const psData = eventPayload?.data || {};
    const reference = typeof psData.reference === "string" ? psData.reference.trim() : "";

    if (!reference) {
      return new Response(JSON.stringify({ received: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Handle Specialist Withdrawal & Instant Bank Refund NIBSS Transfer settlement webhooks
    if (
      eventType === "transfer.success" ||
      eventType === "transfer.failed" ||
      eventType === "transfer.reversed"
    ) {
      if (reference.startsWith("EB_WD_")) {
        const nextStatus =
          eventType === "transfer.success"
            ? "success"
            : eventType === "transfer.reversed"
              ? "reversed"
              : "failed";

        const { data: wd } = await admin
          .from("payout_withdrawals")
          .update({
            status: nextStatus,
            failure_reason:
              nextStatus === "success" ? null : psData.complete_message || psData.reason || eventType,
            updated_at: new Date().toISOString(),
          })
          .eq("reference", reference)
          .select("booking_ids")
          .maybeSingle();

        if (wd?.booking_ids && Array.isArray(wd.booking_ids) && wd.booking_ids.length > 0) {
          await admin
            .from("bookings")
            .update({
              payout_status: nextStatus === "success" ? "paid" : "unpaid",
              payout_reference: nextStatus === "success" ? reference : null,
            })
            .in("id", wd.booking_ids);
        }
      }

      return new Response(JSON.stringify({ received: true, transferEvent: eventType }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: txRow } = await admin
      .from("payment_transactions")
      .select("booking_id, customer_id, agent_id, amount_kobo")
      .eq("reference", reference)
      .maybeSingle();

    const bookingId =
      txRow?.booking_id ||
      (typeof psData?.metadata?.booking_id === "string" ? psData.metadata.booking_id : "");

    if (!bookingId) {
      return new Response(JSON.stringify({ received: true, ignored: "no_booking_id" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    const { data: booking } = await admin
      .from("bookings")
      .select(`
        id,
        customer_id,
        agent_id,
        service_id,
        date,
        time,
        address,
        address_type,
        booking_city,
        total_amount,
        payment_status,
        services:service_id ( name, image_url )
      `)
      .eq("id", bookingId)
      .maybeSingle();

    if (!booking) {
      return new Response(JSON.stringify({ received: true, ignored: "booking_not_found" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }

    if (eventType === "charge.success") {
      const paidAmountKobo = Number(psData.amount || 0);
      const paidCurrency = String(psData.currency || "").toUpperCase();
      const expectedKobo = txRow?.amount_kobo || Math.round(Number(booking.total_amount || 0)) * 100;

      if (paidCurrency === "NGN" && paidAmountKobo >= expectedKobo) {
        const paidAtIso = psData.paid_at || new Date().toISOString();

        await admin.from("payment_transactions").upsert(
          {
            booking_id: booking.id,
            customer_id: booking.customer_id,
            agent_id: booking.agent_id,
            reference,
            amount_kobo: paidAmountKobo,
            currency: "NGN",
            status: "success",
            channel: psData.channel || null,
            gateway_response: psData.gateway_response || "Approved",
            paystack_transaction_id: psData.id || null,
            paid_at: paidAtIso,
            raw_payload: psData,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "reference" }
        );

        const { data: newlyPaidRow } = await admin
          .from("bookings")
          .update({
            payment_status: "paid",
            payment_reference: reference,
            amount_paid_kobo: paidAmountKobo,
            paid_at: paidAtIso,
          })
          .eq("id", booking.id)
          .neq("payment_status", "paid")
          .select("id")
          .maybeSingle();

        if (booking.customer_id && booking.agent_id && booking.customer_id !== booking.agent_id) {
          const { data: threadRow } = await admin
            .from("chat_threads")
            .upsert(
              {
                customer_id: booking.customer_id,
                agent_id: booking.agent_id,
                last_service_id: booking.service_id,
                last_booking_id: booking.id,
              },
              { onConflict: "customer_id,agent_id" }
            )
            .select("id")
            .maybeSingle();

          if (threadRow?.id) {
            const formattedNgn = Math.round(paidAmountKobo / 100).toLocaleString("en-NG");
            await admin.from("chat_messages").upsert(
              {
                thread_id: threadRow.id,
                booking_id: booking.id,
                service_id: booking.service_id,
                sender_id: booking.customer_id,
                sender_role: "CUSTOMER",
                sender_name: "Everything Beauty Escrow",
                message_type: "system",
                message: `Escrow payment of NGN ${formattedNgn} verified via Paystack (Ref: ${reference}). Funds remain protected until appointment completion.`,
                client_message_id: `paystack_paid_${reference}`,
              },
              { onConflict: "sender_id,client_message_id", ignoreDuplicates: true }
            );
          }
        }

        // Automatically email specialist ("Review & Accept") + client even if browser closed before redirect
        if (newlyPaidRow?.id) {
          try {
            const serviceRow = Array.isArray(booking.services) ? booking.services[0] : booking.services;
            const [{ data: customerProfile }, { data: agentProfile }] = await Promise.all([
              admin.from("profiles").select("full_name, email").eq("id", booking.customer_id).maybeSingle(),
              admin.from("profiles").select("full_name, email").eq("id", booking.agent_id).maybeSingle(),
            ]);

            const venueLabels: Record<string, string> = {
              private_home: "Private Home",
              residential_estate: "Residential Estate",
              hotel_shortlet: "Hotel or Shortlet",
              public_space: "Public / Open Space",
            };
            const addressTypeLabel = venueLabels[String(booking.address_type || "private_home")] || "Private Home";
            const rawAddr = String(booking.address || "").trim();
            const addrParts = rawAddr.split(",").map((p) => p.trim()).filter(Boolean);
            const maskedArea =
              String(booking.booking_city || "").trim() ||
              (addrParts.length >= 2 ? addrParts.slice(-2).join(", ") : rawAddr || "Lagos / Ibadan");

            const paidAmountNgn = Math.round(paidAmountKobo / 100);
            const emailEndpoint = `${supabaseUrl}/functions/v1/send-email`;
            const emailHeaders = {
              "Content-Type": "application/json",
              Authorization: `Bearer ${serviceRoleKey}`,
              apikey: serviceRoleKey,
            };
            const baseEmailData = {
              bookingId: booking.id,
              customerName: customerProfile?.full_name || "Valued Customer",
              agentName: agentProfile?.full_name || "Beauty Agent",
              serviceName: serviceRow?.name || "Beauty Service",
              serviceImage: serviceRow?.image_url || undefined,
              date: booking.date || "",
              time: booking.time || "",
              addressTypeLabel,
              totalAmount: paidAmountNgn,
              isPaid: true,
            };

            await Promise.allSettled([
              fetch(emailEndpoint, {
                method: "POST",
                headers: emailHeaders,
                body: JSON.stringify({
                  recipientUserId: booking.agent_id,
                  to: agentProfile?.email || undefined,
                  template: "BOOKING_CREATED_AGENT",
                  data: {
                    ...baseEmailData,
                    address: `${maskedArea} (exact street unlocks once you accept)`,
                  },
                }),
              }),
              fetch(emailEndpoint, {
                method: "POST",
                headers: emailHeaders,
                body: JSON.stringify({
                  recipientUserId: booking.customer_id,
                  to: customerProfile?.email || undefined,
                  template: "BOOKING_CREATED_CLIENT",
                  data: {
                    ...baseEmailData,
                    address: rawAddr || maskedArea,
                  },
                }),
              }),
            ]);
          } catch (emailErr) {
            console.error("paystack-webhook post-payment email error:", emailErr);
          }
        }
      }
    } else if (eventType === "charge.failed") {
      await admin
        .from("payment_transactions")
        .update({
          status: "failed",
          gateway_response: psData.gateway_response || "Charge failed",
          raw_payload: psData,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference);

      await admin
        .from("bookings")
        .update({ payment_status: "failed" })
        .eq("id", booking.id)
        .neq("payment_status", "paid");
    } else if (eventType === "refund.processed") {
      await admin
        .from("payment_transactions")
        .update({
          status: "refunded",
          gateway_response: "Refund processed",
          raw_payload: psData,
          updated_at: new Date().toISOString(),
        })
        .eq("reference", reference);

      await admin
        .from("bookings")
        .update({ payment_status: "refunded" })
        .eq("id", booking.id);
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (err: unknown) {
    console.error("paystack-webhook exception:", err);
    return new Response("Webhook processing failed", { status: 500 });
  }
});
