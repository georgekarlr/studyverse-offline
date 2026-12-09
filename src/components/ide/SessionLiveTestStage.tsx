import React, { useEffect, useRef, useState } from 'react';
import { createSessionSampleQueue } from '../../engine/runtime/sessionAuthoring';
import { mountSessionSandbox, type MountedSessionSandbox } from '../../engine/runtime/sessionSandbox';
import { prepareLocalEngineSource, type LocalEngineSourceProject } from '../../engine/runtime/localEngineProject';
import type { PublicSessionState, SessionCompletion, SessionRequestKind } from '../../engine/runtime/sessionController';
import { SESSION_DEFEAT_TITLE, SESSION_DEFEAT_MESSAGE } from '../../engine/runtime/sessionDefeatPresentation';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import {
  resolveSessionSelectionDefaults,
  serializeSessionRequirements,
} from '../../engine/runtime/sessionCompatibility';
import { buildSessionReviewPresentation } from '../../engine/sessionReviewModel';
import { SessionResultsView } from '../player/SessionResultsView';
import type { RuntimeConsoleLevel } from '../../engine/runtime/runtimeTypes';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { encodeAssetBackupEntries } from '../../engine/runtime/assetBackupEntries';
import { inspectSessionAssetEntries, SESSION_ASSET_LIMITS } from '../../engine/runtime/sessionAssetInspection.js';
import type {
  AnswerCheckMode,
  SessionEncounterOption,
  SessionRequirements,
  StudyItemType,
} from '../../types/study';
import { validateProjectTreeForSaveOrRun, SESSION_IDE_FILE_POLICY } from '../../engine/sharedIdeProject';

interface SessionLiveTestStageProps {
  source: LocalEngineSourceProject;
  textures?: readonly PreparedCandidateAsset[];
  supportedTypes: readonly StudyItemType[];
  moduleName: string;
  sessionRequirements?: SessionRequirements | null;
  requirementsError?: string;
  checkMode?: AnswerCheckMode;
  encounterMode?: SessionEncounterOption;
  runRequest: number;
  expanded: boolean;
  minimized: boolean;
  stageSize: { width: number; height: number } | null;
  hasPendingDraftChanges?: boolean;
  onRunStart?: () => void;
  onRequestRun?: () => void;
  onConsole?: (level: RuntimeConsoleLevel, text: string) => void;
}

const controlBtn =
  'holo-btn-secondary rounded-xl px-2.5 py-1.5 text-xs font-semibold disabled:opacity-50';

/** Session runtime stage rendered inside the shared LiveTestWindow shell.
 * Disposable sample-only execution; zero persistence or official history writes. */
