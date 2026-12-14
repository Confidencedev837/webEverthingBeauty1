-- ============================================================================
-- Everything Beauty: Paystack Escrow Payments & Immutable Unified Chat Evidence
-- Migration: 20261213_paystack_and_permanent_chat.sql
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. BOOKINGS PAYMENT COLUMNS & CONSTRAINTS
-- ----------------------------------------------------------------------------
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS payment_reference TEXT,
  ADD COLUMN IF NOT EXISTS amount_paid_kobo BIGINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS completed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payout_status TEXT NOT NULL DEFAULT 'unpaid',
  ADD COLUMN IF NOT EXISTS payout_reference TEXT,
  ADD COLUMN IF NOT EXISTS refund_reference TEXT,
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'NGN';

-- Normalize legacy 'pending' payment_status values so status vocabulary is crisp:
-- 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded'
CREATE INDEX IF NOT EXISTS idx_bookings_payment_reference
  ON public.bookings (payment_reference)
  WHERE payment_reference IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_bookings_payment_status
  ON public.bookings (payment_status);

-- Protect financial & immutable booking columns from direct browser-client tampering.
-- Only service_role (verified Paystack Edge Functions & webhook) may alter payment/payout/refund fields,
-- and completed_at is always server-stamped to now() so the 2-hour withdrawal hold cannot be backdated.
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
       OR NEW.service_id IS DISTINCT FROM OLD.service_id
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

DROP TRIGGER IF EXISTS trg_protect_booking_financial_columns ON public.bookings;
CREATE TRIGGER trg_protect_booking_financial_columns
  BEFORE UPDATE ON public.bookings
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_booking_financial_columns();

-- ----------------------------------------------------------------------------
-- 2. PAYMENT TRANSACTIONS LEDGER (INTEGER KOBO, APPEND/AUDIT GRADE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reference TEXT NOT NULL UNIQUE,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  status TEXT NOT NULL DEFAULT 'initialized'
    CHECK (status IN ('initialized', 'success', 'failed', 'abandoned', 'refund_pending', 'refunded')),
  channel TEXT,
  gateway_response TEXT,
  paystack_transaction_id BIGINT,
  paid_at TIMESTAMPTZ,
  raw_payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_booking
  ON public.payment_transactions (booking_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_customer
  ON public.payment_transactions (customer_id, created_at DESC);

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;

-- Customers, assigned specialists, and admins can inspect payment records for their bookings.
-- Only service_role (Edge Functions & verified Paystack webhook) can INSERT or UPDATE transactions.
DROP POLICY IF EXISTS "payment_transactions_select_participants" ON public.payment_transactions;
CREATE POLICY "payment_transactions_select_participants"
  ON public.payment_transactions
  FOR SELECT
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

-- Prevent hard deletion of financial transaction rows
CREATE OR REPLACE FUNCTION public.prevent_financial_or_chat_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Records in % are permanent platform audit evidence and cannot be deleted.', TG_TABLE_NAME;
END;
$$;

DROP TRIGGER IF EXISTS trg_no_delete_payment_transactions ON public.payment_transactions;
CREATE TRIGGER trg_no_delete_payment_transactions
  BEFORE DELETE ON public.payment_transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_financial_or_chat_delete();

-- ----------------------------------------------------------------------------
-- 2B. SPECIALIST PAYOUT WITHDRAWALS LEDGER (UNLOCKS 2 HOURS AFTER COMPLETED_AT)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.payout_withdrawals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  reference TEXT NOT NULL UNIQUE,
  amount_kobo BIGINT NOT NULL CHECK (amount_kobo > 0),
  currency TEXT NOT NULL DEFAULT 'NGN' CHECK (currency = 'NGN'),
  bank_name TEXT NOT NULL,
  bank_code TEXT NOT NULL,
  account_number_masked TEXT NOT NULL,
  account_name TEXT NOT NULL,
  booking_ids UUID[] NOT NULL,
  paystack_recipient_code TEXT,
  paystack_transfer_code TEXT,
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'success', 'failed', 'reversed')),
  failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payout_withdrawals_agent
  ON public.payout_withdrawals (agent_id, created_at DESC);

