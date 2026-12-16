-- 23 | Sequence database, Worker and client activation
-- Companion guide: ../../23-release-order.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Inventory installed objects for the release record. Missing dependencies block exposure.
WITH expected(suffix) AS (VALUES ('publications'),('revisions'),('entitlements'),('transfers'),
 ('transfer_parts'),('cleanup'),('abandoned_requests'),('provider_operations'))
SELECT e.suffix,c.oid IS NOT NULL AS installed,c.relrowsecurity AS rls,
       (SELECT count(*) FROM pg_trigger t WHERE t.tgrelid=c.oid AND NOT t.tgisinternal
        AND t.tgenabled<>'D') AS enabled_user_triggers
FROM expected e LEFT JOIN pg_class c
 ON c.oid=to_regclass('studyverse_private.offline_game_'||e.suffix)
ORDER BY e.suffix;
-- This does not establish grant safety, shared-meter integration or permission to activate.
ROLLBACK;
