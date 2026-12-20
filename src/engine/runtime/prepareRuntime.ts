import {hasWasmAsset} from './assets/guestAssetRuntime';
import {
  getGameIntegrationDescriptor,
  isIntegrationTypeEnabled,
  type GameIntegrationType,
} from '../gameIntegrationTypes';
import { projectPublicGameItem } from '../localHtmlModuleSdk';
import { buildMultiFileSandboxWithCapabilities } from '../multiFileBundler';
import {
  MAX_PORTABLE_GAME_BYTES,
  parsePortableGamePackage,
  type PortableGamePackage,
} from '../portableGamePackage';
import {
  CONFIG_END_MARKER,
  CONFIG_START_MARKER,
  injectItemIntoCompiledAppHtml,
  parseRunnableAppHtml,
} from '../runnableAppBuilder';
import {
  isActiveStudyItemType,
  type AnswerCheckMode,
  type CanonicalStudyItem,
  type GameModuleRecord,
} from '../../types/study';
import type { LocalEngineBundle } from './localEngineBundle';
import { MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES } from './localEngineProject';
import type { PackageBundleId } from './localPackageBundles';
import type {LocalThreeBundle} from './localThreeBundle';
import type {LocalBabylonBundle} from './localBabylonBundle';
import type { AssetDescriptorEntry } from './assets/scopedAssetBroker';
import type { AdvisoryRuntimePolicy } from './universal/resourceBudget';
import { nativeWebGlAssetScript, assertPreviewDocumentSize, type NativeWebGlPreviewAssets } from './nativeWebGlPreview';
import type {
  PreparedRuntime,
  RuntimeCapability,
  RuntimeContext,
  RuntimePreparationResult,
  RuntimePurpose,
} from './runtimeTypes';

import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import {instantiateStandardGuest} from '../../marketplace/standardPackageGuest';
import { buildSandboxCspPolicy, SANDBOX_CSP_POLICY, type SandboxCspOptions } from './sandboxPolicy';
export { SANDBOX_CSP_POLICY } from './sandboxPolicy';