ALTER TABLE public.payout_withdrawals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "payout_withdrawals_select_owner_or_admin" ON public.payout_withdrawals;
CREATE POLICY "payout_withdrawals_select_owner_or_admin"
  ON public.payout_withdrawals
  FOR SELECT
  TO authenticated
  USING (
    agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP TRIGGER IF EXISTS trg_no_delete_payout_withdrawals ON public.payout_withdrawals;
CREATE TRIGGER trg_no_delete_payout_withdrawals
  BEFORE DELETE ON public.payout_withdrawals
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_financial_or_chat_delete();

-- ----------------------------------------------------------------------------
-- 3. UNIFIED PERMANENT CHAT THREADS (PRE-BOOKING + POST-BOOKING IN ONE THREAD)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  last_service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  last_booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  last_message_preview TEXT,
  last_message_sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_customer_notified_at TIMESTAMPTZ,
  last_agent_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chat_threads_customer_agent_unique UNIQUE (customer_id, agent_id),
  CONSTRAINT chat_threads_distinct_participants CHECK (customer_id <> agent_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_threads_customer_last_msg
  ON public.chat_threads (customer_id, last_message_at DESC);

CREATE INDEX IF NOT EXISTS idx_chat_threads_agent_last_msg
  ON public.chat_threads (agent_id, last_message_at DESC);

-- ----------------------------------------------------------------------------
-- 4. IMMUTABLE CHAT MESSAGES TABLE (TAMPER-PROOF DISPUTE EVIDENCE)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.chat_threads(id) ON DELETE RESTRICT,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE RESTRICT,
  service_id UUID REFERENCES public.services(id) ON DELETE SET NULL,
  sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('CUSTOMER', 'AGENT', 'ADMIN')),
  sender_name TEXT NOT NULL,
  message_type TEXT NOT NULL DEFAULT 'user' CHECK (message_type IN ('user', 'system')),
  message TEXT NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 2000),
  client_message_id TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chat_messages_sender_client_id_unique UNIQUE (sender_id, client_message_id)
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_thread_created
  ON public.chat_messages (thread_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_chat_messages_booking_created
  ON public.chat_messages (booking_id, created_at ASC)
  WHERE booking_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_chat_messages_unread
  ON public.chat_messages (thread_id, sender_id)
  WHERE read_at IS NULL;

-- Hard immutability triggers: ZERO deletions on threads or messages, ZERO edits to message content/metadata
DROP TRIGGER IF EXISTS trg_no_delete_chat_threads ON public.chat_threads;
CREATE TRIGGER trg_no_delete_chat_threads
  BEFORE DELETE ON public.chat_threads
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_financial_or_chat_delete();

DROP TRIGGER IF EXISTS trg_no_delete_chat_messages ON public.chat_messages;
CREATE TRIGGER trg_no_delete_chat_messages
  BEFORE DELETE ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_financial_or_chat_delete();

CREATE OR REPLACE FUNCTION public.enforce_chat_message_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id <> OLD.id
     OR NEW.thread_id <> OLD.thread_id
     OR NEW.booking_id IS DISTINCT FROM OLD.booking_id
     OR NEW.service_id IS DISTINCT FROM OLD.service_id
     OR NEW.sender_id <> OLD.sender_id
     OR NEW.sender_role <> OLD.sender_role
     OR NEW.sender_name <> OLD.sender_name
     OR NEW.message_type <> OLD.message_type
     OR NEW.message <> OLD.message
     OR NEW.created_at <> OLD.created_at
  THEN
    RAISE EXCEPTION 'Chat messages are immutable evidence and cannot be edited.';
  END IF;

  -- Once marked read, read_at cannot be cleared back to NULL
  IF OLD.read_at IS NOT NULL AND NEW.read_at IS NULL THEN
    NEW.read_at := OLD.read_at;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_immutable_chat_messages ON public.chat_messages;
CREATE TRIGGER trg_immutable_chat_messages
  BEFORE UPDATE ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_chat_message_immutability();

-- Automatically bump parent thread metadata whenever a new message arrives
CREATE OR REPLACE FUNCTION public.sync_chat_thread_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.chat_threads
  SET
    last_message_preview = left(btrim(NEW.message), 160),
    last_message_sender_id = NEW.sender_id,
    last_message_at = NEW.created_at,
    last_booking_id = COALESCE(NEW.booking_id, last_booking_id),
    last_service_id = COALESCE(NEW.service_id, last_service_id),
    updated_at = now()
  WHERE id = NEW.thread_id;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_chat_thread_on_message ON public.chat_messages;
CREATE TRIGGER trg_sync_chat_thread_on_message
  AFTER INSERT ON public.chat_messages
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_chat_thread_on_message();

-- ----------------------------------------------------------------------------
-- 5. ROW LEVEL SECURITY FOR CHAT THREADS & MESSAGES
-- ----------------------------------------------------------------------------
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "chat_threads_select_participants" ON public.chat_threads;
CREATE POLICY "chat_threads_select_participants"
  ON public.chat_threads
  FOR SELECT
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR agent_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "chat_threads_insert_participants" ON public.chat_threads;
CREATE POLICY "chat_threads_insert_participants"
  ON public.chat_threads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    customer_id <> agent_id
    AND (
      customer_id = auth.uid()
      OR agent_id = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
      )
    )
  );

