-- ============================================================================
-- Everything Beauty: Customer & Specialist Support Desk + Admin Live Ops
-- Migration: 20261216_support_desk_and_admin_ops.sql
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.support_threads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_role TEXT NOT NULL DEFAULT 'CUSTOMER' CHECK (user_role IN ('CUSTOMER', 'AGENT')),
  user_name TEXT NOT NULL DEFAULT 'Member',
  user_email TEXT,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'waiting_on_user', 'resolved')),
  last_message_preview TEXT NOT NULL DEFAULT '',
  last_message_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  unread_for_admin INTEGER NOT NULL DEFAULT 0,
  unread_for_user INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_support_threads_user_unique
  ON public.support_threads (user_id);

CREATE INDEX IF NOT EXISTS idx_support_threads_last_message
  ON public.support_threads (last_message_at DESC);

CREATE TABLE IF NOT EXISTS public.support_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id UUID NOT NULL REFERENCES public.support_threads(id) ON DELETE CASCADE,
  sender_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('USER', 'SUPPORT', 'ADMIN')),
  sender_name TEXT NOT NULL DEFAULT 'Support',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_support_messages_thread_created
  ON public.support_messages (thread_id, created_at ASC);

ALTER TABLE public.support_threads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_threads_select_own_or_admin" ON public.support_threads;
CREATE POLICY "support_threads_select_own_or_admin"
  ON public.support_threads
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "support_threads_insert_own" ON public.support_threads;
CREATE POLICY "support_threads_insert_own"
  ON public.support_threads
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "support_threads_update_own_or_admin" ON public.support_threads;
CREATE POLICY "support_threads_update_own_or_admin"
  ON public.support_threads
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
    )
  );

DROP POLICY IF EXISTS "support_messages_select_own_or_admin" ON public.support_messages;
CREATE POLICY "support_messages_select_own_or_admin"
  ON public.support_messages
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.support_threads t
      WHERE t.id = support_messages.thread_id
        AND (
          t.user_id = auth.uid()
          OR EXISTS (
            SELECT 1 FROM public.profiles p
            WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
          )
        )
    )
  );

DROP POLICY IF EXISTS "support_messages_insert_own_or_admin" ON public.support_messages;
CREATE POLICY "support_messages_insert_own_or_admin"
  ON public.support_messages
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.support_threads t
      WHERE t.id = support_messages.thread_id
        AND (
          (t.user_id = auth.uid() AND support_messages.sender_role IN ('USER', 'SUPPORT'))
          OR (
            support_messages.sender_role = 'ADMIN'
            AND EXISTS (
              SELECT 1 FROM public.profiles p
              WHERE p.id = auth.uid() AND lower(coalesce(p.user_type, '')) = 'admin'
            )
          )
        )
    )
  );
