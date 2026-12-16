-- APPROVAL REQUIRED | PERSISTENT DDL | DO NOT RUN AS AN INVENTORY QUERY.
-- Source: https://github.com/georgekarlr/studyverse-hyperdrive-worker/blob/0ab933b62387e2e3dbbe452935b9ea9c1a420ebb/sql/review/offline_game_marketplace_foundation.sql
-- Only for an approved initial installation. Existing objects require an owner-reviewed delta.
-- The original transaction below ends in COMMIT. Do not rerun it on existing objects.

-- SV-GAME-MARKETPLACE-001 P02: additive, DENY-ONLY preparation.
-- Source candidate only. Do not automatically execute. Requires separate exact
-- live DB/ACL/quota claim, owner-approved activation and reviewed recovery path.
-- No Online Game revival, existing table modifications, runtime grants, policies,
-- provider objects, synthetic entitlement rows or live payment operations.
BEGIN;
SET LOCAL search_path = pg_catalog;
SET LOCAL lock_timeout = '4s';
SET LOCAL statement_timeout = '30s';

DO $preflight$
BEGIN
 IF current_user <> 'postgres' OR to_regnamespace('studyverse_private') IS NULL
   OR to_regclass('public.profiles') IS NULL THEN
   RAISE EXCEPTION 'Unexpected Offline marketplace schema installation context';
 END IF;
END $preflight$;

