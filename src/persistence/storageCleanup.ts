import type { Database } from 'sql.js';
import { getGameIntegrationDescriptor } from '../engine/gameIntegrationTypes';
import { getItemSummaryText, getItemTypeLabel } from '../engine/studyItemLabels';
import { ACTIVE_STUDY_ITEM_TYPES, isActiveStudyItemType } from '../types/study';
import type { StudyRepository } from './repository';
import type { OfflineSqliteDatabase } from './sqliteDatabase';

export type StorageCategory = 'studySets' | 'studyItems' | 'revisions' | 'studySessions' | 'gameModules';
export interface StorageEntry {
  readonly id: string;
  readonly title: string;
  readonly detail: string;
  readonly related?: number;
  readonly protected?: boolean;
}

export interface CleanupSelection {
  readonly category: StorageCategory;
  readonly entries: readonly StorageEntry[];
  remove(ids: readonly string[]): Promise<void>;
}

const activeTypes = ACTIVE_STUDY_ITEM_TYPES.map(type => "'" + type + "'").join(',');
const stamp = (date: unknown) => new Date(String(date)).toLocaleString();

function describeItem(json: unknown) {
  try {
    const item = JSON.parse(String(json));
    if (isActiveStudyItemType(item.item_type)) {
      return {
        title: getItemSummaryText(item).trim().slice(0, 180) || 'Untitled item',
        type: getItemTypeLabel(item.item_type),
      };
    }
  } catch {
    // A damaged or retired snapshot must not hide the other records.
  }
  return { title: 'Preview unavailable', type: 'Saved item' };
}

function listRecords(db: Database, category: Exclude<StorageCategory, 'gameModules'>): StorageEntry[] {
  // Count every child for set deletion, including archived item types.
  const queries = {
    studySets: `SELECT s.id, s.title, s.subject, s.updated_at,
        (SELECT COUNT(*) FROM study_items i WHERE i.study_set_id=s.id) AS children
      FROM study_sets s ORDER BY s.updated_at DESC`,
    studyItems: `SELECT i.id, i.data_json AS content, s.title, i.position, i.updated_at
      FROM study_items i JOIN study_sets s ON s.id=i.study_set_id
      WHERE i.item_type IN (${activeTypes}) ORDER BY s.title, i.position`,
    revisions: `SELECT r.id, r.snapshot_json AS content, r.created_at, s.title
      FROM item_revisions r LEFT JOIN study_sets s ON s.id=r.study_set_id
      ORDER BY r.created_at DESC`,
    studySessions: `SELECT x.id, x.mode, s.title, COALESCE(x.completed_at,x.started_at) AS recorded,
        COALESCE(a.answers,0) AS answers, COALESCE(a.set_count,0) AS set_count
      FROM study_sessions x LEFT JOIN study_sets s ON s.id=x.study_set_id
      LEFT JOIN (SELECT session_id, COUNT(*) AS answers, COUNT(DISTINCT study_set_id) AS set_count
        FROM study_attempts GROUP BY session_id) a ON a.session_id=x.id
      ORDER BY recorded DESC`,
  };
  const statement = db.prepare(queries[category]);
  const entries: StorageEntry[] = [];
  try {
    while (statement.step()) {
      const row = statement.getAsObject();
      const id = String(row.id);
      const title = String(row.title || 'Removed study set');
      if (category === 'studySets') {
        const related = Number(row.children);
        entries.push({ id, title, related,
          detail: [row.subject, related + (related === 1 ? ' item' : ' items'), stamp(row.updated_at)].join(' · ') });
      } else if (category === 'studySessions') {
        const related = Number(row.answers);
        entries.push({ id, title: Number(row.set_count) > 1 ? row.set_count + ' study sets' : title, related,
          detail: [stamp(row.recorded), String(row.mode).replaceAll('_', ' '), related + (related === 1 ? ' answer' : ' answers')].join(' · ') });
      } else {
        const item = describeItem(row.content);
        const info = category === 'revisions' ? stamp(row.created_at) : 'Item ' + (Number(row.position) + 1);
        entries.push({ id, title: item.title, detail: [title, item.type, info].join(' · ') });
      }
    }
  } finally {
    statement.free();
  }
  return entries;
}

