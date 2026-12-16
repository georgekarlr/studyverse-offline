-- 11 | Align binary asset policy and runtime limits
-- Companion guide: ../../11-format-parity.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Existing format constraint definitions. The local SQLite migration belongs in Offline.
SELECT c.relname,k.conname,pg_get_constraintdef(k.oid) AS format_constraint
FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='studyverse_private' AND starts_with(c.relname,'offline_game_')
  AND k.contype='c' AND pg_get_constraintdef(k.oid) LIKE '%format%'
ORDER BY 1,2;
ROLLBACK;
