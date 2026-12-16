-- APPROVAL REQUIRED | PERSISTENT DDL | DO NOT RUN AS AN INVENTORY QUERY.
-- Source: https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/sql/review/offline_game_marketplace_accounting_candidate.sql
-- Requires the approved 03 foundation with matching definitions. This creates diagnostic functions only.
-- The original transaction below ends in COMMIT. Do not rerun it on existing objects.

-- REVIEW CANDIDATE ONLY. Not an activation migration.
-- Requires separately reviewed live catalog and shared-meter integration.
-- No role creation, runtime grants, shared quota changes or account deletion.
BEGIN;
SET LOCAL search_path=pg_catalog;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='15s';

DO $check$
DECLARE name text; target oid; identity_guard oid;
BEGIN
 IF current_user<>'postgres' OR session_user<>current_user OR pg_is_in_recovery()
   OR NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolbypassrls)
 THEN RAISE EXCEPTION 'Unexpected marketplace accounting review context'; END IF;
 identity_guard:=to_regprocedure('studyverse_private.offline_game_accounting_identity_guard()');
 IF identity_guard IS NULL OR NOT EXISTS(
  SELECT 1 FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang
  WHERE p.oid=identity_guard AND p.proowner='postgres'::regrole AND NOT p.prosecdef
   AND p.provolatile='v' AND p.prokind='f' AND p.pronargs=0 AND p.prorettype='trigger'::regtype
   AND l.lanname='plpgsql' AND p.proconfig=ARRAY['search_path=pg_catalog']
   AND encode(sha256(convert_to(p.prosrc,'UTF8')),'hex')='8fed932bf3e39f0ed9fc2e5da3880851149b0100a040013fd7aca44787ac88e7'
   AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE a.grantee<>p.proowner))
 THEN RAISE EXCEPTION 'Marketplace accounting identity guard unavailable or changed'; END IF;
 FOREACH name IN ARRAY ARRAY[
   'offline_game_publications','offline_game_revisions','offline_game_entitlements',
   'offline_game_transfers','offline_game_transfer_parts','offline_game_cleanup',
   'offline_game_abandoned_requests','offline_game_provider_operations'
 ] LOOP
  target:=to_regclass('studyverse_private.'||name);
  IF target IS NULL OR NOT EXISTS(SELECT 1 FROM pg_class c WHERE c.oid=target
    AND c.relkind='r' AND c.relowner='postgres'::regrole AND c.relrowsecurity
    AND NOT (c.relhassubclass OR c.relhasrules OR c.relispartition))
   OR EXISTS(SELECT 1 FROM pg_class c CROSS JOIN LATERAL
      aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a
      WHERE c.oid=target AND a.grantee<>c.relowner)
   OR EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=target AND a.attacl IS NOT NULL)
   OR EXISTS(SELECT 1 FROM pg_policy p WHERE p.polrelid=target)
   OR NOT EXISTS(SELECT 1 FROM pg_trigger t WHERE t.tgrelid=target AND NOT t.tgisinternal
     AND t.tgname='offline_game_accounting_identity' AND t.tgfoid=identity_guard
     AND t.tgenabled='A' AND t.tgtype=31 AND t.tgnargs=0
     AND t.tgattr::text='' AND t.tgconstraint=0 AND t.tgqual IS NULL)
  THEN RAISE EXCEPTION 'Marketplace foundation changed: %',name; END IF;
 END LOOP;
END $check$;

-- Logical PostgreSQL record bytes, NOT object-store runtime bytes.
-- One charge per row, including terminal metadata until a reviewed retention
-- policy removes it. Publications/revisions/cleanup/guards belong to creator;
-- entitlements/requests/transfers and their parts belong to requesting account.
-- These functions intentionally remain invoker/owner-only. Do not grant the
-- application arbitrary owner-ID lookup through this interface.
-- Owner-only table attribution, including zero-valued buckets.
CREATE FUNCTION studyverse_private.offline_game_postgres_table_breakdown(p_owner uuid)
RETURNS TABLE(relation_name text,used_bytes bigint,record_count bigint)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH metered(relation_name,bytes_used) AS (
  SELECT 'offline_game_publications'::text,octet_length(to_jsonb(t)::text)::bigint AS bytes_used
    FROM studyverse_private.offline_game_publications t WHERE t.creator_account_id=p_owner
  UNION ALL SELECT 'offline_game_revisions'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_revisions t
    JOIN studyverse_private.offline_game_publications p ON p.id=t.publication_id
    WHERE p.creator_account_id=p_owner
  UNION ALL SELECT 'offline_game_entitlements'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_entitlements t WHERE t.account_id=p_owner
  UNION ALL SELECT 'offline_game_transfers'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_transfers t WHERE t.account_id=p_owner
  UNION ALL SELECT 'offline_game_transfer_parts'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_transfer_parts t
    JOIN studyverse_private.offline_game_transfers s ON s.id=t.transfer_id
    WHERE s.account_id=p_owner
  UNION ALL SELECT 'offline_game_cleanup'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_cleanup t WHERE t.creator_account_id=p_owner
  UNION ALL SELECT 'offline_game_abandoned_requests'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_abandoned_requests t WHERE t.account_id=p_owner
  UNION ALL SELECT 'offline_game_provider_operations'::text,octet_length(to_jsonb(t)::text)::bigint
    FROM studyverse_private.offline_game_provider_operations t WHERE t.creator_account_id=p_owner
 ), buckets(name) AS (VALUES
  ('offline_game_publications'::text),
  ('offline_game_revisions'::text),
  ('offline_game_entitlements'::text),
  ('offline_game_transfers'::text),
  ('offline_game_transfer_parts'::text),
  ('offline_game_cleanup'::text),
  ('offline_game_abandoned_requests'::text),
  ('offline_game_provider_operations'::text)
 )
 SELECT b.name,coalesce(sum(m.bytes_used),0)::bigint,count(m.bytes_used)::bigint
 FROM buckets b LEFT JOIN metered m ON m.relation_name=b.name
 GROUP BY b.name ORDER BY b.name;
$body$;

-- One attribution definition for diagnostics and eventual shared usage.
CREATE FUNCTION studyverse_private.offline_game_postgres_breakdown(p_owner uuid)
RETURNS TABLE(category text,used_bytes bigint,record_count bigint)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 SELECT 'games'::text,coalesce(sum(t.used_bytes),0)::bigint,
        coalesce(sum(t.record_count),0)::bigint
 FROM studyverse_private.offline_game_postgres_table_breakdown(p_owner) t;
$body$;

