-- 01 | Confirm scope and shared ownership
-- Companion guide: ../../01-scope-and-ownership.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Identify the connected database and caller without exposing connection details.
SELECT current_database() AS database_name, current_user AS editor_role,
       session_user AS session_role, pg_is_in_recovery() AS replica,
       to_regnamespace('studyverse_private') IS NOT NULL AS has_private_schema,
       to_regclass('public.profiles') IS NOT NULL AS has_profiles;
SELECT n.nspname AS schema_name, c.relname, c.relrowsecurity AS rls_enabled
FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
WHERE n.nspname='studyverse_private' AND c.relkind IN ('r','p')
  AND starts_with(c.relname,'offline_game_') ORDER BY 2;
-- An empty second result is possible before 03. Confirm the project with the database owner.
ROLLBACK;
