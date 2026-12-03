import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Code2, FileUp, LayoutGrid, Sparkles, X } from 'lucide-react';
import { CANONICAL_SEED_FIXTURE, ITEM_TYPE_CATALOG } from '../../data/seedStudySet';
import {
  parseStudyItemsJsonImport,
  type StudyItemsImportResult,
} from '../../services/studyService';
import { isActiveStudyItemType, type CanonicalStudyItem, type StudyItemType } from '../../types/study';
import { ItemTypeIcon } from '../ui/ItemTypeIcon';
import { StudyJsonAiPromptModal } from './StudyJsonAiPromptModal';

interface ItemTypePickerModalProps {
  open: boolean;
  onSelect: (type: StudyItemType) => void;
  onImportItems: (items: CanonicalStudyItem[]) => void;
  onClose: () => void;
}

type PickerTab = 'type' | 'json';
type SampleChoice = StudyItemType | 'multi_array';

export function ItemTypePickerModal({
  open,
  onSelect,
  onImportItems,
  onClose,
}: ItemTypePickerModalProps) {
  const [tab, setTab] = useState<PickerTab>('type');
  const [sampleChoice, setSampleChoice] = useState<SampleChoice>('multiple_choice');
  const [jsonInput, setJsonInput] = useState('');
  const [allowPartial, setAllowPartial] = useState(false);
  const [importResult, setImportResult] = useState<StudyItemsImportResult | null>(null);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    setTab('type');
    setJsonInput('');
    setAllowPartial(false);
    setImportResult(null);
    setAiGuideOpen(false);
  }, [open]);

  useEffect(() => {
    if (!open || aiGuideOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, aiGuideOpen, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result);
        setImportResult(null);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handleInsertSample = () => {
    if (sampleChoice === 'multi_array') {
      const samplePair = CANONICAL_SEED_FIXTURE.items.slice(0, 2);
      setJsonInput(JSON.stringify(samplePair, null, 2));
    } else {
      const found =
        CANONICAL_SEED_FIXTURE.items.find((it) => it.item_type === sampleChoice) ??
        CANONICAL_SEED_FIXTURE.items[0];
      setJsonInput(JSON.stringify(found, null, 2));
    }
    setImportResult(null);
  };

  const handleImportSubmit = () => {
    const res = parseStudyItemsJsonImport(jsonInput, { allowPartial });
    setImportResult(res);
    if (res.ok && res.validItems.length > 0) {
      onImportItems(res.validItems);
    }
  };

  const modalContent = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="item-picker-title"
      onClick={onClose}
    >
      <div
        className="holo-modal w-full max-w-3xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] flex flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Fixed Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 dark:border-slate-700/50 px-5 sm:px-6 py-4 shrink-0">
          <div className="min-w-0">
            <h2
              id="item-picker-title"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              Create Study Item
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Choose an interactive format or import one or more items directly from JSON.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close item picker"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 dark:text-slate-400 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Mode Switcher Bar */}
        <div className="border-b border-slate-200/70 dark:border-slate-700/50 bg-slate-100/50 dark:bg-slate-900/40 px-5 sm:px-6 py-2.5 shrink-0">
          <div
            role="tablist"
            aria-label="Create study item method"
            className="inline-flex w-full sm:w-auto items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-950/60 p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'type'}
              onClick={() => setTab('type')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                tab === 'type'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Choose Activity Type</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'json'}
              onClick={() => setTab('json')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-all ${
                tab === 'json'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Import JSON</span>
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        {tab === 'type' ? (
          <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {ITEM_TYPE_CATALOG.filter(entry=>isActiveStudyItemType(entry.type)).map((entry) => (
                <button
                  key={entry.type}
                  type="button"
                  onClick={() => onSelect(entry.type)}
                  className="holo-card-interactive group flex items-start gap-3.5 rounded-2xl p-4 text-left focus-visible:outline-2 focus-visible:outline-sky-500"
                >
                  <span className="holo-emblem flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white">
                    <ItemTypeIcon type={entry.type} className="h-5 w-5" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm font-semibold text-slate-900 dark:text-slate-100">
                      <span>{entry.label}</span>
                      <span aria-hidden="true" className="text-slate-400">
                        ·
                      </span>
                      <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                        {entry.gradingSummary}
                      </span>
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {entry.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer whitespace-nowrap">
                    <FileUp className="h-4 w-4" aria-hidden="true" />
                    <span>Upload .json File</span>
                    <input
                      type="file"
                      accept=".json,application/json"
                      onChange={handleFileUpload}
                      className="sr-only"
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => setAiGuideOpen(true)}
                    className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-indigo-700 dark:text-sky-300 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI Prompt Guide</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label htmlFor="item-json-sample-select" className="sr-only">
                    Sample JSON template
                  </label>
                  <select
                    id="item-json-sample-select"
                    value={sampleChoice}
                    onChange={(e) => setSampleChoice(e.target.value as SampleChoice)}
                    className="holo-input rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    {ITEM_TYPE_CATALOG.filter(entry=>isActiveStudyItemType(entry.type)).map((entry) => (
                      <option key={entry.type} value={entry.type}>
                        Sample: {entry.label}
                      </option>
                    ))}
                    <option value="multi_array">Sample: Multi-Item Array (2)</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleInsertSample}
                    className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                    <span>Insert Sample</span>
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="create-item-json-input"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
                >
                  Study Item JSON (single item object, array of items, or {'{ "items": [...] }'})
                </label>
                <textarea
                  id="create-item-json-input"
                  rows={11}
                  value={jsonInput}
                  onChange={(e) => {
                    setJsonInput(e.target.value);
                    setImportResult(null);
                  }}
                  placeholder={`{\n  "item_type": "multiple_choice",\n  "content": { "question": "...", "options": [...] },\n  "answer_key": { "grading_policy": "auto", "evaluator": { "strategy": "single_choice", "correct_choice_id": "a" } }\n}`}
                  className="w-full rounded-xl border border-slate-300/70 dark:border-slate-700 bg-slate-950/95 p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-400 focus:outline-none"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={allowPartial}
                  onChange={(e) => {
                    setAllowPartial(e.target.checked);
                    setImportResult(null);
                  }}
                  className="h-4 w-4 rounded accent-indigo-600"
                />
                <span>Import valid items even if some items fail validation</span>
              </label>

              {importResult && !importResult.ok && (
                <div
                  role="alert"
                  className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3.5 text-xs text-rose-900 dark:text-rose-100 space-y-2"
                >
                  <div className="font-semibold">{importResult.error}</div>
                  {importResult.rejectedItems.length > 0 && (
                    <ul className="list-disc pl-4 space-y-1">
                      {importResult.rejectedItems.slice(0, 5).map((rej) => (
                        <li key={rej.index}>
                          Item #{rej.index + 1} ({rej.itemType ?? 'unknown'}):{' '}
                          {rej.errors.join('; ')}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-5 sm:px-6 py-4 shrink-0">
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Validated offline against StudyVerse item schemas before adding.
              </span>
              <div className="flex items-center gap-2.5 ml-auto">
                <button
                  type="button"
                  onClick={onClose}
                  className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!jsonInput.trim()}
                  onClick={handleImportSubmit}
                  className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40 whitespace-nowrap"
                >
                  Add Item from JSON
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );

  return (
    <>
      {createPortal(modalContent, document.body)}
      <StudyJsonAiPromptModal
        open={aiGuideOpen}
        onClose={() => setAiGuideOpen(false)}
        onUseReferenceJson={(text) => {
          setJsonInput(text);
          setImportResult(null);
        }}
      />
    </>
  );
}
