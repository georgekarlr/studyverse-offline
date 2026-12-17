-- 04/05. Owner-only coordinated change. Keep the rollout switches closed.
-- Replace the NULL and false below only after the policy owner accepts the
-- bounds for this provider and the shared owners approve the new definitions.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='3s';
CREATE TABLE studyverse_private.game_limits (
 singleton boolean PRIMARY KEY CHECK(singleton),
 reserve_ceiling bigint NOT NULL CHECK(reserve_ceiling>0),
 approved_bounds boolean NOT NULL CHECK(approved_bounds)
);
ALTER TABLE studyverse_private.game_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON studyverse_private.game_limits FROM PUBLIC,anon,authenticated,studyverse_runtime,studyverse_game_maintenance;
INSERT INTO studyverse_private.game_limits VALUES(true,NULL,false);

DO $pins$
DECLARE old_def text; new_def text;
BEGIN
 IF current_user<>'postgres' OR pg_is_in_recovery()
 OR md5(pg_get_functiondef('studyverse_private.account_postgres_content_used(uuid)'::regprocedure))<>'72327d0956048eeafe743fce15a4f8bd'
 OR md5(pg_get_functiondef('studyverse_private.enforce_account_postgres_quota()'::regprocedure))<>'04acac67b21ace268dbacd9e620f454f'
 OR md5(pg_get_functiondef('studyverse_private.offline_game_safety_reserve_review(uuid)'::regprocedure))<>'46682350b584da810dea8910a9773d0f'
 OR md5(pg_get_functiondef('studyverse_private.offline_game_journal_envelope(uuid)'::regprocedure))<>'1a58ba90b4ec4a63cf8bc39a0873fac7'
 THEN RAISE EXCEPTION 'Quota predecessor changed'; END IF;
 old_def:=pg_get_functiondef('studyverse_private.account_postgres_content_breakdown(uuid)'::regprocedure);
 IF md5(old_def)<>'413b5057535868cd4de818c4cb4aa373' THEN RAISE EXCEPTION 'Shared breakdown changed'; END IF;
 -- Preserve the integrity check, empty owner case and existing games category.
 new_def:=replace(old_def,'), totals AS (','), base_totals AS (');
 new_def:=replace(new_def,')'||chr(10)||'-- Preserve a validation row', $merge$), totals AS (
 SELECT u.category,sum(u.used_bytes)::bigint AS used_bytes,sum(u.record_count)::bigint AS record_count
 FROM (
   SELECT b.category,b.used_bytes,b.record_count FROM base_totals b
   UNION ALL
   SELECT g.category,g.used_bytes,g.record_count
   FROM studyverse_private.offline_game_postgres_breakdown($1) g WHERE g.record_count>0
 ) u GROUP BY u.category
)
-- Preserve a validation row$merge$);
 IF position('FROM base_totals b' IN new_def)=0 OR position('), base_totals AS (' IN new_def)=0
 THEN RAISE EXCEPTION 'Missing merge point'; END IF;
 EXECUTE new_def;
END
$pins$;

-- Promote the reviewed envelope only after the approval above. Reject anomalies.
CREATE FUNCTION studyverse_private.game_reserve(owner_id uuid) RETURNS bigint
LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $$
DECLARE x record;
BEGIN
 SELECT * INTO STRICT x FROM studyverse_private.offline_game_safety_reserve_review(owner_id);
 IF x.utf8_encoding IS NOT TRUE OR x.rows_over_envelope IS DISTINCT FROM 0
 OR x.unconfirmed_unlinked_origins IS DISTINCT FROM 0 OR x.inconsistent_confirmed_references IS DISTINCT FROM 0
 OR x.modeled_safety_growth_bytes IS NULL OR x.modeled_safety_growth_bytes<0
 THEN RAISE EXCEPTION 'Unresolved game obligation'; END IF;
 RETURN ceil(x.modeled_safety_growth_bytes)::bigint;
END $$;
REVOKE ALL ON FUNCTION studyverse_private.game_reserve(uuid) FROM PUBLIC,anon,authenticated,studyverse_runtime,studyverse_game_maintenance;

-- Shared writes must also leave room for admitted recovery. Preserve the public trigger scope.
DO $shared$
DECLARE d text; next_def text;
BEGIN
 d:=pg_get_functiondef('studyverse_private.enforce_account_postgres_quota()'::regprocedure);
 next_def:=replace(d,'IF used_bytes>allowed_bytes AND new_size>old_size THEN',
 'IF (CASE WHEN new_size>old_size THEN used_bytes::numeric+studyverse_private.game_reserve(owner_id)>allowed_bytes ELSE false END) THEN');
 IF d=next_def THEN RAISE EXCEPTION 'Missing shared growth check'; END IF;
 EXECUTE next_def;
END
$shared$;

