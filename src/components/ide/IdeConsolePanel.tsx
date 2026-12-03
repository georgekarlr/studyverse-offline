import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Copy,
  Maximize2,
  Minimize2,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { ProjectDiagnostic } from '../../engine/multiFileBundler';
import type { IdeConsoleEntry } from '../games/GeneralModuleGames';

interface IdeConsolePanelProps {
  activeTab: 'problems' | 'console';
  diagnostics: ProjectDiagnostic[];
  consoleEntries: IdeConsoleEntry[];
  onChangeTab: (tab: 'problems' | 'console') => void;
  onSelectProblemFile: (path: string, line?: number) => void;
  onClearConsole: () => void;
}

export function IdeConsolePanel({
  activeTab,
  diagnostics,
  consoleEntries,
  onChangeTab,
  onSelectProblemFile,
  onClearConsole,
}: IdeConsolePanelProps) {
  const [expanded, setExpanded] = useState(false);
  const [consoleFilter, setConsoleFilter] = useState<'all' | 'errors' | 'logs'>('all');
  const [copiedLogs, setCopiedLogs] = useState(false);

  const filteredEntries = useMemo(() => {
    if (consoleFilter === 'errors') {
      return consoleEntries.filter((e) => e.level === 'error' || e.level === 'warn');
    }
    if (consoleFilter === 'logs') {
      return consoleEntries.filter((e) => e.level === 'log' || e.level === 'info');
    }
    return consoleEntries;
  }, [consoleEntries, consoleFilter]);

  const handleCopyConsole = async () => {
    try {
      const text = filteredEntries
        .map((e) => `[${e.timestamp}] ${e.level.toUpperCase()} ${e.text}`)
        .join('\n');
      await navigator.clipboard.writeText(text);
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 1200);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <section
      aria-label="IDE Problems and Console"
      className="holo-card min-w-0 rounded-2xl overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/80 px-3 py-1.5 bg-slate-100/45 dark:bg-slate-900/45">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeTab('problems')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'problems'
                ? 'holo-btn-secondary text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <AlertCircle
              className={`h-3.5 w-3.5 ${
                diagnostics.length > 0 ? 'text-rose-500' : 'text-slate-400'
              }`}
              aria-hidden="true"
            />
            <span className="tabular-nums">Problems ({diagnostics.length})</span>
          </button>

          <button
            type="button"
            onClick={() => onChangeTab('console')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap ${
              activeTab === 'console'
                ? 'holo-btn-secondary text-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <Terminal className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
            <span className="tabular-nums">Console ({consoleEntries.length})</span>
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {activeTab === 'console' && (
            <>
              <div className="holo-card-subtle flex items-center rounded-lg p-0.5 text-[11px]">
                {(['all', 'logs', 'errors'] as const).map((level) => (
                  <button
                    key={level}
                    type="button"
                    onClick={() => setConsoleFilter(level)}
                    className={`rounded-md px-2 py-0.5 font-medium capitalize transition-colors ${
                      consoleFilter === level
                        ? 'holo-btn-primary'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    {level}
                  </button>
                ))}
              </div>
              {consoleEntries.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => void handleCopyConsole()}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    <Copy className="h-3 w-3" aria-hidden="true" />
                    <span>{copiedLogs ? 'Copied' : 'Copy'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClearConsole}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    <span>Clear</span>
                  </button>
                </>
              )}
            </>
          )}

          <button
            type="button"
            aria-label={expanded ? 'Compact panel height' : 'Expand panel height'}
            title={expanded ? 'Compact panel height' : 'Expand panel height'}
            onClick={() => setExpanded((v) => !v)}
            className="rounded p-1 text-slate-500 hover:bg-slate-200/70 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            {expanded ? (
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      <div
        className={`${
          expanded ? 'max-h-[260px] min-h-[160px]' : 'max-h-[140px] min-h-[88px]'
        } overflow-y-auto p-2.5 font-mono text-xs`}
      >
        {activeTab === 'problems' ? (
          diagnostics.length === 0 ? (
            <div className="text-slate-500 dark:text-slate-400 font-sans py-2 px-1">
              No syntax or import errors detected across project files.
            </div>
          ) : (
            <ul className="space-y-1">
              {diagnostics.map((diag, idx) => (
                <li key={`${diag.filePath}_${idx}`}>
                  <button
                    type="button"
                    onClick={() => onSelectProblemFile(diag.filePath, diag.line)}
                    className="w-full flex items-start gap-2 rounded-md px-2 py-1.5 text-left hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                  >
                    <AlertCircle className="h-3.5 w-3.5 text-rose-500 shrink-0 mt-0.5" aria-hidden="true" />
                    <span className="font-semibold text-rose-600 dark:text-rose-400 shrink-0">
                      {diag.filePath}
                      {diag.line ? `:${diag.line}` : ''}
                    </span>
                    <span className="text-slate-700 dark:text-slate-200 break-words">
                      {diag.message}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : filteredEntries.length === 0 ? (
          <div className="text-slate-500 dark:text-slate-400 font-sans py-2 px-1">
            {consoleEntries.length === 0
              ? 'Console output from your module (console.log / warn / error) will appear here when running the Live Test Stage.'
              : 'No console entries match the active filter.'}
          </div>
        ) : (
          <ul className="space-y-1">
            {filteredEntries.map((entry) => (
              <li
                key={entry.id}
                className={`flex items-start gap-2 rounded px-2 py-1 ${
                  entry.level === 'error'
                    ? 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-200'
                    : entry.level === 'warn'
                    ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-200'
                    : 'text-slate-700 dark:text-slate-200'
                }`}
              >
                <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                  {entry.timestamp}
                </span>
                <span className="text-[11px] font-semibold uppercase shrink-0">
                  {entry.level}
                </span>
                <span className="break-all whitespace-pre-wrap">{entry.text}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
