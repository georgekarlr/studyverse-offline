import { geometry } from './catalog.js';

// Attack windows use fixed simulation ticks. Higher hazard speeds never
// shorten the warning, and pausing the session freezes the entire volley.
export const heartsPerSection = 3;
export const warningTicks = 78;
export const flightTicks = 30;
export function resetAttack(p) {
  p.hearts = heartsPerSection;
  p.nextAim = p.tick + 18;
  p.strike = -1;
  p.lastDamage = -100;
  p.targetX = p.targetS = 0;
  p.flank = p.slot % 2 ? -1 : 1;
}
export function attackStep(p) {
  if (!p.slot) return;
  if (p.strike < 0) {
    if (p.tick < p.nextAim || p.stun || p.s >= 19) return;
    // Predict once. A locked marker never tracks a subsequent dodge.
    p.targetX = Math.max(-2.8, Math.min(2.8, p.x + p.vx * 0.27));
    p.targetS = Math.max(0.5, Math.min(20.8, p.s + (p.v * warningTicks) / 60));
    p.strike = p.tick + warningTicks;
    return;
  }
  if (p.tick < p.strike) return;
  p.strike = -1;
  p.nextAim = p.tick + 50;
  p.flank *= -1;
  if (p.y < 0 || p.y > 0.48 || (p.x - p.targetX) ** 2 + (p.s - p.targetS) ** 2 > geometry.blastRadius ** 2)
    return;
  p.lastDamage = p.tick;
  p.hearts--;
  if (p.hearts === 0) p.outcome = 'restart';
}

// All four meshes are prebuilt once and reused on every active section.
export function drawAttack(h, p, base, warm, reduced) {
  const active = warm || (p.slot > 0 && !p.outcome);
  const remaining = p.strike - p.tick;
  const aimed = warm || (active && remaining > 0);
  h.Drone.enabled = h.Wingman.enabled = active;
  h.Target.enabled = h.Fuse.enabled = aimed;
  h.Foam.enabled = warm || (aimed && remaining <= flightTicks);
  if (!active) return;
  const x = 4 * p.flank,
    s = Math.min(21, p.s + 5.5);
  const y = 2.55 + (reduced ? 0 : 0.09 * Math.sin(p.clock * 3));
  // Two drones alternate shots. The active one dips toward its target.
  const dip = aimed && !reduced ? 0.28 : 0;
  h.Drone.setLocalPosition(-4, y + (p.flank > 0 ? dip : 0), -base - s);
  h.Wingman.setLocalPosition(4, y + (p.flank < 0 ? dip : 0), -base - s);
  h.Drone.setLocalEulerAngles(0, 36, 0);
  h.Wingman.setLocalEulerAngles(0, -36, 0);
  if (!aimed) return;
  h.Target.setLocalPosition(p.targetX, 0.082, -base - p.targetS);
  h.Fuse.setLocalPosition(p.targetX, 0.098, -base - p.targetS);
  const radius = Math.max(0.12, remaining / warningTicks);
  h.Fuse.setLocalScale(radius, 1, radius);
  if (h.Foam.enabled) {
    const q = warm ? 0.6 : 1 - remaining / flightTicks;
    h.Foam.setLocalPosition(
      x + (p.targetX - x) * q,
      (y - 0.52) * (1 - q) + 0.22 * q + 2.8 * q * (1 - q),
      -base - s - (p.targetS - s) * q,
    );
  }
}
