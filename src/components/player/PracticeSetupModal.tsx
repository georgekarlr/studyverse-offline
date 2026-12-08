import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  CheckSquare,
  Clock,
  FileText,
  Gamepad2,
  Layers,
  Search,
  Shuffle,
  SlidersHorizontal,
  Square,
  Wand2,
  X,
} from 'lucide-react';
import { ITEM_TYPE_CATALOG } from '../../data/seedStudySet';
import {sessionGameEligibility} from '../../engine/runtime/sessionEligibility';
import {
  resolveModuleSessionRequirements,
  resolveSessionSelectionDefaults,
} from '../../engine/runtime/sessionCompatibility';
import { filterModulesByIntegrationType } from '../../engine/gameIntegrationTypes';
import {
  assignModuleToQueueItem,
  buildStudyQueue,
  bulkAssignModuleToQueue,
  isModuleCompatibleWithItem,
  reorderQueueItem,
  toggleQueueItemIncluded,
} from '../../engine/gameRegistry';
import type {
  AnswerCheckMode,
  GameModuleRecord,
  ItemProgressSummary,
  PracticeLaunchConfig,
  StudyItemType,
  StudyLayoutMode,
  StudyModeType,
  StudyQueueItem,
  StudySetWithItems,
} from '../../types/study';
import { getItemSummaryText, getItemTypeLabel, ItemTypeIcon } from '../ui/ItemTypeIcon';

export type { PracticeLaunchConfig };

interface PracticeSetupModalProps {
  open: boolean;
  sets: StudySetWithItems[];
  initialSelectedSetIds: string[];
  installedModules: GameModuleRecord[];
  /** Supplied by the host only when session games are ready, or by internal tests. */
  sessionProjects?:readonly GameModuleRecord[];
  sessionAssetBearingIds?:readonly string[];
  itemProgressBySet: Map<string, Map<string, ItemProgressSummary>>;
  defaultTimerEnabled?: boolean;
  defaultTimerSeconds?: number;
  onLaunch: (config: PracticeLaunchConfig) => void;
  onClose: () => void;
}

const MODES: Array<{ id: StudyModeType; label: string }> = [
  { id: 'standard_practice', label: 'Standard Practice' },
  { id: 'mixed_practice', label: 'Mixed Practice (Shuffled)' },
  { id: 'flashcard_review', label: 'Flashcard Review' },
  { id: 'review_incorrect', label: 'Review Incorrect' },
  { id: 'by_item_type', label: 'By Item Type' },
  { id: 'custom', label: 'Custom Modular Session' },
];

const TIMER_MINUTE_PRESETS = [2, 5, 10, 15, 30];

