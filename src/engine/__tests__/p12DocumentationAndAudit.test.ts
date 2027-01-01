import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildAdventureGameAiPrompt,
  buildIndependentGameAiPrompt,
  buildSessionGameAiPrompt,
  buildStudyVerseAiPrompt,
} from '../aiPromptGuide';
import { ACTIVE_STUDY_ITEM_TYPES } from '../../types/study';
import { buildGameRenderingPrompt, gameVisuals } from '../runtime/gameRenderingPrompt';
import { GAME_FRAMEWORKS, getFrameworkInfo } from '../frameworkCompiler';
import { listRegisteredPackages } from '../runtime/universal/packageRegistry';
import { UNIVERSAL_SDK_SERVICES } from '../runtime/universal/universalSdkContract';
import { getUniversalAssetCapabilities } from '../runtime/assets/assetFormatRegistry';

const ROOT = process.cwd();

function readSource(relPath: string): string {
  return fs.readFileSync(path.resolve(ROOT, relPath), 'utf8');
}

function walkSourceFiles(dirRel: string): string[] {
  const results: string[] = [];
  const abs = path.resolve(ROOT, dirRel);
  for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue;
    const childRel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkSourceFiles(childRel));
    } else if (/\.[cm]?[jt]sx?$/.test(entry.name) && !/\.test\.[cm]?[jt]sx?$/.test(entry.name)) {
      results.push(childRel);
    }
  }
  return results;
}

test('P12.01 & P12.02: AI Prompt Guide dynamically pulls live packages, SDK services, and formats across all four categories', () => {
  const registeredPkgs = listRegisteredPackages();
  const assetCaps = getUniversalAssetCapabilities();
  assert.deepEqual(registeredPkgs.map(pkg => pkg.name).sort(), ['playcanvas', 'studyverse/sdk']);
  assert.ok(assetCaps.length >= 25);

  const standardVanilla = buildStudyVerseAiPrompt({
    framework: 'vanilla',
    supportedType: 'multiple_choice',
    profile: 'framework',
    gameConcept: 'Orbital Beacon Defense',
  });
  const standardHtml = buildStudyVerseAiPrompt({
    framework: 'vanilla',
    supportedType: 'flashcard',
    profile: 'html_module',
    gameConcept: 'Memory Lantern Hall',
  });
  const sessionPrompt = buildSessionGameAiPrompt({
    framework: 'vanilla',
    gameConcept: 'Boss Citadel Duel',
  });
  const adventurePrompt = buildAdventureGameAiPrompt({
    framework: 'vanilla',
    supportedTypes: ['ordering'],
    stateVersion: 2,
    gameConcept: 'Whispering Ruins RPG',
  });
  const independentPrompt = buildIndependentGameAiPrompt({
    framework: 'vanilla',
    stateVersion: 3,
    gameConcept: 'Nebula Drift Racer',
  });

  for (const prompt of [standardVanilla, sessionPrompt, adventurePrompt, independentPrompt]) {
    for (const pkg of registeredPkgs) {
      assert.equal(
        prompt.includes(`${pkg.name}@${pkg.version}`),
        true,
        `Expected package ${pkg.name}@${pkg.version} in capability-driven prompt`,
      );
    }
    for (const svc of UNIVERSAL_SDK_SERVICES) {
      assert.equal(prompt.includes(svc.name), true, `Expected SDK service ${svc.name} in prompt`);
    }
    for (const ext of ['.png', '.glb', '.gltf', '.obj', '.ogg', '.woff2', '.glsl', '.wasm']) {
      assert.equal(prompt.includes(ext), true, `Expected validated extension ${ext} in prompt`);
    }
    assert.doesNotMatch(prompt, /@studyverse\/decoders|matter-js|rapier[23]d|createPhysicsSleep/i);
    assert.match(prompt, /StudyVerseAssets\.loadTexture\(app/);
    assert.equal(prompt.includes('window.StudyVerseAssets'), true);
    assert.equal(prompt.includes('studyverse.game.json'), true);
    assert.equal(prompt.includes('.studyverse-package.zip'), true);
    assert.equal(prompt.includes('Browser quota does not guarantee unlimited RAM/GPU VRAM'), true);
  }

  assert.equal(standardHtml.includes('index.html'), true);
  assert.equal(standardHtml.includes('window.GameSDK.module.submitAnswer'), true);
  const manifestTypes = sessionPrompt.match(/"supported_types": (\[[^\]]+\])/)?.[1];
  assert.ok(manifestTypes);
  assert.deepEqual(JSON.parse(manifestTypes), ACTIVE_STUDY_ITEM_TYPES);
  for (const type of ACTIVE_STUDY_ITEM_TYPES) assert.ok(sessionPrompt.includes(`(${type})`));
  assert.equal(sessionPrompt.includes('requestDefeatReview'), true);
  assert.equal(sessionPrompt.includes('defeatPending'), true);
  assert.equal(adventurePrompt.includes('pendingReceipts'), true);
  assert.equal(adventurePrompt.includes('acknowledgeReceipt'), true);
  assert.equal(independentPrompt.includes('Strict study-free isolation'), true);
  assert.equal(independentPrompt.includes('allowSave === true'), true);

  for (const prompt of [standardVanilla, standardHtml, sessionPrompt, adventurePrompt, independentPrompt]) {
    assert.equal(/reactSandboxRuntime|sessionCanvasGuest|sessionElementGuest/i.test(prompt), false);
    assert.equal(/select one of the four frameworks|choose an engine checkbox/i.test(prompt), false);
  }
});

