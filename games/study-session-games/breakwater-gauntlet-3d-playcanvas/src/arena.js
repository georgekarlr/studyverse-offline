import { Color } from 'playcanvas';
import { registerGameplayMotion } from 'studyverse/sdk';
import { bosses } from './bosses.js';
import { center, dodging, impact } from './combat.js';

const deg = 180 / Math.PI;
const clamp = x => Math.max(0, Math.min(1, x));
const combo = ['Slash', 'Return', 'Cleave'];
const blink = new Float32Array([3, 0.36, 0.22]);

function paint(node, hex) {
  const c = new Color().fromString(hex).linear();
  node.render.meshInstances[0].setParameter('material_emissive', new Float32Array([c.r, c.g, c.b]));
}

function place(node, x, y, z, w, h = w, d = w, yaw = 0) {
  node.render.meshInstances[0].visible = true;
  node.setLocalPosition(x, y, z);
  node.setLocalScale(w, h, d);
  node.setLocalEulerAngles(0, yaw, 0);
}

function fighter(actor, body, yaw, height, shadow, scale, contacts) {
  actor.root.setPosition(body.x, height + 0.035, body.z - center);
  actor.root.setEulerAngles(0, yaw, 0);
  const mesh = actor.mesh;
  if (body.hurt > 4) mesh.setParameter('material_diffuse', blink);
  else if (actor.flashing) mesh.deleteParameter('material_diffuse');
  actor.flashing = body.hurt > 4;
  shadow.enabled = contacts;
  if (contacts) {
    shadow.setPosition(body.x, .052, body.z - center);
    shadow.setLocalScale(scale, 1, scale);
  }
}

function heroClip(b) {
  if (!b.hero.hp) return 'Defeat';
  if (b.phase === 'finish' && b.age > 86) return 'Triumph';
  if (b.phase === 'finish' && b.age > 29) return 'Final';
  if (b.phase === 'finish' && b.age > 12) return 'Run';
  if (dodging(b)) return 'Evade';
  if (b.cast) return 'Cast';
  if (b.swing) return combo[b.combo];
  if (b.hero.hurt) return 'Recoil';
  return b.hero.moving ? 'Run' : 'Guard';
}

function enemyClip(b) {
  if (!b.enemy.hp) return 'Defeat';
  if (b.phase === 'counter') return b.age > 86 ? 'Triumph' : b.age > 29 ? 'Final' : 'Pursue';
  if (b.phase === 'fallen') return 'Triumph';
  if (b.enemy.hp === 1) return 'Weak';
  if (b.attack) {
    const t = b.attack.age - b.attack.spec.wind;
    if (t < -6) return 'Wind';
    if (t < 18 * (b.attack.spec.hits || 1)) return 'Strike';
  }
  if (b.enemy.hurt) return 'Recoil';
  return b.enemy.moving ? 'Pursue' : 'Guard';
}

