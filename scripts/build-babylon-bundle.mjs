// Build-time Babylon.js core bundle including all WebGL 2 essentials and symbols
// imported by pinned @babylonjs/{loaders,gui,materials} addons.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = resolve(root, 'node_modules/@babylonjs/core');
export const BABYLON_ASSET_PATH = 'assets/studyverse-babylon-9.32.0.js';

function collectAddonCoreRequirements() {
  const namedExports = new Map();
  const sideEffects = new Set();

  function scan(scanDir) {
    if (!existsSync(scanDir)) return;
    for (const ent of readdirSync(scanDir, { withFileTypes: true })) {
      const full = join(scanDir, ent.name);
      if (ent.isDirectory()) {
        scan(full);
      } else if (ent.name.endsWith('.js')) {
        const text = readFileSync(full, 'utf8');
        const re =
          /import\s+(?:(\*\s+as\s+[A-Za-z0-9_$]+|\{[^}]+\}|[A-Za-z0-9_$]+)\s+from\s+)?['"](@babylonjs\/core[^'"]*)['"]/g;
        let m;
        while ((m = re.exec(text)) !== null) {
          const mod = m[2];
          if (!m[1]) {
            sideEffects.add(mod);
          } else if (m[1].startsWith('{')) {
            for (const part of m[1].slice(1, -1).split(',')) {
              const name = part.trim().split(/\s+as\s+/)[0].trim();
              if (name && !namedExports.has(name)) {
                namedExports.set(name, mod);
              }
            }
          }
        }
      }
    }
  }

  for (const pkg of ['@babylonjs/loaders', '@babylonjs/gui', '@babylonjs/materials']) {
    scan(resolve(root, 'node_modules', pkg));
  }

  return { namedExports, sideEffects };
}

export function getBabylonCoreSurfaceNames() {
  const { namedExports } = collectAddonCoreRequirements();
  const names = new Set([
    'Engine',
    'NullEngine',
    'WebGPUEngine',
    'Scene',
    'FreeCamera',
    'UniversalCamera',
    'ArcRotateCamera',
    'FollowCamera',
    'TargetCamera',
    'Vector2',
    'Vector3',
    'Vector4',
    'Matrix',
    'Quaternion',
    'TmpVectors',
    'Color3',
    'Color4',
    'Axis',
    'Space',
    'Scalar',
    'Angle',
    'Plane',
    'Viewport',
    'HemisphericLight',
    'DirectionalLight',
    'PointLight',
    'SpotLight',
    'ShadowGenerator',
    'StandardMaterial',
    'PBRMaterial',
    'PBRMetallicRoughnessMaterial',
    'MultiMaterial',
    'Texture',
    'DynamicTexture',
    'RawTexture',
    'CubeTexture',
    'HDRCubeTexture',
    'CreatePlane',
    'CreateBox',
    'CreateSphere',
    'CreateCylinder',
    'CreateGround',
    'CreateTorus',
    'CreateLines',
    'Mesh',
    'MeshBuilder',
    'TransformNode',
    'Bone',
    'Skeleton',
    'Animation',
    'AnimationGroup',
    'VertexData',
    'AssetContainer',
    'ParticleSystem',
    'ActionManager',
    'ExecuteCodeAction',
    'PointerEventTypes',
    'KeyboardEventTypes',
    'PickingInfo',
    'Ray',
    'GlowLayer',
    'HighlightLayer',
    'DefaultRenderingPipeline',
    'Sprite',
    'SpriteManager',
    'SceneLoader',
    'Tools',
    ...namedExports.keys(),
  ]);
  return Array.from(names).sort();
}

