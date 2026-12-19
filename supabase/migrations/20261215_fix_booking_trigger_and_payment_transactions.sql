-- ============================================================================
-- Everything Beauty: Fix Service Delete Trigger & payment_transactions Columns
-- Migration: 20261215_fix_booking_trigger_and_payment_transactions.sql
-- ============================================================================

-- 1. Allow ON DELETE SET NULL on bookings.service_id when a service is deleted,
--    while still blocking direct client tampering with service_id on existing services.
CREATE OR REPLACE FUNCTION public.protect_booking_financial_columns()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF coalesce(auth.role(), '') <> 'service_role' THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.amount_paid_kobo IS DISTINCT FROM OLD.amount_paid_kobo
       OR NEW.paid_at IS DISTINCT FROM OLD.paid_at
       OR NEW.payout_status IS DISTINCT FROM OLD.payout_status
       OR NEW.payout_reference IS DISTINCT FROM OLD.payout_reference
       OR NEW.refund_reference IS DISTINCT FROM OLD.refund_reference
       OR NEW.total_amount IS DISTINCT FROM OLD.total_amount
       OR NEW.customer_id IS DISTINCT FROM OLD.customer_id
       OR NEW.agent_id IS DISTINCT FROM OLD.agent_id
       OR (NEW.service_id IS DISTINCT FROM OLD.service_id AND NEW.service_id IS NOT NULL)
       OR NEW.address IS DISTINCT FROM OLD.address
    THEN
      RAISE EXCEPTION 'Protected booking financial or address columns can only be updated by the server.';
    END IF;

    -- Server-stamp completed_at strictly to now() when transitioning to completed; block backdating
    IF lower(coalesce(NEW.status, '')) = 'completed' AND lower(coalesce(OLD.status, '')) <> 'completed' THEN
      NEW.completed_at := now();
    ELSIF NEW.completed_at IS DISTINCT FROM OLD.completed_at THEN
      NEW.completed_at := OLD.completed_at;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Upgrade pre-existing public.payment_transactions table with all required Paystack columns
ALTER TABLE public.payment_transactions
  ADD COLUMN IF NOT EXISTS reference TEXT,
  ADD COLUMN IF NOT EXISTS amount_kobo BIGINT,
  ADD COLUMN IF NOT EXISTS channel TEXT,
  ADD COLUMN IF NOT EXISTS gateway_response TEXT,
  ADD COLUMN IF NOT EXISTS paystack_transaction_id BIGINT,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS raw_payload JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- Backfill any legacy rows that used payment_reference / amount
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment_transactions' AND column_name = 'payment_reference'
  ) THEN
    EXECUTE 'UPDATE public.payment_transactions SET reference = payment_reference WHERE reference IS NULL AND payment_reference IS NOT NULL';
    EXECUTE 'ALTER TABLE public.payment_transactions ALTER COLUMN payment_reference DROP NOT NULL';
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment_transactions' AND column_name = 'amount'
  ) THEN
    EXECUTE 'UPDATE public.payment_transactions SET amount_kobo = round(amount * 100)::bigint WHERE amount_kobo IS NULL AND amount IS NOT NULL';
    EXECUTE 'ALTER TABLE public.payment_transactions ALTER COLUMN amount DROP NOT NULL';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_transactions_reference_unique
  ON public.payment_transactions (reference)
  WHERE reference IS NOT NULL;
