import { uploadStudyImages } from './studyImageUpload';
import { z } from 'zod';
import type { StudyRepository } from '../persistence/repository';
import type { StudySetWithItems } from '../types/study';
import { downloadStudyImages } from './studyImageDownload';
import { readRevisionItem } from './onlineStudySets';
import { studyCloudRequest } from './studyCloudApi';
import { fields, itemFields, prepareCloudSet, sizeOf, toCloudItem, type CloudItem, type Options } from './studyCloudModel';
import { digest, rememberLink, stable, withCloudLock, type CloudLink, type RevisionLink } from './studyCloudSync';

const version = z.coerce.number().int().positive();
const uuid = z.string().uuid();
const metadata = fields.extend({ visibility: z.enum(['public', 'unlisted']) });
const ownerSet = z.object({ study_set: metadata.extend({
  id: uuid, owner_id: uuid, state: z.literal('published'), current_revision: version,
}) });
// Publication snapshots also contain database-only columns. Only round-trip authoring fields.
const keyFields = new Set(['grading_policy', 'evaluator', 'explanation', 'hints', 'solution_steps',
  'reference_materials', 'accepted_answers', 'partial_credit_rules', 'reveal_policy']);
const item = itemFields.extend({
  id: uuid, schema_version: version.optional(), capabilities: z.array(z.string()).optional(),
  answer_key: itemFields.shape.answer_key.transform(key =>
    Object.fromEntries(Object.entries(key).filter(([name]) => keyFields.has(name)))).nullish(),
});
const snapshot = z.object({
  base_revision: version, draft_version: version, metadata, items: z.array(item).max(2000),
});
const status = z.object({ core_revision: version, draft: snapshot.nullable() });
const review = z.object({
  base_revision: version, draft_version: version, valid: z.boolean(), promotion_available: z.boolean(),
  issues: z.array(z.object({ item_id: z.string(), message: z.string() })),
});
type Draft = z.infer<typeof snapshot>;
type Item = z.infer<typeof item>;
const changed = () => new Error('A different version is online. Open Get Online Sets and choose Edit for Update to load it. Your local changes remain here.');
const route = (id: string) => '/v1/study-sets/' + uuid.parse(id) + '/revision-draft';

async function load(owner: string, id: string, signal: AbortSignal, create: boolean, expectedCore?: number) {
  const path = route(id);
  const { study_set: live } = ownerSet.parse(await studyCloudRequest(owner, '/v1/my/study-sets/' + id, signal));
  if (live.owner_id !== owner || live.id !== id || (expectedCore && live.current_revision !== expectedCore)) throw changed();
  const read = async () => status.parse(await studyCloudRequest(owner, path, signal));
  let result = await read();
  if (result.core_revision !== live.current_revision) throw changed();
  if (!result.draft && create) {
    await studyCloudRequest(owner, path, signal, 'POST', {});
    result = await read();
  }
  const draft = result.draft;
  if (!draft || result.core_revision !== live.current_revision || draft.base_revision !== live.current_revision ||
      new Set(draft.items.map(i => i.id)).size !== draft.items.length) throw changed();
  const hash = await digest(draft.metadata, draft.items);
  return { live, draft, hash };
}

function checkpoint(draft: Draft, hash: string, ids: RevisionLink['ids']): RevisionLink {
  return { base: draft.base_revision, version: draft.draft_version, metadata: draft.metadata, hash, ids };
}

// A normal download stays independent. Only this explicit owner action links a local editor to an online revision.
export async function editOnlineRevision(repo: StudyRepository, owner: string, id: string, signal: AbortSignal) {
  const { live, draft, hash } = await load(owner, id, signal, true);
  if (!draft.items.length) throw new Error('This update has no items to open.');
  const items = draft.items.map((entry, index) => readRevisionItem(entry, index + 1));
  const images = await downloadStudyImages(owner, id, items, signal);
  if (images.length && (await load(owner, id, signal, false)).hash !== hash) throw changed();
  signal.throwIfAborted();
  const local = await repo.createStudySet({ title: draft.metadata.title, subject: draft.metadata.subject ?? undefined,
    description: draft.metadata.description ?? undefined, items, images });
  const ids = Object.fromEntries(local.items.map((row, index) => [row.id, draft.items[index].id]));
  await rememberLink(owner, local.id, {
    id, metadata: fields.parse(live), published: true, core: live.current_revision, hash,
    revision: checkpoint(draft, hash, ids),
  });
  return local.id;
}

