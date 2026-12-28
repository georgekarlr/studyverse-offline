import type { MatchingEntry, StudyIllustration, StudyItemType } from '../types/study';

export function getItemTypeLabel(type: StudyItemType): string {
  switch (type) {
    case 'flashcard':
      return 'Flashcard';
    case 'multiple_choice':
      return 'Multiple Choice';
    case 'multiple_select':
      return 'Multiple Select';
    case 'short_answer':
      return 'Question and Answer';
    case 'fill_blank':
      return 'Fill in the Blank';
    case 'matching':
      return 'Matching';
    case 'ordering':
      return 'Ordering';
  }
}

export function getItemSummaryText(data: {
  item_type: StudyItemType;
  content: StudyIllustration & {
    front?: string;
    question?: string;
    prompt?: string;
    left?: readonly MatchingEntry[];
  };
}): string {
  const c = data.content;
  if (c.image_asset_id && !String(c.front ?? c.question ?? c.prompt ?? '').trim()) {
    return String(c.image_alt || getItemTypeLabel(data.item_type) + ' · Image');
  }
  switch (data.item_type) {
    case 'flashcard':
      return String(c.front ?? 'Untitled flashcard');
    case 'multiple_choice':
    case 'multiple_select':
    case 'short_answer':
      return String(c.question ?? 'Untitled question');
    case 'fill_blank':
    case 'ordering':
      return String(c.prompt ?? 'Untitled prompt');
    case 'matching': {
      const left = Array.isArray(c.left) ? c.left : [];
      return left.length > 0
        ? `Match ${left.length} pairs (${String(left[0].label || 'Image')}…)`
        : 'Matching pairs';
    }
  }
}
