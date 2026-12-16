-- 13 | Complete My Publications in each category
-- Companion guide: ../../13-my-publications.md
-- SUPABASE SQL EDITOR | READ ONLY | Run the whole block on the authorized database.
-- Do not paste the results or sensitive IDs into a public issue or commit.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '15s';
-- Requires 03. A metadata edit advances metadata_generation independently of runtime revision.
SELECT status,visibility,count(*) AS publications,
       count(*) FILTER (WHERE current_revision IS NOT NULL) AS with_runtime_revision,
       count(*) FILTER (WHERE metadata_generation>1) AS later_metadata_generations
FROM studyverse_private.offline_game_publications GROUP BY 1,2 ORDER BY 1,2;
-- Use the authenticated Worker for edits and deletions. No manual pointer changes.
ROLLBACK;