// Older Offline publications predate item mappings. Reuse only a matching question and key,
// independent of its position. A new question must never inherit another question's history.
function legacyIds(set: StudySetWithItems, items: Item[]) {
  const signature = (entry: Item | CloudItem) => stable([entry.item_type, entry.content, entry.answer_key]);
  const available = new Map<string, string[]>();
  for (const row of items) {
    const key = signature(row);
    if (!available.has(key)) available.set(key, []);
    available.get(key)!.push(row.id);
  }
  const ids: RevisionLink['ids'] = {};
  set.items.forEach((row, i) => {
    const id = available.get(signature(toCloudItem(row, i)))?.shift();
    if (id) ids[row.id] = id;
  });
  return ids;
}

function match(link: CloudLink, draft: Draft, hash: string): RevisionLink {
  const saved = [link.pendingRevision, link.revision].find(r => r && r.hash === hash &&
    r.base === draft.base_revision && r.version === draft.draft_version);
  if (!saved) throw changed();
  return saved;
}

export function openUpdate(owner: string, set: StudySetWithItems, link: CloudLink, signal: AbortSignal) {
  return withCloudLock(owner, set.id, link, signal, async () => {
    if (!link.published || !link.id) throw changed();
    const { live, draft, hash } = await load(owner, link.id, signal, !link.revision, link.core);
    let revision: RevisionLink;
    if (link.revision) {
      revision = match(link, draft, hash);
    } else {
      // Never overwrite a Creator draft that this local copy has not seen.
      if (draft.draft_version !== 1 || (link.core && link.core !== draft.base_revision) ||
          (!link.core && await digest(fields.parse(draft.metadata), draft.items.map(row => itemFields.parse(row))) !== link.hash)) {
        throw changed();
      }
      revision = checkpoint(draft, hash, link.publishedIds ?? legacyIds(set, draft.items));
    }
    return rememberLink(owner, set.id, { ...link, metadata: fields.parse(live), core: live.current_revision,
      revision, pendingRevision: undefined });
  });
}

// Preserve Creator-only solution steps, policies and references. Apply only fields the local editor changed.
function updateItem(prior: Item, next: CloudItem, row: StudySetWithItems['items'][number]): Item {
  const before = toCloudItem({ ...row, data: readRevisionItem(prior, next.sort_order + 1) }, next.sort_order);
  const content = { ...prior.content };
  const key = { ...prior.answer_key };
  for (const name of new Set([...Object.keys(before.content), ...Object.keys(next.content)])) {
    if (stable(before.content[name]) === stable(next.content[name])) continue;
    if (name in next.content) content[name] = next.content[name];
    else delete content[name];
  }
  let changedKey = false;
  for (const [name, value] of Object.entries(next.answer_key)) {
    if (stable(before.answer_key[name]) === stable(value)) continue;
    if (name === 'hints' && (prior.content.instructions || (Array.isArray(key.hints) && key.hints.length > 1))) {
      throw new Error('Keep the existing detailed hints for item ' + (next.sort_order + 1) + ' to preserve its original settings.');
    }
    if (prior.answer_key?.grading_policy !== next.answer_key.grading_policy) {
      throw new Error('Item ' + (next.sort_order + 1) + ' uses an advanced grading policy. Keep its existing answer key.');
    }
    if (name === 'explanation') {
      const explanation = { ...key.explanation as Record<string, unknown> };
      delete explanation.general;
      key.explanation = { ...explanation, ...value as object };
    } else key[name] = value;
    changedKey = true;
  }
  return { ...prior, sort_order: next.sort_order, content, answer_key: changedKey ? key : prior.answer_key };
}

