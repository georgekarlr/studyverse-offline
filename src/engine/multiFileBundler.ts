import type {RunnableCodeOptimizer} from './runtime/runnableCodeOptimizer';
import type {
  GameFileLanguage,
  GameFrameworkId,
  GameModuleFile,
  StudyItemType,
} from '../types/study';
import type { LocalEngineBundle } from './runtime/localEngineBundle';
import {
  emitPlayCanvasModuleFactory,
  emitBasisFactory,
  type PackageBundleId,
} from './runtime/localPackageBundles';
import { findHtmlEntry, parseLocalHtmlEntry } from './localHtmlEntry';
import { LOCAL_HTML_PROPOSAL_DECODER, LOCAL_GAME_RESPONSE_NORMALIZER } from './localHtmlModuleSdk';
import {
  createGuestSdkModuleFactoryProperty, needsEngineBridge,
} from './runtime/universal/guestSdkSource';
import { UNIVERSAL_SDK_BUILTIN_ID } from './runtime/universal/universalSdkContract';
import {
  METADATA_ONLY_HEADER,
  buildGuestCleanupHostScript,
  buildGuestPolicyAndDiagnosticsScript,
  safeJsonForInlineScript,
} from './runtime/universal/sandboxBootstrap';
import { buildAdvisoryRuntimePolicy, type AdvisoryRuntimePolicy } from './runtime/universal/resourceBudget';
import type { AssetBackupEntry } from './runtime/assetBackupEntries';
import { isKtx2Asset } from './runtime/assets/assetLayout';
import { buildGuestAssetRuntimeScript, hasWasmAsset, needsAssetBytes, selectInlineAssets } from './runtime/assets/guestAssetRuntime';
import type { AssetDescriptorEntry } from './runtime/assets/scopedAssetBroker';
import {
  resolvePackageSpecifier,
} from './runtime/universal/packageRegistry';
import {
  resolveModuleGraph,
  compiledSource,
  resolveSafeRelativeModulePath,
  transformUniversalModuleSource,
  type PackageDependencyLock,
  type ResolvedModuleGraph,
} from './runtime/universal/moduleGraphResolver';

export interface ProjectDiagnostic {
  filePath: string;
  severity: 'error' | 'warning';
  message: string;
  line?: number;
}

export interface StarterProjectSpec {
  entryFile: string;
  files: GameModuleFile[];
}

export function normalizeFilePath(rawPath: string): string {
  const cleaned = rawPath.replace(/\\/g, '/').trim();
  const segments = cleaned.split('/').filter((seg) => seg.length > 0 && seg !== '.');
  const resolved: string[] = [];
  for (const seg of segments) {
    if (seg === '..') {
      resolved.pop();
    } else {
      resolved.push(seg);
    }
  }
  return resolved.join('/');
}

export function getFileLanguage(filePath: string): GameFileLanguage {
  const lower = filePath.toLowerCase();
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return 'js';
}

export function getDefaultEntryFilePath(framework: GameFrameworkId): string {
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  return 'src/main.js';
}

export function isScriptFile(filePath: string): boolean {
  return filePath.toLowerCase().endsWith('.js');
}

export function isEntryFile(path: string): boolean { return isScriptFile(path) || getFileLanguage(path)==='html'; }

export function resolveModulePath(
  fromPath: string,
  specifier: string,
  availablePaths: Set<string>,
  allowBundledPackages = true
): string | null {
  const trimmed = specifier.trim();
  const pkgRes = resolvePackageSpecifier(trimmed, {
    allowBundledPackages,
    isHtmlEntry: false,
  });
  if (pkgRes.ok && pkgRes.builtinId) {
    return pkgRes.builtinId;
  }

  const localRes = resolveSafeRelativeModulePath(fromPath, trimmed, availablePaths);
  return localRes.ok ? localRes.resolvedPath : null;
}

interface ParsedImport {
  specifier: string;
  bindingsCode: string;
  resolvedPath: string | null;
  line: number;
}

function getLineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

function skipCommentOrString(source: string, i: number): number {
  const ch = source[i];
  if (ch === '/' && source[i + 1] === '/') {
    let j = i + 2;
    while (j < source.length && source[j] !== '\n') j++;
    return j;
  }
  if (ch === '/' && source[i + 1] === '*') {
    let j = i + 2;
    while (j < source.length && !(source[j] === '*' && source[j + 1] === '/')) j++;
    return Math.min(source.length, j + 2);
  }
  if (ch === "'" || ch === '"' || ch === '`') {
    const quote = ch;
    let j = i + 1;
    while (j < source.length) {
      if (source[j] === '\\') {
        j += 2;
        continue;
      }
      if (quote === '`' && source[j] === '$' && source[j + 1] === '{') {
        let depth = 1;
        j += 2;
        while (j < source.length && depth > 0) {
          if (source[j] === "'" || source[j] === '"' || source[j] === '`') {
            j = skipCommentOrString(source, j);
            continue;
          }
          if (source[j] === '{') depth++;
          else if (source[j] === '}') depth--;
          j++;
        }
        continue;
      }
      if (source[j] === quote) return j + 1;
      j++;
    }
    return source.length;
  }
  return i;
}

