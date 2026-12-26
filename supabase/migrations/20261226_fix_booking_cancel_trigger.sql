-- ============================================================================
-- Everything Beauty: Fix Booking Cancellation Trigger Conflict
-- Migration: 20261226_fix_booking_cancel_trigger.sql
-- ============================================================================
-- Root cause:
--   Legacy BEFORE UPDATE trigger `booking_status_trigger` (`booking_status_timestamps`)
--   runs alphabetically before `trg_protect_booking_financial_columns` and forcibly set
--   `NEW.payment_status = 'refunded'` on every cancellation, causing
--   `protect_booking_financial_columns()` to reject every customer cancel and
--   Beauty Agent decline with:
--   "Protected booking financial or address columns can only be updated by the server."
--
-- Fix:
--   Keep `cancelled_at` (and safe `cancelled_by`) stamping on cancellation, while
--   leaving `payment_status` and `escrow_status` strictly to server-side Paystack
--   Edge Functions (`paystack-refund` / `paystack-webhook`).

CREATE OR REPLACE FUNCTION public.booking_status_timestamps()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $function$
BEGIN
    IF NEW.status = 'accepted'
       AND COALESCE(OLD.status, '') <> 'accepted' THEN
        NEW.accepted_at = NOW();
    END IF;

    IF NEW.status = 'in_progress'
       AND COALESCE(OLD.status, '') <> 'in_progress' THEN
        NEW.started_at = NOW();
    END IF;

    IF NEW.status = 'completed'
       AND COALESCE(OLD.status, '') <> 'completed' THEN
        NEW.completed_at = NOW();
        NEW.escrow_status = 'held';
        NEW.escrow_release_at = NOW() + INTERVAL '24 hours';
    END IF;

    IF lower(COALESCE(NEW.status, '')) = 'cancelled'
       AND lower(COALESCE(OLD.status, '')) <> 'cancelled' THEN
        NEW.cancelled_at = NOW();
        IF NEW.cancelled_by IS NULL AND auth.uid() IN (NEW.customer_id, NEW.agent_id) THEN
            NEW.cancelled_by = auth.uid();
        END IF;
    END IF;

    RETURN NEW;
END;
$function$;
