import {assetReferences} from './assetImports';
import type { GameModuleFile } from '../../../types/study';
import type { PackageBundleId } from '../localPackageBundles';
import { UNIVERSAL_SDK_BUILTIN_ID, UNIVERSAL_SDK_PACKAGE_NAME } from './universalSdkContract';
import {
  getRegisteredPackage,
  parseBarePackageSpecifier,
  resolvePackageSpecifier,
  type RegisteredPackageEntry,
} from './packageRegistry';

export interface ModuleImportRecord {
  specifier: string;
  /** Original export names for a statically bounded package import. */
  namedImports?: readonly string[];
  kind: 'static' | 'side_effect' | 'reexport' | 'dynamic_literal' | 'require';
  resolvedPath: string | null;
  packageName: string | null;
  requiredBundleIds?: readonly PackageBundleId[];
  line: number;
  errorMessage?: string;
}

export interface ModuleGraphDiagnostic {
  filePath: string;
  severity: 'error' | 'warning';
  message: string;
  line?: number;
}

export interface TransformedJsModule {
  opaqueCode?: string;
  code: string;
  imports: ModuleImportRecord[];
  diagnostics: ModuleGraphDiagnostic[];
}

export interface PackageDependencyLockEntry {
  name: string;
  version: string;
  license: string;
  builtinId: string;
  integrityScheme: string;
  assetPath: string | null;
}

export interface PackageDependencyLock {
  schemaVersion: 1;
  entryFile: string;
  packages: PackageDependencyLockEntry[];
  reachableFiles: string[];
  lockHash: string;
}

export interface ResolvedModuleGraph {
  entryFile: string;
  reachableFiles: string[];
  order: string[];
  cycles: string[][];
  packages: RegisteredPackageEntry[];
  builtinIds: readonly string[];
  sdkImports: readonly string[];
  /** Reachable direct calls only. Opaque use keeps the complete asset API. */
  assetMethods?:readonly string[];
  usesAssetWorker:boolean;
  playCanvasImports: readonly string[];
  requiredBundleIds: readonly PackageBundleId[];
  requiresWasm: boolean;
  requiresWorkerBlob: boolean;
  diagnostics: ModuleGraphDiagnostic[];
  lock: PackageDependencyLock;
}

/* -------------------------------------------------------------------------- */
/* SAFE PATH NORMALIZATION & COLLISION CHECKS                                 */
/* -------------------------------------------------------------------------- */

export function resolveSafeRelativeModulePath(
  fromPath: string,
  specifier: string,
  availablePaths: Set<string>
): { ok: true; resolvedPath: string | null } | { ok: false; error: string } {
  const trimmed = specifier.trim().replace(/\\/g, '/');
  if (!trimmed) return { ok: false, error: 'Empty module path specifier.' };

  if (trimmed.startsWith('/')) {
    return {
      ok: false,
      error: `Absolute import path "${specifier}" is not allowed inside a project.`,
    };
  }

  let stack: string[];
  if (trimmed.startsWith('./') || trimmed.startsWith('../')) {
    const cleanFrom = fromPath.replace(/\\/g, '/').replace(/^\/+/, '').split('/');
    cleanFrom.pop();
    stack = cleanFrom.filter((s) => s.length > 0 && s !== '.');
  } else {
    stack = [];
  }

  const rawSegments = trimmed.split('/');
  for (const seg of rawSegments) {
    if (!seg || seg === '.') continue;
    if (seg === '..') {
      if (stack.length === 0) {
        return {
          ok: false,
          error: `Import path "${specifier}" escapes the project root.`,
        };
      }
      stack.pop();
    } else {
      stack.push(seg);
    }
  }

  const base = stack.join('/');
  if (!base) return { ok: true, resolvedPath: null };

  const tries = [base, `${base}.js`, `${base}.json`, `${base}.css`, `${base}/index.js`];
  for (const candidate of tries) {
    if (availablePaths.has(candidate)) {
      return { ok: true, resolvedPath: candidate };
    }
  }

  return { ok: true, resolvedPath: null };
}

/* -------------------------------------------------------------------------- */
/* CHARACTER-BY-CHARACTER LEXER FOR COMMENTS, STRINGS, TEMPLATES, AND REGEXES */
/* -------------------------------------------------------------------------- */

const REGEX_PREV_KEYWORDS = new Set([
  'return',
  'throw',
  'case',
  'yield',
  'await',
  'typeof',
  'void',
  'delete',
  'in',
  'instanceof',
  'new',
  'else',
  'do',
  'of',
  'default',
  'export',
]);

function getLineAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < source.length; i++) {
    if (source[i] === '\n') line++;
  }
  return line;
}

function findPrevNonWhitespaceToken(source: string, index: number): { kind: 'char' | 'word' | 'start'; value: string } {
  let i = index - 1;
  while (i >= 0) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i--;
      continue;
    }
    if (/[A-Za-z0-9_$]/.test(ch)) {
      let start = i;
      while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) start--;
      return { kind: 'word', value: source.slice(start, i + 1) };
    }
    // Distinguish ++ / -- / ) / ] / } vs operators that precede regex literals
    return { kind: 'char', value: ch };
  }
  return { kind: 'start', value: '' };
}

function canPrecedeRegexLiteral(source: string, slashIndex: number): boolean {
  const prev = findPrevNonWhitespaceToken(source, slashIndex);
  if (prev.kind === 'start') return true;
  if (prev.kind === 'word') return REGEX_PREV_KEYWORDS.has(prev.value);
  return '([{:;,?!=~+-*%&|^<>'.includes(prev.value);
}

