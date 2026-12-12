import type {GameFrameworkId,GameModuleFile,GameModuleRecord,StudyItemType} from '../../types/study';
import {generateModuleStarterFiles,normalizeProjectFiles,projectUsesLocalThree,projectUsesLocalBabylon,validateProjectFiles} from '../multiFileBundler';
import {buildRunnableAppHtml,type BuildRunnableAppOptions} from '../runnableAppBuilder';
import {buildAssetRunnableAppHtml} from '../runnableTextureApp';
import type {PreparedCandidateAsset} from './assetPreflight';
import type {LocalEngineBundle} from './localEngineBundle';
import {loadRequiredPackageBundles,type PackageBundleId} from './localPackageBundles';
import {loadLocalThreeBundle,type LocalThreeBundle} from './localThreeBundle';
import {loadLocalBabylonBundle,type LocalBabylonBundle} from './localBabylonBundle';
import {resolveModuleGraph,type PackageDependencyLock,type ResolvedModuleGraph} from './universal/moduleGraphResolver';

export type LocalEngineId='three'|'babylon';
export type LocalEngineSelection=LocalEngineId|'mixed';
export interface LocalEngineSourceProject {framework:GameFrameworkId;files?:GameModuleFile[];entryFile?:string;sourceCode:string}
export interface LocalEngineBundles {
  threeBundle?:LocalThreeBundle;
  babylonBundle?:LocalBabylonBundle;
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
  requiredBundleIds?:readonly PackageBundleId[];
  requiresWasm?:boolean;
}
export const LOCAL_ENGINE_LABELS={three:'Three.js',babylon:'Babylon.js',mixed:'Mixed 3D engines'} as const;
export const MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES = 12 * 1024 * 1024;

const MAX_SOURCE_INSPECTION_CACHE = 24;

interface CachedSourceInspection {
  readonly normalized: ReturnType<typeof normalizeProjectFiles>;
  readonly graph: ResolvedModuleGraph;
  readonly engine: LocalEngineSelection | undefined;
  readonly allowThree: boolean;
  readonly allowBabylon: boolean;
  readonly hasValidationError: boolean;
}

const sourceInspectionCache = new Map<string, CachedSourceInspection>();

function computeSourceFingerprint(project: LocalEngineSourceProject): string {
  const files = project.files ?? [];
  const parts = [
    project.framework,
    project.entryFile ?? '',
    String(project.sourceCode.length),
    project.sourceCode,
    String(files.length),
  ];
  for (const file of files) {
    parts.push(`${file.path}\u0000${file.content.length}\u0000${file.content}`);
  }
  return parts.join('\u0001');
}

function getOrInspectSource(project: LocalEngineSourceProject): CachedSourceInspection {
  const key = computeSourceFingerprint(project);
  const existing = sourceInspectionCache.get(key);
  if (existing) {
    sourceInspectionCache.delete(key);
    sourceInspectionCache.set(key, existing);
    return existing;
  }
  const normalized = normalizeProjectFiles(project.framework, project.files, project.entryFile, project.sourceCode);
  const isHtmlEntry = normalized.entryFile.toLowerCase().endsWith('.html');
  const graph = resolveModuleGraph({
    entryFile: normalized.entryFile,
    files: normalized.files,
    allowThree: true,
    allowBabylon: true,
    allowBundledPackages: true,
    isHtmlEntry,
  });
  const three = projectUsesLocalThree(project);
  const babylon = projectUsesLocalBabylon(project);
  const engine: LocalEngineSelection | undefined =
    three && babylon ? 'mixed' : three ? 'three' : babylon ? 'babylon' : undefined;
  const allowThree = engine === 'three' || graph.requiredBundleIds.includes('three');
  const allowBabylon = engine === 'babylon' || graph.requiredBundleIds.includes('@babylonjs/core');
  const hasValidationError =
    (graph.requiredBundleIds.length > 0 || Boolean(engine)) &&
    project.framework === 'vanilla' &&
    normalized.entryFile.toLowerCase().endsWith('.js')
      ? validateProjectFiles(project.framework, normalized.files, normalized.entryFile, allowThree, allowBabylon, true).some(
          (d) => d.severity === 'error'
        )
      : false;
  const record: CachedSourceInspection = {
    normalized,
    graph,
    engine,
    allowThree,
    allowBabylon,
    hasValidationError,
  };
  sourceInspectionCache.set(key, record);
  while (sourceInspectionCache.size > MAX_SOURCE_INSPECTION_CACHE) {
    const oldest = sourceInspectionCache.keys().next().value;
    if (oldest === undefined) break;
    sourceInspectionCache.delete(oldest);
  }
  return record;
}