-- Safety-write sizing inputs only. Count distinct immutable keys rather
-- than double-reserving a key already represented by a cleanup journal/guard.
-- Terminal upload history is not proof that an object still exists.
-- A guard without a current/staging/cleanup reference is separately visible.
-- No provider IO, capacity decision, retention action or reservation mutation.
CREATE FUNCTION studyverse_private.offline_game_safety_obligations(p_owner uuid)
RETURNS TABLE(current_objects bigint,active_uploads bigint,cleanup_entries bigint,
 provider_guards bigint,uncertain_guards bigint,unlinked_guards bigint,
 distinct_obligation_keys bigint,keys_without_cleanup bigint,
 keys_without_guard bigint,remaining_upload_parts bigint,
 abandoned_request_fences bigint,terminal_transfer_records bigint)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH current_keys AS (
  SELECT current_object_key AS object_key FROM studyverse_private.offline_game_publications
   WHERE creator_account_id=p_owner AND current_object_key IS NOT NULL
 ), uploads AS (
  SELECT s.id,s.staging_object_key AS object_key,s.target_bytes
   FROM studyverse_private.offline_game_transfers s
   WHERE s.creator_account_id=p_owner AND s.operation IN ('publish','publish_update')
    AND s.status IN ('staging','paused','verifying','committing')
 ), cleanup AS (
  SELECT c.object_key FROM studyverse_private.offline_game_cleanup c WHERE c.creator_account_id=p_owner
 ), guards AS (
  SELECT g.object_key,g.state FROM studyverse_private.offline_game_provider_operations g WHERE g.creator_account_id=p_owner
 ), obligations AS (
  SELECT object_key FROM current_keys UNION SELECT object_key FROM uploads
  UNION SELECT object_key FROM cleanup
 ), all_keys AS (
  SELECT object_key FROM obligations UNION SELECT object_key FROM guards
 )
 SELECT
  (SELECT count(*) FROM current_keys),
  (SELECT count(*) FROM uploads),
  (SELECT count(*) FROM cleanup),
  (SELECT count(*) FROM guards),
  (SELECT count(*) FROM guards WHERE state IN ('mutating','uncertain')),
  (SELECT count(*) FROM guards g WHERE NOT EXISTS(SELECT 1 FROM obligations o WHERE o.object_key=g.object_key)),
  (SELECT count(*) FROM all_keys),
  (SELECT count(*) FROM all_keys k WHERE NOT EXISTS(SELECT 1 FROM cleanup c WHERE c.object_key=k.object_key)),
  (SELECT count(*) FROM all_keys k WHERE NOT EXISTS(SELECT 1 FROM guards g WHERE g.object_key=k.object_key)),
  (SELECT coalesce(sum(
    (u.target_bytes+8388607)/8388608 -
    (SELECT count(*) FROM studyverse_private.offline_game_transfer_parts p
      WHERE p.transfer_id=u.id AND p.part_number<=(u.target_bytes+8388607)/8388608)
   ),0)::bigint FROM uploads u),
  (SELECT count(*) FROM studyverse_private.offline_game_abandoned_requests WHERE account_id=p_owner),
  (SELECT count(*) FROM studyverse_private.offline_game_transfers
    WHERE account_id=p_owner AND status IN ('complete','failed','canceled'))
 ;
$body$;

-- Review-only gross row-envelope estimate for selected journal components.
-- JSON control characters can expand to six ASCII bytes per input byte.
-- Use synthetic maximum-escaped values, not averages or real account data.
-- Fixed field placeholders deliberately exceed UUID, integer, enum and
-- timestamp representations. Never use this estimate as an admission check.
CREATE FUNCTION studyverse_private.offline_game_journal_envelope(p_owner uuid)
RETURNS TABLE(cleanup_row_bytes bigint,guard_row_bytes bigint,part_row_bytes bigint,
 cleanup_slots bigint,guard_slots bigint,part_slots bigint,
 cleanup_envelope_bytes numeric,guard_envelope_bytes numeric,part_envelope_bytes numeric,
 journal_envelope_bytes numeric)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH bounds AS (
  SELECT
   octet_length(jsonb_build_object(
    'id',repeat('0',36),'creator_account_id',repeat('0',36),'publication_id',repeat('0',36),
    'object_key',repeat(chr(1),1024),'object_version',repeat(chr(1),2048),
    'multipart_upload_id',repeat(chr(1),2048),'transfer_id',repeat('0',36),
    'object_bytes',repeat('0',20),'reason',repeat('x',16),
    'not_before',repeat('0',64),'created_at',repeat('0',64)
   )::text)::bigint AS cleanup_bytes,
   octet_length(jsonb_build_object(
    'object_key',repeat('x',135),'creator_account_id',repeat('0',36),
    'token',repeat('0',36),'purpose',repeat('x',32),'state',repeat('x',32),
    'mutation',repeat('x',32),'created_at',repeat('0',64),'updated_at',repeat('0',64)
   )::text)::bigint AS guard_bytes,
   octet_length(jsonb_build_object(
    'transfer_id',repeat('0',36),'part_number',repeat('0',20),
    'start_byte',repeat('0',20),'byte_length',repeat('0',20),
    'provider_etag',repeat(chr(1),512),'acknowledged_at',repeat('0',64)
   )::text)::bigint AS part_bytes
 ), slots AS (
  SELECT o.cleanup_entries+o.keys_without_cleanup AS cleanup_count,
         o.distinct_obligation_keys AS guard_count,
         -- Include already acknowledged slots: a retry can replace a short ETag.
         (SELECT coalesce(sum((s.target_bytes+8388607)/8388608),0)::bigint
          FROM studyverse_private.offline_game_transfers s
          WHERE s.creator_account_id=p_owner AND s.operation IN ('publish','publish_update')
            AND s.status IN ('staging','paused','verifying','committing')) AS part_count
   FROM studyverse_private.offline_game_safety_obligations(p_owner) o
 ), totals AS (
  SELECT b.*,s.*,b.cleanup_bytes::numeric*s.cleanup_count AS cleanup_total,
         b.guard_bytes::numeric*s.guard_count AS guard_total,
         b.part_bytes::numeric*s.part_count AS part_total
   FROM bounds b CROSS JOIN slots s
 )
 SELECT cleanup_bytes,guard_bytes,part_bytes,cleanup_count,guard_count,part_count,
        cleanup_total,guard_total,part_total,cleanup_total+guard_total+part_total
 FROM totals;
$body$;

-- Review-only incremental journal estimate. Credit only the existing row
-- assigned to each slot; unrelated history and excess bytes on another row
-- cannot offset missing or growing obligations. No capacity decision.
CREATE FUNCTION studyverse_private.offline_game_journal_growth(p_owner uuid)
RETURNS TABLE(cleanup_growth_bytes numeric,guard_growth_bytes numeric,
 part_growth_bytes numeric,journal_growth_bytes numeric,
 rows_over_envelope bigint,unexpected_part_rows bigint)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH bounds AS (
  SELECT e.cleanup_row_bytes,e.guard_row_bytes,e.part_row_bytes
  FROM studyverse_private.offline_game_journal_envelope(p_owner) e
 ), obligations AS (
  SELECT o.keys_without_cleanup,o.keys_without_guard
  FROM studyverse_private.offline_game_safety_obligations(p_owner) o
 ), existing_cleanup AS (
  SELECT octet_length(to_jsonb(c)::text)::bigint AS bytes
  FROM studyverse_private.offline_game_cleanup c WHERE c.creator_account_id=p_owner
 ), existing_guards AS (
  SELECT octet_length(to_jsonb(g)::text)::bigint AS bytes
  FROM studyverse_private.offline_game_provider_operations g WHERE g.creator_account_id=p_owner
 ), uploads AS (
  SELECT s.id,s.target_bytes FROM studyverse_private.offline_game_transfers s
  WHERE s.creator_account_id=p_owner AND s.account_id=p_owner
   AND s.operation IN ('publish','publish_update')
   AND s.status IN ('staging','paused','verifying','committing')
 ), expected_parts AS (
  SELECT u.id AS transfer_id,n.part_number,
   (n.part_number-1)*8388608::bigint AS start_byte,
   least(8388608::bigint,u.target_bytes-(n.part_number-1)*8388608::bigint) AS byte_length
  FROM uploads u
  CROSS JOIN LATERAL generate_series(1::bigint,(u.target_bytes+8388607)/8388608) AS n(part_number)
 ), actual_parts AS (
  SELECT p.transfer_id,p.part_number,p.start_byte,p.byte_length,
   octet_length(to_jsonb(p)::text)::bigint AS bytes
  FROM studyverse_private.offline_game_transfer_parts p JOIN uploads u ON u.id=p.transfer_id
 ), part_slots AS (
  SELECT a.bytes
  FROM expected_parts e LEFT JOIN actual_parts a
   ON a.transfer_id=e.transfer_id AND a.part_number=e.part_number
   AND a.start_byte=e.start_byte AND a.byte_length=e.byte_length
 ), totals AS (
  SELECT
   b.cleanup_row_bytes::numeric*o.keys_without_cleanup+
    coalesce((SELECT sum(greatest(0,b.cleanup_row_bytes-c.bytes)::numeric) FROM existing_cleanup c),0) AS cleanup_total,
   b.guard_row_bytes::numeric*o.keys_without_guard+
    coalesce((SELECT sum(greatest(0,b.guard_row_bytes-g.bytes)::numeric) FROM existing_guards g),0) AS guard_total,
   coalesce((SELECT sum(greatest(0,b.part_row_bytes-coalesce(p.bytes,0))::numeric) FROM part_slots p),0) AS part_total,
   (SELECT count(*) FROM existing_cleanup c WHERE c.bytes>b.cleanup_row_bytes)+
   (SELECT count(*) FROM existing_guards g WHERE g.bytes>b.guard_row_bytes)+
   (SELECT count(*) FROM actual_parts a WHERE a.bytes>b.part_row_bytes) AS oversized,
   (SELECT count(*) FROM actual_parts a WHERE NOT EXISTS(
    SELECT 1 FROM expected_parts e WHERE e.transfer_id=a.transfer_id AND e.part_number=a.part_number
     AND e.start_byte=a.start_byte AND e.byte_length=a.byte_length
   )) AS unexpected
  FROM bounds b CROSS JOIN obligations o
 )
 SELECT cleanup_total,guard_total,part_total,cleanup_total+guard_total+part_total,oversized,unexpected
 FROM totals;
