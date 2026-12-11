import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './AuthProvider';
import { allowed } from './offlineAccess';
import { LoginView } from '../components/auth/LoginView';
import { MembershipView } from '../components/billing/MembershipView';

function isAccountUrl(): boolean {
  try {
    return typeof window !== 'undefined' && window.location.pathname.replace(/\/+$/, '') === '/account';
  } catch {
    return false;
  }
}

export function AccessGate({
  workspace,
}: {
  workspace: (owner: string, openAccount: () => void) => ReactNode;
}) {
  const auth = useAuth();
  const [account, setAccount] = useState<boolean>(() => isAccountUrl());
  const owner = auth.record?.owner;

  useEffect(() => {
    setAccount(isAccountUrl());
  }, [owner]);

  useEffect(() => {
    const onPopState = () => {
      setAccount(isAccountUrl());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openAccount = useCallback(() => {
    if (typeof window !== 'undefined' && !isAccountUrl()) {
      window.history.pushState({ svAccount: true }, '', '/account');
    }
    setAccount(true);
  }, []);

  const closeAccount = useCallback(() => {
    if (typeof window !== 'undefined' && isAccountUrl()) {
      if (window.history.length > 1) {
        window.history.back();
        return;
      }
      window.history.replaceState(window.history.state, '', '/dashboard');
    }
    setAccount(false);
  }, []);

  const recordValid = Boolean(owner && allowed(auth.record));
  const blockingCheck = auth.mode === 'checking' && !recordValid;
  const keepWorkspace = Boolean(owner && (auth.eligible || recordValid));

  return (
    <>
      {keepWorkspace && owner && (
        <div key={owner} hidden={blockingCheck || account}>
          {workspace(owner, openAccount)}
        </div>
      )}
      {blockingCheck ? (
        <div role="status" className="min-h-screen grid place-items-center">
          {auth.message}
        </div>
      ) : auth.mode === 'signed-out' || (auth.mode === 'offline' && !auth.record) ? (
        <LoginView />
      ) : !auth.eligible || !owner || account ? (
        <MembershipView key={owner || 'blocked'} onBack={auth.eligible ? closeAccount : undefined} />
      ) : null}
    </>
  );
}
