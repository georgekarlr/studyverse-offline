-- 03 and 09. One transaction, after database owner approval only.
-- The Worker is the trusted identity boundary. The GUC alone cannot authenticate a caller.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='3s';
DO $pre$
DECLARE m oid; r oid;
BEGIN
 SELECT oid INTO STRICT m FROM pg_roles WHERE rolname='studyverse_game_maintenance'
 AND NOT (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls);
 SELECT oid INTO STRICT r FROM pg_roles WHERE rolname='studyverse_runtime' AND NOT (rolsuper OR rolbypassrls);
 IF current_user<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int/10000<>17
 OR EXISTS(SELECT FROM pg_auth_members WHERE roleid=m OR member=m)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.profiles'::regclass AND relowner='postgres'::regrole
   AND relkind='r' AND relrowsecurity AND NOT (relhassubclass OR relispartition OR relhasrules))
 OR has_any_column_privilege(m,'public.profiles','UPDATE,SELECT,INSERT,REFERENCES')
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='public.profiles'::regclass AND (0::oid=ANY(polroles) OR m=ANY(polroles)))
 OR (SELECT count(*) FROM pg_class WHERE relnamespace='studyverse_private'::regnamespace
   AND relname LIKE 'offline_game_%' AND relkind='r' AND relrowsecurity AND relowner='postgres'::regrole
   AND NOT has_any_column_privilege(r,oid,'SELECT,UPDATE,INSERT,REFERENCES')
   AND NOT has_table_privilege(r,oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
   AND NOT EXISTS(SELECT FROM pg_policy p WHERE p.polrelid=pg_class.oid AND
    (0::oid=ANY(p.polroles) OR r=ANY(p.polroles))))<>8
 THEN RAISE EXCEPTION 'Unexpected role, policy or schema. Stop for a revised migration'; END IF;
END
$pre$;

-- A statement guard also rejects zero-row UPDATE. A row policy alone cannot do that.
CREATE FUNCTION studyverse_private.game_deny_profile_write() RETURNS trigger
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
BEGIN
 IF current_user='studyverse_game_maintenance' OR session_user='studyverse_game_maintenance' THEN
   RAISE EXCEPTION 'Maintenance may only lock profiles' USING ERRCODE='42501';
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION studyverse_private.game_deny_profile_write() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER "00_game_deny_profile_write" BEFORE UPDATE ON public.profiles
FOR EACH STATEMENT EXECUTE FUNCTION studyverse_private.game_deny_profile_write();
ALTER TABLE public.profiles ENABLE ALWAYS TRIGGER "00_game_deny_profile_write";
GRANT USAGE ON SCHEMA public TO studyverse_game_maintenance;
GRANT SELECT(id),UPDATE(id) ON public.profiles TO studyverse_game_maintenance;
CREATE POLICY game_profile_read ON public.profiles FOR SELECT TO studyverse_game_maintenance
 USING(true);
CREATE POLICY game_profile_lock ON public.profiles FOR UPDATE TO studyverse_game_maintenance
 USING(true) WITH CHECK(false);

GRANT USAGE ON SCHEMA studyverse_private TO studyverse_runtime;
-- Current Worker projections include all publication and transfer fields.
GRANT SELECT,INSERT(id,creator_account_id,category,framework,supported_types,title,description,tags,
 youtube_video_id,visibility,pricing_kind,price_minor,currency,version_label,release_notes,status),
 UPDATE(supported_types,title,description,tags,youtube_video_id,visibility,pricing_kind,price_minor,currency,
 version_label,release_notes,status,current_revision,current_sha256,current_bytes,current_object_key,
 current_object_version,current_format,metadata_generation,updated_at,deleted_at)
 ON studyverse_private.offline_game_publications TO studyverse_runtime;
GRANT SELECT,INSERT(id,account_id,creator_account_id,publication_id,operation,status,expected_base_revision,
 target_revision,target_sha256,target_bytes,target_format,net_reserved_bytes,staged_reserved_bytes,
 idempotency_key,request_sha256,base_metadata_generation,pending_payload,staging_object_key,expires_at),
 UPDATE(status,net_reserved_bytes,staged_reserved_bytes,updated_at,provider_upload_id,acknowledged_bytes,completed_object_version)
 ON studyverse_private.offline_game_transfers TO studyverse_runtime;
GRANT SELECT(account_id,publication_id,status),UPDATE(status),INSERT(account_id,publication_id,origin,status)
 ON studyverse_private.offline_game_entitlements TO studyverse_runtime;
GRANT INSERT(publication_id,revision,sha256,byte_length,format,version_label,release_notes)
 ON studyverse_private.offline_game_revisions TO studyverse_runtime;
GRANT SELECT,INSERT(transfer_id,part_number,start_byte,byte_length,provider_etag),UPDATE(provider_etag,acknowledged_at)
 ON studyverse_private.offline_game_transfer_parts TO studyverse_runtime;
GRANT SELECT(account_id,idempotency_key),INSERT(account_id,idempotency_key)
 ON studyverse_private.offline_game_abandoned_requests TO studyverse_runtime;
GRANT SELECT(creator_account_id,object_key,object_bytes,reason),INSERT(id,creator_account_id,publication_id,object_key,object_version,multipart_upload_id,
 object_bytes,reason,transfer_id,not_before) ON studyverse_private.offline_game_cleanup TO studyverse_runtime;
GRANT SELECT,INSERT(object_key,creator_account_id,token,purpose,state),UPDATE(state,mutation,updated_at),DELETE
 ON studyverse_private.offline_game_provider_operations TO studyverse_runtime;

CREATE POLICY game_ent_read ON studyverse_private.offline_game_entitlements FOR SELECT TO studyverse_runtime
 USING(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid);
CREATE POLICY game_ent_lock ON studyverse_private.offline_game_entitlements FOR UPDATE TO studyverse_runtime
 USING(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid) WITH CHECK(false);
CREATE POLICY game_pub_read ON studyverse_private.offline_game_publications FOR SELECT TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid OR (status<>'draft' AND EXISTS(
 SELECT FROM studyverse_private.offline_game_entitlements e WHERE e.publication_id=offline_game_publications.id
 AND e.account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid)));