$body$;

-- Review-only positive growth estimates for existing obligations. Preserve
-- actual immutable fields and frozen pending metadata instead of assuming a
-- universal maximum for arbitrary JSONB or array contents. Synthetic mutable
-- fields deliberately pad scalar representations and escaped provider IDs.
-- No admission decision, row modification or reservation allocation.
CREATE FUNCTION studyverse_private.offline_game_transition_growth(p_owner uuid)
RETURNS TABLE(transfer_growth_bytes numeric,withdrawal_growth_bytes numeric,
 publication_commit_growth_bytes numeric,new_revision_bytes numeric,
 new_creator_entitlement_bytes numeric)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH pad AS (
  SELECT repeat('0',64) AS ts,repeat('0',20) AS n,repeat(chr(1),2048) AS provider_id
 ), active AS (
  SELECT s.* FROM studyverse_private.offline_game_transfers s
  WHERE s.account_id=p_owner AND s.status IN ('staging','paused','verifying','committing','cleanup')
 ), uploads AS (
  SELECT a.*,a.pending_payload->'metadata' AS m,a.pending_payload->'descriptor' AS descriptor
  FROM active a WHERE a.operation IN ('publish','publish_update')
   AND a.status IN ('staging','paused','verifying','committing')
 ), transfer_growth AS (
  SELECT greatest(0,octet_length((to_jsonb(a)||jsonb_build_object(
   'status',repeat('x',16),'expiry_retry_not_before',p.ts,'acknowledged_bytes',p.n,'net_reserved_bytes',p.n,
   'staged_reserved_bytes',p.n,'updated_at',p.ts
  )||CASE WHEN a.operation IN ('publish','publish_update') THEN
   jsonb_build_object('provider_upload_id',p.provider_id,'completed_object_version',p.provider_id)
   ELSE '{}'::jsonb END)::text)-octet_length(to_jsonb(a)::text)) AS bytes
  FROM active a CROSS JOIN pad p
  UNION ALL
  -- Future confirmation growth is separate from status/receipt growth.
  SELECT greatest(0,octet_length((to_jsonb(s)||jsonb_build_object('object_cleanup_confirmed_at',p.ts))::text)-octet_length(to_jsonb(s)::text)) AS bytes
  FROM studyverse_private.offline_game_transfers s CROSS JOIN pad p
  WHERE s.account_id=p_owner AND s.operation IN ('publish','publish_update')
    AND s.object_cleanup_confirmed_at IS NULL AND (s.status IN ('staging','paused','verifying','committing')
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications g WHERE g.current_object_key=s.staging_object_key)
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=s.staging_object_key))
 ), withdrawal AS (
  SELECT greatest(0,octet_length((to_jsonb(g)||jsonb_build_object(
   'status','deleted','deleted_at',p.ts,'updated_at',p.ts,'metadata_generation',p.n,
   'current_revision',NULL,'current_sha256',NULL,'current_bytes',NULL,
   'current_format',NULL,'current_object_key',NULL,'current_object_version',NULL
  ))::text)-octet_length(to_jsonb(g)::text)) AS bytes
  FROM studyverse_private.offline_game_publications g CROSS JOIN pad p
  WHERE g.creator_account_id=p_owner AND g.status<>'deleted'
 ), commits AS (
  SELECT greatest(0,octet_length((to_jsonb(g)||jsonb_build_object(
   'supported_types',u.descriptor->'supportedTypes','title',u.m->'title',
   'description',u.m->'description','tags',u.m->'tags',
   'youtube_video_id',u.m->'youtubeVideoId','visibility',u.m->'visibility',
   'pricing_kind',u.m->'pricing'->'kind','price_minor',NULL,'currency',NULL,
   'version_label',u.m->'versionLabel','release_notes',u.m->'releaseNotes',
   'status','published','current_revision',p.n,'current_sha256',u.target_sha256,
   'current_bytes',p.n,'current_object_key',u.staging_object_key,
   'current_object_version',p.provider_id,'current_format',u.target_format,
   'metadata_generation',p.n,'updated_at',p.ts
  ))::text)-octet_length(to_jsonb(g)::text)) AS publication_bytes,
  octet_length(jsonb_build_object(
   'publication_id',u.publication_id,'revision',p.n,'sha256',u.target_sha256,
   'byte_length',p.n,'format',u.target_format,'version_label',u.m->'versionLabel',
   'release_notes',u.m->'releaseNotes','created_at',p.ts
  )::text) AS revision_bytes,
  CASE WHEN EXISTS(SELECT 1 FROM studyverse_private.offline_game_entitlements e
   WHERE e.account_id=p_owner AND e.publication_id=u.publication_id) THEN 0
  ELSE octet_length(jsonb_build_object(
   'account_id',p_owner,'publication_id',u.publication_id,'origin','creator',
   'status','active','source_reference',NULL,'created_at',p.ts,'updated_at',p.ts
  )::text) END AS entitlement_bytes
  FROM uploads u JOIN studyverse_private.offline_game_publications g
   ON g.id=u.publication_id AND g.creator_account_id=p_owner
  CROSS JOIN pad p
 )
 SELECT
  coalesce((SELECT sum(bytes::numeric) FROM transfer_growth),0),
  coalesce((SELECT sum(bytes::numeric) FROM withdrawal),0),
  coalesce((SELECT sum(publication_bytes::numeric) FROM commits),0),
  coalesce((SELECT sum(revision_bytes::numeric) FROM commits),0),
  coalesce((SELECT sum(entitlement_bytes::numeric) FROM commits),0);
$body$;