export function skipJsTriviaOrLiteral(source: string, i: number, allowRegexCheck = true,
  expressionToken?:(index:number)=>number): number {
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
  if (ch === '/' && allowRegexCheck && canPrecedeRegexLiteral(source, i)) {
    let j = i + 1;
    let inClass = false;
    while (j < source.length) {
      const rc = source[j];
      if (rc === '\\') {
        j += 2;
        continue;
      }
      if (rc === '[') {
        inClass = true;
      } else if (rc === ']' && inClass) {
        inClass = false;
      } else if (rc === '/' && !inClass) {
        j++;
        while (j < source.length && /[a-zA-Z]/.test(source[j])) j++;
        return j;
      } else if (rc === '\n' || rc === '\r') {
        break;
      }
      j++;
    }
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
          const inner = source[j];
          if (inner === "'" || inner === '"' || inner === '`' || inner === '/') {
            const nextPos = skipJsTriviaOrLiteral(source, j, true,expressionToken);
            if (nextPos > j) {
              j = nextPos;
              continue;
            }
          }
          if (inner === '{') depth++;
          else if (inner === '}') depth--;
          j=expressionToken ? expressionToken(j) : j+1;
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

/* -------------------------------------------------------------------------- */
/* STATEMENT EXTRACTION & ESM -> CJS WITH LIVE BINDINGS + DYNAMIC IMPORT()    */
/* -------------------------------------------------------------------------- */

function readTopLevelStatementEnd(source: string, start: number): number {
  let i = start;
  let braceDepth = 0;
  let parenDepth = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const skipped = skipJsTriviaOrLiteral(source, i, true);
      if (skipped > i) {
        i = skipped;
        continue;
      }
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

function readBalancedParenEnd(source: string, openParenIdx: number): number {
  let depth = 1;
  let i = openParenIdx + 1;
  while (i < source.length && depth > 0) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const skipped = skipJsTriviaOrLiteral(source, i, true);
      if (skipped > i) {
        i = skipped;
        continue;
      }
    }
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    i++;
  }
  return depth === 0 ? i : -1;
}

export interface ResolveSpecifierOptions {
  availablePaths: Set<string>;
  allowBundledPackages?: boolean;
  isHtmlEntry?: boolean;
}

function resolveImportTarget(
  fromPath: string,
  specifier: string,
  opts: ResolveSpecifierOptions
): {
  resolvedPath: string | null;
  packageName: string | null;
  requiredBundleIds?: readonly PackageBundleId[];
  errorMessage?: string;
} {
  const trimmed = specifier.trim();
  if (!trimmed) {
    return { resolvedPath: null, packageName: null, errorMessage: 'Empty import specifier.' };
  }

  // Relative or src/ project path resolution
  if (trimmed.startsWith('./') || trimmed.startsWith('../') || trimmed.startsWith('/') || trimmed.startsWith('src/')) {
    const localRes = resolveSafeRelativeModulePath(fromPath, trimmed, opts.availablePaths);
    if (!localRes.ok) {
      return { resolvedPath: null, packageName: null, errorMessage: localRes.error };
    }
    if (!localRes.resolvedPath) {
      return {
        resolvedPath: null,
        packageName: null,
        errorMessage: `Cannot find module "${specifier}".`,
      };
    }
    return { resolvedPath: localRes.resolvedPath, packageName: null };
  }

  // Try registered or unbundled package resolution
  const bare = parseBarePackageSpecifier(trimmed);
  const pkgRes = resolvePackageSpecifier(trimmed, {
    allowBundledPackages: opts.allowBundledPackages,
    isHtmlEntry: opts.isHtmlEntry,
  });

  if (pkgRes.ok && pkgRes.builtinId) {
    return {
      resolvedPath: pkgRes.builtinId,
      packageName: pkgRes.pkg?.name ?? null,
      requiredBundleIds: pkgRes.requiredBundleIds,
    };
  }

  // Fallback for extensionless local path without './' only if file actually exists cleanly
  const fallbackLocal = resolveSafeRelativeModulePath(fromPath, trimmed, opts.availablePaths);
  if (fallbackLocal.ok && fallbackLocal.resolvedPath) {
    return { resolvedPath: fallbackLocal.resolvedPath, packageName: null };
  }

  return {
    resolvedPath: null,
    packageName: bare?.packageName ?? null,
    errorMessage: pkgRes.reason ?? `Cannot find module "${specifier}".`,
  };
}

const retiredSdkImports = new Map([
  ['bindGraphicsEngine', 'Import playcanvas directly. For managed services call registerPlayCanvasApp(app) after app.init(options).'],
  ['createAudio', 'Install AudioHandler and SoundManager in AppOptions. Load clips with StudyVerseAssets.loadSound(app, path) and play them through SoundComponent slots.'],
  ['createAnimationScheduler', 'Use PlayCanvas AnimComponent.evaluationInterval and offscreenUpdate. Gameplay animations pause automatically.'],
  ['createQualityHelper', 'Read getPerformanceProfile() or use onPerformanceProfileChange(listener). PlayCanvas supplies frame timings automatically.'],
  ['createPhysicsSleep', 'Use PlayCanvas entity state and fixed-step movement. Skip inactive objects in your simulation.'],
  ['createInput', 'Use PlayCanvas Keyboard, Mouse, TouchDevice or GamePads for gameplay and HTML events for accessible controls.'],
  ['createGameRenderer', 'Use pc.createGraphicsDevice. Initialize PlayCanvas AppBase with AppOptions and call registerPlayCanvasApp(app).'],
  ['createPlayCanvasApp', 'Initialize PlayCanvas AppBase with AppOptions and call registerPlayCanvasApp(app).'],
  ['prepareWebGLPrograms', 'Use app.precompile() during loading.'],
  ['createGpuCullingBatch', 'Use PlayCanvas mesh culling and MeshInstance.setInstancing for repeated geometry.'],
  ['createVisibilityQueries', 'Use PlayCanvas frustum culling for visibility. Review occlusion-specific logic separately.'],
]);

function buildImportBindingCode(
  clause: string,
  varRef: string,
  liveBindings: Map<string, string>,
  checkImport?: (name: string) => void
): string {
  const trimmed = clause.trim();
  if (!trimmed) return '';

  if (trimmed.startsWith('*')) {
    const nsMatch = trimmed.match(/^\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
    if (nsMatch) {
      return `var ${nsMatch[1]} = ${varRef};`;
    }
  }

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
      for (const spec of inner.split(',').map((s) => s.trim()).filter(Boolean)) {
        const asMatch = spec.match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/);
        checkImport?.(asMatch?.[1] ?? spec);
        if (asMatch) {
          liveBindings.set(asMatch[2], `${varRef}.${asMatch[1]}`);
        } else if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(spec)) {
          liveBindings.set(spec, `${varRef}.${spec}`);
        }
      }
    }
  }
  return lines.join(' ');
}

function extractBindingNamesFromPattern(pattern: string): string[] {
  const names: string[] = [];
  let i = 0;
  let depth = 0;
  let braceKinds: Array<'{' | '['> = [];
  let inDefaultAtDepth = -1;

  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(pattern, i, true);
      if (next > i) {
        i = next;
        continue;
      }
    }
    if (inDefaultAtDepth >= 0) {
      if (ch === '{' || ch === '[' || ch === '(') depth++;
      else if (ch === '}' || ch === ']' || ch === ')') {
        if (depth === inDefaultAtDepth) {
          inDefaultAtDepth = -1;
          if (ch === '}' || ch === ']') braceKinds.pop();
        }
        depth = Math.max(0, depth - 1);
      } else if (ch === ',' && depth === inDefaultAtDepth) {
        inDefaultAtDepth = -1;
      }
      i++;
      continue;
    }
    if (ch === '=') {
      inDefaultAtDepth = depth;
      i++;
      continue;
    }
    if (ch === '{') {
      depth++;
      braceKinds.push('{');
      i++;
      continue;
    }
    if (ch === '[') {
      depth++;
      braceKinds.push('[');
      i++;
      continue;
    }
    if (ch === '(') {
      depth++;
      i++;
      continue;
    }
    if (ch === '}' || ch === ']' || ch === ')') {
      depth = Math.max(0, depth - 1);
      if (ch === '}' || ch === ']') braceKinds.pop();
      i++;
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < pattern.length && /[A-Za-z0-9_$]/.test(pattern[end])) end++;
      const ident = pattern.slice(i, end);
      let nextWs = end;
      while (nextWs < pattern.length && /\s/.test(pattern[nextWs])) nextWs++;
      const insideObj = braceKinds[braceKinds.length - 1] === '{';
      // Inside { key: local }, `key` is not bound unless no colon follows.
      if (!(insideObj && pattern[nextWs] === ':')) {
        if (ident !== 'true' && ident !== 'false' && ident !== 'null' && ident !== 'undefined') {
          names.push(ident);
        }
      }
      i = end;
      continue;
    }
    i++;
  }
  return names;
}

