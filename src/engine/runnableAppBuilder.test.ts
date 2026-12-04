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
