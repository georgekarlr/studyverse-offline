-- 08 | Pin Backblaze objects and recover ambiguous writes
-- Companion guide: ../../08-private-storage.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires foundation 03. No tokens, private object paths or provider identifiers.
SELECT purpose,state,mutation,count(*) AS obligations
FROM studyverse_private.offline_game_provider_operations
GROUP BY purpose,state,mutation ORDER BY 1,2,3;
SELECT reason, count(*) FILTER (WHERE not_before<=now()) AS due,
       count(*) FILTER (WHERE not_before>now()) AS deferred
FROM studyverse_private.offline_game_cleanup GROUP BY reason ORDER BY 1;
-- A due row is not permission to remove an object or release a held guard.
ROLLBACK;
