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

-- Separate, one-time installation of the app-specific maintenance permissions.
-- The principal must remain isolated, NOLOGIN, and inaccessible to other roles.
-- This deliberately leaves public.profiles and shared policy objects untouched.
DO $pre$
DECLARE r oid;
BEGIN
 SELECT oid INTO r FROM pg_roles WHERE rolname='studyverse_game_maintenance'
  AND NOT (rolcanlogin OR rolsuper OR rolinherit OR rolcreaterole OR rolcreatedb OR rolreplication OR rolbypassrls);
 IF r IS NULL OR EXISTS (SELECT 1 FROM pg_auth_members WHERE member=r OR roleid=r)
 THEN RAISE EXCEPTION 'Isolated, disabled role required'; END IF;
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
     WHERE n.nspname='studyverse_private' AND c.relname IN
     ('offline_game_publications','offline_game_transfers','offline_game_cleanup','offline_game_provider_operations')
     AND c.relrowsecurity AND c.relkind='r' AND c.relowner='postgres'::regrole
     AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid
       AND t.tgname='offline_game_maintenance_transition' AND t.tgenabled IN ('O','A'))
     AND EXISTS (SELECT 1 FROM pg_trigger t WHERE t.tgrelid=c.oid
       AND t.tgname='offline_game_accounting_identity' AND t.tgenabled='A')) <> 4
 THEN RAISE EXCEPTION 'Expected enabled maintenance and identity guards on all four relations'; END IF;
END
$pre$;

GRANT USAGE ON SCHEMA studyverse_private TO studyverse_game_maintenance;
GRANT SELECT(id,creator_account_id,status,current_object_key),
      UPDATE(status,deleted_at,updated_at)
 ON studyverse_private.offline_game_publications TO studyverse_game_maintenance;
GRANT SELECT(id,account_id,creator_account_id,publication_id,operation,status,expires_at,
             staging_object_key,completed_object_version,provider_upload_id,target_bytes,
             net_reserved_bytes,staged_reserved_bytes,object_cleanup_confirmed_at,
             metadata_compacted_at,expiry_retry_not_before),
      UPDATE(status,net_reserved_bytes,staged_reserved_bytes,updated_at,
             object_cleanup_confirmed_at,expiry_retry_not_before)
 ON studyverse_private.offline_game_transfers TO studyverse_game_maintenance;
GRANT SELECT(id,creator_account_id,publication_id,object_key,object_bytes,transfer_id,not_before),
      INSERT(id,creator_account_id,publication_id,object_key,object_version,
             multipart_upload_id,object_bytes,reason,transfer_id,not_before),
      UPDATE(not_before),DELETE
 ON studyverse_private.offline_game_cleanup TO studyverse_game_maintenance;
GRANT SELECT(object_key,token,purpose,state,mutation),
      INSERT(object_key,creator_account_id,token,purpose,state),
      UPDATE(state,mutation,updated_at),DELETE
 ON studyverse_private.offline_game_provider_operations TO studyverse_game_maintenance;

DO $policies$
DECLARE tab text;
BEGIN
 FOREACH tab IN ARRAY ARRAY['offline_game_publications','offline_game_transfers',
                            'offline_game_cleanup','offline_game_provider_operations'] LOOP
   EXECUTE format('CREATE POLICY game_maintenance_read ON studyverse_private.%I FOR SELECT TO studyverse_game_maintenance USING (true)', tab);
   IF tab <> 'offline_game_provider_operations' THEN
     EXECUTE format('CREATE POLICY game_maintenance_update ON studyverse_private.%I FOR UPDATE TO studyverse_game_maintenance USING (true) WITH CHECK (true)', tab);
   END IF;
 END LOOP;
END
$policies$;

CREATE POLICY game_maintenance_expire ON studyverse_private.offline_game_cleanup
 FOR INSERT TO studyverse_game_maintenance WITH CHECK (reason='expired');
CREATE POLICY game_maintenance_finish ON studyverse_private.offline_game_cleanup
 FOR DELETE TO studyverse_game_maintenance USING (true);
CREATE POLICY game_maintenance_begin ON studyverse_private.offline_game_provider_operations
 FOR INSERT TO studyverse_game_maintenance WITH CHECK (purpose='cleanup');
CREATE POLICY game_maintenance_advance ON studyverse_private.offline_game_provider_operations
 FOR UPDATE TO studyverse_game_maintenance USING (purpose='cleanup') WITH CHECK (purpose='cleanup');
CREATE POLICY game_maintenance_end ON studyverse_private.offline_game_provider_operations
 FOR DELETE TO studyverse_game_maintenance USING (purpose='cleanup');
-- No login or profile rights. Activation needs the separate shared profile decision,
-- effective privilege isolation, dependency review and approved connection.
COMMIT;
