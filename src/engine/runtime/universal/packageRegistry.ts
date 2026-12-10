import { LOCAL_BABYLON_PATH, LOCAL_BABYLON_VERSION } from '../localBabylonBundle';
import { LOCAL_THREE_PATH, LOCAL_THREE_VERSION } from '../localThreeBundle';
import {
  UNIVERSAL_SDK_BUILTIN_ID,
  UNIVERSAL_SDK_EXPORTS,
  UNIVERSAL_SDK_PACKAGE_NAME,
  UNIVERSAL_SDK_VERSION,
} from './universalSdkContract';

export type PackageTransportKind = 'inline_sdk' | 'bundled_asset';

export interface RegisteredPackageEntry {
  readonly name: string;
  readonly version: string;
  readonly builtinId: string;
  readonly license: string;
  readonly transport: PackageTransportKind;
  readonly assetPath: string | null;
  readonly integrityScheme: 'versioned-surface-lock';
  readonly exportMap: {
    readonly '.': readonly string[];
  };
  readonly browserConditions: readonly string[];
  readonly transitiveDependencies: readonly string[];
  readonly runtimeNeeds: readonly string[];
  readonly compatibleWithHtmlEntry: boolean;
  readonly mutuallyExclusiveGroup?: string;
  readonly ready: boolean;
  readonly summary: string;
}

export const THREE_EXPORT_SURFACE = [
  'REVISION',
  'WebGLRenderer',
  'Scene',
  'PerspectiveCamera',
  'PlaneGeometry',
  'MeshBasicMaterial',
  'Mesh',
  'TextureLoader',
  'SRGBColorSpace',
  'NearestFilter',
] as const;

export const BABYLON_EXPORT_SURFACE = [
  'Engine',
  'Scene',
  'FreeCamera',
  'Vector3',
  'Color3',
  'StandardMaterial',
  'Texture',
  'CreatePlane',
] as const;

export const LOCAL_PACKAGE_REGISTRY: Readonly<Record<string, RegisteredPackageEntry>> = Object.freeze({
  [UNIVERSAL_SDK_PACKAGE_NAME]: Object.freeze({
    name: UNIVERSAL_SDK_PACKAGE_NAME,
    version: UNIVERSAL_SDK_VERSION,
    builtinId: UNIVERSAL_SDK_BUILTIN_ID,
    license: 'MIT',
    transport: 'inline_sdk',
    assetPath: null,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': UNIVERSAL_SDK_EXPORTS }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze([]),
    compatibleWithHtmlEntry: true,
    ready: true,
    summary: 'Optional composable StudyVerse guest SDK utilities (lifecycle, store, DOM, loop, viewport, input, audio, settings).',
  }),
  three: Object.freeze({
    name: 'three',
    version: LOCAL_THREE_VERSION,
    builtinId: '__builtin:three',
    license: 'MIT',
    transport: 'bundled_asset',
    assetPath: LOCAL_THREE_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': THREE_EXPORT_SURFACE }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2']),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Three.js core allowlist for WebGL 2 rendering.',
  }),
  '@babylonjs/core': Object.freeze({
    name: '@babylonjs/core',
    version: LOCAL_BABYLON_VERSION,
    builtinId: '__builtin:@babylonjs/core',
    license: 'Apache-2.0',
    transport: 'bundled_asset',
    assetPath: LOCAL_BABYLON_PATH,
    integrityScheme: 'versioned-surface-lock',
    exportMap: Object.freeze({ '.': BABYLON_EXPORT_SURFACE }),
    browserConditions: Object.freeze(['browser', 'import', 'module', 'default']),
    transitiveDependencies: Object.freeze([]),
    runtimeNeeds: Object.freeze(['webgl2']),
    compatibleWithHtmlEntry: false,
    mutuallyExclusiveGroup: 'webgl-engine',
    ready: true,
    summary: 'Pinned offline Babylon.js core allowlist for WebGL 2 rendering.',
  }),
});

export function listRegisteredPackages(): RegisteredPackageEntry[] {
  return Object.values(LOCAL_PACKAGE_REGISTRY).sort((a, b) => a.name.localeCompare(b.name));
}

export function getRegisteredPackage(name: string): RegisteredPackageEntry | null {
  return Object.hasOwn(LOCAL_PACKAGE_REGISTRY, name) ? LOCAL_PACKAGE_REGISTRY[name] : null;
}

