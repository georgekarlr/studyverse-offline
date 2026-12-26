import type { CanonicalStudyItem, ValidationIssue } from '../types/study';
import { CanonicalStudyItemSchema } from './schemas';

export function countPromptBlanks(prompt: string): number {
  const matches = prompt.match(/\{\{blank\}\}/g);
  return matches ? matches.length : 0;
}

export function validateStudyItem(item: unknown): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const parsed = CanonicalStudyItemSchema.safeParse(item);
  if (!parsed.success) {
    for (const err of parsed.error.issues) {
      issues.push({
        field: err.path.join('.') || 'item',
        message: err.message,
        severity: 'error',
      });
    }
    return issues;
  }

  const data: CanonicalStudyItem = parsed.data;

  switch (data.item_type) {
    case 'flashcard': {
      if (!data.content.front.trim() && !data.content.image_asset_id) {
        issues.push({ field: 'content.front', message: 'Add text or an image to the front.', severity: 'error' });
      }
      if (!data.content.back.trim() && !data.content.back_image?.image_asset_id) {
        issues.push({ field: 'content.back', message: 'Add text or an image to the back.', severity: 'error' });
      }
      break;
    }

    case 'multiple_choice': {
      if (!data.content.question.trim() && !data.content.image_asset_id) {
        issues.push({ field: 'content.question', message: 'Add a question or image.', severity: 'error' });
      }
      const optionIds = new Set<string>();
      for (const opt of data.content.options) {
        if (!opt.text.trim() && !opt.image_asset_id) {
          issues.push({
            field: `content.options.${opt.id}`,
            message: `Add text or an image for option "${opt.id}".`,
            severity: 'error',
          });
        }
        if (optionIds.has(opt.id)) {
          issues.push({
            field: `content.options.${opt.id}`,
            message: `Duplicate option ID "${opt.id}".`,
            severity: 'error',
          });
        }
        optionIds.add(opt.id);
      }
      if (!optionIds.has(data.answer_key.evaluator.correct_choice_id)) {
        issues.push({
          field: 'answer_key.evaluator.correct_choice_id',
          message: `Correct choice ID "${data.answer_key.evaluator.correct_choice_id}" does not match any option.`,
          severity: 'error',
        });
      }
      break;
    }

    case 'multiple_select': {
      if (!data.content.question.trim() && !data.content.image_asset_id) {
        issues.push({ field: 'content.question', message: 'Add a question or image.', severity: 'error' });
      }
      const optionIds = new Set<string>();
      for (const opt of data.content.options) {
        if (!opt.text.trim() && !opt.image_asset_id) {
          issues.push({
            field: `content.options.${opt.id}`,
            message: `Add text or an image for option "${opt.id}".`,
            severity: 'error',
          });
        }
        if (optionIds.has(opt.id)) {
          issues.push({
            field: `content.options.${opt.id}`,
            message: `Duplicate option ID "${opt.id}".`,
            severity: 'error',
          });
        }
        optionIds.add(opt.id);
      }
      for (const cid of data.answer_key.evaluator.correct_choice_ids) {
        if (!optionIds.has(cid)) {
          issues.push({
            field: 'answer_key.evaluator.correct_choice_ids',
            message: `Correct choice ID "${cid}" does not exist in options.`,
            severity: 'error',
          });
        }
      }
      if (data.answer_key.evaluator.correct_choice_ids.length === 0) {
        issues.push({
          field: 'answer_key.evaluator.correct_choice_ids',
          message: 'Select at least one correct choice.',
          severity: 'error',
        });
      }
      break;
    }

    case 'short_answer': {
      if (!data.content.question.trim()) issues.push({field:'content.question',message:'Question cannot be empty.',severity:'error'});
      if (!data.answer_key.evaluator.expected.trim()) issues.push({field:'answer_key.evaluator.expected',message:'Expected answer cannot be empty.',severity:'error'});
      break;
    }
    case 'fill_blank': {
      if (!data.content.prompt.trim()) {
        issues.push({ field: 'content.prompt', message: 'Prompt cannot be empty.', severity: 'error' });
      }
      const tokenCount = countPromptBlanks(data.content.prompt);
      if (tokenCount === 0) {
        issues.push({
          field: 'content.prompt',
          message: 'Prompt must include at least one {{blank}} placeholder.',
          severity: 'error',
        });
      }
      if (tokenCount !== data.content.blanks.length) {
        issues.push({
          field: 'content.blanks',
          message: `Prompt has ${tokenCount} {{blank}} marker(s), but ${data.content.blanks.length} blank field(s) are configured.`,
          severity: 'error',
        });
      }
      if (data.content.blanks.length === 1) {
        if (!data.answer_key.evaluator.expected.trim()) {
          issues.push({
            field: 'answer_key.evaluator.expected',
            message: 'Expected answer cannot be empty.',
            severity: 'error',
          });
        }
      } else {
        const answers = data.answer_key.blanks_answers ?? [];
        if (answers.length !== data.content.blanks.length) {
          issues.push({
            field: 'answer_key.blanks_answers',
            message: `Multi-blank prompts require expected answers for all ${data.content.blanks.length} blanks.`,
            severity: 'error',
          });
        } else {
          for (const blank of data.content.blanks) {
            const cfg = answers.find((a) => a.blank_id === blank.id);
            if (!cfg || !cfg.expected.trim()) {
              issues.push({
                field: 'answer_key.blanks_answers',
                message: `Missing expected answer for blank "${blank.id}".`,
                severity: 'error',
              });
            }
          }
        }
      }
      break;
    }

    case 'matching': {
      const leftIds = new Set<string>();
      const rightIds = new Set<string>();
      for (const l of data.content.left) {
        if (!l.label.trim() && !l.image_asset_id) {
          issues.push({ field: `content.left.${l.id}`, message: 'Add text or an image on the left.', severity: 'error' });
        }
        if (leftIds.has(l.id)) {
          issues.push({ field: `content.left.${l.id}`, message: `Duplicate left ID "${l.id}".`, severity: 'error' });
        }
        leftIds.add(l.id);
      }
      for (const r of data.content.right) {
        if (!r.label.trim() && !r.image_asset_id) {
          issues.push({ field: `content.right.${r.id}`, message: 'Add text or an image on the right.', severity: 'error' });
        }
        if (rightIds.has(r.id)) {
          issues.push({ field: `content.right.${r.id}`, message: `Duplicate right ID "${r.id}".`, severity: 'error' });
        }
        rightIds.add(r.id);
      }
      const pairedLeft = new Set<string>();
      const pairedRight = new Set<string>();
      for (const pair of data.answer_key.evaluator.correct_pairs) {
        if (!leftIds.has(pair.left)) {
          issues.push({
            field: 'answer_key.evaluator.correct_pairs',
            message: `Pair references unknown left ID "${pair.left}".`,
            severity: 'error',
          });
        }
        if (!rightIds.has(pair.right)) {
          issues.push({
            field: 'answer_key.evaluator.correct_pairs',
            message: `Pair references unknown right ID "${pair.right}".`,
            severity: 'error',
          });
        }
        if (pairedLeft.has(pair.left) || pairedRight.has(pair.right)) {
          issues.push({
            field: 'answer_key.evaluator.correct_pairs',
            message: 'Each left and right entry should be paired once.',
            severity: 'error',
          });
        }
        pairedLeft.add(pair.left);
        pairedRight.add(pair.right);
      }
      if (data.answer_key.evaluator.correct_pairs.length < data.content.left.length) {
        issues.push({
          field: 'answer_key.evaluator.correct_pairs',
          message: 'Every left item must have a configured matching pair.',
          severity: 'error',
        });
      }
      break;
    }

    case 'ordering': {
      if (!data.content.prompt.trim() && !data.content.image_asset_id) {
        issues.push({ field: 'content.prompt', message: 'Add an ordering prompt or image.', severity: 'error' });
      }
      const choiceIds = new Set<string>();
      for (const c of data.content.choices) {
        if (!c.label.trim() && !c.image_asset_id) {
          issues.push({ field: `content.choices.${c.id}`, message: 'Add text or an image to each step.', severity: 'error' });
        }
        if (choiceIds.has(c.id)) {
          issues.push({ field: `content.choices.${c.id}`, message: `Duplicate choice ID "${c.id}".`, severity: 'error' });
        }
        choiceIds.add(c.id);
      }
      const orderIds = data.answer_key.evaluator.correct_order;
      const orderSet = new Set(orderIds);
      if (orderIds.length !== choiceIds.size || orderSet.size !== choiceIds.size) {
        issues.push({
          field: 'answer_key.evaluator.correct_order',
          message: 'Correct order must include every choice ID exactly once.',
          severity: 'error',
        });
      } else {
        for (const id of orderIds) {
          if (!choiceIds.has(id)) {
            issues.push({
              field: 'answer_key.evaluator.correct_order',
              message: `Unknown choice ID "${id}" in correct_order.`,
              severity: 'error',
            });
          }
        }
      }
      break;
    }
  }

  return issues;
}

export function isItemValid(item: unknown): boolean {
  return validateStudyItem(item).filter((i) => i.severity === 'error').length === 0;
}
