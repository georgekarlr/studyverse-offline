// Build tools only. Do not import an engine into the host PWA or the IDE.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
export const PLAYCANVAS_ASSET_PATH = 'assets/studyverse-playcanvas-2.10.0.js';
export const THREE_WEBGPU_ASSET_PATH = 'assets/studyverse-three-webgpu-0.183.2.js';

// PlayCanvas serializes this function into a standalone browser worker. Keep
// its port local to that scope so it never references a Node or bundler shim.
const playCanvasBrowserWorker = {
  name: 'playcanvas-browser-worker',
  setup(builder) {
    builder.onLoad({ filter: /[/\\]gsplat-sort-worker\.js$/ }, ({ path }) => {
      const source = readFileSync(path, 'utf8');
      const contents = source.replace(/require\(['"]node:worker_threads['"]\)\.parentPort/g, 'self');
      if (contents.includes('node:worker_threads')) throw Error('Unexpected PlayCanvas worker port.');
      return { contents, loader: 'js' };
    });
  },
};

async function rendererBundle(name, version, globalName, contents) {
  const dir = resolve(root, 'node_modules', name);
  const pkg = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
  if (pkg.name !== name || pkg.version !== version || pkg.license !== 'MIT') {
    throw Error(`Unexpected offline renderer package: ${name}.`);
  }
  const license = readFileSync(resolve(dir, 'LICENSE'), 'utf8');
  if (!license.trim() || license.includes('*/')) throw Error(`Invalid ${name} license.`);
  const result = await build({
    stdin: { contents, resolveDir: root, loader: 'js' },
    bundle: true,
    platform: 'browser',
    plugins: name === 'playcanvas' ? [playCanvasBrowserWorker] : [],
    format: 'iife',
    globalName,
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
    supported: { 'inline-script': false },
    banner: { js: `/*\n${license}\n*/` },
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (!bytes || bytes > 4 * 1024 * 1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error(`Unsafe or oversized renderer bundle: ${globalName} (${bytes} bytes).`);
  }
  return code;
}

export function buildLocalPlayCanvasBundle() {
  return rendererBundle('playcanvas', '2.10.0', 'StudyVersePlayCanvasModule', "export * from 'playcanvas';");
}

export function buildLocalThreeWebGpuBundle() {
  // A single module graph shares Three.Core classes across both renderers.
  // The ordinary WebGL-only build remains unchanged for existing projects.
  return rendererBundle('three', '0.183.2', 'StudyVerseThreeWebGpuModule',
    "export * from 'three'; export { WebGPURenderer } from 'three/webgpu';");
}
