import type {GameFrameworkId,GameModuleFile,GameModuleRecord,StudyItemType} from '../../types/study';
import {generateModuleStarterFiles,normalizeProjectFiles,projectUsesLocalThree,projectUsesLocalBabylon,validateProjectFiles} from '../multiFileBundler';
import {buildRunnableAppHtml,type BuildRunnableAppOptions} from '../runnableAppBuilder';
import {buildAssetRunnableAppHtml} from '../runnableTextureApp';
import type {PreparedCandidateAsset} from './assetPreflight';
import {loadLocalThreeBundle,type LocalThreeBundle} from './localThreeBundle';
import {loadLocalBabylonBundle,type LocalBabylonBundle} from './localBabylonBundle';
import {resolveModuleGraph,type PackageDependencyLock,type ResolvedModuleGraph} from './universal/moduleGraphResolver';

export type LocalEngineId='three'|'babylon';
export type LocalEngineSelection=LocalEngineId|'mixed';
export interface LocalEngineSourceProject {framework:GameFrameworkId;files?:GameModuleFile[];entryFile?:string;sourceCode:string}
export interface LocalEngineBundles {threeBundle?:LocalThreeBundle;babylonBundle?:LocalBabylonBundle}
export const LOCAL_ENGINE_LABELS={three:'Three.js',babylon:'Babylon.js',mixed:'Mixed 3D engines'} as const;

export function inspectLocalProjectDependencies(project:LocalEngineSourceProject):{engine:LocalEngineSelection|undefined;graph:ResolvedModuleGraph;lock:PackageDependencyLock}{
  const normalized=normalizeProjectFiles(project.framework,project.files,project.entryFile,project.sourceCode);
  const graph=resolveModuleGraph({entryFile:normalized.entryFile,files:normalized.files,allowThree:true,allowBabylon:true,isHtmlEntry:normalized.entryFile.toLowerCase().endsWith('.html')});
  const engine=localEngineForProject(project);
  return {engine,graph,lock:graph.lock};
}

export function localEngineForProject(project:LocalEngineSourceProject):LocalEngineSelection|undefined{
  const three=projectUsesLocalThree(project),babylon=projectUsesLocalBabylon(project);
  return three&&babylon?'mixed':three?'three':babylon?'babylon':undefined;
}
export function localEngineForModule(module:GameModuleRecord):LocalEngineSelection|undefined{
  if(module.is_builtin||module.is_compiled_app||module.compiled_html||module.portable_package)return undefined;
  return localEngineForProject({framework:module.framework??'vanilla',files:module.files,entryFile:module.entry_file,sourceCode:module.source_code});
}
/** Engine identity is independently verified by each capability. */
export async function loadSelectedLocalEngine(engine:LocalEngineSelection):Promise<LocalEngineBundles>{
  if(engine==='mixed')throw Error('Choose one local 3D engine per project.');
  return engine==='three'?{threeBundle:await loadLocalThreeBundle()}:{babylonBundle:await loadLocalBabylonBundle()};
}
export async function prepareLocalEngineSource(project:LocalEngineSourceProject):Promise<LocalEngineBundles>{
  const engine=localEngineForProject(project);
  if(!engine)return {};
  if(engine==='mixed')throw Error('Choose one local 3D engine per project.');
  const normalized=normalizeProjectFiles(project.framework,project.files,project.entryFile,project.sourceCode);
  if(project.framework!=='vanilla'||!normalized.entryFile.toLowerCase().endsWith('.js'))throw Error('Local 3D engines require a Vanilla JavaScript entry.');
  if(validateProjectFiles(project.framework,normalized.files,normalized.entryFile,engine==='three',engine==='babylon').some(d=>d.severity==='error'))throw Error('Fix local 3D project errors before compiling.');
  return loadSelectedLocalEngine(engine);
}
/** Shared exact source snapshot for export and source-to-runnable conversion. */
export async function buildPreparedRunnableApp(opts:BuildRunnableAppOptions,assets:readonly PreparedCandidateAsset[]=[]):Promise<string>{
  const project={...opts,files:opts.files?.map(f=>({...f})),sampleItem:undefined};
  const snapshot=assets.map(asset=>({descriptor:{...asset.descriptor},bytes:Uint8Array.from(asset.bytes)}));
  const bundles=await prepareLocalEngineSource(project);
  const prepared={...project,threeBundle:undefined,babylonBundle:undefined,...bundles};
  const html=snapshot.length?await buildAssetRunnableAppHtml(prepared,snapshot):buildRunnableAppHtml(prepared);
  if((bundles.threeBundle||bundles.babylonBundle)&&new TextEncoder().encode(html).byteLength>2*1024*1024)throw Error('Local 3D runnable document exceeds the 2 MiB limit.');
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
  function dispose(){
    if(disposed)return;
    disposed=true;
    observer?.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('pagehide',dispose);
    scene.remove(mesh);
    geometry.dispose();material.dispose();renderer.dispose();renderer.forceContextLoss();
  }
  window.addEventListener('pagehide',dispose,{once:true});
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
  function dispose(){
    if(disposed)return;
    disposed=true;
    if(timer)clearTimeout(timer);
    observer?.disconnect();
    window.removeEventListener('resize',draw);
    window.removeEventListener('pagehide',dispose);
    scene.dispose();engine.dispose();
  }
  window.addEventListener('pagehide',dispose,{once:true});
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