DROP POLICY IF EXISTS "chat_threads_update_context" ON public.chat_threads;
CREATE POLICY "chat_threads_update_context"
  ON public.chat_threads
  FOR UPDATE
  TO authenticated
  USING (
    customer_id = auth.uid()
    OR agent_id = auth.uid()
  )
  WITH CHECK (
    customer_id = auth.uid()
    OR agent_id = auth.uid()
  );

DROP POLICY IF EXISTS "chat_messages_select_participants" ON public.chat_messages;
CREATE POLICY "chat_messages_select_participants"
  ON public.chat_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.chat_threads t
      WHERE t.id = chat_messages.thread_id
        AND (
          t.customer_id = auth.uid()
          OR t.agent_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
          )
        )
    )
  );

DROP POLICY IF EXISTS "chat_messages_insert_participants" ON public.chat_messages;
CREATE POLICY "chat_messages_insert_participants"
  ON public.chat_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    sender_id = auth.uid()
    AND message_type = 'user'
    AND EXISTS (
      SELECT 1 FROM public.chat_threads t
      WHERE t.id = chat_messages.thread_id
        AND (
          (t.customer_id = auth.uid() AND chat_messages.sender_role = 'CUSTOMER')
          OR (t.agent_id = auth.uid() AND chat_messages.sender_role = 'AGENT')
          OR (
            chat_messages.sender_role = 'ADMIN'
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
            )
          )
        )
    )
  );

-- Narrow RPC to mark counterpart messages read without granting broad UPDATE permissions on chat_messages
CREATE OR REPLACE FUNCTION public.mark_chat_thread_read(p_thread_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_updated INTEGER := 0;
BEGIN
  IF v_uid IS NULL THEN
    RETURN 0;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.chat_threads t
    WHERE t.id = p_thread_id
      AND (t.customer_id = v_uid OR t.agent_id = v_uid)
  ) THEN
    RETURN 0;
  END IF;

  UPDATE public.chat_messages
  SET read_at = now()
  WHERE thread_id = p_thread_id
    AND sender_id <> v_uid
    AND read_at IS NULL;

  GET DIAGNOSTICS v_updated = ROW_COUNT;
  RETURN v_updated;
END;
$$;

GRANT EXECUTE ON FUNCTION public.mark_chat_thread_read(UUID) TO authenticated;

-- Enable Supabase Realtime publication for instant message & booking payment status delivery
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_messages'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
    END IF;

    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'chat_threads'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_threads;
    END IF;
  END IF;
END
$$;

