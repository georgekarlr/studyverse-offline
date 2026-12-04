import { STARTER_ANSWER_CONTROLS } from './starterAnswerControls';
import { LOCAL_HTML_PROPOSAL_DECODER, LOCAL_GAME_RESPONSE_NORMALIZER } from './localHtmlModuleSdk';
import type {
  GameFileLanguage,
  GameFrameworkId,
  GameModuleFile,
  StudyItemType,
} from '../types/study';
import { transpileJsx } from './frameworkCompiler';
import { REACT_SANDBOX_IIFE } from './reactSandboxRuntime';
import {localThreeModuleFactory,type LocalThreeBundle} from './runtime/localThreeBundle';
import {localBabylonModuleFactory,type LocalBabylonBundle} from './runtime/localBabylonBundle';
import {findHtmlEntry,parseLocalHtmlEntry} from './localHtmlEntry';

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
  if (lower.endsWith('.jsx')) return 'jsx';
  if (lower.endsWith('.css')) return 'css';
  if (lower.endsWith('.json')) return 'json';
  if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'html';
  return 'js';
}

export function getDefaultEntryFilePath(framework: GameFrameworkId): string {
  if (framework === 'react') return 'src/Game.jsx';
  if (framework === 'web_components') return 'src/StudyGameElement.js';
  return 'src/main.js';
}

export function isScriptFile(filePath: string): boolean {
  const lang = getFileLanguage(filePath);
  return lang === 'js' || lang === 'jsx';
}

export function isEntryFile(path: string): boolean { return isScriptFile(path) || getFileLanguage(path)==='html'; }

export function resolveModulePath(
  fromPath: string,
  specifier: string,
  availablePaths: Set<string>,
  allowThree=false,
  allowBabylon=false
): string | null {
  const trimmed = specifier.trim();
  if(allowThree&&trimmed==='three')return '__builtin:three';
  if(allowBabylon&&trimmed==='@babylonjs/core')return '__builtin:@babylonjs/core';
  if (trimmed === 'react' || trimmed === 'react-dom' || trimmed === 'react-dom/client') {
    return `__builtin:${trimmed}`;
  }

  let candidateBase = '';
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    const parts = normalizeFilePath(fromPath).split('/');
    parts.pop();
    const dir = parts.join('/');
    candidateBase = normalizeFilePath(dir ? `${dir}/${trimmed}` : trimmed);
  } else {
    candidateBase = normalizeFilePath(trimmed);
  }

  if (!candidateBase) return null;

  const candidates = [
    candidateBase,
    `${candidateBase}.js`,
    `${candidateBase}.jsx`,
    `${candidateBase}.json`,
    `${candidateBase}.css`,
    `${candidateBase}/index.js`,
    `${candidateBase}/index.jsx`,
  ];

  for (const c of candidates) {
    if (availablePaths.has(c)) return c;
  }
  return null;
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
  unresolvedImports: Array<{ specifier: string; line: number }>;
}

