// Host build-time bundler for pinned offline engines, addons, physics, and audio packages.
// Never imported into the guest or app shell directly.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));

export const MATTER_ASSET_PATH = 'assets/studyverse-matter-0.20.0.js';
export const HOWLER_ASSET_PATH = 'assets/studyverse-howler-2.2.4.js';
export const RAPIER2D_ASSET_PATH = 'assets/studyverse-rapier2d-0.21.0.js';
export const RAPIER3D_ASSET_PATH = 'assets/studyverse-rapier3d-0.21.0.js';

function loadPackageLegal(packageName, expectedVersion, expectedLicense) {
  const pkgDir = resolve(root, 'node_modules', packageName);
  const metadata = JSON.parse(readFileSync(resolve(pkgDir, 'package.json'), 'utf8'));
  if (metadata.version !== expectedVersion || metadata.license !== expectedLicense) {
    throw Error(`Unexpected ${packageName} package (${metadata.version}, ${metadata.license}).`);
  }
  const licenseNames = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license.md', 'license.txt'];
  const licensePath = licenseNames.map((n) => resolve(pkgDir, n)).find((p) => existsSync(p));
  if (!licensePath) {
    throw Error(`License file missing for ${packageName}.`);
  }
  const noticeNames = ['NOTICE', 'NOTICE.md', 'NOTICE.txt'];
  const legal = [
    readFileSync(licensePath, 'utf8'),
    ...noticeNames
      .map((n) => resolve(pkgDir, n))
      .filter((p) => existsSync(p))
      .map((p) => readFileSync(p, 'utf8')),
  ].join('\n');
  if (legal.includes('*/')) {
    throw Error(`Unexpected license comment delimiter in ${packageName}.`);
  }
  return legal;
}

async function buildBundle({
  packageName,
  version,
  license,
  contents,
  globalName,
  maxBytes,
}) {
  const legal = loadPackageLegal(packageName, version, license);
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
    banner: { js: `/*\n${legal}\n*/` },
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (!bytes || bytes > maxBytes || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error(`Unsafe or oversized bundle for ${packageName}: ${bytes} bytes.`);
  }
  console.log(`Local ${packageName} ${version}: ${bytes} bytes.`);
  return code;
}

export function buildLocalMatterBundle() {
  return buildBundle({
    packageName: 'matter-js',
    version: '0.20.0',
    license: 'MIT',
    contents: [
      "import Matter from 'matter-js';",
      'export const { Engine, World, Composite, Bodies, Body, Constraint, Events, Vector, Runner, Query } = Matter;',
      'export default Matter;',
    ].join('\n'),
    globalName: 'StudyVerseMatterModule',
    maxBytes: 512 * 1024,
  });
}

export function buildLocalHowlerBundle() {
  return buildBundle({
    packageName: 'howler',
    version: '2.2.4',
    license: 'MIT',
    contents: [
      "import { Howl, Howler } from 'howler';",
      'export { Howl, Howler };',
      'export default { Howl, Howler };',
    ].join('\n'),
    globalName: 'StudyVerseHowlerModule',
    maxBytes: 256 * 1024,
  });
}

export function buildLocalRapier2dBundle() {
  return buildBundle({
    packageName: '@dimforge/rapier2d-compat',
    version: '0.21.0',
    license: 'Apache-2.0',
    contents: [
      "import RAPIER from '@dimforge/rapier2d-compat';",
      "export * from '@dimforge/rapier2d-compat';",
      'export default RAPIER;',
    ].join('\n'),
    globalName: 'StudyVerseRapier2DModule',
    maxBytes: 6 * 1024 * 1024,
  });
}

export function buildLocalRapier3dBundle() {
  return buildBundle({
    packageName: '@dimforge/rapier3d-compat',
    version: '0.21.0',
    license: 'Apache-2.0',
    contents: [
      "import RAPIER from '@dimforge/rapier3d-compat';",
      "export * from '@dimforge/rapier3d-compat';",
      'export default RAPIER;',
    ].join('\n'),
    globalName: 'StudyVerseRapier3DModule',
    maxBytes: 7 * 1024 * 1024,
  });
}
