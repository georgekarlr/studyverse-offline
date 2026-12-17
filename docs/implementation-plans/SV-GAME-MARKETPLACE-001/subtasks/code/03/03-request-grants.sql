-- Step 03B. Only after confirming exclusive backend custody of the request login.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='3s';
DO $access$
DECLARE r oid;
BEGIN
 SELECT oid INTO STRICT r FROM pg_roles WHERE rolname='studyverse_runtime'
   AND rolcanlogin AND NOT (rolsuper OR rolbypassrls OR rolcreaterole);
 IF current_user<>'postgres' OR pg_is_in_recovery() OR current_setting('server_version_num')::int/10000<>17
 OR EXISTS(SELECT FROM pg_auth_members a WHERE a.roleid=r AND NOT (
   a.member='postgres'::regrole AND a.grantor=10 AND a.admin_option
   AND NOT a.inherit_option AND NOT a.set_option))
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.profiles'::regclass
   AND tgname='00_game_deny_profile_write' AND tgenabled='A'
   AND tgfoid='studyverse_private.game_deny_profile_write()'::regprocedure)
 OR (SELECT count(*) FROM pg_class c WHERE c.relnamespace='studyverse_private'::regnamespace
   AND starts_with(c.relname,'offline_game_') AND c.relkind='r' AND c.relrowsecurity
   AND c.relowner='postgres'::regrole
   AND NOT has_any_column_privilege(r,c.oid,'SELECT,INSERT,UPDATE,REFERENCES')
   AND NOT has_table_privilege(r,c.oid,'DELETE,TRUNCATE,TRIGGER,MAINTAIN'))<>8
 OR (SELECT encode(sha256(convert_to(string_agg(jsonb_build_array(c.relname,p.polname,p.polcmd,
    p.polpermissive,p.polroles=ARRAY[r],pg_get_expr(p.polqual,p.polrelid),
    pg_get_expr(p.polwithcheck,p.polrelid))::text,chr(10) ORDER BY c.relname,p.polname),'UTF8')),'hex')
   FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
   WHERE c.relnamespace='studyverse_private'::regnamespace AND starts_with(c.relname,'offline_game_')
    AND EXISTS(SELECT FROM unnest(p.polroles) AS a(role_id)
      WHERE CASE WHEN a.role_id=0 THEN true ELSE pg_has_role(r,a.role_id,'USAGE') END))
    IS DISTINCT FROM 'ae2854a5fb791ca56e3e60daad3c238fed278a0b05bd5c51c7692bee5267814e'
 THEN RAISE EXCEPTION 'Unexpected role, grants or policies. Review the production change record'; END IF;
END
$access$;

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

COMMIT;
