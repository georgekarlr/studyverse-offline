import { authenticatePasskey, withSignInLock } from './passkeys';
import { createContext, useContext, useState, useRef, useEffect, useCallback, type ReactNode } from 'react';
import { supabase, SESSION_KEY } from '../services/supabase';
import { ApiError, NetworkError, profile, billing, expiry } from '../services/billingService';
import { encryptedStorage } from '../security/encryptedStorage';
import { allowed, readAccess, writeAccess, clearAccess, accessGeneration, type AccessRecord } from './offlineAccess';
import { getAppLifecycleCoordinator } from '../runtime/lifecycleCoordinator';

export type Mode = 'checking' | 'signed-out' | 'online' | 'offline' | 'blocked';
export type VerificationStatus = 'idle' | 'checking' | 'verified' | 'network_unavailable' | 'failed';

type State = {
  signingIn?: boolean;
  mode: Mode;
  record: AccessRecord | null;
  message: string;
  verificationStatus: VerificationStatus;
  lastVerifiedAt: number | null;
};

const initial: State = {
  mode: 'checking',
  record: null,
  message: 'Verifying your StudyVerse account…',
  verificationStatus: 'checking',
  lastVerifiedAt: null,
};

type Context = State & {
  eligible: boolean;
  refresh: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signInWithPasskey: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<Context | null>(null);
const failure = (e: unknown) => (e instanceof Error ? e.message : 'Unable to verify your account.');
const denied = (e: unknown) => e instanceof ApiError && [401, 403, 404].includes(e.status);
const transport = (e: unknown) =>
  e instanceof NetworkError || (e instanceof Error && ['AuthRetryableFetchError'].includes(e.name));

const AUTH_CHECK_KEY = 'auth-verify';
const AUTH_REVALIDATE_INTERVAL_MS = 300_000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initial);
  const [now, setNow] = useState(Date.now());
  const current = useRef(state);
  const epoch = useRef(0);
  const busy = useRef<Promise<void> | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);
  const mutating = useRef(false);
  const pausedUntil = useRef(0);

  const publish = useCallback((next: State) => {
    current.current = next;
    setState(next);
    setNow(Date.now());
  }, []);

  const refresh = useCallback(async () => {
    if (mutating.current || Date.now() < pausedUntil.current) return;
    if (busy.current) return busy.current;
    const generation = epoch.current;
    const lifecycle = getAppLifecycleCoordinator();
    const valid = () => generation === epoch.current && !mutating.current;

    const existing = current.current;
    if (existing.record && allowed(existing.record) && (existing.mode === 'online' || existing.mode === 'offline')) {
      if (existing.verificationStatus !== 'checking') {
        publish({ ...existing, verificationStatus: 'checking' });
      }
    }

    const task = (async () => {
      let fence: string | undefined;
      let owner: string | undefined;
      const changed = () => {
        if (valid()) {
          publish({
            mode: 'blocked',
            record: null,
            message: 'Account verification changed in another tab. Verify again.',
            verificationStatus: 'failed',
            lastVerifiedAt: null,
          });
        }
      };
      const revoke = async (next: Omit<State, 'verificationStatus' | 'lastVerifiedAt'>) => {
        const removed = await clearAccess(fence);
        if (removed) channel.current?.postMessage('access-invalidated');
        if (valid()) {
          if (removed) {
            publish({ ...next, verificationStatus: 'failed', lastVerifiedAt: null });
          } else {
            changed();
          }
        }
      };
      const fallback = async () => {
        if (!fence || !valid()) return;
        const record = await readAccess();
        if (!valid()) return;
        if ((await accessGeneration()) !== fence) {
          changed();
          return;
        }
        if (!record || (owner && owner !== record.owner)) {
          publish({
            mode: 'offline',
            record: null,
            message: 'Connect and sign in to prepare offline access.',
            verificationStatus: 'network_unavailable',
            lastVerifiedAt: null,
          });
          return;
        }
        // Do not lower the persisted clock watermark when time moves backward.
        if (Date.now() < record.lastSeen) {
          publish({
            mode: 'offline',
            record,
            message: 'Device time changed. Reconnect to verify membership.',
            verificationStatus: 'failed',
            lastVerifiedAt: record.verifiedAt,
          });
          return;
        }
        const next = { ...record, lastSeen: Date.now() };
        const saved = await writeAccess(next, fence);
        if (valid()) {
          if (saved) {
            publish({
              mode: 'offline',
              record: next,
              message: '',
              verificationStatus: 'network_unavailable',
              lastVerifiedAt: next.verifiedAt,
            });
          } else {
            changed();
          }
        }
      };

      try {
        if (!supabase) {
          if (valid()) {
            publish({
              mode: 'blocked',
              record: null,
              message: 'StudyVerse authentication is not configured.',
              verificationStatus: 'failed',
              lastVerifiedAt: null,
            });
          }
          return;
        }
        fence = await accessGeneration();
        if (!valid()) return;

        if (!navigator.onLine) {
          await fallback();
          return;
        }

        const { data, error } = await supabase.auth.getSession();
        if (!valid()) return;
        if (error && transport(error)) {
          await fallback();
          return;
        }
        if (error || !data.session) {
          if (await readAccess()) {
            await revoke({
              mode: 'signed-out',
              record: null,
              message: 'Your session needs to be verified again.',
            });
          } else if (valid()) {
            publish({
              mode: 'signed-out',
              record: null,
              message: 'Sign in to StudyVerse.',
              verificationStatus: 'idle',
              lastVerifiedAt: null,
            });
          }
          return;
        }

        const session = data.session;
        owner = session.user.id;
        // Never expose an online cold-start cache before checking session identity.
        // Same-owner eligible work remains mounted during remote revalidation.
        if (current.current.record && current.current.record.owner !== owner) {
          publish({ ...initial, message: 'Verifying your StudyVerse account…' });
        }
        if (!current.current.record) {
          const cached = await readAccess();
          if (!valid()) return;
          if ((await accessGeneration()) !== fence) {
            changed();
            return;
          }
          if (!valid()) return;
          if (cached && cached.owner === owner && allowed(cached, Date.now())) {
            publish({
              mode: 'online',
              record: cached,
              message: '',
              verificationStatus: 'checking',
              lastVerifiedAt: cached.verifiedAt,
            });
          }
        }
        // Wait for both outcomes: a real server denial wins over a failed network request.
        const [p, m] = await Promise.allSettled([
          profile(session.access_token),
          billing(session.access_token),
        ]);
        if (!valid()) return;

        const failures = [p, m]
          .filter((x): x is PromiseRejectedResult => x.status === 'rejected')
          .map((x) => x.reason);
        if (
          p.status === 'fulfilled' &&
          p.value.profile?.id === owner &&
          typeof p.value.profile.account_status === 'string' &&
          p.value.profile.account_status !== 'active'
        ) {
          await revoke({ mode: 'blocked', record: null, message: 'Your account is restricted.' });
          return;
        }
        if (failures.some(denied)) throw failures.find(denied);
        if (m.status === 'fulfilled' && m.value.active === false && p.status === 'rejected') {
          await revoke({
            mode: 'blocked',
            record: null,
            message: 'Membership is inactive. Reconnect to verify the account.',
          });
          return;
        }
        if (
          p.status === 'fulfilled' &&
          (p.value.profile?.id !== owner || typeof p.value.profile.account_status !== 'string')
        ) {
          throw new Error('Account verification response is invalid.');
        }
        if (m.status === 'fulfilled' && typeof m.value.active !== 'boolean') {
          throw new Error('Membership verification response is invalid.');
        }
        if (p.status === 'rejected' || m.status === 'rejected') {
          throw failures.find((e) => !transport(e)) || failures[0];
        }
        if (
          p.value.profile?.id !== owner ||
          typeof p.value.profile.account_status !== 'string' ||
          typeof m.value.active !== 'boolean'
        ) {
          throw new Error('Account verification response is invalid.');
        }

        const checkedAt = Date.now();
        const record: AccessRecord = {
          version: 1,
          owner,
          profile: p.value.profile,
          membership: m.value,
          verifiedAt: checkedAt,
          lastSeen: checkedAt,
        };
        const saved = await writeAccess(record, fence);
        if (valid()) {
          if (saved) {
            lifecycle.markCheckCompleted(AUTH_CHECK_KEY, checkedAt);
            publish({
              mode: 'online',
              record,
              message: '',
              verificationStatus: 'verified',
              lastVerifiedAt: checkedAt,
            });
          } else {
            changed();
          }
        }
      } catch (e) {
        if (!valid()) return;
        if (denied(e)) {
          try {
            await revoke({ mode: 'signed-out', record: null, message: failure(e) });
          } catch {
            if (valid()) {
              publish({
                mode: 'blocked',
                record: null,
                message: 'Unable to clear the old account record. Sign out or clear site data.',
                verificationStatus: 'failed',
                lastVerifiedAt: null,
              });
            }
          }
        } else if (transport(e) && fence) {
          try {
            await fallback();
          } catch {
            if (valid()) {
              publish({
                mode: 'blocked',
                record: null,
                message: 'Secure storage is unavailable. Reconnect and sign in.',
                verificationStatus: 'failed',
                lastVerifiedAt: null,
              });
            }
          }
        } else if (valid()) {
          try {
            await revoke({ mode: 'blocked', record: null, message: failure(e) });
          } catch {
            if (valid()) {
              publish({
                mode: 'blocked',
                record: null,
                message: failure(e),
                verificationStatus: 'failed',
                lastVerifiedAt: null,
              });
            }
          }
        }
      }
    })();

    busy.current = task;
    try {
      await task;
    } finally {
      if (busy.current === task) busy.current = null;
    }
  }, [publish]);

  const restart = useCallback(async () => {
    const prior = busy.current;
    epoch.current++;
    if (prior) await prior.catch(() => undefined);
    await refresh();
  }, [refresh]);

  const authenticate = useCallback(
    (credentials: {email: string; password: string} | null) => withSignInLock(async () => {
      if (!supabase || !navigator.onLine) throw new Error('Connect to the internet to sign in.');
      if (mutating.current || current.current.record || Date.now() < pausedUntil.current ||
          !['signed-out', 'offline'].includes(current.current.mode)) {
        throw new Error('Account change already in progress.');
      }
      mutating.current = true;
      epoch.current++;
      channel.current?.postMessage('changing');
      const prior = busy.current;
      if (prior) await prior.catch(() => undefined);
      publish({
        mode: 'checking',
        record: null,
        signingIn: true,
        message: credentials ? 'Signing in…' : 'Choose your StudyVerse passkey on this device…',
        verificationStatus: 'checking',
        lastVerifiedAt: null,
      });
      try {
        await clearAccess();
        if (credentials) {
          const { data, error } = await supabase.auth.signInWithPassword(credentials);
          if (error?.code === 'invalid_credentials') throw new Error('Check your email and password, or use Forgot password to reset it.');
          if (error?.code === 'email_not_confirmed') throw new Error('Confirm your email from the link in your inbox, then sign in.');
          if (error?.status === 429) throw new Error('Too many attempts. Wait a few minutes before trying again.');
          if (error || !data.session) throw new Error('Could not sign in. Check your connection and try again.');
        } else {
          await authenticatePasskey();
        }
        mutating.current = false;
        getAppLifecycleCoordinator().resetDueCheck(AUTH_CHECK_KEY);
        await refresh();
        channel.current?.postMessage('identity-changed');
      } catch (e) {
        await encryptedStorage.removeItem(SESSION_KEY).catch(() => undefined);
        channel.current?.postMessage('signed-out');
        publish({
          mode: 'signed-out',
          record: null,
          message: failure(e),
          verificationStatus: 'failed',
          lastVerifiedAt: null,
        });
        throw e;
      } finally {
        mutating.current = false;
      }
    }),
    [publish, refresh]
  );
  const signIn = useCallback((email: string, password: string) =>
    authenticate({email:email.trim(), password}), [authenticate]);
  const signInWithPasskey = useCallback(() => authenticate(null), [authenticate]);

  const signOut = useCallback(async () => {
    if (mutating.current) return;
    mutating.current = true;
    epoch.current++;
    const owner = current.current.record?.owner;
    channel.current?.postMessage('changing');
    publish({
      mode: 'checking',
      record: null,
      message: 'Signing out…',
      verificationStatus: 'idle',
      lastVerifiedAt: null,
    });
    const prior = busy.current;
    if (prior) await prior.catch(() => undefined);
    try {
      await clearAccess();
      if (owner) await encryptedStorage.removeItem('payment-reference:' + owner);
      if (navigator.onLine && supabase) {
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
      }
      await encryptedStorage.removeItem(SESSION_KEY);
      await encryptedStorage.removeItem(SESSION_KEY + '-code-verifier');
      channel.current?.postMessage('signed-out');
      window.location.reload();
    } catch {
      publish({
        mode: 'blocked',
        record: null,
        message: 'Could not clear secure storage. Clear site data or retry sign-out.',
        verificationStatus: 'failed',
        lastVerifiedAt: null,
      });
    } finally {
      mutating.current = false;
    }
  }, [publish]);

  useEffect(() => {
    const lifecycle = getAppLifecycleCoordinator();
    const run = () => {
      lifecycle.markCheckCompleted(AUTH_CHECK_KEY, Date.now());
      void refresh();
    };

    if (typeof BroadcastChannel !== 'undefined') {
      channel.current = new BroadcastChannel('studyverse-offline-auth');
      channel.current.onmessage = (event) => {
        if (event.data === 'changing') {
          pausedUntil.current = Date.now() + 60_000;
          epoch.current++;
          publish({
            mode: 'checking',
            record: null,
            message: 'Account is changing in another tab…',
            verificationStatus: 'checking',
            lastVerifiedAt: null,
          });
        } else if (event.data === 'access-invalidated') {
          epoch.current++;
          publish({
            mode: 'blocked',
            record: null,
            message: 'Your account access changed. Connect to verify again.',
            verificationStatus: 'failed',
            lastVerifiedAt: null,
          });
        } else if (event.data === 'signed-out' || event.data === 'identity-changed') {
          epoch.current++;
          window.location.reload();
        }
      };
    }

    run();

    const unsubNetwork = lifecycle.onNetworkChange((online) => {
      if (mutating.current) return;
      const existing = current.current;
      if (existing.record && allowed(existing.record)) {
        // Keep currently mounted same-owner workspace visible while revalidating in the background.
        publish({
          ...existing,
          mode: online ? existing.mode : 'offline',
          verificationStatus: online ? 'checking' : 'network_unavailable',
        });
      }
      void restart();
    });

    const unsubResume = lifecycle.onResume(() => {
      setNow(Date.now());
      if (!navigator.onLine || lifecycle.shouldRunDueCheck(AUTH_CHECK_KEY, AUTH_REVALIDATE_INTERVAL_MS)) {
        run();
      }
    });

    const timer = window.setInterval(() => {
      setNow(Date.now());
      if (
        !navigator.onLine ||
        lifecycle.shouldRunDueCheck(AUTH_CHECK_KEY, AUTH_REVALIDATE_INTERVAL_MS) ||
        (pausedUntil.current > 0 && Date.now() >= pausedUntil.current)
      ) {
        pausedUntil.current = 0;
        run();
      }
    }, 30_000);

    return () => {
      epoch.current++;
      clearInterval(timer);
      unsubNetwork();
      unsubResume();
      channel.current?.close();
      channel.current = null;
    };
  }, [refresh, restart, publish]);

  useEffect(() => {
    const date = state.record ? expiry(state.record.membership) : null;
    const remaining = date ? Date.parse(date) - Date.now() : NaN;
    if (!Number.isFinite(remaining) || remaining <= 0 || remaining > 2147483647) return;
    const timer = window.setTimeout(() => setNow(Date.now()), remaining + 1);
    return () => clearTimeout(timer);
  }, [state.record]);

  const refreshNow = useCallback(async () => {
    const prior = busy.current;
    if (prior) await prior.catch(() => undefined);
    await refresh();
  }, [refresh]);

  const eligible = (state.mode === 'online' || state.mode === 'offline') && allowed(state.record, now);
  return (
    <AuthContext.Provider value={{ ...state, eligible, refresh: refreshNow, signIn, signInWithPasskey, signOut }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error('Authentication provider missing.');
  return auth;
}