export function inspectLocalProjectDependencies(project:LocalEngineSourceProject):{engine:LocalEngineSelection|undefined;graph:ResolvedModuleGraph;lock:PackageDependencyLock;requiredBundleIds:readonly PackageBundleId[];requiresWasm:boolean}{
  const cached=getOrInspectSource(project);
  return {engine:cached.engine,graph:cached.graph,lock:cached.graph.lock,requiredBundleIds:cached.graph.requiredBundleIds,requiresWasm:cached.graph.requiresWasm};
}

export function projectRequiredBundleIds(project:LocalEngineSourceProject):PackageBundleId[]{
  return [...getOrInspectSource(project).graph.requiredBundleIds];
}

export function moduleRequiredBundleIds(module:GameModuleRecord):PackageBundleId[]{
  if(module.is_builtin||module.is_compiled_app||module.compiled_html||module.portable_package)return [];
  return projectRequiredBundleIds({framework:module.framework??'vanilla',files:module.files,entryFile:module.entry_file,sourceCode:module.source_code});
}

export async function loadRequiredProjectBundles(bundleIds:readonly PackageBundleId[]):Promise<LocalEngineBundles>{
  if(!bundleIds.length)return {};
  const map=await loadRequiredPackageBundles(bundleIds);
  const threeBundle=map.get('three') as LocalThreeBundle|undefined;
  const babylonBundle=map.get('@babylonjs/core') as LocalBabylonBundle|undefined;
  const requiresWasm=bundleIds.includes('@dimforge/rapier2d-compat')||bundleIds.includes('@dimforge/rapier3d-compat');
  return {
    threeBundle,
    babylonBundle,
    packageBundles:map,
    requiredBundleIds:[...map.keys()],
    requiresWasm,
  };
}

export function localEngineForProject(project:LocalEngineSourceProject):LocalEngineSelection|undefined{
  return getOrInspectSource(project).engine;
}
export function localEngineForModule(module:GameModuleRecord):LocalEngineSelection|undefined{
  if(module.is_builtin||module.is_compiled_app||module.compiled_html||module.portable_package)return undefined;
  return localEngineForProject({framework:module.framework??'vanilla',files:module.files,entryFile:module.entry_file,sourceCode:module.source_code});
}
/** Engine identity is independently verified by each capability. */
export async function loadSelectedLocalEngine(engine:LocalEngineSelection):Promise<LocalEngineBundles>{
  if(engine==='mixed')throw Error('Choose one local 3D engine per project.');
  return engine==='three'?loadRequiredProjectBundles(['three']):loadRequiredProjectBundles(['@babylonjs/core']);
}
export async function prepareLocalEngineSource(project:LocalEngineSourceProject):Promise<LocalEngineBundles>{
  const cached=getOrInspectSource(project);
  const {normalized,graph,engine,hasValidationError}=cached;
  if(engine==='mixed')throw Error('Choose one local 3D engine per project.');
  const conflict=graph.diagnostics.find(d=>d.message.includes('Incompatible package combination'));
  if(conflict)throw Error(conflict.message);
  if(!graph.requiredBundleIds.length&&!engine)return {};
  if(project.framework!=='vanilla'||!normalized.entryFile.toLowerCase().endsWith('.js'))throw Error('Local engine and physics packages require a Vanilla JavaScript entry.');
  if(hasValidationError)throw Error('Fix local engine/package project errors before compiling.');
  const loaded=await loadRequiredProjectBundles(graph.requiredBundleIds);
  return {...loaded,requiresWasm:graph.requiresWasm};
}
/** Shared exact source snapshot for export and source-to-runnable conversion. */
export async function buildPreparedRunnableApp(opts:BuildRunnableAppOptions,assets:readonly PreparedCandidateAsset[]=[]):Promise<string>{
  const project={...opts,files:opts.files?.map(f=>({...f})),sampleItem:undefined};
  const snapshot=assets.map(asset=>({descriptor:{...asset.descriptor},bytes:Uint8Array.from(asset.bytes)}));
  const bundles=await prepareLocalEngineSource(project);
  const prepared={...project,threeBundle:undefined,babylonBundle:undefined,packageBundles:undefined,...bundles};
  const html=snapshot.length?await buildAssetRunnableAppHtml(prepared,snapshot):buildRunnableAppHtml(prepared);
  const hasPackagedDeps=Boolean(bundles.threeBundle||bundles.babylonBundle||(bundles.packageBundles&&bundles.packageBundles.size>0));
  const maxBytes=hasPackagedDeps?MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES:2*1024*1024;
  if(hasPackagedDeps&&new TextEncoder().encode(html).byteLength>maxBytes)throw Error('Packaged runnable document exceeds the 12 MiB limit.');
  return html;
}

