import { geometry } from './catalog.js';
const g = geometry;

export const newNames = [
  'Punch Pier',
  'Buoy Hop',
  'Slalom Dock',
  'Whitecap',
  'Belt Wharf',
  'Piston Pier',
  'Turntables',
  'Drop Deck',
  'Sliding Doors',
  'Spring Chain',
];
export const newTips = [
  'Pass the punching pads when they pull back.',
  'Jump from each stripe onto the next round float.',
  'Take the right opening, then the left.',
  'Jump over the approaching wave.',
  'Steer against the arrows or jump across the belts.',
  'Wait for the pistons to sink or jump at the stripes.',
  'Run toward each stripe and correct for the spin.',
  'Keep running. The boards sink under you.',
  'Follow the moving openings through both walls.',
  'Run over both mint pads for two automatic launches.',
];

const cycle = (i, t) => Math.cos((Math.PI * t) / 2 + i * Math.PI);
export const punch = (i, t) => 0.85 + 1.66 * cycle(i, t);
export const piston = (i, t) => Math.max(0, 1.6 * cycle(i, t));
export const door = (i, t) => 1.18 * Math.sin((Math.PI * t) / 2 + i * Math.PI);
export const wave = (t) => 21 - (t % 4.6) * 5;
export const spin = (i, t) => (i ? -0.56 : 0.56) * t;
const tileLength = 16 / 3;
export function resetTiles(p) {
  p.drop0 = p.drop1 = p.drop2 = -1;
}
function tileAge(p, i) {
  const tick = i === 0 ? p.drop0 : i === 1 ? p.drop1 : p.drop2;
  return tick < 0 ? 0 : (p.tick - tick) / 60;
}
export function tileGone(p, deck) {
  return p && deck >= 3 && tileAge(p, deck - 3) >= g.dropTime;
}
export function startTile(p) {
  if (p.deck === 3 && p.drop0 < 0) p.drop0 = p.tick;
  if (p.deck === 4 && p.drop1 < 0) p.drop1 = p.tick;
  if (p.deck === 5 && p.drop2 < 0) p.drop2 = p.tick;
}

export function extraSupport(n, x, s, foot, planted, p) {
  if (n === 12 || n === 17) {
    const centers = n === 12 ? g.hops : g.wheels;
    const radius = (n === 12 ? g.hopRadius : g.wheelRadius) + foot;
    for (let i = 0; i < centers.length; i++)
      if (x * x + (s - centers[i]) ** 2 <= radius * radius + 1e-9) return i + 3;
    return 0;
  }
  if (n === 18) {
    if (!planted(x, s, 2.25, 4, 20)) return 0;
    const deck = 3 + Math.max(0, Math.min(2, Math.floor((s - 4) / tileLength)));
    return tileGone(p, deck) ? 0 : deck;
  }
  if (n === 20) {
    for (let i = 0; i < 2; i++) if (planted(x, s, 2.1, g.pads[i] - 2.8, g.pads[i] + 0.8)) return 3 + i;
    return planted(x, s, 2.1, 16.4, 20) ? 5 : 0;
  }
  return planted(x, s, 2.3, 4, 20) ? 3 : 0;
}

// Rotate the contact point, not the player's velocity or camera.
export function rotateFoot(p, deck, elapsed) {
  if (deck < 3) return;
  const i = deck - 3,
    a = spin(i, elapsed),
    x = p.x,
    s = p.s - g.wheels[i];
  p.x = x * Math.cos(a) - s * Math.sin(a);
  p.s = g.wheels[i] + x * Math.sin(a) + s * Math.cos(a);
}
export function belt(p, elapsed) {
  if (!p.deck) return;
  for (let i = 0; i < 2; i++)
    if (Math.abs(p.s - g.posts[i]) < g.beltDepth / 2) p.x += (i ? -1 : 1) * 3.05 * elapsed;
}
export function extraImpact(p) {
  if (p.stun || p.y < 0) return 0;
  const n = p.section,
    t = p.clock;
  if (n === 14) {
    if (p.waveHit === Math.floor(t / 4.6)) return 0;
    const front = wave(t);
    return front >= 4 && front <= 20 && Math.abs(p.s - front) < 0.49 && p.y < 0.73
      ? Math.max(2, p.s - 1.5)
      : 0;
  }
  for (let i = 0; i < 2; i++) {
    const s = g.posts[i],
      side = i ? 1 : -1;
    if (Math.abs(p.s - s) > 0.89) continue;
    if (n === 11 && side * p.x > punch(i, t) - 0.21) return s - 2.5;
    if (n === 13 && Math.abs(p.s - s) < 0.44 && side * p.x > -0.51) return s - 2.2;
    if (n === 16 && Math.abs(p.s - s) < 0.51 && piston(i, t) > p.y + 0.08) return s - 2.9;
    if (n === 19 && Math.abs(p.s - s) < 0.44 && Math.abs(p.x - door(i, t)) > g.portal / 2 - 0.19)
      return s - 2.2;
  }
  return 0;
}

export function animateExtra(nodes, id, t, s, p, current, contacts) {
  if (id === 14) {
    const y = wave(t);
    nodes.Breaker.enabled = y >= 4 && y <= 20;
    nodes.Breaker.setLocalPosition(0, 0, -y);
    return;
  }
  for (let i = 0; i < 2; i++) {
    const side = i ? 1 : -1,
      z = -g.posts[i];
    if (id === 11) (i ? nodes.Punch1 : nodes.Punch0).setLocalPosition(side * punch(i, t), 0, z);
    if (id === 13 || id === 19) {
      const part = i ? nodes.Door1 : nodes.Door0;
      part.enabled = s < g.posts[i] + 0.55;
      part.setLocalPosition(id === 19 ? door(i, t) : 0, 0, z);
    }
    if (id === 15)
      (i ? nodes.Belt1 : nodes.Belt0).setLocalPosition(-side * (((t * 3.05) % 0.79) - 0.395), 0, z);
    if (id === 16) (i ? nodes.Piston1 : nodes.Piston0).setLocalPosition(0, piston(i, t), z);
    if (id === 17) {
      const wheel = i ? nodes.Wheel1 : nodes.Wheel0;
      wheel.setLocalPosition(0, 0, -g.wheels[i]);
      wheel.setLocalEulerAngles(0, (spin(i, t) * 180) / Math.PI, 0);
    }
  }
  if (id === 12)
    for (let i = 0; i < 3; i++)
      (i === 0 ? nodes.Float0 : i === 1 ? nodes.Float1 : nodes.Float2).setLocalPosition(0, 0, -g.hops[i]);
  if (id === 18)
    for (let i = 0; i < 3; i++) {
      const tile = i === 0 ? nodes.Tile0 : i === 1 ? nodes.Tile1 : nodes.Tile2;
      const shade = i === 0 ? nodes.ShadowTile0 : i === 1 ? nodes.ShadowTile1 : nodes.ShadowTile2;
      const age = current ? tileAge(p, i) : s > 20 ? 3 : 0;
      const z = -4 - tileLength * (i + 0.5);
      tile.setLocalPosition(0, -Math.min(2.6, Math.max(0, age - g.dropTime) * 7), z);
      shade.enabled = contacts && age < g.dropTime;
      shade.setLocalPosition(0, 0, z);
    }
}