export function SessionLiveTestStage({
  source,
  textures = [],
  supportedTypes,
  moduleName,
  sessionRequirements,
  requirementsError = '',
  checkMode: controlledCheckMode,
  encounterMode: controlledEncounterMode,
  runRequest,
  expanded,
  minimized,
  stageSize,
  hasPendingDraftChanges = false,
  onRunStart,
  onRequestRun,
  onConsole,
}: SessionLiveTestStageProps) {
  const controlledMode =
    controlledCheckMode !== undefined && controlledEncounterMode !== undefined;
  const latest = useRef({
    source,
    textures,
    supportedTypes,
    moduleName,
    sessionRequirements,
    onRunStart,
    onConsole,
  });
  latest.current = {
    source,
    textures,
    supportedTypes,
    moduleName,
    sessionRequirements,
    onRunStart,
    onConsole,
  };

  const hostRef = useRef<HTMLDivElement>(null);
  const runtimeRef = useRef<MountedSessionSandbox | null>(null);
  const disposingRef = useRef<Promise<void>>(Promise.resolve());

  const initialDefaults = resolveSessionSelectionDefaults({
    requirements: sessionRequirements,
    context: 'selected_session',
    currentCheckMode: 'after_answering',
    preferDefault: true,
  });
  const [mode, setMode] = useState<AnswerCheckMode>(initialDefaults.checkMode);
  const [encounter, setEncounter] = useState<SessionEncounterOption>(initialDefaults.encounterMode);
  const [localRun, setLocalRun] = useState(0);

  const reqKey = serializeSessionRequirements(sessionRequirements) ?? '';
  const compatibility = resolveSessionSelectionDefaults({
    requirements: sessionRequirements,
    context: 'selected_session',
    currentCheckMode: controlledCheckMode ?? mode,
    currentEncounterMode: controlledEncounterMode ?? encounter,
  });

  useEffect(() => {
    if (controlledMode) return;
    const resolved = resolveSessionSelectionDefaults({
      requirements: latest.current.sessionRequirements,
      context: 'selected_session',
      currentCheckMode: mode,
      currentEncounterMode: encounter,
      preferDefault: true,
    });
    setMode(resolved.checkMode);
    setEncounter(resolved.encounterMode);
  }, [controlledMode, reqKey]);

  const [state, setState] = useState<PublicSessionState | null>(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<SessionCompletion | null>(null);
  const [request, setRequest] = useState<SessionRequestKind | null>(null);

  const previewValidation = validateProjectTreeForSaveOrRun(
    {
      framework: source.framework,
      files: source.files ?? [],
      entryFile: source.entryFile ?? '',
    },
    SESSION_IDE_FILE_POLICY
  );
  const previewRunnable = previewValidation.ok && !requirementsError;
  const assetKey = textures.map((asset) => asset.descriptor.path + ':' + asset.descriptor.sha256).join('|');
  const sourceKey = JSON.stringify([source, supportedTypes, moduleName, reqKey, assetKey]);

  useEffect(() => {
    let cancelled = false;
    setState(null);
    setActive(false);
    setDone(null);
    setRequest(null);

    if (requirementsError) {
      setError(requirementsError);
      const prior = runtimeRef.current;
      runtimeRef.current = null;
      if (prior) {
        disposingRef.current = disposingRef.current
          .then(() => prior.dispose())
          .catch(() => undefined);
      }
      return;
    }

    if (!previewRunnable) {
      setError('');
      const prior = runtimeRef.current;
      runtimeRef.current = null;
      if (prior) {
        disposingRef.current = disposingRef.current
          .then(() => prior.dispose())
          .catch(() => undefined);
      }
      return;
    }

    setError('');
    const snap = {
      source: structuredClone(latest.current.source),
      textures: latest.current.textures.map((asset) => ({
        descriptor: { ...asset.descriptor },
        bytes: Uint8Array.from(asset.bytes),
      })),
      supportedTypes: [...latest.current.supportedTypes],
      moduleName: latest.current.moduleName,
      sessionRequirements: latest.current.sessionRequirements
        ? structuredClone(latest.current.sessionRequirements)
        : undefined,
    };
    const resolved = resolveSessionSelectionDefaults({
      requirements: snap.sessionRequirements,
      context: 'selected_session',
      currentCheckMode: compatibility.checkMode,
      currentEncounterMode: compatibility.encounterMode,
    });

    latest.current.onRunStart?.();

    const fail = (message: string) => {
      if (!cancelled) {
        setActive(false);
        setError(message);
        setRequest(null);
        latest.current.onConsole?.('error', message);
      }
    };

    async function start() {
      try {
        if (snap.textures.length > 0 && snap.source.framework !== 'vanilla') {
          throw Error('Binary assets require a Vanilla JS session game.');
        }
        const preparedAssetsPromise = snap.textures.length
          ? encodeAssetBackupEntries(
              snap.textures,
              (snap.source.files ?? []).map((f) => f.path),
              SESSION_ASSET_LIMITS.assets
            ).then((encoded) => inspectSessionAssetEntries(encoded))
          : Promise.resolve(undefined);
        const [queue, bundles, inspectedAssets] = await Promise.all([
          Promise.resolve(createSessionSampleQueue(snap.supportedTypes)),
          prepareLocalEngineSource(snap.source),
          preparedAssetsPromise,
          disposingRef.current,
        ]);
        if (cancelled || !hostRef.current) return;
        runtimeRef.current = mountSessionSandbox(hostRef.current, {
          source: { ...snap.source, ...bundles },
          assets: inspectedAssets?.map((item) => item.entry),
          session: {
            queue,
            supportedTypes: snap.supportedTypes,
            moduleName: snap.moduleName,
            checkMode: resolved.checkMode,
            encounterMode:
              resolved.encounterMode === 'standard' ? undefined : resolved.encounterMode,
            repeatIncorrect: resolved.encounterMode === 'completion',
          },
          onStarted: () => {
            if (!cancelled) setActive(true);
          },
          onState: (nextState) => {
            if (!cancelled) setState(nextState);
          },
          onRequest: (req) => {
            if (!cancelled) setRequest(req);
          },
          onComplete: (result) => {
            if (!cancelled) {
              setActive(false);
              setDone(result);
              setRequest(null);
            }
          },
          onConsole: latest.current.onConsole
            ? (level, text) => {
                if (!cancelled) latest.current.onConsole?.(level, text);
              }
            : undefined,
          onError: fail,
        });
      } catch (err) {
        fail(err instanceof Error ? err.message : 'Preview failed.');
      }
    }

    void start();

    return () => {
      cancelled = true;
      const prior = runtimeRef.current;
      runtimeRef.current = null;
      if (prior) {
        disposingRef.current = disposingRef.current
          .then(() => prior.dispose())
          .catch(() => undefined);
      }
    };
  }, [
    previewRunnable,
    requirementsError,
    sourceKey,
    compatibility.checkMode,
    compatibility.encounterMode,
    runRequest,
    localRun,
  ]);

  useEffect(() => {
    if (active) {
      runtimeRef.current?.setPaused(Boolean(request) || minimized);
    }
  }, [active, request, minimized]);

  const sampleReview = done
    ? buildSessionReviewPresentation({
        title: moduleName,
        reason: done.reason,
        attempts: done.attempts,
        showCorrectAnswer: true,
        gameName: moduleName,
        encounter: done.encounter,
        isSample: true,
      })
    : null;

  return (
    <div className="space-y-2.5 min-w-0">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Disposable sample session · No study history saved
        </p>
      </div>

      {!controlledMode && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs flex items-center gap-1.5">
            <span className="text-slate-600 dark:text-slate-300">Answer checking</span>
            <select
              className="holo-input rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              value={compatibility.checkMode}
              disabled={compatibility.lockedCheckMode !== null}
              onChange={(e) => setMode(e.target.value as AnswerCheckMode)}
            >
              {compatibility.allowedCheckModes.includes('review_at_end') && (
                <option value="review_at_end">Review at End</option>
              )}
              <option value="after_answering">After Answering</option>
            </select>
          </label>

          <label className="text-xs flex items-center gap-1.5">
            <span className="text-slate-600 dark:text-slate-300">Progression</span>
            <select
              className="holo-input rounded-lg px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
              value={compatibility.encounterMode}
              onChange={(e) => {
                const next = e.target.value as SessionEncounterOption;
                setEncounter(next);
                if (next !== 'standard') setMode('after_answering');
              }}
            >
              {compatibility.allowedEncounterModes.includes('completion') && (
                <option value="completion">Continuous Completion</option>
              )}
              {compatibility.allowedEncounterModes.includes('mastery') && (
                <option value="mastery">Continuous Mastery</option>
              )}
              {compatibility.allowedEncounterModes.includes('standard') && (
                <option value="standard">Normal (legacy compatible)</option>
              )}
            </select>
          </label>

          <button
            type="button"
            className={controlBtn}
            onClick={() => {
              if (onRequestRun) onRequestRun();
              else setLocalRun((v) => v + 1);
            }}
          >
            Run Session
          </button>
        </div>
      )}

      {hasPendingDraftChanges && (
        <p role="status" className="text-xs text-amber-700 dark:text-amber-300">
          Draft changed. Click Run Stage or Run Session to test the current source.
        </p>
      )}

      {state && !done && (
        <p className="text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          Item {state.index + 1} of {state.total} · {state.answeredCount} answered
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          className={controlBtn}
          disabled={!active || !state || Boolean(state.encounter) || state.index === 0}
          onClick={() => runtimeRef.current?.navigate((state?.index ?? 0) - 1)}
        >
          Previous
        </button>
        <button
          type="button"
          className={controlBtn}
          disabled={!active || !state || Boolean(state.encounter) || state.index >= state.total - 1}
          onClick={() => runtimeRef.current?.navigate((state?.index ?? 0) + 1)}
        >
          Next
        </button>
        <button
          type="button"
          className={controlBtn}
          disabled={!active || !state?.answer || Boolean(state.encounter) || state.editing}
          onClick={() => runtimeRef.current?.reopenAnswer()}
        >
          {compatibility.checkMode === 'review_at_end' ? 'Edit Answer' : 'Retry Item'}
        </button>
        <button
          type="button"
          className={controlBtn}
          disabled={!active}
          onClick={() => setRequest('finish_requested')}
        >
          Finish Preview
        </button>
      </div>

      <ConfirmDialog
        open={request === 'defeat_requested'}
        title={SESSION_DEFEAT_TITLE}
        description={SESSION_DEFEAT_MESSAGE}
        confirmLabel="Confirm"
        confirmOnly
        onCancel={() => {}}
        onConfirm={() => {
          void runtimeRef.current?.dispose();
          setActive(false);
          setRequest(null);
        }}
      />
      {request && request !== 'defeat_requested' && (
        <div className="holo-card rounded-xl p-3 space-y-2">
          <p className="text-xs">
            {request === 'finish_requested'
              ? 'Review sample results?'
              : 'Exit sample session?'}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={controlBtn}
              onClick={() => setRequest(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              className={controlBtn}
              onClick={() => {
                if (request === 'finish_requested') {
                  runtimeRef.current?.finish();
                } else {
                  void runtimeRef.current?.dispose();
                  setActive(false);
                  setRequest(null);
                }
              }}
            >
              Confirm
            </button>
          </div>
        </div>
      )}

      {requirementsError || !previewValidation.ok ? (
        <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700/80 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          {requirementsError
            ? requirementsError
            : (source.files?.length ?? 0) === 0
            ? 'Project is empty. Add files, drop a folder, or click Generate Starter to preview this session game.'
            : !previewValidation.ok
            ? previewValidation.error
            : ''}
        </div>
      ) : (
        <div
          hidden={Boolean(done || error)}
          className="min-w-0 max-w-full overflow-auto rounded-xl border border-slate-200/70 dark:border-slate-800/80"
        >
          <div
            ref={hostRef}
            aria-label="Session game viewport"
            style={
              stageSize
                ? { width: stageSize.width, height: stageSize.height, flexShrink: 0 }
                : { width: '100%', height: expanded ? '100%' : 360 }
            }
            className="overflow-hidden rounded-xl bg-[#0f172a]"
          />
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-600 dark:text-rose-300">
          {error}
        </p>
      )}
      {sampleReview && (
        <SessionResultsView
          model={sampleReview}
          compact={true}
          practiceAgainLabel="Run Sample Again"
          onPracticeAgain={() => {
            if (onRequestRun) onRequestRun();
            else setLocalRun((v) => v + 1);
          }}
        />
      )}
    </div>
  );
}
