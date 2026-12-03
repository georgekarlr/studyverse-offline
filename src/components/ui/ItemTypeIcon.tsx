import React from 'react';
import {
  ArrowUpDown,
  CheckSquare,
  CircleDot,
  Layers,
  Link2,
  TextCursorInput,
} from 'lucide-react';
import type { StudyItemType } from '../../types/study';

export function ItemTypeIcon({
  type,
  className = 'w-4 h-4',
}: {
  type: StudyItemType;
  className?: string;
}) {
  switch (type) {
    case 'flashcard':
      return <Layers className={className} aria-hidden="true" />;
    case 'multiple_choice':
      return <CircleDot className={className} aria-hidden="true" />;
    case 'multiple_select':
      return <CheckSquare className={className} aria-hidden="true" />;
    case 'short_answer':
    case 'fill_blank':
      return <TextCursorInput className={className} aria-hidden="true" />;
    case 'matching':
      return <Link2 className={className} aria-hidden="true" />;
    case 'ordering':
      return <ArrowUpDown className={className} aria-hidden="true" />;
  }
}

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

export function getItemSummaryText(data: { item_type: StudyItemType; content: Record<string, unknown> }): string {
  const c = data.content;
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
        ? `Match ${left.length} pairs (${String((left[0] as { label?: string }).label ?? '')}…)`
        : 'Matching pairs';
    }
  }
}
