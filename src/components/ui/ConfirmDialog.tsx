import React, { useEffect, useId, useRef } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  discardLabel?: string;
  confirmDisabled?: boolean;
  /** Acknowledgment only: no Cancel, Escape, or backdrop dismissal. */
  confirmOnly?: boolean;
  /** Center and use an opaque panel without changing dismissal behavior. */
  centered?: boolean;
  destructive?: boolean;
  onConfirm: () => void;
  onDiscard?: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  discardLabel,
  confirmDisabled = false,
  confirmOnly = false,
  centered = false,
  destructive = false,
  onConfirm,
  onDiscard,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const confirmBtnRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
        previousFocusRef.current = document.activeElement;
      }
      if (!dialog.open) {
        dialog.showModal();
      }
      (confirmOnly ? confirmBtnRef : cancelBtnRef).current?.focus();
    } else {
      if (dialog.open) {
        dialog.close();
      }
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && prev.isConnected) {
        prev.focus();
      }
    }
  }, [open, confirmOnly]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onCancel={(event) => {
        event.preventDefault();
        if (!confirmOnly) onCancel();
      }}
      onClick={(event) => {
        if (!confirmOnly && event.target === event.currentTarget) {
          onCancel();
        }
      }}
      className="app-confirm-dialog m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/60 backdrop:backdrop-blur-sm"
    >
      {open && (
        <div className={`app-confirm-panel holo-modal w-full rounded-2xl p-6 ${confirmOnly || centered ? 'app-top-layer-panel text-center' : 'text-left'}`}>
          <h2
            id={titleId}
            className="text-lg font-semibold text-slate-900 dark:text-slate-100"
          >
            {title}
          </h2>
          <p
            id={descId}
            tabIndex={0}
            className="app-confirm-description mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-300 focus-visible:outline-2 focus-visible:outline-sky-500 focus-visible:outline-offset-2"
          >
            {description}
          </p>
          <div className={`app-confirm-actions mt-6 flex flex-wrap items-center gap-2.5 ${confirmOnly || centered ? 'justify-center' : 'justify-end'}`}>
            {!confirmOnly && <button
              ref={cancelBtnRef}
              type="button"
              onClick={onCancel}
              className="holo-btn-secondary px-4 py-2 text-sm font-medium rounded-xl text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
            >
              {cancelLabel}
            </button>}
            {!confirmOnly && discardLabel && onDiscard && (
              <button
                type="button"
                onClick={onDiscard}
                className="rounded-xl border border-rose-400/50 bg-rose-500/10 px-4 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-sky-500"
              >
                {discardLabel}
              </button>
            )}
            <button
              ref={confirmBtnRef}
              type="button"
              disabled={confirmDisabled}
              onClick={onConfirm}
              className={`px-4 py-2 text-sm font-semibold rounded-xl text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-sky-500 ${confirmOnly ? 'min-h-11 min-w-28' : ''} ${
                destructive
                  ? 'bg-rose-600 hover:bg-rose-500 shadow-sm'
                  : 'holo-btn-primary'
              }`}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
