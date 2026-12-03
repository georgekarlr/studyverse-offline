import React from 'react';
import { createPortal } from 'react-dom';
import { Keyboard, X } from 'lucide-react';

interface IdeShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUTS = [
  { keys: 'Ctrl / Cmd + P', action: 'Quick Open any file across nested folders' },
  { keys: 'Ctrl / Cmd + F', action: 'Find and Replace inside the active file' },
  { keys: 'Ctrl / Cmd + Shift + F', action: 'Search across all files in the project' },
  { keys: 'Ctrl / Cmd + /', action: 'Toggle line comment on current line or selection' },
  { keys: 'Ctrl / Cmd + D', action: 'Duplicate current line or selected lines' },
  { keys: 'Tab / Shift + Tab', action: 'Indent or outdent current line or selection' },
  { keys: 'Ctrl / Cmd + S', action: 'Save module files to local SQLite library' },
  { keys: 'Ctrl / Cmd + Enter', action: 'Run module in Live Test Stage' },
];

export function IdeShortcutsModal({ open, onClose }: IdeShortcutsModalProps) {
  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="IDE Keyboard Shortcuts"
      onClick={onClose}
    >
      <div
        className="holo-modal w-full max-w-md rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/80 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
            <span className="holo-emblem flex h-6 w-6 items-center justify-center rounded-lg text-white shrink-0">
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            </span>
            <span>IDE Keyboard Shortcuts</span>
          </div>
          <button
            type="button"
            aria-label="Close Shortcuts"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="divide-y divide-slate-200/60 dark:divide-slate-800/80 px-4 py-2">
          {SHORTCUTS.map((item) => (
            <div key={item.keys} className="flex items-center justify-between gap-4 py-2.5 text-xs">
              <span className="text-slate-700 dark:text-slate-300">{item.action}</span>
              <kbd className="holo-card-subtle rounded-lg px-2 py-0.5 font-mono text-[11px] font-medium text-slate-800 dark:text-slate-200 whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );
}
