/**
 * Contract metadata for the optional StudyVerse Guest SDK (`studyverse/sdk`).
 *
 * Host-safe metadata only: contains no DOM/runtime execution logic and no
 * host persistence/controller imports so both host compilers and standalone
 * bundles can reference contract metadata cleanly.
 */

export const UNIVERSAL_SDK_PACKAGE_NAME = 'studyverse/sdk';
export const UNIVERSAL_SDK_BUILTIN_ID = '__builtin:studyverse/sdk';
export const UNIVERSAL_SDK_VERSION = '1.0.0';

export const UNIVERSAL_SDK_EXPORTS = [
  'SDK_VERSION',
  'createLifecycle',
  'createStore',
  'el',
  'mountCustomElement',
  'createLoop',
  'createFixedStep',
  'observeViewport',
  'createInput',
  'createAudio',
  'createSettings',
  'detectCapabilities',
] as const;

export type UniversalSdkExportName = (typeof UNIVERSAL_SDK_EXPORTS)[number];

export interface UniversalSdkServiceDescriptor {
  readonly name: UniversalSdkExportName;
  readonly summary: string;
}

export const UNIVERSAL_SDK_SERVICES: readonly UniversalSdkServiceDescriptor[] = [
  {
    name: 'SDK_VERSION',
    summary: 'Semantic version string ("1.0.0") for the bundled guest utility SDK.',
  },
  {
    name: 'createLifecycle',
    summary: 'Idempotent cleanup registry cancelling timers, DOM listeners, and custom disposers.',
  },
  {
    name: 'createStore',
    summary: 'Lightweight reactive state store with subscriptions, selectors, and batched updates.',
  },
  {
    name: 'el',
    summary: 'Composable DOM node builder using safe property/text bindings (no raw HTML injection).',
  },
  {
    name: 'mountCustomElement',
    summary: 'Registers and mounts native custom elements/Shadow DOM safely inside a container.',
  },
  {
    name: 'createLoop',
    summary: 'Bounded-dt requestAnimationFrame scheduler with visibility pause and cleanup.',
  },
  {
    name: 'createFixedStep',
    summary: 'Bounded fixed-timestep accumulator helper for physics engines such as Rapier or Matter.js.',
  },
  {
    name: 'observeViewport',
    summary: 'ResizeObserver/window viewport observer computing CSS size and bounded HiDPI dimensions.',
  },
  {
    name: 'createInput',
    summary: 'Scoped keyboard and pointer input tracker that releases held state on blur or visibility loss.',
  },
  {
    name: 'createAudio',
    summary: 'Web Audio helper honoring user-gesture unlock, mute, volume controls, and teardown.',
  },
  {
    name: 'createSettings',
    summary: 'Validated session-local settings helper with schema clamping and change subscriptions.',
  },
  {
    name: 'detectCapabilities',
    summary: 'Detects WebGL2, WebGL, conditional WebGPU availability, WASM, Web Audio, and bounded DPR without fabricated memory figures.',
  },
] as const;

export interface CategoryContractSummary {
  readonly category: 'standard_study' | 'study_session' | 'study_adventure' | 'independent';
  readonly entryFunction: string;
  readonly optionalHtmlEntry: boolean;
  readonly studyScoped: boolean;
  readonly saveScoped: boolean;
}

export const UNIVERSAL_CATEGORY_CONTRACTS: readonly CategoryContractSummary[] = [
  {
    category: 'standard_study',
    entryFunction: 'renderGame',
    optionalHtmlEntry: true,
    studyScoped: true,
    saveScoped: false,
  },
  {
    category: 'study_session',
    entryFunction: 'renderSession',
    optionalHtmlEntry: false,
    studyScoped: true,
    saveScoped: false,
  },
  {
    category: 'study_adventure',
    entryFunction: 'renderAdventure',
    optionalHtmlEntry: false,
    studyScoped: true,
    saveScoped: true,
  },
  {
    category: 'independent',
    entryFunction: 'renderIndependent',
    optionalHtmlEntry: false,
    studyScoped: false,
    saveScoped: true,
  },
] as const;

export function isUniversalSdkSpecifier(specifier: string): boolean {
  const trimmed = specifier.trim();
  return trimmed === UNIVERSAL_SDK_PACKAGE_NAME || trimmed === UNIVERSAL_SDK_BUILTIN_ID;
}
