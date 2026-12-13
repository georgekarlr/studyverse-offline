import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckSquare,
  Gamepad2,
  Search,
  Square,
  Wand2,
} from 'lucide-react';
import { ITEM_TYPE_CATALOG } from '../../../data/seedStudySet';
import { isModuleCompatibleWithItem } from '../../../engine/gameRegistry';
import type {
  GameModuleRecord,
  StudyItemType,
  StudyLayoutMode,
  StudyQueueItem,
} from '../../../types/study';
import type { PracticeExperienceKind } from '../../../engine/practiceSetupPolicy';
import { getItemSummaryText, getItemTypeLabel, ItemTypeIcon } from '../../ui/ItemTypeIcon';

interface QueueInspectorProps {
  experience: PracticeExperienceKind;
  effectiveLayout: StudyLayoutMode;
  supportedSessionTypes: readonly StudyItemType[];
  queue: readonly StudyQueueItem[];
  standardModules: readonly GameModuleRecord[];
  onToggleIncluded: (queueKey: string, included: boolean) => void;
  onSetAllVisibleIncluded: (visibleKeys: ReadonlySet<string>, included: boolean) => void;
  onAssignModule: (queueKey: string, module: GameModuleRecord) => void;
  onBulkAssign: (targetModule: GameModuleRecord, filterType?: StudyItemType) => void;
  onResetAllToStandard: () => void;
  onReorder: (fromIndex: number, toIndex: number) => void;
}

