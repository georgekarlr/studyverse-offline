import type { ReactNode } from 'react';
import { BookOpen, History, type LucideIcon } from 'lucide-react';

export const focus = 'focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-sky-500';
export const action = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55 ' + focus;
export const primary = 'holo-btn-primary ' + action;
export const secondary = 'holo-btn-secondary ' + action;
export const link = 'text-sm font-semibold text-indigo-700 hover:underline underline-offset-4 dark:text-sky-300 ' + focus;
export const muted = 'text-sm leading-relaxed text-slate-600 dark:text-slate-300';
export const sky = 'account-sky relative isolate overflow-hidden text-white';

export function StudyBrand({ compact = false }: { compact?: boolean }) {
  return (
    <span className="workspace-wordmark inline-flex min-w-0 items-center gap-2.5 text-base font-bold tracking-tight">
      <span className="holo-brand-mark grid size-10 shrink-0 place-items-center rounded-2xl text-white">
        <BookOpen size={20} aria-hidden="true" />
      </span>
      <span className={compact ? 'hidden min-[430px]:inline' : ''}>
        <span className={compact ? 'hidden lg:inline' : ''}>Ceintelly </span>
        <span className="holo-text-gradient">StudyVerse</span>
        <span className={'ml-1.5 text-xs font-semibold text-slate-500 dark:text-slate-300 ' + (compact ? 'hidden min-[500px]:inline' : '')}>Offline</span>
      </span>
    </span>
  );
}

export function PanelTitle({icon: Icon, children}: {icon: LucideIcon; children: ReactNode}) {
  return <h2 className="flex items-center gap-3 text-lg font-bold tracking-tight">
    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-indigo-500/10 text-indigo-700 dark:bg-sky-400/10 dark:text-sky-300">
      <Icon size={20} aria-hidden="true"/>
    </span>
    {children}
  </h2>;
}

export function PageHeading({ icon: Icon, title, description, children, banner }: {
  banner?: 'study' | 'market' | 'creator' | 'support';
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  children?: ReactNode;
}) {
  if (banner) {
    const context = { study: 'Study', market: 'Games', creator: 'Create', support: 'StudyVerse Offline' };
    return (
      <div className={'holo-catalog-banner holo-catalog-banner--' + banner}>
        <div className="holo-catalog-banner-copy">
          <div className="holo-page-header flex flex-col gap-4">
            <div>
              <p className="holo-eyebrow mb-2 font-semibold">{context[banner]}</p>
              <h1 className="holo-heading font-bold text-white">{title}</h1>
              <p className="mt-2 text-sm leading-6 text-slate-300 sm:text-base">{description}</p>
            </div>
            {children}
          </div>
        </div>
        <div className="holo-catalog-art" aria-hidden="true">
          <span className="holo-catalog-orbit holo-catalog-orbit--back" />
          <span className="holo-catalog-orbit holo-catalog-orbit--front" />
          <span className="holo-catalog-emblem"><Icon size={44} /></span>
          <span className="holo-catalog-star holo-catalog-star--one" />
          <span className="holo-catalog-star holo-catalog-star--two" />
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-1 basis-72 items-start gap-3 sm:gap-4">
        <span className="holo-emblem grid size-11 shrink-0 place-items-center rounded-2xl text-white sm:size-12">
          <Icon size={23} aria-hidden="true" />
        </span>
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          <p className={muted}>{description}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

export function ResumeHeading({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="holo-emblem grid size-11 shrink-0 place-items-center rounded-2xl text-white">
        <History size={22} aria-hidden="true" />
      </span>
      <h1 className="text-xl font-bold tracking-tight">{children}</h1>
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children }: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="holo-card holo-hub-empty space-y-3 rounded-2xl px-4 py-9 text-center">
      <Icon className="mx-auto text-indigo-600 dark:text-sky-300" size={30} aria-hidden="true" />
      <h2 className="text-lg font-bold">{title}</h2>
      <div className={'mx-auto max-w-lg space-y-4 ' + muted}>{children}</div>
    </div>
  );
}
