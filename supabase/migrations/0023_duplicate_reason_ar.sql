-- =====================================================================
-- 0023: the AI's opinion on a possible duplicate, in Arabic too.
--
-- The dashboard shows the AI's sentence in the language chosen there:
-- ai_reason stays in English, ai_reason_ar holds the same sentence in Arabic.
-- Pairs found before this have no Arabic sentence: the English one is shown.
--
-- Run once in Supabase -> SQL Editor. Safe to run again.
-- =====================================================================

alter table public.duplicate_candidates add column if not exists ai_reason_ar text;