function readVarDeclarationStatementPatterns(code: string, startAfterKeyword: number): { names: string[]; end: number } {
  const names: string[] = [];
  let i = startAfterKeyword;
  let depth = 0;
  let inInit = false;
  let patStart = i;

  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(code, i, true);
      if (next > i) {
        i = next;
        continue;
      }
    }
    if (ch === '{' || ch === '[' || ch === '(') {
      depth++;
      i++;
      continue;
    }
    if (ch === '}' || ch === ']' || ch === ')') {
      if (depth === 0) break;
      depth--;
      i++;
      continue;
    }
    if (depth === 0) {
      if (ch === '=' && code[i + 1] !== '=') {
        if (!inInit) {
          names.push(...extractBindingNamesFromPattern(code.slice(patStart, i)));
          inInit = true;
        }
        i++;
        continue;
      }
      if (ch === ',') {
        if (!inInit) {
          names.push(...extractBindingNamesFromPattern(code.slice(patStart, i)));
        }
        inInit = false;
        patStart = i + 1;
        i++;
        continue;
      }
      if (ch === ';' || ch === '\n') {
        if (ch === ';' || code.slice(patStart, i).trim().length > 0) {
          if (!inInit) {
            names.push(...extractBindingNamesFromPattern(code.slice(patStart, i)));
          }
          return { names, end: i + 1 };
        }
      }
    }
    i++;
  }
  if (!inInit) {
    names.push(...extractBindingNamesFromPattern(code.slice(patStart, i)));
  }
  return { names, end: i };
}

function isObjectLiteralOpenBrace(source: string, braceIndex: number): boolean {
  let p = braceIndex - 1;
  while (p >= 0 && /\s/.test(source[p])) p--;
  if (p < 0) return false;
  if (source[p] === '>' && source[p - 1] === '=') {
    // Arrow function body `=> { ... }`
    return false;
  }
  if (/[A-Za-z0-9_$]/.test(source[p])) {
    let start = p;
    while (start > 0 && /[A-Za-z0-9_$]/.test(source[start - 1])) start--;
    const word = source.slice(start, p + 1);
    return (
      word === 'return' ||
      word === 'yield' ||
      word === 'await' ||
      word === 'typeof' ||
      word === 'void' ||
      word === 'delete' ||
      word === 'in' ||
      word === 'instanceof' ||
      word === 'of' ||
      word === 'export'
    );
  }
  return '=([,:?!~+-*%&|^<'.includes(source[p]);
}

function collectTopLevelDeclaredLocals(code: string): Set<string> {
  const locals = new Set<string>();
  let i = 0;
  let braceDepth = 0;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(code, i, true);
      if (next > i) {
        i = next;
        continue;
      }
    }
    if (ch === '{') {
      braceDepth++;
      i++;
      continue;
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1);
      i++;
      continue;
    }
    if (braceDepth === 0 && /[A-Za-z_$]/.test(ch) && !/[A-Za-z0-9_$]/.test(code[i - 1] ?? '')) {
      const fnCls = code.slice(i).match(/^(?:async\s+)?(?:function\s*\*?\s*|class\s+)([A-Za-z_$][A-Za-z0-9_$]*)/);
      if (fnCls) {
        locals.add(fnCls[1]);
        i += fnCls[0].length;
        continue;
      }
      const varKw = code.slice(i).match(/^(?:var|let|const)\b(?=\s*[{[\w$])/);
      if (varKw) {
        const decl = readVarDeclarationStatementPatterns(code, i + varKw[0].length);
        for (const n of decl.names) locals.add(n);
        i = decl.end;
        continue;
      }
    }
    i++;
  }
  return locals;
}

/**
 * Resolves live named ESM bindings (`import { a, b } from './mod'`) onto
 * `__imp_N.prop` reads while skipping member properties (`obj.a`), object keys
 * (`{ a: 1 }`), shadowed locals/parameters/destructuring, strings, comments,
 * templates, and regexes.
 */
