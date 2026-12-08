import test from 'node:test';
import assert from 'node:assert/strict';
import { createPwaInstallStore } from './installState';
import {
  isIOSUserAgent,
  isStandaloneDisplayMode,
  resolveOfflineReadinessText,
  shouldCacheAppRequest,
} from './offlineState';

test('shouldCacheAppRequest allows same-origin GET app assets and excludes API, auth, and SW scripts', () => {
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/sql-wasm-browser.wasm',
      hasAuthHeader: false,
    }),
    true
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/src/App.tsx',
      hasAuthHeader: false,
    }),
    true
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: false,
      pathname: '/index.html',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'POST',
      sameOrigin: true,
      pathname: '/library',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/api/health',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/auth/github/callback',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/sw.js',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/dev-sw.js',
      hasAuthHeader: false,
    }),
    false
  );
  assert.equal(
    shouldCacheAppRequest({
      method: 'GET',
      sameOrigin: true,
      pathname: '/assets/main.js',
      hasAuthHeader: true,
    }),
    false
  );
});

test('isStandaloneDisplayMode and isIOSUserAgent detect device modes accurately', () => {
  assert.equal(isStandaloneDisplayMode(true, false), true);
  assert.equal(isStandaloneDisplayMode(false, true), true);
  assert.equal(isStandaloneDisplayMode(false, false), false);

  assert.equal(isIOSUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)'), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'), true);
  assert.equal(isIOSUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/120.0.0.0'), false);
});

test('resolveOfflineReadinessText reflects online, offline, update, and ready states', () => {
  assert.match(
    resolveOfflineReadinessText({ isOnline: true, swReady: true, needRefresh: false }),
    /without internet/i
  );
  assert.match(
    resolveOfflineReadinessText({ isOnline: false, swReady: true, needRefresh: false }),
    /Offline mode active/i
  );
  assert.match(
    resolveOfflineReadinessText({ isOnline: true, swReady: true, needRefresh: true }),
    /newer offline version/i
  );
  assert.match(
    resolveOfflineReadinessText({ isOnline: true, swReady: false, needRefresh: false }),
    /Preparing/i
  );
});

test('PWA install prompt is shared across subscribers, consumed once and awaits actual installed event', async () => {
  const store = createPwaInstallStore();
  let notifications = 0, prompts = 0;
  const unsubscribe = store.subscribe(() => { notifications++; });
  store.capture({ prompt: async () => { prompts++; }, userChoice: Promise.resolve({outcome:'accepted'}) });
  assert.equal(store.getSnapshot().isInstallable, true);
  unsubscribe(); // A route unmount must not lose the captured prompt.
  assert.equal(store.getSnapshot().isInstallable, true);
  const pending = store.install();
  assert.equal(store.getSnapshot().installing, true);
  assert.equal(await store.install(), 'unavailable');
  assert.equal(await pending, 'accepted');
  assert.equal(prompts, 1);
  assert.equal(store.getSnapshot().isInstalled, false);
  assert.equal(await store.install(), 'unavailable');
  store.setInstalled(true);
  assert.equal(store.getSnapshot().isInstalled, true);
  assert.equal(store.getSnapshot().isInstallable, false);
  assert.equal(notifications, 1);
});

test('dismissed and failed PWA prompts are not reused; a new event can be captured', async () => {
  const store = createPwaInstallStore();
  store.capture({ prompt: async () => {}, userChoice: Promise.resolve({outcome:'dismissed'}) });
  assert.equal(await store.install(), 'dismissed');
  assert.equal(await store.install(), 'unavailable');
  store.capture({ prompt: async () => { throw Error('unsupported'); }, userChoice: Promise.resolve({outcome:'accepted'}) });
  assert.equal(await store.install(), 'failed');
  assert.equal(store.getSnapshot().installing, false);
  assert.equal(store.getSnapshot().isInstallable, false);
  store.capture({ prompt: async () => {}, userChoice: Promise.resolve({outcome:'accepted'}) });
  store.setInstalled(true);
  assert.equal(await store.install(), 'unavailable');
});
