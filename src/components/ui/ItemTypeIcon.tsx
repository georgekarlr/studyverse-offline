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

export { getItemSummaryText, getItemTypeLabel } from '../../engine/studyItemLabels';

