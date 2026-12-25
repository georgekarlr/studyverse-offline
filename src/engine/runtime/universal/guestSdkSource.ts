import { GAME_MODE_SOURCE } from './gameModeSource';
import { MEMORY_PRESSURE_SOURCE } from './memoryPressureSource';
import { ENGINE_GRAPHICS_SOURCE } from './engineGraphicsSource';
import { PERFORMANCE_SDK_SOURCE } from './performanceSdkSource';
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

  ${GAME_MODE_SOURCE}
  ${PERFORMANCE_SDK_SOURCE}
  ${ENGINE_GRAPHICS_SOURCE}
  ${MEMORY_PRESSURE_SOURCE}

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
    var slowFrameMs = Math.max(18, Math.min(250, Number(opts.slowFrameMs) || 34));
    var slowFrameBurstLimit = Math.max(1, Math.min(30, Math.floor(Number(opts.slowFrameBurstLimit) || 5)));
    var quality = opts.qualityHelper;
    var pauseOnHidden = opts.pauseOnHidden !== false;
    var emitTelemetry = opts.emitTelemetry !== false;
    var rafId = 0;
    var running = false;
    var paused = false;
    var disposed = false;
    var prevTime = 0;
    var elapsed = 0;
    var avgFrameMs = 16.67;
    var lastFrameMs = 0;
    var droppedFrames = 0;
    var longFrameCount = 0;
    var worstFrameIntervalMs = null;
    var cpuSubmissionMs = null;
    var gpuElapsedMs = null;
    var lastTelemetryEmitMs = 0;
    var consecutiveSlowFrames = 0;
    var nextDue = 0;
    var adaptive = opts.adaptive !== false;
    if (adaptive) adaptiveLoops++;
    var clock = {reset:function(){
      nextDue = 0;
      slowTime = fastTime = 0;
      ringCount = ringHead = 0;
    }};
    var RING_CAP = 120;
    var intervalRing = new Float64Array(RING_CAP);
    var ringCount = 0;
    var ringHead = 0;
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function recordInterval(ms) {
      intervalRing[ringHead] = ms;
      ringHead = (ringHead + 1) % RING_CAP;
      if (ringCount < RING_CAP) ringCount++;
      if (worstFrameIntervalMs === null || ms > worstFrameIntervalMs) {
        worstFrameIntervalMs = ms;
      }
    }
    function readPercentile(sorted, p) {
      if (!sorted.length) return null;
      var idx = Math.min(sorted.length - 1, Math.max(0, Math.floor((sorted.length - 1) * p)));
      return Math.round(sorted[idx] * 100) / 100;
    }
    function computePercentiles() {
      if (ringCount === 0) return { p50: null, p95: null };
      var arr = [];
      for (var i = 0; i < ringCount; i++) arr.push(intervalRing[i]);
      arr.sort(function(a, b) { return a - b; });
      return { p50: readPercentile(arr, 0.5), p95: readPercentile(arr, 0.95) };
    }
    function getStats() {
      var pct = computePercentiles();
      return {
        fps: avgFrameMs > 0 ? Math.round((1000 / avgFrameMs) * 10) / 10 : 0,
        avgFrameMs: Math.round(avgFrameMs * 100) / 100,
        lastFrameMs: Math.round(lastFrameMs * 100) / 100,
        droppedFrames: droppedFrames,
        longFrameCount: longFrameCount,
        frameIntervalP50Ms: pct.p50,
        frameIntervalP95Ms: pct.p95,
        worstFrameIntervalMs: worstFrameIntervalMs !== null ? Math.round(worstFrameIntervalMs * 100) / 100 : null,
        cpuSubmissionMs: cpuSubmissionMs !== null ? Math.round(cpuSubmissionMs * 100) / 100 : null,
        gpuElapsedMs: gpuElapsedMs !== null ? Math.round(gpuElapsedMs * 100) / 100 : null,
        paused: paused,
        running: running && !paused && !disposed,
        elapsed: elapsed
      };
    }
    function suspended() {
      return paused || (pauseOnHidden && typeof document !== 'undefined' && document.hidden);
    }
    function schedule() {
      if (!running || disposed || rafId || suspended()) return;
      rafId = requestAnimationFrame(frame);
    }
    function cancel() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }
    function maybeEmitTelemetry(curMs) {
      if (!emitTelemetry || ringCount === 0) return;
      if (typeof document !== 'undefined' && document.hidden) return;
      if (curMs - lastTelemetryEmitMs < 1000) return;
      lastTelemetryEmitMs = curMs;
      var s = getStats();
      emitSdkDiagnostic({
        code: 'unknown_error',
        stage: 'render',
        severity: 'info',
        metrics: {
          ...frameResources(),
          fps: s.fps,
          droppedFrames: s.droppedFrames,
          frameIntervalP50Ms: s.frameIntervalP50Ms,
          frameIntervalP95Ms: s.frameIntervalP95Ms,
          worstFrameIntervalMs: s.worstFrameIntervalMs,
          longFrameCount: s.longFrameCount,
          cpuSubmissionMs: s.cpuSubmissionMs,
          gpuElapsedMs: s.gpuElapsedMs
        }
      });
    }
    function frame(ts) {
      rafId = 0;
      if (!running || disposed) return;
      if (suspended()) {
        prevTime = 0;
        return;
      }
      var cur = typeof ts === 'number' ? ts : nowMs();
      var target = adaptive ? graphicsRate() : 0;
      if (target) {
        var interval=1000/target;
        // Carry the fractional remainder forward across uneven display intervals.
        if (nextDue && cur+0.65 < nextDue) {schedule();return;}
        if (!nextDue || cur-nextDue>interval) nextDue=cur;
        nextDue+=interval;
      }
      var rawMs = prevTime > 0 ? Math.max(0, cur - prevTime) : 0;
      var dt = prevTime > 0 ? Math.max(0, Math.min(maxDt, rawMs / 1000)) : 0;
      prevTime = cur;
      if (rawMs > 0) {
        if (adaptive) sampleResolution(clock,rawMs,cur);
        lastFrameMs = rawMs;
        avgFrameMs = avgFrameMs * 0.85 + Math.min(250, rawMs) * 0.15;
        recordInterval(Math.min(60000, rawMs));
        if (quality && typeof quality.recordFrameTime === 'function') {
          try { quality.recordFrameTime(rawMs); } catch (_e) {}
        }
        if (rawMs > slowFrameMs) {
          droppedFrames++;
          longFrameCount++;
          consecutiveSlowFrames++;
          if (consecutiveSlowFrames >= slowFrameBurstLimit && typeof opts.onSlowFrame === 'function') {
            consecutiveSlowFrames = 0;
            try { opts.onSlowFrame(getStats()); } catch (_e) {}
          }
        } else {
          consecutiveSlowFrames = 0;
        }
      }
      if (!running || disposed || suspended()) return;
      elapsed += dt;
      var tickStart = nowMs();
      tick(dt, elapsed);
      var tickDur = Math.max(0, nowMs() - tickStart);
      cpuSubmissionMs = cpuSubmissionMs === null ? tickDur : cpuSubmissionMs * 0.85 + tickDur * 0.15;
      if (typeof opts.getGpuElapsedMs === 'function') {
        try {
          var measuredGpu = opts.getGpuElapsedMs();
          gpuElapsedMs = typeof measuredGpu === 'number' && Number.isFinite(measuredGpu) && measuredGpu >= 0 ? measuredGpu : null;
        } catch (_e) {}
      }
      maybeEmitTelemetry(cur);
      if (running && !disposed) schedule();
    }
    function syncSchedule() {
      prevTime = 0;
      consecutiveSlowFrames = 0;
      nextDue = 0;
      if (suspended() || !running || disposed) {graphicsClocks.delete(clock);cancel();}
      else {if(adaptive)graphicsClocks.add(clock);schedule();}
    }
    function onVisChange() {
      syncSchedule();
      if (typeof opts.onVisibilityChange === 'function') {
        try { opts.onVisibilityChange(typeof document !== 'undefined' ? Boolean(document.hidden) : false); } catch (_e) {}
      }
    }
    function onPageShow(ev) {
      if (ev && ev.persisted) {
        cancel();
        syncSchedule();
        if (typeof opts.onVisibilityChange === 'function') {
          try { opts.onVisibilityChange(typeof document !== 'undefined' ? Boolean(document.hidden) : false); } catch (_e) {}
        }
      }
    }
    if (typeof document !== 'undefined' && pauseOnHidden) {
      document.addEventListener('visibilitychange', onVisChange);
    }
    if (typeof window !== 'undefined' && pauseOnHidden) {
      window.addEventListener('pageshow', onPageShow);
    }
    function start() {
      if (disposed || running) return;
      running = true;
      syncSchedule();
    }
    function stop() {
      running = false;
      graphicsClocks.delete(clock);
      prevTime = 0;
      cancel();
    }
    function pause() {
      paused = true;
      syncSchedule();
    }
    function resume() {
      paused = false;
      syncSchedule();
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (adaptive) adaptiveLoops--;
      stop();
      if (typeof document !== 'undefined' && pauseOnHidden) {
        document.removeEventListener('visibilitychange', onVisChange);
      }
      if (typeof window !== 'undefined' && pauseOnHidden) {
        window.removeEventListener('pageshow', onPageShow);
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      start: start,
      stop: stop,
      pause: pause,
      resume: resume,
      setGpuElapsedMs: function(ms) {
        gpuElapsedMs = typeof ms === 'number' && Number.isFinite(ms) && ms >= 0 ? ms : null;
      },
      getStats: getStats,
      isRunning: function() { return running && !paused && !disposed; },
      dispose: dispose
    });
  }

  function observeViewport(element, onResize, options) {
    if (!element || typeof onResize !== 'function') {
      throw new Error('observeViewport requires an element and callback.');
    }
    var opts = options || {};
    var caps = detectCapabilities();
    var hwTexCap = typeof caps.maxTextureSize === 'number' && caps.maxTextureSize >= 256 ? Math.min(4096, caps.maxTextureSize) : 4096;
    var maxDpr = Math.max(1, Math.min(caps.recommendedMaxDpr || 2, Number(opts.maxDpr) || 2));
    var maxDimension = Math.max(256, Math.min(hwTexCap, Number(opts.maxDimension) || Math.min(2048, hwTexCap)));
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
      var scale = opts.adaptive === false ? 1 : graphicsScale;
      var dpr = Math.max(1, Math.min(maxDpr, rawDpr)) * scale;
      // Preserve the aspect ratio when one axis reaches the hardware cap.
      dpr = Math.min(dpr, maxDimension/Math.max(1,width,height));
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
    explicitSizing++;
    if (opts.adaptive !== false) graphicsListeners.add(onWinResize);
    if (opts.immediate !== false) measure(true);
    function dispose() {
      if (disposed) return;
      disposed = true;
      explicitSizing--;
      graphicsListeners.delete(onWinResize);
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
    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', releaseAll);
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
      if (typeof window !== 'undefined') {
        window.removeEventListener('pagehide', releaseAll);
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

  function safeIntMul(a, b, c) {
    var x = Math.max(0, Math.floor(Number(a) || 0));
    var y = Math.max(0, Math.floor(Number(b) || 0));
    var z = c === undefined ? 1 : Math.max(0, Math.floor(Number(c) || 0));
    if (x === 0 || y === 0 || z === 0) return 0;
    if (x > Math.floor(Number.MAX_SAFE_INTEGER / y)) return Number.MAX_SAFE_INTEGER;
    var xy = x * y;
    if (xy > Math.floor(Number.MAX_SAFE_INTEGER / z)) return Number.MAX_SAFE_INTEGER;
    return xy * z;
  }

  function safeIntAdd(a, b) {
    var x = Math.max(0, Math.floor(Number(a) || 0));
    var y = Math.max(0, Math.floor(Number(b) || 0));
    if (x >= Number.MAX_SAFE_INTEGER - y) return Number.MAX_SAFE_INTEGER;
    return x + y;
  }

  // Share bounded, once-per-report telemetry between the SDK loop and the
  // engine adapters. A resource estimate covers only explicitly tracked bytes.
  var resourceReports = new Set(), hadResourceReport = false;
  function frameResources() {
    var metrics = memoryMetrics();
    try {
      var assets = window.StudyVerseAssets?.getStats?.();
      if (assets) {
        metrics.cachedResourceCount = assets.cachedResourceCount;
        metrics.encodedCachedBytes = assets.encodedCachedBytes;
        metrics.trimmedCacheBytes = assets.trimmedCacheBytes;
        metrics.optimizedTextures = assets.optimizedTextures;
        metrics.avoidedTextureBytes = assets.avoidedTextureBytes;
        metrics.pinnedBytes = assets.pinnedBytes;
        metrics.activeRequests = assets.pendingRequests;
        metrics.queuedRequests = assets.queuedRequests;
      }
    } catch (_e) {}
    if (resourceReports.size || hadResourceReport) {
      var decoded = 0, gpu = 0, reported = null;
      resident.forEach(function(group) {
        if (group.gpu) gpu+=group.bytes;
        else if (group.decoded) decoded+=group.bytes;
      });
      resourceReports.forEach(function(read) {
        var value=read();
        if (value!==null) reported=Math.max(reported || 0,value);
      });
      metrics.decodedEstimatedBytes = decoded;
      metrics.gpuEstimatedBytes = gpu;
      metrics.reportedGpuBytes = reported;
      hadResourceReport = true;
    }
    return metrics;
  }
  function emitSdkDiagnostic(payload) {
    if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_REPORT_DIAGNOSTIC__ === 'function') {
      try {
        return Boolean(window.__STUDYVERSE_REPORT_DIAGNOSTIC__(payload));
      } catch (_e) { return false; }
    }
    return false;
  }

  function reportGraphicsDiagnostic(payload) {
    return emitSdkDiagnostic(payload);
  }

  var estimateResourceBytes = Object.freeze({
    image: function(width, height, bytesPerPixel) {
      var bpp = Math.max(1, Math.min(16, Math.floor(Number(bytesPerPixel) || 4)));
      return safeIntMul(width, height, bpp);
    },
    mesh: function(opts) {
      var o = opts || {};
      var vertices = Math.max(0, Math.floor(Number(o.vertexCount) || 0));
      var indices = Math.max(0, Math.floor(Number(o.indexCount) || 0));
      var bpv = Math.max(12, Math.min(256, Math.floor(Number(o.bytesPerVertex) || 32)));
      var bpi = o.bytesPerIndex === 2 ? 2 : 4;
      return safeIntAdd(safeIntMul(vertices, bpv), safeIntMul(indices, bpi));
    },
    audio: function(opts) {
      var o = opts || {};
      var sr = Math.max(8000, Math.min(192000, Math.floor(Number(o.sampleRate) || 48000)));
      var ch = Math.max(1, Math.min(8, Math.floor(Number(o.channels) || 2)));
      if (typeof o.durationSeconds === 'number' && Number.isFinite(o.durationSeconds) && o.durationSeconds > 0) {
        var raw = o.durationSeconds * sr * ch * 4;
        return Number.isFinite(raw) ? Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(raw)) : Number.MAX_SAFE_INTEGER;
      }
      var byteLen = Math.max(0, Math.floor(Number(o.byteLength) || 0));
      if (byteLen === 0) return 0;
      var mime = String(o.mimeType || '').toLowerCase();
      return safeIntMul(byteLen, mime.indexOf('wav') >= 0 || mime.indexOf('pcm') >= 0 ? 2 : 9);
    }
  });

  function readSafePositiveIntParam(gl, param) {
    if (!gl || typeof gl.getParameter !== 'function' || param === undefined) return null;
    try {
      var v = gl.getParameter(param);
      return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : null;
    } catch (_e) {
      return null;
    }
  }

  function detectCapabilities(ctxOrOpts) {
    var suppliedCtx = ctxOrOpts && typeof ctxOrOpts === 'object' && typeof ctxOrOpts.getParameter === 'function' ? ctxOrOpts : null;
    var hasCanvas = typeof document !== 'undefined' && typeof document.createElement === 'function';
    var webgl2 = false;
    var webgl = false;
    var maxTextureSize = null;
    var maxRenderbufferSize = null;
    var maxViewportDims = null;
    var maxArrayTextureLayers = null;
    var maxVertexAttribs = null;
    var maxUniformBufferBindings = null;
    var instancing = false;
    var floatTextures = false;
    var disjointTimerQuery = false;

    function inspectGl(gl, isGl2) {
      if (!gl) return;
      webgl2 = Boolean(isGl2) || (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) || typeof gl.drawArraysInstanced === 'function';
      webgl = true;
      maxTextureSize = readSafePositiveIntParam(gl, gl.MAX_TEXTURE_SIZE !== undefined ? gl.MAX_TEXTURE_SIZE : 0x0d33);
      maxRenderbufferSize = readSafePositiveIntParam(gl, gl.MAX_RENDERBUFFER_SIZE !== undefined ? gl.MAX_RENDERBUFFER_SIZE : 0x84e8);
      maxVertexAttribs = readSafePositiveIntParam(gl, gl.MAX_VERTEX_ATTRIBS !== undefined ? gl.MAX_VERTEX_ATTRIBS : 0x8869);
      if (webgl2) {
        maxArrayTextureLayers = readSafePositiveIntParam(gl, gl.MAX_ARRAY_TEXTURE_LAYERS !== undefined ? gl.MAX_ARRAY_TEXTURE_LAYERS : 0x88ff);
        maxUniformBufferBindings = readSafePositiveIntParam(gl, gl.MAX_UNIFORM_BUFFER_BINDINGS !== undefined ? gl.MAX_UNIFORM_BUFFER_BINDINGS : 0x8a2f);
      }
      if (typeof gl.getParameter === 'function') {
        try {
          var vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS !== undefined ? gl.MAX_VIEWPORT_DIMS : 0x0d3a);
          if (vp && typeof vp.length === 'number' && vp.length >= 2) {
            maxViewportDims = [Math.floor(Number(vp[0]) || 0), Math.floor(Number(vp[1]) || 0)];
          }
        } catch (_e) {}
      }
      if (typeof gl.getExtension === 'function') {
        try {
          instancing = webgl2 || Boolean(gl.getExtension('ANGLE_instanced_arrays'));
          floatTextures = webgl2 ? Boolean(gl.getExtension('EXT_color_buffer_float')) : Boolean(gl.getExtension('OES_texture_float'));
          disjointTimerQuery = webgl2 ? Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2')) : false;
        } catch (_e) {}
      } else {
        instancing = webgl2;
      }
    }

    if (suppliedCtx) {
      inspectGl(suppliedCtx, false);
    } else if (hasCanvas) {
      var probeGl = null;
      try {
        var c = document.createElement('canvas');
        var gl2 = c.getContext('webgl2');
        var gl = gl2 || c.getContext('webgl');
        probeGl = gl;
        if (gl) {
          inspectGl(gl, Boolean(gl2));
        }
      } catch (_e) {
      } finally {
        if (probeGl && typeof probeGl.getExtension === 'function') {
          try {
            var loseExt = probeGl.getExtension('WEBGL_lose_context');
            if (loseExt && typeof loseExt.loseContext === 'function') loseExt.loseContext();
          } catch (_e) {}
        }
      }
    }

    var webgpuApi = typeof navigator !== 'undefined' && Boolean(navigator.gpu) && typeof navigator.gpu.requestAdapter === 'function';
    var audio = typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
    var wasm = typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
    var offscreenCanvas = typeof OffscreenCanvas === 'function';
    var rawDpr = typeof window !== 'undefined' ? (Number(window.devicePixelRatio) || 1) : 1;
    var deviceMemoryGiB = typeof navigator !== 'undefined' && typeof navigator.deviceMemory === 'number' && Number.isFinite(navigator.deviceMemory) && navigator.deviceMemory > 0
      ? navigator.deviceMemory
      : null;
    var hardwareConcurrency = typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number' && Number.isFinite(navigator.hardwareConcurrency) && navigator.hardwareConcurrency > 0
      ? Math.floor(navigator.hardwareConcurrency)
      : null;
    var workingSetBudgetBytes = 96 * 1024 * 1024;
    if (deviceMemoryGiB !== null) {
      if (deviceMemoryGiB <= 2) workingSetBudgetBytes = 64 * 1024 * 1024;
      else if (deviceMemoryGiB >= 8) workingSetBudgetBytes = 256 * 1024 * 1024;
      else if (deviceMemoryGiB >= 4) workingSetBudgetBytes = 160 * 1024 * 1024;
    }
    var policy = typeof window !== 'undefined' && window.__STUDYVERSE_POLICY__ && typeof window.__STUDYVERSE_POLICY__ === 'object'
      ? window.__STUDYVERSE_POLICY__
      : null;
    if (policy && typeof policy.workingSetBudgetBytes === 'number' && Number.isFinite(policy.workingSetBudgetBytes) && policy.workingSetBudgetBytes > 0) {
      workingSetBudgetBytes = Math.min(workingSetBudgetBytes, Math.floor(policy.workingSetBudgetBytes));
    }
    var dprCap = deviceMemoryGiB !== null && deviceMemoryGiB <= 2 ? 1.5 : 2;
    var boundedDpr = Math.max(1, Math.min(dprCap, rawDpr));
    var recommendedMaxTextureSize = Math.min(
      deviceMemoryGiB !== null && deviceMemoryGiB <= 2 ? 2048 : deviceMemoryGiB >= 8 && webgl2 ? 8192 : 4096,
      maxTextureSize !== null ? maxTextureSize : 2048
    );
    var checkWebGpuAdapter = function() {
      if (!webgpuApi) return Promise.resolve(false);
      return Promise.resolve().then(function(){return navigator.gpu.requestAdapter(graphicsOptions({}));}).then(
        function(adapter) { return Boolean(adapter); },
        function() { return false; }
      );
    };
    emitSdkDiagnostic({
      code: 'unknown_error',
      stage: 'init',
      severity: 'info',
      rendererKind: webgl2 ? 'webgl2' : webgl ? 'webgl' : webgpuApi ? 'webgpu' : 'unknown',
      rendererSupport: webgl2 || webgl ? 'supported' : webgpuApi ? 'unknown' : 'unsupported',
    });
    return Object.freeze({
      webgl2: webgl2,
      webgl: webgl,
      webgpuApi: webgpuApi,
      checkWebGpuAdapter: checkWebGpuAdapter,
      audio: audio,
      wasm: wasm,
      offscreenCanvas: offscreenCanvas,
      devicePixelRatio: rawDpr,
      recommendedDpr: boundedDpr,
      recommendedMaxDpr: boundedDpr,
      maxTextureSize: maxTextureSize,
      maxRenderbufferSize: maxRenderbufferSize,
      maxViewportDims: maxViewportDims,
      maxArrayTextureLayers: maxArrayTextureLayers,
      maxVertexAttribs: maxVertexAttribs,
      maxUniformBufferBindings: maxUniformBufferBindings,
      extensions: Object.freeze({
        instancing: instancing,
        floatTextures: floatTextures,
        disjointTimerQuery: disjointTimerQuery
      }),
      recommendedMaxTextureSize: recommendedMaxTextureSize,
      deviceMemoryGiB: deviceMemoryGiB,
      hardwareConcurrency: hardwareConcurrency,
      workingSetBudgetBytes: workingSetBudgetBytes
    });
  }

  function disposeSingleResource(res, customDisposer) {
    if (typeof customDisposer === 'function') {
      try { customDisposer(res); return; } catch (_e) {}
    }
    if (!res) return;
    if (typeof res === 'string' && res.indexOf('blob:') === 0 && typeof URL !== 'undefined' && URL && typeof URL.revokeObjectURL === 'function') {
      try { URL.revokeObjectURL(res); } catch (_e) {}
      return;
    }
    if (typeof res === 'object' || typeof res === 'function') {
      if (typeof res.dispose === 'function') { try { res.dispose(); } catch (_e) {} return; }
      if (typeof res.destroy === 'function') { try { res.destroy(); } catch (_e) {} return; }
      if (typeof res.terminate === 'function') { try { res.terminate(); } catch (_e) {} return; }
      if (typeof res.disconnect === 'function') { try { res.disconnect(); } catch (_e) {} }
      if (typeof res.close === 'function') { try { res.close(); } catch (_e) {} }
    }
  }

  function createResourceTracker(options) {
    var opts = options || {};
    var caps = detectCapabilities();
    memoryBudget=caps.workingSetBudgetBytes;
    var autoTrim=opts.autoTrim!==false;
    var requestedBytes = Number(opts.maxBytes);
    var maxBytes = Number.isFinite(requestedBytes) && requestedBytes > 0 ? Math.max(1024 * 1024, Math.min(16 * 1024 * 1024 * 1024, Math.floor(requestedBytes))) : (caps.workingSetBudgetBytes || 96 * 1024 * 1024);
    var requestedEntries = Number(opts.maxEntries);
    var maxEntries = Number.isFinite(requestedEntries) && requestedEntries > 0 ? Math.max(4, Math.min(4096, Math.floor(requestedEntries))) : 256;
    var entries = new Map();
    var inflight = new Map();
    var pinnedKeys = new Set();
    var totalBytes = 0;
    var reportedGpuBytes = null;
    var disposed = false;
    var seq = 1;

    function normalizeCategory(raw) {
      if (raw === 'encoded' || raw === 'decoded' || raw === 'gpu' || raw === 'audio' || raw === 'url' || raw === 'worker') {
        return raw;
      }
      return 'decoded';
    }

    function computeBreakdown() {
      var pinnedBytes = 0;
      var decodedEstimatedBytes = 0;
      var gpuEstimatedBytes = 0;
      var categoryBytes = { encoded: 0, decoded: 0, gpu: 0, audio: 0, url: 0, worker: 0 };
      entries.forEach(function(entry) {
        categoryBytes[entry.category] += entry.bytes;
        if (pinnedKeys.has(entry.key) || entry.refs > 0) {
          pinnedBytes += entry.bytes;
        }
        if (entry.category === 'gpu') {
          gpuEstimatedBytes += entry.bytes;
        } else {
          decodedEstimatedBytes += entry.bytes;
        }
      });
      return {
        pinnedBytes: pinnedBytes,
        decodedEstimatedBytes: decodedEstimatedBytes,
        gpuEstimatedBytes: gpuEstimatedBytes,
        categoryBytes: categoryBytes
      };
    }

    function canEvict(entry) {
      return !disposed && entries.get(entry.key)===entry && entry.refs===0 &&
        !inflight.has(entry.key) && !pinnedKeys.has(entry.key);
    }
    function evict(entry,automatic) {
      if (!canEvict(entry)) return false;
      entries.delete(entry.key);
      totalBytes-=entry.bytes;
      forgetResource(entry,automatic);
      return true;
    }
    function markIdle(entry) {
      if (!entry || entry.refs || !autoTrim) return;
      entry.idleSince=memoryNow();
      if (memoryPressure || trackedBytes>=memoryBudget*0.9 ||
          (typeof document!=='undefined' && document.hidden)) requestSweep(100);
      else if (resident.get(entry.identity)?.gpu) requestSweep(idleGpuMs);
    }
    function evictUnused(keepKey, limit = maxBytes, automatic = true) {
      if (totalBytes <= limit && entries.size <= maxEntries) return;
      var candidates = [];
      entries.forEach(function(entry, key) {
        if (key !== keepKey && canEvict(entry)) candidates.push(entry);
      });
      candidates.sort(function(a, b) { return a.lastUsed - b.lastUsed; });
      for (var i=0;i<candidates.length && (totalBytes>limit || entries.size>maxEntries);i++) {
        evict(candidates[i],automatic);
      }
    }

    function retain(key, resource, meta) {
      if (disposed) {
        if (!resident.has(resource)) disposeSingleResource(resource, meta && meta.disposer);
        return resource;
      }
      var k = String(key);
      var existing = entries.get(k);
      if (existing && existing.resource===resource) {
        existing.refs++;
        existing.lastUsed=seq++;
        return existing.resource;
      }
      var category = normalizeCategory(meta && meta.category);
      var rawBytes = Number(meta && meta.bytes);
      if (category==='gpu' && !(rawBytes>0) && resource) {
        try { rawBytes=Number(resource.gpuBytes); } catch (_e) {}
      }
      var bytes = Number.isFinite(rawBytes) && rawBytes > 0 ? Math.min(16 * 1024 * 1024 * 1024, Math.floor(rawBytes)) : 0;
      var entry = {
        key:k, resource:resource, bytes:bytes, category:category,
        gpuGeneration: meta && typeof meta.gpuGeneration === 'number' ? Math.floor(meta.gpuGeneration) : null,
        refs:existing ? existing.refs+1 : 1, lastUsed:seq++, idleSince:0,
        disposer: meta && typeof meta.disposer === 'function' ? meta.disposer : null,
        autoTrim:autoTrim, canEvict:canEvict, evict:evict
      };
      entries.set(k,entry);
      totalBytes+=bytes-(existing ? existing.bytes : 0);
      rememberResource(entry);
      if (existing) forgetResource(existing,false);
      evictUnused(k);
      return resource;
    }

    function acquire(key, loader, meta) {
      var k = String(key);
      if (disposed) return Promise.reject(new Error('Resource tracker has been disposed.'));
      var existing = entries.get(k);
      if (existing) {
        existing.refs += 1;
        existing.lastUsed = seq++;
        return Promise.resolve(existing.resource);
      }
      var pending = inflight.get(k);
      if (pending) { pending.refs++; return pending.promise; }
      pending = {
        refs: 1, category: normalizeCategory(meta && meta.category),
        gpuGeneration: meta && typeof meta.gpuGeneration === 'number' ? Math.floor(meta.gpuGeneration) : null,
        promise: null
      };
      pending.promise = Promise.resolve().then(function() {
        if (disposed || inflight.get(k) !== pending) throw new Error('Resource load invalidated.');
        return loader();
      }).then(function(resource) {
        if (disposed || inflight.get(k) !== pending) {
          if (!resident.has(resource)) disposeSingleResource(resource, meta && meta.disposer);
          throw new Error('Resource load invalidated.');
        }
        inflight.delete(k);
        var current = entries.get(k);
        // A synchronous retain may have published the key while loading.
        if (current) {
          if (!resident.has(resource)) disposeSingleResource(resource, meta && meta.disposer);
          current.refs += pending.refs; current.lastUsed = seq++;
          return current.resource;
        }
        var result = retain(k, resource, meta);
        var entry = entries.get(k);
        if (entry) entry.refs += pending.refs - 1;
        return result;
      }, function(err) {
        if (inflight.get(k) === pending) {
          inflight.delete(k);
          markIdle(entries.get(k));
          evictUnused();
        }
        throw err;
      });
      inflight.set(k, pending);
      return pending.promise;
    }

    function release(key, releaseOpts) {
      var k = String(key);
      var entry = entries.get(k);
      if (!entry) return false;
      if (!entry.refs) return !!(releaseOpts && releaseOpts.immediate && evict(entry,false));
      entry.refs--;
      entry.lastUsed=seq++;
      if (releaseOpts && releaseOpts.immediate && evict(entry,false)) return true;
      markIdle(entry);
      evictUnused();
      return true;
    }

    function pin(key) {
      var k = String(key);
      pinnedKeys.add(k);
      var entry = entries.get(k);
      if (entry) entry.lastUsed = seq++;
      return true;
    }

    function unpin(key) {
      var k = String(key);
      var removed = pinnedKeys.delete(k);
      if (removed) markIdle(entries.get(k));
      evictUnused();
      return removed;
    }

    function invalidateGpu(generation) {
      var targetGen = typeof generation === 'number' && Number.isFinite(generation) ? Math.floor(generation) : null;
      var toDelete = [];
      entries.forEach(function(entry, key) {
        if (entry.category === 'gpu' && (targetGen === null || entry.gpuGeneration === null || entry.gpuGeneration < targetGen)) {
          toDelete.push(key);
        }
      });
      for (var i = 0; i < toDelete.length; i++) {
        disposeEntry(toDelete[i]);
      }
      // In-flight GPU resources from an invalid context must never republish.
      var cancelled = 0;
      inflight.forEach(function(entry,key) {
        if (entry.category === 'gpu' && (targetGen === null || entry.gpuGeneration === null || entry.gpuGeneration < targetGen)) {
          inflight.delete(key); cancelled++;
        }
      });
      return toDelete.length + cancelled;
    }

    function setReportedGpuBytes(bytesOrNull) {
      reportedGpuBytes = typeof bytesOrNull === 'number' && Number.isFinite(bytesOrNull) && bytesOrNull >= 0
        ? Math.floor(bytesOrNull)
        : null;
    }

    function disposeEntry(key) {
      var k = String(key);
      var entry = entries.get(k);
      pinnedKeys.delete(k);
      var invalidatedLoad = inflight.delete(k);
      if (!entry) return invalidatedLoad;
      entries.delete(k);
      totalBytes = Math.max(0, totalBytes - entry.bytes);
      forgetResource(entry,false);
      return true;
    }

    function resourceReport() {
      return reportedGpuBytes;
    }
    resourceReports.add(resourceReport);
    function disposeAll() {
      if (disposed) return;
      disposed = true;
      resourceReports.delete(resourceReport);
      inflight.clear();
      pinnedKeys.clear();
      var all = Array.from(entries.values());
      entries.clear();
      totalBytes = 0;
      for (var i = all.length - 1; i >= 0; i--) {
        forgetResource(all[i],false);
      }
    }

    if (registerGlobalCleanup) registerGlobalCleanup(disposeAll);
    return Object.freeze({
      retain: retain,
      acquire: acquire,
      release: release,
      pin: pin,
      unpin: unpin,
      trim: function(targetBytes = 0) {
        if (!Number.isFinite(targetBytes) || targetBytes < 0) return 0;
        var before = totalBytes;
        evictUnused(null, Math.min(maxBytes, targetBytes),false);
        return Math.max(0, before - totalBytes);
      },
      invalidateGpu: invalidateGpu,
      setReportedGpuBytes: setReportedGpuBytes,
      dispose: disposeEntry,
      disposeAll: disposeAll,
      get: function(key) {
        var hit = entries.get(String(key));
        if (hit) {hit.lastUsed=seq++;markIdle(hit);}
        return hit ? hit.resource : null;
      },
      listKeys: function() { return Array.from(entries.keys()); },
      getStats: function() {
        var breakdown = computeBreakdown();
        return {
          entryCount: entries.size,
          pendingLoads: inflight.size,
          trackedBytes: totalBytes,
          memoryPressure: memoryPressure,
          autoTrim: autoTrim,
          pinnedBytes: breakdown.pinnedBytes,
          decodedEstimatedBytes: breakdown.decodedEstimatedBytes,
          gpuEstimatedBytes: breakdown.gpuEstimatedBytes,
          reportedGpuBytes: reportedGpuBytes,
          categoryBytes: breakdown.categoryBytes,
          maxBytes: maxBytes,
          disposed: disposed
        };
      }
    });
  }

  function createWorldStreamer(options) {
    var opts = options || {};
    var manifest = Array.isArray(opts.zones) ? opts.zones : [];
    if (!manifest.length || manifest.length > 256 || typeof opts.loadAsset !== 'function') {
      throw new Error('Invalid world streaming configuration.');
    }
    var loadAsset = opts.loadAsset;
    var releaseAsset = typeof opts.releaseAsset === 'function' ? opts.releaseAsset : null;
    var maxPrefetch = Number(opts.maxPrefetch === undefined ? 2 : opts.maxPrefetch);
    maxPrefetch = Number.isFinite(maxPrefetch) ? Math.max(0, Math.min(4, Math.floor(maxPrefetch))) : 2;
    var zonesById = new Map(), records = new Map(), assets = new Map(), queue = [];
    var activeReads = 0, activeZoneId = null, checkpointZoneId = null, targetZoneId = null;
    var pausedOnError = false, disposed = false, transitionSeq = 0, backgroundTimer = null;

    function uniquePaths(value) {
      if (value === undefined) return [];
      if (!Array.isArray(value) || value.length > 128) throw new Error('Invalid zone asset list.');
      var list = value.map(function(path) {
        if (typeof path !== 'string' || !path || path.length > 240 || path.split('/').some(function(part) {
          return !part || part === '.' || part === '..' || part !== part.trim();
        }) || path.indexOf(':') >= 0 || path.indexOf(String.fromCharCode(92)) >= 0) throw new Error('Invalid zone asset reference.');
        return path.normalize('NFC');
      });
      return Array.from(new Set(list));
    }
    for (var i = 0; i < manifest.length; i++) {
      var z = manifest[i];
      if (!z || typeof z.id !== 'string' || !/^[A-Za-z0-9_-]{1,48}$/.test(z.id.trim()) || zonesById.has(z.id.trim())) {
        throw new Error('Invalid or duplicate world zone.');
      }
      var id = z.id.trim(), required = uniquePaths(z.requiredAssets);
      var optional = uniquePaths(z.optionalAssets).filter(function(path) { return required.indexOf(path) < 0; });
      if (required.length + optional.length > 128) throw new Error('Zone asset limit exceeded.');
      var neighbors = Array.isArray(z.neighbors) ? Array.from(new Set(z.neighbors.map(function(n) { return String(n).trim(); }))) : [];
      if (neighbors.length > 32) throw new Error('Zone neighbor limit exceeded.');
      zonesById.set(id, Object.freeze({ id: id, neighbors: Object.freeze(neighbors),
        priority: Number.isFinite(z.priority) ? z.priority : 0,
        requiredAssets: Object.freeze(required), optionalAssets: Object.freeze(optional) }));
    }
    zonesById.forEach(function(zone) {
      zone.neighbors.forEach(function(id) {
        if (!zonesById.has(id) || id === zone.id) throw new Error('Invalid world zone neighbor.');
      });
    });

    // Transfer ownership only when requested. A custom release callback
    // always retains control of its own lifetime.
    var gpuCache=opts.manageGpuAssets===true && !releaseAsset ? createResourceTracker() : null;
    function loadZoneAsset(e) {
      function load() {
        if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
        return loadAsset(e.path, e.controller.signal, priority(e)===0 ? 'required' : 'background');
      }
      if (!gpuCache) return load();
      var bytes=typeof opts.gpuBytes==='function' ? opts.gpuBytes(e.path) : undefined;
      return gpuCache.acquire(e.path,load,{category:'gpu',bytes:bytes});
    }
    function safeRelease(path) {
      if (gpuCache) gpuCache.release(path);
      if (releaseAsset) { try { releaseAsset(path); } catch (_e) {} }
    }
    // One load and one ownership claim per path across all resident zones.
    // Aborted reads keep their concurrency slot until the loader settles.
    function priority(entry) {
      var target = records.get(targetZoneId), active = records.get(activeZoneId);
      if (target && entry.owners.has(target)) return 0;
      if (active && entry.owners.has(active)) return 1;
      return 2;
    }
    function pump() {
      while (!disposed && activeReads < 4 && queue.length) {
        // Preserve a free slot for a player changing direction. An already
        // queued neighbor is promoted when it becomes the destination.
        var index=0;
        for (var i=1;i<queue.length;i++) if (priority(queue[i])<priority(queue[index])) index=i;
        if (activeReads>=2 && priority(queue[index])>0) break;
        var entry=queue.splice(index,1)[0];
        if (entry.state !== 'queued') continue;
        if (!entry.owners.size) {
          entry.state = 'failed'; if (assets.get(entry.path) === entry) assets.delete(entry.path);
          entry.reject(new Error('Zone asset load cancelled.')); continue;
        }
        entry.state = 'loading'; activeReads++;
        (function(e) {
          Promise.resolve().then(function() {
            if (e.controller.signal.aborted) throw new Error('Zone asset load cancelled.');
            return loadZoneAsset(e);
          }).then(function(value) {
            e.state = 'ready';
            if (disposed || !e.owners.size || e.controller.signal.aborted) {
              safeRelease(e.path);
              if (assets.get(e.path) === e) assets.delete(e.path);
              e.reject(new Error('Zone asset load cancelled.'));
            } else {
              if (gpuCache) e.value=value;
              e.resolve(value);
            }
          }, function(error) {
            e.state = 'failed';
            if (assets.get(e.path) === e) assets.delete(e.path);
            e.reject(error);
          }).finally(function() { activeReads--; pump(); });
        })(entry);
      }
    }
    function claim(record, path) {
      if (disposed || record.cancelled) return Promise.reject(new Error('Zone load cancelled.'));
      var entry = assets.get(path);
      if (entry && entry.controller.signal.aborted) {
        // Never overlap a new acquisition with the abandoned load for this path.
        return entry.promise.catch(function() {}).then(function() { return claim(record, path); });
      }
      if (!entry) {
        var resolve, reject;
        var promise = new Promise(function(ok, bad) { resolve = ok; reject = bad; });
        entry = { path: path, state: 'queued', owners: new Set(), controller: new AbortController(),
          promise: promise, resolve: resolve, reject: reject };
        assets.set(path, entry); queue.push(entry);
      }
      entry.owners.add(record); record.claims.set(path, entry);
      pump(); return entry.promise;
    }
    function releaseRecord(record) {
      if (record.cancelled) return;
      record.cancelled = true;
      if (records.get(record.zone.id) === record) records.delete(record.zone.id);
      record.claims.forEach(function(entry, path) {
        entry.owners.delete(record);
        if (entry.owners.size) return;
        if (entry.state === 'ready') {
          if (assets.get(path) === entry) assets.delete(path);
          safeRelease(path);
        } else if (entry.state === 'queued') {
          entry.state = 'failed';
          if (assets.get(path) === entry) assets.delete(path);
          var index = queue.indexOf(entry); if (index >= 0) queue.splice(index, 1);
          entry.reject(new Error('Zone asset load cancelled.'));
        } else if (entry.state === 'loading') entry.controller.abort();
      });
      record.claims.clear();
    }
    function ensureZone(zone) {
      var current = records.get(zone.id); if (current) return current;
      var record = { zone: zone, claims: new Map(), cancelled: false, ready: false, optionalStarted: false, promise: null };
      records.set(zone.id, record);
      // Sequential per-zone admission avoids unbounded host requests; shared
      // paths coalesce, while the common queue caps all active loader calls.
      record.promise = Promise.resolve().then(async function() {
        for (var j = 0; j < zone.requiredAssets.length; j++) await claim(record, zone.requiredAssets[j]);
        if (record.cancelled || disposed) throw new Error('Zone load cancelled.');
        record.ready = true; return zone;
      }).catch(function(error) { releaseRecord(record); throw error; });
      return record;
    }
    function loadOptional(record) {
      if (record.optionalStarted || record.cancelled) return;
      record.optionalStarted = true;
      void Promise.resolve().then(async function() {
        for (var j = 0; j < record.zone.optionalAssets.length; j++) {
          if (disposed || record.cancelled) return;
          try { await claim(record, record.zone.optionalAssets[j]); } catch (_e) {}
        }
      }).catch(function() {});
    }
    function emitZoneState(severity, note) {
      if (typeof opts.onStateChange === 'function') { try { opts.onStateChange(getZoneState()); } catch (_e) {} }
      emitSdkDiagnostic({ code: severity === 'error' ? 'asset_missing' : 'unknown_error', stage: 'stream',
        severity: severity || 'info', ...(activeZoneId ? { activeZoneId: activeZoneId } : {}), ...(note ? { safeNote: note } : {}) });
    }
    var predicted = null, recentExit = new Map();
    function neighborIds(zone) {
      return zone.neighbors.slice().sort(function(a,b) {
        return a === predicted ? -1 : b === predicted ? 1 : zonesById.get(b).priority - zonesById.get(a).priority;
      }).slice(0,maxPrefetch);
    }
    function predictNext(id) {
      var zone = zonesById.get(activeZoneId);
      if (disposed || targetZoneId || !zone || !maxPrefetch || (id !== null && zone.neighbors.indexOf(id) < 0)) return false;
      if (predicted !== id || (id && !records.has(id))) { predicted = id; retainActiveHorizon(); }
      return true;
    }
    function prune(keep) {
      records.forEach(function(record,id) { if (!keep.has(id)) releaseRecord(record); });
    }
    function retainActiveHorizon() {
      var keep = new Set([activeZoneId, checkpointZoneId, targetZoneId]);
      var active = zonesById.get(activeZoneId);
      var neighbors = active && !memoryPressure ? neighborIds(active) : [];
      neighbors.forEach(function(id) { keep.add(id); });
      prune(keep);
      neighbors.forEach(function(id) {
        var record = ensureZone(zonesById.get(id));
        record.promise.catch(function() {});
      });
    }
    function transitionTo(rawZoneId) {
      if (disposed) return Promise.reject(new Error('World streamer has been disposed.'));
      var zone = zonesById.get(String(rawZoneId || '').trim());
      if (!zone) return Promise.reject(new Error('Unknown world zone.'));
      var seqId = ++transitionSeq;
      if (backgroundTimer!==null) {clearTimeout(backgroundTimer);backgroundTimer=null;}
      targetZoneId = zone.id; pausedOnError = false;
      // Claim the next zone before pruning; any already prefetched record is reused.
      var record = ensureZone(zone);
      prune(new Set([zone.id, activeZoneId, checkpointZoneId]));
      pump();
      emitZoneState('info');
      return record.promise.then(function() {
        if (disposed || seqId !== transitionSeq || record.cancelled) throw new Error('Zone transition cancelled.');
        var previous = zonesById.get(activeZoneId);
        if (previous && previous.neighbors.indexOf(zone.id) >= 0) recentExit.set(previous.id,zone.id);
        activeZoneId = zone.id; targetZoneId = null; predicted = recentExit.get(zone.id) || null;
        // Let the caller display the playable scene before optional work.
        backgroundTimer=setTimeout(function(){
          backgroundTimer=null;
          if (disposed || seqId!==transitionSeq || record.cancelled) return;
          loadOptional(record);
          retainActiveHorizon();
          pump();
        },16);
        emitZoneState('info');
        return zone;
      }, function(error) {
        if (disposed || seqId !== transitionSeq) throw error;
        pausedOnError = true; targetZoneId = null; retainActiveHorizon();
        var active = records.get(activeZoneId);
        if (active) loadOptional(active);
        pump();
        emitZoneState('error', 'Failed to load required zone resources.');
        if (typeof opts.onZoneError === 'function') { try { opts.onZoneError(zone.id,error); } catch (_e) {} }
        throw error;
      });
    }
    function pinCheckpoint(rawZoneId) {
      if (disposed) return null;
      var id = rawZoneId ? String(rawZoneId).trim() : null;
      if (id && (!records.has(id) || !records.get(id).ready)) throw new Error('Checkpoint zone must be loaded.');
      checkpointZoneId = id; retainActiveHorizon(); return id;
    }
    function canReleaseZone(rawZoneId) {
      var id = String(rawZoneId || '').trim();
      return records.has(id) && id !== activeZoneId && id !== checkpointZoneId && id !== targetZoneId;
    }
    function releaseZone(rawZoneId) {
      if (!canReleaseZone(rawZoneId)) return false;
      releaseRecord(records.get(String(rawZoneId).trim())); return true;
    }
    function onPressure(active) {
      // Never evict an active, checkpoint or destination zone. Prefetch
      // resumes on a later prediction/transition, avoiding a reload cycle.
      if (active && !disposed) prune(new Set([activeZoneId,checkpointZoneId,targetZoneId]));
    }
    function getZoneResource(path) {
      var entry=assets.get(path);
      return gpuCache && entry && entry.state==='ready' && entry.owners.size ? entry.value : null;
    }
    memoryObservers.add(onPressure);
    function getZoneState() {
      var loaded = [], loading = [];
      records.forEach(function(record,id) { (record.ready ? loaded : loading).push(id); });
      return { activeZoneId: activeZoneId, checkpointZoneId: checkpointZoneId, targetZoneId: targetZoneId,
        loadedZones: loaded, loadingZones: loading, pausedOnError: pausedOnError, prefetchPaused: memoryPressure };
    }
    function dispose() {
      if (disposed) return;
      disposed = true; transitionSeq++;
      memoryObservers.delete(onPressure);
      if (backgroundTimer!==null) clearTimeout(backgroundTimer);
      records.forEach(releaseRecord); records.clear(); queue.length = 0;
      if (gpuCache) gpuCache.disposeAll();
      recentExit.clear();
      activeZoneId = null; checkpointZoneId = null; targetZoneId = null;
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({ transitionTo: transitionTo, predictNext: predictNext, pinCheckpoint: pinCheckpoint, canReleaseZone: canReleaseZone,
      releaseZone: releaseZone, getZoneState: getZoneState, getResource: getZoneResource, dispose: dispose });
  }

  function createObjectPool(factory, options) {
    if (typeof factory !== 'function') throw new Error('createObjectPool requires a factory function.');
    var opts = options || {};
    var maxSize = Math.max(1, Math.min(2048, Math.floor(Number(opts.maxSize) || 64)));
    var free = [];
    var active = new Set();
    var created = 0;
    var reused = 0;
    function acquire() {
      var item;
      if (free.length > 0) {
        item = free.pop();
        reused++;
      } else {
        item = factory();
        created++;
      }
      active.add(item);
      if (typeof opts.onAcquire === 'function') opts.onAcquire(item);
      return item;
    }
    function release(item) {
      if (!item || !active.has(item)) return false;
      active.delete(item);
      if (typeof opts.reset === 'function') opts.reset(item);
      if (free.length < maxSize) {
        free.push(item);
      } else if (typeof opts.disposeItem === 'function') {
        try { opts.disposeItem(item); } catch (_e) {}
      }
      return true;
    }
    function releaseAll() {
      var items = Array.from(active);
      for (var i = 0; i < items.length; i++) release(items[i]);
    }
    function clear() {
      var all = free.splice(0, free.length).concat(Array.from(active));
      active.clear();
      if (typeof opts.disposeItem === 'function') {
        for (var i = 0; i < all.length; i++) {
          try { opts.disposeItem(all[i]); } catch (_e) {}
        }
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(clear);
    return Object.freeze({
      acquire: acquire,
      release: release,
      releaseAll: releaseAll,
      clear: clear,
      stats: function() {
        return { active: active.size, pooled: free.length, created: created, reused: reused, maxSize: maxSize };
      }
    });
  }

  function createQualityHelper(options) {
    var opts = options || {};
    var caps = detectCapabilities();
    var initialTier = opts.initialTier === 'low' || opts.initialTier === 'medium' || opts.initialTier === 'high'
      ? opts.initialTier
      : (caps.deviceMemoryGiB !== null && caps.deviceMemoryGiB <= 2) || !caps.webgl2
      ? 'low'
      : caps.deviceMemoryGiB !== null && caps.deviceMemoryGiB >= 8
      ? 'high'
      : 'medium';
    var tier = initialTier;
    var locked = Boolean(opts.locked);
    var paused = false;
    var slowSamples = 0;
    var fastSamples = 0;
    var cooldownMs = opts.cooldownMs !== undefined ? Math.max(0, Number(opts.cooldownMs) || 0) : 5000;
    var lastAutoSwitchAt = null;
    var qualityStart = nowMs();
    var activeTimerQuery = null;
    var listeners = new Set();
    var presets = {
      low: { tier: 'low', dpr: 1, maxTextureSize: Math.min(1024, caps.recommendedMaxTextureSize), shadows: false, postProcessing: false, particleScale: 0.5 },
      medium: { tier: 'medium', dpr: Math.min(1.5, caps.recommendedMaxDpr), maxTextureSize: Math.min(2048, caps.recommendedMaxTextureSize), shadows: true, postProcessing: false, particleScale: 0.75 },
      high: { tier: 'high', dpr: caps.recommendedMaxDpr, maxTextureSize: caps.recommendedMaxTextureSize, shadows: true, postProcessing: true, particleScale: 1 }
    };
    function nowMs() {
      return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
    }
    function getProfile() {
      var selected = !locked && opts.adaptive !== false ? graphicsModes[graphicsMode].tier : null;
      var profile = Object.assign({}, presets[selected || tier]);
      if (!locked && opts.adaptive !== false) profile.dpr *= graphicsScale;
      return profile;
    }
    function emit() {
      var snap = getProfile();
      listeners.forEach(function(fn) { try { fn(snap); } catch (_e) {} });
    }
    function setTier(nextTier, lockChoice) {
      if (nextTier !== 'low' && nextTier !== 'medium' && nextTier !== 'high') return getProfile();
      tier = nextTier;
      if (lockChoice !== undefined) {
        locked = Boolean(lockChoice);
        if (locked) graphicsListeners.delete(emit);
        else if(opts.adaptive !== false) graphicsListeners.add(emit);
      }
      slowSamples = 0;
      fastSamples = 0;
      emit();
      return getProfile();
    }
    function notifyPaused(nextPaused) {
      paused = Boolean(nextPaused);
      if (paused) {
        slowSamples = 0;
        fastSamples = 0;
      }
    }
    function shouldSample() {
      return !paused && !(typeof document !== 'undefined' && document.hidden);
    }
    function recordFrameTime(frameMs) {
      // Fixed scale must also keep an adaptive quality tier from moving DPR.
      if (locked || (opts.adaptive !== false && (graphicsMode !== 'auto' || !dynamicResolution())) || !shouldSample()) return false;
      var t = nowMs();
      var ms = Number(frameMs);
      if (!Number.isFinite(ms) || ms <= 0 || ms > 250) { slowSamples = fastSamples = 0; return false; }
      var downThresh = Number(opts.downgradeThresholdMs) || 34;
      var upThresh = Number(opts.upgradeThresholdMs) || 17;
      var downCount = Number(opts.slowSamplesToDowngrade) || 8;
      var upCount = Number(opts.fastSamplesToUpgrade) || 60;
      if (ms > downThresh) {
        slowSamples++;
        fastSamples = 0;
        if (slowSamples >= downCount && (lastAutoSwitchAt === null || t - lastAutoSwitchAt >= cooldownMs)) {
          slowSamples = 0;
          if (tier === 'high') { lastAutoSwitchAt = t; setTier('medium'); return true; }
          if (tier === 'medium') { lastAutoSwitchAt = t; setTier('low'); return true; }
        }
      } else if (opts.allowUpgrade && ms > 0 && ms <= upThresh) {
        fastSamples++;
        slowSamples = Math.max(0, slowSamples - 1);
        if (fastSamples >= upCount && t - (lastAutoSwitchAt === null ? qualityStart : lastAutoSwitchAt) >= cooldownMs * 2) {
          fastSamples = 0;
          if (tier === 'low') { lastAutoSwitchAt = t; setTier('medium'); return true; }
          if (tier === 'medium') { lastAutoSwitchAt = t; setTier('high'); return true; }
        }
      } else {
        slowSamples = Math.max(0, slowSamples - 1); fastSamples = 0;
      }
      return false;
    }
    function pollDisjointTimerQuery(gl) {
      if (!gl || typeof gl.getExtension !== 'function' || !shouldSample()) return null;
      var ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
      if (!ext) return null;
      if (!activeTimerQuery) return null;
      var available = gl.getQueryParameter(activeTimerQuery, gl.QUERY_RESULT_AVAILABLE);
      var disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (disjoint) {
        gl.deleteQuery(activeTimerQuery);
        activeTimerQuery = null;
        return null;
      }
      if (!available) return null;
      var elapsedNs = gl.getQueryParameter(activeTimerQuery, gl.QUERY_RESULT);
      gl.deleteQuery(activeTimerQuery);
      activeTimerQuery = null;
      if (typeof elapsedNs === 'number' && Number.isFinite(elapsedNs) && elapsedNs >= 0) {
        return elapsedNs / 1000000;
      }
      return null;
    }
    var qualityDisposed = false;
    explicitSizing++;
    if (!locked && opts.adaptive !== false) graphicsListeners.add(emit);
    function dispose() {
      if (qualityDisposed) return;
      qualityDisposed = true;
      explicitSizing--;
      graphicsListeners.delete(emit);
      listeners.clear();
      activeTimerQuery = null;
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      getProfile: getProfile,
      getTier: function() { return getProfile().tier; },
      setTier: setTier,
      notifyPaused: notifyPaused,
      shouldSample: shouldSample,
      pollDisjointTimerQuery: pollDisjointTimerQuery,
      recordFrameTime: recordFrameTime,
      subscribe: function(fn) {
        if (typeof fn !== 'function') throw new Error('Quality listener must be a function.');
        listeners.add(fn);
        fn(getProfile());
        return function() { listeners.delete(fn); };
      },
      dispose: dispose
    });
  }

  function attachContextLossHandler(target, handlers) {
    var h = handlers || {};
    var disposed = false;
    var generation = 1;
    var restoring = false;
    var rebuilding = false;
    var recoveryFailed = false;

    function runSafe(fn, a, b) {
      if (typeof fn !== 'function') return undefined;
      return fn(a, b);
    }

    function onLost(ev) {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (disposed) return;
      generation++;
      restoring = true; rebuilding = false; recoveryFailed = false;
      runSafe(h.onStopLoop);
      runSafe(h.onSuspendInput);
      emitSdkDiagnostic({
        code: 37442,
        stage: 'recovery',
        severity: 'warn',
        recoveryStatus: 'restoring'
      });
      if (typeof h.onLost === 'function') h.onLost(ev, generation);
    }

    function onRestored(ev) {
      if (disposed || !restoring || rebuilding) return;
      var activeGen = generation;
      rebuilding = true;
      runSafe(h.onRestoring, activeGen);
      if (typeof h.onRebuildResources === 'function') {
        Promise.resolve().then(function() {
          return h.onRebuildResources(activeGen, ev);
        }).then(function() {
          if (disposed || activeGen !== generation) return;
          restoring = false; rebuilding = false; recoveryFailed = false;
          if (typeof document === 'undefined' || !document.hidden) runSafe(h.onResumeLoop, activeGen);
          emitSdkDiagnostic({
            code: 37442,
            stage: 'recovery',
            severity: 'info',
            recoveryStatus: 'restored'
          });
          if (typeof h.onRestored === 'function') h.onRestored(ev, activeGen);
        }, function(err) {
          if (disposed || activeGen !== generation) return;
          restoring = false; rebuilding = false; recoveryFailed = true;
          emitSdkDiagnostic({
            code: 'context_restore_failed',
            stage: 'recovery',
            severity: 'error',
            recoveryStatus: 'failed'
          });
          if (typeof h.onRestoreFailed === 'function') h.onRestoreFailed(err, activeGen);
        });
      } else {
        restoring = false; rebuilding = false; recoveryFailed = false;
        if (typeof document === 'undefined' || !document.hidden) runSafe(h.onResumeLoop, activeGen);
        emitSdkDiagnostic({
          code: 37442,
          stage: 'recovery',
          severity: 'info',
          recoveryStatus: 'restored'
        });
        if (typeof h.onRestored === 'function') h.onRestored(ev, activeGen);
      }
    }

    function onPageHide(ev) {
      if (disposed) return;
      runSafe(h.onPause, Boolean(ev && ev.persisted));
    }

    function onPageShow(ev) {
      if (disposed) return;
      if (ev && ev.persisted && !restoring && !recoveryFailed) {
        runSafe(h.onResume, true);
      }
    }

    function onVisibilityChange() {
      if (disposed || typeof document === 'undefined') return;
      if (document.hidden) runSafe(h.onPause, false);
      else if (!restoring && !recoveryFailed) runSafe(h.onResume, false);
    }

    if (target && typeof target.addEventListener === 'function') {
      target.addEventListener('webglcontextlost', onLost);
      target.addEventListener('webglcontextrestored', onRestored);
    }
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pagehide', onPageHide);
      window.addEventListener('pageshow', onPageShow);
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (h.gpuDevice && h.gpuDevice.lost && typeof h.gpuDevice.lost.then === 'function') {
      h.gpuDevice.lost.then(function(info) {
        if (disposed) return;
        generation++;
        emitSdkDiagnostic({
          code: 37442,
          stage: 'recovery',
          severity: 'warn',
          rendererKind: 'webgpu',
          recoveryStatus: info && info.reason === 'destroyed' ? 'none' : 'restoring'
        });
        if (typeof h.onDeviceLost === 'function') h.onDeviceLost(info, generation);
      });
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (target && typeof target.removeEventListener === 'function') {
        target.removeEventListener('webglcontextlost', onLost);
        target.removeEventListener('webglcontextrestored', onRestored);
      }
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
      }
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    }
    if (registerGlobalCleanup) registerGlobalCleanup(dispose);
    return Object.freeze({
      getGeneration: function() { return generation; },
      isRestoring: function() { return restoring; },
      dispose: dispose
    });
  }

  function createWorker(scriptOrBlobUrl, workerOptions) {
    if (typeof Worker !== 'function') {
      throw new Error('Web Workers are unavailable in this runtime.');
    }
    var src = String(scriptOrBlobUrl || '');
    var blobUrl = null;
    var targetUrl;
    if (src.indexOf('blob:') === 0) {
      targetUrl = src;
    } else if (new RegExp('^(?:https?:|data:|javascript:|/|\\\\.{1,2}/)', 'i').test(src.trim())) {
      throw new Error('External or relative Worker script URLs are blocked inside the sandbox.');
    } else {
      blobUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_TRACK_BLOB_URL__ === 'function') {
        window.__STUDYVERSE_TRACK_BLOB_URL__(blobUrl);
      }
      targetUrl = blobUrl;
    }
    var worker = workerOptions !== undefined ? new Worker(targetUrl, workerOptions) : new Worker(targetUrl);
    if (typeof window !== 'undefined' && typeof window.__STUDYVERSE_TRACK_WORKER__ === 'function') {
      window.__STUDYVERSE_TRACK_WORKER__(worker);
    }
    var origTerminate = typeof worker.terminate === 'function' ? worker.terminate.bind(worker) : function() {};
    var cleanup = function() {
      try { origTerminate(); } catch (_e) {}
      if (blobUrl && typeof URL !== 'undefined' && URL && typeof URL.revokeObjectURL === 'function') {
        try { URL.revokeObjectURL(blobUrl); } catch (_e) {}
        blobUrl = null;
      }
    };
    worker.terminate = cleanup;
    if (registerGlobalCleanup) registerGlobalCleanup(cleanup);
    return worker;
  }

  module.exports = Object.freeze({
    __esModule: true,
    SDK_VERSION: SDK_VERSION,
    createLifecycle: createLifecycle,
    createStore: createStore,
    el: el,
    mountCustomElement: mountCustomElement,
    setAutomaticGraphics: setAutomaticGraphics,
    registerGraphicsEffects: registerGraphicsEffects,
    bindGraphicsEngine: bindGraphicsEngine,
    createGameRenderer: createGameRenderer,
    prewarmShaders: prewarmShaders,
    createInstanceBatch: createInstanceBatch,
    createVisibilityQueries: createVisibilityQueries,
    createPhysicsSleep: createPhysicsSleep,
    supportsWasmSimd: supportsWasmSimd,
    createLoop: createLoop,
    createFixedStep: createFixedStep,
    observeViewport: observeViewport,
    createInput: createInput,
    createAudio: createAudio,
    createSettings: createSettings,
    detectCapabilities: detectCapabilities,
    createResourceTracker: createResourceTracker,
    createWorldStreamer: createWorldStreamer,
    createObjectPool: createObjectPool,
    createQualityHelper: createQualityHelper,
    attachContextLossHandler: attachContextLossHandler,
    createWorker: createWorker,
    estimateResourceBytes: estimateResourceBytes,
    reportGraphicsDiagnostic: reportGraphicsDiagnostic
  });
}`;
}

export function createGuestSdkModuleFactoryProperty(): string {
  return `${JSON.stringify(UNIVERSAL_SDK_BUILTIN_ID)}: ${buildGuestSdkFactoryCode()}`;
}
