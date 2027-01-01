import { assets } from './catalog.js';
// Every slot shares a dry dock at either end. Keep the runner in local
// coordinates for collision and project to world space only for drawing.
export const span = 24;
export const courseSize = 8;
export const obstacleIds = Object.values(assets)
  .map((asset) => asset.section)
  .filter((id) => id > 0);
export function routeFor(round, previous = null, random = Math.random) {
  const pool = obstacleIds.slice(),
    order = [];
  // Draw without replacement. Keep the previous opener out of the first draw.
  if (previous) pool.splice(pool.indexOf(previous.order[0]), 1);
  for (let slot = 0; slot < courseSize; slot++) {
    order.push(pool.splice(Math.floor(random() * pool.length), 1)[0]);
    if (previous && !slot) pool.push(previous.order[0]);
  }
  // Even a different permutation of the same lineup needs a fresh obstacle.
  if (previous && order.every((id) => previous.order.includes(id))) {
    order[courseSize - 1] = pool[Math.floor(random() * pool.length)];
  }
  return { order, speed: 1.25 + (round % 5) * 0.05, phase: (round * 0.73) % 4.8 };
}
export function distance(p) {
  return p.slot * span + p.s;
}
export function progressOf(p) {
  return Math.max(0, Math.min(1, (distance(p) - 2) / ((p.route.order.length - 1) * span + 19)));
}
