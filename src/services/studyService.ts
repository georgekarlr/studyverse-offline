import { packImage, unpackImage } from '../engine/studyImages';
import { referencedImages } from '../persistence/studyImages';
import type { StudyImage } from '../types/study';
import { isActiveStudyItemType } from '../types/study';
import {
  CanonicalStudyItemSchema,
  FullLibraryBackupSchema,
  StudySetImportSchema,
} from '../engine/schemas';
import { validateStudyItem } from '../engine/validator';
import type { StudyRepository } from '../persistence/repository';
import type {
  CanonicalStudyItem,
  FullLibraryBackup,
  StudySetExportBundle,
  StudySetWithItems,
} from '../types/study';

export const MAX_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB safety limit

export interface ImportReport {
  ok: boolean;
  importedSet?: StudySetWithItems;
  validCount: number;
  rejectedItems: Array<{ index: number; itemType?: string; errors: string[] }>;
  duplicateMatchTitle?: string;
  error?: string;
}

export type DuplicatePolicy = 'keep_both' | 'replace' | 'skip';

export interface SetDraftPayload {
  studySetId: string;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  items: Array<{ id?: string; data: CanonicalStudyItem }>;
  savedAt: string;
}

const DRAFT_PREFIX = 'studyverse_draft_v1_';

export function saveLocalDraft(draft: SetDraftPayload): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(`${DRAFT_PREFIX}${draft.studySetId}`, JSON.stringify(draft));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadLocalDraft(studySetId: string): SetDraftPayload | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(`${DRAFT_PREFIX}${studySetId}`);
    if (!raw) return null;
    const draft = JSON.parse(raw) as SetDraftPayload;
    if (draft.items.some(entry => !isActiveStudyItemType(entry.data.item_type))) {
      localStorage.setItem(`${DRAFT_PREFIX}retired_${studySetId}`, raw);
      return {...draft,items:draft.items.filter(entry=>isActiveStudyItemType(entry.data.item_type))};
    }
    return draft;
  } catch {
    return null;
  }
}

export function clearLocalDraft(studySetId: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(`${DRAFT_PREFIX}${studySetId}`);
  } catch {
    // Ignore
  }
}

export function exportStudySetToBundle(set: StudySetWithItems, repo?: StudyRepository): StudySetExportBundle {
  const images = [];
  let size = 0;
  const tooLarge = 'This illustrated set exceeds the 10 MiB JSON limit. Use Storage & Backups for a full library backup.';
  for (const id of referencedImages(set.items.map(row => row.data))) {
    if (!repo) throw new Error('Open the set in your library to export its images.');
    const image = repo.getStudyImage(set.id, id);
    size += Math.ceil(image.bytes.length / 3) * 4;
    if (size > MAX_IMPORT_BYTES) throw new Error(tooLarge);
    images.push(packImage(image));
  }
  const bundle: StudySetExportBundle = {
    ...(images.length ? { study_images: images } : {}),
    items: set.items.map((item) => item.data),
    studyverse_metadata: {
      schema_version: 1,
      title: set.title,
      description: set.description,
      subject: set.subject,
      tags: set.tags,
      exported_at: new Date().toISOString(),
    },
  };
  if (images.length && new TextEncoder().encode(JSON.stringify(bundle, null, 2)).length > MAX_IMPORT_BYTES) {
    throw new Error(tooLarge);
  }
  return bundle;
}

