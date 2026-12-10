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
        ? '/* stub */\nvar StudyVerseRapier2dModule = { version: "0.21.0" };'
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
    };
    const stdPrep = prepareStandardStudyRuntime({
      module: stdMod,
      item: {
        id: 'item1',
        item_type: 'flashcard',
        content: { front: 'Front', back: 'Back' },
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
