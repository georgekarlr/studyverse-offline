import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createCandidateAssetByteSource,
  createUniversalDraftAssetByteSource,
} from '../../services/universalProjectAssetSource';
import type { UniversalDraftAsset } from '../../engine/runtime/assets/universalSessionDraft';
import {
  AppWindow,
  GripHorizontal,
  Maximize2,
  Minimize2,
  PanelRight,
  RotateCcw,
  Terminal,
  X,
} from 'lucide-react';
import { clampWindowRect, type FloatingWindowRect } from '../../engine/ideHelpers';
import type {
  AnswerCheckMode,
  CanonicalStudyItem,
  GameModuleRecord,
  SessionEncounterOption,
  SessionRequirements,
  StudyItemType,
} from '../../types/study';
import type { IdeConsoleEntry } from '../games/GeneralModuleGames';
import { LiveTestPlayer } from './LiveTestPlayer';
import { SessionLiveTestStage } from './SessionLiveTestStage';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { getItemTypeLabel } from '../ui/ItemTypeIcon';
import type { GameDevicePreset } from '../games/gameViewport';
import { LiveTestViewportControls, resolveLiveTestSize } from './LiveTestViewportControls';
import { RuntimeDiagnosticsBar } from './RuntimeDiagnosticsBar';
import { useImmersivePresentation } from '../games/useImmersivePresentation';
import type { RuntimeDiagnosticsSnapshot } from '../../engine/runtime/graphicsDiagnostics';
import {
  parseSessionRequirements,
  resolveSessionSelectionDefaults,
  serializeSessionRequirements,
} from '../../engine/runtime/sessionCompatibility';

export type LiveTestMode = 'docked' | 'window' | 'fullscreen';

interface LiveTestWindowProps {
  integrationType?: 'standard_study' | 'study_session';
  projectEpoch?: number;
  mode: LiveTestMode;
  windowOpen: boolean;
  windowMinimized: boolean;
  entryFile: string;
  supportedType: StudyItemType;
  supportedTypes?: readonly StudyItemType[];
  sessionRequirements?: SessionRequirements | null;
  selectedTestSource: string;
  compatibleLibraryItems: Array<{ key: string; label: string; data: CanonicalStudyItem }>;
  activeTestItem: CanonicalStudyItem;
  itemKey: string;
  runTick?: number;
  hasPendingDraftChanges?: boolean;
  module: GameModuleRecord;
  textures?: readonly PreparedCandidateAsset[];
  universalAssets?: readonly UniversalDraftAsset[];
  universalSessionAssets?: boolean;
  autoRunLive: boolean;
  stageViewport: GameDevicePreset;
  consoleEntries: IdeConsoleEntry[];
  customSize?: { width: number; height: number };
  onChangeCustomSize?: (next: { width: number; height: number }) => void;
  onChangeMode: (next: LiveTestMode) => void;
  onSetWindowOpen: (open: boolean) => void;
  onSetWindowMinimized: (minimized: boolean) => void;
  onSelectTestSource: (source: string) => void;
  onToggleAutoRun: () => void;
  onChangeStageViewport: (v: GameDevicePreset) => void;
  onRunStage: () => void;
  onConsoleMessage: (entry: IdeConsoleEntry) => void;
  onClearConsole: () => void;
}

