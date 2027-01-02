import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { battle, stepBattle, resolve, cooldown, entrance, hpMax, impact, movieLength }
  from '../study-session-games/breakwater-gauntlet-3d-playcanvas/src/combat.js';
import { bossDeck, bosses } from '../study-session-games/breakwater-gauntlet-3d-playcanvas/src/bosses.js';
import { assets, geometry, steps } from '../study-session-games/breakwater-gauntlet-3d-playcanvas/src/catalog.js';
import * as rush from '../study-session-games/breakwater-rush-3d-playcanvas/src/catalog.js';
import { routeFor } from '../study-session-games/breakwater-gauntlet-3d-playcanvas/src/course.js';
import { runner, step } from '../study-session-games/breakwater-gauntlet-3d-playcanvas/src/simulation.js';

const base = new URL('../study-session-games/breakwater-gauntlet-3d-playcanvas/', import.meta.url);
const read = path => readFileSync(new URL(path, base));
function ticks(b, count) {
  for (let i = 0; i < count; ++i) stepBattle(b);
}
function enter(boss = bosses[0]) {
  const b = battle(boss);
  ticks(b, entrance);
  assert.equal(b.phase, 'fight');
  return b;
}

test('portable Gauntlet has the shared 20 obstacles, nine single-mesh actors and one ring', () => {
  const manifest = JSON.parse(read('studyverse.game.json'));
  const original = JSON.parse(read('../breakwater-rush-3d-playcanvas/studyverse.game.json'));
  assert.equal(manifest.name, 'Breakwater Gauntlet');
  assert.deepEqual(manifest.supported_types, original.supported_types);
  assert.deepEqual(manifest.session_requirements, original.session_requirements);
  assert.deepEqual(geometry, rush.geometry);
  assert.deepEqual(steps, rush.steps);
  for (let i = 1; i <= 20; ++i) {
    const id = 'section'+i;
    for (const key of ['section','nodes','timber','bytes']) assert.deepEqual(assets[id][key], rush.assets[id][key]);
  }
  for (const id of ['warrior', ...bosses.map(b => b.id)]) {
    const asset = assets[id], glb = read(asset.path);
    assert.equal(glb.length, asset.bytes);
    const doc = JSON.parse(glb.toString('utf8', 20, 20+glb.readUInt32LE(12)));
    assert.equal(doc.meshes.length, 1);
    assert.equal(doc.meshes[0].primitives.length, 1);
    assert.equal(doc.skins.length, 1);
    const clips = doc.animations.map(clip => clip.name);
    assert.deepEqual(clips, asset.clips);
    for (const name of ['Guard', 'Final', 'Triumph', 'Defeat', 'Recoil']) assert.ok(clips.includes(name));
    if (id === 'warrior') {
      for (const name of [...rush.assets.courier.clips, 'Slash','Return','Cleave','Cast','Evade'])
        assert.ok(clips.includes(name));
    } else {
      assert.ok(assets.ring.nodes.includes(id));
      for (const name of ['Weak', 'Wind', 'Strike', 'Pursue']) assert.ok(clips.includes(name));
    }
  }
});

test('every shuffled bag includes all eight, with no repeat across boundaries', () => {
  let seed = 371;
  const draw = bossDeck(() => (seed = (seed*1664525+1013904223) >>> 0) / 4294967296);
  let last;
  for (let i = 0; i < 200; ++i) {
    const batch = Array.from({length: 8}, draw);
    assert.notEqual(batch[0], last);
    assert.deepEqual(new Set(batch), new Set(bosses));
    last = batch[7];
  }
  assert.notEqual(bossDeck(() => 0)(), bossDeck(() => .999)());
});

test('only landing on the eighth finish dock clears the course', () => {
  const route = routeFor(0);
  assert.equal(route.order.length, 8);
  assert.equal(new Set(route.order).size, 8);
  for (let i = 0; i < 8; ++i) {
    const p = runner(route, i);
    Object.assign(p, { s: 21, deck: 2 });
    for (let tick = 0; tick < 6; ++tick) step(p, 0, 0, false);
    assert.equal(p.outcome, i === 7 ? 'clear' : '');
  }
});

