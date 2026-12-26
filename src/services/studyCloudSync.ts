import { uploadStudyImages } from './studyImageUpload';
import type { StudyRepository } from '../persistence/repository';
import { z } from 'zod';
import { encryptedStorage } from '../security/encryptedStorage';
import type { StudySetWithItems } from '../types/study';
import { studyCloudRequest } from './studyCloudApi';
import { fields, itemFields, prepareCloudSet, sizeOf, type CloudFields, type CloudItem, type Options } from './studyCloudModel';

const uuid = z.string().uuid();
const ids = z.record(z.string(), uuid);
const revision = z.object({
  base: z.number().int().positive(), version: z.number().int().positive(), hash: z.string(),
  metadata: fields.extend({ visibility: z.enum(['public', 'unlisted']) }), ids,
});
export type RevisionLink = z.infer<typeof revision>;
const receipt = z.object({
  core: z.number().int().positive().optional(), publishedIds: ids.optional(),
  revision: revision.optional(), pendingRevision: revision.optional(),
  id: uuid.optional(), metadata: fields, hash: z.string(), pending: z.string().optional(), published: z.boolean(),
});
export type CloudLink = z.infer<typeof receipt>;
const details = z.object({ study_set: fields.extend({
  id: uuid, owner_id: uuid, state: z.string(), visibility: z.string(),
}) });
const row = itemFields.extend({ id: uuid, updated_at: z.string().min(1) });
type Row = z.infer<typeof row>;
const pageSchema = z.object({
  page: z.number(), editable: z.boolean(), items: z.array(row).max(50),
  total: z.number().int().nonnegative(), page_size: z.number().int().positive().max(50),
});
const validation = z.object({
  study_set_id: uuid, valid: z.boolean(), total_items: z.number(), checked_items: z.number(), truncated: z.boolean(),
  issues: z.array(z.object({ item_id: z.string(), message: z.string() })),
});
const conflict = () => new Error('This draft changed online. Use Get Online Sets to compare versions or save a separate draft.');
const storageKey = (owner: string, localId: string) => 'study-cloud:v1:' + owner + ':' + localId;

export async function cloudLink(owner: string, localId: string): Promise<CloudLink | null> {
  const raw = await encryptedStorage.getItem(storageKey(owner, localId));
  return raw ? receipt.parse(JSON.parse(raw)) : null;
}

// PostgreSQL JSONB can reorder keys. Compare only the authoring fields sent by Offline.
export function stable(value: unknown): string {
  return JSON.stringify(value, (_, v) => v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k => [k, v[k]])) : v);
}

export async function digest(metadata: CloudFields, items: unknown[]) {
  const bytes = new TextEncoder().encode(stable({ metadata, items }));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
}

type Change = { index: number; operations: object[]; next?: CloudItem };
function* batches(rows: Row[], items: CloudItem[]) {
  const current = new Map(rows.map(r => [r.sort_order, r]));
  const slots = new Set([...items.keys(), ...current.keys()]);
  let batch: Change[] = [];
  let count = 0, bytes = 32;
  for (const index of slots) {
    const old = current.get(index);
    const next = items[index];
    if (old && next && stable(itemFields.parse(old)) === stable(next)) continue;
    const operations: object[] = [];
    if (old) {
      const version = { id: old.id, expected_updated_at: old.updated_at };
      if (next && next.item_type === old.item_type) {
        const { content, answer_key, sort_order } = next;
        operations.push({ action: 'update', ...version, data: { content, answer_key, sort_order } });
      } else operations.push({ action: 'delete', ...version });
    }
    if (next && old?.item_type !== next.item_type) operations.push({ action: 'create', data: next });
    const size = sizeOf(operations);
    if (32 + size > 256 * 1024) throw new Error('Shorten item ' + (index + 1) + ' before saving.');
    if (count + operations.length > 50 || bytes + size > 256 * 1024) {
      yield batch;
      batch = []; count = 0; bytes = 32;
    }
    batch.push({ index, operations, next });
    count += operations.length;
    bytes += size;
  }
  if (batch.length) yield batch;
}

