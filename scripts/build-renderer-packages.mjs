// Build tools only. Do not import an engine into the host PWA or the IDE.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

import { COMPACT_PLAYCANVAS_EXPORTS, COMPACT_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_PATH, LOCAL_PLAYCANVAS_VERSION } from '../src/engine/runtime/playCanvasPackage.js';

const root = fileURLToPath(new URL('../', import.meta.url));
export const COMPACT_PLAYCANVAS_ASSET_PATH = COMPACT_PLAYCANVAS_PATH.slice(1);
export const PLAYCANVAS_ASSET_PATH = LOCAL_PLAYCANVAS_PATH.slice(1);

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

export function buildCompactPlayCanvasBundle() {
  return rendererBundle('playcanvas', LOCAL_PLAYCANVAS_VERSION, 'StudyVersePlayCanvasCore',
    "export { " + COMPACT_PLAYCANVAS_EXPORTS.join(', ') + " } from 'playcanvas';");
}

export async function buildLocalPlayCanvasBundle() {
  // Derive the public exports at build time. Avoid a second runtime namespace
  // or a hard-coded allowlist that would drop native extensions on upgrade.
  const names = Object.keys(await import('playcanvas')).filter(name => name !== 'Application');
  return rendererBundle('playcanvas', LOCAL_PLAYCANVAS_VERSION, 'StudyVersePlayCanvasModule',
    "export { " + names.join(', ') + " } from 'playcanvas';");
}