function parseImportClause(clause: string, varRef: string): string {
  const trimmed = clause.trim();
  if (!trimmed) return '';

  // * as ns
  if (trimmed.startsWith('*')) {
    const nsMatch = trimmed.match(/^\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
    if (nsMatch) {
      return `var ${nsMatch[1]} = ${varRef};`;
    }
  }

  // Default, { named } or Default, * as ns or { named } or Default
  let defaultName = '';
  let remainder = trimmed;

  if (!trimmed.startsWith('{')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) {
      defaultName = trimmed;
      remainder = '';
    } else {
      defaultName = trimmed.slice(0, commaIdx).trim();
      remainder = trimmed.slice(commaIdx + 1).trim();
    }
  }

  const lines: string[] = [];
  if (defaultName && /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(defaultName)) {
    lines.push(
      `var ${defaultName} = (${varRef} && ${varRef}.__esModule) ? ${varRef}.default : ${varRef};`
    );
  }

  if (remainder.startsWith('*')) {
    const nsMatch = remainder.match(/^\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
    if (nsMatch) {
      lines.push(`var ${nsMatch[1]} = ${varRef};`);
    }
  } else if (remainder.startsWith('{') && remainder.endsWith('}')) {
    const inner = remainder.slice(1, -1).trim();
    if (inner) {
      const specs = inner
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      for (const spec of specs) {
        const asMatch = spec.match(
          /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/
        );
        if (asMatch) {
          lines.push(`var ${asMatch[2]} = ${varRef}.${asMatch[1]};`);
        } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(spec)) {
          lines.push(`var ${spec} = ${varRef}.${spec};`);
        }
      }
    }
  }

  return lines.join(' ');
}

function readStatementEnd(source: string, start: number): number {
  let i = start;
  let braceDepth = 0;
  let parenDepth = 0;
  while (i < source.length) {
    const ch = source[i];
    if (
      ch === "'" ||
      ch === '"' ||
      ch === '`' ||
      (ch === '/' && (source[i + 1] === '/' || source[i + 1] === '*'))
    ) {
      i = skipCommentOrString(source, i);
      continue;
    }
    if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === ';' && braceDepth === 0 && parenDepth === 0) {
      return i + 1;
    } else if (ch === '\n' && braceDepth === 0 && parenDepth === 0) {
      const slice = source.slice(start, i).trim();
      if (slice.endsWith(';') || /['"`]$/.test(slice)) {
        return i + 1;
      }
    }
    i++;
  }
  return source.length;
}

export interface TransformedModuleResult {
  code: string;
  imports: ParsedImport[];
  unresolvedImports: Array<{ specifier: string; line: number; message?: string }>;
}

export function transformModuleImportsAndExports(
  source: string,
  filePath: string,
  availablePaths: Set<string>,
  idMap?: Map<string, string>,
  isHtmlEntry = false,
  allowBundledPackages = true
): TransformedModuleResult {
  const result = transformUniversalModuleSource(
    source,
    filePath,
    {
      availablePaths,
      allowBundledPackages,
      isHtmlEntry,
    },
    idMap
  );
  const unresolvedMap = new Map<string, { specifier: string; line: number; message?: string }>();
  for (const imp of result.imports) {
    if (!imp.resolvedPath) {
      unresolvedMap.set(`${imp.line}:${imp.specifier}`, {
        specifier: imp.specifier,
        line: imp.line,
        message: imp.errorMessage,
      });
    }
  }
  for (const diag of result.diagnostics) {
    if (!diag.line) continue;
    const key = `${diag.line}:${diag.message}`;
    if (!Array.from(unresolvedMap.values()).some((u) => u.line === diag.line)) {
      unresolvedMap.set(key, {
        specifier: '',
        line: diag.line,
        message: diag.message,
      });
    }
  }
  return {
    code: result.code,
    imports: result.imports.map((imp) => ({
      specifier: imp.specifier,
      bindingsCode: '',
      resolvedPath: imp.resolvedPath,
      line: imp.line,
    })),
    unresolvedImports: Array.from(unresolvedMap.values()),
  };
}

/* -------------------------------------------------------------------------- */
/* STATIC DIAGNOSTICS / PROBLEMS CHECKER                                      */
/* -------------------------------------------------------------------------- */

const checkedScripts = new WeakMap<ResolvedModuleGraph, Set<string>>();
function validateSyntax(graph: ResolvedModuleGraph, path: string, source: string, paths: Set<string>, html: boolean, packages: boolean) {
  let checked = checkedScripts.get(graph);
  if (!checked) checkedScripts.set(graph, checked = new Set());
  if (checked.has(path)) return;
  const code = compiledSource(graph, path) ??
    transformModuleImportsAndExports(source,path,paths,undefined,html,packages && !html).code;
  new Function('module', 'exports', '__require', code);
  checked.add(path);
}

