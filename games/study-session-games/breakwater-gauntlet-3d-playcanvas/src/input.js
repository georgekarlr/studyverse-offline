import {bindKeyboard} from './game-keyboard.js';
import { button, el } from './study.js';
export function controls(root, signal, active, onPause, battle) {
  const zone = el('div', 'touch'),
    stick = button('', () => {}, 'stick'),
    thumb = el('i'),
    jump = button('Jump', () => {}, 'jump');
  stick.setAttribute('aria-label', 'Move');
  stick.append(thumb);
  zone.append(stick, jump);
  root.append(zone);
  let id = null,
    cx = 0,
    cy = 0,
    r = 0,
    x = 0,
    f = 0,
    queued = 0;
  const keys = new Set();
  function listen(node, name, fn) {
    node.addEventListener(name, fn, { signal });
  }
  function release() {
    const pointer = id;
    id = null;
    x = f = 0;
    thumb.style.transform = '';
    if (pointer !== null && stick.hasPointerCapture(pointer)) stick.releasePointerCapture(pointer);
  }
  function reset() {
    battle.reset();
    keys.clear();
    release();
    queued = 0;
  }
  function drag(e) {
    if (e.pointerId !== id) return;
    const dx = e.clientX - cx,
      dy = e.clientY - cy,
      l = Math.max(r, Math.hypot(dx, dy));
    x = dx / l;
    f = -dy / l;
    if (Math.hypot(x, f) < 0.12) x = f = 0;
    thumb.style.transform = 'translate(' + x * r + 'px,' + -f * r + 'px)';
  }
  listen(stick, 'pointerdown', (e) => {
    if (!active() || id !== null) return;
    e.preventDefault();
    root.focus({ preventScroll: true });
    const box = stick.getBoundingClientRect();
    cx = box.left + box.width / 2;
    cy = box.top + box.height / 2;
    r = box.width * 0.33;
    id = e.pointerId;
    stick.setPointerCapture(id);
    drag(e);
  });
  listen(stick, 'pointermove', drag);
  listen(jump, 'pointercancel', () => {
    queued = 0;
  });
  for (const name of ['pointercancel', 'lostpointercapture', 'pointerup'])
    listen(stick, name, (e) => {
      if (e.pointerId === id) release();
    });
  listen(jump, 'pointerdown', (e) => {
    if (active()) {
      e.preventDefault();
      queued = e.timeStamp || performance.now();
    }
  });
  listen(jump, 'click', (e) => {
    if (!e.detail && active()) queued = e.timeStamp || performance.now();
  });
  bindKeyboard(signal, (e) => {
    if (
      !active() ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey ||
      e.target.closest?.('input,textarea,select,[contenteditable]')
    )
      return;
    if (e.code === 'KeyP' && !e.repeat) {
      onPause();
      return;
    }
    if (e.code === 'Space' && e.target.closest?.('button')) return;
    if (battle.down(e)) {
      if (!e.repeat) keys.add(e.code);
      return;
    }
    if (
      ![
        'KeyW',
        'KeyS',
        'KeyA',
        'KeyD',
        'ArrowUp',
        'ArrowDown',
        'ArrowLeft',
        'ArrowRight',
        'Space',
      ].includes(e.code)
    )
      return;
    e.preventDefault();
    if (e.code === 'Space' && !e.repeat) queued = e.timeStamp || performance.now();
    if (!e.repeat) keys.add(e.code);
  }, (e) => keys.delete(e.code));
  const pressed = (a, b) => Number(keys.has(a) || keys.has(b));
  return {
    zone,
    jumpButton: jump,
    actions: () => battle.read(keys),
    reset,
    readX: () => x + pressed('ArrowRight', 'KeyD') - pressed('ArrowLeft', 'KeyA'),
    readF: () => f + pressed('ArrowUp', 'KeyW') - pressed('ArrowDown', 'KeyS'),
    jump() {
      const j = queued;
      queued = 0;
      return j;
    },
  };
}
