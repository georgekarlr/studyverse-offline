import assert from 'node:assert/strict';
import test from 'node:test';
import {createDeviceFullscreenController, supportsDeviceFullscreen, type DeviceFullscreenMode} from './deviceFullscreenState';
import {
  isGamesSubmenuItemActive,
  isNavigationActive,
  parseSidebarPreference,
  resolveSelectedGameIntegrationType,
  toggleSidebarCompact,
  toggleSidebarVisibility,
  trySelectGameIntegrationType,
} from './navigationState';

test('missing or malformed sidebar preferences default to expanded', () => {
  for (const raw of [null, '', '{', '{}', '{"mode":"unknown"}', '{"mode":"hidden"}']) {
    assert.deepEqual(parseSidebarPreference(raw), { mode: 'expanded', lastVisible: 'expanded' });
  }
});

test('visible modes normalize and hidden mode restores the prior visible state', () => {
  for (const mode of ['expanded', 'collapsed'] as const) {
    const pref = parseSidebarPreference(JSON.stringify({ mode, lastVisible: 'invalid' }));
    const hidden = toggleSidebarVisibility(pref);
    assert.deepEqual(hidden, { mode: 'hidden', lastVisible: mode });
    assert.deepEqual(toggleSidebarVisibility(parseSidebarPreference(JSON.stringify(hidden))), pref);
    assert.deepEqual(toggleSidebarCompact(hidden), hidden);
  }
});

test('compact toggle is reversible', () => {
  const expanded = parseSidebarPreference(null);
  const collapsed = toggleSidebarCompact(expanded);
  assert.deepEqual(collapsed, { mode: 'collapsed', lastVisible: 'collapsed' });
  assert.deepEqual(toggleSidebarCompact(collapsed), expanded);
});

test('library is active during editing or practice; unrelated routes are not active', () => {
  assert.equal(isNavigationActive('editor', 'library'), true);
  assert.equal(isNavigationActive('practice', 'library'), true);
  assert.equal(isNavigationActive('independent_play', 'games'), false);
  assert.equal(isNavigationActive('games', 'games'), true);
  assert.equal(isNavigationActive('games', 'library'), false);
  assert.equal(isNavigationActive('settings', 'dashboard'), false);
});

test('game category resolution fails closed on unknown IDs and matches active submenu strictly', () => {
  assert.equal(trySelectGameIntegrationType('standard_study'), 'standard_study');
  assert.equal(resolveSelectedGameIntegrationType('standard_study'), 'standard_study');

  assert.equal(trySelectGameIntegrationType('study_session'), 'study_session');
  assert.equal(resolveSelectedGameIntegrationType('study_session'), 'study_session');
  assert.equal(trySelectGameIntegrationType('study_adventure'), 'study_adventure');
  assert.equal(resolveSelectedGameIntegrationType('study_adventure'), 'study_adventure');
  assert.equal(trySelectGameIntegrationType('independent'), 'independent');
  assert.equal(resolveSelectedGameIntegrationType('independent'), 'independent');
  assert.equal(isGamesSubmenuItemActive('games', 'study_adventure', 'study_adventure'), true);
  assert.equal(isGamesSubmenuItemActive('games', 'study_adventure', 'study_session'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'independent', 'independent'), true);
  assert.equal(isGamesSubmenuItemActive('independent_play', 'independent', 'independent'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'independent', 'study_adventure'), false);
  for (const invalid of ['unknown', '', null, 42]) {
    assert.equal(trySelectGameIntegrationType(invalid), null);
    assert.equal(resolveSelectedGameIntegrationType(invalid), 'standard_study');
  }

  assert.equal(isGamesSubmenuItemActive('games', 'standard_study', 'standard_study'), true);
  assert.equal(isGamesSubmenuItemActive('dashboard', 'standard_study', 'standard_study'), false);
  assert.equal(isGamesSubmenuItemActive('library', 'standard_study', 'standard_study'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'standard_study', 'study_session'), false);
  assert.equal(isGamesSubmenuItemActive('games', 'study_session', 'study_session'), true);
});


function fullscreenFixture(supported = true) {
  let mode: DeviceFullscreenMode = 'windowed';
  let listener: (() => void) | undefined;
  let enters=0,exits=0,fail=false;
  const setMode = (next: DeviceFullscreenMode) => {mode=next;listener?.();};
  const controller = createDeviceFullscreenController({
    mode:()=>mode,supported:()=>supported,
    enter:async()=>{enters++;if(fail)throw Error('denied');setMode('app');},
    exit:async()=>{exits++;setMode('windowed');},
    listen:change=>{listener=change;return ()=>{listener=undefined;};},
  });
  return {controller,setMode,counts:()=>({enters,exits}),fail:()=>{fail=true;}};
}
test('app fullscreen is shared, uses a single explicit request and tracks external exits',async()=>{
  const {controller,setMode,counts}=fullscreenFixture();
  const unsub=controller.subscribe(()=>{});
  const pending=controller.toggle();
  assert.equal(controller.getSnapshot().pending,true);
  assert.equal(counts().enters,1);
  await controller.toggle();await pending;
  assert.equal(controller.getSnapshot().mode,'app');
  assert.equal(counts().enters,1);
  setMode('windowed');
  assert.equal(controller.getSnapshot().mode,'windowed');
  await controller.toggle();await controller.toggle();
  assert.deepEqual(counts(),{enters:2,exits:1});
  assert.equal(controller.getSnapshot().mode,'windowed');
  unsub();
});
test('app fullscreen does not claim unsupported, rejected or game-owned fullscreen',async()=>{
  const unsupported=fullscreenFixture(false);
  await unsupported.controller.toggle();
  assert.equal(unsupported.counts().enters,0);
  assert.match(unsupported.controller.getSnapshot().notice,/unavailable/i);
  const fixture=fullscreenFixture();fixture.fail();
  await fixture.controller.toggle();
  assert.equal(fixture.controller.getSnapshot().mode,'windowed');
  assert.equal(fixture.controller.getSnapshot().pending,false);
  fixture.setMode('other');
  await fixture.controller.toggle();
  assert.deepEqual(fixture.counts(),{enters:1,exits:0});
  assert.equal(fixture.controller.getSnapshot().mode,'other');
});

test('fullscreen capability detection checks actual runtime methods rather than DOM declarations',()=>{
  const request=()=>Promise.resolve(),exit=()=>Promise.resolve();
  const enabled={fullscreenEnabled:true,documentElement:{requestFullscreen:request},exitFullscreen:exit};
  assert.equal(supportsDeviceFullscreen(enabled),true);
  for(const unsupported of [null,{}, {...enabled,fullscreenEnabled:false}, {...enabled,documentElement:null}, {...enabled,documentElement:{}}, {...enabled,exitFullscreen:undefined}, {...enabled,exitFullscreen:true}, {...enabled,documentElement:{requestFullscreen:'not a function'}}]){
    assert.equal(supportsDeviceFullscreen(unsupported),false);
  }
});