CREATE TABLE studyverse_private.offline_game_publications (
 id uuid PRIMARY KEY,
 creator_account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 category text NOT NULL CHECK(category IN ('standard_study','study_session','study_adventure','independent')),
 framework text NOT NULL CHECK(framework='vanilla'),
 supported_types text[] NOT NULL CHECK(
  array_position(supported_types,NULL) IS NULL
  AND supported_types <@ ARRAY['flashcard','multiple_choice','multiple_select','fill_blank','short_answer','matching','ordering']::text[]
  AND ((category='independent' AND cardinality(supported_types)=0)
   OR (category='standard_study' AND cardinality(supported_types)=1)
   OR (category IN ('study_session','study_adventure') AND cardinality(supported_types) BETWEEN 1 AND 7))
 ),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120),
 description text NOT NULL CHECK(char_length(description) BETWEEN 1 AND 12000),
 tags text[] NOT NULL CHECK(cardinality(tags) BETWEEN 1 AND 12 AND array_position(tags,NULL) IS NULL),
 youtube_video_id text NOT NULL CHECK(youtube_video_id ~ '^[A-Za-z0-9_-]{11}$'),
 visibility text NOT NULL CHECK(visibility IN ('private','public')),
 pricing_kind text NOT NULL CHECK(pricing_kind IN ('free','paid')),
 price_minor bigint,
 currency text,
 version_label text NOT NULL CHECK(char_length(version_label) BETWEEN 1 AND 80),
 release_notes text NOT NULL CHECK(char_length(release_notes) BETWEEN 1 AND 6000),
 status text NOT NULL CHECK(status IN ('draft','published','suspended','deleted')),
 current_revision integer CHECK(current_revision>0),
 current_sha256 text CHECK(current_sha256 ~ '^[a-f0-9]{64}$'),
 current_bytes bigint CHECK(current_bytes BETWEEN 1 AND 282066944),
 current_format text CHECK(current_format IN ('html-v1','binary-v1')),
 CHECK(current_format IS NULL OR current_bytes<=CASE current_format WHEN 'html-v1' THEN 14680064 ELSE 282066944 END),
 current_object_key text CHECK(char_length(current_object_key) BETWEEN 1 AND 1024),
 current_object_version text CHECK(current_object_version IS NULL OR (current_object_version<>'null' AND octet_length(current_object_version) BETWEEN 1 AND 2048)),
 metadata_generation bigint NOT NULL DEFAULT 1 CHECK(metadata_generation BETWEEN 1 AND 9007199254740991),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 deleted_at timestamptz,
 UNIQUE(id,creator_account_id),
 CONSTRAINT offline_game_current_object_namespace CHECK(current_object_key IS NULL OR current_object_key ~
  ('^offline-game-marketplace/'||creator_account_id::text||'/'||id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CHECK((pricing_kind='free' AND price_minor IS NULL AND currency IS NULL)
  OR (pricing_kind='paid' AND price_minor IS NOT NULL AND price_minor BETWEEN 1 AND 9007199254740991
      AND currency IS NOT NULL AND currency='PHP')),
 CHECK(
  (status IN ('draft','deleted') AND current_revision IS NULL AND current_sha256 IS NULL
   AND current_bytes IS NULL AND current_format IS NULL AND current_object_key IS NULL AND current_object_version IS NULL)
  OR
  (status IN ('published','suspended') AND current_revision IS NOT NULL AND current_sha256 IS NOT NULL
   AND current_bytes IS NOT NULL AND current_format IS NOT NULL AND current_object_key IS NOT NULL
   AND current_object_version IS NOT NULL)
 ),
 CHECK((status='deleted')=(deleted_at IS NOT NULL))
);
CREATE INDEX offline_game_publication_creator ON studyverse_private.offline_game_publications(creator_account_id,id);

-- Historical metadata only: no historical runtime object reference.
CREATE TABLE studyverse_private.offline_game_revisions (
 publication_id uuid NOT NULL REFERENCES studyverse_private.offline_game_publications(id) ON DELETE RESTRICT,
 revision integer NOT NULL CHECK(revision>0),
 sha256 text NOT NULL CHECK(sha256 ~ '^[a-f0-9]{64}$'),
 byte_length bigint NOT NULL CHECK(byte_length BETWEEN 1 AND 282066944),
 format text NOT NULL CHECK(format IN ('html-v1','binary-v1')),
 CHECK(byte_length<=CASE format WHEN 'html-v1' THEN 14680064 ELSE 282066944 END),
 version_label text NOT NULL CHECK(char_length(version_label) BETWEEN 1 AND 80),
 release_notes text NOT NULL CHECK(char_length(release_notes) BETWEEN 1 AND 6000),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(publication_id,revision),
 UNIQUE(publication_id,revision,sha256,byte_length,format)
);
ALTER TABLE studyverse_private.offline_game_publications ADD CONSTRAINT offline_game_current_revision_fk
 FOREIGN KEY(id,current_revision,current_sha256,current_bytes,current_format)
 REFERENCES studyverse_private.offline_game_revisions(publication_id,revision,sha256,byte_length,format)
 DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE studyverse_private.offline_game_entitlements (
 account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 publication_id uuid NOT NULL REFERENCES studyverse_private.offline_game_publications(id) ON DELETE RESTRICT,
 origin text NOT NULL CHECK(origin IN ('creator','free','paid')),
 status text NOT NULL CHECK(status IN ('active','restricted','revoked')),
 source_reference text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(account_id,publication_id),
 CHECK(origin='creator' OR (source_reference IS NOT NULL AND char_length(source_reference) BETWEEN 1 AND 200))
);
CREATE INDEX offline_game_entitlement_publication ON studyverse_private.offline_game_entitlements(publication_id,account_id);

-- Immutable target pinned by account, publication, base revision, digest and size.
-- Reservations stay private and need coordinated shared quota integration before use.
CREATE TABLE studyverse_private.offline_game_transfers (
 id uuid PRIMARY KEY,
 account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 creator_account_id uuid NOT NULL,
 publication_id uuid NOT NULL,
 FOREIGN KEY(publication_id,creator_account_id)
 REFERENCES studyverse_private.offline_game_publications(id,creator_account_id) ON DELETE RESTRICT,
 operation text NOT NULL CHECK(operation IN ('publish','publish_update','install','update')),
 status text NOT NULL CHECK(status IN ('staging','paused','verifying','committing','cleanup','complete','failed','canceled')),
 expected_base_revision integer NOT NULL CHECK(expected_base_revision>=0),
 target_revision integer NOT NULL CHECK(target_revision>0),
 target_sha256 text NOT NULL CHECK(target_sha256 ~ '^[a-f0-9]{64}$'),
 target_bytes bigint NOT NULL CHECK(target_bytes BETWEEN 1 AND 282066944),
 target_format text NOT NULL CHECK(target_format IN ('html-v1','binary-v1')),
 CHECK(target_bytes<=CASE target_format WHEN 'html-v1' THEN 14680064 ELSE 282066944 END),
 acknowledged_bytes bigint NOT NULL DEFAULT 0,
 net_reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(net_reserved_bytes>=0),
 staged_reserved_bytes bigint NOT NULL DEFAULT 0 CHECK(staged_reserved_bytes>=0),
 idempotency_key text NOT NULL CHECK(char_length(idempotency_key) BETWEEN 1 AND 128),
 request_sha256 text NOT NULL CHECK(request_sha256 ~ '^[a-f0-9]{64}$'),
 base_metadata_generation bigint CHECK(base_metadata_generation BETWEEN 1 AND 9007199254740991),
 pending_payload jsonb,
 completed_object_version text CHECK(completed_object_version IS NULL OR (completed_object_version<>'null' AND octet_length(completed_object_version) BETWEEN 1 AND 2048)),
 staging_object_key text CHECK(char_length(staging_object_key) BETWEEN 1 AND 1024),
 provider_upload_id text CHECK(provider_upload_id IS NULL OR octet_length(provider_upload_id) BETWEEN 1 AND 2048),
 -- Observed exact-key cleanup completion, not permission to purge evidence.
 object_cleanup_confirmed_at timestamptz,
 -- Reserved representation for separately approved terminal compaction only.
 metadata_compacted_at timestamptz,
 CHECK(metadata_compacted_at IS NULL OR (operation IN ('publish','publish_update')
  AND status IN ('complete','failed','canceled') AND object_cleanup_confirmed_at IS NOT NULL
  AND metadata_compacted_at>=object_cleanup_confirmed_at AND pending_payload IS NULL
  AND net_reserved_bytes=0 AND staged_reserved_bytes=0)),
 CHECK(object_cleanup_confirmed_at IS NULL OR (operation IN ('publish','publish_update')
  AND status IN ('cleanup','complete','failed','canceled') AND net_reserved_bytes=0 AND staged_reserved_bytes=0)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 expires_at timestamptz NOT NULL,
 -- Maintenance retry scheduling only; never an authorization extension.
 expiry_retry_not_before timestamptz CHECK(expiry_retry_not_before IS NULL OR
  (isfinite(expiry_retry_not_before) AND expiry_retry_not_before>=created_at)),
 UNIQUE(account_id,idempotency_key),
 CHECK(acknowledged_bytes BETWEEN 0 AND target_bytes),
 CONSTRAINT offline_game_transfer_completion_evidence CHECK(
  (status NOT IN ('cleanup','complete') OR acknowledged_bytes=target_bytes)
  AND (operation IN ('install','update') OR status NOT IN ('verifying','committing','cleanup','complete')
   OR (provider_upload_id IS NOT NULL AND acknowledged_bytes=target_bytes))
  AND (operation IN ('install','update') OR status NOT IN ('cleanup','complete') OR completed_object_version IS NOT NULL)
  AND (operation IN ('publish','publish_update') OR status NOT IN ('verifying','committing','cleanup'))),
 CHECK(net_reserved_bytes<=staged_reserved_bytes AND staged_reserved_bytes<=target_bytes),
 -- Active uploads must account for the entire staged target; terminal
 -- transfers hand outstanding bytes to the current pointer or cleanup.
 CONSTRAINT offline_game_transfer_reservation_state CHECK(
  (operation IN ('publish','publish_update') AND status IN ('staging','paused','verifying','committing')
   AND staged_reserved_bytes=target_bytes AND (operation<>'publish' OR net_reserved_bytes=target_bytes))
  OR ((operation IN ('install','update') OR status IN ('cleanup','complete','failed','canceled'))
   AND net_reserved_bytes=0 AND staged_reserved_bytes=0)),
 CONSTRAINT offline_game_transfer_object_namespace CHECK(
  (operation IN ('publish','publish_update') AND staging_object_key IS NOT NULL
   AND staging_object_key='offline-game-marketplace/'||creator_account_id::text||'/'||publication_id::text||'/'||id::text)
  OR (operation IN ('install','update') AND staging_object_key IS NULL
   AND provider_upload_id IS NULL AND completed_object_version IS NULL)),
 CHECK(expires_at>created_at),
 CHECK((operation IN ('publish','publish_update') AND base_metadata_generation IS NOT NULL AND staging_object_key IS NOT NULL
  AND ((metadata_compacted_at IS NULL AND pending_payload IS NOT NULL AND jsonb_typeof(pending_payload)='object')
    OR (metadata_compacted_at IS NOT NULL AND pending_payload IS NULL)))
  OR (operation IN ('install','update') AND pending_payload IS NULL AND base_metadata_generation IS NULL
    AND staging_object_key IS NULL AND metadata_compacted_at IS NULL)),
 CHECK((operation='publish' AND account_id=creator_account_id AND expected_base_revision=0 AND target_revision=1)
    OR (operation='publish_update' AND account_id=creator_account_id
        AND expected_base_revision>0 AND target_revision::bigint=expected_base_revision::bigint+1)
    OR (operation='install' AND expected_base_revision=0 AND net_reserved_bytes=0 AND staged_reserved_bytes=0)
    OR (operation='update' AND expected_base_revision>0 AND target_revision>expected_base_revision AND net_reserved_bytes=0 AND staged_reserved_bytes=0))
);
CREATE INDEX offline_game_transfer_expiry ON studyverse_private.offline_game_transfers(status,expires_at);
CREATE INDEX offline_game_transfer_expiry_retry ON studyverse_private.offline_game_transfers(expiry_retry_not_before ASC NULLS FIRST,expires_at,id)
 WHERE status IN ('staging','paused','verifying');
CREATE INDEX offline_game_transfer_owner ON studyverse_private.offline_game_transfers(creator_account_id,status);
-- Requester-owned download admission must not scan another account's history.
CREATE INDEX offline_game_active_download_requester ON studyverse_private.offline_game_transfers(account_id)
 WHERE operation IN ('install','update') AND status IN ('staging','paused','verifying','committing');
CREATE INDEX offline_game_transfer_publication ON studyverse_private.offline_game_transfers(publication_id,creator_account_id);
-- Full uniqueness (NULLs remain distinct) is required for FK targets.
ALTER TABLE studyverse_private.offline_game_transfers
 ADD CONSTRAINT offline_game_transfer_object_key UNIQUE(staging_object_key),
 ADD CONSTRAINT offline_game_transfer_object_charge UNIQUE(staging_object_key,target_bytes),
 ADD CONSTRAINT offline_game_transfer_object_fingerprint UNIQUE(
  staging_object_key,target_revision,target_sha256,target_bytes,target_format,completed_object_version),
 ADD CONSTRAINT offline_game_transfer_receipt_owner UNIQUE(id,creator_account_id,publication_id);

-- The canonical key already binds creator/publication/transfer on both
-- sides. A published pointer must also match the originating upload's
-- complete fingerprint and exact immutable provider version. Defer the
-- check to transaction end, as for the existing current-revision FK.
ALTER TABLE studyverse_private.offline_game_publications ADD CONSTRAINT offline_game_current_upload_fk
 FOREIGN KEY(current_object_key,current_revision,current_sha256,current_bytes,current_format,current_object_version)
 REFERENCES studyverse_private.offline_game_transfers(
  staging_object_key,target_revision,target_sha256,target_bytes,target_format,completed_object_version)
 DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX offline_game_transfer_compaction_review ON studyverse_private.offline_game_transfers(account_id,object_cleanup_confirmed_at,id)
 WHERE object_cleanup_confirmed_at IS NOT NULL AND metadata_compacted_at IS NULL AND status IN ('complete','failed','canceled');
CREATE UNIQUE INDEX offline_game_active_publication_upload ON studyverse_private.offline_game_transfers(publication_id)
 WHERE operation IN ('publish','publish_update') AND status IN ('staging','paused','verifying','committing');

CREATE TABLE studyverse_private.offline_game_transfer_parts (
 transfer_id uuid NOT NULL REFERENCES studyverse_private.offline_game_transfers(id) ON DELETE CASCADE,
 part_number integer NOT NULL CHECK(part_number BETWEEN 1 AND 10000),
 start_byte bigint NOT NULL CHECK(start_byte>=0),
 byte_length bigint NOT NULL CHECK(byte_length>0),
 provider_etag text NOT NULL CHECK(octet_length(provider_etag) BETWEEN 1 AND 512),
 acknowledged_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(transfer_id,part_number),
 UNIQUE(transfer_id,start_byte)
);

-- Durable cleanup journal. Retain only until provider-confirmed deletion and
-- accounting reconciliation. Never keep a second permanent runtime version.
CREATE TABLE studyverse_private.offline_game_cleanup (
 id uuid PRIMARY KEY,
 creator_account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 publication_id uuid NOT NULL,
 FOREIGN KEY(publication_id,creator_account_id)
 REFERENCES studyverse_private.offline_game_publications(id,creator_account_id) ON DELETE RESTRICT,
 object_key text NOT NULL CHECK(char_length(object_key) BETWEEN 1 AND 1024),
 object_version text CHECK(object_version IS NULL OR (object_version<>'null' AND octet_length(object_version) BETWEEN 1 AND 2048)),
 multipart_upload_id text CHECK(multipart_upload_id IS NULL OR octet_length(multipart_upload_id) BETWEEN 1 AND 2048),
 transfer_id uuid REFERENCES studyverse_private.offline_game_transfers(id) ON DELETE SET NULL,
 object_bytes bigint NOT NULL CHECK(object_bytes BETWEEN 1 AND 282066944),
 CONSTRAINT offline_game_cleanup_object_namespace CHECK(object_key ~
  ('^offline-game-marketplace/'||creator_account_id::text||'/'||publication_id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 reason text NOT NULL CHECK(reason IN ('replaced','deleted','canceled','expired','invalid')),
 not_before timestamptz NOT NULL DEFAULT clock_timestamp(),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX offline_game_cleanup_due ON studyverse_private.offline_game_cleanup(not_before,id);
-- Support owner-meter and account-removal predicates.
CREATE INDEX offline_game_cleanup_owner ON studyverse_private.offline_game_cleanup(creator_account_id,id);
CREATE UNIQUE INDEX offline_game_cleanup_object_key ON studyverse_private.offline_game_cleanup(object_key);
CREATE INDEX offline_game_cleanup_transfer ON studyverse_private.offline_game_cleanup(transfer_id) WHERE transfer_id IS NOT NULL;

-- The object origin and optional receipt link are different identities:
-- replacement cleanup uses the old object's key and the new receipt ID.
-- The exact charge follows the old origin, never the new receipt's size.
ALTER TABLE studyverse_private.offline_game_cleanup
 ADD CONSTRAINT offline_game_cleanup_upload_fk FOREIGN KEY(object_key,object_bytes)
  REFERENCES studyverse_private.offline_game_transfers(staging_object_key,target_bytes) ON DELETE RESTRICT,
 ADD CONSTRAINT offline_game_cleanup_receipt_owner_fk FOREIGN KEY(transfer_id,creator_account_id,publication_id)
  REFERENCES studyverse_private.offline_game_transfers(id,creator_account_id,publication_id)
  DEFERRABLE INITIALLY DEFERRED;
-- The existing single-column SET NULL FK remains. The deferred composite
-- edge permits its intended unlink but rejects a cross-owner receipt link.

-- Durable absent-request fences. Never prune merely by age: a delayed
-- begin with the same key must remain rejected. Account logical metering
-- and retention policy must be reviewed before granting Worker access.
CREATE TABLE studyverse_private.offline_game_abandoned_requests (
 account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 idempotency_key text NOT NULL CHECK(idempotency_key ~ '^[A-Za-z0-9_-]{16,128}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(account_id,idempotency_key)
);

-- Provider mutation guard is independent of the physical PostgreSQL session.
-- Never steal an old guard based on wall-clock age. The provider does not
-- enforce our fencing token; unknown remote outcomes require operator review.
CREATE TABLE studyverse_private.offline_game_provider_operations (
 object_key text PRIMARY KEY,
 creator_account_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 token uuid NOT NULL UNIQUE,
 purpose text NOT NULL CHECK(purpose IN ('upload_part','complete_upload','cleanup')),
 state text NOT NULL CHECK(state IN ('held','mutating','uncertain')),
 mutation text CHECK(mutation IN ('multipart_create','part_upload','multipart_complete','multipart_abort','version_delete')),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 updated_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CONSTRAINT offline_game_guard_object_namespace CHECK(object_key ~
  ('^offline-game-marketplace/'||creator_account_id::text||'/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')),
 CHECK((state='held' AND mutation IS NULL) OR (state IN ('mutating','uncertain') AND mutation IS NOT NULL)),
 CONSTRAINT offline_game_guard_mutation_purpose CHECK(mutation IS NULL
  OR (purpose='upload_part' AND mutation IN ('multipart_create','part_upload'))
  OR (purpose='complete_upload' AND mutation='multipart_complete')
  OR (purpose='cleanup' AND mutation IN ('multipart_abort','version_delete')))
);
CREATE INDEX offline_game_provider_operations_owner ON studyverse_private.offline_game_provider_operations(creator_account_id,updated_at);
-- A retained guard may outlive its cleanup row, so bind it to the durable
-- upload origin, not to the cleanup journal. Retention must respect it.
ALTER TABLE studyverse_private.offline_game_provider_operations ADD CONSTRAINT offline_game_guard_upload_fk
 FOREIGN KEY(object_key) REFERENCES studyverse_private.offline_game_transfers(staging_object_key) ON DELETE RESTRICT;

-- Maintenance transition protection candidate. No role/grant/policy is
-- installed. These structural checks are necessary, not sufficient:
-- SQL cannot verify provider absence, worker token possession or owner locks.
-- Keep normal runtime writers unchanged; reject indirect maintenance writes
-- as well (the session identity remains visible in definer functions).
CREATE FUNCTION studyverse_private.offline_game_maintenance_transition_guard()
RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER
SET search_path=pg_catalog
AS $guard$
BEGIN
 IF TG_TABLE_SCHEMA<>'studyverse_private' THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Unexpected marketplace maintenance relation';
 END IF;
 IF TG_TABLE_NAME='offline_game_publications' AND TG_OP='UPDATE' THEN
  IF OLD.status='draft' AND NEW.status='deleted'
   AND OLD.current_object_key IS NULL AND NEW.deleted_at IS NOT NULL
   AND isfinite(NEW.deleted_at) AND NEW.deleted_at>=OLD.created_at AND NEW.deleted_at<=clock_timestamp()
   AND isfinite(NEW.updated_at) AND NEW.updated_at>=OLD.updated_at AND NEW.updated_at<=clock_timestamp()
   AND (to_jsonb(NEW)-ARRAY['status','deleted_at','updated_at'])=
       (to_jsonb(OLD)-ARRAY['status','deleted_at','updated_at'])
   AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
     JOIN studyverse_private.offline_game_cleanup c ON c.transfer_id=s.id
     WHERE s.publication_id=OLD.id AND s.account_id=OLD.creator_account_id
      AND s.creator_account_id=OLD.creator_account_id AND s.operation='publish'
      AND s.status IN ('staging','paused','verifying') AND s.expires_at<=clock_timestamp()
      AND c.creator_account_id=OLD.creator_account_id AND c.publication_id=OLD.id
      AND c.object_key=s.staging_object_key)
  THEN RETURN NEW; END IF;
 ELSIF TG_TABLE_NAME='offline_game_transfers' AND TG_OP='UPDATE' THEN
  -- Only a due nonterminal receipt may acquire a bounded retry delay.
  -- No other receipt or authorization field may change with it.
  IF NEW.expiry_retry_not_before IS DISTINCT FROM OLD.expiry_retry_not_before THEN
   IF (to_jsonb(NEW)-'expiry_retry_not_before')=(to_jsonb(OLD)-'expiry_retry_not_before')
    AND OLD.status IN ('staging','paused','verifying')
    AND (OLD.expiry_retry_not_before IS NULL OR OLD.expiry_retry_not_before<=clock_timestamp())
    AND NEW.expiry_retry_not_before IS NOT NULL AND isfinite(NEW.expiry_retry_not_before)
    AND NEW.expiry_retry_not_before>clock_timestamp()
    AND NEW.expiry_retry_not_before<=clock_timestamp()+interval '31 minutes'
    AND (OLD.expires_at<=clock_timestamp() OR (OLD.operation IN ('install','update') AND EXISTS(
     SELECT 1 FROM studyverse_private.offline_game_publications p WHERE p.id=OLD.publication_id AND p.status='deleted')))
   THEN RETURN NEW; END IF;
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace expiry retry denied';
  END IF;
  IF (to_jsonb(NEW)-ARRAY['status','net_reserved_bytes','staged_reserved_bytes','updated_at','object_cleanup_confirmed_at'])
     IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','net_reserved_bytes','staged_reserved_bytes','updated_at','object_cleanup_confirmed_at'])
   OR NOT isfinite(NEW.updated_at) OR NEW.updated_at<OLD.updated_at OR NEW.updated_at>clock_timestamp()
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace maintenance transfer fields are immutable'; END IF;
  IF OLD.status IN ('staging','paused','verifying')
   AND NEW.net_reserved_bytes=0 AND NEW.staged_reserved_bytes=0
   AND NEW.object_cleanup_confirmed_at IS NOT DISTINCT FROM OLD.object_cleanup_confirmed_at
   AND (
    (OLD.operation IN ('publish','publish_update') AND OLD.account_id=OLD.creator_account_id
      AND NEW.status='failed' AND OLD.expires_at<=clock_timestamp()
      AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
       WHERE c.transfer_id=OLD.id AND c.creator_account_id=OLD.creator_account_id
        AND c.publication_id=OLD.publication_id AND c.object_key=OLD.staging_object_key))
    OR (OLD.operation IN ('install','update') AND (
      (NEW.status='canceled' AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p
       WHERE p.id=OLD.publication_id AND p.creator_account_id=OLD.creator_account_id AND p.status='deleted'))
      OR (NEW.status='failed' AND OLD.expires_at<=clock_timestamp())))
   ) THEN RETURN NEW;
  ELSIF OLD.status='cleanup' AND NEW.status='complete'
   AND OLD.operation IN ('publish','publish_update') AND OLD.account_id=OLD.creator_account_id
   AND NEW.net_reserved_bytes=OLD.net_reserved_bytes AND NEW.staged_reserved_bytes=OLD.staged_reserved_bytes
   AND NEW.net_reserved_bytes=0 AND NEW.staged_reserved_bytes=0
   AND NEW.object_cleanup_confirmed_at IS NOT DISTINCT FROM OLD.object_cleanup_confirmed_at
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.transfer_id=OLD.id)
  THEN RETURN NEW;
  ELSIF OLD.status IN ('cleanup','complete','failed','canceled')
   AND OLD.operation IN ('publish','publish_update') AND OLD.account_id=OLD.creator_account_id
   AND OLD.metadata_compacted_at IS NULL AND NEW.status=OLD.status
   AND OLD.net_reserved_bytes=0 AND OLD.staged_reserved_bytes=0
   AND NEW.net_reserved_bytes=0 AND NEW.staged_reserved_bytes=0 AND NEW.updated_at=OLD.updated_at
   AND NEW.object_cleanup_confirmed_at IS NOT NULL AND isfinite(NEW.object_cleanup_confirmed_at)
   AND NEW.object_cleanup_confirmed_at>=OLD.created_at AND NEW.object_cleanup_confirmed_at<=clock_timestamp()
   AND (OLD.object_cleanup_confirmed_at IS NULL OR NEW.object_cleanup_confirmed_at=OLD.object_cleanup_confirmed_at)
   AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g
     WHERE g.object_key=OLD.staging_object_key AND g.purpose='cleanup' AND g.state='held')
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=OLD.staging_object_key)
   AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p WHERE p.current_object_key=OLD.staging_object_key)
  THEN RETURN NEW; END IF;
 ELSIF TG_TABLE_NAME='offline_game_cleanup' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.reason='expired' AND NEW.transfer_id IS NOT NULL
    AND isfinite(NEW.not_before) AND NEW.not_before>=clock_timestamp()
    AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
     WHERE s.id=NEW.transfer_id AND s.account_id=NEW.creator_account_id
      AND s.creator_account_id=NEW.creator_account_id AND s.publication_id=NEW.publication_id
      AND s.operation IN ('publish','publish_update') AND s.status IN ('staging','paused','verifying')
      AND s.expires_at<=clock_timestamp() AND s.staging_object_key=NEW.object_key
      AND NEW.object_key=('offline-game-marketplace/'||s.creator_account_id::text||'/'||s.publication_id::text||'/'||s.id::text)
      AND s.target_bytes=NEW.object_bytes
      AND s.completed_object_version IS NOT DISTINCT FROM NEW.object_version
      AND s.provider_upload_id IS NOT DISTINCT FROM NEW.multipart_upload_id)
    AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=NEW.object_key)
   THEN RETURN NEW; END IF;
  ELSIF TG_OP='UPDATE' THEN
   IF (to_jsonb(NEW)-'not_before')=(to_jsonb(OLD)-'not_before')
    AND isfinite(NEW.not_before) AND NEW.not_before>=OLD.not_before
   THEN RETURN NEW; END IF;
  ELSIF TG_OP='DELETE' THEN
   IF OLD.not_before<=clock_timestamp()
    AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g
     WHERE g.object_key=OLD.object_key AND g.purpose='cleanup' AND g.state='held')
    AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p WHERE p.current_object_key=OLD.object_key)
    AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s WHERE s.staging_object_key=OLD.object_key
      AND s.status IN ('staging','paused','verifying','committing'))
   THEN RETURN OLD; END IF;
  END IF;
 ELSIF TG_TABLE_NAME='offline_game_provider_operations' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.purpose='cleanup' AND NEW.state='held' AND NEW.mutation IS NULL
    AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
     WHERE c.object_key=NEW.object_key AND c.creator_account_id=NEW.creator_account_id
      AND c.not_before<=clock_timestamp())
   THEN RETURN NEW; END IF;
  ELSIF TG_OP='UPDATE' THEN
   IF OLD.purpose='cleanup'
    AND (to_jsonb(NEW)-ARRAY['state','mutation','updated_at'])=(to_jsonb(OLD)-ARRAY['state','mutation','updated_at'])
    AND isfinite(NEW.updated_at) AND NEW.updated_at>=OLD.updated_at AND NEW.updated_at<=clock_timestamp()
    AND ((OLD.state='held' AND NEW.state='mutating' AND NEW.mutation IN ('multipart_abort','version_delete'))
      OR (OLD.state='mutating' AND OLD.mutation IN ('multipart_abort','version_delete')
       AND ((NEW.state='held' AND NEW.mutation IS NULL)
        OR (NEW.state='uncertain' AND NEW.mutation=OLD.mutation))))
   THEN RETURN NEW; END IF;
  ELSIF TG_OP='DELETE' THEN
   IF OLD.purpose='cleanup' AND OLD.state='held' AND OLD.mutation IS NULL THEN RETURN OLD; END IF;
  END IF;
 END IF;
 RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace maintenance transition denied';
