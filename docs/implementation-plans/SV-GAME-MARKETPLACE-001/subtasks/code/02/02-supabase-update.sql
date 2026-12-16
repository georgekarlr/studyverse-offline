-- 02 | Align client and Worker contracts
-- Companion guide: ../../02-contracts.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Inventory persisted contract columns. Before 03 an empty result is expected.
SELECT table_name,column_name,data_type,is_nullable
FROM information_schema.columns
WHERE table_schema='studyverse_private' AND starts_with(table_name,'offline_game_')
  AND column_name IN ('id','publication_id','account_id','creator_account_id',
    'metadata_generation','base_metadata_generation','current_revision','current_format',
    'current_bytes','current_sha256','expected_base_revision','target_revision',
    'target_format','target_bytes','target_sha256','idempotency_key','acknowledged_bytes')
ORDER BY table_name,ordinal_position;
ROLLBACK;
