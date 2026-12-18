import { destinationSite, incomingHint, sameAccount, validHint } from './workspace-switch';

const key = 'svStudyGamesHint';

export function readStudyAccountHint(): string | null {
  if (typeof window === 'undefined') return null;
  const url = new URL(location.href);
  if (url.hash) return incomingHint(url, document.referrer);
  // Offline's existing local sign-out reloads the same history entry.
  const prior = history.state?.[key];
  return validHint(prior, url) ? prior : null;
}

export function storeStudyAccountHint(hint: string | null) {
  const url = new URL(location.href);
  if (destinationSite(url) !== 'offline' ||
      (url.hash && !incomingHint(url, document.referrer))) return;
  const state = { ...history.state };
  if (hint) state[key] = hint;
  else delete state[key];
  history.replaceState(state, '', url.pathname);
}

export const matchesStudyAccount = sameAccount;
