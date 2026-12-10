import { UNIVERSAL_SDK_BUILTIN_ID, UNIVERSAL_SDK_VERSION } from './universalSdkContract';

/**
 * Generates the lazy CommonJS module factory source string for `'studyverse/sdk'`.
 *
 * When embedded inside a guest sandbox document, zero runtime resources are
 * allocated unless game code calls `load('__builtin:studyverse/sdk')` /
 * `import ... from 'studyverse/sdk'`.
 */
export function buildGuestSdkFactoryCode(): string {
  return `function(module){
  'use strict';
  var SDK_VERSION = ${JSON.stringify(UNIVERSAL_SDK_VERSION)};
  var registerGlobalCleanup = typeof window !== 'undefined' && typeof window.__STUDYVERSE_REGISTER_CLEANUP__ === 'function'
    ? window.__STUDYVERSE_REGISTER_CLEANUP__
    : null;

  function createLifecycle() {
    var tasks = [];
    var disposed = false;
    function add(fn) {
      if (typeof fn !== 'function') return function() {};
      if (disposed) {
        try { fn(); } catch (_e) {}
        return function() {};
      }
      tasks.push(fn);
      var removed = false;
      return function remove() {
        if (removed) return;
        removed = true;
        var idx = tasks.indexOf(fn);
        if (idx >= 0) tasks.splice(idx, 1);
      };
    }
    function onEvent(target, type, handler, options) {
      if (!target || typeof target.addEventListener !== 'function' || typeof handler !== 'function') {
        return function() {};
      }
      if (disposed) return function() {};
      target.addEventListener(type, handler, options);
      return add(function() {
        if (typeof target.removeEventListener === 'function') {
          target.removeEventListener(type, handler, options);
        }
      });
    }
    function setTimeoutScoped(fn, ms) {
      if (disposed || typeof fn !== 'function') return function() {};
      var id = setTimeout(function() {
        if (!disposed) fn();
      }, Math.max(0, Number(ms) || 0));
      return add(function() { clearTimeout(id); });
    }
    function setIntervalScoped(fn, ms) {
      if (disposed || typeof fn !== 'function') return function() {};
      var id = setInterval(function() {
        if (!disposed) fn();
      }, Math.max(1, Number(ms) || 16));
      return add(function() { clearInterval(id); });
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      var pending = tasks.slice().reverse();
      tasks.length = 0;
      for (var i = 0; i < pending.length; i++) {
        try { pending[i](); } catch (_err) {}
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      add: add,
      onDispose: add,
      onEvent: onEvent,
      setTimeout: setTimeoutScoped,
      setInterval: setIntervalScoped,
      isDisposed: function() { return disposed; },
      dispose: dispose
    });
  }

  function createStore(initialState) {
    var state = initialState;
    var listeners = new Set();
    var batchDepth = 0;
    var dirty = false;
    function cloneOut(v) {
      if (v && typeof v === 'object' && typeof structuredClone === 'function') {
        try { return structuredClone(v); } catch (_e) {}
      }
      return v;
    }
    function notify() {
      if (batchDepth > 0) {
        dirty = true;
        return;
      }
      dirty = false;
      var snapshot = cloneOut(state);
      var current = Array.from(listeners);
      for (var i = 0; i < current.length; i++) {
        current[i](snapshot);
      }
    }
    function setState(updater) {
      var next = typeof updater === 'function'
        ? updater(cloneOut(state))
        : (state && typeof state === 'object' && !Array.isArray(state) && updater && typeof updater === 'object' && !Array.isArray(updater))
        ? Object.assign({}, state, updater)
        : updater;
      if (Object.is(next, state)) return state;
      state = next;
      notify();
      return cloneOut(state);
    }
    function batch(fn) {
      batchDepth++;
      try {
        return fn();
      } finally {
        batchDepth--;
        if (batchDepth === 0 && dirty) notify();
      }
    }
    function subscribe(listener, opts) {
      if (typeof listener !== 'function') throw new Error('createStore listener must be a function.');
      listeners.add(listener);
      if (!opts || opts.immediate !== false) {
        listener(cloneOut(state));
      }
      return function unsubscribe() { listeners.delete(listener); };
    }
    function select(selector, listener, equals) {
      if (typeof selector !== 'function' || typeof listener !== 'function') {
        throw new Error('select requires selector and listener functions.');
      }
      var eq = typeof equals === 'function' ? equals : Object.is;
      var prevSlice = selector(cloneOut(state));
      listener(prevSlice);
      return subscribe(function(snap) {
        var nextSlice = selector(snap);
        if (!eq(prevSlice, nextSlice)) {
          prevSlice = nextSlice;
          listener(nextSlice);
        }
      }, { immediate: false });
    }
    return Object.freeze({
      getState: function() { return cloneOut(state); },
      setState: setState,
      batch: batch,
      subscribe: subscribe,
      select: select
    });
  }

  function appendChildSafe(parent, child) {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (Array.isArray(child)) {
      for (var i = 0; i < child.length; i++) appendChildSafe(parent, child[i]);
      return;
    }
    if (typeof Node !== 'undefined' && child instanceof Node) {
      parent.appendChild(child);
      return;
    }
    parent.appendChild(document.createTextNode(String(child)));
  }

  function el(tag, props) {
    var node = document.createElement(String(tag));
    var startArg = 1;
    if (props && typeof props === 'object' && !Array.isArray(props) && !(typeof Node !== 'undefined' && props instanceof Node)) {
      startArg = 2;
      var keys = Object.keys(props);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var val = props[k];
        if (val === undefined || val === null) continue;
        if (k === 'className' || k === 'class') {
          node.className = String(val);
        } else if (k === 'textContent') {
          node.textContent = String(val);
        } else if (k === 'style' && typeof val === 'object') {
          Object.assign(node.style, val);
        } else if (k === 'dataset' && typeof val === 'object') {
          var dKeys = Object.keys(val);
          for (var j = 0; j < dKeys.length; j++) {
            node.dataset[dKeys[j]] = String(val[dKeys[j]]);
          }
        } else if (k === 'ref' && typeof val === 'function') {
          val(node);
        } else if (k.indexOf('on') === 0 && typeof val === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), val);
        } else if (k === 'attrs' && typeof val === 'object') {
          var aKeys = Object.keys(val);
          for (var a = 0; a < aKeys.length; a++) {
            var aVal = val[aKeys[a]];
            if (aVal !== false && aVal !== null && aVal !== undefined) {
              node.setAttribute(aKeys[a], aVal === true ? '' : String(aVal));
            }
          }
        } else if (k in node && k !== 'list' && k !== 'type') {
          try { node[k] = val; } catch (_e) { node.setAttribute(k, String(val)); }
        } else {
          if (val !== false) node.setAttribute(k, val === true ? '' : String(val));
        }
      }
    }
    for (var c = startArg; c < arguments.length; c++) {
      appendChildSafe(node, arguments[c]);
    }
    return node;
  }

  function mountCustomElement(tagName, ElementClass, container, props) {
    if (typeof customElements === 'undefined') {
      throw new Error('Custom elements are unavailable in this runtime.');
    }
    var name = String(tagName || '').trim().toLowerCase();
    if (!name || name.indexOf('-') === -1) {
      throw new Error('Custom element tag name must contain a hyphen.');
    }
    if (!customElements.get(name)) {
      customElements.define(name, ElementClass);
    }
    var instance = document.createElement(name);
    if (props && typeof props === 'object') {
      var pKeys = Object.keys(props);
      for (var i = 0; i < pKeys.length; i++) {
        instance[pKeys[i]] = props[pKeys[i]];
      }
    }
    if (container && typeof container.appendChild === 'function') {
      container.appendChild(instance);
    }
    return instance;
  }

  function createLoop(tick, options) {
    if (typeof tick !== 'function') throw new Error('createLoop requires a callback function.');
    var opts = options || {};
    var maxDt = Math.max(0.001, Math.min(0.25, Number(opts.maxDt) || 0.05));
    var pauseOnHidden = opts.pauseOnHidden !== false;
    var rafId = 0;
    var running = false;
    var paused = false;
    var disposed = false;
    var prevTime = 0;
    var elapsed = 0;
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function schedule() {
      if (!running || disposed || rafId) return;
      rafId = requestAnimationFrame(frame);
    }
    function cancel() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
    function frame(ts) {
      rafId = 0;
      if (!running || disposed) return;
      if (paused || (pauseOnHidden && typeof document !== 'undefined' && document.hidden)) {
        prevTime = 0;
        schedule();
        return;
      }
      var cur = typeof ts === 'number' ? ts : nowMs();
      var dt = prevTime > 0 ? Math.max(0, Math.min(maxDt, (cur - prevTime) / 1000)) : 0;
      prevTime = cur;
      elapsed += dt;
      tick(dt, elapsed);
      if (running && !disposed) schedule();
    }
    function onVisChange() {
      if (typeof document !== 'undefined' && document.hidden) {
        prevTime = 0;
      } else {
        prevTime = 0;
      }
    }
    if (typeof document !== 'undefined' && pauseOnHidden) {
      document.addEventListener('visibilitychange', onVisChange);
    }
    function start() {
      if (disposed || running) return;
      running = true;
      prevTime = 0;
      schedule();
    }
    function stop() {
      running = false;
      prevTime = 0;
      cancel();
    }
    function pause() {
      paused = true;
      prevTime = 0;
    }
    function resume() {
      paused = false;
      prevTime = 0;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      stop();
      if (typeof document !== 'undefined' && pauseOnHidden) {
        document.removeEventListener('visibilitychange', onVisChange);
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      start: start,
      stop: stop,
      pause: pause,
      resume: resume,
      isRunning: function() { return running && !paused && !disposed; },
      dispose: dispose
    });
  }

  function observeViewport(element, onResize, options) {
    if (!element || typeof onResize !== 'function') {
      throw new Error('observeViewport requires an element and callback.');
    }
    var opts = options || {};
    var maxDpr = Math.max(1, Math.min(4, Number(opts.maxDpr) || 2));
    var maxDimension = Math.max(256, Math.min(4096, Number(opts.maxDimension) || 2048));
    var disposed = false;
    var lastW = -1;
    var lastH = -1;
    var lastDpr = -1;
    function measure(force) {
      if (disposed) return null;
      var rect = typeof element.getBoundingClientRect === 'function' ? element.getBoundingClientRect() : { width: 0, height: 0 };
      var width = Math.max(0, Math.round(rect.width || element.clientWidth || 0));
      var height = Math.max(0, Math.round(rect.height || element.clientHeight || 0));
      var rawDpr = typeof window !== 'undefined' ? (window.devicePixelRatio || 1) : 1;
      var dpr = Math.max(1, Math.min(maxDpr, rawDpr));
      if (!force && width === lastW && height === lastH && dpr === lastDpr) return null;
      lastW = width;
      lastH = height;
      lastDpr = dpr;
      var backingWidth = Math.max(1, Math.min(maxDimension, Math.round(width * dpr)));
      var backingHeight = Math.max(1, Math.min(maxDimension, Math.round(height * dpr)));
      var metrics = { width: width, height: height, dpr: dpr, backingWidth: backingWidth, backingHeight: backingHeight };
      onResize(metrics);
      return metrics;
    }
    var obs = null;
    function onWinResize() { measure(false); }
    if (typeof ResizeObserver === 'function') {
      obs = new ResizeObserver(function() { measure(false); });
      obs.observe(element);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', onWinResize);
    }
    if (opts.immediate !== false) measure(true);
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (obs) { obs.disconnect(); obs = null; }
      if (typeof window !== 'undefined') {
        window.removeEventListener('resize', onWinResize);
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      measure: function() { return measure(true); },
      dispose: dispose
    });
  }

  function createInput(target, options) {
    var opts = options || {};
    var keyTarget = typeof window !== 'undefined' ? window : target;
    var pointerTarget = target || keyTarget;
    var ignoreFormFields = opts.ignoreFormFields !== false;
    var heldKeys = new Set();
    var heldPointers = new Map();
    var changeListeners = new Set();
    var disposed = false;
    function isEditableTarget(evTarget) {
      if (!evTarget || !evTarget.tagName) return false;
      var tag = String(evTarget.tagName).toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(evTarget.isContentEditable);
    }
    function notify() {
      var list = Array.from(changeListeners);
      for (var i = 0; i < list.length; i++) list[i]();
    }
    function releaseAll() {
      if (heldKeys.size === 0 && heldPointers.size === 0) return;
      heldKeys.clear();
      heldPointers.clear();
      notify();
    }
    function onKeyDown(e) {
      if (disposed) return;
      if (ignoreFormFields && isEditableTarget(e.target)) return;
      var k = String(e.key || '').toLowerCase();
      var code = String(e.code || '');
      if (k) heldKeys.add(k);
      if (code) heldKeys.add(code);
      if (typeof opts.onKeyDown === 'function') opts.onKeyDown(e);
      notify();
    }
    function onKeyUp(e) {
      var k = String(e.key || '').toLowerCase();
      var code = String(e.code || '');
      var changed = false;
      if (k && heldKeys.delete(k)) changed = true;
      if (code && heldKeys.delete(code)) changed = true;
      if (typeof opts.onKeyUp === 'function') opts.onKeyUp(e);
      if (changed) notify();
    }
    function onPointerDown(e) {
      if (disposed) return;
      heldPointers.set(e.pointerId, { x: e.clientX || 0, y: e.clientY || 0, button: e.button || 0 });
      notify();
    }
    function onPointerMove(e) {
      if (disposed || !heldPointers.has(e.pointerId)) return;
      heldPointers.set(e.pointerId, { x: e.clientX || 0, y: e.clientY || 0, button: e.button || 0 });
    }
    function onPointerRelease(e) {
      if (heldPointers.delete(e.pointerId)) notify();
    }
    function onVisibilityChange() {
      if (typeof document !== 'undefined' && document.hidden) releaseAll();
    }
    if (keyTarget && typeof keyTarget.addEventListener === 'function') {
      keyTarget.addEventListener('keydown', onKeyDown);
      keyTarget.addEventListener('keyup', onKeyUp);
      keyTarget.addEventListener('blur', releaseAll);
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (pointerTarget && typeof pointerTarget.addEventListener === 'function') {
      pointerTarget.addEventListener('pointerdown', onPointerDown);
      pointerTarget.addEventListener('pointermove', onPointerMove);
      pointerTarget.addEventListener('pointerup', onPointerRelease);
      pointerTarget.addEventListener('pointercancel', onPointerRelease);
      pointerTarget.addEventListener('lostpointercapture', onPointerRelease);
    }
    function isKeyDown(keyOrCode) {
      if (!keyOrCode) return false;
      return heldKeys.has(String(keyOrCode)) || heldKeys.has(String(keyOrCode).toLowerCase());
    }
    function getAxes() {
      var left = isKeyDown('arrowleft') || isKeyDown('a');
      var right = isKeyDown('arrowright') || isKeyDown('d');
      var up = isKeyDown('arrowup') || isKeyDown('w');
      var down = isKeyDown('arrowdown') || isKeyDown('s');
      return {
        x: (right ? 1 : 0) - (left ? 1 : 0),
        y: (down ? 1 : 0) - (up ? 1 : 0)
      };
    }
    function isReducedMotion() {
      try {
        return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
          : false;
      } catch (_e) {
        return false;
      }
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      releaseAll();
      changeListeners.clear();
      if (keyTarget && typeof keyTarget.removeEventListener === 'function') {
        keyTarget.removeEventListener('keydown', onKeyDown);
        keyTarget.removeEventListener('keyup', onKeyUp);
        keyTarget.removeEventListener('blur', releaseAll);
      }
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (pointerTarget && typeof pointerTarget.removeEventListener === 'function') {
        pointerTarget.removeEventListener('pointerdown', onPointerDown);
        pointerTarget.removeEventListener('pointermove', onPointerMove);
        pointerTarget.removeEventListener('pointerup', onPointerRelease);
        pointerTarget.removeEventListener('pointercancel', onPointerRelease);
        pointerTarget.removeEventListener('lostpointercapture', onPointerRelease);
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      isKeyDown: isKeyDown,
      getAxes: getAxes,
      getActivePointers: function() { return Array.from(heldPointers.entries()); },
      isReducedMotion: isReducedMotion,
      onChange: function(fn) { changeListeners.add(fn); return function() { changeListeners.delete(fn); }; },
      releaseAll: releaseAll,
      dispose: dispose
    });
  }

  function createAudio(options) {
    var opts = options || {};
    var muted = Boolean(opts.muted);
    var volume = Math.max(0, Math.min(1, opts.volume !== undefined ? Number(opts.volume) : 0.6));
    var ctx = null;
    var activeNodes = new Set();
    var disposed = false;
    function getCtor() {
      if (typeof window === 'undefined') return null;
      return window.AudioContext || window.webkitAudioContext || null;
    }
    function unlock() {
      if (disposed || muted) return false;
      var Ctor = getCtor();
      if (!Ctor) return false;
      if (!ctx) {
        try { ctx = new Ctor(); } catch (_e) { return false; }
      }
      if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
        try { ctx.resume(); } catch (_e) {}
      }
      return Boolean(ctx);
    }
    function stopAll() {
      var list = Array.from(activeNodes);
      activeNodes.clear();
      for (var i = 0; i < list.length; i++) {
        try { list[i].stop(); } catch (_e) {}
        try { list[i].disconnect(); } catch (_e) {}
      }
    }
    function playTone(params) {
      if (disposed || muted) return false;
      if (!ctx) return false;
      var p = params || {};
      var freq = Math.max(40, Math.min(4000, Number(p.freq) || 440));
      var dur = Math.max(0.02, Math.min(2, Number(p.duration) || 0.12));
      var level = Math.max(0.001, Math.min(1, (p.gain !== undefined ? Number(p.gain) : 0.2) * volume));
      try {
        var osc = ctx.createOscillator();
        var gain = ctx.createGain();
        osc.type = p.type || 'sine';
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        gain.gain.setValueAtTime(level, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        activeNodes.add(osc);
        osc.onended = function() {
          activeNodes.delete(osc);
          try { gain.disconnect(); } catch (_e) {}
        };
        osc.start();
        osc.stop(ctx.currentTime + dur);
        return true;
      } catch (_e) {
        return false;
      }
    }
    function setMuted(nextMuted) {
      muted = Boolean(nextMuted);
      if (muted) stopAll();
    }
    function setVolume(nextVol) {
      var n = Number(nextVol);
      if (Number.isFinite(n)) volume = Math.max(0, Math.min(1, n));
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      stopAll();
      if (ctx && typeof ctx.close === 'function') {
        try { ctx.close(); } catch (_e) {}
      }
      ctx = null;
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      unlock: unlock,
      playTone: playTone,
      stopAll: stopAll,
      setMuted: setMuted,
      isMuted: function() { return muted; },
      setVolume: setVolume,
      getVolume: function() { return volume; },
      isUnlocked: function() { return Boolean(ctx && ctx.state === 'running'); },
      dispose: dispose
    });
  }

  function createSettings(defaults, normalizers) {
    var base = Object.assign({}, defaults || {});
    var rules = normalizers || {};
    function normalizeAll(source) {
      var out = {};
      var keys = Object.keys(base);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var raw = source && Object.prototype.hasOwnProperty.call(source, k) ? source[k] : base[k];
        if (typeof rules[k] === 'function') {
          out[k] = rules[k](raw, base[k]);
        } else if (typeof base[k] === 'number') {
          var n = Number(raw);
          out[k] = Number.isFinite(n) ? n : base[k];
        } else if (typeof base[k] === 'boolean') {
          out[k] = Boolean(raw);
        } else {
          out[k] = raw === undefined ? base[k] : raw;
        }
      }
      return out;
    }
    var current = normalizeAll(base);
    var listeners = new Set();
    function emit() {
      var snap = Object.assign({}, current);
      var list = Array.from(listeners);
      for (var i = 0; i < list.length; i++) list[i](snap);
    }
    return Object.freeze({
      get: function() { return Object.assign({}, current); },
      update: function(patch) {
        current = normalizeAll(Object.assign({}, current, patch || {}));
        emit();
        return Object.assign({}, current);
      },
      reset: function() {
        current = normalizeAll(base);
        emit();
        return Object.assign({}, current);
      },
      subscribe: function(listener) {
        if (typeof listener !== 'function') throw new Error('Settings subscriber must be a function.');
        listeners.add(listener);
        listener(Object.assign({}, current));
        return function() { listeners.delete(listener); };
      }
    });
  }

  function createFixedStep(stepFn, options) {
    if (typeof stepFn !== 'function') throw new Error('createFixedStep requires a step callback.');
    var opts = options || {};
    var fixedDt = Math.max(1 / 240, Math.min(0.1, Number(opts.fixedDt) || 1 / 60));
    var maxSubSteps = Math.max(1, Math.min(12, Math.floor(Number(opts.maxSubSteps) || 4)));
    var maxFrameDt = Math.max(fixedDt, Math.min(0.25, Number(opts.maxFrameDt) || 0.1));
    var accumulator = 0;
    function update(dt) {
      var clamped = Math.max(0, Math.min(maxFrameDt, Number(dt) || 0));
      accumulator += clamped;
      var steps = 0;
      while (accumulator >= fixedDt && steps < maxSubSteps) {
        stepFn(fixedDt);
        accumulator -= fixedDt;
        steps++;
      }
      if (steps >= maxSubSteps && accumulator > fixedDt) {
        accumulator = fixedDt * 0.5;
      }
      return steps;
    }
    function reset() {
      accumulator = 0;
    }
    return Object.freeze({
      fixedDt: fixedDt,
      update: update,
      reset: reset,
      getAlpha: function() { return accumulator / fixedDt; }
    });
  }

  function detectCapabilities() {
    var hasCanvas = typeof document !== 'undefined' && typeof document.createElement === 'function';
    var webgl2 = false;
    var webgl = false;
    if (hasCanvas) {
      try {
        var c = document.createElement('canvas');
        webgl2 = Boolean(c.getContext('webgl2'));
        webgl = webgl2 || Boolean(c.getContext('webgl'));
      } catch (_e) {}
    }
    var webgpuApi = typeof navigator !== 'undefined' && Boolean(navigator.gpu) && typeof navigator.gpu.requestAdapter === 'function';
    var audio = typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
    var wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
    var offscreenCanvas = typeof OffscreenCanvas === 'function';
    var rawDpr = typeof window !== 'undefined' ? (Number(window.devicePixelRatio) || 1) : 1;
    var boundedDpr = Math.max(1, Math.min(2, rawDpr));
    var checkWebGpuAdapter = function() {
      if (!webgpuApi) return Promise.resolve(false);
      return Promise.resolve(navigator.gpu.requestAdapter()).then(
        function(adapter) { return Boolean(adapter); },
        function() { return false; }
      );
    };
    return Object.freeze({
      webgl2: webgl2,
      webgl: webgl,
      webgpuApi: webgpuApi,
      checkWebGpuAdapter: checkWebGpuAdapter,
      audio: audio,
      wasm: wasm,
      offscreenCanvas: offscreenCanvas,
      devicePixelRatio: rawDpr,
      recommendedDpr: boundedDpr
    });
  }

  module.exports = Object.freeze({
    __esModule: true,
    SDK_VERSION: SDK_VERSION,
    createLifecycle: createLifecycle,
    createStore: createStore,
    el: el,
    mountCustomElement: mountCustomElement,
    createLoop: createLoop,
    createFixedStep: createFixedStep,
    observeViewport: observeViewport,
    createInput: createInput,
    createAudio: createAudio,
    createSettings: createSettings,
    detectCapabilities: detectCapabilities
  });
}`;
}

export function createGuestSdkModuleFactoryProperty(): string {
  return `${JSON.stringify(UNIVERSAL_SDK_BUILTIN_ID)}: ${buildGuestSdkFactoryCode()}`;
}
