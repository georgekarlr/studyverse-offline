// Resolve private URLs server-side so Offline imports don't depend on bucket CORS.
// The browser supplies IDs, never a destination URL or storage credentials.
import { safePrivateStorageUrl } from '../../src/components/published/private-storage-url';

type Env = { STUDYVERSE_API?: { fetch(request: Request): Promise<Response> } };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const headers = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  'Cross-Origin-Resource-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer' };
const failure = (status: number) => new Response(null, { status, headers });

export async function onRequestGet({ request, env }: { request: Request; env: Env }) {
  const params = new URL(request.url).searchParams;
  const set = params.get('set') ?? '', asset = params.get('asset') ?? '';
  const authorization = request.headers.get('Authorization');
  if (!authorization?.startsWith('Bearer ')) return failure(401);
  if (!uuid.test(set) || !uuid.test(asset)) return failure(400);
  async function read(path: string) {
    const url = 'https://studyapi.ceintelly.com/v1/' + path;
    const init: RequestInit = { headers: { Authorization: authorization!, Accept: 'application/json' }, redirect: 'manual' };
    if (env.STUDYVERSE_API) {
      const res = await env.STUDYVERSE_API.fetch(new Request(url, init)).catch(() => null);
      if (res && res.status < 500) return res;
    }
    return fetch(url, init);
  }
  try {
    const owner = await read('my/study-sets/' + set);
    if (!owner.ok) return failure(owner.status >= 400 ? owner.status : 502);
    const detail = await owner.json() as { study_set?: { id?: string } };
    if (detail.study_set?.id !== set) return failure(403);
    const preview = await read('study-assets/' + asset + '/preview');
    if (!preview.ok) return failure(preview.status >= 400 ? preview.status : 502);
    const intent = await preview.json() as { preview_url: string; mime_type: string };
    const url = safePrivateStorageUrl(intent.preview_url);
    if (!url || !['image/png','image/jpeg','image/webp'].includes(intent.mime_type)) return failure(422);
    const path = new URL(url).pathname;
    if (!path.startsWith('/ceintelly-studyverse/study-sets/' + set + '/files/' + asset + '.')) return failure(403);
    const image = await fetch(url, { redirect: 'manual', headers: { 'Cache-Control': 'no-store' } });
    if (image.status !== 200 || !image.body || image.headers.get('Content-Type')?.split(';')[0] !== intent.mime_type) {
      return failure(502);
    }
    const length = image.headers.get('Content-Length');
    if (length && (!Number.isSafeInteger(Number(length)) || Number(length) < 1 || Number(length) > 25 * 1024 * 1024)) {
      await image.body.cancel();
      return failure(413);
    }
    return new Response(image.body, { headers: { ...headers, 'Content-Type': intent.mime_type,
      ...(length ? { 'X-Image-Length': length } : {}) } });
  } catch {
    return failure(502);
  }
}