END;
$guard$;
REVOKE ALL ON FUNCTION studyverse_private.offline_game_maintenance_transition_guard() FROM PUBLIC,anon,authenticated,service_role,authenticator,studyverse_worker,studyverse_runtime,studyverse_catalog_reader;

DO $maintenance_guard$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY['offline_game_publications','offline_game_transfers',
  'offline_game_cleanup','offline_game_provider_operations','offline_game_revisions',
  'offline_game_entitlements','offline_game_transfer_parts','offline_game_abandoned_requests']
 LOOP
  EXECUTE format('CREATE TRIGGER offline_game_maintenance_transition BEFORE INSERT OR UPDATE OR DELETE ON studyverse_private.%I FOR EACH ROW WHEN (CURRENT_USER = ''studyverse_game_maintenance''::name OR SESSION_USER = ''studyverse_game_maintenance''::name) EXECUTE FUNCTION studyverse_private.offline_game_maintenance_transition_guard()',relation_name);
  EXECUTE format('ALTER TABLE studyverse_private.%I ENABLE ALWAYS TRIGGER offline_game_maintenance_transition',relation_name);
 END LOOP;
END;
$maintenance_guard$;

-- Preserve direct and inherited owner attribution and lifecycle evidence.
-- Ordinary deletion of retained history remains closed pending retention review.
CREATE FUNCTION studyverse_private.offline_game_accounting_identity_guard()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog
AS $identity$
DECLARE identity_columns text[]; column_name text; before_row jsonb; after_row jsonb;
BEGIN
 identity_columns:=CASE TG_TABLE_NAME
  WHEN 'offline_game_publications' THEN ARRAY['id','creator_account_id']
  WHEN 'offline_game_revisions' THEN ARRAY['publication_id','revision']
  WHEN 'offline_game_entitlements' THEN ARRAY['account_id','publication_id']
  WHEN 'offline_game_transfers' THEN ARRAY['id','account_id','creator_account_id','publication_id',
   'operation','expected_base_revision','target_revision','target_sha256','target_bytes','target_format',
   'idempotency_key','request_sha256','base_metadata_generation','staging_object_key','created_at','expires_at',
   'pending_payload','metadata_compacted_at']
  WHEN 'offline_game_transfer_parts' THEN ARRAY['transfer_id','part_number','start_byte','byte_length']
  WHEN 'offline_game_cleanup' THEN ARRAY['id','creator_account_id','publication_id','object_key','object_version','multipart_upload_id','object_bytes','reason','created_at']
  WHEN 'offline_game_abandoned_requests' THEN ARRAY['account_id','idempotency_key']
  WHEN 'offline_game_provider_operations' THEN ARRAY['object_key','creator_account_id','token','purpose','created_at']
  ELSE NULL END;
 IF TG_TABLE_SCHEMA<>'studyverse_private' OR identity_columns IS NULL THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace identity guard context denied';
 END IF;
 IF TG_OP='INSERT' THEN
  IF TG_TABLE_NAME='offline_game_publications' THEN
   IF NEW.status<>'draft' OR NEW.metadata_generation<>1 THEN
    RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace initial publication state denied'; END IF;
  ELSIF TG_TABLE_NAME='offline_game_transfers' THEN
   IF NEW.status<>'staging' OR NEW.acknowledged_bytes<>0
    OR NEW.provider_upload_id IS NOT NULL OR NEW.completed_object_version IS NOT NULL
    OR NEW.object_cleanup_confirmed_at IS NOT NULL OR NEW.metadata_compacted_at IS NOT NULL
    OR NEW.expiry_retry_not_before IS NOT NULL
    OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_abandoned_requests b
     WHERE b.account_id=NEW.account_id AND b.idempotency_key=NEW.idempotency_key)
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace initial transfer state denied'; END IF;
  ELSIF TG_TABLE_NAME='offline_game_abandoned_requests' THEN
   IF EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
    WHERE s.account_id=NEW.account_id AND s.idempotency_key=NEW.idempotency_key)
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace request already has a receipt'; END IF;
  ELSIF TG_TABLE_NAME='offline_game_transfer_parts' THEN
   IF NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
    WHERE s.id=NEW.transfer_id AND s.operation IN ('publish','publish_update')
     AND s.status='staging' AND s.provider_upload_id IS NOT NULL
     AND s.expires_at>clock_timestamp() AND s.metadata_compacted_at IS NULL
     AND isfinite(NEW.acknowledged_at) AND NEW.acknowledged_at<=clock_timestamp()
     AND NEW.start_byte=(NEW.part_number-1)*8388608::bigint
     AND NEW.start_byte<s.target_bytes AND NEW.start_byte<=s.acknowledged_bytes
     AND NEW.byte_length=least(8388608::bigint,s.target_bytes-NEW.start_byte))
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace part admission denied'; END IF;
  ELSIF TG_TABLE_NAME='offline_game_provider_operations' THEN
   IF NEW.state<>'held' OR NEW.mutation IS NOT NULL
    OR NOT (
     (NEW.purpose IN ('upload_part','complete_upload') AND EXISTS(
      SELECT 1 FROM studyverse_private.offline_game_transfers s
      WHERE s.staging_object_key=NEW.object_key AND s.creator_account_id=NEW.creator_account_id
       AND s.operation IN ('publish','publish_update')
       AND s.expires_at>clock_timestamp() AND s.object_cleanup_confirmed_at IS NULL
       AND s.metadata_compacted_at IS NULL
       AND (s.status='staging' OR (NEW.purpose='complete_upload' AND s.status='verifying'))))
     OR (NEW.purpose='cleanup' AND EXISTS(
      SELECT 1 FROM studyverse_private.offline_game_cleanup c
      WHERE c.object_key=NEW.object_key AND c.creator_account_id=NEW.creator_account_id
       AND c.not_before<=clock_timestamp())))
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace guard admission denied'; END IF;
  END IF;
  RETURN NEW;
 ELSIF TG_OP='DELETE' THEN
  IF TG_TABLE_NAME='offline_game_provider_operations' THEN
   IF OLD.state='held' AND OLD.mutation IS NULL THEN RETURN OLD; END IF;
  ELSIF TG_TABLE_NAME='offline_game_cleanup' THEN
   -- Only the dedicated maintenance identity may discharge the journal.
   -- Its separate transition guard and exact confirmation transaction also apply.
   IF current_user='studyverse_game_maintenance' AND session_user=current_user
    AND OLD.not_before<=clock_timestamp()
    AND EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g
     WHERE g.object_key=OLD.object_key AND g.purpose='cleanup' AND g.state='held')
    AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p
     WHERE p.current_object_key=OLD.object_key)
    AND NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
     WHERE s.staging_object_key=OLD.object_key AND s.status IN ('staging','paused','verifying','committing'))
   THEN RETURN OLD; END IF;
  END IF;
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace record deletion requires approved reconciliation or retention';
 ELSIF TG_OP<>'UPDATE' THEN
  RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace identity guard context denied';
 END IF;
 before_row:=to_jsonb(OLD); after_row:=to_jsonb(NEW);
 FOREACH column_name IN ARRAY identity_columns LOOP
  IF NOT (before_row ? column_name AND after_row ? column_name)
   OR (before_row->column_name) IS DISTINCT FROM (after_row->column_name) THEN
   RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace accounting identity is immutable';
  END IF;
 END LOOP;
 IF TG_TABLE_NAME='offline_game_transfer_parts' THEN
  -- Provider ETags can change during a legitimate retry of the same part.
  -- Once verification starts, retained part evidence cannot be rewritten.
  IF after_row IS DISTINCT FROM before_row AND (
   NOT isfinite(NEW.acknowledged_at) OR NEW.acknowledged_at<OLD.acknowledged_at
   OR NEW.acknowledged_at>clock_timestamp()
   OR NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_transfers s
    WHERE s.id=OLD.transfer_id AND s.operation IN ('publish','publish_update')
     AND s.status='staging' AND s.provider_upload_id IS NOT NULL
     AND s.expires_at>clock_timestamp() AND s.metadata_compacted_at IS NULL))
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace retained part evidence is immutable'; END IF;
 ELSIF TG_TABLE_NAME='offline_game_transfers' THEN
  IF NEW.expiry_retry_not_before IS DISTINCT FROM OLD.expiry_retry_not_before
   AND NOT (current_user='studyverse_game_maintenance' AND session_user=current_user)
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace expiry retry requires maintenance'; END IF;
  -- Keep provider observations and acknowledged bytes monotonic. A retry
  -- can repeat a reference but cannot replace it or reopen a terminal row.
  IF NEW.acknowledged_bytes<OLD.acknowledged_bytes
   OR (OLD.provider_upload_id IS NOT NULL AND NEW.provider_upload_id IS DISTINCT FROM OLD.provider_upload_id)
   OR (OLD.completed_object_version IS NOT NULL AND NEW.completed_object_version IS DISTINCT FROM OLD.completed_object_version)
   OR (NEW.provider_upload_id IS DISTINCT FROM OLD.provider_upload_id AND OLD.status<>'staging')
   OR (NEW.completed_object_version IS DISTINCT FROM OLD.completed_object_version AND OLD.status<>'verifying')
   OR (OLD.object_cleanup_confirmed_at IS NOT NULL AND NEW.object_cleanup_confirmed_at IS DISTINCT FROM OLD.object_cleanup_confirmed_at)
  THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace transfer evidence is immutable'; END IF;

  IF NEW.status IS DISTINCT FROM OLD.status THEN
   IF OLD.operation IN ('publish','publish_update') THEN
    IF NOT (
     (OLD.status='staging' AND NEW.status IN ('paused','verifying','failed','canceled'))
     OR (OLD.status='paused' AND NEW.status IN ('staging','failed','canceled'))
     OR (OLD.status='verifying' AND NEW.status IN ('committing','cleanup','complete','failed','canceled'))
     OR (OLD.status='committing' AND NEW.status IN ('cleanup','complete','failed','canceled'))
     OR (OLD.status='cleanup' AND NEW.status='complete'))
    THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace upload transition denied'; END IF;

    -- Releasing an active upload reservation requires its journal or the
    -- newly committed pointer. Replacement cleanup refers to the old key.
    IF OLD.status IN ('staging','paused','verifying','committing') AND NEW.status IN ('failed','canceled') THEN
     IF NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c
      WHERE c.object_key=OLD.staging_object_key AND c.transfer_id=OLD.id
       AND c.creator_account_id=OLD.creator_account_id AND c.publication_id=OLD.publication_id)
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p WHERE p.current_object_key=OLD.staging_object_key)
     THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace upload cleanup handoff missing'; END IF;
    ELSIF OLD.status IN ('verifying','committing') AND NEW.status IN ('complete','cleanup') THEN
     IF NEW.acknowledged_bytes<>NEW.target_bytes OR NEW.completed_object_version IS NULL
      OR NEW.object_cleanup_confirmed_at IS NOT NULL OR NEW.metadata_compacted_at IS NOT NULL
      OR NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p
       WHERE p.id=NEW.publication_id AND p.creator_account_id=NEW.creator_account_id
        AND p.status='published' AND p.current_object_key=NEW.staging_object_key)
      OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=NEW.staging_object_key)
      OR ((NEW.status='cleanup') IS DISTINCT FROM EXISTS(
       SELECT 1 FROM studyverse_private.offline_game_cleanup c
       WHERE c.transfer_id=NEW.id AND c.creator_account_id=NEW.creator_account_id AND c.publication_id=NEW.publication_id))
     THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace publication handoff missing'; END IF;
    ELSIF OLD.status='cleanup' AND NEW.status='complete' AND EXISTS(
     SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.transfer_id=OLD.id)
    THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace cleanup still pending'; END IF;
   ELSE
    IF NOT ((OLD.status='staging' AND NEW.status IN ('paused','complete','failed','canceled'))
     OR (OLD.status='paused' AND NEW.status IN ('staging','complete','failed','canceled')))
    THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace download transition denied'; END IF;
   END IF;
  END IF;

  -- Confirmation is durable evidence; only a held cleanup guard with no
  -- remaining journal/current reference may accompany the first timestamp.
  IF OLD.object_cleanup_confirmed_at IS NULL AND NEW.object_cleanup_confirmed_at IS NOT NULL THEN
   IF NOT EXISTS(SELECT 1 FROM studyverse_private.offline_game_provider_operations g
    WHERE g.object_key=OLD.staging_object_key AND g.purpose='cleanup' AND g.state='held')
    OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_cleanup c WHERE c.object_key=OLD.staging_object_key)
    OR EXISTS(SELECT 1 FROM studyverse_private.offline_game_publications p WHERE p.current_object_key=OLD.staging_object_key)
   THEN RAISE EXCEPTION USING ERRCODE='42501',MESSAGE='Marketplace cleanup confirmation denied'; END IF;
  END IF;
 END IF;
 RETURN NEW;
