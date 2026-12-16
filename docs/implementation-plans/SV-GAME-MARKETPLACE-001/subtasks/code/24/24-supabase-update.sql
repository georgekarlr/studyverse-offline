-- 24 | Record the actual production outcome
-- Companion guide: ../../24-release-record.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Record only the aggregate schema inventory, alongside the actual migration receipts.
SELECT transaction_timestamp() AS observed_at,count(*) AS marketplace_tables,
       count(*) FILTER (WHERE c.relrowsecurity) AS tables_with_rls
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='studyverse_private' AND c.relkind='r' AND starts_with(c.relname,'offline_game_');
-- Source commits and inventory counts alone cannot establish deployment success.
ROLLBACK;
