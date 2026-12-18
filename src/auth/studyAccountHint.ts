// A navigation hint can only request a choice. It never authenticates the
// visitor or selects an owner, plan, workspace or return URL.
const key = 'svStudyGamesHint';
const pattern = /^v1\.(\d{13})\.[0-9a-f]{32}\.[0-9a-f]{64}$/;

function valid(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  const match = pattern.exec(value);
  if (!match) return false;
  const age = Date.now() - Number(match[1]);
  return age >= -30_000 && age < 10 * 60_000;
}

export function readStudyAccountHint(): string | null {
  if (typeof window === 'undefined' || location.pathname !== '/' || location.search) return null;
  if (location.hash.startsWith('#study-games=')) {
    const value = location.hash.slice('#study-games='.length);
    if (document.referrer && !document.referrer.startsWith('https://studyverse.ceintelly.com/')) return null;
    return valid(value) ? value : null;
  }
  // Existing local sign-out reloads this history entry before showing login.
  const prior = history.state?.[key];
  return !location.hash && valid(prior) ? prior : null;
}

export function storeStudyAccountHint(hint: string | null) {
  if (location.pathname !== '/' || location.search ||
      (location.hash && !location.hash.startsWith('#study-games='))) return;
  const state = { ...history.state };
  if (hint) state[key] = hint;
  else delete state[key];
  history.replaceState(state, '', '/');
}

export async function matchesStudyAccount(hint: string, owner: string) {
  if (!valid(hint)) return true; // expired hints leave ordinary access unchanged
  const challenge = hint.slice(0, hint.lastIndexOf('.'));
  const input = new TextEncoder().encode('study-games:' + challenge + ':' + owner.toLowerCase());
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', input));
  const hex = Array.from(hash, n => n.toString(16).padStart(2, '0')).join('');
  return hint === challenge + '.' + hex;
}