// Both existing compilers emit a complete document with this prologue. Never
// search arbitrary HTML for a head tag: a match inside a comment, script or
// attribute would not establish an effective policy before guest code runs.
const GENERATED_DOCUMENT_HEAD_RE = /^\s*<!doctype html>\s*<html(?:\s+lang=["'][a-zA-Z0-9-]+["'])?\s*>\s*<head\s*>/i;

function insertAtDocumentHead(html: string, content: string): string {
  const head = GENERATED_DOCUMENT_HEAD_RE.exec(html);
  if (!head) {
    throw new Error('Runnable application must have a valid StudyVerse document header. Export it again from the Game Module IDE.');
  }
  return html.slice(0, head[0].length) + content + html.slice(head[0].length);
}

export function injectViewportBridgeIntoHtml(html: string, token: string): string {
  const bridge =
    '<script>(function(){var token=' +
    JSON.stringify(token).replace(/</g, '\\u003c') +
    ';window.addEventListener("message",function(event){var d=event.data;if(event.source!==window.parent||!d||d.type!=="STUDYVERSE_VIEWPORT"||d.token!==token)return;for(var edge of ["top","right","bottom","left"]){var v=Number(d.safeArea&&d.safeArea[edge]);if(Number.isFinite(v)&&v>=0&&v<=160)document.documentElement.style.setProperty("--studyverse-safe-"+edge,v+"px");}});})();</script>';
  return insertAtDocumentHead(html, bridge);
}

export function applySandboxCsp(html: string, cspOptions?: SandboxCspOptions): string {
  const policy = cspOptions ? buildSandboxCspPolicy(cspOptions) : SANDBOX_CSP_POLICY;
  return insertAtDocumentHead(html, `<meta http-equiv="Content-Security-Policy" content="${policy}" />`);
}

function finalizeSandboxedHtmlDocument(html: string, token: string, cspOptions?: SandboxCspOptions): string {
  // Inject viewport bridge first so CSP meta inserted right after <head> precedes all scripts.
  return applySandboxCsp(injectViewportBridgeIntoHtml(html, token), cspOptions);
}

export function createRuntimeToken(): string {
  const randomPart =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `tok_${Date.now().toString(36)}_${randomPart}`;
}

export function createRuntimeInstanceId(): string {
  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `inst_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface CreateRuntimeContextOptions {
  integrationType: GameIntegrationType;
  purpose: RuntimePurpose;
  moduleId: string;
  moduleName: string;
  item: CanonicalStudyItem;
  checkMode?: AnswerCheckMode;
  allowExitToStandard?: boolean;
  instanceId?: string;
  token?: string;
}

export function createRuntimeContext(options: CreateRuntimeContextOptions): RuntimeContext {
  if (!isIntegrationTypeEnabled(options.integrationType) || options.integrationType !== 'standard_study') {
    const label = getGameIntegrationDescriptor(options.integrationType).label;
    throw new Error(`${label} is not active yet in this version of StudyVerse.`);
  }

  const capabilities = new Set<RuntimeCapability>([
    'submit_answer',
    'console_log',
    'report_error',
    'viewport_sync',
  ]);
  // Only live practice sessions with an explicit host fallback handler may exit back to Study Standard.
  if (options.purpose === 'practice' && options.allowExitToStandard) {
    capabilities.add('exit_to_standard');
  }

  return Object.freeze({
    integrationType: 'standard_study',
    purpose: options.purpose,
    moduleId: options.moduleId,
    moduleName: options.moduleName,
    instanceId: options.instanceId ?? createRuntimeInstanceId(),
    token: options.token ?? createRuntimeToken(),
    publicItem: projectPublicGameItem(options.item),
    checkMode: options.checkMode,
    allowPersistence: options.purpose === 'practice',
    allowedCapabilities: capabilities,
  });
}

export interface PrepareStandardStudyRuntimeOptions {
  preparedPackage?:OpenedRunnablePackage;
  module: GameModuleRecord;
  item: CanonicalStudyItem;
  purpose: RuntimePurpose;
  checkMode?: AnswerCheckMode;
  allowExitToStandard?: boolean;
  immersive?: boolean;
  instanceId?: string;
  token?: string;
  portableItemId?: string;
  nativeWebGlPreview?: NativeWebGlPreviewAssets;
  threeBundle?:LocalThreeBundle;
  babylonBundle?:LocalBabylonBundle;
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
  assetManifest?:readonly AssetDescriptorEntry[];
  runtimePolicy?:Partial<AdvisoryRuntimePolicy>;
}

export function prepareStandardStudyRuntime(
  options: PrepareStandardStudyRuntimeOptions
): RuntimePreparationResult {
  const { module, item, purpose, checkMode, allowExitToStandard, immersive = false } = options;

  if (!isIntegrationTypeEnabled(module.game_type) || module.game_type !== 'standard_study') {
    return {
      ok: false,
      code: 'unsupported_integration_type',
      error: `"${module.name}" targets an inactive or unsupported game category.`,
    };
  }

  if (module.id === 'standard' || module.is_builtin) {
    return {
      ok: false,
      code: 'builtin_not_custom_runtime',
      error: 'Built-in Study Standard uses the native item player.',
    };
  }

  if (!isActiveStudyItemType(item.item_type) || !module.supported_types.includes(item.item_type)) {
    return {
      ok: false,
      code: 'unsupported_item_type',
      error: `"${module.name}" does not support "${item.item_type}" items.`,
    };
  }

  const assetPreview=options.nativeWebGlPreview;
  let assetScript='';
  if(assetPreview!==undefined) {
    try {
      assetScript=nativeWebGlAssetScript(module,assetPreview,purpose);
    } catch(error) {
      return {ok:false,code:'invalid_runtime_assets',error:error instanceof Error?error.message:'Invalid native WebGL assets.'};
    }
  }

  const hasPortable = module.portable_package !== undefined;
  const hasCompiledHtml = module.compiled_html !== undefined;
  const hasCompiledFlag = Boolean(module.is_compiled_app);

  if (hasPortable && hasCompiledHtml) {
    return {
      ok: false,
      code: 'ambiguous_transport',
      error: `"${module.name}" contains conflicting runtime packages and cannot be launched.`,
    };
  }

  const context = createRuntimeContext({
    integrationType: module.game_type,
    purpose,
    moduleId: module.id,
    moduleName: module.name,
    item,
    checkMode,
    allowExitToStandard,
    instanceId: options.instanceId,
    token: options.token,
  });

  if(options.preparedPackage){
    try{
      const p=options.preparedPackage,m=p.metadata;
      if(m.category!=='standard_study'||m.framework!==module.framework||!module.is_compiled_app||hasPortable||hasCompiledHtml||
         [...m.supportedTypes].sort().join(',')!==[...module.supported_types].sort().join(','))
        throw new Error('Prepared package does not match this Standard Study game.');
      const guest=instantiateStandardGuest(p.guestDocument,context.token,context.publicItem);
      // The validated package already carries the restrictive CSP. Reapply
      // the host policy before the viewport bridge; do not change guest logic.
      const prefix=guest.slice(0,2048);
      const srcDoc=finalizeSandboxedHtmlDocument(guest,context.token,{allowWasm:prefix.includes('wasm-unsafe-eval'),allowWorkerBlob:prefix.includes('worker-src blob:')});
      return {ok:true,prepared:{transport:'compiled_html',context,framework:'vanilla',srcDoc}};
    }catch(error){return {ok:false,code:'invalid_compiled_app',error:error instanceof Error?error.message:'Invalid prepared package.'};}
  }

  if (hasPortable) {
    const rawPackage = module.portable_package;
    if (
      typeof rawPackage !== 'string' ||
      rawPackage.trim().length === 0 ||
      rawPackage.length > MAX_PORTABLE_GAME_BYTES ||
      new TextEncoder().encode(rawPackage).byteLength > MAX_PORTABLE_GAME_BYTES
    ) {
      return {
        ok: false,
        code: 'invalid_portable_package',
        error: 'The installed Game could not be opened. Reinstall it to try again.',
      };
    }

    const portableItemId = options.portableItemId ?? context.instanceId;
    return {
      ok: true,
      prepared: {
        transport: 'portable_package',
        context,
        rawPackage,
        portablePublicItem: {
          id: portableItemId,
          ...context.publicItem,
        },
      },
    };
  }

  if (hasCompiledFlag || hasCompiledHtml) {
    const compiledHtml = module.compiled_html;
    if (typeof compiledHtml !== 'string' || compiledHtml.trim().length === 0) {
      return {
        ok: false,
        code: 'invalid_compiled_app',
        error: 'Runnable application HTML is missing.',
      };
    }

    const parsed = parseRunnableAppHtml(compiledHtml);
    if (!parsed.ok) {
      return {
        ok: false,
        code: 'invalid_compiled_app',
        error: parsed.error,
      };
    }

    if (!parsed.manifest.supported_types.includes(item.item_type)) {
      return {
        ok: false,
        code: 'unsupported_item_type',
        error: `"${parsed.manifest.name}" does not support "${item.item_type}" items.`,
      };
    }

    if (
      !parsed.compiled_html.includes(CONFIG_START_MARKER) ||
      !parsed.compiled_html.includes(CONFIG_END_MARKER)
    ) {
      return {
        ok: false,
        code: 'invalid_compiled_app',
        error: 'Runnable application is missing its StudyVerse runtime configuration slot.',
      };
    }

    const injected = injectItemIntoCompiledAppHtml(
      parsed.compiled_html,
      context.publicItem,
      context.token
    );

    try {
      const compiledNeedsWasm = /http-equiv="Content-Security-Policy"[^>]*wasm-unsafe-eval/i.test(
        parsed.compiled_html.slice(0, 2048)
      );
      const compiledNeedsWorker = /http-equiv="Content-Security-Policy"[^>]*worker-src\s+blob:/i.test(
        parsed.compiled_html.slice(0, 2048)
      );
      return {
        ok: true,
        prepared: {
          transport: 'compiled_html',
          context,
          framework: parsed.manifest.framework,
          srcDoc: finalizeSandboxedHtmlDocument(
            injected,
            context.token,
            compiledNeedsWasm || compiledNeedsWorker
              ? { allowWasm: compiledNeedsWasm, allowWorkerBlob: compiledNeedsWorker }
              : undefined
          ),
        },
      };
    } catch (error) {
      return {
        ok: false,
        code: 'invalid_compiled_app',
        error: error instanceof Error ? error.message : 'Invalid runnable document.',
      };
    }
  }

  const isEmptyProject =
    (!module.files || module.files.length === 0) && module.source_code.trim().length === 0;
  if (isEmptyProject) {
    return {
      ok: false,
      code: 'empty_project',
      error: 'Project is Empty (0 files)',
    };
  }

  try {
    const framework = module.framework ?? 'vanilla';
    const built = buildMultiFileSandboxWithCapabilities({
      framework,
      files: module.files,
      entryFile: module.entry_file,
      sourceCode: module.source_code,
      publicItemPayload: context.publicItem,
      token: context.token,
      immersive,
      threeBundle: options.threeBundle,
      babylonBundle: options.babylonBundle,
      packageBundles: options.packageBundles,
      assetManifest: options.assetManifest,
      runtimePolicy: options.runtimePolicy,
    });
    const rawHtml = built.html;

    const allowWasm =
      built.requiresWasm || hasWasmAsset(options.assetManifest) ||
      Boolean(
        options.packageBundles?.has('@dimforge/rapier2d-compat') ||
          options.packageBundles?.has('@dimforge/rapier3d-compat')
      );
    const allowWorkerBlob = built.requiresWorkerBlob;
    const cspOptions =
      allowWasm || allowWorkerBlob ? { allowWasm, allowWorkerBlob } : undefined;
    let srcDoc = finalizeSandboxedHtmlDocument(rawHtml, context.token, cspOptions);
    if (assetPreview) {
      // Keep the restrictive CSP as the first head child, before every
      // guest script. The texture resolver itself needs no network or bridge.
      try {
        srcDoc = finalizeSandboxedHtmlDocument(insertAtDocumentHead(rawHtml, assetScript), context.token, cspOptions);
        assertPreviewDocumentSize(srcDoc, assetPreview);
      } catch (error) {
        return {
          ok: false,
          code: 'invalid_runtime_assets',
          error: error instanceof Error ? error.message : 'Invalid native WebGL preview.',
        };
      }
    }
    const hasPackagedDeps = Boolean(
      options.threeBundle || options.babylonBundle || (options.packageBundles && options.packageBundles.size > 0)
    );
    if (hasPackagedDeps && new TextEncoder().encode(srcDoc).byteLength > MAX_PACKAGED_RUNTIME_DOCUMENT_BYTES) {
      throw new Error('Packaged runtime document exceeds the 12 MiB limit.');
    }
    return {
      ok: true,
      prepared: {
        transport: 'source_html',
        context,
        framework,
        srcDoc,
      },
    };
  } catch (error) {
    return {
      ok: false,
      code: 'compile_error',
      error: error instanceof Error ? error.message : 'Unable to compile the game entry.',
    };
  }
}

export async function verifyPortableRuntimePackage(
  prepared: Extract<PreparedRuntime, { transport: 'portable_package' }>
): Promise<PortableGamePackage> {
  const game = await parsePortableGamePackage(prepared.rawPackage);
  if (prepared.context.moduleId !== `online_${game.gameId}_v${game.version}`) {
    throw new Error('Installed Game version did not match.');
  }
  if (game.itemType !== prepared.portablePublicItem.item_type) {
    throw new Error('This Game does not support this Study Item.');
  }
  return game;
}