function composeLocalEngineStarter(type:StudyItemType,code:string){
  const base=generateModuleStarterFiles('vanilla',type);
  const entry=base.files.find(file=>file.path===base.entryFile)!;
  return {entryFile:base.entryFile,files:[{path:base.entryFile,content:code},...base.files.filter(file=>file.path!==base.entryFile),{path:'src/study-controls.js',content:entry.content}]};
}

/** Compose the verified engine with the existing answer controls for every item type. */
export function createThreeStarter(type:StudyItemType){
  const code=`import { WebGLRenderer, Scene, PerspectiveCamera, PlaneGeometry, MeshBasicMaterial, Mesh } from 'three';
import { renderGame as renderStudyControls } from './study-controls.js';

export function renderGame(ctx) {
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:100%;height:160px;display:block';
  ctx.container.append(canvas);
  const gl=canvas.getContext('webgl2',{antialias:true});
  if(!gl) throw Error('Three.js needs WebGL 2. Switch to Study Standard if unavailable.');
  const renderer=new WebGLRenderer({canvas,context:gl});
  const scene=new Scene(), camera=new PerspectiveCamera(50,1,0.1,100);
  camera.position.z=3;
  const geometry=new PlaneGeometry(1.5,1.5);
  const material=new MeshBasicMaterial({color:0x6366f1});
  const mesh=new Mesh(geometry,material);
  mesh.rotation.z=0.3;
  scene.add(mesh);
  let disposed=false;
  function draw(){
    if(disposed)return;
    const width=Math.max(1,Math.min(1024,Math.round(canvas.getBoundingClientRect().width)));
    renderer.setSize(width,160,false);
    camera.aspect=width/160;
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;
  function onPageHide(e){if(!e||!e.persisted)dispose();}
  function dispose(){
    if(disposed)return;
    disposed=true;
    observer?.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('pagehide',onPageHide);
    scene.remove(mesh);
    geometry.dispose();material.dispose();renderer.dispose();renderer.forceContextLoss();
  }
  window.addEventListener('pagehide',onPageHide);
  window.addEventListener('resize',draw);
  observer?.observe(canvas);
  try{
    draw();
    const answers=document.createElement('div');
    ctx.container.append(answers);
    renderStudyControls({...ctx,container:answers});
  }catch(error){dispose();throw error;}
  return dispose;
}
`;
  return composeLocalEngineStarter(type,code);
}


export function createBabylonStarter(type:StudyItemType){
  const code=`import { Engine, Scene, FreeCamera, Vector3, Color3, StandardMaterial, CreatePlane } from '@babylonjs/core';
import { renderGame as renderStudyControls } from './study-controls.js';

export function renderGame(ctx) {
  const canvas=document.createElement('canvas');
  canvas.style.cssText='width:100%;height:160px;display:block';
  ctx.container.append(canvas);
  const gl=canvas.getContext('webgl2',{antialias:true});
  if(!gl) throw Error('Babylon.js needs WebGL 2. Switch to Study Standard if unavailable.');
  const engine=new Engine(gl,true,{stencil:false});
  const scene=new Scene(engine);
  const camera=new FreeCamera('camera',new Vector3(0,0,-3),scene);
  camera.setTarget(Vector3.Zero());scene.activeCamera=camera;
  const mesh=CreatePlane('study-plane',{size:1.5},scene);
  mesh.rotation.z=0.3;
  const material=new StandardMaterial('study-material',scene);
  material.disableLighting=true;
  material.diffuseColor=Color3.Black();
  material.specularColor=Color3.Black();
  material.emissiveColor=new Color3(0.39,0.4,0.95);
  mesh.material=material;
  let disposed=false,lastWidth=0,timer=0,retries=0;
  function draw(){
    if(disposed)return;
    if(timer){clearTimeout(timer);timer=0;}
    const width=Math.max(1,Math.min(1024,Math.round(canvas.getBoundingClientRect().width)));
    if(width!==lastWidth){engine.setSize(width,160,true);lastWidth=width;}
    scene.render();
    if(!material.isReady(mesh)&&retries++<120)timer=setTimeout(draw,40);
  }
  const observer=typeof ResizeObserver==='function'?new ResizeObserver(draw):null;
  function onPageHide(e){if(!e||!e.persisted)dispose();}
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(timer)clearTimeout(timer);
    observer?.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('pagehide',onPageHide);
    scene.dispose();engine.dispose();
  }
  window.addEventListener('pagehide',onPageHide);
  window.addEventListener('resize',draw);
  observer?.observe(canvas);
  try{
    draw();
    const answers=document.createElement('div');
    ctx.container.append(answers);
    renderStudyControls({...ctx,container:answers});
  }catch(error){dispose();throw error;}
  return dispose;
}
`;
  return composeLocalEngineStarter(type,code);
}
export function createLocalEngineStarter(engine:LocalEngineId,type:StudyItemType){
  return engine==='three'?createThreeStarter(type):createBabylonStarter(type);
}