-- Consolidated review snapshot only. STABLE helpers share the calling
-- statement snapshot; this does not acquire the future admission locks.
-- Keep current usage separate from modeled growth and never return an
-- authorization/ready flag. A zero anomaly count is not release approval.
CREATE FUNCTION studyverse_private.offline_game_reserve_review(p_owner uuid)
RETURNS TABLE(actual_logical_bytes bigint,actual_records bigint,
 journal_growth_bytes numeric,transfer_growth_bytes numeric,
 withdrawal_growth_bytes numeric,publication_commit_growth_bytes numeric,
 new_revision_bytes numeric,new_creator_entitlement_bytes numeric,
 modeled_component_sum_bytes numeric,
 rows_over_envelope bigint,unexpected_part_rows bigint,
 duplicate_cleanup_keys bigint,unlinked_guards bigint,
 malformed_pending_uploads bigint,object_key_mismatches bigint,utf8_encoding boolean)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH uploads AS (
  SELECT s.*,s.pending_payload->'metadata' AS m,
         s.pending_payload->'descriptor' AS d
  FROM studyverse_private.offline_game_transfers s
  WHERE s.account_id=p_owner AND s.operation IN ('publish','publish_update')
   AND s.status IN ('staging','paused','verifying','committing')
 ), anomalies AS (
  SELECT
   (SELECT count(*) FROM (
    SELECT c.object_key FROM studyverse_private.offline_game_cleanup c
    WHERE c.creator_account_id=p_owner GROUP BY c.object_key HAVING count(*)>1
   ) duplicates) AS duplicate_keys,
   (SELECT count(*) FROM uploads u WHERE NOT coalesce(
    jsonb_typeof(u.m)='object' AND jsonb_typeof(u.d)='object'
    AND jsonb_typeof(u.m->'title')='string'
    AND jsonb_typeof(u.m->'description')='string'
    AND jsonb_typeof(u.m->'tags')='array'
    AND jsonb_typeof(u.m->'youtubeVideoId')='string'
    AND jsonb_typeof(u.m->'visibility')='string'
    AND jsonb_typeof(u.m->'versionLabel')='string'
    AND jsonb_typeof(u.m->'releaseNotes')='string'
    AND u.m->'pricing'->>'kind'='free'
    AND jsonb_typeof(u.d->'supportedTypes')='array'
    AND jsonb_typeof(u.d->'category')='string'
    AND u.d->>'framework'='vanilla',false)) AS malformed,
   (SELECT count(*) FROM uploads u WHERE u.staging_object_key IS DISTINCT FROM
     ('offline-game-marketplace/'||u.creator_account_id::text||'/'||u.publication_id::text||'/'||u.id::text)
     OR u.creator_account_id IS DISTINCT FROM p_owner)
   +(SELECT count(*) FROM studyverse_private.offline_game_publications g
     WHERE g.creator_account_id=p_owner AND g.current_object_key IS NOT NULL
     AND (NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
       WHERE s.staging_object_key=g.current_object_key AND s.publication_id=g.id
       AND s.creator_account_id=p_owner AND s.account_id=p_owner
       AND s.operation IN ('publish','publish_update')
       AND s.target_revision=g.current_revision AND s.target_sha256=g.current_sha256
       AND s.target_bytes=g.current_bytes AND s.target_format=g.current_format
       AND s.completed_object_version=g.current_object_version
       AND s.acknowledged_bytes=s.target_bytes AND s.object_cleanup_confirmed_at IS NULL
       AND s.metadata_compacted_at IS NULL AND s.status IN ('complete','cleanup'))
     OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
       WHERE c.object_key=g.current_object_key)))
   +(SELECT count(*) FROM studyverse_private.offline_game_cleanup c
     WHERE c.creator_account_id=p_owner
     AND (NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
       WHERE s.staging_object_key=c.object_key AND s.publication_id=c.publication_id
       AND s.creator_account_id=p_owner AND s.account_id=p_owner
       AND s.operation IN ('publish','publish_update') AND s.target_bytes=c.object_bytes
       AND s.status IN ('cleanup','complete','failed','canceled')
       AND s.net_reserved_bytes=0 AND s.staged_reserved_bytes=0
       AND s.object_cleanup_confirmed_at IS NULL AND s.metadata_compacted_at IS NULL)
      OR (c.transfer_id IS NOT NULL AND NOT EXISTS(
       SELECT 1 FROM studyverse_private.offline_game_transfers s WHERE s.id=c.transfer_id
       AND s.account_id=p_owner AND s.creator_account_id=p_owner AND s.publication_id=c.publication_id
       AND s.operation IN ('publish','publish_update')))))
   +(SELECT count(*) FROM studyverse_private.offline_game_provider_operations g
     WHERE g.creator_account_id=p_owner AND NOT EXISTS(
      SELECT 1 FROM studyverse_private.offline_game_transfers s WHERE s.staging_object_key=g.object_key
      AND s.account_id=p_owner AND s.creator_account_id=p_owner
      AND s.operation IN ('publish','publish_update')))
   AS key_mismatches
 )
 SELECT b.used_bytes,b.record_count,j.journal_growth_bytes,t.transfer_growth_bytes,
  t.withdrawal_growth_bytes,t.publication_commit_growth_bytes,t.new_revision_bytes,
  t.new_creator_entitlement_bytes,
  j.journal_growth_bytes+t.transfer_growth_bytes+t.withdrawal_growth_bytes+
   t.publication_commit_growth_bytes+t.new_revision_bytes+t.new_creator_entitlement_bytes,
  j.rows_over_envelope,j.unexpected_part_rows,a.duplicate_keys,o.unlinked_guards,
  a.malformed,a.key_mismatches,current_setting('server_encoding')='UTF8'
 FROM studyverse_private.offline_game_postgres_breakdown(p_owner) b
 CROSS JOIN studyverse_private.offline_game_journal_growth(p_owner) j
 CROSS JOIN studyverse_private.offline_game_transition_growth(p_owner) t
 CROSS JOIN studyverse_private.offline_game_safety_obligations(p_owner) o
 CROSS JOIN anomalies a;
$body$;

-- Read-only retention inventory. Classify terminal requester-owned rows
-- conservatively; lack of a SQL reference is not provider absence or purge
-- authorization. Counts/bytes exclude other owners' records and reveal no keys.
CREATE FUNCTION studyverse_private.offline_game_retention_inventory(p_owner uuid)
RETURNS TABLE(retention_class text,transfer_count bigint,transfer_bytes numeric,
 part_count bigint,part_bytes numeric,pending_payload_bytes numeric)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH terminal AS (
  SELECT s.*,CASE
   WHEN s.operation IN ('install','update') THEN
    CASE WHEN s.staging_object_key IS NOT NULL OR s.provider_upload_id IS NOT NULL
      OR s.completed_object_version IS NOT NULL OR s.pending_payload IS NOT NULL
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfer_parts p WHERE p.transfer_id=s.id)
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.transfer_id=s.id)
     THEN 'inconsistent_download'
     ELSE 'download_receipt' END
   WHEN s.creator_account_id IS DISTINCT FROM p_owner OR s.staging_object_key IS DISTINCT FROM
    ('offline-game-marketplace/'||s.creator_account_id::text||'/'||s.publication_id::text||'/'||s.id::text)
    THEN 'inconsistent_upload'
   WHEN EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g
    WHERE g.object_key=s.staging_object_key) THEN 'guard_reference'
   WHEN EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
    WHERE c.object_key=s.staging_object_key OR c.transfer_id=s.id) THEN 'cleanup_reference'
   WHEN EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications g
    WHERE g.current_object_key=s.staging_object_key) THEN 'current_reference'
   WHEN EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers x
    WHERE x.id<>s.id AND x.staging_object_key=s.staging_object_key) THEN 'inconsistent_upload'
   WHEN s.metadata_compacted_at IS NOT NULL THEN 'compacted_receipt'
   WHEN s.object_cleanup_confirmed_at IS NOT NULL THEN 'cleanup_confirmed_review'
   ELSE 'unreferenced_upload_review' END AS retention_class
  FROM studyverse_private.offline_game_transfers s
  WHERE s.account_id=p_owner AND s.status IN ('complete','failed','canceled')
 ), measured AS (
  SELECT t.retention_class,
   octet_length((to_jsonb(t)-'retention_class')::text)::numeric AS transfer_size,
   coalesce(octet_length(t.pending_payload::text),0)::numeric AS payload_size,
   p.records,p.bytes
  FROM terminal t
  CROSS JOIN LATERAL (
   SELECT count(*) AS records,coalesce(sum(octet_length(to_jsonb(x)::text)::numeric),0) AS bytes
   FROM studyverse_private.offline_game_transfer_parts x WHERE x.transfer_id=t.id
  ) p
 ), classes(name) AS (VALUES
  ('download_receipt'::text),('inconsistent_download'),('inconsistent_upload'),
  ('guard_reference'),('cleanup_reference'),('current_reference'),('unreferenced_upload_review'),('cleanup_confirmed_review'),('compacted_receipt')
 )
 SELECT c.name,count(m.retention_class),coalesce(sum(m.transfer_size),0),
  coalesce(sum(m.records),0)::bigint,coalesce(sum(m.bytes),0),
  coalesce(sum(m.payload_size),0)
 FROM classes c LEFT JOIN measured m ON m.retention_class=c.name
 GROUP BY c.name ORDER BY c.name;
