import { gate, swing, raft } from './challenges.js';
import { geometry } from './catalog.js';
import { tips, wind } from './simulation.js';
export function guidance(p) {
  let label = tips[p.section - 1];
  if (p.section === 4) {
    const state = wind(p.s >= 12 ? 1 : 0, p.clock);

    label =
      state === 0
        ? 'Calm • Cross now'
        : state === 1
          ? 'Wind rising • Wait'
          : p.s >= 12
            ? 'Wind ←   Steer right'
            : 'Wind →   Steer left';
  }
  if (p.section === 3)
    label =
      Math.cos((2 * Math.PI * (p.clock - 0.95)) / 4.8) > 0
        ? 'First ferry →   Jump at the white stripe'
        : 'First ferry ←   Jump at the white stripe';
  if (p.section === 3 && p.s > 10)
    label =
      Math.cos((2 * Math.PI * (2.8 - p.clock)) / 4.8) > 0
        ? 'Second ferry ←   Ride to the stripe'
        : 'Second ferry →   Ride to the stripe';
  if (p.section === 6 || p.section === 8) {
    const i = p.s < geometry.arches[0] + 1 ? 0 : 1;
    if (p.s > geometry.arches[1] + 1) label = 'Run to the dock';
    else if (p.section === 6)
      label =
        Math.abs(swing(i, p.clock)) < 0.34 ? 'Buoy crossing • Wait for the swing' : 'Pass on the clear side';
    else {
      const height = gate(i, p.clock);
      label =
        height < 1.8
          ? 'Wait for the gate to lift'
          : gate(i, p.clock + 0.02) < height
            ? 'Gate lowering'
            : 'Gate open • Run through';
    }
  }
  if (p.section === 9)
    label = p.s < 7.6 ? 'Follow the bend →' : p.s < 15.6 ? '← Follow the bend' : 'Return to the center';
  if (p.section === 10 && p.deck >= 3) {
    const i = p.deck - 3;
    label =
      raft(i, p.clock + 0.02) > raft(i, p.clock)
        ? 'Moving forward • Jump at the stripe'
        : 'Moving back • Watch the gap';
  }
  if (p.section === 13)
    label =
      p.s < 8.6 ? 'Take the right opening →' : p.s < 16.6 ? '← Take the left opening' : 'Run to the dock';
  if (p.section === 18 && p.deck >= 3) label = 'Keep moving • Deck sinking!';
  if (p.stun) label = 'Recover your footing';
  return label;
}