type Action = { kind: 'save'; options: Options; separate: boolean } | { kind: 'publish' };
export async function submitCloudSet(
  repo: StudyRepository, owner: string, set: StudySetWithItems, previous: CloudLink | null, action: Action,
  signal: AbortSignal, progress: (message: string) => void,
): Promise<CloudLink> {
  const request = (path: string, method?: 'POST' | 'PATCH', body?: unknown) =>
    studyCloudRequest(owner, path, signal, method, body);
  const remember = (entry: CloudLink) => rememberLink(owner, set.id, entry);
  return withCloudLock(owner, set.id, previous, signal, async () => {
    let link = action.kind === 'save' && action.separate ? null : previous;
    const desired = action.kind === 'save' ? prepareCloudSet(set, action.options, link?.metadata.slug) : null;
    if (!link && desired) {
      // Keep the same owner + slug and exact creation fields if the first response is lost.
      link = await remember({ metadata: desired.metadata, hash: await digest(desired.metadata, []), published: false });
    }
    if (!link || link.published) throw conflict();
    if (!link.id) {
      if (!desired) throw conflict();
      progress('Creating your private draft…');
      const { study_set: created } = details.parse(await request('/v1/study-sets', 'POST', link.metadata));
      if (created.owner_id !== owner || created.state !== 'draft' || created.visibility !== 'private' ||
          stable(fields.parse(created)) !== stable(link.metadata)) throw conflict();
      link = await remember({ ...link, id: created.id });
    }
    const id = link.id;
    const base = '/v1/study-sets/' + id;
    const editor = base + '/items/form-bulk';
    const readDetails = async () => {
      const { study_set: remote } = details.parse(await request('/v1/my/study-sets/' + id));
      if (remote.id !== id || remote.owner_id !== owner) throw conflict();
      return remote;
    };
    const readItems = async () => {
      const rows: Row[] = [];
      const ids = new Set<string>();
      let total: number | undefined;
      for (let page = 1; ; page++) {
        const data = pageSchema.parse(await request(editor + '?page=' + page));
        if (!data.editable || data.page !== page || (total !== undefined && data.total !== total) ||
            data.total > 2000 || rows.length !== (page - 1) * data.page_size ||
            data.items.length !== Math.min(data.page_size, data.total - rows.length)) throw conflict();
        total = data.total;
        for (const item of data.items) {
          if (ids.has(item.id) || (rows.length && rows[rows.length - 1].sort_order >= item.sort_order)) throw conflict();
          ids.add(item.id);
          rows.push(item);
        }
        if (rows.length === total) return rows;
      }
    };

    progress('Checking the cloud version…');
    const remote = await readDetails();
    if (remote.state === 'published') {
      return remember({ id, metadata: fields.parse(remote), published: true, hash: link.hash });
    }
    if (remote.state !== 'draft' || remote.visibility !== 'private') throw conflict();
    const rows = await readItems();
    const current = rows.map(r => itemFields.parse(r));
    const actual = await digest(fields.parse(remote), current);
    if (actual !== link.hash && actual !== link.pending) throw conflict();
    if (desired) {
      const { metadata, items } = desired;
      await uploadStudyImages(repo, owner, set.id, id, items, current, signal, progress);
      // Before each atomic write record both possible outcomes. On retry only
      // an exact match to one of them is safe to resume.
      let hash = actual;
      if (stable(metadata) !== stable(fields.parse(remote))) {
        const pending = await digest(metadata, current);
        await remember({ id, metadata, hash, pending, published: false });
        await request(base, 'PATCH', metadata);
        hash = pending;
      }
      const slots = new Map(current.map(item => [item.sort_order, item]));
      for (const batch of batches(rows, items)) {
        progress('Saving changes from item ' + (batch[0].index + 1) + '…');
        for (const { index, next } of batch) {
          if (next) slots.set(index, next);
          else slots.delete(index);
        }
        const pending = await digest(metadata, [...slots.values()].sort((a, b) => a.sort_order - b.sort_order));
        await remember({ id, metadata, hash, pending, published: false });
        await request(editor, 'POST', { operations: batch.flatMap(change => change.operations) });
        hash = pending;
      }
      progress('Verifying your saved draft…');
      const saved = await readDetails();
      if (saved.state !== 'draft' || saved.visibility !== 'private' ||
          await digest(fields.parse(saved), (await readItems()).map(r => itemFields.parse(r))) !== await digest(metadata, items)) {
        throw conflict();
      }
      return remember({ id, metadata, hash, published: false });
    }

    if (link.pending || actual !== link.hash || rows.length !== set.items.length) throw conflict();
    progress('Checking publishing requirements…');
    const result = validation.parse(await request(base + '/validation'));
    if (result.study_set_id !== id || !result.valid || result.truncated || result.total_items !== rows.length ||
        result.checked_items !== rows.length || result.issues.length) {
      const issue = result.issues[0];
      const index = rows.findIndex(r => r.id === issue?.item_id);
      throw new Error((index >= 0 ? 'Item ' + (index + 1) + ' · ' : '') + (issue?.message || 'Review your draft before publishing.'));
    }
    const latest = await readDetails();
    if (latest.state !== 'draft' || latest.visibility !== 'private' ||
        stable(fields.parse(latest)) !== stable(link.metadata) || stable(await readItems()) !== stable(rows)) throw conflict();
    progress('Publishing your study set…');
    const published = z.object({ study_set: z.object({
      id: uuid, state: z.literal('published'), visibility: z.literal('public'),
      access_mode: fields.shape.access_mode, price_centavos: fields.shape.price_centavos,
    }) }).parse(await request(base + '/publish', 'POST', { visibility: 'public' })).study_set;
    if (published.id !== id || published.access_mode !== link.metadata.access_mode ||
        published.price_centavos !== link.metadata.price_centavos) throw conflict();
    const publishedIds = Object.fromEntries(set.items.map((item, i) => [item.id, rows[i].id]));
    return remember({ ...link, published: true, publishedIds });
  });
}

export async function rememberLink(owner: string, localId: string, link: CloudLink) {
  await encryptedStorage.setItem(storageKey(owner, localId), JSON.stringify(link));
  return link;
}

export async function withCloudLock<T>(
  owner: string, localId: string, previous: CloudLink | null, signal: AbortSignal, action: () => Promise<T>,
): Promise<T> {
  const key = storageKey(owner, localId);
  const run = async () => {
    if (stable(await cloudLink(owner, localId)) !== stable(previous)) {
      throw new Error('Another tab updated this set. Reopen Cloud to see the latest status.');
    }
    signal.throwIfAborted();
    return action();
  };
  if (!navigator.locks) return run();
  return navigator.locks.request(key, { ifAvailable: true }, lock => {
    if (!lock) throw new Error('This set is already being saved in another tab.');
    return run();
  });
}