export function validateProjectFiles(
  framework: GameFrameworkId,
  files: GameModuleFile[],
  entryFile: string,
  allowBundledPackages = true,
  analysis?:ResolvedModuleGraph
): ProjectDiagnostic[] {
  const diagnostics: ProjectDiagnostic[] = [];
  if (framework !== 'vanilla') {
    diagnostics.push({
      filePath: normalizeFilePath(entryFile) || 'src/main.js',
      severity: 'error',
      message: `Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`,
    });
    return diagnostics;
  }
  const normalizedEntry = normalizeFilePath(entryFile);
  const availablePaths = new Set(files.map((f) => normalizeFilePath(f.path)));
  const lowerSeen = new Map<string, string>();
  for (const file of files) {
    const rawSplit = file.path.replace(/\\/g, '/').split('/');
    if (rawSplit.includes('..') || rawSplit[0] === '') {
      diagnostics.push({
        filePath: file.path,
        severity: 'error',
        message: `Project file path "${file.path}" must be relative without leading slashes or "..".`,
      });
    }
    const norm = normalizeFilePath(file.path);
    const key = norm.toLowerCase();
    const prev = lowerSeen.get(key);
    if (prev !== undefined) {
      diagnostics.push({
        filePath: norm,
        severity: 'error',
        message: `Case-insensitive path collision between "${prev}" and "${norm}".`,
      });
    } else {
      lowerSeen.set(key, norm);
    }
  }
  if (!normalizedEntry || !availablePaths.has(normalizedEntry)) {
    diagnostics.push({
      filePath: normalizedEntry || getDefaultEntryFilePath(framework),
      severity: 'error',
      message: `Entry file "${normalizedEntry || '(none)'}" does not exist in project.`,
    });
  } else if (!isEntryFile(normalizedEntry)) {
    diagnostics.push({
      filePath: normalizedEntry,
      severity: 'error',
      message: `Entry file "${normalizedEntry}" must be a .js or .html file.`,
    });
  }

  const isHtmlEntry = getFileLanguage(normalizedEntry) === 'html';
  if(isHtmlEntry&&availablePaths.has(normalizedEntry)){
    try{parseLocalHtmlEntry(normalizedEntry,files.map(f=>({...f,path:normalizeFilePath(f.path)})));}
    catch(e){diagnostics.push({filePath:normalizedEntry,severity:'error',message:e instanceof Error?e.message:String(e)});}
  }
  const graph = resolveModuleGraph({
    entryFile: normalizedEntry,
    hasKtx2:analysis?.requiredBundleIds.includes('basis'),
    files: files.map(f => ({path: normalizeFilePath(f.path), content:f.content})),
    allowBundledPackages: allowBundledPackages && !isHtmlEntry,
    isHtmlEntry,
  },analysis);
  for (const file of files) {
    const path = normalizeFilePath(file.path);
    if (path.toLowerCase().endsWith('.jsx')) {
      diagnostics.push({
        filePath: path,
        severity: 'error',
        message: 'JSX files (.jsx) are not supported. Use Vanilla JS (.js) files instead.',
      });
      continue;
    }
    const lang = getFileLanguage(path);
    if(lang==='html')continue;

    if (lang === 'json') {
      try {
        JSON.parse(file.content);
      } catch (err) {
        diagnostics.push({
          filePath: path,
          severity: 'error',
          message: `JSON syntax error: ${err instanceof Error ? err.message : String(err)}`,
        });
      }
      continue;
    }

    if (lang === 'css') {
      let depth = 0;
      for (let i = 0; i < file.content.length; i++) {
        const c = file.content[i];
        if (c === '{') depth++;
        else if (c === '}') depth--;
        if (depth < 0) break;
      }
      if (depth !== 0) {
        diagnostics.push({
          filePath: path,
          severity: 'error',
          message: 'Unbalanced curly braces { } in CSS stylesheet.',
        });
      }
      continue;
    }

    try {
      validateSyntax(graph, path, file.content, availablePaths, isHtmlEntry, allowBundledPackages);
    } catch (err) {
      diagnostics.push({
        filePath: path,
        severity: 'error',
        message: `Syntax error: ${err instanceof Error ? err.message : String(err)}`,
      });
    }
  }

  if (availablePaths.has(normalizedEntry) && files.some((f) => isScriptFile(normalizeFilePath(f.path)))) {
    const seen = new Set(
      diagnostics.map((d) => `${d.filePath}::${d.line ?? 0}::${d.message}`)
    );
    for (const d of graph.diagnostics) {
      const key = `${d.filePath}::${d.line ?? 0}::${d.message}`;
      if (!seen.has(key)) {
        seen.add(key);
        diagnostics.push(d);
      }
    }
  }

  return diagnostics;
}

/* -------------------------------------------------------------------------- */
/* MULTI-FILE SANDBOXED IFRAME BUNDLER                                        */
/* -------------------------------------------------------------------------- */

export interface MultiFileSandboxOptions {
  framework: GameFrameworkId;
  files?: GameModuleFile[];
  entryFile?: string;
  sourceCode: string;
  publicItemPayload: unknown;
  token: string;
  opaqueModuleIds?:boolean;
  codeOptimizer?:RunnableCodeOptimizer;
  immersive?: boolean;
  analysis?:ResolvedModuleGraph;
  packageBundles?: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>;
  assetManifest?: readonly AssetDescriptorEntry[];
  inlineAssets?: readonly AssetBackupEntry[];
  runtimePolicy?: Partial<AdvisoryRuntimePolicy>;
}

