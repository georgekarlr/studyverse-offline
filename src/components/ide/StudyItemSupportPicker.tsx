import React from 'react';
import {Check} from 'lucide-react';
import {ITEM_TYPE_CATALOG} from '../../data/seedStudySet';
import {ACTIVE_STUDY_ITEM_TYPES, type StudyItemType} from '../../types/study';
import {getItemTypeLabel, ItemTypeIcon} from '../ui/ItemTypeIcon';

/** Session games always cover the same catalog in the editor, guide and import review. */
export function SessionItemSupport() {
  return (
    <div className="space-y-1 text-xs">
      <strong className="text-slate-800 dark:text-slate-200">
        All {ACTIVE_STUDY_ITEM_TYPES.length} study item types included
      </strong>
      <p className="text-slate-600 dark:text-slate-400">
        {ACTIVE_STUDY_ITEM_TYPES.map(getItemTypeLabel).join(', ')}
      </p>
    </div>
  );
}

/** Shared single/multi-selection surface; selection policy belongs to caller. */
export function StudyItemSupportPicker({selectedTypes,onSelectType}:{selectedTypes:readonly StudyItemType[];onSelectType:(type:StudyItemType)=>void}){
return (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
            {ITEM_TYPE_CATALOG.map((cat) => {
              const selected = selectedTypes.includes(cat.type);
              return (
                <button
                  key={cat.type}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => onSelectType(cat.type)}
                  className={`holo-card-interactive min-w-0 rounded-2xl p-3 sm:p-4 text-left flex flex-col justify-between gap-2 ${
                    selected
                      ? '!border-indigo-500 ring-2 ring-sky-400/30 bg-indigo-500/8 dark:bg-sky-500/10'
                      : ''
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <ItemTypeIcon
                        type={cat.type}
                        className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0"
                      />
                      <span className="min-w-0 break-words">{cat.label}</span>
                    </span>
                    {selected && (
                      <Check
                        className="h-4 w-4 text-indigo-600 dark:text-sky-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </div>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                    {cat.description}
                  </p>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {cat.gradingSummary}
                  </div>
                </button>
              );
            })}
          </div>
);
}
