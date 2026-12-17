import type { ReactNode } from 'react';
import { BookOpen, CircleAlert, CircleCheck, Info, LoaderCircle, type LucideIcon } from 'lucide-react';
import { muted } from '../ui/WorkspaceUi';
export { action, BookOrbit, focus, link, muted, PanelTitle, primary, secondary, sky } from '../ui/WorkspaceUi';

export function StudyBrand() {
  return <div className="inline-flex items-center gap-2.5 font-display text-base font-bold tracking-tight">
    <span className="holo-emblem grid size-9 shrink-0 place-items-center rounded-xl text-white">
      <BookOpen size={20} aria-hidden="true"/>
    </span>
    StudyVerse Offline
  </div>;
}

export function Notice({children, tone = 'info'}: {children: ReactNode; tone?: 'info'|'error'|'success'}) {
  const [Icon, color] = ({
    info: [Info, 'bg-sky-500/10 text-sky-900 dark:text-sky-200'],
    error: [CircleAlert, 'bg-amber-500/10 text-amber-900 dark:text-amber-200'],
    success: [CircleCheck, 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'],
  } as const satisfies Record<string, readonly [LucideIcon, string]>)[tone];
  return <div role={tone === 'error' ? 'alert' : 'status'} className={'flex items-start gap-2.5 rounded-xl p-3 text-sm leading-relaxed ' + color}>
    <Icon size={17} className="mt-0.5 shrink-0" aria-hidden="true"/><span>{children}</span>
  </div>;
}

export function AccountLoading({message}: {message:string}) {
  return <div className="holo-canvas grid min-h-dvh place-items-center p-5">
    <div className="holo-aura-layer" aria-hidden="true"/>
    <div role="status" className="relative space-y-5 text-center">
      <StudyBrand/>
      <p className={'flex items-center justify-center gap-2 ' + muted}>
        <LoaderCircle className="motion-safe:animate-spin" size={18} aria-hidden="true"/>{message}
      </p>
    </div>
  </div>;
}