test('cooldowns are independent, count only combat ticks and healing caps at maximum health', () => {
  const b = enter();
  b.wait = 9999;
  stepBattle(b, 0, 0, { heal: true });
  assert.equal(b.heal, 0);
  b.hero.hp = 51;
  const all = { dodge: true, heal: true, fire: true };
  stepBattle(b, 1, 0, all);
  assert.equal(b.hero.hp, 81);
  assert.equal(b.heal, 20*60);
  assert.equal(b.dodge, 60);
  assert.equal(b.fire, 0);
  ticks(b, 59);
  assert.equal(b.dodge, 1);
  stepBattle(b, 0, 0, { fire: true, heal: true });
  assert.equal(b.fire, 180);
  assert.equal(b.hero.hp, 81);
  assert.equal(b.dodge, 0);
  ticks(b, 179);
  assert.equal(b.enemy.hp, b.boss.hp-43);
  stepBattle(b, 0, 0, { fire: true });
  assert.equal(b.fire, cooldown.fire);
  ticks(b, b.heal-1);
  assert.equal(b.heal, 1);
  stepBattle(b, 0, 0, { heal: true });
  assert.equal(b.hero.hp, hpMax);
});

test('combat death resets both fighters at the same checkpoint with no answer', () => {
  for (const boss of bosses) {
    const b = enter(boss);
    b.enemy.hp -= 23;
    for (let i = 0; i < 1800 && b.phase === 'fight'; i++) stepBattle(b);
    assert.equal(b.phase, 'fallen', boss.name);
    assert.equal(resolve(b, {isCorrect:true}), false);
    ticks(b, 93);
    assert.equal(b.phase, 'fight');
    assert.equal(b.hero.hp, hpMax);
    assert.equal(b.boss, boss);
    assert.equal(b.enemy.hp, boss.hp);
    assert.equal(b.sequence, 0);
    assert.equal(b.pool.left, 0);
  }
});

test('all eight fights are beatable with normal controls, lock at 1 HP and freeze pending an answer', () => {
  for (const boss of bosses) {
    const b = enter(boss);
    assert.equal(resolve(b, { isCorrect: true }), false);
    for (let i = 0; i < 3600 && b.phase !== 'question'; i++) {
      const a = b.attack;
      const dodge = a && (a.age === a.spec.wind-5 ||
        (a.wave > 0 && Math.abs(Math.hypot(b.hero.x-a.x,b.hero.z-a.z)-a.wave) < 1.35));
      stepBattle(b, 0, 0, { sword:true, fire:true, heal:b.hero.hp < 65, dodge });
      assert.ok(b.enemy.hp >= 1);
      assert.notEqual(b.phase, 'fallen', boss.name);
    }
    assert.equal(b.phase, 'question', boss.name);
    assert.equal(b.enemy.hp, 1);
    assert.equal(b.attack, null);
    const paused = structuredClone(b);
    ticks(b, 200);
    assert.equal(resolve(b, null), false);
    assert.deepEqual(b, paused);
  }
});

test('one confirmed result produces exactly one finisher, flashcard victory or counterattack', () => {
  for (const result of [{ isCorrect:true }, { isCorrect:false, isCompletionOnly:true }, { isCorrect:false }]) {
    const b = enter(), win = !!(result.isCorrect || result.isCompletionOnly);
    b.enemy.hp = 2;
    stepBattle(b, 0, 0, { fire:true });
    ticks(b, 120);
    assert.equal(b.phase, 'question');
    assert.ok(resolve(b, result));
    assert.equal(b.phase, win ? 'finish' : 'counter');
    assert.equal(resolve(b, { isCorrect:!win }), false);
    ticks(b, impact-1);
    assert.equal(b.enemy.hp, 1);
    assert.ok(b.hero.hp > 0);
    stepBattle(b);
    assert.equal(b.hero.hp === 0, !win);
    assert.equal(b.enemy.hp, win ? 0 : 1);
    ticks(b, movieLength-impact);
    assert.equal(b.phase, 'done');
    assert.equal(resolve(b, result), false);
  }
});

test('a close charge strikes the locked position once and an on-time dodge avoids it', () => {
  for (const dodge of [false, true]) {
    const b = enter(bosses.find(def => def.id === 'cyber'));
    b.hero.z = b.enemy.z + 1.9;
    b.wait = 0;
    const position = b.hero.z;
    stepBattle(b);
    const { spec } = b.attack;
    ticks(b, spec.wind-17);
    stepBattle(b, 1, 0, { dodge });
    ticks(b, 34);
    assert.equal(b.hero.hp, dodge ? hpMax : hpMax-spec.damage);
    if (!dodge) assert.ok(Math.abs(b.hero.z - position) < 1e-6);
  }
});