export function normalizeProjectFiles(
  framework: GameFrameworkId,
  files: GameModuleFile[] | undefined,
  entryFile: string | undefined,
  fallbackSourceCode: string
): { entryFile: string; files: GameModuleFile[] } {
  const defaultEntry = getDefaultEntryFilePath(framework);
  if (files && files.length > 0) {
    const deduped = new Map<string, GameModuleFile>();
    for (const f of files) {
      const norm = normalizeFilePath(f.path);
      if (!norm) continue;
      deduped.set(norm, { path: norm, content: f.content });
    }
    const cleanFiles = Array.from(deduped.values());
    if (cleanFiles.length > 0) {
      const requestedEntry = entryFile ? normalizeFilePath(entryFile) : '';
      const resolvedEntry =
        requestedEntry && deduped.has(requestedEntry)
          ? requestedEntry
          : findHtmlEntry(cleanFiles) ?? cleanFiles.find((f) => isScriptFile(f.path))?.path ?? cleanFiles[0].path;
      return { entryFile: resolvedEntry, files: cleanFiles };
    }
  }

  return {
    entryFile: defaultEntry,
    files: [{ path: defaultEntry, content: fallbackSourceCode }],
  };
}

export interface CompiledMultiFileRuntime {
  assetBytes:boolean;
  entryModuleId: string;
  htmlEntry: boolean;
  beforeEntry: string;
  cssTags: string[];
  moduleFactories: string[];
  mountCode: string;
  resolvedGraph: ResolvedModuleGraph;
  dependencyLock: PackageDependencyLock;
  requiresWasm: boolean;
  requiresWorkerBlob: boolean;
}

