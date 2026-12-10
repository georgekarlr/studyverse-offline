import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveModuleGraph } from '../universal/moduleGraphResolver';
import {
  listRegisteredPackages,
  resolvePackageSpecifier,
} from '../universal/packageRegistry';
import {
  SANDBOX_CSP_POLICY,
  buildSandboxCspPolicy,
} from '../sandboxPolicy';
import {
  isSupportedBundleId,
  LOCAL_PIXI_PATH,
  LOCAL_RAPIER2D_PATH,
  loadPackageBundle,
} from '../localPackageBundles';
import { prepareStandardStudyRuntime } from '../prepareRuntime';
import { buildSessionSandboxDocument } from '../sessionSandboxDocument';
import { buildAdventureSandboxDocument } from '../adventureSandboxDocument';
import { buildIndependentSandboxDocument } from '../independentSandboxDocument';
import type { GameModuleRecord } from '../../../types/study';

test('P05: package registry covers all curated engine, physics, and audio packages', () => {
  const names = new Set(listRegisteredPackages().map((p) => p.name));
  for (const expected of [
    'studyverse/sdk',
    'three',
    '@babylonjs/core',
    '@babylonjs/loaders',
    '@babylonjs/gui',
    '@babylonjs/materials',
    'pixi.js',
    'matter-js',
    'howler',
    '@dimforge/rapier2d-compat',
    '@dimforge/rapier3d-compat',
  ]) {
    assert.equal(names.has(expected), true, `Missing package "${expected}" in registry`);
  }
  assert.equal(isSupportedBundleId('three/addons'), true);

  const orbit = resolvePackageSpecifier('three/addons/controls/OrbitControls.js', {
    allowThree: true,
    allowBundledPackages: true,
  });
  assert.equal(orbit.ok, true);
  assert.equal(orbit.builtinId, '__builtin:three/addons/controls/OrbitControls.js');
  assert.deepEqual(orbit.requiredBundleIds, ['three', 'three/addons']);

  const unknownSubpath = resolvePackageSpecifier('three/addons/nonexistent/Thing.js', {
    allowThree: true,
    allowBundledPackages: true,
  });
  assert.equal(unknownSubpath.ok, false);
});

