import { liveToken } from './billingService';

const api = (import.meta.env.VITE_STUDYVERSE_API_URL || 'https://studyapi.ceintelly.com').replace(/\/$/, '');

export async function studyCloudRequest(
  owner: string, path: string, signal: AbortSignal, method: 'GET' | 'POST' | 'PATCH' | 'PUT' = 'GET', body?: unknown,
): Promise<unknown> {
  const token = await liveToken(owner);
  signal.throwIfAborted();
  const binary = body instanceof Blob ? body : null;
  const response = await fetch(api + path, {
    method, cache: 'no-store', redirect: 'error',
    headers: { Authorization: 'Bearer ' + token, ...(body ? { 'Content-Type': binary?.type || 'application/json' } : {}) },
    body: binary ?? JSON.stringify(body),
    signal: AbortSignal.any([signal, AbortSignal.timeout(binary ? 120000 : 45000)]),
  });
  if (!response.ok) {
    const detail = (await response.json().catch(() => null))?.error;
    if (detail?.code === 'storage_quota_exceeded') throw new Error('Cloud storage is full. Free up space and retry this save.');
    if (binary && detail?.code === 'storage_object_missing') throw new Error('The upload is still pending. Retry in 15 minutes if it does not finish.');
    if (binary && response.status === 503) throw new Error('Could not verify image storage. Retry the same save.');
    if (detail?.code === 'seller_unverified') throw new Error('Verify your seller account in StudyVerse before publishing a paid set. Your draft is saved.');
    if (response.status === 401) throw new Error('Sign in again to access your online sets.');
    if (response.status === 403) throw new Error('Check your membership and access to this set.');
    if (response.status === 404) throw new Error('This study set is no longer available.');
    if (response.status === 429) throw new Error('Too many requests. Wait a moment and try again.');
    if (detail?.code === 'listing_locked') throw new Error('The marketplace listing is locked. Keep the draft private until the listing is available.');
    if (detail?.code === 'revision_conflict') throw new Error('The update changed online. Use Get Online Sets and Edit for Update to open the latest version.');
    if (response.status === 409) throw new Error('Check the latest cloud version before retrying. Another edit may have changed this set.');
    if ([400, 413, 422].includes(response.status) && typeof detail?.message === 'string') {
      throw new Error(detail.message.slice(0, 300));
    }
    throw new Error('StudyVerse could not confirm the request. Check the cloud version and try again.');
  }
  const data: unknown = await response.json();
  await liveToken(owner);
  signal.throwIfAborted();
  return data;
}