export function PracticeSetupModal({
  open,
  sets,
  initialSelectedSetIds,
  installedModules,
  sessionProjects=[],
  sessionAssetBearingIds=[],
  itemProgressBySet,
  defaultTimerEnabled = false,
  defaultTimerSeconds = 300,
  onLaunch,
  onClose,
}: PracticeSetupModalProps) {
  const [selectedSetIds, setSelectedSetIds] = useState<string[]>(initialSelectedSetIds);
  const [mode, setMode] = useState<StudyModeType>('standard_practice');
  const [shuffle, setShuffle] = useState(false);
  const [sessionModuleId,setSessionModuleId]=useState('');
  const [encounterMode,setEncounterMode]=useState<'standard'|'completion'|'mastery'>('standard');
  const [layout, setLayout] = useState<StudyLayoutMode>('one_at_a_time');
  const [itemsPerPage, setItemsPerPage] = useState<number>(5);
  const [checkMode, setCheckMode] = useState<AnswerCheckMode>('after_answering');
  const [ordinaryCheckMode, setOrdinaryCheckMode] = useState<AnswerCheckMode>('after_answering');
  const [showCorrectAnswer,setShowCorrectAnswer]=useState(false);
  const [repeatIncorrect,setRepeatIncorrect]=useState(false);
  const [timerEnabled, setTimerEnabled] = useState<boolean>(defaultTimerEnabled);
  const [timerMinutes, setTimerMinutes] = useState<number>(
    Math.max(1, Math.round(defaultTimerSeconds / 60) || 5)
  );

  const [queue, setQueue] = useState<StudyQueueItem[]>(() => {
    const initialSets = sets.filter((s) => initialSelectedSetIds.includes(s.id));
    return buildStudyQueue(initialSets, { defaultModuleId: 'standard' });
  });

  const standardModules = filterModulesByIntegrationType(installedModules, 'standard_study');

  // Queue inspector controls
  const [filterText, setFilterText] = useState('');
  const [filterType, setFilterType] = useState<StudyItemType | 'all'>('all');
  const [bulkTypeTarget, setBulkTypeTarget] = useState<StudyItemType | 'all'>('multiple_choice');
  const [bulkModuleId, setBulkModuleId] = useState<string>(() => {
    const firstGame = standardModules.find((m) => m.id !== 'standard');
    return firstGame?.id ?? 'standard';
  });

  // Keep queue synchronized when user toggles which Study Sets are checked
  const toggleSetSelected = (setId: string) => {
    setSelectedSetIds((prev) => {
      const nextIds = prev.includes(setId)
        ? prev.filter((id) => id !== setId)
        : [...prev, setId];

      setQueue((currQueue) => {
        const existingMap = new Map(currQueue.map((e) => [e.queueKey, e]));
        const nextSets = sets.filter((s) => nextIds.includes(s.id));
        const rebuilt = buildStudyQueue(nextSets, { defaultModuleId: 'standard' });
        // Preserve existing order + user's per-item module/included choices for items already in queue
        const keptInOldOrder = currQueue.filter((e) => nextIds.includes(e.studySetId));
        const keptKeys = new Set(keptInOldOrder.map((e) => e.queueKey));
        const newlyAdded = rebuilt.filter((e) => !keptKeys.has(e.queueKey));
        return [...keptInOldOrder, ...newlyAdded].map((entry) => existingMap.get(entry.queueKey) ?? entry);
      });

      return nextIds;
    });
  };

  // Sync mode shortcuts (e.g. Flashcard Review / Review Incorrect) cleanly when mode changes
  useEffect(() => {
    if (mode === 'flashcard_review') {
      setQueue((prev) =>
        prev.map((entry) => ({
          ...entry,
          included: entry.item.item_type === 'flashcard',
          moduleId: entry.item.item_type === 'flashcard' ? 'standard' : entry.moduleId,
        }))
      );
    } else if (mode === 'review_incorrect') {
      setQueue((prev) =>
        prev.map((entry) => {
          const prog = itemProgressBySet.get(entry.studySetId)?.get(entry.item.id);
          return { ...entry, included: Boolean(prog?.needs_review) };
        })
      );
    }
  }, [mode, itemProgressBySet]);

  if (!open || typeof document === 'undefined') return null;

  const moduleMap = new Map(standardModules.map((m) => [m.id, m]));
  const includedEntries = queue.filter((e) => e.included);
  const sessionSelected=Boolean(sessionModuleId);
  const selectedSession=sessionProjects.find(m=>m.id===sessionModuleId);
  let sessionRequirements: ReturnType<typeof resolveModuleSessionRequirements> = null;
  let sessionRequirementsError = '';
  try {
    sessionRequirements = sessionSelected ? resolveModuleSessionRequirements(selectedSession) : null;
  } catch (err) {
    sessionRequirementsError = err instanceof Error ? err.message : 'Invalid session requirements metadata.';
  }
  const sessionCompatibility = sessionSelected
    ? resolveSessionSelectionDefaults({
        requirements: sessionRequirements,
        context: 'selected_session',
        currentCheckMode: checkMode,
        currentEncounterMode: encounterMode,
      })
    : null;
  const effectiveCheckMode: AnswerCheckMode = sessionSelected
    ? sessionCompatibility?.checkMode ?? 'after_answering'
    : checkMode;
  const effectiveEncounterMode = sessionSelected
    ? sessionCompatibility?.encounterMode ?? 'completion'
    : 'standard';
  const eligibility = sessionSelected
    ? sessionGameEligibility(
        selectedSession,
        includedEntries,
        layout,
        sessionAssetBearingIds,
        { checkMode: effectiveCheckMode, encounterMode: effectiveEncounterMode }
      )
    : null;
  const encounterInvalid =
    sessionSelected && effectiveEncounterMode !== 'standard' && effectiveCheckMode !== 'after_answering';
  const sessionInvalid = Boolean(sessionRequirementsError) || eligibility?.ok === false || encounterInvalid;
  const gameAssignedCount = sessionSelected?includedEntries.length:includedEntries.filter((e) => e.moduleId !== 'standard').length;
  const effectiveShuffle = mode === 'mixed_practice' ? true : shuffle;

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

  const handleBulkApply = () => {
    if(sessionSelected)return;
    const targetMod = moduleMap.get(bulkModuleId);
    if (!targetMod) return;
    setQueue((prev) =>
      bulkAssignModuleToQueue(
        prev,
        targetMod,
        bulkTypeTarget === 'all' ? undefined : bulkTypeTarget
      )
    );
  };

  const handleSetAllIncluded = (val: boolean) => {
    const visibleKeys = new Set(visibleEntries.map((v) => v.entry.queueKey));
    setQueue((prev) =>
      prev.map((entry) =>
        visibleKeys.has(entry.queueKey) ? { ...entry, included: val } : entry
      )
    );
  };

  const handleResetAllToStandard = () => {
    if(sessionSelected)return;
    setQueue((prev) => prev.map((entry) => ({ ...entry, moduleId: 'standard' })));
  };

  const bulkCompatibleModules = standardModules.filter(
    (m) => bulkTypeTarget === 'all' || isModuleCompatibleWithItem(m, bulkTypeTarget)
  );

  return createPortal(
    <div
      className="app-setup-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="practice-setup-title"
    >
      <div className="app-setup-panel holo-modal min-w-0 w-full max-w-5xl rounded-2xl overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="app-setup-heading flex items-center justify-between border-b border-slate-200/70 dark:border-slate-700/50 px-3 sm:px-6 py-4 shrink-0">
          <div>
            <h2
              id="practice-setup-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Configure Study Session & Game Modules
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              {selectedSetIds.length} set(s) · {includedEntries.length} of {queue.length} items included ·{' '}
              {gameAssignedCount} assigned to game modules
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close study configurator"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 min-w-0 p-3 sm:p-6 space-y-5 overflow-y-auto flex-1">
          {/* 1. Multi-Set Selection & Study Mode */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="holo-card-subtle lg:col-span-7 rounded-2xl p-4 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  1. Include Study Sets ({selectedSetIds.length} selected)
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Combine 1 or multiple sets
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-36 overflow-y-auto pr-1">
                {sets.map((s) => {
                  const checked = selectedSetIds.includes(s.id);
                  return (
                    <label
                      key={s.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'border-sky-400/70 bg-indigo-500/10 dark:bg-sky-500/10'
                          : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleSetSelected(s.id)}
                          className="h-4 w-4 rounded accent-indigo-600 shrink-0"
                        />
                        <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
                          {s.title}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                        {s.items.length}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="holo-card-subtle lg:col-span-5 rounded-2xl p-4 space-y-3">
              <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                2. Session Mode
              </div>
              <select
                aria-label="Study mode"
                value={mode}
                onChange={(e) => setMode(e.target.value as StudyModeType)}
                className="holo-input w-full rounded-xl px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
              >
                {MODES.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                Studying enters Focus Study mode automatically so you can concentrate without top navigation distractions.
              </p>
            </div>
          </div>

          {/* Study Standard settings */}
          <section
            aria-labelledby="study-standard-settings-heading"
            className="holo-card-subtle rounded-2xl p-4 sm:p-5 space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/70 dark:border-slate-700/50 pb-3.5">
              <div className="flex items-start gap-2.5">
                <SlidersHorizontal
                  className="h-4 w-4 text-indigo-500 dark:text-sky-400 mt-0.5 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <h3
                    id="study-standard-settings-heading"
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100"
                  >
                    Study Standard settings
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Set your layout, item order, answer-checking mode and test duration.
                  </p>
                </div>
              </div>
            </div>

            {/* Layout: How should Study Items appear? */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  How should Study Items appear?
                </span>
                {layout === 'paper_mode' && (
                  <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span>Items per page:</span>
                    <select
                      aria-label="Items per page"
                      value={itemsPerPage}
                      onChange={(e) => setItemsPerPage(Number(e.target.value))}
                      className="holo-input rounded-lg px-2 py-1 text-xs font-mono text-slate-900 dark:text-slate-100"
                    >
                      <option value={3}>3</option>
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    layout === 'one_at_a_time'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="study-layout-mode"
                    value="one_at_a_time"
                    checked={layout === 'one_at_a_time'}
                    onChange={() => setLayout('one_at_a_time')}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <Layers className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                      <span>One item at a time</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      The original Study Standard player, one question per screen.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    layout === 'paper_mode'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="study-layout-mode"
                    value="paper_mode"
                    checked={layout === 'paper_mode'}
                    onChange={() => setLayout('paper_mode')}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <FileText className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                      <span>Paper Mode</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      Answer several questions together, then move to the next page. Study Standard only.
                    </p>
                  </div>
                </label>
              </div>

              {layout === 'paper_mode' && gameAssignedCount > 0 && (
                <p className="text-[11px] text-amber-600 dark:text-amber-300">
                  Note: {gameAssignedCount} item(s) are assigned to custom game modules; Paper Mode runs all items using Study Standard.
                </p>
              )}
            </div>

            {/* Study Item order & Test duration */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-1">
              {/* Study Item order */}
              <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Study Item order
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-sky-300">
                    <Shuffle className="h-3 w-3" aria-hidden="true" />
                    <span>{effectiveShuffle ? 'Shuffled' : 'Fixed order'}</span>
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={mode === 'mixed_practice'}
                    aria-pressed={!effectiveShuffle}
                    onClick={() => setShuffle(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      !effectiveShuffle
                        ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                        : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Arranged · your selected item order
                  </button>
                  <button
                    type="button"
                    disabled={mode === 'mixed_practice'}
                    aria-pressed={effectiveShuffle}
                    onClick={() => setShuffle(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      effectiveShuffle
                        ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                        : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Shuffle on launch
                  </button>
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  Shuffle applies when a new practice starts. Your arranged selection stays saved, and the order stays fixed throughout that practice.
                </p>
              </div>

              {/* Test duration */}
              <div className="rounded-xl border border-slate-200/70 dark:border-slate-700/50 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    <Clock className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                    <span>Test duration</span>
                  </span>
                  <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    {timerEnabled ? `${timerMinutes} min limit` : 'Untimed'}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    aria-pressed={!timerEnabled}
                    onClick={() => setTimerEnabled(false)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      !timerEnabled
                        ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                        : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Untimed
                  </button>
                  <button
                    type="button"
                    aria-pressed={timerEnabled}
                    onClick={() => setTimerEnabled(true)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors ${
                      timerEnabled
                        ? 'border-sky-400 bg-indigo-500/15 text-indigo-700 dark:text-sky-200 font-semibold'
                        : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Timed
                  </button>

                  {timerEnabled && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {TIMER_MINUTE_PRESETS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setTimerMinutes(m)}
                          className={`rounded-lg px-2 py-1 text-[11px] font-mono tabular-nums border ${
                            timerMinutes === m
                              ? 'border-indigo-400 bg-indigo-500/20 text-indigo-700 dark:text-sky-200 font-semibold'
                              : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-300'
                          }`}
                        >
                          {m}m
                        </button>
                      ))}
                      <input
                        type="number"
                        min={1}
                        max={180}
                        aria-label="Test duration minutes"
                        value={timerMinutes}
                        onChange={(e) =>
                          setTimerMinutes(Math.max(1, Math.min(180, Number(e.target.value) || 1)))
                        }
                        className="holo-input w-16 rounded-lg px-2 py-1 text-xs font-mono tabular-nums text-slate-900 dark:text-slate-100"
                      />
                    </div>
                  )}
                </div>

                <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                  {timerEnabled
                    ? 'A countdown timer runs in Focus Study and submits your session automatically when time expires.'
                    : 'Study at your own pace with no countdown timer.'}
                </p>
              </div>
            </div>

            {/* Answer-checking mode: When should answers be checked? */}
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                When should answers be checked?
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 cursor-pointer transition-colors ${
                    effectiveCheckMode === 'after_answering'
                      ? 'border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="answer-checking-mode"
                    value="after_answering"
                    checked={effectiveCheckMode === 'after_answering'}
                    onChange={() => {
                      setCheckMode('after_answering');
                      if (!sessionSelected) setOrdinaryCheckMode('after_answering');
                    }}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                      <span>Check after answering</span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      See the result after each saved response. You can practice again.
                    </p>
                  </div>
                </label>

                <label
                  className={`flex items-start gap-3 rounded-xl border p-3.5 transition-colors ${
                    sessionCompatibility?.lockedCheckMode === 'after_answering'
                      ? 'opacity-50 cursor-not-allowed border-slate-200/60 dark:border-slate-700/40'
                      : effectiveCheckMode === 'review_at_end'
                      ? 'cursor-pointer border-sky-400/80 bg-indigo-500/10 dark:bg-sky-500/10'
                      : 'cursor-pointer border-slate-200/80 dark:border-slate-700/60 hover:border-indigo-400/60'
                  }`}
                >
                  <input
                    type="radio"
                    name="answer-checking-mode"
                    value="review_at_end"
                    checked={effectiveCheckMode === 'review_at_end'}
                    disabled={sessionCompatibility?.lockedCheckMode === 'after_answering'}
                    onChange={() => {
                      setCheckMode('review_at_end');
                      if (!sessionSelected) setOrdinaryCheckMode('review_at_end');
                    }}
                    className="mt-0.5 h-4 w-4 accent-indigo-600 shrink-0"
                  />
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Review answers at the end
                    </div>
                    <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                      {sessionCompatibility?.lockedCheckMode === 'after_answering'
                        ? 'Disabled for this continuous session game, which requires Check after answering.'
                        : 'Keep results hidden until you finish. Download once while online to study and see device-calculated scores offline; sync later for official results.'}
                    </p>
                  </div>
                </label>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-start gap-3 rounded-xl border border-slate-200/70 dark:border-slate-700/50 p-3.5 cursor-pointer">
                <input type="checkbox" checked={showCorrectAnswer} onChange={e=>setShowCorrectAnswer(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" />
                <div className="space-y-1"><span className="text-xs font-semibold">Show correct answer</span><p className="text-[11px] text-slate-500 dark:text-slate-400">{effectiveCheckMode==='review_at_end'?'Reveal answers and explanations only in the final review.':'Reveal answers and explanations after submission; otherwise show only the result.'} Flashcards still flip normally.</p></div>
              </label>
              <label className="flex items-start gap-3 rounded-xl border border-slate-200/70 dark:border-slate-700/50 p-3.5 cursor-pointer">
                <input type="checkbox" checked={repeatIncorrect} onChange={e=>setRepeatIncorrect(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-indigo-600" />
                <div className="space-y-1"><span className="text-xs font-semibold">Repeat incorrect answers</span><p className="text-[11px] text-slate-500 dark:text-slate-400">Prepare another review round of submitted incorrect or partially correct items. Continue from results until no incorrect answers remain, or stop at any round. Each round is saved separately with a fresh timer if enabled.</p></div>
              </label>
            </div>
          </section>

          {(sessionProjects.length>0||sessionSelected)&&<section className="holo-card-subtle rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-semibold">Session Game</h3>
            <label className="block text-xs">Game for entire study session
              <select aria-label="Session game" className="holo-input mt-1 w-full rounded-xl p-2 text-sm" value={sessionModuleId} onChange={e=>{
                const nextId = e.target.value;
                setSessionModuleId(nextId);
                if (!nextId) {
                  setEncounterMode('standard');
                  setCheckMode(ordinaryCheckMode);
                  return;
                }
                const nextMod = sessionProjects.find((m) => m.id === nextId);
                try {
                  const req = resolveModuleSessionRequirements(nextMod);
                  const resolved = resolveSessionSelectionDefaults({
                    requirements: req,
                    context: 'selected_session',
                    currentCheckMode: ordinaryCheckMode,
                    preferDefault: true,
                  });
                  setEncounterMode(resolved.encounterMode);
                  setCheckMode(resolved.checkMode);
                } catch {
                  setEncounterMode('completion');
                  setCheckMode('after_answering');
                }
              }}>
                <option value="">Study Standard / per-item modules</option>
                {sessionSelected&&!selectedSession&&<option value={sessionModuleId}>Unavailable session game</option>}
                {sessionProjects.map(m=>{const allowed=sessionGameEligibility(m,includedEntries,layout,sessionAssetBearingIds);return <option key={m.id} value={m.id} disabled={!allowed.ok&&m.id!==sessionModuleId}>{m.name}{!allowed.ok?' (incompatible)':''}</option>;})}
              </select>
            </label>
            {sessionSelected&&<div className="space-y-2 rounded-xl border border-slate-200/70 dark:border-slate-700/50 p-3"><label className="block text-xs font-medium">Session progression<select aria-label="Session progression" className="holo-input mt-1 w-full rounded-xl p-2 text-sm" value={effectiveEncounterMode} onChange={e=>{
              const nextEncounter = e.target.value as typeof encounterMode;
              setEncounterMode(nextEncounter);
              if (nextEncounter !== 'standard') {
                setCheckMode('after_answering');
              }
            }}>
              {sessionCompatibility?.allowedEncounterModes.includes('completion') && <option value="completion">Continuous encounter · Completion</option>}
              {sessionCompatibility?.allowedEncounterModes.includes('mastery') && <option value="mastery">Continuous encounter · Mastery</option>}
              {sessionCompatibility?.allowedEncounterModes.includes('standard') && <option value="standard">Normal session game (legacy compatible)</option>}
            </select></label><p className="text-xs text-slate-500 dark:text-slate-400">{sessionCompatibility?.requiresContinuousEncounter ? 'Continuous Session Games default to Completion and require Check after answering. Completion advances once across all items (repeat incorrect adds one review pass). Mastery requires full credit and repeats misses until corrected. The same game stays mounted; the study timer continues during questions.' : 'This session game explicitly declares legacy Normal support alongside any listed continuous options. Completion advances across all items; Mastery requires full credit until corrected. Continuous modes require Check after answering. The study timer continues during questions.'}</p>{encounterInvalid&&<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">Select Check after answering to use this progression.</p>}</div>}
            {sessionRequirementsError?<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{sessionRequirementsError}</p>:eligibility&&!eligibility.ok?<p role="alert" className="text-xs text-rose-600 dark:text-rose-300">{eligibility.reason}{eligibility.missingTypes?.length?' Missing: '+eligibility.missingTypes.map(getItemTypeLabel).join(', ')+'.':''} Choose another game or adjust the queue.</p>:sessionSelected?<p className="text-xs">One game instance handles all included items. Per-item assignments are preserved but not used.</p>:<p className="text-xs">Choose an installed session game that supports every included item, or retain Standard per-item assignments.</p>}
          </section>}
          {/* 2. Installed Modules & Bulk Assign Toolbar */}
          <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Gamepad2 className="h-4 w-4 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                <span>
                  Installed Modules in Study Standard:{' '}
                  {standardModules.map((m) => m.name).join(' · ')}
                </span>
              </div>
              <button
                type="button"
                disabled={sessionSelected}
                onClick={handleResetAllToStandard}
                className="text-xs font-medium text-indigo-600 dark:text-sky-300 hover:underline"
              >
                Reset all items to Study Standard
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                Bulk Assign:
              </span>
              <select
                aria-label="Bulk target item type" disabled={sessionSelected}
                value={bulkTypeTarget}
                onChange={(e) => {
                  const nextType = e.target.value as StudyItemType | 'all';
                  setBulkTypeTarget(nextType);
                  const firstCompatible = standardModules.find(
                    (m) => nextType === 'all' || isModuleCompatibleWithItem(m, nextType)
                  );
                  if (firstCompatible) setBulkModuleId(firstCompatible.id);
                }}
                className="holo-input rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="all">All Compatible Items</option>
                {ITEM_TYPE_CATALOG.map((c) => (
                  <option key={c.type} value={c.type}>
                    All {c.label}
                  </option>
                ))}
              </select>

              <span className="text-xs text-slate-400">→</span>

              <select
                aria-label="Bulk target module" disabled={sessionSelected}
                value={bulkModuleId}
                onChange={(e) => setBulkModuleId(e.target.value)}
                className="holo-input rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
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
                disabled={sessionSelected}
                onClick={handleBulkApply}
                className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold"
              >
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Apply Module</span>
              </button>
            </div>
          </div>

          {/* 3. Arrangeable Per-Item Queue */}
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
                    className="holo-input rounded-xl pl-8 pr-3 py-1 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <select
                  aria-label="Filter queue by item type"
                  value={filterType}
                  onChange={(e) => setFilterType(e.target.value as StudyItemType | 'all')}
                  className="holo-input rounded-xl px-2.5 py-1 text-xs text-slate-900 dark:text-slate-100"
                >
                  <option value="all">All Types</option>
                  {ITEM_TYPE_CATALOG.map((c) => (
                    <option key={c.type} value={c.type}>
                      {c.shortLabel}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => handleSetAllIncluded(true)}
                  className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200"
                >
                  <CheckSquare className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Select Visible</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleSetAllIncluded(false)}
                  className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-medium text-slate-700 dark:text-slate-200"
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Exclude Visible</span>
                </button>
              </div>
            </div>

            {visibleEntries.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                {queue.length === 0
                  ? 'Select at least one Study Set with valid items to configure your session.'
                  : 'No items match your current queue filter.'}
              </div>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200/60 dark:divide-slate-700/50">
                {visibleEntries.map(({ entry, idx }) => {
                  const compatibleMods = standardModules.filter((m) =>
                    isModuleCompatibleWithItem(m, entry.item.item_type)
                  );
                  return (
                    <div
                      key={entry.queueKey}
                      className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 px-4 py-2.5 text-xs ${
                        entry.included
                          ? ''
                          : 'bg-slate-200/30 dark:bg-slate-900/40 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <input
                          type="checkbox"
                          aria-label={`Include item ${idx + 1}`}
                          checked={entry.included}
                          onChange={(e) =>
                            setQueue((prev) =>
                              toggleQueueItemIncluded(prev, entry.queueKey, e.target.checked)
                            )
                          }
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
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto justify-end">
                        <select
                          aria-label={`Module for item ${idx + 1}`}
                          value={entry.moduleId}
                          disabled={sessionSelected || !entry.included || layout === 'paper_mode'}
                          onChange={(e) => {
                            const chosen = moduleMap.get(e.target.value);
                            if (!chosen) return;
                            setQueue((prev) =>
                              assignModuleToQueueItem(prev, entry.queueKey, chosen)
                            );
                          }}
                          className="holo-input rounded-xl px-2.5 py-1 text-xs font-medium max-w-[200px] text-slate-900 dark:text-slate-100 disabled:opacity-50"
                        >
                          {compatibleMods.map((m) => (
                            <option key={m.id} value={m.id}>
                              {m.id === 'standard' ? 'Study Standard' : m.name}
                            </option>
                          ))}
                        </select>

                        <div className="flex items-center gap-0.5">
                          <button
                            type="button"
                            aria-label={`Move item ${idx + 1} earlier`}
                            disabled={idx === 0}
                            onClick={() =>
                              setQueue((prev) => reorderQueueItem(prev, idx, idx - 1))
                            }
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 disabled:opacity-30"
                          >
                            <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Move item ${idx + 1} later`}
                            disabled={idx === queue.length - 1}
                            onClick={() =>
                              setQueue((prev) => reorderQueueItem(prev, idx, idx + 1))
                            }
                            className="rounded p-1 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 disabled:opacity-30"
                          >
                            <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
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

        {/* Footer */}
        <div className="app-setup-footer flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-3 sm:px-6 py-3 sm:py-4 shrink-0">
          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Ready: {includedEntries.length} item(s) ·{' '}
            {layout === 'paper_mode' ? `Paper Mode (${itemsPerPage}/page)` : 'One item at a time'} ·{' '}
            {sessionSelected && effectiveEncounterMode !== 'standard'
              ? `Continuous ${effectiveEncounterMode === 'mastery' ? 'Mastery' : 'Completion'} · `
              : ''}
            {effectiveCheckMode === 'review_at_end' ? 'Review at end' : 'Check after answering'} · {showCorrectAnswer?'Show answers':'Results only'}{repeatIncorrect?' · Repeat incorrect':''}
          </span>
          <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onClose}
              className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={includedEntries.length === 0 || sessionInvalid}
              onClick={() => {
                if(!includedEntries.length||sessionInvalid)return;
                onLaunch({
                  sessionModuleId:sessionModuleId||undefined,
                  encounterMode:sessionSelected&&effectiveEncounterMode!=='standard'?effectiveEncounterMode:undefined,
                  mode,
                  queue: includedEntries,
                  shuffle: effectiveShuffle,
                  layout,
                  itemsPerPage,
                  checkMode: effectiveCheckMode,
                  showCorrectAnswer,
                  repeatIncorrect,
                  timerEnabled,
                  timerSeconds: Math.max(60, timerMinutes * 60),
                });
              }}
              className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
            >
              Start Study Session
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