$body$;

-- Bounded, owner-only preview of a hypothetical compaction. No DML.
-- A confirmation is necessary but not sufficient for future approval.
-- Preserve provider IDs, immutable target, request key/digest, timestamps
-- used by replay, staging key and completed version. Only simulate removal
-- of the frozen payload and part rows, plus the new compaction timestamp.
CREATE FUNCTION studyverse_private.offline_game_compaction_preview(p_owner uuid,p_limit integer)
RETURNS TABLE(transfer_id uuid,cleanup_confirmed_at timestamptz,
 transfer_before_bytes bigint,transfer_after_estimate_bytes bigint,
 part_records bigint,part_bytes numeric,estimated_net_reduction_bytes numeric)
LANGUAGE plpgsql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
BEGIN
 IF p_limit<1 OR p_limit>20 THEN RAISE EXCEPTION 'Invalid compaction review limit'; END IF;
 RETURN QUERY
 WITH candidates AS (
  SELECT s.*
  FROM studyverse_private.offline_game_transfers s
  WHERE s.account_id=p_owner AND s.creator_account_id=p_owner
   AND s.operation IN ('publish','publish_update') AND s.status IN ('complete','failed','canceled')
   AND s.net_reserved_bytes=0 AND s.staged_reserved_bytes=0
   AND s.object_cleanup_confirmed_at IS NOT NULL AND isfinite(s.object_cleanup_confirmed_at)
   AND s.object_cleanup_confirmed_at>=s.created_at
   AND s.object_cleanup_confirmed_at<=statement_timestamp()
   AND s.metadata_compacted_at IS NULL
   AND jsonb_typeof(s.pending_payload)='object'
   AND jsonb_typeof(s.pending_payload->'metadata')='object'
   AND jsonb_typeof(s.pending_payload->'descriptor')='object'
   AND s.idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'
   AND s.staging_object_key=('offline-game-marketplace/'||s.creator_account_id::text||'/'||s.publication_id::text||'/'||s.id::text)
   AND (s.status<>'complete' OR (s.acknowledged_bytes=s.target_bytes AND s.completed_object_version IS NOT NULL))
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g WHERE g.object_key=s.staging_object_key)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=s.staging_object_key OR c.transfer_id=s.id)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications g WHERE g.current_object_key=s.staging_object_key)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers x WHERE x.id<>s.id AND x.staging_object_key=s.staging_object_key)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_abandoned_requests a
    WHERE a.account_id=p_owner AND a.idempotency_key=s.idempotency_key)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfer_parts p
    WHERE p.transfer_id=s.id AND (p.part_number>(s.target_bytes+8388607)/8388608
     OR p.start_byte<>(p.part_number-1)*8388608::bigint
     OR p.byte_length<>least(8388608::bigint,s.target_bytes-p.start_byte)
     OR p.start_byte+p.byte_length>s.acknowledged_bytes
     OR NOT isfinite(p.acknowledged_at) OR p.acknowledged_at<s.created_at
     OR p.acknowledged_at>s.object_cleanup_confirmed_at))
   AND s.acknowledged_bytes=(SELECT coalesce(sum(p.byte_length),0) FROM studyverse_private.offline_game_transfer_parts p WHERE p.transfer_id=s.id)
   AND (s.acknowledged_bytes=0 OR s.provider_upload_id IS NOT NULL)
  ORDER BY s.object_cleanup_confirmed_at,s.id LIMIT p_limit
 ), measured AS (
  SELECT c.id,c.object_cleanup_confirmed_at,
   octet_length(to_jsonb(c)::text)::bigint AS before_bytes,
   octet_length((to_jsonb(c)||jsonb_build_object('pending_payload',NULL,
    'metadata_compacted_at',repeat('0',64)))::text)::bigint AS after_bytes,
   p.records,p.bytes
  FROM candidates c CROSS JOIN LATERAL (
   SELECT count(*) AS records,coalesce(sum(octet_length(to_jsonb(x)::text)::numeric),0) AS bytes
   FROM studyverse_private.offline_game_transfer_parts x WHERE x.transfer_id=c.id
  ) p
 )
 SELECT m.id,m.object_cleanup_confirmed_at,m.before_bytes,m.after_bytes,m.records,m.bytes,
        m.before_bytes::numeric-m.after_bytes+m.bytes
 FROM measured m ORDER BY m.object_cleanup_confirmed_at,m.id;
END;
$body$;

-- Diagnostic only. No deletion authorization or automatic purge. Counts include
-- references by other accounts to this creator's publications. Before removal,
-- existing account lifecycle must block new operations, drain all provider work,
-- resolve statutory/history retention, and verify remaining FK dependencies.
CREATE FUNCTION studyverse_private.offline_game_removal_readiness(p_owner uuid)
RETURNS TABLE(publications bigint,revisions bigint,entitlements bigint,transfers bigint,
 parts bigint,cleanup_entries bigint,abandoned_requests bigint,provider_guards bigint,
 current_objects bigint,active_transfers bigint,ready boolean)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH pub AS (SELECT p.id,p.current_object_key FROM studyverse_private.offline_game_publications p WHERE p.creator_account_id=p_owner),
 sessions AS (
  SELECT s.id,s.status FROM studyverse_private.offline_game_transfers s
   WHERE s.account_id=p_owner OR s.creator_account_id=p_owner
 ),
 counts AS (
  SELECT
   (SELECT count(*) FROM pub) AS publications,
   (SELECT count(*) FROM studyverse_private.offline_game_revisions r JOIN pub p ON p.id=r.publication_id) AS revisions,
   (SELECT count(*) FROM studyverse_private.offline_game_entitlements e
     WHERE e.account_id=p_owner OR EXISTS(SELECT 1 FROM pub p WHERE p.id=e.publication_id)) AS entitlements,
   (SELECT count(*) FROM sessions) AS transfers,
   (SELECT count(*) FROM studyverse_private.offline_game_transfer_parts t JOIN sessions s ON s.id=t.transfer_id) AS parts,
   (SELECT count(*) FROM studyverse_private.offline_game_cleanup c
     WHERE c.creator_account_id=p_owner OR EXISTS(SELECT 1 FROM sessions s WHERE s.id=c.transfer_id)) AS cleanup_entries,
   (SELECT count(*) FROM studyverse_private.offline_game_abandoned_requests a WHERE a.account_id=p_owner) AS abandoned_requests,
   (SELECT count(*) FROM studyverse_private.offline_game_provider_operations g WHERE g.creator_account_id=p_owner) AS provider_guards,
   (SELECT count(*) FROM pub WHERE current_object_key IS NOT NULL) AS current_objects,
   (SELECT count(*) FROM sessions WHERE status IN ('staging','paused','verifying','committing','cleanup')) AS active_transfers
 )
 SELECT c.*, (c.publications=0 AND c.revisions=0 AND c.entitlements=0 AND c.transfers=0
   AND c.parts=0 AND c.cleanup_entries=0 AND c.abandoned_requests=0 AND c.provider_guards=0
   AND c.current_objects=0 AND c.active_transfers=0) AS ready
 FROM counts c;
$body$;

-- Operator triage only. A held guard is not proof of an inactive invocation.
-- Return bounded, sanitized database evidence; never expose keys/tokens/provider
-- IDs, and never infer quiescence or permission to release from these rows.
CREATE FUNCTION studyverse_private.offline_game_guard_reconciliation_review(
 p_owner uuid,p_limit integer,p_transfer uuid DEFAULT NULL)