CREATE POLICY game_pub_create ON studyverse_private.offline_game_publications FOR INSERT TO studyverse_runtime
 WITH CHECK(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND status='draft');
-- FOR SHARE checks UPDATE visibility too. Ownership cannot change (column grant and identity guard).
CREATE POLICY game_pub_lock ON studyverse_private.offline_game_publications FOR UPDATE TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid OR EXISTS(
 SELECT FROM studyverse_private.offline_game_entitlements e WHERE e.publication_id=offline_game_publications.id
 AND e.account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND e.status='active'))
 WITH CHECK(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid);
CREATE POLICY game_creator_ent ON studyverse_private.offline_game_entitlements FOR INSERT TO studyverse_runtime
 WITH CHECK(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND origin='creator' AND status='active' AND EXISTS(
 SELECT FROM studyverse_private.offline_game_publications p WHERE p.id=publication_id AND p.creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid));
CREATE POLICY game_revision ON studyverse_private.offline_game_revisions FOR INSERT TO studyverse_runtime
 WITH CHECK(EXISTS(SELECT FROM studyverse_private.offline_game_publications p
 WHERE p.id=publication_id AND p.creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid));
CREATE POLICY game_transfer ON studyverse_private.offline_game_transfers TO studyverse_runtime
 USING(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid)
 WITH CHECK(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND
 ((operation IN ('publish','publish_update') AND creator_account_id=account_id)
 OR operation IN ('install','update')));
CREATE POLICY game_part ON studyverse_private.offline_game_transfer_parts TO studyverse_runtime
 USING(EXISTS(SELECT FROM studyverse_private.offline_game_transfers t
 WHERE t.id=transfer_id AND t.account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND t.operation IN ('publish','publish_update')));
CREATE POLICY game_replay ON studyverse_private.offline_game_abandoned_requests TO studyverse_runtime
 USING(account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid);
CREATE POLICY game_cleanup ON studyverse_private.offline_game_cleanup TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid)
 WITH CHECK(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND reason IN ('canceled','deleted','replaced'));
CREATE POLICY game_guard_read ON studyverse_private.offline_game_provider_operations FOR SELECT TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid);
CREATE POLICY game_guard_insert ON studyverse_private.offline_game_provider_operations FOR INSERT TO studyverse_runtime
 WITH CHECK(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND purpose IN ('upload_part','complete_upload') AND state='held');
CREATE POLICY game_guard_update ON studyverse_private.offline_game_provider_operations FOR UPDATE TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND purpose IN ('upload_part','complete_upload') AND state<>'uncertain')
 WITH CHECK(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND purpose IN ('upload_part','complete_upload'));
CREATE POLICY game_guard_delete ON studyverse_private.offline_game_provider_operations FOR DELETE TO studyverse_runtime
 USING(creator_account_id=nullif(current_setting('studyverse.game_owner',true),'')::uuid AND purpose IN ('upload_part','complete_upload') AND state='held' AND mutation IS NULL);
COMMIT;
