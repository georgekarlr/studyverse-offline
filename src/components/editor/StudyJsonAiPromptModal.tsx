import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Code2, Copy, Download, FileJson, Sparkles, X } from 'lucide-react';
import { ITEM_TYPE_CATALOG } from '../../data/seedStudySet';
import {
  ALL_STUDY_ITEM_TYPES,
  buildSelectedItemsReferenceJson,
  buildStudyItemJsonAiPrompt,
} from '../../engine/aiPromptGuide';
import type { StudyItemType } from '../../types/study';
import { ItemTypeIcon } from '../ui/ItemTypeIcon';

interface StudyJsonAiPromptModalProps {
  open: boolean;
  onClose: () => void;
  onUseReferenceJson?: (jsonText: string) => void;
}

type PreviewTab = 'prompt' | 'json';

async function copyTextWithFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to execCommand fallback
  }

  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.setAttribute('readonly', '');
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function StudyJsonAiPromptModal({
  open,
  onClose,
  onUseReferenceJson,
}: StudyJsonAiPromptModalProps) {
  const [selectedTypes, setSelectedTypes] = useState<StudyItemType[]>(ALL_STUDY_ITEM_TYPES);
  const [itemsPerType, setItemsPerType] = useState<number>(1);
  const [focusNote, setFocusNote] = useState('');
  const [previewTab, setPreviewTab] = useState<PreviewTab>('prompt');
  const [copiedTarget, setCopiedTarget] = useState<'prompt' | 'json' | null>(null);

  useEffect(() => {
    if (!open) return;
    setCopiedTarget(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [open, onClose]);

  const orderedSelected = useMemo(
    () => ALL_STUDY_ITEM_TYPES.filter((t) => selectedTypes.includes(t)),
    [selectedTypes]
  );

  const promptText = useMemo(
    () =>
      orderedSelected.length === 0
        ? ''
        : buildStudyItemJsonAiPrompt({
            selectedTypes: orderedSelected,
            itemsPerType,
            focusNote,
          }),
    [orderedSelected, itemsPerType, focusNote]
  );

  const selectedJsonText = useMemo(
    () => buildSelectedItemsReferenceJson(orderedSelected),
    [orderedSelected]
  );

  if (!open || typeof document === 'undefined') return null;

  const totalItems = orderedSelected.length * itemsPerType;

  const toggleType = (type: StudyItemType) => {
    setSelectedTypes((prev) =>
      prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]
    );
    setCopiedTarget(null);
  };

  const handleCopyPrompt = async () => {
    if (!promptText) return;
    const ok = await copyTextWithFallback(promptText);
    if (ok) {
      setCopiedTarget('prompt');
      window.setTimeout(() => setCopiedTarget((c) => (c === 'prompt' ? null : c)), 2200);
    }
  };

  const handleCopyJson = async () => {
    if (orderedSelected.length === 0) return;
    const ok = await copyTextWithFallback(selectedJsonText);
    if (ok) {
      setCopiedTarget('json');
      window.setTimeout(() => setCopiedTarget((c) => (c === 'json' ? null : c)), 2200);
    }
  };

  const handleDownloadPrompt = () => {
    if (!promptText) return;
    const blob = new Blob([promptText], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'studyverse-import-json-ai-prompt.md';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  const modalMarkup = (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-json-ai-guide-title"
      onClick={onClose}
    >
      <div
        className="holo-modal w-full max-w-4xl max-h-[calc(100vh-1.5rem)] sm:max-h-[calc(100vh-2rem)] flex flex-col rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-200/70 dark:border-slate-700/50 px-5 sm:px-6 py-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="holo-emblem flex h-9 w-9 items-center justify-center rounded-xl text-white shrink-0">
              <Sparkles className="h-4 w-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2
                id="study-json-ai-guide-title"
                className="text-base sm:text-lg font-semibold text-slate-900 dark:text-slate-100 truncate"
              >
                Import JSON AI Prompt Guide
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Uses your current AI chat topic and automatically builds strict schema rules and JSON examples for the selected item types.
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label="Close Import JSON AI Prompt Guide"
            onClick={onClose}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70 dark:text-slate-400 shrink-0"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-4">
          {/* Item Type Multi-Selector */}
          <div className="holo-card-subtle rounded-2xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                1. Select Study Item Types ({orderedSelected.length} of {ALL_STUDY_ITEM_TYPES.length} selected ·{' '}
                <span className="tabular-nums">{totalItems} items total</span>)
              </div>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTypes(ALL_STUDY_ITEM_TYPES);
                    setCopiedTarget(null);
                  }}
                  className="text-indigo-600 dark:text-sky-300 font-medium hover:underline"
                >
                  Select All (8)
                </button>
                <span aria-hidden="true" className="text-slate-400">
                  ·
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedTypes([]);
                    setCopiedTarget(null);
                  }}
                  className="text-slate-500 dark:text-slate-400 font-medium hover:underline"
                >
                  Clear
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {ITEM_TYPE_CATALOG.map((entry) => {
                const selected = selectedTypes.includes(entry.type);
                return (
                  <button
                    key={entry.type}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => toggleType(entry.type)}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left text-xs font-medium transition-all ${
                      selected
                        ? 'border-sky-400/80 bg-indigo-500/12 dark:bg-sky-500/15 text-slate-900 dark:text-white shadow-sm'
                        : 'border-slate-200/80 dark:border-slate-700/60 text-slate-600 dark:text-slate-400 hover:border-indigo-400/60'
                    }`}
                  >
                    <ItemTypeIcon
                      type={entry.type}
                      className={`h-3.5 w-3.5 shrink-0 ${
                        selected ? 'text-indigo-500 dark:text-sky-400' : 'text-slate-400'
                      }`}
                    />
                    <span className="truncate flex-1">{entry.shortLabel}</span>
                    {selected && (
                      <Check
                        className="h-3.5 w-3.5 text-emerald-500 dark:text-emerald-400 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 pt-1">
              <div className="sm:col-span-4">
                <label
                  htmlFor="ai-json-items-per-type"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Items Per Selected Type
                </label>
                <select
                  id="ai-json-items-per-type"
                  value={itemsPerType}
                  onChange={(e) => {
                    setItemsPerType(Number(e.target.value));
                    setCopiedTarget(null);
                  }}
                  className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                >
                  {[1, 2, 3, 4, 5].map((n) => (
                    <option key={n} value={n}>
                      {n} per type ({orderedSelected.length * n} total)
                    </option>
                  ))}
                </select>
              </div>

              <div className="sm:col-span-8">
                <label
                  htmlFor="ai-json-focus-note"
                  className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Topic Source (Defaults to Earlier Chat / Conversation)
                </label>
                <input
                  id="ai-json-focus-note"
                  type="text"
                  value={focusNote}
                  onChange={(e) => {
                    setFocusNote(e.target.value);
                    setCopiedTarget(null);
                  }}
                  placeholder="Optional refinement (leave blank to use the topic discussed in your AI chat)"
                  className="holo-input w-full rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
          </div>

          {orderedSelected.length === 0 ? (
            <div
              role="alert"
              className="rounded-xl border border-amber-400/50 bg-amber-500/10 px-4 py-3 text-xs font-medium text-amber-900 dark:text-amber-200"
            >
              Select at least one study item type above to generate the AI prompt and matching JSON template.
            </div>
          ) : (
            <div className="space-y-2.5">
              {/* Preview Tabs */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="tablist"
                  aria-label="Prompt or JSON format view"
                  className="inline-flex items-center gap-1 rounded-xl bg-slate-200/70 dark:bg-slate-950/60 p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewTab === 'prompt'}
                    onClick={() => setPreviewTab('prompt')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      previewTab === 'prompt'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>AI Prompt ({totalItems} items)</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={previewTab === 'json'}
                    onClick={() => setPreviewTab('json')}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-all ${
                      previewTab === 'json'
                        ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                    }`}
                  >
                    <FileJson className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Selected JSON Format ({orderedSelected.length})</span>
                  </button>
                </div>

                {onUseReferenceJson && (
                  <button
                    type="button"
                    onClick={() => {
                      onUseReferenceJson(selectedJsonText);
                      onClose();
                    }}
                    className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold text-indigo-700 dark:text-sky-300 whitespace-nowrap"
                  >
                    <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Use Sample JSON in Importer</span>
                  </button>
                )}
              </div>

              {previewTab === 'prompt' ? (
                <div>
                  <label htmlFor="ai-json-prompt-output" className="sr-only">
                    Generated Import JSON AI Prompt
                  </label>
                  <textarea
                    id="ai-json-prompt-output"
                    readOnly
                    rows={14}
                    value={promptText}
                    className="w-full rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-[#090E1C] p-3.5 font-mono text-xs leading-relaxed text-slate-100 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="ai-json-format-output" className="sr-only">
                    Selected Study Item Types Reference JSON Format
                  </label>
                  <textarea
                    id="ai-json-format-output"
                    readOnly
                    rows={14}
                    value={selectedJsonText}
                    className="w-full rounded-xl border border-slate-300/70 dark:border-slate-700/80 bg-[#090E1C] p-3.5 font-mono text-xs leading-relaxed text-emerald-200 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-slate-200/70 dark:border-slate-700/50 px-5 sm:px-6 py-4 shrink-0">
          <button
            type="button"
            disabled={orderedSelected.length === 0}
            onClick={handleDownloadPrompt}
            className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Download .md</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <button
              type="button"
              disabled={orderedSelected.length === 0}
              onClick={() => void handleCopyJson()}
              className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40 whitespace-nowrap"
            >
              {copiedTarget === 'json' ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                  <span>Copied JSON!</span>
                </>
              ) : (
                <>
                  <FileJson className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
                  <span>Copy Selected JSON</span>
                </>
              )}
            </button>

            <button
              type="button"
              disabled={orderedSelected.length === 0}
              onClick={() => void handleCopyPrompt()}
              className="holo-btn-primary inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40 whitespace-nowrap"
            >
              {copiedTarget === 'prompt' ? (
                <>
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copied Prompt!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Copy AI Prompt</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(modalMarkup, document.body);
}
