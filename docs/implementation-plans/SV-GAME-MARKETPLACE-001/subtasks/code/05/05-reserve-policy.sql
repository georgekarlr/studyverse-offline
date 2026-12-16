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

-- The SQL counterpart of the Worker arithmetic. No runtime grants or policy overrides.
CREATE FUNCTION studyverse_private.offline_game_assert_exposure(
  old_actual bigint, old_reserve bigint, new_actual bigint, new_reserve bigint,
  capacity bigint, reserve_ceiling bigint, operation_kind text
) RETURNS void
LANGUAGE plpgsql IMMUTABLE SECURITY INVOKER
SET search_path = pg_catalog
AS $body$
DECLARE
  prior numeric := old_actual::numeric + old_reserve;
  proposed numeric := new_actual::numeric + new_reserve;
BEGIN
  IF num_nulls(old_actual,old_reserve,new_actual,new_reserve,capacity,reserve_ceiling,operation_kind)>0
     OR least(old_actual,old_reserve,new_actual,new_reserve,capacity,reserve_ceiling)<0
     OR operation_kind NOT IN ('ordinary','existing_safety_obligation') THEN
    RAISE EXCEPTION 'Missing or invalid game quota inputs' USING ERRCODE='22023';
  END IF;
  IF operation_kind='existing_safety_obligation' THEN
    IF proposed>prior THEN
      RAISE EXCEPTION 'Recovery would exceed admitted exposure' USING ERRCODE='23514';
    END IF;
  ELSIF proposed>greatest(prior,capacity::numeric)
     OR new_reserve>greatest(old_reserve,reserve_ceiling)
     OR (prior>capacity AND new_actual>old_actual) THEN
    RAISE EXCEPTION 'Account database storage limit exceeded' USING ERRCODE='23514';
  END IF;
END
$body$;
REVOKE ALL ON FUNCTION studyverse_private.offline_game_assert_exposure(bigint,bigint,bigint,bigint,bigint,bigint,text)
FROM PUBLIC,anon,authenticated,service_role,authenticator,studyverse_worker,studyverse_runtime,studyverse_catalog_reader;
DO $acl$
BEGIN
 IF EXISTS (
  SELECT 1 FROM pg_proc p, LATERAL aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
  WHERE p.oid='studyverse_private.offline_game_assert_exposure(bigint,bigint,bigint,bigint,bigint,bigint,text)'::regprocedure
    AND a.grantee<>p.proowner AND a.privilege_type='EXECUTE'
 ) THEN RAISE EXCEPTION 'Unexpected quota function grants'; END IF;
END
$acl$;
COMMIT;