export function compileMultiFileRuntime(opts: {
  assetManifest?: readonly AssetDescriptorEntry[];
  framework: GameFrameworkId;
  files?: GameModuleFile[];
  entryFile?: string;
  sourceCode: string;
  opaqueModuleIds?: boolean;
  codeOptimizer?:RunnableCodeOptimizer;
  immersive?: boolean;
  standaloneResponsive?: boolean;
  analysis?:ResolvedModuleGraph;
  packageBundles?: ReadonlyMap<PackageBundleId, LocalEngineBundle<string>>;
}): CompiledMultiFileRuntime {
  const { framework, opaqueModuleIds = false } = opts;
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  const project = normalizeProjectFiles(
    framework,
    opts.files,
    opts.entryFile,
    opts.sourceCode
  );

  if (project.files.some((f) => f.path.toLowerCase().endsWith('.jsx'))) {
    throw new Error('JSX files (.jsx) are not supported. Only Vanilla JS (.js) modules are supported.');
  }

  const availablePaths = new Set(project.files.map((f) => f.path));
  const idMap = new Map<string, string>();
  project.files.forEach((f, idx) => {
    idMap.set(f.path, opaqueModuleIds ? `m${idx}` : f.path);
  });

  const mergedBundles = new Map<PackageBundleId, LocalEngineBundle<string>>(opts.packageBundles ?? []);
  const htmlEntry = getFileLanguage(project.entryFile) === 'html';
  if (
    mergedBundles.size > 0 &&
    (framework !== 'vanilla' || getFileLanguage(project.entryFile) !== 'js')
  ) {
    throw Error('Offline packages require a Vanilla JavaScript entry.');
  }
  const html = htmlEntry ? parseLocalHtmlEntry(project.entryFile, project.files) : null;
  const actualEntry = html?.scripts[0] ?? project.entryFile;
  const resolvedGraph = resolveModuleGraph({
    entryFile: actualEntry,
    hasKtx2:opts.assetManifest?.some(isKtx2Asset),
    additionalEntries: html?.scripts.slice(1),
    files: project.files,
    allowBundledPackages: true,
    isHtmlEntry: htmlEntry,
  },opts.analysis);
  for (const requiredId of resolvedGraph.requiredBundleIds) {
    if (!mergedBundles.has(requiredId)) {
      throw Error(`Prepare the local "${requiredId}" package before compiling.`);
    }
  }
  const graphError = resolvedGraph.diagnostics.find(d => d.severity === 'error');
  if (graphError) throw new Error(graphError.message);
  const entryModuleId = idMap.get(actualEntry) ?? actualEntry;
  const cssTags: string[] = [];
  const moduleFactories: string[] = [];

  const reachable = new Set(resolvedGraph.reachableFiles);
  const orderedFiles=html?[...html.styles.map(p=>project.files.find(f=>f.path===p)!),...project.files.filter(f=>!html.styles.includes(f.path))]:project.files;
  for (const file of orderedFiles) {
    const lang = getFileLanguage(file.path);
    // CSS is applied globally even without an explicit import.
    if (lang==='html' || (lang!=='css' && !reachable.has(file.path))) continue;
    const moduleId = idMap.get(file.path) ?? file.path;
    const keyLiteral = JSON.stringify(moduleId);

    if (lang === 'css') {
      const applied=!html || html.styles.includes(file.path);
      const imported=reachable.has(file.path);
      const styleId='sv-style-'+cssTags.length;
      if (applied) {
        const css=(opts.codeOptimizer?.css(file.content)??file.content).replace(/<\/style/gi,'<\\/style');
        cssTags.push(imported ? `<style id="${styleId}">${css}</style>` : `<style>${css}</style>`);
      }
      // An applied stylesheet is already in the DOM. Only explicit imports
      // need a module, and unlinked HTML styles must stay inert.
      if (imported) {
        const value=applied ? `document.getElementById('${styleId}').textContent` : safeJsonForInlineScript(file.content);
        moduleFactories.push(`${keyLiteral}: function(module) { module.exports = ${value}; }`);
      }
      continue;
    }

    if (lang === 'json') {
      let jsonLiteral = '{}';
      let jsonParseErr: string | null = null;
      try {
        jsonLiteral = JSON.stringify(JSON.parse(file.content)).replace(/<\/script>/gi, '<\\/script>');
      } catch (err) {
        jsonParseErr = err instanceof Error ? err.message : String(err);
      }
      if (jsonParseErr) {
        moduleFactories.push(
          `${keyLiteral}: function() { throw new Error(${JSON.stringify(
            `JSON error: ${jsonParseErr}`
          )}); }`
        );
      } else {
        moduleFactories.push(
          `${keyLiteral}: function(module) { module.exports = ${jsonLiteral}; }`
        );
      }
      continue;
    }

    const code = compiledSource(resolvedGraph,file.path,opaqueModuleIds) ?? transformModuleImportsAndExports(
      file.content,
      file.path,
      availablePaths,
      opaqueModuleIds ? idMap : undefined,
      htmlEntry,
      true
    ).code;
    const entryAutoExport =
      file.path === project.entryFile
        ? `\nif (!exports.default && !exports.renderGame && typeof renderGame === 'function') exports.renderGame = renderGame;`
        : '';

    const body='\nvar require = __require;\n'+code+entryAutoExport+'\n';
    // Only user module bodies, never the trusted runtime or bundled libraries.
    const optimized=(opts.codeOptimizer?.javascript(body)??body).replace(/<\/script>/gi,'<\\/script>');
    moduleFactories.push(`${keyLiteral}: function(module, exports, __require) {${optimized}}`);
  }

  const includeSdk = resolvedGraph.builtinIds.includes(UNIVERSAL_SDK_BUILTIN_ID);
  if (resolvedGraph.requiredBundleIds.includes("basis")) moduleFactories.push(emitBasisFactory(mergedBundles));
  const bridge = includeSdk && needsEngineBridge(resolvedGraph.sdkImports);
  const engineFactory = emitPlayCanvasModuleFactory(mergedBundles, resolvedGraph, bridge, opts.assetManifest);
  if (includeSdk) {
    moduleFactories.push(createGuestSdkModuleFactoryProperty(resolvedGraph.sdkImports, bridge ? engineFactory : undefined,
      resolvedGraph.playCanvasImports, resolvedGraph.assetMethods));
  }
  if (engineFactory && !bridge) moduleFactories.push(engineFactory);

  const beforeEntry=html?`\n__container.style.display='contents';\n__container.innerHTML=${JSON.stringify(html.body).replace(/</g,'\\u003c')};\nvar __moduleItem=Object.assign({},__item,{id:typeof __item.id==='string'&&__item.id?__item.id:'offline-study-item'});\nwindow.GameSDK={module:Object.freeze({getItem:async function(){return __moduleItem;},submitAnswer:async function(proposal){if(__submitted)throw new Error('Answer already submitted.');var decode=(${LOCAL_HTML_PROPOSAL_DECODER});ctx.submit(decode(__moduleItem,proposal));return {ok:true};},exitToStandard:async function(){if(window.parent!==window)window.parent.postMessage({type:'STUDYVERSE_EXIT',token:__token},'*');else window.location.reload();}})};\n`:'';
  const mountCode =
    html ? html.scripts.slice(1).map(p=>`__requireFrom(${JSON.stringify(entryModuleId)},${JSON.stringify(idMap.get(p)??p)});`).join('\n')
      : `
      var fn = (__entryExports && typeof __entryExports.default === 'function')
        ? __entryExports.default
        : (__entryExports && typeof __entryExports.renderGame === 'function')
        ? __entryExports.renderGame
        : (typeof __entryExports === 'function' ? __entryExports : null);
      if (typeof fn !== 'function') {
        throw new Error('Export a function named renderGame(ctx) (or default export) from ' + ${JSON.stringify(
          entryModuleId
        )});
      }
      var __gameCleanup = fn(ctx);
      if (typeof __cleanupFn !== 'undefined' && typeof __gameCleanup === 'function') __cleanupFn = __gameCleanup;
      `;

  return {
    entryModuleId,
    htmlEntry,
    beforeEntry,
    cssTags,
    moduleFactories,
    mountCode,
    resolvedGraph,
    assetBytes: needsAssetBytes({methods:resolvedGraph.assetMethods,manifest:opts.assetManifest,
      basis:resolvedGraph.requiredBundleIds.includes('basis')}),
    dependencyLock: resolvedGraph.lock,
    requiresWasm: resolvedGraph.requiresWasm,
    // Keep worker-src closed unless the engine requires it or a project with
    // a declared WASM asset explicitly uses the background computation helper.
    requiresWorkerBlob: resolvedGraph.requiresWorkerBlob ||
      (hasWasmAsset(opts.assetManifest) && resolvedGraph.usesAssetWorker),
  };
}

