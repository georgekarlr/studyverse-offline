import test from 'node:test';
import assert from 'node:assert/strict';
import { CANONICAL_SEED_FIXTURE } from '../data/seedStudySet';
import type { GameFrameworkId } from '../types/study';
import { generateModuleStarterFiles } from './multiFileBundler';
import {buildAssetRunnableAppHtml,validateRunnableTextureApp} from './runnableTextureApp';
import {prepareCandidateAssetBytes} from './runtime/assetPreflight';
import {DRAFT_TEXTURE_LIMITS} from './runtime/draftTextureAssets';
import {
  buildRunnableAppHtml,
  injectItemIntoCompiledAppHtml,
  parseRunnableAppHtml,
} from './runnableAppBuilder';
import { createSessionStarter } from './runtime/sessionAuthoring';
import { buildSessionSandboxDocument } from './runtime/sessionSandboxDocument';
import {
  SESSION_CONFIG_TAG,
  SESSION_GUEST_TOKEN_SLOT,
  SESSION_MANIFEST_TAG,
  type SessionRunnableManifest,
} from './runtime/sessionRunnableContract';
import { parseSessionRunnableApp } from './runtime/sessionRunnableImport';
import { createAdventureStarter } from './runtime/adventureAuthoring';
import { buildAdventureSandboxDocument } from './runtime/adventureSandboxDocument';
import {
  ADVENTURE_CONFIG_TAG,
  ADVENTURE_MANIFEST_TAG,
  ADVENTURE_TOKEN_SLOT,
  type AdventureRunnableManifest,
} from './runtime/adventureRunnableContract';
import { parseAdventureRunnableApp } from './runtime/adventureRunnableImport';
import { createIndependentStarter } from './runtime/independentAuthoring';
import { buildIndependentSandboxDocument } from './runtime/independentSandboxDocument';
import {
  INDEPENDENT_CONFIG_TAG,
  INDEPENDENT_MANIFEST_TAG,
  INDEPENDENT_TOKEN_SLOT,
  type IndependentRunnableManifest,
} from './runtime/independentRunnableContract';
import { parseIndependentRunnableApp } from './runtime/independentRunnableImport';

test('buildRunnableAppHtml compiles opaque standalone runnable apps across all 4 frameworks without raw IDE file paths', () => {
  const frameworks: GameFrameworkId[] = ['vanilla', 'react', 'canvas2d', 'web_components'];

  for (const framework of frameworks) {
    const starter = generateModuleStarterFiles(framework, 'multiple_choice');
    const html = buildRunnableAppHtml({
      name: `Test ${framework} App`,
      bundle_name: 'Dist Bundle',
      description: 'Compiled runnable game app',
      framework,
      supportedType: 'multiple_choice',
      files: starter.files,
      entryFile: starter.entryFile,
      sourceCode: '',
    });

    assert.ok(html.startsWith('<!doctype html>'), `${framework} starts with doctype`);
    assert.ok(html.includes('id="studyverse-app-manifest"'), `${framework} embeds manifest`);
    assert.ok(html.includes('id="studyverse-runtime-config"'), `${framework} embeds runtime config`);
    assert.ok(html.includes("window.parent === window && __token === '__STANDALONE__'"), 'Presentation must be top-level and standalone-token only');
    assert.ok(html.includes('sv-standard-menu-open'));
    if(framework==='canvas2d'){assert.ok(html.includes('if(__standalonePresentation)__canvas.style.cssText'));assert.ok(html.includes('__canvasObserver.disconnect()'));}
    // Opaque module keys (m0, m1...) instead of raw IDE paths
    assert.ok(html.includes('"m0": function('), `${framework} uses opaque module IDs`);
    assert.equal(html.includes('src/helpers.js'), false, `${framework} omits raw IDE helper file paths`);
    assert.equal(html.includes('src/config.json'), false, `${framework} omits raw IDE config file paths`);

    if (framework === 'react') {
      assert.ok(
        html.includes("request === '__builtin:react'"),
        'react runnable app resolves __builtin:react module requests'
      );
    }

    const parsed = parseRunnableAppHtml(html);
    assert.equal(parsed.ok, true, `${framework} runnable app parses cleanly`);
    if (parsed.ok) {
      assert.equal(parsed.manifest.name, `Test ${framework} App`);
      assert.equal(parsed.manifest.framework, framework);
      assert.deepEqual(parsed.manifest.supported_types, ['multiple_choice']);
    }
  }
});

