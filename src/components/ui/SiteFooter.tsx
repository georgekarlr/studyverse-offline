import { WorkspaceLink } from './WorkspaceLink';
import { ExternalLink } from 'lucide-react';

const sites = [
  ['StudyVerse', 'https://studyverse.ceintelly.com/marketplace'],
  ['Creator', 'https://creator-studyverse.ceintelly.com/creator'],
] as const;
const CEINTELLY_URL = 'https://ceintelly.com';

/** Shared branding links. Open the online sites separately to keep local work intact. */
export function SiteFooter({compact = false}: {compact?: boolean}) {
  return (
    <footer className={`relative z-10 w-full min-w-0 max-w-full ${compact ? 'border-t border-slate-200/70 dark:border-slate-700/50 pt-4' : 'border-t border-slate-200/70 dark:border-slate-700/50 px-4 py-5'}`}>
      <div className="mx-auto flex max-w-7xl min-w-0 flex-wrap items-center justify-center gap-x-5 gap-y-2 text-center text-xs text-slate-500 dark:text-slate-400">
        {sites.map(([label, href]) => <WorkspaceLink key={href} href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-w-0 max-w-full items-center justify-center gap-1.5 rounded-md font-semibold text-indigo-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-300">
          <span className="break-words">{label}</span>
          <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        </WorkspaceLink>)}
        <span className="min-w-0">Powered by{' '}<a href={CEINTELLY_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-slate-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-slate-200">Ceintelly</a></span>
      </div>
    </footer>
  );
}