export function isRelativeOrLocalPathSpecifier(specifier: string): boolean {
  const s = specifier.trim();
  return s.startsWith('./') || s.startsWith('../') || s.startsWith('src/');
}

export function parseBarePackageSpecifier(specifier: string): { packageName: string; subpath: string } | null {
  const s = specifier.trim();
  if (!s || s.startsWith('./') || s.startsWith('../') || s.startsWith('/')) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) return null;
  if (s.startsWith('@')) {
    const parts = s.split('/');
    if (parts.length < 2 || !parts[1]) return null;
    const pkg = `${parts[0]}/${parts[1]}`;
    const rest = parts.slice(2).join('/');
    return { packageName: pkg, subpath: rest ? `./${rest}` : '.' };
  }
  const slash = s.indexOf('/');
  if (slash === -1) {
    return { packageName: s, subpath: '.' };
  }
  // Scoped StudyVerse pseudo-package: studyverse/sdk vs studyverse/sdk/foo
  if (s === UNIVERSAL_SDK_PACKAGE_NAME || s.startsWith(`${UNIVERSAL_SDK_PACKAGE_NAME}/`)) {
    const rest = s.slice(UNIVERSAL_SDK_PACKAGE_NAME.length).replace(/^\/+/, '');
    return { packageName: UNIVERSAL_SDK_PACKAGE_NAME, subpath: rest ? `./${rest}` : '.' };
  }
  return {
    packageName: s.slice(0, slash),
    subpath: `./${s.slice(slash + 1)}`,
  };
}

export interface PackageResolutionResult {
  readonly ok: boolean;
  readonly pkg: RegisteredPackageEntry | null;
  readonly builtinId: string | null;
  readonly reason: string | null;
}

export interface PackageResolutionOptions {
  allowThree?: boolean;
  allowBabylon?: boolean;
  isHtmlEntry?: boolean;
}

export function resolvePackageSpecifier(
  specifier: string,
  options: PackageResolutionOptions = {}
): PackageResolutionResult {
  const trimmed = specifier.trim();
  if (!trimmed) {
    return { ok: false, pkg: null, builtinId: null, reason: 'Empty module specifier.' };
  }

  if (/^(https?:|data:|blob:|file:|node:)/i.test(trimmed)) {
    return {
      ok: false,
      pkg: null,
      builtinId: null,
      reason: `External or network import "${trimmed}" is disallowed offline. Only local project modules and bundled offline packages are permitted.`,
    };
  }

  const parsed = parseBarePackageSpecifier(trimmed);
  if (!parsed) {
    return {
      ok: false,
      pkg: null,
      builtinId: null,
      reason: `Package "${trimmed}" is not a valid bundled package specifier.`,
    };
  }

  const pkg = getRegisteredPackage(parsed.packageName);
  if (!pkg || !pkg.ready) {
    return {
      ok: false,
      pkg: null,
      builtinId: null,
      reason: `Package "${trimmed}" is not installed in the offline package registry (no CDN fallback). Registered packages: ${listRegisteredPackages()
        .map((p) => `${p.name}@${p.version}`)
        .join(', ')}.`,
    };
  }

  if (parsed.subpath !== '.') {
    return {
      ok: false,
      pkg,
      builtinId: null,
      reason: `Subpath "${trimmed}" is not exported by offline package "${pkg.name}@${pkg.version}". Use the package root "${pkg.name}" (${pkg.exportMap['.'].join(', ')}).`,
    };
  }

  if (options.isHtmlEntry && !pkg.compatibleWithHtmlEntry) {
    return {
      ok: false,
      pkg,
      builtinId: null,
      reason: `Package "${pkg.name}" requires a Vanilla JavaScript (.js) entry file rather than an HTML entry.`,
    };
  }

  if (pkg.name === 'three' && options.allowThree === false) {
    return {
      ok: false,
      pkg,
      builtinId: null,
      reason: 'Three.js bundle must be prepared before compiling this project.',
    };
  }

  if (pkg.name === '@babylonjs/core' && options.allowBabylon === false) {
    return {
      ok: false,
      pkg,
      builtinId: null,
      reason: 'Babylon.js bundle must be prepared before compiling this project.',
    };
  }

  return {
    ok: true,
    pkg,
    builtinId: pkg.builtinId,
    reason: null,
  };
}