test('injectItemIntoCompiledAppHtml swaps live study item and token safely including </script> strings', () => {
  const starter = generateModuleStarterFiles('vanilla', 'multiple_choice');
  const html = buildRunnableAppHtml({
    name: 'Quiz App',
    framework: 'vanilla',
    supportedType: 'multiple_choice',
    files: starter.files,
    entryFile: starter.entryFile,
    sourceCode: '',
  });

  const mcItem = CANONICAL_SEED_FIXTURE.items.find((i) => i.item_type === 'multiple_choice')!;
  const payloadWithTag = {
    item_type: mcItem.item_type,
    content: {
      ...mcItem.content,
      question: 'What closes a script? </script> test',
    },
  };

  const injected = injectItemIntoCompiledAppHtml(html, payloadWithTag, 'tok_live_123');
  assert.ok(injected.includes('"token":"tok_live_123"'));
  assert.ok(injected.includes('<\\/script> test'));
  assert.equal(injected.includes('"token":"__STANDALONE__"'), false);
  // Manifest remains intact after runtime item injection
  const reparsed = parseRunnableAppHtml(injected);
  assert.equal(reparsed.ok, true);
});

test('parseRunnableAppHtml rejects raw source JSON, malformed HTML, and oversized payloads', () => {
  const sourceProjectJson = JSON.stringify({
    name: 'Source Game',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    files: [{ path: 'src/main.js', content: 'export function renderGame() {}' }],
  });
  const jsonRes = parseRunnableAppHtml(sourceProjectJson);
  assert.equal(jsonRes.ok, false);
  if (!jsonRes.ok) {
    assert.match(jsonRes.error, /editable IDE source JSON/i);
  }

  const randomHtml = parseRunnableAppHtml('<!doctype html><html><body>Hello</body></html>');
  assert.equal(randomHtml.ok, false);

  const oversized = parseRunnableAppHtml('x'.repeat(10 * 1024 * 1024 + 5));
  assert.equal(oversized.ok, false);
});

test('runnable HTML limit counts UTF-8 bytes, not UTF-16 characters', () => {
  const starter = generateModuleStarterFiles('vanilla', 'multiple_choice');
  const html = buildRunnableAppHtml({ name: 'Byte limit', framework: 'vanilla', supportedType: 'multiple_choice', files: starter.files, entryFile: starter.entryFile, sourceCode: '' });
  const padded = html + '<!--' + '界'.repeat(4 * 1024 * 1024) + '-->';
  assert.ok(padded.length < 10 * 1024 * 1024);
  assert.ok(new TextEncoder().encode(padded).byteLength > 10 * 1024 * 1024);
  const parsed = parseRunnableAppHtml(padded);
  assert.equal(parsed.ok, false);
  if (!parsed.ok) assert.match(parsed.error, /10 MB safety limit/);
});

test('PNG runnable export is compatible v1 with bounded self-contained texture data',async()=>{
  const bytes=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));
  const assets=await prepareCandidateAssetBytes([{path:'assets/texture.png',bytes}],[],DRAFT_TEXTURE_LIMITS.assets);
  const decode=async()=>({width:1,height:1});
  const opts={name:'PNG Game',framework:'vanilla' as const,supportedType:'multiple_choice' as const,sourceCode:'export function renderGame(ctx) { ctx.container.textContent=window.StudyVerseAssets.getImageUrl("assets/texture.png"); }'};
  const html=await buildAssetRunnableAppHtml(opts,assets,decode);
  const parsed=parseRunnableAppHtml(html);
  assert.ok(parsed.ok);assert.equal(parsed.manifest.version,1);
  assert.ok(html.indexOf('Content-Security-Policy')<html.indexOf('StudyVerseAssets'));
  assert.ok(html.includes(assets[0].descriptor.sha256));
  await validateRunnableTextureApp(html,decode);
  await assert.rejects(()=>validateRunnableTextureApp(html.replace(assets[0].descriptor.sha256,'0'.repeat(64)),decode),/integrity mismatch/i);
  await assert.rejects(()=>validateRunnableTextureApp(html.replace('var images=new Map','var images=new Set'),decode),/resolver/i);
  await assert.rejects(()=>validateRunnableTextureApp(html.replace('<!--STUDYVERSE_PNG_ASSETS_END-->',''),decode),/block/i);
  await assert.rejects(()=>buildAssetRunnableAppHtml({...opts,framework:'react'},assets,decode),/Vanilla/i);
  await assert.rejects(()=>buildAssetRunnableAppHtml(opts,assets,async()=>({width:2,height:1})),/dimensions/i);
});

