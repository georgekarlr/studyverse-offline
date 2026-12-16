-- 16 | Resume and cancel without losing receipts
-- Companion guide: ../../16-resumable-transfers.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires 03. Keep acknowledged upload bytes and remote download receipts distinct.
SELECT operation,status,count(*) AS requests,
       count(*) FILTER (WHERE expires_at<=now()) AS past_expiry,
       sum(acknowledged_bytes) AS server_ack_bytes, sum(target_bytes) AS target_bytes
FROM studyverse_private.offline_game_transfers GROUP BY 1,2 ORDER BY 1,2;
SELECT count(*) AS retained_request_fences FROM studyverse_private.offline_game_abandoned_requests;
-- Never advance offsets or drop request fences by hand.
ROLLBACK;