function applyLiveNamedBindings(code: string, liveBindings: Map<string, string>, used?:Set<string>): string {
  if (liveBindings.size === 0) return code;
  const topDecls = collectTopLevelDeclaredLocals(code);
  const active = new Map<string, string>();
  for (const [localName, expr] of liveBindings) {
    if (!topDecls.has(localName)) active.set(localName, expr);
  }
  if (active.size === 0) return code;

  type DelimFrame =
    | { kind: '{'; isObjectLiteral: boolean; locals: Set<string> }
    | { kind: '(' | '[' }
    | { kind: 'arrow_expr'; depth: number; locals: Set<string> };

  const stack: DelimFrame[] = [{ kind: '{', isObjectLiteral: false, locals: new Set() }];
  let pendingBlockLocals: Set<string> | null = null;
  let ternaryDepth = 0;
  // Remember the previous token across whitespace and comments. A period
  // ending a comment must not turn the next import into a member access.
  let previousTokenStart = -1;

  const isShadowed = (ident: string): boolean => {
    for (let s = stack.length - 1; s >= 0; s--) {
      const frame = stack[s];
      if ((frame.kind === '{' || frame.kind === 'arrow_expr') && frame.locals.has(ident)) {
        return true;
      }
    }
    return false;
  };

  const addBlockLocal = (ident: string): void => {
    for (let s = stack.length - 1; s >= 0; s--) {
      const frame = stack[s];
      if (frame.kind === '{' && !frame.isObjectLiteral) {
        frame.locals.add(ident);
        return;
      }
    }
  };

  let out = '';
  let i = 0;
  while (i < code.length) {
    const ch = code[i];

    const prevWs = previousTokenStart;
    const comment = ch === '/' && (code[i + 1] === '/' || code[i + 1] === '*');
    if (!comment && !/\s/.test(ch)) previousTokenStart = i;

    // Pop expression-bodied arrow scope only when back at its own expression depth 0
    const top = stack[stack.length - 1];
    if (
      top?.kind === 'arrow_expr' &&
      top.depth === 0 &&
      (ch === ';' || ch === ',' || ch === ')' || ch === ']' || ch === '}')
    ) {
      stack.pop();
    }

    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(code, i, true);
      if (next > i) {
        out += code.slice(i, next);
        i = next;
        continue;
      }
    }

    if (ch === '?' && code[i + 1] !== '?' && code[i + 1] !== '.') {
      ternaryDepth++;
      out += ch;
      i++;
      continue;
    }
    if (ch === ':' && ternaryDepth > 0) {
      ternaryDepth--;
      out += ch;
      i++;
      continue;
    }

    const activeArrow = stack[stack.length - 1];
    const inArrowExpr = activeArrow?.kind === 'arrow_expr' ? activeArrow : null;

    if (ch === '{') {
      if (inArrowExpr) inArrowExpr.depth++;
      const isObjLit = pendingBlockLocals ? false : isObjectLiteralOpenBrace(code, i);
      const locals = pendingBlockLocals ?? new Set<string>();
      pendingBlockLocals = null;
      stack.push({ kind: '{', isObjectLiteral: isObjLit, locals });
      out += ch;
      i++;
      continue;
    }
    if (ch === '}') {
      if (stack.length > 1 && stack[stack.length - 1].kind === '{') stack.pop();
      const maybeArrow = stack[stack.length - 1];
      if (maybeArrow?.kind === 'arrow_expr' && maybeArrow.depth > 0) maybeArrow.depth--;
      out += ch;
      i++;
      continue;
    }
    if (ch === '(') {
      // Check if `(params) => ...`
      const closeEnd = readBalancedParenEnd(code, i);
      if (closeEnd !== -1) {
        let after = closeEnd;
        while (after < code.length && /\s/.test(code[after])) after++;
        if (code.startsWith('=>', after)) {
          const arrowLocals = new Set(extractBindingNamesFromPattern(code.slice(i + 1, closeEnd - 1)));
          let bodyStart = after + 2;
          while (bodyStart < code.length && /\s/.test(code[bodyStart])) bodyStart++;
          out += code.slice(i, bodyStart);
          if (code[bodyStart] === '{') {
            pendingBlockLocals = arrowLocals;
          } else {
            stack.push({ kind: 'arrow_expr', depth: 0, locals: arrowLocals });
          }
          i = bodyStart;
          continue;
        }
      }
      if (inArrowExpr) inArrowExpr.depth++;
      stack.push({ kind: '(' });
      out += ch;
      i++;
      continue;
    }
    if (ch === ')') {
      if (stack.length > 1 && stack[stack.length - 1].kind === '(') stack.pop();
      const maybeArrow = stack[stack.length - 1];
      if (maybeArrow?.kind === 'arrow_expr' && maybeArrow.depth > 0) maybeArrow.depth--;
      out += ch;
      i++;
      continue;
    }
    if (ch === '[') {
      if (inArrowExpr) inArrowExpr.depth++;
      stack.push({ kind: '[' });
      out += ch;
      i++;
      continue;
    }
    if (ch === ']') {
      if (stack.length > 1 && stack[stack.length - 1].kind === '[') stack.pop();
      const maybeArrow = stack[stack.length - 1];
      if (maybeArrow?.kind === 'arrow_expr' && maybeArrow.depth > 0) maybeArrow.depth--;
      out += ch;
      i++;
      continue;
    }

    if (/[A-Za-z_$]/.test(ch)) {
      let end = i + 1;
      while (end < code.length && /[A-Za-z0-9_$]/.test(code[end])) end++;
      const ident = code.slice(i, end);

      const precededByDot =
        prevWs >= 0 && code[prevWs] === '.' && !(code[prevWs - 1] === '.' && code[prevWs - 2] === '.');

      // Declaration headers inside nested scopes preserve exact syntax and register shadowed locals
      if (!precededByDot) {
        if (ident === 'function') {
          let p = end;
          while (p < code.length && /\s/.test(code[p])) p++;
          if (code[p] === '*') {
            p++;
            while (p < code.length && /\s/.test(code[p])) p++;
          }
          const fnNameMatch = code.slice(p).match(/^([A-Za-z_$][A-Za-z0-9_$]*)\s*\(/);
          const openParen = fnNameMatch ? p + fnNameMatch[0].length - 1 : code[p] === '(' ? p : -1;
          if (openParen !== -1) {
            if (fnNameMatch) addBlockLocal(fnNameMatch[1]);
            const closeEnd = readBalancedParenEnd(code, openParen);
            if (closeEnd !== -1) {
              const params = extractBindingNamesFromPattern(code.slice(openParen + 1, closeEnd - 1));
              pendingBlockLocals = new Set(params);
              out += code.slice(i, closeEnd);
              i = closeEnd;
              continue;
            }
          }
        } else if (ident === 'var' || ident === 'let' || ident === 'const') {
          // Only treat as declaration if followed by identifier or `{` or `[`
          let p = end;
          while (p < code.length && /\s/.test(code[p])) p++;
          if (code[p] === '{' || code[p] === '[' || /[A-Za-z_$]/.test(code[p] ?? '')) {
            // Collect patterns up to first top-level `=` or `;`/`\n`
            const declNames: string[] = [];
            let scan = p;
            let d = 0;
            let inEq = false;
            let segStart = scan;
            let declHeaderEnd = p;
            while (scan < code.length) {
              const sc = code[scan];
              if (sc === "'" || sc === '"' || sc === '`' || sc === '/') {
                const nxt = skipJsTriviaOrLiteral(code, scan, true);
                if (nxt > scan) {
                  scan = nxt;
                  continue;
                }
              }
              if (sc === '{' || sc === '[' || sc === '(') d++;
              else if (sc === '}' || sc === ']' || sc === ')') {
                if (d === 0) break;
                d--;
              } else if (d === 0 && sc === '=' && code[scan + 1] !== '=') {
                if (!inEq) {
                  declNames.push(...extractBindingNamesFromPattern(code.slice(segStart, scan)));
                  declHeaderEnd = scan + 1;
                  inEq = true;
                  break;
                }
              } else if (d === 0 && (sc === ';' || sc === '\n')) {
                declNames.push(...extractBindingNamesFromPattern(code.slice(segStart, scan)));
                declHeaderEnd = scan;
                break;
              }
              scan++;
            }
            for (const n of declNames) addBlockLocal(n);
            if (declHeaderEnd > i) {
              out += code.slice(i, declHeaderEnd);
              i = declHeaderEnd;
              continue;
            }
          }
        } else if (ident === 'catch') {
          let p = end;
          while (p < code.length && /\s/.test(code[p])) p++;
          if (code[p] === '(') {
            const closeEnd = readBalancedParenEnd(code, p);
            if (closeEnd !== -1) {
              pendingBlockLocals = new Set(extractBindingNamesFromPattern(code.slice(p + 1, closeEnd - 1)));
              out += code.slice(i, closeEnd);
              i = closeEnd;
              continue;
            }
          }
        }
      }

      // Single-identifier arrow function: `ident => ...`
      let nextWs = end;
      while (nextWs < code.length && /\s/.test(code[nextWs])) nextWs++;
      if (!precededByDot && code.startsWith('=>', nextWs)) {
        const arrowLocals = new Set([ident]);
        let bodyStart = nextWs + 2;
        while (bodyStart < code.length && /\s/.test(code[bodyStart])) bodyStart++;
        out += code.slice(i, bodyStart);
        if (code[bodyStart] === '{') {
          pendingBlockLocals = arrowLocals;
        } else {
          stack.push({ kind: 'arrow_expr', depth: 0, locals: arrowLocals });
        }
        i = bodyStart;
        continue;
      }

      const replacement = active.get(ident);
      if (replacement && !isShadowed(ident)) {
        const isObjKey = code[nextWs] === ':' && ternaryDepth === 0;
        const enclosingTop = stack[stack.length - 1];
        const inObjectLiteral = enclosingTop?.kind === '{' && enclosingTop.isObjectLiteral;
        const isMethodDef =
          (precededByDot || (inObjectLiteral && !isObjKey && prevWs >= 0 && (code[prevWs] === '{' || code[prevWs] === ','))) &&
          code[nextWs] === '(' &&
          (() => {
            const balanced = readBalancedParenEnd(code, nextWs);
            if (balanced === -1) return false;
            let k = balanced;
            while (k < code.length && /\s/.test(code[k])) k++;
            return code[k] === '{';
          })();
        const isShorthandObjProp =
          inObjectLiteral &&
          prevWs >= 0 &&
          (code[prevWs] === '{' || code[prevWs] === ',') &&
          (code[nextWs] === ',' || code[nextWs] === '}') &&
          !isObjKey;

        if (!precededByDot && !isObjKey && !isMethodDef) {
          used?.add(replacement);
          out += isShorthandObjProp ? `${ident}: ${replacement}` : replacement;
          i = end;
          continue;
        }
      }

      out += ident;
      i = end;
      continue;
    }

    out += ch;
    i++;
  }
  return out;
}

