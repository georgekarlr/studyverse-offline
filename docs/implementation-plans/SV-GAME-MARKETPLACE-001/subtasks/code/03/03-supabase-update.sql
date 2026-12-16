-- 03 | Prepare the private schema and role boundaries
-- Companion guide: ../../03-private-schema.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
-- This script is separate from the approval-only DDL candidate.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Prerequisites for the separate 03 foundation candidate. Do not create missing roles here.
WITH required(name) AS (VALUES ('postgres'),('anon'),('authenticated'),('service_role'),
  ('authenticator'),('studyverse_worker'),('studyverse_runtime'),('studyverse_catalog_reader'))
SELECT name, to_regrole(name) IS NOT NULL AS present FROM required ORDER BY name;
SELECT current_user='postgres' AS owner_context,
       to_regnamespace('studyverse_private') IS NOT NULL AS schema_exists,
       to_regclass('public.profiles') IS NOT NULL AS profiles_present,
       (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='studyverse_private' AND c.relkind IN ('r','p')
        AND starts_with(c.relname,'offline_game_')) AS existing_tables;
-- Existing objects require a delta migration. Do not replay the CREATE TABLE script.
ROLLBACK;
