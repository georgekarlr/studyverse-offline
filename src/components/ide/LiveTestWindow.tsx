import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AppWindow,
  GripHorizontal,
  Maximize2,
  Minimize2,
  Monitor,
  PanelRight,
  RotateCcw,
  Smartphone,
  Terminal,
  X,
} from 'lucide-react';
import { clampWindowRect, type FloatingWindowRect } from '../../engine/ideHelpers';
import type { CanonicalStudyItem, GameModuleRecord, StudyItemType } from '../../types/study';
import type { IdeConsoleEntry } from '../games/GeneralModuleGames';
import { LiveTestPlayer } from './LiveTestPlayer';
import type { PreparedCandidateAsset } from '../../engine/runtime/assetPreflight';
import { getItemTypeLabel } from '../ui/ItemTypeIcon';
import {GAME_DEVICE_PRESETS,clampPreviewDimension,type GameDevicePreset} from '../games/gameViewport';

export type LiveTestMode = 'docked' | 'window' | 'fullscreen';

interface LiveTestWindowProps {
  mode: LiveTestMode;
  windowOpen: boolean;
  windowMinimized: boolean;
  entryFile: string;
  supportedType: StudyItemType;
  selectedTestSource: string;
  compatibleLibraryItems: Array<{ key: string; label: string; data: CanonicalStudyItem }>;
  activeTestItem: CanonicalStudyItem;
  itemKey: string;
  module: GameModuleRecord;
  textures?: readonly PreparedCandidateAsset[];
  autoRunLive: boolean;
  stageViewport: GameDevicePreset;
  consoleEntries: IdeConsoleEntry[];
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
  mode,
  windowOpen,
  windowMinimized,
  entryFile,
  supportedType,
  selectedTestSource,
  compatibleLibraryItems,
  activeTestItem,
  itemKey,
  module,
  textures,
  autoRunLive,
  stageViewport,
  consoleEntries,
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
  const fullscreenRef = useRef<HTMLDivElement>(null);
  const [nativeFullscreen, setNativeFullscreen] = useState(false);
  const [showFullscreenConsole, setShowFullscreenConsole] = useState(false);
  const [customSize,setCustomSize]=useState({width:390,height:844});
  const stageSize=stageViewport==='full'?undefined:stageViewport==='custom'?customSize:GAME_DEVICE_PRESETS[stageViewport];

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

  // Esc exits Full Screen back to Second Window
  useEffect(() => {
    if (mode !== 'fullscreen') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (document.fullscreenElement) {
          void document.exitFullscreen().catch(() => {});
        }
        onChangeMode('window');
        onSetWindowOpen(true);
        onSetWindowMinimized(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onChangeMode, onSetWindowOpen, onSetWindowMinimized]);

  useEffect(() => {
    const onFsChange = () => {
      setNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleNativeFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else if (fullscreenRef.current?.requestFullscreen) {
        await fullscreenRef.current.requestFullscreen();
      }
    } catch {
      // Fallback CSS full-viewport overlay remains active
    }
  };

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

  const renderTestControls = (compact = false) => (
    <div className="flex flex-wrap items-center gap-2">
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

        {!compact && (
          <button
            type="button"
            onClick={onRunStage}
            className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            <span>Reload</span>
          </button>
        )}

        <div className="flex min-w-0 flex-wrap items-center gap-1">
          <label className="sr-only" htmlFor={`game-device-${mode}`}>Device viewport</label>
          <select id={`game-device-${mode}`} value={stageViewport} onChange={e=>onChangeStageViewport(e.target.value as GameDevicePreset)} className="holo-input rounded-lg px-2 py-1 text-xs max-w-full">
            <option value="full">Available space</option><option value="small">Small phone · 320×568</option><option value="mobile">Phone · 390×844</option><option value="large">Large phone · 430×932</option><option value="landscape">Landscape · 844×390</option><option value="tablet">Tablet · 768×1024</option><option value="desktop">Desktop · 1440×900</option><option value="custom">Custom viewport</option>
          </select>
          {stageViewport==='custom'&&<>{(['width','height'] as const).map(axis=><label key={axis} className="text-xs capitalize">{axis} <input aria-label={'Preview '+axis} type="number" min={240} max={2560} defaultValue={customSize[axis]} onBlur={e=>{const value=clampPreviewDimension(Number(e.target.value));e.target.value=String(value);setCustomSize(prev=>({...prev,[axis]:value}));}} className="holo-input w-20 rounded-lg px-2 py-1"/></label>)}</>}
        </div>
      </div>
    </div>
  );

  // 1. DOCKED RIGHT PANE MODE
  if (mode === 'docked') {
    return (
      <aside className="holo-card min-w-0 rounded-2xl p-4 space-y-3.5">
        <div className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/80 pb-2.5">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Live Test Stage
            </h2>
            <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {entryFile || '(empty)'}
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                onChangeMode('window');
                onSetWindowOpen(true);
                onSetWindowMinimized(false);
              }}
              aria-label="Open Live Test in Second Window"
              title="Open as Second Window"
              className="holo-btn-secondary inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <AppWindow className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Window</span>
            </button>
            <button
              type="button"
              onClick={() => onChangeMode('fullscreen')}
              aria-label="Full Screen Live Test"
              title="Full Screen Live Test"
              className="holo-btn-secondary rounded-lg p-1 text-slate-700 dark:text-slate-200"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {renderTestControls(true)}

        <div
          className={
            'min-w-0 max-w-full'
          }
        >
          <LiveTestPlayer
            item={activeTestItem}
            itemKey={itemKey}
            module={module}
            textures={textures}
            mode="preview"
            stageSize={stageSize}
            onConsoleMessage={onConsoleMessage}
          />
        </div>
      </aside>
    );
  }

