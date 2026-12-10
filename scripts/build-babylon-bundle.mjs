// Build-time Babylon.js core bundle including all WebGL 2 essentials and symbols
// imported by pinned @babylonjs/{loaders,gui,materials} addons.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const dir = resolve(root, 'node_modules/@babylonjs/core');
export const BABYLON_ASSET_PATH = 'assets/studyverse-babylon-9.32.0.js';

// Keep the exact core module path, not only the symbol name. Different Babylon
// modules can export identically named classes or constants.
export function collectAddonCoreRequirements() {
  const modules = new Map();
  const requireModule = path => {
    let req = modules.get(path);
    if (!req) { req = { names: new Set(), namespace: false }; modules.set(path, req); }
    return req;
  };
  function collectClause(path, clause) {
    const req = requireModule(path);
    if (!clause) return; // side-effect imports still execute in the shared core
    clause = clause.trim();
    if (clause.startsWith('*')) { req.namespace = true; return; }
    const named = clause.match(/\{([^}]+)\}/);
    if (named) {
      for (const part of named[1].split(',')) {
        const name = part.trim().split(/\s+as\s+/)[0].trim();
        if (!name) continue;
        if (!/^[A-Za-z_$][\w$]*$/.test(name)) throw Error('Unsupported Babylon core import: '+name+' from '+path);
        req.names.add(name);
      }
    }
    const first = clause.split(/[,{\s]/)[0];
    if (first && /^[A-Za-z_$][\w$]*$/.test(first)) req.names.add('default');
    if (/\*\s+as\s+/.test(clause)) req.namespace = true;
  }
  function scan(scanDir) {
    if (!existsSync(scanDir)) return;
    for (const ent of readdirSync(scanDir, { withFileTypes: true })) {
      const full = join(scanDir, ent.name);
      if (ent.isDirectory()) scan(full);
      else if (ent.name.endsWith('.js')) {
        const source = readFileSync(full, 'utf8');
        const staticImports = /\bimport\s+(?:(\*\s+as\s+[\w$]+|\{[^}]*\}|[\w$]+(?:\s*,\s*(?:\{[^}]*\}|\*\s+as\s+[\w$]+))?)\s+from\s+)?['"](@babylonjs\/core(?:\/[^'"]*)?)['"]/g;
        const reexports = /\bexport\s+(\*?(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+['"](@babylonjs\/core(?:\/[^'"]*)?)['"]/g;
        const dynamic = /\bimport\s*\(\s*['"](@babylonjs\/core(?:\/[^'"]*)?)['"]\s*\)/g;
        for (const m of source.matchAll(staticImports)) collectClause(m[2], m[1]);
        for (const m of source.matchAll(reexports)) collectClause(m[2], m[1]);
        for (const m of source.matchAll(dynamic)) requireModule(m[1]).namespace = true;
      }
    }
  }
  for (const pkg of ['@babylonjs/loaders', '@babylonjs/gui', '@babylonjs/materials']) {
    const path=resolve(root,'node_modules',pkg);
    if(!existsSync(path))throw Error('Missing pinned Babylon addon package: '+pkg);
    scan(path);
  }
  return modules;
}

function emitCoreModuleBridge(modules) {
  const imports=[],entries=[];
  let index=0;
  for (const [path, req] of [...modules].sort(([a],[b])=>a.localeCompare(b))) {
    const id='__svCore'+index++;
    const spec=JSON.stringify(path);
    if(req.namespace){
      imports.push('import * as '+id+' from '+spec+';');
      entries.push(spec+':Object.freeze({...'+id+',__esModule:true})');
    }else if(req.names.size){
      const fields=[],bindings=[];
      let field=0;
      for(const name of [...req.names].sort()){
        const local=id+'_'+field++;
        bindings.push(name+' as '+local);fields.push(JSON.stringify(name)+':'+local);
      }
      imports.push('import { '+bindings.join(', ')+' } from '+spec+';');
      entries.push(spec+':Object.freeze({__esModule:true,'+fields.join(',')+'})');
    }else{
      imports.push('import '+spec+';');
      entries.push(spec+':Object.freeze({__esModule:true})');
    }
  }
  return [...imports,'export const __studyverseCoreModules=Object.freeze({'+entries.join(',')+'});'];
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

  const addonCoreModules = collectAddonCoreRequirements();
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

  curated.push(...emitCoreModuleBridge(addonCoreModules));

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
      addonCoreModules.size +
      ' shared core module paths; ' +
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