export function parseAndValidateStudySetJson(
  rawJson: string,
  fallbackTitle = 'Imported Study Set'
): {
  ok: boolean;
  title: string;
  description: string;
  subject: string;
  tags: string[];
  images?: StudyImage[];
  validItems: CanonicalStudyItem[];
  rejectedItems: Array<{ index: number; itemType?: string; errors: string[] }>;
  error?: string;
} {
  if (rawJson.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      title: fallbackTitle,
      description: '',
      subject: 'General',
      tags: [],
      validItems: [],
      rejectedItems: [],
      error: 'Import file exceeds the 10 MB safety limit.',
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      title: fallbackTitle,
      description: '',
      subject: 'General',
      tags: [],
      validItems: [],
      rejectedItems: [],
      error: 'File is not valid JSON. Check syntax and try again.',
    };
  }

  const envelope = StudySetImportSchema.safeParse(parsedRaw);
  if (!envelope.success) {
    return {
      ok: false,
      title: fallbackTitle,
      description: '',
      subject: 'General',
      tags: [],
      validItems: [],
      rejectedItems: [],
      error: envelope.error.issues[0]?.message ?? 'Missing or invalid "items" array.',
    };
  }

  const meta = envelope.data.studyverse_metadata;
  const title = (meta?.title ?? envelope.data.title ?? fallbackTitle).trim() || fallbackTitle;
  const description = meta?.description ?? envelope.data.description ?? '';
  const subject = (meta?.subject ?? envelope.data.subject ?? 'General').trim() || 'General';
  const tags = meta?.tags ?? envelope.data.tags ?? [];

  const validItems: CanonicalStudyItem[] = [];
  const rejectedItems: Array<{ index: number; itemType?: string; errors: string[] }> = [];

  envelope.data.items.forEach((candidate, index) => {
    const schemaCheck = CanonicalStudyItemSchema.safeParse(candidate);
    if (!schemaCheck.success) {
      const candidateType =
        typeof candidate === 'object' && candidate !== null && 'item_type' in candidate
          ? String((candidate as { item_type?: unknown }).item_type)
          : undefined;
      rejectedItems.push({
        index,
        itemType: candidateType,
        errors: schemaCheck.error.issues.map(
          (iss) => `${iss.path.join('.') || 'item'}: ${iss.message}`
        ),
      });
      return;
    }

    const semanticIssues = validateStudyItem(schemaCheck.data).filter(
      (i) => i.severity === 'error'
    );
    if (semanticIssues.length > 0) {
      rejectedItems.push({
        index,
        itemType: schemaCheck.data.item_type,
        errors: semanticIssues.map((i) => `${i.field}: ${i.message}`),
      });
      return;
    }

    validItems.push(schemaCheck.data);
  });

  if (validItems.length === 0) {
    return {
      ok: false,
      title,
      description,
      subject,
      tags,
      validItems: [],
      rejectedItems,
      error: 'No valid study items found in the imported JSON.',
    };
  }

  let images: StudyImage[];
  try {
    const ids = referencedImages(validItems);
    const embedded = new Map((envelope.data.study_images ?? []).map(image => [image.id, image]));
    images = ids.map(id => {
      const image = embedded.get(id);
      if (!image) throw new Error('Missing image.');
      return unpackImage(image);
    });
  } catch {
    return { ok: false, title, description, subject, tags, validItems: [], rejectedItems,
      error: 'The set has missing or invalid images. Use Get Online Sets or import a copy with embedded images.' };
  }
  return {
    ok: true,
    images,
    title,
    description,
    subject,
    tags,
    validItems,
    rejectedItems,
  };
}

export interface StudyItemsImportResult {
  ok: boolean;
  validItems: CanonicalStudyItem[];
  rejectedItems: Array<{ index: number; itemType?: string; errors: string[] }>;
  error?: string;
}

export function parseStudyItemsJsonImport(
  rawJson: string,
  options?: { allowPartial?: boolean }
): StudyItemsImportResult {
  if (!rawJson.trim()) {
    return {
      ok: false,
      validItems: [],
      rejectedItems: [],
      error: 'Paste JSON or choose a .json file to import.',
    };
  }

  if (rawJson.length > MAX_IMPORT_BYTES) {
    return {
      ok: false,
      validItems: [],
      rejectedItems: [],
      error: 'Import content exceeds the 10 MB safety limit.',
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      validItems: [],
      rejectedItems: [],
      error: 'Input is not valid JSON. Check syntax and try again.',
    };
  }

  let candidates: unknown[];
  if (Array.isArray(parsedRaw)) {
    candidates = parsedRaw;
  } else if (typeof parsedRaw === 'object' && parsedRaw !== null && 'items' in parsedRaw) {
    const rawItems = (parsedRaw as { items?: unknown }).items;
    if (!Array.isArray(rawItems)) {
      return {
        ok: false,
        validItems: [],
        rejectedItems: [],
        error: 'Invalid "items" field: expected an array of study items.',
      };
    }
    candidates = rawItems;
  } else if (typeof parsedRaw === 'object' && parsedRaw !== null) {
    candidates = [parsedRaw];
  } else {
    return {
      ok: false,
      validItems: [],
      rejectedItems: [],
      error: 'JSON must be a study item object, an array of items, or an { "items": [...] } bundle.',
    };
  }

  if (candidates.length === 0) {
    return {
      ok: false,
      validItems: [],
      rejectedItems: [],
      error: 'No study items found in the imported JSON.',
    };
  }

  const validItems: CanonicalStudyItem[] = [];
  const rejectedItems: Array<{ index: number; itemType?: string; errors: string[] }> = [];

  candidates.forEach((candidate, index) => {
    const schemaCheck = CanonicalStudyItemSchema.safeParse(candidate);
    if (!schemaCheck.success) {
      const candidateType =
        typeof candidate === 'object' && candidate !== null && 'item_type' in candidate
          ? String((candidate as { item_type?: unknown }).item_type)
          : undefined;
      rejectedItems.push({
        index,
        itemType: candidateType,
        errors: schemaCheck.error.issues.map(
          (iss) => `${iss.path.join('.') || 'item'}: ${iss.message}`
        ),
      });
      return;
    }

    const semanticIssues = validateStudyItem(schemaCheck.data).filter(
      (i) => i.severity === 'error'
    );
    if (semanticIssues.length > 0) {
      rejectedItems.push({
        index,
        itemType: schemaCheck.data.item_type,
        errors: semanticIssues.map((i) => `${i.field}: ${i.message}`),
      });
      return;
    }

    validItems.push(schemaCheck.data);
  });

  if (validItems.length === 0) {
    return {
      ok: false,
      validItems: [],
      rejectedItems,
      error: 'No valid study items found in the imported JSON.',
    };
  }

  if (rejectedItems.length > 0 && !options?.allowPartial) {
    return {
      ok: false,
      validItems,
      rejectedItems,
      error: `${rejectedItems.length} item(s) failed validation. Fix the errors or enable partial import.`,
    };
  }

  return {
    ok: true,
    validItems,
    rejectedItems,
  };
}

