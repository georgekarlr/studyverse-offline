import { createArena } from './arena.js';
import { initScene, createSurface, launchProfile } from './surface.js';
import { createEffectBatch } from './effect-batch.js';
import { drawAttack } from './attack.js';
import { animateExtra } from './expansion.js';
import {
  AppBase,
  AnimComponentSystem,
  LightComponentSystem,
  TextureHandler,
  RenderHandler,
  SoundManager,
  Entity,
  Color,
  createGraphicsDevice,
  DEVICETYPE_WEBGL2,
  DEVICETYPE_WEBGPU,
  OFFSCREENUPDATE_STATE,
} from 'playcanvas';
import {
  registerGameplayMotion,
  reportGraphicsDiagnostic,
} from 'studyverse/sdk';
import { barrel, gate, raft, swing } from './challenges.js';
import { assets, geometry } from './catalog.js';
import { span, distance } from './course.js';
import { angle, ferry, wind, support, hurdle } from './simulation.js';

// All source art is bundled. The container handler reads contents without an HTTP loader.
async function model(app, id, signal, wood) {
  const api = window.StudyVerseAssets,
    def = assets[id];
  if (!api?.has(def.path)) throw Error('Incomplete course');
  const meta = api.getMetadata(def.path);
  if (meta && meta.byteLength !== def.bytes) throw Error('Course unavailable');
  const asset = await api.loadModel(app, def.path, { signal });
  const remove = () => {
    asset.unload();
    app.assets.remove(asset);
  };
  try {
    if (signal.aborted) throw Error('Cancelled');
    const resource = asset.resource;
    if (def.clips.some((name) => !resource.animations.some((clip) => clip.resource.name === name)))
      throw Error('Incomplete animations');
    const root = resource.instantiateRenderEntity({ castShadows: false, receiveShadows: false });
    const nodes = {};
    for (const name of def.nodes) {
      nodes[name] = root.findByName(name);
      if (!nodes[name]) {
        root.destroy();
        throw Error('Missing model part');
      }
    }
    // The importer can create flat-shaded variants with different names.
    // Configure the materials actually used by the authored scene nodes.
    const configured = new Set();
    for (const [name, node] of Object.entries(nodes)) {
      for (const instance of node.render.meshInstances) {
        const m = instance.material;
        if (configured.has(m)) continue;
        configured.add(m);
        if (instance.skinInstance) {
          m.useLighting = true;
          m.useSkybox = false;
          m.vertexColorGamma = true;
          m.diffuseVertexColor = true;
          m.diffuse.set(1, 1, 1);
          m.shininess = 26;
          m.update();
          continue;
        }
        m.useLighting = false;
        // Ambient light belongs to the two rigs. Scenery already has baked color.
        m.diffuse.set(0, 0, 0);
        m.useSkybox = false;
        m.emissive.set(1, 1, 1);
        m.emissiveVertexColor = true;
        m.vertexColorGamma = true;
        m.diffuseVertexColor = false;
        m.emissiveMap = def.timber?.includes(name) ? wood : m.diffuseMap;
        m.diffuseMap = null;
        m.useFog = name !== 'Sky';
        const shadow = name.startsWith('Shadow');
        if (shadow) {
          m.opacityVertexColor = true;
          m.opacityVertexColorChannel = 'a';
        }
        if (shadow || name === 'Ripple') m.depthWrite = false;
        m.update();
      }
    }
    app.root.addChild(root);
    return {
      root,
      mesh: (nodes.Warrior || nodes.Champion)?.render.meshInstances[0],
      nodes,
      resource,
      dispose() {
        root.destroy();
        remove();
      },
    };
  } catch (e) {
    if (!signal.aborted) remove();
    throw e;
  }
}
function animate(actor) {
  // Keep the clip clock running when hidden. Visible player poses still update every frame.
  actor.root.addComponent('anim', { activate: true, offscreenUpdate: OFFSCREENUPDATE_STATE });
  const anim = actor.root.anim;
  for (const clip of actor.resource.animations) {
    const { name } = clip.resource;
    const loop = ['Idle', 'Run', 'Guard', 'Pursue', 'Weak', 'Rescue', 'Stumble'].includes(name);
    anim.assignAnimation(name, clip.resource, undefined, 1, loop);
  }
  let current = '', sequence = 0;
  return (name, speed, action = 0) => {
    anim.speed = name === 'Run' ? Math.max(0.45, speed / 5.4) : 1;
    if (name === current && action === sequence) return;
    sequence = action;
    anim.baseLayer.transition(name, name === 'Land' || name === 'Takeoff' ? 0.04 : 0.075);
    current = name;
  };
}
// Turn the visual rig along the shortest arc. The controller immediately uses
// the requested world direction, including when braking or reversing in air.
function steer(root) {
  let yaw = 0,
    bank = 0;
  return (p, moving, dt, reduced) => {
    if (!p.tick) yaw = bank = 0;
    const target = moving ? -Math.atan2(p.vx, p.v) : yaw;
    const delta = Math.atan2(Math.sin(target - yaw), Math.cos(target - yaw));
    const amount = dt > 0 ? 1 - Math.exp(-dt * 21) : 1;
    yaw += delta * amount;
    const lean = reduced || !p.deck ? 0 : 9 * Math.sin(delta);
    bank += (lean - bank) * amount;
    root.setEulerAngles(0, (yaw * 180) / Math.PI, bank);
  };
}
export async function createScene(canvas, signal, availability, invalidate) {
  const { compact, lowPower: low } = launchProfile();
  const device = await createGraphicsDevice(canvas, {
    deviceTypes: compact ? [DEVICETYPE_WEBGL2] : [DEVICETYPE_WEBGPU, DEVICETYPE_WEBGL2],
    antialias: false,
    stencil: false,
    alpha: false,
  });
  if (signal.aborted) {
    device.destroy();
    throw Error('Cancelled');
  }
  let app,
    surface,
    shared,
    drops,
    trail,
    actor,
    ring,
    arena,
    sections = new Map(),
    timber,
    started = false,
    pose,
    releaseMotion,
    contacts = true,
    closed = false;
  let camX = 0,
    layout = null;
  function dispose() {
    if (closed) return;
    closed = true;
    surface?.dispose();
    for (const section of sections.values()) section.dispose();
    sections.clear();
    timber?.dispose();
    drops?.dispose();
    trail?.dispose();
    releaseMotion?.();
    arena?.clear();
    ring?.dispose();
    actor?.dispose();
    shared?.dispose();
    if (app?.graphicsDevice) app.destroy();
    else device.destroy();
  }
  signal.addEventListener('abort', dispose, { once: true });
  try {
    app = new AppBase(canvas);
    initScene(app, device, {
      systems: [AnimComponentSystem, LightComponentSystem],
      handlers: [TextureHandler, RenderHandler],
      soundManager: new SoundManager(),
    });
    if (device.deviceType === DEVICETYPE_WEBGPU) app.scene.lighting.shadowsEnabled = false;
    app.scene.fog.type = 'linear';
    app.scene.fog.start = 12;
    app.scene.fog.end = 174;
    app.scene.fog.color.set(0.69, 0.825, 0.89);
    const sun = new Entity('Harbor sun', app);
    sun.addComponent('light', { type: 'directional', color: new Color(1, .96, .89),
      intensity: 1.2, castShadows: false });
    sun.setLocalEulerAngles(28, 0, 32);
    app.scene.ambientLight.set(.83, .86, .94);
    app.root.addChild(sun);
    const camera = new Entity('Chase', app);
    camera.addComponent('camera', {
      clearColor: new Color(0.48, 0.825, 0.978),
      reverseZ: device.deviceType === DEVICETYPE_WEBGPU,
      nearClip: 0.08,
      farClip: 160,
      fov: 56,
    });
    app.root.addChild(camera);
    surface = createSurface(app, camera.camera, {
      maxDpr: 1.75,
      pixels: 2304000,
      compact,
      lowPower: low,
      availability,
      invalidate,
      shadows(level) {
        contacts = level !== 'off';
      },
    });
    reportGraphicsDiagnostic({
      code: 'unknown_error',
      stage: 'init',
      severity: 'info',
      rendererKind: device.deviceType,
      rendererSupport: 'supported',
    });
    const harbor = low ? 'harbor-lite' : 'harbor';
    try {
      shared = await model(app, harbor, signal);
    } catch (err) {
      if (signal.aborted || !assets[harbor].fallback) throw err;
      shared = await model(app, assets[harbor].fallback, signal);
    }
    timber = await window.StudyVerseAssets.loadTexture(app, 'assets/timber.jpg', {
      signal, srgb: true, mipmaps: true, maxSize: 512,
    });
    if (closed) { timber.dispose(); throw Error('Cancelled'); }
    actor = await model(app, 'warrior', signal);
    if (closed) { actor.dispose(); return; }
    ring = await model(app, 'ring', signal);
    if (closed) { ring.dispose(); return; }
    pose = animate(actor);
    releaseMotion = registerGameplayMotion({ animations: [actor.root.anim] });
    const h = shared.nodes;
    arena = createArena(camera, sun, h, ring, actor, pose);
    // Stretch the shoreline around the arena so the lighthouse stays beyond it.
    h.Coast.setLocalScale(1.32, 1, 1.19);
    h.ShadowShore.setLocalScale(1.32, 1, 1.19);
    drops = createEffectBatch(device, h.Drop, low ? 10 : 24);
    trail = createEffectBatch(device, h.Trail, low ? 4 : 12);
    h.Wingman = h.Drone.clone();
    shared.root.addChild(h.Wingman);
    const steerRunner = steer(actor.root);
    h.Ripple.enabled = !low;
    function animateSection(n, t, reduced, warm, localS) {
      if (n.Bell0 || n.Gate0 || n.Roll0 || n.Raft0) {
        for (let i = 0; i < 2; i++) {
          const arch = geometry.arches[i];
          if (n.Bell0) {
            const bell = i ? n.Bell1 : n.Bell0;
            bell.setLocalPosition(0, geometry.pivot, -arch);
            bell.setLocalEulerAngles(0, 0, (swing(i, t) * 180) / Math.PI);
            bell.enabled = warm || localS < arch + 1.2;
          } else if (n.Gate0) {
            const grille = i ? n.Gate1 : n.Gate0;
            grille.setLocalPosition(0, gate(i, t), -arch);
            grille.enabled = warm || localS < arch + 0.6;
          } else if (n.Roll0) {
            const roller = i ? n.Roll1 : n.Roll0;
            const center = barrel(i, t);
            roller.setLocalPosition(0, geometry.radius, -center);
            roller.setLocalEulerAngles(
              (-(center - geometry.barrels[i]) * 180) / (Math.PI * geometry.radius),
              0,
              0,
            );
          } else {
            const z = -raft(i, t);
            const boat = i ? n.Raft1 : n.Raft0;
            const shadow = i ? n.ShadowRaft1 : n.ShadowRaft0;
            boat.setLocalPosition(0, 0, z);
            shadow.setLocalPosition(0, 0, z);
            shadow.enabled = contacts;
          }
        }
      }
      if (n.Hurdle) n.Hurdle.setLocalPosition(0, 0, 17.2 - hurdle(t));
      if (n.Spar) {
        n.Spar.setLocalPosition(-3.4, 0.48, -12);
        n.Spar.setLocalEulerAngles(0, (angle(t) * 180) / Math.PI, 0);
      }
      if (n.Ferry0) {
        const left = ferry(0, t),
          right = ferry(1, t);
        n.Ferry0.setLocalPosition(left, 0, -8.5);
        n.Ferry1.setLocalPosition(right, 0, -15.5);
        n.ShadowFerry0.setLocalPosition(left, 0, -8.5);
        n.ShadowFerry1.setLocalPosition(right, 0, -15.5);
      }
      if (n.Wind0) {
        for (let i = 0; i < 2; i++) {
          const state = wind(i, t),
            dir = i ? -1 : 1,
            jet = i ? n.Wind1 : n.Wind0,
            flag = i ? n.Flag1 : n.Flag0;
          jet.enabled = state === 2 || warm;
          jet.setLocalPosition(0, 0, -8 - 6 * i + (reduced ? 0 : Math.sin(t * 15) * 0.65));
          flag.setLocalPosition(-2.25 * dir, 1.58, -8 - 6 * i);
          flag.setLocalEulerAngles(0, 0, state === 0 ? 86 : state === 1 ? 35 * dir : 0);
        }
      }
      if (n.Arrow0) {
        for (let i = 0; i < 2; i++) {
          const arrow = i ? n.Arrow1 : n.Arrow0;
          arrow.setLocalPosition(ferry(i, t), 0, -8.5 - 7 * i);
          arrow.setLocalEulerAngles(0, ferry(i, t + 0.01) > ferry(i, t) ? 0 : 180, 0);
        }
      }
    }
    function draw(p, dt, splash = -1, reduced = false, warm = false, mark = null) {
      if (closed || sections.size !== p.route.order.length || device.contextLost) return;
      const x = p.x,
        y = p.y,
        s = distance(p),
        t = p.clock,
        order = p.route.order;
      if (layout !== p.route) {
        layout = p.route;
        camX = p.x;
        sun.light.intensity = 1.2;
        h.Sky.setLocalEulerAngles(0, 0, 0);
        h.Sky.render.meshInstances[0].deleteParameter('material_emissive');
        h.Boats.enabled = true;
        for (const part of sections.values()) part.root.enabled = false;
        for (let i = 0; i < order.length; i++) {
          const model = sections.get(order[i]);
          model.root.setPosition(0, 0, -span * i);
          model.nodes.Finish.enabled = false;
        }
      }
      for (let i = 0; i < order.length; i++) {
        const model = sections.get(order[i]);
        // Keep the previous apron in view while the camera crosses the seam.
        const visible = warm || (i >= p.slot && i <= p.slot + (low ? 3 : 5)) || (i === p.slot - 1 && p.s < 9);
        if (model.root.enabled !== visible) model.root.enabled = visible;
        if (!visible) continue;
        model.nodes.ShadowCourse.enabled = contacts;
        if (model.nodes.ShadowFerry0) {
          model.nodes.ShadowFerry0.enabled = contacts;
          model.nodes.ShadowFerry1.enabled = contacts;
        }
        model.nodes.Beacon.enabled = warm || i < p.slot || p.outcome === 'clear';
        if (order[i] > 10) animateExtra(model.nodes, order[i], t, s - span * i, p, i === p.slot, contacts);
        else animateSection(model.nodes, t, reduced, warm, s - span * i);
      }
      arena.preview(p.slot >= order.length - 3, warm);
      drawAttack(h, p, span * p.slot, warm, reduced);
      const speed = Math.hypot(p.vx, p.v);
      const moving = speed > 0.15;
      pose(
        splash >= 0 && !warm
          ? 'Rescue'
          : p.stun
            ? 'Stumble'
            : !p.deck
              ? p.vy > 4
                ? 'Takeoff'
                : 'Flight'
              : p.land
                ? 'Land'
                : moving
                  ? 'Run'
                  : 'Idle',
        speed,
      );
      actor.root.setPosition(x, y, -s);
      steerRunner(p, moving, dt, reduced);
      if (mark) mark('animation');
      // Move the prebuilt planes, keeping both wave scales seamless on wrap.
      const seaTime = reduced ? 0 : t;
      h.Water.setLocalPosition((seaTime * 0.32) % 11, 0, 0);
      if (!low) h.Ripple.setLocalPosition(0, 0, -((seaTime * 0.42) % 7));
      h.Boats.setLocalPosition(0, 0.08 * Math.sin(seaTime * 1.65), 0);
      h.Sky.setLocalPosition(0, 0, -s);
      h.ShadowShore.enabled = contacts && !low;
      h.Shadow.enabled = contacts && y >= 0 && !!support(p.section, x, p.s, t, p);
      h.Shadow.setLocalPosition(x + 0.06, 0.063, -s - 0.07);
      const spread = 1 + Math.max(0, y) * 0.19;
      h.Shadow.setLocalScale(spread, 1, spread);
      if (!reduced && splash >= 0 && splash < 0.45) {
        const q = splash / 0.45;
        for (let i = 0; i < drops.capacity; i++) {
          drops.add(
            x + Math.sin(i * 2.4) * q * 1.55,
            -1.4 + q * (1 - q) * (4 + (i % 5)),
            -s + Math.cos(i * 2.4) * q * 1.55,
          );
        }
      }
      drops.flush();
      if (warm || (!reduced && p.boost && y > 0.4)) {
        const count = warm ? trail.capacity : Math.min(trail.capacity, Math.ceil(y * 6));
        for (let i = 0; i < count; i++) {
          trail.add(x + Math.sin(i * 2.4) * 0.17, Math.max(0.12, y - i * 0.11), -s + 0.13 * i);
        }
      }
      trail.flush();
      if (mark) mark('effects');
      const portrait = device.width < device.height,
        back = portrait ? 7.7 : 5.8;
      camX += (x - camX) * (dt > 0 ? 1 - Math.exp(-dt * 9) : 1);
      const cushion = reduced ? 0 : 0.065 * Math.sin((Math.PI * p.land) / 9);
      const lift = Math.max(0, y) * 0.25 - cushion;
      camera.setPosition(camX, (portrait ? 4.4 : 3.8) + lift, back - s);
      camera.lookAt(camX * 0.62, 0.64 + lift, -s - 3.5);
      if (!warm) app.renderNextFrame = true;
    }
    function drawBattle(b, dt, reduced) {
      if (closed || device.contextLost) return;
      // Retire the last section after crossing the bridge. The arena,
      // combat lighting and effects are already in this scene.
      if (layout) {
        const entering = b.phase === 'enter' && b.age < 79;
        for (const id of layout.order) {
          sections.get(id).root.enabled = entering && id === layout.order[layout.order.length - 1];
        }
        if (!entering) layout = null;
        h.ShadowShore.enabled = h.Boats.enabled = false;
        h.Drone.enabled = h.Wingman.enabled = h.Target.enabled = h.Fuse.enabled = h.Foam.enabled = false;
        drops.flush();
        trail.flush();
      }
      arena.draw(b, dt, reduced, contacts, device.width < device.height);
      app.renderNextFrame = true;
    }
    async function prepare(p, boss) {
      // Own at most one route. Keep overlapping decks across rounds, evict
      // before decoding replacements, and never read assets during a run.
      layout = null;
      arena.clear();
      const needed = new Set(p.route.order);
      for (const [id, part] of sections) {
        part.root.enabled = false;
        if (!needed.has(id)) {
          sections.delete(id);
          part.dispose();
        }
      }
      for (const id of needed) {
        if (closed) return;
        if (sections.has(id)) continue;
        const part = await model(app, 'section' + id, signal, timber.texture);
        if (closed) { part.dispose(); return; }
        part.root.enabled = false;
        sections.set(id, part);
      }
      const enemy = await model(app, boss.id, signal);
      if (closed) { enemy.dispose(); return; }
      arena.select(boss, enemy, animate);
      arena.hold(false);
      draw(p, 0.016, 0.19, false, true);
      // The engine drives compilation and updates. Gameplay subscribes to
      // this same clock only after loading, with explicit draws while active.
      if (!started) { app.start(); started = true; }
      await surface.prepare(signal, () => draw(p, 0));
    }
    return {
      app,
      draw,
      drawBattle,
      hold: arena.hold,
      prepare,
      dispose,
      kind: device.deviceType,
    };
  } catch (e) {
    dispose();
    throw e;
  }
}
