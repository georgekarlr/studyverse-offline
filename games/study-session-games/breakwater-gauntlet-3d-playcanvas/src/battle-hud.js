import { button, el } from './study.js';
import { cooldown, hpMax, impact } from './combat.js';

const commands = [
  ['heal', 'Heal', 'H', 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z'],
  ['fire', 'Fireball', 'F', 'M12 2c2 6-3 6-4 11-2-1-2-3-2-4-6 9 2 14 6 13 10-1 10-12 0-20Z M12 14l-2 5 4-2Z'],
  ['dodge', 'Dodge', 'K', 'M3 5l7 7-7 7h5l7-7-7-7ZM12 5l7 7-7 7h4l7-7-7-7Z'],
  ['sword', 'Attack', 'J', 'M9 13 18 3l4-1-1 5-10 9ZM5 11l8 8-2 2-3-3-4 4-2-2 4-4-3-3Z'],
];

function icon(path) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS(ns, 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
}

function label(node, text) {
  if (node.textContent !== text) node.textContent = text;
}

function meter(side) {
  const node = el('div', 'vitals '+side), title = el('span'), value = el('b');
  const track = el('div'), fill = el('i');
  track.append(fill);
  node.append(title, value, track);
  let last = -1;
  return {
    node,
    set(name, hp, max) {
      if (last === hp && title.textContent === name) return;
      last = hp;
      label(title, name);
      label(value, hp+' / '+max);
      fill.style.transform = 'scaleX('+hp/max+')';
    },
  };
}

export function battleHud(root, signal, active) {
  const status = el('div', 'duel'), player = meter('player'), boss = meter('boss');
  const notice = el('div', 'callout'), pad = el('div', 'abilities');
  notice.setAttribute('role', 'status');
  status.append(player.node, boss.node);
  root.append(status, notice, pad);
  status.hidden = pad.hidden = notice.hidden = true;
  const queued = {}, actions = {}, keys = { Space: 'sword' }, timers = [];
  let held = null;
  for (const [name, title, key, path] of commands) {
    keys['Key'+key] = name;
    const control = button('', e => {
      if (!e.detail && active()) queued[name] = true;
    }, 'skill '+name);
    control.setAttribute('aria-label', title);
    control.setAttribute('aria-keyshortcuts', key);
    control.title = title+' ('+key+')';
    const text = el('span', '', title);
    control.append(icon(path), text, el('kbd', '', key));
    pad.append(control);
    if (name !== 'sword') timers.push({ name, title, control, text, last: -1 });
    control.addEventListener('pointerdown', e => {
      if (!active() || e.button !== 0) return;
      e.preventDefault();
      root.focus({ preventScroll: true });
      queued[name] = true;
      if (name === 'sword') {
        held = e.pointerId;
        control.setPointerCapture(held);
      }
    }, { signal });
    if (name === 'sword') {
      for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
        control.addEventListener(event, e => {
          if (held === e.pointerId) held = null;
        }, { signal });
    }
  }

  function reset() {
    held = null;
    queued.sword = queued.fire = queued.dodge = queued.heal = false;
  }
  function down(e) {
    const action = keys[e.code];
    if (!action || !active()) return false;
    e.preventDefault();
    if (!e.repeat) queued[action] = true;
    return true;
  }
  function read(pressed) {
    actions.sword = queued.sword || held !== null || pressed.has('KeyJ') || pressed.has('Space');
    actions.fire = queued.fire;
    actions.dodge = queued.dodge;
    actions.heal = queued.heal;
    queued.sword = queued.fire = queued.dodge = queued.heal = false;
    return actions;
  }
  function show(b) {
    status.hidden = !b;
    pad.hidden = b?.phase !== 'fight';
    notice.hidden = true;
    if (b) update(b);
  }
  function update(b) {
    player.set('Warrior', b.hero.hp, hpMax);
    boss.set(b.boss.name, b.enemy.hp, b.boss.hp);
    for (const timer of timers) {
      const { name, control } = timer;
      const left = Math.ceil(b[name]/3);
      if (timer.last === left) continue;
      timer.last = left;
      control.style.setProperty('--remaining', (left*3/cooldown[name])*360+'deg');
      control.classList.toggle('cooling', !!left);
      label(timer.text, left ? (left > 20 ? Math.ceil(left/20) : (left/20).toFixed(1))+'s' : timer.title);
    }
    const phase = b.phase;
    let text = '', danger = false;
    if (phase === 'enter') text = b.boss.arena;
    if (phase === 'weak') text = 'Answer to finish the fight';
    if (phase === 'fallen') text = 'Defeated · Retrying this boss';
    if (phase === 'finish') text = b.age < impact ? 'Finishing strike' : 'Victory';
    if (phase === 'counter') text = b.age < impact ? b.boss.counter : 'Defeated';
    if (phase === 'fight') {
      const attack = b.attack;
      if (attack && (attack.age < attack.spec.wind || attack.spec.kind === 'wave')) {
        text = attack.spec.name+' · Dodge!';
        danger = true;
      } else if (b.slow) text = 'Slowed by frost';
      else if (!b.sequence && b.wait) text = 'Hold Attack to close in';
    }
    label(notice, text);
    if (notice.hidden !== !text) notice.hidden = !text;
    notice.classList.toggle('danger', danger);
  }
  return { show, update, down, read, reset };
}
