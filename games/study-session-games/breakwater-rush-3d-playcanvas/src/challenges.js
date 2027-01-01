import { geometry } from './catalog.js';

// All times are on the shared hazard clock. The renderer and collision
// detection sample these same paths, including on checkpoint retries.
const tau = Math.PI * 2;
export function swing(i, t) {
  return 0.88 * Math.sin((tau * t) / 4 + i * Math.PI);
}
export function barrel(i, t) {
  return geometry.barrels[i] + 0.55 * Math.sin((tau * t) / 2.6 + i * Math.PI);
}
export function gate(i, t) {
  return 1.55 * (1 - Math.cos((tau * t) / 4 + i * Math.PI));
}
export function raft(i, t) {
  return geometry.rafts[i] + 0.68 * Math.sin((tau * t) / 4.2 + (i * Math.PI) / 2);
}
export function bridgeX(s) {
  const knots = geometry.bends;
  for (let i = 1; i < knots.length; i++) {
    const a = knots[i - 1],
      b = knots[i];
    if (s <= b[0]) return a[1] + ((b[1] - a[1]) * Math.max(0, s - a[0])) / (b[0] - a[0]);
  }
  return knots[knots.length - 1][1];
}

// Return a safe point on the approach for an impact, or zero for clear.
// The widest single-tick motion is well below the padded collision widths.
export function impact(p) {
  if (p.stun || p.y < 0) return 0;
  for (let i = 0; i < 2; i++) {
    const s = geometry.arches[i];
    if (p.section === 6) {
      if (Math.abs(p.s - s) > 1.1) continue;
      const angle = swing(i, p.clock);
      const dx = p.x - geometry.cable * Math.sin(angle);
      const cy = geometry.pivot - geometry.cable * Math.cos(angle);
      const dy = Math.max(0, p.y + 0.24 - cy, cy - p.y - 1.54);
      if (dx * dx + dy * dy + (p.s - s) ** 2 < (geometry.buoy + 0.24) ** 2) return s - 2.8;
    } else if (p.section === 7) {
      const r = geometry.radius,
        ds = p.s - barrel(i, p.clock);
      if (ds * ds + Math.max(0, p.y + 0.23 - r) ** 2 < (r + 0.23) ** 2) return geometry.barrels[i] - 3.3;
    } else if (p.section === 8 && Math.abs(p.s - s) < 0.4 && p.y + 1.75 > gate(i, p.clock)) {
      return s - 2.2;
    }
  }
  return 0;
}
