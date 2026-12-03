import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { FileCode2, FileJson, FileText, Search, X } from 'lucide-react';
import { filterQuickOpenFiles } from '../../engine/ideHelpers';
import { getFileLanguage } from '../../engine/multiFileBundler';
import type { GameModuleFile } from '../../types/study';

interface IdeQuickOpenModalProps {
  open: boolean;
  files: GameModuleFile[];
  entryFilePath: string;
  dirtyPaths: Set<string>;
  onSelectFile: (path: string) => void;
  onClose: () => void;
}

function QuickFileIcon({ path }: { path: string }) {
  const lang = getFileLanguage(path);
  if (lang === 'json') {
    return <FileJson className="h-4 w-4 text-amber-500 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'css') {
    return <FileText className="h-4 w-4 text-sky-500 shrink-0" aria-hidden="true" />;
  }
  if (lang === 'jsx') {
    return <FileCode2 className="h-4 w-4 text-cyan-500 shrink-0" aria-hidden="true" />;
  }
  return <FileCode2 className="h-4 w-4 text-indigo-500 shrink-0" aria-hidden="true" />;
}

export function IdeQuickOpenModal({
  open,
  files,
  entryFilePath,
  dirtyPaths,
  onSelectFile,
  onClose,
}: IdeQuickOpenModalProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  const matches = useMemo(() => filterQuickOpenFiles(files, query), [files, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelectedIndex(0);
    }
  }, [open]);

  useEffect(() => {
    if (selectedIndex >= matches.length) {
      setSelectedIndex(Math.max(0, matches.length - 1));
    }
  }, [matches.length, selectedIndex]);

  if (!open || typeof document === 'undefined') return null;

  const handleChoose = (path: string) => {
    onSelectFile(path);
    onClose();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (matches.length === 0 ? 0 : (prev + 1) % matches.length));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) =>
        matches.length === 0 ? 0 : (prev - 1 + matches.length) % matches.length
      );
      return;
    }
    if (e.key === 'Enter' && matches[selectedIndex]) {
      e.preventDefault();
      handleChoose(matches[selectedIndex].path);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/60 backdrop-blur-sm p-4 pt-20"
      role="dialog"
      aria-modal="true"
      aria-label="Quick Open File"
      onClick={onClose}
    >
      <div
        className="holo-modal w-full max-w-lg rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <div className="flex items-center gap-2.5 border-b border-slate-200/70 dark:border-slate-800/80 px-3.5 py-2.5">
          <Search className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          <label htmlFor="ide-quick-open-input" className="sr-only">
            Filter project files by name or path
          </label>
          <input
            id="ide-quick-open-input"
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Go to file (e.g. hud.js or src/game/)..."
            className="flex-1 bg-transparent font-mono text-xs sm:text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            aria-label="Close Quick Open"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800/70">
          {matches.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              No matching files found in this module.
            </div>
          ) : (
            matches.map((file, idx) => {
              const parts = file.path.split('/');
              const fileName = parts.pop() ?? file.path;
              const folder = parts.join('/');
              const active = idx === selectedIndex;
              const isEntry = file.path === entryFilePath;
              const isDirty = dirtyPaths.has(file.path);

              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => handleChoose(file.path)}
                  onMouseEnter={() => setSelectedIndex(idx)}
                  className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <QuickFileIcon path={file.path} />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 font-mono text-xs font-semibold truncate">
                        <span>{fileName}</span>
                        {isDirty && <span className="text-amber-500">*</span>}
                      </div>
                      {folder && (
                        <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {folder}
                        </div>
                      )}
                    </div>
                  </div>
                  {isEntry && (
                    <span className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                      Entry
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
