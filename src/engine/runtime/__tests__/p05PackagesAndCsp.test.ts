import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { compileMultiFileRuntime } from '../../multiFileBundler';
import { getReadyRenderingEngines } from '../renderingEngines';
import { offlinePackages } from '../../../pwa/offlineGamePackages';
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
  type PackageBundleId,
  LOCAL_PLAYCANVAS_PATH,
  LOCAL_RAPIER2D_PATH,
  loadPackageBundle,
} from '../localPackageBundles';
import { prepareStandardStudyRuntime } from '../prepareRuntime';
import { buildSessionSandboxDocument } from '../sessionSandboxDocument';
import { buildAdventureSandboxDocument } from '../adventureSandboxDocument';
import { buildIndependentSandboxDocument } from '../independentSandboxDocument';
import type { GameModuleRecord } from '../../../types/study';

test('P05: package registry covers all curated engine, decoder and physics packages', () => {
  const names = new Set(listRegisteredPackages().map((p) => p.name));
  for (const expected of [
    'studyverse/sdk',
    'playcanvas',
    '@studyverse/decoders',
    'matter-js',
    '@dimforge/rapier2d-compat',
    '@dimforge/rapier3d-compat',
  ]) {
    assert.equal(names.has(expected), true, `Missing package "${expected}" in registry`);
  }
  assert.equal(names.has('howler'), false);
  assert.match(resolvePackageSpecifier('howler').reason ?? '', /loadSound/);
  assert.deepEqual(getReadyRenderingEngines('vanilla').map(engine => engine.id), ['playcanvas']);
  assert.deepEqual(offlinePackages.map(pkg => pkg.id), ['playcanvas', '@studyverse/decoders']);
  assert.equal(isSupportedBundleId('playcanvas'), true);
  assert.equal(resolvePackageSpecifier('playcanvas/unknown', {}).ok, false);
});

test('P05: retired engines cannot be resolved, loaded or compiled', async () => {
  for (const id of ['three','three/addons','three/webgpu','three/addons/loaders/GLTFLoader.js',
    '@babylonjs/core','@babylonjs/loaders','@babylonjs/gui/2D','@babylonjs/materials','pixi.js']) {
    assert.equal(isSupportedBundleId(id), false);
    await assert.rejects(loadPackageBundle(id as PackageBundleId), /Unsupported offline package/);
    const resolved = resolvePackageSpecifier(id, { allowBundledPackages: true });
    assert.equal(resolved.ok, false);
    assert.match(resolved.reason ?? '', /retired game engine.*PlayCanvas/);
    const source = {
      framework: 'vanilla' as const, entryFile: 'main.js', sourceCode: '',
      files: [{path:'main.js', content:"import * as old from '"+id+"';\nexport function renderGame(){return old;}"}],
    };
    const graph = resolveModuleGraph(source);
    assert.deepEqual(graph.requiredBundleIds, []);
    assert.ok(graph.diagnostics.some(d => d.severity === 'error'));
    assert.throws(() => compileMultiFileRuntime(source), /retired game engine/);
  }
});

test('P05: PlayCanvas resolves offline and conflicting physics libraries are rejected', () => {
  const graph = resolveModuleGraph({
    entryFile:'main.js',
    files:[{path:'main.js',content:"import * as pc from 'playcanvas';\nexport function renderGame(){return pc;}"}],
  });
  assert.deepEqual(graph.requiredBundleIds, ['playcanvas']);
  assert.deepEqual(graph.diagnostics, []);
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
        : url === LOCAL_PLAYCANVAS_PATH
        ? '/* stub */\nvar StudyVersePlayCanvasModule = { Application: function() {} };'
        : '/* stub */';
    return new Response(stub);
  }) as typeof fetch;

  try {
    const [rapier2dBundle, playcanvasBundle] = await Promise.all([
      loadPackageBundle('@dimforge/rapier2d-compat'),
      loadPackageBundle('playcanvas'),
    ]);

    const wasmMap = new Map([['@dimforge/rapier2d-compat' as const, rapier2dBundle]]);
    const playcanvasMap = new Map([['playcanvas' as const, playcanvasBundle]]);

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

    const playcanvasAdventureDoc = buildAdventureSandboxDocument(
      {
        framework: 'vanilla',
        entryFile: 'src/main.js',
        sourceCode: '',
        files: [
          {
            path: 'src/main.js',
            content: `import * as PLAYCANVAS from 'playcanvas';\nexport function renderAdventure(ctx) { ctx.container.textContent = String(Boolean(PLAYCANVAS)); }`,
          },
        ],
        packageBundles: playcanvasMap,
      },
      'tok-adv-playcanvas'
    );
    assert.equal(playcanvasAdventureDoc.includes('wasm-unsafe-eval'), false);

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

test('P05: Per-package limitations, and optional Blob Worker CSP', () => {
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