export function saveUpdate(repo: StudyRepository, owner: string, set: StudySetWithItems, link: CloudLink,
  options: Options, signal: AbortSignal, progress: (message: string) => void) {
  return withCloudLock(owner, set.id, link, signal, async () => {
    if (!link.id || !link.revision) throw changed();
    const { draft, hash } = await load(owner, link.id, signal, false);
    const saved = match(link, draft, hash);
    const desired = prepareCloudSet(set, options, draft.metadata.slug);
    await uploadStudyImages(repo, owner, set.id, link.id, desired.items, draft.items, signal, progress, saved);
    progress('Saving the private update…');
    const details = { ...desired.metadata, visibility: draft.metadata.visibility };
    if (!draft.metadata.subject && details.subject === 'General') details.subject = null;
    const byId = new Map(draft.items.map(row => [row.id, row]));
    const ids: RevisionLink['ids'] = {};
    const items = desired.items.map((entry, index) => {
      const row = set.items[index];
      const prior = byId.get(saved.ids[row.id]);
      const result = prior && prior.item_type === entry.item_type
        ? updateItem(prior, entry, row) : { ...entry, id: crypto.randomUUID() };
      ids[row.id] = result.id;
      return result;
    });
    if (items.length === draft.items.length && items.every((row, i) => row.id === draft.items[i].id)) {
      items.forEach((row, i) => { row.sort_order = draft.items[i].sort_order; });
    }
    const body = { metadata: details, items, expected_version: saved.version };
    if (sizeOf(body) > 2 * 1024 * 1024) throw new Error('This update exceeds the 2 MiB revision limit. Shorten the set before saving.');
    const next = await digest(details, items);
    if (next === hash && saved.version === 1) throw new Error('This matches the published version. Edit the local set or change its pricing before saving an update.');
    if (next === hash) return rememberLink(owner, set.id, { ...link, revision: saved, pendingRevision: undefined });
    const pending: RevisionLink = { base: saved.base, version: saved.version + 1, metadata: details, ids, hash: next };
    // Keep both outcomes until the server acknowledges this exact write.
    await rememberLink(owner, set.id, { ...link, revision: saved, pendingRevision: pending });
    const result = z.object({ draft_version: version }).parse(
      await studyCloudRequest(owner, route(link.id), signal, 'PUT', body));
    if (result.draft_version !== pending.version) throw changed();
    return rememberLink(owner, set.id, { ...link, revision: pending, pendingRevision: undefined });
  });
}

export function reviewUpdate(owner: string, localId: string, link: CloudLink, signal: AbortSignal, promote: boolean) {
  return withCloudLock(owner, localId, link, signal, async () => {
    if (!link.id || !link.revision || link.pendingRevision) throw changed();
    const { draft, hash } = await load(owner, link.id, signal, false);
    const saved = match(link, draft, hash);
    const path = route(link.id);
    const check = review.parse(await studyCloudRequest(owner, path + '/review', signal));
    if (check.base_revision !== saved.base || check.draft_version !== saved.version) throw changed();
    if (!check.valid || !check.promotion_available || check.issues.length) {
      const issue = check.issues[0];
      const index = draft.items.findIndex(row => row.id === issue?.item_id);
      throw new Error((index < 0 ? '' : 'Item ' + (index + 1) + ' · ') + (issue?.message || 'Review your update before publishing.'));
    }
    if (!promote) return link;
    const result = z.object({ promoted: z.literal(true), core_revision: version }).parse(
      await studyCloudRequest(owner, path + '/promote', signal, 'POST',
        { base_revision: saved.base, expected_version: saved.version }));
    if (result.core_revision !== saved.base + 1) throw changed();
    return rememberLink(owner, localId, {
      id: link.id, metadata: fields.parse(saved.metadata), published: true, core: result.core_revision,
      publishedIds: saved.ids, hash: saved.hash,
    });
  });
}
