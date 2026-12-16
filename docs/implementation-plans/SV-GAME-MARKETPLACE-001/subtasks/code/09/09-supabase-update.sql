-- 09 | Register isolated Cloudflare maintenance
-- Companion guide: ../../09-maintenance.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- The maintenance account is a proposed role. Absence means provisioning is pending.
SELECT rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,
       rolreplication,rolinherit,
       EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member=r.oid) AS inherits_membership
FROM pg_roles r WHERE rolname='studyverse_game_maintenance';
SELECT table_schema,table_name,privilege_type,array_agg(column_name ORDER BY column_name) AS columns
FROM information_schema.column_privileges
WHERE grantee='studyverse_game_maintenance'
  AND ((table_schema='studyverse_private' AND starts_with(table_name,'offline_game_'))
       OR (table_schema='public' AND table_name='profiles'))
GROUP BY 1,2,3 ORDER BY 1,2,3;
-- This inventory cannot establish effective access through inherited rights or policies.
-- Do not grant credentials or disable row security here.
ROLLBACK;