// The camera and both actors share the same world coordinates as the course.
// Each effect is a reusable instance of a mesh in the prewarmed ring.
export function createArena(camera, sun, harbor, ring, actor, pose) {
  const n = ring.nodes;
  ring.root.setPosition(0, 0, -center);
  const shadow = harbor.Shadow.clone();
  ring.root.addChild(shadow);
  function copy(node) {
    const clone = node.clone();
    ring.root.addChild(clone);
    return clone;
  }
  const fuse = copy(n.Circle), poison = copy(n.Circle), flame = copy(n.Orb);
  const healing = copy(n.Circle), enemyArc = copy(n.Arc), sparks = copy(n.Burst);
  const rail = copy(n.Line);
  const fx = [n.Circle, n.Line, rail, n.Burst, n.Orb, n.Arc, fuse, poison, flame, healing, enemyArc, sparks];
  paint(n.Circle, '#ff3d34');
  paint(n.Line, '#ff4635');
  paint(rail, '#ff4635');
  paint(fuse, '#ffd85e');
  paint(poison, '#adff36');
  paint(flame, '#ff7718');
  paint(healing, '#53ffb2');
  paint(n.Arc, '#aaffff');
  paint(sparks, '#ffdf73');
  const sky = new Float32Array(3), dusk = new Color();
  let enemy, enemyPose, release, orbit = 0, daylight = -1;
  function clear() {
    release?.();
    release = null;
    enemy?.dispose();
    enemy = null;
  }
  function select(def, model, animate) {
    enemy = model;
    dusk.fromString(def.sky).linear();
    daylight = -1;
    enemyPose = animate(model);
    release = registerGameplayMotion({ animations: [model.root.anim] });
    model.root.setLocalScale(def.scale, def.scale, def.scale);
    enemyPose('Guard');
    for (const theme of bosses) n[theme.id].enabled = theme === def;
    paint(n.Bastion, def.stone);
    for (const part of [n.Sigils, n.Orb, n.Burst, enemyArc]) paint(part, def.accent);
    if (actor.flashing) actor.mesh.deleteParameter('material_diffuse');
    actor.flashing = false;
    orbit = 0;
  }

  function preview(visible, warm) {
    ring.root.enabled = visible || warm;
    enemy.root.enabled = warm;
    if (!visible && !warm) return;
    n.Portcullis.enabled = warm;
    shadow.enabled = warm;
    for (const part of fx) part.render.meshInstances[0].visible = warm;
  }

  function effects(b, yaw, reduced) {
    const { hero: h, enemy: e, age, attack: a, pool, orb } = b;
    for (const part of fx) part.render.meshInstances[0].visible = false;
    if (b.heal > 1140) place(healing, h.x, (1200-b.heal)*.03+.08, h.z, .74);
    if (orb.active) place(flame, orb.x, 1.2, orb.z, .35);
    if (b.burst) place(sparks, e.x, .38, e.z, 1.6, b.burst*.19, 1.6);
    if (pool.left) {
      place(poison, pool.x, .068, pool.z, pool.r);
      place(n.Orb, pool.x, .042, pool.z, pool.r*.91, .044, pool.r*.91);
    }
    if (b.swing >= 8 && b.swing <= 20) {
      const sweep = yaw+(b.swing-14)*(b.combo === 1 ? -7 : 7);
      place(n.Arc, h.x, 1.05, h.z, 2, 1, 2);
      n.Arc.setLocalEulerAngles(9, sweep, b.combo === 1 ? 14 : -14);
    }
    if (b.phase === 'finish' || b.phase === 'counter') {
      const t = age-impact;
      if (b.phase === 'counter' && t >= -18 && t < 24) {
        const id = b.boss.id;
        if (id === 'thunder' || id === 'frost') {
          place(n.Orb, h.x, 2+Math.max(0, -t)*.4, h.z, .4, 4, .4);
        } else if (id === 'shadow' || id === 'cyber') {
          place(enemyArc, h.x, 1.1, h.z, 2.2, 1, 2.2, yaw+22*t);
        } else if (id === 'venom' || id === 'abyss') {
          place(n.Orb, h.x, .1, h.z, 2.5, .28, 2.5);
        } else {
          place(n.Burst, h.x, .1, h.z, 1.8, Math.max(.1,(t+18)*.13), 1.8);
        }
      }
      if (t >= -6 && t < 24) {
        const win = b.phase === 'finish', source = win ? h : e, target = win ? e : h;
        if (win || !enemyArc.render.meshInstances[0].visible) place(win ? n.Arc : enemyArc, source.x, 1.23, source.z, 2.7, 1, 2.7, win ? yaw : yaw+180);
        if (t >= 0) {
          const r = .5+t*.146;
          place(win ? sparks : n.Burst, target.x, .3, target.z, r, (24-t)*.2, r);
          place(win ? fuse : n.Circle, target.x, .08, target.z, r*1.17);
        }
      }
    }
    if (!a) return;
    const { spec: s, x, z } = a, t = a.age-s.wind;
    if (t < 0) {
      place(n.Circle, x, .083, z, s.radius);
      place(fuse, x, .097, z, s.radius*Math.max(.08, -t/s.wind));
      if (s.kind === 'charge') {
        const dx = x-a.fromX, dz = z-a.fromZ;
        const d = Math.hypot(dx, dz) || 1;
        const heading = Math.atan2(-dx, -dz)*deg;
        const rx = s.radius*dz/d, rz = -s.radius*dx/d;
        place(n.Line, a.fromX+rx, .073, a.fromZ+rz, .12, 1, d, heading);
        place(rail, a.fromX-rx, .073, a.fromZ-rz, .12, 1, d, heading);
      } else if (s.kind === 'bolt') {
        const q = clamp(1+t/31);
        if (b.boss.id === 'thunder') place(n.Orb, x, 1-t*.2, z, .22, 1.7, .22);
        else place(n.Orb, e.x+(x-e.x)*q, 2*(1-q)+.26+(reduced ? 0 : 6*q*(1-q)), e.z+(z-e.z)*q, .47);
      }
    } else if (s.kind === 'wave') {
      place(n.Circle, x, .21, z, Math.max(.1, a.wave));
      place(n.Burst, x, .19, z, a.wave*1.33, .56, a.wave*1.33);
    } else if (s.kind === 'combo' || s.kind === 'blink') {
      place(enemyArc, e.x, 1.08, e.z, s.radius, 1, s.radius, yaw+180+(t%18-9)*11);
    } else {
      place(n.Burst, x, .26, z, s.radius, (18-t)*.14, s.radius);
    }
  }

  function draw(b, dt, reduced, contacts, portrait) {
    const { hero: h, enemy: e, age, phase } = b;
    const entering = phase === 'enter';
    const movie = phase === 'finish' || phase === 'counter';
    const arrival = entering ? clamp((age-42)/38) : 1;
    ring.root.enabled = true;
    n.Portcullis.enabled = !entering || age >= 73;
    if (n.Portcullis.enabled) n.Portcullis.setLocalPosition(0, entering ? -2.2*clamp((99-age)/26) : 0, 0);
    enemy.root.enabled = arrival > 0;
    const facing = Math.atan2(h.x-e.x, h.z-e.z);
    const yaw = facing*deg;
    const blinkOut = b.attack?.spec.kind === 'blink' && b.attack.age > b.attack.spec.wind-9 &&
      b.attack.age < b.attack.spec.wind && !reduced;
    fighter(actor, h, yaw, 0, harbor.Shadow, 1.18, contacts);
    fighter(enemy, e, yaw+180, -4*(1-arrival) - (blinkOut ? 4 : 0), shadow, b.boss.scale*1.35,
      contacts && arrival > 0 && !blinkOut);
    pose(heroClip(b), 5.8);
    enemyPose(enemyClip(b), 5, b.attack?.spec.hits ? Math.floor((b.attack.age-b.attack.spec.wind+6)/18) : 0);
    effects(b, yaw, reduced);
    const mix = entering ? clamp(age/88) : 1;
    if (daylight !== mix) {
      daylight = mix;
      sky[0] = 1 + mix*(dusk.r-1);
      sky[1] = 1 + mix*(dusk.g-1);
      sky[2] = 1 + mix*(dusk.b-1);
      harbor.Sky.render.meshInstances[0].setParameter('material_emissive', sky);
      sun.light.intensity = 1.2 + mix*.14;
    }
    const distance = Math.hypot(h.x-e.x, h.z-e.z);
    const swing = movie && !reduced ? clamp(age/48)*clamp((10-distance)/5)*1.24 : 0;
    const turn = facing + swing - orbit;
    orbit += Math.atan2(Math.sin(turn), Math.cos(turn)) * (dt > 0 ? 1-Math.exp(-dt*16) : 1);
    const close = movie ? 0 : clamp((6-distance)/4);
    const back = (portrait ? 7.7 : 5.8) - mix*(portrait ? 1.7-.42*close : 1.3-.94*close);
    const lift = (portrait ? 4.4 : 3.8) - mix*(movie ? 1.43 : .45-.65*close);
    const focus = Math.min(3.8, distance*.53);
    const cx = h.x + Math.sin(orbit)*back, cz = h.z + Math.cos(orbit)*back - center;
    camera.setPosition(cx, lift, cz);
    camera.lookAt(h.x-Math.sin(facing)*focus, .67+mix*(.36+.42*close), h.z-center-Math.cos(facing)*focus);
    harbor.Sky.setLocalPosition(cx, 0, cz);
    harbor.Sky.setLocalEulerAngles(0, orbit*deg, 0);
  }
  function hold(value) {
    actor.root.anim.enabled = !value;
    if (enemy) enemy.root.anim.enabled = !value;
  }
  return { select, clear, preview, draw, hold };
}