test('P09.2 4x4 cross-category runnable import matrix rejects mismatched HTML, polyglots, and JSON across all categories', () => {
  const escJson = (v: unknown) => JSON.stringify(v).replace(/</g, '\\u003c');
  const starterStd = generateModuleStarterFiles('vanilla', 'multiple_choice');
  const standardHtml = buildRunnableAppHtml({
    name: 'Matrix Standard',
    framework: 'vanilla',
    supportedType: 'multiple_choice',
    files: starterStd.files,
    entryFile: starterStd.entryFile,
    sourceCode: '',
  });

  const sessionManifest: SessionRunnableManifest = {
    format: 'studyverse-session-runnable-app',
    version: 1,
    game_type: 'study_session',
    name: 'Matrix Session',
    bundle_name: null,
    description: '',
    framework: 'vanilla',
    supported_types: ['flashcard', 'multiple_choice'],
    built_at: '2026-12-07T00:00:00Z',
  };
  const sessionStarter = createSessionStarter(sessionManifest.supported_types, 'vanilla');
  const sessionGuest = buildSessionSandboxDocument({ framework: 'vanilla', sourceCode: '', ...sessionStarter }, SESSION_GUEST_TOKEN_SLOT);
  const sessionHtml = SESSION_MANIFEST_TAG + escJson(sessionManifest) + '</script>' + SESSION_CONFIG_TAG + escJson({ manifest: sessionManifest, guestDocument: sessionGuest, queue: [] }) + '</script>';

  const advManifest: AdventureRunnableManifest = {
    format: 'studyverse-adventure-runnable-app',
    version: 1,
    game_type: 'study_adventure',
    name: 'Matrix Adventure',
    bundle_name: null,
    description: '',
    framework: 'vanilla',
    supported_types: ['multiple_choice'],
    state_version: 1,
    built_at: '2026-12-07T00:00:00Z',
  };
  const advStarter = createAdventureStarter(advManifest.supported_types, 'vanilla');
  const advGuest = buildAdventureSandboxDocument({ framework: 'vanilla', sourceCode: '', ...advStarter }, ADVENTURE_TOKEN_SLOT);
  const advHtml = ADVENTURE_MANIFEST_TAG + escJson(advManifest) + '</script>' + ADVENTURE_CONFIG_TAG + escJson({ manifest: advManifest, guestDocument: advGuest, queue: [] }) + '</script>';

  const indManifest: IndependentRunnableManifest = {
    format: 'studyverse-independent-runnable-app',
    version: 1,
    game_type: 'independent',
    name: 'Matrix Independent',
    bundle_name: null,
    description: '',
    framework: 'vanilla',
    supported_types: [],
    state_version: 1,
    built_at: '2026-12-07T00:00:00Z',
  };
  const indStarter = createIndependentStarter('vanilla');
  const indGuest = buildIndependentSandboxDocument({ framework: 'vanilla', sourceCode: '', ...indStarter }, INDEPENDENT_TOKEN_SLOT);
  const indHtml = INDEPENDENT_MANIFEST_TAG + escJson(indManifest) + '</script>' + INDEPENDENT_CONFIG_TAG + escJson({ manifest: indManifest, guestDocument: indGuest }) + '</script>';

  const samples = [
    { category: 'standard_study', label: /Standard Study/i, html: standardHtml },
    { category: 'study_session', label: /Study Session/i, html: sessionHtml },
    { category: 'study_adventure', label: /Study Adventure/i, html: advHtml },
    { category: 'independent', label: /Independent/i, html: indHtml },
  ] as const;

  const parsers: Array<{
    category: string;
    parse: (raw: string) => void;
  }> = [
    {
      category: 'standard_study',
      parse: (raw) => {
        const res = parseRunnableAppHtml(raw);
        if (!res.ok) throw new Error(res.error);
      },
    },
    { category: 'study_session', parse: (raw) => { parseSessionRunnableApp(raw); } },
    { category: 'study_adventure', parse: (raw) => { parseAdventureRunnableApp(raw); } },
    { category: 'independent', parse: (raw) => { parseIndependentRunnableApp(raw); } },
  ];

  // 4x4 matrix
  for (const parser of parsers) {
    for (const sample of samples) {
      if (parser.category === sample.category) {
        assert.doesNotThrow(() => parser.parse(sample.html), `${parser.category} accepts own artifact`);
      } else {
        assert.throws(
          () => parser.parse(sample.html),
          sample.label,
          `${parser.category} rejects ${sample.category} with explicit category message`
        );
      }
    }
  }

  // Raw JSON rejected across all 4 parsers
  const jsonPayload = JSON.stringify({ name: 'Not HTML', files: [] });
  for (const parser of parsers) {
    assert.throws(() => parser.parse(jsonPayload), /json/i, `${parser.category} rejects raw JSON`);
  }

  // Polyglot HTML combining markers from multiple categories rejected across all 4 parsers
  const polyglotStdAdv = standardHtml + '\n' + advHtml;
  const polyglotSessInd = sessionHtml + '\n' + indHtml;
  for (const parser of parsers) {
    assert.throws(() => parser.parse(polyglotStdAdv), /mixed category metadata/i);
    assert.throws(() => parser.parse(polyglotSessInd), /mixed category metadata/i);
  }
});
