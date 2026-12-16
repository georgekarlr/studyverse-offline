-- Proposed additive migration. Persistent once committed. Execute once only after scope approval.
-- Send this entire file in a single SQL Editor request. Stop on any error.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '20s';
DO $scope$
BEGIN
  IF current_user <> 'postgres' OR pg_is_in_recovery()
     OR to_regclass('studyverse_private.offline_game_publications') IS NULL
     OR to_regclass('studyverse_private.offline_game_transfers') IS NULL
     OR to_regclass('studyverse_private.offline_game_cleanup') IS NULL THEN
    RAISE EXCEPTION 'Expected the approved 03 schema on the selected primary under its owner';
  END IF;
END
$scope$;

-- Candidate only. Do not use an existing privileged account in place of this role.
DO $role$
BEGIN
 IF to_regrole('studyverse_game_maintenance') IS NOT NULL THEN
   RAISE EXCEPTION 'Maintenance role already exists. Review it separately';
 END IF;
 IF current_setting('server_version_num')::int/10000<>17 THEN
   RAISE EXCEPTION 'Role contract requires the reviewed PostgreSQL major version';
 END IF;
END
$role$;
CREATE ROLE studyverse_game_maintenance NOLOGIN NOINHERIT
 NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER ROLE studyverse_game_maintenance SET search_path = pg_catalog;
ALTER ROLE studyverse_game_maintenance SET row_security = on;
ALTER ROLE studyverse_game_maintenance SET default_transaction_isolation = 'read committed';
-- No GRANT, membership, credential, shared profile change or trigger registration here.
COMMIT;