export function LiveTestWindow({
  integrationType = 'standard_study',
  projectEpoch,
  mode,
  windowOpen,
  windowMinimized,
  entryFile: _entryFile,
  supportedType,
  supportedTypes,
  sessionRequirements,
  selectedTestSource,
  compatibleLibraryItems,
  activeTestItem,
  itemKey,
  runTick = 0,
  hasPendingDraftChanges = false,
  module,
  textures,
  universalAssets,
  universalSessionAssets = false,
  autoRunLive,
  stageViewport,
  consoleEntries,
  customSize: controlledCustomSize,
  onChangeCustomSize,
  onChangeMode,
  onSetWindowOpen,
  onSetWindowMinimized,
  onSelectTestSource,
  onToggleAutoRun,
  onChangeStageViewport,
  onRunStage,
  onConsoleMessage,
  onClearConsole,
}: LiveTestWindowProps) {
  const isSession = integrationType === 'study_session';
  const [diagnostics, setDiagnostics] = useState<RuntimeDiagnosticsSnapshot | null>(null);
  const [documentHidden, setDocumentHidden] = useState(() =>
    typeof document !== 'undefined' ? Boolean(document.hidden) : false
  );
  useEffect(() => {
    setDiagnostics(null);
  }, [module.id, integrationType]);
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onVis = () => setDocumentHidden(Boolean(document.hidden));
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);
  const previewAssetSource = useMemo(() => {
    if (universalAssets?.length) {
      return createUniversalDraftAssetByteSource(universalAssets);
    }
    if (universalSessionAssets && textures?.length) {
      return createCandidateAssetByteSource(textures);
    }
    return undefined;
  }, [universalAssets, universalSessionAssets, textures]);
  const sessionTypes: readonly StudyItemType[] = useMemo(
    () => (supportedTypes && supportedTypes.length > 0 ? supportedTypes : [supportedType]),
    [supportedTypes, supportedType]
  );
  const sessionSource = useMemo(
    () => ({
      framework: module.framework,
      files: module.files ?? [],
      entryFile: module.entry_file ?? '',
      sourceCode: module.source_code,
    }),
    [module.framework, module.files, module.entry_file, module.source_code]
  );
  const logSequence = useRef(0);

  const rawSessionRequirements = sessionRequirements ?? module.session_requirements;
  let parsedSessionRequirements: SessionRequirements | null = null;
  let sessionRequirementsError = '';
  if (isSession) {
    try {
      parsedSessionRequirements = parseSessionRequirements(rawSessionRequirements) ?? null;
    } catch (err) {
      sessionRequirementsError =
        err instanceof Error ? err.message : 'Invalid session requirements metadata.';
    }
  }
  const reqKey = parsedSessionRequirements
    ? serializeSessionRequirements(parsedSessionRequirements) ?? ''
    : '';
  const sessionIdentityKey = `${projectEpoch ?? module.id}:${reqKey}`;
  const [sessionOverride, setSessionOverride] = useState<{
    identityKey: string;
    checkMode: AnswerCheckMode;
    encounterMode: SessionEncounterOption;
  } | null>(null);
  const sameSessionIdentity = sessionOverride?.identityKey === sessionIdentityKey;
  const sessionCompatibility = resolveSessionSelectionDefaults({
    requirements: parsedSessionRequirements,
    context: 'selected_session',
    currentCheckMode: sameSessionIdentity ? sessionOverride.checkMode : 'after_answering',
    currentEncounterMode: sameSessionIdentity ? sessionOverride.encounterMode : undefined,
    preferDefault: !sameSessionIdentity,
  });

  const {
    root: panelRef,
    nativeFullscreen,
    fullscreenSupported,
    fullscreenNotice,
    toggleFullscreen,
  } = useImmersivePresentation<HTMLElement>(mode === 'fullscreen');
  const [showFullscreenConsole, setShowFullscreenConsole] = useState(false);
  const [localCustomSize, setLocalCustomSize] = useState({ width: 390, height: 844 });
  const customSize = controlledCustomSize ?? localCustomSize;
  const setCustomSize = (next: { width: number; height: number }) => {
    if (onChangeCustomSize) onChangeCustomSize(next);
    else setLocalCustomSize(next);
  };
  const stageSize = resolveLiveTestSize(stageViewport, customSize);

  const [windowRect, setWindowRect] = useState<FloatingWindowRect>(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const width = Math.min(480, vw - 32);
    const height = Math.min(492, vh - 140);
    return clampWindowRect(
      {
        x: vw - width - 20,
        y: vh - height - 16,
        width,
        height,
      },
      vw,
      vh
    );
  });

  // Re-clamp floating window on browser resize
  useEffect(() => {
    const onResize = () => {
      setWindowRect((prev) =>
        clampWindowRect(prev, window.innerWidth, window.innerHeight)
      );
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Esc exits Full Screen cleanly
  useEffect(() => {
    if (mode !== 'fullscreen') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement === panelRef.current) {
          void document.exitFullscreen().catch(() => {});
        }
        onChangeMode('window');
        onSetWindowOpen(true);
        onSetWindowMinimized(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onChangeMode, onSetWindowOpen, onSetWindowMinimized, panelRef]);

  const handleStartDrag = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const initial = windowRect;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      setWindowRect(
        clampWindowRect(
          {
            ...initial,
            x: initial.x + dx,
            y: initial.y + dy,
          },
          window.innerWidth,
          window.innerHeight
        )
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleStartResize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const initial = windowRect;

    const onMove = (moveEvent: PointerEvent) => {
      const dx = moveEvent.clientX - startX;
      const dy = moveEvent.clientY - startY;
      setWindowRect(
        clampWindowRect(
          {
            ...initial,
            width: initial.width + dx,
            height: initial.height + dy,
          },
          window.innerWidth,
          window.innerHeight
        )
      );
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const handleRotateViewport = () => {
    if (stageSize) {
      setCustomSize({ width: stageSize.height, height: stageSize.width });
      onChangeStageViewport('custom');
    }
  };

  const renderTestControls = (compact = false) => (
    <div className="flex flex-wrap items-center gap-2">
      {!isSession && (
        <div className="min-w-0 flex-[1_1_160px]">
          <label htmlFor={`ide-test-item-${mode}`} className="sr-only">
            Test Against Item
          </label>
          <select
            id={`ide-test-item-${mode}`}
            value={selectedTestSource}
            onChange={(e) => onSelectTestSource(e.target.value)}
            className="holo-input w-full min-w-0 max-w-full rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
          >
            <option value={`sample_${supportedType}`}>
              Sample: {getItemTypeLabel(supportedType)}
            </option>
            {compatibleLibraryItems.map((it) => (
              <option key={it.key} value={it.key}>
                {it.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {isSession && (
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
          <label className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="shrink-0">Progression</span>
            <select
              id={`ide-session-progression-${mode}`}
              aria-label="Session Progression"
              value={sessionCompatibility.encounterMode}
              onChange={(e) => {
                const nextEncounter = e.target.value as SessionEncounterOption;
                setSessionOverride({
                  identityKey: sessionIdentityKey,
                  encounterMode: nextEncounter,
                  checkMode:
                    nextEncounter !== 'standard'
                      ? 'after_answering'
                      : sessionCompatibility.checkMode,
                });
              }}
              className="holo-input min-w-0 max-w-full rounded-xl px-2 py-1 text-xs text-slate-900 dark:text-slate-100"
            >
              {sessionCompatibility.allowedEncounterModes.includes('completion') && (
                <option value="completion">Continuous Completion</option>
              )}
              {sessionCompatibility.allowedEncounterModes.includes('mastery') && (
                <option value="mastery">Continuous Mastery</option>
              )}
              {sessionCompatibility.allowedEncounterModes.includes('standard') && (
                <option value="standard">Normal (legacy compatible)</option>
              )}
            </select>
          </label>

          <label className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300">
            <span className="shrink-0">Checking</span>
            <select
              id={`ide-session-checking-${mode}`}
              aria-label="Session Answer checking"
              value={sessionCompatibility.checkMode}
              disabled={sessionCompatibility.lockedCheckMode !== null}
              onChange={(e) =>
                setSessionOverride({
                  identityKey: sessionIdentityKey,
                  encounterMode: sessionCompatibility.encounterMode,
                  checkMode: e.target.value as AnswerCheckMode,
                })
              }
              className="holo-input min-w-0 max-w-full rounded-xl px-2 py-1 text-xs text-slate-900 dark:text-slate-100 disabled:opacity-70"
            >
              <option value="after_answering">After Answering</option>
              {sessionCompatibility.allowedCheckModes.includes('review_at_end') && (
                <option value="review_at_end">Review at End</option>
              )}
            </select>
          </label>
        </div>
      )}

      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-pressed={autoRunLive}
          onClick={onToggleAutoRun}
          title="Automatically reload stage when code changes"
          className={`rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap ${
            autoRunLive
              ? 'holo-btn-secondary !border-sky-400/60 text-indigo-700 dark:text-sky-300'
              : 'holo-btn-secondary text-slate-600 dark:text-slate-400'
          }`}
        >
          {autoRunLive ? 'Auto-Run' : 'Manual'}
        </button>

        {(!compact || isSession) && (
          <button
            type="button"
            onClick={onRunStage}
            className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </button>
        )}

        <LiveTestViewportControls
          id={`game-device-${mode}`}
          preset={stageViewport}
          customSize={customSize}
          onPreset={onChangeStageViewport}
          onCustomSize={setCustomSize}
          onRotate={handleRotateViewport}
        />
      </div>
    </div>
  );

  // One trusted preview root and one player across display-only changes.
  // Never portal or reparent a running iframe when changing display mode.
  const expanded = mode === 'fullscreen';
  const floating = mode === 'window';
  const minimized = floating && windowMinimized;
  const hidden = floating && !windowOpen;
  const panelClass = expanded
    ? 'holo-canvas persistent-preview-expanded standard-preview-expanded'
    : floating
    ? 'holo-modal standard-preview-floating fixed z-40 flex flex-col rounded-2xl overflow-hidden'
    : 'holo-card min-w-0 rounded-2xl p-4 space-y-3.5';
  const button =
    'holo-btn-secondary inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-xs font-medium min-h-9';

  function openWindow() {
    onChangeMode('window');
    onSetWindowOpen(true);
    onSetWindowMinimized(false);
  }
  function expand() {
    onChangeMode('fullscreen');
    onSetWindowOpen(true);
    onSetWindowMinimized(false);
  }

  const consoleVisible = expanded && showFullscreenConsole;
  const hasFiles = (module.files?.length ?? 0) > 0;

  const handleSessionConsole = useCallback(
    (level: IdeConsoleEntry['level'], text: string) => {
      onConsoleMessage({
        id: `${Date.now()}_${++logSequence.current}`,
        level,
        text,
        timestamp: new Date().toLocaleTimeString(),
      });
    },
    [onConsoleMessage]
  );
  const handleDiagnosticsSnapshot = useCallback(
    (snap: RuntimeDiagnosticsSnapshot) => {
      if (!minimized && !documentHidden) {
        setDiagnostics(snap);
      }
    },
    [minimized, documentHidden]
  );

  return (
    <aside
      ref={panelRef}
      aria-label={isSession ? 'Session Live Test' : 'Standard Live Test'}
      data-standard-preview-display={mode}
      data-session-preview-display={isSession ? mode : undefined}
      hidden={hidden}
      role={expanded ? 'dialog' : undefined}
      aria-modal={expanded || undefined}
      className={panelClass}
      style={
        floating
          ? minimized
            ? {
                right: 12,
                bottom: 12,
                width: 'max-content',
                maxWidth: 'calc(100vw - 24px)',
              }
            : {
                left: windowRect.x,
                top: windowRect.y,
                width: windowRect.width,
                height: windowRect.height,
                maxWidth: 'calc(100vw - 24px)',
                maxHeight: 'calc(100dvh - 24px)',
              }
          : undefined
      }
    >
      <div
        className={
          'standard-preview-toolbar flex flex-wrap items-center justify-between gap-2 ' +
          (floating
            ? 'px-3 py-2 border-b border-slate-200/70 dark:border-slate-800/80 cursor-move select-none touch-none'
            : '')
        }
        onPointerDown={floating && !minimized ? handleStartDrag : undefined}
      >
        <div className="flex items-center gap-2 min-w-0">
          {floating && !minimized && (
            <GripHorizontal className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          )}
          <AppWindow className="h-4 w-4 shrink-0 text-indigo-500" aria-hidden="true" />
          <h2 className="text-sm font-semibold truncate">
            {minimized ? 'Live Test Window' : `Live Test Stage — ${module.name}`}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {expanded && (
            <button
              type="button"
              className={button}
              aria-pressed={showFullscreenConsole}
              onClick={() => setShowFullscreenConsole((v) => !v)}
            >
              <Terminal size={15} /> Console ({consoleEntries.length})
            </button>
          )}
          {expanded && fullscreenSupported && (
            <button
              type="button"
              className={button}
              onClick={() => void toggleFullscreen()}
              aria-label={
                (nativeFullscreen ? 'Exit ' : '') + (isSession ? 'Session' : 'Standard') + ' device fullscreen'
              }
            >
              <Maximize2 size={15} />
              {nativeFullscreen ? 'Exit Browser FS' : 'Browser Fullscreen'}
            </button>
          )}
          {!floating && (
            <button
              type="button"
              className={button}
              aria-label="Open Live Test in Second Window"
              onClick={openWindow}
            >
              <AppWindow size={15} /> Window
            </button>
          )}
          {!expanded && (
            <button
              type="button"
              className={button}
              aria-label="Full Screen Live Test"
              onClick={expand}
            >
              <Maximize2 size={15} /> Expand
            </button>
          )}
          {mode !== 'docked' && !minimized && (
            <button
              type="button"
              className={button}
              aria-label="Dock Live Test to Sidebar"
              onClick={() => onChangeMode('docked')}
            >
              <PanelRight size={15} /> Dock
            </button>
          )}
          {expanded && (
            <button type="button" className={button} onClick={openWindow}>
              <Minimize2 size={15} /> Exit Full Screen
            </button>
          )}
          {floating && (
            <button
              type="button"
              className={button}
              aria-label={
                minimized ? 'Restore Live Test Window' : 'Minimize Live Test Window'
              }
              onClick={() => onSetWindowMinimized(!windowMinimized)}
            >
              {minimized ? 'Restore' : <Minimize2 size={15} />}
            </button>
          )}
          {floating && (
            <button
              type="button"
              className={button}
              aria-label="Close Live Test Window"
              onClick={() => onSetWindowOpen(false)}
            >
              <X size={15} />
            </button>
          )}
        </div>
      </div>

      <div
        hidden={minimized}
        className={
          'persistent-preview-body space-y-3 ' +
          (floating ? 'standard-preview-window-body' : '')
        }
      >
        <div
          className="persistent-preview-tools space-y-2"
          role="region"
          aria-label={isSession ? 'Session preview controls' : 'Standard preview controls'}
          tabIndex={0}
        >
          {renderTestControls(mode === 'docked')}
          {fullscreenNotice && expanded && (
            <p role="status" className="text-xs">
              {fullscreenNotice}
            </p>
          )}
        </div>

        <div
          className="persistent-preview-stage standard-preview-stage min-w-0 max-w-full overflow-auto"
          data-size={stageSize ? 'device' : 'available'}
        >
          {isSession ? (
            <SessionLiveTestStage
              source={sessionSource}
              supportedTypes={sessionTypes}
              moduleName={module.name}
              textures={universalSessionAssets || universalAssets?.length ? undefined : textures}
              assetSource={previewAssetSource}
              sessionRequirements={parsedSessionRequirements}
              requirementsError={sessionRequirementsError}
              checkMode={sessionCompatibility.checkMode}
              encounterMode={sessionCompatibility.encounterMode}
              runRequest={runTick}
              expanded={expanded}
              minimized={minimized}
              stageSize={stageSize ?? null}
              hasPendingDraftChanges={hasPendingDraftChanges}
              onRunStart={onClearConsole}
              onRequestRun={onRunStage}
              onConsole={handleSessionConsole}
              onDiagnosticsChange={handleDiagnosticsSnapshot}
            />
          ) : !hasFiles ? (
            <div className="rounded-xl border border-dashed border-slate-300/70 dark:border-slate-700/80 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              {hasPendingDraftChanges
                ? 'Preview paused. Click Run Stage to execute the current source.'
                : 'Project is empty. Drop files/folders, create a script file, or generate a starter to preview.'}
            </div>
          ) : (
            <LiveTestPlayer
              item={activeTestItem}
              itemKey={itemKey}
              module={module}
              textures={universalAssets?.length ? undefined : textures}
              assetSource={previewAssetSource}
              mode="preview"
              stageSize={stageSize}
              stageHeightClass={expanded || floating ? 'h-full' : undefined}
              onConsoleMessage={onConsoleMessage}
              onDiagnosticsChange={minimized || documentHidden ? undefined : handleDiagnosticsSnapshot}
            />
          )}
        </div>

        <RuntimeDiagnosticsBar analyzer diagnostics={diagnostics} paused={minimized || documentHidden} />

        <div className="persistent-preview-status" hidden={!consoleVisible}>
          {consoleVisible && (
            <div className="holo-card rounded-xl p-2">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span>Console Output ({consoleEntries.length})</span>
                {consoleEntries.length > 0 && (
                  <button type="button" className={button} onClick={onClearConsole}>
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-28 overflow-y-auto p-2 font-mono text-xs space-y-1">
                {consoleEntries.length === 0 ? (
                  <p>No console messages logged yet.</p>
                ) : (
                  consoleEntries.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="shrink-0">{entry.timestamp}</span>
                      <span className="uppercase font-semibold shrink-0">
                        {entry.level}
                      </span>
                      <span className="break-all">{entry.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {floating && !minimized && (
        <div
          onPointerDown={handleStartResize}
          title="Drag to resize window"
          aria-hidden="true"
          className="hidden sm:block absolute right-1 bottom-1 h-3.5 w-3.5 cursor-nwse-resize touch-none border-r-2 border-b-2 border-slate-400/70 dark:border-slate-500/70 rounded-br-sm"
        />
      )}
    </aside>
  );
}