test('P05: module graph auto-injects peer dependencies and rejects conflicting engines/physics', () => {
  const guiGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import { AdvancedDynamicTexture } from '@babylonjs/gui';\nexport function renderGame() { return AdvancedDynamicTexture; }`,
      },
    ],
    allowBabylon: true,
    allowBundledPackages: true,
  });
  assert.equal(guiGraph.diagnostics.filter((d) => d.severity === 'error').length, 0);
  assert.deepEqual(guiGraph.requiredBundleIds, ['@babylonjs/core', '@babylonjs/gui']);
  assert.equal(guiGraph.requiresWasm, false);

  const mixed3d = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import * as THREE from 'three';\nimport * as BABYLON from '@babylonjs/core';\nexport function renderGame() { return [THREE, BABYLON]; }`,
      },
    ],
    allowThree: true,
    allowBabylon: true,
    allowBundledPackages: true,
  });
  assert.equal(
    mixed3d.diagnostics.some((d) => d.severity === 'error' && d.message.includes('Incompatible')),
    true
  );

  const mixedRapier = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import R2 from '@dimforge/rapier2d-compat';\nimport R3 from '@dimforge/rapier3d-compat';\nexport function renderGame() { return [R2, R3]; }`,
      },
    ],
    allowBundledPackages: true,
  });
  assert.equal(
    mixedRapier.diagnostics.some((d) => d.severity === 'error' && d.message.includes('Incompatible')),
    true
  );
});

test('P05: WASM CSP is omitted by default and strictly scoped only when Rapier WASM is imported', async () => {
  assert.equal(SANDBOX_CSP_POLICY.includes('wasm-unsafe-eval'), false);
  assert.equal(buildSandboxCspPolicy({ allowWasm: false }).includes('wasm-unsafe-eval'), false);
  assert.equal(buildSandboxCspPolicy({ allowWasm: true }).includes("'wasm-unsafe-eval'"), true);

  const rapierGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import RAPIER from '@dimforge/rapier3d-compat';\nexport function renderGame() { return RAPIER; }`,
      },
    ],
    allowBundledPackages: true,
  });
  assert.equal(rapierGraph.requiresWasm, true);
  assert.deepEqual(rapierGraph.requiredBundleIds, ['@dimforge/rapier3d-compat']);

  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    const rel = url.replace(/^\/+/, '');
    const distFile = path.join(process.cwd(), 'dist', rel);
    if (fs.existsSync(distFile)) {
      return new Response(fs.readFileSync(distFile));
    }
    const stub =
      url === LOCAL_RAPIER2D_PATH
        ? '/* stub */\nvar StudyVerseRapier2DModule = { version: "0.21.0" };'
        : url === LOCAL_PIXI_PATH
        ? '/* stub */\nvar StudyVersePixiModule = { Application: function() {} };'
        : '/* stub */';
    return new Response(stub);
  }) as typeof fetch;

  try {
    const [rapier2dBundle, pixiBundle] = await Promise.all([
      loadPackageBundle('@dimforge/rapier2d-compat'),
      loadPackageBundle('pixi.js'),
    ]);

    const wasmMap = new Map([['@dimforge/rapier2d-compat' as const, rapier2dBundle]]);
    const pixiMap = new Map([['pixi.js' as const, pixiBundle]]);

    const rapierSessionDoc = buildSessionSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import RAPIER from '@dimforge/rapier2d-compat';\nexport function renderSession(ctx) { ctx.container.textContent = String(Boolean(RAPIER)); }`,
          },
        ],
        packageBundles: wasmMap,
      },
      'tok-session-wasm'
    );
    assert.equal(rapierSessionDoc.includes("'wasm-unsafe-eval'"), true);

    const pixiAdventureDoc = buildAdventureSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import * as PIXI from 'pixi.js';\nexport function renderAdventure(ctx) { ctx.container.textContent = String(Boolean(PIXI)); }`,
          },
        ],
        packageBundles: pixiMap,
      },
      'tok-adv-pixi'
    );
    assert.equal(pixiAdventureDoc.includes('wasm-unsafe-eval'), false);

    const independentWasmDoc = buildIndependentSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import RAPIER from '@dimforge/rapier2d-compat';\nexport function renderIndependent(ctx) { ctx.container.textContent = String(Boolean(RAPIER)); }`,
          },
        ],
        packageBundles: wasmMap,
      },
      'tok-ind-wasm'
    );
    assert.equal(independentWasmDoc.includes("'wasm-unsafe-eval'"), true);

    const stdMod: GameModuleRecord = {
      id: 'mod_std_wasm',
      name: 'Rapier Study',
      bundle_name: 'RapierStudy',
      description: 'desc',
      game_type: 'standard_study',
      framework: 'vanilla',
      supported_types: ['flashcard'],
      source_code: '',
      entry_file: 'src/main.js',
      files: [
        {
          path: 'src/main.js',
          content: `import RAPIER from '@dimforge/rapier2d-compat';\nexport function renderGame(ctx) { void RAPIER; ctx.submit({ kind: 'flashcard', reviewed: true }); }`,
        },
      ],
      installed: true,
      is_builtin: false,
      created_at: '2026-01-01T00:00:00Z',
      updated_at: '2026-01-01T00:00:00Z',
    };
    const stdPrep = prepareStandardStudyRuntime({
      module: stdMod,
      item: {
        item_type: 'flashcard',
        content: { front: 'Front', back: 'Back' },
        answer_key: { grading_policy: 'completion' },
      },
      purpose: 'practice',
      packageBundles: wasmMap,
    });
    assert.equal(stdPrep.ok, true);
    if (stdPrep.ok && stdPrep.prepared.transport === 'source_html') {
      assert.equal(stdPrep.prepared.srcDoc.includes("'wasm-unsafe-eval'"), true);
    }
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('P05: Babylon subpaths, Three addons, per-package limitations, and optional Blob Worker CSP', () => {
  const packages = listRegisteredPackages();
  for (const pkg of packages) {
    assert.equal(Array.isArray(pkg.limitations) && pkg.limitations.length > 0, true, `${pkg.name} must record limitations`);
    assert.equal(
      pkg.workerSupport === 'none' || pkg.workerSupport === 'main_thread_only' || pkg.workerSupport === 'optional_blob',
      true
    );
    assert.equal(pkg.webgpuSupport === 'none' || pkg.webgpuSupport === 'conditional', true);
    assert.equal(Array.isArray(pkg.compressedTextureSupport), true);
  }

  // Babylon subpaths and expanded exports
  const gui2d = resolvePackageSpecifier('@babylonjs/gui/2D', { allowBabylon: true, allowBundledPackages: true });
  assert.equal(gui2d.ok, true);
  assert.deepEqual(gui2d.requiredBundleIds, ['@babylonjs/gui', '@babylonjs/core']);

  const matWater = resolvePackageSpecifier('@babylonjs/materials/water/index.js', {
    allowBabylon: true,
    allowBundledPackages: true,
  });
  assert.equal(matWater.ok, true);
  assert.deepEqual(matWater.requiredBundleIds, ['@babylonjs/materials', '@babylonjs/core']);

  // New Three.js addons
  const roomEnv = resolvePackageSpecifier('three/addons/environments/RoomEnvironment.js', {
    allowThree: true,
    allowBundledPackages: true,
  });
  assert.equal(roomEnv.ok, true);
  assert.deepEqual(roomEnv.requiredBundleIds, ['three', 'three/addons']);

  // Unsupported compressed decoders / incompatible loaders explicitly diagnosed
  for (const badSpec of [
    'three/addons/loaders/KTX2Loader.js',
    'three/addons/loaders/DRACOLoader.js',
    'three/addons/libs/meshopt_decoder.module.js',
    'three/addons/loaders/FBXLoader.js',
    '@babylonjs/loaders/FBX',
    '@babylonjs/loaders/USD',
    '@babylonjs/havok',
  ]) {
    const res = resolvePackageSpecifier(badSpec, {
      allowThree: true,
      allowBabylon: true,
      allowBundledPackages: true,
    });
    assert.equal(res.ok, false, `${badSpec} must fail explicitly`);
    assert.equal(Boolean(res.reason && res.reason.length > 10), true);
  }

  // Babylon addon + Three core rejected via transitive peer group
  const crossEngine = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `import { Scene } from 'three';\nimport { GridMaterial } from '@babylonjs/materials/grid';\nexport function renderGame() { return [Scene, GridMaterial]; }`,
      },
    ],
    allowThree: true,
    allowBabylon: true,
    allowBundledPackages: true,
  });
  assert.equal(
    crossEngine.diagnostics.some((d) => d.severity === 'error' && d.message.includes('Incompatible package combination')),
    true
  );

  // Blob Worker CSP detection and external/SharedWorker rejection
  const workerGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `const blob = new Blob(['self.postMessage(1)'], { type: 'text/javascript' });\nconst w = new Worker(URL.createObjectURL(blob));\nexport function renderGame() { return w; }`,
      },
    ],
  });
  assert.equal(workerGraph.requiresWorkerBlob, true);
  assert.equal(buildSandboxCspPolicy({ allowWorkerBlob: workerGraph.requiresWorkerBlob }).includes('worker-src blob:;'), true);
  assert.equal(SANDBOX_CSP_POLICY.includes('worker-src'), false);

  const badWorkerGraph = resolveModuleGraph({
    entryFile: 'src/main.js',
    files: [
      {
        path: 'src/main.js',
        content: `const w = new Worker('./worker.js');\nconst sw = new SharedWorker('./shared.js');\nexport function renderGame() { return [w, sw]; }`,
      },
    ],
  });
  assert.equal(
    badWorkerGraph.diagnostics.some((d) => d.severity === 'error' && d.message.includes('External or relative Worker')),
    true
  );
  assert.equal(
    badWorkerGraph.diagnostics.some((d) => d.severity === 'error' && d.message.includes('SharedWorker')),
    true
  );
});

