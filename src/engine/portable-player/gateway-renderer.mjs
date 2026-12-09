// Source: studyverse-hyperdrive-worker b13e5eae02368da0200a31b91ea78362bd0f11fb / private-game-runtime/player/frame.mjs
import {compileQualifiedPrivateCss} from './private-css-v2.mjs';
import {containPrivateModalTab} from './private-modal-focus.mjs';
import {createTrailingLayoutThrottle} from './private-layout-throttle.mjs';
import {createPrivateInputQueue} from './private-input-queue.mjs';

// Apply the original trusted gateway DOM and input policy to an Offline shadow root.
const tags = new Set([
  'article', 'aside', 'b', 'br', 'button', 'code', 'div', 'em', 'footer', 'h1', 'h2',
  'h3', 'h4', 'header', 'hr', 'li', 'main', 'ol', 'p', 'pre', 'section', 'small',
  'span', 'strong', 'ul'
]);
const attributes = new Set(['id', 'class', 'role', 'title', 'aria-label', 'aria-live']);
const ariaReferences = new Set(['aria-labelledby', 'aria-describedby', 'aria-controls']);
const ariaPopups = new Set(['false', 'true', 'menu', 'listbox', 'tree', 'grid', 'dialog']);
const encoder = new TextEncoder();
const fits = (value, limit) => typeof value === 'string' && value.length <= limit
  && encoder.encode(value).length <= limit;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const exact = (value, keys) => record(value) && Object.keys(value).length === keys.length
  && keys.every(key => Object.hasOwn(value, key));
const positive = value => Number.isSafeInteger(value) && value > 0;
// Only sealed reason codes cross the browser MessagePort. Never relay guest exceptions.
const guestReasons = new Set(['runtime_unsupported', 'runtime_failed', 'resource_limit', 'unavailable', 'timeout']);
const invalid = () => { throw new Error('Unsupported isolated Game input'); };

/** Duplicate validation in the trusted mirror is mandatory, even after VM validation. */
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


function nodeAttribute(tag, name, value) {
  if (!fits(value, 256)) return invalid();
  if (attributes.has(name)) return value;
  if (/^data-[a-z][a-z0-9-]{0,48}$/.test(name)) return value;
  // Independently revalidate exactly the VM's dynamic accessibility boolean.
  // Inert initial markup has its own separate, unchanged metadata whitelist.
  if (name === 'aria-hidden' && (value === 'true' || value === 'false')) return value;
  if (name === 'hidden') return '';
  if (name === 'tabindex' && (value === '0' || value === '-1')) return value;
  if (tag === 'button' && name === 'disabled') return '';
  if (tag === 'button' && name === 'type' && value === 'button') return value;
  return invalid();
}

// These attributes come only from the initial markup. They remain in the
// trusted frame so the guest interpreter's document and protocol are unchanged.
function staticMarkupAttribute(name, value) {
  if (ariaReferences.has(name)) {
    if (!fits(value, 256)) return invalid();
    const references = value.split(/[\t\n\f\r ]+/).filter(Boolean);
    if (!references.length || references.length > 8 || references.some(id => /[\u0000-\u001f\u007f]/.test(id))) {
      return invalid();
    }
    return [...new Set(references)].join(' ');
  }
  if (name === 'aria-hidden' || name === 'aria-modal') {
    return value === 'true' || value === 'false' ? value : invalid();
  }
  if (name === 'aria-haspopup') return ariaPopups.has(value) ? value : invalid();
  if (name === 'tabindex') return value === '0' || value === '-1' ? value : invalid();
  return null;
}

// The trusted compiler keeps the author's short document title as an inert
// HTML-head child in compiled markup. It is not visible Game content and never
// becomes the isolated document title, a link, or an element the guest can see.
function inertTopLevelTitle(node, depth) {
  return depth === 0 && node.nodeType === Node.ELEMENT_NODE &&
    node.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
    node.localName === 'title' && node.attributes.length === 0 &&
    node.childNodes.length === 1 &&
    node.firstChild.nodeType === Node.TEXT_NODE &&
    fits(node.textContent, 128);
}

