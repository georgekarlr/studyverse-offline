import {createClient} from '@supabase/supabase-js';
import {encryptedStorage} from '../security/encryptedStorage';
export const SESSION_KEY = 'studyverse_offline_auth_session';
const url = import.meta.env.VITE_SUPABASE_URL || 'https://ngvboubqljpmcuubsvwo.supabase.co';
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

// Registration spans two authenticated requests with a device prompt between them.
// Do not let the SDK finish enrollment with a different account or a stale prompt.
type Enrollment = {token:string; signal:AbortSignal; step:number};
let enrollment: Enrollment | null = null;
const registrationRoot = url.replace(/\/$/, '') + '/auth/v1/passkeys/registration/';
const authFetch: typeof fetch = (input, init) => {
  const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (!target.startsWith(registrationRoot)) return fetch(input, init);
  const active = enrollment;
  const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
  if (!active || active.signal.aborted || active.step > 1 ||
      target !== registrationRoot + (active.step === 0 ? 'options' : 'verify') ||
      headers.get('authorization') !== 'Bearer ' + active.token) {
    throw new Error('Passkey registration interrupted.');
  }
  active.step++;
  return fetch(input, {...init, redirect:'error', signal:active.signal});
};

export const supabase = key ? createClient(url,key,{
  global:{fetch:authFetch},
  auth:{persistSession:true,autoRefreshToken:false,detectSessionInUrl:true,flowType:'pkce',storageKey:SESSION_KEY,storage:encryptedStorage}
}) : null;

export async function registerStudyVersePasskey(owner:string, signal:AbortSignal) {
  if (!supabase) throw new Error('StudyVerse is unavailable.');
  const {data:{session}, error} = await supabase.auth.getSession();
  if (error || !session || session.user.id !== owner || session.user.is_anonymous || enrollment || signal.aborted) {
    throw new Error('Verify this account first.');
  }
  const active = {token:session.access_token, signal, step:0};
  enrollment = active;
  try {
    const result = await supabase.auth.registerPasskey({options:{signal}});
    if (result.error) throw result.error;
    if (!result.data || active.step !== 2 || signal.aborted) throw new Error('Registration not confirmed.');
  } finally {
    enrollment = null;
  }
}
