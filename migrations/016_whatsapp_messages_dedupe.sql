-- ============================================================================
-- 016_whatsapp_messages_dedupe.sql
-- ============================================================================
-- WHY: every inbound WhatsApp message is stored TWICE. Verified live:
--   "Test xxcc" at 05:57:36.036 and 05:57:38.694
--   "Hey"       at 05:57:35.371 and 05:57:37.125
--   "Hi"        at 11:50:57.561 and 11:50:58.155
--
-- There is only one insert path in main.py, so this is Meta delivering the
-- webhook more than once (normal: Meta webhooks are AT-LEAST-ONCE and the
-- consumer is required to be idempotent). The handler reads the WhatsApp
-- message id (wamid...) into `msg_id` but never stores it, so duplicates
-- cannot be detected.
--
-- Adds the id column plus a UNIQUE index, which makes a repeat delivery a
-- no-op at the database level no matter how many times Meta sends it.
-- Also records the real message type, so a photo/voice note stops being
-- stored as a blank row (seen live: two empty rows from 18482279987).
--
-- SAFE TO RE-RUN. Adds nothing that exists; deletes no data.
-- ============================================================================

ALTER TABLE public.whatsapp_messages
    ADD COLUMN IF NOT EXISTS wa_message_id text,
    ADD COLUMN IF NOT EXISTS message_type  text;

-- Existing duplicate rows are left in place deliberately: they are real
-- received messages and deleting history is not this migration's job. The
-- index is PARTIAL so those legacy NULL rows do not block it.
CREATE UNIQUE INDEX IF NOT EXISTS whatsapp_messages_wa_message_id_key
    ON public.whatsapp_messages (wa_message_id)
    WHERE wa_message_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS whatsapp_messages_phone_sent_at_idx
    ON public.whatsapp_messages (phone, sent_at DESC);

-- ---------------------------------------------------------------------------
-- VERIFY (last statement, so the SQL editor shows this result)
-- ---------------------------------------------------------------------------
SELECT
    (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='public' AND table_name='whatsapp_messages'
        AND column_name='wa_message_id')                        AS has_wa_message_id,
    (SELECT count(*) FROM information_schema.columns
      WHERE table_schema='public' AND table_name='whatsapp_messages'
        AND column_name='message_type')                         AS has_message_type,
    (SELECT count(*) FROM pg_indexes
      WHERE schemaname='public' AND tablename='whatsapp_messages'
        AND indexname='whatsapp_messages_wa_message_id_key')    AS has_unique_index;