export async function buildLocalBabylonBundle() {
  const metadata = JSON.parse(readFileSync(resolve(dir, 'package.json'), 'utf8'));
  if (metadata.version !== '9.32.0' || metadata.license !== 'Apache-2.0') {
    throw Error('Unexpected Babylon.js package.');
  }
  const licenseNames = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license.md', 'license.txt'];
  const licensePath = licenseNames.map((n) => resolve(dir, n)).find((p) => existsSync(p));
  if (!licensePath) throw Error('Babylon.js license missing.');
  const noticeNames = ['NOTICE', 'NOTICE.md', 'NOTICE.txt'];
  const legal = [
    readFileSync(licensePath, 'utf8'),
    ...noticeNames
      .map((n) => resolve(dir, n))
      .filter((p) => existsSync(p))
      .map((p) => readFileSync(p, 'utf8')),
  ].join('\n');
  if (legal.includes('*/')) throw Error('Unexpected license comment delimiter.');

  const { namedExports, sideEffects } = collectAddonCoreRequirements();
  const curated = [
    "export { Engine } from '@babylonjs/core/Engines/engine.js';",
    "export { NullEngine } from '@babylonjs/core/Engines/nullEngine.js';",
    "export { WebGPUEngine } from '@babylonjs/core/Engines/webgpuEngine.js';",
    "export { Scene } from '@babylonjs/core/scene.js';",
    "export { FreeCamera } from '@babylonjs/core/Cameras/freeCamera.js';",
    "export { UniversalCamera } from '@babylonjs/core/Cameras/universalCamera.js';",
    "export { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera.js';",
    "export { FollowCamera } from '@babylonjs/core/Cameras/followCamera.js';",
    "export { TargetCamera } from '@babylonjs/core/Cameras/targetCamera.js';",
    "export { Vector2, Vector3, Vector4, Matrix, Quaternion, TmpVectors } from '@babylonjs/core/Maths/math.vector.js';",
    "export { Color3, Color4 } from '@babylonjs/core/Maths/math.color.js';",
    "export { Axis, Space } from '@babylonjs/core/Maths/math.axis.js';",
    "export { Scalar } from '@babylonjs/core/Maths/math.scalar.js';",
    "export { Angle, Plane, Viewport } from '@babylonjs/core/Maths/math.js';",
    "export { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight.js';",
    "export { DirectionalLight } from '@babylonjs/core/Lights/directionalLight.js';",
    "export { PointLight } from '@babylonjs/core/Lights/pointLight.js';",
    "export { SpotLight } from '@babylonjs/core/Lights/spotLight.js';",
    "export { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator.js';",
    "export { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial.js';",
    "export { PBRMaterial } from '@babylonjs/core/Materials/PBR/pbrMaterial.js';",
    "export { PBRMetallicRoughnessMaterial } from '@babylonjs/core/Materials/PBR/pbrMetallicRoughnessMaterial.js';",
    "export { MultiMaterial } from '@babylonjs/core/Materials/multiMaterial.js';",
    "export { Texture } from '@babylonjs/core/Materials/Textures/texture.js';",
    "export { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture.js';",
    "export { RawTexture } from '@babylonjs/core/Materials/Textures/rawTexture.js';",
    "export { CubeTexture } from '@babylonjs/core/Materials/Textures/cubeTexture.js';",
    "export { HDRCubeTexture } from '@babylonjs/core/Materials/Textures/hdrCubeTexture.js';",
    "export { CreatePlane } from '@babylonjs/core/Meshes/Builders/planeBuilder.js';",
    "export { CreateBox } from '@babylonjs/core/Meshes/Builders/boxBuilder.js';",
    "export { CreateSphere } from '@babylonjs/core/Meshes/Builders/sphereBuilder.js';",
    "export { CreateCylinder } from '@babylonjs/core/Meshes/Builders/cylinderBuilder.js';",
    "export { CreateGround } from '@babylonjs/core/Meshes/Builders/groundBuilder.js';",
    "export { CreateTorus } from '@babylonjs/core/Meshes/Builders/torusBuilder.js';",
    "export { CreateLines } from '@babylonjs/core/Meshes/Builders/linesBuilder.js';",
    "export { Mesh } from '@babylonjs/core/Meshes/mesh.js';",
    "export { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder.js';",
    "export { TransformNode } from '@babylonjs/core/Meshes/transformNode.js';",
    "export { Bone } from '@babylonjs/core/Bones/bone.js';",
    "export { Skeleton } from '@babylonjs/core/Bones/skeleton.js';",
    "export { Animation } from '@babylonjs/core/Animations/animation.js';",
    "export { AnimationGroup } from '@babylonjs/core/Animations/animationGroup.js';",
    "export { VertexData } from '@babylonjs/core/Meshes/mesh.vertexData.js';",
    "export { AssetContainer } from '@babylonjs/core/assetContainer.js';",
    "export { ParticleSystem } from '@babylonjs/core/Particles/particleSystem.js';",
    "export { ActionManager } from '@babylonjs/core/Actions/actionManager.js';",
    "export { ExecuteCodeAction } from '@babylonjs/core/Actions/directActions.js';",
    "export { PointerEventTypes } from '@babylonjs/core/Events/pointerEvents.js';",
    "export { KeyboardEventTypes } from '@babylonjs/core/Events/keyboardEvents.js';",
    "export { PickingInfo } from '@babylonjs/core/Collisions/pickingInfo.js';",
    "export { Ray } from '@babylonjs/core/Culling/ray.js';",
    "export { GlowLayer } from '@babylonjs/core/Layers/glowLayer.js';",
    "export { HighlightLayer } from '@babylonjs/core/Layers/highlightLayer.js';",
    "export { DefaultRenderingPipeline } from '@babylonjs/core/PostProcesses/RenderPipeline/Pipelines/defaultRenderingPipeline.js';",
    "export { Sprite } from '@babylonjs/core/Sprites/sprite.js';",
    "export { SpriteManager } from '@babylonjs/core/Sprites/spriteManager.js';",
    "export { SceneLoader } from '@babylonjs/core/Loading/sceneLoader.js';",
    "export { Tools } from '@babylonjs/core/Misc/tools.js';",
    "import '@babylonjs/core/Shaders/default.vertex.js';",
    "import '@babylonjs/core/Shaders/default.fragment.js';",
    "import '@babylonjs/core/Collisions/collisionCoordinator.js';",
  ];

  const alreadyExported = new Set();
  for (const line of curated) {
    const m = line.match(/^export\s+\{([^}]+)\}/);
    if (m) m[1].split(',').forEach((s) => alreadyExported.add(s.trim()));
  }
  for (const [name, mod] of namedExports) {
    if (!alreadyExported.has(name)) {
      curated.push(`export { ${name} } from '${mod}';`);
      alreadyExported.add(name);
    }
  }
  for (const se of sideEffects) {
    curated.push(`import '${se}';`);
  }

  const result = await build({
    stdin: { contents: curated.join('\n'), resolveDir: root, loader: 'js' },
    bundle: true,
    platform: 'browser',
    format: 'iife',
    globalName: 'StudyVerseBabylonModule',
    target: 'es2022',
    minify: true,
    write: false,
    legalComments: 'inline',
    supported: { 'inline-script': false },
    banner: { js: '/*\n' + legal + '\n*/' },
    metafile: true,
  });
  const code = result.outputFiles[0].text;
  const bytes = Buffer.byteLength(code, 'utf8');
  console.log(
    'Local Babylon.js ' +
      metadata.version +
      ': ' +
      bytes +
      ' inline bytes; ' +
      alreadyExported.size +
      ' exports; ' +
      Object.keys(result.metafile.inputs).length +
      ' bundle inputs.'
  );
  if (
    !bytes ||
    bytes > 6 * 1024 * 1024 ||
    /<\/script/i.test(code) ||
    /<!--STUDYVERSE_/.test(code)
  ) {
    throw Error('Unsafe or oversized Babylon.js bundle.');
  }
  return code;
}
