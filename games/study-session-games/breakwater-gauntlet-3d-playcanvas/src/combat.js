import { courseSize, span } from './course.js';

export const center = courseSize * span + 15;
export const hpMax = 100;
export const cooldown = { dodge: 60, fire: 180, heal: 1200 };
export const entrance = 108;
export const movieLength = 132;
export const impact = 64;
const idle = {};
const radius = 10.5, meleePeriod = 28, dodgeLength = 21;
const clamp = x => Math.max(0, Math.min(1, x));
const ease = x => x * x * (3 - 2 * x);
const length = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function fighter(z, hp) {
  return { x: 0, z, hp, hurt: 0, moving: false };
}

export function battle(boss, x = 0, z = 18) {
  return {
    boss, phase: 'enter', age: 0, tick: 0, startX: x, startZ: z,
    hero: { ...fighter(z, hpMax), x }, enemy: fighter(-4.5, boss.hp),
    dodge: 0, fire: 0, heal: 0, dashX: 0, dashZ: 0, slow: 0,
    swing: 0, combo: 0, lastSwing: -100, cast: 0, burst: 0,
    orb: { active: false, x: 0, z: 0 },
    pool: { left: 0, x: 0, z: 0, r: 0 },
    wait: 42, sequence: 0, attack: null, cue: '',
  };
}

function phase(b, next) {
  b.age = 0;
  b.phase = next;
}

function move(body, x, z) {
  body.x += x;
  body.z += z;
  const d = Math.hypot(body.x, body.z);
  if (d > radius) {
    body.x *= radius / d;
    body.z *= radius / d;
  }
}

export function dodging(b) {
  return b.dodge > cooldown.dodge - dodgeLength;
}

function hit(b, damage, slow = 0) {
  if (dodging(b) || b.hero.hurt) return;
  b.hero.hp = Math.max(0, b.hero.hp - damage);
  b.hero.hurt = 15;
  b.slow = Math.max(b.slow, slow);
  b.cue = 'hit';
}

function strike(b, damage) {
  b.enemy.hp = Math.max(1, b.enemy.hp - damage);
  b.enemy.hurt = 10;
  b.cue = 'strike';
}

function act(b, x, forward, keys) {
  const { hero: h, enemy: e, orb } = b;
  if (b.dodge) b.dodge--;
  if (b.fire) b.fire--;
  if (b.heal) b.heal--;
  if (b.slow) b.slow--;
  if (b.cast) b.cast--;
  if (b.swing) b.swing--;
  if (b.burst) b.burst--;
  if (keys.heal && !b.heal && h.hp < hpMax) {
    h.hp = Math.min(hpMax, h.hp + hpMax * 0.3);
    b.heal = cooldown.heal;
    b.cue = 'heal';
  }
  const d = length(h, e) || 1, fx = (e.x - h.x) / d, fz = (e.z - h.z) / d;
  const strength = Math.max(1, Math.hypot(x, forward));
  const dx = (forward * fx - x * fz) / strength;
  const dz = (forward * fz + x * fx) / strength;
  if (keys.dodge && !b.dodge) {
    const mag = Math.hypot(dx, dz);
    b.dashX = mag ? dx / mag : -fz;
    b.dashZ = mag ? dz / mag : fx;
    b.dodge = cooldown.dodge;
    b.swing = b.cast = 0;
    b.cue = 'dodge';
  }
  h.moving = false;
  if (dodging(b)) {
    move(h, b.dashX * 0.185, b.dashZ * 0.185);
  } else {
    if (keys.fire && !b.fire) {
      b.fire = cooldown.fire;
      b.cast = 17;
      b.swing = 0;
      orb.active = true;
      orb.x = h.x;
      orb.z = h.z;
      b.cue = 'fire';
    }
    const speed = (b.slow ? 2.9 : 5.8) / 60;
    const follow = keys.sword && !x && !forward && d > 1.9;
    move(h, speed * (follow ? fx : dx), speed * (follow ? fz : dz));
    h.moving = !!(follow || x || forward);
    if (keys.sword && !b.swing && !b.cast && d <= 2.65) {
      b.combo = b.tick - b.lastSwing <= 48 ? (b.combo + 1) % 3 : 0;
      b.lastSwing = b.tick;
      b.swing = meleePeriod;
    }
    if (b.swing === 16 && length(h, e) <= 2.95) strike(b, b.combo === 2 ? 25 : 16);
  }
  if (orb.active) {
    const remaining = length(e, orb);
    if (remaining <= 0.72) {
      orb.active = false;
      b.burst = 13;
      strike(b, 43);
    } else {
      orb.x += 0.39 * (e.x - orb.x) / remaining;
      orb.z += 0.39 * (e.z - orb.z) / remaining;
    }
  }
}

function aim(b, spec) {
  const { hero: h, enemy: e } = b;
  const close = spec.kind === 'slam' || spec.kind === 'combo' || spec.kind === 'wave';
  b.attack = {
    spec, age: 0, fromX: e.x, fromZ: e.z, x: close ? e.x : h.x, z: close ? e.z : h.z,
    wave: 0, spent: false,
  };
  b.sequence++;
  b.cue = 'warn';
}