function removeRecords(db: Database, category: Exclude<StorageCategory, 'gameModules'>, ids: string[]) {
  // Use the exact reviewed IDs even for Select all. A temporary table avoids
  // SQL parameter limits and keeps multi-set cleanup in one transaction.
  db.run('CREATE TEMP TABLE cleanup_ids (id TEXT PRIMARY KEY)');
  const insert = db.prepare('INSERT INTO cleanup_ids VALUES (?)');
  try {
    for (const id of ids) insert.run([id]);
  } finally {
    insert.free();
  }
  switch (category) {
    case 'studySets':
      db.run('DELETE FROM study_items WHERE study_set_id IN (SELECT id FROM cleanup_ids)');
      db.run('DELETE FROM study_sets WHERE id IN (SELECT id FROM cleanup_ids)');
      break;
    case 'studyItems':
      db.run(`CREATE TEMP TABLE affected_sets AS SELECT DISTINCT study_set_id FROM study_items
        WHERE id IN (SELECT id FROM cleanup_ids)`);
      db.run('DELETE FROM study_items WHERE id IN (SELECT id FROM cleanup_ids)');
      db.run(`WITH positions AS (
        SELECT id, ROW_NUMBER() OVER (PARTITION BY study_set_id ORDER BY position,id)-1 AS next_position
        FROM study_items WHERE study_set_id IN (SELECT study_set_id FROM affected_sets)
        AND item_type IN (${activeTypes})
      ) UPDATE study_items SET position=(SELECT next_position FROM positions WHERE positions.id=study_items.id)
        WHERE id IN (SELECT id FROM positions)`);
      db.run('UPDATE study_sets SET updated_at=? WHERE id IN (SELECT study_set_id FROM affected_sets)', [new Date().toISOString()]);
      db.run('DROP TABLE affected_sets');
      break;
    case 'revisions':
      db.run('DELETE FROM item_revisions WHERE id IN (SELECT id FROM cleanup_ids)');
      break;
    case 'studySessions':
      // A single session can contribute answers and recency to several sets.
      db.run(`CREATE TEMP TABLE affected_sets AS
        SELECT study_set_id FROM study_sessions WHERE id IN (SELECT id FROM cleanup_ids)
        UNION SELECT study_set_id FROM study_attempts WHERE session_id IN (SELECT id FROM cleanup_ids)`);
      db.run('DELETE FROM study_attempts WHERE session_id IN (SELECT id FROM cleanup_ids)');
      db.run('DELETE FROM study_sessions WHERE id IN (SELECT id FROM cleanup_ids)');
      db.run(`WITH remaining AS (
        SELECT study_set_id, completed_at AS studied FROM study_sessions
        UNION ALL SELECT study_set_id, attempted_at FROM study_attempts
      ), latest AS (SELECT study_set_id, MAX(studied) AS studied FROM remaining GROUP BY study_set_id)
      UPDATE study_sets SET last_studied_at=(SELECT studied FROM latest WHERE latest.study_set_id=study_sets.id)
        WHERE id IN (SELECT study_set_id FROM affected_sets)`);
      db.run('DROP TABLE affected_sets');
      break;
  }
  db.run('DROP TABLE cleanup_ids');
}

export function openStorageCleanup(
  sqlite: OfflineSqliteDatabase, repo: StudyRepository, category: StorageCategory
): CleanupSelection {
  // The database publishes a fresh connection on every successful commit.
  // Reject a stale preview, including a library restore reusing the same IDs.
  const snapshot = sqlite.raw;
  function checkCurrent() {
    if (sqlite.raw !== snapshot) throw new Error('Your library changed. Reopen Manage to review the latest records.');
  }
  const entries: StorageEntry[] = category === 'gameModules'
    ? repo.getGameModuleCatalog().modules.map(game => ({
        id: game.id, title: game.name, protected: game.is_builtin || game.id === 'standard',
        detail: [getGameIntegrationDescriptor(game.game_type).label,
          game.is_builtin ? 'Built-in · protected' : game.installed ? 'Installed' : 'Local', stamp(game.updated_at)].join(' · '),
      }))
    : listRecords(snapshot, category);
  const allowed = new Set(entries.filter(entry => !entry.protected).map(entry => entry.id));
  return {
    category, entries,
    async remove(selected) {
      const ids = [...new Set(selected)];
      if (!ids.length || ids.some(id => !allowed.has(id))) throw new Error('Select a removable record.');
      checkCurrent();
      if (category !== 'gameModules') {
        return sqlite.runInTransaction(db => {
          checkCurrent();
          removeRecords(db, category, ids);
        });
      }
      // Binary assets and game saves use the same guarded paths as the game library.
      if (ids.length !== 1) throw new Error('Choose one game at a time.');
      const game = repo.getGameModuleCatalog().modules.find(item => item.id === ids[0]);
      if (!game || game.is_builtin || game.id === 'standard') throw new Error('This game cannot be removed.');
      const token = repo.verifyDisplayedModuleToken(game);
      switch (game.game_type) {
        case 'study_session': return repo.deleteSessionProject(token);
        case 'study_adventure': return repo.deleteAdventureProject(token);
        case 'independent': return repo.deleteIndependentProject(token);
        case 'standard_study': return token.assetRevision
          ? repo.deleteCustomGameModuleWithAssets(token)
          : repo.deleteCustomGameModule(game.id, token);
      }
      throw new Error('Unsupported game category.');
    },
  };
}
