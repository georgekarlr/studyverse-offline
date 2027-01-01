import type { Database } from 'sql.js';

export interface Migration {
  id: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    id: '001_initial_schema',
    sql: `
      PRAGMA foreign_keys = ON;

      CREATE TABLE IF NOT EXISTS schema_migrations (
        id TEXT PRIMARY KEY,
        applied_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS study_sets (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        subject TEXT NOT NULL DEFAULT 'General',
        tags_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        last_studied_at TEXT
      );

      CREATE TABLE IF NOT EXISTS study_items (
        id TEXT PRIMARY KEY,
        study_set_id TEXT NOT NULL,
        position INTEGER NOT NULL,
        item_type TEXT NOT NULL,
        data_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        FOREIGN KEY (study_set_id) REFERENCES study_sets(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_study_items_set_pos
        ON study_items(study_set_id, position);

      CREATE TABLE IF NOT EXISTS item_revisions (
        id TEXT PRIMARY KEY,
        study_item_id TEXT NOT NULL,
        study_set_id TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_item_revisions_item
        ON item_revisions(study_item_id, created_at);

      CREATE TABLE IF NOT EXISTS study_sessions (
        id TEXT PRIMARY KEY,
        study_set_id TEXT NOT NULL,
        mode TEXT NOT NULL,
        total_items INTEGER NOT NULL,
        completed_items INTEGER NOT NULL DEFAULT 0,
        correct_items INTEGER NOT NULL DEFAULT 0,
        average_score REAL NOT NULL DEFAULT 0,
        started_at TEXT NOT NULL,
        completed_at TEXT
      );

      CREATE TABLE IF NOT EXISTS study_attempts (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        study_set_id TEXT NOT NULL,
        study_item_id TEXT NOT NULL,
        item_type TEXT NOT NULL,
        strategy TEXT NOT NULL,
        user_response_json TEXT NOT NULL,
        is_correct INTEGER NOT NULL,
        is_completion_only INTEGER NOT NULL,
        score REAL NOT NULL,
        needs_review INTEGER NOT NULL,
        attempted_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_study_attempts_set_item
        ON study_attempts(study_set_id, study_item_id, attempted_at);

      CREATE TABLE IF NOT EXISTS game_sessions (
        id TEXT PRIMARY KEY,
        study_set_id TEXT NOT NULL,
        game_id TEXT NOT NULL,
        difficulty TEXT NOT NULL,
        timed INTEGER NOT NULL,
        duration_seconds REAL NOT NULL,
        score REAL NOT NULL,
        max_score REAL NOT NULL,
        accuracy REAL NOT NULL,
        started_at TEXT NOT NULL,
        completed_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS game_results (
        id TEXT PRIMARY KEY,
        game_session_id TEXT NOT NULL,
        study_set_id TEXT NOT NULL,
        game_id TEXT NOT NULL,
        high_score REAL NOT NULL,
        best_accuracy REAL NOT NULL,
        plays_count INTEGER NOT NULL DEFAULT 1,
        last_played_at TEXT NOT NULL
      );

      CREATE UNIQUE INDEX IF NOT EXISTS idx_game_results_set_game
        ON game_results(study_set_id, game_id);

      CREATE TABLE IF NOT EXISTS user_preferences (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        theme TEXT NOT NULL DEFAULT 'dark',
        sound_enabled INTEGER NOT NULL DEFAULT 1,
        reduced_motion INTEGER NOT NULL DEFAULT 0,
        default_timer_enabled INTEGER NOT NULL DEFAULT 0,
        default_timer_seconds INTEGER NOT NULL DEFAULT 120
      );
    `,
  },
  {
    id: '002_seed_default_preferences',
    sql: `
      INSERT OR IGNORE INTO user_preferences (
        id, theme, sound_enabled, reduced_motion, default_timer_enabled, default_timer_seconds
      ) VALUES (1, 'dark', 1, 0, 0, 120);
    `,
  },
  {
    id: '003_game_modules_registry',
    sql: `
      CREATE TABLE IF NOT EXISTS game_modules (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        bundle_name TEXT,
        description TEXT NOT NULL DEFAULT '',
        supported_types_json TEXT NOT NULL,
        installed INTEGER NOT NULL DEFAULT 1,
        is_builtin INTEGER NOT NULL DEFAULT 0,
        source_code TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '004_game_module_framework',
    sql: `
      ALTER TABLE game_modules ADD COLUMN framework TEXT NOT NULL DEFAULT 'vanilla';
    `,
  },
  {
    id: '005_game_module_files',
    sql: `
      ALTER TABLE game_modules ADD COLUMN files_json TEXT;
      ALTER TABLE game_modules ADD COLUMN entry_file TEXT;
    `,
  },
  {
    id: '006_game_module_compiled_app',
    sql: `
      ALTER TABLE game_modules ADD COLUMN is_compiled_app INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE game_modules ADD COLUMN compiled_html TEXT;
    `,
  },
  {
    id: '007_game_module_github_source',
    sql: `
      ALTER TABLE game_modules ADD COLUMN github_repo TEXT;
      ALTER TABLE game_modules ADD COLUMN github_branch TEXT;
      ALTER TABLE game_modules ADD COLUMN github_path TEXT;
      ALTER TABLE game_modules ADD COLUMN github_synced_at TEXT;
    `,
  },
  {
    id: '008_remove_github_source_associations',
    sql: `UPDATE game_modules SET github_repo = NULL, github_branch = NULL, github_path = NULL, github_synced_at = NULL;`,
  },
  {
    id: '009_portable_game_packages',
    sql: `ALTER TABLE game_modules ADD COLUMN portable_package TEXT;`,
  },
  {
    id: '010_game_integration_type',
    sql: `ALTER TABLE game_modules ADD COLUMN game_type TEXT NOT NULL DEFAULT 'standard_study';`,
  },
  {
    id: '011_game_asset_references',
    sql: `CREATE TABLE IF NOT EXISTS game_asset_refs (
      module_id TEXT PRIMARY KEY REFERENCES game_modules(id) ON DELETE RESTRICT,
      revision TEXT NOT NULL
    );`,
  },
  {
    id: '012_game_saves',
    sql: `
      ALTER TABLE game_modules ADD COLUMN state_version INTEGER NOT NULL DEFAULT 1;

      CREATE TABLE IF NOT EXISTS game_saves (
        module_id TEXT PRIMARY KEY REFERENCES game_modules(id) ON DELETE RESTRICT,
        game_type TEXT NOT NULL CHECK (game_type IN ('study_adventure', 'independent')),
        state_version INTEGER NOT NULL CHECK (state_version > 0),
        revision INTEGER NOT NULL CHECK (revision > 0),
        state_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `,
  },
  {
    id: '013_activity_completion_receipts',
    sql: `
      CREATE TABLE IF NOT EXISTS activity_completion_receipts (
        activity_id TEXT PRIMARY KEY,
        module_id TEXT NOT NULL REFERENCES game_modules(id) ON DELETE RESTRICT,
        game_type TEXT NOT NULL CHECK (game_type = 'study_adventure'),
        completion_fingerprint TEXT NOT NULL,
        session_id TEXT NOT NULL,
        receipt_json TEXT NOT NULL,
        created_at TEXT NOT NULL,
        acknowledged_at TEXT
      );

      CREATE INDEX IF NOT EXISTS idx_activity_receipts_module_ack
        ON activity_completion_receipts(module_id, acknowledged_at, created_at);
    `,
  },
  {
    id: '014_session_requirements',
    sql: `
      ALTER TABLE game_modules ADD COLUMN session_requirements_json TEXT;
    `,
  },
  {
    id: '015_universal_asset_manifests_and_journal',
    sql: `
      CREATE TABLE IF NOT EXISTS project_asset_manifests (
        module_id TEXT PRIMARY KEY REFERENCES game_modules(id) ON DELETE CASCADE,
        revision TEXT NOT NULL,
        manifest_json TEXT NOT NULL,
        total_bytes INTEGER NOT NULL DEFAULT 0,
        file_count INTEGER NOT NULL DEFAULT 0,
        storage_backend TEXT NOT NULL DEFAULT 'indexeddb',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS asset_migration_journal (
        id TEXT PRIMARY KEY,
        module_id TEXT NOT NULL,
        source_revision TEXT,
        target_revision TEXT NOT NULL,
        state TEXT NOT NULL CHECK (state IN ('staging', 'verified', 'committed', 'rolled_back', 'failed')),
        staged_digests_json TEXT NOT NULL DEFAULT '[]',
        grace_until TEXT,
        error_text TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_asset_migration_journal_state
        ON asset_migration_journal(state, updated_at);
    `,
  },
  {
    id: '016_study_completion_idempotency',
    sql: `
      ALTER TABLE study_sessions ADD COLUMN completion_id TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_study_sessions_completion_id
        ON study_sessions(completion_id) WHERE completion_id IS NOT NULL;
    `,
  },
  {
    id: '017_managed_marketplace_namespace',
    sql: `
      CREATE TABLE IF NOT EXISTS marketplace_metadata_cache (
        account_id TEXT NOT NULL,
        kind TEXT NOT NULL CHECK(kind IN ('owned','publications')),
        generation TEXT NOT NULL,
        fetched_at TEXT NOT NULL,
        items_json TEXT NOT NULL,
        PRIMARY KEY(account_id,kind)
      );
      CREATE TABLE IF NOT EXISTS marketplace_local_transfers (
        session_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        publication_id TEXT NOT NULL,
        target_json TEXT NOT NULL,
        expected_install_generation TEXT,
        expires_at TEXT NOT NULL,
        state TEXT NOT NULL CHECK(state IN ('staging','installed','retired')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        cleaned_at TEXT
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_marketplace_active_download
        ON marketplace_local_transfers(account_id,publication_id) WHERE state='staging';
      CREATE TABLE IF NOT EXISTS marketplace_installations (
        account_id TEXT NOT NULL,
        publication_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('standard_study','study_session','study_adventure','independent')),
        revision INTEGER NOT NULL CHECK(revision>0),
        sha256 TEXT NOT NULL CHECK(length(sha256)=64),
        byte_length INTEGER NOT NULL CHECK(byte_length>0),
        generation TEXT NOT NULL UNIQUE,
        module_id TEXT NOT NULL UNIQUE,
        session_id TEXT NOT NULL UNIQUE REFERENCES marketplace_local_transfers(session_id) ON DELETE RESTRICT,
        descriptor_json TEXT NOT NULL,
        installed_at TEXT NOT NULL,
        PRIMARY KEY(account_id,publication_id)
      );
      CREATE INDEX IF NOT EXISTS idx_marketplace_cleanup
        ON marketplace_local_transfers(account_id,state,cleaned_at);
    `,
  },
  {
    id: '018_managed_game_lifecycle',
    sql: `
      CREATE TABLE marketplace_module_generations (
        module_id TEXT PRIMARY KEY,
        account_id TEXT NOT NULL,
        publication_id TEXT NOT NULL,
        generation TEXT NOT NULL UNIQUE,
        state TEXT NOT NULL CHECK(state IN ('creating','active','retired')),
        retired_at TEXT
      );
      CREATE TRIGGER marketplace_module_insert_guard BEFORE INSERT ON game_modules
      WHEN (substr(NEW.id,1,12)='marketplace_' OR EXISTS(
        SELECT 1 FROM marketplace_module_generations WHERE module_id=NEW.id))
        AND NOT EXISTS(SELECT 1 FROM marketplace_module_generations
          WHERE module_id=NEW.id AND state='creating')
      BEGIN SELECT RAISE(ABORT,'Managed game identity cannot be imported or edited'); END;
      CREATE TRIGGER marketplace_module_update_guard BEFORE UPDATE ON game_modules
      WHEN EXISTS(SELECT 1 FROM marketplace_module_generations WHERE module_id=OLD.id OR module_id=NEW.id)
        OR (NEW.id<>OLD.id AND substr(NEW.id,1,12)='marketplace_')
      BEGIN SELECT RAISE(ABORT,'Use the managed game lifecycle'); END;
      CREATE TRIGGER marketplace_module_delete_guard BEFORE DELETE ON game_modules
      WHEN EXISTS(SELECT 1 FROM marketplace_module_generations WHERE module_id=OLD.id AND state<>'retired')
      BEGIN SELECT RAISE(ABORT,'Use the managed game lifecycle'); END;
    `,
  },
  {
    id: '019_marketplace_download_intent',
    sql: `
      CREATE TABLE marketplace_download_intents (
        account_id TEXT NOT NULL,
        publication_id TEXT NOT NULL,
        request_key TEXT NOT NULL UNIQUE,
        intent_json TEXT NOT NULL,
        session_id TEXT UNIQUE,
        created_at TEXT NOT NULL,
        PRIMARY KEY(account_id,publication_id)
      );
    `,
  },
  {
    id:'020_marketplace_runtime_format',
    sql:`
      ALTER TABLE marketplace_installations ADD COLUMN runtime_format TEXT NOT NULL DEFAULT 'html-v1'
        CHECK(runtime_format IN ('html-v1','binary-v1') AND byte_length<=CASE runtime_format WHEN 'html-v1' THEN 14680064 ELSE 282066944 END);
    `,
  },
  {
    id: '021_large_game_runtime',
    sql: `
      CREATE TABLE marketplace_installations_large (
        account_id TEXT NOT NULL,
        publication_id TEXT NOT NULL,
        category TEXT NOT NULL CHECK(category IN ('standard_study','study_session','study_adventure','independent')),
        revision INTEGER NOT NULL CHECK(revision>0),
        sha256 TEXT NOT NULL CHECK(length(sha256)=64),
        byte_length INTEGER NOT NULL CHECK(byte_length>0),
        generation TEXT NOT NULL UNIQUE,
        module_id TEXT NOT NULL UNIQUE,
        session_id TEXT NOT NULL UNIQUE REFERENCES marketplace_local_transfers(session_id) ON DELETE RESTRICT,
        descriptor_json TEXT NOT NULL,
        installed_at TEXT NOT NULL,
        runtime_format TEXT NOT NULL DEFAULT 'html-v1'
          CHECK(runtime_format IN ('html-v1','binary-v1') AND byte_length<=CASE runtime_format WHEN 'html-v1' THEN 14680064 ELSE 2147483648 END),
        PRIMARY KEY(account_id,publication_id)
      );
      INSERT INTO marketplace_installations_large
        SELECT account_id,publication_id,category,revision,sha256,byte_length,generation,
               module_id,session_id,descriptor_json,installed_at,runtime_format
        FROM marketplace_installations;
      DROP TABLE marketplace_installations;
      ALTER TABLE marketplace_installations_large RENAME TO marketplace_installations;
    `,
  },
  {
    id: '022_study_images',
    sql: `
      CREATE TABLE study_images (
        study_set_id TEXT NOT NULL REFERENCES study_sets(id) ON DELETE CASCADE,
        asset_id TEXT NOT NULL,
        mime TEXT NOT NULL CHECK(mime IN ('image/png','image/jpeg','image/webp')),
        bytes BLOB NOT NULL CHECK(length(bytes) BETWEEN 1 AND 26214400),
        PRIMARY KEY (study_set_id, asset_id)
      ) WITHOUT ROWID;
    `,
  },
  {
    id: '023_game_module_revisions',
    sql: `
      -- Keep revisions outside the game payload and its managed projection.
      -- SQLite rotates them in the same transaction as every writer, including restore.
      CREATE TABLE game_module_revisions (
        module_id TEXT PRIMARY KEY REFERENCES game_modules(id) ON DELETE CASCADE ON UPDATE CASCADE,
        source_revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16)))),
        launch_revision TEXT NOT NULL DEFAULT (lower(hex(randomblob(16))))
      ) WITHOUT ROWID;
      INSERT INTO game_module_revisions (module_id) SELECT id FROM game_modules;

      CREATE TRIGGER game_revision_insert AFTER INSERT ON game_modules
      BEGIN
        INSERT INTO game_module_revisions (module_id) VALUES (NEW.id);
      END;
      CREATE TRIGGER game_revision_update AFTER UPDATE ON game_modules
      BEGIN
        UPDATE game_module_revisions SET source_revision = lower(hex(randomblob(16)))
          WHERE module_id = NEW.id;
      END;
      -- Launch compatibility ignores display-only edits and timestamps.
      CREATE TRIGGER game_launch_revision_update AFTER UPDATE OF
        id, game_type, is_builtin, installed, framework, supported_types_json, is_compiled_app,
        compiled_html, source_code, files_json, entry_file, state_version ON game_modules
      WHEN OLD.id IS NOT NEW.id OR OLD.game_type IS NOT NEW.game_type
        OR OLD.is_builtin IS NOT NEW.is_builtin OR OLD.installed IS NOT NEW.installed
        OR OLD.framework IS NOT NEW.framework OR OLD.supported_types_json IS NOT NEW.supported_types_json
        OR OLD.is_compiled_app IS NOT NEW.is_compiled_app OR OLD.compiled_html IS NOT NEW.compiled_html
        OR OLD.source_code IS NOT NEW.source_code OR OLD.files_json IS NOT NEW.files_json
        OR OLD.entry_file IS NOT NEW.entry_file OR OLD.state_version IS NOT NEW.state_version
      BEGIN
        UPDATE game_module_revisions SET launch_revision = lower(hex(randomblob(16)))
          WHERE module_id = NEW.id;
      END;
    `,
  },
];

export function runMigrations(db: Database): string[] {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
  `);

  const applied = new Set<string>();
  const stmt = db.prepare('SELECT id FROM schema_migrations');
  while (stmt.step()) {
    const row = stmt.getAsObject() as { id?: string };
    if (row.id) applied.add(row.id);
  }
  stmt.free();

  const newlyApplied: string[] = [];
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.id)) continue;
    db.exec('BEGIN TRANSACTION;');
    try {
      db.exec(migration.sql);
      const insertStmt = db.prepare(
        'INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)'
      );
      insertStmt.run([migration.id, new Date().toISOString()]);
      insertStmt.free();
      db.exec('COMMIT;');
      newlyApplied.push(migration.id);
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
  return newlyApplied;
}
