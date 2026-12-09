// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/input-guest-worker.mjs
import release from '@jitl/quickjs-singlefile-browser-release-sync';
import {newQuickJSWASMModuleFromVariant, newVariant} from 'quickjs-emscripten-core';
import {GUEST_BOOTSTRAP_SOURCE} from './input-guest-bootstrap.mjs';

const MAX_LOGIC_BYTES = 256 * 1024;
const MAX_VIEW_BYTES = 128 * 1024;
const MAX_SDK_BYTES = 49_152;
const MAX_HEAP_BYTES = 16 * 1024 * 1024;
const MAX_STACK_BYTES = 512 * 1024;
const WASM_INITIAL_PAGES = 256; // The pinned browser variant starts at 16 MiB.
const WASM_MAX_PAGES = 512; // 32 MiB hard cap, including the engine and glue.
const TURN_MS = 125;
const MAX_JOBS = 64;
const MAX_PENDING_SDK = 4;
const MAX_SDK_REQUESTS = 64;
const MAX_CLICKS = 2000;
const MAX_INPUTS = 3000;
const MAX_FRAME_TURNS = 3600;
const MAX_LAYOUT_TURNS = 1200;
const ALLOWED_KEY = /^(?:ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Escape|Enter| |[a-zA-Z])$/;
const POINTER_KINDS = new Set(['pointerdown', 'pointerup', 'pointercancel',
  'lostpointercapture']);
const encoder = new TextEncoder();
const sdkMethods = new Set(['module.getItem', 'module.submitAnswer', 'module.exitToStandard']);

let state = 'idle';
let runtime, vm, controls;
let deadline = 0;
let vmReady = false;
let unsupportedVirtualOperation = false;
let view;
let sequence = 0;
let clickCount = 0;
let inputCount = 0;
let frameTurns = 0;
let layoutTurns = 0;
const pending = new Set();

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isID = value => Number.isSafeInteger(value) && value > 0;
const hasExactKeys = (value, keys) => isRecord(value)
  && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
const fits = (value, limit) => typeof value === 'string' && value.length <= limit
  && encoder.encode(value).length <= limit;
const send = value => self.postMessage(value);

// Failures are fixed, non-content codes only. Never forward private exception
// strings, stack traces, VM values, source fragments, or SDK response bodies.
function failureReason() {
  if (unsupportedVirtualOperation) return 'runtime_unsupported';
  if (deadline > 0 && performance.now() >= deadline) return 'resource_limit';
  return vmReady ? 'runtime_failed' : 'unavailable';
}
function stop(reason = 'runtime_failed') {
  if (state === 'closed') return;
  state = 'closed';
  send({kind: 'error', reason});
  self.close();
}

function take(result) {
  if (result.error) {
    result.error.dispose();
    throw new Error('Guest execution failed');
  }
  return result.value;
}

function guestString(handle, limit) {
  if (!handle || vm.typeof(handle) !== 'string') throw new Error('Invalid guest message');
  const value = vm.getString(handle);
  if (!fits(value, limit)) throw new Error('Guest message too large');
  return value;
}

function bind(name, body) {
  const handle = vm.newFunction(name, body);
  try { vm.setProp(vm.global, name, handle); }
  finally { handle.dispose(); }
}

function callControl(name, value) {
  const argument = typeof value === 'number' ? vm.newNumber(value)
    : typeof value === 'string' ? vm.newString(value) : null;
  try {
    const result = argument ? vm.callFunction(controls[name], vm.undefined, argument)
      : vm.callFunction(controls[name], vm.undefined);
    take(result).dispose();
  } finally { argument?.dispose(); }
}

function runTurn(action, completeKind) {
  deadline = performance.now() + TURN_MS;
  unsupportedVirtualOperation = false;
  view = undefined;
  action();
  take(runtime.executePendingJobs(MAX_JOBS));
  if (runtime.hasPendingJob() || performance.now() >= deadline) throw new Error('Guest turn exceeded its budget');
  callControl('flushView');
  if (view === undefined || performance.now() >= deadline) throw new Error('Guest view unavailable');
  send({kind: 'view', tree: view});
  send({kind: completeKind});
  view = undefined;
}