RETURNS TABLE(transfer_id uuid,publication_id uuid,purpose text,guard_state text,
 mutation_kind text,guard_created_at timestamptz,guard_updated_at timestamptz,
 transfer_status text,expired boolean,has_upload_reference boolean,has_completed_version boolean,
 full_acknowledgment boolean,has_current_reference boolean,has_cleanup_journal boolean,
 cleanup_due boolean,cleanup_confirmed boolean,metadata_compacted boolean,
 origin_consistent boolean,review_class text,matching_guards bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH evidence AS (
  SELECT s.id AS transfer_id,s.publication_id,g.purpose,g.state AS guard_state,
   g.mutation AS mutation_kind,g.created_at AS guard_created_at,g.updated_at AS guard_updated_at,
   s.status AS transfer_status,s.expires_at<=statement_timestamp() AS expired,
   s.provider_upload_id IS NOT NULL AS has_upload_reference,
   s.completed_object_version IS NOT NULL AS has_completed_version,
   s.acknowledged_bytes=s.target_bytes AS full_acknowledgment,
   EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p
    WHERE p.current_object_key=g.object_key) AS has_current_reference,
   EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
    WHERE c.object_key=g.object_key) AS has_cleanup_journal,
   EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
    WHERE c.object_key=g.object_key AND c.not_before<=statement_timestamp()) AS cleanup_due,
   s.object_cleanup_confirmed_at IS NOT NULL AS cleanup_confirmed,
   s.metadata_compacted_at IS NOT NULL AS metadata_compacted,
   coalesce(s.id IS NOT NULL AND s.creator_account_id=g.creator_account_id
    AND s.account_id=g.creator_account_id AND s.operation IN ('publish','publish_update')
    AND g.object_key=('offline-game-marketplace/'||s.creator_account_id::text||'/'||s.publication_id::text||'/'||s.id::text),false)
    AS origin_consistent,
   g.object_key AS sort_key
  FROM studyverse_private.offline_game_provider_operations g
  LEFT JOIN studyverse_private.offline_game_transfers s ON s.staging_object_key=g.object_key
  WHERE p_owner IS NOT NULL AND p_limit BETWEEN 1 AND 100 AND g.creator_account_id=p_owner
   AND (p_transfer IS NULL OR s.id=p_transfer)
 ), classified AS (
  SELECT e.*,
   CASE
    WHEN NOT e.origin_consistent OR e.metadata_compacted
      OR (e.has_current_reference AND e.has_cleanup_journal)
      OR (e.cleanup_confirmed AND (e.has_current_reference OR e.has_cleanup_journal))
     THEN 'inconsistent_database_evidence'
    WHEN e.guard_state IN ('mutating','uncertain') THEN 'unknown_provider_outcome'
    WHEN e.guard_state<>'held' OR e.mutation_kind IS NOT NULL THEN 'inconsistent_database_evidence'
    WHEN e.has_cleanup_journal AND e.has_current_reference=false THEN 'cleanup_obligation_review'
    WHEN e.has_current_reference AND e.transfer_status IN ('complete','cleanup')
     THEN 'published_origin_guard_review'
    WHEN e.cleanup_confirmed AND NOT e.has_current_reference AND NOT e.has_cleanup_journal
     THEN 'confirmed_cleanup_guard_review'
    WHEN e.transfer_status IN ('staging','paused','verifying','committing')
     AND NOT e.has_current_reference AND NOT e.has_cleanup_journal AND e.expired
     THEN 'expired_upload_review'
    WHEN e.transfer_status IN ('staging','paused','verifying','committing')
     AND NOT e.has_current_reference AND NOT e.has_cleanup_journal
     THEN 'active_upload_review'
    ELSE 'unresolved_guard_review'
   END AS review_class,
   count(*) OVER() AS matching_guards
  FROM evidence e
 )
 SELECT c.transfer_id,c.publication_id,c.purpose,c.guard_state,c.mutation_kind,
  c.guard_created_at,c.guard_updated_at,c.transfer_status,c.expired,c.has_upload_reference,
  c.has_completed_version,c.full_acknowledgment,c.has_current_reference,c.has_cleanup_journal,
  c.cleanup_due,c.cleanup_confirmed,c.metadata_compacted,c.origin_consistent,c.review_class,c.matching_guards
 FROM classified c
 ORDER BY c.guard_created_at,c.sort_key
 LIMIT CASE WHEN p_limit BETWEEN 1 AND 100 THEN p_limit ELSE 0 END;
$body$;

-- Separate emergency-only growth estimate from ordinary publication work.
-- Unconfirmed upload origins are retained even if their linkage is missing.
-- No authorization, reserve allocation, provider observation or write.
CREATE FUNCTION studyverse_private.offline_game_safety_reserve_review(p_owner uuid)
RETURNS TABLE(actual_logical_bytes bigint,cleanup_growth_bytes numeric,
 guard_growth_bytes numeric,transfer_growth_bytes numeric,withdrawal_growth_bytes numeric,
 modeled_safety_growth_bytes numeric,unconfirmed_unlinked_origins bigint,
 inconsistent_confirmed_references bigint,rows_over_envelope bigint,utf8_encoding boolean)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH bounds AS (
  SELECT e.cleanup_row_bytes,e.guard_row_bytes FROM studyverse_private.offline_game_journal_envelope(p_owner) e
 ), current_keys AS (
  SELECT p.current_object_key AS object_key FROM studyverse_private.offline_game_publications p
  WHERE p.creator_account_id=p_owner AND p.current_object_key IS NOT NULL
 ), active_keys AS (
  SELECT s.staging_object_key AS object_key FROM studyverse_private.offline_game_transfers s
  WHERE s.creator_account_id=p_owner AND s.operation IN ('publish','publish_update')
   AND s.status IN ('staging','paused','verifying','committing')
 ), cleanup AS (
  SELECT c.object_key,octet_length(to_jsonb(c)::text)::bigint AS bytes
  FROM studyverse_private.offline_game_cleanup c WHERE c.creator_account_id=p_owner
 ), guards AS (
  SELECT g.object_key,octet_length(to_jsonb(g)::text)::bigint AS bytes
  FROM studyverse_private.offline_game_provider_operations g WHERE g.creator_account_id=p_owner
 ), referenced AS (
  SELECT object_key FROM current_keys UNION SELECT object_key FROM active_keys
  UNION SELECT object_key FROM cleanup UNION SELECT object_key FROM guards
 ), unconfirmed AS (
  SELECT s.staging_object_key AS object_key FROM studyverse_private.offline_game_transfers s
  WHERE s.creator_account_id=p_owner AND s.operation IN ('publish','publish_update')
   AND s.object_cleanup_confirmed_at IS NULL
 ), obligations AS (
  SELECT object_key FROM referenced UNION SELECT object_key FROM unconfirmed
 ), journal AS (
  SELECT coalesce(sum(greatest(0,b.cleanup_row_bytes-coalesce(c.bytes,0))::numeric),0) AS cleanup_total,
   coalesce(sum(greatest(0,b.guard_row_bytes-coalesce(g.bytes,0))::numeric),0) AS guard_total,
   count(*) FILTER(WHERE c.bytes>b.cleanup_row_bytes)+count(*) FILTER(WHERE g.bytes>b.guard_row_bytes) AS oversized
  FROM obligations o CROSS JOIN bounds b
  LEFT JOIN cleanup c ON c.object_key=o.object_key LEFT JOIN guards g ON g.object_key=o.object_key
 ), transitions AS (
  SELECT coalesce(sum(greatest(0,octet_length((to_jsonb(s)||jsonb_build_object(
    'status',repeat('x',16),'updated_at',repeat('0',64),'expiry_retry_not_before',repeat('0',64),
    'object_cleanup_confirmed_at',CASE WHEN s.operation IN ('publish','publish_update')
       THEN to_jsonb(repeat('0',64)) ELSE to_jsonb(s.object_cleanup_confirmed_at) END
   ))::text)-octet_length(to_jsonb(s)::text))::numeric),0) AS transfer_total
  FROM studyverse_private.offline_game_transfers s WHERE s.account_id=p_owner
   AND (s.status IN ('staging','paused','verifying','committing','cleanup')
    OR (s.operation IN ('publish','publish_update') AND s.object_cleanup_confirmed_at IS NULL))
 ), withdrawal AS (
  -- Preserve existing fields rather than crediting removal of the current
  -- pointer or payload against future safety writes. No publication commit.
  SELECT coalesce(sum(greatest(0,octet_length((to_jsonb(p)||jsonb_build_object(
    'status','deleted','deleted_at',repeat('0',64),'updated_at',repeat('0',64),
    'metadata_generation',repeat('0',20)
   ))::text)-octet_length(to_jsonb(p)::text))::numeric),0) AS publication_total
  FROM studyverse_private.offline_game_publications p
  WHERE p.creator_account_id=p_owner AND p.status<>'deleted'
 ), anomalies AS (
  SELECT (SELECT count(*) FROM unconfirmed u WHERE NOT EXISTS(
    SELECT 1 FROM referenced r WHERE r.object_key=u.object_key)) AS unlinked,
   (SELECT count(*) FROM studyverse_private.offline_game_transfers s
    WHERE s.creator_account_id=p_owner AND s.object_cleanup_confirmed_at IS NOT NULL
    AND EXISTS(SELECT 1 FROM current_keys p WHERE p.object_key=s.staging_object_key
      UNION ALL SELECT 1 FROM active_keys a WHERE a.object_key=s.staging_object_key
      UNION ALL SELECT 1 FROM cleanup c WHERE c.object_key=s.staging_object_key)) AS inconsistent
 )
 SELECT b.used_bytes,j.cleanup_total,j.guard_total,t.transfer_total,w.publication_total,
  j.cleanup_total+j.guard_total+t.transfer_total+w.publication_total,
  a.unlinked,a.inconsistent,j.oversized,current_setting('server_encoding')='UTF8'
 FROM studyverse_private.offline_game_postgres_breakdown(p_owner) b
 CROSS JOIN journal j CROSS JOIN transitions t CROSS JOIN withdrawal w CROSS JOIN anomalies a;
