import type {CompiledMultiFileRuntime} from '../../multiFileBundler';
import {needsEngineBridge} from './guestSdkSource';
import {buildAdvisoryRuntimePolicy, type AdvisoryRuntimePolicy} from './resourceBudget';
import {buildGuestCleanupHostScript, buildGuestPolicyAndDiagnosticsScript, GUEST_MENU_SOURCE} from './sandboxBootstrap';

// Select host services from reachable consumers. A native PlayCanvas import
// alone needs neither an SDK cleanup registry nor a diagnostic channel.
export function guestServices({resolvedGraph:graph,requiresWorkerBlob,assetBytes}:CompiledMultiFileRuntime) {
  const sdk=graph.sdkImports;
  const managed=needsEngineBridge(sdk) || sdk.includes('createResourceTracker') || sdk.includes('createWorldStreamer');
  const profile=managed || sdk.includes('getPerformanceProfile') || sdk.includes('onPerformanceProfileChange');
  const recovery=sdk.includes('attachContextLossHandler');
  const cleanup=requiresWorkerBlob || profile || recovery || sdk.includes('prewarmShaders') ||
    sdk.includes('createLifecycle') || sdk.includes('createObjectPool') || sdk.includes('createWorker');
  const diagnostics=managed || recovery || assetBytes || sdk.includes('reportGraphicsDiagnostic');
  const policy=profile || sdk.includes('detectCapabilities') || assetBytes ||
    graph.assetMethods?.some(name=>name==='createStreamedLod' || name==='loadProgressive' ||
      name==='getTextureLimit' || name==='setTextureQuality') || !graph.assetMethods;
  const release=cleanup ? 'runRegisteredSdkCleanups();' : '';
  const dispose=graph.usesAssetApi ? '__disposeUniversalAssets();' : '';
  return {
    managed,
    cleanupHost:cleanup ? buildGuestCleanupHostScript(requiresWorkerBlob) : '',
    release,
    teardown:release && dispose ? `try { ${release} } finally { ${dispose} }` : release || dispose,
    menu:managed ? GUEST_MENU_SOURCE : '',
    menuMessage:managed ? "if (d.type==='STUDYVERSE_GAME_MENU') {__menuPause.set(d.paused);return;}" : '',
    monitoring(diagnosticEventType:string,overrides?:Partial<AdvisoryRuntimePolicy>,sendExpr?:string) {
      if (!policy && !diagnostics) return '';
      return buildGuestPolicyAndDiagnosticsScript({
        diagnosticEventType,sendExpr,diagnostics,
        policy:policy ? {...buildAdvisoryRuntimePolicy(),...overrides} : undefined,
      });
    },
  };
}
