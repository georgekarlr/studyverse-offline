import { heartsPerSection, flightTicks, warningTicks } from './attack.js';
import './theme.css';
import './combat.css';
import { bossDeck } from './bosses.js';
import { battle, center, resolve, stepBattle } from './combat.js';
import { battleHud } from './battle-hud.js';
import { guidance } from './cues.js';
import { createFixedStep, createLoop } from 'studyverse/sdk';
import { routeFor, progressOf, distance } from './course.js';
import { accepted, createBridge, key } from './session.js';
import { runner, step, dt, names, tips, wind } from './simulation.js';
import { createScene } from './scene.js';
import { el, button, studyForm } from './study.js';
import { controls } from './input.js';
import { createTimings } from './timing.js';
import { createSound } from './sound.js';

export function renderSession(ctx) {
  const root = el('section', 'br'),
    life = new AbortController(),
    signal = life.signal;
  root.tabIndex = -1;
  ctx.container.append(root);
  const sceneRoot = el('div', 'sea'),
    top = el('div', 'status'),
    progress = el('strong'),
    hearts = el('b', 'hearts'),
    alert = el('div', 'incoming'),
    course = el('span'),
    bar = el('div', 'track'),
    fill = el('i');
  const overlay = el('div', 'veil'),
    card = el('div', 'card'),
    message = el('div', 'notice'),
    tip = el('p', 'tip'),
    count = el('div', 'count');
  const pauseBtn = button('Pause', pause, 'pause'),
    finishBtn = button('Finish & Review', () => issue('finish'), 'finish');
  const sound = createSound(() => scene?.app),
    timings = createTimings();
  let host,
    screen = 'loading',
    back = 'loading',
    form,
    round = 0,
    falls = 0,
    duel = null;
  const drawBoss = bossDeck();
  let boss = drawBoss();
  let left = false,
    quiet = true,
    reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let p = runner(routeFor(round)),
    scene = null,
    ready = false,
    sceneLife,
    busy = false,
    failed = false,
    dirty = false,
    restoring = '';
  let seconds = 0,
    pausedHost = false,
    warning = '',
    beforeResume = '',
    closed = false,
    lastTip = '',
    lastWind = 0,
    lastProgress = -1;
  const view = { ...p },
    pose = { ...p };
  const bridge = createBridge(ctx, receive, () => {
    warning = 'StudyVerse has not confirmed this action. Check your input and try again.';
    sync();
  });
  const physics = createFixedStep(advanceRunner, { fixedDt: dt, maxSubSteps: 3, maxFrameDt: 0.05 });
  const loop = createLoop(frame, { profile: true, maxDt: 0.05 });
  const fighting = () => screen === 'arena' && duel?.phase === 'fight';
  const combat = battleHud(root, signal, () => fighting() && !blocked());
  const input = controls(root, signal, () => (screen === 'run' || fighting()) && !blocked(), pause, combat);
  const header = el('div', 'info');
  header.append(course, progress, hearts);
  hearts.setAttribute('role', 'status');
  alert.setAttribute('role', 'status');
  top.append(header, finishBtn, pauseBtn);
  bar.append(fill);
  card.tabIndex = -1;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'true');
  message.setAttribute('role', 'status');
  tip.setAttribute('aria-live', 'polite');
  overlay.append(card);
  root.append(sceneRoot, bar, top, alert, tip, count, overlay, message);
  const live = () => screen === 'arena' || screen === 'run' || screen === 'count' || screen === 'splash';
  function blocked() {
    return (
      !host ||
      !!restoring ||
      pausedHost ||
      document.hidden ||
      bridge.busy() ||
      host.remainingSeconds === 0 ||
      host.encounter.defeatPending
    );
  }
  function play(name) {
    if (!quiet) sound.play(name);
  }
  function go(next) {
    input.reset();
    timings.resetClock();
    loop.stop();
    physics.reset();
    screen = next;
    view.x = p.x;
    view.y = p.y;
    view.s = p.s;
    view.clock = p.clock;
    warning = '';
    render();
    sync();
  }
  function issue(type, answer) {
    if (blocked()) return;
    warning = '';
    bridge.issue(type, answer);
    sync();
  }
  function receive(s, prev) {
    if (closed) return;
    host = s;
    pausedHost = !!s.encounter.paused;
    if (
      s.encounter.defeatPending ||
      s.remainingSeconds === 0 ||
      (s.encounter.limitReached && !s.encounter.eligible && !accepted(s))
    ) {
      go('terminal');
      return;
    }
    const changed = !prev || key(s) !== key(prev);
    if (accepted(s) && (changed || !accepted(prev))) {
      // Restoring an already-scored item must not replay the finishing move.
      if (!changed && duel && resolve(duel, s.feedback)) {
        go('arena');
        if (pausedHost) pause();
      } else go('feedback');
      return;
    }
    if (changed) {
      form = null;
      falls = 0;
      duel = null;
      if (prev) boss = drawBoss();
      round = prev ? round + 1 : s.answeredCount;
      if (prev || round) p = runner(routeFor(round, prev ? p.route : null));
      ready = false;
      go('loading');
      if (scene) prepare();
      return;
    }
    if (pausedHost && live()) pause();
    if (!pausedHost && prev?.encounter.paused && live()) pause();
    sync();
  }
  function pause() {
    if (!live()) return;
    beforeResume = screen;
    go('pause');
  }
  function resume() {
    if (!ready || blocked()) return;
    if (beforeResume === 'arena') {
      go('arena');
      return;
    }
    if (beforeResume === 'splash') {
      go('splash');
      return;
    }
    seconds = 0.85;
    go('count');
  }
  function start(slot) {
    if (!ready || blocked()) return;
    p = runner(p.route, slot);
    seconds = slot || falls ? 0.75 : 1.5;
    lastWind = 0;
    lastTip = '';
    lastProgress = -1;
    go('count');
  }
  function complete() {
    play('clear');
    duel = battle(boss, p.x, center - distance(p));
    go('arena');
  }
  function setHidden(node, value) {
    if (node.hidden !== value) node.hidden = value;
  }
  function setText(node, value) {
    if (node.textContent !== value) node.textContent = value;
  }
  function updateAttackHud() {
    setHidden(hearts, !p.slot);
    if (p.slot && hearts.dataset.value !== String(p.hearts)) {
      hearts.dataset.value = String(p.hearts);
      hearts.textContent = '♥'.repeat(p.hearts) + '♡'.repeat(heartsPerSection - p.hearts);
      hearts.setAttribute('aria-label', p.hearts + ' of ' + heartsPerSection + ' hearts');
    }
    const left = p.strike - p.tick;
    const label =
      screen !== 'run' || !p.slot
        ? ''
        : p.tick - p.lastDamage < 36
          ? 'Hit! One heart lost'
          : left > flightTicks
            ? 'Target locked • Move or jump'
            : left > 0
              ? 'Dodge now!'
              : '';
    if (alert.textContent !== label) alert.textContent = label;
    setHidden(alert, !label);
  }
  function updateProgress() {
    const scale = 'scaleX(' + progressOf(p) + ')';
    if (fill.style.transform !== scale) fill.style.transform = scale;
  }
  function updateHud() {
    updateAttackHud();
    setText(course, p.slot + 1 + ' / ' + p.route.order.length + '   ·   ' + names[p.section - 1]);
    setText(progress, 'Run ' + (round + 1) + '   ·   ' + p.route.speed.toFixed(2) + '×');
    updateProgress();
  }
  function openSettings() {
    back = screen;
    go('settings');
  }
  function action(label, fn, style = '') {
    return button(label, fn, style);
  }
  function showTitle(label) {
    const h = el('h2', '', label);
    card.append(h);
  }
  function render() {
    const active = live(),
      e = host.encounter;
    root.dataset.phase = screen;
    root.classList.toggle('left', left);
    root.classList.toggle('reduced', reduced);
    setHidden(overlay, active);
    setHidden(top, !active);
    setHidden(tip, screen !== 'run');
    const depleted = screen === 'splash' && p.outcome === 'restart';
    setHidden(count, screen !== 'count' && !depleted);
    count.classList.toggle('depleted', depleted);
    if (depleted) count.textContent = 'Out of hearts • Retrying';
    else if (screen === 'count') count.textContent = String(Math.ceil(seconds / 0.75));

    const arena = screen === 'arena';
    setHidden(input.zone, screen !== 'run' && !fighting());
    setHidden(input.jumpButton, arena);
    setHidden(header, arena);
    setHidden(bar, !active || arena);
    setHidden(finishBtn, !e.eligible || arena);
    combat.show(arena ? duel : null);
    const info = 'Item ' + (host.index + 1) + ' / ' + host.total + '   ·   Pass ' + e.pass;
    if (arena) setHidden(alert, true);
    else updateHud();
    if (active) {
      if (screen === 'run') {
        tip.textContent = tips[p.section - 1];
        lastTip = '';
      }
      root.focus({ preventScroll: true });
      return;
    }
    card.replaceChildren();
    card.scrollTop = 0;
    card.className = screen === 'question' ? 'card form' : 'card';
    card.append(el('div', 'tag', screen === 'loading' ? 'Breakwater Gauntlet' : info));
    const actions = el('div', 'actions');
    function add(label, fn, style = '') {
      actions.append(action(label, fn, style));
    }
    function finish() {
      if (e.eligible && (!duel || duel.phase === 'done')) add('Finish & Review', () => issue('finish'), 'finish');
    }
    function recovery() {
      hint('Course unavailable. Check graphics acceleration and the game assets, then try again.');
      add('Reload course', prepare, 'primary');
    }
    function hint(text) {
      card.append(el('p', 'copy', text));
    }
    function next() {
      if (e.eligible) finish();
      else if (e.canAdvance) add('Next round →', () => issue('next'), 'primary');
      else hint('Use Finish & Review in the StudyVerse menu.');
    }
    if (screen === 'loading') {
      if (failed) recovery();
      else {
        showTitle('Preparing course…');
        hint('Clear eight obstacles, face the '+boss.name+' and answer one question to finish the fight.');
      }
    } else if (screen === 'question') {
      card.append(el('div', 'tag badge', boss.name + ' · 1 HP · Finishing strike'));
      if (!form) form = studyForm(host.item, (a) => issue('submit', a));
      card.append(form);
    } else if (screen === 'feedback') {
      const f = host.feedback;
      showTitle(f.isCompletionOnly ? 'Reviewed' : f.isCorrect ? 'Correct' : 'Answer checked');
      if (f.feedback) hint(f.feedback);
      if (f.correctAnswerDisplay && !f.isCompletionOnly) hint('Answer   ' + f.correctAnswerDisplay);
      if (f.explanation) hint(f.explanation);
      next();
    } else if (screen === 'pause') {
      showTitle(duel ? 'Battle paused' : 'Run paused');
      if (duel) hint(boss.name + ' · ' + duel.enemy.hp + ' HP\nWarrior · ' + duel.hero.hp + ' HP');
      else hint(
        'Obstacle ' +
          (p.slot + 1) +
          ' of ' +
          p.route.order.length +
          '   ·   ' +
          names[p.section - 1] +
          '\n' +
          tips[p.section - 1],
      );
      add('Resume', resume, 'primary needs');
      if (!duel) add('Retry checkpoint', () => start(p.slot), 'needs');
      add('Controls', openSettings);
      if (failed) recovery();
      finish();
    } else if (screen === 'settings') {
      showTitle('Controls');
      hint(
        'WASD or arrows to move. Space to jump. P to pause. On touch, move the stick and tap Jump. Jump from the white stripes. Falls return you to the last checkpoint. From obstacle two, move out of the red ring or jump before impact. Three drone hits restart that obstacle.',
      );
      hint('In the arena, hold Attack (J or Space) to move in and chain sword strikes. Dodge (K) in the direction you move. Fireball (F) homes in. Heal (H) restores 30 HP. Step outside red circles and dodge through waves.');
      hint('At 1 HP, answer to finish the boss. Getting knocked out before the question restarts this battle.');
      function toggle(label, state, set) {
        const b = action(
          label,
          () => {
            set(!state());
            b.setAttribute('aria-pressed', String(state()));
            root.classList.toggle('left', left);
            root.classList.toggle('reduced', reduced);
          },
          'setting',
        );
        b.setAttribute('aria-label', label);
        b.setAttribute('aria-pressed', String(state()));
        card.append(b);
      }
      toggle(
        'Left-handed',
        () => left,
        (v) => (left = v),
      );
      toggle(
        'Reduce motion',
        () => reduced,
        (v) => (reduced = v),
      );
      toggle(
        'Sound',
        () => !quiet,
        (v) => (quiet = !(v && sound.enable())),
      );
      hint('Adjust resolution and frame rate in the StudyVerse game menu.');
      const summary = timings.summary();
      if (summary && scene) hint(scene.kind.toUpperCase() + '   ·   ' + summary);
      add('Back', () => go(back), 'primary');
      finish();
    } else {
      showTitle('Session closed');
      hint('Continue in StudyVerse.');
    }
    if (screen === 'feedback') add('Controls', openSettings, 'plain');
    card.append(actions);
    card.setAttribute('aria-label', card.querySelector('h1,h2')?.textContent || 'Study');
    card.focus({ preventScroll: true });
  }
  function sync() {
    if (closed || !host) return;
    const locked = blocked();
    // First launch and resumed loads share the same gate. A late asset
    // callback must never auto-resume a paused run or cover restored feedback.
    if (screen === 'loading' && ready && !locked) {
      start(0);
      return;
    }
    card.inert = !!locked;
    top.inert = !!locked;
    for (const b of card.querySelectorAll('.needs')) b.disabled = !ready;
    message.textContent =
      restoring || warning ||
      (bridge.busy()
        ? 'Waiting for StudyVerse…'
        : !ready && !failed && screen === 'pause'
          ? 'Preparing course…'
          : '');
    setHidden(message, !message.textContent);
    const stopped = locked || !live() || !scene || !ready;
    if (scene && ready) scene.hold(stopped);
    if (stopped) {
      loop.stop();
      timings.resetClock();
      input.reset();
      physics.reset();
    } else loop.start(scene.app);
  }
  function invalidate() {
    if (closed || dirty) return;
    dirty = true;
    queueMicrotask(() => {
      dirty = false;
      if (!closed && scene && ready && !restoring && !live()) {
        try {
          if (duel) scene.drawBattle(duel, 0, reduced);
          else scene.draw(p, 0, -1, reduced);
        } catch {
          unavailable();
        }
      }
    });
  }
  function unavailable() {
    if (closed) return;
    ready = false;
    restoring = '';
    busy = false;
    failed = true;
    sound.dispose();
    sceneLife?.abort();
    scene = null;
    if (live()) pause();
    else if (screen === 'loading' || screen === 'pause') render();
    sync();
  }
  function availability(ok, message) {
    if (closed) return;
    restoring = ok ? '' : message;
    sync();
  }
  async function prepare() {
    if (busy || ready || closed) return;
    busy = true;
    failed = false;
    if (screen === 'loading' || screen === 'pause') render();
    sync();
    if (!scene) {
      sceneLife = new AbortController();
      const canvas = el('canvas');
      sceneRoot.replaceChildren(canvas);
    }
    const token = sceneLife.signal;
    try {
      if (!scene) {
        const created = await createScene(sceneRoot.firstChild, token, availability, invalidate);
        if (token.aborted) return;
        scene = created;
        scene.app.on('postrender', timings.submitted);
        if (!quiet) sound.enable();
      }
      // The host can restore a different question while decoding the route.
      let route;
      do {
        route = p.route;
        await scene.prepare(p, boss);
        if (token.aborted) return;
      } while (route !== p.route);
      ready = true;
      busy = false;
      invalidate();
      sync();
    } catch {
      if (!token.aborted) unavailable();
    }
  }
  function advanceRunner() {
    if (screen === 'arena') {
      const previous = duel.phase;
      stepBattle(duel, input.readX(), input.readF(), input.actions());
      if (duel.cue && previous !== 'question' && previous !== 'done') play(duel.cue);
      return;
    }
    if (p.outcome) return;
    view.x = p.x;
    view.s = p.s;
    view.y = p.y;
    view.clock = p.clock;
    const pressed = input.jump();
    step(p, input.readX(), input.readF(), !!pressed);
    if (p.strike === p.tick + warningTicks) play('warn');
    if (p.lastDamage === p.tick) {
      play('hit');
    }
    if (pressed && p.event === 'jump') timings.jump(pressed);
    if (p.event) {
      play(p.event);
      if (p.event === 'checkpoint') {
        view.s = p.s;
        lastWind = 0;
        updateHud();
      }
    }
  }
  function frame(delta, elapsed, mark) {
    if (closed || blocked() || !live()) return;
    if (!root.isConnected) {
      dispose();
      return;
    }
    try {
      const r = delta;
      if (screen === 'arena') {
        const previous = duel.phase;
        timings.sample(performance.now());
        physics.update(r);
        mark('physics');
        scene.drawBattle(duel, r, reduced);
        mark('animation');
        if (duel.phase === 'question' || duel.phase === 'done') {
          go(duel.phase === 'question' ? 'question' : 'feedback');
        } else if (previous !== duel.phase) {
          input.reset();
          render();
        } else combat.update(duel);
        return;
      }
      if (screen === 'count') {
        seconds -= r;
        const label = String(Math.ceil(seconds / 0.75));
        if (count.textContent !== label) count.textContent = label;
        if (seconds <= 0) {
          go('run');
          return;
        }
      } else if (screen === 'splash') {
        timings.sample(performance.now());
        seconds += r;
        if (seconds >= (p.outcome === 'restart' ? 0.95 : 0.45)) {
          start(p.slot);
          return;
        }
      } else {
        timings.sample(performance.now());
        physics.update(r);
        if (p.outcome === 'clear') {
          scene.draw(p, 0);
          complete();
          return;
        }
        if (p.outcome === 'fall' || p.outcome === 'restart') {
          falls++;
          if (p.outcome === 'fall') play('fall');
          seconds = 0;
          go('splash');
          return;
        }
        if (p.tick !== lastProgress && p.tick % 3 === 0) {
          lastProgress = p.tick;
          updateProgress();
        }
        if (p.section === 4) {
          const state = wind(p.s >= 12 ? 1 : 0, p.clock);
          if (state === 1 && state !== lastWind) play('warn');
          lastWind = state;
        }
        updateAttackHud();
        const label = guidance(p);
        if (lastTip !== label) {
          tip.textContent = label;
          lastTip = label;
        }
      }
      mark('physics');
      // Interpolate between fixed ticks on fast displays. Show jump and impact immediately.
      let framePose = p;
      if (screen === 'run' && p.tick > 0 && !p.event) {
        const alpha = physics.getAlpha();
        Object.assign(pose, p);
        pose.x = view.x + (p.x - view.x) * alpha;
        pose.y = view.y + (p.y - view.y) * alpha;
        pose.s = view.s + (p.s - view.s) * alpha;
        pose.clock = view.clock + (p.clock - view.clock) * alpha;
        framePose = pose;
      }
      scene.draw(
        framePose,
        r,
        screen === 'splash' && p.outcome === 'fall' ? seconds : -1,
        reduced,
        false,
        mark,
      );
    } catch {
      unavailable();
    }
  }
  window.addEventListener('blur', pause, { signal });
  document.addEventListener(
    'visibilitychange',
    () => {
      if (document.hidden) pause();
      sync();
    },
    { signal },
  );
  card.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        if (screen === 'settings') go(back);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = card.querySelectorAll('button:not(:disabled), input, select, summary');
      const first = items[0],
        last = items[items.length - 1];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === card)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    },
    { signal },
  );
  const unsubscribe = ctx.subscribe(bridge.receive);
  if (!host) bridge.receive(ctx.getState());
  prepare();
  function dispose() {
    if (closed) return;
    closed = true;
    unsubscribe?.();
    bridge.dispose();
    life.abort();
    input.reset();
    loop.dispose();
    sound.dispose();
    sceneLife?.abort();
    root.remove();
  }
  return dispose;
}