END;
$identity$;
REVOKE ALL ON FUNCTION studyverse_private.offline_game_accounting_identity_guard()
 FROM PUBLIC,anon,authenticated,service_role,authenticator,studyverse_worker,studyverse_runtime,studyverse_catalog_reader;
DO $accounting_identity$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY['offline_game_publications','offline_game_revisions',
  'offline_game_entitlements','offline_game_transfers','offline_game_transfer_parts',
  'offline_game_cleanup','offline_game_abandoned_requests','offline_game_provider_operations']
 LOOP
  EXECUTE format('CREATE TRIGGER offline_game_accounting_identity BEFORE INSERT OR UPDATE OR DELETE ON studyverse_private.%I FOR EACH ROW EXECUTE FUNCTION studyverse_private.offline_game_accounting_identity_guard()',relation_name);
  EXECUTE format('ALTER TABLE studyverse_private.%I ENABLE ALWAYS TRIGGER offline_game_accounting_identity',relation_name);
 END LOOP;
END;
$accounting_identity$;

-- Deny-only foundation; no client/API access and no Worker activation.
DO $deny$
DECLARE table_name text;
BEGIN
 FOREACH table_name IN ARRAY ARRAY[
  'offline_game_publications','offline_game_revisions','offline_game_entitlements',
  'offline_game_transfers','offline_game_transfer_parts','offline_game_cleanup','offline_game_abandoned_requests','offline_game_provider_operations'
 ] LOOP
  EXECUTE format('ALTER TABLE studyverse_private.%I ENABLE ROW LEVEL SECURITY',table_name);
  EXECUTE format('REVOKE ALL ON TABLE studyverse_private.%I FROM PUBLIC, anon, authenticated, service_role, authenticator, studyverse_worker, studyverse_runtime, studyverse_catalog_reader',table_name);
 END LOOP;
END $deny$;

COMMIT;
