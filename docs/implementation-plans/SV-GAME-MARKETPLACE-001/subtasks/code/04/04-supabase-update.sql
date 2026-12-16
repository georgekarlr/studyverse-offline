-- 04 | Integrate shared PostgreSQL usage and enforcement
-- Companion guide: ../../04-shared-meter.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
-- This script is separate from the approval-only DDL candidate.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Capture the shared contract without logging definitions or changing peer pins.
WITH signatures(sig) AS (VALUES
 ('studyverse_private.account_postgres_content_owner(text,jsonb)'),
 ('studyverse_private.account_postgres_content_used(uuid)'),
 ('studyverse_private.account_postgres_content_breakdown(uuid)'),
 ('studyverse_private.enforce_account_postgres_quota()'),
 ('studyverse_private.offline_game_accounting_identity_guard()'))
SELECT s.sig, pg_get_userbyid(p.proowner) AS owner_name, p.prosecdef,
       encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_fingerprint
FROM signatures s LEFT JOIN pg_proc p ON p.oid=to_regprocedure(s.sig)
ORDER BY s.sig;
-- These fingerprints identify changes only. They do not authorize modifying the shared functions.
ROLLBACK;
