-- Only after approved 03 foundation and 04 diagnostics. Read-only owner comparison.
-- Replace the marker locally. Requires the reviewed postgres owner session.
-- Stop on definition drift. No changes to role, settings outside the transaction or grants.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout='15s';
SET LOCAL app.marketplace_review_owner = 'REPLACE_WITH_AUTHORIZED_OWNER_UUID';
SELECT * FROM studyverse_private.offline_game_shared_meter_review(
  current_setting('app.marketplace_review_owner')::uuid
);
ROLLBACK;