-- Null argument locks the policy only. Owner samples run after the profile lock.
CREATE FUNCTION studyverse_private.game_locked_meter(owner_id uuid)
RETURNS TABLE(actual bigint,reserved bigint,capacity bigint,ceiling_bytes bigint)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE at_time timestamptz; enabled boolean;
BEGIN
 SELECT enforce_enabled INTO STRICT enabled FROM public.account_database_storage_policy
 WHERE plan_code='postgres_account_25mb' FOR SHARE NOWAIT;
 IF enabled IS NOT TRUE THEN RAISE EXCEPTION 'Quota policy unavailable'; END IF;
 IF owner_id IS NULL THEN RETURN; END IF;
 IF owner_id IS DISTINCT FROM nullif(current_setting('studyverse.game_owner',true),'')::uuid
 THEN RAISE EXCEPTION 'Missing transaction owner'; END IF;
 SELECT l.reserve_ceiling INTO STRICT ceiling_bytes FROM studyverse_private.game_limits l
 WHERE l.singleton AND l.approved_bounds FOR SHARE NOWAIT;
 actual:=studyverse_private.account_postgres_content_used(owner_id);
 reserved:=studyverse_private.game_reserve(owner_id);
 at_time:=clock_timestamp();
 SELECT 50000000::bigint+coalesce(sum(p.bytes_granted),0)::bigint INTO capacity FROM (
  SELECT g.id,g.bytes_granted FROM public.account_database_storage_grants g
  WHERE g.user_id=owner_id AND g.status='active' AND g.starts_at<=at_time AND g.ends_at>at_time
  UNION
  SELECT g.id,g.bytes_granted FROM public.account_database_storage_renewals r
  JOIN public.account_database_storage_grants g ON g.id=r.grant_id AND g.user_id=r.user_id
  WHERE r.user_id=owner_id AND r.status='active' AND r.starts_at<=at_time AND r.ends_at>at_time
 ) p;
 IF num_nulls(actual,reserved,capacity,ceiling_bytes)>0 THEN RAISE EXCEPTION 'Incomplete meter'; END IF;
 RETURN NEXT;
END $$;
REVOKE ALL ON FUNCTION studyverse_private.game_locked_meter(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION studyverse_private.game_locked_meter(uuid) TO studyverse_runtime,studyverse_game_maintenance;

-- Conservative retention until a separate purge policy exists. Never erase cross-account history.
CREATE FUNCTION studyverse_private.game_defer_removal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 IF EXISTS(SELECT FROM studyverse_private.offline_game_removal_dependency_review(OLD.id) d WHERE d.record_count>0)
 THEN RAISE EXCEPTION 'Game obligations prevent account removal' USING ERRCODE='23503'; END IF;
 RETURN OLD;
END $$;
REVOKE ALL ON FUNCTION studyverse_private.game_defer_removal() FROM PUBLIC,anon,authenticated,studyverse_runtime,studyverse_game_maintenance;
CREATE TRIGGER game_defer_removal BEFORE DELETE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION studyverse_private.game_defer_removal();

-- Trusted account-storage paths can run outside a game transaction.
-- Give them the projection only. Never expose provider references or transfer payloads.
CREATE FUNCTION studyverse_private.game_inventory(owner_id uuid,omit_upload uuid)
RETURNS TABLE(category text,object_id text,mime_type text,size_bytes bigint,state text,created_at timestamptz,
 material_usage_id text,location_kind text,location_id text,location_title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $inventory$
 SELECT 'game'::text,p.id::text,'application/octet-stream'::text,p.current_bytes::bigint,
  'stored'::text,p.updated_at,NULL::text,'game'::text,p.id::text,p.title::text
 FROM studyverse_private.offline_game_publications p
 WHERE p.creator_account_id=owner_id AND p.current_bytes IS NOT NULL
 UNION ALL
 SELECT 'game',s.id::text,'application/octet-stream',s.net_reserved_bytes::bigint,
  'reserved',s.created_at,NULL,'game',p.id::text,p.title::text
 FROM studyverse_private.offline_game_transfers s JOIN studyverse_private.offline_game_publications p
 ON p.id=s.publication_id AND p.creator_account_id=s.creator_account_id
 WHERE s.creator_account_id=owner_id AND s.operation IN ('publish','publish_update')
 AND s.status IN ('staging','paused','verifying','committing') AND s.net_reserved_bytes>0
 AND s.id IS DISTINCT FROM omit_upload
 UNION ALL
 SELECT 'game',c.id::text,'application/octet-stream',c.object_bytes::bigint,
  'stored',c.created_at,NULL,'game',p.id::text,p.title::text
 FROM studyverse_private.offline_game_cleanup c JOIN studyverse_private.offline_game_publications p
 ON p.id=c.publication_id AND p.creator_account_id=c.creator_account_id
 WHERE c.creator_account_id=owner_id AND c.reason='deleted' AND c.object_bytes>0
$inventory$;
REVOKE ALL ON FUNCTION studyverse_private.game_inventory(uuid,uuid) FROM PUBLIC,anon,authenticated,studyverse_game_maintenance;
GRANT EXECUTE ON FUNCTION studyverse_private.game_inventory(uuid,uuid) TO studyverse_runtime;

-- Capture these outputs privately for the paired source change. Return no owner data.
SELECT p.proname,encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') AS definition_sha256
FROM pg_proc p WHERE p.oid IN ('studyverse_private.game_locked_meter(uuid)'::regprocedure,
 'studyverse_private.account_postgres_content_breakdown(uuid)'::regprocedure,
 'studyverse_private.enforce_account_postgres_quota()'::regprocedure);
COMMIT;
