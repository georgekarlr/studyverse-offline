import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Sparkles, Upload, X } from 'lucide-react';
import type { StudyRepository } from '../../persistence/repository';
import {
  importStudySetTransactional,
  type DuplicatePolicy,
  type ImportReport,
} from '../../services/studyService';
import { StudyJsonAiPromptModal } from '../editor/StudyJsonAiPromptModal';

interface ImportStudySetModalProps {
  open: boolean;
  repo: StudyRepository;
  onImported: (studySetId: string) => void;
  onClose: () => void;
}

export function ImportStudySetModal({
  open,
  repo,
  onImported,
  onClose,
}: ImportStudySetModalProps) {
  const [titleOverride, setTitleOverride] = useState('');
  const [jsonInput, setJsonInput] = useState('');
  const [duplicatePolicy, setDuplicatePolicy] = useState<DuplicatePolicy>('keep_both');
  const [allowPartial, setAllowPartial] = useState(false);
  const [report, setReport] = useState<ImportReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [aiGuideOpen, setAiGuideOpen] = useState(false);

  if (!open || typeof document === 'undefined') return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setJsonInput(reader.result);
        setReport(null);
      }
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    setBusy(true);
    try {
      const res = await importStudySetTransactional(repo, jsonInput, {
        fallbackTitle: titleOverride.trim() || 'Imported Study Set',
        duplicatePolicy,
        allowPartial,
      });
      setReport(res);
      if (res.ok && res.importedSet) {
        onImported(res.importedSet.id);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      {createPortal(
        <div
      className="app-setup-overlay app-import-overlay fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-set-title"
    >
      <div className="app-setup-panel app-import-panel holo-modal w-full min-w-0 max-w-2xl rounded-2xl overflow-hidden flex flex-col">
        <div className="app-setup-heading flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-4">
          <h2
            id="import-set-title"
            className="text-lg font-semibold text-slate-900 dark:text-slate-100"
          >
            Import Study Set JSON
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close import modal"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-200/60 dark:hover:bg-slate-800/70"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="app-import-body p-4 sm:p-6 space-y-4 min-h-0 min-w-0 overflow-y-auto overscroll-contain">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="import-title"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                Study Set Title (used if JSON lacks metadata)
              </label>
              <input
                id="import-title"
                type="text"
                value={titleOverride}
                onChange={(e) => setTitleOverride(e.target.value)}
                placeholder="e.g., Biology Chapter 4"
                className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>

            <div>
              <label
                htmlFor="import-dup"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
              >
                If Title Already Exists
              </label>
              <select
                id="import-dup"
                value={duplicatePolicy}
                onChange={(e) => setDuplicatePolicy(e.target.value as DuplicatePolicy)}
                className="holo-input w-full rounded-xl px-3 py-2 text-sm text-slate-900 dark:text-slate-100"
              >
                <option value="keep_both">Keep both (import as copy)</option>
                <option value="replace">Replace existing Study Set</option>
                <option value="skip">Skip if duplicate</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <label className="holo-btn-secondary inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>Choose JSON File</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={handleFileChange}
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

          <div>
            <label
              htmlFor="import-json-text"
              className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1"
            >
              Or Paste StudyVerse JSON ({'{ "items": [...] }'})
            </label>
            <textarea
              id="import-json-text"
              rows={8}
              value={jsonInput}
              onChange={(e) => {
                setJsonInput(e.target.value);
                setReport(null);
              }}
              placeholder='{ "items": [ ... ] }'
              className="w-full rounded-xl border border-slate-300/70 dark:border-slate-700 bg-slate-950/90 p-3 font-mono text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={allowPartial}
              onChange={(e) => setAllowPartial(e.target.checked)}
              className="h-4 w-4 rounded accent-indigo-600"
            />
            <span>Import valid items even if some items fail validation</span>
          </label>

          {report && !report.ok && (
            <div
              role="alert"
              className="rounded-xl border border-rose-400/50 bg-rose-500/10 p-3.5 text-xs text-rose-900 dark:text-rose-100 space-y-2"
            >
              <div className="font-semibold">{report.error}</div>
              {report.rejectedItems.length > 0 && (
                <ul className="list-disc pl-4 space-y-1">
                  {report.rejectedItems.slice(0, 5).map((rej) => (
                    <li key={rej.index}>
                      Item #{rej.index + 1} ({rej.itemType ?? 'unknown'}): {rej.errors.join('; ')}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="app-setup-footer flex shrink-0 flex-wrap items-center justify-end gap-3 border-t border-slate-200/70 dark:border-slate-700/50 px-4 sm:px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            className="holo-btn-secondary rounded-xl px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !jsonInput.trim()}
            onClick={() => void handleImport()}
            className="holo-btn-primary rounded-xl px-5 py-2 text-sm font-semibold disabled:opacity-40"
          >
            {busy ? 'Validating…' : 'Import Study Set'}
          </button>
        </div>
      </div>
    </div>,
    document.body
      )}
      <StudyJsonAiPromptModal
        open={aiGuideOpen}
        onClose={() => setAiGuideOpen(false)}
        onUseReferenceJson={(text) => {
          setJsonInput(text);
          setReport(null);
        }}
      />
    </>
  );
}
