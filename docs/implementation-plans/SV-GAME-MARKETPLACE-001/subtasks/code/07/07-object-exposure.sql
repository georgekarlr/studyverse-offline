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

-- Internal accounting primitive. An exclusion is valid only for the exact locked transfer.
CREATE FUNCTION studyverse_private.offline_game_object_exposure(
  p_owner uuid, p_exclude_transfer uuid DEFAULT NULL
) RETURNS TABLE(current_bytes numeric, growth_bytes numeric, pending_delete_bytes numeric, total_bytes numeric)
LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $body$
BEGIN
 IF p_owner IS NULL THEN RAISE EXCEPTION 'Missing account' USING ERRCODE='22023'; END IF;
 IF p_exclude_transfer IS NOT NULL AND NOT EXISTS (
  SELECT 1 FROM studyverse_private.offline_game_transfers t
  WHERE t.id=p_exclude_transfer AND t.creator_account_id=p_owner
    AND t.operation IN ('publish','publish_update')
    AND t.status IN ('staging','paused','verifying','committing')
 ) THEN RAISE EXCEPTION 'Invalid current reservation' USING ERRCODE='22023'; END IF;
 RETURN QUERY
 WITH exposure AS (
   SELECT
    (SELECT coalesce(sum(p.current_bytes),0) FROM studyverse_private.offline_game_publications p
     WHERE p.creator_account_id=p_owner) AS runtime,
    (SELECT coalesce(sum(t.net_reserved_bytes),0) FROM studyverse_private.offline_game_transfers t
     WHERE t.creator_account_id=p_owner AND t.id IS DISTINCT FROM p_exclude_transfer
     AND t.operation IN ('publish','publish_update') AND t.net_reserved_bytes>0
     AND t.status IN ('staging','paused','verifying','committing')) AS growth,
    (SELECT coalesce(sum(c.object_bytes),0) FROM studyverse_private.offline_game_cleanup c
     WHERE c.creator_account_id=p_owner AND c.reason='deleted' AND c.object_bytes>0) AS pending
 )
 SELECT runtime,growth,pending,runtime+growth+pending FROM exposure;
END
$body$;
REVOKE ALL ON FUNCTION studyverse_private.offline_game_object_exposure(uuid,uuid)
FROM PUBLIC,anon,authenticated,service_role,authenticator,studyverse_worker,studyverse_runtime,studyverse_catalog_reader;
DO $acl$
BEGIN
 IF EXISTS (
  SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  WHERE p.oid='studyverse_private.offline_game_object_exposure(uuid,uuid)'::regprocedure
    AND a.grantee<>p.proowner AND a.privilege_type='EXECUTE'
 ) THEN RAISE EXCEPTION 'Unexpected object accounting grants'; END IF;
END
$acl$;
COMMIT;
