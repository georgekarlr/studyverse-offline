// Shared wire format for the online workspaces and StudyVerse Offline.
// A hint only controls the account chooser. It cannot grant or revoke access.
export const workspaces = {
  study: 'https://studyverse.ceintelly.com',
  creator: 'https://creator-studyverse.ceintelly.com',
  offline: 'https://offline-studyverse.ceintelly.com',
} as const;
export type Site = keyof typeof workspaces;
export const names = { study: 'StudyVerse', creator: 'Creator', offline: 'StudyVerse Offline' };
const sites = Object.keys(workspaces) as Site[];
const fromOrigin = (origin: string) => sites.find(site => workspaces[site] === origin);

export function destinationSite(url: URL): Site | undefined {
  const site = fromOrigin(url.origin);
  if (url.username || url.password) return;
  if (site === 'study' && (url.pathname === '/marketplace' || url.pathname === '/courses') &&
      (!url.search || (url.pathname === '/marketplace' && url.search === '?type=study_set'))) return site;
  if (site === 'creator' && !url.search &&
      (url.pathname === '/creator' || url.pathname === '/creator/study-sets')) return site;
  if (site === 'offline' && !url.search &&
      (url.pathname === '/' || url.pathname === '/profile' || url.pathname === '/library' || /^\/study\/published\/[a-f0-9-]{36}$/i.test(url.pathname))) return site;
}

const pattern = /^v2\.(study|creator|offline)\.(study|creator|offline)\.(\d{13})\.[a-f0-9]{32}\.(?:[a-f0-9]{64}|guest)$/;

export function sourceOf(hint: string): Site {
  return hint.startsWith('v1.') ? 'study' : hint.split('.')[1] as Site;
}

export function validHint(hint: unknown, url: URL): hint is string {
  if (typeof hint !== 'string' || hint.length > 160) return false;
  const match = pattern.exec(hint);
  // Support already installed Consumer builds that send the old root hint.
  const old = /^v1\.(\d{13})\.[a-f0-9]{32}\.[a-f0-9]{64}$/.exec(hint);
  const site = destinationSite(url);
  if (!site || !(match ? match[2] === site && match[1] !== site :
    old && site === 'offline' && url.pathname === '/')) return false;
  const age = Date.now() - Number(match?.[3] ?? old?.[1]);
  return age >= -30_000 && age < 600_000;
}

export function incomingHint(url: URL, referrer: string) {
  const hint = /^(?:#sv-switch=|#study-games=)(.+)$/.exec(url.hash)?.[1];
  if (!validHint(hint, url)) return null;
  if (referrer && !referrer.startsWith(workspaces[sourceOf(hint)] + '/')) return null;
  return hint;
}

async function digest(challenge: string, owner: string): Promise<string> {
  const input = new TextEncoder().encode('study-games:' + challenge + ':' + owner.toLowerCase());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  return Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
}

export async function switchUrl(href: string, owner: string | null, origin = location.origin) {
  const url = new URL(href);
  const source = fromOrigin(origin), target = destinationSite(url);
  if (!source || !target || target === source || url.hash) return href;
  const nonce = crypto.randomUUID().replaceAll('-', '');
  // Keep navigation compatible with an installed Offline shell during rollout.
  if (source === 'study' && target === 'offline' && url.pathname === '/' && owner) {
    const legacy = 'v1.' + Date.now() + '.' + nonce;
    url.hash = 'study-games=' + legacy + '.' + await digest(legacy, owner);
    return url.href;
  }
  const challenge = ['v2', source, target, Date.now(), nonce].join('.');
  url.hash = 'sv-switch=' + challenge + '.' + (owner ? await digest(challenge, owner) : 'guest');
  return url.href;
}

export async function sameAccount(hint: string, owner: string) {
  if (hint.endsWith('.guest')) return true;
  const challenge = hint.slice(0, hint.lastIndexOf('.'));
  return hint === challenge + '.' + await digest(challenge, owner);
}