test('P12.01: AiPromptGuideModal drops framework selector controls and surfaces live capability summary', () => {
  const modalSource = readSource('src/components/ide/AiPromptGuideModal.tsx');
  assert.equal(modalSource.includes("const framework: GameFrameworkId = 'vanilla'"), true);
  assert.equal(modalSource.includes('listRegisteredPackages'), true);
  assert.equal(modalSource.includes('getUniversalAssetCapabilities'), true);
  assert.equal(/GameFrameworkPicker|setFramework\(/i.test(modalSource), false);
});

test('P12.03: ManualView reflects current Universal runtime, backups, ZIP packages, and retains unchanged study sections', () => {
  const manual = readSource('src/components/views/ManualView.tsx');
  // Unchanged core study sections preserved
  assert.equal(manual.includes("title: '1. Creating a Study Set'"), true);
  assert.equal(manual.includes("title: '2. Adding Each Study Item Type'"), true);
  assert.equal(manual.includes("title: '4. Configuring a Multi-Set Study Session'"), true);
  assert.equal(manual.includes("title: '6. How Grading, Progress & Continuity Work'"), true);
  assert.equal(manual.includes("title: '9. Using StudyVerse Offline & Updating the PWA'"), true);
  assert.ok(manual.includes('...marketplaceHelp'));
  assert.ok(manual.includes('If the access check fails, you can still edit your preparation.'));

  // Stale statements removed
  assert.equal(manual.includes('Standalone export remains unavailable'), false);
  assert.equal(manual.includes('the future streaming package format'), false);
  assert.equal(
    manual.includes('Adventure uses its own persistent contract, not Standard or Session code, portable packages, separate PNG assets or native 3D engines'),
    false,
  );
  assert.equal(manual.includes('GitHub push/pull still requires removing attachments'), false);

  // Accurate P05-P11 runtime capabilities documented
  assert.equal(manual.includes('29 validated file formats'), true);
  assert.equal(manual.includes('.studyverse-package.zip'), true);
  assert.equal(manual.includes('.studyverse-backup.zip'), true);
  assert.equal(manual.includes('Clean Up Unused Asset Cache'), true);
  assert.equal(manual.includes('4 MiB per asset'), true);
  assert.equal(manual.includes('Retry Offline Preparation'), true);
});

test('P12.04: No live runtime or UI imports of removed React/Canvas2D/WebComponents game adapters remain', () => {
  assert.equal(GAME_FRAMEWORKS.length, 1);
  assert.equal(GAME_FRAMEWORKS[0].id, 'vanilla');
  assert.equal(getFrameworkInfo('vanilla').id, 'vanilla');

  const files = walkSourceFiles('src');
  for (const rel of files) {
    const content = readSource(rel);
    assert.equal(
      content.includes('GameFrameworkPicker'),
      false,
      `Stale GameFrameworkPicker reference in ${rel}`,
    );
    assert.equal(
      /from\s+['"][^'"]*(reactSandboxRuntime|sessionCanvasGuest|sessionElementGuest)/.test(content),
      false,
      `Deleted game adapter import in ${rel}`,
    );
  }
});

test('All game visual profiles use PlayCanvas with accessible HTML controls', () => {
  for (const { value: visuals } of gameVisuals) {
    const prompt = buildGameRenderingPrompt({ visuals });
    assert.match(prompt, /AppBase with AppOptions.*registerPlayCanvasApp/);
    assert.doesNotMatch(prompt, /createPlayCanvasApp|standard-3d|lightweight-2d/);
    assert.match(prompt, /registerGameplayMotion.*animations:.*particles:.*sprites:/);
    assert.match(prompt, /isGameplayPaused.*update and postUpdate/);
    assert.doesNotMatch(prompt, /studyverse-ui/);
    assert.match(prompt, /app\.timeScale.*app\.maxDeltaTime/);
    assert.match(prompt, /inputEvents.*keydown.*mouseup.*input\(dt\).*simulate\(step, actions\)/);
    assert.match(prompt, /frustumCulling:true/);
    assert.match(prompt, /sounds:.*slots:/);
    assert.match(prompt, /shadow atlas.*antialias/);
    assert.match(prompt, /GPU allocation across presets/);
    assert.match(prompt, /every game scene and visual effect with PlayCanvas/);
    assert.match(prompt, /study questions and focusable answer elements in accessible HTML/);
    if (visuals === '2d') assert.match(prompt, /orthographic PlayCanvas camera/);
    if (visuals === '3d' || visuals === 'wasm3d') {
      assert.match(prompt, /render-ready meshes/);
      assert.match(prompt, /MeshInstance\.setInstancing/);
      assert.match(prompt, /OFFSCREENUPDATE_STATE/);
      assert.match(prompt, /worldToScreen/);
    }
  }
  const html = buildGameRenderingPrompt({ isHtmlEntry: true });
  assert.match(html, /JavaScript entry profile with PlayCanvas/);
  assert.doesNotMatch(html, /new pc\.Application|createPlayCanvasApp|registerGameplayMotion/);
});
