// Host-only build tooling for pinned Three.js core and curated addons.
// Never imported into the guest or app shell directly.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { build } from 'esbuild';

export const THREE_ASSET_PATH = 'assets/studyverse-three-0.183.2.js';
export const THREE_ADDONS_ASSET_PATH = 'assets/studyverse-three-addons-0.183.2.js';

const require = createRequire(import.meta.url);

function loadThreeLicense() {
  const entry = require.resolve('three');
  const packageDir = resolve(dirname(entry), '..');
  const metadata = JSON.parse(readFileSync(resolve(packageDir, 'package.json'), 'utf8'));
  if (metadata.version !== '0.183.2' || metadata.license !== 'MIT') {
    throw Error('Unexpected Three.js package.');
  }
  const license = readFileSync(resolve(packageDir, 'LICENSE'), 'utf8');
  if (license.includes('*/')) {
    throw Error('Unexpected Three.js license delimiter.');
  }
  return { packageDir, license };
}

export async function buildLocalThreeBundle() {
  const { packageDir, license } = loadThreeLicense();
  const result = await build({
    stdin: {
      contents: "export * from 'three';",
      resolveDir: packageDir,
      loader: 'js',
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'StudyVerseThreeModule',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
    supported: { 'inline-script': false },
    banner: { js: '/*\n' + license + '\n*/' },
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (!bytes || bytes > 2048 * 1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error('Unsafe or oversized Three.js bundle.');
  }
  return code;
}

export async function buildLocalThreeAddonsBundle() {
  const { packageDir, license } = loadThreeLicense();
  const contents = [
    "import { OrbitControls } from 'three/addons/controls/OrbitControls.js';",
    "import { PointerLockControls } from 'three/addons/controls/PointerLockControls.js';",
    "import { MapControls } from 'three/addons/controls/MapControls.js';",
    "import { DragControls } from 'three/addons/controls/DragControls.js';",
    "import { FlyControls } from 'three/addons/controls/FlyControls.js';",
    "import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';",
    "import { OBJLoader } from 'three/addons/loaders/OBJLoader.js';",
    "import { STLLoader } from 'three/addons/loaders/STLLoader.js';",
    "import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';",
    "import { RGBELoader } from 'three/addons/loaders/RGBELoader.js';",
    "import { SVGLoader } from 'three/addons/loaders/SVGLoader.js';",
    "import { FontLoader } from 'three/addons/loaders/FontLoader.js';",
    "import { DDSLoader } from 'three/addons/loaders/DDSLoader.js';",
    "import { MTLLoader } from 'three/addons/loaders/MTLLoader.js';",
    "import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';",
    "import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';",
    "import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';",
    "import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';",
    "import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';",
    "import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';",
    "import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';",
    "import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';",
    "import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';",
    'export {',
    '  OrbitControls,',
    '  PointerLockControls,',
    '  MapControls,',
    '  DragControls,',
    '  FlyControls,',
    '  GLTFLoader,',
    '  OBJLoader,',
    '  STLLoader,',
    '  HDRLoader,',
    '  RGBELoader,',
    '  SVGLoader,',
    '  FontLoader,',
    '  DDSLoader,',
    '  MTLLoader,',
    '  RoomEnvironment,',
    '  TextGeometry,',
    '  BufferGeometryUtils,',
    '  SkeletonUtils,',
    '  EffectComposer,',
    '  RenderPass,',
    '  UnrealBloomPass,',
    '  OutputPass,',
    '  ShaderPass,',
    '};',
  ].join('\n');

  const result = await build({
    stdin: {
      contents,
      resolveDir: packageDir,
      loader: 'js',
    },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'StudyVerseThreeAddonsModule',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
    supported: { 'inline-script': false },
    banner: { js: '/*\n' + license + '\n*/' },
    plugins: [
      {
        name: 'studyverse-three-core-external',
        setup(b) {
          b.onResolve({ filter: /^three$/ }, () => ({
            path: 'three',
            namespace: 'studyverse-three-global',
          }));
          b.onLoad({ filter: /.*/, namespace: 'studyverse-three-global' }, () => ({
            contents: 'module.exports = globalThis.StudyVerseThreeModule;',
            loader: 'js',
          }));
        },
      },
    ],
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  if (!bytes || bytes > 1536 * 1024 || /<\/script/i.test(code) || /<!--STUDYVERSE_/.test(code)) {
    throw Error('Unsafe or oversized Three.js addons bundle.');
  }
  return code;
}