$body$;

-- Source-pinned, owner-only integration comparison. No shared function is
-- replaced. Use a read-only repeatable snapshot, never a write/admission path.
-- The two breakdown hashes are repository review baselines, not live evidence.
CREATE FUNCTION studyverse_private.offline_game_shared_meter_review(p_owner uuid)
RETURNS TABLE(predecessor_variant text,category text,baseline_bytes bigint,
 baseline_records bigint,marketplace_bytes bigint,marketplace_records bigint,
 projected_bytes numeric,projected_records numeric,
 shared_used_bytes bigint,baseline_breakdown_bytes numeric,
 baseline_usage_matches boolean)
LANGUAGE plpgsql VOLATILE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
DECLARE
 owner_fn oid:=to_regprocedure('studyverse_private.account_postgres_content_owner(text,jsonb)');
 used_fn oid:=to_regprocedure('studyverse_private.account_postgres_content_used(uuid)');
 breakdown_fn oid:=to_regprocedure('studyverse_private.account_postgres_content_breakdown(uuid)');
 quota_fn oid:=to_regprocedure('studyverse_private.enforce_account_postgres_quota()');
 breakdown_hash text;
 variant text;
 shared_used bigint;
BEGIN
 IF current_user<>'postgres' OR session_user<>current_user
  OR current_setting('transaction_read_only')<>'on'
  OR current_setting('transaction_isolation') NOT IN ('repeatable read','serializable')
  OR current_setting('server_encoding')<>'UTF8'
  OR NOT EXISTS(SELECT 1 FROM pg_roles r WHERE r.rolname=current_user AND r.rolbypassrls)
 THEN RAISE EXCEPTION 'Marketplace shared-meter review context unavailable'; END IF;
 IF owner_fn IS NULL OR used_fn IS NULL OR breakdown_fn IS NULL OR quota_fn IS NULL
  OR (SELECT count(*) FROM pg_proc p WHERE p.oid IN (owner_fn,used_fn,breakdown_fn,quota_fn)
   AND p.proowner='postgres'::regrole AND p.proconfig=ARRAY['search_path=pg_catalog'])<>4
  OR encode(sha256(convert_to(pg_get_functiondef(owner_fn),'UTF8')),'hex') IS DISTINCT FROM
    '455e6f8f76cbc59340ab6231d425f14594bee4167c851942da6626bdbd1503ee'
  OR encode(sha256(convert_to(pg_get_functiondef(used_fn),'UTF8')),'hex') IS DISTINCT FROM
    '4680305918dd8c0f2043840a8b5494014ebfcec5f6b240ebfc6c63f6bfe5b8cd'
  OR encode(sha256(convert_to(pg_get_functiondef(quota_fn),'UTF8')),'hex') IS DISTINCT FROM
    'ed2921088c149cb7b513e483e645ed8c94c81e33c424bfa4aca569567a5aac15'
 THEN RAISE EXCEPTION 'Marketplace shared-meter predecessor differs from reviewed source'; END IF;
 breakdown_hash:=encode(sha256(convert_to(pg_get_functiondef(breakdown_fn),'UTF8')),'hex');
 variant:=CASE breakdown_hash
  WHEN '53af91ea41851c6de55ca9587962ab550768e76a5141125072a9f1394dac2d17' THEN 'public_only'
  WHEN '2cd2aa60990407a6ebd45c66621a92007964b9772aac9d9324b10d20a0390dc3' THEN 'classroom_private_included'
  ELSE NULL END;
 IF variant IS NULL THEN RAISE EXCEPTION 'Marketplace shared breakdown differs from reviewed source'; END IF;
 SELECT studyverse_private.account_postgres_content_used(p_owner) INTO shared_used;
 IF shared_used IS NULL OR shared_used<0 THEN
  RAISE EXCEPTION 'Marketplace shared usage unavailable';
 END IF;
 RETURN QUERY
 WITH baseline AS MATERIALIZED (
  SELECT b.category,b.used_bytes,b.record_count
  FROM studyverse_private.account_postgres_content_breakdown(p_owner) b
 ), games AS MATERIALIZED (
  SELECT g.used_bytes,g.record_count FROM studyverse_private.offline_game_postgres_breakdown(p_owner) g
 ), groups(name) AS (VALUES ('study'::text),('plans'),('courses'),('games'),('presentations'),('classrooms')),
 validity AS (
  SELECT count(*)=count(DISTINCT b.category)
   AND count(*) FILTER(WHERE b.category IS NULL OR b.category NOT IN (SELECT name FROM groups)
    OR b.used_bytes IS NULL OR b.record_count IS NULL OR b.used_bytes<0 OR b.record_count<0
    OR (b.used_bytes=0)<>(b.record_count=0))=0 AS valid,
   coalesce(sum(b.used_bytes::numeric),0) AS baseline_total
  FROM baseline b
 ), contribution AS (
  SELECT n.name,coalesce(b.used_bytes,0)::bigint AS bytes,
   coalesce(b.record_count,0)::bigint AS records,
   CASE WHEN n.name='games' THEN g.used_bytes ELSE 0::bigint END AS new_bytes,
   CASE WHEN n.name='games' THEN g.record_count ELSE 0::bigint END AS new_records
  FROM groups n LEFT JOIN baseline b ON b.category=n.name CROSS JOIN games g
 )
 SELECT variant,c.name,c.bytes,c.records,c.new_bytes,c.new_records,
  c.bytes::numeric+c.new_bytes,c.records::numeric+c.new_records,
  shared_used,v.baseline_total,shared_used::numeric=v.baseline_total
 FROM contribution c CROSS JOIN validity v
 WHERE v.valid ORDER BY c.name;
 IF NOT FOUND THEN RAISE EXCEPTION 'Marketplace shared breakdown shape unavailable'; END IF;
END;
$body$;

