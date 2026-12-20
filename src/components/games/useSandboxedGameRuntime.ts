import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  prepareStandardStudyRuntime,
} from '../../engine/runtime/prepareRuntime';
import {
  createRuntimeMessageSession,
  type RuntimeMessageSession,
} from '../../engine/runtime/runtimeMessageGate';
import type {
  RuntimeLifecyclePhase,
  RuntimePreparationResult,
  RuntimePurpose,
} from '../../engine/runtime/runtimeTypes';
import type {
  AnswerCheckMode,
  CanonicalStudyItem,
  GameModuleRecord,
  LearnerAnswer,
} from '../../types/study';
import type { LocalEngineBundle } from '../../engine/runtime/localEngineBundle';
import type { PackageBundleId } from '../../engine/runtime/localPackageBundles';
import type {LocalThreeBundle} from '../../engine/runtime/localThreeBundle';
import type {LocalBabylonBundle} from '../../engine/runtime/localBabylonBundle';
import type { NativeWebGlPreviewAssets } from '../../engine/runtime/nativeWebGlPreview';
import {
  attachScopedAssetBroker,
  type AssetByteSource,
} from '../../engine/runtime/assets/scopedAssetBroker';
import { buildAdvisoryRuntimePolicy } from '../../engine/runtime/universal/resourceBudget';
import { createLaunchGenerationCoordinator } from '../../engine/runtime/launchGeneration';
import { createPracticeFrameLoadGuard, PRACTICE_FRAME_INTERRUPTED } from '../../engine/runtime/practiceFrameLoadGuard';
import {
  createRuntimeDiagnosticsStore,
  summarizeAssetInventory,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import type { IdeConsoleEntry } from './GeneralModuleGames';
import { useGameViewport } from './gameViewport';
import { getAppLifecycleCoordinator } from '../../runtime/lifecycleCoordinator';

import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import {isReservedMarketplaceModuleId} from '../../marketplace/moduleIdentity';
import {useManagedPlaybackTeardown} from '../../marketplace/playbackTeardown';

export interface UseSandboxedGameRuntimeOptions {
  preparedPackage?:OpenedRunnablePackage;
  module: GameModuleRecord;
  item: CanonicalStudyItem;
  purpose: RuntimePurpose;
  nativeWebGlPreview?: NativeWebGlPreviewAssets;
  assetSource?: AssetByteSource;
  threeBundle?:LocalThreeBundle;
  babylonBundle?:LocalBabylonBundle;
  packageBundles?:ReadonlyMap<PackageBundleId,LocalEngineBundle<string>>;
  checkMode?: AnswerCheckMode;
  disabled?: boolean;
  immersive?: boolean;
  allowExitToStandard?: boolean;
  onSubmit: (answer: LearnerAnswer) => void;
  onExitToStandard?: () => void;
  onRuntimeError?: (message: string) => void;
  onConsoleMessage?: (entry: IdeConsoleEntry) => void;
  onDiagnosticsChange?: (snapshot: RuntimeDiagnosticsSnapshot) => void;
}

function makeConsoleEntry(
  level: IdeConsoleEntry['level'],
  text: string
): IdeConsoleEntry {
  return {
    id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    level,
    text,
    timestamp: new Date().toLocaleTimeString(),
  };
}

export function useSandboxedGameRuntime({
  module,
  item,
  purpose,
  nativeWebGlPreview,
  preparedPackage,
  assetSource,
  threeBundle,
  babylonBundle,
  packageBundles,
  checkMode,
  disabled = false,
  immersive = false,
  allowExitToStandard = false,
  onSubmit,
  onExitToStandard,
  onRuntimeError,
  onConsoleMessage,
  onDiagnosticsChange,
}: UseSandboxedGameRuntimeOptions) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [phase, setPhase] = useState<RuntimeLifecyclePhase>('preparing');
  const [runtimeError, setRuntimeError] = useState<string | null>(null);
  const coordinator = useMemo(() => createLaunchGenerationCoordinator(), []);
  const managedTeardown=useManagedPlaybackTeardown(coordinator);
  const diagnosticsStore = useMemo(() => createRuntimeDiagnosticsStore(), []);
  const [diagnosticsSnapshot, setDiagnosticsSnapshot] = useState<RuntimeDiagnosticsSnapshot>(() =>
    diagnosticsStore.getSnapshot()
  );

  const filesKey = useMemo(
    () => (module.files ? JSON.stringify(module.files) : ''),
    [module.files]
  );
  const supportedTypesKey = module.supported_types.join(',');
  const itemIdentityKey = useMemo(() => JSON.stringify(item), [item]);
  const assetManifest = useMemo(() => assetSource?.list(), [assetSource]);
  const runtimePolicy = useMemo(
    () =>
      buildAdvisoryRuntimePolicy({
        v2RangeSupported: Boolean(assetSource?.supportsRanges),
      }),
    [assetSource?.supportsRanges]
  );

  const latestItemRef = useRef(item);
  latestItemRef.current = item;
  const prepDurationMsRef = useRef<number | null>(null);
  const launchStartMsRef = useRef<number>(0);

  const preparation: RuntimePreparationResult = useMemo(() => {
    const startMs = performance.now();
    const res = prepareStandardStudyRuntime({
        module,
        preparedPackage,
        item: latestItemRef.current,
        purpose,
        nativeWebGlPreview,
        threeBundle,
        babylonBundle,
        packageBundles,
        assetManifest,
        runtimePolicy,
      checkMode,
      allowExitToStandard,
      immersive,
    });
    prepDurationMsRef.current = performance.now() - startMs;
    return res;
  },
    // Deliberately exclude layout props, timer ticks, metadata display names, and callback identities
    // so resizing/sidebar transitions never recompile or reload the running game instance.
    [
      module.id,
      module.game_type,
      module.framework,
      supportedTypesKey,
      module.is_compiled_app,
      module.compiled_html,
      module.source_code,
      module.entry_file,
      filesKey,
      module.portable_package,
      preparedPackage,
      itemIdentityKey,
      purpose,
      nativeWebGlPreview,
      threeBundle,
      babylonBundle,
      packageBundles,
      assetManifest,
      runtimePolicy,
      checkMode,
      immersive,
      allowExitToStandard,
    ]
  );

  const token = preparation.ok ? preparation.prepared.context.token : '';
  const { probe: probeRef, send: sendViewport } = useGameViewport(
    iframeRef,
    token,
    immersive
  );

  const callbacksRef = useRef({
    disabled,
    onSubmit,
    onExitToStandard,
    onRuntimeError,
    onConsoleMessage,
    onDiagnosticsChange,
    sendViewport,
  });
  callbacksRef.current = {
    disabled,
    onSubmit,
    onExitToStandard,
    onRuntimeError,
    onConsoleMessage,
    onDiagnosticsChange,
    sendViewport,
  };

  useEffect(() => {
    const unsubscribe = diagnosticsStore.subscribe((snap) => {
      setDiagnosticsSnapshot(snap);
      callbacksRef.current.onDiagnosticsChange?.(snap);
    });
    const unsubLifecycle = getAppLifecycleCoordinator().onSuspend((reason) => {
      if (reason === 'pagehide_unload') {
        void coordinator.disposeAll();
      }
    });
    return () => {
      unsubLifecycle();
      unsubscribe();
      void coordinator.disposeAll();
    };
  }, [coordinator, diagnosticsStore]);

  const sessionRef = useRef<RuntimeMessageSession | null>(null);
  const [frameLoads] = useState(() => createPracticeFrameLoadGuard<RuntimeMessageSession>());

  // Install the listener during commit, before an iframe's queued startup
  // messages can be delivered. No new readiness handshake for legacy apps.
  useLayoutEffect(() => {
    if(managedTeardown?.closed)return;
    const handle = coordinator.beginLaunch();
    launchStartMsRef.current = performance.now();
    diagnosticsStore.reset(handle.generation);
    diagnosticsStore.recordResourceInventory(
      summarizeAssetInventory(assetManifest ?? nativeWebGlPreview?.inventory, purpose==='preview')
    );
    if (prepDurationMsRef.current !== null) {
      diagnosticsStore.recordStageTimings({
        validationMs: prepDurationMsRef.current,
      });
    }

    if (!preparation.ok) {
      sessionRef.current = null;
      if (preparation.code === 'empty_project') {
        setRuntimeError(null);
        setPhase('preparing');
        return () => {
          void handle.dispose();
        };
      }
      diagnosticsStore.recordHostFailure({ rawMessage: preparation.error });
      setRuntimeError(preparation.error);
      setPhase('error');
      callbacksRef.current.onRuntimeError?.(preparation.error);
      callbacksRef.current.onConsoleMessage?.(
        makeConsoleEntry('error', preparation.error)
      );
      return () => {
        void handle.dispose();
      };
    }

    const { prepared } = preparation;
    if (prepared.transport === 'portable_package') {
      sessionRef.current = null;
      diagnosticsStore.recordStageTimings({
        launchMs: performance.now() - launchStartMsRef.current,
      });
      diagnosticsStore.setLaunchPhase('active');
      setRuntimeError(null);
      setPhase('mounted');
      return () => {
        void handle.dispose();
      };
    }

    const session = createRuntimeMessageSession({
      context: prepared.context,
      item: latestItemRef.current,
      initialPhase: 'mounted',
    });
    sessionRef.current = session;
    diagnosticsStore.setLaunchPhase(assetSource ? 'loading_resources' : 'starting');
    setRuntimeError(null);
    setPhase('mounted');

    const assetBroker = assetSource
      ? attachScopedAssetBroker({
          getExpectedWindow: () => iframeRef.current?.contentWindow ?? null,
          token: prepared.context.token,
          source: assetSource,
          isActive: () => handle.isCurrent() && sessionRef.current === session,
          onStatsChange: (stats) => {
            if (!handle.isCurrent()) return;
            diagnosticsStore.updateBrokerStats({
              activeRequests: stats.activeCount,
              queuedRequests: stats.queuedCount,
              reservedBytes: stats.inFlightBytes,
              v2RangeSupported: stats.supportsRanges,
            });
          },
          onManagedFailure: (code,message) => {
            if(!handle.isCurrent())return;
            session.markError();setPhase('error');setRuntimeError(message);
            void handle.dispose();
            diagnosticsStore.recordHostFailure({code,rawMessage:message});
            callbacksRef.current.onRuntimeError?.(message);
          },
          onDiagnostic: (level, text) => {
            if (!handle.isCurrent()) return;
            callbacksRef.current.onConsoleMessage?.(makeConsoleEntry(level, text));
          },
        })
      : null;

    const onMessage = (event: MessageEvent) => {
      if (!handle.isCurrent()) return;
      const decision = session.handleMessage({
        source: event.source,
        expectedSource: iframeRef.current?.contentWindow ?? null,
        origin: event.origin,
        data: event.data,
        disabled: callbacksRef.current.disabled,
      });

      if (!decision.accepted) {
        if (decision.reason === 'invalid_answer' && decision.error) {
          setRuntimeError(decision.error);
          callbacksRef.current.onRuntimeError?.(decision.error);
        }
        return;
      }

      setPhase(session.getPhase());

      if (decision.kind === 'diagnostic') {
        diagnosticsStore.recordGuestDiagnostic(decision.payload);
      } else if (decision.kind === 'error') {
        if(isReservedMarketplaceModuleId(module.id)){
          session.markError();
          setPhase('error');
          assetBroker?.dispose();
          void handle.dispose();
        }
        diagnosticsStore.recordHostFailure({ rawMessage: decision.message });
        setRuntimeError(decision.message);
        callbacksRef.current.onRuntimeError?.(decision.message);
        callbacksRef.current.onConsoleMessage?.(
          makeConsoleEntry('error', decision.message)
        );
      } else if (decision.kind === 'console') {
        callbacksRef.current.onConsoleMessage?.(
          makeConsoleEntry(decision.level, decision.text)
        );
      } else if (decision.kind === 'submit') {
        callbacksRef.current.onSubmit(decision.answer);
      } else if (decision.kind === 'exit') {
        callbacksRef.current.onExitToStandard?.();
      }
    };

    window.addEventListener('message', onMessage);
    handle.onCleanup(async () => {
      window.removeEventListener('message', onMessage);
      assetBroker?.dispose();
      session.dispose();
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
      if(managedTeardown)await assetBroker?.drainDisposed();
    });

    return () => {
      void handle.dispose();
    };
  }, [preparation, assetSource, coordinator, managedTeardown, diagnosticsStore, module.id]);

  const handleFrameLoad = useCallback(() => {
    const session = sessionRef.current;
    if (!session) return;
    // Scope the interruption guard to asset-bearing immersive Standard Study.
    // IDE previews, ordinary 2D games and whole-session games are unaffected.
    if (purpose === 'practice' && immersive && assetSource) {
      const decision = frameLoads.observe(session, session.getPhase());
      if (decision === 'ignore') return;
      if (decision === 'interrupted') {
        session.markError();
        void coordinator.disposeCurrent();
        diagnosticsStore.recordHostFailure({ code: 'runtime_interrupted', rawMessage: PRACTICE_FRAME_INTERRUPTED });
        setRuntimeError(PRACTICE_FRAME_INTERRUPTED);
        setPhase('error');
        callbacksRef.current.onRuntimeError?.(PRACTICE_FRAME_INTERRUPTED);
        callbacksRef.current.onConsoleMessage?.(makeConsoleEntry('error', PRACTICE_FRAME_INTERRUPTED));
        return;
      }
    }
    session.markActive();
    setPhase((prev) => (prev === 'mounted' ? 'active' : prev));
    if (launchStartMsRef.current > 0) {
      diagnosticsStore.recordStageTimings({
        launchMs: performance.now() - launchStartMsRef.current,
      });
    }
    if (diagnosticsStore.getSnapshot().launchPhase !== 'failed') {
      diagnosticsStore.setLaunchPhase('active');
    }
    callbacksRef.current.sendViewport();
  }, [assetSource, coordinator, diagnosticsStore, frameLoads, immersive, purpose]);

  return {
    iframeRef,
    probeRef,
    preparation,
    phase,
    runtimeError,
    diagnosticsSnapshot,
    handleFrameLoad,
  };
}
