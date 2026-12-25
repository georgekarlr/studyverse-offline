import {gameFrameName} from '../../runtime/gameMode';
import {isReservedMarketplaceModuleId} from '../../marketplace/moduleIdentity';
import type {OpenedRunnablePackage} from '../../marketplace/runnablePackage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Play,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { projectPublicGameItem } from '../../engine/localHtmlModuleSdk';
import { evaluateStudyItem } from '../../engine/evaluator';
import { projectAnswerFeedback } from '../../engine/studySessionHelpers';
import { getFrameworkInfo } from '../../engine/frameworkCompiler';
import { isIntegrationTypeEnabled } from '../../engine/gameIntegrationTypes';
import { type PortableGamePackage } from '../../engine/portableGamePackage';
import {
  prepareStandardStudyRuntime,
  verifyPortableRuntimePackage,
} from '../../engine/runtime/prepareRuntime';
import type { RuntimePurpose } from '../../engine/runtime/runtimeTypes';
import {
  getLaunchPhaseLabel,
  presentPlayerRuntimeFailure,
  type RuntimeDiagnosticsSnapshot,
} from '../../engine/runtime/graphicsDiagnostics';
import type {
  AnswerCheckMode,
  CanonicalStudyItem,
  EvaluationResult,
  GameModuleRecord,
  LearnerAnswer,
} from '../../types/study';
import { ItemPlayer } from '../player/ItemPlayer';
import { PortableGamePlayer } from './PortableGamePlayer';
import { type GameStageSize } from './gameViewport';
import { useSandboxedGameRuntime } from './useSandboxedGameRuntime';
import {
  localEngineForModule,
  loadRequiredProjectBundles,
  moduleRequiredBundleIds,
  LOCAL_ENGINE_LABELS,
  type LocalEngineBundles,
} from '../../engine/runtime/localEngineProject';
import type { PackageBundleId } from '../../engine/runtime/localPackageBundles';
import type { AssetByteSource } from '../../engine/runtime/assets/scopedAssetBroker';

export interface IdeConsoleEntry {
  id: string;
  level: 'log' | 'info' | 'warn' | 'error';
  text: string;
  timestamp: string;
}

interface GeneralModulePlayerProps {
  nativeWebGlPreview?: import('../../engine/runtime/nativeWebGlPreview').NativeWebGlPreviewAssets;
  assetSource?: AssetByteSource;
  preparedPackage?:OpenedRunnablePackage;
  item: CanonicalStudyItem;
  itemKey: string;
  module: GameModuleRecord;
  mode?: 'practice' | 'preview';
  checkMode?: AnswerCheckMode;
  showCorrectAnswer?: boolean;
  initialAnswer?: LearnerAnswer;
  savedResult?: EvaluationResult | null;
  hideSubmitButton?: boolean;
  stageHeightClass?: string;
  stageSize?: GameStageSize;
  onAnswerChange?: (answer: LearnerAnswer) => void;
  onEvaluated?: (result: EvaluationResult, answer: LearnerAnswer) => void;
  onFallbackToStandard?: () => void;
  onConsoleMessage?: (entry: IdeConsoleEntry) => void;
  onDiagnosticsChange?: (snapshot: RuntimeDiagnosticsSnapshot) => void;
}

