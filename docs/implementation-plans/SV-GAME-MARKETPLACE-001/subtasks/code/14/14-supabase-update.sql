-- 14 | Separate Owned Games from installed copies
-- Companion guide: ../../14-owned-games.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires 03. Aggregate availability independently of each account's local installation.
SELECT e.origin,e.status AS entitlement_status,p.status AS publication_status,
       count(*) AS entitlement_rows
FROM studyverse_private.offline_game_entitlements e
JOIN studyverse_private.offline_game_publications p ON p.id=e.publication_id
GROUP BY 1,2,3 ORDER BY 1,2,3;
-- Never insert entitlements in the SQL Editor to populate the Offline list.
ROLLBACK;