-- Removal planning only. Separate creator-side provider obligations from
-- requester-owned receipts and other-account dependencies. No purge decision.
CREATE FUNCTION studyverse_private.offline_game_removal_dependency_review(p_owner uuid)
RETURNS TABLE(dependency_class text,record_count bigint,logical_bytes numeric)
LANGUAGE sql STABLE STRICT SECURITY INVOKER SET search_path=pg_catalog
AS $body$
 WITH pubs AS (
  SELECT p.* FROM studyverse_private.offline_game_publications p WHERE p.creator_account_id=p_owner
 ), sessions AS (
  SELECT s.* FROM studyverse_private.offline_game_transfers s
  WHERE s.account_id=p_owner OR s.creator_account_id=p_owner
   OR EXISTS(SELECT 1 FROM pubs p WHERE p.id=s.publication_id)
 ), items(kind,bytes) AS (
  SELECT CASE WHEN p.current_object_key IS NOT NULL THEN 'publication_current_object'
    WHEN p.status='deleted' THEN 'publication_tombstone'
    ELSE 'publication_without_current_object' END,
   octet_length(to_jsonb(p)::text)::numeric FROM pubs p
  UNION ALL SELECT 'revision_history',octet_length(to_jsonb(r)::text)::numeric
   FROM studyverse_private.offline_game_revisions r JOIN pubs p ON p.id=r.publication_id
  UNION ALL SELECT CASE WHEN e.account_id=p_owner THEN 'own_entitlement' ELSE 'other_account_entitlement' END,
   octet_length(to_jsonb(e)::text)::numeric
   FROM studyverse_private.offline_game_entitlements e
   WHERE e.account_id=p_owner OR EXISTS(SELECT 1 FROM pubs p WHERE p.id=e.publication_id)
  UNION ALL SELECT CASE
    WHEN s.operation IN ('publish','publish_update') AND s.account_id<>p_owner THEN 'unexpected_foreign_upload'
    WHEN s.operation IN ('publish','publish_update') AND s.status IN ('staging','paused','verifying','committing','cleanup')
      THEN 'own_upload_nonterminal'
    WHEN s.operation IN ('publish','publish_update') AND s.object_cleanup_confirmed_at IS NULL
      THEN 'own_upload_unconfirmed_origin'
    WHEN s.operation IN ('publish','publish_update') THEN 'own_upload_confirmed_origin'
    WHEN s.account_id=p_owner AND s.status IN ('staging','paused','verifying','committing','cleanup')
      THEN 'own_download_nonterminal'
    WHEN s.account_id=p_owner THEN 'own_download_receipt'
    WHEN s.status IN ('staging','paused','verifying','committing','cleanup')
      THEN 'other_account_download_nonterminal'
    ELSE 'other_account_download_receipt' END,
   octet_length(to_jsonb(s)::text)::numeric FROM sessions s
  UNION ALL SELECT CASE WHEN s.account_id=p_owner THEN 'own_part_history' ELSE 'other_account_part_history' END,
   octet_length(to_jsonb(t)::text)::numeric
   FROM studyverse_private.offline_game_transfer_parts t JOIN sessions s ON s.id=t.transfer_id
  UNION ALL SELECT CASE WHEN c.creator_account_id=p_owner THEN 'own_cleanup_journal' ELSE 'other_account_cleanup_reference' END,
   octet_length(to_jsonb(c)::text)::numeric
   FROM studyverse_private.offline_game_cleanup c
   WHERE c.creator_account_id=p_owner
    OR EXISTS(SELECT 1 FROM pubs p WHERE p.id=c.publication_id)
    OR EXISTS(SELECT 1 FROM sessions s WHERE s.id=c.transfer_id OR s.staging_object_key=c.object_key)
  UNION ALL SELECT 'own_request_fence',octet_length(to_jsonb(a)::text)::numeric
   FROM studyverse_private.offline_game_abandoned_requests a WHERE a.account_id=p_owner
  UNION ALL SELECT CASE WHEN g.creator_account_id<>p_owner THEN 'other_account_guard_reference'
    WHEN g.state IN ('mutating','uncertain') THEN 'own_guard_unknown_outcome'
    ELSE 'own_guard_retained' END,
   octet_length(to_jsonb(g)::text)::numeric
   FROM studyverse_private.offline_game_provider_operations g
   WHERE g.creator_account_id=p_owner OR EXISTS(SELECT 1 FROM sessions s WHERE s.staging_object_key=g.object_key)
 ), classes(name) AS (VALUES
  ('publication_current_object'::text),('publication_tombstone'),('publication_without_current_object'),
  ('revision_history'),('own_entitlement'),('other_account_entitlement'),
  ('unexpected_foreign_upload'),('own_upload_nonterminal'),('own_upload_unconfirmed_origin'),
  ('own_upload_confirmed_origin'),('own_download_nonterminal'),('own_download_receipt'),
  ('other_account_download_nonterminal'),('other_account_download_receipt'),
  ('own_part_history'),('other_account_part_history'),('own_cleanup_journal'),
  ('other_account_cleanup_reference'),('own_request_fence'),('other_account_guard_reference'),
  ('own_guard_unknown_outcome'),('own_guard_retained')
 )
 SELECT c.name,count(i.kind),coalesce(sum(i.bytes),0)
 FROM classes c LEFT JOIN items i ON i.kind=c.name GROUP BY c.name ORDER BY c.name;
$body$;

REVOKE ALL ON FUNCTION studyverse_private.offline_game_postgres_table_breakdown(uuid),
 studyverse_private.offline_game_postgres_breakdown(uuid),
 studyverse_private.offline_game_removal_readiness(uuid),
 studyverse_private.offline_game_safety_obligations(uuid),
 studyverse_private.offline_game_journal_envelope(uuid),
 studyverse_private.offline_game_transition_growth(uuid),
 studyverse_private.offline_game_journal_growth(uuid),
 studyverse_private.offline_game_reserve_review(uuid),
 studyverse_private.offline_game_retention_inventory(uuid),
 studyverse_private.offline_game_compaction_preview(uuid,integer),
 studyverse_private.offline_game_guard_reconciliation_review(uuid,integer,uuid),
 studyverse_private.offline_game_safety_reserve_review(uuid),
 studyverse_private.offline_game_shared_meter_review(uuid),
 studyverse_private.offline_game_removal_dependency_review(uuid)
 FROM PUBLIC,anon,authenticated,service_role,authenticator,studyverse_worker,studyverse_runtime,studyverse_catalog_reader;

DO $acl$
DECLARE f oid;
BEGIN
 FOREACH f IN ARRAY ARRAY[
  'studyverse_private.offline_game_postgres_table_breakdown(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_postgres_breakdown(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_removal_readiness(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_safety_obligations(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_journal_envelope(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_transition_growth(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_journal_growth(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_reserve_review(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_retention_inventory(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_compaction_preview(uuid,integer)'::regprocedure::oid,
  'studyverse_private.offline_game_guard_reconciliation_review(uuid,integer,uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_safety_reserve_review(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_shared_meter_review(uuid)'::regprocedure::oid,
  'studyverse_private.offline_game_removal_dependency_review(uuid)'::regprocedure::oid
 ] LOOP
  IF EXISTS(SELECT 1 FROM pg_proc p CROSS JOIN LATERAL
    aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
    WHERE p.oid=f AND a.grantee<>p.proowner)
  OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=f AND p.proowner='postgres'::regrole
     AND NOT p.prosecdef
     AND p.provolatile=CASE WHEN p.oid='studyverse_private.offline_game_shared_meter_review(uuid)'::regprocedure
       THEN 'v'::"char" ELSE 's'::"char" END
     AND p.proconfig=ARRAY['search_path=pg_catalog']
     AND (p.proisstrict OR p.oid='studyverse_private.offline_game_guard_reconciliation_review(uuid,integer,uuid)'::regprocedure))
  THEN RAISE EXCEPTION 'Unexpected marketplace diagnostic ACL'; END IF;
 END LOOP;
END $acl$;
COMMIT;
