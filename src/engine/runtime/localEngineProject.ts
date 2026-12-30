import type {GameFrameworkId,GameModuleFile,GameModuleRecord} from '../../types/study';
import {normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import {buildRunnableAppHtml,type BuildRunnableAppOptions} from '../runnableAppBuilder';
import {buildAssetRunnableAppHtml} from '../runnableTextureApp';
import type {PreparedCandidateAsset} from './assetPreflight';
import type {AssetDescriptorEntry} from './assets/scopedAssetBroker';
import {isKtx2Asset} from './assets/assetLayout';
import type {LocalEngineBundle} from './localEngineBundle';
import {loadRequiredPackageBundles,type PackageBundleId} from './localPackageBundles';
import {resolveModuleGraph,type PackageDependencyLock,type ResolvedModuleGraph} from './universal/moduleGraphResolver';
import {fitsGuestDocumentBudget} from './universal/sandboxBootstrap';
import {projectRenderer, RENDERER_BUNDLES, type LocalEngineSelection} from './projectRenderer';

export {LOCAL_ENGINE_LABELS, type LocalEngineSelection} from './projectRenderer';
export interface LocalEngineSourceProject {
  framework:GameFrameworkId;
  files?:GameModuleFile[];
  entryFile?:string;
  sourceCode:string;
  readonly assetManifest?:readonly AssetDescriptorEntry[];
}
export interface LocalEngineBundles {
  analysis?:ResolvedModuleGraph;
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
  requiredBundleIds?:readonly PackageBundleId[];
  requiresWasm?:boolean;
}

function inspectSource(project: LocalEngineSourceProject, prepared?:ResolvedModuleGraph) {
  const normalized = normalizeProjectFiles(project.framework, project.files, project.entryFile, project.sourceCode);
  const isHtmlEntry = normalized.entryFile.toLowerCase().endsWith('.html');
  const graph = resolveModuleGraph({
    entryFile: normalized.entryFile,
    hasKtx2:project.assetManifest?.some(isKtx2Asset),
    files: normalized.files,
    allowBundledPackages: true,
    isHtmlEntry,
  },prepared);
  const engine = projectRenderer(graph.requiredBundleIds);
  return {normalized, graph, engine};
}

export function inspectLocalProjectDependencies(project:LocalEngineSourceProject):{engine:LocalEngineSelection|undefined;graph:ResolvedModuleGraph;lock:PackageDependencyLock;requiredBundleIds:readonly PackageBundleId[];requiresWasm:boolean}{
  const cached=inspectSource(project);
  return {engine:cached.engine,graph:cached.graph,lock:cached.graph.lock,requiredBundleIds:cached.graph.requiredBundleIds,requiresWasm:cached.graph.requiresWasm};
}

export function projectRequiredBundleIds(project:LocalEngineSourceProject):PackageBundleId[]{
  return [...inspectSource(project).graph.requiredBundleIds];
}

export function moduleEngineRequirements(module: GameModuleRecord, prepared?:ResolvedModuleGraph, assetManifest?:readonly AssetDescriptorEntry[]) {
  if (module.is_builtin || module.is_compiled_app || module.compiled_html || module.portable_package)
    return {engine:undefined, requiredBundleIds:[],analysis:undefined};
  const {engine, graph} = inspectSource({
    framework:module.framework ?? 'vanilla', files:module.files, entryFile:module.entry_file, sourceCode:module.source_code, assetManifest
  },prepared);
  return {engine, requiredBundleIds:graph.requiredBundleIds,analysis:graph};
}

export function moduleRequiredBundleIds(module:GameModuleRecord):PackageBundleId[]{
  return [...moduleEngineRequirements(module).requiredBundleIds];
}

export async function loadRequiredProjectBundles(bundleIds:readonly PackageBundleId[]):Promise<LocalEngineBundles>{
  if(!bundleIds.length)return {};
  const map=await loadRequiredPackageBundles(bundleIds);
  return {
    packageBundles:map,
    requiredBundleIds:[...map.keys()],
  };
}

export function localEngineForProject(project:LocalEngineSourceProject):LocalEngineSelection|undefined{
  return inspectSource(project).engine;
}
export function localEngineForModule(module:GameModuleRecord):LocalEngineSelection|undefined{
  return moduleEngineRequirements(module).engine;
}
/** Engine identity is independently verified by each capability. */
export async function loadSelectedLocalEngine(engine:LocalEngineSelection):Promise<LocalEngineBundles>{
  return loadRequiredProjectBundles(RENDERER_BUNDLES[engine]);
}
export async function prepareLocalEngineSource(project:LocalEngineSourceProject, prepared?:ResolvedModuleGraph):Promise<LocalEngineBundles>{
  const cached=inspectSource(project,prepared);
  const {normalized,graph,engine}=cached;
  const error=graph.diagnostics.find(d=>d.severity==='error');
  if(error)throw Error(error.message);
  if(!graph.requiredBundleIds.length&&!engine)return {analysis:graph};
  if(project.framework!=='vanilla'||!normalized.entryFile.toLowerCase().endsWith('.js'))throw Error('PlayCanvas requires a Vanilla JavaScript entry.');
  if(validateProjectFiles(project.framework,normalized.files,normalized.entryFile,true,graph).some(d=>d.severity==='error'))
    throw Error('Fix local engine/package project errors before compiling.');
  const loaded=await loadRequiredProjectBundles(graph.requiredBundleIds);
  return {...loaded,analysis:graph,requiresWasm:graph.requiresWasm};
}
/** Shared exact source snapshot for export and source-to-runnable conversion. */
export async function buildPreparedRunnableApp(opts:BuildRunnableAppOptions,assets:readonly PreparedCandidateAsset[]=[]):Promise<string>{
  const project={...opts,files:opts.files?.map(f=>({...f})),sampleItem:undefined};
  const snapshot=assets.map(asset=>({descriptor:{...asset.descriptor},bytes:Uint8Array.from(asset.bytes)}));
  const bundles=await prepareLocalEngineSource(project);
  const prepared={...project,packageBundles:undefined,...bundles};
  const html=snapshot.length?await buildAssetRunnableAppHtml(prepared,snapshot):buildRunnableAppHtml(prepared);
  const hasPackagedDeps=Boolean(bundles.packageBundles?.size);
  if(!snapshot.length&&hasPackagedDeps&&!fitsGuestDocumentBudget(html,true))throw Error('Packaged runnable document exceeds the 12 MiB limit.');
  return html;
}