export function buildMultiFileSandboxWithCapabilities(opts: MultiFileSandboxOptions): {
  html: string;
  requiresWasm: boolean;
  requiresWorkerBlob: boolean;
} {
  const { framework, publicItemPayload, token, immersive = false } = opts;
  const compiled = compileMultiFileRuntime({
    assetManifest: opts.assetManifest,
    framework,
    files: opts.files,
    entryFile: opts.entryFile,
    sourceCode: opts.sourceCode,
    opaqueModuleIds: opts.opaqueModuleIds??false,
    codeOptimizer:opts.codeOptimizer,
    immersive,
    analysis:opts.analysis,
    packageBundles: opts.packageBundles,
  });
  const html = buildMultiFileSandboxHtmlFromCompiled(compiled, opts, token, publicItemPayload, immersive);
  return {
    html,
    requiresWasm: compiled.requiresWasm,
    requiresWorkerBlob: compiled.requiresWorkerBlob,
  };
}

export function buildMultiFileSandboxSrcDoc(opts: MultiFileSandboxOptions): string {
  return buildMultiFileSandboxWithCapabilities(opts).html;
}

function buildMultiFileSandboxHtmlFromCompiled(
  compiled: CompiledMultiFileRuntime,
  opts: MultiFileSandboxOptions,
  token: string,
  publicItemPayload: unknown,
  immersive: boolean
): string {

  const inline=compiled.assetBytes ? selectInlineAssets(opts.inlineAssets,compiled.resolvedGraph) : undefined;
  const serializedItem = JSON.stringify(publicItemPayload).replace(/<\/script>/gi, '<\\/script>');
  const serializedToken = JSON.stringify(token);
  const {
    entryModuleId,
    htmlEntry,
    beforeEntry,
    cssTags,
    moduleFactories,
    mountCode,
  } = compiled;

  return `<!doctype html>
<html>
<head>${compiled.assetBytes ? '' : METADATA_ONLY_HEADER}
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
${htmlEntry?'':`<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  html, body { margin: 0; padding: ${immersive?0:14}px; background: #0f172a; color: #f8fafc; min-height: 100%; }
  button:focus-visible, input:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }
</style>`}
${cssTags.join('\n')}
</head>
<body>
<div id="game-root"></div>
<script>
(function() {
  var __submitted = false;
  var __token = ${serializedToken};
  var __item = ${serializedItem};
  var __container = document.getElementById('game-root');
  var __cleanupFn = null;
  ${buildGuestPolicyAndDiagnosticsScript({
    diagnosticEventType: 'STUDYVERSE_GRAPHICS_DIAGNOSTIC',
    policy: { ...buildAdvisoryRuntimePolicy(), ...(opts.runtimePolicy ?? {}) },
  })}
  ${buildGuestCleanupHostScript(compiled.requiresWorkerBlob)}
  ${buildGuestAssetRuntimeScript({
    methods:compiled.resolvedGraph.assetMethods, basis:compiled.resolvedGraph.requiredBundleIds.includes('basis'),
    tokenExpr: '__token',
    manifest: opts.assetManifest,
  })}
  ${inline ? `__installInlineAssets(${safeJsonForInlineScript(inline)});` : ''}

  function __reportError(err) {
    var msg = err && err.message ? err.message : String(err);
    window.parent.postMessage({ type: 'STUDYVERSE_ERROR', token: __token, message: msg }, '*');
  }

  function __formatArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return arg.message || String(arg);
    try { return JSON.stringify(arg); } catch (_e) { return String(arg); }
  }

  var __consoleCount = 0;
  ['log', 'info', 'warn', 'error'].forEach(function(level) {
    var orig = console[level];
    console[level] = function() {
      var args = Array.prototype.slice.call(arguments);
      if (orig) orig.apply(console, args);
      if (__consoleCount < 200) {
        __consoleCount++;
        window.parent.postMessage({
          type: 'STUDYVERSE_CONSOLE',
          token: __token,
          level: level,
          text: args.map(__formatArg).join(' ').slice(0, 2000)
        }, '*');
      }
    };
  });

  window.addEventListener('error', function(ev) {
    __reportError(ev.error || ev.message || 'Runtime error in custom module');
  });

  window.addEventListener('unhandledrejection', function(ev) {
    __reportError(ev && ev.reason ? ev.reason : 'Unhandled promise rejection in custom module');
  });

  function __onPageHide(ev) {
    if (ev && ev.persisted) return;
    window.removeEventListener('pagehide', __onPageHide);
    if (typeof __cleanupFn === 'function') {
      try { __cleanupFn(); } catch (_e) {}
      __cleanupFn = null;
    }
    try { runRegisteredSdkCleanups(); } catch (_e) {}
    try { __disposeUniversalAssets(); } catch (_e) {}
  }
  window.addEventListener('pagehide', __onPageHide);

  var ctx = {
    item: __item,
    container: __container,
    submit: function(answer) {
      if (__submitted) return;
      answer = (${LOCAL_GAME_RESPONSE_NORMALIZER})(__item, answer);
      __submitted = true;
      window.parent.postMessage({ type: 'STUDYVERSE_SUBMIT', token: __token, answer: answer }, '*');
    }
  };

  try {
    var __modules = {
      ${moduleFactories.join(',\n      ')}
    };
    var __cache = {};

    function __resolveRuntime(fromPath, request) {
      if (request.indexOf('__builtin:') === 0 || __modules[request]) return request;
      var baseParts = fromPath.split('/');
      baseParts.pop();
      var reqParts = request.replace(/\\\\/g, '/').split('/');
      var combined = (request.indexOf('./') === 0 || request.indexOf('../') === 0) ? baseParts : [];
      for (var i = 0; i < reqParts.length; i++) {
        var seg = reqParts[i];
        if (!seg || seg === '.') continue;
        if (seg === '..') combined.pop();
        else combined.push(seg);
      }
      var base = combined.join('/');
      var tries = [base, base + '.js', base + '.json', base + '.css', base + '/index.js'];
      for (var k = 0; k < tries.length; k++) {
        if (__modules[tries[k]]) return tries[k];
      }
      throw new Error('Cannot find module "' + request + '" imported from "' + fromPath + '"');
    }

    function __requireFrom(fromPath, request) {
      var id = __resolveRuntime(fromPath, request);
      if (__cache[id]) return __cache[id].exports;
      var mod = { exports: {} };
      __cache[id] = mod;
      var factory = __modules[id];
      if (!factory) throw new Error('Module not found: ' + id);
      factory(mod, mod.exports, function(nextReq) { return __requireFrom(id, nextReq); });
      return mod.exports;
    }

    ${beforeEntry}
    var __entryPath = ${JSON.stringify(entryModuleId)};
    var __entryExports = __requireFrom(__entryPath, __entryPath);
    ${mountCode}
  } catch (err) {
    __reportError(err);
  }
})();
</script>
</body>
</html>`;
}