function parseMarkup(markup) {
  // Template contents are inert. Never attach the template or reuse authored
  // nodes. The trusted renderer builds a fresh DOM from allowlisted data.
  const template = document.createElement('template');
  template.innerHTML = markup;
  const metadata = new Map();
  let count = 0;
  let ids = 0;
  let discardedDocumentTitle = false;
  function convert(nodes, depth) {
    if (depth > 12 || nodes.length > 256) return invalid();
    const result = [];
    for (const node of nodes) {
      if (++count > 512) return invalid();
      // At most one simple metadata-only title, exactly where the compiler
      // serializes head children. All other unsupported tags fail closed.
      if (!discardedDocumentTitle && inertTopLevelTitle(node, depth)) {
        discardedDocumentTitle = true;
        continue;
      }
      if (node.nodeType === Node.COMMENT_NODE) continue;
      if (node.nodeType === Node.TEXT_NODE && fits(node.textContent, 16_384)) {
        result.push(node.textContent);
        continue;
      }
      const tag = node.localName;
      if (node.nodeType !== Node.ELEMENT_NODE || node.namespaceURI !== 'http://www.w3.org/1999/xhtml'
        || !tags.has(tag) || ++ids > 256) return invalid();
      const id = ids;
      const attrs = Object.create(null);
      const staticAttrs = [];
      for (const attribute of node.attributes) {
        const value = staticMarkupAttribute(attribute.name, attribute.value);
        if (value === null) attrs[attribute.name] = nodeAttribute(tag, attribute.name, attribute.value);
        else if (attribute.name === 'tabindex') attrs[attribute.name] = nodeAttribute(tag, 'tabindex', value);
        else staticAttrs.push([attribute.name, value]);
      }
      if (staticAttrs.length) metadata.set(id, {tag, attrs: staticAttrs});
      result.push({id, tag, attrs, children: node.childNodes.length
        ? convert(node.childNodes, depth + 1) : []});
    }
    return result;
  }
  const tree = convert(template.content.childNodes, 0);
  if (!fits(JSON.stringify(tree), 128 * 1024)) return invalid();
  return {tree, metadata};
}

function buildView(tree, metadata) {
  const fragment = document.createDocumentFragment();
  const ids = new Map();
  const idByElement = new WeakMap();
  const authoredIds = new Map();
  const pendingReferences = [];
  let count = 0;
  let textBytes = 0;
  function add(parent, nodes, depth) {
    if (!Array.isArray(nodes) || depth > 12 || nodes.length > 256) return invalid();
    for (const node of nodes) {
      if (++count > 512) return invalid();
      if (typeof node === 'string') {
        if (!fits(node, 16_384) || (textBytes += encoder.encode(node).length) > 49_152) return invalid();
        parent.append(document.createTextNode(node));
        continue;
      }
      if (!(exact(node, ['id', 'tag', 'attrs', 'children']) ||
            exact(node, ['id', 'tag', 'attrs', 'children', 'style'])) ||
          !positive(node.id) || ids.has(node.id)
        || ids.size >= 256 || !tags.has(node.tag) || !record(node.attrs) || !Array.isArray(node.children)
        || ((node.tag === 'br' || node.tag === 'hr') && node.children.length)) return invalid();
      const element = document.createElement(node.tag);
      if (node.tag === 'button') element.type = 'button';
      for (const [name, value] of Object.entries(node.attrs)) {
        const safe = nodeAttribute(node.tag, name, value);
        if (name === 'id') {
          if (safe && !authoredIds.has(safe)) authoredIds.set(safe, element);
        } else element.setAttribute(name, safe);
      }
      if (Object.hasOwn(node, 'style')) {
        if (!record(node.style) || Object.keys(node.style).length > 7) return invalid();
        for (const [name, value] of Object.entries(node.style))
          element.style.setProperty(name, safeMotionStyle(name, value));
      }
      const original = metadata.get(node.id);
      if (original?.tag === node.tag) {
        for (const [name, value] of original.attrs) {
          if (ariaReferences.has(name)) pendingReferences.push({element, name, value});
          else element.setAttribute(name, value);
        }
      }
      ids.set(node.id, element);
      idByElement.set(element, node.id);
      if (node.children.length) add(element, node.children, depth + 1);
      parent.append(element);
    }
  }
  add(fragment, tree, 0);
  for (const {element, name, value} of pendingReferences) {
    const references = [];
    for (const authoredId of value.split(' ')) {
      const target = authoredIds.get(authoredId);
      if (!target) continue;
      // Resolve only within the current Game tree. Trusted frame IDs never
      // participate and author-supplied IDs never become native DOM IDs.
      target.id = 'studyverse-game-node-' + idByElement.get(target);
      references.push(target.id);
    }
    if (references.length) element.setAttribute(name, references.join(' '));
  }
  return {fragment, ids, idByElement};
}

