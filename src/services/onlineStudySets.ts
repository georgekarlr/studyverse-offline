import { z } from 'zod';
import { CanonicalStudyItemSchema, StudyItemTypeSchema } from '../engine/schemas';
import { validateStudyItem } from '../engine/validator';
import type { CanonicalStudyItem } from '../types/study';
import type { StudyRepository } from '../persistence/repository';
import { liveToken } from './billingService';
import { MAX_IMPORT_BYTES } from './studyService';

export const creatorStudySetsUrl = 'https://creator-studyverse.ceintelly.com/creator/study-sets';
const api = (import.meta.env.VITE_STUDYVERSE_API_URL || 'https://studyapi.ceintelly.com').replace(/\/$/, '');
export const onlineSetPageSize = 20;
const uuid = z.string().uuid();
const metadata = z.object({
  id: uuid, title: z.string().trim().min(1), state: z.string(),
  subject: z.string().nullish(), description: z.string().nullish(),
});
const listPage = z.object({
  items: z.array(metadata.extend({ item_count: z.number().int().nonnegative() })),
  has_more: z.boolean(), next_offset: z.number().int().nonnegative().nullable(),
});
export type OnlineSet = z.infer<typeof listPage>['items'][number];
const detail = z.object({ study_set: metadata.extend({
  owner_id: uuid, tags: z.array(z.string()).nullish(), updated_at: z.string().nullish(),
  current_revision: z.union([z.number().int(), z.string().regex(/^\d+$/)]).nullish(),
}) });
const row = z.object({
  id: uuid, item_type: z.string(), content: z.record(z.string(), z.unknown()),
  answer_key: z.object({
    grading_policy: z.string(), evaluator: z.record(z.string(), z.unknown()).nullish(),
    explanation: z.record(z.string(), z.unknown()).nullish(),
    accepted_answers: z.array(z.string()).nullish(),
    partial_credit_rules: z.object({mode:z.string().optional()}).nullish(),
    hints: z.array(z.unknown()).nullish(),
  }).nullable(),
});
const itemPage = z.object({
  page: z.number().int().positive(), page_size: z.number().int().positive().max(50),
  total: z.number().int().nonnegative(), items: z.array(row).max(50), editable: z.boolean(),
});

function decode<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) throw new Error('Unexpected StudyVerse data. Refresh the list and try again.');
  return parsed.data;
}

async function get(owner: string, path: string, signal: AbortSignal) {
  const token = await liveToken(owner);
  const response = await fetch(api + path, {
    headers: { Authorization: 'Bearer ' + token }, cache: 'no-store', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
  });
  if (response.status === 401) throw new Error('Sign in again to get your online sets.');
  if (response.status === 403) throw new Error('Check your membership and access to this set.');
  if (response.status === 404) throw new Error('This study set is no longer available.');
  if (response.status === 429) throw new Error('Too many requests. Wait a moment and try again.');
  if (!response.ok) throw new Error('Could not reach StudyVerse. Try again later.');
  const data: unknown = await response.json();
  await liveToken(owner);
  signal.throwIfAborted();
  return data;
}

export async function listOnlineSets(owner: string, search: string, offset: number, signal: AbortSignal) {
  const params = new URLSearchParams({limit:String(onlineSetPageSize), offset:String(offset), q:search.trim()});
  const result = decode(listPage, await get(owner, '/v1/my/study-sets?' + params, signal));
  if (result.has_more && (result.next_offset === null || result.next_offset <= offset)) {
    throw new Error('Unable to load the next page. Refresh the list.');
  }
  return result;
}

