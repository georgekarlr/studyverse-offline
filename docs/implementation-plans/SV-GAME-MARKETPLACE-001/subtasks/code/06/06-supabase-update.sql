-- 06 | Connect publication and ownership routes
-- Companion guide: ../../06-authenticated-api.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Inspect the effective policy surface of the request route, without creating grants.
SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity,
       p.policyname, p.cmd, p.roles
FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
LEFT JOIN pg_policies p ON p.schemaname=n.nspname AND p.tablename=c.relname
WHERE n.nspname='studyverse_private' AND starts_with(c.relname,'offline_game_')
  AND c.relkind='r' ORDER BY 1,4;
-- Deny-only tables can have no policies. Keep routes closed pending the reviewed role model.
ROLLBACK;