export async function importStudySetTransactional(
  repo: StudyRepository,
  rawJson: string,
  options?: {
    fallbackTitle?: string;
    duplicatePolicy?: DuplicatePolicy;
    allowPartial?: boolean;
  }
): Promise<ImportReport> {
  const parsed = parseAndValidateStudySetJson(rawJson, options?.fallbackTitle);
  if (!parsed.ok) {
    return {
      ok: false,
      validCount: 0,
      rejectedItems: parsed.rejectedItems,
      error: parsed.error,
    };
  }

  if (parsed.rejectedItems.length > 0 && !options?.allowPartial) {
    return {
      ok: false,
      validCount: parsed.validItems.length,
      rejectedItems: parsed.rejectedItems,
      error: `${parsed.rejectedItems.length} item(s) failed validation. Existing library was not modified.`,
    };
  }

  const existingSets = repo.listStudySets();
  const duplicate = existingSets.find(
    (s) => s.title.trim().toLowerCase() === parsed.title.trim().toLowerCase()
  );

  const policy = options?.duplicatePolicy ?? 'keep_both';
  if (duplicate && policy === 'skip') {
    return {
      ok: true,
      validCount: 0,
      rejectedItems: parsed.rejectedItems,
      duplicateMatchTitle: duplicate.title,
    };
  }

  if (duplicate && policy === 'replace') {
    const updated = await repo.saveStudySetAndItems({
      id: duplicate.id,
      title: parsed.title,
      description: parsed.description,
      subject: parsed.subject,
      tags: parsed.tags,
      replacementImages: parsed.images,
      items: parsed.validItems.map((data) => ({ data })),
    });
    return {
      ok: true,
      importedSet: updated,
      validCount: parsed.validItems.length,
      rejectedItems: parsed.rejectedItems,
      duplicateMatchTitle: duplicate.title,
    };
  }

  const finalTitle = duplicate ? `${parsed.title} (Imported)` : parsed.title;
  const created = await repo.createStudySet({
    title: finalTitle,
    description: parsed.description,
    subject: parsed.subject,
    tags: parsed.tags,
    images: parsed.images,
    items: parsed.validItems,
  });

  return {
    ok: true,
    importedSet: created,
    validCount: parsed.validItems.length,
    rejectedItems: parsed.rejectedItems,
  };
}

export async function restoreLibraryFromBackupJson(
  repo: StudyRepository,
  rawJson: string
): Promise<{ ok: boolean; backup?: FullLibraryBackup; error?: string }> {
  if (rawJson.length > MAX_IMPORT_BYTES * 2 || new TextEncoder().encode(rawJson).byteLength > MAX_IMPORT_BYTES * 2) {
    return { ok: false, error: 'Backup file exceeds the maximum allowed size.' };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return { ok: false, error: 'Backup file is not valid JSON.' };
  }

  if (parsedRaw && typeof parsedRaw === 'object' && (Object.hasOwn(parsedRaw,'game_assets') || Object.hasOwn(parsedRaw,'library'))) return {ok:false,error:'Unsupported library backup version.'};
  const validated = FullLibraryBackupSchema.safeParse(parsedRaw);
  if (!validated.success) {
    const firstIssue = validated.error.issues[0];
    return {
      ok: false,
      error: `Invalid backup format (${firstIssue?.path.join('.') || 'root'}: ${
        firstIssue?.message ?? 'schema mismatch'
      }). Existing data was preserved.`,
    };
  }

  const backup = validated.data as FullLibraryBackup;
  try {
    await repo.restoreFullBackup(backup);
    return { ok: true, backup };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error
          ? err.message
          : 'Failed to restore backup. Existing data was preserved.',
    };
  }
}

export function triggerJsonDownload(filename: string, payload: unknown): void {
  const json = JSON.stringify(payload, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerHtmlDownload(filename: string, html: string): void {
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
