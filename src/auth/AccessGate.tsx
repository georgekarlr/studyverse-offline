import { names, sourceOf } from './workspace-switch';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { StudyAccountChoice } from './StudyAccountChoice';
import { readStudyAccountHint, storeStudyAccountHint } from './studyAccountHint';
import { useAuth } from './AuthProvider';
import { AccountLoading } from '../components/auth/AccountUi';
import { LoginView } from '../components/auth/LoginView';
import { MembershipView } from '../components/billing/MembershipView';
import { openAccountRoute, closeAccountRoute } from '../routing/appRouter';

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
  const [hint, setHint] = useState(readStudyAccountHint);
  useEffect(() => {
    if (hint) storeStudyAccountHint(hint);
  }, [hint]);
  const continueHere = useCallback(() => {
    storeStudyAccountHint(null);
    setHint(null);
  }, []);

  useEffect(() => {
    setAccount(isAccountUrl());
  }, [owner]);

  useEffect(() => {
    const onPopState = () => {
      setAccount(isAccountUrl());
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('studyverse-route-changed', onPopState);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('studyverse-route-changed', onPopState);
    };
  }, []);

  const openAccount = useCallback(() => {
    openAccountRoute();
    setAccount(true);
  }, []);

  const closeAccount = useCallback(() => {
    if (owner) closeAccountRoute(owner);
  }, [owner]);

  const blockingCheck = auth.mode === 'checking';
  // Authorization, not cached-record presence, controls workspace access.
  const keepWorkspace = Boolean(owner && auth.eligible);

  // Never mount a different owner's workspace behind a prompt. A choice
  // only dismisses the hint. All membership and offline checks still run.
  if (hint && owner && !blockingCheck && !auth.signingIn) {
    return <StudyAccountChoice key={owner} hint={hint} owner={owner} onContinue={continueHere} />;
  }

  return (
    <>
      {keepWorkspace && owner && (
        <div key={owner} hidden={blockingCheck || account}>
          {workspace(owner, openAccount)}
        </div>
      )}
      {auth.signingIn || auth.mode === 'signed-out' || (auth.mode === 'offline' && !auth.record) ? (
        <LoginView fromWorkspace={hint && !hint.endsWith('.guest') ? names[sourceOf(hint)] : undefined} />
      ) : blockingCheck ? (
        <AccountLoading message={auth.message} />
      ) : !auth.eligible || !owner || account ? (
        <MembershipView key={owner || 'blocked'} onBack={auth.eligible ? closeAccount : undefined} />
      ) : null}
    </>
  );
}
