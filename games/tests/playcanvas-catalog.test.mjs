import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const categories = {
  'standard-study-games': 'standard_study',
  'study-session-games': 'study_session',
};

for (const [folder, type] of Object.entries(categories)) {
  test(folder + ' contains self-contained PlayCanvas projects', () => {
    const root = fileURLToPath(new URL('../' + folder, import.meta.url));
    const games = readdirSync(root, { withFileTypes: true }).filter(entry => entry.isDirectory());
    assert.ok(games.length > 0);
    for (const { name } of games) {
      const game = join(root, name);
      const manifest = JSON.parse(readFileSync(join(game, 'studyverse.game.json'), 'utf8'));
      assert.equal(manifest.game_type, type, game);
      assert.ok(readFileSync(join(game, manifest.entry_file), 'utf8').trim(), game);
      const files = readdirSync(game, { recursive: true });
      const scripts = files.filter(path => path.endsWith('.js'))
        .map(path => readFileSync(join(game, path), 'utf8')).join('\n');
      assert.match(scripts, /\bfrom\s*['"]playcanvas['"]/, game);
      assert.equal(scripts.match(/\bnew AppBase\(/g)?.length,1,game);
      assert.equal(scripts.match(/\bapp\.init\(/g)?.length,1,game);
      assert.equal(scripts.match(/\bregisterPlayCanvasApp\(app\)/g)?.length,1,game);
      assert.doesNotMatch(scripts,/\bApplication\b|createAnimationScheduler|import\s+\*.*from ['"]studyverse\/sdk['"]/,game);
      assert.equal(scripts.match(/\bapp\.start\s*\(/g)?.length,1,game);
      assert.match(scripts,/\.start\(\s*(?:\w+\.)?app\s*\)/,game);
      assert.match(scripts,/observeViewport\(app,/,game);
      assert.match(scripts,/attachContextLossHandler\(app,/,game);
      assert.match(scripts,/app\.renderNextFrame\s*=\s*true/,game);
      assert.doesNotMatch(scripts,/\bapp\.(?:render|update|setCanvasResolution)\s*\(/,game);
      assert.doesNotMatch(scripts,/\b(?:requestAnimationFrame|cancelAnimationFrame|AudioContext|webkitAudioContext|createBufferSource)\b/,game);
      if(files.some(path=>path.endsWith('.glb')))assert.match(scripts,/\.loadModel\(app,/,game);
      assert.doesNotMatch(scripts, /\.getContext\s*\(\s*['"](?:2d|webgl2?|experimental-webgl|webgpu)['"]/, game);
      assert.doesNotMatch(scripts, /\.(?:drawArrays|drawElements)(?:Instanced)?\s*\(/, game);
    }
  });
}