/* -------------------------------------------------------------------------- */
/* MULTI-FILE VANILLA STARTER PROJECT TEMPLATE                                */
/* -------------------------------------------------------------------------- */

function buildVanillaEntryFile(itemType: StudyItemType): string {
  return `import './styles.css';
import { getTheme, formatOptionText, getStageHeading } from './helpers.js';

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const theme = getTheme();
  const root = document.createElement('div');
  root.className = 'sv-stage';
  root.style.setProperty('--sv-accent', theme.accent);

  const heading = document.createElement('h2');
  heading.className = 'sv-title';
  heading.textContent = getStageHeading(item);
  root.appendChild(heading);

  const type = (item && item.item_type) || ${JSON.stringify(itemType)};
  const c = (item && item.content) || {};

  if (type === 'flashcard') {
    const back = document.createElement('p');
    back.textContent = String(c.back || '');
    back.hidden = true;
    const revealBtn = document.createElement('button');
    revealBtn.type = 'button';
    revealBtn.className = 'sv-btn';
    revealBtn.textContent = 'Reveal Answer';
    const doneBtn = document.createElement('button');
    doneBtn.type = 'button';
    doneBtn.className = 'sv-primary';
    doneBtn.textContent = 'Confirm Review';
    doneBtn.disabled = true;
    revealBtn.addEventListener('click', () => {
      back.hidden = false;
      doneBtn.disabled = false;
    });
    doneBtn.addEventListener('click', () => submit({ kind: 'flashcard', reviewed: true }));
    root.append(revealBtn, back, doneBtn);
  } else if (type === 'multiple_choice' || type === 'multiple_select') {
    const options = Array.isArray(c.options) ? c.options : [];
    const selected = new Set();
    const grid = document.createElement('div');
    grid.className = 'sv-grid';
    const confirmBtn = document.createElement('button');
    confirmBtn.type = 'button';
    confirmBtn.className = 'sv-primary';
    confirmBtn.textContent = 'Confirm Selection';
    confirmBtn.disabled = true;
    const buttons = options.map((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-btn';
      btn.textContent = formatOptionText(String(opt.text || opt.id), idx);
      btn.addEventListener('click', () => {
        if (type === 'multiple_choice') {
          selected.clear();
          selected.add(opt.id);
        } else if (selected.has(opt.id)) {
          selected.delete(opt.id);
        } else {
          selected.add(opt.id);
        }
        buttons.forEach((b, j) => b.classList.toggle('active', selected.has(options[j].id)));
        confirmBtn.disabled = selected.size === 0;
      });
      grid.appendChild(btn);
      return btn;
    });
    confirmBtn.addEventListener('click', () => {
      const ids = Array.from(selected);
      if (!ids.length) return;
      submit(
        type === 'multiple_choice'
          ? { kind: 'single_choice', choiceId: ids[0] }
          : { kind: 'multiple_select', choiceIds: ids }
      );
    });
    root.append(grid, confirmBtn);
  } else if (type === 'short_answer' || type === 'fill_blank') {
    const blanks = type === 'fill_blank' && Array.isArray(c.blanks) && c.blanks.length ? c.blanks : [{ id: 'a0' }];
    const inputs = blanks.map((b, idx) => {
      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'sv-input';
      input.placeholder = String((b && b.placeholder) || c.placeholder || 'Answer ' + (idx + 1));
      root.appendChild(input);
      return input;
    });
    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'sv-primary';
    submitBtn.textContent = 'Submit Answer';
    submitBtn.addEventListener('click', () => {
      const answers = inputs.map((el) => el.value.trim());
      if (answers.some((a) => !a)) return;
      submit({ kind: 'exact_text', answers });
    });
    root.appendChild(submitBtn);
  } else if (type === 'matching') {
    const left = Array.isArray(c.left) ? c.left : [];
    const right = Array.isArray(c.right) ? c.right : [];
    const pairs = left.map((l, idx) => ({ left: l.id, right: right[idx % Math.max(1, right.length)]?.id || '' }));
    const list = document.createElement('div');
    list.className = 'sv-grid';
    left.forEach((l, idx) => {
      const select = document.createElement('select');
      select.className = 'sv-input';
      right.forEach((r) => {
        const opt = document.createElement('option');
        opt.value = r.id;
        opt.textContent = String(l.label || l.id) + ' -> ' + String(r.label || r.id);
        select.appendChild(opt);
      });
      select.value = pairs[idx].right;
      select.addEventListener('change', () => { pairs[idx].right = select.value; });
      list.appendChild(select);
    });
    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'sv-primary';
    submitBtn.textContent = 'Submit Pairs';
    submitBtn.addEventListener('click', () => submit({ kind: 'matching_pairs', pairs }));
    root.append(list, submitBtn);
  } else {
    const choices = Array.isArray(c.choices) ? c.choices : [];
    const order = choices.map((ch) => ch.id);
    const list = document.createElement('div');
    list.className = 'sv-grid';
    function redraw() {
      list.replaceChildren();
      order.forEach((id, idx) => {
        const ch = choices.find((x) => x.id === id) || { id, label: id };
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sv-btn';
        btn.textContent = formatOptionText(String(ch.label || id), idx);
        btn.addEventListener('click', () => {
          if (idx > 0) {
            const tmp = order[idx - 1];
            order[idx - 1] = order[idx];
            order[idx] = tmp;
            redraw();
          }
        });
        list.appendChild(btn);
      });
    }
    redraw();
    const submitBtn = document.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'sv-primary';
    submitBtn.textContent = 'Submit Order';
    submitBtn.addEventListener('click', () => submit({ kind: 'sequence_order', order }));
    root.append(list, submitBtn);
  }

  container.replaceChildren(root);
  return () => {
    container.replaceChildren();
  };
}
`;
}

