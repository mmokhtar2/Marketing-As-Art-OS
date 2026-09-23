-- ============================================================================
-- 015_chat_messages.sql
-- ============================================================================
-- WHY: Frontend/app/(dashboard)/chat/page.tsx calls
--      GET /api/chat/history?session_id=... on mount to restore a conversation
--      after a refresh. That route did not exist (404 observed live in the
--      browser, 2026-09-21) and nothing in the system ever persisted a chat
--      turn -- `session_id` was not even declared on ChatRequest, so Pydantic
--      dropped it on every request.
--
--      main.py now persists each completed turn and serves the history. This
--      migration creates the table it reads and writes.
--
-- SAFE TO RE-RUN: every statement is guarded. Creates nothing that already
-- exists and drops no data.
--
-- NOTE ON `CREATE POLICY IF NOT EXISTS`: not valid PostgreSQL. Uses the
-- DROP POLICY IF EXISTS + CREATE POLICY pattern instead, same as 012/013.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.chat_messages (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    session_id  text NOT NULL,
    role        text NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content     text NOT NULL,
    created_at  timestamptz NOT NULL DEFAULT now()
);

-- The history query is exactly (user_id, session_id) ordered by created_at.
CREATE INDEX IF NOT EXISTS chat_messages_user_session_created_idx
    ON public.chat_messages (user_id, session_id, created_at);

ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- A user can only ever see or write their own turns. The backend additionally
-- filters on user_id, so this is defence in depth, not the only guard.
DROP POLICY IF EXISTS chat_messages_select_own ON public.chat_messages;
CREATE POLICY chat_messages_select_own ON public.chat_messages
    FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS chat_messages_insert_own ON public.chat_messages;
CREATE POLICY chat_messages_insert_own ON public.chat_messages
    FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS chat_messages_delete_own ON public.chat_messages;
CREATE POLICY chat_messages_delete_own ON public.chat_messages
    FOR DELETE USING (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- VERIFY (last statement, so its result is the one the SQL editor displays)
-- ---------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM information_schema.tables
      WHERE table_schema = 'public' AND table_name = 'chat_messages')  AS table_exists,
    (SELECT count(*) FROM pg_policies
      WHERE schemaname = 'public' AND tablename = 'chat_messages')     AS policies,
    (SELECT count(*) FROM pg_indexes
      WHERE schemaname = 'public' AND tablename = 'chat_messages')     AS indexes,
    (SELECT relrowsecurity FROM pg_class
      WHERE oid = 'public.chat_messages'::regclass)                    AS rls_enabled;