export function transformModuleImportsAndExports(
  source: string,
  filePath: string,
  availablePaths: Set<string>,
  idMap?: Map<string, string>,
  allowThree=false,
  allowBabylon=false
): TransformedModuleResult {
  const imports: ParsedImport[] = [];
  const unresolvedImports: Array<{ specifier: string; line: number }> = [];
  const deferredExports: string[] = [];
  let importCounter = 0;

  let out = '';
  let i = 0;
  let braceDepth = 0;
  let atStatementStart = true;

  while (i < source.length) {
    const ch = source[i];

    // Comments and strings pass through untouched
    if (
      ch === "'" ||
      ch === '"' ||
      ch === '`' ||
      (ch === '/' && (source[i + 1] === '/' || source[i + 1] === '*'))
    ) {
      const next = skipCommentOrString(source, i);
      out += source.slice(i, next);
      if (ch !== '/') {
        atStatementStart = false;
      }
      i = next;
      continue;
    }

    if (/\s/.test(ch)) {
      out += ch;
      i++;
      continue;
    }

    if (ch === '{') {
      braceDepth++;
      out += ch;
      atStatementStart = true;
      i++;
      continue;
    }

    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      out += ch;
      atStatementStart = true;
      i++;
      continue;
    }

    if (ch === ';') {
      out += ch;
      atStatementStart = true;
      i++;
      continue;
    }

    // Handle top-level ES import / export statements
    if (braceDepth === 0 && atStatementStart) {
      if (source.startsWith('import', i) && /[\s'"*{]/.test(source[i + 6] ?? '')) {
        const stmtEnd = readStatementEnd(source, i);
        const stmt = source.slice(i, stmtEnd).trim();
        const line = getLineNumberAt(source, i);

        // Side-effect import: import './styles.css';
        const sideEffectMatch = stmt.match(/^import\s+(['"])([^'"]+)\1\s*;?$/);
        if (sideEffectMatch) {
          const spec = sideEffectMatch[2];
          const resolved = resolveModulePath(filePath, spec, availablePaths,allowThree,allowBabylon);
          if (!resolved) unresolvedImports.push({ specifier: spec, line });
          const target = (resolved && idMap?.get(resolved)) ?? resolved ?? spec;
          const codeLine = `__require(${JSON.stringify(target)});`;
          imports.push({ specifier: spec, bindingsCode: codeLine, resolvedPath: resolved, line });
          out += codeLine + '\n';
          i = stmtEnd;
          atStatementStart = true;
          continue;
        }

        // Clause import: import <clause> from 'spec';
        const fromMatch = stmt.match(/^import\s+([\s\S]+?)\s+from\s+(['"])([^'"]+)\2\s*;?$/);
        if (fromMatch) {
          const clause = fromMatch[1];
          const spec = fromMatch[3];
          const resolved = resolveModulePath(filePath, spec, availablePaths,allowThree,allowBabylon);
          if (!resolved) unresolvedImports.push({ specifier: spec, line });
          const target = (resolved && idMap?.get(resolved)) ?? resolved ?? spec;
          const varName = `__imp_${importCounter++}`;
          const bindings = parseImportClause(clause, varName);
          const codeLine = `var ${varName} = __require(${JSON.stringify(target)}); ${bindings}`;
          imports.push({ specifier: spec, bindingsCode: codeLine, resolvedPath: resolved, line });
          out += codeLine + '\n';
          i = stmtEnd;
          atStatementStart = true;
          continue;
        }
      }

      if (source.startsWith('export', i) && /\s|\{/.test(source[i + 6] ?? '')) {
        const rest = source.slice(i);

        // export default function Foo(...)
        const defaultFnMatch = rest.match(/^export\s+default\s+(async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (defaultFnMatch) {
          const prefixLen = rest.indexOf(defaultFnMatch[1] ? 'async' : 'function');
          out += 'exports.__esModule = true; ';
          deferredExports.push(`exports.default = ${defaultFnMatch[2]};`);
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export default class Foo ...
        const defaultClsMatch = rest.match(/^export\s+default\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (defaultClsMatch) {
          const prefixLen = rest.indexOf('class');
          out += 'exports.__esModule = true; ';
          deferredExports.push(`exports.default = ${defaultClsMatch[1]};`);
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export default <expr>
        const defaultExprMatch = rest.match(/^export\s+default\s+/);
        if (defaultExprMatch) {
          out += 'exports.__esModule = true; exports.default = ';
          i += defaultExprMatch[0].length;
          atStatementStart = false;
          continue;
        }

        // export [async] function name
        const namedFnMatch = rest.match(/^export\s+(async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (namedFnMatch) {
          const prefixLen = rest.indexOf(namedFnMatch[1] ? 'async' : 'function');
          out += 'exports.__esModule = true; ';
          deferredExports.push(`exports.${namedFnMatch[2]} = ${namedFnMatch[2]};`);
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export class Name
        const namedClsMatch = rest.match(/^export\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (namedClsMatch) {
          const prefixLen = rest.indexOf('class');
          out += 'exports.__esModule = true; ';
          deferredExports.push(`exports.${namedClsMatch[1]} = ${namedClsMatch[1]};`);
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export const|let|var ident = ...
        const namedVarMatch = rest.match(/^export\s+(const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (namedVarMatch) {
          const prefixLen = rest.indexOf(namedVarMatch[1]);
          out += 'exports.__esModule = true; ';
          deferredExports.push(`exports.${namedVarMatch[2]} = ${namedVarMatch[2]};`);
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export { a, b as c } [from './mod']
        const exportListMatch = rest.match(
          /^export\s*\{([^}]*)\}(?:\s*from\s*(['"])([^'"]+)\2)?\s*;?/
        );
        if (exportListMatch) {
          const rawSpecs = exportListMatch[1]
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
          const fromSpec = exportListMatch[3];
          const line = getLineNumberAt(source, i);
          if (fromSpec) {
            const resolved = resolveModulePath(filePath, fromSpec, availablePaths,allowThree,allowBabylon);
            if (!resolved) unresolvedImports.push({ specifier: fromSpec, line });
            const target = (resolved && idMap?.get(resolved)) ?? resolved ?? fromSpec;
            const varName = `__reexp_${importCounter++}`;
            const assigns = rawSpecs
              .map((spec) => {
                const asMatch = spec.match(
                  /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/
                );
                if (asMatch) return `exports.${asMatch[2]} = ${varName}.${asMatch[1]};`;
                return `exports.${spec} = ${varName}.${spec};`;
              })
              .join(' ');
            out += `exports.__esModule = true; var ${varName} = __require(${JSON.stringify(
              target
            )}); ${assigns}\n`;
            imports.push({
              specifier: fromSpec,
              bindingsCode: '',
              resolvedPath: resolved,
              line,
            });
          } else {
            const assigns = rawSpecs
              .map((spec) => {
                const asMatch = spec.match(
                  /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/
                );
                if (asMatch) return `exports.${asMatch[2]} = ${asMatch[1]};`;
                return `exports.${spec} = ${spec};`;
              })
              .join(' ');
            out += `exports.__esModule = true; ${assigns}\n`;
          }
          i += exportListMatch[0].length;
          atStatementStart = true;
          continue;
        }
      }
    }

    // Track relative require('./...') for diagnostics without altering code
    if (source.startsWith('require', i) && !/[A-Za-z0-9_$]/.test(source[i - 1] ?? '')) {
      const reqMatch = source
        .slice(i)
        .match(/^require\(\s*(['"])([^'"]+)\1\s*\)/);
      if (reqMatch) {
        const spec = reqMatch[2];
        const resolved = (allowThree&&spec==='three'||allowBabylon&&spec==='@babylonjs/core')?null:resolveModulePath(filePath, spec, availablePaths,allowThree,allowBabylon);
        const line = getLineNumberAt(source, i);
        if (!resolved) {
          unresolvedImports.push({ specifier: spec, line });
        }
      }
    }

    out += ch;
    atStatementStart = false;
    i++;
  }

  if (deferredExports.length > 0) {
    out += `\n${deferredExports.join('\n')}\n`;
  }

  return { code: out, imports, unresolvedImports };
}

/* -------------------------------------------------------------------------- */
/* STATIC DIAGNOSTICS / PROBLEMS CHECKER                                      */
/* -------------------------------------------------------------------------- */

export function validateProjectFiles(
  framework: GameFrameworkId,
  files: GameModuleFile[],
  entryFile: string,
  allowThree=false,
  allowBabylon=false
): ProjectDiagnostic[] {
  const diagnostics: ProjectDiagnostic[] = [];
  const normalizedEntry = normalizeFilePath(entryFile);
  const availablePaths = new Set(files.map((f) => normalizeFilePath(f.path)));
  if(allowThree&&allowBabylon){
    const source={framework,files,entryFile,sourceCode:''};
    if(projectUsesLocalThree(source)&&projectUsesLocalBabylon(source))diagnostics.push({filePath:normalizedEntry||getDefaultEntryFilePath(framework),severity:'error',message:'Choose one local 3D engine per project.'});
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
      message: `Entry file "${normalizedEntry}" must be a .js, .jsx or .html file.`,
    });
  }

  if(getFileLanguage(normalizedEntry)==='html'&&availablePaths.has(normalizedEntry)){
    try{parseLocalHtmlEntry(normalizedEntry,files.map(f=>({...f,path:normalizeFilePath(f.path)})));}
    catch(e){diagnostics.push({filePath:normalizedEntry,severity:'error',message:e instanceof Error?e.message:String(e)});}
  }
  for (const file of files) {
    const path = normalizeFilePath(file.path);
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
      // Lightweight brace balance check for CSS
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

    // JS / JSX checks: import resolution + JSX transform + JS syntax parse
    const transformed = transformModuleImportsAndExports(file.content, path, availablePaths,undefined,allowThree&&framework==='vanilla'&&getFileLanguage(normalizedEntry)==='js',allowBabylon&&framework==='vanilla'&&getFileLanguage(normalizedEntry)==='js');
    for (const missing of transformed.unresolvedImports) {
      diagnostics.push({
        filePath: path,
        severity: 'error',
        line: missing.line,
        message: `Cannot find module "${missing.specifier}" (line ${missing.line}).`,
      });
    }

    const compiledJs =
      lang === 'jsx' || framework === 'react'
        ? transpileJsx(transformed.code)
        : transformed.code;

    try {
      // Syntax-check only (does not execute)
      new Function('module', 'exports', '__require', compiledJs);
    } catch (err) {
      diagnostics.push({
        filePath: path,
        severity: 'error',
        message: `Syntax error: ${err instanceof Error ? err.message : String(err)}`,
      });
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
  immersive?: boolean;
  standaloneResponsive?: boolean;
  threeBundle?:LocalThreeBundle;
  babylonBundle?:LocalBabylonBundle;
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

/** Source itself declares the local engine dependency; no hidden draft flag. */
type LocalEngineSource={framework:GameFrameworkId;files?:GameModuleFile[];entryFile?:string;sourceCode:string};
export function projectUsesLocalEngine(opts:LocalEngineSource,engine:'three'|'babylon'):boolean {
  const project=normalizeProjectFiles(opts.framework,opts.files,opts.entryFile,opts.sourceCode);
  const paths=new Set(project.files.map(f=>f.path));
  const spec=engine==='three'?'three':'@babylonjs/core';
  return project.files.some(file=>isScriptFile(file.path)&&file.content.includes(spec)&&transformModuleImportsAndExports(file.content,file.path,paths,undefined,engine==='three',engine==='babylon').imports.some(i=>i.resolvedPath==='__builtin:'+spec));
}
export function projectUsesLocalThree(opts:LocalEngineSource):boolean{return projectUsesLocalEngine(opts,'three');}
export function projectUsesLocalBabylon(opts:LocalEngineSource):boolean{return projectUsesLocalEngine(opts,'babylon');}

export interface CompiledMultiFileRuntime {
  entryModuleId: string;
  htmlEntry: boolean;
  beforeEntry: string;
  cssTags: string[];
  cssMap: Record<string, string>;
  moduleFactories: string[];
  reactRuntimeScript: string;
  reactHelpers: string;
  canvasSetup: string;
  mountCode: string;
}

export function compileMultiFileRuntime(opts: {
  framework: GameFrameworkId;
  files?: GameModuleFile[];
  entryFile?: string;
  sourceCode: string;
  opaqueModuleIds?: boolean;
  immersive?: boolean;
  threeBundle?:LocalThreeBundle;
  babylonBundle?:LocalBabylonBundle;
}): CompiledMultiFileRuntime {
  const { framework, opaqueModuleIds = false } = opts;
  const project = normalizeProjectFiles(
    framework,
    opts.files,
    opts.entryFile,
    opts.sourceCode
  );

  const availablePaths = new Set(project.files.map((f) => f.path));
  const idMap = new Map<string, string>();
  project.files.forEach((f, idx) => {
    idMap.set(f.path, opaqueModuleIds ? `m${idx}` : f.path);
  });

  const htmlEntry=getFileLanguage(project.entryFile)==='html';
  const requiresThree=projectUsesLocalThree(opts),requiresBabylon=projectUsesLocalBabylon(opts);
  if(requiresThree&&requiresBabylon||opts.threeBundle&&opts.babylonBundle)throw Error('Choose one local 3D engine per project.');
  if((requiresThree||requiresBabylon||opts.threeBundle||opts.babylonBundle)&&(framework!=='vanilla'||getFileLanguage(project.entryFile)!=='js'))throw Error('Local 3D engines require a Vanilla JavaScript entry.');
  if(requiresThree&&!opts.threeBundle)throw Error('Prepare the local Three.js engine before compiling.');
  if(requiresBabylon&&!opts.babylonBundle)throw Error('Prepare the local Babylon.js engine before compiling.');
  if((requiresThree||requiresBabylon)&&validateProjectFiles(framework,project.files,project.entryFile,requiresThree,requiresBabylon).some(d=>d.severity==='error'))throw Error('Fix local 3D project errors before compiling.');
  let usesThree=false,usesBabylon=false;
  const html=htmlEntry?parseLocalHtmlEntry(project.entryFile,project.files):null;
  const actualEntry=html?.scripts[0]??project.entryFile;
  const entryModuleId = idMap.get(actualEntry) ?? actualEntry;
  const cssTags: string[] = [];
  const cssMap: Record<string, string> = {};
  const moduleFactories: string[] = [];

  const orderedFiles=html?[...html.styles.map(p=>project.files.find(f=>f.path===p)!),...project.files.filter(f=>!html.styles.includes(f.path))]:project.files;
  for (const file of orderedFiles) {
    const lang = getFileLanguage(file.path);
    if(lang==='html')continue;
    const moduleId = idMap.get(file.path) ?? file.path;
    const keyLiteral = JSON.stringify(moduleId);

    if (lang === 'css') {
      const safeCss = file.content.replace(/<\/style>/gi, '<\\/style>');
      if(!html||html.styles.includes(file.path))cssTags.push(
        opaqueModuleIds
          ? `<style>\n${safeCss}\n</style>`
          : `<style data-file=${keyLiteral}>\n${safeCss}\n</style>`
      );
      cssMap[moduleId] = file.content;
      moduleFactories.push(
        `${keyLiteral}: function(module) { module.exports = ${JSON.stringify(file.content)}; }`
      );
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

    const transformed = transformModuleImportsAndExports(
      file.content,
      file.path,
      availablePaths,
      opaqueModuleIds ? idMap : undefined,
      Boolean(opts.threeBundle),Boolean(opts.babylonBundle)
    );
    if(transformed.imports.some(entry=>entry.resolvedPath==='__builtin:three'))usesThree=true;
    if(transformed.imports.some(entry=>entry.resolvedPath==='__builtin:@babylonjs/core'))usesBabylon=true;
    const compiled =
      lang === 'jsx' || framework === 'react'
        ? transpileJsx(transformed.code)
        : transformed.code;
    const safeCode = compiled.replace(/<\/script>/gi, '<\\/script>');
    const entryAutoExport =
      file.path === project.entryFile
        ? framework === 'react'
          ? `\nif (!exports.default && typeof Game === 'function') exports.default = Game;\nif (!exports.renderGame && typeof renderGame === 'function') exports.renderGame = renderGame;`
          : framework === 'web_components'
          ? `\nif (!exports.default && typeof StudyGameElement === 'function') exports.default = StudyGameElement;\nif (!exports.renderGame && typeof renderGame === 'function') exports.renderGame = renderGame;`
          : `\nif (!exports.default && !exports.renderGame && typeof renderGame === 'function') exports.renderGame = renderGame;`
        : '';

    moduleFactories.push(
      `${keyLiteral}: function(module, exports, __require) {\nvar require = __require;\n${safeCode}${entryAutoExport}\n}`
    );
  }

  if(usesThree&&opts.threeBundle)moduleFactories.push(localThreeModuleFactory(opts.threeBundle));
  if(usesBabylon&&opts.babylonBundle)moduleFactories.push(localBabylonModuleFactory(opts.babylonBundle));
  const reactRuntimeScript =
    !htmlEntry && framework === 'react' ? `<script>${REACT_SANDBOX_IIFE}</script>` : '';

  const reactHelpers =
    !htmlEntry && framework === 'react'
      ? `
      var React = window.React;
      var ReactDOM = window.ReactDOM;
      var useState = React.useState;
      var useEffect = React.useEffect;
      var useMemo = React.useMemo;
      var useRef = React.useRef;
      var useCallback = React.useCallback;
      `
      : '';

  const canvasSetup =
    !htmlEntry && framework === 'canvas2d'
      ? `
      var __canvas = document.createElement('canvas');
      __canvas.style.cssText = '${opts.immersive?'width:100%;height:100dvh;display:block;cursor:pointer;':'width:100%;height:300px;display:block;border-radius:10px;cursor:pointer;'}';
      ${opts.standaloneResponsive?"if(__standalonePresentation)__canvas.style.cssText='width:100%;height:100dvh;display:block;cursor:pointer';":''}
      __canvas.tabIndex = 0;
      __container.appendChild(__canvas);
      var __dpr = window.devicePixelRatio || 1;
      var __resizeCanvas = function() {
        var rect = __canvas.getBoundingClientRect();
        var w = Math.max(${opts.immersive?1:opts.standaloneResponsive?'__standalonePresentation?1:320':320}, rect.width || 560);
        var h = Math.max(${opts.immersive?1:opts.standaloneResponsive?'__standalonePresentation?1:240':240}, rect.height || 300);
        __dpr = window.devicePixelRatio || 1;
        var targetWidth = Math.round(w * __dpr), targetHeight = Math.round(h * __dpr);
        if (__canvas.width !== targetWidth) __canvas.width = targetWidth;
        if (__canvas.height !== targetHeight) __canvas.height = targetHeight;
        var g2 = __canvas.getContext('2d');
        g2.setTransform(__dpr, 0, 0, __dpr, 0, 0);
      };
      __resizeCanvas();
      var __canvasObserver=null;
      ${opts.immersive||opts.standaloneResponsive?`if(${opts.immersive?'true':'__standalonePresentation'}){if(typeof ResizeObserver==='function'){__canvasObserver=new ResizeObserver(__resizeCanvas);__canvasObserver.observe(__canvas);}else window.addEventListener('resize',__resizeCanvas);}`:''}
      var __g = __canvas.getContext('2d');
      var __frameCb = null;
      var __pointerCb = null;
      var __keyCb = null;
      ctx.canvas = __canvas;
      ctx.g = __g;
      ctx.onFrame = function(fn) { __frameCb = fn; };
      ctx.onPointer = function(fn) { __pointerCb = fn; };
      ctx.onKey = function(fn) { __keyCb = fn; };
      __canvas.addEventListener('click', function(ev) {
        if (!__pointerCb) return;
        var rect = __canvas.getBoundingClientRect();
        __pointerCb(ev.clientX - rect.left, ev.clientY - rect.top);
      });
      var __keyListener = function(ev) {
        if (__keyCb) __keyCb(ev.key);
      };
      window.addEventListener('keydown', __keyListener);
      var __lastTime = performance.now();
      var __rafId = 0;
      var __disposed = false;
      var __loop = function(now) {
        if (__disposed || !__container.contains(__canvas)) return;
        var dt = Math.min(0.1, (now - __lastTime) / 1000);
        __lastTime = now;
        if (__frameCb) {
          try { __frameCb(dt, now / 1000); } catch (e) { __reportError(e); return; }
        }
        __rafId = requestAnimationFrame(__loop);
      };
      __rafId = requestAnimationFrame(__loop);
      if (typeof __cleanupFn !== 'undefined') {
        __cleanupFn = function() {
          __disposed = true;
          cancelAnimationFrame(__rafId);
          window.removeEventListener('keydown', __keyListener);
          if(__canvasObserver)__canvasObserver.disconnect();
          window.removeEventListener('resize',__resizeCanvas);
        };
      }
      `
      : '';

  const beforeEntry=html?`\n__container.style.display='contents';\n__container.innerHTML=${JSON.stringify(html.body).replace(/</g,'\\u003c')};\nvar __moduleItem=Object.assign({},__item,{id:typeof __item.id==='string'&&__item.id?__item.id:'offline-study-item'});\nwindow.GameSDK={module:Object.freeze({getItem:async function(){return __moduleItem;},submitAnswer:async function(proposal){if(__submitted)throw new Error('Answer already submitted.');var decode=(${LOCAL_HTML_PROPOSAL_DECODER});ctx.submit(decode(__moduleItem,proposal));return {ok:true};},exitToStandard:async function(){if(window.parent!==window)window.parent.postMessage({type:'STUDYVERSE_EXIT',token:__token},'*');else window.location.reload();}})};\n`:'';
  const mountCode =
    html ? html.scripts.slice(1).map(p=>`__requireFrom(${JSON.stringify(entryModuleId)},${JSON.stringify(idMap.get(p)??p)});`).join('\n') : framework === 'react'
      ? `
      var root = ReactDOM.createRoot(__container);
      if (typeof __cleanupFn !== 'undefined') {
        __cleanupFn = function() { try { root.unmount(); } catch (_e) {} };
      }
      var ReactComp = (__entryExports && typeof __entryExports.default === 'function')
        ? __entryExports.default
        : (__entryExports && typeof __entryExports.Game === 'function')
        ? __entryExports.Game
        : (typeof __entryExports === 'function' ? __entryExports : null);
      if (ReactComp) {
        root.render(React.createElement(ReactComp, { item: __item, submit: ctx.submit }));
      } else if (__entryExports && typeof __entryExports.renderGame === 'function') {
        __entryExports.renderGame(ctx);
      } else {
        throw new Error('Export a Game({ item, submit }) React component or renderGame(ctx) from ' + ${JSON.stringify(
          entryModuleId
        )});
      }
      `
      : framework === 'web_components'
      ? `
      var ElClass = (__entryExports && typeof __entryExports.default === 'function')
        ? __entryExports.default
        : (__entryExports && typeof __entryExports.StudyGameElement === 'function')
        ? __entryExports.StudyGameElement
        : (typeof __entryExports === 'function' ? __entryExports : null);
      if (ElClass) {
        var tag = ElClass.__svTag;
        if (!tag) {
          tag = 'study-game-' + Math.random().toString(36).slice(2, 7);
          ElClass.__svTag = tag;
          customElements.define(tag, ElClass);
        }
        var el = document.createElement(tag);
        el.ctx = ctx;
        __container.appendChild(el);
      } else if (__entryExports && typeof __entryExports.renderGame === 'function') {
        __entryExports.renderGame(ctx);
      } else {
        throw new Error('Export class StudyGameElement extends HTMLElement from ' + ${JSON.stringify(
          entryModuleId
        )});
      }
      `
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
      ${usesThree||usesBabylon?`var __gameCleanup = fn(ctx);
      if (typeof __cleanupFn !== 'undefined' && typeof __gameCleanup === 'function') __cleanupFn = __gameCleanup;`:'fn(ctx);'}
      `;

  return {
    entryModuleId,
    htmlEntry,
    beforeEntry,
    cssTags,
    cssMap,
    moduleFactories,
    reactRuntimeScript,
    reactHelpers,
    canvasSetup,
    mountCode,
  };
}

export function buildMultiFileSandboxSrcDoc(opts: MultiFileSandboxOptions): string {
  const { framework, publicItemPayload, token, immersive = false } = opts;
  const compiled = compileMultiFileRuntime({
    framework,
    files: opts.files,
    entryFile: opts.entryFile,
    sourceCode: opts.sourceCode,
    opaqueModuleIds: false,
    immersive,
    threeBundle:opts.threeBundle,babylonBundle:opts.babylonBundle,
  });

  const serializedItem = JSON.stringify(publicItemPayload).replace(/<\/script>/gi, '<\\/script>');
  const serializedToken = JSON.stringify(token);
  const {
    entryModuleId,
    htmlEntry,
    beforeEntry,
    cssTags,
    cssMap,
    moduleFactories,
    reactRuntimeScript,
    reactHelpers,
    canvasSetup,
    mountCode,
  } = compiled;

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
${htmlEntry?'':`<style>
  * { box-sizing: border-box; font-family: system-ui, -apple-system, sans-serif; }
  html, body { margin: 0; padding: ${immersive?0:14}px; background: #0f172a; color: #f8fafc; min-height: 100%; }
  button:focus-visible, input:focus-visible { outline: 2px solid #818cf8; outline-offset: 2px; }
</style>`}
${cssTags.join('\n')}
${reactRuntimeScript}
</head>
<body>
<div id="game-root"></div>
<script>
(function() {
  var __submitted = false;
  var __token = ${serializedToken};
  var __item = ${serializedItem};
  var __container = document.getElementById('game-root');
  window.__STUDYVERSE_CSS__ = ${JSON.stringify(cssMap).replace(/<\/script>/gi, '<\\/script>')};

  function __reportError(err) {
    var msg = err && err.message ? err.message : String(err);
    window.parent.postMessage({ type: 'STUDYVERSE_ERROR', token: __token, message: msg }, '*');
  }

  function __formatArg(arg) {
    if (typeof arg === 'string') return arg;
    if (arg instanceof Error) return arg.message || String(arg);
    try { return JSON.stringify(arg); } catch (_e) { return String(arg); }
  }

  ['log', 'info', 'warn', 'error'].forEach(function(level) {
    var orig = console[level];
    console[level] = function() {
      var args = Array.prototype.slice.call(arguments);
      if (orig) orig.apply(console, args);
      window.parent.postMessage({
        type: 'STUDYVERSE_CONSOLE',
        token: __token,
        level: level,
        text: args.map(__formatArg).join(' ')
      }, '*');
    };
  });

  window.addEventListener('error', function(ev) {
    __reportError(ev.error || ev.message || 'Runtime error in custom module');
  });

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
    ${reactHelpers}
    var __modules = {
      ${moduleFactories.join(',\n      ')}
    };
    var __cache = {};

    function __resolveRuntime(fromPath, request) {
      if (request === 'react' || request === 'react-dom' || request === 'react-dom/client') {
        return '__builtin:' + request;
      }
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
      var tries = [base, base + '.js', base + '.jsx', base + '.json', base + '.css', base + '/index.js', base + '/index.jsx'];
      for (var k = 0; k < tries.length; k++) {
        if (__modules[tries[k]]) return tries[k];
      }
      throw new Error('Cannot find module "' + request + '" imported from "' + fromPath + '"');
    }

    function __requireFrom(fromPath, request) {
      var id = __resolveRuntime(fromPath, request);
      if (id === '__builtin:react') return window.React || {};
      if (id === '__builtin:react-dom' || id === '__builtin:react-dom/client') return window.ReactDOM || {};
      if (__cache[id]) return __cache[id].exports;
      var mod = { exports: {} };
      __cache[id] = mod;
      var factory = __modules[id];
      if (!factory) throw new Error('Module not found: ' + id);
      factory(mod, mod.exports, function(nextReq) { return __requireFrom(id, nextReq); });
      return mod.exports;
    }

    ${beforeEntry}
    ${canvasSetup}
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
/* MULTI-FILE STARTER PROJECT TEMPLATES (4 FRAMEWORKS x 8 ITEM TYPES)         */
/* -------------------------------------------------------------------------- */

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

function buildReactEntryFile(itemType: StudyItemType): string {
  const header = `import React, { useState } from 'react';
import './styles.css';
import { formatOptionText, getStageHeading, getTheme } from './helpers.js';

// Supported Study Item Type: ${itemType}`;

  if (itemType === 'multiple_choice') {
    return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();

  return (
    <div className="sv-stage">
      <h3 className="sv-title">{getStageHeading(item)}</h3>
      <div className="sv-grid">
        {(c.options || []).map((opt, idx) => (
          <button
            key={opt.id}
            type="button"
            className="sv-btn"
            style={{ background: theme.surface, borderColor: theme.border }}
            onClick={() => {
              console.log('Selected choice:', opt.id);
              submit({ kind: 'single_choice', choiceId: opt.id });
            }}
          >
            {formatOptionText(opt.text, idx)}
          </button>
        ))}
      </div>
    </div>
  );
}
`;
  }

  if (itemType === 'multiple_select') {
    return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();
  const [selectedIds, setSelectedIds] = useState([]);

  const toggleId = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  return (
    <div className="sv-stage">
      <h3 className="sv-title">{getStageHeading(item)}</h3>
      <div className="sv-grid">
        {(c.options || []).map((opt, idx) => {
          const active = selectedIds.includes(opt.id);
          return (
            <button
              key={opt.id}
              type="button"
              className={active ? 'sv-btn active' : 'sv-btn'}
              onClick={() => toggleId(opt.id)}
            >
              {formatOptionText(opt.text, idx)}
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="sv-primary"
        style={{ background: theme.accent }}
        onClick={() => submit({ kind: 'multiple_select', choiceIds: selectedIds })}
      >
        Submit Selection ({selectedIds.length})
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();
  const [flipped, setFlipped] = useState(false);

  return (
    <div className="sv-stage">
      <button
        type="button"
        className="sv-btn"
        style={{ textAlign: 'center', padding: 24, borderColor: theme.accent }}
        onClick={() => setFlipped((f) => !f)}
      >
        {flipped ? c.back : c.front + ' (Click to flip)'}
      </button>
      <button
        type="button"
        className="sv-primary"
        style={{ background: theme.accent }}
        onClick={() => submit({ kind: 'flashcard', reviewed: true })}
      >
        Mark as Reviewed
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'short_answer' || itemType === 'fill_blank') {
    return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();
  const blanks = c.blanks || [{ id: 'b1', placeholder: c.placeholder || 'Type answer...' }];
  const [answers, setAnswers] = useState(() => blanks.map(() => ''));

  const updateBlank = (idx, val) => {
    setAnswers((prev) => prev.map((a, i) => (i === idx ? val : a)));
  };

  return (
    <div className="sv-stage">
      <h3 className="sv-title">{getStageHeading(item)}</h3>
      {blanks.map((b, idx) => (
        <input
          key={b.id || idx}
          type="text"
          className="sv-input"
          value={answers[idx] || ''}
          onChange={(e) => updateBlank(idx, e.target.value)}
          placeholder={b.placeholder || 'Blank #' + (idx + 1)}
        />
      ))}
      <button
        type="button"
        className="sv-primary"
        style={{ background: theme.accent }}
        onClick={() => submit({ kind: 'exact_text', answers })}
      >
        Submit Answer
      </button>
    </div>
  );
}
`;
  }

  if (itemType === 'ordering') {
    return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();
  const [order, setOrder] = useState(() => (c.choices || []).map((x) => x.id));

  const moveUp = (idx) => {
    if (idx === 0) return;
    setOrder((prev) => {
      const next = [...prev];
      const tmp = next[idx - 1];
      next[idx - 1] = next[idx];
      next[idx] = tmp;
      return next;
    });
  };

  return (
    <div className="sv-stage">
      <h3 className="sv-title">{getStageHeading(item)}</h3>
      {order.map((id, idx) => {
        const ch = (c.choices || []).find((x) => x.id === id);
        return (
          <div
            key={id}
            className="sv-btn"
            style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
          >
            <span>{idx + 1}. {ch ? ch.label : id}</span>
            <button
              type="button"
              disabled={idx === 0}
              onClick={() => moveUp(idx)}
              style={{ padding: '4px 10px', borderRadius: 6, border: '1px solid #475569', background: '#0f172a', color: '#f8fafc', cursor: 'pointer' }}
            >
              Move Up
            </button>
          </div>
        );
      })}
      <button
        type="button"
        className="sv-primary"
        style={{ background: theme.accent }}
        onClick={() => submit({ kind: 'sequence_order', order })}
      >
        Submit Order
      </button>
    </div>
  );
}
`;
  }

  return `${header}

export default function Game({ item, submit }) {
  const c = item.content || {};
  const theme = getTheme();
  const leftItems = (c.left || []);
  const rightItems = (c.right || []);
  const [activeLeft, setActiveLeft] = useState(null);
  const [pairs, setPairs] = useState({});

  return (
    <div className="sv-stage">
      <h3 className="sv-title">{getStageHeading(item)}</h3>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {leftItems.map((l) => (
            <button
              key={l.id}
              type="button"
              className={activeLeft === l.id ? 'sv-btn active' : 'sv-btn'}
              onClick={() => setActiveLeft(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {rightItems.map((r) => (
            <button
              key={r.id}
              type="button"
              className="sv-btn"
              onClick={() => {
                if (!activeLeft) return;
                setPairs((prev) => ({ ...prev, [activeLeft]: r.id }));
                setActiveLeft(null);
              }}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>
      <button
        type="button"
        className="sv-primary"
        style={{ background: theme.accent }}
        onClick={() => {
          submit({ kind: 'matching_pairs', pairs: Object.entries(pairs).map(([left, right]) => ({ left, right })) });
        }}
      >
        Submit Pairs
      </button>
    </div>
  );
}
`;
}

function buildVanillaEntryFile(itemType: StudyItemType): string {
  const header = `import './styles.css';
import { formatOptionText, getStageHeading, getTheme } from './helpers.js';

// Supported Study Item Type: ${itemType}`;

  if (itemType === 'multiple_choice' || itemType === 'multiple_select') {
    const isMulti = itemType === 'multiple_select';
    return `${header}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  const selected = new Set();
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'sv-stage';

  const title = document.createElement('h3');
  title.className = 'sv-title';
  title.textContent = getStageHeading(item);
  wrap.appendChild(title);

  const grid = document.createElement('div');
  grid.className = 'sv-grid';

  (c.options || []).forEach((opt, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sv-btn';
    btn.textContent = formatOptionText(opt.text, idx);
    btn.onclick = () => {
      ${
        isMulti
          ? `if (selected.has(opt.id)) {
        selected.delete(opt.id);
        btn.classList.remove('active');
      } else {
        selected.add(opt.id);
        btn.classList.add('active');
      }`
          : `console.log('Selected choice:', opt.id);
      submit({ kind: 'single_choice', choiceId: opt.id });`
      }
    };
    grid.appendChild(btn);
  });
  wrap.appendChild(grid);

  ${
    isMulti
      ? `const submitBtn = document.createElement('button');
  submitBtn.type = 'button';
  submitBtn.className = 'sv-primary';
  submitBtn.style.background = theme.accent;
  submitBtn.textContent = 'Submit Selection';
  submitBtn.onclick = () => submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });
  wrap.appendChild(submitBtn);`
      : ''
  }

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  let revealed = false;
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'sv-stage';

  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'sv-btn';
  card.style.cssText = 'text-align:center;padding:24px;border-color:' + theme.accent;
  card.textContent = (c.front || '') + ' (Click to flip)';
  card.onclick = () => {
    revealed = !revealed;
    card.textContent = revealed ? (c.back || '') : (c.front || '');
  };
  wrap.appendChild(card);

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'sv-primary';
  doneBtn.style.background = theme.accent;
  doneBtn.textContent = 'Mark Reviewed';
  doneBtn.onclick = () => submit({ kind: 'flashcard', reviewed: true });
  wrap.appendChild(doneBtn);

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'short_answer' || itemType === 'fill_blank') {
    return `${header}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'sv-stage';

  const title = document.createElement('h3');
  title.className = 'sv-title';
  title.textContent = getStageHeading(item);
  wrap.appendChild(title);

  const blanks = (c.blanks || [{ id: 'b1', placeholder: c.placeholder || 'Type answer...' }]);

  const inputs = blanks.map((b) => {
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'sv-input';
    input.placeholder = b.placeholder || 'Type your answer...';
    wrap.appendChild(input);
    return input;
  });

  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sv-primary';
  go.style.background = theme.accent;
  go.textContent = 'Submit Answer';
  go.onclick = () => {
    submit({ kind: 'exact_text', answers: inputs.map((el) => el.value) });
  };
  wrap.appendChild(go);

  container.appendChild(wrap);
}
`;
  }

  if (itemType === 'ordering') {
    return `${header}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  const order = (c.choices || []).map((ch) => ch.id);
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'sv-stage';

  const title = document.createElement('h3');
  title.className = 'sv-title';
  title.textContent = getStageHeading(item);
  wrap.appendChild(title);

  const list = document.createElement('div');
  list.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  const renderRows = () => {
    list.innerHTML = '';
    order.forEach((id, idx) => {
      const ch = (c.choices || []).find((x) => x.id === id);
      const row = document.createElement('div');
      row.className = 'sv-btn';
      row.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
      const label = document.createElement('span');
      label.textContent = (idx + 1) + '. ' + (ch ? ch.label : id);
      row.appendChild(label);

      const up = document.createElement('button');
      up.type = 'button';
      up.textContent = 'Move Up';
      up.disabled = idx === 0;
      up.style.cssText = 'padding:4px 10px;border-radius:6px;border:1px solid #475569;background:#0f172a;color:#f8fafc;cursor:pointer;';
      up.onclick = () => {
        const tmp = order[idx - 1];
        order[idx - 1] = order[idx];
        order[idx] = tmp;
        renderRows();
      };
      row.appendChild(up);
      list.appendChild(row);
    });
  };
  renderRows();
  wrap.appendChild(list);

  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sv-primary';
  go.style.background = theme.accent;
  go.textContent = 'Submit Order';
  go.onclick = () => submit({ kind: 'sequence_order', order });
  wrap.appendChild(go);
  container.appendChild(wrap);
}
`;
  }

  return `${header}

export function renderGame(ctx) {
  const { item, container, submit } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'sv-stage';

  const title = document.createElement('h3');
  title.className = 'sv-title';
  title.textContent = getStageHeading(item);
  wrap.appendChild(title);

  const leftItems = (c.left || []);
  const rightItems = (c.right || []);

  const chosen = {};
  let activeLeft = null;
  const cols = document.createElement('div');
  cols.style.cssText = 'display:grid;grid-template-columns:1fr 1fr;gap:12px;';
  const lCol = document.createElement('div');
  const rCol = document.createElement('div');
  lCol.style.cssText = rCol.style.cssText = 'display:flex;flex-direction:column;gap:8px;';

  leftItems.forEach((l) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sv-btn';
    b.textContent = l.label;
    b.onclick = () => { activeLeft = l.id; };
    lCol.appendChild(b);
  });

  rightItems.forEach((r) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sv-btn';
    b.textContent = r.label;
    b.onclick = () => {
      if (!activeLeft) return;
      chosen[activeLeft] = r.id;
      b.textContent = r.label + ' <- ' + activeLeft;
      b.classList.add('active');
      activeLeft = null;
    };
    rCol.appendChild(b);
  });

  cols.append(lCol, rCol);
  wrap.appendChild(cols);

  const go = document.createElement('button');
  go.type = 'button';
  go.className = 'sv-primary';
  go.style.background = theme.accent;
  go.textContent = 'Submit Pairs';
  go.onclick = () => {
    submit({ kind: 'matching_pairs', pairs: Object.entries(chosen).map(([left, right]) => ({ left, right })) });
  };
  wrap.appendChild(go);
  container.appendChild(wrap);
}
`;
}

function buildCanvas2DEntryFile(itemType: StudyItemType): string {
  const header = `import './styles.css';
import { formatOptionText, getStageHeading, getTheme } from './helpers.js';

// Supported Study Item Type: ${itemType}`;

  if (itemType === 'multiple_choice' || itemType === 'multiple_select') {
    const isMulti = itemType === 'multiple_select';
    return `${header}

export function renderGame(ctx) {
  const { item, canvas, g, submit, onFrame, onPointer, onKey } = ctx;
  const c = item.content || {};
  const options = c.options || [];
  const theme = getTheme();
  const prompt = getStageHeading(item);

  let hovered = 0;
  const selected = new Set();

  onFrame((_dt, t) => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);

    g.fillStyle = '#f8fafc';
    g.font = '700 16px system-ui, sans-serif';
    g.fillText(prompt.slice(0, 64), 18, 30);

    const count = Math.max(options.length, 1);
    const topOffset = 52;
    const reserveBottom = ${isMulti ? 52 : 16};
    const laneH = Math.min(54, Math.floor((h - topOffset - reserveBottom) / count));
    const pulseX = 48 + Math.sin(t * 2.5) * 6;

    options.forEach((opt, idx) => {
      const y = topOffset + idx * laneH;
      const isActive = idx === hovered || selected.has(opt.id);
      g.fillStyle = isActive ? '#312e81' : theme.surface;
      g.strokeStyle = isActive ? '#818cf8' : theme.border;
      g.lineWidth = 2;
      g.beginPath();
      g.roundRect(18, y, w - 36, laneH - 8, 10);
      g.fill();
      g.stroke();

      g.fillStyle = '#f8fafc';
      g.font = '600 14px system-ui, sans-serif';
      g.fillText(formatOptionText(String(opt.text || ''), idx), 34, y + laneH / 2 + 2);
    });

    g.fillStyle = '#34d399';
    g.beginPath();
    g.arc(pulseX - 28, topOffset + hovered * laneH + (laneH - 8) / 2, 5, 0, Math.PI * 2);
    g.fill();

    ${
      isMulti
        ? `g.fillStyle = theme.accent;
    g.beginPath();
    g.roundRect(18, h - 42, 180, 32, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '600 13px system-ui, sans-serif';
    g.fillText('Submit (' + selected.size + ')', 42, h - 22);`
        : ''
    }
  });

  const pickIndex = (idx) => {
    const opt = options[idx];
    if (!opt) return;
    ${
      isMulti
        ? `if (selected.has(opt.id)) selected.delete(opt.id); else selected.add(opt.id);`
        : `console.log('Canvas choice:', opt.id);
    submit({ kind: 'single_choice', choiceId: opt.id });`
    }
  };

  onPointer((x, y) => {
    const h = canvas.clientHeight;
    ${
      isMulti
        ? `if (y >= h - 46 && x <= 210) {
      submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });
      return;
    }`
        : ''
    }
    const topOffset = 52;
    const reserveBottom = ${isMulti ? 52 : 16};
    const laneH = Math.min(54, Math.floor((h - topOffset - reserveBottom) / Math.max(options.length, 1)));
    const idx = Math.floor((y - topOffset) / laneH);
    if (idx >= 0 && idx < options.length) {
      hovered = idx;
      pickIndex(idx);
    }
  });

  onKey((key) => {
    if (options.length === 0) return;
    if (key === 'ArrowDown') hovered = (hovered + 1) % options.length;
    if (key === 'ArrowUp') hovered = (hovered - 1 + options.length) % options.length;
    if (key === 'Enter') {
      ${isMulti ? "submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });" : 'pickIndex(hovered);'}
    }
  });
}
`;
  }

  if (itemType !== 'flashcard') return `${header}
${STARTER_ANSWER_CONTROLS}
export function renderGame(ctx){ctx.canvas.style.maxHeight='180px';mountStudyAnswerControls(ctx.item,ctx.container,ctx.submit);}
`;

  return `${header}

export function renderGame(ctx) {
  const { item, canvas, g, submit, onFrame, onPointer } = ctx;
  const c = item.content || {};
  const theme = getTheme();
  let flipped = false;

  onFrame(() => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#0f172a';
    g.fillRect(0, 0, w, h);

    g.fillStyle = theme.surface;
    g.strokeStyle = theme.accent;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(24, 24, w - 48, h - 92, 14);
    g.fill();
    g.stroke();

    g.fillStyle = '#f8fafc';
    g.font = '700 16px system-ui, sans-serif';
    g.fillText(flipped ? String(c.back || 'Reviewed') : getStageHeading(item).slice(0, 60), 42, 74);

    g.fillStyle = theme.accent;
    g.beginPath();
    g.roundRect(24, h - 50, 170, 34, 8);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = '600 13px system-ui, sans-serif';
    g.fillText('Complete Activity', 46, h - 28);
  });

  onPointer((x, y) => {
    const h = canvas.clientHeight;
    if (y >= h - 54 && x <= 200) {
      submit({ kind: 'flashcard', reviewed: true });
      return;
    }
    flipped = !flipped;
  });
}
`;
}

function buildWebComponentEntryFile(itemType: StudyItemType): string {
  const header = `import stylesCss from './styles.css';
import { formatOptionText, getStageHeading } from './helpers.js';

// Supported Study Item Type: ${itemType}`;

  if (itemType === 'multiple_choice' || itemType === 'multiple_select') {
    const isMulti = itemType === 'multiple_select';
    return `${header}

export default class StudyGameElement extends HTMLElement {
  connectedCallback() {
    const { item, submit } = this.ctx;
    const c = item.content || {};
    const shadow = this.attachShadow({ mode: 'open' });
    const selected = new Set();

    shadow.innerHTML = \`
      <style>\${stylesCss}</style>
      <div class="sv-stage">
        <h3 class="sv-title" id="prompt"></h3>
        <div class="sv-grid" id="grid"></div>
        ${isMulti ? '<button type="button" id="go" class="sv-primary">Submit Selection</button>' : ''}
      </div>
    \`;

    shadow.getElementById('prompt').textContent = getStageHeading(item);
    const grid = shadow.getElementById('grid');

    (c.options || []).forEach((opt, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sv-btn';
      btn.textContent = formatOptionText(opt.text, idx);
      btn.onclick = () => {
        ${
          isMulti
            ? `if (selected.has(opt.id)) {
          selected.delete(opt.id);
          btn.classList.remove('active');
        } else {
          selected.add(opt.id);
          btn.classList.add('active');
        }`
            : `submit({ kind: 'single_choice', choiceId: opt.id });`
        }
      };
      grid.appendChild(btn);
    });

    ${
      isMulti
        ? `shadow.getElementById('go').onclick = () => submit({ kind: 'multiple_select', choiceIds: Array.from(selected) });`
        : ''
    }
  }
}
`;
  }

  if (itemType === 'flashcard') {
    return `${header}

export default class StudyGameElement extends HTMLElement {
  connectedCallback() {
    const { item, submit } = this.ctx;
    const c = item.content || {};
    const shadow = this.attachShadow({ mode: 'open' });
    let flipped = false;

    shadow.innerHTML = \`
      <style>\${stylesCss}</style>
      <div class="sv-stage">
        <button type="button" id="card" class="sv-btn" style="text-align:center;padding:24px;"></button>
        <button type="button" id="done" class="sv-primary">Mark Reviewed</button>
      </div>
    \`;

    const card = shadow.getElementById('card');
    card.textContent = (c.front || '') + ' (Click to flip)';
    card.onclick = () => {
      flipped = !flipped;
      card.textContent = flipped ? (c.back || '') : (c.front || '');
    };
    shadow.getElementById('done').onclick = () => submit({ kind: 'flashcard', reviewed: true });
  }
}
`;
  }

  return `${header}
${STARTER_ANSWER_CONTROLS}
export default class StudyGameElement extends HTMLElement{connectedCallback(){const shadow=this.attachShadow({mode:'open'});mountStudyAnswerControls(this.ctx.item,shadow,this.ctx.submit);}}
`;
}

export function generateModuleStarterFiles(
  framework: GameFrameworkId,
  supportedTypes: StudyItemType | StudyItemType[]
): StarterProjectSpec {
  const itemType = Array.isArray(supportedTypes)
    ? supportedTypes[0] ?? 'multiple_choice'
    : supportedTypes;

  const entryFile = getDefaultEntryFilePath(framework);
  const entryContent =
    framework === 'react'
      ? buildReactEntryFile(itemType)
      : framework === 'canvas2d'
      ? buildCanvas2DEntryFile(itemType)
      : framework === 'web_components'
      ? buildWebComponentEntryFile(itemType)
      : buildVanillaEntryFile(itemType);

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
