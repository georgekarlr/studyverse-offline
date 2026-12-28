import type {GameFrameworkId,GameModuleFile,GameModuleRecord} from '../../types/study';
import {normalizeProjectFiles,validateProjectFiles} from '../multiFileBundler';
import {buildRunnableAppHtml,type BuildRunnableAppOptions} from '../runnableAppBuilder';
import {buildAssetRunnableAppHtml} from '../runnableTextureApp';
import type {PreparedCandidateAsset} from './assetPreflight';
import type {LocalEngineBundle} from './localEngineBundle';
import {loadRequiredPackageBundles,type PackageBundleId} from './localPackageBundles';
import {resolveModuleGraph,type PackageDependencyLock,type ResolvedModuleGraph} from './universal/moduleGraphResolver';

import {getRegisteredPackage} from './universal/packageRegistry';
import {projectRenderer, RENDERER_BUNDLES, type LocalEngineSelection} from './projectRenderer';

export {LOCAL_ENGINE_LABELS, type LocalEngineSelection} from './projectRenderer';
export interface LocalEngineSourceProject {framework:GameFrameworkId;files?:GameModuleFile[];entryFile?:string;sourceCode:string}
export interface LocalEngineBundles {
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
  requiredBundleIds?:readonly PackageBundleId[];
  requiresWasm?:boolean;
}
export const MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES = 12 * 1024 * 1024;

const MAX_SOURCE_INSPECTION_CACHE = 24;

interface CachedSourceInspection {
  readonly normalized: ReturnType<typeof normalizeProjectFiles>;
  readonly graph: ResolvedModuleGraph;
  readonly engine: LocalEngineSelection | undefined;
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
    allowBundledPackages: true,
    isHtmlEntry,
  });
  const engine = projectRenderer(graph.requiredBundleIds);
  const hasValidationError =
    (graph.requiredBundleIds.length > 0 || Boolean(engine)) &&
    project.framework === 'vanilla' &&
    normalized.entryFile.toLowerCase().endsWith('.js')
      ? validateProjectFiles(project.framework, normalized.files, normalized.entryFile).some(
          (d) => d.severity === 'error'
        )
      : false;
  const record: CachedSourceInspection = {
    normalized,
    graph,
    engine,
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
  const requiresWasm=bundleIds.some(id => getRegisteredPackage(id)?.runtimeNeeds.includes('wasm'));
  return {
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
  return loadRequiredProjectBundles(RENDERER_BUNDLES[engine]);
}
export async function prepareLocalEngineSource(project:LocalEngineSourceProject):Promise<LocalEngineBundles>{
  const cached=getOrInspectSource(project);
  const {normalized,graph,engine,hasValidationError}=cached;
  const error=graph.diagnostics.find(d=>d.severity==='error');
  if(error)throw Error(error.message);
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
  const prepared={...project,packageBundles:undefined,...bundles};
  const html=snapshot.length?await buildAssetRunnableAppHtml(prepared,snapshot):buildRunnableAppHtml(prepared);
  const hasPackagedDeps=Boolean(bundles.packageBundles?.size);
  const maxBytes=hasPackagedDeps?MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES:2*1024*1024;
  if(hasPackagedDeps&&new TextEncoder().encode(html).byteLength>maxBytes)throw Error('Packaged runnable document exceeds the 12 MiB limit.');
  return html;
}