function buildStarterCss(): string {
  return `/* Shared StudyVerse module styles */
.sv-stage {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.sv-title {
  margin: 0;
  font-size: 18px;
  font-weight: 700;
  color: #f8fafc;
}

.sv-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.sv-btn {
  padding: 12px 14px;
  border-radius: 10px;
  border: 2px solid #334155;
  background: #1e293b;
  color: #f8fafc;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  transition: border-color 0.15s ease, background-color 0.15s ease;
}

.sv-btn:hover {
  border-color: #818cf8;
}

.sv-btn.active {
  border-color: #818cf8;
  background: #312e81;
}

.sv-primary {
  align-self: flex-start;
  padding: 10px 18px;
  border-radius: 8px;
  border: 0;
  background: #4f46e5;
  color: #ffffff;
  font-weight: 600;
  cursor: pointer;
}

.sv-input {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid #475569;
  background: #0f172a;
  color: #f8fafc;
  font-size: 15px;
}
`;
}

function buildStarterConfigJson(itemType: StudyItemType): string {
  return JSON.stringify(
    {
      studyItemType: itemType,
      accentColor: '#4f46e5',
      surfaceColor: '#1e293b',
      borderColor: '#334155',
      showIndexNumbers: true,
    },
    null,
    2
  );
}

function buildStarterHelpersJs(itemType: StudyItemType): string {
  return `import config from './config.json';

export function getTheme() {
  return {
    accent: config.accentColor || '#4f46e5',
    surface: config.surfaceColor || '#1e293b',
    border: config.borderColor || '#334155',
    showIndexNumbers: config.showIndexNumbers !== false,
  };
}

export function formatOptionText(text, idx) {
  return config.showIndexNumbers === false ? text : (idx + 1) + '. ' + text;
}

export function getStageHeading(item) {
  const c = (item && item.content) || {};
  return c.question || c.prompt || c.instructions || c.front || 'Study Challenge (${itemType})';
}
`;
}

export function generateModuleStarterFiles(
  framework: GameFrameworkId,
  supportedTypes: StudyItemType | StudyItemType[]
): StarterProjectSpec {
  if (framework !== 'vanilla') {
    throw new Error(`Unsupported game framework "${String(framework)}". Only Vanilla JS is supported.`);
  }
  const itemType = Array.isArray(supportedTypes)
    ? supportedTypes[0] ?? 'multiple_choice'
    : supportedTypes;

  const entryFile = getDefaultEntryFilePath(framework);
  const entryContent = buildVanillaEntryFile(itemType);

  return {
    entryFile,
    files: [
      { path: entryFile, content: entryContent },
      { path: 'src/helpers.js', content: buildStarterHelpersJs(itemType) },
      { path: 'src/styles.css', content: buildStarterCss() },
      { path: 'src/config.json', content: buildStarterConfigJson(itemType) },
    ],
  };
}