async function boot({logic, tree}) {
  if (!fits(logic, MAX_LOGIC_BYTES) || !logic.trim() || !Array.isArray(tree)) throw new Error('Invalid guest payload');
  const treeJson = JSON.stringify(tree);
  if (!fits(treeJson, MAX_VIEW_BYTES)) throw new Error('Guest view too large');
  const module = await newQuickJSWASMModuleFromVariant(newVariant(release, {
    wasmMemory: new WebAssembly.Memory({initial: WASM_INITIAL_PAGES, maximum: WASM_MAX_PAGES})
  }));
  if (state !== 'starting') return;
  runtime = module.newRuntime();
  runtime.setMemoryLimit(MAX_HEAP_BYTES);
  runtime.setMaxStackSize(MAX_STACK_BYTES);
  runtime.setInterruptHandler(() => performance.now() >= deadline);
  vm = runtime.newContext();
  vmReady = true;
  bind('__svMarkUnsupported', () => { unsupportedVirtualOperation = true; });
  bind('__svRequestFrame', () => { send({kind: 'request-frame'}); });
  bind('__svRequestFocus', handle => {
    if (vm.typeof(handle) !== 'number') throw new Error('Invalid private focus request');
    const id = vm.getNumber(handle);
    if (!isID(id) || id > 256) throw new Error('Invalid private focus target');
    send({kind: 'focus', id});
  });
  bind('__svEmitView', json => {
    if (view !== undefined) throw new Error('Guest emitted multiple views');
    const nextView = JSON.parse(guestString(json, MAX_VIEW_BYTES));
    if (!Array.isArray(nextView)) throw new Error('Invalid guest view');
    view = nextView;
  });
  bind('__svRequestSdk', (methodHandle, paramsHandle) => {
    const method = guestString(methodHandle, 32);
    if (!sdkMethods.has(method) || pending.size >= MAX_PENDING_SDK || sequence >= MAX_SDK_REQUESTS) {
      throw new Error('Game SDK request unavailable');
    }
    const params = JSON.parse(guestString(paramsHandle, MAX_SDK_BYTES));
    if (method === 'module.submitAnswer' ? !isRecord(params) : params !== null) {
      throw new Error('Invalid Game SDK request');
    }
    const requestId = ++sequence;
    pending.add(requestId);
    send({kind: 'sdk', requestId, method, ...(params === null ? {} : {params})});
    return vm.newNumber(requestId);
  });
  runTurn(() => {
    const initializer = take(vm.evalCode(`(${GUEST_BOOTSTRAP_SOURCE})`, 'player-bridge.js'));
    const argument = vm.newString(treeJson);
    let object;
    try {
      object = take(vm.callFunction(initializer, vm.undefined, argument));
      controls = Object.fromEntries(['dispatchClick', 'dispatchInput', 'dispatchLifecycle', 'dispatchAnimationFrame', 'dispatchLayout', 'settleReply', 'flushView'].map(name => {
        const handle = vm.getProp(object, name);
        if (vm.typeof(handle) !== 'function') {
          handle.dispose();
          throw new Error('Invalid guest controls');
        }
        return [name, handle];
      }));
    } finally {
      object?.dispose();
      argument.dispose();
      initializer.dispose();
    }
    take(vm.evalCode('delete globalThis.__svEmitView; delete globalThis.__svRequestSdk; delete globalThis.__svMarkUnsupported; delete globalThis.__svRequestFrame; delete globalThis.__svRequestFocus;', 'player-bridge.js')).dispose();
    // The authored code is evaluated only by the WASM interpreter. No module
    // loader, worker, browser globals, timers, DOM, or HTTP APIs are bound.
    take(vm.evalCode(logic, 'game.js')).dispose();
  }, 'booted');
  state = 'running';
}

