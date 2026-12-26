import { useEffect, useState, useSyncExternalStore, type ComponentProps } from 'react';
import { useAuth } from '../../auth/AuthProvider';
import { switchUrl, workspaces } from '../../auth/workspace-switch';

// One renewal clock per app, even when many published sets are visible.
let revision = 0;
let timer: number | undefined;
const listeners = new Set<() => void>();
const snapshot = () => revision;
function renew() {
  if (document.hidden) return;
  revision++;
  listeners.forEach(notify => notify());
}
function subscribe(notify: () => void) {
  if (!listeners.size) {
    timer = window.setInterval(renew, 300_000);
    document.addEventListener('visibilitychange', renew);
  }
  listeners.add(notify);
  return () => {
    listeners.delete(notify);
    if (!listeners.size) {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', renew);
    }
  };
}

// Keep real links for keyboard, context-menu and new-tab navigation. Never
// reuse a prepared URL across a change of account or destination.
export function useWorkspaceUrl(href: string) {
  const auth = useAuth();
  const generation = useSyncExternalStore(subscribe, snapshot, snapshot);
  const owner = auth.record?.owner ?? null;
  const ready = auth.mode !== 'checking';
  const [link, setLink] = useState<{ href: string; owner: string | null; url: string } | null>(null);
  useEffect(() => {
    if (!ready) return;
    let current = true;
    switchUrl(href, owner).then(url => {
      if (current) setLink({ href, owner, url });
    }).catch(() => {
      if (current) setLink({ href, owner, url: href });
    });
    return () => { current = false; };
  }, [href, owner, ready, generation]);
  return ready && link?.href === href && link.owner === owner ? link.url : undefined;
}

export function WorkspaceLink({ href, ...props }: ComponentProps<'a'> & { href: string }) {
  const target = useWorkspaceUrl(href);
  return <a {...props} aria-busy={!target} href={target} />;
}

export function StudyVerseLink({ className, children }: Pick<ComponentProps<'a'>, 'className' | 'children'>) {
  return (
    <WorkspaceLink href={workspaces.study + '/marketplace'} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </WorkspaceLink>
  );
}
