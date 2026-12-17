import { supabase, registerStudyVersePasskey } from '../services/supabase';

export function passkeysAvailable(): boolean {
  return Boolean(supabase && typeof window !== 'undefined' &&
    window.location.origin === 'https://offline-studyverse.ceintelly.com' &&
    window.top === window && window.isSecureContext &&
    typeof window.PublicKeyCredential === 'function' &&
    typeof navigator.credentials?.get === 'function' &&
    typeof navigator.credentials?.create === 'function' &&
    typeof supabase.auth.signInWithPasskey === 'function' &&
    typeof supabase.auth.registerPasskey === 'function');
}

// A browser picker can stay open while a second tab tries to sign in.
export async function withSignInLock(action: () => Promise<void>): Promise<void> {
  if (!navigator.locks) return action();
  await navigator.locks.request('studyverse-offline:sign-in', { ifAvailable: true }, async lock => {
    if (!lock) throw new Error('Finish signing in on your other StudyVerse Offline tab first.');
    await action();
  });
}

function passkeyFailure(error: unknown, registration: boolean) {
  const name = error instanceof Error ? error.name : '';
  const code = typeof error === 'object' && error && 'code' in error ? error.code : '';
  if (name === 'NotAllowedError' || name === 'AbortError' || name === 'TimeoutError' ||
      code === 'ERROR_CEREMONY_ABORTED' || code === 'webauthn_challenge_expired') {
    return new Error('The passkey prompt was dismissed or timed out. Try again when ready.');
  }
  if (name === 'InvalidStateError' || code === 'ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED') {
    return new Error('This device already has a passkey for this account.');
  }
  return new Error(registration
    ? 'Could not confirm the new passkey. Check your StudyVerse profile before trying again.'
    : 'Passkey sign-in did not complete. Choose a saved StudyVerse passkey or sign in with your password.');
}

export async function authenticatePasskey() {
  if (!supabase || !passkeysAvailable() || !navigator.onLine) {
    throw new Error('Connect on a supported browser or use your password.');
  }
  try {
    const {data, error} = await supabase.auth.signInWithPasskey({
      options: { signal: AbortSignal.timeout(90000) },
    });
    if (error || !data?.session || !data.user || data.session.user.id !== data.user.id) throw error;
  } catch (error) {
    throw passkeyFailure(error, false);
  }
}

export async function addPasskey(owner: string, signal: AbortSignal) {
  if (!passkeysAvailable() || !navigator.onLine) throw new Error('Connect on a supported browser first.');
  try {
    await registerStudyVersePasskey(owner, AbortSignal.any([signal, AbortSignal.timeout(90000)]));
  } catch (error) {
    throw passkeyFailure(error, true);
  }
}
