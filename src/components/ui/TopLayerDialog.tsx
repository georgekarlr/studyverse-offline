import { useEffect, useRef, type ReactNode } from 'react';

/** Native top-layer modal, independent of IDE and shell stacking contexts. */
export function TopLayerDialog({ titleId, onCancel, children, busy = false, compact = false }: {
  titleId: string;
  onCancel: () => void;
  children: ReactNode;
  busy?: boolean;
  compact?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previous = document.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={titleId} aria-modal="true"
      className={`app-top-layer-dialog m-auto w-[calc(100%-1.5rem)] ${compact ? 'max-w-md' : 'max-w-2xl'} rounded-2xl border-0 bg-transparent p-0 backdrop:bg-slate-950/70`}
      onCancel={e => { e.preventDefault(); if (!busy) onCancel(); }}
    >
      {children}
    </dialog>
  );
}