function opponent(b) {
  const { hero: h, enemy: e, boss, pool } = b;
  e.moving = false;
  if (pool.left) {
    if (pool.left % 36 === 0 && length(h, pool) <= pool.r) hit(b, 6);
    pool.left--;
  }
  if (!b.attack) {
    const spec = boss.moves[b.sequence % boss.moves.length];
    const d = length(h, e);
    const melee = spec.kind === 'slam' || spec.kind === 'combo';
    if (b.wait) b.wait--;
    else if (!melee || d <= spec.radius - 0.3) {
      aim(b, spec);
      return;
    }
    if (d > 1.95) {
      const amount = boss.speed / (60 * d);
      move(e, (h.x - e.x) * amount, (h.z - e.z) * amount);
      e.moving = true;
    }
    return;
  }
  const a = b.attack, spec = a.spec;
  const t = ++a.age - spec.wind;
  if (spec.kind === 'charge' || spec.kind === 'blink') {
    const progress = ease(clamp(1 + t / (spec.kind === 'blink' ? 7 : 16)));
    e.x = a.fromX + (a.x - a.fromX) * progress;
    e.z = a.fromZ + (a.z - a.fromZ) * progress;
    // Stop at contact. Pushing the hero every tick would move a stationary
    // target outside the warning circle before a narrow charge could hit.
    const gap = length(e, h);
    if (spec.kind === 'charge' && t >= -16 && !a.spent && gap <= spec.radius) {
      a.spent = true;
      hit(b, spec.damage);
    }
    if (gap < 1.54) {
      const dx = gap ? e.x-h.x : a.fromX-a.x;
      const dz = gap ? e.z-h.z : a.fromZ-a.z;
      const factor = (1.54-gap)/(Math.hypot(dx, dz) || 1);
      move(e, dx*factor, dz*factor);
    }
  }
  if (t < 0) return;
  const duration = spec.kind === 'wave' ? 88 : 18 * (spec.hits || 1);
  if (spec.kind === 'wave') {
    a.wave = t * 0.26;
    if (!a.spent && Math.abs(length(a, h) - a.wave) <= spec.radius) {
      a.spent = true;
      hit(b, spec.damage);
    }
  } else if (spec.kind !== 'charge' && t < duration && t % 18 === 0) {
    if (spec.kind === 'pool') Object.assign(pool, { x: a.x, z: a.z, left: 239, r: spec.radius });
    if (length(h, a) <= spec.radius) hit(b, spec.damage, spec.slow);
  }
  if (t >= duration) {
    b.attack = null;
    b.wait = spec.rest;
  }
}

function stop(b, next) {
  b.attack = null;
  b.pool.left = b.swing = b.cast = b.dodge = b.burst = b.slow = 0;
  b.orb.active = b.hero.moving = b.enemy.moving = false;
  phase(b, next);
}

// A rejected submission leaves the frozen encounter untouched. Only host
// feedback may release the 1 HP gate, and only once for this round.
export function resolve(b, feedback) {
  if (b.phase !== 'question' || !feedback) return false;
  const victory = feedback.isCompletionOnly || feedback.isCorrect;
  const attacker = victory ? b.hero : b.enemy;
  b.startX = attacker.x;
  b.startZ = attacker.z;
  phase(b, victory ? 'finish' : 'counter');
  return true;
}

export function stepBattle(b, x = 0, forward = 0, keys = idle) {
  if (b.phase === 'question' || b.phase === 'done') return;
  b.age++;
  b.tick++;
  b.cue = '';
  const { hero: h, enemy: e } = b;
  if (h.hurt) h.hurt--;
  if (e.hurt) e.hurt--;
  if (b.phase === 'enter') {
    const q = Math.min(1, b.age / 86);
    h.x = b.startX * (1 - q);
    h.z = b.startZ + (7 - b.startZ) * q;
    h.moving = q < 1;
    if (b.age >= entrance) phase(b, 'fight');
    return;
  }
  if (b.phase === 'fallen') {
    if (b.age >= 93) {
      Object.assign(b, battle(b.boss, 0, 7));
      phase(b, 'fight');
    }
    return;
  }
  if (b.phase === 'weak') {
    if (b.age >= 52) phase(b, 'question');
    return;
  }
  if (b.phase === 'finish' || b.phase === 'counter') {
    const attacker = b.phase === 'finish' ? h : e;
    const target = attacker === h ? e : h;
    const d = Math.hypot(target.x - b.startX, target.z - b.startZ);
    const q = ease(clamp((b.age - 12) / 40)) * Math.max(0, 1 - 1.65 / (d || 1));
    attacker.x = b.startX + (target.x - b.startX) * q;
    attacker.z = b.startZ + (target.z - b.startZ) * q;
    if (b.age === impact) {
      target.hp = 0;
      target.hurt = 12;
      b.cue = attacker === h ? 'clear' : 'hit';
    }
    if (b.age >= movieLength) phase(b, 'done');
    return;
  }
  act(b, x, forward, keys);
  if (e.hp === 1) {
    stop(b, 'weak');
    b.cue = 'clear';
    return;
  }
  opponent(b);
  if (!h.hp) {
    stop(b, 'fallen');
    return;
  }
  // Maintain a clear camera axis even when a dash ends at the target.
  const d = length(h, e);
  if (d < 1.54) {
    const nx = d ? (h.x - e.x) / d : 0, nz = d ? (h.z - e.z) / d : 1;
    move(h, nx * (1.54 - d), nz * (1.54 - d));
    if (length(h, e) < 1.5) move(e, -nx * (1.54 - length(h, e)), -nz * (1.54 - length(h, e)));
  }
}
