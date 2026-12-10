// Host build-time bundler for pinned offline engines, addons, physics, and audio packages.
// Never imported into the guest or app shell directly.
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { build } from 'esbuild';
import { collectAddonCoreRequirements } from './build-babylon-bundle.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

export const BABYLON_LOADERS_ASSET_PATH = 'assets/studyverse-babylon-loaders-9.32.0.js';
export const BABYLON_GUI_ASSET_PATH = 'assets/studyverse-babylon-gui-9.32.0.js';
export const BABYLON_MATERIALS_ASSET_PATH = 'assets/studyverse-babylon-materials-9.32.0.js';
export const PIXI_ASSET_PATH = 'assets/studyverse-pixi-8.23.0.js';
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

function createBabylonCoreProxyPlugin() {
  const coreModules = collectAddonCoreRequirements();
  return {
    name: 'studyverse-babylon-core-proxy',
    setup(b) {
      b.onResolve({ filter: /^@babylonjs\/core(\/.*)?$/ }, (args) => ({
        path: args.path,
        namespace: 'studyverse-babylon-core-global',
      }));
      b.onLoad({ filter: /.*/, namespace: 'studyverse-babylon-core-global' }, (args) => {
        if (!coreModules.has(args.path)) throw Error('Unregistered Babylon core peer module: '+args.path);
        const key=JSON.stringify(args.path);
        return {
          contents: 'var peer=globalThis.StudyVerseBabylonModule.__studyverseCoreModules['+key+'];if(!peer)throw Error("Missing Babylon core peer: "+'+key+');module.exports=peer;',
          loader: 'js',
        };
      });
    },
  };
}

async function buildBundle({
  packageName,
  version,
  license,
  contents,
  globalName,
  maxBytes,
  plugins = [],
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
    plugins,
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (!bytes || bytes > maxBytes || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error(`Unsafe or oversized bundle for ${packageName}: ${bytes} bytes.`);
  }
  console.log(`Local ${packageName} ${version}: ${bytes} bytes.`);
  return code;
}

export function buildLocalBabylonLoadersBundle() {
  return buildBundle({
    packageName: '@babylonjs/loaders',
    version: '9.32.0',
    license: 'Apache-2.0',
    contents: [
      "export { GLTFFileLoader } from '@babylonjs/loaders/glTF/index.js';",
      "export { OBJFileLoader } from '@babylonjs/loaders/OBJ/index.js';",
      "export { STLFileLoader } from '@babylonjs/loaders/STL/index.js';",
    ].join('\n'),
    globalName: 'StudyVerseBabylonLoadersModule',
    maxBytes: 4 * 1024 * 1024,
    plugins: [createBabylonCoreProxyPlugin()],
  });
}

export function buildLocalBabylonGuiBundle() {
  return buildBundle({
    packageName: '@babylonjs/gui',
    version: '9.32.0',
    license: 'Apache-2.0',
    contents: [
      'export {',
      '  AdvancedDynamicTexture,',
      '  Button,',
      '  TextBlock,',
      '  StackPanel,',
      '  Grid,',
      '  Control,',
      '  Container,',
      '  Rectangle,',
      '  Ellipse,',
      '  Image,',
      '  InputText,',
      '  Slider,',
      '  Checkbox,',
      '  RadioButton,',
      '  ScrollViewer,',
      '  Line,',
      '  ColorPicker,',
      '  DisplayGrid,',
      '  GUI3DManager,',
      '  Control3D,',
      '  Container3D,',
      '  Button3D,',
      '  HolographicButton,',
      '  StackPanel3D,',
      '  PlanePanel,',
      '  CylinderPanel,',
      '  SpherePanel,',
      "} from '@babylonjs/gui';",
    ].join('\n'),
    globalName: 'StudyVerseBabylonGuiModule',
    maxBytes: 3 * 1024 * 1024,
    plugins: [createBabylonCoreProxyPlugin()],
  });
}

export function buildLocalBabylonMaterialsBundle() {
  return buildBundle({
    packageName: '@babylonjs/materials',
    version: '9.32.0',
    license: 'Apache-2.0',
    contents: [
      'export {',
      '  GridMaterial,',
      '  WaterMaterial,',
      '  SkyMaterial,',
      '  CellMaterial,',
      '  GradientMaterial,',
      '  TerrainMaterial,',
      '  SimpleMaterial,',
      '  NormalMaterial,',
      '  ShadowOnlyMaterial,',
      '  MixMaterial,',
      '  FireMaterial,',
      '  LavaMaterial,',
      '  FurMaterial,',
      '  TriPlanarMaterial,',
      "} from '@babylonjs/materials';",
    ].join('\n'),
    globalName: 'StudyVerseBabylonMaterialsModule',
    maxBytes: 3 * 1024 * 1024,
    plugins: [createBabylonCoreProxyPlugin()],
  });
}

export function buildLocalPixiBundle() {
  // Include pixi.js/unsafe-eval before exports so PixiJS WebGL shader/UBO pipelines
  // operate cleanly inside opaque iframes without enabling CSP 'unsafe-eval'.
  return buildBundle({
    packageName: 'pixi.js',
    version: '8.23.0',
    license: 'MIT',
    contents: [
      "import 'pixi.js/unsafe-eval';",
      "export * from 'pixi.js';",
      "import * as _pixiNs from 'pixi.js';",
      'export default _pixiNs;',
    ].join('\n'),
    globalName: 'StudyVersePixiModule',
    maxBytes: 2 * 1024 * 1024,
  });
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
