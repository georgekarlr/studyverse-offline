import { imageParts } from '../engine/studyImages';
import { z } from 'zod';
import { CanonicalStudyItemSchema } from '../engine/schemas';
import { validateStudyItem } from '../engine/validator';
import type { StudySetWithItems } from '../types/study';

export const categories = ['General', 'Mathematics', 'Science', 'Technology', 'Language & Literature',
  'Business', 'History', 'Arts & Design', 'Health', 'Professional Training', 'Other'] as const;

const peso = new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' });
export const formatPrice = (centavos: number) => peso.format(centavos / 100);
export const cloudPrice = z.union([z.number().int(), z.string().regex(/^\d+$/).transform(Number)]).nullable();

export const fields = z.object({
  title: z.string(), description: z.string().nullable(), subject: z.string().nullable(),
  category: z.enum(categories), access_mode: z.enum(['free', 'purchase']),
  price_centavos: cloudPrice, slug: z.string(),
});
export type CloudFields = z.infer<typeof fields>;
export type Options = { category: CloudFields['category']; paid: boolean; price: string };

export function priceInCentavos(price: string) {
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(price.trim());
  if (!match) return null;
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
  return cents >= 100 && cents <= 100000000 ? cents : null;
}

function metadata(set: StudySetWithItems, options: Options, slug?: string): CloudFields {
  const title = set.title.trim();
  if (!title || title.length > 200) throw new Error('Enter a title of 1 to 200 characters.');
  if (set.subject.trim().length > 150) throw new Error('Shorten the subject to 150 characters.');
  if (set.description.trim().length > 2000) throw new Error('Shorten the description to 2,000 characters.');
  const price = options.paid ? priceInCentavos(options.price) : null;
  if (options.paid && !price) throw new Error('Enter ₱1 to ₱1,000,000 with up to two decimal places.');
  const prefix = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 42).replace(/^-|-$/g, '');
  return {
    title, slug: slug ?? (prefix || 'set') + '-' + crypto.randomUUID(),
    subject: set.subject.trim() || null, description: set.description.trim() || null,
    category: options.category, access_mode: options.paid ? 'purchase' : 'free', price_centavos: price,
  };
}

const object = z.record(z.string(), z.unknown());
export const itemFields = z.object({
  item_type: z.string(), sort_order: z.number().int().nonnegative(), content: object, answer_key: object,
});
export type CloudItem = z.infer<typeof itemFields>;
const encoder = new TextEncoder();
export const sizeOf = (value: unknown) => encoder.encode(JSON.stringify(value)).byteLength;

export function toCloudItem(row: StudySetWithItems['items'][number], index: number): CloudItem {
  const prefix = 'Item ' + (index + 1) + ' ';
  const parsed = CanonicalStudyItemSchema.safeParse(row.data);
  if (!parsed.success || parsed.data.item_type !== row.item_type) {
    throw new Error(prefix + 'has an unsupported or incomplete format. Review it in the editor.');
  }
  const item = parsed.data;
  if (imageParts(item.content).some(part => part.image_asset_id && (part.image_local || part !== item.content))) {
    throw new Error(prefix + 'uses local question or answer images. Save this set locally or export it with images. Cloud publishing cannot transfer these images yet.');
  }
  const problem = validateStudyItem(item).find(issue => issue.severity === 'error');
  if (problem) throw new Error(prefix + 'needs attention. ' + problem.message);
  const { hint, ...publicFields } = item.content;
  const content: Record<string, unknown> = { ...publicFields };
  const flashcard = item.item_type === 'flashcard';
  if (flashcard && hint?.trim()) content.hint = hint;
  if (item.item_type === 'short_answer' && !item.content.placeholder?.trim()) delete content.placeholder;
  if (item.item_type === 'fill_blank') {
    if (item.content.blanks.length !== 1) throw new Error(prefix + 'has multiple blanks. Split it into single-blank questions for Cloud.');
    const [blank] = item.content.blanks;
    content.blanks = [{ id: blank.id, placeholder: blank.placeholder?.trim() || 'Your answer' }];
  }
  if (sizeOf(content) > 32768) throw new Error(prefix + 'exceeds the 32 KiB cloud content limit.');
  const key = item.answer_key;
  const explanation = 'explanation' in key && key.explanation?.general;
  const answer_key = {
    grading_policy: key.grading_policy, evaluator: 'evaluator' in key ? key.evaluator : {},
    accepted_answers: 'accepted_answers' in key ? key.accepted_answers ?? [] : [],
    partial_credit_rules: 'partial_credit_rules' in key && key.partial_credit_rules?.mode === 'proportional'
      ? { mode: 'proportional' } : {},
    explanation: explanation && explanation.trim() ? { general: explanation } : {},
    hints: !flashcard && hint?.trim() ? [{ text: hint }] : [],
    reference_materials: [], solution_steps: [],
    reveal_policy: { answer: 'after_completion', explanation: 'after_completion', hints: 'on_request',
      solution: 'after_completion', references: 'after_completion' },
  };
  const data = { item_type: item.item_type, sort_order: index, content, answer_key };
  if (sizeOf({ operations: [{ action: 'create', data }] }) > 256 * 1024) {
    throw new Error(prefix + 'is too large. Shorten the answer or explanation.');
  }
  return data;
}

export function prepareCloudSet(set: StudySetWithItems, options: Options, slug?: string) {
  if (!set.items.length) throw new Error('Add an item before saving to Cloud.');
  if (set.items.length > 2000) throw new Error('Split the set into groups of up to 2,000 items for online publishing.');
  return { metadata: metadata(set, options, slug), items: set.items.map(toCloudItem) };
}
