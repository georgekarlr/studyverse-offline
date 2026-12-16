-- 05 | Bound recovery space and account retention
-- Companion guide: ../../05-reserve-retention.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires the reviewed 04 diagnostic functions. Set the owner locally in this script.
-- Replace the marker in your private editor only. Never commit a profile ID.
SET LOCAL app.marketplace_review_owner = 'REPLACE_WITH_AUTHORIZED_OWNER_UUID';
DO $scope$
DECLARE owner_id uuid := current_setting('app.marketplace_review_owner')::uuid;
BEGIN
 IF current_user <> 'postgres' OR NOT EXISTS (SELECT 1 FROM public.profiles WHERE id=owner_id)
 THEN RAISE EXCEPTION 'Expected an authorized existing profile in the owner context'; END IF;
END $scope$;
SELECT * FROM studyverse_private.offline_game_safety_reserve_review(current_setting('app.marketplace_review_owner')::uuid);
SELECT * FROM studyverse_private.offline_game_retention_inventory(current_setting('app.marketplace_review_owner')::uuid);
SELECT * FROM studyverse_private.offline_game_removal_dependency_review(current_setting('app.marketplace_review_owner')::uuid);
-- Do not convert a zero count into removal approval or use review estimates for quota admission.
ROLLBACK;