function convertItem(source: z.infer<typeof row>, position: number): CanonicalStudyItem {
  const invalid = (reason: string): never => { throw new Error('Item ' + position + ' ' + reason); };
  const parsedType = StudyItemTypeSchema.safeParse(source.item_type);
  if (!parsedType.success) return invalid('uses a format that Offline cannot open.');
  const type = parsedType.data;
  const content = { ...source.content };
  if (content.image_asset_id || content.asset_id) return invalid('uses an online attachment. This set needs its media to work offline.');
  const key = source.answer_key;
  const hints = (key?.hints ?? []).flatMap(h => {
    const hint = z.object({text:z.string()}).safeParse(h);
    return hint.success ? [hint.data.text] : [];
  });
  const notes = [type === 'matching' ? content.instructions : null, content.hint, ...hints]
    .filter((v): v is string => typeof v === 'string' && !!v.trim());
  if (notes.length) content.hint = [...new Set(notes)].join('\n');

  let answer: Record<string, unknown> = { grading_policy: 'completion' };
  if (type !== 'flashcard') {
    if (!key || !['auto','completion'].includes(key.grading_policy)) return invalid('needs a supported answer key in Creator.');
    const structured = type === 'matching' || type === 'ordering';
    if (!structured && key.grading_policy !== 'auto') return invalid('needs automatic grading in Creator.');
    // Some earlier structured sets store the reference in the explanation.
    let evaluator = key.evaluator;
    if (type === 'matching' && evaluator?.strategy !== 'matching_pairs') {
      evaluator = {strategy:'matching_pairs', correct_pairs:key.explanation?.correct_pairs};
    } else if (type === 'ordering' && evaluator?.strategy !== 'sequence_order') {
      evaluator = {strategy:'sequence_order', correct_order:key.explanation?.correct_order};
    }
    if (type === 'fill_blank' && (!Array.isArray(content.blanks) || content.blanks.length !== 1)) {
      return invalid('needs a single blank with a graded answer.');
    }
    answer = { grading_policy:'auto', evaluator };
    if (typeof key.explanation?.general === 'string') answer.explanation = {general:key.explanation.general};
    if (type === 'multiple_select' || structured) {
      answer.partial_credit_rules = { mode:key.partial_credit_rules?.mode === 'proportional' ? 'proportional' : 'exact_only' };
    }
    if (type === 'fill_blank' || type === 'short_answer') {
      answer.accepted_answers = key.accepted_answers ?? [];
      answer.evaluator = {strategy:evaluator?.strategy, expected:evaluator?.expected};
    }
  }
  const result = CanonicalStudyItemSchema.safeParse({item_type:type, content, answer_key:answer});
  if (!result.success || validateStudyItem(result.data).some(issue => issue.severity === 'error')) {
    return invalid('has incomplete questions or answers. Review it in Creator.');
  }
  return result.data;
}

const changed = () => new Error('The online set changed. Refresh the list and try again.');

/** Owner-only authoring reads. Never use learner practice packages as editable copies. */
export async function saveOnlineSet(
  repo: StudyRepository, owner: string, selected: OnlineSet, signal: AbortSignal,
  progress: (done: number, total: number) => void,
) {
  const id = decode(uuid, selected.id);
  const readDetails = async () => {
    const {study_set:set} = decode(detail, await get(owner, '/v1/my/study-sets/' + id, signal));
    if (set.owner_id !== owner || set.id !== id || set.title !== selected.title || set.state !== selected.state ||
        !['draft','published'].includes(set.state)) throw changed();
    return set;
  };
  const set = await readDetails();
  const items: CanonicalStudyItem[] = [];
  const seen = new Set<string>();
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(set)).byteLength;
  for (let page = 1; ; page++) {
    const data = decode(itemPage, await get(owner, '/v1/study-sets/' + id + '/items/form-bulk?page=' + page, signal));
    if (data.page !== page || data.total !== selected.item_count || data.editable !== (set.state === 'draft') ||
        items.length !== (page - 1) * data.page_size || !data.total ||
        data.items.length !== Math.min(data.page_size, data.total - items.length)) throw changed();
    for (const item of data.items) {
      if (seen.has(item.id)) throw changed();
      seen.add(item.id);
      const converted = convertItem(item, items.length + 1);
      bytes += encoder.encode(JSON.stringify(converted)).byteLength + 1;
      if (bytes > MAX_IMPORT_BYTES) throw new Error('This set exceeds the 10 MiB import limit.');
      items.push(converted);
    }
    progress(items.length, data.total);
    if (items.length === data.total) break;
  }
  const current = await readDetails();
  if (current.updated_at !== set.updated_at || current.current_revision !== set.current_revision) throw changed();
  signal.throwIfAborted();
  // Fresh local IDs keep all existing sets and progress intact, even on repeated imports.
  const titles = new Set(repo.listStudySets().map(s => s.title.trim().toLowerCase()));
  let title = current.title;
  for (let n = 2; titles.has(title.toLowerCase()); n++) title = current.title + ' (' + n + ')';
  return repo.createStudySet({title, subject:current.subject ?? undefined, description:current.description ?? undefined,
    tags:current.tags ?? [], items});
}
