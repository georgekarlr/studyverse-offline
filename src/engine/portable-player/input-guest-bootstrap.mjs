// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/input-guest-bootstrap.mjs
// Evaluated inside QuickJS. This document model contains no browser objects.
export const GUEST_BOOTSTRAP_SOURCE = String.raw`(function (treeJson) {
  'use strict';
  const emitView = globalThis.__svEmitView;
  const requestSdk = globalThis.__svRequestSdk;
  // This trusted host hook sets a boolean only; guest exception contents stay local.
  const markUnsupported = globalThis.__svMarkUnsupported;
  const askAnimationFrame = globalThis.__svRequestFrame;
  const requestFocus = globalThis.__svRequestFocus;
  const encode = JSON.stringify;
  const decode = JSON.parse;
  const tags = new Set([
    'article', 'aside', 'b', 'br', 'button', 'code', 'div', 'em', 'footer', 'h1', 'h2',
    'h3', 'h4', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'small',
    'span', 'strong', 'ul'
  ]);
  const attributes = new Set(['id', 'class', 'role', 'title', 'aria-label', 'aria-live']);
  const MAX_RENDERED_ELEMENTS = 256;
  const state = new WeakMap();
  const pending = new Map();
  const globalListeners = new Map([['keydown', []], ['keyup', []], ['resize', []],
    ['blur', []], ['pagehide', []]]);
  const documentListeners = new Map([['keydown', []], ['keyup', []],
    ['visibilitychange', []]]);
  const inputEvents = new Set(['click', 'keydown', 'keyup',
    'pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture']);
  let nextId = 0;
  // The boot turn also creates an internal root, which is never rendered.
  let remainingAllocations = MAX_RENDERED_ELEMENTS + 1;
  const scheduledFrames = new Map();
  let animationId = 0;
  // Timers use ONLY trusted frame timestamps. No browser timer handle or
  // arbitrary source-evaluation sink is exposed to the guest.
  const scheduledTimeouts = new Map();
  let timeoutCount = 0;
  const measuredLayout = new Map();
  let measuredViewport = [0, 0];
  // Only actual isolated-frame visibility lifecycle turns can change this.
  let virtualDocumentHidden = false;
  // Creator-private only: bounded virtual observers, never native DOM access.
  const resizeObservers = new Set();
  const resizeState = new WeakMap();
  let observedResizeTargets = 0;
  let activeElement = null;

  function unsupported() { markUnsupported(); throw new Error('Unsupported isolated Game operation'); }
  function invalid() { return unsupported(); }
  function scheduleFrame(callback) {
    if (typeof callback !== 'function' || scheduledFrames.size >= 16 ||
        animationId >= 5000) return unsupported();
    const id = ++animationId;
    scheduledFrames.set(id, callback);
    askAnimationFrame();
    return id;
  }
  function cancelFrame(id) {
    if (!Number.isSafeInteger(id) || id < 0) return unsupported();
    scheduledFrames.delete(id);
  }
  function scheduleTimeout(callback, delay = 0, ...args) {
    if (typeof callback !== 'function' || args.length ||
        typeof delay !== 'number' || !Number.isFinite(delay) ||
        delay < 0 || delay > 5000 ||
        scheduledTimeouts.size >= 16 || timeoutCount >= 64) return unsupported();
    // Each timeout starts on the NEXT genuine frame owned by the isolated
    // player. The 80ms floor prevents busy-loop timers.
    const id = 10000 + ++timeoutCount;
    scheduledTimeouts.set(id, {
      callback, remaining: Math.max(80, delay), lastTick: null
    });
    askAnimationFrame();
    return id;
  }
  function cancelTimeout(id) {
    if (!Number.isSafeInteger(id) || id < 0) return unsupported();
    scheduledTimeouts.delete(id);
  }

  /** Numeric-only geometry policy; identical validator runs in trusted frame. */
  function safeMotionStyle(name, input) {
    if (typeof name !== 'string') return invalid();
    const value = String(input).trim();
    if (!value || value.length > 160) return invalid();
    const decimal = /^-?[0-9]{1,5}(?:\.[0-9]{1,18})?$/;
    const length = /^-?[0-9]{1,5}(?:\.[0-9]{1,18})?(?:px|%)$/;
    if (name === 'opacity') {
      if (!/^(?:0(?:\.[0-9]{1,3})?|1(?:\.0{1,3})?)$/.test(value)) return invalid();
      return value;
    }
    if (['left','top','width','height','--vehicle-y'].includes(name)) {
      if (!length.test(value)) return invalid();
      const n = Number.parseFloat(value);
      if (!Number.isFinite(n) || Math.abs(n) > 10000 ||
          ((name === 'width' || name === 'height') && n < 0)) return invalid();
      return value;
    }
    if (name === 'transform') {
      const segments = value.match(/(?:translate3d|translate|rotate|scale)\([^()]{1,110}\)/g);
      if (!segments || segments.length > 3 || segments.join(' ') !== value) return invalid();
      for (const segment of segments) {
        const index = segment.indexOf('(');
        const method = segment.slice(0, index);
        const parts = segment.slice(index + 1, -1).split(',').map(v => v.trim());
        if (method === 'translate' &&
            (parts.length !== 2 || !parts.every(p => length.test(p)))) return invalid();
        else if (method === 'translate3d' &&
            (parts.length !== 3 || !length.test(parts[0]) || !length.test(parts[1]) ||
              !['0','0px'].includes(parts[2]))) return invalid();
        else if (method === 'rotate' &&
            (parts.length !== 1 || !parts[0].endsWith('deg') ||
              !decimal.test(parts[0].slice(0, -3)))) return invalid();
        else if (method === 'scale' &&
            (parts.length !== 1 || !decimal.test(parts[0]))) return invalid();
        else if (!['translate','translate3d','rotate','scale'].includes(method)) return invalid();
        const ns = segment.match(/-?[0-9]{1,5}(?:\.[0-9]{1,18})?/g) || [];
        if (ns.some(n => !Number.isFinite(Number(n)) || Math.abs(Number(n)) > 10000))
          return invalid();
      }
      return value;
    }
    return invalid();
  }


  function attributeFor(tag, inputName, inputValue) {
    const name = String(inputName).toLowerCase();
    const value = String(inputValue);
    if (value.length > 256) return unsupported();
    if (attributes.has(name)) return [name, value];
    if (/^data-[a-z][a-z0-9-]{0,48}$/.test(name)) return [name, value];
    // Decorative runtime elements (traffic cars and bay markers) need the
    // same strict ARIA boolean as inert initial markup. No other ARIA sinks.
    if (name === 'aria-hidden' && (value === 'true' || value === 'false'))
      return [name, value];
    if (name === 'hidden') return [name, ''];
    if (name === 'tabindex' && (value === '0' || value === '-1'))
      return [name, value];
    if (tag === 'button' && name === 'disabled') return [name, ''];
    if (tag === 'button' && name === 'type' && value === 'button') return [name, value];
    return unsupported();
  }

  function textOf(entry) {
    return typeof entry === 'string' ? entry : state.get(entry).children.map(textOf).join('');
  }

  // The small virtual selector grammar is NOT browser querySelector: it never
  // exposes the parent DOM, native CSSOM, network selectors or ancestor escapes.
  function simpleSelector(source) {
    if (/^[#][a-zA-Z0-9_-]{1,128}$/.test(source))
      return entry => state.get(entry).attrs.id === source.slice(1);
    if (/^[.][a-zA-Z0-9_-]{1,128}$/.test(source))
      return entry => entry.classList.contains(source.slice(1));
    if (/^[a-zA-Z][a-zA-Z0-9-]{0,31}$/.test(source))
      return entry => state.get(entry).tag === source.toLowerCase();
    const match = /^\[([a-z][a-z0-9-]{0,63})(?:="([a-zA-Z0-9_: .-]{0,64})")?\]$/.exec(source);
    if (!match) return unsupported();
    const name = match[1];
    if (!['id','class','role','title','hidden','disabled','href','tabindex',
          'aria-label','aria-live'].includes(name) &&
        !/^data-[a-z][a-z0-9-]{0,48}$/.test(name)) return unsupported();
    return entry => Object.hasOwn(state.get(entry).attrs, name) &&
      (match[2] === undefined || state.get(entry).attrs[name] === match[2]);
  }

  function selectorMatch(input) {
    if (typeof input !== 'string' || input.length === 0 || input.length > 256)
      return unsupported();
    const selectors = input.split(',').map(value => value.trim());
    if (selectors.length > 8 || selectors.some(value => !value))
      return unsupported();
    const predicates = selectors.map(part => {
      const not = /^([a-zA-Z][a-zA-Z0-9-]{0,31}|\[tabindex\]):not\((\[[^\]]{1,95}\])\)$/.exec(part);
      if (not) {
        const base = simpleSelector(not[1]);
        const exclude = simpleSelector(not[2]);
        return entry => base(entry) && !exclude(entry);
      }
      return simpleSelector(part);
    });
    return entry => predicates.some(predicate => predicate(entry));
  }

    function queryAll(container, matches, depth = 0) {
    if (depth > 12) return unsupported();
    const result = [];
    for (const entry of state.get(container).children) {
      if (typeof entry === 'string') continue;
      if (matches(entry)) result.push(entry);
      result.push(...queryAll(entry, matches, depth + 1));
    }
    return result;
  }

  function detach(entry) {
    const info = state.get(entry);
    if (!info?.parent) return;
    const siblings = state.get(info.parent).children;
    siblings.splice(siblings.indexOf(entry), 1);
    info.parent = null;
  }

  function append(container, entries) {
    if (entries.length === 0) return;
    const info = state.get(container);
    if (info.tag === 'br' || info.tag === 'hr' || entries.length > 256) return unsupported();
    for (const entry of entries) {
      if (!state.has(entry)) {
        const value = String(entry);
        if (value.length > 16_384) return unsupported();
        info.children.push(value);
      } else {
        for (let parent = container; parent; parent = state.get(parent).parent) {
          if (parent === entry) return unsupported();
        }
        detach(entry);
        state.get(entry).parent = container;
        info.children.push(entry);
      }
      if (info.children.length > 256) return unsupported();
    }
  }

  class Element {
    constructor(tag) {
      if (!tags.has(tag) || remainingAllocations === 0) return unsupported();
      remainingAllocations--;
      const info = {
        id: nextId++, tag, attrs: Object.create(null), styles: Object.create(null),
        children: [], parent: null, listeners: [], styleObject: null
      };
      state.set(this, info);
    }

    get tagName() { return state.get(this).tag.toUpperCase(); }
    get clientWidth() {
      return this.isConnected ? (measuredLayout.get(state.get(this).id)?.[0] ?? 0) : 0;
    }
    get clientHeight() {
      return this.isConnected ? (measuredLayout.get(state.get(this).id)?.[1] ?? 0) : 0;
    }
    get isConnected() {
      for (let node = this; node; node = state.get(node).parent)
        if (node === root) return true;
      return false;
    }
    get isContentEditable() { return false; }
    get tabIndex() {
      const value = this.getAttribute('tabindex');
      return value === null ? -1 : Number(value);
    }
    set tabIndex(value) { this.setAttribute('tabindex', String(value)); }
    get parentNode() { return state.get(this).parent; }
    get children() { return state.get(this).children.filter(entry => state.has(entry)); }
    get firstElementChild() { return this.children[0] ?? null; }
    get textContent() { return textOf(this); }
    set textContent(value) { this.replaceChildren(value == null ? '' : String(value)); }
    get id() { return this.getAttribute('id') ?? ''; }
    set id(value) { this.setAttribute('id', value); }
    get className() { return this.getAttribute('class') ?? ''; }
    set className(value) { this.setAttribute('class', value); }
    get type() { return this.getAttribute('type') ?? ''; }
    set type(value) { this.setAttribute('type', value); }
    get hidden() { return this.getAttribute('hidden') !== null; }
    set hidden(value) { if (value) this.setAttribute('hidden', ''); else this.removeAttribute('hidden'); }
    get dataset() {
      const entries = Object.entries(state.get(this).attrs)
        .filter(([name]) => name.startsWith('data-'))
        .map(([name, value]) => [name.slice(5).replace(/-([a-z])/g, (_, char) => char.toUpperCase()), value]);
      return Object.freeze(Object.fromEntries(entries));
    }
    get disabled() { return this.getAttribute('disabled') !== null; }
    set disabled(value) {
      if (value) this.setAttribute('disabled', '');
      else this.removeAttribute('disabled');
    }
    get classList() {
      const current = () => this.className.trim().split(/\s+/).filter(Boolean);
      const change = (token, force) => {
        if (typeof token !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(token)) return unsupported();
        const tokens = new Set(current());
        if (force === undefined ? !tokens.has(token) : force) tokens.add(token);
        else tokens.delete(token);
        this.className = [...tokens].join(' ');
        return tokens.has(token);
      };
      return Object.freeze({
        contains: token => current().includes(token),
        add: (...tokens) => { for (const token of tokens) change(token, true); },
        remove: (...tokens) => { for (const token of tokens) change(token, false); },
        toggle: (token, force) => change(token, force)
      });
    }
    get innerHTML() { return unsupported(); }
    set innerHTML(value) { unsupported(); }
    get style() {
      const info = state.get(this);
      if (!info.styleObject) {
        const styles = info.styles;
        const access = {
          setProperty(name, value) {
            if (!['top','left','width','height','opacity','transform','--vehicle-y'].includes(name))
              return invalid();
            styles[name] = safeMotionStyle(name, value);
          },
          getPropertyValue(name) { return Object.hasOwn(styles, name) ? styles[name] : ''; },
          removeProperty(name) {
            if (!['top','left','width','height','opacity','transform','--vehicle-y'].includes(name))
              return invalid();
            const previous = Object.hasOwn(styles, name) ? styles[name] : '';
            delete styles[name];
            return previous;
          }
        };
        for (const name of ['top','left','width','height','opacity','transform']) {
          Object.defineProperty(access, name, {
            enumerable: true,
            get() { return Object.hasOwn(styles, name) ? styles[name] : ''; },
            set(value) { styles[name] = safeMotionStyle(name, value); }
          });
        }
        info.styleObject = Object.freeze(access);
      }
      return info.styleObject;
    }
    set style(value) { unsupported(); }
    getAttribute(name) { return state.get(this).attrs[String(name).toLowerCase()] ?? null; }
    setAttribute(name, value) {
      const info = state.get(this);
      const [key, text] = attributeFor(info.tag, name, value);
      info.attrs[key] = text;
    }
    removeAttribute(name) { delete state.get(this).attrs[String(name).toLowerCase()]; }
    matches(selector) { return selectorMatch(selector)(this); }
    closest(selector) {
      const match = selectorMatch(selector);
      for (let node = this; node; node = state.get(node).parent)
        if (match(node)) return node;
      return null;
    }
    contains(entry) {
      if (!state.has(entry)) return false;
      for (let node = entry; node; node = state.get(node).parent)
        if (node === this) return true;
      return false;
    }
    focus() {
      const info = state.get(this);
      if (!this.isConnected || this.disabled || this.closest('[hidden]') ||
          (info.tag !== 'button' && info.attrs.tabindex !== '0' &&
           info.attrs.tabindex !== '-1')) return unsupported();
      activeElement = this;
      requestFocus(info.id);
    }
    querySelectorAll(selector) { return queryAll(this, selectorMatch(selector)); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] ?? null; }
    append(...entries) { append(this, entries); }
    appendChild(entry) {
      if (!state.has(entry)) return unsupported();
      append(this, [entry]);
      return entry;
    }
    replaceChildren(...entries) {
      const info = state.get(this);
      for (const entry of info.children) if (state.has(entry)) state.get(entry).parent = null;
      info.children = [];
      append(this, entries);
    }
    remove() { detach(this); }
    setPointerCapture(pointerId) {
      if (!Number.isSafeInteger(pointerId) || pointerId < 0 || pointerId > 2147483647) return unsupported();
      // The trusted frame tracks real pointer releases. The guest never gains browser capture.
    }
    releasePointerCapture(pointerId) { this.setPointerCapture(pointerId); }
    addEventListener(name, handler) {
      const entries = state.get(this).listeners;
      if (!inputEvents.has(name) || typeof handler !== 'function' || entries.length >= 12) return unsupported();
      if (!entries.some(entry => entry.name === name && entry.handler === handler))
        entries.push({name, handler});
    }
    removeEventListener(name, handler) {
      if (!inputEvents.has(name)) return unsupported();
      const entries = state.get(this).listeners;
      const index = entries.findIndex(entry => entry.name === name && entry.handler === handler);
      if (index >= 0) entries.splice(index, 1);
    }
  }

  function hydrate(entry) {
    if (typeof entry === 'string') return entry;
    if (entry.id !== nextId) return unsupported();
    const element = new Element(entry.tag);
    for (const [name, value] of Object.entries(entry.attrs)) element.setAttribute(name, value);
    element.append(...entry.children.map(hydrate));
    return element;
  }

  function snapshot(entry, depth, budget) {
    if (--budget.nodes < 0 || depth > 12) return unsupported();
    if (typeof entry === 'string') {
      budget.text -= entry.length;
      if (budget.text < 0) return unsupported();
      return entry;
    }
    if (--budget.elements < 0) return unsupported();
    const {id, tag, attrs, children, styles} = state.get(entry);
    const rendered = {id, tag, attrs,
      children: children.map(child => snapshot(child, depth + 1, budget))};
    if (Object.keys(styles).length) rendered.style = {...styles};
    return rendered;
  }

  function invoke(method, params = null) {
    return new Promise((resolve, reject) => {
      const json = encode(params);
      if (pending.size >= 4 || typeof json !== 'string' || json.length > 49_152) return unsupported();
      const id = requestSdk(method, json);
      if (!Number.isSafeInteger(id) || id < 1 || pending.has(id)) return unsupported();
      pending.set(id, {resolve, reject});
    });
  }

  const root = new Element('main');
  root.id = 'game-root';
  root.append(...decode(treeJson).map(hydrate));
  activeElement = root;

  // The deterministic compiler preserves inert html/body attributes via
  // document.documentElement.setAttribute and document.body.setAttribute.
  // These bounded metadata sinks are not real DOM nodes or rendered elements.
  /** Observe ONLY virtual elements; dispatchLayout supplies actual isolated-frame
   * client sizes. No ResizeObserver callback receives a native browser node.
   */
  class PrivateResizeObserver {
    constructor(callback) {
      if (typeof callback !== 'function' || resizeObservers.size >= 8) return unsupported();
      resizeState.set(this, {callback, targets: new Map()});
      resizeObservers.add(this);
    }
    observe(target) {
      const info = resizeState.get(this);
      if (!info || !state.has(target)) return unsupported();
      if (info.targets.has(target)) return;
      // disconnect() releases the occupied observer slot. Re-observing the
      // same valid virtual observer must reclaim one, never exceed the cap.
      if (info.targets.size >= 8 || observedResizeTargets >= 32 ||
          (!resizeObservers.has(this) && resizeObservers.size >= 8)) return unsupported();
      resizeObservers.add(this);
      info.targets.set(target, null);
      observedResizeTargets++;
    }
    unobserve(target) {
      const info = resizeState.get(this);
      if (!info || !state.has(target)) return unsupported();
      if (info.targets.delete(target)) observedResizeTargets--;
    }
    disconnect() {
      const info = resizeState.get(this);
      if (!info) return unsupported();
      observedResizeTargets -= info.targets.size;
      info.targets.clear();
      // Release strong registry ownership when the virtual observer is idle.
      // A later observe() can reclaim a slot if fewer than eight are in use.
      resizeObservers.delete(this);
    }
  }

  const metadataAttributes = new Set([
    'lang', 'dir', 'id', 'class', 'role', 'title', 'aria-label', 'aria-live'
  ]);
  function metadataNode() {
    const values = Object.create(null);
    return Object.freeze({
      setAttribute(name, value) {
        const key = String(name).toLowerCase();
        const text = String(value);
        if (!metadataAttributes.has(key) || text.length > 256
          || /[\u0000-\u001f\u007f]/.test(text)
          || (key === 'dir' && !['ltr', 'rtl', 'auto'].includes(text)))
          return unsupported();
        values[key] = text;
      },
      getAttribute(name) {
        const key = String(name).toLowerCase();
        return metadataAttributes.has(key) && Object.hasOwn(values, key) ? values[key] : null;
      },
      removeAttribute(name) {
        const key = String(name).toLowerCase();
        if (!metadataAttributes.has(key)) return unsupported();
        delete values[key];
      }
    });
  }
  function listen(collection, name, handler, remove = false) {
    const entries = collection.get(name);
    if (!entries || typeof handler !== 'function') return unsupported();
    const index = entries.indexOf(handler);
    if (remove) { if (index >= 0) entries.splice(index, 1); return; }
    if (index < 0) {
      if (entries.length >= 12) return unsupported();
      entries.push(handler);
    }
  }
  const document = Object.freeze({
    get activeElement() { return activeElement; },
    get hidden() { return virtualDocumentHidden; },
    documentElement: metadataNode(),
    body: metadataNode(),
    getElementById: id => (String(id) === root.id ? root : queryAll(root,
      entry => entry.id === String(id))[0] ?? null),
    querySelector: selector => (selectorMatch(selector)(root) ? root : root.querySelector(selector)),
    querySelectorAll: selector => {
      const match = selectorMatch(selector);
      const children = queryAll(root, match);
      return match(root) ? [root, ...children] : children;
    },
    createElement: tag => new Element(String(tag).toLowerCase()),
    addEventListener: (name, handler) => listen(documentListeners, name, handler),
    removeEventListener: (name, handler) => listen(documentListeners, name, handler, true)
  });
  const HTMLButtonElement = class {
    static [Symbol.hasInstance](entry) {
      return state.has(entry) && state.get(entry).tag === 'button';
    }
  };
  const GameSDK = Object.freeze({module: Object.freeze({
    getItem: () => invoke('module.getItem'),
    submitAnswer: params => invoke('module.submitAnswer', params),
    exitToStandard: () => invoke('module.exitToStandard')
  })});
  Object.defineProperties(globalThis, {
    document: {value: document}, root: {value: root},
    HTMLElement: {value: Element},
    HTMLButtonElement: {value: HTMLButtonElement},
    addEventListener: {value: (name, handler) => listen(globalListeners, name, handler)},
    removeEventListener: {value: (name, handler) => listen(globalListeners, name, handler, true)},
    requestAnimationFrame: {value: scheduleFrame},
    cancelAnimationFrame: {value: cancelFrame},
    setTimeout: {value: scheduleTimeout},
    clearTimeout: {value: cancelTimeout},
    ResizeObserver: {value: PrivateResizeObserver},
    innerWidth: {get: () => measuredViewport[0]},
    innerHeight: {get: () => measuredViewport[1]},
    GameSDK: {value: GameSDK}, window: {value: globalThis}
  });

  function emitInput(type, target, fields) {
    const ancestors = [];
    for (let node = target; node; node = state.get(node).parent) ancestors.push(node);
    if (ancestors.at(-1) !== root) return;
    if (type === 'click' && target !== root) activeElement = target;
    let stopped = false;
    for (const currentTarget of ancestors) {
      const event = Object.freeze({type, target, currentTarget, ...fields,
        preventDefault() {}, stopPropagation() { stopped = true; }});
      for (const listener of [...state.get(currentTarget).listeners]) {
        if (listener.name === type) listener.handler.call(currentTarget, event);
        if (stopped) break;
      }
      if (stopped) return;
    }
    if (type === 'keydown' || type === 'keyup') {
      for (const handlers of [documentListeners.get(type), globalListeners.get(type)]) {
        for (const handler of [...handlers]) {
          const event = Object.freeze({type, target, currentTarget: document,
            ...fields, preventDefault() {}, stopPropagation() { stopped = true; }});
          handler.call(document, event);
          if (stopped) return;
        }
      }
    }
  }

  return Object.freeze({
    dispatchLifecycle(phase) {
      // The trusted isolated iframe is the only lifecycle event producer.
      // Pagehide is host-owned termination, never a last-second SDK turn.
      if (phase === 'blur') {
        for (const handler of [...globalListeners.get('blur')])
          handler.call(globalThis, Object.freeze({type: 'blur', target: globalThis,
            currentTarget: globalThis, preventDefault() {}, stopPropagation() {}}));
        return;
      }
      if (phase !== 'hidden' && phase !== 'visible') return unsupported();
      const hidden = phase === 'hidden';
      if (virtualDocumentHidden === hidden) return;
      virtualDocumentHidden = hidden;
      for (const handler of [...documentListeners.get('visibilitychange')])
        handler.call(document, Object.freeze({type: 'visibilitychange', target: document,
          currentTarget: document, preventDefault() {}, stopPropagation() {}}));
    },
    dispatchLayout(json) {
      const next = decode(json);
      if (!next || typeof next !== 'object' || !Array.isArray(next.viewport) ||
          next.viewport.length !== 2 || !Array.isArray(next.rows) ||
          next.rows.length > 256) return unsupported();
      const [width, height] = next.viewport;
      if (![width,height].every(v => Number.isSafeInteger(v) && v >= 0 && v <= 8192))
        return unsupported();
      const previous = measuredViewport;
      const received = new Map();
      for (const row of next.rows) {
        if (!Array.isArray(row) || row.length !== 3 ||
            !Number.isSafeInteger(row[0]) || row[0] < 1 || row[0] > 1_000_000 ||
            received.has(row[0]) ||
            !row.slice(1).every(v => Number.isSafeInteger(v) && v >= 0 && v <= 8192))
          return unsupported();
        received.set(row[0], [row[1], row[2]]);
      }
      measuredLayout.clear();
      for (const [id, size] of received) measuredLayout.set(id, size);
      measuredViewport = [width, height];
      if (previous[0] !== width || previous[1] !== height) {
        for (const handler of [...globalListeners.get('resize')])
          handler.call(globalThis, Object.freeze({type: 'resize', target: globalThis,
            currentTarget: globalThis, preventDefault() {}, stopPropagation() {}}));
      }
      // Deterministic change notifications from the existing trusted layout
      // turn. An absent or detached element cannot yield synthetic dimensions.
      // The same 125ms QuickJS interrupt and 1200-layout-turn cap apply.
      for (const observer of [...resizeObservers]) {
        const info = resizeState.get(observer);
        const entries = [];
        for (const [target, oldSize] of info.targets) {
          const current = target.isConnected
            ? measuredLayout.get(state.get(target).id) : undefined;
          if (!current) {
            info.targets.set(target, null);
            continue;
          }
          if (oldSize && oldSize[0] === current[0] && oldSize[1] === current[1])
            continue;
          info.targets.set(target, current);
          const [w, h] = current;
          entries.push(Object.freeze({
            target,
            contentRect: Object.freeze({x: 0, y: 0, top: 0, left: 0,
              width: w, height: h, right: w, bottom: h})
          }));
        }
        if (entries.length) info.callback(Object.freeze(entries), observer);
      }
    },
    dispatchAnimationFrame(now) {
      if (typeof now !== 'number' || !Number.isFinite(now) || now < 0 || now > 1e9)
        return unsupported();
      const callbacks = [...scheduledFrames.values()];
      scheduledFrames.clear();
      for (const callback of callbacks) callback(now);
      // The private host is the ONLY clock. The per-job first tick is a
      // baseline, so no timer can acquire elapsed time from a prior idle turn.
      // A hidden tab pauses delivery; a delayed frame advances at most 250ms.
      let executed = 0;
      for (const [id, timer] of [...scheduledTimeouts]) {
        if (!scheduledTimeouts.has(id)) continue;
        if (timer.lastTick !== null)
          timer.remaining -= Math.max(0, Math.min(250, now - timer.lastTick));
        timer.lastTick = now;
        if (timer.remaining > 0 || executed >= 8) continue;
        scheduledTimeouts.delete(id);
        executed++;
        timer.callback();
      }
      if (scheduledTimeouts.size > 0) askAnimationFrame();
    },
    dispatchClick(id) {
      const target = queryAll(root, entry => state.get(entry).id === id)[0];
      if (target && !target.disabled) emitInput('click', target, {});
    },
    dispatchInput(raw) {
      const event = decode(raw);
      const allowed = Object.keys(event);
      let target;
      if (event.kind === 'focusin' && allowed.length === 2 &&
          allowed.includes('kind') && allowed.includes('id')) {
        target = queryAll(root, entry => state.get(entry).id === event.id)[0];
        if (target) activeElement = target;
      } else if ((event.kind === 'keydown' || event.kind === 'keyup') &&
          allowed.length === 4 && allowed.includes('kind') && allowed.includes('key') &&
          allowed.includes('repeat') && allowed.includes('id') &&
          typeof event.key === 'string' && typeof event.repeat === 'boolean') {
        target = event.id === 0 ? root : queryAll(root, entry => state.get(entry).id === event.id)[0];
        if (target) emitInput(event.kind, target, {key: event.key, repeat: event.repeat});
      } else if ((event.kind === 'pointerdown' || event.kind === 'pointerup' ||
                  event.kind === 'pointercancel' ||
                  event.kind === 'lostpointercapture') && allowed.length === 3 &&
                 allowed.includes('kind') && allowed.includes('id') &&
                 allowed.includes('pointerId') &&
                 Number.isSafeInteger(event.pointerId) && event.pointerId >= 0) {
        target = queryAll(root, entry => state.get(entry).id === event.id)[0];
        if (target && (event.kind !== 'pointerdown' || !target.disabled))
          emitInput(event.kind, target, {pointerId: event.pointerId});
      } else unsupported();
    },
    settleReply(replyJson) {
      const {requestId, ok, data, error} = decode(replyJson);
      const reply = pending.get(requestId);
      if (!reply) return unsupported();
      pending.delete(requestId);
      if (ok) reply.resolve(data);
      else reply.reject(new Error(error || 'Synthetic response unavailable.'));
    },
    flushView() {
      const budget = {elements: MAX_RENDERED_ELEMENTS, nodes: 512, text: 49_152};
      emitView(encode(state.get(root).children.map(entry => snapshot(entry, 0, budget))));
      remainingAllocations = MAX_RENDERED_ELEMENTS;
    }
  });
})`;