self.addEventListener('message', ({data}) => {
  if (state === 'closed') return;
  if (state === 'idle' && hasExactKeys(data, ['kind', 'logic', 'tree']) && data.kind === 'boot') {
    state = 'starting';
    void boot(data).catch(() => stop(failureReason()));
    return;
  }
  try {
    if (state !== 'running' || !isRecord(data)) throw new Error('Invalid guest turn');
    if (hasExactKeys(data, ['kind', 'id']) && data.kind === 'click' && isID(data.id) && ++clickCount <= MAX_CLICKS) {
      runTurn(() => callControl('dispatchClick', data.id), 'turn-complete');
      return;
    }
    if (data.kind === 'lifecycle' && hasExactKeys(data, ['kind', 'phase']) &&
        ['blur', 'hidden', 'visible'].includes(data.phase) &&
        ++inputCount <= MAX_INPUTS) {
      runTurn(() => callControl('dispatchLifecycle', data.phase), 'turn-complete');
      return;
    }
    if (data.kind === 'focusin' && hasExactKeys(data, ['kind', 'id']) &&
        isID(data.id) && data.id <= 256 && ++inputCount <= MAX_INPUTS) {
      runTurn(() => callControl('dispatchInput', JSON.stringify(data)), 'turn-complete');
      return;
    }
    if ((data.kind === 'keydown' || data.kind === 'keyup') &&
        hasExactKeys(data, ['kind', 'id', 'key', 'repeat']) &&
        Number.isSafeInteger(data.id) && data.id >= 0 && data.id <= 256 &&
        typeof data.key === 'string' && ALLOWED_KEY.test(data.key) &&
        typeof data.repeat === 'boolean' && ++inputCount <= MAX_INPUTS) {
      runTurn(() => callControl('dispatchInput', JSON.stringify(data)), 'turn-complete');
      return;
    }
    if (POINTER_KINDS.has(data.kind) &&
        hasExactKeys(data, ['kind', 'id', 'pointerId']) &&
        isID(data.id) && data.id <= 256 &&
        Number.isSafeInteger(data.pointerId) && data.pointerId >= 0 &&
        data.pointerId <= 2147483647 && ++inputCount <= MAX_INPUTS) {
      runTurn(() => callControl('dispatchInput', JSON.stringify(data)), 'turn-complete');
      return;
    }
    if (hasExactKeys(data, ['kind', 'now']) && data.kind === 'frame' &&
        typeof data.now === 'number' && Number.isFinite(data.now) &&
        data.now >= 0 && data.now <= 1e9 && ++frameTurns <= MAX_FRAME_TURNS) {
      runTurn(() => callControl('dispatchAnimationFrame', data.now), 'turn-complete');
      return;
    }
    if (data.kind === 'layout' &&
        hasExactKeys(data, ['kind', 'viewport', 'rows']) &&
        Array.isArray(data.viewport) && data.viewport.length === 2 &&
        data.viewport.every(v => Number.isSafeInteger(v) && v >= 0 && v <= 8192) &&
        Array.isArray(data.rows) && data.rows.length <= 256 &&
        data.rows.every(row => Array.isArray(row) && row.length === 3 &&
          Number.isSafeInteger(row[0]) && row[0] >= 1 && row[0] <= 1_000_000 &&
          row.slice(1).every(v => Number.isSafeInteger(v) && v >= 0 && v <= 8192)) &&
        new Set(data.rows.map(row => row[0])).size === data.rows.length &&
        fits(JSON.stringify(data), 8192) && ++layoutTurns <= MAX_LAYOUT_TURNS) {
      runTurn(() => callControl('dispatchLayout', JSON.stringify(data)), 'turn-complete');
      return;
    }
    if (data.kind === 'reply' && isID(data.requestId) && pending.has(data.requestId)) {
      const base = ['kind', 'requestId', 'ok'];
      if (!(data.ok === true && (hasExactKeys(data, base) || hasExactKeys(data, [...base, 'data'])))
        && !(data.ok === false && (hasExactKeys(data, base)
          || (hasExactKeys(data, [...base, 'error']) && fits(data.error, 256))))) throw new Error('Invalid SDK reply');
      const json = JSON.stringify(data);
      if (!fits(json, MAX_SDK_BYTES)) throw new Error('SDK reply too large');
      pending.delete(data.requestId);
      runTurn(() => callControl('settleReply', json), 'turn-complete');
      return;
    }
    throw new Error('Invalid guest turn');
  } catch { stop(failureReason()); }
});
self.addEventListener('messageerror', () => stop('protocol_error'));