function validSdk(data) {
  if (!positive(data.requestId) || data.requestId > 64) return false;
  if (data.method === 'module.getItem' || data.method === 'module.exitToStandard') {
    return exact(data, ['kind', 'requestId', 'method']);
  }
  if (data.method !== 'module.submitAnswer' || !exact(data, ['kind', 'requestId', 'method', 'params'])
    || !exact(data.params, ['item_id', 'response']) || !fits(data.params.item_id, 36)
    || !record(data.params.response)) return false;
  const response = data.params.response;
  const structured = Object.hasOwn(response, 'kind') || Object.hasOwn(response, 'pairs') || Object.hasOwn(response, 'order');
  return fits(JSON.stringify(data), structured ? 49_152 : 8_192);
}

function validReply(data) {
  const keys = ['kind', 'requestId', 'ok'];
  if (data.ok === true && !(exact(data, keys) || exact(data, [...keys, 'data']))) return false;
  if (data.ok === false && !(exact(data, keys)
    || (exact(data, [...keys, 'error']) && fits(data.error, 256)))) return false;
  return typeof data.ok === 'boolean' && fits(JSON.stringify(data), 49_152);
}

export function startPortableRenderer({root, view, port, createWorker, logic, markup, style}) {
  const events = new AbortController();
  const signal = events.signal;
  const close = () => stop();
  let worker;
  let metadata;
  let privateStyleNode = null;
  let closed = false;
  let booted = false;
  let turnTimer;
  let nextView;
  let currentView;
  let requests = 0;
  let clicks = 0;
  let previousViewSignature = '';
  let pendingViewSignature = '';
  let pendingTrustedInputUntil = 0;
  let requestedFocusId = null;
  let focusRequestsThisTurn = 0;
  const pendingSdk = new Map();
  const replies = [];
  // Trusted native clicks share the existing bounded serial input channel.
  const inputQueue = createPrivateInputQueue(32);
  const pointers = new Map();
  const heldKeys = new Map();
  let animationTimer = null;
  let frameRequested = false;
  let frameCount = 0;
  let inputCount = 0;
  let pendingLayout = null;
  let layoutSignature = '';
  let layoutTurnCount = 0;
  // Frame-owned trailing measurement; never asks creator code for dimensions.
  const layoutThrottle = createTrailingLayoutThrottle(readNativeLayout);
  let suppressFocusRelay = false;
  const sessionTimer = setTimeout(() => stop('timeout'), 5 * 60_000);

  function stop(reason) {
    if (closed) return;
    closed = true;
    events.abort();
    clearTimeout(sessionTimer);
    clearTimeout(turnTimer);
    clearTimeout(animationTimer);
    layoutThrottle.dispose();
    for (const timeout of pendingSdk.values()) clearTimeout(timeout);
    pendingSdk.clear();
    worker?.terminate();
    privateStyleNode?.remove();
    view?.replaceChildren();
    if (reason) {
      port.postMessage({kind: 'error', reason});
    }
    port.close();
  }

  function turn(data, limit) {
    turnTimer = setTimeout(() => stop('timeout'), limit);
    worker.postMessage(data);
  }

  function sendReply() {
    if (!booted || turnTimer !== undefined) return;
    if (pendingLayout !== null) {
      const layout = pendingLayout;
      pendingLayout = null;
      turn(layout, 2_000);
    } else if (replies.length > 0) turn(replies.shift(), 2_000);
    else {
      // Ignore clicks queued against a view replaced by another VM turn;
      // never deliver stale IDs to an unrelated new virtual button.
      const next = inputQueue.takeForView(previousViewSignature);
      if (next !== null) turn(next, 2_000);
    }
  }

  // Frame-owned clock: no guest-controlled interval or browser API is shared.
  function scheduleAnimation() {
    if (closed || !booted || !frameRequested || animationTimer !== null ||
        document.hidden) return;
    animationTimer = setTimeout(() => {
      animationTimer = null;
      if (closed || !booted || document.hidden) return;
      frameRequested = false;
      if (++frameCount > 3600) return stop('resource_limit');
      queueInput({kind: 'frame', now: performance.now()});
    }, 80);
  }


  // Read dimensions only from native nodes already reconstructed in this
  // isolated frame. No parent viewport, computed styles, selector requests,
  // opaque Game state or author-provided dimensions are forwarded.
  function measureLayout(force = false) {
    if (closed || !booted || !currentView || document.hidden) return;
    layoutThrottle.request(force);
  }

  function readNativeLayout() {
    // The trailing timeout is host-owned and may fire after a tab was hidden.
    // Refuse native reads until a fresh trusted visible/layout turn resumes.
    if (closed || !booted || !currentView || document.hidden) return;
    const rows = [];
    for (const [id, element] of currentView.ids) {
      if (!positive(id) || id > 1_000_000) continue;
      const width = Math.round(element.clientWidth);
      const height = Math.round(element.clientHeight);
      if (Number.isSafeInteger(width) && width >= 0 && width <= 8192 &&
          Number.isSafeInteger(height) && height >= 0 && height <= 8192)
        rows.push([id, width, height]);
    }
    const viewport = [Math.round(view.clientWidth), Math.round(view.clientHeight)];
    if (rows.length > 256 || viewport.some(x => !Number.isSafeInteger(x) || x < 0 || x > 8192))
      return stop('resource_limit');
    const signature = JSON.stringify([viewport, rows]);
    if (signature === layoutSignature) return;
    if (++layoutTurnCount > 1200 || !fits(signature, 8192))
      return stop('resource_limit');
    layoutSignature = signature;
    pendingLayout = {kind: 'layout', viewport, rows};
    sendReply();
  }

  function queueInput(value) {
    if (closed || !booted) return;
    if (++inputCount > 3_000 ||
        !inputQueue.enqueue(value, value.kind === 'click' ? previousViewSignature : null))
      return stop('resource_limit');
    sendReply();
  }

  function complete() {
    clearTimeout(turnTimer);
    turnTimer = undefined;
    const changed = previousViewSignature !== pendingViewSignature;
    const focusId = currentView?.idByElement.get(root.activeElement);
    if (requestedFocusId !== null && !nextView.ids.has(requestedFocusId)) return invalid();
    // Our own focus restore must not emit another source-visible focus input
    // that loops: VM turn -> DOM replacement -> focusin -> another VM turn.
    suppressFocusRelay = true;
    try {
      view.replaceChildren(nextView.fragment);
      currentView = nextView;
      nextView = undefined;
      previousViewSignature = pendingViewSignature;
      pendingViewSignature = '';
      const targetId = requestedFocusId === null ? focusId : requestedFocusId;
      if (targetId !== undefined && targetId !== null)
        currentView.ids.get(targetId)?.focus({preventScroll: true});
    } finally { suppressFocusRelay = false; }
    requestedFocusId = null;
    focusRequestsThisTurn = 0;
    measureLayout();
    // Observed only after a trusted user click and a visibly changed,
    // already-validated renderer tree. No authored data crosses the port.
    if (booted && pendingTrustedInputUntil > 0) {
      const withinInputTurn = performance.now() <= pendingTrustedInputUntil;
      if (!withinInputTurn) pendingTrustedInputUntil = 0;
      else if (changed) {
        pendingTrustedInputUntil = 0;
        port.postMessage({kind: 'interaction_rendered'});
      }
    }
  }

  function receiveWorker({data}) {
    if (closed) return;
    try {
      if (!record(data) || turnTimer === undefined) return stop('protocol_error');
      if (data.kind === 'error') {
        if (!exact(data, ['kind', 'reason']) || !guestReasons.has(data.reason))
          return stop('protocol_error');
        return stop(data.reason);
      }
      switch (data.kind) {
        case 'request-frame':
          if (!exact(data, ['kind'])) return stop('unsupported');
          frameRequested = true;
          break;
        case 'focus':
          if (!exact(data, ['kind','id']) || !positive(data.id) ||
              data.id > 256 || ++focusRequestsThisTurn > 8) return stop('unsupported');
          requestedFocusId = data.id;
          break;
        case 'view':
          if (!exact(data, ['kind', 'tree']) || nextView) return stop('unsupported');
          nextView = buildView(data.tree, metadata);
          pendingViewSignature = JSON.stringify(data.tree);
          break;
        case 'booted':
        case 'turn-complete':
          if (!exact(data, ['kind']) || !nextView || (data.kind === 'booted') === booted) {
            return stop('unsupported');
          }
          complete();
          if (!booted) {
            booted = true;
            port.postMessage({kind: 'booted'});
            // Initial native measurements must reach QuickJS before the
            // first SDK reply can start authored camera/layout logic.
            measureLayout(true);
            // A frame booted in a background tab must reflect that state
            // before authored SDK replies can start motion.
            if (document.hidden) queueInput({kind: 'lifecycle', phase: 'hidden'});
          }
          sendReply();
          scheduleAnimation();
          break;
        case 'sdk':
          if (!validSdk(data) || data.requestId !== ++requests || pendingSdk.size >= 4) {
            return stop('unsupported');
          }
          pendingSdk.set(data.requestId, setTimeout(() => stop('timeout'), 5_000));
          port.postMessage(data);
          break;
        default:
          stop('unsupported');
      }
    } catch { stop('protocol_error'); }
  }

  port.onmessage = ({data}) => {
    if (closed) return;
    try {
      if (!record(data) || data.kind !== 'reply' || !pendingSdk.has(data.requestId)
        || replies.length >= 4 || !validReply(data)) return stop('unsupported');
      clearTimeout(pendingSdk.get(data.requestId));
      pendingSdk.delete(data.requestId);
      replies.push(data);
      sendReply();
    } catch { stop('unsupported'); }
  };
  port.onmessageerror = () => stop('protocol_error');
  window.addEventListener('pagehide', close, {once: true, signal});

  let tree;
  try {
    if (!fits(logic, 256 * 1024) || !logic.trim()) { stop('resource_limit'); return close; }
    if (!fits(markup, 256 * 1024) || !markup.trim()) return stop('markup_unsupported');
    ({tree, metadata} = parseMarkup(markup));
  } catch { stop('markup_unsupported'); return close; }
  try {
    const scoped = compileQualifiedPrivateCss(style);
    if (scoped) {
      privateStyleNode = document.createElement('style');
      privateStyleNode.textContent = scoped;
      root.append(privateStyleNode);
    }
  } catch { stop('style_unsupported'); return close; }
  view.addEventListener('click', event => {
    if (closed || !booted || !event.isTrusted) return;
    for (let target = event.target; target && target !== view; target = target.parentElement) {
      const id = currentView?.idByElement.get(target);
      if (id !== undefined) {
        if (++clicks > 2_000) return stop('timeout');
        // A delayed synthetic SDK reply may be the first view change caused
        // by this input. Expire attribution instead of claiming late changes.
        pendingTrustedInputUntil = performance.now() + 6_000;
        queueInput({kind: 'click', id});
        break;
      }
    }
  }, {signal});
  // Tab is browser-owned. When a single validated modal is actually visible,
  // contain native keyboard focus inside that frame-only dialog. Never forward
  // Tab to creator QuickJS or synthesize a Game click/SDK request.
  view.tabIndex = 0;
  view.addEventListener('keydown', event => {
    if (closed || !booted) return;
    containPrivateModalTab(view, event);
  }, {capture: true, signal});
  const keyAllowed = key => /^(?:ArrowUp|ArrowDown|ArrowLeft|ArrowRight|Escape|Enter| |[a-zA-Z])$/.test(key);
  const nodeId = target => {
    for (let node = target; node && node !== view; node = node.parentElement) {
      const id = currentView?.idByElement.get(node);
      if (id !== undefined) return id;
    }
    return null;
  };
  // Reflect only a real native focus target back into the virtual activeElement.
  // This does not synthesize a Game click or authorize an answer handoff.
  view.addEventListener('focusin', event => {
    if (closed || !booted || suppressFocusRelay || !event.isTrusted) return;
    const id = nodeId(event.target);
    if (id !== null) queueInput({kind: 'focusin', id});
  }, {capture: true, signal});
  for (const kind of ['keydown', 'keyup']) view.addEventListener(kind, event => {
    if (closed || !booted || !event.isTrusted || !keyAllowed(event.key)) return;
    // A release for a previously forwarded press must survive focus/modifier changes.
    if (kind === 'keyup' && heldKeys.has(event.key)) {
      const id = heldKeys.get(event.key);
      heldKeys.delete(event.key);
      queueInput({kind, id, key: event.key, repeat: false});
      return;
    }
    if (kind === 'keyup' || event.defaultPrevented || event.isComposing ||
        event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable ||
        target.closest('input,textarea,select,[contenteditable="true"]'))) return;
    // Native Enter activates the focused control; do not also send a guest action.
    const nativeControl = target instanceof Element && target.closest('button,a,summary');
    if (event.key === 'Enter' && nativeControl) return;
    // Preserve the existing Space behavior for held brake and native button activation.
    if (event.key !== 'Escape' && !(event.key === ' ' && nativeControl))
      event.preventDefault();
    const id = nodeId(target) ?? 0;
    heldKeys.set(event.key, id);
    queueInput({kind, id, key: event.key, repeat: event.repeat});
  }, {signal});
  view.addEventListener('pointerdown', event => {
    if (closed || !booted || !event.isTrusted ||
        !Number.isSafeInteger(event.pointerId) || event.pointerId < 0 ||
        event.pointerId > 2147483647) return;
    const id = nodeId(event.target);
    if (id === null) return;
    if (!pointers.has(event.pointerId) && pointers.size >= 8) return stop('resource_limit');
    pointers.set(event.pointerId, id);
    queueInput({kind: 'pointerdown', id, pointerId: event.pointerId});
  }, {signal});
  for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture'])
    window.addEventListener(kind, event => {
    if (closed || !booted || !event.isTrusted || !pointers.has(event.pointerId)) return;
    const id = pointers.get(event.pointerId);
    pointers.delete(event.pointerId);
    queueInput({kind, id, pointerId: event.pointerId});
  }, {capture: true, signal});
  // A lost frame focus must release any held virtual input rather than leave
  // authored driving state latched. Blur can only send releases, never presses.
  const releaseInput = () => {
    for (const [key, id] of heldKeys)
      queueInput({kind: 'keyup', id, key, repeat: false});
    heldKeys.clear();
    for (const [pointerId, id] of pointers)
      queueInput({kind: 'pointercancel', id, pointerId});
    pointers.clear();
    // Only a native blur after input releases can notify guest handlers.
    queueInput({kind: 'lifecycle', phase: 'blur'});
  };
  window.addEventListener('blur', releaseInput, {signal});
  view.addEventListener('focusout', event => {
    if (!suppressFocusRelay && !view.contains(event.relatedTarget)) releaseInput();
  }, {signal});

  window.addEventListener('resize', () => measureLayout(true), {signal});
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (animationTimer !== null) clearTimeout(animationTimer);
      animationTimer = null;
      queueInput({kind: 'lifecycle', phase: 'hidden'});
    } else {
      queueInput({kind: 'lifecycle', phase: 'visible'});
      measureLayout(true);
      scheduleAnimation();
    }
  }, {signal});

  try {
    worker = createWorker();
    worker.onmessage = receiveWorker;
    worker.onerror = () => stop('unavailable');
    worker.onmessageerror = () => stop('protocol_error');
    turn({kind: 'boot', logic, tree}, 8_000);
  } catch { stop('unavailable'); }
  return close;
}