export function transformUniversalModuleSource(
  source: string,
  filePath: string,
  opts: ResolveSpecifierOptions,
  idMap?: Map<string, string>,
  opaqueIds?: ReadonlyMap<string, string>
): TransformedJsModule {
  const imports: ModuleImportRecord[] = [];
  const diagnostics: ModuleGraphDiagnostic[] = [];
  const liveExports: string[] = [];
  const liveBindings = new Map<string, string>();
  const optionalBindings:{names:string[];name:string;binding:string}[]=[];
  function checkPackageImport(pkg: string | null, name: string, line: number) {
    if (pkg === 'playcanvas' && name === 'Application') {
      diagnostics.push({filePath, line, severity:'error',
        message: 'Use AppBase with AppOptions instead of Application.'});
    }
    if (pkg !== UNIVERSAL_SDK_PACKAGE_NAME) return;
    const hint = retiredSdkImports.get(name);
    if (hint) diagnostics.push({
      filePath, line, severity: 'error',
      message: `StudyVerse SDK removed ${name}. ${hint}`,
    });
  }
  // Link only compiler-emitted references. User literals that look like
  // require expressions must never be rewritten.
  const references: {start:number; end:number; id:string}[] = [];
  function requireCall(prefix: string, target: string) {
    const literal = JSON.stringify(target);
    const start = out.length + prefix.length + '__require('.length;
    const id = opaqueIds?.get(target);
    if (id !== undefined) references.push({start, end:start + literal.length, id});
    return prefix + '__require(' + literal + ')';
  }
  let importCounter = 0;

  let out = '';
  let i = 0;
  let braceDepth = 0;
  let atStatementStart = true;

  while (i < source.length) {
    const ch = source[i];

    // Comments, strings, templates, regexes pass through untouched
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(source, i, true);
      if (next > i) {
        out += source.slice(i, next);
        if (ch !== '/') atStatementStart = false;
        i = next;
        continue;
      }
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

    // Top-level ES static import / export
    if (braceDepth === 0 && atStatementStart) {
      if (source.startsWith('import', i) && /[\s'"*{]/.test(source[i + 6] ?? '') && source[i + 6] !== '.') {
        const nextTok = source.slice(i + 6).trimStart()[0];
        if (nextTok !== '(') {
          const stmtEnd = readTopLevelStatementEnd(source, i);
          const stmt = source.slice(i, stmtEnd).trim();
          const line = getLineAt(source, i);

          const sideEffectMatch = stmt.match(/^import\s+(['"])([^'"]+)\1\s*;?$/);
          if (sideEffectMatch) {
            const spec = sideEffectMatch[2];
            const res = resolveImportTarget(filePath, spec, opts);
            if (!res.resolvedPath) {
              diagnostics.push({
                filePath,
                severity: 'error',
                line,
                message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
              });
            }
            const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? spec;
            imports.push({
              specifier: spec,
              kind: 'side_effect',
              resolvedPath: res.resolvedPath,
              packageName: res.packageName,
              requiredBundleIds: res.requiredBundleIds,
              line,
              errorMessage: res.errorMessage,
            });
            out += requireCall(``, target) + `;\n`;
            i = stmtEnd;
            atStatementStart = true;
            continue;
          }

          const fromMatch = stmt.match(/^import\s+([\s\S]+?)\s+from\s+(['"])([^'"]+)\2\s*;?$/);
          if (fromMatch) {
            const clause = fromMatch[1];
            const spec = fromMatch[3];
            const res = resolveImportTarget(filePath, spec, opts);
            if (!res.resolvedPath) {
              diagnostics.push({
                filePath,
                severity: 'error',
                line,
                message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
              });
            }
            const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? spec;
            const varName = `__imp_${importCounter++}`;
            const namedImports: string[] | undefined =
              res.packageName && clause.trimStart().startsWith('{') ? [] : undefined;
            const bindings = buildImportBindingCode(clause, varName, liveBindings, name => {
              namedImports?.push(name);
              if (namedImports && (name==='AmmoPhysicsWorld' || name==='loadKtx2'))
                optionalBindings.push({names:namedImports,name,binding:varName+'.'+name});
              checkPackageImport(res.packageName,name,line);
            });
            imports.push({
              specifier: spec,
              kind: 'static',
              namedImports,
              resolvedPath: res.resolvedPath,
              packageName: res.packageName,
              requiredBundleIds: res.requiredBundleIds,
              line,
              errorMessage: res.errorMessage,
            });
            out += requireCall(`var ${varName} = `, target) + `; ${bindings}\n`;
            i = stmtEnd;
            atStatementStart = true;
            continue;
          }
        }
      }

      if (source.startsWith('export', i) && /[\s{*]/.test(source[i + 6] ?? '')) {
        const rest = source.slice(i);
        const line = getLineAt(source, i);

        // export * [as ns] from 'spec';
        const starNsMatch = rest.match(
          /^export\s+\*\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)\s+from\s+(['"])([^'"]+)\2\s*;?/
        );
        if (starNsMatch) {
          const nsName = starNsMatch[1];
          const spec = starNsMatch[3];
          const res = resolveImportTarget(filePath, spec, opts);
          if (!res.resolvedPath) {
            diagnostics.push({
              filePath,
              severity: 'error',
              line,
              message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
            });
          }
          const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? spec;
          const varName = `__reexp_${importCounter++}`;
          imports.push({
            specifier: spec,
            kind: 'reexport',
            resolvedPath: res.resolvedPath,
            packageName: res.packageName,
            requiredBundleIds: res.requiredBundleIds,
            line,
            errorMessage: res.errorMessage,
          });
          out += requireCall(`exports.__esModule = true; var ${varName} = `, target) + `; exports[${JSON.stringify(nsName)}] = ${varName};\n`;
          i += starNsMatch[0].length;
          atStatementStart = true;
          continue;
        }

        const starAllMatch = rest.match(/^export\s+\*\s+from\s+(['"])([^'"]+)\1\s*;?/);
        if (starAllMatch) {
          const spec = starAllMatch[2];
          const res = resolveImportTarget(filePath, spec, opts);
          if (!res.resolvedPath) {
            diagnostics.push({
              filePath,
              severity: 'error',
              line,
              message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
            });
          }
          const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? spec;
          const varName = `__reexp_${importCounter++}`;
          imports.push({
            specifier: spec,
            kind: 'reexport',
            resolvedPath: res.resolvedPath,
            packageName: res.packageName,
            requiredBundleIds: res.requiredBundleIds,
            line,
            errorMessage: res.errorMessage,
          });
          out += requireCall(`exports.__esModule = true; var ${varName} = `, target) + `; if (${varName} && typeof ${varName} === 'object') { Object.keys(${varName}).forEach(function(__k) { if (__k !== 'default' && __k !== '__esModule') { Object.defineProperty(exports, __k, { enumerable: true, configurable: true, get: function() { return ${varName}[__k]; } }); } }); }\n`;
          i += starAllMatch[0].length;
          atStatementStart = true;
          continue;
        }

        // export default [async] function Foo(...)
        const defaultFnMatch = rest.match(/^export\s+default\s+(async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (defaultFnMatch) {
          const prefixLen = rest.indexOf(defaultFnMatch[1] ? 'async' : 'function');
          const id = defaultFnMatch[2];
          out += `exports.__esModule = true; Object.defineProperty(exports, 'default', { enumerable: true, configurable: true, get: function() { return ${id}; } }); `;
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export default class Foo ...
        const defaultClsMatch = rest.match(/^export\s+default\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (defaultClsMatch) {
          const prefixLen = rest.indexOf('class');
          const id = defaultClsMatch[1];
          out += `exports.__esModule = true; Object.defineProperty(exports, 'default', { enumerable: true, configurable: true, get: function() { return ${id}; } }); `;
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
          const id = namedFnMatch[2];
          out += `exports.__esModule = true; Object.defineProperty(exports, ${JSON.stringify(
            id
          )}, { enumerable: true, configurable: true, get: function() { return ${id}; } }); `;
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export class Name
        const namedClsMatch = rest.match(/^export\s+class\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (namedClsMatch) {
          const prefixLen = rest.indexOf('class');
          const id = namedClsMatch[1];
          out += `exports.__esModule = true; `;
          liveExports.push(
            `Object.defineProperty(exports, ${JSON.stringify(
              id
            )}, { enumerable: true, configurable: true, get: function() { return ${id}; } });`
          );
          i += prefixLen;
          atStatementStart = false;
          continue;
        }

        // export const|let|var ident = ... (including comma-separated simple exports)
        const namedVarMatch = rest.match(/^export\s+(const|let|var)\s+([A-Za-z_$][A-Za-z0-9_$]*)/);
        if (namedVarMatch) {
          const prefixLen = rest.indexOf(namedVarMatch[1]);
          const id = namedVarMatch[2];
          out += `exports.__esModule = true; Object.defineProperty(exports, ${JSON.stringify(
            id
          )}, { enumerable: true, configurable: true, get: function() { return ${id}; } }); `;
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
          if (fromSpec) {
            const res = resolveImportTarget(filePath, fromSpec, opts);
            if (!res.resolvedPath) {
              diagnostics.push({
                filePath,
                severity: 'error',
                line,
                message: res.errorMessage ?? `Cannot find module "${fromSpec}" (line ${line}).`,
              });
            }
            const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? fromSpec;
            const varName = `__reexp_${importCounter++}`;
            const namedImports: string[] | undefined = res.packageName ? [] : undefined;
            const defines = rawSpecs
              .map((spec) => {
                const asMatch = spec.match(
                  /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/
                );
                const srcKey = asMatch ? asMatch[1] : spec;
                namedImports?.push(srcKey);
                checkPackageImport(res.packageName,srcKey,line);
                const dstKey = asMatch ? asMatch[2] : spec;
                return `Object.defineProperty(exports, ${JSON.stringify(
                  dstKey
                )}, { enumerable: true, configurable: true, get: function() { return ${varName}[${JSON.stringify(
                  srcKey
                )}]; } });`;
              })
              .join(' ');
            out += requireCall(`exports.__esModule = true; var ${varName} = `, target) + `; ${defines}\n`;
            imports.push({
              specifier: fromSpec,
              kind: 'reexport',
              namedImports,
              resolvedPath: res.resolvedPath,
              packageName: res.packageName,
              requiredBundleIds: res.requiredBundleIds,
              line,
              errorMessage: res.errorMessage,
            });
          } else {
            const defines = rawSpecs
              .map((spec) => {
                const asMatch = spec.match(
                  /^([A-Za-z_$][A-Za-z0-9_$]*)\s+as\s+([A-Za-z_$][A-Za-z0-9_$]*)$/
                );
                const localId = asMatch ? asMatch[1] : spec;
                const exportKey = asMatch ? asMatch[2] : spec;
                return `Object.defineProperty(exports, ${JSON.stringify(
                  exportKey
                )}, { enumerable: true, configurable: true, get: function() { return ${localId}; } });`;
              })
              .join(' ');
            out += `exports.__esModule = true; ${defines}\n`;
          }
          i += exportListMatch[0].length;
          atStatementStart = true;
          continue;
        }
      }
    }

    // Dynamic import(...) anywhere outside comments/strings/regexes
    if (
      source.startsWith('import', i) &&
      !/[A-Za-z0-9_$.]/.test(source[i - 1] ?? '') &&
      !/[A-Za-z0-9_$]/.test(source[i + 6] ?? '')
    ) {
      let j = i + 6;
      while (j < source.length && /\s/.test(source[j])) j++;
      if (source[j] === '(') {
        const line = getLineAt(source, i);
        const closeEnd = readBalancedParenEnd(source, j);
        if (closeEnd !== -1) {
          const argRaw = source.slice(j + 1, closeEnd - 1).trim();
          const litMatch = argRaw.match(/^(['"])([^'"\\]*(?:\\.[^'"\\]*)*)\1$/);
          if (litMatch) {
            const spec = litMatch[2];
            const res = resolveImportTarget(filePath, spec, opts);
            if (!res.resolvedPath) {
              diagnostics.push({
                filePath,
                severity: 'error',
                line,
                message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
              });
            }
            const target = (res.resolvedPath && idMap?.get(res.resolvedPath)) ?? res.resolvedPath ?? spec;
            imports.push({
              specifier: spec,
              kind: 'dynamic_literal',
              resolvedPath: res.resolvedPath,
              packageName: res.packageName,
              requiredBundleIds: res.requiredBundleIds,
              line,
              errorMessage: res.errorMessage,
            });
            out += requireCall(`Promise.resolve().then(function() { return `, target) + `; })`;
            i = closeEnd;
            atStatementStart = false;
            continue;
          } else {
            diagnostics.push({
              filePath,
              severity: 'error',
              line,
              message: `Computed dynamic import expressions are not supported (line ${line}). Use a static string literal like import('./module.js').`,
            });
            out += `Promise.reject(new Error('Unsupported computed dynamic import (line ${line}).'))`;
            i = closeEnd;
            atStatementStart = false;
            continue;
          }
        }
      }
    }

    // Track require('...') calls
    if (source.startsWith('require', i) && !/[A-Za-z0-9_$.]/.test(source[i - 1] ?? '')) {
      const reqMatch = source.slice(i).match(/^require\(\s*(['"])([^'"]+)\1\s*\)/);
      if (reqMatch) {
        const spec = reqMatch[2];
        const line = getLineAt(source, i);
        const res = resolveImportTarget(filePath, spec, {
          ...opts,
          allowBundledPackages: false,
        });
        if (!res.resolvedPath) {
          diagnostics.push({
            filePath,
            severity: 'error',
            line,
            message: res.errorMessage ?? `Cannot find module "${spec}" (line ${line}).`,
          });
        }
        imports.push({
          specifier: spec,
          kind: 'require',
          resolvedPath: res.resolvedPath,
          packageName: res.packageName,
          requiredBundleIds: res.requiredBundleIds,
          line,
          errorMessage: res.errorMessage,
        });
      }
    }

    out += ch;
    atStatementStart = false;
    i++;
  }

  // Package factories are closed over exactly the requested public names.
  // Local modules can still be imported as namespaces or loaded on demand.
  for (const imp of imports) {
    if (imp.packageName!=='playcanvas' && imp.packageName!==UNIVERSAL_SDK_PACKAGE_NAME) continue;
    if (!imp.namedImports?.length || imp.namedImports.includes('default')) {
      const example=imp.packageName==='playcanvas' ? 'AppBase, AppOptions' : 'registerPlayCanvasApp';
      diagnostics.push({filePath,line:imp.line,severity:'error',
        message:`Use named imports or named re-exports for ${imp.packageName}. Example: import { ${example} } from '${imp.packageName}';`});
    }
  }
  if (liveExports.length > 0) {
    out += `\n${liveExports.join('\n')}\n`;
  }

  let opaqueCode: string | undefined;
  if (references.length) {
    let offset = 0, body = '';
    for (const ref of references) {
      body += out.slice(offset, ref.start) + JSON.stringify(ref.id);
      offset = ref.end;
    }
    opaqueCode = applyLiveNamedBindings(body + out.slice(offset), liveBindings);
  }
  // The binding pass already understands aliases, local shadowing and
  // exports. Only a live optional binding should pull in a decoder or physics.
  const used=optionalBindings.length ? new Set<string>() : undefined;
  const code=applyLiveNamedBindings(out,liveBindings,used);
  for (const {names,name,binding} of optionalBindings) {
    if (!used?.has(binding)) names.splice(names.indexOf(name),1);
  }
  return {
    code,
    opaqueCode,
    imports,
    diagnostics,
  };
}

/* -------------------------------------------------------------------------- */
/* MODULE GRAPH TRAVERSAL, CYCLE DETECTION & DETERMINISTIC LOCK               */
/* -------------------------------------------------------------------------- */

function hashStringDeterministic(input: string): string {
  // FNV-1a 64-bit split as deterministic hex string for lock comparison without async subtle dependency.
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= code + ((i & 7) << 4);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  const p1 = (h1 >>> 0).toString(16).padStart(8, '0');
  const p2 = (h2 >>> 0).toString(16).padStart(8, '0');
  return `${p1}${p2}`;
}

export function createPackageDependencyLock(
  entryFile: string,
  reachableFiles: readonly string[],
  packages: readonly RegisteredPackageEntry[],
  files: readonly GameModuleFile[]
): PackageDependencyLock {
  const sortedPackages: PackageDependencyLockEntry[] = [...packages]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((p) => ({
      name: p.name,
      version: p.version,
      license: p.license,
      builtinId: p.builtinId,
      integrityScheme: p.integrityScheme,
      assetPath: p.assetPath,
    }));
  const sortedFiles = [...reachableFiles].sort();
  const fileMap = new Map(files.map((f) => [f.path, f.content]));
  const fingerprintInput = JSON.stringify({
    schemaVersion: 1,
    entryFile,
    packages: sortedPackages,
    files: sortedFiles.map((path) => [path, hashStringDeterministic(fileMap.get(path) ?? '')]),
  });
  return {
    schemaVersion: 1,
    entryFile,
    packages: sortedPackages,
    reachableFiles: sortedFiles,
    lockHash: `svl1_${hashStringDeterministic(fingerprintInput)}`,
  };
}

function inspectRuntimeUsage(
  source: string,
  filePath: string
) {
  const diagnostics: ModuleGraphDiagnostic[] = [];
  let usesWorkerBlob = false;
  const assets=assetReferences(source,skipJsTriviaOrLiteral);
  // Most modules have no asset or worker references. Avoid another scan
  // after transforming those modules, especially large generated levels.
  if (!['Worker','StudyVerseAssets','window','globalThis','self','defaultView','\\u'].some(s=>source.includes(s)))
    return {usesWorkerBlob,diagnostics,...assets.result()};
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '/') {
      const next = skipJsTriviaOrLiteral(source, i, true,assets.read);
      if (next > i) {
        i = next;
        continue;
      }
    }
    if (
      source.startsWith('SharedWorker', i) &&
      !/[A-Za-z0-9_$.]/.test(source[i - 1] ?? '') &&
      !/[A-Za-z0-9_$]/.test(source[i + 12] ?? '')
    ) {
      let j = i + 12;
      while (j < source.length && /\s/.test(source[j])) j++;
      if (source[j] === '(') {
        diagnostics.push({
          filePath,
          severity: 'error',
          line: getLineAt(source, i),
          message:
            'SharedWorker is not available in opaque sandboxes. Use an ephemeral Blob Worker via new Worker(URL.createObjectURL(new Blob(...))).',
        });
      }
    } else if (
      source.startsWith('createWorker', i) &&
      !/[A-Za-z0-9_$.]/.test(source[i - 1] ?? '') &&
      !/[A-Za-z0-9_$]/.test(source[i + 12] ?? '')
    ) {
      let j = i + 12;
      while (j < source.length && /\s/.test(source[j])) j++;
      if (source[j] === '(') {
        usesWorkerBlob = true;
      }
    } else if (
      source.startsWith('Worker', i) &&
      !/[A-Za-z0-9_$.]/.test(source[i - 1] ?? '') &&
      !/[A-Za-z0-9_$]/.test(source[i + 6] ?? '')
    ) {
      let prev = i - 1;
      while (prev >= 0 && /\s/.test(source[prev])) prev--;
      const precededByNew =
        prev >= 2 &&
        source.slice(Math.max(0, prev - 2), prev + 1) === 'new' &&
        !/[A-Za-z0-9_$]/.test(source[prev - 3] ?? '');
      let j = i + 6;
      while (j < source.length && /\s/.test(source[j])) j++;
      if (precededByNew && source[j] === '(') {
        const end = readBalancedParenEnd(source, j);
        const arg = end !== -1 ? source.slice(j + 1, end - 1).trim() : '';
        const stringLit = arg.match(/^(['"`])([^'"`]+)\1/);
        if (stringLit && !stringLit[2].startsWith('blob:')) {
          diagnostics.push({
            filePath,
            severity: 'error',
            line: getLineAt(source, i),
            message:
              'External or relative Worker script URLs are blocked in opaque sandboxes. Construct an in-memory Blob Worker with URL.createObjectURL(new Blob([...])).',
          });
        } else {
          usesWorkerBlob = true;
        }
      }
    }
    i=assets.read(i);
  }
  return {usesWorkerBlob,diagnostics,...assets.result()};
}

interface GraphInput {
  hasKtx2?: boolean;
  entryFile: string;
  additionalEntries?: readonly string[];
  files: readonly GameModuleFile[];
  allowBundledPackages?: boolean;
  isHtmlEntry?: boolean;
}

// Share immutable compiler data only. Never retain documents, asset bytes,
// host ports or launch tokens. File order determines opaque module IDs.
const analyses = new Map<ResolvedModuleGraph,number>();
const inputs = new WeakMap<ResolvedModuleGraph,Required<GraphInput>>();

// Compare immutable strings by value. Never serialize the whole project
// for a cache hit or trust a graph supplied by a caller without a snapshot.
function matches(graph:ResolvedModuleGraph, opts:GraphInput) {
  const saved=inputs.get(graph);
  return !!saved && saved.entryFile===opts.entryFile &&
    saved.allowBundledPackages===(opts.allowBundledPackages ?? true) &&
    saved.isHtmlEntry===!!opts.isHtmlEntry &&
    (saved.hasKtx2===!!opts.hasKtx2 || !graph.sdkImports.includes('loadKtx2')) &&
    saved.additionalEntries.length===(opts.additionalEntries?.length ?? 0) &&
    saved.additionalEntries.every((entry,i)=>entry===opts.additionalEntries?.[i]) &&
    saved.files.length===opts.files.length &&
    saved.files.every((file,i)=>file.path===opts.files[i].path && file.content===opts.files[i].content);
}
const outputs = new WeakMap<ResolvedModuleGraph, Map<string, TransformedJsModule>>();
const maxCacheChars = 4 * 1024 * 1024;
let cachedChars = 0;

export function compiledSource(graph: ResolvedModuleGraph, path: string, opaque=false) {
  const file = outputs.get(graph)?.get(path);
  if (!file) return undefined;
  return opaque ? file.opaqueCode ?? file.code : file.code;
}

function freezeAnalysis(value: unknown) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return;
  for (const item of Object.values(value)) freezeAnalysis(item);
  Object.freeze(value);
}

export function resolveModuleGraph(opts: GraphInput, prepared?:ResolvedModuleGraph): ResolvedModuleGraph {
  if (prepared && matches(prepared,opts)) return prepared;
  for (const [graph,size] of analyses) {
    if (!matches(graph,opts)) continue;
    analyses.delete(graph);
    analyses.set(graph,size);
    return graph;
  }
  const files = new Map<string, TransformedJsModule>();
  const ids = new Map(opts.files.map((file,i) => [file.path, 'm'+i]));
  const graph = analyzeGraph(opts, files, ids);
  freezeAnalysis(graph);
  outputs.set(graph, files);
  const snapshot=opts.files.map(({path,content})=>({path,content}));
  const additionalEntries=[...(opts.additionalEntries ?? [])];
  inputs.set(graph,{files:snapshot,entryFile:opts.entryFile,additionalEntries,hasKtx2:!!opts.hasKtx2,
    isHtmlEntry:!!opts.isHtmlEntry,allowBundledPackages:opts.allowBundledPackages ?? true});
  const size = opts.entryFile.length + additionalEntries.reduce((n,path)=>n+path.length,0) +
    snapshot.reduce((n,f)=>n+f.path.length+f.content.length,0) + [...files.values()].reduce((n,f) => n + f.code.length + (f.opaqueCode?.length ?? 0), 0);
  if (size <= maxCacheChars) {
    while (analyses.size >= 16 || cachedChars + size > maxCacheChars) {
      const first = analyses.keys().next().value!;
      cachedChars -= analyses.get(first)!;
      analyses.delete(first);
    }
    cachedChars += size;
    analyses.set(graph,size);
  }
  return graph;
}

function analyzeGraph(opts: GraphInput, files: Map<string, TransformedJsModule>, ids: Map<string,string>): ResolvedModuleGraph {
  const diagnostics: ModuleGraphDiagnostic[] = [];
  const lowerSeen = new Map<string, string>();
  const availablePaths = new Set<string>();
  const fileByPath = new Map<string, GameModuleFile>();

  for (const f of opts.files) {
    const key = f.path.toLowerCase();
    const existing = lowerSeen.get(key);
    if (existing && existing !== f.path) {
      diagnostics.push({
        filePath: f.path,
        severity: 'error',
        message: `Case-insensitive path collision between "${existing}" and "${f.path}".`,
      });
    } else {
      lowerSeen.set(key, f.path);
    }
    availablePaths.add(f.path);
    fileByPath.set(f.path, f);
  }

  const adj = new Map<string, string[]>();
  const detectedPackages = new Map<string, RegisteredPackageEntry>();
  const builtinIdsSet = new Set<string>();
  const sdkImports=new Set<string>();
  const playCanvasImports=new Set<string>();
  const requiredBundleIdsSet = new Set<PackageBundleId>();
  const usage=new Map<string,ReturnType<typeof inspectRuntimeUsage>>();

  for (const file of opts.files) {
    if (!file.path.toLowerCase().endsWith('.js')) {
      adj.set(file.path, []);
      continue;
    }
    const transformed = transformUniversalModuleSource(file.content, file.path, {
      availablePaths,
      allowBundledPackages: opts.allowBundledPackages ?? true,
      isHtmlEntry: opts.isHtmlEntry,
    }, undefined, ids);
    files.set(file.path, transformed);
    diagnostics.push(...transformed.diagnostics);
    const features=inspectRuntimeUsage(file.content,file.path);
    diagnostics.push(...features.diagnostics);
    usage.set(file.path,features);
    const deps: string[] = [];
    for (const imp of transformed.imports) {
      if (imp.resolvedPath && !imp.resolvedPath.startsWith('__builtin:') && !deps.includes(imp.resolvedPath)) {
        deps.push(imp.resolvedPath);
      }
    }
    adj.set(file.path, deps);
  }

  // DFS traversal for reachable files, post-order, and cycles
  const state = new Map<string, 'visiting' | 'visited'>();
  const stack: string[] = [];
  const reachableFiles: string[] = [];
  const order: string[] = [];
  const cycles: string[][] = [];

  function visit(node: string): void {
    const st = state.get(node);
    if (st === 'visited') return;
    if (st === 'visiting') {
      const idx = stack.indexOf(node);
      if (idx >= 0) cycles.push([...stack.slice(idx), node]);
      return;
    }
    if (!fileByPath.has(node)) return;
    state.set(node, 'visiting');
    stack.push(node);
    reachableFiles.push(node);
    for (const dep of adj.get(node) ?? []) {
      visit(dep);
    }
    stack.pop();
    state.set(node, 'visited');
    order.push(node);
  }

  const roots = [opts.entryFile, ...(opts.additionalEntries ?? [])];
  for (const root of roots) {
    if (root && fileByPath.has(root)) {
      visit(root);
    }
  }

  // Validate the whole workspace, but ship only code reachable from an
  // entry point. A spare example must not expand the package or its CSP.
  let requiresWorkerBlob=false,usesAssetWorker=false;
  let assetMethods=opts.isHtmlEntry ? undefined : new Set<string>();
  for (const path of reachableFiles) {
    const features=usage.get(path);
    if (features) {
      requiresWorkerBlob ||= features.usesWorkerBlob;
      usesAssetWorker ||= features.worker;
      if (!features.methods) assetMethods=undefined;
      else if (assetMethods) for (const method of features.methods) assetMethods.add(method);
    }
    for (const imp of files.get(path)?.imports ?? []) {
      if (imp.resolvedPath===UNIVERSAL_SDK_BUILTIN_ID) {
        for (const name of imp.namedImports ?? []) sdkImports.add(name);
        if (opts.hasKtx2 && imp.namedImports?.includes('loadKtx2')) {
          requiredBundleIdsSet.add('basis');
          requiresWorkerBlob=true;
        }
        if (imp.namedImports?.includes('createWorker')) requiresWorkerBlob=true;
      }
      if (imp.resolvedPath && imp.resolvedPath.startsWith('__builtin:')) {
        builtinIdsSet.add(imp.resolvedPath);
      }
      if (imp.requiredBundleIds) {
        for (const bid of imp.requiredBundleIds) {
          requiredBundleIdsSet.add(bid);
        }
      }
      if (imp.packageName && imp.resolvedPath && imp.resolvedPath.startsWith('__builtin:')) {
        const pkg = getRegisteredPackage(imp.packageName);
        if (pkg) {
          if (pkg.name==='playcanvas') {
            for (const name of imp.namedImports ?? []) {
              playCanvasImports.add(name);
              if (name==='AmmoPhysicsWorld') requiredBundleIdsSet.add('ammo');
            }
          }
          detectedPackages.set(pkg.name, pkg);
          for (const peerName of pkg.peerDependencies) {
            const peer = getRegisteredPackage(peerName);
            if (peer) {
              detectedPackages.set(peer.name, peer);
              if (peer.bundleId) requiredBundleIdsSet.add(peer.bundleId);
            }
          }
        }
      }
    }
  }

  const packages = Array.from(detectedPackages.values()).sort((a, b) => a.name.localeCompare(b.name));
  const builtinIds = Array.from(builtinIdsSet).sort();
  const requiredBundleIds = Array.from(requiredBundleIdsSet).sort();
  const requiresWasm = requiredBundleIdsSet.has('basis') || packages.some((p) => p.runtimeNeeds.includes('wasm'));
  const lock = createPackageDependencyLock(opts.entryFile, reachableFiles, packages, opts.files);

  return {
    entryFile: opts.entryFile,
    reachableFiles,
    order,
    cycles,
    packages,
    builtinIds,
    sdkImports: [...sdkImports],
    assetMethods:assetMethods && [...assetMethods],
    usesAssetWorker,
    playCanvasImports: [...playCanvasImports],
    requiredBundleIds,
    requiresWasm,
    requiresWorkerBlob,
    diagnostics,
    lock,
  };
}