export function GeneralModulePlayer({
  item,
  itemKey,
  module,
  mode = 'practice',
  nativeWebGlPreview,
  preparedPackage,
  assetSource,
  checkMode = 'after_answering',
  showCorrectAnswer = true,
  initialAnswer,
  savedResult = null,
  hideSubmitButton = false,
  stageHeightClass,
  stageSize,
  onAnswerChange,
  onEvaluated,
  onFallbackToStandard,
  onConsoleMessage,
  onDiagnosticsChange,
}: GeneralModulePlayerProps) {
  const [showHint, setShowHint] = useState(false);
  const [result, setResult] = useState<EvaluationResult | null>(savedResult);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [resetTick, setResetTick] = useState(0);

  useEffect(() => {
    setShowHint(false);
    setResult(savedResult ?? null);
    setValidationError(null);
  }, [itemKey, module.id, savedResult]);

  const handleEvaluate = (answer: LearnerAnswer) => {
    onAnswerChange?.(answer);
    const res = evaluateStudyItem(item, answer);
    if (!res.valid) {
      setValidationError(res.feedback);
      return;
    }
    setValidationError(null);
    if (checkMode === 'review_at_end') {
      onEvaluated?.(res, answer);
      return;
    }
    setResult(res);
    onEvaluated?.(res, answer);
  };

  if (module.id === 'standard') {
    return (
      <ItemPlayer
        item={item}
        itemKey={itemKey}
        mode={mode}
        checkMode={checkMode}
        showCorrectAnswer={showCorrectAnswer}
        initialAnswer={initialAnswer}
        savedResult={savedResult}
        hideSubmitButton={hideSubmitButton}
        onAnswerChange={onAnswerChange}
        onEvaluated={onEvaluated}
      />
    );
  }

  if (
    !isIntegrationTypeEnabled(module.game_type) ||
    module.game_type !== 'standard_study' ||
    !module.supported_types.includes(item.item_type)
  ) {
    return (
      <div className="rounded-xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 p-5 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            "{module.name}" does not support "{item.item_type}" items.
          </span>
        </div>
        <p className="text-xs text-amber-800 dark:text-amber-300">
          Supported types: {module.supported_types.join(', ')}.
        </p>
        {onFallbackToStandard && (
          <button
            type="button"
            onClick={onFallbackToStandard}
            className="holo-btn-primary rounded-xl px-4 py-2 text-xs font-semibold"
          >
            Switch Item to Study Standard
          </button>
        )}
      </div>
    );
  }

  const hintText = 'hint' in item.content ? item.content.hint : undefined;

  return (
    <div className="general-module-player space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">
          {module.name}
          {module.bundle_name ? ` · ${module.bundle_name}` : ''}
        </div>
        {hintText && hintText.trim().length > 0 && (
          <button
            type="button"
            onClick={() => setShowHint((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
          >
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{showHint ? 'Hide Hint' : 'Reveal Hint'}</span>
          </button>
        )}
      </div>

      {showHint && hintText && (
        <div className="rounded-lg border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50 dark:bg-indigo-950/30 px-4 py-2.5 text-sm text-indigo-900 dark:text-indigo-200">
          <span className="font-semibold">Hint: </span>
          {hintText}
        </div>
      )}

      {!module.is_builtin && (
        <CustomIdeGameRunner
          key={`${itemKey}_${module.id}_${resetTick}`}
          item={item}
          module={module}
          purpose={mode}
          nativeWebGlPreview={nativeWebGlPreview}
          assetSource={preparedPackage?.assetSource??assetSource}
          preparedPackage={preparedPackage}
          checkMode={checkMode}
          disabled={checkMode === 'after_answering' && result !== null}
          stageHeightClass={stageHeightClass}
          stageSize={stageSize}
          onSubmit={handleEvaluate}
          onExitToStandard={onFallbackToStandard}
          onConsoleMessage={onConsoleMessage}
          onDiagnosticsChange={onDiagnosticsChange}
        />
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-lg border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-sm text-amber-900 dark:text-amber-200"
        >
          {validationError}
        </div>
      )}


      {checkMode === 'after_answering' && result && (
        <div
          role="status"
          className={`rounded-xl border px-4 py-4 ${
            result.isCompletionOnly
              ? 'border-indigo-300 dark:border-indigo-500/40 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-950 dark:text-indigo-100'
              : result.isCorrect
              ? 'border-emerald-300 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-950 dark:text-emerald-100'
              : result.score > 0
              ? 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 text-amber-950 dark:text-amber-100'
              : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/30 text-rose-950 dark:text-rose-100'
          }`}
        >
          <div className="flex items-start gap-3">
            {result.isCorrect ? (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400 mt-0.5" aria-hidden="true" />
            ) : (
              <XCircle className="h-5 w-5 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" aria-hidden="true" />
            )}
            <div className="space-y-1.5 text-sm">
              <div className="font-semibold">
                {result.isCompletionOnly
                  ? 'Reviewed'
                  : result.isCorrect
                  ? 'Correct'
                  : result.score > 0
                  ? `Partial Credit (${Math.round(result.score * 100)}%)`
                  : 'Incorrect'}
              </div>
              <p>{projectAnswerFeedback(result,showCorrectAnswer).feedback}</p>
              {showCorrectAnswer && !result.isCompletionOnly && (
                <p className="text-xs opacity-90">
                  <span className="font-semibold">Expected answer: </span>
                  {result.correctAnswerDisplay}
                </p>
              )}
              {showCorrectAnswer && result.explanation && (
                <p className="pt-1 text-xs opacity-90 border-t border-current/15">
                  <span className="font-semibold">Explanation: </span>
                  {result.explanation}
                </p>
              )}
            </div>
          </div>

          {mode === 'preview' && (
            <button
              type="button"
              onClick={() => {
                setResult(null);
                setValidationError(null);
                setResetTick((t) => t + 1);
              }}
              className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold underline"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset Preview</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* SANDBOXED CUSTOM IDE GAME MODULE RUNNER                                    */
/* -------------------------------------------------------------------------- */

export interface CustomIdeGameRunnerProps {
  nativeWebGlPreview?: import('../../engine/runtime/nativeWebGlPreview').NativeWebGlPreviewAssets;
  assetSource?: AssetByteSource;
  preparedPackage?:OpenedRunnablePackage;
  item: CanonicalStudyItem;
  module: GameModuleRecord;
  purpose?: RuntimePurpose;
  checkMode?: AnswerCheckMode;
  disabled: boolean;
  stageHeightClass?: string;
  stageSize?: GameStageSize;
  immersive?: boolean;
  onRuntimeError?: (message: string) => void;
  onSubmit: (a: LearnerAnswer) => void;
  onExitToStandard?: () => void;
  onConsoleMessage?: (entry: IdeConsoleEntry) => void;
  onDiagnosticsChange?: (snapshot: RuntimeDiagnosticsSnapshot) => void;
}

export function CustomIdeGameRunner(props: CustomIdeGameRunnerProps) {
  const module = props.module;
  const requiredBundleIds = useMemo(
    () => moduleRequiredBundleIds(module),
    [
      module.id,
      module.is_builtin,
      module.is_compiled_app,
      module.compiled_html,
      module.portable_package,
      module.framework,
      module.files,
      module.entry_file,
      module.source_code,
    ]
  );
  const engine = useMemo(
    () => localEngineForModule(module),
    [
      module.id,
      module.is_builtin,
      module.is_compiled_app,
      module.compiled_html,
      module.portable_package,
      module.framework,
      module.files,
      module.entry_file,
      module.source_code,
    ]
  );
  if (module.portable_package !== undefined && props.nativeWebGlPreview === undefined) {
    return <PortableModuleRunner key={module.id} {...props} />;
  }
  const bundleKey = requiredBundleIds.join('+');
  return requiredBundleIds.length > 0 || engine ? (
    <LocalPackageRunner
      key={`${bundleKey}_${engine ?? ''}`}
      {...props}
      bundleIds={requiredBundleIds}
      engineLabel={engine ? LOCAL_ENGINE_LABELS[engine] : requiredBundleIds.join(', ')}
    />
  ) : (
    <HtmlIdeGameRunner {...props} />
  );
}

function LocalPackageRunner({
  bundleIds,
  engineLabel,
  ...props
}: CustomIdeGameRunnerProps & { bundleIds: readonly PackageBundleId[]; engineLabel: string }) {
  const [bundles, setBundles] = useState<LocalEngineBundles>();
  const [error, setError] = useState('');
  const callbacks = useRef(props);
  callbacks.current = props;
  const bundleKey = bundleIds.join('+');

  useEffect(() => {
    let active = true;
    if (localEngineForModule(props.module) === 'mixed') {
      const msg = 'Choose one local 3D engine per project.';
      setError(msg);
      callbacks.current.onRuntimeError?.(msg);
      return () => {
        active = false;
      };
    }
    void loadRequiredProjectBundles(bundleIds).then(
      (value) => {
        if (active) setBundles(value);
      },
      (reason) => {
        if (!active) return;
        const message =
          reason instanceof Error ? reason.message : `Local ${engineLabel} package unavailable.`;
        setError(message);
        callbacks.current.onRuntimeError?.(message);
        callbacks.current.onConsoleMessage?.({
          id: 'local-engine-load-error',
          level: 'error',
          text: message,
          timestamp: new Date().toLocaleTimeString(),
        });
      }
    );
    return () => {
      active = false;
    };
  }, [bundleKey, engineLabel]);

  if (error) {
    return (
      <div className="holo-card rounded-xl p-4 space-y-3">
        <p role="alert" className="text-sm">{error}</p>
        {props.onExitToStandard && (
          <button
            type="button"
            className="holo-btn-secondary rounded-xl px-4 py-2"
            onClick={props.onExitToStandard}
          >
            Switch to Study Standard
          </button>
        )}
      </div>
    );
  }
  if (!bundles) {
    return <p role="status" className="p-4 text-sm">Preparing local {engineLabel}…</p>;
  }
  return <HtmlIdeGameRunner {...props} {...bundles} />;
}

function PortableModuleRunner({
  item,
  module,
  purpose = 'practice',
  checkMode,
  disabled,
  onSubmit,
  onExitToStandard,
  onRuntimeError,
}: CustomIdeGameRunnerProps) {
  const [loaded, setLoaded] = useState<{ raw: string; game: PortableGamePackage } | null>(null);
  const [error, setError] = useState('');
  const [closed, setClosed] = useState(false);

  const publicItemKey = useMemo(() => JSON.stringify(projectPublicGameItem(item)), [item]);
  const sampleId = useMemo(() => crypto.randomUUID(), [publicItemKey, module.id, module.portable_package, purpose, checkMode]);
  const supportedTypesKey = module.supported_types.join(',');

  const preparation = useMemo(
    () =>
      prepareStandardStudyRuntime({
        module,
        item,
        purpose,
        checkMode,
        allowExitToStandard: Boolean(onExitToStandard),
        portableItemId: sampleId,
      }),
    [
      module.id,
      module.game_type,
      supportedTypesKey,
      module.compiled_html,
      module.portable_package,
      publicItemKey,
      purpose,
      checkMode,
      Boolean(onExitToStandard),
      sampleId,
    ]
  );

  const runtimeError = useRef(onRuntimeError);
  runtimeError.current = onRuntimeError;

  useEffect(() => {
    setClosed(false);
    if (!preparation.ok) {
      setLoaded(null);
      setError(preparation.error);
      runtimeError.current?.(preparation.error);
      return;
    }
    if (preparation.prepared.transport !== 'portable_package') {
      return;
    }

    const preparedPortable = preparation.prepared;
    let active = true;
    setError('');
    setLoaded(null);
    void verifyPortableRuntimePackage(preparedPortable)
      .then((game) => {
        if (!active) return;
        setLoaded({ raw: preparedPortable.rawPackage, game });
      })
      .catch(() => {
        if (!active) return;
        const message = 'The installed Game could not be opened. Reinstall it to try again.';
        setError(message);
        runtimeError.current?.(message);
      });
    return () => {
      active = false;
    };
  }, [preparation]);

  const close = () => {
    setClosed(true);
    if (
      preparation.ok &&
      preparation.prepared.context.allowedCapabilities.has('exit_to_standard')
    ) {
      onExitToStandard?.();
    }
  };

  if (error) {
    return (
      <p role="alert" className="p-4 text-sm text-rose-700 dark:text-rose-200">
        {error}
      </p>
    );
  }
  if (disabled || closed) return null;
  if (!preparation.ok || preparation.prepared.transport !== 'portable_package') return null;
  if (!loaded || loaded.raw !== preparation.prepared.rawPackage) {
    return <p role="status" className="p-4 text-sm">Opening the installed Game…</p>;
  }
  if (loaded.game.itemType !== item.item_type) {
    return <p role="status" className="p-4 text-sm">This Game does not support this Study Item.</p>;
  }

  return (
    <PortableGamePlayer
      key={sampleId}
      sections={loaded.game.sections}
      item={preparation.prepared.portablePublicItem}
      onSubmit={onSubmit}
      onClose={close}
    />
  );
}

function HtmlIdeGameRunner({
  item,
  module,
  purpose = 'practice',
  nativeWebGlPreview,
  preparedPackage,
  assetSource,
  checkMode,
  disabled,
  stageHeightClass,
  stageSize,
  immersive = false,
  onRuntimeError,
  onSubmit,
  onExitToStandard,
  onConsoleMessage,
  onDiagnosticsChange,
  threeBundle,
  babylonBundle,
  packageBundles,
}: CustomIdeGameRunnerProps & LocalEngineBundles) {
  const { iframeRef, probeRef, preparation, phase, runtimeError, diagnosticsSnapshot, handleFrameLoad } =
    useSandboxedGameRuntime({
      module,
      item,
      purpose,
      nativeWebGlPreview,
      preparedPackage,
      assetSource:preparedPackage?.assetSource??assetSource,
      threeBundle,
      babylonBundle,
      packageBundles,
      checkMode,
      disabled,
      immersive,
      allowExitToStandard: Boolean(onExitToStandard),
      onSubmit,
      onExitToStandard,
      onRuntimeError,
      onConsoleMessage,
      onDiagnosticsChange,
    });

  const safeRuntimeError = useMemo(
    () => (runtimeError ? presentPlayerRuntimeFailure({ rawMessage: runtimeError }) : null),
    [runtimeError]
  );

  const isEmptyProject = !preparation.ok && preparation.code === 'empty_project';
  const preparedHtml =
    !(isReservedMarketplaceModuleId(module.id)&&phase==='error') &&
    preparation.ok &&
    (preparation.prepared.transport === 'source_html' ||
      preparation.prepared.transport === 'compiled_html')
      ? preparation.prepared
      : null;

  const fwInfo = getFrameworkInfo(preparedHtml?.framework ?? module.framework ?? 'vanilla');
  const frameStyle = stageSize
    ? { width: stageSize.width, height: stageSize.height, maxWidth: 'none' }
    : undefined;

  if (immersive && !isEmptyProject) {
    if (!preparedHtml) return null;
    return (
      <>
        <div ref={probeRef} className="game-safe-area-probe" aria-hidden="true" />
        <iframe
          ref={iframeRef}
          title={`${module.name} game stage`}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          name={gameFrameName()}
          srcDoc={preparedHtml.srcDoc}
          onLoad={handleFrameLoad}
          className="immersive-game-frame"
          tabIndex={disabled ? -1 : 0}
        />
      </>
    );
  }

  if (isEmptyProject) {
    return (
      <div className="rounded-2xl border border-slate-200/80 dark:border-sky-400/20 bg-[#090E1C] overflow-hidden shadow-lg">
        <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-3 py-2 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5 min-w-0">
            <Play className="h-3.5 w-3.5 text-slate-500 shrink-0" aria-hidden="true" />
            <span className="truncate">
              {module.name} · {fwInfo.name}
            </span>
          </span>
          <span className="font-mono shrink-0">{item.item_type}</span>
        </div>
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center space-y-2 text-slate-400">
          <p className="text-sm font-semibold text-slate-200">Project is Empty (0 files)</p>
          <p className="text-xs max-w-sm leading-relaxed">
            Add a script file or drop a folder into the Explorer to run this game stage.
          </p>
        </div>
      </div>
    );
  }

  const phaseNotice =
    diagnosticsSnapshot.launchPhase === 'restoring_graphics'
      ? 'Restoring graphics…'
      : !preparedHtml && !safeRuntimeError
      ? `${getLaunchPhaseLabel(diagnosticsSnapshot.launchPhase)}…`
      : null;

  return (
    <div className="html-game-runner space-y-3 min-w-0">
      {phaseNotice && (
        <p role="status" aria-live="polite" className="text-xs text-slate-600 dark:text-slate-300">
          {phaseNotice}
        </p>
      )}
      {preparedHtml && (
        <div className="html-game-card rounded-2xl border border-slate-200/80 dark:border-sky-400/20 bg-[#090E1C] overflow-hidden shadow-lg">
          <div className="flex items-center justify-between gap-3 border-b border-slate-800/90 px-3 py-2 text-xs text-slate-400">
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Play className="h-3.5 w-3.5 text-sky-400 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {module.name} · {fwInfo.name}
              </span>
            </span>
            <span className="font-mono shrink-0">{item.item_type}</span>
          </div>
          <div className={'html-game-viewport '+(stageSize ? 'overflow-auto max-w-full' : 'min-w-0')}>
            <iframe
              ref={iframeRef}
              title={`${module.name} game stage`}
              sandbox="allow-scripts"
              srcDoc={preparedHtml.srcDoc}
              referrerPolicy="no-referrer"
              onLoad={handleFrameLoad}
              style={frameStyle}
              className={`block w-full ${stageSize ? '' : stageHeightClass ?? 'h-[340px]'} border-0 bg-[#0f172a]`}
            />
          </div>
        </div>
      )}

      {safeRuntimeError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-400/50 bg-rose-950/40 px-4 py-3 text-xs text-rose-200 space-y-2"
        >
          <p className="font-semibold">{safeRuntimeError.message}</p>
          <p className="text-rose-200/90">{safeRuntimeError.remediation}</p>
          {purpose === 'practice' && onExitToStandard && (
            <button
              type="button"
              onClick={onExitToStandard}
              className="holo-btn-secondary rounded-xl px-3 py-1.5 text-xs font-semibold"
            >
              Switch to Study Standard
            </button>
          )}
        </div>
      )}
    </div>
  );
}
