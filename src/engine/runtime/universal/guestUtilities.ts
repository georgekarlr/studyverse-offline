// Each export is self-contained and emitted only for a reachable import.
type Cleanup=()=>void;
type RegisterCleanup=(fn:Cleanup)=>Cleanup;

export function createLifecycle(registerGlobalCleanup?:RegisterCleanup) {
  const tasks:Cleanup[] = [];
  let disposed = false;
  function add(fn:Cleanup) {
    if (typeof fn !== 'function') return function() {};
    if (disposed) {
      try { fn(); } catch (_e) {}
      return function() {};
    }
    tasks.push(fn);
    let removed = false;
    return function remove() {
      if (removed) return;
      removed = true;
      const idx = tasks.indexOf(fn);
      if (idx >= 0) tasks.splice(idx, 1);
    };
  }
  // The same cancellation runs on early release and on lifecycle disposal.
  // add() alone returns an unregister function for caller-owned callbacks.
  function scoped(cancel:Cleanup) {
    let active=true, remove:Cleanup|undefined;
    function stop() {
      if (!active) return;
      active=false;
      remove?.();
      cancel();
    }
    remove=add(stop);
    return stop;
  }
  function onEvent(target:EventTarget, type:string, handler:EventListener, options?:AddEventListenerOptions|boolean) {
    if (!target || typeof target.addEventListener !== 'function' || typeof handler !== 'function') {
      return function() {};
    }
    if (disposed) return function() {};
    target.addEventListener(type, handler, options);
    return scoped(function() {
      if (typeof target.removeEventListener === 'function') {
        target.removeEventListener(type, handler, options);
      }
    });
  }
  function setTimeoutScoped(fn:Cleanup, ms:number) {
    if (disposed || typeof fn !== 'function') return function() {};
    const id = setTimeout(function() {
      stop();
      if (!disposed) fn();
    }, Math.max(0, Number(ms) || 0));
    const stop=scoped(function() { clearTimeout(id); });
    return stop;
  }
  function setIntervalScoped(fn:Cleanup, ms:number) {
    if (disposed || typeof fn !== 'function') return function() {};
    const id = setInterval(function() {
      if (!disposed) fn();
    }, Math.max(1, Number(ms) || 16));
    return scoped(function() { clearInterval(id); });
  }
  function dispose() {
    if (disposed) return;
    disposed = true;
    if (typeof untrack==='function') untrack();
    const pending = tasks.slice().reverse();
    tasks.length = 0;
    for (let i = 0; i < pending.length; i++) {
      try { pending[i](); } catch (_err) {}
    }
  }
  const untrack=registerGlobalCleanup?.(dispose);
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

export function createStore<T>(initialState:T) {
  let state = initialState;
  const listeners = new Set<(value:T)=>void>();
  let batchDepth = 0;
  let dirty = false;
  function cloneOut(v:T) {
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
    const snapshot = cloneOut(state);
    const current = Array.from(listeners);
    for (let i = 0; i < current.length; i++) {
      current[i](snapshot);
    }
  }
  function setState(updater:T|Partial<T>|((current:T)=>T)) {
    const next = typeof updater === 'function'
      ? (updater as (current:T)=>T)(cloneOut(state))
      : (state && typeof state === 'object' && !Array.isArray(state) && updater && typeof updater === 'object' && !Array.isArray(updater))
      ? Object.assign({}, state, updater)
      : updater as T;
    if (Object.is(next, state)) return state;
    state = next;
    notify();
    return cloneOut(state);
  }
  function batch<R>(fn:()=>R) {
    batchDepth++;
    try {
      return fn();
    } finally {
      batchDepth--;
      if (batchDepth === 0 && dirty) notify();
    }
  }
  function subscribe(listener:(value:T)=>void, opts?:{immediate?:boolean}) {
    if (typeof listener !== 'function') throw new Error('createStore listener must be a function.');
    listeners.add(listener);
    if (!opts || opts.immediate !== false) {
      listener(cloneOut(state));
    }
    return function unsubscribe() { listeners.delete(listener); };
  }
  function select<S>(selector:(value:T)=>S, listener:(value:S)=>void, equals?:(a:S,b:S)=>boolean) {
    if (typeof selector !== 'function' || typeof listener !== 'function') {
      throw new Error('select requires selector and listener functions.');
    }
    const eq = typeof equals === 'function' ? equals : Object.is;
    let prevSlice = selector(cloneOut(state));
    listener(prevSlice);
    return subscribe(function(snap) {
      const nextSlice = selector(snap);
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

export function el(tag:string, props?:unknown,...children:unknown[]) {
  function appendChildSafe(parent:Node, child:unknown) {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (Array.isArray(child)) {
      for (let i = 0; i < child.length; i++) appendChildSafe(parent, child[i]);
      return;
    }
    if (typeof Node !== 'undefined' && child instanceof Node) {
      parent.appendChild(child);
      return;
    }
    parent.appendChild(document.createTextNode(String(child)));
  }
  const node = document.createElement(String(tag));
  let hasProps = false;
  if (props && typeof props === 'object' && !Array.isArray(props) && !(typeof Node !== 'undefined' && props instanceof Node)) {
    hasProps = true;
    const keys = Object.keys(props);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      const val = (props as Record<string,unknown>)[k];
      if (val === undefined || val === null) continue;
      if (k === 'className' || k === 'class') {
        node.className = String(val);
      } else if (k === 'textContent') {
        node.textContent = String(val);
      } else if (k === 'style' && typeof val === 'object') {
        Object.assign(node.style, val);
      } else if (k === 'dataset' && typeof val === 'object') {
        const dKeys = Object.keys(val);
        for (let j = 0; j < dKeys.length; j++) {
          node.dataset[dKeys[j]] = String((val as Record<string,unknown>)[dKeys[j]]);
        }
      } else if (k === 'ref' && typeof val === 'function') {
        val(node);
      } else if (k.indexOf('on') === 0 && typeof val === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), val as EventListener);
      } else if (k === 'attrs' && typeof val === 'object') {
        const aKeys = Object.keys(val);
        for (let a = 0; a < aKeys.length; a++) {
          const aVal = (val as Record<string,unknown>)[aKeys[a]];
          if (aVal !== false && aVal !== null && aVal !== undefined) {
            node.setAttribute(aKeys[a], aVal === true ? '' : String(aVal));
          }
        }
      } else if (k in node && k !== 'list' && k !== 'type') {
        try { Reflect.set(node,k,val); } catch (_e) { node.setAttribute(k, String(val)); }
      } else {
        if (val !== false) node.setAttribute(k, val === true ? '' : String(val));
      }
    }
  }
  if (!hasProps) appendChildSafe(node,props);
  for(const child of children) appendChildSafe(node,child);
  return node;
}

export function mountCustomElement(tagName:string, ElementClass:CustomElementConstructor, container?:Node, props?:Record<string,unknown>) {
  if (typeof customElements === 'undefined') {
    throw new Error('Custom elements are unavailable in this runtime.');
  }
  const name = String(tagName || '').trim().toLowerCase();
  if (!name || name.indexOf('-') === -1) {
    throw new Error('Custom element tag name must contain a hyphen.');
  }
  if (!customElements.get(name)) {
    customElements.define(name, ElementClass);
  }
  const instance = document.createElement(name);
  if (props && typeof props === 'object') {
    const pKeys = Object.keys(props);
    for (let i = 0; i < pKeys.length; i++) {
      Reflect.set(instance,pKeys[i],props[pKeys[i]]);
    }
  }
  if (container && typeof container.appendChild === 'function') {
    container.appendChild(instance);
  }
  return instance;
}

export function createObjectPool<T>(registerGlobalCleanup:RegisterCleanup|undefined, factory:()=>T,
  options?:{maxSize?:number; onAcquire?:(item:T)=>void; reset?:(item:T)=>void; disposeItem?:(item:T)=>void}) {
  if (typeof factory !== 'function') throw new Error('createObjectPool requires a factory function.');
  const opts = options || {};
  const maxSize = Math.max(1, Math.min(2048, Math.floor(Number(opts.maxSize) || 64)));
  const free:T[] = [];
  const active = new Set<T>();
  let created = 0;
  let reused = 0;
  let untrack:Cleanup|null|undefined;
  function acquire() {
    let item:T;
    if (free.length > 0) {
      item = free.pop()!;
      reused++;
    } else {
      item = factory();
      created++;
    }
    // An empty pool holds no resources. Reattach lazily after clear().
    if (!untrack && registerGlobalCleanup) untrack=registerGlobalCleanup(clear);
    active.add(item);
    if (typeof opts.onAcquire === 'function') opts.onAcquire(item);
    return item;
  }
  function release(item:T) {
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
  // Keep snapshot semantics for reset/disposal callbacks that re-enter
  // the pool, reusing the scratch array between ordinary batch releases.
  let scratch:T[]|null=[];
  function drain(clearing:boolean) {
    const items=scratch || [];
    scratch=null;
    try {
      if(clearing){
        for (const item of free) items.push(item);
        free.length=0;
      }
      for (const item of active) items.push(item);
      if(clearing) active.clear();
      for (const item of items) {
        if(!clearing) release(item);
        else if(opts.disposeItem) try {opts.disposeItem(item);} catch (_e) {}
      }
    } finally {items.length=0;scratch=items;}
  }
  function clear(){
    // Release first so a reentrant acquire in disposeItem can register again.
    if (typeof untrack==='function') untrack();
    untrack=null;
    drain(true);
  }
  function releaseAll(){drain(false);}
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
