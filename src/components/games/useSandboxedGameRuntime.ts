import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import type { IdeConsoleEntry } from './GeneralModuleGames';
import { useGameViewport } from './gameViewport';

export interface UseSandboxedGameRuntimeOptions {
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
}: UseSandboxedGameRuntimeOptions) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [phase, setPhase] = useState<RuntimeLifecyclePhase>('preparing');
  const [runtimeError, setRuntimeError] = useState<string | null>(null);

  const filesKey = useMemo(
    () => (module.files ? JSON.stringify(module.files) : ''),
    [module.files]
  );
  const supportedTypesKey = module.supported_types.join(',');
  const itemIdentityKey = useMemo(() => JSON.stringify(item), [item]);
  const assetManifest = useMemo(() => assetSource?.list(), [assetSource]);

  const latestItemRef = useRef(item);
  latestItemRef.current = item;

  const preparation: RuntimePreparationResult = useMemo(
    () =>
      prepareStandardStudyRuntime({
        module,
        item: latestItemRef.current,
        purpose,
        nativeWebGlPreview,
        threeBundle,
        babylonBundle,
        packageBundles,
        assetManifest,
        checkMode,
        allowExitToStandard,
        immersive,
      }),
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
      itemIdentityKey,
      purpose,
      nativeWebGlPreview,
      threeBundle,
      babylonBundle,
      packageBundles,
      assetManifest,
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
    sendViewport,
  });
  callbacksRef.current = {
    disabled,
    onSubmit,
    onExitToStandard,
    onRuntimeError,
    onConsoleMessage,
    sendViewport,
  };

  const sessionRef = useRef<RuntimeMessageSession | null>(null);

  // Install the listener during commit, before an iframe's queued startup
  // messages can be delivered. No new readiness handshake for legacy apps.
  useLayoutEffect(() => {
    if (!preparation.ok) {
      sessionRef.current = null;
      if (preparation.code === 'empty_project') {
        setRuntimeError(null);
        setPhase('preparing');
        return;
      }
      setRuntimeError(preparation.error);
      setPhase('error');
      callbacksRef.current.onRuntimeError?.(preparation.error);
      callbacksRef.current.onConsoleMessage?.(
        makeConsoleEntry('error', preparation.error)
      );
      return;
    }

    const { prepared } = preparation;
    if (prepared.transport === 'portable_package') {
      sessionRef.current = null;
      setRuntimeError(null);
      setPhase('mounted');
      return;
    }

    const session = createRuntimeMessageSession({
      context: prepared.context,
      item: latestItemRef.current,
      initialPhase: 'mounted',
    });
    sessionRef.current = session;
    setRuntimeError(null);
    setPhase('mounted');

    const assetBroker = assetSource
      ? attachScopedAssetBroker({
          getExpectedWindow: () => iframeRef.current?.contentWindow ?? null,
          token: prepared.context.token,
          source: assetSource,
          isActive: () => sessionRef.current === session,
          onDiagnostic: (level, text) =>
            callbacksRef.current.onConsoleMessage?.(makeConsoleEntry(level, text)),
        })
      : null;

    const onMessage = (event: MessageEvent) => {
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

      if (decision.kind === 'error') {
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
    return () => {
      assetBroker?.dispose();
      session.dispose();
      if (sessionRef.current === session) {
        sessionRef.current = null;
      }
      window.removeEventListener('message', onMessage);
    };
  }, [preparation, assetSource]);

  const handleFrameLoad = useCallback(() => {
    sessionRef.current?.markActive();
    setPhase((prev) => (prev === 'mounted' ? 'active' : prev));
    callbacksRef.current.sendViewport();
  }, []);

  return {
    iframeRef,
    probeRef,
    preparation,
    phase,
    runtimeError,
    handleFrameLoad,
  };
}
