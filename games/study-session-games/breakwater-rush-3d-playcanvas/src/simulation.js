import { resetAttack, attackStep } from './attack.js';
import {
  newNames,
  newTips,
  resetTiles,
  extraSupport,
  rotateFoot,
  startTile,
  belt,
  extraImpact,
} from './expansion.js';
import { span } from './course.js';
import { raft, bridgeX, impact } from './challenges.js';
import { geometry, steps } from './catalog.js';
export const names = [
  'Lantern Steps',
  'Signal Boom',
  'Crosscurrent',
  'Wind Locks',
  'Beacon Leap',
  'Bell Swing',
  'Barrel Run',
  'Floodgates',
  'Switchback',
  'Surge Rafts',
  ...newNames,
];
export const tips = [
  'Run and jump from each white stripe.',
  'Vault the striped boom as it approaches.',
  'Ride the ferries. Jump from their white stripes.',
  'Wait for calm air or steer into the wind.',
  'Run across the mint spring. Jump the sliding hurdle.',
  'Run past each buoy as it swings away.',
  'Jump both rolling drums from the white stripes.',
  'Run under each gate as it rises.',
  'Follow the white arrows around both bends.',
  'Ride the rafts forward. Jump from each white stripe.',
  ...newTips,
];
export const dt = 1 / 60;
export function runner(route, slot = 0) {
  const section = route.order[slot];
  const p = {
    route,
    slot,
    section,
    x: 0,
    s: 2,
    y: 0,
    vx: 0,
    v: 0,
    vy: 0,
    clock: route.phase,
    tick: 0,
    deck: 1,
    coyote: 6,
    buffer: 0,
    arrival: 0,
    hit: 0,
    stun: 0,
    recoil: 0,
    kx: 0,
    ks: 0,
    boost: false,
    launched: false,
    land: 0,
    outcome: '',
    event: '',
    waveHit: -1,
  };
  resetAttack(p);
  resetTiles(p);
  return p;
}
export function hurdle(t) {
  return 17.2 + 0.5 * Math.sin(t * Math.PI);
}
export function ferry(i, t) {
  return 1.8 * Math.sin((2 * Math.PI * (i ? 2.8 - t : t - 0.95)) / 4.8);
}
export function angle(t) {
  return Math.PI - (2 * Math.PI * t) / 4.8;
}
export function wind(i, t) {
  const phase = (t + 1.8 * i) % 3.6;
  return phase < 1.8 ? 0 : phase < 2.4 ? 1 : 2;
}
// The two shoes span about 36 cm. Test the footprint against the closest
// point of each top face, so diagonal corners don't get extra reach.
const footRadius = 0.18;
// Keep exact edge contacts stable as fractional ferry motion accumulates.
const footRadiusSquared = footRadius * footRadius + 1e-10;
function planted(x, s, halfWidth, start, end) {
  const dx = Math.max(0, Math.abs(x) - halfWidth);
  const ds = Math.max(0, start - s, s - end);
  return dx * dx + ds * ds <= footRadiusSquared;
}
export function support(n, x, s, t, p = null) {
  if (planted(x, s, 3, 0, 4)) return 1;
  if (planted(x, s, 3, 20, span)) return 2;
  if (n > 10) return extraSupport(n, x, s, footRadius, planted, p);
  if (n === 1) {
    for (let i = 0; i < steps.length; i++) {
      const a = steps[i];
      if (planted(x - a[0], s, 2.2, a[1], a[2])) return 3 + i;
    }
  } else if (n === 2) return planted(x, s, 2.2, 4, 20) ? 3 : 0;
  else if (n === 3) {
    for (let i = 0; i < 2; i++) {
      const start = 6 + i * 7;
      if (
        s >= start - footRadius &&
        s <= start + 5 + footRadius &&
        planted(x - ferry(i, t), s, 1.6, start, start + 5)
      )
        return 3 + i;
    }
  } else if (n === 4) return planted(x, s, 1.8, 4, 20) ? 3 : 0;
  else if (n === 5) {
    if (planted(x, s, 2.2, 4, 8.4)) return 3;
    if (planted(x, s, 2.5, 12.4, 20)) return 4;
  } else if (n === 6 || n === 8) return planted(x, s, 2.3, 4, 20) ? 3 : 0;
  else if (n === 7) return planted(x, s, 2.2, 4, 20) ? 3 : 0;
  else if (n === 9) return planted(x - bridgeX(s), s, geometry.bridgeWidth / 2, 4, 20) ? 3 : 0;
  else if (n === 10) {
    for (let i = 0; i < 2; i++) {
      if (planted(x, s - raft(i, t), 2, -2.5, 2.5)) return 3 + i;
    }
  }
  return 0;
}
function deckShift(n, deck, from, to) {
  if (deck < 3) return 0;
  const path = n === 3 ? ferry : n === 10 ? raft : null;
  return path ? path(deck - 3, to) - path(deck - 3, from) : 0;
}
function resolveDeck(p, x, s, y, t) {
  if (p.y > 1e-8 || p.vy > 0) return 0;
  // The exit continues into the next start dock across the checkpoint seam.
  const n = p.section,
    endS = Math.min(p.s, span);
  if (y > 0 && p.y <= 0) {
    // Sample both runner and deck at the same point in the descent.
    const f = y / (y - p.y),
      contactX = x + (p.x - x) * f,
      contactS = s + (p.s - s) * f,
      contactTime = t + (p.clock - t) * f,
      deck = support(n, contactX, Math.min(contactS, span), contactTime, p);
    if (deck) {
      // Only apply the moving deck’s travel after contact.
      // Preserve forward movement unless it would lose the landing immediately.
      const shift = deckShift(n, deck, contactTime, p.clock);
      const dx = n === 3 ? shift : 0,
        ds = n === 10 ? shift : 0;
      p.x += dx;
      p.s += ds;
      if (!support(n, p.x, Math.min(p.s, span), p.clock, p)) {
        p.x = contactX + dx;
        p.s = contactS + ds;
      }
      if (n === 17) rotateFoot(p, deck, p.clock - contactTime);
      return deck;
    }
  }
  // Also catch a toe arriving at the edge during this landing tick.
  const surface = support(n, p.x, endS, p.clock, p);
  if (y >= 0 || !surface) return surface;
  // Already below the deck. Stay outside its side in deck-local coordinates
  // even if the ferry itself moved into the runner. Gravity keeps acting.
  const shift = deckShift(n, surface, t, p.clock);
  p.x = x + (n === 3 ? shift : 0);
  p.s = s + (n === 10 ? shift : 0);
  p.vx = p.v = 0;
  return 0;
}
export function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}
function spar(p, oldX, oldS, oldY, oldTime) {
  // Swept capsule against a moving line segment. Four substeps cover the fastest tip.
  for (let i = 1; i <= 4; i++) {
    const f = i * 0.25,
      theta = angle(oldTime + (p.clock - oldTime) * f),
      cx = Math.cos(theta),
      cs = Math.sin(theta);
    const x = oldX + (p.x - oldX) * f + 3.4,
      s = oldS + (p.s - oldS) * f - 12,
      y = Math.max(0, oldY + (p.y - oldY) * f + 0.32 - 0.48);
    const r = clamp(x * cx + s * cs, 0, 6.4);
    if ((x - r * cx) ** 2 + (s - r * cs) ** 2 + y * y < 0.46 ** 2) {
      if (p.hit <= 0) {
        p.event = 'hit';
        p.stun = 12;
        p.kx = 3 * cs;
        p.ks = -8 * cx;
        p.v = 0;
      }
      p.hit = 24;
      return;
    }
  }
  if (p.hit > 0) p.hit--;
}
export function step(p, ax, forward, jump) {
  if (p.outcome) return;
  const n = p.section,
    x = p.x,
    s = p.s,
    y = p.y,
    t = p.clock,
    rate = p.route.speed;
  p.event = '';
  p.clock = p.route.phase + ++p.tick * dt * rate;
  if (p.land > 0) p.land--;
  const scale = 5.4 / Math.max(1, Math.hypot(ax, forward));
  if (jump) p.buffer = 7;
  if (p.stun > 0) {
    // Ease back to the runway during recovery. Consume a decreasing share of
    // the remaining distance, ending exactly on the retry line.
    if (p.recoil) p.s += ((p.recoil - p.s) * 2) / (p.stun + 1);
    if (!--p.stun) p.recoil = 0;
    p.buffer = 0;
  } else if (p.deck && p.land && !ax && !forward) {
    // Plant the feet on release during landing. Holding forward still runs
    // straight through, and a buffered jump keeps its takeoff momentum.
    if (!p.buffer) p.v = p.vx = 0;
  } else if (!p.boost) {
    const a = (p.deck ? (ax || forward ? 36 : 45) : 12) * dt;
    if (p.deck || ax || forward) {
      p.vx += clamp(ax * scale - p.vx, -a, a);
      p.v += clamp(forward * scale - p.v, -a, a);
      const speed = Math.hypot(p.vx, p.v);
      if (speed > 5.4) {
        p.vx *= 5.4 / speed;
        p.v *= 5.4 / speed;
      }
    }
  } else p.vx += clamp(2 * ax - p.vx, -0.12, 0.12);
  if (p.buffer > 0 && p.coyote > 0 && !p.stun) {
    p.vy = 7.4;
    p.coyote = 0;
    p.buffer = 0;
    p.deck = 0;
    p.event = 'jump';
  }
  if (p.buffer > 0) p.buffer--;
  if (n === 17) rotateFoot(p, p.deck, p.clock - t);
  if (n === 15) belt(p, p.clock - t);
  const carry = deckShift(n, p.deck, t, p.clock);
  p.x += (n === 3 ? carry : 0) + (p.vx + (p.stun ? p.kx : 0)) * dt;
  p.s = clamp(
    p.s + (n === 10 ? carry : 0) + (p.v + (p.stun ? p.ks : 0)) * dt,
    p.slot ? 0 : 0.4,
    p.slot + 1 < p.route.order.length ? span + 0.2 : span - 0.4,
  );
  if (n === 4) {
    const i = p.s >= 12 ? 1 : 0;
    if (Math.abs(p.s - 8 - 6 * i) <= 1 && wind(i, p.clock) === 2) p.x += (i ? -1 : 1) * 5.2 * dt * rate;
  }
  const spring =
    n === 5 && p.deck === 3 && !p.launched
      ? 7.5
      : n === 20 && (p.deck === 3 || p.deck === 4)
        ? geometry.pads[p.deck - 3]
        : 0;
  if (spring && s < spring && p.s >= spring && Math.abs(p.x) <= (n === 5 ? 2.2 : 2.1) + footRadius) {
    p.v = 5.4;
    p.vx = 0;
    p.vy = 10;
    p.boost = true;
    p.launched = true;
    p.deck = 0;
    p.coyote = 0;
    p.event = 'launch';
  }
  p.y += p.vy * dt - 10 * dt * dt;
  p.vy -= 20 * dt;
  const surface = resolveDeck(p, x, s, y, t);
  if (surface) {
    if (!p.deck) {
      p.land = 9;
      p.event = 'land';
    }
    p.y = 0;
    p.vy = 0;
    p.deck = surface;
    if (n === 18) startTile(p);
    p.coyote = 6;
    p.boost = false;
  } else {
    if (p.deck) p.coyote = 6;
    else if (p.coyote > 0) p.coyote--;
    p.deck = 0;
    // Leave a ledge without immediately sinking during jump grace.
    if (p.coyote && y === 0) {
      p.y = 0;
      p.vy = 0;
    }
  }
  if (n === 2) spar(p, x, s, y, t);
  if (
    n === 5 &&
    !p.stun &&
    s < hurdle(t) - 0.445 &&
    p.s >= hurdle(p.clock) - 0.445 &&
    p.y < 0.55 &&
    p.y >= 0 &&
    Math.abs(p.x) <= 2.5 + footRadius
  ) {
    p.y = 0;
    p.v = p.vx = p.vy = p.kx = p.ks = p.buffer = 0;
    p.stun = 18;
    p.recoil = 15;
    p.deck = 4;
    p.event = 'hit';
  }
  if ((n >= 6 && n <= 8) || n > 10) {
    const retry = n > 10 ? extraImpact(p) : impact(p);
    if (retry) {
      if (n === 14) p.waveHit = Math.floor(p.clock / 4.6);
      p.recoil = retry;
      p.stun = 18;
      p.v = p.vx = p.kx = p.ks = p.buffer = 0;
      p.vy = Math.min(0, p.vy);
      p.event = 'hit';
    }
  }
  if (p.y <= -1.6) {
    p.outcome = 'fall';
    return;
  }
  attackStep(p);
  if (p.outcome) return;
  // No scene switch or controller reset at a checkpoint. The join is
  // eight metres of uninterrupted dock, including the next start platform.
  if (p.slot + 1 < p.route.order.length) {
    if (p.s >= span) {
      p.s -= span;
      p.section = p.route.order[++p.slot];
      resetAttack(p);
      resetTiles(p);
      p.waveHit = -1;
      p.launched = false;
      p.hit = 0;
      if (p.deck) p.deck = 1;
      p.event = 'checkpoint';
    }
    return;
  }
  p.arrival = p.deck === 2 && p.s >= 20.6 ? p.arrival + 1 : 0;
  if (p.arrival >= 6) {
    p.s = Math.max(21, p.s);
    p.outcome = 'clear';
  }
}
