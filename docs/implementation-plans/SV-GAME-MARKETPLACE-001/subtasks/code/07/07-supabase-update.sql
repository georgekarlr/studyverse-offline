-- 07 | Reconcile object quota and staging
-- Companion guide: ../../07-object-quota.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires foundation 03. Aggregate obligations by state without listing owners or keys.
SELECT operation,status,count(*) AS sessions,
       sum(net_reserved_bytes) AS net_growth_bytes,
       sum(staged_reserved_bytes) AS staged_budget_bytes
FROM studyverse_private.offline_game_transfers
GROUP BY operation,status ORDER BY 1,2;
SELECT reason,count(*) AS obligations,sum(object_bytes) AS bytes_waiting
FROM studyverse_private.offline_game_cleanup GROUP BY reason ORDER BY reason;
-- These are separate inventories. Never sum the two result sets into billed usage.
ROLLBACK;