export function QueueInspector({
  experience,
  effectiveLayout,
  supportedSessionTypes,
  queue,
  standardModules,
  onToggleIncluded,
  onSetAllVisibleIncluded,
  onAssignModule,
  onBulkAssign,
  onResetAllToStandard,
  onReorder,
}: QueueInspectorProps) {
  const isStandard = experience === 'standard';
  const [filterText, setFilterText] = useState('');
  const [filterType, setFilterType] = useState<StudyItemType | 'all'>('all');
  const [bulkTypeTarget, setBulkTypeTarget] = useState<StudyItemType | 'all'>('multiple_choice');
  const [bulkModuleId, setBulkModuleId] = useState<string>(() => {
    const firstGame = standardModules.find((m) => m.id !== 'standard');
    return firstGame?.id ?? 'standard';
  });

  const moduleMap = new Map(standardModules.map((m) => [m.id, m]));
  const bulkCompatibleModules = standardModules.filter(
    (m) => bulkTypeTarget === 'all' || isModuleCompatibleWithItem(m, bulkTypeTarget)
  );
  const supportedSessionSet = new Set(supportedSessionTypes);

  const visibleEntries = queue
    .map((entry, idx) => ({ entry, idx }))
    .filter(({ entry }) => {
      if (filterType !== 'all' && entry.item.item_type !== filterType) return false;
      if (!filterText.trim()) return true;
      const q = filterText.toLowerCase();
      return (
        getItemSummaryText(entry.item.data).toLowerCase().includes(q) ||
        entry.studySetTitle.toLowerCase().includes(q) ||
        getItemTypeLabel(entry.item.item_type).toLowerCase().includes(q)
      );
    });

  return (
    <div className="space-y-4">
      {/* Standard-only Bulk & Per-Item Module Controls (hidden in Session Game path) */}
      {isStandard && (
        <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <Gamepad2 className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <span>
                Installed Standard Modules:{' '}
                {standardModules.map((m) => m.name).join(' · ')}
              </span>
            </div>
            <button
              type="button"
              onClick={onResetAllToStandard}
              className="min-h-[44px] px-2 text-xs font-medium text-indigo-600 dark:text-sky-300 hover:underline"
            >
              Reset all items to Study Standard
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Bulk Assign:
            </span>
            <select
              aria-label="Bulk target item type"
              disabled={effectiveLayout === 'paper_mode'}
              value={bulkTypeTarget}
              onChange={(e) => {
                const nextType = e.target.value as StudyItemType | 'all';
                setBulkTypeTarget(nextType);
                const firstCompatible = standardModules.find(
                  (m) => nextType === 'all' || isModuleCompatibleWithItem(m, nextType)
                );
                if (firstCompatible) setBulkModuleId(firstCompatible.id);
              }}
              className="holo-input min-h-[44px] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              <option value="all">All Compatible Items</option>
              {ITEM_TYPE_CATALOG.map((c) => (
                <option key={c.type} value={c.type}>
                  All {c.label}
                </option>
              ))}
            </select>

            <span className="text-xs text-slate-400" aria-hidden="true">→</span>

            <select
              aria-label="Bulk target module"
              disabled={effectiveLayout === 'paper_mode'}
              value={bulkModuleId}
              onChange={(e) => setBulkModuleId(e.target.value)}
              className="holo-input min-h-[44px] rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-50"
            >
              {bulkCompatibleModules.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                  {m.bundle_name ? ` (${m.bundle_name})` : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              disabled={effectiveLayout === 'paper_mode'}
              onClick={() => {
                const target = moduleMap.get(bulkModuleId);
                if (target) {
                  onBulkAssign(target, bulkTypeTarget === 'all' ? undefined : bulkTypeTarget);
                }
              }}
              className="holo-btn-primary min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Apply Module</span>
            </button>
          </div>

          {effectiveLayout === 'paper_mode' && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Paper Mode runs all items using Study Standard; per-item assignments are disabled while Paper Mode is active.
            </p>
          )}
        </div>
      )}

      {/* Queue Inspector List */}
      <div className="holo-card-subtle rounded-2xl overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                type="search"
                value={filterText}
                onChange={(e) => setFilterText(e.target.value)}
                placeholder="Filter items…"
                aria-label="Filter study queue items"
                className="holo-input min-h-[44px] rounded-xl pl-8 pr-3 py-1 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <select
              aria-label="Filter queue by item type"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as StudyItemType | 'all')}
              className="holo-input min-h-[44px] rounded-xl px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
            >
              <option value="all">All Types</option>
              {ITEM_TYPE_CATALOG.map((c) => (
                <option key={c.type} value={c.type}>
                  {c.shortLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                onSetAllVisibleIncluded(
                  new Set(visibleEntries.map((v) => v.entry.queueKey)),
                  true
                )
              }
              className="holo-btn-secondary min-h-[44px] inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200"
            >
              <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Select Visible</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onSetAllVisibleIncluded(
                  new Set(visibleEntries.map((v) => v.entry.queueKey)),
                  false
                )
              }
              className="holo-btn-secondary min-h-[44px] inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-medium text-slate-700 dark:text-slate-200"
            >
              <Square className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exclude Visible</span>
            </button>
          </div>
        </div>

        {visibleEntries.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
            {queue.length === 0
              ? 'Select at least one Study Set with valid items to review your queue.'
              : 'No items match your current queue filter.'}
          </div>
        ) : (
          <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-700/50">
            {visibleEntries.map(({ entry, idx }) => {
              const compatibleMods = standardModules.filter((m) =>
                isModuleCompatibleWithItem(m, entry.item.item_type)
              );
              const isUnsupportedForGame =
                !isStandard &&
                entry.included &&
                !supportedSessionSet.has(entry.item.item_type);

              return (
                <div
                  key={entry.queueKey}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                    isUnsupportedForGame
                      ? 'bg-amber-500/10'
                      : entry.included
                      ? ''
                      : 'bg-slate-200/30 dark:bg-slate-900/40 opacity-60'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      aria-label={`Include item ${idx + 1}`}
                      checked={entry.included}
                      onChange={(e) => onToggleIncluded(entry.queueKey, e.target.checked)}
                      className="h-4 w-4 rounded accent-indigo-600 shrink-0"
                    />

                    <span className="font-mono text-slate-400 tabular-nums w-6 shrink-0">
                      {idx + 1}.
                    </span>

                    <ItemTypeIcon
                      type={entry.item.item_type}
                      className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0"
                    />

                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                        {getItemSummaryText(entry.item.data)}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {getItemTypeLabel(entry.item.item_type)} · {entry.studySetTitle}
                        {isUnsupportedForGame ? ' · Unsupported by selected game' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="flex min-w-0 items-center gap-2 w-full sm:w-auto justify-end">
                    {isStandard && (
                      <select
                        aria-label={`Module for item ${idx + 1}`}
                        value={entry.moduleId}
                        disabled={!entry.included || effectiveLayout === 'paper_mode'}
                        onChange={(e) => {
                          const chosen = moduleMap.get(e.target.value);
                          if (chosen) onAssignModule(entry.queueKey, chosen);
                        }}
                        className="holo-input min-h-[44px] rounded-xl px-2.5 py-1 text-xs font-medium min-w-0 flex-1 sm:flex-none max-w-[200px] text-slate-900 dark:text-slate-100 disabled:opacity-50"
                      >
                        {compatibleMods.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.id === 'standard' ? 'Study Standard' : m.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        aria-label={`Move item ${idx + 1} earlier`}
                        disabled={idx === 0}
                        onClick={() => onReorder(idx, idx - 1)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 disabled:opacity-30"
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move item ${idx + 1} later`}
                        disabled={idx === queue.length - 1}
                        onClick={() => onReorder(idx, idx + 1)}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 disabled:opacity-30"
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