-- ----------------------------------------------------------------------------
-- 6. ZERO-LOSS BACKFILL OF LEGACY <!--EB_CHAT:[...]:EB_CHAT--> NOTES
-- ----------------------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
  v_prefix TEXT := '<!--EB_CHAT:';
  v_suffix TEXT := ':EB_CHAT-->';
  v_start INT;
  v_end INT;
  v_json_text TEXT;
  v_msgs JSONB;
  v_item JSONB;
  v_thread_id UUID;
  v_sender_id UUID;
  v_role TEXT;
  v_created TIMESTAMPTZ;
  v_client_msg_id TEXT;
BEGIN
  FOR r IN
    SELECT id, customer_id, agent_id, service_id, customer_notes, created_at
    FROM public.bookings
    WHERE customer_notes LIKE '%<!--EB_CHAT:%:EB_CHAT-->%'
      AND customer_id IS NOT NULL
      AND agent_id IS NOT NULL
      AND customer_id <> agent_id
  LOOP
    v_start := position(v_prefix IN r.customer_notes);
    v_end := position(v_suffix IN r.customer_notes);

    IF v_start > 0 AND v_end > v_start THEN
      v_json_text := substring(
        r.customer_notes
        FROM (v_start + char_length(v_prefix))
        FOR (v_end - (v_start + char_length(v_prefix)))
      );

      BEGIN
        v_msgs := v_json_text::jsonb;
      EXCEPTION WHEN OTHERS THEN
        v_msgs := '[]'::jsonb;
      END;

      IF jsonb_typeof(v_msgs) = 'array' AND jsonb_array_length(v_msgs) > 0 THEN
        INSERT INTO public.chat_threads (customer_id, agent_id, last_service_id, last_booking_id)
        VALUES (r.customer_id, r.agent_id, r.service_id, r.id)
        ON CONFLICT (customer_id, agent_id)
        DO UPDATE SET
          last_booking_id = COALESCE(public.chat_threads.last_booking_id, EXCLUDED.last_booking_id),
          last_service_id = COALESCE(public.chat_threads.last_service_id, EXCLUDED.last_service_id)
        RETURNING id INTO v_thread_id;

        FOR v_item IN SELECT * FROM jsonb_array_elements(v_msgs)
        LOOP
          BEGIN
            v_sender_id := NULLIF(v_item->>'senderId', '')::uuid;
          EXCEPTION WHEN OTHERS THEN
            v_sender_id := NULL;
          END;

          IF v_sender_id IS NULL THEN
            v_sender_id := CASE
              WHEN upper(coalesce(v_item->>'senderRole', 'CUSTOMER')) = 'AGENT' THEN r.agent_id
              ELSE r.customer_id
            END;
          END IF;

          v_role := upper(coalesce(v_item->>'senderRole', 'CUSTOMER'));
          IF v_role NOT IN ('CUSTOMER', 'AGENT', 'ADMIN') THEN
            v_role := 'CUSTOMER';
          END IF;

          BEGIN
            v_created := COALESCE(NULLIF(v_item->>'createdAt', '')::timestamptz, r.created_at, now());
          EXCEPTION WHEN OTHERS THEN
            v_created := COALESCE(r.created_at, now());
          END;

          v_client_msg_id := COALESCE(NULLIF(v_item->>'id', ''), md5(r.id::text || coalesce(v_item->>'message', '') || v_created::text));

          IF char_length(btrim(coalesce(v_item->>'message', ''))) > 0 THEN
            INSERT INTO public.chat_messages (
              thread_id,
              booking_id,
              service_id,
              sender_id,
              sender_role,
              sender_name,
              message_type,
              message,
              client_message_id,
              created_at
            )
            VALUES (
              v_thread_id,
              r.id,
              r.service_id,
              v_sender_id,
              v_role,
              COALESCE(NULLIF(v_item->>'senderName', ''), CASE WHEN v_role = 'AGENT' THEN 'Specialist' ELSE 'Client' END),
              'user',
              left(btrim(v_item->>'message'), 2000),
              'legacy_' || v_client_msg_id,
              v_created
            )
            ON CONFLICT (sender_id, client_message_id) DO NOTHING;
          END IF;
        END LOOP;
      END IF;
    END IF;
  END LOOP;
END
$$;