  // 2. FULL SCREEN MODE
  if (mode === 'fullscreen') {
    const fullscreenContent = (
      <div
        ref={fullscreenRef}
        role="dialog"
        aria-modal="true"
        aria-label="Full Screen Live Test Stage"
        className="holo-canvas fixed inset-0 z-50 flex flex-col text-slate-900 dark:text-slate-100"
      >
        <header className="holo-header flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <AppWindow className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0" aria-hidden="true" />
              <h2 className="text-sm sm:text-base font-bold truncate">
                Live Test Stage — {module.name}
              </h2>
            </div>
            <span className="font-mono text-xs text-slate-500 dark:text-slate-400 truncate">
              {entryFile || '(empty)'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowFullscreenConsole((v) => !v)}
              aria-pressed={showFullscreenConsole}
              className="holo-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Terminal className="h-3.5 w-3.5 text-indigo-500 dark:text-sky-400" aria-hidden="true" />
              <span className="tabular-nums">Console ({consoleEntries.length})</span>
            </button>

            <button
              type="button"
              onClick={() => void handleToggleNativeFullscreen()}
              title="Toggle browser native fullscreen"
              className="holo-btn-secondary hidden sm:inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{nativeFullscreen ? 'Exit Browser FS' : 'Browser Fullscreen'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                }
                onChangeMode('window');
                onSetWindowOpen(true);
                onSetWindowMinimized(false);
              }}
              className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <AppWindow className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Window</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                }
                onChangeMode('docked');
              }}
              className="holo-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Dock</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (document.fullscreenElement) {
                  void document.exitFullscreen().catch(() => {});
                }
                onChangeMode('window');
                onSetWindowOpen(true);
                onSetWindowMinimized(false);
              }}
              className="holo-btn-primary inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Exit Full Screen</span>
            </button>
          </div>
        </header>

        <div className="border-b border-slate-200/70 dark:border-slate-800/80 bg-white/40 dark:bg-slate-900/40 backdrop-blur-md px-4 py-2.5 sm:px-6">
          <div className="mx-auto max-w-6xl">{renderTestControls(false)}</div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          <div
            className={`mx-auto flex flex-col gap-4 ${
              stageSize ? 'w-full min-w-0 max-w-full' : 'max-w-6xl'
            }`}
          >
            <LiveTestPlayer
              item={activeTestItem}
              itemKey={itemKey}
              module={module}
            textures={textures}
              mode="preview"
            stageSize={stageSize}
              stageHeightClass={
                showFullscreenConsole
                  ? 'h-[calc(100vh-430px)] min-h-[260px]'
                  : 'h-[calc(100vh-230px)] min-h-[380px]'
              }
              onConsoleMessage={onConsoleMessage}
            />
          </div>
        </div>

        {showFullscreenConsole && (
          <div className="shrink-0 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0F172A] px-4 py-2.5 sm:px-6">
            <div className="mx-auto max-w-6xl rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#151E30] overflow-hidden">
              <div className="flex items-center justify-between px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 text-xs font-semibold">
                <span>Console Output ({consoleEntries.length})</span>
                {consoleEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearConsole}
                    className="text-[11px] font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-28 overflow-y-auto p-2.5 font-mono text-xs space-y-1">
                {consoleEntries.length === 0 ? (
                  <div className="text-slate-500 dark:text-slate-400 font-sans">
                    No console messages logged yet.
                  </div>
                ) : (
                  consoleEntries.map((entry) => (
                    <div key={entry.id} className="flex items-start gap-2">
                      <span className="text-slate-400 tabular-nums shrink-0">
                        {entry.timestamp}
                      </span>
                      <span className="uppercase font-semibold shrink-0">{entry.level}</span>
                      <span className="break-all">{entry.text}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    );

    return typeof document !== 'undefined'
      ? createPortal(fullscreenContent, document.body)
      : fullscreenContent;
  }

  // 3. FLOATING SECOND WINDOW MODE
  if (!windowOpen) return null;

  if (windowMinimized) {
    const minimizedContent = (
      <div className="holo-modal fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-2xl px-3 py-2">
        <AppWindow className="h-4 w-4 text-indigo-500 dark:text-sky-400 shrink-0" aria-hidden="true" />
        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
          Live Test Window
        </span>
        <button
          type="button"
          onClick={() => onSetWindowMinimized(false)}
          className="holo-btn-primary rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap"
        >
          Restore
        </button>
        <button
          type="button"
          aria-label="Full Screen Live Test"
          onClick={() => onChangeMode('fullscreen')}
          className="rounded-lg p-1 text-slate-500 hover:bg-slate-100/70 dark:hover:bg-slate-800/70 hover:text-slate-900 dark:hover:text-white"
        >
          <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="Close Live Test Window"
          onClick={() => onSetWindowOpen(false)}
          className="rounded-lg p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-500"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    );

    return typeof document !== 'undefined'
      ? createPortal(minimizedContent, document.body)
      : minimizedContent;
  }

  const floatingContent = (
    <section
      aria-label="Live Test Second Window"
      style={{
        left: `${windowRect.x}px`,
        top: `${windowRect.y}px`,
        width: `${windowRect.width}px`,
        height: `${windowRect.height}px`,
        maxWidth: 'calc(100vw - 24px)',
        maxHeight: 'calc(100vh - 24px)',
      }}
      className="holo-modal fixed z-40 flex flex-col rounded-2xl overflow-hidden"
    >
      {/* Draggable Title Bar */}
      <div
        onPointerDown={handleStartDrag}
        className="flex items-center justify-between gap-2 border-b border-slate-200/70 dark:border-slate-800/80 bg-slate-100/50 dark:bg-slate-900/50 px-3 py-2 cursor-move select-none touch-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <GripHorizontal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
          <AppWindow className="h-3.5 w-3.5 text-indigo-500 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              Live Test — {module.name}
            </div>
            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
              {entryFile || '(empty)'}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            aria-label="Minimize Live Test Window"
            title="Minimize"
            onClick={() => onSetWindowMinimized(true)}
            className="rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Dock Live Test to Sidebar"
            title="Dock inside IDE"
            onClick={() => onChangeMode('docked')}
            className="hidden lg:inline-flex rounded p-1 text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <PanelRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Full Screen Live Test"
            title="Full Screen (Esc to exit)"
            onClick={() => onChangeMode('fullscreen')}
            className="rounded p-1 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/60"
          >
            <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Close Live Test Window"
            title="Close Window"
            onClick={() => onSetWindowOpen(false)}
            className="rounded p-1 text-slate-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 hover:text-rose-500"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Window Toolbar & Playable Stage */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-3">
        {renderTestControls(false)}

        <div
          className={
            'min-w-0 max-w-full'
          }
        >
          <LiveTestPlayer
            item={activeTestItem}
            itemKey={itemKey}
            module={module}
            textures={textures}
            mode="preview"
            stageSize={stageSize}
            stageHeightClass={
              windowRect.height >= 600
                ? 'h-[420px]'
                : windowRect.height <= 420
                ? 'h-[240px]'
                : 'h-[310px]'
            }
            onConsoleMessage={onConsoleMessage}
          />
        </div>
      </div>

      {/* Bottom-Right Resize Grip */}
      <div
        onPointerDown={handleStartResize}
        title="Drag to resize window"
        aria-hidden="true"
        className="hidden sm:block absolute right-1 bottom-1 h-3.5 w-3.5 cursor-nwse-resize touch-none border-r-2 border-b-2 border-slate-400/70 dark:border-slate-500/70 rounded-br-sm"
      />
    </section>
  );

  return typeof document !== 'undefined'
    ? createPortal(floatingContent, document.body)
    : floatingContent;
}
